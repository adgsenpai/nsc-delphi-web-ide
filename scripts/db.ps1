# NSC Delphi Web IDE - Access/MDB database helper.
# Reads parameters from environment variables (avoids command-line injection):
#   DB_MODE : tables | query | create-sample
#   DB_PATH : full path to the .mdb / .accdb file
#   DB_SQL  : SQL statement (query mode)
# Emits a single JSON object on stdout.

$ErrorActionPreference = 'Stop'
$mode = $env:DB_MODE
$path = $env:DB_PATH
$sql  = $env:DB_SQL

function Emit($obj) { $obj | ConvertTo-Json -Depth 8 -Compress }

# Pick whichever ACE provider is installed (16.0 or 12.0).
function Get-ConnString($p) {
  $prov = 'Microsoft.ACE.OLEDB.12.0'
  try {
    $srcs = (New-Object System.Data.OleDb.OleDbEnumerator).GetElements() | Select-Object -ExpandProperty SOURCES_NAME
    if ($srcs -contains 'Microsoft.ACE.OLEDB.16.0' -and -not ($srcs -contains 'Microsoft.ACE.OLEDB.12.0')) { $prov = 'Microsoft.ACE.OLEDB.16.0' }
  } catch {}
  "Provider=$prov;Data Source=$p"
}

try {
  if ($mode -eq 'create-sample') {
    if (Test-Path $path) { Remove-Item $path -Force }
    $cat = New-Object -ComObject ADOX.Catalog
    $cat.Create((Get-ConnString $path)) | Out-Null
    $c = $cat.ActiveConnection
    $c.Execute("CREATE TABLE Learners (ID INTEGER, Name TEXT(50), Grade INTEGER, Mark INTEGER)") | Out-Null
    $c.Execute("INSERT INTO Learners VALUES (1,'Ashlin Darius',12,95)") | Out-Null
    $c.Execute("INSERT INTO Learners VALUES (2,'Thabo Nkosi',11,88)") | Out-Null
    $c.Execute("INSERT INTO Learners VALUES (3,'Lerato Mokoena',10,73)") | Out-Null
    $c.Execute("INSERT INTO Learners VALUES (4,'Priya Naidoo',12,81)") | Out-Null
    $c.Execute("CREATE TABLE Subjects (Code TEXT(10), Title TEXT(60))") | Out-Null
    $c.Execute("INSERT INTO Subjects VALUES ('IT','Information Technology')") | Out-Null
    $c.Execute("INSERT INTO Subjects VALUES ('MATH','Mathematics')") | Out-Null
    $c.Close()
    Emit @{ ok = $true; created = $path }
    return
  }

  $conn = New-Object System.Data.OleDb.OleDbConnection((Get-ConnString $path))
  $conn.Open()
  try {
    if ($mode -eq 'tables') {
      $t = $conn.GetSchema('Tables') | Where-Object { $_.TABLE_TYPE -eq 'TABLE' } | Select-Object -ExpandProperty TABLE_NAME | Sort-Object
      Emit @{ ok = $true; tables = @($t) }
    }
    elseif ($mode -eq 'query') {
      $trimmed = ($sql.TrimStart())
      if ($trimmed -match '^(?i)(select|pragma|with)\b') {
        $cmd = $conn.CreateCommand(); $cmd.CommandText = $sql
        $da = New-Object System.Data.OleDb.OleDbDataAdapter($cmd)
        $dt = New-Object System.Data.DataTable
        [void]$da.Fill($dt)
        $cols = @($dt.Columns | ForEach-Object { $_.ColumnName })
        $rows = @()
        foreach ($r in $dt.Rows) { $rows += ,@($cols | ForEach-Object { [string]$r[$_] }) }
        Emit @{ ok = $true; columns = $cols; rows = $rows; rowCount = $rows.Count }
      } else {
        $cmd = $conn.CreateCommand(); $cmd.CommandText = $sql
        $n = $cmd.ExecuteNonQuery()
        Emit @{ ok = $true; affected = $n; nonQuery = $true }
      }
    }
    else { Emit @{ ok = $false; error = "Unknown mode: $mode" } }
  }
  finally { $conn.Close() }
}
catch {
  Emit @{ ok = $false; error = $_.Exception.Message }
}

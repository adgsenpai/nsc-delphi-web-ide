{
  NSC Delphi Web IDE - mini VCL shim
  Grids: TStringGrid and a lightweight TDBGrid, both built on a Win32 ListView
  (report mode) so a compiled program shows a real native data grid.

  TStringGrid exposes the familiar Cells[Col, Row], ColCount, RowCount and
  FixedRows API. TDBGrid adds LoadFromFile / a DataFile DFM property that reads
  a CSV / delimited text file into the grid - covering the paper's DBGrid and
  text-file handling topics together.
}
unit Grids;

{$MODE DELPHI}
{$H+}

interface

uses Windows, Messages, CommCtrl, Classes, SysUtils, Controls;

type
  TStringGrid = class(TControl)
  private
    FCols, FRows: Integer;
    FFixedRows: Integer;
    FColWidth: Integer;
    FCells: array of array of string;   { [col][row] }
    FBuilt: Boolean;
    procedure EnsureSize;
    function GetCells(ACol, ARow: Integer): string;
    procedure SetCells(ACol, ARow: Integer; const Value: string);
    procedure SetColCount(Value: Integer);
    procedure SetRowCount(Value: Integer);
    procedure Rebuild;
  protected
    function WinClassName: string; override;
    function WinStyle: DWORD; override;
    function WinExStyle: DWORD; override;
    procedure HandleCreated; override;
  public
    constructor Create(AOwner: TComponent); override;
    procedure SetProp(const PropName, RawValue: string); override;
    property Cells[ACol, ARow: Integer]: string read GetCells write SetCells;
    property ColCount: Integer read FCols write SetColCount;
    property RowCount: Integer read FRows write SetRowCount;
    property FixedRows: Integer read FFixedRows write FFixedRows;
  end;

  TDBGrid = class(TStringGrid)
  public
    constructor Create(AOwner: TComponent); override;
    procedure SetProp(const PropName, RawValue: string); override;
    { Loads a delimited text file (first line = header) into the grid. }
    procedure LoadFromFile(const FileName: string; Delim: Char = ',');
  end;

implementation

{ TStringGrid }

constructor TStringGrid.Create(AOwner: TComponent);
begin
  inherited Create(AOwner);
  FCols := 5;
  FRows := 5;
  FFixedRows := 1;
  FColWidth := 64;
  FWidth := 250;
  FHeight := 150;
  EnsureSize;
end;

procedure TStringGrid.EnsureSize;
var
  c: Integer;
begin
  SetLength(FCells, FCols);
  for c := 0 to FCols - 1 do
    SetLength(FCells[c], FRows);
end;

function TStringGrid.GetCells(ACol, ARow: Integer): string;
begin
  if (ACol >= 0) and (ACol < FCols) and (ARow >= 0) and (ARow < FRows) then
    Result := FCells[ACol][ARow]
  else
    Result := '';
end;

procedure TStringGrid.SetCells(ACol, ARow: Integer; const Value: string);
begin
  if (ACol < 0) or (ARow < 0) then Exit;
  if ACol >= FCols then SetColCount(ACol + 1);
  if ARow >= FRows then SetRowCount(ARow + 1);
  FCells[ACol][ARow] := Value;
  if FBuilt then Rebuild;
end;

procedure TStringGrid.SetColCount(Value: Integer);
begin
  if Value < 1 then Value := 1;
  FCols := Value;
  EnsureSize;
  if FBuilt then Rebuild;
end;

procedure TStringGrid.SetRowCount(Value: Integer);
begin
  if Value < 1 then Value := 1;
  FRows := Value;
  EnsureSize;
  if FBuilt then Rebuild;
end;

function TStringGrid.WinClassName: string;
begin
  Result := 'SysListView32';
end;

function TStringGrid.WinStyle: DWORD;
begin
  Result := LVS_REPORT or LVS_SINGLESEL or LVS_SHOWSELALWAYS;
end;

function TStringGrid.WinExStyle: DWORD;
begin
  Result := WS_EX_CLIENTEDGE;
end;

procedure TStringGrid.HandleCreated;
begin
  inherited HandleCreated;
  ListView_SetExtendedListViewStyle(FHandle,
    LVS_EX_FULLROWSELECT or LVS_EX_GRIDLINES);
  Rebuild;
end;

procedure TStringGrid.Rebuild;
var
  col, row, dataRows, headerRow, r: Integer;
  lvc: TLVColumn;
  lvi: TLVItem;
  header, cellText: string;
begin
  if FHandle = 0 then Exit;
  FBuilt := True;

  { rebuild columns: delete any existing, then add one per grid column }
  while ListView_DeleteColumn(FHandle, 0) do ;
  ListView_DeleteAllItems(FHandle);

  headerRow := 0;
  if FFixedRows > 0 then headerRow := 0;

  FillChar(lvc, SizeOf(lvc), 0);
  lvc.mask := LVCF_TEXT or LVCF_WIDTH;
  lvc.cx := FColWidth;
  for col := 0 to FCols - 1 do
  begin
    if FFixedRows > 0 then header := FCells[col][headerRow] else header := '';
    if header = '' then header := 'Col' + IntToStr(col + 1);
    lvc.pszText := PChar(header);
    ListView_InsertColumn(FHandle, col, lvc);
  end;

  { data rows start after the fixed header rows }
  dataRows := 0;
  for row := FFixedRows to FRows - 1 do
  begin
    FillChar(lvi, SizeOf(lvi), 0);
    lvi.mask := LVIF_TEXT;
    lvi.iItem := dataRows;
    lvi.iSubItem := 0;
    cellText := FCells[0][row];
    lvi.pszText := PChar(cellText);
    r := ListView_InsertItem(FHandle, lvi);
    for col := 1 to FCols - 1 do
    begin
      cellText := FCells[col][row];
      ListView_SetItemText(FHandle, r, col, PChar(cellText));
    end;
    Inc(dataRows);
  end;
end;

procedure TStringGrid.SetProp(const PropName, RawValue: string);
begin
  if SameText(PropName, 'ColCount') then SetColCount(StrToIntDef(RawValue, FCols))
  else if SameText(PropName, 'RowCount') then SetRowCount(StrToIntDef(RawValue, FRows))
  else if SameText(PropName, 'FixedRows') then FFixedRows := StrToIntDef(RawValue, FFixedRows)
  else if SameText(PropName, 'DefaultColWidth') then FColWidth := StrToIntDef(RawValue, FColWidth)
  else inherited SetProp(PropName, RawValue);
end;

{ TDBGrid }

constructor TDBGrid.Create(AOwner: TComponent);
begin
  inherited Create(AOwner);
  FColWidth := 90;
  FWidth := 320;
  FHeight := 160;
end;

procedure TDBGrid.LoadFromFile(const FileName: string; Delim: Char);
var
  lines: TStringList;
  parts: TStringList;
  r, c, maxCols: Integer;
begin
  if not FileExists(FileName) then Exit;
  lines := TStringList.Create;
  parts := TStringList.Create;
  try
    lines.LoadFromFile(FileName);
    parts.StrictDelimiter := True;
    parts.Delimiter := Delim;

    { first pass: widest row determines the column count }
    maxCols := 1;
    for r := 0 to lines.Count - 1 do
    begin
      parts.DelimitedText := lines[r];
      if parts.Count > maxCols then maxCols := parts.Count;
    end;

    SetColCount(maxCols);
    SetRowCount(lines.Count);
    FFixedRows := 1; { header row from the file }

    for r := 0 to lines.Count - 1 do
    begin
      parts.DelimitedText := lines[r];
      for c := 0 to parts.Count - 1 do
        FCells[c][r] := parts[c];
    end;
    if FBuilt then Rebuild;
  finally
    parts.Free;
    lines.Free;
  end;
end;

procedure TDBGrid.SetProp(const PropName, RawValue: string);
begin
  { DataFile is a shim-specific convenience: point a DBGrid at a CSV file. }
  if SameText(PropName, 'DataFile') and (RawValue <> '') then
    LoadFromFile(ExtractFilePath(ParamStr(0)) + RawValue, ',')
  else
    inherited SetProp(PropName, RawValue);
end;

var
  icc: TInitCommonControlsEx;

initialization
  icc.dwSize := SizeOf(icc);
  icc.dwICC := ICC_LISTVIEW_CLASSES;
  InitCommonControlsEx(icc);
  RegisterControlType('TStringGrid', TStringGrid);
  RegisterControlType('TDBGrid', TDBGrid);

end.

/*
 * Access / MDB Database Explorer for the NSC Delphi Web IDE.
 * Connects to a Microsoft Access .mdb/.accdb via the backend (ACE OLEDB),
 * lists tables, runs SQL, and shows results in a grid.
 */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var DB = { path: '', project: null, status: function () {} };

  function post(url, body) {
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json(); });
  }

  function open(project) {
    DB.project = project || null;
    $('db-screen').hidden = false;
    refreshRecent();
  }
  function close() { $('db-screen').hidden = true; }

  function refreshRecent() {
    fetch('/api/db/list').then(function (r) { return r.json(); }).then(function (j) {
      var sel = $('db-recent');
      sel.innerHTML = '<option value="">— databases in projects —</option>';
      (j.files || []).forEach(function (f) {
        var o = document.createElement('option'); o.value = f.path; o.textContent = f.path; sel.appendChild(o);
      });
    });
  }

  function setStatus(msg, err) { var s = $('db-status'); s.textContent = msg; s.className = 'db-status' + (err ? ' err' : ''); }

  function connect() {
    var p = $('db-path').value.trim();
    if (!p) { setStatus('Enter or pick a database path first.', true); return; }
    DB.path = p;
    setStatus('Connecting to ' + p + ' ...');
    post('/api/db/tables', { mdbPath: p }).then(function (j) {
      if (!j.ok) { setStatus('Connection failed: ' + j.error, true); renderTables([]); return; }
      renderTables(j.tables || []);
      setStatus('Connected — ' + (j.tables || []).length + ' table(s).');
    }).catch(function (e) { setStatus('Error: ' + e.message, true); });
  }

  function renderTables(tables) {
    var host = $('db-table-list');
    host.innerHTML = '';
    if (!tables.length) { host.innerHTML = '<div class="hint">No tables.</div>'; return; }
    tables.forEach(function (t) {
      var row = document.createElement('div');
      row.className = 'db-table-item';
      row.textContent = '▤ ' + t;
      row.addEventListener('click', function () {
        $('db-sql').value = 'SELECT * FROM [' + t + ']';
        runSql();
      });
      host.appendChild(row);
    });
  }

  function runSql() {
    if (!DB.path) { setStatus('Connect to a database first.', true); return; }
    var sql = $('db-sql').value.trim();
    if (!sql) { setStatus('Enter a SQL statement.', true); return; }
    setStatus('Running query ...');
    post('/api/db/query', { mdbPath: DB.path, sql: sql }).then(function (j) {
      if (!j.ok) { setStatus('SQL error: ' + j.error, true); return; }
      if (j.nonQuery) { setStatus('OK — ' + j.affected + ' row(s) affected.'); $('db-results').innerHTML = '<div class="hint">Statement executed. ' + j.affected + ' row(s) affected.</div>'; return; }
      renderResults(j.columns || [], j.rows || []);
      setStatus('OK — ' + (j.rowCount || 0) + ' row(s).');
    }).catch(function (e) { setStatus('Error: ' + e.message, true); });
  }

  function renderResults(cols, rows) {
    var host = $('db-results');
    if (!cols.length) { host.innerHTML = '<div class="hint">No columns returned.</div>'; return; }
    var tbl = document.createElement('table');
    tbl.className = 'db-grid';
    var thead = document.createElement('thead');
    var htr = document.createElement('tr');
    cols.forEach(function (c) { var th = document.createElement('th'); th.textContent = c; htr.appendChild(th); });
    thead.appendChild(htr); tbl.appendChild(thead);
    var tb = document.createElement('tbody');
    rows.forEach(function (r) {
      var tr = document.createElement('tr');
      r.forEach(function (cell) { var td = document.createElement('td'); td.textContent = cell; tr.appendChild(td); });
      tb.appendChild(tr);
    });
    tbl.appendChild(tb);
    host.innerHTML = '';
    host.appendChild(tbl);
  }

  function createSample() {
    setStatus('Creating sample database ...');
    post('/api/db/create-sample', { project: DB.project }).then(function (j) {
      if (!j.ok) { setStatus('Could not create sample: ' + j.error, true); return; }
      $('db-path').value = j.path;
      refreshRecent();
      setStatus('Created ' + j.path + ' — click Connect.');
    }).catch(function (e) { setStatus('Error: ' + e.message, true); });
  }

  function init() {
    $('db-connect').addEventListener('click', connect);
    $('db-run').addEventListener('click', runSql);
    $('db-close').addEventListener('click', close);
    $('db-sample').addEventListener('click', createSample);
    $('db-recent').addEventListener('change', function () { if (this.value) { $('db-path').value = this.value; connect(); } });
    $('db-sql').addEventListener('keydown', function (e) { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); runSql(); } });
  }

  window.Database = { init: init, open: open, close: close };
})();

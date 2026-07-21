/*
 * NSC Delphi Web IDE - frontend controller.
 * File tree, tabs, editor + syntax highlight, Code/Design toggle with a live
 * two-way-synced visual form designer, IntelliSense, AI agent, and the
 * compile / run / reveal-debug-folder actions against the backend API.
 */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var codeEl = $('code'), hlEl = $('highlight'), gutterEl = $('gutter');
  var treeEl = $('tree'), tabsEl = $('tabs'), consoleEl = $('console');
  var editorView = $('editor-view'), designerView = $('designer-view'), diffView = $('diff-view');
  var viewToggle = $('view-toggle');
  var pendingDiff = null;   // { path, newContent } awaiting Accept/Decline

  var state = {
    openPath: null, project: null,
    dirty: {}, contents: {},
    consoleMode: 'messages', messages: '', output: '',
    view: 'code',           // 'code' | 'design'
    syncing: false,         // guard against designer<->code feedback loops
  };

  /* ---------- API ---------- */
  function api(path, opts) {
    return fetch(path, opts).then(function (r) {
      return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || r.statusText); return j; });
    });
  }
  function getJSON(p) { return api(p); }
  function postJSON(p, b) { return api(p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); }

  /* ---------- file tree ---------- */
  function projectOf(path) { return path ? path.split('/')[0] : null; }
  function isDfm(p) { return p && p.toLowerCase().endsWith('.dfm'); }
  function extOf(p) { var m = /\.[^.]+$/.exec(p || ''); return m ? m[0] : ''; }

  function fileIcon(name) {
    var n = name.toLowerCase();
    if (n.endsWith('.dpr') || n.endsWith('.lpr')) return '🚀';
    if (n.endsWith('.pas')) return '📘';
    if (n.endsWith('.dfm')) return '🧩';
    if (n.endsWith('.exe')) return '⚙️';
    if (n.endsWith('.csv') || n.endsWith('.txt')) return '📄';
    return '📄';
  }

  function renderTree(nodes, parent, depth) {
    nodes.forEach(function (node) {
      var row = document.createElement('div');
      row.className = 'tree-row' + (node.dir ? ' dir' : ' file');
      row.style.paddingLeft = (8 + depth * 14) + 'px';
      row.dataset.path = node.path;
      row.innerHTML = '<span class="ti">' + (node.dir ? '📁' : fileIcon(node.name)) + '</span><span class="tn"></span>';
      row.querySelector('.tn').textContent = node.name;
      if (node.path === state.openPath) row.classList.add('active');
      parent.appendChild(row);
      if (node.dir) {
        var kids = document.createElement('div'); parent.appendChild(kids);
        renderTree(node.children || [], kids, depth + 1);
      } else {
        row.addEventListener('click', function () { openFile(node.path); });
      }
    });
  }

  function loadTree() {
    return getJSON('/api/tree').then(function (j) {
      treeEl.innerHTML = '';
      if (!j.projects.length) { treeEl.innerHTML = '<div class="hint">No projects yet.<br>Click <b>New Project</b>.</div>'; return; }
      renderTree(j.projects, treeEl, 0);
    });
  }

  /* ---------- editor ---------- */
  function openFile(path) {
    pendingDiff = null; diffView.hidden = true;
    if (state.openPath && state.dirty[state.openPath]) saveCurrent();
    getJSON('/api/file?path=' + encodeURIComponent(path)).then(function (j) {
      state.openPath = path;
      state.project = projectOf(path);
      state.contents[path] = j.content;
      codeEl.value = j.content;
      syncHighlight();
      renderTabs();
      loadTree();
      $('status-file').textContent = path;

      if (isDfm(path)) {
        viewToggle.hidden = false;
        setView('design');
        window.Designer.load(j.content);
      } else {
        viewToggle.hidden = true;
        setView('code');
      }
    }).catch(showError);
  }

  function renderTabs() {
    tabsEl.innerHTML = '';
    if (!state.openPath) return;
    var tab = document.createElement('div');
    tab.className = 'tab active';
    tab.innerHTML = '<span>' + fileIcon(state.openPath) + ' ' +
      state.openPath.split('/').pop() + (state.dirty[state.openPath] ? ' •' : '') + '</span>';
    tabsEl.appendChild(tab);
  }

  function syncHighlight() {
    var text = codeEl.value;
    hlEl.innerHTML = window.DelphiSyntax.highlight(text) + '\n';
    var lines = text.split('\n').length, g = '';
    for (var i = 1; i <= lines; i++) g += i + '\n';
    gutterEl.textContent = g;
    hlEl.scrollTop = codeEl.scrollTop; hlEl.scrollLeft = codeEl.scrollLeft; gutterEl.scrollTop = codeEl.scrollTop;
  }

  function updatePos() {
    var upto = codeEl.value.slice(0, codeEl.selectionStart), lines = upto.split('\n');
    $('status-pos').textContent = 'Ln ' + lines.length + ', Col ' + (lines[lines.length - 1].length + 1);
  }

  function markDirty() {
    if (!state.openPath) return;
    state.dirty[state.openPath] = true;
    state.contents[state.openPath] = codeEl.value;
    renderTabs();
  }

  codeEl.addEventListener('input', function () {
    if (!state.openPath) return;
    syncHighlight();
    markDirty();
    // code -> designer sync (hot reload) when editing a .dfm
    if (isDfm(state.openPath) && !state.syncing && state.view === 'design') {
      state.syncing = true;
      try { window.Designer.setFromText(codeEl.value); } catch (e) {}
      state.syncing = false;
    }
  });
  codeEl.addEventListener('scroll', function () {
    hlEl.scrollTop = codeEl.scrollTop; hlEl.scrollLeft = codeEl.scrollLeft; gutterEl.scrollTop = codeEl.scrollTop;
  });
  codeEl.addEventListener('keyup', updatePos);
  codeEl.addEventListener('click', updatePos);
  codeEl.addEventListener('keydown', function (e) {
    if (e.key === 'Tab') {
      e.preventDefault();
      var s = codeEl.selectionStart, en = codeEl.selectionEnd;
      codeEl.value = codeEl.value.slice(0, s) + '  ' + codeEl.value.slice(en);
      codeEl.selectionStart = codeEl.selectionEnd = s + 2;
      syncHighlight(); markDirty();
    }
  });

  /* ---------- Code/Design view ---------- */
  function setView(view) {
    state.view = view;
    diffView.hidden = true;
    editorView.hidden = (view !== 'code');
    designerView.hidden = (view !== 'design');
    [].forEach.call(viewToggle.querySelectorAll('.vt'), function (b) {
      b.classList.toggle('active', b.dataset.view === view);
    });
    if (view === 'design' && isDfm(state.openPath)) {
      state.syncing = true;
      try { window.Designer.setFromText(codeEl.value); } catch (e) {}
      state.syncing = false;
    }
  }

  [].forEach.call(viewToggle.querySelectorAll('.vt'), function (b) {
    b.addEventListener('click', function () { if (isDfm(state.openPath)) setView(b.dataset.view); });
  });

  // designer -> code sync
  function onDesignerChange(dfmText) {
    if (state.syncing) return;
    state.syncing = true;
    codeEl.value = dfmText;
    syncHighlight();
    markDirty();
    state.syncing = false;
  }

  /* ---------- inline agent-edit review ---------- */

  // Show a diff of proposed content against the file's current content, with
  // Accept/Decline. Works for the open file (inline) and for other/new files.
  function reviewChange(path, newContent) {
    var basePromise;
    if (path === state.openPath) basePromise = Promise.resolve(codeEl.value);
    else basePromise = getJSON('/api/file?path=' + encodeURIComponent(path))
      .then(function (j) { return j.content; })
      .catch(function () { return ''; });   // new file → empty baseline

    return basePromise.then(function (base) {
      pendingDiff = { path: path, newContent: newContent };
      renderDiff(path, base, newContent);
      editorView.hidden = true; designerView.hidden = true; viewToggle.hidden = true;
      diffView.hidden = false;
      setStatus('Reviewing agent changes to ' + path);
    });
  }

  function renderDiff(path, base, next) {
    var isNew = base === '' && next !== '';
    $('diff-title').textContent = (isNew ? 'New file: ' : 'Proposed changes: ') + path;
    var parts = window.Diff.lines(base, next);
    var st = window.Diff.stats(parts);
    $('diff-stats').textContent = '+' + st.added + ' −' + st.removed;
    var body = $('diff-body');
    body.innerHTML = '';
    if (!st.changed) { body.innerHTML = '<div class="hint">No changes — the file already matches the proposal.</div>'; return; }
    parts.forEach(function (p) {
      var row = document.createElement('div');
      row.className = 'diff-line ' + p.type;
      var sign = p.type === 'add' ? '+' : (p.type === 'del' ? '−' : ' ');
      row.innerHTML = '<span class="diff-sign">' + sign + '</span><span class="diff-text"></span>';
      row.querySelector('.diff-text').textContent = p.text;
      body.appendChild(row);
    });
  }

  function acceptDiff() {
    if (!pendingDiff) return;
    var pd = pendingDiff; pendingDiff = null;
    postJSON('/api/file', { path: pd.path, content: pd.newContent })
      .then(loadTree)
      .then(function () { openFile(pd.path); setStatus('Applied agent changes to ' + pd.path); })
      .catch(showError);
  }

  function declineDiff() {
    pendingDiff = null;
    diffView.hidden = true;
    // restore the previous view for the currently-open file
    if (isDfm(state.openPath)) { viewToggle.hidden = false; setView(state.view === 'design' ? 'design' : 'design'); }
    else if (state.openPath) { viewToggle.hidden = true; setView('code'); }
    else { editorView.hidden = false; }
    setStatus('Declined agent changes');
  }

  $('diff-accept').addEventListener('click', acceptDiff);
  $('diff-decline').addEventListener('click', declineDiff);

  /* ---------- save / compile / run ---------- */
  function saveCurrent() {
    if (!state.openPath) return Promise.resolve();
    return postJSON('/api/file', { path: state.openPath, content: codeEl.value }).then(function () {
      state.dirty[state.openPath] = false; renderTabs(); setStatus('Saved ' + state.openPath);
    }).catch(showError);
  }

  function compile() {
    if (!state.project) { setStatus('Open a file in a project first.'); return; }
    saveCurrent().then(function () {
      setStatus('Compiling ' + state.project + ' ...');
      showConsole('messages');
      state.messages = 'Compiling project "' + state.project + '"...\n'; renderConsole();
      return postJSON('/api/compile', { project: state.project });
    }).then(function (r) {
      state.messages = r.output || (r.ok ? 'Compiled.' : 'Failed.');
      if (r.ok) {
        state.messages += '\n\n✔ Build succeeded' + (r.gui ? ' (GUI form application)' : ' (console application)') + '.';
        state.messages += '\n  Executable: ' + r.exe;
        state.messages += '\n  Debug output folder: ' + r.debugFolder + '  (' + r.debugFolderAbsolute + ')';
        if (r.copiedDfms && r.copiedDfms.length) state.messages += '\n  Deployed form files: ' + r.copiedDfms.join(', ');
        setStatus('Build succeeded → ' + r.debugFolder);
      } else { state.messages += '\n\n✖ Build failed.'; setStatus('Build failed'); }
      renderConsole(); loadTree();
    }).catch(showError);
  }

  function run() {
    if (!state.project) { setStatus('Open a file in a project first.'); return; }
    setStatus('Running ' + state.project + ' ...');
    postJSON('/api/run', { project: state.project, stdin: $('stdin').value }).then(function (r) {
      showConsole('output'); state.output = r.output || '(no output)'; renderConsole();
      setStatus(r.gui ? 'GUI application launched on the desktop' : 'Program finished');
    }).catch(function (e) {
      showConsole('output'); state.output = 'Run error: ' + e.message + '\n(Compile first.)'; renderConsole(); showError(e);
    });
  }

  function sandboxRun() {
    if (!state.project) { setStatus('Open a file in a project first.'); return; }
    saveCurrent().then(function () {
      setStatus('Running ' + state.project + ' in the Docker sandbox ...');
      showConsole('output'); state.output = 'Building & running in sandboxed container (network disabled, limited CPU/memory)...\n'; renderConsole();
      return postJSON('/api/sandbox', { project: state.project, stdin: $('stdin').value });
    }).then(function (r) {
      state.output = r.output || '(no output)';
      renderConsole();
      setStatus(r.ok ? 'Sandbox run finished' : 'Sandbox run failed');
    }).catch(showError);
  }

  function reveal() {
    if (!state.project) { setStatus('Open a project first.'); return; }
    var folder = state.project + '/Win32/Debug';
    postJSON('/api/reveal', { path: folder }).then(function () { setStatus('Opened debug folder: ' + folder); }).catch(showError);
  }

  /* ---------- run in browser (Wine) ---------- */

  var wineSession = null;

  function runInBrowser() {
    if (!state.project) { setStatus('Open a file in a project first.'); return; }
    if (state.caps && !state.caps.wineImage) {
      setStatus('Wine runner image not built.');
      showConsole('messages');
      state.messages = 'The "Run in Browser" feature needs the Wine runner image.\n' +
        'Build it once with:\n\n  docker compose build wine-runner\n\n' +
        '(or: cd docker/wine-runner && docker build -t nsc-wine-runner .)';
      renderConsole();
      return;
    }
    saveCurrent().then(function () {
      $('wine-project').textContent = 'Running ' + state.project;
      $('wine-status').textContent = 'starting…';
      $('wine-frame').hidden = true;
      $('wine-loading').hidden = false;
      $('wine-screen').hidden = false;
      setStatus('Compiling and launching ' + state.project + ' under Wine…');
      return postJSON('/api/run/browser', { project: state.project });
    }).then(function (r) {
      if (!r.ok) {
        $('wine-status').textContent = 'failed';
        $('wine-loading').textContent = r.output || 'Failed to start.';
        setStatus('Run in Browser failed');
        showConsole('messages'); state.messages = r.output || 'Failed.'; renderConsole();
        return;
      }
      wineSession = r.sessionId;
      $('wine-newtab').href = r.url;
      var frame = $('wine-frame');
      frame.src = r.url;
      frame.hidden = false;
      $('wine-loading').hidden = true;
      $('wine-status').textContent = r.ready ? 'connected' : 'connecting…';
      setStatus('Running ' + state.project + ' in the browser (Wine)');
    }).catch(function (e) {
      $('wine-status').textContent = 'error';
      $('wine-loading').textContent = 'Error: ' + e.message;
      showError(e);
    });
  }

  function stopBrowserRun() {
    var frame = $('wine-frame');
    frame.src = 'about:blank';
    $('wine-screen').hidden = true;
    if (wineSession) {
      postJSON('/api/run/browser/stop', { sessionId: wineSession }).catch(function () {});
      wineSession = null;
      setStatus('Stopped browser run');
    }
  }

  /* ---------- console ---------- */
  function showConsole(mode) {
    state.consoleMode = mode;
    document.querySelectorAll('.ctab').forEach(function (b) { b.classList.toggle('active', b.dataset.c === mode); });
    renderConsole();
  }
  function renderConsole() { consoleEl.textContent = state.consoleMode === 'messages' ? state.messages : state.output; consoleEl.scrollTop = consoleEl.scrollHeight; }
  document.querySelectorAll('.ctab').forEach(function (b) { b.addEventListener('click', function () { showConsole(b.dataset.c); }); });
  function setStatus(m) { $('status-msg').textContent = m; }
  function showError(e) { setStatus('Error: ' + e.message); state.messages += '\n[error] ' + e.message; if (state.consoleMode === 'messages') renderConsole(); }

  /* ---------- modal ---------- */
  function showModal(title, bodyEl, onOk) {
    $('modal-title').textContent = title;
    var body = $('modal-body'); body.innerHTML = ''; body.appendChild(bodyEl);
    $('modal').hidden = false;
    var ok = $('modal-ok'), cancel = $('modal-cancel');
    function close() { $('modal').hidden = true; ok.onclick = null; cancel.onclick = null; }
    ok.onclick = function () { if (onOk() !== false) close(); };
    cancel.onclick = close;
  }

  /* ---------- create files / projects ---------- */
  function newProjectDialog() {
    var wrap = document.createElement('div');
    wrap.innerHTML =
      '<label class="field">Project name<input id="np-name" class="field-input" value="MyApp"></label>' +
      '<div class="field-label">Application type</div>' +
      '<label class="radio"><input type="radio" name="ptype" value="console" checked> ' +
        '<b>Console application</b> — text input/output program (writeln / readln).</label>' +
      '<label class="radio"><input type="radio" name="ptype" value="form"> ' +
        '<b>Form (VCL) application</b> — visual window with buttons, edits and the form designer.</label>';
    showModal('New Project', wrap, function () {
      var name = (wrap.querySelector('#np-name').value || '').replace(/[^\w-]/g, '');
      if (!name) { setStatus('Enter a valid project name.'); return false; }
      var type = wrap.querySelector('input[name="ptype"]:checked').value;
      if (type === 'form') scaffoldForm(name); else scaffoldConsole(name);
    });
    setTimeout(function () { var i = wrap.querySelector('#np-name'); i.focus(); i.select(); }, 30);
  }

  function scaffoldConsole(name) {
    var dpr = 'program ' + name + ';\n\n{$APPTYPE CONSOLE}\n\nuses\n  SysUtils;\n\n' +
      'var\n  name: string;\n\nbegin\n  writeln(\'What is your name?\');\n  readln(name);\n' +
      '  writeln(\'Hello, \', name, \'!\');\n  readln;\nend.\n';
    postJSON('/api/file', { path: name + '/' + name + '.dpr', content: dpr, mustNotExist: true })
      .then(loadTree).then(function () { openFile(name + '/' + name + '.dpr'); setStatus('Created console project ' + name); })
      .catch(showError);
  }

  function scaffoldForm(name) {
    var unit = 'Main';
    var dpr = 'program ' + name + ';\n\nuses\n  Forms,\n  ' + unit + ' in \'' + unit + '.pas\' {Form1};\n\n' +
      'begin\n  Application.Initialize;\n  Application.CreateForm(TForm1, Form1);\n  Application.Run;\nend.\n';
    var pas = 'unit ' + unit + ';\n\ninterface\n\nuses\n  Forms, Controls, StdCtrls, ExtCtrls, Grids, Extra, Dialogs, SysUtils;\n\n' +
      'type\n  TForm1 = class(TForm)\n    Label1: TLabel;\n    Button1: TButton;\n' +
      '    procedure Button1Click(Sender: TObject);\n  end;\n\nvar\n  Form1: TForm1;\n\nimplementation\n\n' +
      'procedure TForm1.Button1Click(Sender: TObject);\nbegin\n  Label1.Caption := \'Hello, NSC Delphi!\';\nend;\n\nend.\n';
    var dfm = "object Form1: TForm1\n  Caption = '" + name + "'\n  ClientWidth = 340\n  ClientHeight = 180\n" +
      "  object Label1: TLabel\n    Left = 20\n    Top = 24\n    Width = 260\n    Height = 20\n    Caption = 'Click the button'\n  end\n" +
      "  object Button1: TButton\n    Left = 20\n    Top = 60\n    Width = 120\n    Height = 34\n    Caption = 'Say Hello'\n    OnClick = Button1Click\n  end\nend\n";
    postJSON('/api/file', { path: name + '/' + name + '.dpr', content: dpr, mustNotExist: true })
      .then(function () { return postJSON('/api/file', { path: name + '/' + unit + '.pas', content: pas }); })
      .then(function () { return postJSON('/api/file', { path: name + '/' + unit + '.dfm', content: dfm }); })
      .then(loadTree).then(function () { openFile(name + '/' + unit + '.dfm'); setStatus('Created form application ' + name); })
      .catch(showError);
  }

  function newUnit() {
    if (!state.project) { setStatus('Select a project first (open a file in it).'); return; }
    var name = prompt('New unit name (without .pas):', 'Unit2'); if (!name) return;
    name = name.replace(/[^\w]/g, ''); if (!name) return;
    var pas = 'unit ' + name + ';\n\ninterface\n\nuses\n  SysUtils;\n\n' +
      '{ Declare shared types, constants, and routines here. }\n\nimplementation\n\nend.\n';
    postJSON('/api/file', { path: state.project + '/' + name + '.pas', content: pas, mustNotExist: true })
      .then(loadTree).then(function () { openFile(state.project + '/' + name + '.pas'); setStatus('Created unit ' + name + '.pas'); })
      .catch(showError);
  }

  function newForm() {
    if (!state.project) { newProjectDialog(); return; }
    var name = prompt('New form name (without .dfm):', 'Form2'); if (!name) return;
    name = name.replace(/[^\w]/g, ''); if (!name) return;
    var cls = 'T' + name;
    var dfm = 'object ' + name + ': ' + cls + '\n  Caption = \'' + name + '\'\n  ClientWidth = 320\n  ClientHeight = 200\n' +
      '  object Label1: TLabel\n    Left = 16\n    Top = 16\n    Width = 120\n    Height = 20\n    Caption = \'New form\'\n  end\n' +
      '  object Button1: TButton\n    Left = 16\n    Top = 48\n    Width = 100\n    Height = 32\n    Caption = \'OK\'\n  end\nend\n';
    var pas = 'unit ' + name + ';\n\ninterface\n\nuses\n  Forms, Controls, StdCtrls, ExtCtrls, Grids, Extra;\n\n' +
      'type\n  ' + cls + ' = class(TForm)\n    Label1: TLabel;\n    Button1: TButton;\n  end;\n\n' +
      'var\n  ' + name + ': ' + cls + ';\n\nimplementation\n\nend.\n';
    postJSON('/api/file', { path: state.project + '/' + name + '.pas', content: pas })
      .then(function () { return postJSON('/api/file', { path: state.project + '/' + name + '.dfm', content: dfm, mustNotExist: true }); })
      .then(loadTree).then(function () { openFile(state.project + '/' + name + '.dfm'); setStatus('Created form ' + name); })
      .catch(showError);
  }

  /* ---------- agent context ---------- */

  // A form is a .pas + .dfm pair; give the agent the sibling too so it can keep
  // both in sync, plus the list of project files so it uses correct paths.
  function siblingPath(p) {
    if (/\.pas$/i.test(p)) return p.replace(/\.pas$/i, '.dfm');
    if (/\.dfm$/i.test(p)) return p.replace(/\.dfm$/i, '.pas');
    return null;
  }
  function listProjectFiles() {
    if (!state.project) return [];
    return [].map.call(treeEl.querySelectorAll('.tree-row.file'), function (r) { return r.dataset.path; })
      .filter(function (p) { return p && p.indexOf(state.project + '/') === 0 && !/\/Win32\//i.test(p); });
  }
  function getAgentContext() {
    var files = [];
    if (state.openPath) files.push({ path: state.openPath, content: codeEl.value });
    var sib = state.openPath ? siblingPath(state.openPath) : null;
    var proj = listProjectFiles();
    var chain = Promise.resolve();
    if (sib && proj.indexOf(sib) >= 0) {
      chain = getJSON('/api/file?path=' + encodeURIComponent(sib))
        .then(function (j) { files.push({ path: sib, content: j.content }); })
        .catch(function () {});
    }
    return chain.then(function () { return { files: files, projectFiles: proj }; });
  }

  /* ---------- right panel tabs ---------- */
  document.querySelectorAll('.rtab').forEach(function (b) {
    b.addEventListener('click', function () {
      document.querySelectorAll('.rtab').forEach(function (x) { x.classList.toggle('active', x === b); });
      $('rpanel-palette').hidden = b.dataset.r !== 'palette';
      $('rpanel-agent').hidden = b.dataset.r !== 'agent';
    });
  });

  /* ---------- wiring ---------- */
  $('btn-new-project').addEventListener('click', newProjectDialog);
  $('btn-new-unit').addEventListener('click', newUnit);
  $('btn-new-dfm').addEventListener('click', newForm);
  $('btn-save').addEventListener('click', saveCurrent);
  $('btn-compile').addEventListener('click', compile);
  $('btn-run').addEventListener('click', run);
  $('btn-run-browser').addEventListener('click', runInBrowser);
  $('wine-stop').addEventListener('click', stopBrowserRun);
  $('btn-sandbox').addEventListener('click', sandboxRun);
  $('btn-database').addEventListener('click', function () { window.Database.open(state.project); });
  $('btn-reveal').addEventListener('click', reveal);
  $('btn-refresh').addEventListener('click', loadTree);
  $('btn-delete-comp').addEventListener('click', function () { window.Designer.deleteSelected(); });

  document.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); saveCurrent(); }
    else if (e.key === 'F9' && !e.ctrlKey) { e.preventDefault(); compile(); }
    else if (e.key === 'F9' && e.ctrlKey) { e.preventDefault(); run(); }
    else if (e.key === 'Delete' && state.view === 'design' && document.activeElement === document.body) {
      window.Designer.deleteSelected();
    }
  });

  // init subsystems
  window.Designer.init({
    canvas: $('canvas'), inspector: $('inspector'), palette: $('palette'),
    onChange: onDesignerChange, status: setStatus,
  });
  window.Intellisense.init({ textarea: codeEl, box: $('ac') });
  window.Database.init();
  window.Agent.init({
    log: $('agent-log'), input: $('agent-input'), sendBtn: $('agent-send'),
    provider: $('agent-provider'), useFileBtn: $('agent-usefile'),
    getContext: getAgentContext,
    onInsert: function (code) {
      var s = codeEl.selectionStart;
      codeEl.value = codeEl.value.slice(0, s) + code + codeEl.value.slice(codeEl.selectionEnd);
      syncHighlight(); markDirty(); setStatus('Inserted code from agent');
    },
    onReview: function (filePath, content) {
      // agent-driven change → inline diff with Accept/Decline
      return reviewChange(filePath, content);
    },
    currentPath: function () { return state.openPath; },
  });

  // detect host capabilities to tune the run options
  getJSON('/api/capabilities').then(function (caps) {
    state.caps = caps;
    var runBtn = $('btn-run'), browserBtn = $('btn-run-browser');
    if (!caps.isWindows) {
      runBtn.title = 'Native run works on Windows hosts; this server is on ' + caps.platform + ' — use Run in Browser for form apps.';
    }
    if (!caps.docker) {
      browserBtn.title = 'Docker is not available — Run in Browser needs Docker.';
      browserBtn.classList.add('btn-disabled');
    } else if (!caps.wineImage) {
      browserBtn.title = 'Run in Browser needs the Wine image: docker compose build wine-runner';
    }
  }).catch(function () {});

  loadTree().then(function () {
    state.messages = 'NSC Delphi Web IDE ready.\n' +
      'Free Pascal backend with a Delphi-compatible VCL shim.\n\n' +
      '• New Project  → choose Console or Form application\n' +
      '• Open a .dfm  → visual Form Designer (drag components, edit properties)\n' +
      '• Compile (F9) → builds to <Project>\\Win32\\Debug\\<Project>.exe\n' +
      '• Run (Ctrl+F9)→ console output here, or launches the form on the desktop\n' +
      '• AI Agent tab → ask the built-in Pascal assistant\n';
    renderConsole();
  });
})();

/*
 * Visual form designer for the NSC Delphi Web IDE.
 * Builds an interactive, editable canvas from a DFM model: drag to move,
 * handle to resize, click to select, drop from the palette to add, and an
 * Object Inspector to edit properties. Every edit re-serializes the model to
 * DFM text and reports it via onChange (hot two-way sync with the code editor).
 */
(function () {
  'use strict';

  // Palette catalogue: type -> label + default size/props.
  var CATALOG = [
    { type: 'TLabel',      label: 'Label',     w: 80,  h: 15,  props: { Caption: 'Label' } },
    { type: 'TEdit',       label: 'Edit',      w: 120, h: 24,  props: { Text: '' } },
    { type: 'TButton',     label: 'Button',    w: 100, h: 30,  props: { Caption: 'Button' } },
    { type: 'TBitBtn',     label: 'BitBtn',    w: 100, h: 30,  props: { Caption: 'BitBtn' } },
    { type: 'TSpeedButton',label: 'SpeedBtn',  w: 40,  h: 30,  props: { Caption: '...' } },
    { type: 'TMemo',       label: 'Memo',      w: 180, h: 90,  props: { 'Lines.Strings': '' } },
    { type: 'TCheckBox',   label: 'CheckBox',  w: 120, h: 20,  props: { Caption: 'CheckBox' } },
    { type: 'TRadioButton',label: 'RadioButton',w:120, h: 20,  props: { Caption: 'RadioButton' } },
    { type: 'TRadioGroup', label: 'RadioGroup',w: 180, h: 100, props: { Caption: 'RadioGroup', 'Items.Strings': 'Option 1\nOption 2' } },
    { type: 'TComboBox',   label: 'ComboBox',  w: 140, h: 24,  props: { 'Items.Strings': 'Item 1\nItem 2' } },
    { type: 'TListBox',    label: 'ListBox',   w: 140, h: 90,  props: { 'Items.Strings': 'Item 1\nItem 2' } },
    { type: 'TPanel',      label: 'Panel',     w: 180, h: 80,  props: { Caption: 'Panel' } },
    { type: 'TGroupBox',   label: 'GroupBox',  w: 180, h: 100, props: { Caption: 'GroupBox' } },
    { type: 'TImage',      label: 'Image',     w: 100, h: 100, props: {} },
    { type: 'TShape',      label: 'Shape',     w: 60,  h: 60,  props: {} },
    { type: 'TProgressBar',label: 'ProgressBar',w:180, h: 20,  props: { Position: '40' } },
    { type: 'TTrackBar',   label: 'TrackBar',  w: 180, h: 30,  props: { Position: '3' } },
    { type: 'TScrollBar',  label: 'ScrollBar', w: 180, h: 18,  props: {} },
    { type: 'TDateTimePicker', label: 'DateTime', w: 140, h: 24, props: {} },
    { type: 'TStatusBar',  label: 'StatusBar', w: 320, h: 20,  props: { SimpleText: 'Ready' } },
    { type: 'TStringGrid', label: 'StringGrid',w: 220, h: 120, props: { ColCount: '3', RowCount: '4', FixedRows: '1' } },
    { type: 'TDBGrid',     label: 'DBGrid',    w: 260, h: 120, props: { DataFile: 'data.csv' } },
    // non-visual (rendered as a small icon on the form)
    { type: 'TTimer',        label: 'Timer',    w: 28, h: 28, props: { Interval: '1000' }, nonvisual: true },
    { type: 'TADOConnection',label: 'ADOConn',  w: 28, h: 28, props: { ConnectionString: '' }, nonvisual: true },
    { type: 'TADOTable',     label: 'ADOTable', w: 28, h: 28, props: { TableName: '' }, nonvisual: true },
    { type: 'TADOQuery',     label: 'ADOQuery', w: 28, h: 28, props: { 'SQL.Strings': 'SELECT * FROM Table1' }, nonvisual: true },
    { type: 'TDataSource',   label: 'DataSource',w: 28, h: 28, props: {}, nonvisual: true },
  ];

  var NONVISUAL = {};
  CATALOG.forEach(function (c) { if (c.nonvisual) NONVISUAL[c.type.toLowerCase()] = 1; });

  // Which editable properties the Object Inspector shows per type.
  var SCHEMA = {
    _form:         ['Caption', 'ClientWidth', 'ClientHeight', 'Color'],
    TLabel:        ['Caption'],
    TEdit:         ['Text', 'ReadOnly', 'OnChange'],
    TButton:       ['Caption', 'OnClick'],
    TBitBtn:       ['Caption', 'OnClick'],
    TSpeedButton:  ['Caption', 'OnClick'],
    TMemo:         ['Lines.Strings', 'ReadOnly'],
    TCheckBox:     ['Caption', 'Checked', 'OnClick'],
    TRadioButton:  ['Caption', 'Checked', 'OnClick'],
    TRadioGroup:   ['Caption', 'Items.Strings', 'ItemIndex', 'OnClick'],
    TComboBox:     ['Items.Strings', 'ItemIndex', 'OnChange'],
    TListBox:      ['Items.Strings', 'OnClick'],
    TPanel:        ['Caption'],
    TGroupBox:     ['Caption'],
    TImage:        ['Picture'],
    TShape:        ['Shape', 'Brush.Color'],
    TProgressBar:  ['Position', 'Min', 'Max'],
    TTrackBar:     ['Position', 'Min', 'Max', 'OnChange'],
    TScrollBar:    ['Position', 'Min', 'Max', 'OnChange'],
    TDateTimePicker: ['OnChange'],
    TStatusBar:    ['SimpleText'],
    TStringGrid:   ['ColCount', 'RowCount', 'FixedRows'],
    TDBGrid:       ['DataFile'],
    TTimer:        ['Interval', 'Enabled', 'OnTimer'],
    TADOConnection:['ConnectionString', 'Connected'],
    TADOTable:     ['TableName', 'Active'],
    TADOQuery:     ['SQL.Strings', 'Active'],
    TDataSource:   ['DataSet'],
  };
  var GEOMETRY = ['Left', 'Top', 'Width', 'Height'];
  var MULTILINE = { 'Lines.Strings': 1, 'Items.Strings': 1 };
  var BOOLS = { ReadOnly: 1, Checked: 1, Enabled: 1, Visible: 1 };

  var D = {
    model: null, selected: null, armedType: null,
    canvas: null, inspector: null, palette: null,
    onChange: function () {}, onSelect: function () {}, status: function () {},
    counters: {},
  };

  function init(opts) {
    D.canvas = opts.canvas;
    D.inspector = opts.inspector;
    D.palette = opts.palette;
    D.onChange = opts.onChange || function () {};
    D.status = opts.status || function () {};
    buildPalette();
    wireCanvasDrop();
  }

  /* ---------- palette ---------- */

  function buildPalette() {
    D.palette.innerHTML = '';
    CATALOG.forEach(function (c) {
      var item = document.createElement('div');
      item.className = 'palette-item';
      item.draggable = true;
      item.textContent = c.label;
      item.title = c.type;
      item.addEventListener('click', function () {
        // click to arm; next canvas click drops it
        D.armedType = (D.armedType === c.type) ? null : c.type;
        [].forEach.call(D.palette.children, function (ch) { ch.classList.remove('armed'); });
        if (D.armedType) { item.classList.add('armed'); D.status('Click on the form to place a ' + c.label + '.'); }
      });
      item.addEventListener('dragstart', function (e) {
        e.dataTransfer.setData('text/dfm-type', c.type);
        e.dataTransfer.effectAllowed = 'copy';
      });
      D.palette.appendChild(item);
    });
  }

  function wireCanvasDrop() {
    D.canvas.addEventListener('dragover', function (e) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
    D.canvas.addEventListener('drop', function (e) {
      e.preventDefault();
      var type = e.dataTransfer.getData('text/dfm-type');
      if (!type) return;
      var client = clientArea();
      var rect = client.getBoundingClientRect();
      addComponent(type, Math.round(e.clientX - rect.left), Math.round(e.clientY - rect.top));
    });
  }

  /* ---------- model load / render ---------- */

  function load(dfmText) {
    D.model = window.DFM.parse(dfmText) || { name: 'Form1', type: 'TForm1', properties: {}, children: [] };
    D.selected = null;
    seedCounters();
    render();
  }

  function setFromText(dfmText) {
    // code -> design sync; preserve selection by name if possible
    var selName = D.selected && D.selected.name;
    D.model = window.DFM.parse(dfmText) || D.model;
    D.selected = selName ? findByName(D.model, selName) : null;
    seedCounters();
    render();
  }

  function findByName(node, name) {
    if (!node) return null;
    if (node.name === name) return node;
    for (var i = 0; i < (node.children || []).length; i++) {
      var f = findByName(node.children[i], name);
      if (f) return f;
    }
    return null;
  }

  function seedCounters() {
    D.counters = {};
    (function walk(n) {
      var m = /^([A-Za-z]+?)(\d+)$/.exec(n.name || '');
      if (m) { var base = m[1], num = parseInt(m[2], 10); D.counters[base] = Math.max(D.counters[base] || 0, num); }
      (n.children || []).forEach(walk);
    })(D.model);
  }

  function getText() { return window.DFM.serialize(D.model); }

  function clientArea() { return D.canvas.querySelector('.dfm-client'); }

  function render() {
    D.canvas.innerHTML = '';
    if (!D.model) return;
    var p = D.model.properties;
    var cw = parseInt(p.ClientWidth, 10) || 320;
    var ch = parseInt(p.ClientHeight, 10) || 240;

    var frame = document.createElement('div');
    frame.className = 'dfm-form';
    var titlebar = document.createElement('div');
    titlebar.className = 'dfm-titlebar';
    titlebar.innerHTML = '<span class="dfm-dot r"></span><span class="dfm-dot y"></span><span class="dfm-dot g"></span>';
    var tcap = document.createElement('span');
    tcap.className = 'dfm-title-caption';
    tcap.textContent = p.Caption || D.model.name || 'Form';
    titlebar.appendChild(tcap);

    var client = document.createElement('div');
    client.className = 'dfm-client';
    client.style.width = cw + 'px';
    client.style.height = ch + 'px';
    if (p.Color && /^\$|^cl/.test(String(p.Color)) === false) client.style.background = p.Color;

    // clicking empty canvas selects the form itself
    client.addEventListener('mousedown', function (e) {
      if (e.target === client) { select(D.model); }
    });
    // click-to-place from armed palette item
    client.addEventListener('click', function (e) {
      if (D.armedType && e.target === client) {
        var rect = client.getBoundingClientRect();
        addComponent(D.armedType, Math.round(e.clientX - rect.left), Math.round(e.clientY - rect.top));
        D.armedType = null;
        [].forEach.call(D.palette.children, function (ch) { ch.classList.remove('armed'); });
      }
    });

    (D.model.children || []).forEach(function (child) { client.appendChild(buildEl(child)); });

    // form resize handle (bottom-right corner of the client area)
    var fh = document.createElement('div');
    fh.className = 'form-resize-handle';
    fh.title = 'Drag to resize the form';
    fh.addEventListener('mousedown', function (e) {
      e.stopPropagation();
      select(D.model);
      startFormResize(client, e);
    });
    client.appendChild(fh);

    frame.appendChild(titlebar);
    frame.appendChild(client);
    D.canvas.appendChild(frame);
    renderInspector();
  }

  function startFormResize(client, e) {
    var sx = e.clientX, sy = e.clientY;
    var ow = parseInt(D.model.properties.ClientWidth, 10) || client.offsetWidth;
    var oh = parseInt(D.model.properties.ClientHeight, 10) || client.offsetHeight;
    function move(ev) {
      var nw = Math.max(80, ow + (ev.clientX - sx));
      var nh = Math.max(60, oh + (ev.clientY - sy));
      D.model.properties.ClientWidth = String(nw);
      D.model.properties.ClientHeight = String(nh);
      client.style.width = nw + 'px';
      client.style.height = nh + 'px';
      var wi = D.inspector.querySelector('[data-prop="ClientWidth"]');
      var hi = D.inspector.querySelector('[data-prop="ClientHeight"]');
      if (wi) wi.value = nw; if (hi) hi.value = nh;
    }
    function up() {
      document.removeEventListener('mousemove', move);
      document.removeEventListener('mouseup', up);
      commit();
    }
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
  }

  // Build an editable visual element for a component node.
  function buildEl(node) {
    var el = NONVISUAL[(node.type || '').toLowerCase()] ? nonVisualIcon(node) : visualFor(node);
    el._node = node;
    el.classList.add('d-comp');
    var p = node.properties;
    var isNV = NONVISUAL[(node.type || '').toLowerCase()];
    el.style.position = 'absolute';
    el.style.left = (parseInt(p.Left, 10) || 0) + 'px';
    el.style.top = (parseInt(p.Top, 10) || 0) + 'px';
    if (isNV) { el.style.width = '30px'; el.style.height = '30px'; }
    else {
      var w = parseInt(p.Width, 10), h = parseInt(p.Height, 10);
      if (!isNaN(w)) el.style.width = w + 'px';
      if (!isNaN(h)) el.style.height = h + 'px';
    }
    if (node === D.selected) el.classList.add('selected');

    // resize handle (visual components only)
    var handle = null;
    if (!isNV) {
      handle = document.createElement('div');
      handle.className = 'resize-handle';
      el.appendChild(handle);
    }

    el.addEventListener('mousedown', function (e) {
      e.stopPropagation();
      select(node);
      if (handle && e.target === handle) startResize(node, el, e);
      else startDrag(node, el, e);
    });

    (node.children || []).forEach(function (ch) { el.appendChild(buildEl(ch)); });
    return el;
  }

  // Non-interactive visual (mirrors the preview look) for a component.
  function visualFor(node) {
    var p = node.properties, t = (node.type || '').toLowerCase(), el;
    function bp(k) { return String(p[k]).toLowerCase() === 'true'; }
    switch (t) {
      case 'tbutton': el = mk('button', 'dfm-btn', p.Caption || node.name); break;
      case 'tlabel': el = mk('div', 'dfm-label', p.Caption != null ? p.Caption : node.name); break;
      case 'tedit': el = mk('div', 'dfm-input', p.Text || ''); break;
      case 'tmemo': el = mk('div', 'dfm-memo', (p['Lines.Strings'] || '').replace(/\n/g, ' ')); break;
      case 'tcheckbox': el = mk('label', 'dfm-check', '☐ ' + (p.Caption || node.name)); break;
      case 'tradiobutton': el = mk('label', 'dfm-check', '◯ ' + (p.Caption || node.name)); break;
      case 'tcombobox': el = mk('div', 'dfm-input', (String(p['Items.Strings'] || '').split('\n')[0] || '') + ' ▾'); break;
      case 'tlistbox': el = mk('div', 'dfm-list', String(p['Items.Strings'] || '').split('\n').join(' / ')); break;
      case 'tbitbtn': el = mk('button', 'dfm-btn', p.Caption || node.name); break;
      case 'tspeedbutton': el = mk('button', 'dfm-btn', p.Caption || '...'); break;
      case 'tpanel': el = mk('div', 'dfm-panel', ''); if (p.Caption) { var c = mk('div', 'dfm-panel-cap', p.Caption); el.appendChild(c); } break;
      case 'tgroupbox': el = document.createElement('fieldset'); el.className = 'dfm-group'; var lg = document.createElement('legend'); lg.textContent = p.Caption || node.name; el.appendChild(lg); break;
      case 'tradiogroup':
        el = document.createElement('fieldset'); el.className = 'dfm-group';
        var lg2 = document.createElement('legend'); lg2.textContent = p.Caption || node.name; el.appendChild(lg2);
        String(p['Items.Strings'] || '').split('\n').forEach(function (s) { if (s === '') return; var r = mk('label', 'dfm-check', '◯ ' + s); r.style.display = 'block'; el.appendChild(r); });
        break;
      case 'timage': el = mk('div', 'dfm-image', ''); el.innerHTML = '<span>🖼️</span>'; break;
      case 'tshape': el = mk('div', 'dfm-shape', ''); break;
      case 'tprogressbar': el = mk('div', 'dfm-progress', ''); var fill = mk('div', 'dfm-progress-fill', ''); fill.style.width = Math.max(0, Math.min(100, parseInt(p.Position, 10) || 0)) + '%'; el.appendChild(fill); break;
      case 'ttrackbar': el = mk('div', 'dfm-track', ''); el.innerHTML = '<div class="dfm-track-rail"></div><div class="dfm-track-thumb"></div>'; break;
      case 'tscrollbar': el = mk('div', 'dfm-scroll', ''); el.innerHTML = '<span>◀</span><span>▶</span>'; break;
      case 'tdatetimepicker': el = mk('div', 'dfm-input', '2026/07/21 ▾'); break;
      case 'tstatusbar': el = mk('div', 'dfm-status', p.SimpleText || ''); break;
      case 'tstringgrid': case 'tdrawgrid': case 'tdbgrid': el = gridVisual(node, t); break;
      default: el = mk('div', 'dfm-unknown', node.type + (node.name ? ' (' + node.name + ')' : ''));
    }
    return el;
  }

  // Non-visual component: a small labelled icon tile (like Delphi's designer).
  function nonVisualIcon(node) {
    var el = mk('div', 'dfm-nonvisual', '');
    var abbr = node.type.replace(/^T(ADO)?/, '').slice(0, 4);
    el.innerHTML = '<div class="nv-icon">⚙</div><div class="nv-abbr"></div>';
    el.querySelector('.nv-abbr').textContent = abbr;
    el.title = node.type + ' ' + (node.name || '');
    return el;
  }
  function mk(tag, cls, text) { var e = document.createElement(tag); e.className = cls; if (text != null) e.textContent = text; return e; }
  function gridVisual(node, t) {
    var el = mk('div', 'dfm-grid', '');
    var cols = t === 'tdbgrid' ? 3 : (parseInt(node.properties.ColCount, 10) || 3);
    var rows = t === 'tdbgrid' ? 3 : (parseInt(node.properties.RowCount, 10) || 3);
    var tbl = document.createElement('table'); tbl.className = 'dfm-grid-tbl';
    for (var r = 0; r < Math.min(rows, 6); r++) {
      var tr = document.createElement('tr');
      for (var c = 0; c < Math.min(cols, 6); c++) {
        var cell = document.createElement(r === 0 ? 'th' : 'td');
        cell.textContent = r === 0 ? (t === 'tdbgrid' ? 'F' + (c + 1) : 'C' + (c + 1)) : '';
        tr.appendChild(cell);
      }
      tbl.appendChild(tr);
    }
    el.appendChild(tbl);
    return el;
  }

  /* ---------- drag / resize ---------- */

  function startDrag(node, el, e) {
    var sx = e.clientX, sy = e.clientY;
    var ox = parseInt(node.properties.Left, 10) || 0;
    var oy = parseInt(node.properties.Top, 10) || 0;
    function move(ev) {
      var nx = Math.max(0, ox + (ev.clientX - sx));
      var ny = Math.max(0, oy + (ev.clientY - sy));
      node.properties.Left = String(nx);
      node.properties.Top = String(ny);
      el.style.left = nx + 'px';
      el.style.top = ny + 'px';
      updateInspectorGeometry();
    }
    function up() {
      document.removeEventListener('mousemove', move);
      document.removeEventListener('mouseup', up);
      commit();
    }
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
  }

  function startResize(node, el, e) {
    e.stopPropagation();
    var sx = e.clientX, sy = e.clientY;
    var ow = parseInt(node.properties.Width, 10) || el.offsetWidth;
    var oh = parseInt(node.properties.Height, 10) || el.offsetHeight;
    function move(ev) {
      var nw = Math.max(12, ow + (ev.clientX - sx));
      var nh = Math.max(12, oh + (ev.clientY - sy));
      node.properties.Width = String(nw);
      node.properties.Height = String(nh);
      el.style.width = nw + 'px';
      el.style.height = nh + 'px';
      updateInspectorGeometry();
    }
    function up() {
      document.removeEventListener('mousemove', move);
      document.removeEventListener('mouseup', up);
      commit();
    }
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
  }

  /* ---------- add / delete / select ---------- */

  function nextName(type) {
    var base = type.replace(/^T/, '');
    D.counters[base] = (D.counters[base] || 0) + 1;
    return base + D.counters[base];
  }

  function addComponent(type, left, top) {
    var def = CATALOG.filter(function (c) { return c.type === type; })[0];
    if (!def) return;
    var node = {
      name: nextName(type), type: type,
      properties: Object.assign({ Left: String(left), Top: String(top), Width: String(def.w), Height: String(def.h) }, def.props),
      children: [],
    };
    D.model.children.push(node);
    render();
    select(node);
    commit(node);
    D.status('Added ' + type + ' "' + node.name + '"');
  }

  function deleteSelected() {
    if (!D.selected || D.selected === D.model) return;
    (function removeFrom(parent) {
      var i = parent.children.indexOf(D.selected);
      if (i >= 0) { parent.children.splice(i, 1); return true; }
      return (parent.children || []).some(removeFrom);
    })(D.model);
    var removed = D.selected;
    D.selected = null;
    render();
    commit(null, removed);
  }

  function select(node) {
    D.selected = node;
    // refresh selection outlines
    [].forEach.call(D.canvas.querySelectorAll('.d-comp'), function (el) {
      el.classList.toggle('selected', el._node === node);
    });
    renderInspector();
    D.onSelect(node);
  }

  function commit(added, removed) {
    D.onChange(getText(), { added: added, removed: removed, selected: D.selected });
  }

  /* ---------- object inspector ---------- */

  function renderInspector() {
    var host = D.inspector;
    host.innerHTML = '';
    var node = D.selected || D.model;
    if (!node) { host.innerHTML = '<div class="hint">Select a component to edit its properties.</div>'; return; }

    var header = document.createElement('div');
    header.className = 'insp-header';
    header.textContent = (node.name || node.type) + '  :  ' + node.type;
    host.appendChild(header);

    var tbl = document.createElement('div');
    tbl.className = 'insp-table';

    var isForm = node === D.model;
    if (!isForm) row(tbl, node, 'Name', 'name');
    if (!isForm) GEOMETRY.forEach(function (k) { row(tbl, node, k, 'prop'); });

    var schema = isForm ? SCHEMA._form : (SCHEMA[node.type] || []);
    schema.forEach(function (k) { row(tbl, node, k, 'prop'); });

    // any other existing props not already shown
    Object.keys(node.properties).forEach(function (k) {
      if (GEOMETRY.indexOf(k) >= 0 || schema.indexOf(k) >= 0) return;
      row(tbl, node, k, 'prop');
    });

    host.appendChild(tbl);
  }

  function updateInspectorGeometry() {
    // live-update the L/T/W/H fields during drag without a full rebuild
    ['Left', 'Top', 'Width', 'Height'].forEach(function (k) {
      var inp = D.inspector.querySelector('[data-prop="' + k + '"]');
      if (inp && D.selected) inp.value = D.selected.properties[k] || '';
    });
  }

  function row(tbl, node, key, kind) {
    var r = document.createElement('div'); r.className = 'insp-row';
    var lab = document.createElement('div'); lab.className = 'insp-key'; lab.textContent = key;
    var valWrap = document.createElement('div'); valWrap.className = 'insp-val';

    var current = kind === 'name' ? (node.name || '') : (node.properties[key] != null ? node.properties[key] : '');

    var input;
    if (BOOLS[key]) {
      input = document.createElement('select');
      ['False', 'True'].forEach(function (o) { var op = document.createElement('option'); op.value = o; op.textContent = o; input.appendChild(op); });
      input.value = /^true$/i.test(String(current)) ? 'True' : 'False';
    } else if (MULTILINE[key]) {
      input = document.createElement('textarea');
      input.rows = 3;
      input.value = current;
    } else {
      input = document.createElement('input');
      input.type = 'text';
      input.value = current;
    }
    input.className = 'insp-input';
    if (kind === 'prop') input.dataset.prop = key;

    function apply() {
      if (kind === 'name') {
        node.name = input.value.replace(/[^\w]/g, '');
      } else {
        if (input.value === '' && GEOMETRY.indexOf(key) < 0 && node.properties[key] === undefined) return;
        node.properties[key] = input.value;
      }
      // re-render just the canvas element for this node and the title
      render();
      // keep focus in the same field after re-render
      var again = D.inspector.querySelector((kind === 'name' ? '.insp-row .insp-input' : '[data-prop="' + key + '"]'));
      commit();
    }
    input.addEventListener('change', apply);
    if (input.tagName === 'INPUT') input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { apply(); } });

    valWrap.appendChild(input);
    r.appendChild(lab); r.appendChild(valWrap);
    tbl.appendChild(r);
  }

  window.Designer = {
    init: init, load: load, setFromText: setFromText, getText: getText,
    deleteSelected: deleteSelected,
    get model() { return D.model; },
  };
})();

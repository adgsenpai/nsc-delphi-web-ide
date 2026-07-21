/*
 * DFM parser + browser renderer (per the technical paper, section 13).
 * Parses text-format .dfm into a JSON tree, then maps Delphi components to
 * absolutely-positioned HTML elements for a live form preview.
 * Exposed as window.DFM.parse(text) and window.DFM.render(node, container).
 */
(function () {
  'use strict';

  function decodeString(v) {
    // '...''...' fragments, #NN char codes, joined by +
    var out = '';
    var i = 0, n = v.length;
    while (i < n) {
      var c = v[i];
      if (c === "'") {
        i++;
        while (i < n) {
          if (v[i] === "'") {
            if (v[i + 1] === "'") { out += "'"; i += 2; continue; }
            i++; break;
          }
          out += v[i]; i++;
        }
      } else if (c === '#') {
        i++;
        var code = '';
        if (v[i] === '$') { i++; while (i < n && /[0-9a-fA-F]/.test(v[i])) { code += v[i]; i++; }
          out += String.fromCharCode(parseInt(code, 16) || 32); }
        else { while (i < n && /[0-9]/.test(v[i])) { code += v[i]; i++; }
          out += String.fromCharCode(parseInt(code, 10) || 32); }
      } else {
        i++; // whitespace / '+'
      }
    }
    return out;
  }

  function isStringVal(s) { return s && (s[0] === "'" || s[0] === '#'); }

  function parse(text) {
    var lines = text.split(/\r?\n/);
    var idx = 0;

    function cur() { return idx < lines.length ? lines[idx].trim() : ''; }

    function readValue(first) {
      var v = first.trim();

      if (v === '(') { // string list
        var items = [];
        idx++;
        while (idx < lines.length) {
          var l = cur();
          if (l === ')') break;
          if (l.slice(-1) === ')') { l = l.slice(0, -1).trim(); if (isStringVal(l)) items.push(decodeString(l)); break; }
          if (isStringVal(l)) items.push(decodeString(l));
          idx++;
        }
        return items.join('\n');
      }
      if (v === '{') { // binary blob -> skip
        while (idx < lines.length && cur().slice(-1) !== '}') idx++;
        return '';
      }
      if (v === '<') { // collection -> skip
        while (idx < lines.length && cur() !== '>' && cur().slice(-1) !== '>') idx++;
        return '';
      }
      if (isStringVal(v)) {
        while (v.slice(-1) === '+' && idx + 1 < lines.length) { idx++; v += lines[idx].trim(); }
        return decodeString(v);
      }
      return v; // number / boolean / identifier / [set]
    }

    function parseObject(headerLine) {
      var m = /^(?:object|inherited|inline)\s+(?:([A-Za-z_]\w*)\s*:\s*)?([A-Za-z_][\w.]*)/i.exec(headerLine.trim());
      var node = { name: m && m[1] ? m[1] : '', type: m ? m[2] : 'TUnknown', properties: {}, children: [] };
      idx++;
      while (idx < lines.length) {
        var l = cur();
        if (l === '') { idx++; continue; }
        if (l.toLowerCase() === 'end') { idx++; break; }
        if (/^(object|inherited|inline)\s+/i.test(l)) {
          node.children.push(parseObject(l));
          continue;
        }
        var eq = l.indexOf('=');
        if (eq > 0) {
          var prop = l.slice(0, eq).trim();
          var rest = l.slice(eq + 1);
          idx++;
          var val = readValue(rest);
          node.properties[prop] = val;
          continue;
        }
        idx++;
      }
      return node;
    }

    // find the root object line
    while (idx < lines.length && !/^(object|inherited)\s+/i.test(cur())) idx++;
    if (idx >= lines.length) return null;
    return parseObject(cur());
  }

  // Map a Delphi component type to a preview element (paper section 13.2).
  function renderNode(node) {
    var p = node.properties;
    var t = (node.type || '').toLowerCase();
    var el;

    function num(key, dflt) { var v = parseInt(p[key], 10); return isNaN(v) ? dflt : v; }
    function boolp(key) { return String(p[key]).toLowerCase() === 'true'; }

    switch (t) {
      case 'tbutton':
      case 'tbitbtn':
        el = document.createElement('button');
        el.className = 'dfm-btn';
        el.textContent = p.Caption || node.name;
        break;
      case 'tlabel':
      case 'tstatictext':
        el = document.createElement('div');
        el.className = 'dfm-label';
        el.textContent = p.Caption != null ? p.Caption : node.name;
        break;
      case 'tedit':
      case 'tlabelededit':
        el = document.createElement('input');
        el.className = 'dfm-input';
        el.value = p.Text || '';
        if (boolp('ReadOnly')) el.readOnly = true;
        break;
      case 'tmemo':
        el = document.createElement('textarea');
        el.className = 'dfm-memo';
        el.value = p['Lines.Strings'] || '';
        break;
      case 'tcheckbox':
        el = document.createElement('label');
        el.className = 'dfm-check';
        el.innerHTML = '<input type="checkbox"' + (boolp('Checked') ? ' checked' : '') + '> <span></span>';
        el.querySelector('span').textContent = p.Caption || node.name;
        break;
      case 'tradiobutton':
        el = document.createElement('label');
        el.className = 'dfm-check';
        el.innerHTML = '<input type="radio"' + (boolp('Checked') ? ' checked' : '') + '> <span></span>';
        el.querySelector('span').textContent = p.Caption || node.name;
        break;
      case 'tcombobox':
        el = document.createElement('select');
        el.className = 'dfm-input';
        (p['Items.Strings'] || '').split('\n').forEach(function (s) {
          if (s === '') return;
          var o = document.createElement('option'); o.textContent = s; el.appendChild(o);
        });
        break;
      case 'tlistbox':
        el = document.createElement('select');
        el.className = 'dfm-list';
        el.multiple = true;
        el.size = 4;
        (p['Items.Strings'] || '').split('\n').forEach(function (s) {
          if (s === '') return;
          var o = document.createElement('option'); o.textContent = s; el.appendChild(o);
        });
        break;
      case 'tpanel':
        el = document.createElement('div');
        el.className = 'dfm-panel';
        if (p.Caption) { var cap = document.createElement('div'); cap.className = 'dfm-panel-cap'; cap.textContent = p.Caption; el.appendChild(cap); }
        break;
      case 'tgroupbox':
        el = document.createElement('fieldset');
        el.className = 'dfm-group';
        var lg = document.createElement('legend'); lg.textContent = p.Caption || node.name; el.appendChild(lg);
        break;
      case 'tstringgrid':
      case 'tdrawgrid':
      case 'tdbgrid': {
        el = document.createElement('div');
        el.className = 'dfm-grid';
        var cols = t === 'tdbgrid' ? 3 : (num('ColCount', 3));
        var rows = t === 'tdbgrid' ? 3 : (num('RowCount', 3));
        var tbl = document.createElement('table');
        tbl.className = 'dfm-grid-tbl';
        for (var r = 0; r < Math.min(rows, 6); r++) {
          var tr = document.createElement('tr');
          for (var cc = 0; cc < Math.min(cols, 6); cc++) {
            var cell = document.createElement(r === 0 ? 'th' : 'td');
            cell.textContent = r === 0 ? (t === 'tdbgrid' ? 'Field' + (cc + 1) : 'Col' + (cc + 1)) : '';
            tr.appendChild(cell);
          }
          tbl.appendChild(tr);
        }
        el.appendChild(tbl);
        break;
      }
      default:
        el = document.createElement('div');
        el.className = 'dfm-unknown';
        el.textContent = node.type + (node.name ? ' (' + node.name + ')' : '');
    }

    el.style.position = 'absolute';
    el.style.left = num('Left', 0) + 'px';
    el.style.top = num('Top', 0) + 'px';
    var w = num('Width', NaN), h = num('Height', NaN);
    if (!isNaN(w)) el.style.width = w + 'px';
    if (!isNaN(h)) el.style.height = h + 'px';
    if (boolp('Enabled') === false && p.Enabled != null) el.setAttribute('disabled', 'disabled');

    // recurse into container children, offsetting for group-box header space
    var childOffX = t === 'tgroupbox' ? 2 : 0;
    var childOffY = t === 'tgroupbox' ? 14 : (t === 'tpanel' && p.Caption ? 0 : 0);
    for (var i = 0; i < node.children.length; i++) {
      var childEl = renderNode(node.children[i]);
      childEl.style.left = (parseInt(childEl.style.left, 10) + childOffX) + 'px';
      childEl.style.top = (parseInt(childEl.style.top, 10) + childOffY) + 'px';
      el.appendChild(childEl);
    }
    return el;
  }

  function render(node, container) {
    container.innerHTML = '';
    if (!node) {
      container.innerHTML = '<div class="hint">Could not parse this DFM file.</div>';
      return;
    }
    var p = node.properties;
    var cw = parseInt(p.ClientWidth, 10) || parseInt(p.Width, 10) || 320;
    var ch = parseInt(p.ClientHeight, 10) || parseInt(p.Height, 10) || 240;

    var frame = document.createElement('div');
    frame.className = 'dfm-form';

    var titlebar = document.createElement('div');
    titlebar.className = 'dfm-titlebar';
    titlebar.innerHTML = '<span class="dfm-dot r"></span><span class="dfm-dot y"></span><span class="dfm-dot g"></span>';
    var tcap = document.createElement('span');
    tcap.className = 'dfm-title-caption';
    tcap.textContent = p.Caption || node.name || 'Form';
    titlebar.appendChild(tcap);

    var client = document.createElement('div');
    client.className = 'dfm-client';
    client.style.width = cw + 'px';
    client.style.height = ch + 'px';

    for (var i = 0; i < node.children.length; i++) {
      client.appendChild(renderNode(node.children[i]));
    }

    frame.appendChild(titlebar);
    frame.appendChild(client);
    container.appendChild(frame);
  }

  /* ---------- serialize model -> DFM text (for the visual designer) ---------- */

  function quote(s) { return "'" + String(s).replace(/'/g, "''") + "'"; }

  // Classify a property so it serializes with the right DFM syntax.
  function classify(key, val) {
    if (/^On[A-Z]/.test(key)) return 'event';
    if (/\.Strings$/i.test(key)) return 'stringlist';
    if (/^(Left|Top|Width|Height|ClientWidth|ClientHeight|ColCount|RowCount|FixedRows|FixedCols|ItemIndex|DefaultColWidth|Tag|BorderWidth|Position|Min|Max|Interval)$/i.test(key)) return 'int';
    if (/^(Checked|Enabled|Visible|ReadOnly|TabStop|Default|Cancel|Active|Connected)$/i.test(key)) return 'bool';
    var v = String(val);
    if (/^-?\d+$/.test(v)) return 'int';
    if (/^(True|False)$/i.test(v)) return 'bool';
    if (/^\[.*\]$/.test(v)) return 'set';
    return 'string';
  }

  function serializeNode(node, indent) {
    var pad = '  '.repeat(indent);
    var pad2 = '  '.repeat(indent + 1);
    var out = pad + 'object ' + (node.name ? node.name + ': ' : '') + node.type + '\n';
    Object.keys(node.properties).forEach(function (key) {
      var val = node.properties[key];
      var kind = classify(key, val);
      if (kind === 'event' || kind === 'bool' || kind === 'set') {
        out += pad2 + key + ' = ' + val + '\n';
      } else if (kind === 'int') {
        out += pad2 + key + ' = ' + (String(val).trim() === '' ? '0' : val) + '\n';
      } else if (kind === 'stringlist') {
        var items = String(val).split('\n');
        if (items.length === 1) out += pad2 + key + ' = (' + '\n' + pad2 + '  ' + quote(items[0]) + ')\n';
        else {
          out += pad2 + key + ' = (\n';
          items.forEach(function (it) { out += pad2 + '  ' + quote(it) + '\n'; });
          out += pad2 + ')\n';
        }
      } else {
        out += pad2 + key + ' = ' + quote(val) + '\n';
      }
    });
    (node.children || []).forEach(function (ch) { out += serializeNode(ch, indent + 1); });
    out += pad + 'end\n';
    return out;
  }

  function serialize(node) { return node ? serializeNode(node, 0) : ''; }

  window.DFM = { parse: parse, render: render, serialize: serialize, classify: classify };
})();

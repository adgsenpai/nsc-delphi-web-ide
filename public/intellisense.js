/*
 * Lightweight IntelliSense for the Pascal editor.
 * Word completion for keywords, types, RTL/shim routines and identifiers found
 * in the current buffer, plus member completion after "." on known controls.
 * Keyboard: Up/Down to move, Enter/Tab to accept, Esc to dismiss.
 */
(function () {
  'use strict';

  var KEYWORDS = ('begin end if then else for to downto do while repeat until case of ' +
    'function procedure var const type record class array string set with try except finally ' +
    'raise unit interface implementation uses program library and or not div mod xor shl shr ' +
    'nil true false inherited constructor destructor property published private protected public ' +
    'override virtual out inline packed').split(' ');

  var TYPES = ('Integer Cardinal Boolean Byte Word LongInt Int64 Real Double Single Char String ' +
    'AnsiString Pointer Variant TObject TForm TButton TLabel TEdit TMemo TPanel TCheckBox TRadioButton ' +
    'TComboBox TListBox TGroupBox TStringGrid TDBGrid TStringList TList TDateTime TextFile').split(' ');

  var ROUTINES = ('WriteLn Write ReadLn Read Length SetLength Copy Pos Delete Insert Inc Dec Ord Chr ' +
    'Abs Sqr Sqrt Round Trunc Random Randomize High Low IntToStr StrToInt StrToIntDef FloatToStr ' +
    'StrToFloat StrToFloatDef UpperCase LowerCase Trim Format AssignFile Reset Rewrite Append CloseFile ' +
    'Eof ShowMessage MessageDlg InputBox SizeOf FileExists Application').split(' ');

  // Member suggestions offered after a "." on an object.
  var MEMBERS = ('Caption Text Lines Items Cells Checked Enabled Visible ItemIndex Count Add Clear ' +
    'Delete Strings ColCount RowCount FixedRows LoadFromFile SaveToFile Show Close Free ' +
    'SetFocus Left Top Width Height').split(' ');

  var IS = { ta: null, box: null, items: [], sel: 0, open: false, mirror: null };

  function init(opts) {
    IS.ta = opts.textarea;
    IS.box = opts.box;
    IS.ta.addEventListener('input', onInput);
    IS.ta.addEventListener('keydown', onKeydown, true);
    IS.ta.addEventListener('blur', function () { setTimeout(hide, 120); });
    IS.ta.addEventListener('scroll', hide);
  }

  function currentWord() {
    var pos = IS.ta.selectionStart;
    var text = IS.ta.value.slice(0, pos);
    var m = /([A-Za-z_]\w*)$/.exec(text);
    var afterDot = /\.([A-Za-z_]\w*)?$/.test(text);
    return { word: m ? m[1] : '', start: m ? pos - m[1].length : pos, afterDot: afterDot };
  }

  function bufferIdentifiers(exclude) {
    var seen = {}, out = [];
    var re = /[A-Za-z_]\w{2,}/g, m;
    var text = IS.ta.value;
    while ((m = re.exec(text))) {
      var w = m[0];
      if (w === exclude || seen[w]) continue;
      seen[w] = 1; out.push(w);
      if (out.length > 400) break;
    }
    return out;
  }

  function onInput() {
    var cw = currentWord();
    if (cw.afterDot) {
      var frag = cw.word.toLowerCase();
      var list = MEMBERS.filter(function (x) { return x.toLowerCase().indexOf(frag) === 0; });
      return show(list, cw);
    }
    if (!cw.word || cw.word.length < 2) return hide();
    var frag2 = cw.word.toLowerCase();
    var pool = KEYWORDS.concat(TYPES, ROUTINES, bufferIdentifiers(cw.word));
    var seen = {}, matches = [];
    for (var i = 0; i < pool.length; i++) {
      var w = pool[i];
      if (seen[w.toLowerCase()]) continue;
      if (w.toLowerCase().indexOf(frag2) === 0 && w.toLowerCase() !== frag2) {
        seen[w.toLowerCase()] = 1; matches.push(w);
        if (matches.length >= 12) break;
      }
    }
    show(matches, cw);
  }

  function show(list, cw) {
    if (!list.length) return hide();
    IS.items = list; IS.sel = 0; IS.replaceStart = cw.start; IS.replaceLen = cw.word.length;
    IS.box.innerHTML = '';
    list.forEach(function (w, i) {
      var d = document.createElement('div');
      d.className = 'ac-item' + (i === 0 ? ' sel' : '');
      d.textContent = w;
      d.addEventListener('mousedown', function (e) { e.preventDefault(); accept(i); });
      IS.box.appendChild(d);
    });
    var pos = caretCoords();
    IS.box.style.left = pos.x + 'px';
    IS.box.style.top = pos.y + 'px';
    IS.box.hidden = false;
    IS.open = true;
  }

  function hide() { IS.open = false; IS.box.hidden = true; }

  function move(delta) {
    IS.sel = (IS.sel + delta + IS.items.length) % IS.items.length;
    [].forEach.call(IS.box.children, function (c, i) { c.classList.toggle('sel', i === IS.sel); });
    var selEl = IS.box.children[IS.sel];
    if (selEl) selEl.scrollIntoView({ block: 'nearest' });
  }

  function accept(i) {
    if (typeof i === 'number') IS.sel = i;
    var word = IS.items[IS.sel];
    var v = IS.ta.value;
    var start = IS.replaceStart, end = IS.replaceStart + IS.replaceLen;
    IS.ta.value = v.slice(0, start) + word + v.slice(end);
    IS.ta.selectionStart = IS.ta.selectionEnd = start + word.length;
    hide();
    IS.ta.dispatchEvent(new Event('input'));
  }

  function onKeydown(e) {
    if (!IS.open) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
    else if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); accept(); }
    else if (e.key === 'Escape') { e.preventDefault(); hide(); }
  }

  // Measure caret pixel position via a mirror element.
  function caretCoords() {
    var ta = IS.ta;
    if (!IS.mirror) {
      IS.mirror = document.createElement('div');
      IS.mirror.className = 'ac-mirror';
      ta.parentNode.appendChild(IS.mirror);
    }
    var mir = IS.mirror;
    var cs = getComputedStyle(ta);
    ['fontFamily', 'fontSize', 'lineHeight', 'paddingTop', 'paddingLeft', 'paddingRight', 'borderWidth', 'letterSpacing', 'whiteSpace', 'tabSize'].forEach(function (k) {
      mir.style[k] = cs[k];
    });
    mir.style.width = ta.clientWidth + 'px';
    var upto = ta.value.slice(0, ta.selectionStart);
    mir.textContent = upto;
    var marker = document.createElement('span');
    marker.textContent = '​';
    mir.appendChild(marker);
    var x = marker.offsetLeft - ta.scrollLeft;
    var y = marker.offsetTop - ta.scrollTop + parseInt(cs.lineHeight, 10);
    // clamp within editor
    x = Math.min(x, ta.clientWidth - 160);
    return { x: Math.max(0, x), y: y };
  }

  window.Intellisense = { init: init };
})();

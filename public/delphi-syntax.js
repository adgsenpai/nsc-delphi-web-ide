/*
 * Delphi / Object Pascal syntax highlighter.
 * Tokenizes source into spans; escapes HTML so it is safe to inject.
 * Exposed as window.DelphiSyntax.highlight(text) -> HTML string.
 */
(function () {
  'use strict';

  // Reserved words / statements (case-insensitive in Pascal).
  var KEYWORDS = [
    'and','array','as','asm','begin','case','class','const','constructor','destructor',
    'dispinterface','div','do','downto','else','end','except','exports','file','finalization',
    'finally','for','function','goto','if','implementation','in','inherited','initialization',
    'inline','interface','is','label','library','mod','nil','not','object','of','or','out',
    'packed','procedure','program','property','raise','record','repeat','resourcestring','set',
    'shl','shr','string','then','threadvar','to','try','type','unit','until','uses','var',
    'while','with','xor','private','protected','public','published','automated','try',
    'finally','override','virtual','abstract','overload','reintroduce','default','read','write',
    'stored','implements','message','static','sealed','strict','operator','helper'
  ];

  // Common types and built-in identifiers, highlighted distinctly.
  var TYPES = [
    'integer','cardinal','boolean','byte','shortint','smallint','word','longint','longword',
    'int64','uint64','single','double','extended','real','currency','char','ansichar','widechar',
    'ansistring','widestring','unicodestring','shortstring','pchar','pointer','variant','tobject',
    'tclass','tstring','tstrings','tstringlist','tlist','tform','tbutton','tedit','tlabel','tmemo',
    'tpanel','tcheckbox','tcombobox','tlistbox','tradiobutton','tgroupbox','tdatetime','text'
  ];

  // Frequently used routines from System / SysUtils.
  var BUILTINS = [
    'writeln','write','readln','read','length','setlength','copy','pos','delete','insert',
    'inc','dec','ord','chr','abs','sqr','sqrt','round','trunc','random','randomize','high','low',
    'inttostr','strtoint','strtointdef','floattostr','strtofloat','strtofloatdef','uppercase',
    'lowercase','trim','format','assign','assignfile','reset','rewrite','closefile','eof',
    'showmessage','messagedlg','sizeof','new','dispose','getmem','freemem','exit','break','continue',
    'val','concat','result','true','false','application'
  ];

  var kwSet = toSet(KEYWORDS), tySet = toSet(TYPES), biSet = toSet(BUILTINS);

  function toSet(arr) {
    var s = Object.create(null);
    for (var i = 0; i < arr.length; i++) s[arr[i]] = true;
    return s;
  }

  function esc(s) {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function span(cls, text) {
    return '<span class="t-' + cls + '">' + esc(text) + '</span>';
  }

  function highlight(src) {
    var out = '';
    var i = 0, n = src.length;
    while (i < n) {
      var c = src[i];

      // brace comment { ... }  (and {$DIRECTIVES})
      if (c === '{') {
        var j = src.indexOf('}', i);
        if (j < 0) j = n; else j++;
        var seg = src.slice(i, j);
        out += span(seg[1] === '$' ? 'directive' : 'comment', seg);
        i = j;
        continue;
      }

      // paren-star comment (* ... *)
      if (c === '(' && src[i + 1] === '*') {
        var k = src.indexOf('*)', i + 2);
        if (k < 0) k = n; else k += 2;
        out += span('comment', src.slice(i, k));
        i = k;
        continue;
      }

      // line comment //
      if (c === '/' && src[i + 1] === '/') {
        var e = src.indexOf('\n', i);
        if (e < 0) e = n;
        out += span('comment', src.slice(i, e));
        i = e;
        continue;
      }

      // string literal '...'  with '' escape
      if (c === "'") {
        var p = i + 1;
        while (p < n) {
          if (src[p] === "'") {
            if (src[p + 1] === "'") { p += 2; continue; }
            p++;
            break;
          }
          if (src[p] === '\n') break;
          p++;
        }
        out += span('string', src.slice(i, p));
        i = p;
        continue;
      }

      // char code #13 or #$0D
      if (c === '#') {
        var p2 = i + 1;
        if (src[p2] === '$') { p2++; while (p2 < n && /[0-9a-fA-F]/.test(src[p2])) p2++; }
        else while (p2 < n && /[0-9]/.test(src[p2])) p2++;
        out += span('string', src.slice(i, p2));
        i = p2;
        continue;
      }

      // hex number $1F
      if (c === '$') {
        var p3 = i + 1;
        while (p3 < n && /[0-9a-fA-F]/.test(src[p3])) p3++;
        out += span('number', src.slice(i, p3));
        i = p3;
        continue;
      }

      // decimal number
      if (/[0-9]/.test(c)) {
        var p4 = i;
        while (p4 < n && /[0-9.eE]/.test(src[p4])) {
          // stop on the '.' of a '..' range operator
          if (src[p4] === '.' && src[p4 + 1] === '.') break;
          p4++;
        }
        out += span('number', src.slice(i, p4));
        i = p4;
        continue;
      }

      // identifier / keyword
      if (/[A-Za-z_]/.test(c)) {
        var p5 = i + 1;
        while (p5 < n && /[A-Za-z0-9_]/.test(src[p5])) p5++;
        var word = src.slice(i, p5);
        var lw = word.toLowerCase();
        if (kwSet[lw]) out += span('keyword', word);
        else if (tySet[lw]) out += span('type', word);
        else if (biSet[lw]) out += span('builtin', word);
        else out += esc(word);
        i = p5;
        continue;
      }

      // punctuation / operators
      if (/[-+*/:=<>@^.,;()\[\]]/.test(c)) {
        out += span('op', c);
        i++;
        continue;
      }

      out += esc(c);
      i++;
    }
    return out;
  }

  window.DelphiSyntax = { highlight: highlight };
})();

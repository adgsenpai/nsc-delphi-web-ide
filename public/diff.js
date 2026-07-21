/*
 * Minimal line-level diff (LCS) for the inline agent-edit review.
 * Diff.lines(oldText, newText) -> [{ type:'ctx'|'add'|'del', text }]
 */
(function () {
  'use strict';

  function lines(a, b) {
    var al = String(a).split('\n');
    var bl = String(b).split('\n');
    var n = al.length, m = bl.length;

    // LCS length table (bottom-up).
    var dp = new Array(n + 1);
    for (var i = 0; i <= n; i++) { dp[i] = new Int32Array(m + 1); }
    for (i = n - 1; i >= 0; i--) {
      for (var j = m - 1; j >= 0; j--) {
        dp[i][j] = (al[i] === bl[j]) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }

    var out = [];
    i = 0; j = 0;
    while (i < n && j < m) {
      if (al[i] === bl[j]) { out.push({ type: 'ctx', text: al[i] }); i++; j++; }
      else if (dp[i + 1][j] >= dp[i][j + 1]) { out.push({ type: 'del', text: al[i] }); i++; }
      else { out.push({ type: 'add', text: bl[j] }); j++; }
    }
    while (i < n) { out.push({ type: 'del', text: al[i++] }); }
    while (j < m) { out.push({ type: 'add', text: bl[j++] }); }
    return out;
  }

  function stats(parts) {
    var added = 0, removed = 0;
    parts.forEach(function (p) { if (p.type === 'add') added++; else if (p.type === 'del') removed++; });
    return { added: added, removed: removed, changed: added + removed > 0 };
  }

  window.Diff = { lines: lines, stats: stats };
})();

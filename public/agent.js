/*
 * AI agent chat panel. Talks to the backend /api/agent (local Ollama, or
 * Anthropic when a key is configured). Optionally includes the current file
 * as context. Renders fenced code blocks with an "Insert" action.
 */
(function () {
  'use strict';

  var A = { log: null, input: null, provider: null, messages: [], includeFile: false,
    getContext: function () { return Promise.resolve({ files: [], projectFiles: [] }); },
    onInsert: function () {}, onReview: function () {}, currentPath: function () { return null; } };

  function init(opts) {
    A.log = opts.log; A.input = opts.input; A.provider = opts.provider;
    A.getContext = opts.getContext || function () { return Promise.resolve({ files: [], projectFiles: [] }); };
    A.onInsert = opts.onInsert || function () {};
    A.onReview = opts.onReview || function () { return Promise.resolve(); };
    A.currentPath = opts.currentPath || function () { return null; };

    opts.sendBtn.addEventListener('click', send);
    A.input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); send(); }
    });
    opts.useFileBtn.addEventListener('click', function () {
      A.includeFile = !A.includeFile;
      opts.useFileBtn.classList.toggle('on', A.includeFile);
      opts.useFileBtn.textContent = A.includeFile ? 'project files included ✓' : 'include project files';
    });

    fetch('/api/agent/info').then(function (r) { return r.json(); })
      .then(function (j) { A.provider.textContent = j.provider + ' · ' + j.model; })
      .catch(function () { A.provider.textContent = 'agent offline'; });

    greeting();
  }

  function greeting() {
    addMsg('assistant', 'Hi! I\'m your Delphi/Pascal helper. I can explain concepts, fix ' +
      'errors, and **edit your code, forms and OOP units** — for a form I update both the ' +
      '`.pas` and the `.dfm`. Changes appear as an inline diff you **Accept or Decline**. ' +
      'Tip: turn on **include project files** so I can see your open file and its form pair.');
  }

  function send() {
    var text = A.input.value.trim();
    if (!text) return;
    A.input.value = '';
    addMsg('user', text);
    A.messages.push({ role: 'user', content: text });

    var thinking = addMsg('assistant', '…thinking…', true);
    var ctxPromise = A.includeFile ? A.getContext() : Promise.resolve({ files: [], projectFiles: [] });
    ctxPromise.then(function (ctx) {
      return fetch('/api/agent', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: A.messages,
          contextFiles: ctx.files || [],
          projectFiles: ctx.projectFiles || [],
          currentPath: A.currentPath(),
        }),
      });
    }).then(function (r) { return r.json(); }).then(function (j) {
      thinking.remove();
      if (!j.ok) { addMsg('assistant', '⚠️ ' + (j.error || 'Agent error')); return; }
      addMsg('assistant', j.reply);
      A.messages.push({ role: 'assistant', content: j.reply });
    }).catch(function (e) {
      thinking.remove();
      addMsg('assistant', '⚠️ ' + e.message);
    });
  }

  function addMsg(role, text, transient) {
    var wrap = document.createElement('div');
    wrap.className = 'msg ' + role + (transient ? ' transient' : '');
    wrap.appendChild(renderContent(text));
    A.log.appendChild(wrap);
    A.log.scrollTop = A.log.scrollHeight;
    return wrap;
  }

  // Minimal renderer: fenced ```code``` blocks + **bold**, else plain text.
  // A code block whose info line is `file:<path>` becomes a create/apply action.
  function renderContent(text) {
    var frag = document.createDocumentFragment();
    var parts = String(text).split(/```/);
    parts.forEach(function (chunk, i) {
      if (i % 2 === 1) {
        var nl = chunk.indexOf('\n');
        var info = (nl >= 0 ? chunk.slice(0, nl) : '').trim();
        var body = (nl >= 0 ? chunk.slice(nl + 1) : chunk).replace(/\s+$/, '');
        var fileMatch = /^file:\s*(.+)$/i.exec(info);
        if (fileMatch) frag.appendChild(fileBlock(fileMatch[1].trim(), body));
        else frag.appendChild(codeBlock(body));
      } else if (chunk) {
        var p = document.createElement('div');
        p.className = 'msg-text';
        p.innerHTML = escapeHtml(chunk).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\n/g, '<br>');
        frag.appendChild(p);
      }
    });
    return frag;
  }

  function codeBlock(body) {
    var pre = document.createElement('pre'); pre.className = 'msg-code'; pre.textContent = body;
    var ins = document.createElement('button'); ins.className = 'msg-insert'; ins.textContent = 'Insert into editor';
    ins.addEventListener('click', function () { A.onInsert(pre.textContent); });
    var box = document.createElement('div'); box.className = 'msg-codebox';
    box.appendChild(pre); box.appendChild(ins);
    return box;
  }

  function fileBlock(filePath, body) {
    var box = document.createElement('div'); box.className = 'msg-codebox file-op';
    var head = document.createElement('div'); head.className = 'file-op-head';
    var isCurrent = A.currentPath() === filePath;
    head.textContent = '📄 ' + filePath + (isCurrent ? '  (current file)' : '');
    var pre = document.createElement('pre'); pre.className = 'msg-code'; pre.textContent = body;
    var btn = document.createElement('button'); btn.className = 'msg-insert file-apply';
    btn.textContent = 'Review changes ▸ Accept / Decline';
    btn.addEventListener('click', function () {
      A.onReview(filePath, body);
    });
    box.appendChild(head); box.appendChild(pre); box.appendChild(btn);
    return box;
  }

  function escapeHtml(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

  window.Agent = { init: init };
})();

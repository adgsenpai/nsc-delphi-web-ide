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

    refreshProviderLabel();
    initSettings();
    greeting();
  }

  function refreshProviderLabel() {
    fetch('/api/agent/info').then(function (r) { return r.json(); })
      .then(function (j) { A.provider.textContent = j.provider + ' · ' + j.model; })
      .catch(function () { A.provider.textContent = 'agent offline'; });
  }

  /* ---- settings dialog (provider / API keys / Ollama) ---- */

  function initSettings() {
    var dlg = document.getElementById('agent-cfg');
    var btn = document.getElementById('agent-settings-btn');
    if (!dlg || !btn) return;

    var el = function (id) { return document.getElementById(id); };
    var provider = el('cfg-provider');
    var status = el('cfg-status');
    var keysSet = { anthropic: false, openai: false };

    function setStatus(text, cls) {
      status.textContent = text || '';
      status.className = 'cfg-status' + (cls ? ' ' + cls : '');
    }

    function dimGroups() {
      var p = provider.value;
      el('cfg-group-ollama').classList.toggle('dim', p === 'anthropic' || p === 'openai');
      el('cfg-group-anthropic').classList.toggle('dim', p === 'ollama' || p === 'openai');
      el('cfg-group-openai').classList.toggle('dim', p === 'ollama' || p === 'anthropic');
    }
    provider.addEventListener('change', dimGroups);

    function open() {
      setStatus('');
      fetch('/api/agent/config').then(function (r) { return r.json(); }).then(function (c) {
        provider.value = c.provider || 'auto';
        el('cfg-ollama-url').value = c.ollamaUrl || '';
        el('cfg-ollama-model').value = c.ollamaModel || '';
        el('cfg-anthropic-model').value = c.anthropicModel || '';
        el('cfg-openai-url').value = c.openaiUrl || '';
        el('cfg-openai-model').value = c.openaiModel || '';
        keysSet.anthropic = !!c.anthropicKeySet;
        keysSet.openai = !!c.openaiKeySet;
        el('cfg-anthropic-key').value = '';
        el('cfg-anthropic-key').placeholder = keysSet.anthropic ? '••••••••  (saved — leave blank to keep)' : 'sk-ant-…';
        el('cfg-openai-key').value = '';
        el('cfg-openai-key').placeholder = keysSet.openai ? '••••••••  (saved — leave blank to keep)' : 'sk-…';
        dimGroups();
        dlg.hidden = false;
      }).catch(function (e) { setStatus('Could not load settings: ' + e.message, 'err'); dlg.hidden = false; });
    }

    function payload() {
      var body = {
        provider: provider.value,
        ollamaUrl: el('cfg-ollama-url').value.trim(),
        ollamaModel: el('cfg-ollama-model').value.trim(),
        anthropicModel: el('cfg-anthropic-model').value.trim(),
        openaiUrl: el('cfg-openai-url').value.trim(),
        openaiModel: el('cfg-openai-model').value.trim(),
      };
      // A blank key field means "keep the saved key" - only send when typed.
      var ak = el('cfg-anthropic-key').value.trim();
      var ok = el('cfg-openai-key').value.trim();
      if (ak) body.anthropicKey = ak;
      if (ok) body.openaiKey = ok;
      return body;
    }

    function save(thenTest) {
      setStatus(thenTest ? 'Saving & testing…' : 'Saving…');
      fetch('/api/agent/config', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload()),
      }).then(function (r) { return r.json(); }).then(function (c) {
        refreshProviderLabel();
        if (!thenTest) { dlg.hidden = true; return; }
        return fetch('/api/agent/test', { method: 'POST' })
          .then(function (r) { return r.json(); })
          .then(function (t) {
            setStatus((t.ok ? '✓ ' : '✕ ') + t.provider + ' · ' + t.model + ' — ' + (t.detail || (t.ok ? 'connected' : 'failed')), t.ok ? 'ok' : 'err');
          });
      }).catch(function (e) { setStatus('✕ ' + e.message, 'err'); });
    }

    btn.addEventListener('click', open);
    el('cfg-cancel').addEventListener('click', function () { dlg.hidden = true; });
    el('cfg-save').addEventListener('click', function () { save(false); });
    el('cfg-test').addEventListener('click', function () { save(true); });
    dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.hidden = true; });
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

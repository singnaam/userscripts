// ==UserScript==
// @name         WhatsApp 内部笔记
// @namespace    sinclair.whatsapp.notes
// @version      1.1.0
// @description  在 WhatsApp Web 为每个群/联系人做内部笔记，按聊天自动切换，本地保存
// @match        https://web.whatsapp.com/*
// @grant        GM_setValue
// @grant        GM_getValue
// @run-at       document-idle
// @updateURL    https://raw.githubusercontent.com/singnaam/userscripts/main/whatsapp-notes.user.js
// @downloadURL  https://raw.githubusercontent.com/singnaam/userscripts/main/whatsapp-notes.user.js
// ==/UserScript==

(function () {
  'use strict';

  // 笔记存在浏览器本地（Tampermonkey 存储），不上传、不发送给任何人
  const STORE_KEY = 'wa_notes_v1';
  const loadNotes = () => GM_getValue(STORE_KEY, {});
  const saveNotes = (n) => GM_setValue(STORE_KEY, n);

  let currentChat = '';

  // ---------- 识别当前打开的聊天 ----------
  function detectChatName() {
    // 方法1：左侧聊天列表中被选中的那一行（最可靠）
    const side = document.querySelector('#pane-side') || document;
    const selected = side.querySelector('[aria-selected="true"]');
    if (selected) {
      const t = selected.querySelector('span[title]');
      if (t && t.getAttribute('title').trim()) return t.getAttribute('title').trim();
    }
    // 方法2：主区域顶部标题，过滤掉状态文字（online/typing/最后上线等）
    const header = document.querySelector('#main header');
    if (!header) return '';
    const statusWords = /^(online|typing|recording|last seen|在线|正在输入|最后上线|点击此处|click here)/i;
    const candidates = [...header.querySelectorAll('span[title]')]
      .map((s) => s.getAttribute('title').trim())
      .filter((s) => s && !statusWords.test(s));
    // 聊天名通常是最靠前的一个；群成员列表那串带逗号的长串排除
    const name = candidates.find((s) => !s.includes(','));
    return name || candidates[0] || '';
  }

  // ---------- 面板 ----------
  function injectPanel() {
    if (document.getElementById('wa-notes-panel')) return;

    const panel = document.createElement('div');
    panel.id = 'wa-notes-panel';
    panel.style.cssText = [
      'position:fixed', 'top:76px', 'right:16px', 'width:300px', 'z-index:99999',
      'background:#fff', 'border:1px solid #d9d9d9', 'border-radius:10px',
      'box-shadow:0 4px 20px rgba(0,0,0,.18)',
      'font:14px/1.6 -apple-system,"Segoe UI","Microsoft YaHei",sans-serif', 'color:#1d2226',
    ].join(';');

    panel.innerHTML = `
      <div id="wan-header" style="display:flex;align-items:center;justify-content:space-between;padding:9px 12px;background:#075e54;color:#fff;border-radius:10px 10px 0 0;cursor:move;user-select:none">
        <b style="font-size:14px">📝 内部笔记</b>
        <span>
          <button id="wan-list" title="全部笔记" style="background:transparent;color:#fff;border:0;cursor:pointer;font-size:14px">☰</button>
          <button id="wan-fold" title="折叠/展开" style="background:transparent;color:#fff;border:0;cursor:pointer;font-size:15px;margin-left:4px">—</button>
        </span>
      </div>
      <div id="wan-body" style="padding:10px 12px">
        <div id="wan-chat" style="font-weight:700;color:#075e54;margin-bottom:6px;word-break:break-all">未打开聊天</div>
        <textarea id="wan-text" placeholder="为这个群/联系人写内部笔记，自动保存…" style="width:100%;height:160px;box-sizing:border-box;border:1px solid #ddd;border-radius:8px;padding:8px;font:14px/1.6 inherit;resize:vertical;outline:none"></textarea>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:6px">
          <span id="wan-status" style="color:#888;font-size:12px"></span>
          <button id="wan-clear" style="background:none;border:0;color:#b00020;cursor:pointer;font-size:12px">清空此笔记</button>
        </div>
        <div id="wan-all" style="display:none;margin-top:8px;border-top:1px solid #eee;padding-top:8px;max-height:240px;overflow:auto"></div>
      </div>`;

    document.body.appendChild(panel);

    const textEl = panel.querySelector('#wan-text');
    const statusEl = panel.querySelector('#wan-status');

    // 自动保存（停止输入 400ms 后）
    let timer = null;
    textEl.addEventListener('input', () => {
      if (!currentChat) return;
      statusEl.textContent = '保存中…';
      clearTimeout(timer);
      timer = setTimeout(() => {
        const notes = loadNotes();
        if (textEl.value.trim()) notes[currentChat] = textEl.value;
        else delete notes[currentChat];
        saveNotes(notes);
        statusEl.textContent = '已保存 ' + new Date().toLocaleTimeString();
      }, 400);
    });

    panel.querySelector('#wan-clear').onclick = () => {
      if (!currentChat || !confirm('清空「' + currentChat + '」的笔记？')) return;
      const notes = loadNotes();
      delete notes[currentChat];
      saveNotes(notes);
      textEl.value = '';
      statusEl.textContent = '已清空';
    };

    // 全部笔记列表
    const allEl = panel.querySelector('#wan-all');
    panel.querySelector('#wan-list').onclick = (e) => {
      e.stopPropagation();
      if (allEl.style.display !== 'none') { allEl.style.display = 'none'; return; }
      const notes = loadNotes();
      const names = Object.keys(notes);
      allEl.innerHTML = names.length
        ? names.map((n) =>
            `<div style="padding:6px 4px;border-bottom:1px solid #f0f0f0">
               <b style="color:#075e54">${n.replace(/</g, '&lt;')}</b>
               <div style="color:#555;font-size:13px;white-space:pre-wrap;word-break:break-word">${notes[n].replace(/</g, '&lt;')}</div>
             </div>`).join('') +
          '<button id="wan-export" style="margin-top:8px;background:#075e54;color:#fff;border:0;border-radius:6px;padding:5px 12px;cursor:pointer">导出全部笔记 (.txt)</button>'
        : '<span style="color:#888">还没有任何笔记</span>';
      allEl.style.display = '';
      const exp = allEl.querySelector('#wan-export');
      if (exp) exp.onclick = () => {
        const txt = names.map((n) => `【${n}】\n${notes[n]}`).join('\n\n');
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([txt], { type: 'text/plain;charset=utf-8' }));
        a.download = 'whatsapp-notes.txt';
        a.click();
        URL.revokeObjectURL(a.href);
      };
    };

    // 折叠/展开
    const foldBtn = panel.querySelector('#wan-fold');
    foldBtn.onclick = (e) => {
      e.stopPropagation();
      const body = panel.querySelector('#wan-body');
      const folded = body.style.display === 'none';
      body.style.display = folded ? '' : 'none';
      foldBtn.textContent = folded ? '—' : '＋';
      panel.style.width = folded ? '300px' : 'auto';
    };

    // 拖动
    const header = panel.querySelector('#wan-header');
    header.addEventListener('mousedown', (e) => {
      if (e.target.closest('button')) return;
      const rect = panel.getBoundingClientRect();
      const dx = e.clientX - rect.left, dy = e.clientY - rect.top;
      panel.style.left = rect.left + 'px';
      panel.style.top = rect.top + 'px';
      panel.style.right = 'auto';
      const move = (ev) => {
        panel.style.left = Math.max(0, Math.min(innerWidth - 80, ev.clientX - dx)) + 'px';
        panel.style.top = Math.max(0, Math.min(innerHeight - 40, ev.clientY - dy)) + 'px';
      };
      const up = () => {
        removeEventListener('mousemove', move);
        removeEventListener('mouseup', up);
      };
      addEventListener('mousemove', move);
      addEventListener('mouseup', up);
      e.preventDefault();
    });
  }

  // ---------- 监听聊天切换 ----------
  function tick() {
    injectPanel();
    const name = detectChatName();
    if (name && name !== currentChat) {
      currentChat = name;
      const panel = document.getElementById('wa-notes-panel');
      if (!panel) return;
      panel.querySelector('#wan-chat').textContent = name;
      panel.querySelector('#wan-text').value = loadNotes()[name] || '';
      panel.querySelector('#wan-status').textContent = loadNotes()[name] ? '已有笔记' : '';
    }
  }

  tick();
  setInterval(tick, 800);
})();

// Android WebView 宿主：与 Electron 同名的 ipcRenderer 适配层，走原生 MbNative 桥。
// 原生 invoke 返回 JSON 字符串，这里必须 JSON.parse 后交给调用方（否则 result.content / cfg.personas 全为 undefined）。
const { ipcRenderer } = (() => {
  if (window.MbNative && typeof window.MbNative.invoke === 'function') {
    const listeners = {};
    const parse = (raw) => {
      if (raw === undefined || raw === null) return null;
      if (typeof raw !== 'string') return raw;
      try { return JSON.parse(raw); } catch (e) { return raw; }
    };
    return {
      invoke: (channel, ...args) => {
        try { return Promise.resolve(parse(window.MbNative.invoke(channel, JSON.stringify(args || [])))); }
        catch (e) { return Promise.resolve({ error: String((e && e.message) || e) }); }
      },
      send: (channel, ...args) => {
        try { Promise.resolve(parse(window.MbNative.invoke(channel, JSON.stringify(args || [])))); } catch (e) {}
      },
      on: (channel, cb) => {
        (listeners[channel] = listeners[channel] || []).push(cb);
        return () => { listeners[channel] = (listeners[channel] || []).filter(f => f !== cb); };
      },
      removeListener: (channel, cb) => {
        listeners[channel] = (listeners[channel] || []).filter(f => f !== cb);
      }
    };
  }
  return { invoke: async () => ({}), send: () => {}, on: () => {}, removeListener: () => {} };
})();

// ============================================================
// 全局状态
// ============================================================
let lastUrl = location.href;
let lastSurveyCode = null;
let lastQuestionIndex = 0;
let gcCheckedThisSession = false;
let exchangeAttempted = false;
let highValueNotified = new Set();   // 记录已通知过的高价值问卷 id
let monitorTimer = null;
let templateList = [];                // 本地缓存，来自主进程
let lastActiveInput = null;           // 最近聚焦的可编辑元素（供 AI/模板插入使用）
let lastValidSelection = null;        // 最近一次有效选区（点击悬浮按钮会 blur 导致选区丢失，必须提前缓存）

// ============================================================
// 选区缓存（v1.0.20）
// 覆盖 window.getSelection() / document.getSelection() 与同源 iframe 内选区；
// 在 mouseup / selectionchange / keyup / touchend / mousedown 捕获阶段刷新，
// 保证点击悬浮按钮前（blur 之前）已缓存最近有效选区。
// ============================================================
const MB_SELECTION_MAX_AGE = 30 * 60 * 1000;

function readActiveSelection() {
  const wins = [window];
  try {
    for (const f of document.querySelectorAll('iframe')) {
      try { if (f.contentWindow && f.contentDocument) wins.push(f.contentWindow); } catch (e) {}
    }
  } catch (e) {}
  for (const w of wins) {
    try {
      const sel = (w.getSelection && w.getSelection()) || (w.document && w.document.getSelection && w.document.getSelection());
      if (!sel || sel.isCollapsed || sel.rangeCount < 1) continue;
      const text = String(sel.toString() || '').trim();
      if (!text) continue;
      let html = '';
      try {
        const div = document.createElement('div');
        div.appendChild(sel.getRangeAt(0).cloneContents());
        html = div.innerHTML;
      } catch (e) {}
      return { text, html, at: Date.now(), fromIframe: w !== window };
    } catch (e) {}
  }
  return null;
}

function cacheSelectionIfValid() {
  const found = readActiveSelection();
  if (found) lastValidSelection = found;
  return found;
}

function getEffectiveSelection() {
  const live = cacheSelectionIfValid();
  if (live) return live;
  if (lastValidSelection && (Date.now() - lastValidSelection.at) < MB_SELECTION_MAX_AGE) return lastValidSelection;
  return null;
}

for (const evt of ['mouseup', 'keyup', 'touchend', 'selectionchange', 'mousedown']) {
  document.addEventListener(evt, () => cacheSelectionIfValid(), true);
}

// 模板对象归一化：兼容 title / name / content / text / body / 纯字符串，显示名回退到标题或内容首行
function normalizeTemplate(t) {
  if (typeof t === 'string') {
    const content = t;
    return { title: (content.split(/\r?\n/)[0] || '').trim().slice(0, 30) || '未命名模板', content };
  }
  const content = String((t && (t.content ?? t.text ?? t.body)) || '');
  const rawTitle = String((t && (t.title ?? t.name)) || '').trim();
  const firstLine = (content.split(/\r?\n/)[0] || '').trim().slice(0, 30);
  return { title: rawTitle || firstLine || '未命名模板', content };
}

// 跟踪页面上最近聚焦的输入框/文本域/contenteditable。
// 关键点：弹窗打开后焦点会离开输入框，必须靠 focusin 记住用户真正想填入的目标，
// 否则 document.activeElement 会指向弹窗按钮，导致「插入到页面」失效。
document.addEventListener('focusin', (e) => {
  const el = e.target;
  if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) {
    lastActiveInput = el;
  }
}, true);

// 统一插入：优先当前聚焦的可编辑元素，其次回退到最近聚焦的输入框。
function insertTextIntoActive(text) {
  const ae = document.activeElement;
  let target = null;
  if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.isContentEditable)) target = ae;
  else if (lastActiveInput && document.contains(lastActiveInput)) target = lastActiveInput;
  if (!target) return false;

  if (target.isContentEditable) {
    target.focus();
    const sel = window.getSelection();
    if (sel && sel.rangeCount && target.contains(sel.anchorNode)) {
      const range = sel.getRangeAt(0);
      range.deleteContents();
      range.insertNode(document.createTextNode(text));
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
    } else {
      target.textContent = (target.textContent || '') + text;
    }
  } else {
    const start = (typeof target.selectionStart === 'number') ? target.selectionStart : target.value.length;
    const end = (typeof target.selectionEnd === 'number') ? target.selectionEnd : target.value.length;
    target.focus();
    target.value = target.value.substring(0, start) + text + target.value.substring(end);
    const pos = start + text.length;
    try { target.setSelectionRange(pos, pos); } catch (e) { /* 某些 input 类型不支持 */ }
  }
  target.dispatchEvent(new Event('input', { bubbles: true }));
  target.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}

// ============================================================
// 启动
// ============================================================
window.addEventListener('DOMContentLoaded', () => {
  try { injectFloatingButtons(); }
  catch (e) { console.error('[MB] 悬浮工具栏初始化失败:', e); showToast('工具栏初始化失败：' + e.message, 'error'); }
  checkAndAutoOpen();
  startUrlWatcher();
  startSurveyResultDetector();
  removeLotteryIfNeeded();
  scheduleGCCheck();
  runCustomScript();
  startAttentionDetector();
  startHighValueMonitor();
  applyDarkModeToPage();
  loadTemplates();
});

// ============================================================
// 模板加载
// ============================================================
async function loadTemplates() {
  try {
    const raw = await ipcRenderer.invoke('get-templates') || [];
    templateList = (Array.isArray(raw) ? raw : []).map(normalizeTemplate);
  } catch (e) {
    console.warn('[MB] 模板加载失败:', e);
    templateList = [];
  }
  return templateList;
}

// 侧边栏新增/编辑/删除模板后立即刷新悬浮窗缓存
ipcRenderer.on('templates-updated', () => { loadTemplates(); });

// ============================================================
// 深色模式同步
// ============================================================
async function applyDarkModeToPage() {
  try {
    const config = await ipcRenderer.invoke('get-config');
    const mode = config.themeMode || 'light';
    let shouldBeDark = false;

    if (mode === 'dark') shouldBeDark = true;
    else if (mode === 'system') {
      const sysTheme = await ipcRenderer.invoke('get-system-theme');
      shouldBeDark = sysTheme === 'dark';
    }

    if (shouldBeDark) {
      const style = document.createElement('style');
      style.id = 'mb-dark-inject';
      style.textContent = `
        html { filter: invert(1) hue-rotate(180deg); background: #0f172a !important; }
        img, video, canvas, svg, [style*="background-image"], webview { filter: invert(1) hue-rotate(180deg) !important; }
      `;
      document.head.appendChild(style);
    }
  } catch (e) {}
}

ipcRenderer.on('theme-system-changed', async (event, data) => {
  const existing = document.getElementById('mb-dark-inject');
  if (existing) existing.remove();

  if (data && data.isDark) {
    const style = document.createElement('style');
    style.id = 'mb-dark-inject';
    style.textContent = `
      html { filter: invert(1) hue-rotate(180deg); background: #0f172a !important; }
      img, video, canvas, svg, [style*="background-image"], webview { filter: invert(1) hue-rotate(180deg) !important; }
    `;
    document.head.appendChild(style);
  }
});

// ============================================================
// 自定义脚本
// ============================================================
async function runCustomScript() {
  try {
    const config = await ipcRenderer.invoke('get-config');
    if (!config.isPremium) return;
    const script = config.customScript;
    if (!script || !script.trim()) return;
    console.log('[MB] 正在执行自定义脚本...');
    const mbApi = {
      log: (...args) => console.log('[CustomScript]', ...args),
      warn: (...args) => console.warn('[CustomScript]', ...args),
      error: (...args) => console.error('[CustomScript]', ...args),
      getConfig: () => ipcRenderer.invoke('get-config'),
      setConfig: (key, value) => ipcRenderer.invoke('set-config', key, value),
      askAI: (payload) => ipcRenderer.invoke('ask-ai', payload),
      notify: (title, body) => ipcRenderer.invoke('show-notification', { title, body }),
      showToast,
      $: (sel) => document.querySelector(sel),
      $$: (sel) => Array.from(document.querySelectorAll(sel)),
      onUrlChange: (callback) => {
        setInterval(() => {
          if (window.location.href !== lastUrl) callback(window.location.href);
        }, 1000);
      },
    };
    const fn = new Function('mb', script);
    fn(mbApi);
    console.log('[MB] 自定义脚本执行完成');
  } catch (e) {
    console.error('[MB] 自定义脚本执行失败:', e.message);
  }
}

// ============================================================
// 注意力检测题识别
// ============================================================
function startAttentionDetector() {
  setInterval(async () => {
    if (!/survey|question/i.test(location.href)) return;

    // 增强题目提取：兼容多种站点结构 + 排除法题干 + 选项文本
    const questions = extractQuestions();
    for (const q of questions) {
      const el = q.element;
      if (!el) continue;
      const text = q.text || el.innerText || '';
      const isAttention = /请选择.{0,10}(非常同意|完全同意|不同意|第\s*\d+\s*个|选项)/i.test(text)
                       || /注意力检测/i.test(text)
                       || /为确认您认真阅读/i.test(text)
                       || /请选[择出]/i.test(text);

      if (isAttention && !el.dataset.mbAttentionDone) {
        el.dataset.mbAttentionDone = '1';

        const match = text.match(/请(?:选择|选出)\s*["「『"]?([^"」』"]+?)["」』"]?[。！？.]?/);
        const expectedAnswer = match ? match[1].trim() : '';

        const questionKey = text.replace(/\s+/g, ' ').slice(0, 100);
        try {
          const cloud = await ipcRenderer.invoke('lookupAttention', questionKey);
          if (cloud && cloud.answer) {
            console.log('[MB] 云端找到注意力题答案:', cloud.answer);
            showToast(`💡 注意力题答案：${cloud.answer}`, 'info');
          } else if (expectedAnswer) {
            const config = await ipcRenderer.invoke('get-config');
            if (config.autoUploadAnswer !== false) {
              await ipcRenderer.invoke('uploadAttention', {
                surveyCode: lastSurveyCode || 'UNKNOWN',
                question: questionKey,
                answer: expectedAnswer,
              });
            }
            showToast(`💡 检测到注意力题：请选「${expectedAnswer}」`, 'info');
          }
        } catch (e) {
          console.error('[MB] 注意力题处理失败:', e);
        }
      }
    }
  }, 3000);
}

// ============================================================
// 高价值问卷监控
// ============================================================
function startHighValueMonitor() {
  if (monitorTimer) clearInterval(monitorTimer);
  monitorTimer = setInterval(() => {
    checkHighValueSurveys();
  }, 15000); // 每 15 秒扫一次
}

async function checkHighValueSurveys() {
  if (!/moonbazaar\.xyz\/home/i.test(location.href)) return;

  try {
    const config = await ipcRenderer.invoke('get-config');
    if (!config.autoOpenSurvey) return;
    if (config.notifyHighValue === false) return;

    const threshold = config.surveyThreshold || 500;
    const cards = document.querySelectorAll('.task-card, .offer-card, [data-task], .survey-card');
    if (!cards.length) return;

    for (const card of cards) {
      // 唯一标识（用卡片文本 hash 或 data-id）
      const cardId = card.dataset.id
        || card.dataset.taskId
        || (card.innerText || '').slice(0, 50);

      if (highValueNotified.has(cardId)) continue;

      const rewardText = card.querySelector('.reward, .amount, [class*="reward"]')?.innerText || '0';
      const reward = parseInt(rewardText.replace(/[^\d]/g, '')) || 0;

      if (reward >= threshold) {
        highValueNotified.add(cardId);
        const title = card.querySelector('.title, [class*="title"]')?.innerText || '高价值问卷';

        // 系统通知
        try {
          await ipcRenderer.invoke('show-notification', {
            title: '🎯 发现高价值问卷',
            body: `${title} · ${reward} GC\n点击查看详情`,
          });
        } catch (e) {}

        // 页面内提示条
        showToast(`🎯 发现高价值问卷：${title} (${reward} GC)`, 'info');
      }
    }

    // 只保留最近 100 个，防止无限增长
    if (highValueNotified.size > 100) {
      const arr = Array.from(highValueNotified).slice(-100);
      highValueNotified = new Set(arr);
    }
  } catch (e) {
    console.warn('[MB] 高价值监控失败:', e);
  }
}

// ============================================================
// 自动兑换 GC
// ============================================================
async function tryAutoExchange(balance) {
  if (exchangeAttempted) return;
  const config = await ipcRenderer.invoke('get-config');
  if (!config.autoExchange) return;
  if (!config.isPremium) return;
  if (!config.gcTarget || balance < config.gcTarget) return;

  exchangeAttempted = true;

  const withdrawLinks = Array.from(document.querySelectorAll('a, button')).filter(el => {
    const text = el.innerText || '';
    return /提现\s*Gascoin/i.test(text) || /提现/i.test(text);
  });

  if (withdrawLinks.length > 0) {
    showToast('🎯 达到 GC 目标，自动跳转到提现页面', 'info');
    setTimeout(() => {
      withdrawLinks[0].click();
      setTimeout(() => {
        const submitBtn = document.querySelector('#submit-btn, button[type="submit"]');
        if (submitBtn && !submitBtn.disabled) {
          submitBtn.click();
          showToast('✅ 已尝试自动提交提现', 'info');
          ipcRenderer.invoke('set-config', 'gcTargetNotifiedAt', 0);
        }
      }, 3000);
    }, 500);
  } else {
    showToast('⚠️ 未找到提现入口，请手动操作', 'error');
  }
}

// ============================================================
// 网页工具箱 + 浮动面板位置记忆
// 功能：缩放 / 暗色 / 系统字体 / 清遮罩 / 元素检查 / 复制文本 /
//       内嵌 HTML 预览 / 提取题目（增强版题目提取 + 选项匹配）
// 所有自有 UI 均标记 data-mb-ui，避免被清遮罩/元素检查误伤
// ============================================================
const MB_UI_ATTR = 'data-mb-ui';
const MB_POS_KEYS = { buttons: 'mb_helper_btn_pos', toolbox: 'mb_toolbox_pos' };
const MB_TOOL_KEYS = { zoom: 'mb_tool_zoom', dark: 'mb_tool_dark', font: 'mb_tool_sysfont' };

function isMbUi(el) {
  return !!(el && el.closest && el.closest('[' + MB_UI_ATTR + ']'));
}

function loadStoredPos(key) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const pos = JSON.parse(raw);
    if (pos && Number.isFinite(pos.left) && Number.isFinite(pos.top)) return pos;
  } catch (e) {}
  return null;
}

function saveStoredPos(key, pos) {
  try { localStorage.setItem(key, JSON.stringify({ left: Math.round(pos.left), top: Math.round(pos.top) })); } catch (e) {}
}

function clampPos(el, left, top) {
  const w = el.offsetWidth || 240;
  const h = el.offsetHeight || 60;
  const maxLeft = Math.max(0, window.innerWidth - Math.min(w, window.innerWidth) - 4);
  const maxTop = Math.max(0, window.innerHeight - Math.min(h, window.innerHeight) - 4);
  return { left: Math.min(Math.max(4, left), maxLeft), top: Math.min(Math.max(4, top), maxTop) };
}

// 让元素可通过 handle 拖动，并把位置记到 localStorage；双击 handle 复位
function makeDraggable(el, handle, storageKey, onReset) {
  const saved = loadStoredPos(storageKey);
  if (saved) {
    const p = clampPos(el, saved.left, saved.top);
    el.style.left = p.left + 'px';
    el.style.top = p.top + 'px';
    el.style.right = 'auto';
    el.style.bottom = 'auto';
  }
  if (!handle) return;
  handle.style.cursor = 'move';
  handle.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const rect = el.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const startLeft = rect.left;
    const startTop = rect.top;
    el.style.left = startLeft + 'px';
    el.style.top = startTop + 'px';
    el.style.right = 'auto';
    el.style.bottom = 'auto';
    const onMove = (ev) => {
      const p = clampPos(el, startLeft + (ev.clientX - startX), startTop + (ev.clientY - startY));
      el.style.left = p.left + 'px';
      el.style.top = p.top + 'px';
    };
    const onUp = () => {
      document.removeEventListener('mousemove', onMove, true);
      document.removeEventListener('mouseup', onUp, true);
      saveStoredPos(storageKey, { left: parseFloat(el.style.left) || 0, top: parseFloat(el.style.top) || 0 });
    };
    document.addEventListener('mousemove', onMove, true);
    document.addEventListener('mouseup', onUp, true);
  });
  handle.addEventListener('dblclick', (e) => {
    e.preventDefault();
    e.stopPropagation();
    try { localStorage.removeItem(storageKey); } catch (err) {}
    el.style.left = '';
    el.style.top = '';
    el.style.right = '';
    el.style.bottom = '';
    if (typeof onReset === 'function') onReset();
  });
}

function copyToClipboard(text) {
  const value = String(text ?? '');
  if (!value) return Promise.resolve(false);
  const fallback = () => {
    try {
      const ta = document.createElement('textarea');
      ta.value = value;
      ta.setAttribute(MB_UI_ATTR, '1');
      ta.style.cssText = 'position:fixed;left:-9999px;top:-9999px;opacity:0;';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (e) { return false; }
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    return navigator.clipboard.writeText(value).then(() => true).catch(() => fallback());
  }
  return Promise.resolve(fallback());
}

// ---------------- 网页工具实现 ----------------
function getPageZoom() {
  const v = parseFloat(localStorage.getItem(MB_TOOL_KEYS.zoom) || '100');
  return Number.isFinite(v) ? Math.min(200, Math.max(50, Math.round(v))) : 100;
}

function setPageZoom(z, silent) {
  const zoom = Math.min(200, Math.max(50, Math.round(z)));
  try { localStorage.setItem(MB_TOOL_KEYS.zoom, String(zoom)); } catch (e) {}
  // Chromium 支持 CSS zoom；100% 时清空避免影响页面原有布局
  document.documentElement.style.zoom = zoom === 100 ? '' : String(zoom / 100);
  const el = document.getElementById('mb-tool-zoom-val');
  if (el) el.textContent = zoom + '%';
  if (!silent) showToast('🔍 页面缩放 ' + zoom + '%', 'info', 1600);
  return zoom;
}

function applyToolDark(on, silent) {
  const existing = document.getElementById('mb-tool-dark');
  try { localStorage.setItem(MB_TOOL_KEYS.dark, on ? '1' : '0'); } catch (e) {}
  if (on) {
    if (!existing) {
      const style = document.createElement('style');
      style.id = 'mb-tool-dark';
      style.setAttribute(MB_UI_ATTR, '1');
      style.textContent = `
        html { filter: invert(1) hue-rotate(180deg) !important; background: #0f172a !important; }
        img, video, canvas, svg, iframe, [style*="background-image"] { filter: invert(1) hue-rotate(180deg) !important; }
      `;
      document.head.appendChild(style);
    }
  } else if (existing) {
    existing.remove();
  }
  setToolButtonState('dark', !!on);
  if (!silent) showToast(on ? '🌙 页面暗色已开启' : '☀️ 页面暗色已关闭', 'info', 1600);
}

function applyToolSystemFont(on, silent) {
  const existing = document.getElementById('mb-tool-sysfont');
  try { localStorage.setItem(MB_TOOL_KEYS.font, on ? '1' : '0'); } catch (e) {}
  if (on) {
    if (!existing) {
      const style = document.createElement('style');
      style.id = 'mb-tool-sysfont';
      style.setAttribute(MB_UI_ATTR, '1');
      style.textContent = `
        *, *::before, *::after { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", sans-serif !important; }
      `;
      document.head.appendChild(style);
    }
  } else if (existing) {
    existing.remove();
  }
  setToolButtonState('font', !!on);
  if (!silent) showToast(on ? '🔤 已切换为系统字体' : '🔤 已恢复页面原字体', 'info', 1600);
}

// 清理遮挡页面的大面积高 z-index 浮层/弹窗（用户主动触发）
function clearPageOverlays() {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  let count = 0;
  document.querySelectorAll('body *').forEach((el) => {
    try {
      if (isMbUi(el)) return;
      if (['HTML', 'BODY', 'SCRIPT', 'STYLE', 'LINK', 'HEAD', 'META', 'WEBVIEW'].includes(el.tagName)) return;
      const cs = window.getComputedStyle(el);
      if (cs.position !== 'fixed' && cs.position !== 'absolute') return;
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) return;
      const z = parseInt(cs.zIndex, 10);
      if (!Number.isFinite(z) || z < 30) return;
      const r = el.getBoundingClientRect();
      if (r.width < Math.max(240, vw * 0.35) || r.height < Math.max(160, vh * 0.25)) return;
      el.style.setProperty('display', 'none', 'important');
      count++;
    } catch (e) {}
  });
  showToast(count ? `🧹 已清除 ${count} 个遮挡层` : '未发现遮挡层', 'info', 2400);
  setToolResult('清遮罩结果', count ? `已隐藏 ${count} 个覆盖面积较大的浮层/弹窗` : '未发现符合条件的遮挡层');
  return count;
}

function buildSelector(el) {
  if (!el || el.nodeType !== 1) return '';
  if (el.id) return '#' + CSS.escape(el.id);
  const parts = [];
  let cur = el;
  let depth = 0;
  while (cur && cur.nodeType === 1 && cur !== document.body && cur !== document.documentElement && depth < 6) {
    let part = cur.tagName.toLowerCase();
    if (cur.id) { parts.unshift('#' + CSS.escape(cur.id)); break; }
    const cls = (typeof cur.className === 'string' ? cur.className : '').trim().split(/\s+/)
      .filter((c) => /^[a-zA-Z_-][\w-]*$/.test(c)).slice(0, 2);
    if (cls.length) part += '.' + cls.map((c) => CSS.escape(c)).join('.');
    const parent = cur.parentElement;
    if (parent) {
      const sibs = Array.from(parent.children).filter((x) => x.tagName === cur.tagName);
      if (sibs.length > 1) part += `:nth-of-type(${sibs.indexOf(cur) + 1})`;
    }
    parts.unshift(part);
    cur = cur.parentElement;
    depth++;
  }
  return parts.join(' > ');
}

function describeElement(el) {
  const r = el.getBoundingClientRect();
  const selector = buildSelector(el);
  const text = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  return {
    selector,
    size: `${Math.round(r.width)}×${Math.round(r.height)}`,
    text: `${selector}\n${el.tagName.toLowerCase()} · ${Math.round(r.width)}×${Math.round(r.height)}${text ? ' · ' + text : ''}`,
  };
}

let mbInspector = null;
function stopElementInspector() {
  if (!mbInspector) return;
  try { mbInspector.cleanup(); } catch (e) {}
  mbInspector = null;
  setToolButtonState('inspect', false);
}

function startElementInspector() {
  if (mbInspector) { stopElementInspector(); return; }
  let current = null;
  const prevOutlines = new Map();
  const highlight = (el) => {
    if (current && prevOutlines.has(current)) {
      current.style.outline = prevOutlines.get(current);
      prevOutlines.delete(current);
    }
    current = el;
    if (!el || el === document.body || el === document.documentElement) return;
    prevOutlines.set(el, el.style.outline);
    el.style.outline = '3px solid #f59e0b';
  };
  const onMove = (e) => {
    const el = document.elementFromPoint(e.clientX, e.clientY);
    if (el && !isMbUi(el)) highlight(el);
  };
  const onClick = (e) => {
    const el = e.target;
    if (isMbUi(el)) return; // 允许点击工具箱自身按钮退出
    e.preventDefault();
    e.stopPropagation();
    const info = describeElement(el);
    copyToClipboard(info.selector);
    showToast(`🔍 ${info.selector} · ${info.size}（已复制选择器）`, 'info', 3600);
    setToolResult('元素信息', info.text + '\n（选择器已复制到剪贴板）');
    stopElementInspector();
  };
  const onKey = (e) => { if (e.key === 'Escape') stopElementInspector(); };
  mbInspector = {
    cleanup: () => {
      highlight(null);
      document.removeEventListener('mousemove', onMove, true);
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('keydown', onKey, true);
    },
  };
  document.addEventListener('mousemove', onMove, true);
  document.addEventListener('click', onClick, true);
  document.addEventListener('keydown', onKey, true);
  setToolButtonState('inspect', true);
  showToast('🔍 元素检查已开启：移动鼠标高亮，点击复制选择器，Esc 退出', 'info', 3000);
}

function copyPageText() {
  const hit = getEffectiveSelection();
  const selected = hit ? hit.text : '';
  const text = selected || (document.body ? (document.body.innerText || '').trim() : '');
  if (!text) { showToast('页面没有可复制的文本', 'info'); return; }
  copyToClipboard(text).then((ok) => {
    showToast(ok ? `📋 已复制${selected ? '选中文本' : '页面文本'}（${text.length} 字）` : '复制失败，请检查剪贴板权限', 'info', 2400);
  });
}

// 内嵌 HTML 预览：在沙箱 iframe 中渲染用户输入的 HTML（不执行同源脚本）
function renderHtmlPreview() {
  const input = document.getElementById('mb-html-input');
  const frame = document.getElementById('mb-html-frame');
  if (!input || !frame) return;
  const html = input.value || '';
  if (!html.trim()) { showToast('请先粘贴 HTML 内容', 'info'); return; }
  frame.srcdoc = html;
  frame.style.display = 'block';
  setToolResult('HTML 预览', `已渲染 ${html.length} 字符（沙箱 iframe，仅用于预览）`);
}

function fillHtmlPreviewFromSelection() {
  const input = document.getElementById('mb-html-input');
  if (!input) return;
  const hit = getEffectiveSelection();
  let html = hit ? hit.html : '';
  if (!html) html = document.documentElement ? document.documentElement.outerHTML.slice(0, 20000) : '';
  input.value = html;
  showToast('已填入' + (hit ? '选中内容 HTML' : '页面 HTML（前 20000 字符）'), 'info', 2000);
}

// ---------------- 题目提取 & 选项匹配（增强） ----------------
function cleanLine(s) {
  return String(s || '').replace(/\u00a0/g, ' ').replace(/[\t\r]+/g, ' ').replace(/ {2,}/g, ' ').trim();
}

function normalizeText(s) {
  return String(s || '')
    .replace(/[\uFF01-\uFF5E]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
    .replace(/\s+/g, '')
    .replace(/[，。！？、；：""''（）【】《》.,!?;:()\[\]<>"'_\-—]/g, '')
    .toLowerCase();
}

const QUESTION_SELECTOR_LIST = [
  '[data-question]', '[data-question-id]', '[data-qid]', '[data-questionid]',
  '.question-item', '.survey-question', '.question-container', '.question-block',
  '.question-wrap', '.question-card', '.question', '.q-item', '.field',
  '[class*="question-item"]', '[class*="questionItem"]', '[class*="survey-question"]',
  '[class*="question-block"]', '[class*="question-wrap"]', '[class*="question-card"]',
  '[class*="QuestionItem"]', '[class*="question"]',
];

function looksLikeQuestionContainer(el) {
  if (!el || el.nodeType !== 1 || isMbUi(el)) return false;
  if (el === document.body || el === document.documentElement) return false;
  if (el.querySelector('input[type="radio"], input[type="checkbox"], select, textarea, input[type="text"], input[type="number"], [contenteditable="true"], [role="radio"], [role="checkbox"]')) return true;
  return false;
}

function collectQuestionOptions(q) {
  const opts = [];
  const seen = new Set();
  const addOption = (text, el, input, value) => {
    const clean = cleanLine(text);
    if (!clean || clean.length > 300) return;
    const key = normalizeText(clean);
    if (!key || seen.has(key)) return;
    seen.add(key);
    opts.push({ text: clean, el: el || null, input: input || null, value: value });
  };

  // 1) 原生 radio / checkbox
  q.querySelectorAll('input[type="radio"], input[type="checkbox"]').forEach((inp) => {
    let text = '';
    if (inp.id) {
      try {
        const l = document.querySelector('label[for="' + CSS.escape(inp.id) + '"]');
        if (l) text = l.innerText || l.textContent || '';
      } catch (e) {}
    }
    if (!text) {
      const l = inp.closest('label');
      if (l) text = l.innerText || l.textContent || '';
    }
    if (!text) {
      // 常见结构：<div class="option"><input type="radio"> 选项文字</div>
      const sib = inp.nextSibling;
      if (sib) {
        if (sib.nodeType === 3 && sib.textContent.trim()) text = sib.textContent;
        else if (sib.nodeType === 1 && sib.tagName !== 'INPUT' && !sib.querySelector('input[type="radio"], input[type="checkbox"]')) text = sib.innerText || sib.textContent || '';
      }
    }
    if (!text && inp.parentElement) {
      // 仅当父容器只含这一个选项控件时才用父文本，避免把全部选项错误并成一个
      const ctrls = inp.parentElement.querySelectorAll('input[type="radio"], input[type="checkbox"], [role="radio"], [role="checkbox"]');
      if (ctrls.length <= 1) text = inp.parentElement.innerText || inp.parentElement.textContent || '';
    }
    const target = inp.closest('label') || inp.parentElement || inp;
    addOption(text, target, inp);
  });

  // 2) ARIA / 自定义选项
  q.querySelectorAll('[role="radio"], [role="checkbox"], [role="option"], .option, .choice, .answer-item, [class*="option-item"], [class*="optionItem"], [class*="choice-item"]').forEach((el) => {
    if (el.querySelector('input[type="radio"], input[type="checkbox"]')) return;
    const text = el.innerText || el.textContent || '';
    if (cleanLine(text).length > 200) return;
    addOption(text, el, el.querySelector('input') || null);
  });

  // 3) select
  q.querySelectorAll('select').forEach((sel) => {
    Array.from(sel.options || []).forEach((o) => {
      const t = cleanLine(o.textContent || '');
      if (!t || /^请选择|^select|^--/.test(t)) return;
      addOption(t, sel, null, o.value);
    });
  });

  return opts;
}

function extractQuestionText(q, options) {
  const preferred = q.querySelector('.q-text, .question-text, .question-title, .q-title, .question-label, .title, legend, h1, h2, h3, h4, [class*="question-title"], [class*="questionText"], [class*="q-text"]');
  if (preferred) {
    const t = cleanLine(preferred.innerText || preferred.textContent || '');
    if (t && t.length >= 2 && t.length <= 1000) return t;
  }
  // 排除法：容器全文去掉选项文本
  let text = (q.innerText || q.textContent || '');
  const optSet = new Set(options.map((o) => normalizeText(o.text)));
  const lines = text.split(/\n+/).map(cleanLine).filter(Boolean);
  const kept = lines.filter((line) => !optSet.has(normalizeText(line)));
  text = kept.join(' ').replace(/\s{2,}/g, ' ').trim();
  return text.slice(0, 800) || cleanLine(text).slice(0, 120);
}

function extractQuestions(root) {
  const scope = root || document;
  const candidates = new Set();
  QUESTION_SELECTOR_LIST.forEach((sel) => {
    try {
      scope.querySelectorAll(sel).forEach((el) => {
        if (looksLikeQuestionContainer(el)) candidates.add(el);
      });
    } catch (e) {}
  });
  if (!candidates.size && scope.querySelectorAll) {
    scope.querySelectorAll('input[type="radio"], input[type="checkbox"], select, textarea').forEach((ctrl) => {
      let p = ctrl.parentElement;
      let depth = 0;
      while (p && depth < 6) {
        if (p !== document.body && looksLikeQuestionContainer(p) && (p.matches('fieldset, li, .form-group, [class*="form"], [class*="item"], div'))) {
          // 选择「足够大但不吞掉整页」的容器
          const r = p.getBoundingClientRect();
          if (r.height > 20 && r.height < window.innerHeight * 0.9) { candidates.add(p); break; }
        }
        p = p.parentElement;
        depth++;
      }
    });
  }

  // 去掉包含其他候选容器的外层容器，保留最内层题目粒度
  let list = Array.from(candidates);
  list = list.filter((el) => !list.some((other) => other !== el && el.contains(other)));

  const out = [];
  const seen = new Set();
  list.forEach((q, i) => {
    try {
      const options = collectQuestionOptions(q);
      const text = extractQuestionText(q, options);
      const key = normalizeText(text);
      if (!text && options.length === 0) return;
      if (key && seen.has(key + '|' + options.map((o) => normalizeText(o.text)).join('|'))) return;
      seen.add(key + '|' + options.map((o) => normalizeText(o.text)).join('|'));
      let type = 'unknown';
      if (q.querySelector('textarea')) type = 'textarea';
      else if (q.querySelector('select')) type = 'select';
      else if (q.querySelector('input[type="checkbox"]')) type = 'multiple';
      else if (q.querySelector('input[type="radio"], [role="radio"]')) type = 'single';
      else if (q.querySelector('[role="checkbox"]')) type = 'multiple';
      else if (q.querySelector('input, [contenteditable="true"]')) type = 'text';
      out.push({ index: out.length, text: text || `(第 ${i + 1} 题，未提取到题干)`, type, options, element: q });
    } catch (e) {}
  });
  return out;
}

// 找到输入框/选中文字所属的题目容器
function findQuestionForElement(el) {
  const start = el && el.nodeType === 1 ? el : null;
  if (!start) return null;
  let cur = start;
  let depth = 0;
  while (cur && cur !== document.body && depth < 10) {
    if (cur.matches && cur.matches(QUESTION_SELECTOR_LIST.join(',')) && looksLikeQuestionContainer(cur)) return cur;
    cur = cur.parentElement;
    depth++;
  }
  // 兜底：向上找包含选项/输入控件且高度合理的最近容器
  cur = start;
  depth = 0;
  while (cur && cur !== document.body && depth < 7) {
    if (looksLikeQuestionContainer(cur)) {
      const r = cur.getBoundingClientRect();
      if (r.height > 20 && r.height < window.innerHeight * 0.9 && !cur.querySelector('.question-item .question-item')) return cur;
    }
    cur = cur.parentElement;
    depth++;
  }
  return start.closest ? start.closest('fieldset, li, .form-group, div') : null;
}

const SCALE_POLARITY = [
  [/非常不同意|完全不同意|极不同意|很不满意|非常不满意|从不|完全没有|绝不同意/, 0],
  [/不同意|不满意|很少|几乎没有|没有|否|不是|从不/, 1],
  [/一般|中立|不确定|说不清|普通|偶尔|有时|部分同意/, 2],
  [/比较同意|比较满意|有时|经常|是|有|同意|满意/, 3],
  [/非常同意|完全同意|很同意|非常满意|完全满意|总是|一直|肯定/, 4],
];

function optionPolarity(text) {
  const t = normalizeText(text);
  for (let i = SCALE_POLARITY.length - 1; i >= 0; i--) {
    if (SCALE_POLARITY[i][0].test(t)) return SCALE_POLARITY[i][1];
  }
  return -1;
}

function containsLoose(hay, needle) {
  if (!hay || !needle) return false;
  let idx = hay.indexOf(needle);
  while (idx !== -1) {
    const prev = hay[idx - 1] || '';
    if (!/[不没非无未]/.test(prev)) return true;
    idx = hay.indexOf(needle, idx + 1);
  }
  return false;
}

function textGrams(t) {
  const set = new Set();
  (t.match(/[a-z0-9]+/g) || []).forEach((w) => { if (w.length >= 2) set.add(w); });
  const cjk = t.replace(/[^\u4e00-\u9fa5]/g, '');
  for (let i = 0; i < cjk.length - 1; i++) set.add(cjk.slice(i, i + 2));
  if (!set.size && t) set.add(t);
  return set;
}

function scoreOptionMatch(questionText, optionText, answerText, optIndex) {
  const q = normalizeText(questionText);
  const o = normalizeText(optionText);
  const a = normalizeText(answerText);
  if (!o || !a) return 0;
  let score = 0;

  // 1) 显式注意力指令：「请选择『X』」/「选第 N 个」
  const rawQ = String(questionText || '');
  const pickMatch = rawQ.match(/请(?:选择|选出|选)\s*[「『"'【（(]?\s*([^」』"'】）)。；;，,]{1,30})/);
  if (pickMatch) {
    const expect = normalizeText(pickMatch[1]);
    if (expect && (o === expect || o.includes(expect) || expect.includes(o))) score += 200;
  }
  const numMatch = rawQ.match(/第\s*(\d+)\s*(?:个|项|行)/);
  if (numMatch && optIndex === parseInt(numMatch[1], 10) - 1) score += 150;

  // 2) 互相包含（带否定词保护：「不同意」不应命中「同意」）
  if (containsLoose(a, o) || containsLoose(o, a)) score += 90 + Math.min(o.length, 24);
  if (o.length >= 2 && a.length >= 2) {
    if (a === o) score += 80;
    if (o.indexOf(a) !== -1 && !/[不没非无未]/.test(a)) score += 20;
  }

  // 3) 字符/词元重叠
  const og = textGrams(o);
  const ag = textGrams(a);
  if (og.size) {
    let hit = 0;
    og.forEach((g) => { if (ag.has(g)) hit++; });
    score += (hit / og.size) * 55;
  }

  // 4) 量表/是非题极性对齐
  const op = optionPolarity(optionText);
  const ap = optionPolarity(answerText);
  if (op >= 0 && ap >= 0) {
    score += (4 - Math.abs(op - ap)) * 8;
    if (op === ap) score += 18;
  }

  return score;
}

function rankOptionMatches(question, answerText) {
  const ranked = (question.options || []).map((opt, idx) => ({
    opt,
    idx,
    score: scoreOptionMatch(question.text, opt.text, answerText, idx),
  })).sort((a, b) => b.score - a.score);
  return ranked;
}

function clickQuestionOption(opt) {
  if (!opt) return false;
  try {
    if (opt.input && (opt.input.type === 'radio' || opt.input.type === 'checkbox')) {
      if (!opt.input.checked) {
        opt.input.click();
        if (!opt.input.checked) {
          opt.input.checked = true;
          opt.input.dispatchEvent(new Event('input', { bubbles: true }));
          opt.input.dispatchEvent(new Event('change', { bubbles: true }));
        }
      }
      return opt.input.checked;
    }
    if (opt.element) {
      if (opt.element.tagName === 'SELECT') {
        const target = Array.from(opt.element.options).find((o) => normalizeText(o.textContent) === normalizeText(opt.text));
        if (target) {
          opt.element.value = target.value;
          opt.element.dispatchEvent(new Event('change', { bubbles: true }));
          return true;
        }
        return false;
      }
      opt.element.click();
      return true;
    }
  } catch (e) {}
  return false;
}

function findTargetQuestion(questions) {
  // 1) 最近聚焦的输入框所属题目
  if (lastActiveInput && document.contains(lastActiveInput)) {
    const qEl = findQuestionForElement(lastActiveInput);
    if (qEl) {
      const hit = questions.find((q) => q.element === qEl || q.element.contains(qEl) || qEl.contains(q.element));
      if (hit) return hit;
    }
  }
  // 2) 当前选区所属题目
  try {
    const sel = window.getSelection();
    if (sel && sel.rangeCount && sel.anchorNode) {
      const anchorEl = sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement;
      const qEl = findQuestionForElement(anchorEl);
      if (qEl) {
        const hit = questions.find((q) => q.element === qEl || q.element.contains(qEl) || qEl.contains(q.element));
        if (hit) return hit;
      }
    }
  } catch (e) {}
  // 3) 视口内第一道有选项且未作答的题
  const inView = questions.filter((q) => {
    const r = q.element.getBoundingClientRect();
    return r.bottom > 0 && r.top < window.innerHeight && (q.options || []).length > 0;
  });
  const unanswered = inView.find((q) => !(q.element.querySelector('input:checked, [aria-checked="true"], .selected, .active-option')));
  return unanswered || inView[0] || questions.find((q) => (q.options || []).length > 0) || null;
}

// 根据答案文本匹配并选择最合适的选项（返回 { ok, question, option, score }）
function autoSelectOptionForAnswer(answerText, opts = {}) {
  const questions = extractQuestions();
  if (!questions.length) return { ok: false, reason: '未提取到题目' };
  let target = opts.question || findTargetQuestion(questions);
  if (!target) target = questions.find((q) => (q.options || []).length > 0);
  if (!target || !(target.options || []).length) return { ok: false, reason: '目标题目没有可匹配选项', question: target };

  const ranked = rankOptionMatches(target, answerText);
  const best = ranked[0];
  const threshold = opts.threshold || 28;
  if (!best || best.score < threshold) {
    return { ok: false, reason: `匹配度不足（最高 ${best ? Math.round(best.score) : 0} 分）`, question: target, ranked };
  }

  // 多选题：选择所有得分接近最高分的选项（最多 3 个）
  const maxSelect = target.type === 'multiple' ? 3 : 1;
  const picked = [];
  for (const item of ranked) {
    if (picked.length >= maxSelect) break;
    if (item.score < threshold) break;
    if (picked.length > 0 && item.score < best.score * 0.78) break;
    if (clickQuestionOption(item.opt)) picked.push(item);
  }
  if (!picked.length) return { ok: false, reason: '点击选项失败', question: target, ranked };
  return { ok: true, question: target, option: picked[0].opt, picked, ranked, score: best.score };
}

function formatQuestionsForResult(questions) {
  if (!questions.length) return '未提取到题目。请确认当前页面是问卷页面。';
  return questions.map((q, i) => {
    const opts = q.options.map((o, j) => `  ${String.fromCharCode(65 + j)}. ${o.text}`).join('\n');
    return `Q${i + 1} [${q.type}] ${q.text}${opts ? '\n' + opts : ''}`;
  }).join('\n\n');
}

function extractAndShowQuestions() {
  const questions = extractQuestions();
  setToolResult('题目提取', formatQuestionsForResult(questions));
  showToast(questions.length ? `📝 已提取 ${questions.length} 道题目` : '未提取到题目', 'info', 2400);
  return questions;
}

function setToolResult(title, content) {
  const box = document.getElementById('mb-tool-result');
  if (!box) return;
  box.style.display = 'block';
  box.innerHTML = '';
  const h = document.createElement('div');
  h.style.cssText = 'font-weight:700;color:#334155;margin-bottom:4px;';
  h.textContent = title || '';
  const pre = document.createElement('div');
  pre.style.cssText = 'white-space:pre-wrap;word-break:break-word;max-height:180px;overflow:auto;color:#475569;font-size:12px;line-height:1.5;';
  pre.textContent = content || '';
  box.appendChild(h);
  box.appendChild(pre);
}

function setToolButtonState(key, on) {
  const btn = document.querySelector(`[data-mb-tool="${key}"]`);
  if (!btn) return;
  btn.style.background = on ? '#dbeafe' : '#f1f5f9';
  btn.style.borderColor = on ? '#2993c7' : '#e2e8f0';
}

function buildToolbox() {
  if (document.getElementById('mb-toolbox-panel')) return document.getElementById('mb-toolbox-panel');
  const panel = document.createElement('div');
  panel.id = 'mb-toolbox-panel';
  panel.setAttribute(MB_UI_ATTR, '1');
  panel.style.cssText = 'position:fixed;top:120px;right:24px;width:280px;background:#fff;border:1px solid #e2e8f0;border-radius:14px;box-shadow:0 16px 44px rgba(15,23,42,0.28);z-index:1000000;display:none;flex-direction:column;pointer-events:auto;font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;overflow:hidden;';

  const header = document.createElement('div');
  header.id = 'mb-toolbox-head';
  header.style.cssText = 'display:flex;align-items:center;justify-content:space-between;padding:10px 12px;background:linear-gradient(135deg,#2993c7,#154963);color:#fff;font-weight:800;font-size:13px;user-select:none;';
  header.innerHTML = '<span>🧰 网页工具箱 <span style="font-weight:400;font-size:11px;opacity:.8;">可拖动</span></span>';
  const closeBtn = document.createElement('button');
  closeBtn.textContent = '×';
  closeBtn.title = '关闭';
  closeBtn.style.cssText = 'background:rgba(255,255,255,0.18);border:none;color:#fff;width:22px;height:22px;border-radius:6px;cursor:pointer;font-size:15px;line-height:1;';
  closeBtn.onclick = () => { panel.style.display = 'none'; stopElementInspector(); };
  header.appendChild(closeBtn);

  const body = document.createElement('div');
  body.style.cssText = 'padding:10px 12px 12px;display:flex;flex-direction:column;gap:8px;max-height:70vh;overflow-y:auto;';

  // 缩放
  const zoomRow = document.createElement('div');
  zoomRow.style.cssText = 'display:flex;align-items:center;gap:6px;';
  const zoomLabel = document.createElement('span');
  zoomLabel.textContent = '缩放';
  zoomLabel.style.cssText = 'font-size:12px;font-weight:700;color:#334155;width:42px;';
  const mkZoomBtn = (text) => {
    const b = document.createElement('button');
    b.textContent = text;
    b.style.cssText = 'flex:1;padding:6px 0;border:1px solid #e2e8f0;border-radius:6px;background:#f1f5f9;cursor:pointer;font-size:12px;font-weight:700;color:#334155;';
    return b;
  };
  const zoomOut = mkZoomBtn('−');
  const zoomVal = document.createElement('span');
  zoomVal.id = 'mb-tool-zoom-val';
  zoomVal.style.cssText = 'font-size:12px;font-weight:800;color:#0f172a;min-width:44px;text-align:center;';
  const zoomIn = mkZoomBtn('+');
  const zoomReset = mkZoomBtn('100%');
  zoomOut.dataset.mbTool = 'zoom-out';
  zoomIn.dataset.mbTool = 'zoom-in';
  zoomReset.dataset.mbTool = 'zoom-reset';
  zoomOut.onclick = () => setPageZoom(getPageZoom() - 10);
  zoomIn.onclick = () => setPageZoom(getPageZoom() + 10);
  zoomReset.onclick = () => setPageZoom(100);
  zoomRow.append(zoomLabel, zoomOut, zoomVal, zoomIn, zoomReset);

  // 功能按钮网格
  const grid = document.createElement('div');
  grid.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:6px;';
  const mkBtn = (key, text, title, handler) => {
    const b = document.createElement('button');
    b.dataset.mbTool = key;
    b.textContent = text;
    b.title = title || text;
    b.style.cssText = 'padding:8px 4px;border:1px solid #e2e8f0;border-radius:8px;background:#f1f5f9;cursor:pointer;font-size:12px;font-weight:700;color:#334155;transition:all .15s;';
    b.onclick = handler;
    return b;
  };
  grid.append(
    mkBtn('dark', '🌙 暗色', '页面暗色模式（反转配色）', () => applyToolDark(!(localStorage.getItem(MB_TOOL_KEYS.dark) === '1'))),
    mkBtn('font', '🔤 系统字体', '强制使用系统字体', () => applyToolSystemFont(!(localStorage.getItem(MB_TOOL_KEYS.font) === '1'))),
    mkBtn('clear', '🧹 清遮罩', '隐藏大面积的浮层/弹窗遮罩', () => clearPageOverlays()),
    mkBtn('inspect', '🔍 元素检查', '点击页面元素查看并复制选择器', () => startElementInspector()),
    mkBtn('copy', '📋 复制文本', '复制选中文本；未选中则复制整页文本', () => copyPageText()),
    mkBtn('html', '🖼 内嵌HTML预览', '在沙箱 iframe 中预览 HTML', () => {
      const box = document.getElementById('mb-html-preview');
      if (box) { box.style.display = box.style.display === 'none' ? 'block' : 'none'; }
    }),
    mkBtn('extract', '📝 提取题目', '提取当前页面的题干与选项', () => extractAndShowQuestions()),
    mkBtn('match', '🎯 匹配选项', '用选中的文字作为答案，匹配并选择当前题目选项', () => {
      const hit = getEffectiveSelection();
      const answer = hit ? hit.text : '';
      if (!answer) { showToast('请先选中一段答案文字，再点「匹配选项」', 'info'); return; }
      const res = autoSelectOptionForAnswer(answer);
      if (res.ok) {
        const pickedTexts = (res.picked || []).map(p => p.opt.text).join('、');
        showToast(`✅ 已匹配并选择：${pickedTexts.slice(0, 50)}`, 'info', 2800);
        setToolResult('选项匹配', `答案：${answer}\n匹配结果：${pickedTexts}\n匹配度：${Math.round(res.score || 0)}`);
      } else {
        showToast(`未匹配到合适的选项：${res.reason || '请先点击目标题目'}`, 'info', 2800);
        setToolResult('选项匹配', `答案：${answer}\n未匹配：${res.reason || '匹配度不足'}`);
      }
    }),
    mkBtn('reset', '↩ 重置工具', '恢复缩放/暗色/系统字体默认状态', () => {
      setPageZoom(100, true);
      applyToolDark(false, true);
      applyToolSystemFont(false, true);
      stopElementInspector();
      showToast('↩ 已重置网页工具状态', 'info', 1600);
    })
  );

  // 内嵌 HTML 预览
  const htmlBox = document.createElement('div');
  htmlBox.id = 'mb-html-preview';
  htmlBox.style.cssText = 'display:none;flex-direction:column;gap:6px;border-top:1px solid #e2e8f0;padding-top:8px;';
  const htmlInput = document.createElement('textarea');
  htmlInput.id = 'mb-html-input';
  htmlInput.placeholder = '粘贴要预览的 HTML 片段…';
  htmlInput.style.cssText = 'width:100%;height:70px;border:1px solid #cbd5e1;border-radius:6px;padding:6px;font-size:12px;font-family:monospace;resize:vertical;';
  const htmlBtns = document.createElement('div');
  htmlBtns.style.cssText = 'display:flex;gap:6px;';
  const htmlFill = document.createElement('button');
  htmlFill.id = 'mb-html-fill';
  htmlFill.textContent = '填入选中 HTML';
  htmlFill.style.cssText = 'flex:1;padding:6px 0;border:1px solid #e2e8f0;border-radius:6px;background:#f1f5f9;cursor:pointer;font-size:11px;font-weight:700;color:#334155;';
  htmlFill.onclick = fillHtmlPreviewFromSelection;
  const htmlRender = document.createElement('button');
  htmlRender.id = 'mb-html-render';
  htmlRender.textContent = '预览';
  htmlRender.style.cssText = 'flex:1;padding:6px 0;border:none;border-radius:6px;background:#2993c7;color:#fff;cursor:pointer;font-size:11px;font-weight:700;';
  htmlRender.onclick = renderHtmlPreview;
  htmlBtns.append(htmlFill, htmlRender);
  const htmlFrame = document.createElement('iframe');
  htmlFrame.id = 'mb-html-frame';
  htmlFrame.setAttribute('sandbox', 'allow-scripts');
  htmlFrame.style.cssText = 'display:none;width:100%;height:160px;border:1px solid #e2e8f0;border-radius:6px;background:#fff;';
  htmlBox.append(htmlInput, htmlBtns, htmlFrame);

  // 结果区
  const result = document.createElement('div');
  result.id = 'mb-tool-result';
  result.style.cssText = 'display:none;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:8px;';

  const tip = document.createElement('div');
  tip.textContent = '拖动顶部标题栏可移动面板，双击复位；位置自动记忆。';
  tip.style.cssText = 'font-size:10px;color:#94a3b8;line-height:1.4;';

  body.append(zoomRow, grid, htmlBox, result, tip);
  panel.append(header, body);
  document.body.appendChild(panel);

  makeDraggable(panel, header, MB_POS_KEYS.toolbox, () => {
    panel.style.top = '120px';
    panel.style.right = '24px';
  });
  zoomVal.textContent = getPageZoom() + '%';
  return panel;
}

function toggleToolbox() {
  const panel = buildToolbox();
  const isHidden = panel.style.display === 'none' || !panel.style.display;
  panel.style.display = isHidden ? 'flex' : 'none';
  panel.style.pointerEvents = 'auto';
  if (!isHidden) stopElementInspector();
  if (isHidden) {
    // 打开时应用已保存的缩放/暗色/字体
    setToolButtonState('dark', localStorage.getItem(MB_TOOL_KEYS.dark) === '1');
    setToolButtonState('font', localStorage.getItem(MB_TOOL_KEYS.font) === '1');
  }
}

function restoreToolPreferences() {
  try {
    const zoom = getPageZoom();
    if (zoom !== 100) document.documentElement.style.zoom = String(zoom / 100);
    if (localStorage.getItem(MB_TOOL_KEYS.dark) === '1') applyToolDark(true, true);
    if (localStorage.getItem(MB_TOOL_KEYS.font) === '1') applyToolSystemFont(true, true);
  } catch (e) {}
}

// ============================================================
// 悬浮按钮组（可拖动，位置记忆）
// v1.0.16 支持两种工具栏样式：list（旧版垂直列表）/ float（新版自由悬浮，逐按钮独立拖拽、可隐藏）
// ============================================================
const MB_FLOAT_POS_PREFIX = 'mb_float_btn_';   // float 模式逐按钮位置 key 前缀
const MB_FLOAT_HIDE_KEY = 'mb_float_hidden';    // float 模式隐藏按钮集合（逗号分隔 action）

function readToolbarStyle() {
  // 主进程配置为唯一真相源；localStorage 仅在配置尚未到达时兜底，防止旧值与设置页冲突
  try {
    const cfg = window.__mb_config__;
    if (cfg && (cfg.toolbarStyle === 'list' || cfg.toolbarStyle === 'float')) return cfg.toolbarStyle;
  } catch (e) {}
  try { const o = localStorage.getItem('mb_toolbar_style'); if (o === 'list' || o === 'float') return o; } catch (e) {}
  return 'list';
}

// 设置页切换工具栏样式后立即重建（不依赖刷新 webview）
function rebuildFloatingButtons() {
  const old = document.getElementById('mb-helper-btn');
  if (old) old.remove();
  try { localStorage.removeItem('mb_toolbar_style'); } catch (e) {}
  injectFloatingButtons();
}

ipcRenderer.on('toolbar-style-changed', (event, style) => {
  if (style !== 'list' && style !== 'float') return;
  const cfg = window.__mb_config__ || {};
  cfg.toolbarStyle = style;
  window.__mb_config__ = cfg;
  rebuildFloatingButtons();
  showToast(style === 'float' ? '✅ 已切换为新版自由悬浮工具栏' : '✅ 已切换为旧版列表工具栏', 'info', 2200);
});

function getHiddenFloatActions() {
  try { const s = localStorage.getItem(MB_FLOAT_HIDE_KEY) || ''; return s.split(',').filter(Boolean); } catch (e) { return []; }
}
function setFloatActionHidden(action, hidden) {
  try {
    const set = new Set(getHiddenFloatActions());
    if (hidden) set.add(action); else set.delete(action);
    localStorage.setItem(MB_FLOAT_HIDE_KEY, [...set].join(','));
  } catch (e) {}
}

function injectFloatingButtons() {
  if (document.getElementById('mb-helper-btn')) return;
  // 先拉一次主进程配置：同步用默认 list 渲染，异步拿到配置后若样式不一致则原地重建。
  ipcRenderer.invoke('get-config').then(cfg => {
    window.__mb_config__ = cfg;
    const want = (cfg && cfg.toolbarStyle) || 'list';
    const rendered = document.getElementById('mb-helper-btn');
    const current = want === 'float' ? (rendered && rendered.dataset.mbFloat === '1') : !(rendered && rendered.dataset.mbFloat);
    if (rendered && !current) {
      rendered.remove();
      injectFloatingButtons();
    }
  }).catch(() => {});
  const container = document.createElement('div');
  container.id = 'mb-helper-btn';
  container.setAttribute(MB_UI_ATTR, '1');
  // 容器 pointer-events:none 让按钮组之间的空隙与空白区域点击穿透到问卷，
  // 避免固定悬浮层遮挡问卷底部「参加活动」等按钮；仅 dragHandle 与各工具按钮自身接收点击。
  container.style.cssText = `position: fixed; bottom: 90px; right: 24px; display: flex; flex-direction: column; gap: 10px; z-index: 999999; pointer-events: none;`;

  const mkBtn = (text, bg, shadow, handler) => {
    const b = document.createElement('div');
    b.innerHTML = text;
    b.style.cssText = `background: ${bg}; color: white; padding: 12px 22px; border-radius: 30px; cursor: pointer; font-weight: 700; font-size: 14px; box-shadow: 0 6px 20px ${shadow}; font-family: -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif; transition: all 0.2s; user-select: none; text-align: center; pointer-events: auto;`;
    b.onmouseenter = () => { b.style.transform = 'scale(1.05)'; };
    b.onmouseleave = () => { b.style.transform = 'scale(1)'; };
    b.onclick = handler;
    return b;
  };

  const askBtn = mkBtn('🤖 AI 帮我答', 'linear-gradient(135deg, #2993c7, #154963)', 'rgba(41,147,199,0.5)', handleAskAI);
  askBtn.setAttribute('data-mb-action', 'ask');
  const translateBtn = mkBtn('🌐 翻译', 'linear-gradient(135deg, #8b5cf6, #5b21b6)', 'rgba(139,92,246,0.5)', handleTranslate);
  translateBtn.setAttribute('data-mb-action', 'translate');
  const templateBtn = mkBtn('📋 模板', 'linear-gradient(135deg, #22c55e, #15803d)', 'rgba(34,197,94,0.5)', handleTemplate);
  templateBtn.setAttribute('data-mb-action', 'template');
  const toolboxBtn = mkBtn('🧰 工具箱', 'linear-gradient(135deg, #59a21a, #1c4a00)', 'rgba(89,162,26,0.45)', toggleToolbox);
  toolboxBtn.setAttribute('data-mb-action', 'toolbox');

  const style = readToolbarStyle();
  if (style === 'float') {
    injectFloatMode(container, [askBtn, translateBtn, templateBtn, toolboxBtn]);
    restoreToolPreferences();
    return;
  }

  // ---- list 模式（旧版垂直列表）----
  // 拖动手柄：位置记到 localStorage，双击复位
  const dragHandle = document.createElement('div');
  dragHandle.id = 'mb-drag-handle';
  dragHandle.textContent = '⠿ 拖动';
  dragHandle.title = '拖动移动面板，双击复位';
  dragHandle.style.cssText = 'background: rgba(15,23,42,0.72); color: #fff; font-size: 10px; font-weight: 700; padding: 4px 10px; border-radius: 999px; text-align: center; user-select: none; letter-spacing: 1px; pointer-events: auto;';
  container.appendChild(dragHandle);

  container.appendChild(askBtn);
  container.appendChild(translateBtn);
  container.appendChild(templateBtn);
  container.appendChild(toolboxBtn);
  document.body.appendChild(container);

  makeDraggable(container, dragHandle, MB_POS_KEYS.buttons, () => {
    container.style.right = '24px';
    container.style.bottom = '90px';
  });
  restoreToolPreferences();
}

// float 模式：逐按钮独立定位 + 独立拖拽 + 位置持久化 + 越界拉回 + 右键隐藏/恢复
function injectFloatMode(container, btns) {
  container.dataset.mbFloat = '1';
  document.body.appendChild(container);
  container.style.cssText = 'position: fixed; inset: 0; pointer-events: none; z-index: 999999;';
  const hidden = new Set(getHiddenFloatActions());
  btns.forEach((btn) => {
    const action = btn.getAttribute('data-mb-action');
    btn.style.position = 'fixed';
    btn.style.pointerEvents = 'auto';
    // 越界安全兜底（窗口尺寸变化时）
    const key = MB_FLOAT_POS_PREFIX + action;
    const saved = loadStoredPos(key);
    if (saved) {
      const p = clampPos(btn, saved.left, saved.top);
      btn.style.left = p.left + 'px';
      btn.style.top = p.top + 'px';
      btn.style.right = 'auto';
      btn.style.bottom = 'auto';
    } else {
      // 默认排布在右侧一列
      const idx = btns.indexOf(btn);
      btn.style.right = '24px';
      btn.style.top = (120 + idx * 60) + 'px';
      btn.style.left = 'auto';
      btn.style.bottom = 'auto';
    }
    btn.style.cursor = 'grab';
    // 拖拽：鼠标 + 触摸
    const drag = { active: false, sx: 0, sy: 0, ox: 0, oy: 0, moved: false };
    btn.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      drag.active = true; drag.moved = false;
      drag.sx = e.clientX; drag.sy = e.clientY;
      const r = btn.getBoundingClientRect();
      drag.ox = r.left; drag.oy = r.top;
      e.preventDefault();
    });
    const onMove = (ev) => {
      if (!drag.active) return;
      const dx = ev.clientX - drag.sx, dy = ev.clientY - drag.sy;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) drag.moved = true;
      const p = clampPos(btn, drag.ox + dx, drag.oy + dy);
      btn.style.left = p.left + 'px';
      btn.style.top = p.top + 'px';
      btn.style.right = 'auto';
      btn.style.bottom = 'auto';
    };
    const onUp = () => {
      if (!drag.active) return;
      drag.active = false;
      document.removeEventListener('mousemove', onMove, true);
      document.removeEventListener('mouseup', onUp, true);
      if (drag.moved) {
        const r = btn.getBoundingClientRect();
        saveStoredPos(key, { left: r.left, top: r.top });
      }
    };
    btn.addEventListener('mousemove', onMove);
    btn.addEventListener('mouseup', onUp);
    document.addEventListener('mousemove', onMove, true);
    document.addEventListener('mouseup', onUp, true);
    // 右键：隐藏该按钮（可右键容器空白处恢复全部）
    btn.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      setFloatActionHidden(action, true);
      btn.style.display = 'none';
      showToast('已隐藏「' + (btn.textContent || action) + '」按钮（右键空白处可恢复全部）', 'info', 2200);
    });
    // 应用隐藏状态
    if (hidden.has(action)) btn.style.display = 'none';
    container.appendChild(btn);
  });
  // 容器空白处右键：恢复全部隐藏按钮
  container.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    btns.forEach(b => { b.style.display = ''; setFloatActionHidden(b.getAttribute('data-mb-action'), false); });
    showToast('已恢复全部工具栏按钮', 'info', 1800);
  });
}

// ============================================================
// AI 回答
// ============================================================
async function handleAskAI() {
  const hit = getEffectiveSelection();
  const selected = hit ? hit.text : '';
  if (!selected) { showToast('请先用鼠标选中题目文字，再点「AI 帮我答」'); return; }
  const btn = document.querySelector('#mb-helper-btn [data-mb-action="ask"]');
  if (!btn) return;
  const originalHtml = btn.innerHTML;
  btn.innerHTML = '⏳ 生成中...';
  btn.style.pointerEvents = 'none';
  try {
    const config = await ipcRenderer.invoke('get-config');
    const personas = config.personas || [];
    const currentId = config.currentPersonaId || 1;
    const persona = personas.find(p => p.id === currentId);
    const personaText = persona && persona.content ? `\n\n请参考以下用户人设信息，回答时保持信息一致：\n${persona.content}` : '';
    const result = await ipcRenderer.invoke('ask-ai', {
      systemPrompt: `你是市场调研问卷的答题助手。请用自然、口语化的中文回答，像普通人说话，避免过于书面化。控制在 50-150 字。${personaText}`,
      prompt: `问题：${selected}`,
    });
    if (result && result.error) showToast('AI 答题失败：' + result.error, 'error');
    else if (result && result.content) showAnswerPopup('🤖 AI 参考答案', result.content);
    else showToast('AI 答题失败：服务未返回内容', 'error');
  } catch (e) { showToast('AI 答题失败：' + e.message, 'error'); }
  finally {
    btn.innerHTML = originalHtml || '🤖 AI 帮我答';
    btn.style.pointerEvents = 'auto';
  }
}

// ============================================================
// 翻译
// ============================================================
async function handleTranslate() {
  const hit = getEffectiveSelection();
  const selected = hit ? hit.text : '';
  if (!selected) { showToast('请先用鼠标选中要翻译的文字，再点「翻译」'); return; }
  const btn = document.querySelector('#mb-helper-btn [data-mb-action="translate"]');
  if (!btn) return;
  const originalHtml = btn.innerHTML;
  btn.innerHTML = '⏳ 翻译中...';
  btn.style.pointerEvents = 'none';
  try {
    const hasChinese = /[\u4e00-\u9fa5]/.test(selected);
    const targetLang = hasChinese ? '英文' : '中文';
    const result = await ipcRenderer.invoke('ask-ai', {
      systemPrompt: `你是一位专业翻译。请把用户提供的文字翻译成${targetLang}。要求：1. 只输出翻译结果；2. 保持原文格式和语气；3. 翻译要自然通顺。`,
      prompt: selected,
    });
    if (result && result.error) showToast('翻译失败：' + result.error, 'error');
    else if (result && result.content) showAnswerPopup(`🌐 翻译结果（${targetLang}）`, result.content, true);
    else showToast('翻译失败：服务未返回内容', 'error');
  } catch (e) { showToast('翻译失败：' + e.message, 'error'); }
  finally {
    btn.innerHTML = originalHtml || '🌐 翻译';
    btn.style.pointerEvents = 'auto';
  }
}

// ============================================================
// 模板
// ============================================================
async function handleTemplate() {
  // 每次打开都重新拉取：侧边栏新增/编辑模板后，注入层旧缓存不会自动刷新（模板 Bug 根因）
  await loadTemplates();
  if (!templateList.length) {
    showToast('还没有模板，请到侧边栏「答案模板」页面添加', 'info');
    return;
  }
  showTemplatePopup();
}

function showTemplatePopup() {
  const old = document.getElementById('mb-answer-popup');
  if (old) old.remove();

  const overlay = document.createElement('div');
  overlay.id = 'mb-answer-popup';
  // 非阻塞遮罩：pointer-events:none 让点击穿透到问卷输入框（否则点输入框会命中遮罩导致弹窗关闭）
  overlay.style.cssText = `position:fixed;inset:0;background:rgba(0,0,0,0.45);z-index:999998;display:flex;align-items:center;justify-content:center;font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;pointer-events:none;`;

  const box = document.createElement('div');
  box.style.cssText = `background:#fff;padding:24px;border-radius:14px;max-width:560px;width:90%;box-shadow:0 20px 60px rgba(0,0,0,0.4);max-height:80vh;display:flex;flex-direction:column;pointer-events:auto;`;

  box.innerHTML = `
    <div style="display:flex;align-items:center;gap:8px;margin-bottom:14px;">
      <span style="font-weight:800;color:#15803d;font-size:17px;">📋 选择模板</span>
    </div>
    <div style="overflow-y:auto;flex:1;" id="mb-template-list">
      ${templateList.map((t, i) => `
        <div class="mb-tpl-item" data-idx="${i}" style="padding:12px;border:2px solid #e2e8f0;border-radius:8px;margin-bottom:8px;cursor:pointer;transition:0.15s;">
          <div style="font-weight:700;color:#334155;font-size:14px;">${escapeHtml(t.title)}</div>
          <div style="font-size:12px;color:#94a3b8;margin-top:4px;white-space:pre-wrap;">${escapeHtml((t.content || '').slice(0, 100))}</div>
        </div>
      `).join('')}
    </div>
    <div style="margin-top:14px;display:flex;justify-content:flex-end;">
      <button id="mb-tpl-close" style="padding:10px 22px;background:#e5e7eb;color:#333;border:none;border-radius:6px;cursor:pointer;font-weight:700;font-size:14px;">关闭</button>
    </div>
  `;

  overlay.appendChild(box);
  document.body.appendChild(overlay);

  box.querySelectorAll('.mb-tpl-item').forEach(el => {
    el.addEventListener('mouseenter', () => { el.style.borderColor = '#22c55e'; el.style.background = '#f0fdf4'; });
    el.addEventListener('mouseleave', () => { el.style.borderColor = '#e2e8f0'; el.style.background = '#fff'; });
    el.onclick = () => {
      const i = parseInt(el.dataset.idx);
      const t = templateList[i];
      if (!t) return;
      // 先关闭弹窗再插入：避免弹窗遮挡 + 焦点被弹窗抢走导致插入目标错误
      overlay.remove();
      if (insertTextIntoActive(t.content || '')) {
        showToast('✅ 模板已插入', 'info');
      } else {
        showToast('请先点击问卷输入框，再选模板', 'info');
      }
    };
  });

  box.querySelector('#mb-tpl-close').onclick = () => overlay.remove();
  // 遮罩为 pointer-events:none，背景点击关闭已失效；关闭统一走「关闭」按钮
  overlay.onclick = null;
}

// ============================================================
// 答案弹窗（AI 用）
// ============================================================
function showAnswerPopup(title, content, isTranslate = false) {
  const old = document.getElementById('mb-answer-popup');
  if (old) {
    if (typeof old._mbCleanupDrag === 'function') old._mbCleanupDrag();
    old.remove();
  }
  const overlay = document.createElement('div');
  overlay.id = 'mb-answer-popup';
  // 非阻塞遮罩：点击可穿透到底层输入框，不再因点输入框而误关弹窗
  overlay.style.cssText = `position:fixed;inset:0;background:rgba(0,0,0,0.45);z-index:999998;display:flex;align-items:center;justify-content:center;font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;pointer-events:none;`;
  const headerColor = isTranslate ? '#8b5cf6' : '#154963';
  const box = document.createElement('div');
  box.id = 'mb-answer-box';
  // 可拖动窗口：fixed + 左上角坐标定位，仅窗口本体接收点击（遮罩保持 pointer-events:none）
  box.style.cssText = `position:fixed;left:0;top:0;background:#fff;padding:24px;border-radius:14px;max-width:560px;width:90%;box-shadow:0 20px 60px rgba(0,0,0,0.4);pointer-events:auto;`;
  box.innerHTML = `
    <div id="mb-answer-drag-handle" style="display:flex;align-items:center;gap:8px;margin-bottom:14px;cursor:move;user-select:none;-webkit-user-select:none;touch-action:none;">
      <span style="font-weight:800;color:${headerColor};font-size:17px;">${title}</span>
      <span style="margin-left:auto;font-size:11px;color:#94a3b8;font-weight:400;">按住标题拖动</span>
    </div>
    <div id="mb-answer-content" style="background:#f0f8ff;padding:16px;border-radius:8px;line-height:1.7;color:#333;font-size:14px;white-space:pre-wrap;max-height:360px;overflow-y:auto;">${escapeHtml(content)}</div>
    <div style="margin-top:16px;display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap;">
      ${!isTranslate ? `<button id="mb-insert-btn" style="padding:10px 22px;background:#22c55e;color:#fff;border:none;border-radius:6px;cursor:pointer;font-weight:700;font-size:14px;">插入到页面</button>` : ''}
      ${!isTranslate ? `<button id="mb-match-btn" style="padding:10px 22px;background:#8b5cf6;color:#fff;border:none;border-radius:6px;cursor:pointer;font-weight:700;font-size:14px;">匹配选项</button>` : ''}
      <button id="mb-copy-btn" style="padding:10px 22px;background:#2993c7;color:#fff;border:none;border-radius:6px;cursor:pointer;font-weight:700;font-size:14px;">复制</button>
      <button id="mb-close-btn" style="padding:10px 22px;background:#e5e7eb;color:#333;border:none;border-radius:6px;cursor:pointer;font-weight:700;font-size:14px;">关闭</button>
    </div>`;
  overlay.appendChild(box);
  document.body.appendChild(overlay);

  // ---- 居中放置 + 视口内约束 ----
  const clampToViewport = () => {
    const rect = box.getBoundingClientRect();
    const maxLeft = Math.max(0, window.innerWidth - rect.width);
    const maxTop = Math.max(0, window.innerHeight - rect.height);
    const left = Math.min(Math.max(0, parseFloat(box.style.left) || 0), maxLeft);
    const top = Math.min(Math.max(0, parseFloat(box.style.top) || 0), maxTop);
    box.style.left = Math.round(left) + 'px';
    box.style.top = Math.round(top) + 'px';
  };
  {
    const rect = box.getBoundingClientRect();
    box.style.left = Math.round(Math.max(0, (window.innerWidth - rect.width) / 2)) + 'px';
    box.style.top = Math.round(Math.max(0, (window.innerHeight - rect.height) / 2)) + 'px';
    clampToViewport();
  }

  // ---- 拖动（顶部标题区，鼠标 + 触摸）----
  const handle = box.querySelector('#mb-answer-drag-handle');
  const drag = { active: false, startX: 0, startY: 0, origLeft: 0, origTop: 0 };
  const beginDrag = (x, y) => {
    const rect = box.getBoundingClientRect();
    drag.active = true;
    drag.startX = x;
    drag.startY = y;
    drag.origLeft = rect.left;
    drag.origTop = rect.top;
  };
  const moveDrag = (x, y) => {
    if (!drag.active) return;
    box.style.left = Math.round(drag.origLeft + (x - drag.startX)) + 'px';
    box.style.top = Math.round(drag.origTop + (y - drag.startY)) + 'px';
    clampToViewport();
  };
  const endDrag = () => { drag.active = false; };
  const onMouseDown = (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    beginDrag(e.clientX, e.clientY);
  };
  const onMouseMove = (e) => {
    if (!box.isConnected) { cleanupDrag(); return; }
    moveDrag(e.clientX, e.clientY);
  };
  const onMouseUp = () => endDrag();
  const onTouchStart = (e) => {
    const t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
    if (!t) return;
    beginDrag(t.clientX, t.clientY);
  };
  const onTouchMove = (e) => {
    if (!box.isConnected) { cleanupDrag(); return; }
    const t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
    if (!t) return;
    // Android：不阻止 touchmove 默认滚动，仅拖动标题句柄时移动答案弹窗
    moveDrag(t.clientX, t.clientY);
  };
  const onTouchEnd = () => endDrag();
  const onResize = () => { if (!box.isConnected) { cleanupDrag(); return; } clampToViewport(); };
  const cleanupDrag = () => {
    window.removeEventListener('mousemove', onMouseMove);
    window.removeEventListener('mouseup', onMouseUp);
    window.removeEventListener('touchmove', onTouchMove);
    window.removeEventListener('touchend', onTouchEnd);
    window.removeEventListener('touchcancel', onTouchEnd);
    window.removeEventListener('resize', onResize);
  };
  if (handle) {
    handle.addEventListener('mousedown', onMouseDown);
    handle.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onTouchEnd);
    window.addEventListener('touchcancel', onTouchEnd);
    window.addEventListener('resize', onResize);
  }
  overlay._mbCleanupDrag = cleanupDrag;

  box.querySelector('#mb-copy-btn').onclick = () => {
    navigator.clipboard.writeText(content);
    box.querySelector('#mb-copy-btn').innerText = '已复制 ✓';
    setTimeout(() => box.querySelector('#mb-copy-btn').innerText = '复制', 2000);
  };
  const insertBtn = box.querySelector('#mb-insert-btn');
  if (insertBtn) {
    insertBtn.onclick = () => {
      if (insertTextIntoActive(content)) {
        insertBtn.innerText = '已插入 ✓';
        setTimeout(() => insertBtn.innerText = '插入到页面', 2000);
      } else {
        showToast('请先点击问卷的输入框，再点"插入到页面"');
      }
    };
  }
  const matchBtn = box.querySelector('#mb-match-btn');
  if (matchBtn) {
    matchBtn.onclick = () => {
      const res = autoSelectOptionForAnswer(content);
      if (res.ok) {
        matchBtn.innerText = '已匹配 ✓';
        setTimeout(() => matchBtn.innerText = '匹配选项', 2000);
        showToast(`✅ 已匹配选项「${(res.option && res.option.text || '').slice(0, 30)}」`, 'info');
      } else {
        showToast(`未匹配到合适的选项：${res.reason || '请先点击目标题目'}`, 'info');
      }
    };
  }
  box.querySelector('#mb-close-btn').onclick = () => { cleanupDrag(); overlay.remove(); };
  // 遮罩为 pointer-events:none，背景点击关闭已失效；关闭统一走「关闭」按钮
  overlay.onclick = null;
}

// ============================================================
// URL 监听
// ============================================================
function startUrlWatcher() {
  setInterval(() => {
    if (location.href === lastUrl) return;
    const prevUrl = lastUrl;
    lastUrl = location.href;
    if (/survey|question|task\/\d/i.test(prevUrl)) {
      lastSurveyCode = extractSurveyCode(prevUrl) || lastSurveyCode;
    }
    if (/moonbazaar\.xyz\/home/i.test(location.href)) {
      setTimeout(checkAndAutoOpen, 2000);
      if (isLotteryRemoved()) removeLotteryIfNeeded();
      gcCheckedThisSession = false;
      exchangeAttempted = false;
      highValueNotified.clear();
      setTimeout(checkGCTarget, 3000);
    }
  }, 800);
}

// ============================================================
// GC 检测与上报
// ============================================================
function scheduleGCCheck() {
  if (/moonbazaar\.xyz\/home/i.test(location.href)) setTimeout(checkGCTarget, 5000);
}

async function checkGCTarget() {
  if (gcCheckedThisSession) return;
  gcCheckedThisSession = true;
  const config = await ipcRenderer.invoke('get-config');
  const target = config.gcTarget || 0;

  const pageText = document.body.innerText || '';
  const match = pageText.match(/当前拥有[：:]\s*([\d,]+\.?\d*)\s*Gascoin/i)
             || pageText.match(/([\d,]+\.?\d*)\s*Gascoin/i);
  if (!match) return;
  const balance = parseFloat(match[1].replace(/,/g, '')) || 0;
  console.log(`[MB] 当前余额: ${balance} GC，目标: ${target} GC`);

  // 上报到 Worker（5 分钟节流在主进程里做）
  try {
    await ipcRenderer.invoke('record-gc', balance);
  } catch (e) {}

  // 通知 renderer 更新侧边栏进度条
  try {
    window.postMessage({ type: 'mb-gc-balance', balance, target }, '*');
  } catch (e) {}

  if (target > 0 && balance >= target) {
    const res = await ipcRenderer.invoke('check-gc', balance);
    if (res.triggered) showToast(`🎉 GC 目标达成！${balance.toFixed(2)} / ${target} GC`, 'info');
    if (config.autoExchange) {
      setTimeout(() => tryAutoExchange(balance), 2000);
    }
  }
}
// ============================================================
// 问卷结果检测 + 答案上传
// ============================================================
function startSurveyResultDetector() {
  setInterval(() => {
    const pageText = document.body.innerText || '';
    if (document.body.dataset.mbResultHandled === '1') return;
    const isKicked = /您被移出了此问卷|你被移出了此问卷|抱歉.*被移出|被移出了此问卷/i.test(pageText);
    const isCompleted = /问卷已完成|感谢参与|感谢您.*问卷|提交成功|完成问卷/i.test(pageText);

    if (isKicked) {
      document.body.dataset.mbResultHandled = '1';
      const position = lastQuestionIndex > 0 ? `第 ${lastQuestionIndex} 题` : '问卷开始时';
      const code = lastSurveyCode || 'UNKNOWN-' + Date.now();
      ipcRenderer.invoke('upload-kickout', { surveyCode: code, position, notes: '' }).catch(() => {});
      setTimeout(() => {
        document.body.dataset.mbResultHandled = '';
        lastSurveyCode = null;
        lastQuestionIndex = 0;
      }, 15000);
    } else if (isCompleted) {
      document.body.dataset.mbResultHandled = '1';
      handleAnswerUpload();
      setTimeout(() => {
        document.body.dataset.mbResultHandled = '';
        lastSurveyCode = null;
        lastQuestionIndex = 0;
      }, 15000);
    }
  }, 1500);

  // 追踪当前在第几题（使用增强题目提取）
  setInterval(() => {
    if (!/survey|question/i.test(location.href)) return;
    const questions = extractQuestions();
    if (questions.length > 0) {
      for (let i = 0; i < questions.length; i++) {
        const rect = questions[i].element.getBoundingClientRect();
        if (rect.top >= -100 && rect.top < window.innerHeight) {
          lastQuestionIndex = i + 1;
          break;
        }
      }
    }
  }, 2000);
}

// ============================================================
// 收集答案并上传
// ============================================================
async function handleAnswerUpload() {
  const config = await ipcRenderer.invoke('get-config');
  if (config.autoUploadAnswer === false) return;
  if (!lastSurveyCode) return;

  try {
    const answers = {};
    const questions = extractQuestions();
    questions.forEach((q, i) => {
      const qText = (q.text || `Q${i + 1}`).trim().slice(0, 100);
      const selected = q.element.querySelector('input:checked, [aria-checked="true"], [aria-selected="true"], .selected, .active-option');
      const labelText = selected
        ? ((selected.closest('label') || selected.parentElement || selected).innerText || selected.value || '')
        : '';
      const answerText = cleanLine(labelText);
      if (answerText && qText) {
        answers[qText] = answerText.slice(0, 200);
      }
    });

    if (Object.keys(answers).length > 0) {
      await ipcRenderer.invoke('uploadSurvey', { surveyCode: lastSurveyCode, answers });
      console.log('[MB] 问卷答案已上传:', Object.keys(answers).length, '题');
    }
  } catch (e) {
    console.error('[MB] 答案上传失败:', e);
  }
}

// ============================================================
// 提取问卷编号
// ============================================================
function extractSurveyCode(url) {
  const m = url.match(/[?&]id=([^&]+)/) || url.match(/survey\/([^\/]+)/) || url.match(/task\/([^\/]+)/);
  return m ? m[1] : null;
}

// ============================================================
// 仪表盘自动化
// ============================================================
async function checkAndAutoOpen() {
  const config = await ipcRenderer.invoke('get-config');
  if (!/moonbazaar\.xyz\/home/i.test(location.href)) return;

  if (config.autoOpenChat) {
    setTimeout(() => {
      if (document.getElementById('mb-chat-opened')) return;
      const flag = document.createElement('div');
      flag.id = 'mb-chat-opened';
      flag.style.display = 'none';
      document.body.appendChild(flag);
    }, 2000);
  }

  if (config.autoOpenSurvey) {
    setTimeout(() => {
      const threshold = config.surveyThreshold || 500;
      const cards = document.querySelectorAll('.task-card, .offer-card, [data-task]');
      for (const card of cards) {
        const rewardText = card.querySelector('.reward, .amount')?.innerText || '0';
        const reward = parseInt(rewardText.replace(/[^\d]/g, '')) || 0;
        if (reward >= threshold && !card.dataset.mbOpened) {
          card.dataset.mbOpened = '1';
          const title = card.querySelector('.title')?.innerText || '高价值问卷';
          showToast(`🎯 发现高价值问卷：${title} (${reward} GC)`);
          setTimeout(() => card.click(), 500);
          break;
        }
      }
    }, 3000);
  }
}

// ============================================================
// 移除运气游戏
// ============================================================
function isLotteryRemoved() { return document.body.dataset.mbLotteryRemoved === '1'; }

async function removeLotteryIfNeeded() {
  const config = await ipcRenderer.invoke('get-config');
  if (!config.removeLottery) return;
  if (isLotteryRemoved()) return;
  if (!/moonbazaar\.xyz\/home/i.test(location.href)) return;

  document.body.dataset.mbLotteryRemoved = '1';

  document.querySelectorAll('a').forEach(a => {
    const text = a.innerText || '';
    if (/运气游戏|lottery/i.test(text) || /lottery/i.test(a.href)) a.style.display = 'none';
  });

  setInterval(() => {
    document.querySelectorAll('.modal-overlay, .modal, [class*="lottery"]').forEach(el => {
      const text = el.innerText || '';
      if (/运气房间|幸运房间|加入房间|lottery/i.test(text)) { el.style.display = 'none'; el.remove(); }
    });
  }, 2000);
}

// ============================================================
// Toast 提示
// ============================================================
function showToast(msg, type = 'info') {
  const old = document.getElementById('mb-toast');
  if (old) old.remove();
  const colors = {
    info: 'linear-gradient(135deg, #2993c7, #154963)',
    error: 'linear-gradient(135deg, #dc3545, #a02030)',
  };
  const toast = document.createElement('div');
  toast.id = 'mb-toast';
  toast.textContent = msg;
  toast.style.cssText = `position: fixed; top: 20px; left: 50%; transform: translateX(-50%); background: ${colors[type] || colors.info}; color: white; padding: 12px 24px; border-radius: 8px; font-weight: 700; font-size: 14px; z-index: 9999999; box-shadow: 0 6px 20px rgba(0,0,0,0.3); font-family: -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif;`;
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 3000);
}

// ============================================================
// 工具函数
// ============================================================
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

// ============================================================
// Android 外壳入口与触摸拖拽增强（不改动桌面逻辑，仅追加）
// ============================================================
(function () {
  if (window.__mbAndroidInjectAddon) return;
  window.__mbAndroidInjectAddon = true;

  // 外壳 AI 按钮 / 原生 ai-entry 统一入口：按当前选区执行答题/翻译/模板/工具箱
  window.MBOpenAi = function (mode) {
    try {
      if (mode === 'translate') return handleTranslate();
      if (mode === 'template') return handleTemplate();
      if (mode === 'toolbox') return toggleToolbox();
      if (mode === 'ask') return handleAskAI();
      const hit = (typeof getEffectiveSelection === 'function') ? getEffectiveSelection() : null;
      if (hit && hit.text) return handleAskAI();
      if (typeof showToast === 'function') showToast('请先长按选中题目文字，再点「AI 帮我答」/ 顶部 🤖 按钮', 'info', 2600);
      return false;
    } catch (e) { return false; }
  };

  // 悬浮按钮/拖动条支持触摸拖动；不调用 preventDefault，页面滚动与输入不受影响
  const bindTouchDrag = (el, handle) => {
    if (!el || el.dataset.mbTouchDrag === '1' || !handle) return;
    el.dataset.mbTouchDrag = '1';
    handle.style.touchAction = 'none';
    let st = null;
    handle.addEventListener('touchstart', (ev) => {
      const t = ev.touches && ev.touches[0];
      if (!t) return;
      const r = el.getBoundingClientRect();
      st = { x: t.clientX, y: t.clientY, left: r.left, top: r.top, moved: false };
      el.style.left = r.left + 'px';
      el.style.top = r.top + 'px';
      el.style.right = 'auto';
      el.style.bottom = 'auto';
    }, { passive: true });
    handle.addEventListener('touchmove', (ev) => {
      if (!st) return;
      const t = ev.touches && ev.touches[0];
      if (!t) return;
      const dx = t.clientX - st.x, dy = t.clientY - st.y;
      if (Math.abs(dx) > 6 || Math.abs(dy) > 6) st.moved = true;
      const maxL = Math.max(0, window.innerWidth - 40);
      const maxT = Math.max(0, window.innerHeight - 40);
      el.style.left = Math.min(Math.max(0, st.left + dx), maxL) + 'px';
      el.style.top = Math.min(Math.max(0, st.top + dy), maxT) + 'px';
    }, { passive: true });
    const end = () => {
      if (!st) return;
      if (st.moved) el.dataset.mbTouchMoved = '1';
      st = null;
    };
    handle.addEventListener('touchend', end, { passive: true });
    handle.addEventListener('touchcancel', end, { passive: true });
    handle.addEventListener('click', (ev) => {
      if (el.dataset.mbTouchMoved === '1') { el.dataset.mbTouchMoved = ''; ev.stopPropagation(); ev.preventDefault(); }
    }, true);
  };

  const enhanceToolbar = () => {
    const box = document.getElementById('mb-helper-btn');
    if (!box) return;
    if (box.dataset.mbFloat === '1') {
      box.querySelectorAll('[data-mb-action]').forEach(b => {
        b.style.touchAction = 'none';
        bindTouchDrag(b, b);
      });
    } else {
      bindTouchDrag(box, box.querySelector('#mb-drag-handle'));
    }
  };
  let scheduled = false;
  const schedule = () => {
    if (scheduled) return;
    scheduled = true;
    setTimeout(() => { scheduled = false; try { enhanceToolbar(); } catch (e) {} }, 60);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', schedule);
  else schedule();
  try {
    new MutationObserver(schedule).observe(document.body || document.documentElement, { childList: true, subtree: true });
  } catch (e) {}
  setInterval(schedule, 1500);
})();

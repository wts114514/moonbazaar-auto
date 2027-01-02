/* MoonBazaar Helper Android · 手机版 Chrome 风格外壳 v1.0.8
 * 结构：顶部地址栏（主页 / 站点信息 + 标题 + 加载进度 / AI / 刷新 / 新建标签 / 标签数 / 菜单）
 *       + 标签网格（预览 / 切换 / 关闭 / 新建）+ 圆角菜单面板 + 全屏二级页（历史/下载/书签/扩展/商店/浏览器设置）
 *       + 平板左侧标签栏与分屏工具。
 * 约束：悬浮层关闭时不拦截底层页面触摸与滚动；打开时通知原生隐藏覆盖区并显示快照背景。
 */
(function () {
  'use strict';
  if (window.__mbChromeReady) return;
  window.__mbChromeReady = true;

  const HOME_FALLBACK = 'https://moonbazaar.xyz/home';
  const MB = window.__mcBridge || null;
  const api = window.api || {};
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.prototype.slice.call((r || document).querySelectorAll(s));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ico = (name) => '<i class="fas fa-' + name + '"></i>';
  const isHttp = (u) => /^https?:\/\//i.test(String(u || ''));

  const PAGE_TITLES = {
    home: '主页', kickout: '被踢记录', surveys: '问卷记录', echo: '回声洞', email: '邮件助手', site: '站点数据',
    accounts: '多账号', templates: '答案模板', achievements: '成就', history: '历史记录', tutorial: '使用教程',
    theme: '主题', premium: '激活 PRO', feedback: '用户反馈', 'feature-votes': '功能投票', about: '关于', settings: '设置'
  };
  const DEFAULT_GRID = [
    { id: 'newtab', label: '新建标签页', icon: 'plus', action: 'newtab' },
    { id: 'history', label: '历史记录', icon: 'clock-rotate-left', action: 'view:history' },
    { id: 'downloads', label: '下载内容', icon: 'download', action: 'view:downloads' },
    { id: 'bookmarks', label: '书签', icon: 'star', action: 'view:bookmarks' },
    { id: 'extensions', label: '扩展管理', icon: 'puzzle-piece', action: 'view:extensions' },
    { id: 'store', label: '扩展商店', icon: 'store', action: 'view:store' },
    { id: 'ai', label: 'AI 助手', icon: 'robot', action: 'ai' },
    { id: 'theme', label: '主题', icon: 'palette', action: 'page:theme' }
  ];
  const DEFAULT_LIST = [
    { id: 'settings', label: '设置', icon: 'gear', action: 'page:settings' },
    { id: 'browser', label: '浏览器设置与 Profile', icon: 'sliders', action: 'view:browser' },
    { id: 'site', label: '站点数据', icon: 'chart-line', action: 'page:site' },
    { id: 'accounts', label: '多账号', icon: 'users', action: 'page:accounts' },
    { id: 'templates', label: '答案模板', icon: 'layer-group', action: 'page:templates' },
    { id: 'email', label: '邮件助手', icon: 'envelope', action: 'page:email' },
    { id: 'premium', label: '激活 PRO', icon: 'crown', action: 'page:premium' },
    { id: 'about', label: '关于与更新', icon: 'circle-info', action: 'page:about' },
    { id: 'tutorial', label: '使用教程', icon: 'graduation-cap', action: 'page:tutorial' },
    { id: 'feedback', label: '用户反馈', icon: 'comment-medical', action: 'page:feedback' },
    { id: 'feature-votes', label: '功能投票', icon: 'thumbs-up', action: 'page:feature-votes' }
  ];

  const state = {
    cfg: {}, pro: { isPro: false, permissions: null, token: '' }, proAt: 0,
    menuGrid: DEFAULT_GRID.slice(), menuList: DEFAULT_LIST.slice(),
    view: null, viewTimer: null, gridOpen: false, menuOpen: false, editing: false,
    extensionsDev: false, extensions: [], storeItems: [], lastActiveId: '', lastTabSig: '',
    saveTimer: null, upgrading: false
  };

  // ============================== 基础工具 ==============================
  function callNativeToast(msg) {
    try {
      if (window.AndroidBridge && typeof window.AndroidBridge.toast === 'function') {
        window.AndroidBridge.toast(String(msg));
        return;
      }
    } catch (e) {}
    if (MB && MB.call && window.AndroidBridge && typeof window.AndroidBridge.call === 'function') {
      MB.call('android-toast', String(msg));
    }
  }
  function shellOverlayOpen() {
    return !!(state.view || state.gridOpen || state.menuOpen);
  }
  function toast(msg, ms) {
    const text = String(msg == null ? '' : msg);
    if (!text) return;
    if (!shellOverlayOpen()) { callNativeToast(text); return; }
    const el = $('#mc-toast'); if (!el) { callNativeToast(text); return; }
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.remove('show'), ms || 2600);
  }
  async function confirmBox(msg, opts) {
    if (typeof window.mbConfirm === 'function') {
      try { return await window.mbConfirm(msg, opts || {}); } catch (e) {}
    }
    return window.confirm(msg);
  }
  async function promptBox(title, def, placeholder) {
    if (typeof window.mbPrompt === 'function') {
      try { return await window.mbPrompt(title, def || '', placeholder || ''); } catch (e) {}
    }
    return window.prompt(title, def || '');
  }
  function syncNow() {
    if (MB && MB.syncViewportNow) { try { MB.syncViewportNow(); } catch (e) {} }
  }
  function fmtTime(ts) {
    try {
      const d = new Date(Number(ts) || ts);
      if (isNaN(d.getTime())) return String(ts || '');
      const p = (n) => (n < 10 ? '0' + n : '' + n);
      return (d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
    } catch (e) { return ''; }
  }
  function hostOf(url) {
    try { return new URL(url).host; } catch (e) { return ''; }
  }
  function faviconOf(url) {
    const h = hostOf(url);
    return h ? ('https://' + h + '/favicon.ico') : '';
  }
  function fmtBytes(n) {
    const v = Number(n) || 0;
    if (v >= 1048576) return (v / 1048576).toFixed(1) + ' MB';
    if (v >= 1024) return Math.round(v / 1024) + ' KB';
    return v + ' B';
  }

  // ============================== 标签 / 页面状态 ==============================
  function tabItems() { return $$('#tab-bar .tab-item'); }
  function wrappers() { return $$('#webview-container > .webview-wrapper'); }
  function activeIndex() { return tabItems().findIndex(el => el.classList.contains('active')); }
  function visibleSection() {
    const sec = $$('main > section[id^="page-"]').find(s => !s.classList.contains('hidden'));
    return sec ? sec.id.replace(/^page-/, '') : 'home';
  }
  function homeVisible() { return visibleSection() === 'home'; }
  function tabInfo(i) {
    const items = tabItems();
    const item = items[i];
    let title = '';
    if (item) {
      const t = item.querySelector('.tab-title');
      title = (t && (t.getAttribute('title') || t.textContent)) || '';
    }
    const w = wrappers()[i];
    const wv = w ? (w.querySelector('.pane-main mb-webview') || w.querySelector('mb-webview')) : null;
    let url = '';
    try { url = (wv && wv.getURL && wv.getURL()) || ''; } catch (e) {}
    if (!isHttp(url)) url = '';
    // v1.0.5：不再把占位“加载中...”当成页面标题——加载中由进度条表达，标题回退到真实标题 / 域名 / 新标签页
    const st = (wv && wv._state) || {};
    const isPlaceholder = (s) => !s || /^加载中/.test(String(s).trim());
    const candidates = [title, st.title, st.url, url];
    let real = '';
    for (const c of candidates) {
      if (!isPlaceholder(c)) { real = String(c); break; }
    }
    if (!real) real = url ? hostOf(url) : '新标签页';
    return { title: real, url, host: hostOf(url), id: (wv && wv._id) || '' };
  }
  function activeTabInfo() {
    const i = activeIndex();
    return tabInfo(i < 0 ? 0 : i);
  }
  function cfgHome() {
    const h = state.cfg && state.cfg.browserHome;
    return (typeof h === 'string' && isHttp(h)) ? h : HOME_FALLBACK;
  }
  function isTablet() { return document.documentElement.classList.contains('mb-tablet'); }

  function switchTo(i) {
    const items = tabItems();
    if (items[i]) items[i].click();
  }
  function closeTabAt(i) {
    const items = tabItems();
    const x = items[i] && items[i].querySelector('.tab-close');
    if (x) x.click();
  }
  function newTab() {
    const add = document.querySelector('#tab-bar .tab-add');
    if (add) { add.click(); return true; }
    navigate(cfgHome());
    return false;
  }
  function navigate(url) {
    let u = String(url || '').trim();
    if (!u) return;
    if (!/^[a-z][a-z0-9+.-]*:/i.test(u)) u = 'https://' + u;
    if (!isHttp(u)) { toast('仅支持 http/https 地址'); return; }
    closeMenu(); closeView(); closeGrid();
    if (!homeVisible()) {
      const nav = $('.sidebar-item[data-page="home"]');
      if (nav) nav.click();
    }
    const wv = activeWebviewEl();
    const input = $('#nav-url');
    if (input) input.value = u;
    if (wv) { try { wv.src = u; } catch (e) {} }
    else { const go = $('#nav-go'); if (go) go.click(); }
  }
  function activeWebviewEl() {
    if (MB && MB.activeWebview) { try { return MB.activeWebview(); } catch (e) {} }
    return document.querySelector('.webview-wrapper.active .webview-pane.active-pane mb-webview');
  }
  function buildSearchUrl(q) {
    const eng = (state.cfg && state.cfg.defaultSearchEngine) || 'bing';
    const base = eng === 'google' ? 'https://www.google.com/search?q=' : eng === 'baidu' ? 'https://www.baidu.com/s?wd=' : 'https://www.bing.com/search?q=';
    return base + encodeURIComponent(q);
  }
  function goHome() {
    closeMenu(); closeView(); closeGrid(); stopEditing(true);
    if (!homeVisible()) { const nav = $('.sidebar-item[data-page="home"]'); if (nav) nav.click(); }
    navigate(cfgHome());
  }
  function openPage(name) {
    closeMenu(); closeView(); closeGrid(); stopEditing(true);
    const nav = document.querySelector('.sidebar-item[data-page="' + name + '"]');
    if (!nav) { toast('未找到页面：' + name); return; }
    nav.click();
    setTimeout(syncTopbar, 40);
  }
  function openAi() {
    closeMenu(); closeView(); closeGrid(); stopEditing(true);
    if (!homeVisible()) { const nav = $('.sidebar-item[data-page="home"]'); if (nav) nav.click(); }
    setTimeout(() => {
      const wv = activeWebviewEl();
      if (wv && wv._id && window.AndroidBridge && typeof window.AndroidBridge.webviewAction === 'function') {
        try { window.AndroidBridge.webviewAction(wv._id, 'ai-entry', ''); } catch (e) {}
        toast('已唤起页面 AI：先长按选中题目文字，再点「AI 帮我答」/「翻译」', 2800);
      } else {
        toast('当前页面暂不支持 AI 注入', 2200);
      }
    }, 220);
  }

  // ============================== 地址栏 ==============================
  function startEditing() {
    if (state.view || state.gridOpen || state.menuOpen) return;
    state.editing = true;
    const input = $('#nav-url');
    document.documentElement.classList.add('mc-editing');
    if (input) {
      const info = activeTabInfo();
      input.value = homeVisible() ? (info.url || '') : '';
      setTimeout(() => { try { input.focus(); input.select(); } catch (e) {} }, 30);
    }
    syncNow();
  }
  function stopEditing(restore) {
    if (!state.editing) return;
    state.editing = false;
    document.documentElement.classList.remove('mc-editing');
    const input = $('#nav-url');
    if (input) {
      if (restore) input.value = activeTabInfo().url || '';
      try { input.blur(); } catch (e) {}
    }
    setTimeout(syncTopbar, 30);
    syncNow();
  }
  function normalizeAddressInput(input) {
    const raw = String((input && input.value) || '').trim();
    if (!raw) return;
    const looksUrl = /^[a-z][a-z0-9+.-]*:/i.test(raw) ||
      /^[\w-]+(\.[\w-]+)+(:\d+)?(\/.*)?$/i.test(raw) ||
      /^localhost(:\d+)?(\/.*)?$/i.test(raw);
    if (!looksUrl) input.value = buildSearchUrl(raw);
  }

  // ============================== DOM 构建 ==============================
  function build() {
    if (document.getElementById('mc-topbar')) return;
    const root = document.createElement('div');
    root.id = 'mc-root';
    root.innerHTML = [
      '<header id="mc-topbar" role="toolbar">',
      '  <button id="mc-home-btn" class="mc-icon-btn" type="button" title="主页" aria-label="主页">' + ico('house') + '</button>',
      '  <div id="mc-pill" role="search">',
      '    <span id="mc-pill-icon" class="mc-pill-icon">' + ico('lock') + '</span>',
      '    <div id="mc-pill-text"><div id="mc-page-title">MoonBazaar Helper</div><div id="mc-page-host">moonbazaar.xyz</div></div>',
      '    <button id="mc-pill-cancel" class="mc-pill-btn" type="button" title="取消" aria-label="取消">' + ico('xmark') + '</button>',
      '    <div id="mc-progress"></div>',
      '  </div>',
      '  <button id="mc-ai-btn" class="mc-icon-btn mc-ai" type="button" title="AI 助手" aria-label="AI 助手">🤖</button>',
      '  <button id="mc-newtab-btn" class="mc-icon-btn" type="button" title="新建标签页" aria-label="新建标签页">' + ico('plus') + '</button>',
      '  <button id="mc-tabcount-btn" class="mc-tabcount" type="button" title="标签页" aria-label="标签页"><span id="mc-tabcount">1</span></button>',
      '  <button id="mc-more-btn" class="mc-icon-btn" type="button" title="菜单" aria-label="菜单">' + ico('ellipsis-vertical') + '</button>',
      '</header>',
      '<aside id="mc-rail" aria-label="标签页侧栏">',
      '  <div class="mc-rail-head"><span>标签页</span><button id="mc-rail-split" class="mc-rail-new" type="button" data-mc-split="toggle" title="分屏浏览">' + ico('table-columns') + '</button><button id="mc-rail-new" class="mc-rail-new" type="button" title="新建标签页">' + ico('plus') + '</button></div>',
      '  <div id="mc-rail-tabs"></div>',
      '  <div class="mc-rail-apps">',
      '    <button type="button" data-rail-app="view:bookmarks" title="书签">' + ico('star') + '</button>',
      '    <button type="button" data-rail-app="view:history" title="历史">' + ico('clock-rotate-left') + '</button>',
      '    <button type="button" data-rail-app="view:downloads" title="下载">' + ico('download') + '</button>',
      '    <button type="button" data-rail-app="view:extensions" title="扩展">' + ico('puzzle-piece') + '</button>',
      '    <button type="button" data-rail-app="page:settings" title="设置">' + ico('gear') + '</button>',
      '    <button type="button" data-rail-app="menu" title="菜单">' + ico('ellipsis-vertical') + '</button>',
      '  </div>',
      '</aside>',
      '<div id="mc-snap-layer"><img id="mc-snap-img" alt=""></div>',
      '<section id="mc-tabgrid" aria-label="标签页网格">',
      '  <div class="mc-grid-head"><div id="mc-grid-title">标签页</div><button id="mc-grid-new" class="mc-pill-action" type="button">' + ico('plus') + ' 新建</button><button id="mc-grid-done" class="mc-text-btn" type="button">完成</button></div>',
      '  <div id="mc-grid-cards"></div>',
      '  <button id="mc-grid-add" class="mc-grid-add" type="button">' + ico('plus') + ' 新建标签页</button>',
      '</section>',
      '<div id="mc-menu-layer"><div id="mc-menu-panel"><div id="mc-menu-handle"></div><div id="mc-menu-content"></div></div></div>',
      '<section id="mc-view" aria-label="页面">',
      '  <div class="mc-view-head"><button id="mc-view-back" class="mc-icon-btn" type="button" title="返回" aria-label="返回">' + ico('arrow-left') + '</button><div id="mc-view-title">页面</div><button id="mc-view-action" class="mc-text-btn" type="button">操作</button></div>',
      '  <div id="mc-view-body"></div>',
      '</section>',
      '<div id="mc-fail"><div class="mc-fail-card">' + ico('triangle-exclamation') + '<div id="mc-fail-text">无法打开该网页</div><div class="mc-fail-btns"><button id="mc-fail-retry" class="mc-btn primary" type="button">重试</button><button id="mc-fail-system" class="mc-btn" type="button">用系统浏览器打开</button><button id="mc-fail-close" class="mc-btn ghost" type="button">关闭</button></div></div></div>',
      '<div id="mc-toast" role="status"></div>',
      '<div id="mc-tabbar-holder"></div>',
      '<div id="mc-nav-holder"></div>'
    ].join('\n');
    document.body.appendChild(root);

    // 搬移桌面节点：保留 renderer.js 既有事件监听器
    const move = (id, parent) => {
      const el = document.getElementById(id);
      if (!el || !parent) return null;
      parent.appendChild(el);
      return el;
    };
    const pill = $('#mc-pill');
    const pillCancel = $('#mc-pill-cancel');
    const navUrl = document.getElementById('nav-url');
    const navGo = document.getElementById('nav-go');
    if (navUrl) pill.insertBefore(navUrl, pillCancel);
    if (navGo) pill.insertBefore(navGo, pillCancel);
    const navReload = document.getElementById('nav-reload');
    const aiBtn = $('#mc-ai-btn');
    if (navReload && aiBtn) aiBtn.parentNode.insertBefore(navReload, aiBtn.nextSibling);
    if (navReload) { navReload.classList.add('mc-icon-btn'); navReload.innerHTML = ico('rotate-right'); }
    move('tab-bar', $('#mc-tabbar-holder'));
    const navHolder = $('#mc-nav-holder');
    ['nav-back', 'nav-forward', 'nav-home', 'nav-split'].forEach(id => move(id, navHolder));

    bindEvents();
    renderMenu();
    syncTopbar();
    syncRail();
  }

  // ============================== 事件 ==============================
  function bindEvents() {
    $('#mc-home-btn').onclick = (e) => { e.preventDefault(); goHome(); };
    $('#mc-pill').addEventListener('click', (e) => {
      if (e.target.closest('#nav-go, #mc-pill-cancel, #nav-url')) return;
      if (!state.editing) startEditing();
    });
    $('#mc-pill-cancel').onclick = (e) => { e.preventDefault(); e.stopPropagation(); stopEditing(true); };
    $('#mc-ai-btn').onclick = (e) => { e.preventDefault(); openAi(); };
    $('#mc-newtab-btn').onclick = (e) => { e.preventDefault(); if (newTab()) toast('已新建标签页'); };
    $('#mc-tabcount-btn').onclick = (e) => { e.preventDefault(); openGrid(); };
    $('#mc-more-btn').onclick = (e) => { e.preventDefault(); e.stopPropagation(); toggleMenu(); };
    $('#mc-grid-done').onclick = () => closeGrid();
    $('#mc-grid-new').onclick = () => { newTab(); closeGrid(); };
    $('#mc-grid-add').onclick = () => { newTab(); closeGrid(); };
    $('#mc-grid-cards').addEventListener('click', (e) => {
      const x = e.target.closest('[data-close]');
      if (x) { e.stopPropagation(); closeTabAt(Number(x.dataset.close)); setTimeout(renderGrid, 120); return; }
      const card = e.target.closest('.mc-tab-card');
      if (card) { switchTo(Number(card.dataset.i)); closeGrid(); }
    });
    $('#mc-menu-layer').addEventListener('click', (e) => {
      if (e.target.id === 'mc-menu-layer') { closeMenu(); return; }
      const b = e.target.closest('[data-action]');
      if (b) { const action = b.dataset.action; closeMenu(); runAction(action); }
    });
    $('#mc-view-back').onclick = () => closeView();
    $('#mc-rail').addEventListener('click', (e) => {
      const x = e.target.closest('[data-close]');
      if (x) { e.stopPropagation(); closeTabAt(Number(x.dataset.close)); setTimeout(() => { renderRail(); renderGrid(); }, 120); return; }
      const tab = e.target.closest('.mc-rail-tab');
      if (tab) { switchTo(Number(tab.dataset.i)); return; }
      const app = e.target.closest('[data-rail-app]');
      if (app) { const a = app.dataset.railApp; if (a === 'menu') openMenu(); else runAction(a); }
    });
    $('#mc-rail-new').onclick = () => { newTab(); };

    // 失败页
    $('#mc-fail-retry').onclick = () => {
      const u = state.failUrl || activeTabInfo().url || cfgHome();
      $('#mc-fail').classList.remove('show'); syncNow(); navigate(u);
    };
    $('#mc-fail-system').onclick = () => {
      const u = state.failUrl || activeTabInfo().url;
      $('#mc-fail').classList.remove('show'); syncNow();
      if (u && api.openExternal) { try { api.openExternal(u); } catch (e) {} }
    };
    $('#mc-fail-close').onclick = () => { $('#mc-fail').classList.remove('show'); syncNow(); };

    // 地址输入：捕获阶段规范化搜索词；回车/前往后退出编辑
    document.addEventListener('keydown', (e) => {
      const t = e.target;
      if (t && t.id === 'nav-url' && e.key === 'Enter') {
        normalizeAddressInput(t);
        state.editing = false;
        document.documentElement.classList.remove('mc-editing');
        try { t.blur(); } catch (err) {}
        setTimeout(syncTopbar, 40);
        syncNow();
      } else if (e.key === 'Escape' && state.editing) {
        stopEditing(true);
      }
    }, true);
    const navUrlEl = $('#nav-url');
    if (navUrlEl) {
      navUrlEl.addEventListener('focus', () => {
        if (!state.editing) { state.editing = true; document.documentElement.classList.add('mc-editing'); }
      });
      navUrlEl.addEventListener('blur', () => {
        setTimeout(() => {
          if (document.activeElement !== navUrlEl && state.editing) {
            state.editing = false; document.documentElement.classList.remove('mc-editing'); setTimeout(syncTopbar, 30); syncNow();
          }
        }, 180);
      });
    }
    const navGoEl = $('#nav-go');
    if (navGoEl) navGoEl.addEventListener('click', () => {
      normalizeAddressInput($('#nav-url'));
      setTimeout(() => { state.editing = false; document.documentElement.classList.remove('mc-editing'); if (navUrlEl) navUrlEl.blur(); setTimeout(syncTopbar, 40); syncNow(); }, 0);
    });

    // 标签变化：同步计数 / 侧栏 / 标签网格 / 保存标签页
    try {
      const bar = document.getElementById('tab-bar');
      if (bar) new MutationObserver(() => { onTabsChanged(); }).observe(bar, { childList: true, subtree: true, characterData: true });
    } catch (e) {}

    // 侧栏分屏工具
    document.addEventListener('click', (e) => {
      const b = e.target.closest && e.target.closest('[data-mc-split]');
      if (!b) return;
      const cmd = b.dataset.mcSplit;
      const splitBtn = document.getElementById('nav-split');
      if (cmd === 'toggle') { if (splitBtn) splitBtn.click(); }
      else if (cmd === 'swap') {
        const panes = $$('.webview-wrapper.active .webview-pane');
        if (panes.length >= 2) { const p0 = panes[0], p1 = panes[1]; p0.click(); }
      } else if (cmd === 'close') { if (splitBtn && splitBtn.classList.contains('active')) splitBtn.click(); }
    }, true);

    // 事件桥
    window.addEventListener('AndroidBridgeEvent', (e) => {
      const d = e.detail || {};
      if (d.channel === 'chrome:progress') onProgress(d.data || {});
      else if (d.channel === 'webview-load-failed') onLoadFailed(d.data || {});
      else if (d.channel === 'downloads-changed') { if (state.view === 'downloads') renderView('downloads'); }
      else if (d.channel === 'extensions-changed') { if (state.view === 'extensions') renderView('extensions'); }
      else if (d.channel === 'ui-hot-update-ready') applyCloudBundle(d.data);
    });
    window.addEventListener('pagehide', () => saveTabsNow());
    document.addEventListener('visibilitychange', () => { if (document.hidden) saveTabsNow(); });
  }

  function onTabsChanged() {
    const items = tabItems();
    const sig = items.map(t => {
      const tt = t.querySelector('.tab-title');
      return (t.classList.contains('active') ? '*' : '') + (tt ? (tt.getAttribute('title') || tt.textContent) : '');
    }).join('|');
    if (sig !== state.lastTabSig) {
      state.lastTabSig = sig;
      syncTopbar();
      renderRail();
      if (state.gridOpen) renderGrid();
      saveTabsSoon();
    }
    const count = $('#mc-tabcount');
    if (count) count.textContent = String(items.length || 1);
  }
  function saveTabsSoon() {
    clearTimeout(state.saveTimer);
    state.saveTimer = setTimeout(saveTabsNow, 900);
  }
  function saveTabsNow() {
    try {
      const urls = wrappers().map(w => {
        const wv = w.querySelector('.pane-main mb-webview');
        try { return (wv && wv.getURL && wv.getURL()) || ''; } catch (e) { return ''; }
      }).filter(u => isHttp(u));
      if (window.api && typeof window.api.saveOpenTabs === 'function') window.api.saveOpenTabs(urls);
    } catch (e) {}
  }

  // ============================== 顶栏 / 进度 ==============================
  function syncTopbar() {
    const count = $('#mc-tabcount');
    if (count) count.textContent = String(tabItems().length || 1);
    const titleEl = $('#mc-page-title'), hostEl = $('#mc-page-host'), iconEl = $('#mc-pill-icon');
    if (!titleEl || !hostEl) return;
    if (state.editing) return;
    if (homeVisible()) {
      const info = activeTabInfo();
      titleEl.textContent = info.title || '新标签页';
      hostEl.textContent = info.host || 'moonbazaar.xyz';
      if (iconEl) iconEl.innerHTML = ico(info.url && /^https:/i.test(info.url) ? 'lock' : 'circle-info');
    } else {
      const sec = visibleSection();
      titleEl.textContent = PAGE_TITLES[sec] || 'MoonBazaar Helper';
      hostEl.textContent = 'MoonBazaar Helper';
      if (iconEl) iconEl.innerHTML = ico('layer-group');
    }
  }
  function onProgress(d) {
    const wv = activeWebviewEl();
    const id = (wv && wv._id) || '';
    if (d.id && id && d.id !== id) return;
    const bar = $('#mc-progress');
    if (!bar) return;
    const p = Math.max(0, Math.min(100, Number(d.progress) || 0));
    bar.style.width = p + '%';
    bar.style.opacity = d.loading ? '1' : '0';
    if (!d.loading) {
      syncTopbar();
      setTimeout(() => { bar.style.opacity = '0'; bar.style.width = '0%'; }, 320);
    }
  }
  function onLoadFailed(d) {
    if (d.isMainFrame === false) return;
    const wv = activeWebviewEl();
    if (d.id && wv && wv._id && d.id !== wv._id) return;
    state.failUrl = d.url || '';
    const text = $('#mc-fail-text');
    if (text) text.textContent = '无法打开该网页（' + (d.errorDescription || ('错误 ' + (d.errorCode || '未知'))) + '）';
    const box = $('#mc-fail');
    if (box && homeVisible()) { box.classList.add('show'); syncTopbar(); syncNow(); }
  }

  // ============================== 快照背景 ==============================
  function snapshotOf(id) {
    if (!id) return '';
    try {
      const s = typeof api.mbSnapshotTab === 'function' ? api.mbSnapshotTab(id) : '';
      return (typeof s === 'string' && s.indexOf('data:image') === 0) ? s : '';
    } catch (e) { return ''; }
  }
  function showSnapLayer() {
    if (!homeVisible()) { hideSnapLayer(); return; }
    const info = activeTabInfo();
    const img = snapshotOf(info.id);
    const layer = $('#mc-snap-layer'), el = $('#mc-snap-img');
    if (!layer || !el) return;
    if (img) { el.src = img; layer.classList.add('show'); }
    else { layer.classList.remove('show'); }
  }
  function hideSnapLayer() {
    const layer = $('#mc-snap-layer');
    if (layer) layer.classList.remove('show');
  }

  // ============================== 标签网格 ==============================
  function openGrid() {
    if (state.gridOpen) return;
    closeMenu(); stopEditing(true);
    state.gridOpen = true;
    $('#mc-tabgrid').classList.add('open');
    document.documentElement.classList.add('mc-overlay-open');
    renderGrid();
    syncNow();
  }
  function closeGrid() {
    if (!state.gridOpen) return;
    state.gridOpen = false;
    $('#mc-tabgrid').classList.remove('open');
    document.documentElement.classList.remove('mc-overlay-open');
    syncNow();
  }
  function renderGrid() {
    const box = $('#mc-grid-cards');
    if (!box) return;
    const items = tabItems();
    const title = $('#mc-grid-title');
    if (title) title.textContent = '标签页（' + items.length + '）';
    if (!items.length) { box.innerHTML = '<div class="mc-empty">暂无标签页</div>'; return; }
    box.innerHTML = items.map((it, i) => {
      const info = tabInfo(i);
      const snap = snapshotOf(info.id);
      const fav = faviconOf(info.url);
      const active = it.classList.contains('active');
      return '<div class="mc-tab-card' + (active ? ' active' : '') + '" data-i="' + i + '">' +
        '<button class="mc-tab-x" type="button" data-close="' + i + '" aria-label="关闭标签页">' + ico('xmark') + '</button>' +
        '<div class="mc-tab-shot">' +
          (snap ? '<img src="' + snap + '" alt="">' : '<div class="mc-tab-shot-fallback">' + (fav ? '<img src="' + esc(fav) + '" alt="" onerror="this.style.display=\'none\'">' : ico('globe')) + '</div>') +
        '</div>' +
        '<div class="mc-tab-meta">' + (fav ? '<img class="mc-fav" src="' + esc(fav) + '" alt="" onerror="this.style.display=\'none\'">' : '') +
          '<div class="mc-tab-titles"><div class="mc-tab-title">' + esc(info.title) + '</div><div class="mc-tab-host">' + esc(info.host || '新标签页') + '</div></div>' +
        '</div></div>';
    }).join('');
  }

  // ============================== 平板左侧标签栏 ==============================
  function syncRail() {
    document.documentElement.classList.toggle('mc-tablet', isTablet());
    renderRail();
  }
  function renderRail() {
    if (!isTablet()) return;
    const box = $('#mc-rail-tabs');
    if (!box) return;
    const items = tabItems();
    box.innerHTML = items.map((it, i) => {
      const info = tabInfo(i);
      const fav = faviconOf(info.url);
      return '<div class="mc-rail-tab' + (it.classList.contains('active') ? ' active' : '') + '" data-i="' + i + '">' +
        (fav ? '<img src="' + esc(fav) + '" alt="" onerror="this.style.display=\'none\'">' : ico('globe')) +
        '<span class="mc-rail-title">' + esc(info.title) + '</span>' +
        '<button type="button" data-close="' + i + '" aria-label="关闭标签页">' + ico('xmark') + '</button></div>';
    }).join('');
  }

  // ============================== 菜单（圆角面板） ==============================
  function openMenu() {
    if (state.menuOpen) return;
    closeGrid(); stopEditing(true);
    state.menuOpen = true;
    renderMenu();
    showSnapLayer();
    $('#mc-menu-layer').classList.add('open');
    document.documentElement.classList.add('mc-overlay-open');
    syncNow();
  }
  function closeMenu() {
    if (!state.menuOpen) return;
    state.menuOpen = false;
    $('#mc-menu-layer').classList.remove('open');
    hideSnapLayer();
    document.documentElement.classList.remove('mc-overlay-open');
    syncNow();
  }
  function toggleMenu() { if (state.menuOpen) closeMenu(); else openMenu(); }
  function renderMenu() {
    const box = $('#mc-menu-content');
    if (!box) return;
    const grid = state.menuGrid.slice(0, 8).map(m =>
      '<button class="mc-menu-tile" type="button" data-action="' + esc(m.action) + '"><span class="mc-menu-tile-ico">' + ico(m.icon || 'circle') + '</span><span>' + esc(m.label) + '</span></button>').join('');
    const list = state.menuList.map(m =>
      '<button class="mc-menu-row" type="button" data-action="' + esc(m.action) + '">' + ico(m.icon || 'circle') + '<span>' + esc(m.label) + '</span>' + ico('chevron-right') + '</button>').join('');
    box.innerHTML = '<div class="mc-menu-grid">' + grid + '</div><div class="mc-menu-sep"></div><div class="mc-menu-list">' + list + '</div>';
  }
  function runAction(action) {
    if (!action) return;
    if (action === 'newtab') { if (newTab()) toast('已新建标签页'); return; }
    if (action === 'ai') { openAi(); return; }
    if (action === 'home') { goHome(); return; }
    if (action.indexOf('view:') === 0) { showView(action.slice(5)); return; }
    if (action.indexOf('page:') === 0) { openPage(action.slice(5)); return; }
    toast('未知操作：' + action);
  }

  // ============================== 全屏二级页 ==============================
  const VIEW_TITLES = { history: '历史记录', downloads: '下载内容', bookmarks: '书签', extensions: '扩展管理', store: '扩展商店', browser: '浏览器设置' };
  function showView(name) {
    closeMenu(); closeGrid(); stopEditing(true);
    state.view = name;
    const view = $('#mc-view');
    view.classList.add('open');
    document.documentElement.classList.add('mc-overlay-open');
    $('#mc-view-title').textContent = VIEW_TITLES[name] || name;
    $('#mc-view-body').innerHTML = '<div class="mc-empty">加载中…</div>';
    $('#mc-view-action').style.display = 'none';
    syncNow();
    renderView(name);
  }
  function closeView() {
    if (!state.view) return;
    state.view = null;
    clearInterval(state.viewTimer); state.viewTimer = null;
    $('#mc-view').classList.remove('open');
    document.documentElement.classList.remove('mc-overlay-open');
    $('#mc-view-body').innerHTML = '';
    syncNow();
    setTimeout(syncTopbar, 30);
  }
  async function renderView(name) {
    const body = $('#mc-view-body'), action = $('#mc-view-action');
    if (!body || state.view !== name) return;
    clearInterval(state.viewTimer); state.viewTimer = null;
    action.style.display = 'none'; action.onclick = null;
    const scroll = body.scrollTop;
    try {
      if (name === 'history') await viewHistory(body, action);
      else if (name === 'downloads') await viewDownloads(body, action);
      else if (name === 'bookmarks') await viewBookmarks(body, action);
      else if (name === 'extensions') await viewExtensions(body, action);
      else if (name === 'store') await viewStore(body, action);
      else if (name === 'browser') await viewBrowser(body, action);
    } catch (e) {
      body.innerHTML = '<div class="mc-empty">加载失败：' + esc((e && e.message) || e) + '</div>';
    }
    body.scrollTop = scroll;
  }
  function emptyBox(text) { return '<div class="mc-empty">' + esc(text) + '</div>'; }

  async function viewHistory(body, action) {
    const raw = await api.historyList();
    const list = Array.isArray(raw) ? raw.slice().reverse() : [];
    action.style.display = ''; action.textContent = '清空';
    action.onclick = async () => {
      const ok = await confirmBox('清空全部历史记录？此操作不可恢复。', { title: '清空历史记录', okText: '清空', danger: true });
      if (!ok) return;
      await api.historyClear();
      renderView('history');
    };
    if (!list.length) { body.innerHTML = emptyBox('暂无历史记录'); return; }
    body.innerHTML = '<div class="mc-list">' + list.slice(0, 300).map(h => {
      const title = h.title || h.detail || '访问记录';
      const url = isHttp(h.detail) ? h.detail : (isHttp(h.url) ? h.url : '');
      const at = h.at || h.time || h.createdAt || '';
      const badge = h.type && h.type !== 'visit' ? '<span class="mc-chip">' + esc(h.type) + '</span>' : '';
      return '<button class="mc-list-row" type="button" data-url="' + esc(url) + '">' +
        '<span class="mc-row-ico">' + ico(url ? 'globe' : 'clock-rotate-left') + '</span>' +
        '<span class="mc-row-main"><span class="mc-row-title">' + esc(title) + badge + '</span>' +
        '<span class="mc-row-sub">' + esc(url || h.detail || '') + (at ? ' · ' + esc(fmtTime(at)) : '') + '</span></span></button>';
    }).join('') + '</div>';
    $$('[data-url]', body).forEach(b => {
      b.onclick = () => {
        const u = b.dataset.url;
        if (u) { closeView(); navigate(u); }
      };
    });
  }

  const DL_STATE = { in_progress: '下载中', completed: '已完成', paused: '已暂停', interrupted: '已中断', cancelled: '已取消', failed: '失败' };
  async function viewDownloads(body, action) {
    const [list, dir] = await Promise.all([api.downloadsList(), api.downloadsDir()]);
    const items = Array.isArray(list) ? list : [];
    action.style.display = ''; action.textContent = '刷新';
    action.onclick = () => renderView('downloads');
    let html = '<div class="mc-note">保存目录：' + esc(typeof dir === 'string' ? dir : (dir && dir.dir) || '') + '</div>';
    if (!items.length) html += emptyBox('暂无下载内容');
    else html += '<div class="mc-list">' + items.map(d => {
      const pct = d.totalBytes > 0 ? Math.min(100, Math.round((d.receivedBytes || 0) * 100 / d.totalBytes)) : 0;
      const st = DL_STATE[d.state] || d.state || '未知';
      return '<div class="mc-dl-row" data-id="' + esc(d.id) + '">' +
        '<div class="mc-dl-main"><div class="mc-row-title">' + esc(d.filename || '未命名文件') + '</div>' +
        '<div class="mc-row-sub">' + esc(st) + ' · ' + esc(fmtBytes(d.receivedBytes)) + ' / ' + esc(fmtBytes(d.totalBytes)) + '</div>' +
        '<div class="mc-dl-bar"><span style="width:' + pct + '%"></span></div></div>' +
        '<div class="mc-dl-btns"><button class="mc-btn small" type="button" data-dl-open="' + esc(d.id) + '">打开</button>' +
        (d.state === 'paused' || d.state === 'failed' || d.state === 'interrupted' ? '<button class="mc-btn small" type="button" data-dl-resume="' + esc(d.id) + '">继续</button>' : '') +
        '<button class="mc-btn small danger" type="button" data-dl-del="' + esc(d.id) + '">删除</button></div></div>';
    }).join('') + '</div>';
    body.innerHTML = html;
    $$('[data-dl-open]', body).forEach(b => b.onclick = async () => { const r = await api.downloadsOpen(b.dataset.dlOpen); if (r && r.error) toast(r.error); });
    $$('[data-dl-resume]', body).forEach(b => b.onclick = async () => { const r = await api.downloadsResume(b.dataset.dlResume); if (r && r.error) toast(r.error); renderView('downloads'); });
    $$('[data-dl-del]', body).forEach(b => b.onclick = async () => { await api.downloadsDelete(b.dataset.dlDel); renderView('downloads'); });
    const hasActive = items.some(d => d.state === 'in_progress' || d.state === 'paused');
    if (hasActive && state.view === 'downloads') state.viewTimer = setInterval(() => { if (state.view === 'downloads') renderView('downloads'); }, 1500);
  }

  async function viewBookmarks(body, action) {
    const raw = await api.bookmarksGet();
    const list = Array.isArray(raw) ? raw : [];
    action.style.display = ''; action.textContent = '收藏当前页';
    action.onclick = async () => {
      const info = activeTabInfo();
      if (!info.url) { toast('当前没有可收藏的网页'); return; }
      const r = await api.bookmarksAdd({ title: info.title || info.url, url: info.url });
      toast(r && r.ok ? '已收藏当前页' : ((r && r.error) || '收藏失败'));
      renderView('bookmarks');
    };
    if (!list.length) { body.innerHTML = emptyBox('暂无书签，点击右上角「收藏当前页」添加'); return; }
    body.innerHTML = '<div class="mc-list">' + list.map(b =>
      '<div class="mc-bm-row"><button class="mc-row-main mc-row-btn" type="button" data-bm-open="' + esc(b.url) + '">' +
      '<span class="mc-row-title">' + esc(b.title || b.url) + '</span><span class="mc-row-sub">' + esc(b.url) + '</span></button>' +
      '<button class="mc-btn small danger" type="button" data-bm-del="' + esc(b.id) + '">删除</button></div>').join('') + '</div>';
    $$('[data-bm-open]', body).forEach(b => b.onclick = () => { closeView(); navigate(b.dataset.bmOpen); });
    $$('[data-bm-del]', body).forEach(b => b.onclick = async () => { await api.bookmarksRemove(b.dataset.bmDel); renderView('bookmarks'); });
  }

  async function refreshPro(force) {
    if (!force && state.pro && state.pro.permissions && Date.now() - state.proAt < 120000) return state.pro;
    try {
      const r = await api.proVerify();
      state.pro = { isPro: !!(r && (r.isPro || r.activated)), permissions: (r && r.permissions) || null, token: (r && r.token) || '' };
    } catch (e) { /* 离线时保留旧权限 */ }
    state.proAt = Date.now();
    return state.pro;
  }
  function proPerm(name) { return !!(state.pro && state.pro.permissions && state.pro.permissions[name]); }

  async function viewExtensions(body, action) {
    await refreshPro();
    const [extRaw, dev] = await Promise.all([api.extensionsList(), api.extensionsDevMode()]);
    const exts = Array.isArray(extRaw) ? extRaw : [];
    state.extensions = exts; state.extensionsDev = !!dev;
    action.style.display = ''; action.textContent = '扩展商店';
    action.onclick = () => showView('store');
    const proCrx = proPerm('crxImport');
    const rows = exts.length ? exts.map(e => {
      const icon = e.iconDataUrl ? '<img src="' + esc(e.iconDataUrl) + '" alt="">' : ico('puzzle-piece');
      const tier = (e.tier === 'pro' || e.requiresLicense) ? '<span class="mc-chip pro">PRO</span>' : '<span class="mc-chip">免费</span>';
      return '<div class="mc-ext-card" data-id="' + esc(e.id) + '">' +
        '<div class="mc-ext-head"><span class="mc-ext-ico">' + icon + '</span><span class="mc-row-main"><span class="mc-row-title">' + esc(e.name) + ' <small>v' + esc(e.version) + '</small> ' + tier + '</span>' +
        '<span class="mc-row-sub">' + esc(e.description || '') + '</span>' +
        '<span class="mc-row-sub">权限：' + esc((e.permissions || []).join(', ') || '无') + (e.matches && e.matches.length ? ' · 匹配：' + esc(e.matches.join(', ')) : '') + '</span></span></div>' +
        '<div class="mc-ext-btns"><button class="mc-btn small" type="button" data-ext-perm="' + esc(e.id) + '">权限</button>' +
        '<button class="mc-btn small" type="button" data-ext-toggle="' + esc(e.id) + '" data-on="' + (e.enabled ? '1' : '0') + '">' + (e.enabled ? '禁用' : '启用') + '</button>' +
        '<button class="mc-btn small danger" type="button" data-ext-un="' + esc(e.id) + '">卸载</button></div></div>';
    }).join('') : emptyBox('暂未安装扩展');
    body.innerHTML =
      '<div class="mc-card mc-row-between"><div><div class="mc-card-title">开发者模式</div><div class="mc-card-sub">用于本地文件夹 / ZIP 安装与调试</div></div>' +
      '<label class="mc-switch"><input type="checkbox" id="mc-ext-dev"' + (dev ? ' checked' : '') + '><span></span></label></div>' +
      '<div class="mc-actions"><button class="mc-btn primary" type="button" id="mc-ext-zip">' + ico('file-zipper') + ' 安装 ZIP（MV3）</button>' +
      '<button class="mc-btn" type="button" id="mc-ext-folder">' + ico('folder-open') + ' 本地文件夹</button></div>' +
      '<div class="mc-note">扩展按 manifest 声明的权限仅向匹配的网页注入内容脚本；无法访问后台密钥、卡密/签名核心、IMAP 凭据与后台页面。实验性 CRX 导入在 Android WebView 不可用' +
      (proCrx ? '（已解锁 PRO，但仅桌面端支持）' : '（PRO 功能，已隐藏）') + '，请使用 ZIP / 本地文件夹（MV3 子集）或扩展商店安装。</div>' +
      '<div class="mc-section-title">已安装扩展（' + exts.length + '）</div>' + rows +
      '<input type="file" id="mc-ext-file" accept=".zip,application/zip" style="display:none">';

    const devEl = $('#mc-ext-dev');
    if (devEl) devEl.onchange = async () => { await api.extensionsSetDevMode(devEl.checked); toast(devEl.checked ? '已开启开发者模式' : '已关闭开发者模式'); };
    const folderBtn = $('#mc-ext-folder');
    if (folderBtn) folderBtn.onclick = async () => {
      if (!state.extensionsDev) { toast('请先开启开发者模式'); return; }
      const folder = await promptBox('输入本地扩展文件夹路径（需包含 manifest.json）', '/sdcard/Download/ext', '例如 /sdcard/Download/my-ext');
      if (!folder) return;
      const r = await api.extensionsInstallFolder({ folder: String(folder).trim(), devMode: true });
      toast(r && r.ok ? '已安装：' + (r.extension && r.extension.name) : ('安装失败：' + ((r && r.error) || '未知原因')), 3200);
      renderView('extensions');
    };
    const zipBtn = $('#mc-ext-zip');
    const fileInput = $('#mc-ext-file');
    if (zipBtn && fileInput) {
      zipBtn.onclick = () => { try { fileInput.click(); } catch (e) { toast('无法打开文件选择器'); } };
      fileInput.onchange = async () => {
        const file = fileInput.files && fileInput.files[0];
        if (!file) return;
        try {
          const b64 = await readFileBase64(file);
          const inspect = await api.extensionsInspectZip({ base64: b64, filename: file.name });
          if (!inspect || !inspect.ok) { toast('ZIP 校验失败：' + ((inspect && inspect.error) || '无法解析 manifest'), 3200); return; }
          const m = inspect.manifest || {};
          const ok = await confirmBox('即将安装扩展「' + (m.name || file.name) + '」 v' + (m.version || '') + '\n\n申请权限：' + ((m.permissions || []).join(', ') || '无') +
            '\n匹配站点：' + ((m.matches || []).join(', ') || '无') + '\n\n扩展仅按声明权限注入网页，不接触后台密钥、卡密与邮件凭据。确认安装？', { title: '扩展权限确认', okText: '安装' });
          if (!ok) return;
          const r = await api.extensionsInstallZip({ base64: b64, source: 'local-zip' });
          toast(r && r.ok ? '✅ 已安装：' + (r.extension && r.extension.name) : ('安装失败：' + ((r && r.error) || '未知原因')), 3200);
          renderView('extensions');
        } catch (e) { toast('安装失败：' + ((e && e.message) || e), 3200); }
      };
    }
    $$('[data-ext-toggle]', body).forEach(b => b.onclick = async () => {
      await api.extensionsToggle({ id: b.dataset.extToggle, enabled: b.dataset.on !== '1' });
      renderView('extensions');
    });
    $$('[data-ext-un]', body).forEach(b => b.onclick = async () => {
      const ok = await confirmBox('卸载该扩展？其文件与注入脚本将被移除。', { title: '卸载扩展', okText: '卸载', danger: true });
      if (!ok) return;
      await api.extensionsUninstall(b.dataset.extUn);
      renderView('extensions');
    });
    $$('[data-ext-perm]', body).forEach(b => b.onclick = async () => {
      const r = await api.extensionsPermissions(b.dataset.extPerm);
      const msg = r && !r.error ? ('名称：' + r.name + '\n权限：' + ((r.permissions || []).join(', ') || '无') + '\n匹配站点：' + ((r.matches || []).join(', ') || '无') + '\n档位：' + (r.tier || 'free') + '\n\n扩展运行在网页注入隔离环境中，不能访问主进程密钥与凭据。') : ((r && r.error) || '无法读取权限');
      await confirmBox(msg, { title: '扩展权限', okText: '知道了', cancelText: '关闭' });
    });
  }

  function readFileBase64(file) {
    return new Promise((resolve, reject) => {
      try {
        const reader = new FileReader();
        reader.onload = () => {
          const s = String(reader.result || '');
          const idx = s.indexOf(',');
          resolve(idx >= 0 ? s.slice(idx + 1) : s);
        };
        reader.onerror = () => reject(new Error('读取文件失败'));
        reader.readAsDataURL(file);
      } catch (e) { reject(e); }
    });
  }

  async function viewStore(body, action) {
    await refreshPro();
    const r = await api.storeList();
    const items = (r && r.extensions) || [];
    state.storeItems = items;
    action.style.display = ''; action.textContent = '刷新';
    action.onclick = () => renderView('store');
    if (!r || !r.ok) { body.innerHTML = emptyBox('商店暂不可用' + (r && r.error ? '：' + r.error : '')); return; }
    if (!items.length) { body.innerHTML = emptyBox('商店暂无已上架扩展'); return; }
    const pro = state.pro && state.pro.isPro;
    body.innerHTML = '<div class="mc-note">扩展商店仅展示审核通过的扩展；清单 ECDSA P-256 验签 + 扩展包 SHA-256 校验，安装前确认权限。PRO 扩展需服务端 license 授权（未授权返回 403 PRO_REQUIRED）。当前状态：' +
      (pro ? '<b>PRO 已激活</b>' : '免费版（仅可安装免费扩展）') + '</div>' +
      items.map(x => {
        const isPro = x.tier === 'pro' || x.requiresLicense;
        return '<div class="mc-store-card" data-id="' + esc(x.id) + '">' +
          '<div class="mc-ext-head"><span class="mc-ext-ico">' + (x.iconDataUrl ? '<img src="' + esc(x.iconDataUrl) + '" alt="">' : ico('puzzle-piece')) + '</span>' +
          '<span class="mc-row-main"><span class="mc-row-title">' + esc(x.name) + ' <small>v' + esc(x.version) + '</small> ' + (isPro ? '<span class="mc-chip pro">PRO</span>' : '<span class="mc-chip">免费</span>') + '</span>' +
          '<span class="mc-row-sub">' + esc(x.description || '') + '</span>' +
          '<span class="mc-row-sub">权限：' + esc((x.permissions || []).join(', ') || '无') + ' · SHA-256：' + esc(String(x.sha256 || '').slice(0, 16)) + '…</span></span></div>' +
          '<div class="mc-ext-btns"><button class="mc-btn ' + (isPro && !pro ? '' : 'primary') + '" type="button" data-store-inst="' + esc(x.id) + '">' + (isPro && !pro ? 'PRO 解锁 / 安装' : '确认权限并安装') + '</button></div></div>';
      }).join('');
    $$('[data-store-inst]', body).forEach(b => b.onclick = async () => {
      const item = items.find(x => x.id === b.dataset.storeInst);
      if (!item) return;
      const isPro = item.tier === 'pro' || item.requiresLicense;
      const ok = await confirmBox('即将安装扩展「' + item.name + '」\n\n档位：' + (isPro ? 'PRO' : '免费') + '\n申请权限：' + ((item.permissions || []).join(', ') || '无') +
        '\n说明：' + (item.description || '') + '\n\n该扩展不得访问后台密钥、卡密、邮件凭据与自动提交表单。确认安装？', { title: '扩展权限确认', okText: '安装' });
      if (!ok) return;
      const deviceId = await api.getDeviceId().catch(() => '');
      const res = await api.storeDownloadInstall({ id: item.id, sha256: item.sha256, deviceId: typeof deviceId === 'string' ? deviceId : '' });
      if (res && res.ok) { toast('✅ 安装成功：' + (res.extension && res.extension.name), 3000); return; }
      const code = res && res.code;
      if (code === 'PRO_REQUIRED') {
        const go = await confirmBox('该扩展为 PRO 扩展，服务端返回 403 PRO_REQUIRED：需要先激活 PRO 授权（卡密 2 设备绑定）。', { title: '需要 PRO 授权', okText: '去激活', cancelText: '稍后' });
        if (go) openPage('premium');
        return;
      }
      toast('安装失败：' + ((res && (res.error || res.code)) || '未知原因'), 3200);
    });
  }

  async function viewBrowser(body, action) {
    await refreshPro();
    const [cfgRaw, profRaw] = await Promise.all([api.getConfig(), api.browserProfiles()]);
    const cfg = cfgRaw || {};
    const profiles = Array.isArray(profRaw) ? profRaw : [];
    const multi = proPerm('multiProfile');
    const eng = cfg.defaultSearchEngine || 'bing';
    body.innerHTML =
      '<div class="mc-card mc-form">' +
      '<label class="mc-field"><span>首页地址</span><input id="mc-set-home" type="url" value="' + esc(cfg.browserHome || HOME_FALLBACK) + '" placeholder="' + HOME_FALLBACK + '"></label>' +
      '<label class="mc-field mc-row-between"><span><b>启动时恢复上次标签页</b><small>关闭时冷启动仅打开首页</small></span><input id="mc-set-restore" type="checkbox"' + ((cfg.restoreTabs || cfg.autoRestoreTabs) ? ' checked' : '') + '></label>' +
      '<label class="mc-field mc-row-between"><span><b>桌面版网站</b><small>仅对新标签页生效；默认使用 Android 移动 UA，开启后使用桌面 UA</small></span><input id="mc-set-desktop" type="checkbox"' + ((cfg.desktopUA === true || cfg.desktopUA === 'true') ? ' checked' : '') + '></label>' +
      '<label class="mc-field"><span>默认搜索引擎</span><select id="mc-set-engine"><option value="bing"' + (eng === 'bing' ? ' selected' : '') + '>Bing</option><option value="google"' + (eng === 'google' ? ' selected' : '') + '>Google</option><option value="baidu"' + (eng === 'baidu' ? ' selected' : '') + '>百度</option></select></label>' +
      '<button id="mc-set-save" class="mc-btn primary" type="button">保存设置</button>' +
      '</div>' +
      '<div class="mc-section-title">浏览器 Profile（' + profiles.length + '）</div>' +
      '<div class="mc-list">' + profiles.map(p => '<div class="mc-list-row static"><span class="mc-row-ico">' + ico('user') + '</span><span class="mc-row-main"><span class="mc-row-title">' + esc(p.name || p.id) + '</span><span class="mc-row-sub">' + esc(p.partition || '') + (p.note ? ' · ' + esc(p.note) : '') + '</span></span></div>').join('') + '</div>' +
      '<div class="mc-actions"><button id="mc-profile-new" class="mc-btn" type="button"' + (multi ? '' : ' disabled') + '>' + ico('plus') + ' 新建隔离 Profile' + (multi ? '' : '（PRO）') + '</button></div>' +
      '<div class="mc-note">Android 等价实现：每个 Profile 对应独立的 Cookie 隔离槽（与多账号 Keystore 加密会话联动），标签页由原生多 WebView 隔离；平板横屏支持分屏多标签。' +
      (multi ? '' : ' 新建 Profile 为 PRO 功能，请先激活 PRO。') + '</div>' +
      '<div class="mc-note">实验性 Chrome 扩展（CRX）导入在 Android WebView 不可用，已隐藏该入口；请在「扩展管理」使用 ZIP / 本地文件夹（MV3 子集）或「扩展商店」安装。</div>';

    $('#mc-set-save').onclick = async () => {
      let home = String($('#mc-set-home').value || '').trim();
      if (!isHttp(home)) home = HOME_FALLBACK;
      const patch = { browserHome: home, restoreTabs: !!$('#mc-set-restore').checked, desktopUA: !!$('#mc-set-desktop').checked, defaultSearchEngine: $('#mc-set-engine').value || 'bing' };
      await api.setConfigBatch(patch);
      state.cfg = Object.assign({}, state.cfg, patch);
      toast('✅ 设置已保存');
    };
    const pnew = $('#mc-profile-new');
    if (pnew) pnew.onclick = async () => {
      if (!multi) { toast('多 Profile 为 PRO 功能'); return; }
      const name = await promptBox('新 Profile 名称', 'Profile ' + (profiles.length + 1), 'Profile 名称');
      if (!name) return;
      const r = await api.browserProfileCreate({ name: String(name).trim() });
      toast(r && r.ok ? '已创建隔离 Profile' : '创建失败');
      renderView('browser');
    };
  }

  // ============================== 云端 UI 热更新（仅公开资源） ==============================
  function applyCloudBundle(raw) {
    let b = raw;
    if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { return; } }
    if (!b || !b.files) return;
    const files = b.files;
    if (typeof files['chrome-theme.css'] === 'string' && files['chrome-theme.css'].length < 300000) {
      let s = document.getElementById('mc-cloud-theme');
      if (!s) { s = document.createElement('style'); s.id = 'mc-cloud-theme'; document.head.appendChild(s); }
      s.textContent = files['chrome-theme.css'];
      window.__mcCloudUi = true;
    }
    if (typeof files['menu-config.json'] === 'string') {
      try {
        const cfg = JSON.parse(files['menu-config.json']);
        if (Array.isArray(cfg.grid) && cfg.grid.length >= 4) state.menuGrid = cfg.grid.slice(0, 8);
        if (Array.isArray(cfg.list) && cfg.list.length >= 4) state.menuList = cfg.list;
        renderMenu();
      } catch (e) {}
    }
    if (typeof files['announcement.json'] === 'string') {
      try {
        const ann = JSON.parse(files['announcement.json']);
        window.__mcCloudAnnouncement = ann;
        if (ann && ann.enabled && (ann.title || ann.body)) {
          toast('📢 ' + [ann.title, ann.body].filter(Boolean).join('：'), 5200);
        }
      } catch (e) {}
    }
  }

  // ============================== 返回键（原生调用） ==============================
  window.MCBack = function () {
    if (state.editing) { stopEditing(true); return true; }
    if (state.failUrl && $('#mc-fail') && $('#mc-fail').classList.contains('show')) { $('#mc-fail').classList.remove('show'); syncNow(); return true; }
    if (state.menuOpen) { closeMenu(); return true; }
    if (state.gridOpen) { closeGrid(); return true; }
    if (state.view) { closeView(); return true; }
    if (!homeVisible()) {
      const nav = $('.sidebar-item[data-page="home"]');
      if (nav) nav.click();
      return true;
    }
    return false;
  };

  // ============================== 启动 ==============================
  async function init() {
    build();
    try { state.cfg = (await api.getConfig()) || {}; } catch (e) { state.cfg = {}; }
    try { applyCloudBundle(window.AndroidBridge && typeof window.AndroidBridge.getHotUiBundle === 'function' ? window.AndroidBridge.getHotUiBundle() : ''); } catch (e) {}

    // 布局切换（手机竖屏 / 平板横屏）：由原生 applyLayoutMode 写入 html class
    try {
      new MutationObserver(() => syncRail()).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    } catch (e) {}
    syncRail();

    // 轮询兜底：顶栏 / 标签 / 当前页
    setInterval(() => { try { syncTopbar(); syncRailIfNeeded(); if (state.gridOpen) renderGrid(); } catch (e) {} }, 600);

    // 冷启动：默认打开首页；是否还原上次标签页按设置执行
    let tries = 0;
    const restoreTimer = setInterval(async () => {
      const bar = document.getElementById('restore-tabs-bar');
      if (bar) {
        clearInterval(restoreTimer);
        const on = !!(state.cfg && (state.cfg.restoreTabs || state.cfg.autoRestoreTabs));
        if (on) {
          const restoreBtn = bar.querySelector('button');
          if (restoreBtn) restoreBtn.click();
          setTimeout(() => {
            const items = tabItems();
            if (items.length > 1 && !items[0].classList.contains('active')) {
              const first = tabInfo(0);
              if (!first.url || first.url === HOME_FALLBACK || first.url === cfgHome()) closeTabAt(0);
            }
          }, 500);
        }
        bar.remove();
      } else if (++tries > 40) clearInterval(restoreTimer);
    }, 120);

    // 启动后刷新一次 PRO 状态（离线静默）
    refreshPro(true).catch(() => {});
    setTimeout(() => { ensureHome(); }, 400);
  }

  let lastTablet = null;
  function syncRailIfNeeded() {
    const t = isTablet();
    if (t !== lastTablet) { lastTablet = t; syncRail(); }
  }
  function ensureHome() {
    if (!state.cfg || !state.cfg.autoOpenTabs) return;
    // 设置开启自动打开标签页时由 renderer.openAutoOpenSites 处理，此处不重复创建
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

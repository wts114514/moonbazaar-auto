/* MoonBazaar Helper Android 宿主桥 v1.0.8
 * 把桌面端 window.api（camelCase 名称、与 preload.js 完全一致）与 <webview> 语义映射到原生实现。
 * 修正项：
 *  - window.api 方法名与桌面 preload 对齐（此前仅暴露 kebab 通道名，渲染层调用全为 undefined）
 *  - 原生回调 base64 统一按 UTF-8 解码，避免中文乱码
 *  - webview-state 事件写回元素状态（canGoBack/canGoForward/url）
 *  - 原生 WebView 覆盖层避让：菜单 / 标签网格 / 全屏页 / 桌面弹窗打开时隐藏原生覆盖区
 * v1.0.6 修复：
 *  - Chromium Custom Elements 规范要求标签名包含连字符，`customElements.define('webview')` 会抛 SyntaxError
 *    并中断脚本，导致 __mcBridge 与视口同步从未初始化、原生标签 WebView 从未创建（纯白页面的根因）。
 *    改为合法名称 `mb-webview`（renderer 同步脚本把 <webview> 改写为 <mb-webview>），并把注册放到脚本末尾
 *    try/catch 内，任何异常都不再阻断 __mcBridge 与视口同步。
 */
(function () {
  'use strict';
  if (window.__mbAndroidBridgeReady) return;
  window.__mbAndroidBridgeReady = true;

  const bridge = window.AndroidBridge || null;
  const pending = new Map();
  const pendingEval = new Map();
  const events = Object.create(null);
  const webviews = Object.create(null);
  let seq = 1;
  let evalSeq = 0;
  let wvSeq = 0;

  function b64ToUtf8(b64) {
    try {
      const bin = atob(String(b64 == null ? '' : b64));
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      if (typeof TextDecoder === 'function') return new TextDecoder('utf-8').decode(bytes);
      return decodeURIComponent(escape(bin));
    } catch (e) { return ''; }
  }
  function parseJson(text, fallback) {
    if (text === undefined || text === null) return fallback;
    if (typeof text !== 'string') return text;
    try { return JSON.parse(text); } catch (e) { return fallback; }
  }

  function call(method, ...args) {
    return new Promise((resolve) => {
      const id = seq++;
      pending.set(id, resolve);
      try {
        if (!bridge || typeof bridge.call !== 'function') {
          pending.delete(id);
          resolve({ error: 'native bridge unavailable' });
          return;
        }
        bridge.call(id, String(method), JSON.stringify(args || []));
      } catch (e) {
        pending.delete(id);
        resolve({ error: String((e && e.message) || e) });
      }
    });
  }
  function on(channel, cb) {
    (events[channel] = events[channel] || []).push(cb);
    return () => { events[channel] = (events[channel] || []).filter(f => f !== cb); };
  }

  // ---------- 原生 → JS 回调（统一挂在 window.__mbNativeHooks，避免依赖 Java 桥对象扩展属性） ----------
  const hooks = {
    resolve(id, b64) {
      const cb = pending.get(Number(id));
      if (!cb) return;
      pending.delete(Number(id));
      cb(parseJson(b64ToUtf8(b64), null));
    },
    resolveEval(id, b64) {
      const cb = pendingEval.get(String(id));
      if (!cb) return;
      pendingEval.delete(String(id));
      cb(parseJson(b64ToUtf8(b64), null));
    },
    emit(channel, b64) {
      const text = b64ToUtf8(b64);
      const data = parseJson(text, text);
      if (channel === 'webview-state' && data && data.id) {
        let s = data.state;
        if (typeof s === 'string') s = parseJson(s, {});
        hooks.updateWebviewState(data.id, s || {});
      }
      (events[channel] || []).slice().forEach(fn => { try { fn(data); } catch (e) { /* 单个监听异常不影响其余 */ } });
      try { window.dispatchEvent(new CustomEvent('AndroidBridgeEvent', { detail: { channel, data } })); } catch (e) {}
    },
    dispatchWebviewEvent(id, event, b64) {
      const el = webviews[id];
      if (!el) return;
      const data = parseJson(b64ToUtf8(b64), {});
      (el._listeners[event] || []).slice().forEach(fn => { try { fn(data); } catch (e) {} });
    },
    updateWebviewState(id, state) {
      const el = webviews[id];
      if (!el) return;
      if (typeof state === 'string') state = parseJson(state, {});
      if (state && typeof state === 'object') Object.assign(el._state, state);
    }
  };
  window.__mbNativeHooks = hooks;
  if (bridge) {
    // 兼容旧原生调用路径
    try {
      bridge.resolve = (id, b64) => hooks.resolve(id, b64);
      bridge.resolveEval = (id, b64) => hooks.resolveEval(id, b64);
      bridge.emit = (ch, b64) => hooks.emit(ch, b64);
      bridge.dispatchWebviewEvent = (id, ev, b64) => hooks.dispatchWebviewEvent(id, ev, b64);
      bridge.updateWebviewState = (id, s) => hooks.updateWebviewState(id, s);
    } catch (e) {}
  }

  // ---------- window.api：与桌面 preload.js 同名同参 ----------
  const INVOKE = [
    // 配置 / 设备
    ['getConfig', 'get-config'], ['setConfig', 'set-config'], ['setConfigBatch', 'set-config-batch'],
    ['getDeviceId', 'get-device-id'], ['agreeTerms', 'terms-agreed'], ['isPortable', 'is-portable'],
    ['getSystemTheme', 'get-system-theme'], ['getAppVersion', 'get-app-version'], ['getMinVersion', 'get-min-version'],
    ['clearCookiesExcept', 'clear-cookies-except'], ['clearCookiesForDomain', 'clear-cookies-for-domain'],
    ['getOnboardingStatus', 'get-onboarding-status'], ['setOnboardingDone', 'set-onboarding-done'], ['resetOnboarding', 'reset-onboarding'],
    // AI / 卡密
    ['askAI', 'ask-ai'], ['aiUsage', 'ai-usage'], ['aiProviders', 'ai-providers'], ['testAiCustom', 'test-ai-custom'],
    ['activateLicense', 'activate-license'], ['checkLicense', 'check-license'],
    // 被踢 / 问卷 / 注意力 / 互动
    ['uploadKickout', 'upload-kickout'], ['lookupKickouts', 'lookup-kickouts'], ['kickoutStats', 'kickout-stats'], ['kickoutStatsBatch', 'kickout-stats-batch'],
    ['uploadSurvey', 'upload-survey'], ['lookupSurveys', 'lookup-surveys'], ['uploadAttention', 'upload-attention'], ['lookupAttention', 'lookup-attention'],
    ['upvote', 'upvote'], ['report', 'report'], ['echoList', 'echo-list'], ['echoPost', 'echo-post'], ['echoLike', 'echo-like'],
    // GC / 通知 / 云端
    ['checkGC', 'check-gc'], ['resetGCNotify', 'reset-gc-notify'], ['recordGC', 'record-gc'], ['gcHistory', 'gc-history'],
    ['showNotification', 'show-notification'], ['reportCrash', 'report-crash'],
    ['syncCloudConfig', 'sync-cloud-config'], ['retryCloudConfig', 'retry-cloud-config'], ['getCloudConfigStatus', 'get-cloud-config-status'],
    ['exportData', 'export-data'], ['importData', 'import-data'],
    // 模板 / 外部
    ['getTemplates', 'get-templates'], ['setTemplates', 'set-templates'],
    ['submitFeedback', 'submit-feedback'], ['openExternal', 'open-external'], ['restoreFactory', 'restore-factory'], ['openMailto', 'open-mailto'],
    // 邮件助手
    ['mailSaveAccount', 'mail-save-account'], ['mailListAccounts', 'mail-list-accounts'], ['mailDeleteAccount', 'mail-delete-account'],
    ['mailTestConnection', 'mail-test-connection'], ['mailFetchInbox', 'mail-fetch-inbox'],
    // 成就 / 历史 / 标签
    ['getAchievements', 'get-achievements'], ['unlockAchievement', 'unlock-achievement'],
    ['historyList', 'history-list'], ['historyClear', 'history-clear'], ['recordPageVisit', 'record-page-visit'],
    ['saveOpenTabs', 'save-open-tabs'], ['getOpenTabs', 'get-open-tabs'], ['closeCheckResponse', 'close-check-response'],
    // 更新 / 旧版清理 / 代理 / 自定义脚本 / 窗口 / 语言
    ['checkUpdate', 'check-update'], ['retryUpdate', 'retry-update'], ['installUpdate', 'install-update'],
    ['legacyScan', 'legacy-scan'], ['legacyCleanup', 'legacy-cleanup'], ['legacyRollback', 'legacy-rollback'], ['legacyCleanupStatus', 'legacy-cleanup-status'],
    ['checkProxy', 'check-proxy'], ['getProxyStatus', 'get-proxy-status'], ['getProxySettings', 'get-proxy-settings'], ['setProxySettings', 'set-proxy-settings'],
    ['getCustomScript', 'get-custom-script'], ['setCustomScript', 'set-custom-script'],
    ['windowMinimize', 'window-minimize'], ['windowMaximize', 'window-maximize'], ['windowClose', 'window-close'], ['windowIsMaximized', 'window-is-maximized'],
    ['getLanguage', 'get-language'], ['setLanguage', 'set-language'],
    // 多账号 / 站点 / 游戏 / 完整性
    ['accountsList', 'accounts-list'], ['accountsCapture', 'accounts-capture'], ['accountsSelect', 'accounts-select'], ['accountsRemove', 'accounts-remove'],
    ['accountBanCheck', 'account-ban-check'], ['siteDashboard', 'site-dashboard'], ['siteTransactions', 'site-transactions'],
    ['gameStatus', 'game-status'], ['gameStart', 'game-start'], ['gameStop', 'game-stop'], ['gameSpinOnce', 'game-spin-once'],
    ['gameClearLog', 'game-clear-log'], ['gameExportLog', 'game-export-log'],
    ['integrityStatus', 'integrity-status'], ['integrityRecheck', 'integrity-recheck'], ['integrityRestore', 'integrity-restore'], ['integrityExportLog', 'integrity-export-log'],
    // v1.0.22 浏览器能力：书签 / 下载 / 扩展 / 扩展商店 / PRO / Profile
    ['bookmarksGet', 'bookmarks-get'], ['bookmarksAdd', 'bookmarks-add'], ['bookmarksRemove', 'bookmarks-remove'],
    ['downloadsList', 'downloads-list'], ['downloadsOpen', 'downloads-open'], ['downloadsDelete', 'downloads-delete'],
    ['downloadsResume', 'downloads-resume'], ['downloadsDir', 'downloads-dir'],
    ['extensionsList', 'extensions-list'], ['extensionsInstallZip', 'extensions-install-zip'], ['extensionsInstallFolder', 'extensions-install-folder'],
    ['extensionsToggle', 'extensions-toggle'], ['extensionsUninstall', 'extensions-uninstall'], ['extensionsPermissions', 'extensions-permissions'],
    ['extensionsDevMode', 'extensions-dev-mode'], ['extensionsSetDevMode', 'extensions-set-dev-mode'], ['extensionsImportCrx', 'extensions-import-crx'],
    ['extensionsInspectZip', 'extensions-inspect-zip'],
    ['storeList', 'store-list'], ['storeManifest', 'store-manifest'], ['storeDownloadInstall', 'store-download-install'],
    ['proVerify', 'pro-verify'], ['proCheck', 'pro-check'],
    ['browserProfiles', 'browser-profiles'], ['browserProfileCreate', 'browser-profile-create'],
    // 兼容旧命名
    // v1.0.23 功能投票
    ['featureVotes', 'feature-votes'], ['voteFeature', 'feature-vote'], ['submitFeatureVote', 'feature-vote-submit'],
    ['porfilesList', 'browser-profiles']
  ];
  const EVENT_NAMES = [
    ['onCloudConfigStatus', 'cloud-config-status'], ['onInAppNotification', 'in-app-notification'],
    ['onRequestCloseCheck', 'request-close-check'], ['onUpdateStatus', 'update-status'], ['onOpenInWebview', 'open-in-webview'],
    ['onThemeSystemChanged', 'theme-system-changed'], ['onCloudAnnouncement', 'cloud-announcement'],
    ['onCloudFeatureFlags', 'cloud-feature-flags'], ['onCloudSponsors', 'cloud-sponsors'], ['onForceUpdate', 'force-update'],
    ['onLanguageChanged', 'language-changed'], ['onProxyStatus', 'proxy-status'], ['onProxyDetected', 'proxy-detected'],
    ['onIntegrityStatus', 'integrity-status'], ['onGameState', 'game-state'], ['onGameLog', 'game-log'],
    ['onUiHotUpdate', 'ui-hot-update-ready'], ['onUiHotUpdateReady', 'ui-hot-update-ready'], ['onTabRegistered', 'tab-registered'],
    ['onDownloadsChanged', 'downloads-changed'], ['onExtensionsChanged', 'extensions-changed'],
    ['onChromeProgress', 'chrome:progress'], ['onWebviewLoadFailed', 'webview-load-failed']
  ];

  window.ipcRenderer = { invoke: call, send: (m, ...a) => { call(m, ...a).catch(() => {}); }, on, removeListener: () => {} };

  window.api = { __bridge: true, __android: true };
  INVOKE.forEach(([name, channel]) => {
    const fn = (...args) => call(channel, ...args);
    window.api[name] = fn;
    if (!window.api[channel]) window.api[channel] = fn;
  });
  EVENT_NAMES.forEach(([name, channel]) => {
    window.api[name] = (cb) => on(channel, cb);
  });
  window.api.mbSnapshotTab = (id) => {
    try { return bridge && typeof bridge.snapshot === 'function' ? String(bridge.snapshot(id) || '') : ''; } catch (e) { return ''; }
  };
  window.api.mbPickFile = (accept) => {
    try { return bridge && typeof bridge.pickFile === 'function' ? String(bridge.pickFile(accept || '') || '') : ''; } catch (e) { return ''; }
  };

  // ---------- <mb-webview> 自定义元素：保留桌面 renderer.js 标签语义，由原生多 WebView 承载 ----------
  class MbWebViewElement extends HTMLElement {
    constructor() {
      super();
      this._id = '';
      this._src = '';
      this._connected = false;
      this._listeners = Object.create(null);
      this._state = { url: '', canBack: false, canForward: false, title: '' };
    }
    connectedCallback() {
      this._connected = true;
      if (!this._id) {
        this._id = 'mbwv_' + (++wvSeq);
        webviews[this._id] = this;
      }
      const pane = this.closest('.pane-split') ? 'split' : 'main';
      try { bridge && bridge.registerWebview(this._id, pane, this.getAttribute('useragent') || ''); } catch (e) {}
      if (this._src) { try { bridge && bridge.loadWebview(this._id, this._src); } catch (e) {} }
    }
    disconnectedCallback() {
      if (this._id) {
        try { bridge && bridge.unregisterWebview(this._id); } catch (e) {}
        delete webviews[this._id];
      }
    }
    get src() { return this._src; }
    set src(v) {
      this._src = String(v || '');
      if (this._id && this._connected) { try { bridge && bridge.loadWebview(this._id, this._src); } catch (e) {} }
    }
    getURL() { return this._state.url || this._src; }
    canGoBack() { return !!this._state.canBack; }
    canGoForward() { return !!this._state.canForward; }
    goBack() { this._action('back'); }
    goForward() { this._action('forward'); }
    reload() { this._action('reload'); }
    stop() { this._action('stop'); }
    setZoomLevel(z) { this._action('zoom', String(Math.round(Number(z) * 100))); }
    executeJavaScript(code) {
      return new Promise((resolve) => {
        if (!this._id || !bridge || typeof bridge.evalWebview !== 'function') { resolve(null); return; }
        const id = 'ev' + (++evalSeq);
        pendingEval.set(id, resolve);
        try { bridge.evalWebview(this._id, String(code), id); }
        catch (e) { pendingEval.delete(id); resolve(null); }
      });
    }
    send(channel, data) {
      const payload = JSON.stringify({ channel, data });
      return this.executeJavaScript('window.dispatchEvent(new CustomEvent("mb-ipc",{detail:' + payload + '}))');
    }
    addEventListener(type, fn) { (this._listeners[type] = this._listeners[type] || []).push(fn); }
    removeEventListener(type, fn) { this._listeners[type] = (this._listeners[type] || []).filter(f => f !== fn); }
    _action(action, arg) {
      if (this._id && bridge) { try { bridge.webviewAction(this._id, action, arg == null ? '' : String(arg)); } catch (e) {} }
    }
  }
  // ---------- 原生覆盖区（WebView 标签容器）可见性 / 几何同步 ----------
  const BLOCKING_SELECTORS = [
    '#mc-view.open', '#mc-tabgrid.open', '#mc-menu-layer.open', '#mc-fail.show',
    '#split-modal.show', '#shortcut-modal.show', '#mb-input-modal.show', '#mb-confirm-modal.show', '#onboarding-modal.show'
  ];
  function activeWebview() {
    return document.querySelector('.webview-wrapper.active .pane-main mb-webview') ||
      document.querySelector('.webview-wrapper.active .webview-pane.active-pane mb-webview') || null;
  }
  // v1.0.7：每个标签都常驻一个隐藏的 .pane-split <mb-webview>。只有 wrapper 真正处于 .split 模式
  // （桌面端分屏且副窗格已加载 http(s)）时才把它当作副窗格上报，否则手机会被原生切成左右 50/50
  // ——左半页被挤成窄竖条、右半空白。
  function splitWebview() {
    const wrap = document.querySelector('.webview-wrapper.active.split');
    if (!wrap) return null;
    const sp = wrap.querySelector('.pane-split mb-webview');
    if (!sp || !sp._id) return null;
    const src = String(sp.src || '');
    if (!src || src === 'about:blank') return null;
    return sp;
  }
  function overlayBlocking() {
    for (const s of BLOCKING_SELECTORS) { if (document.querySelector(s)) return true; }
    const proxy = document.getElementById('proxy-modal');
    if (proxy && !proxy.classList.contains('hidden')) return true;
    const view = document.getElementById('mc-view');
    if (view && view.classList.contains('open')) return true;
    return false;
  }
  function nativeHidden() {
    if (overlayBlocking()) return true;
    const home = document.getElementById('page-home');
    if (!home || home.classList.contains('hidden')) return true;
    return false;
  }
  let lastActive = '';
  let lastRect = '';
  let lastSplit = '';
  let lastUiState = '';
  function syncViewport() {
    if (!bridge || typeof bridge.setViewport !== 'function') return;
    // v1.0.7：覆盖区几何取整个标签 wrapper（单标签=整行；分屏=整行，原生内部再左右 50/50 分给两个 WebView）。
    // v1.0.6 取 active-pane 宽度，分屏时只把一半宽度交给原生容器。
    const pane = document.querySelector('.webview-wrapper.active') ||
      document.getElementById('webview-container');
    if (!pane) return;
    const visible = !nativeHidden();
    const r = pane.getBoundingClientRect();
    const left = Math.round(r.left), top = Math.round(r.top);
    const w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
    const key = [visible ? 1 : 0, left, top, w, h].join(',');
    if (key !== lastRect) {
      lastRect = key;
      try { bridge.setViewport(left, top, w, h, visible ? 1 : 0); } catch (e) {}
    }
    const home = document.getElementById('page-home');
    const homeVisible = !!(home && !home.classList.contains('hidden'));
    const uiKey = (overlayBlocking() ? 1 : 0) + ',' + (homeVisible ? 1 : 0);
    if (uiKey !== lastUiState) {
      lastUiState = uiKey;
      try { if (typeof bridge.setUiState === 'function') bridge.setUiState(overlayBlocking() ? 1 : 0, homeVisible ? 1 : 0); } catch (e) {}
    }
  }
  function syncActive() {
    const wv = activeWebview();
    const id = wv && wv._id ? wv._id : '';
    if (id && id !== lastActive) {
      lastActive = id;
      try { if (bridge && typeof bridge.setActiveWebview === 'function') bridge.setActiveWebview(id); } catch (e) {}
    }
    const sp = splitWebview();
    const sid = sp && sp._id ? sp._id : '';
    const pair = id + '|' + sid;
    if (pair !== lastSplit) {
      lastSplit = pair;
      try { if (bridge && typeof bridge.setSplitPair === 'function') bridge.setSplitPair(id, sid); } catch (e) {}
    }
  }
  setInterval(() => { try { syncActive(); syncViewport(); } catch (e) {} }, 120);
  window.addEventListener('resize', () => { lastRect = ''; syncViewport(); });
  window.addEventListener('orientationchange', () => { lastRect = ''; setTimeout(syncViewport, 300); });

  // 供 mchrome.js 调用（先于自定义元素注册，保证任何注册异常都不影响视口同步）
  window.__mcBridge = {
    call, activeWebview, syncViewportNow: () => { lastRect = ''; lastSplit = ''; lastUiState = ''; syncViewport(); },
    webviews: () => webviews
  };

  // 合法自定义元素名必须含连字符；独立 try/catch 防止个别 WebView 版本异常中断整个桥
  try {
    if (!customElements.get('mb-webview')) customElements.define('mb-webview', MbWebViewElement);
  } catch (e) {
    try { console.error('[MB] customElements.define(mb-webview) failed:', e); } catch (_) {}
  }
})();

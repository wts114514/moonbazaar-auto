/* MoonBazaar Helper Android 宿主桥：把桌面端 window.api 与 <webview> 映射到原生实现 */
(function () {
  'use strict';
  if (window.__mbAndroidBridgeReady) return;
  window.__mbAndroidBridgeReady = true;

  const pending = new Map();
  const events = Object.create(null);
  const webviews = Object.create(null);
  let seq = 1;
  let wvSeq = 0;

  function call(method, ...args) {
    return new Promise((resolve) => {
      const id = seq++;
      pending.set(id, resolve);
      try {
        window.AndroidBridge.call(id, String(method), JSON.stringify(args || []));
      } catch (e) {
        pending.delete(id);
        resolve({ error: String(e && e.message || e) });
      }
    });
  }
  function on(channel, cb) {
    (events[channel] = events[channel] || []).push(cb);
    return () => { events[channel] = (events[channel] || []).filter(f => f !== cb); };
  }
  const invoke = (method) => (...args) => call(method, ...args);

  window.AndroidBridge.resolve = function (id, resultJson) {
    const cb = pending.get(id);
    if (!cb) return;
    pending.delete(id);
    let value;
    try { value = JSON.parse(resultJson); } catch (e) { value = resultJson; }
    cb(value);
  };
  window.AndroidBridge.emit = function (channel, dataJson) {
    let data = dataJson;
    try { data = JSON.parse(dataJson); } catch (e) {}
    (events[channel] || []).forEach(fn => { try { fn({}, data); } catch (e) {} });
    window.dispatchEvent(new CustomEvent('AndroidBridgeEvent', { detail: { channel, data } }));
  };
  window.AndroidBridge.dispatchWebviewEvent = function (id, event, payloadJson) {
    const el = webviews[id];
    if (!el) return;
    let data = {};
    try { data = JSON.parse(payloadJson || '{}'); } catch (e) {}
    (el._listeners[event] || []).forEach(fn => { try { fn(data); } catch (e) {} });
  };

  window.ipcRenderer = { invoke: call, send: (m, ...a) => call(m, ...a).catch(() => {}), on, removeListener: () => {} };

  const INVOKE_METHODS = [
    'get-config', 'set-config', 'set-config-batch', 'get-device-id', 'terms-agreed',
    'is-portable', 'get-system-theme', 'get-app-version', 'get-min-version',
    'clear-cookies-except', 'clear-cookies-for-domain',
    'get-onboarding-status', 'set-onboarding-done', 'reset-onboarding',
    'ask-ai', 'ai-usage', 'ai-providers', 'test-ai-custom',
    'activate-license', 'check-license',
    'upload-kickout', 'lookup-kickouts', 'kickout-stats', 'kickout-stats-batch',
    'upload-survey', 'lookup-surveys', 'upload-attention', 'lookup-attention',
    'upvote', 'report', 'echo-list', 'echo-post', 'echo-like',
    'check-gc', 'reset-gc-notify', 'record-gc', 'gc-history',
    'show-notification', 'report-crash', 'sync-cloud-config', 'retry-cloud-config', 'get-cloud-config-status',
    'export-data', 'import-data', 'get-templates', 'set-templates',
    'submit-feedback', 'open-external', 'restore-factory', 'open-mailto',
    'mail-save-account', 'mail-list-accounts', 'mail-delete-account', 'mail-test-connection', 'mail-fetch-inbox',
    'get-achievements', 'unlock-achievement', 'history-list', 'history-clear', 'record-page-visit',
    'save-open-tabs', 'get-open-tabs', 'close-check-response',
    'check-update', 'retry-update', 'install-update',
    'legacy-scan', 'legacy-cleanup', 'legacy-rollback', 'legacy-cleanup-status',
    'check-proxy', 'get-proxy-status', 'get-proxy-settings', 'set-proxy-settings',
    'get-custom-script', 'set-custom-script',
    'window-minimize', 'window-maximize', 'window-close', 'window-is-maximized',
    'get-language', 'set-language',
    'accounts-list', 'accounts-capture', 'accounts-select', 'accounts-remove', 'account-ban-check',
    'site-dashboard', 'site-transactions', 'game-status', 'game-start', 'game-stop', 'game-spin-once',
    'game-clear-log', 'game-export-log', 'integrity-status', 'integrity-recheck', 'integrity-restore', 'integrity-export-log',
    'webview-eval', 'webview-action', 'android-layout', 'android-open-ai', 'android-open-settings',
    'android-register-webview', 'android-unregister-webview', 'android-webview-load', 'android-set-active-webview'
  ];
  window.api = { __bridge: true };
  INVOKE_METHODS.forEach(m => { window.api[m] = invoke(m); });

  const EVENTS = [
    'cloud-config-status', 'in-app-notification', 'request-close-check', 'language-changed',
    'proxy-status', 'proxy-detected', 'integrity-status', 'game-state', 'game-log',
    'update-status', 'open-in-webview', 'theme-system-changed', 'cloud-announcement',
    'cloud-feature-flags', 'cloud-sponsors', 'force-update', 'templates-updated', 'toolbar-style-changed',
    'ui-hot-update-ready', 'tab-registered'
  ];
  EVENTS.forEach(ch => { window.api['on' + ch.split('-').map(s => s[0].toUpperCase() + s.slice(1)).join('')] = (cb) => on(ch, cb); });

  // <webview> 自定义元素：保留桌面 renderer.js 的标签与事件语义，实际由原生多 WebView 承载
  class MbWebViewElement extends HTMLElement {
    constructor() {
      super();
      this._id = '';
      this._src = '';
      this._listeners = Object.create(null);
      this._state = { url: '', canBack: false, canForward: false };
    }
    connectedCallback() {
      this.style.display = 'block';
      this.style.width = '100%';
      this.style.height = '100%';
      this._id = 'mbwv_' + (++wvSeq);
      webviews[this._id] = this;
      const pane = this.closest('.pane-split') ? 'split' : 'main';
      window.AndroidBridge.registerWebview(this._id, pane, this.getAttribute('useragent') || '');
      if (this._src) window.AndroidBridge.loadWebview(this._id, this._src);
    }
    disconnectedCallback() {
      if (this._id) window.AndroidBridge.unregisterWebview(this._id);
      delete webviews[this._id];
    }
    get src() { return this._src; }
    set src(v) {
      this._src = String(v || '');
      if (this._id) window.AndroidBridge.loadWebview(this._id, this._src);
    }
    getURL() { return this._state.url || this._src; }
    canGoBack() { return !!this._state.canBack; }
    canGoForward() { return !!this._state.canForward; }
    goBack() { if (this._id) window.AndroidBridge.webviewAction(this._id, 'back', ''); }
    goForward() { if (this._id) window.AndroidBridge.webviewAction(this._id, 'forward', ''); }
    reload() { if (this._id) window.AndroidBridge.webviewAction(this._id, 'reload', ''); }
    stop() { if (this._id) window.AndroidBridge.webviewAction(this._id, 'stop', ''); }
    setZoomLevel(z) { if (this._id) window.AndroidBridge.webviewAction(this._id, 'zoom', String(z)); }
    executeJavaScript(code) { return this._id ? call('webview-eval', this._id, String(code)) : Promise.resolve(null); }
    send(channel, data) { if (this._id) call('webview-eval', this._id, 'window.dispatchEvent(new CustomEvent("mb-ipc",{detail:' + JSON.stringify({ channel, data }) + '}))'); }
    addEventListener(type, fn) { (this._listeners[type] = this._listeners[type] || []).push(fn); }
    removeEventListener(type, fn) { this._listeners[type] = (this._listeners[type] || []).filter(f => f !== fn); }
    setState(stateJson) {
      let s; try { s = JSON.parse(stateJson); } catch (e) { return; }
      Object.assign(this._state, s || {});
    }
  }
  if (!customElements.get('webview')) customElements.define('webview', MbWebViewElement);

  window.AndroidBridge.updateWebviewState = function (id, stateJson) {
    const el = webviews[id];
    if (el) el.setState(stateJson);
  };

  // 监听激活标签/窗格变化，同步原生 WebView 覆盖区域（与桌面 shell 中浏览器窗格精确对齐）
  let lastActive = '';
  let lastRect = '';
  function syncViewport() {
    if (!window.AndroidBridge.setViewport) return;
    const home = document.getElementById('page-home');
    const visible = !!home && !home.classList.contains('hidden');
    const pane = document.querySelector('.webview-wrapper.active .webview-pane.active-pane') ||
      document.getElementById('webview-container');
    if (!pane) return;
    const r = pane.getBoundingClientRect();
    const key = [visible, Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)].join(',');
    if (key === lastRect) return;
    lastRect = key;
    window.AndroidBridge.setViewport(
      Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height), visible ? 1 : 0
    );
  }
  setInterval(() => {
    const active = document.querySelector('.webview-wrapper.active .webview-pane.active-pane webview');
    const id = active && active._id ? active._id : '';
    if (id && id !== lastActive) {
      lastActive = id;
      window.AndroidBridge.setActiveWebview(id);
    }
    syncViewport();
  }, 120);
  window.addEventListener('resize', syncViewport);
  window.addEventListener('orientationchange', () => setTimeout(syncViewport, 250));

  // 顶部 AI 助手 / 右下角设置悬浮入口
  document.addEventListener('DOMContentLoaded', () => {
    const ai = document.getElementById('mb-android-ai');
    if (ai) ai.addEventListener('click', () => {
      const popup = document.getElementById('mb-answer-popup');
      if (popup && !popup.classList.contains('hidden')) { popup.classList.add('hidden'); return; }
      const wv = document.querySelector('.webview-wrapper.active .webview-pane.active-pane webview');
      if (wv && wv._id) window.AndroidBridge.webviewAction(wv._id, 'ai-entry', '');
      else window.AndroidBridge.openAiPanel();
    });
    const settings = document.getElementById('mb-android-settings');
    if (settings) settings.addEventListener('click', () => {
      const btn = document.querySelector('[data-page="settings"]');
      if (btn) btn.click();
    });
  });
})();

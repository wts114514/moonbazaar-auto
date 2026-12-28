/* MoonBazaar Helper · Edge 移动端风格外壳（与桌面端同源功能，手机/平板响应式切换） */
(function () {
  'use strict';
  if (window.__mbEdgeShellReady) return;
  window.__mbEdgeShellReady = true;

  const ICONS = {
    home: 'fa-house', 'file-lines': 'fa-file-lines', 'clock-rotate-left': 'fa-clock-rotate-left',
    gear: 'fa-gear', trophy: 'fa-trophy', 'comment-dots': 'fa-comment-dots',
    'user-slash': 'fa-user-slash', 'clipboard-list': 'fa-clipboard-list',
    'chart-line': 'fa-chart-line', envelope: 'fa-envelope', palette: 'fa-palette',
    'circle-info': 'fa-circle-info', users: 'fa-users', 'right-left': 'fa-right-left',
    'up-right-and-down-left-from-center': 'fa-up-right-and-down-left-from-center',
    'xmark': 'fa-xmark', refresh: 'fa-rotate-right', 'plus': 'fa-plus',
    'layer-group': 'fa-layer-group', ellipsis: 'fa-ellipsis-vertical'
  };
  const ICON_COLORS = ['#0f7ec4', '#154963', '#1e88a8', '#2b6cb0', '#0d9488',
    '#2563eb', '#0891b2', '#3b82f6', '#0e7490', '#1d4ed8', '#7c3aed', '#0284c7'];
  const DEFAULT_BUTTONS = [
    { id: 'home', label: '主页', icon: 'home', page: 'home' },
    { id: 'templates', label: '答案模板', icon: 'file-lines', page: 'templates' },
    { id: 'history', label: '历史记录', icon: 'clock-rotate-left', page: 'history' },
    { id: 'settings', label: '设置', icon: 'gear', page: 'settings' },
    { id: 'achievements', label: '成就', icon: 'trophy', page: 'achievements' },
    { id: 'echo', label: '回声洞', icon: 'comment-dots', page: 'echo' },
    { id: 'kickout', label: '被踢记录', icon: 'user-slash', page: 'kickout' },
    { id: 'surveys', label: '问卷记录', icon: 'clipboard-list', page: 'surveys' },
    { id: 'site', label: '站点数据', icon: 'chart-line', page: 'site' },
    { id: 'email', label: '邮件助手', icon: 'envelope', page: 'email' },
    { id: 'theme', label: '主题', icon: 'palette', page: 'theme' },
    { id: 'about', label: 'AI/更新与关于', icon: 'circle-info', page: 'about' }
  ];
  let menuButtons = DEFAULT_BUTTONS.slice();

  function el(tag, cls, html) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html !== undefined) n.innerHTML = html;
    return n;
  }
  function icon(name) { return '<i class="fas ' + (ICONS[name] || 'fa-circle') + '"></i>'; }

  function buildShell() {
    if (document.getElementById('edge-topbar')) return;
    const top = el('div', 'edge-topbar');
    top.id = 'edge-topbar';
    const menuBtn = el('button', 'edge-btn', icon('ellipsis'));
    menuBtn.id = 'edge-menu-entry'; menuBtn.title = '标签与菜单';
    const aiBtn = el('button', 'edge-btn', '<span class="edge-ai-emoji">🤖</span><span>AI</span>');
    aiBtn.id = 'edge-ai-btn'; aiBtn.title = 'AI 助手';
    const addr = el('div', '', '<i class="fas fa-lock"></i><span id="edge-address-text">moonbazaar.xyz/home</span>');
    addr.id = 'edge-address';
    const refresh = el('button', 'edge-btn', icon('refresh')); refresh.id = 'edge-refresh'; refresh.title = '刷新';
    const addTab = el('button', 'edge-btn', icon('plus')); addTab.id = 'edge-add-tab'; addTab.title = '新建标签';
    const tabCount = el('button', 'edge-btn', '<span id="edge-tabcount">1</span>'); tabCount.id = 'edge-tabs-entry'; tabCount.title = '标签数';
    [menuBtn, aiBtn, addr, refresh, addTab, tabCount].forEach(n => top.appendChild(n));
    document.body.appendChild(top);

    const strip = el('div', ''); strip.id = 'edge-tabstrip';
    const tabBar = document.getElementById('tab-bar');
    if (tabBar) strip.appendChild(tabBar);
    document.body.appendChild(strip);

    const menuBtnFab = el('button', '', icon('ellipsis'));
    menuBtnFab.id = 'edge-menu-btn'; menuBtnFab.title = '菜单';
    document.body.appendChild(menuBtnFab);

    const layer = el('div', '');
    layer.id = 'edge-menu-layer';
    const sheet = el('div', ''); sheet.id = 'edge-menu-sheet';
    sheet.appendChild(el('div', '', '')).id = 'edge-menu-handle';
    const profile = el('div', '');
    profile.id = 'edge-profile-card';
    profile.innerHTML = '<div id="edge-profile-avatar">?</div><div><div id="edge-profile-name">未登录</div><div id="edge-profile-sub">添加账号</div></div>';
    sheet.appendChild(profile);
    const grid = el('div', ''); grid.id = 'edge-menu-grid';
    sheet.appendChild(grid);
    layer.appendChild(sheet);
    document.body.appendChild(layer);

    const divider = el('div', ''); divider.id = 'edge-split-divider';
    document.body.appendChild(divider);
    const tools = el('div', ''); tools.id = 'edge-split-tools';
    tools.innerHTML = '<button data-split="swap">交换</button><button data-split="max">最大化</button><button data-split="close">关闭窗格</button>';
    document.body.appendChild(tools);

    renderMenu();
    bindEvents();
    updateAddress();
    refreshProfile();
    setInterval(updateAddress, 500);
  }

  function renderMenu() {
    const grid = document.getElementById('edge-menu-grid');
    if (!grid) return;
    grid.innerHTML = '';
    menuButtons.slice(0, 12).forEach((b, idx) => {
      const btn = el('button', 'edge-menu-item');
      btn.dataset.page = b.page || 'home';
      btn.innerHTML = '<span class="edge-menu-icon" style="background:' + ICON_COLORS[idx % ICON_COLORS.length] + '">' +
        icon(b.icon) + '</span><span>' + String(b.label || b.id) + '</span>';
      btn.onclick = () => {
        closeMenu();
        const nav = document.querySelector('.sidebar-item[data-page="' + btn.dataset.page + '"]');
        if (nav) nav.click();
      };
      grid.appendChild(btn);
    });
  }

  function openMenu() {
    const layer = document.getElementById('edge-menu-layer');
    if (layer) layer.classList.add('open');
    refreshProfile();
  }
  function closeMenu() {
    const layer = document.getElementById('edge-menu-layer');
    if (layer) layer.classList.remove('open');
  }

  function bindEvents() {
    document.getElementById('edge-menu-entry').onclick = openMenu;
    document.getElementById('edge-menu-btn').onclick = openMenu;
    document.getElementById('edge-menu-layer').onclick = (e) => {
      if (e.target.id === 'edge-menu-layer') closeMenu();
    };
    document.getElementById('edge-ai-btn').onclick = () => {
      closeMenu();
      if (typeof window.MBOpenAi === 'function') window.MBOpenAi();
      else if (window.AndroidBridge && window.AndroidBridge.openAiPanel) window.AndroidBridge.openAiPanel();
      else {
        const nav = document.querySelector('.sidebar-item[data-page="settings"]');
        if (nav) nav.click();
      }
    };
    document.getElementById('edge-refresh').onclick = () => {
      const wv = document.querySelector('.webview-wrapper.active .webview-pane.active-pane webview');
      if (wv && wv.reload) wv.reload();
    };
    document.getElementById('edge-add-tab').onclick = () => {
      const add = document.getElementById('tab-add') || document.querySelector('.tab-add');
      if (add) add.click();
    };
    document.getElementById('edge-tabs-entry').onclick = () => {
      const strip = document.getElementById('edge-tabstrip');
      if (strip) strip.scrollLeft = strip.scrollLeft + 180;
    };
    document.getElementById('edge-address').onclick = () => {
      const input = document.getElementById('nav-url');
      if (input) { input.focus(); input.select(); }
    };
    document.getElementById('edge-profile-card').onclick = () => {
      closeMenu();
      const nav = document.querySelector('.sidebar-item[data-page="accounts"]');
      if (nav) nav.click();
    };
    // 拖动条支持下滑关闭菜单，短按不拦截
    const handle = document.getElementById('edge-menu-handle');
    let startY = null;
    handle.addEventListener('touchstart', (e) => { startY = e.touches[0].clientY; }, { passive: true });
    handle.addEventListener('touchend', (e) => {
      if (startY !== null && e.changedTouches[0].clientY - startY > 45) closeMenu();
      startY = null;
    }, { passive: true });

    document.getElementById('edge-split-tools').onclick = (e) => {
      const b = e.target.closest('button[data-split]');
      if (!b) return;
      const panes = [...document.querySelectorAll('.webview-pane')];
      if (panes.length < 2) return;
      if (b.dataset.split === 'swap') {
        const parent = panes[0].parentNode;
        parent.insertBefore(panes[1], panes[0]);
      } else if (b.dataset.split === 'max') {
        panes.forEach((p, i) => { p.style.display = i === 0 ? 'block' : 'none'; });
      } else if (b.dataset.split === 'close') {
        const close = panes[1].querySelector('.pane-close') || panes[1].querySelector('[title*="关闭"]');
        if (close) close.click();
      }
    };
    setInterval(updateSplitTools, 600);
  }

  function updateSplitTools() {
    const panes = document.querySelectorAll('.webview-pane');
    const tools = document.getElementById('edge-split-tools');
    const divider = document.getElementById('edge-split-divider');
    const split = panes.length >= 2 && document.querySelector('.pane-split');
    if (tools) tools.style.display = split ? 'flex' : 'none';
    if (divider) divider.style.display = split ? 'block' : 'none';
    if (split && divider) {
      const r = split.getBoundingClientRect();
      divider.style.left = (r.left + r.width / 2) + 'px';
      divider.style.top = r.top + 'px';
      divider.style.height = r.height + 'px';
    }
  }

  function updateAddress() {
    const addr = document.getElementById('edge-address-text');
    const count = document.getElementById('edge-tabcount');
    const tabs = document.querySelectorAll('#tab-bar .tab-item');
    if (count) count.textContent = String(tabs.length || 1);
    if (addr) {
      const active = document.querySelector('.webview-wrapper.active .webview-pane.active-pane webview');
      const url = (active && active.getURL && active.getURL()) || '';
      addr.textContent = url ? url.replace(/^https?:\/\//, '') : 'moonbazaar.xyz/home';
    }
  }

  async function refreshProfile() {
    const nameEl = document.getElementById('edge-profile-name');
    const subEl = document.getElementById('edge-profile-sub');
    const avatarEl = document.getElementById('edge-profile-avatar');
    if (!nameEl || !window.api) return;
    try {
      const [accounts, deviceId] = await Promise.all([
        window.api.accountsList ? window.api.accountsList() : Promise.resolve({ accounts: [] }),
        window.api.getDeviceId ? window.api.getDeviceId() : Promise.resolve(''),
      ]);
      const list = (accounts && accounts.accounts) || [];
      const cur = list.find(a => a.isCurrent) || list[0];
      if (cur) {
        const label = cur.displayName || cur.username || cur.uid || 'MoonBazaar 账号';
        nameEl.textContent = label;
        subEl.textContent = (cur.username && cur.username !== label ? cur.username + ' · ' : '') +
          (deviceId ? '设备 ' + String(deviceId).slice(0, 12) : '已登录');
        avatarEl.textContent = String(label).trim().charAt(0).toUpperCase() || 'M';
      } else {
        nameEl.textContent = '未登录';
        subEl.textContent = '添加账号' + (deviceId ? ' · 设备 ' + String(deviceId).slice(0, 12) : '');
        avatarEl.textContent = '?';
      }
    } catch (e) {
      nameEl.textContent = '未登录';
      subEl.textContent = '添加账号';
    }
  }

  function applyCloudBundle(raw) {
    let bundle;
    try { bundle = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch (e) { return; }
    if (!bundle || !bundle.files) return;
    window.__mbCloudUi = bundle.files;
    if (bundle.files['edge-theme.css']) {
      let s = document.getElementById('mb-cloud-edge-theme');
      if (!s) { s = document.createElement('style'); s.id = 'mb-cloud-edge-theme'; document.head.appendChild(s); }
      s.textContent = bundle.files['edge-theme.css'];
    }
    if (bundle.files['menu-config.json']) {
      try {
        const cfg = JSON.parse(bundle.files['menu-config.json']);
        if (Array.isArray(cfg.buttons) && cfg.buttons.length >= 12) {
          menuButtons = cfg.buttons.slice(0, 12);
          renderMenu();
        }
      } catch (e) {}
    }
    if (bundle.files['announcement.json']) {
      try {
        const ann = JSON.parse(bundle.files['announcement.json']);
        window.__mbCloudAnnouncement = ann;
        if (ann && ann.enabled && ann.title && !document.getElementById('edge-cloud-ann')) {
          const bar = el('div', '', '<strong>' + ann.title + '</strong> · ' + (ann.body || ''));
          bar.id = 'edge-cloud-ann';
          bar.style.cssText = 'position:fixed;left:10px;right:10px;top:calc(var(--edge-nav) + 6px);z-index:9900;background:#0f7ec4;color:#fff;padding:8px 12px;border-radius:10px;font-size:11px;box-shadow:0 4px 14px rgba(11,37,69,.25);pointer-events:auto;';
          document.body.appendChild(bar);
          setTimeout(() => bar.remove(), 7000);
        }
      } catch (e) {}
    }
  }

  function init() {
    buildShell();
    // 冷启动默认直接进 moonbazaar.xyz/home；仅用户显式开启「恢复标签页」时才保留还原提示条
    let tries = 0;
    const restoreTimer = setInterval(async () => {
      const bar = document.getElementById('restore-tabs-bar');
      if (bar) {
        let enabled = false;
        try {
          const cfg = await window.api.getConfig();
          enabled = !!(cfg && (cfg.restoreTabs || cfg.autoRestoreTabs));
        } catch (e) {}
        if (!enabled) bar.remove();
        clearInterval(restoreTimer);
      } else if (++tries > 40) clearInterval(restoreTimer);
    }, 150);

    if (window.AndroidBridge && window.AndroidBridge.getHotUiBundle) applyCloudBundle(window.AndroidBridge.getHotUiBundle());
    if (window.api && window.api.onUiHotUpdateReady) window.api.onUiHotUpdateReady(applyCloudBundle);
    window.addEventListener('AndroidBridgeEvent', (e) => {
      if (e.detail && e.detail.channel === 'ui-hot-update-ready') applyCloudBundle(e.detail.data);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

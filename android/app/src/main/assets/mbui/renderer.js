// ============================================================
// 🌐 全局特效样式注入（修复彩蛋掉落 & 注入主题微动效）
// ============================================================
(function injectGlobalStyles() {
  if (document.getElementById('mb-global-effects-style')) return;
  const style = document.createElement('style');
  style.id = 'mb-global-effects-style';
  style.textContent = `
    /* 1. 原有彩蛋的掉落动画 */
    @keyframes star-fall {
      0% { top: -30px; transform: translateX(0) rotate(0deg); opacity: 1; }
      100% { top: 100vh; transform: translateX(0) rotate(360deg); opacity: 0; }
    }
    @keyframes egg-pop {
      0% { transform: translate(-50%, -50%) scale(0.5); opacity: 0; }
      100% { transform: translate(-50%, -50%) scale(1); opacity: 1; }
    }
    
    /* 2. 无干扰 UI 微动效专用动画 */
    @keyframes breathing-glow {
      0%, 100% { box-shadow: 0 0 10px color-mix(in srgb, var(--primary) 30%, transparent); }
      50% { box-shadow: 0 0 20px color-mix(in srgb, var(--primary) 60%, transparent); }
    }
    @keyframes flow-light {
      0% { background-position: 0% 50%; }
      100% { background-position: 200% 50%; }
    }
    @keyframes code-rain {
      0% { transform: translateY(-100%); opacity: 0; }
      10% { opacity: 1; }
      90% { opacity: 1; }
      100% { transform: translateY(100vh); opacity: 0; }
    }
    @keyframes fire-rise {
      0% { transform: translateY(100vh) scale(1); opacity: 0; }
      20% { opacity: 1; }
      80% { opacity: 1; }
      100% { transform: translateY(-10vh) scale(0.5); opacity: 0; }
    }
  `;
  document.head.appendChild(style);
})();

// ============================================================
// 🌐 多语言 (i18n)
// ============================================================
const i18n = {
  'zh-CN': {
    menuHome: '主页', menuKickout: '被踢记录', menuSurveys: '问卷记录',
    menuEcho: '回声洞', menuEmail: '邮件助手', menuTemplates: '答案模板',
    menuAchievements: '成就', menuHistory: '历史记录', menuTutorial: '使用教程',
    menuTheme: '主题', menuPremium: '激活 PRO', menuFeedback: '用户反馈',
    menuFeatureVotes: '功能投票',
    menuAbout: '关于', menuSettings: '设置',
    settingsTitle: '基础设置', langLabel: '界面语言',
    toggleAutoLaunch: '开机自启', toggleAutoLaunchDesc: '系统启动时自动运行',
    toggleChat: '自动打开聊天室', toggleChatDesc: '进入 /home 时自动打开',
    toggleSurvey: '自动打开高价值问卷', toggleSurveyDesc: '检测到超过阈值的问卷自动打开',
    toggleNotify: '高价值问卷系统通知', toggleNotifyDesc: '发现高价值问卷时弹出提醒（通知方式见下方「通知模式」）',
    settingsNotifyMode: '通知模式', settingsNotifyModeDesc: '页面内非阻塞提示不会打断当前操作', notifyModeToast: '页面内非阻塞提示', notifyModeSystem: '系统通知',
    cloudConfigRetry: '重试', cloudConfigRetrying: '重试中...', cloudConfigReady: '云端配置已就绪', cloudConfigFallback: '云端配置未就绪',
    toggleLottery: '隐藏运气游戏', toggleLotteryDesc: '移除侧边栏入口和弹窗',
    toggleGooreplacer: 'Gooreplacer 重定向', toggleGooreplacerDesc: '自动重定向 Google 资源，修复 recaptcha',
    toggleAutoupdate: '自动检查更新', toggleAutoupdateDesc: '启动时自动检查新版本',
    toggleAutoupload: '自动上传问卷答案', toggleAutouploadDesc: '完成问卷后自动上传答案供他人参考',
    toggleAutoexchange: '达到目标自动兑换', toggleAutoexchangeDesc: 'GC 达到目标后自动跳转到提现页面',
    toggleAutoclearcookies: '启动时自动清除第三方 Cookie', toggleAutoclearcookiesDesc: '保留 MoonBazaar 登录，清除其他问卷商的 Cookie',
    settingsProxy: '代理 / VPN 检测', settingsProxyDesc: '点击右侧按钮检测', settingsProxyBtn: '检测',
    settingsThreshold: '高价值问卷阈值（GC）',
    settingsGcTarget: 'GC 目标', settingsGcTargetDesc: '当余额达到目标时，系统会弹出通知', settingsGcTargetLabel: '目标 GC（0 = 不启用）', settingsGcReset: '重置提醒状态',
    settingsAi: 'AI 配置',
    aiModeBuiltinTitle: '内置 AI（推荐新手）', aiModeBuiltinDesc: '零配置，无需 API Key。每日额度由服务端实时下发，用量以右侧展示为准。',
    aiModeCustomTitle: '自备 API Key（推荐重度用户）', aiModeCustomDesc: '填自己的 Key，无限次使用。支持 15 家提供商，请求直连速度更快。',
    aiUsageTitle: '今日内置 AI 用量', aiUsageRefresh: '刷新',
    aiProvider: 'AI 提供商', aiModel: '模型', aiKey: 'API Key', aiTest: '测试连接', aiSave: '保存',
    settingsPersona: '人设管理', personaCurrent: '当前使用的人设', personaName: '人设名称', personaContent: '人设内容（每行一条）', personaSave: '保存当前人设',
    settingsData: '数据管理', dataDesc: '导出/导入配置（不含设备 ID 和激活状态）', dataExport: '导出配置', dataImport: '导入配置',
    settingsCloud: '云端同步', cloudDesc: '手动从后台拉取最新公告、赞助者名单和功能开关', cloudSync: '立即同步',
    settingsOnboarding: '新手引导', onboardingDesc: '重新播放首次使用引导教程', onboardingReplay: '重新播放',
    needPro: '激活 PRO 后解锁', activateNow: '立即激活',
    settingsScript: '自定义脚本（PRO）', scriptDesc: '写 JS 脚本，页面加载时自动执行。可用 mb 对象。', scriptSave: '保存脚本',
    btnSaveSettings: '保存设置',
    settingsDirtyBadge: '有未保存的改动，点击「保存设置」后生效',
    historyReopen: '重新打开', restorePagesTitle: '是否还原上次打开的页面？',
    settingsUpdate: '软件更新', currentVersion: '当前版本', checkUpdate: '检查更新',
    settingsAccount: '账号操作', logoutDesc: '退出登录会清除 MoonBazaar 的登录状态，下次打开主页需要重新登录。', logoutBtn: '退出 MoonBazaar 登录',
    dangerZone: '危险操作', restoreDesc: '恢复出厂设置会清空所有配置（包括人设、主题等），但不会影响已激活的卡密。', restoreBtn: '恢复出厂设置',
    deviceIdLabel: '设备 ID',
    proxyWarningShort: '检测到 Proxy / VPN',
    proxyModalTitle: '检测到代理 / VPN',
    proxyModalDesc: '系统检测到您当前正在使用代理或 VPN。问卷商可能会因此拒绝您的答卷或封禁账号，建议关闭代理后再做问卷。',
    proxyModalBtn: '我已知晓，继续做题',
    proxyChecking: '检测中...', proxyDetected: '⚠️ 检测到代理：',
    proxyNoDetected: '✅ 无代理（直连）', proxyCheckFailed: '检测失败：',
    proxyIpInfo: '出口 IP',
  },
  'en': {
    menuHome: 'Home', menuKickout: 'Kick-outs', menuSurveys: 'Surveys',
    menuEcho: 'Echo Hole', menuEmail: 'Email Helper', menuTemplates: 'Templates',
    menuAchievements: 'Achievements', menuHistory: 'History', menuTutorial: 'Tutorial',
    menuTheme: 'Themes', menuPremium: 'Activate PRO', menuFeedback: 'Feedback',
    menuFeatureVotes: 'Feature Votes',
    menuAbout: 'About', menuSettings: 'Settings',
    settingsTitle: 'Basic Settings', langLabel: 'Language',
    toggleAutoLaunch: 'Auto Launch', toggleAutoLaunchDesc: 'Launch automatically on system startup',
    toggleChat: 'Auto open chat', toggleChatDesc: 'Auto open when entering /home',
    toggleSurvey: 'Auto open high-value surveys', toggleSurveyDesc: 'Auto open when value exceeds threshold',
    toggleNotify: 'System notification for high-value surveys', toggleNotifyDesc: 'Notify when high-value surveys are found (see Notify Mode below)',
    settingsNotifyMode: 'Notification Mode', settingsNotifyModeDesc: 'In-page toast is non-blocking and never interrupts your work', notifyModeToast: 'In-page toast (non-blocking)', notifyModeSystem: 'System notification',
    cloudConfigRetry: 'Retry', cloudConfigRetrying: 'Retrying...', cloudConfigReady: 'Cloud config ready', cloudConfigFallback: 'Cloud config not ready',
    toggleLottery: 'Hide lottery game', toggleLotteryDesc: 'Remove sidebar entry and popup',
    toggleGooreplacer: 'Gooreplacer Redirect', toggleGooreplacerDesc: 'Auto redirect Google resources, fix recaptcha',
    toggleAutoupdate: 'Auto check updates', toggleAutoupdateDesc: 'Auto check new versions on startup',
    toggleAutoupload: 'Auto upload survey answers', toggleAutouploadDesc: 'Auto upload answers for others after completion',
    toggleAutoexchange: 'Auto exchange on target reached', toggleAutoexchangeDesc: 'Auto jump to withdraw page when GC target reached',
    toggleAutoclearcookies: 'Auto clear third-party cookies', toggleAutoclearcookiesDesc: 'Keep MoonBazaar login, clear others',
    settingsProxy: 'Proxy / VPN Detection', settingsProxyDesc: 'Click the button to check', settingsProxyBtn: 'Check',
    settingsThreshold: 'High-value survey threshold (GC)',
    settingsGcTarget: 'GC Target', settingsGcTargetDesc: 'A notification pops when balance reaches target', settingsGcTargetLabel: 'Target GC (0 = disabled)', settingsGcReset: 'Reset notification status',
    settingsAi: 'AI Configuration',
    aiModeBuiltinTitle: 'Built-in AI (Recommended)', aiModeBuiltinDesc: 'Zero config, no API Key required. Daily quota is issued by the server in real time.',
    aiModeCustomTitle: 'Own API Key (Advanced)', aiModeCustomDesc: 'Use your own Key, unlimited. Supports 15 providers, direct connection.',
    aiUsageTitle: "Today's Built-in AI Usage", aiUsageRefresh: 'Refresh',
    aiProvider: 'Provider', aiModel: 'Model', aiKey: 'API Key', aiTest: 'Test', aiSave: 'Save',
    settingsPersona: 'Persona Management', personaCurrent: 'Current Persona', personaName: 'Name', personaContent: 'Content (one per line)', personaSave: 'Save Persona',
    settingsData: 'Data Management', dataDesc: 'Export/Import Config', dataExport: 'Export', dataImport: 'Import',
    settingsCloud: 'Cloud Sync', cloudDesc: 'Fetch latest announcements and sponsors', cloudSync: 'Sync Now',
    settingsOnboarding: 'Onboarding', onboardingDesc: 'Replay first-time tutorial', onboardingReplay: 'Replay',
    needPro: 'Unlock with PRO', activateNow: 'Activate Now',
    settingsScript: 'Custom Script (PRO)', scriptDesc: 'JS runs on page load. mb object available.', scriptSave: 'Save Script',
    btnSaveSettings: 'Save Settings',
    settingsDirtyBadge: 'Unsaved changes — click "Save Settings" to apply',
    historyReopen: 'Reopen', restorePagesTitle: 'Restore pages from last session?',
    settingsUpdate: 'Software Update', currentVersion: 'Current Version', checkUpdate: 'Check Update',
    settingsAccount: 'Account', logoutDesc: 'Clears MoonBazaar login status.', logoutBtn: 'Log out MoonBazaar',
    dangerZone: 'Danger Zone', restoreDesc: 'Resets all configs. License not affected.', restoreBtn: 'Restore Factory Settings',
    deviceIdLabel: 'Device ID',
    proxyWarningShort: 'Proxy / VPN Detected',
    proxyModalTitle: 'Proxy / VPN Detected',
    proxyModalDesc: 'A proxy or VPN has been detected. Survey providers may reject your answers or ban your account. It is recommended to disable it before taking surveys.',
    proxyModalBtn: 'I Understand, Continue',
    proxyChecking: 'Checking...', proxyDetected: '⚠️ Proxy detected: ',
    proxyNoDetected: '✅ No proxy (direct)', proxyCheckFailed: 'Check failed: ',
    proxyIpInfo: 'Exit IP',
  }
};

let currentLang = 'zh-CN';

function t(key) {
  const dict = i18n[currentLang] || i18n['zh-CN'];
  return (dict && dict[key]) || (i18n['zh-CN'] && i18n['zh-CN'][key]) || key;
}

function applyLanguage() {
  document.querySelectorAll('[data-i18n]').forEach(el => {
    const key = el.dataset.i18n;
    const text = t(key);
    if (text && text !== key) el.textContent = text;
  });
  const langSelect = document.getElementById('lang-select');
  if (langSelect) langSelect.value = currentLang;
  document.documentElement.lang = currentLang;
}

// ============================================================
// 非阻塞通知 & 自定义确认（替代原生 alert/confirm，不阻塞渲染线程）
// ============================================================
function mbToast(msg, type = 'info', duration = 3200) {
  const container = document.getElementById('mb-toast-container');
  if (!container) { console.log('[toast]', msg); return; }
  const item = document.createElement('div');
  item.className = `mb-toast-item ${type}`;
  item.textContent = String(msg ?? '');
  container.appendChild(item);
  // 最多同时展示 4 条，超出移除最早一条
  while (container.children.length > 4) container.removeChild(container.firstChild);
  setTimeout(() => item.remove(), duration);
}

// 自定义确认框：返回 Promise<boolean>，不调用原生 confirm（不阻塞 JS / 不抢焦点）
function mbConfirm(message, options = {}) {
  return new Promise((resolve) => {
    const modal = document.getElementById('mb-confirm-modal');
    const titleEl = document.getElementById('mb-confirm-title');
    const msgEl = document.getElementById('mb-confirm-message');
    const okBtn = document.getElementById('mb-confirm-ok');
    const cancelBtn = document.getElementById('mb-confirm-cancel');
    if (!modal || !okBtn || !cancelBtn) { resolve(false); return; }
    titleEl.textContent = options.title || '确认操作';
    msgEl.textContent = message || '';
    okBtn.textContent = options.okText || '确定';
    cancelBtn.textContent = options.cancelText || '取消';
    okBtn.className = `px-4 py-2 rounded-lg text-white font-bold text-sm ${options.danger ? 'bg-red-500 hover:bg-red-600' : ''}`;
    if (!options.danger) okBtn.style.background = 'var(--primary)';
    else okBtn.style.background = '';

    const cleanup = () => {
      modal.classList.remove('show');
      okBtn.onclick = null;
      cancelBtn.onclick = null;
      modal.onclick = null;
      document.removeEventListener('keydown', onKey);
    };
    const onKey = (e) => { if (e.key === 'Escape') { cleanup(); resolve(false); } };
    okBtn.onclick = () => { cleanup(); resolve(true); };
    cancelBtn.onclick = () => { cleanup(); resolve(false); };
    modal.onclick = (e) => { if (e.target === modal) { cleanup(); resolve(false); } };
    document.addEventListener('keydown', onKey);
    modal.classList.add('show');
    setTimeout(() => okBtn.focus(), 40);
  });
}

// ============================================================
// 自定义输入弹窗
// ============================================================
function mbPrompt(title, defaultValue = '', placeholder = '', multiline = false) {
  return new Promise((resolve) => {
    const modal = document.getElementById('mb-input-modal');
    const titleEl = document.getElementById('mb-input-title');
    const input = document.getElementById('mb-input-field');
    const area = document.getElementById('mb-input-area');
    const cancelBtn = document.getElementById('mb-input-cancel');
    const okBtn = document.getElementById('mb-input-ok');
    if (!modal) { resolve(null); return; }

    // 多行模式用 textarea，保留模板内容中的换行（原单行 input 会把多行压平）
    const field = multiline && area ? area : input;
    input.style.display = multiline ? 'none' : '';
    if (area) area.style.display = multiline ? '' : 'none';

    titleEl.textContent = title;
    field.value = defaultValue || '';
    field.placeholder = placeholder || '';
    modal.classList.add('show');

    setTimeout(() => { field.focus(); field.select(); }, 60);

    const cleanup = () => {
      modal.classList.remove('show');
      cancelBtn.onclick = null;
      okBtn.onclick = null;
      input.onkeydown = null;
      if (area) area.onkeydown = null;
    };

    const confirm = () => { const val = field.value; cleanup(); resolve(val); };
    cancelBtn.onclick = () => { cleanup(); resolve(null); };
    okBtn.onclick = confirm;
    field.onkeydown = (e) => {
      // 多行模式下 Enter 换行，Ctrl+Enter 提交；Esc 取消
      if (multiline) {
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); confirm(); }
        if (e.key === 'Escape') { cleanup(); resolve(null); }
      } else {
        if (e.key === 'Enter') { e.preventDefault(); confirm(); }
        if (e.key === 'Escape') { cleanup(); resolve(null); }
      }
    };
  });
}

// ============================================================
// 全局状态
// ============================================================
let cache = {
  personas: [], currentPersonaId: 1,
  isPremium: false, premiumLevel: null,
  currentTheme: 'default', themeMode: 'light',
  customPrimary: '#2993c7', customAccent: '#f1c40f',
  templates: [], lastGcBalance: 0, lastGcRecordAt: 0,
  aiMode: 'builtin', aiProvider: 'zhipu', aiApiKey: '', aiModel: 'glm-4-flash', aiProviders: [],
  notifyMode: 'toast', aiUsage: null,
  toolbarStyle: 'list', autoOpenTabs: false, cloudConfig: null,
};

// ============================================================
// 设置草稿：设置页所有改动先进草稿，只有点「保存设置」才落盘。
// 草稿字段与 main.js 的 SETTINGS_BATCH_KEYS 保持一致；actions（检测代理/同步/导出等）不进草稿。
// ============================================================
const SETTINGS_DRAFT_KEYS = [
  'language', 'aiMode', 'aiProvider', 'aiModel', 'aiApiKey', 'currentPersonaId', 'personas',
  'customScript', 'autoLaunch', 'autoOpenChat', 'autoOpenSurvey', 'notifyHighValue',
  'removeLottery', 'gooreplacerEnabled', 'autoCheckUpdate', 'autoUploadAnswer',
  'autoExchange', 'autoClearCookies', 'surveyThreshold', 'gcTarget', 'nickname', 'notifyMode',
  'toolbarStyle', 'autoOpenTabs',
];
let settingsDraft = null;   // 当前草稿（未落盘）
let settingsSaved = null;   // 已保存快照（用于丢弃草稿时回滚）
let settingsDirty = false;  // 是否存在未保存改动

function snapshotSettings(cfg) {
  const out = {};
  for (const k of SETTINGS_DRAFT_KEYS) out[k] = cfg[k];
  return out;
}

function draftsEqual(a, b) {
  if (!a || !b) return a === b;
  return JSON.stringify(a) === JSON.stringify(b);
}

function setSettingDraft(key, value) {
  if (!settingsDraft || !SETTINGS_DRAFT_KEYS.includes(key)) return;
  settingsDraft[key] = value;
  refreshSettingsDirty();
}

function refreshSettingsDirty() {
  settingsDirty = !draftsEqual(settingsDraft, settingsSaved);
  updateSettingsDirtyUI();
}

// 设置页控件统一脏检测：任何草稿控件变化都刷新草稿并标记脏，避免"改了开关却不提示未保存"
function bindSettingsDraftWatchers() {
  const page = document.getElementById('page-settings');
  if (!page) return;
  const watched = new Set([
    'lang-select', 'toggle-autolaunch', 'toggle-chat', 'toggle-survey', 'toggle-notify',
    'toggle-lottery', 'toggle-gooreplacer', 'toggle-autoupdate', 'toggle-autoupload',
    'toggle-autoexchange', 'toggle-autoclearcookies', 'input-threshold', 'input-gctarget',
    'echo-nickname', 'custom-script', 'ai-custom-provider', 'ai-custom-model', 'ai-custom-key',
    'select-notify-mode', 'select-toolbar-style', 'toggle-auto-open-tabs',
  ]);
  const onChange = (e) => {
    if (!watched.has(e.target?.id)) return;
    collectSettingsForm();
    refreshSettingsDirty();
  };
  page.addEventListener('change', onChange);
  page.addEventListener('input', onChange);
}

function updateSettingsDirtyUI() {
  const badge = document.getElementById('settings-dirty-badge');
  if (badge) badge.classList.toggle('hidden', !settingsDirty);
}

// 从当前表单控件收集草稿值（保存设置时调用，保证以用户所见为准）
function collectSettingsForm() {
  const getChecked = id => !!document.getElementById(id)?.checked;
  const getVal = id => document.getElementById(id)?.value;
  const d = settingsDraft || {};
  d.language = getVal('lang-select') || 'zh-CN';
  d.autoLaunch = getChecked('toggle-autolaunch');
  d.autoOpenChat = getChecked('toggle-chat');
  d.autoOpenSurvey = getChecked('toggle-survey');
  d.notifyHighValue = getChecked('toggle-notify');
  d.removeLottery = getChecked('toggle-lottery');
  d.gooreplacerEnabled = getChecked('toggle-gooreplacer');
  d.autoCheckUpdate = getChecked('toggle-autoupdate');
  d.autoUploadAnswer = getChecked('toggle-autoupload');
  d.autoExchange = getChecked('toggle-autoexchange');
  d.autoClearCookies = getChecked('toggle-autoclearcookies');
  d.surveyThreshold = parseInt(getVal('input-threshold'), 10) || 500;
  d.gcTarget = parseFloat(getVal('input-gctarget')) || 0;
  d.nickname = (getVal('echo-nickname') || '').trim();
  d.notifyMode = getVal('select-notify-mode') || 'toast';
  d.toolbarStyle = getVal('select-toolbar-style') || 'list';
  d.autoOpenTabs = getChecked('toggle-auto-open-tabs');
  d.customScript = getVal('custom-script') ?? d.customScript ?? '';
  // AI 相关的键由各自控件 handler 写入草稿；这里兜底同步 DOM 中的可见值
  const aiKey = document.getElementById('ai-custom-key');
  const aiProv = document.getElementById('ai-custom-provider');
  const aiModelSel = document.getElementById('ai-custom-model');
  if (aiProv && aiProv.value && aiProv.value !== '加载中...') d.aiProvider = aiProv.value;
  if (aiModelSel && aiModelSel.value) d.aiModel = aiModelSel.value;
  if (aiKey && d.aiMode === 'custom') d.aiApiKey = aiKey.value.trim();
  return d;
}

// 丢弃草稿：把已保存快照写回表单控件 + cache，保持"取消/退出保留已保存设置"
function discardSettingsDraft() {
  if (!settingsSaved) return;
  settingsDraft = JSON.parse(JSON.stringify(settingsSaved));
  applySettingsDraftToUI(settingsSaved);
  settingsDirty = false;
  updateSettingsDirtyUI();
}

// 把一份配置快照写回设置页控件与内存 cache（进入设置页 / 丢弃草稿时共用）
function applySettingsDraftToUI(cfg) {
  const setChecked = (id, val) => { const el = document.getElementById(id); if (el) el.checked = !!val; };
  const setValue = (id, val) => { const el = document.getElementById(id); if (el) el.value = val ?? ''; };
  setChecked('toggle-autolaunch', cfg.autoLaunch);
  setChecked('toggle-chat', cfg.autoOpenChat !== false);
  setChecked('toggle-survey', cfg.autoOpenSurvey !== false);
  setChecked('toggle-notify', cfg.notifyHighValue !== false);
  setChecked('toggle-lottery', cfg.removeLottery !== false);
  setChecked('toggle-gooreplacer', cfg.gooreplacerEnabled !== false);
  setChecked('toggle-autoupdate', cfg.autoCheckUpdate !== false);
  setChecked('toggle-autoupload', cfg.autoUploadAnswer !== false);
  setChecked('toggle-autoexchange', cfg.autoExchange === true);
  setChecked('toggle-autoclearcookies', cfg.autoClearCookies !== false);
  setValue('input-threshold', cfg.surveyThreshold || 500);
  setValue('input-gctarget', cfg.gcTarget || 0);
  setValue('echo-nickname', cfg.nickname || '');
  setValue('lang-select', cfg.language || 'zh-CN');
  setValue('select-notify-mode', cfg.notifyMode || 'toast');
  setValue('select-toolbar-style', cfg.toolbarStyle || 'list');
  setChecked('toggle-auto-open-tabs', cfg.autoOpenTabs === true);
  setValue('custom-script', cfg.customScript || '');
  cache.aiMode = cfg.aiMode || 'builtin';
  cache.aiProvider = cfg.aiProvider || 'zhipu';
  cache.aiModel = cfg.aiModel || 'glm-4-flash';
  cache.aiApiKey = cfg.aiApiKey || '';
  cache.personas = cfg.personas || cache.personas;
  cache.currentPersonaId = cfg.currentPersonaId || 1;
  renderAiModeUI();
  renderPersonaSelect();
  loadPersonaToEditor(cache.currentPersonaId);
}

const LEVEL_RANK = { none: 0, try: 0, theme: 1, echo: 1, pro: 2, king: 3 };
const LEVEL_NAME = { try: '尝鲜版', theme: '主题档', echo: '回声档', pro: '全套档', king: '王者档' };

const HOME_URL        = 'https://moonbazaar.xyz/home';
const LEADERBOARD_URL = 'https://moonbazaar.xyz/home/toplist';
const CHAT_URL        = 'https://organizations.minnit.chat/239768801276001/c//Main?mobile&popout';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

// v1.0.16 启动自动打开标签页的 4 个站点（可被后台 /api/config 覆盖，本地兜底）
const DEFAULT_AUTO_OPEN_SITES = [
  { name: 'MoonBazaar', url: 'https://moonbazaar.xyz/home' },
  { name: 'RewardsOS', url: 'https://rewardsos.top/dashboard/earn' },
  { name: 'jiajunba', url: 'https://jiajunba.com/home/' },
  { name: 'gamehag', url: 'https://gamehag.com' },
];

const RELEASE_LATEST = 'https://github.com/wts114514/moonbazaar-auto/releases/latest';
const RELEASE_LATEST_PROXY = 'https://pan.moonbazaar.de5.net';
const GH_REPO = 'wts114514/moonbazaar-auto';
const GH_BASE = `https://github.com/${GH_REPO}`;

const ACHIEVEMENT_DEFS = [
  { id: 'first_launch',   icon: 'fa-rocket',        name: '初次启程',  desc: '第一次启动软件',           color: '#3b82f6' },
  { id: 'first_ai',       icon: 'fa-robot',         name: 'AI 初体验', desc: '第一次使用 AI 帮我答',      color: '#8b5cf6' },
  { id: 'first_survey',   icon: 'fa-bookmark',      name: '第一份问卷',desc: '完成第一份问卷',           color: '#10b981' },
  { id: 'survey_10',      icon: 'fa-fire',          name: '问卷新手',  desc: '完成 10 份问卷',           color: '#f97316' },
  { id: 'survey_100',     icon: 'fa-medal',         name: '问卷老手',  desc: '完成 100 份问卷',          color: '#dc2626' },
  { id: 'gc_100',         icon: 'fa-coins',         name: '小有积蓄',  desc: '累计赚取 100 GC',          color: '#eab308' },
  { id: 'gc_1000',        icon: 'fa-sack-dollar',   name: '盆满钵满',  desc: '累计赚取 1000 GC',         color: '#f1c40f' },
  { id: 'gc_10000',       icon: 'fa-crown',         name: '王者归来',  desc: '累计赚取 10000 GC',        color: '#f39c12' },
  { id: 'first_feedback', icon: 'fa-comment-medical',name:'反馈达人',  desc: '提交第一次反馈',           color: '#06b6d4' },
  { id: 'first_echo',     icon: 'fa-comment-dots',  name: '回声洞主',  desc: '第一次在回声洞留言',       color: '#a855f7' },
  { id: 'kickout_king',   icon: 'fa-skull',         name: '被踢之王',  desc: '被踢 10 次',               color: '#64748b' },
  { id: 'streak_7',       icon: 'fa-calendar-check',name: '七日不辍',  desc: '连续 7 天使用软件',        color: '#22c55e' },
  { id: 'streak_30',      icon: 'fa-calendar-star', name: '月度坚持',  desc: '连续 30 天使用软件',       color: '#0ea5e9' },
  { id: 'premium_buyer',  icon: 'fa-crown',         name: '尊贵会员',  desc: '激活 PRO',                 color: '#fbbf24' },
  { id: 'theme_lover',    icon: 'fa-palette',       name: '调色师',    desc: '尝试 5 种不同主题',        color: '#ec4899' },
  { id: 'ai_custom',      icon: 'fa-key',           name: '自备专家',  desc: '配置自己的 API Key',       color: '#8b5cf6' },
];

let SPONSORS = [];
function getUserRank() { return cache.isPremium ? (LEVEL_RANK[cache.premiumLevel] || 0) : 0; }

const THEMES = {
  default: { primary: '#2993c7', accent: '#f1c40f', bg: '#f1f5f9', surface: '#ffffff', surfaceAlt: '#f8fafc', text: '#0f172a', textMuted: '#64748b', border: '#e2e8f0', titlebar: '#f1f5f9', sidebar: '#ffffff', hover: 'rgba(0,0,0,0.05)', level: 'free', name: '默认蓝' },
  night:   { primary: '#64748b', accent: '#fbbf24', bg: '#0f172a', surface: '#1e293b', surfaceAlt: '#334155', text: '#e2e8f0', textMuted: '#94a3b8', border: '#334155', titlebar: '#1e293b', sidebar: '#0f172a', hover: 'rgba(255,255,255,0.05)', level: 'free', name: '黑夜' },
  ocean:   { primary: '#06b6d4', accent: '#facc15', bg: '#082f49', surface: '#0e3a52', surfaceAlt: '#155e75', text: '#e0f2fe', textMuted: '#7dd3fc', border: '#155e75', titlebar: '#0e3a52', sidebar: '#082f49', hover: 'rgba(255,255,255,0.05)', level: 'theme', name: '深海' },
  forest:  { primary: '#16a34a', accent: '#facc15', bg: '#052e16', surface: '#14532d', surfaceAlt: '#166534', text: '#dcfce7', textMuted: '#86efac', border: '#166534', titlebar: '#14532d', sidebar: '#052e16', hover: 'rgba(255,255,255,0.05)', level: 'theme', name: '森林' },
  sunset:  { primary: '#ea580c', accent: '#fbbf24', bg: '#431407', surface: '#7c2d12', surfaceAlt: '#9a3412', text: '#ffedd5', textMuted: '#fdba74', border: '#9a3412', titlebar: '#7c2d12', sidebar: '#431407', hover: 'rgba(255,255,255,0.05)', level: 'theme', name: '日落' },
  purple:  { primary: '#8b5cf6', accent: '#fbbf24', bg: '#2e1065', surface: '#4c1d95', surfaceAlt: '#5b21b6', text: '#ede9fe', textMuted: '#c4b5fd', border: '#5b21b6', titlebar: '#4c1d95', sidebar: '#2e1065', hover: 'rgba(255,255,255,0.05)', level: 'pro', name: '紫罗兰' },
  rose:    { primary: '#e11d48', accent: '#fb7185', bg: '#4c0519', surface: '#881337', surfaceAlt: '#9f1239', text: '#ffe4e6', textMuted: '#fda4af', border: '#9f1239', titlebar: '#881337', sidebar: '#4c0519', hover: 'rgba(255,255,255,0.05)', level: 'pro', name: '玫瑰' },
  mint:    { primary: '#14b8a6', accent: '#22d3ee', bg: '#042f2e', surface: '#134e4a', surfaceAlt: '#115e59', text: '#ccfbf1', textMuted: '#5eead4', border: '#115e59', titlebar: '#134e4a', sidebar: '#042f2e', hover: 'rgba(255,255,255,0.05)', level: 'pro', name: '薄荷' },
  autumn:  { primary: '#d4a017', accent: '#f6c344', bg: '#1c1917', surface: '#292524', surfaceAlt: '#44403c', text: '#fef3c7', textMuted: '#fcd34d', border: '#44403c', titlebar: '#292524', sidebar: '#1c1917', hover: 'rgba(255,255,255,0.05)', level: 'king', name: '秋仪金' },
  sakura:  { primary: '#ec4899', accent: '#fda4af', bg: '#500724', surface: '#831843', surfaceAlt: '#9d174d', text: '#fce7f3', textMuted: '#f9a8d4', border: '#9d174d', titlebar: '#831843', sidebar: '#500724', hover: 'rgba(255,255,255,0.05)', level: 'king', name: '樱花粉' },
  geek:    { primary: '#3b82f6', accent: '#60a5fa', bg: '#020617', surface: '#0f172a', surfaceAlt: '#1e293b', text: '#dbeafe', textMuted: '#93c5fd', border: '#1e293b', titlebar: '#0f172a', sidebar: '#020617', hover: 'rgba(255,255,255,0.05)', level: 'king', name: '极客蓝' },
  flame:   { primary: '#dc2626', accent: '#f97316', bg: '#1c0a0a', surface: '#450a0a', surfaceAlt: '#7f1d1d', text: '#fee2e2', textMuted: '#fca5a5', border: '#7f1d1d', titlebar: '#450a0a', sidebar: '#1c0a0a', hover: 'rgba(255,255,255,0.05)', level: 'king', name: '烈焰红' },
};

function escapeHtml(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function formatTime(t) {
  if (!t) return '';
  try {
    const d = new Date(t);
    const diff = (Date.now() - d) / 1000;
    if (diff < 60) return currentLang === 'en' ? 'just now' : '刚刚';
    if (diff < 3600) return Math.floor(diff / 60) + (currentLang === 'en' ? ' min ago' : ' 分钟前');
    if (diff < 86400) return Math.floor(diff / 3600) + (currentLang === 'en' ? ' hours ago' : ' 小时前');
    return d.toLocaleDateString(currentLang === 'en' ? 'en-US' : 'zh-CN');
  } catch { return t; }
}

function loadingHtml(text = 'Loading...') {
  return `<div class="mb-loading"><i class="fas fa-spinner fa-spin"></i><div>${escapeHtml(text)}</div></div>`;
}

function emptyHtml(icon, text) {
  return `<div class="mb-empty"><i class="fas ${icon}"></i><div>${escapeHtml(text)}</div></div>`;
}

// ============================================================
// 侧边栏切换
// ============================================================
let currentPageId = 'home';
document.querySelectorAll('.sidebar-item').forEach(btn => {
  btn.onclick = async () => {
    // 离开设置页前：有未保存草稿则弹非阻塞自定义确认，确认后丢弃草稿保留已保存设置
    if (currentPageId === 'settings' && settingsDirty) {
      const leave = await mbConfirm('设置未保存，是否离开？', { title: '设置未保存', okText: '离开', cancelText: '留在此页' });
      if (!leave) return;
      discardSettingsDraft();
    }
    currentPageId = btn.dataset.page;
    document.querySelectorAll('.sidebar-item').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    document.querySelectorAll('main > section').forEach(s => s.classList.add('hidden'));
    const page = document.getElementById('page-' + btn.dataset.page);
    if (page) page.classList.remove('hidden');

    switch (btn.dataset.page) {
      case 'echo':         loadEcho(); break;
      case 'theme':        loadTheme(); break;
      case 'history':      loadHistory(); break;
      case 'about':        loadAbout(); break;
      case 'templates':    loadTemplates(); break;
      case 'achievements': loadAchievements(); break;
      case 'site':         renderSiteDashboard(); break;
      case 'accounts':     renderAccountList(); break;
      case 'feature-votes': loadFeatureVotes(); break;
      case 'settings':
        loadCustomScript();
        loadAiUsage();
        renderAiModeUI();
        break;
    }
  };
});

// ============================================================
// 侧边栏折叠/展开（v1.0.16）：折叠成窄图标栏（图标 + tooltip + 当前高亮），状态持久化
// ============================================================
function applySidebarCollapsed(collapsed) {
  const sidebar = document.getElementById('sidebar');
  const toggle = document.getElementById('sidebar-toggle');
  if (!sidebar) return;
  if (collapsed) {
    sidebar.classList.add('collapsed');
    if (toggle) toggle.innerHTML = '<i class="fas fa-angles-right"></i>';
  } else {
    sidebar.classList.remove('collapsed');
    if (toggle) toggle.innerHTML = '<i class="fas fa-angles-left"></i>';
  }
}
function initSidebarCollapse() {
  let collapsed = false;
  try { collapsed = localStorage.getItem('mb-sidebar-collapsed') === '1'; } catch (e) {}
  applySidebarCollapsed(collapsed);
  const toggle = document.getElementById('sidebar-toggle');
  if (!toggle) return;
  toggle.onclick = () => {
    const sidebar = document.getElementById('sidebar');
    const next = sidebar ? !sidebar.classList.contains('collapsed') : false;
    applySidebarCollapsed(next);
    try { localStorage.setItem('mb-sidebar-collapsed', next ? '1' : '0'); } catch (e) {}
  };
}
initSidebarCollapse();
function applyTheme(themeName, customPrimary, customAccent) {
  let t;
  if (themeName === 'custom') {
    const base = THEMES.default;
    t = { ...base, primary: customPrimary || base.primary, accent: customAccent || base.accent };
  } else {
    t = THEMES[themeName] || THEMES.default;
  }

  const root = document.documentElement;
  root.style.setProperty('--primary', t.primary);
  root.style.setProperty('--accent', t.accent);
  root.style.setProperty('--bg', t.bg);
  root.style.setProperty('--surface', t.surface);
  root.style.setProperty('--surface-alt', t.surfaceAlt);
  root.style.setProperty('--text', t.text);
  root.style.setProperty('--text-muted', t.textMuted);
  root.style.setProperty('--border', t.border);
  root.style.setProperty('--titlebar', t.titlebar);
  root.style.setProperty('--sidebar', t.sidebar);
  root.style.setProperty('--hover', t.hover);

  let styleEl = document.getElementById('mb-theme-override');
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'mb-theme-override';
    document.head.appendChild(styleEl);
  }
  
  const isKingTheme = (themeName === 'custom' && cache.premiumLevel === 'king')
    || (THEMES[themeName] && THEMES[themeName].level === 'king');
  document.body.classList.toggle('theme-king-active', !!isKingTheme);

  styleEl.textContent = `
    /* ======== 基础主题适配 ======== */
    body { background: var(--bg) !important; color: var(--text) !important; }
    #titlebar { background: var(--titlebar) !important; border-color: var(--border) !important; }
    .win-btn { color: var(--text) !important; }
    .win-btn:hover { background: var(--hover) !important; }
    .tab-item { color: var(--text-muted) !important; transition: all 0.15s; }
    .tab-item:hover { background: var(--hover) !important; }
    .tab-item.active { background: var(--surface) !important; color: var(--text) !important; box-shadow: 0 -1px 3px rgba(0,0,0,0.15) !important; }
    .tab-add { color: var(--text-muted) !important; }
    .tab-add:hover { background: var(--hover) !important; color: var(--primary) !important; }
    aside.bg-white { background: var(--sidebar) !important; border-color: var(--border) !important; }
    aside .border-b, aside .border-t { border-color: var(--border) !important; }
    .sidebar-item { color: var(--text) !important; transition: all 0.15s; }
    .sidebar-item:hover { background: var(--hover) !important; }
    .sidebar-item.active {
      background: linear-gradient(135deg, var(--primary), color-mix(in srgb, var(--primary) 60%, #000)) !important;
      color: #fff !important;
      box-shadow: 0 2px 8px color-mix(in srgb, var(--primary) 30%, transparent);
    }
    #page-home > div.flex:first-child { background: var(--surface) !important; border-color: var(--border) !important; }
    #nav-url { background: var(--surface-alt) !important; color: var(--text) !important; border-color: var(--border) !important; transition: all 0.2s; }
    #nav-url:focus { background: var(--surface) !important; border-color: var(--primary) !important; box-shadow: 0 0 0 3px color-mix(in srgb, var(--primary) 20%, transparent) !important; }
    #nav-back, #nav-forward, #nav-reload, #nav-home, #nav-go, #nav-split { color: var(--text) !important; transition: all 0.15s; }
    #nav-back:hover, #nav-forward:hover, #nav-reload:hover, #nav-home:hover, #nav-go:hover, #nav-split:hover { background: var(--hover) !important; }
    #nav-go, #nav-split { background: var(--surface-alt) !important; }
    #nav-split.active { background: var(--primary) !important; color: #fff !important; }
    .bg-white { background: var(--surface) !important; }
    .bg-slate-50 { background: var(--bg) !important; }
    .bg-slate-100 { background: var(--surface-alt) !important; }
    .bg-slate-200 { background: var(--surface-alt) !important; }
    .bg-red-50 { background: color-mix(in srgb, var(--surface) 80%, #ef4444) !important; }
    .bg-yellow-50 { background: color-mix(in srgb, var(--surface) 80%, #eab308) !important; }
    .bg-green-50 { background: color-mix(in srgb, var(--surface) 80%, #22c55e) !important; }
    .bg-blue-50, .bg-sky-50 { background: color-mix(in srgb, var(--surface) 80%, var(--primary)) !important; }
    .bg-purple-100 { background: color-mix(in srgb, var(--surface) 80%, #8b5cf6) !important; }
    .text-slate-900, .text-slate-800, .text-slate-700 { color: var(--text) !important; }
    .text-slate-600, .text-slate-500, .text-slate-400 { color: var(--text-muted) !important; }
    .border-slate-100, .border-slate-200, .border-slate-300 { border-color: var(--border) !important; }
    input[type="text"], input[type="password"], input[type="number"], textarea, select {
      background: var(--surface-alt) !important; color: var(--text) !important; border-color: var(--border) !important; transition: all 0.2s;
    }
    input:focus, textarea:focus, select:focus {
      background: var(--surface) !important; border-color: var(--primary) !important; outline: none;
      box-shadow: 0 0 0 3px color-mix(in srgb, var(--primary) 20%, transparent);
    }
    input::placeholder, textarea::placeholder { color: var(--text-muted) !important; opacity: 0.7; }
    aside .text-slate-900 { color: var(--text) !important; }
    .tutorial-content h2 { color: var(--primary) !important; border-color: var(--border) !important; }
    .tutorial-content h3 { color: var(--text) !important; }
    .tutorial-content p, .tutorial-content li { color: var(--text-muted) !important; }
    .tutorial-content code { background: var(--surface-alt) !important; color: var(--accent) !important; }
    .theme-card { background: var(--surface) !important; }
    .theme-card .theme-name { color: var(--text) !important; }
    .theme-card.selected { border-color: var(--primary) !important; box-shadow: 0 0 0 3px color-mix(in srgb, var(--primary) 30%, transparent) !important; }
    .locked-overlay { background: color-mix(in srgb, var(--surface) 92%, transparent) !important; }
    .locked-overlay .text-slate-400 { color: var(--text-muted) !important; }
    .locked-overlay .text-slate-700 { color: var(--text) !important; }
    .split-modal-box { background: var(--surface) !important; border-color: var(--text) !important; box-shadow: 8px 8px 0 var(--text) !important; }
    .split-modal-header { background: var(--surface-alt) !important; border-color: var(--text) !important; }
    .split-modal-header h3 { color: var(--text) !important; }
    .split-modal-close { color: var(--text-muted) !important; }
    .split-option { background: var(--surface) !important; border-color: var(--border) !important; color: var(--text) !important; }
    .split-option:hover { background: color-mix(in srgb, var(--surface-alt) 60%, var(--primary)) !important; border-color: var(--primary) !important; }
    .split-option .split-option-title { color: var(--text) !important; }
    .split-option .split-option-desc { color: var(--text-muted) !important; }
    .split-modal-section { color: var(--text-muted) !important; }
    .split-modal-footer { background: var(--surface-alt) !important; border-color: var(--border) !important; }
    .btn-custom-url { background: var(--surface) !important; color: var(--text) !important; border-color: var(--text) !important; }
    .btn-cancel-split { background: var(--primary) !important; color: #fff !important; }
    #status-text.text-yellow-600 { color: var(--accent) !important; }
    ::-webkit-scrollbar { width: 10px; height: 10px; }
    ::-webkit-scrollbar-track { background: var(--bg); }
    ::-webkit-scrollbar-thumb { background: var(--border); border-radius: 5px; border: 2px solid var(--bg); }
    ::-webkit-scrollbar-thumb:hover { background: var(--text-muted); }
    #webview-container { background: var(--surface) !important; }
    .bg-white.rounded-xl { transition: transform 0.18s ease, box-shadow 0.18s ease; border-radius: 14px; }
    .bg-white.rounded-xl:hover { transform: translateY(-1px); box-shadow: 0 6px 18px rgba(0,0,0,0.08); }
    button:not(:disabled) { transition: transform 0.08s ease, opacity 0.15s; }
    button:not(:disabled):active { transform: scale(0.97); }
    button:disabled { opacity: 0.5; cursor: not-allowed; }
    aside .p-3.border-t { background: linear-gradient(180deg, transparent, var(--hover)); padding-top: 12px !important; }
    aside .p-3.border-t #status-text { font-size: 11px; font-weight: 700; letter-spacing: 0.3px; }
    main > section { animation: fadeInPage 0.25s ease-out; }
    @keyframes fadeInPage { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: translateY(0); } }
    .mb-loading { display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 44px 20px; color: var(--text-muted); }
    .mb-loading i { font-size: 22px; margin-bottom: 12px; color: var(--primary); }
    .mb-loading div { font-size: 13px; font-weight: 500; }
    .mb-empty { display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 48px 20px; color: var(--text-muted); text-align: center; }
    .mb-empty i { font-size: 42px; opacity: 0.35; margin-bottom: 14px; }
    .mb-empty div { font-size: 13px; font-weight: 500; }
    .sidebar-item.active i { filter: drop-shadow(0 0 4px rgba(255,255,255,0.5)); }
    #premium-badge, #ach-badge { animation: badgePop 0.4s ease-out; }
    @keyframes badgePop { from { transform: scale(0.5); opacity: 0; } to { transform: scale(1); opacity: 1; } }
    .bg-white.shadow-sm { box-shadow: 0 1px 2px rgba(0,0,0,0.05), 0 2px 8px rgba(0,0,0,0.03) !important; }
    #echo-list > div, #kick-results > div, #survey-results > div, #history-list > div { animation: listItemIn 0.3s ease-out; }
    @keyframes listItemIn { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
    .theme-mode-btn { color: var(--text) !important; border-color: var(--border) !important; background: var(--surface) !important; }
    .theme-mode-btn.active { border-color: var(--primary) !important; background: color-mix(in srgb, var(--primary) 15%, var(--surface)) !important; color: var(--primary) !important; }
    #mb-input-modal .mb-input-box { background: var(--surface) !important; }
    #mb-input-title { color: var(--text) !important; }
    #mb-input-field { background: var(--surface-alt) !important; color: var(--text) !important; border-color: var(--border) !important; }
    #mb-input-field:focus { background: var(--surface) !important; border-color: var(--primary) !important; }
    #mb-input-cancel { background: var(--surface-alt) !important; color: var(--text) !important; }
    #mb-input-ok { background: var(--primary) !important; color: #fff !important; }
    .onboarding-box { background: var(--surface) !important; }
    .ob-step h2 { color: var(--text) !important; }
    .ob-step p { color: var(--text-muted) !important; }
    .ai-mode-card { background: var(--surface) !important; border-color: var(--border) !important; }
    .ai-mode-card.active { border-color: var(--primary) !important; background: color-mix(in srgb, var(--primary) 8%, var(--surface)) !important; }
    .ai-mode-card .mode-title { color: var(--text) !important; }
    .ai-mode-card .mode-desc { color: var(--text-muted) !important; }

    /* ======== 专属微动效（不侵入 webview，不影响答题） ======== */
    
    /* PRO 主题：侧边栏底部呼吸灯 */
    ${(themeName === 'rose') ? `
      aside .p-3.border-t { animation: breathing-glow 3s infinite ease-in-out; }
    ` : ''}

    /* PRO 主题：Logo 极光流转 */
    ${(themeName === 'purple') ? `
      aside .border-b { position: relative; }
      aside .border-b::after {
        content: ''; position: absolute; bottom: 0; left: 0; right: 0; height: 2px;
        background: linear-gradient(90deg, transparent, var(--primary), transparent);
        background-size: 200% 100%;
        animation: flow-light 3s linear infinite;
      }
    ` : ''}
    
    /* KING 主题：侧边栏流光边框 */
    ${(themeName === 'autumn') ? `
      aside { position: relative; }
      aside::before {
        content: ''; position: absolute; top: 0; bottom: 0; left: 0; width: 3px;
        background: linear-gradient(180deg, transparent, var(--primary), transparent);
        background-size: 100% 200%;
        animation: flow-light 2s linear infinite;
      }
    ` : ''}

    /* KING 主题：Logo 动态渐变文字 */
    ${(themeName === 'sakura') ? `
      aside .text-lg.font-black {
        background: linear-gradient(90deg, #ec4899, #fda4af, #ec4899);
        background-size: 200% auto;
        -webkit-background-clip: text;
        -webkit-text-fill-color: transparent;
        animation: flow-light 4s linear infinite;
      }
    ` : ''}

    /* KING 主题：侧边栏选中项脉冲发光 */
    ${(isKingTheme) ? `
      .sidebar-item.active {
        animation: breathing-glow 2s infinite ease-in-out;
      }
    ` : ''}

    /* KING 主题（极客蓝）：轻微的代码纹理 */
    ${(themeName === 'geek') ? `
      aside {
        background-image: repeating-linear-gradient(0deg, transparent, transparent 2px, rgba(96,165,250,0.03) 2px, rgba(96,165,250,0.03) 4px);
      }
    ` : ''}

    /* KING 主题（烈焰红）：顶部燃烧线 */
    ${(themeName === 'flame') ? `
      #titlebar { position: relative; }
      #titlebar::after {
        content: ''; position: absolute; bottom: 0; left: 0; right: 0; height: 2px;
        background: linear-gradient(90deg, #7f1d1d, #dc2626, #f97316, #dc2626, #7f1d1d);
        background-size: 200% 100%;
        animation: flow-light 1.5s linear infinite;
      }
    ` : ''}
  `;
}

function loadTheme() {
  const userRank = getUserRank();
  document.querySelectorAll('.theme-card').forEach(card => {
    const themeKey = card.dataset.theme;
    const themeData = THEMES[themeKey];
    if (!themeData) return;
    const level = themeData.level;
    const canUse = (level === 'free') || (LEVEL_RANK[level] <= userRank);
    card.classList.toggle('locked', !canUse);
    card.classList.toggle('selected', themeKey === cache.currentTheme);
    const nameEl = card.querySelector('.theme-name');
    if (nameEl) {
      if (level === 'king' && !canUse) nameEl.textContent = '???';
      else nameEl.textContent = themeData.name;
    }
    let lockIcon = card.querySelector('.lock-icon');
    if (!canUse) {
      if (!lockIcon) {
        lockIcon = document.createElement('i');
        lockIcon.className = 'fas fa-lock lock-icon';
        card.appendChild(lockIcon);
      }
    } else if (lockIcon) lockIcon.remove();
  });

  const customBox = document.getElementById('custom-theme-box');
  if (customBox) customBox.classList.toggle('locked', userRank < 1);

  if (cache.currentTheme === 'custom') {
    const pEl = document.getElementById('custom-primary');
    const aEl = document.getElementById('custom-accent');
    if (pEl) pEl.value = cache.customPrimary || '#2993c7';
    if (aEl) aEl.value = cache.customAccent || '#f1c40f';
    const pT = document.getElementById('custom-primary-text');
    const aT = document.getElementById('custom-accent-text');
    if (pT) pT.textContent = cache.customPrimary || '#2993c7';
    if (aT) aT.textContent = cache.customAccent || '#f1c40f';
  }

  document.querySelectorAll('.theme-mode-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.themeMode === cache.themeMode);
  });
}

document.querySelectorAll('.theme-mode-btn').forEach(btn => {
  btn.onclick = async () => {
    const mode = btn.dataset.themeMode;
    cache.themeMode = mode;
    await window.api.setConfig('themeMode', mode);
    if (mode === 'light') { cache.currentTheme = 'default'; applyTheme('default'); }
    else if (mode === 'dark') { cache.currentTheme = 'night'; applyTheme('night'); }
    else if (mode === 'system') {
      const sys = await window.api.getSystemTheme();
      const isDark = typeof sys === 'object' ? sys.isDark : sys === 'dark';
      const theme = isDark ? 'night' : 'default';
      cache.currentTheme = theme;
      applyTheme(theme);
    }
    await window.api.setConfig('theme', cache.currentTheme);
    loadTheme();
    tryUnlockAchievement('theme_lover');
  };
});

if (window.api.onThemeSystemChanged) {
  window.api.onThemeSystemChanged(({ isDark }) => {
    if (cache.themeMode === 'system') {
      const theme = isDark ? 'night' : 'default';
      cache.currentTheme = theme;
      applyTheme(theme);
      window.api.setConfig('theme', theme);
      loadTheme();
    }
  });
}

document.querySelectorAll('.theme-card').forEach(card => {
  card.onclick = async () => {
    if (card.classList.contains('locked')) {
      const level = card.dataset.level;
      const levelReq = { theme: '主题档 ¥12.34', pro: '全套档 ¥54.32', king: '王者档 ¥98.76' };
      mbToast(`此主题需要「${levelReq[level] || '更高级别'}」解锁`, 'warn');
      return;
    }
    const theme = card.dataset.theme;
    cache.currentTheme = theme;
    await window.api.setConfig('theme', theme);
    document.querySelectorAll('.theme-card').forEach(c => c.classList.remove('selected'));
    card.classList.add('selected');
    applyTheme(theme, cache.customPrimary, cache.customAccent);
    tryUnlockAchievement('theme_lover');
  };
});

const customPrimaryInput = document.getElementById('custom-primary');
if (customPrimaryInput) customPrimaryInput.oninput = function() { const t = document.getElementById('custom-primary-text'); if (t) t.textContent = this.value; };
const customAccentInput = document.getElementById('custom-accent');
if (customAccentInput) customAccentInput.oninput = function() { const t = document.getElementById('custom-accent-text'); if (t) t.textContent = this.value; };

const applyCustomThemeBtn = document.getElementById('apply-custom-theme');
if (applyCustomThemeBtn) {
  applyCustomThemeBtn.onclick = async () => {
    if (getUserRank() < 1) { mbToast('需要激活 PRO', 'warn'); return; }
    const p = document.getElementById('custom-primary').value;
    const a = document.getElementById('custom-accent').value;
    cache.currentTheme = 'custom';
    cache.customPrimary = p;
    cache.customAccent = a;
    await window.api.setConfig('theme', 'custom');
    await window.api.setConfig('customPrimary', p);
    await window.api.setConfig('customAccent', a);
    applyTheme('custom', p, a);
    document.querySelectorAll('.theme-card').forEach(c => c.classList.remove('selected'));
    mbToast('自定义主题已应用 ✓', 'success');
    tryUnlockAchievement('theme_lover');
  };
}

// ============================================================
// 加载配置
// ============================================================
async function loadConfig() {
  const cfg = await window.api.getConfig();
  // 初始化设置草稿基线：后续所有设置页改动只写 settingsDraft，不即时落盘
  settingsSaved = snapshotSettings(cfg);
  settingsDraft = JSON.parse(JSON.stringify(settingsSaved));
  settingsDirty = false;
  cache.personas = cfg.personas || [];
  cache.currentPersonaId = cfg.currentPersonaId || 1;
  cache.isPremium = cfg.isPremium || false;
  cache.premiumLevel = cfg.premiumLevel || null;
  cache.currentTheme = cfg.theme || 'default';
  cache.themeMode = cfg.themeMode || 'light';
  cache.customPrimary = cfg.customPrimary;
  cache.customAccent = cfg.customAccent;
  cache.templates = cfg.answerTemplates || [];
  cache.lastGcBalance = cfg.lastGcBalance || 0;
  cache.lastGcRecordAt = cfg.lastGcRecordAt || 0;
  cache.aiMode = cfg.aiMode || 'builtin';
  cache.aiProvider = cfg.aiProvider || 'zhipu';
  cache.aiApiKey = cfg.aiApiKey || '';
  cache.aiModel = cfg.aiModel || 'glm-4-flash';
  cache.notifyMode = cfg.notifyMode || 'toast';
  cache.toolbarStyle = cfg.toolbarStyle || 'list';
  cache.autoOpenTabs = cfg.autoOpenTabs === true;
  // v1.0.16：启动时先读本地缓存的云端配置（开屏广告/自动打开站点兜底），再异步拉取最新
  try { cache.cloudConfig = cfg.cloudConfigCache || null; } catch (e) {}

  currentLang = cfg.language || 'zh-CN';

  const setChecked = (id, val) => { const el = document.getElementById(id); if (el) el.checked = val; };
  const setValue = (id, val) => { const el = document.getElementById(id); if (el) el.value = val; };

  setChecked('toggle-autolaunch', cfg.autoLaunch || false);
  setChecked('toggle-chat', cfg.autoOpenChat !== false);
  setChecked('toggle-survey', cfg.autoOpenSurvey !== false);
  setChecked('toggle-notify', cfg.notifyHighValue !== false);
  setChecked('toggle-lottery', cfg.removeLottery !== false);
  setChecked('toggle-gooreplacer', cfg.gooreplacerEnabled !== false);
  setChecked('toggle-autoupdate', cfg.autoCheckUpdate !== false);
  setChecked('toggle-autoupload', cfg.autoUploadAnswer !== false);
  setChecked('toggle-autoexchange', cfg.autoExchange === true);
  setChecked('toggle-autoclearcookies', cfg.autoClearCookies !== false);

  setValue('input-threshold', cfg.surveyThreshold || 500);
  setValue('input-gctarget', cfg.gcTarget || 0);
  setValue('echo-nickname', cfg.nickname || '');
  setValue('select-notify-mode', cfg.notifyMode || 'toast');
  setValue('select-toolbar-style', cfg.toolbarStyle || 'list');
  setChecked('toggle-auto-open-tabs', cfg.autoOpenTabs === true);

  renderPersonaSelect();
  loadPersonaToEditor(cache.currentPersonaId);
  applyTheme(cache.currentTheme, cache.customPrimary, cache.customAccent);
  loadTheme();

  try {
    const deviceId = await window.api.getDeviceId();
    const el = document.getElementById('device-id');
    if (el) el.textContent = deviceId;
  } catch (e) {}

  try {
    const version = await window.api.getAppVersion();
    const v1 = document.getElementById('app-version');
    const v2 = document.getElementById('current-version');
    const v3 = document.getElementById('about-version');
    if (v1) v1.textContent = version;
    if (v2) v2.textContent = version;
    if (v3) v3.textContent = version;
  } catch (e) {}

  updatePremiumUI(cache.isPremium, cache.premiumLevel);
  updateGcProgress(cache.lastGcBalance, cfg.gcTarget || 0);

  try {
    const obStatus = await window.api.getOnboardingStatus();
    if (!obStatus.done) setTimeout(() => startOnboarding(), 800);
    if (obStatus.hasPremium) tryUnlockAchievement('premium_buyer');
  } catch (e) {}

  tryUnlockAchievement('first_launch');
  await loadAiProviders();
  renderAiModeUI();
  applyLanguage();
  bindSettingsDraftWatchers();
  updateSettingsDirtyUI();
  refreshCloudConfigBar();
  await initBrowser();
  startProxyMonitor();
  // v1.0.16：启动时异步拉取最新云端配置（开屏广告/自动打开站点等），拿不到用本地缓存
  try {
    const res = await window.api.syncCloudConfig();
    if (res && res.config) cache.cloudConfig = res.config;
  } catch (e) {}
  maybeShowStartupAd();
}
loadConfig();

// ============================================================
// 开屏广告（v1.0.16）：非阻塞、可关闭、不阻挡输入与启动。
// 配置经 /api/config 的 ads 字段下发（后台可配开关/概率/文案/按钮/链接/频次），
// 本地默认关闭；未配置或未命中概率则静默跳过。
// ============================================================
function maybeShowStartupAd() {
  let ads = null;
  try { ads = cache.cloudConfig && cache.cloudConfig.ads; } catch (e) {}
  if (!ads || ads.enabled === false) return;
  try {
    // 频次限制：本地记录最近一次展示时间，间隔小于 minIntervalHours（默认 24h）则不重复
    const minHours = Number(ads.minIntervalHours) > 0 ? Number(ads.minIntervalHours) : 24;
    const last = Number(localStorage.getItem('mb-ad-last-shown') || 0);
    if (last && (Date.now() - last) < minHours * 3600 * 1000) return;
  } catch (e) {}
  const prob = Number(ads.probability);
  const p = Number.isFinite(prob) ? Math.min(1, Math.max(0, prob)) : 0.3;
  if (Math.random() > p) return;
  try {
    const dayKey = 'mb-ad-day-' + new Date().toISOString().slice(0, 10);
    const dailyLimit = Math.max(0, parseInt(ads.dailyLimit, 10) || 1);
    const shown = parseInt(localStorage.getItem(dayKey) || '0', 10) || 0;
    if (shown >= dailyLimit) return;
    localStorage.setItem(dayKey, String(shown + 1));
  } catch (e) {}
  try { localStorage.setItem('mb-ad-last-shown', String(Date.now())); } catch (e) {}
  showStartupAd(ads);
}

function showStartupAd(ads) {
  const title = ads.title || '支持 MoonBazaar Helper';
  const text = ads.text || '请支持软件开发，否则无法在免费、无广告的情况下持续更新维护';
  const btnText = ads.buttonText || '了解详情';
  const link = ads.link || 'https://ifdian.net/a/helper';
  const closable = ads.closable !== false;
  const old = document.getElementById('mb-startup-ad');
  if (old) old.remove();
  const card = document.createElement('div');
  card.id = 'mb-startup-ad';
  card.style.cssText = 'position:fixed;right:24px;bottom:120px;z-index:9400;max-width:340px;background:var(--surface,#fff);color:var(--text,#0f172a);border:1px solid var(--border,#e2e8f0);border-radius:14px;padding:16px 18px;box-shadow:0 16px 44px rgba(0,0,0,.28);font-size:13px;line-height:1.5;pointer-events:auto;';
  const close = document.createElement('button');
  close.innerHTML = '&times;';
  close.title = '关闭';
  close.style.cssText = 'position:absolute;top:6px;right:10px;border:none;background:none;font-size:18px;line-height:1;cursor:pointer;color:var(--textMuted,#64748b);';
  close.style.display = closable ? '' : 'none';
  close.onclick = () => card.remove();
  const head = document.createElement('div');
  head.style.cssText = 'font-weight:800;margin-bottom:6px;padding-right:20px;';
  head.textContent = title;
  const body = document.createElement('div');
  body.textContent = text;
  const actions = document.createElement('div');
  actions.style.cssText = 'display:flex;gap:8px;margin-top:12px;';
  const goBtn = document.createElement('button');
  goBtn.textContent = btnText;
  goBtn.style.cssText = 'background:var(--primary,#2993c7);color:#fff;border:none;border-radius:8px;padding:6px 14px;font-weight:700;cursor:pointer;font-size:12px;';
  goBtn.onclick = () => { try { window.api.openExternal(link); } catch (e) {} card.remove(); };
  const laterBtn = document.createElement('button');
  laterBtn.textContent = '暂不';
  laterBtn.style.cssText = 'background:transparent;color:var(--textMuted,#64748b);border:1px solid var(--border,#e2e8f0);border-radius:8px;padding:6px 12px;cursor:pointer;font-size:12px;';
  laterBtn.style.display = closable ? '' : 'none';
  laterBtn.onclick = () => card.remove();
  actions.appendChild(goBtn);
  actions.appendChild(laterBtn);
  card.appendChild(close);
  card.appendChild(head);
  card.appendChild(body);
  card.appendChild(actions);
  document.body.appendChild(card);
}

// ============================================================
// 人设
// ============================================================
function renderPersonaSelect() {
  const sel = document.getElementById('persona-select');
  if (!sel) return;
  sel.innerHTML = cache.personas.map(p => `<option value="${p.id}">${p.name}</option>`).join('');
  sel.value = cache.currentPersonaId;
}

function loadPersonaToEditor(id) {
  const p = cache.personas.find(x => x.id === id);
  if (!p) return;
  const nameEl = document.getElementById('persona-name');
  const contentEl = document.getElementById('persona-content');
  if (nameEl) nameEl.value = p.name;
  if (contentEl) contentEl.value = p.content;
}

const personaSel = document.getElementById('persona-select');
if (personaSel) {
  personaSel.onchange = function() {
    const newId = parseInt(this.value);
    cache.currentPersonaId = newId;
    loadPersonaToEditor(newId);
    setSettingDraft('currentPersonaId', newId);
  };
}

const savePersonaBtn = document.getElementById('save-persona');
if (savePersonaBtn) {
  savePersonaBtn.onclick = () => {
    const name = document.getElementById('persona-name').value.trim();
    const content = document.getElementById('persona-content').value.trim();
    if (!name) { mbToast('请填写人设名称', 'warn'); return; }
    const idx = cache.personas.findIndex(p => p.id === cache.currentPersonaId);
    if (idx >= 0) {
      cache.personas[idx].name = name;
      cache.personas[idx].content = content;
      setSettingDraft('personas', JSON.parse(JSON.stringify(cache.personas)));
      renderPersonaSelect();
      mbToast('人设已修改，点击「保存设置」后生效 ✓', 'success');
    }
  };
}

// ============================================================
// 保存设置
// ============================================================
const saveSettingsBtn = document.getElementById('save-settings');
if (saveSettingsBtn) {
  saveSettingsBtn.onclick = async () => {
    // 以表单当前所见为准收集草稿，一次性原子落盘（含语言/AI/主题/脚本/人设等全部设置项）
    collectSettingsForm();
    const ok = await window.api.setConfigBatch(settingsDraft);
    if (!ok) { mbToast('设置保存失败，请重试', 'error'); return; }
    settingsSaved = JSON.parse(JSON.stringify(settingsDraft));
    cache.toolbarStyle = settingsSaved.toolbarStyle || 'list';
    settingsDirty = false;
    updateSettingsDirtyUI();
    updateGcProgress(cache.lastGcBalance, settingsSaved.gcTarget || 0);
    // 保存后才真正应用语言：刷新 webview 让 Accept-Language / navigator 生效
    if (currentLang !== settingsSaved.language) {
      currentLang = settingsSaved.language;
      applyLanguage();
      document.querySelectorAll('mb-webview').forEach(wv => {
        try { wv.reload(); } catch (e) {}
      });
    }
    mbToast('设置已保存 ✓', 'success');
  };
}

const resetGcBtn = document.getElementById('reset-gc-btn');
if (resetGcBtn) {
  resetGcBtn.onclick = async () => {
    await window.api.resetGCNotify();
    mbToast('提醒状态已重置 ✓', 'success');
  };
}

// ============================================================
// 🛡️ 代理检测
// ============================================================
// v1.0.11：弹窗每个会话最多自动出现一次；提示以右上角徽标为主。
// 遮罩在 index.html 已设为 pointer-events:none，弹窗显示期间输入框仍可聚焦打字。
let hasShownProxyModal = false;

function updateProxyUI(data) {
  if (!data) return;
  const warningBar = document.getElementById('proxy-warning-bar');
  const modal = document.getElementById('proxy-modal');
  const ipInfoEl = document.getElementById('proxy-modal-ipinfo');

  if (data.hasProxy) {
    if (warningBar) warningBar.classList.remove('hidden');
    if (!hasShownProxyModal && modal) {
      modal.classList.remove('hidden');
      modal.classList.add('flex');
      hasShownProxyModal = true;
    }
    
    if (ipInfoEl) {
      if (data.ipInfo && data.ipInfo.ip) {
        ipInfoEl.innerHTML = `<div class="mt-4 pt-4 border-t border-slate-200 text-xs text-slate-500"><i class="fas fa-network-wired mr-1"></i>${t('proxyIpInfo')}: ${escapeHtml(data.ipInfo.ip)} (${escapeHtml(data.ipInfo.country)})</div>`;
        ipInfoEl.classList.remove('hidden');
      } else {
        ipInfoEl.classList.add('hidden');
      }
    }

  } else {
    if (warningBar) warningBar.classList.add('hidden');
    if (modal) {
      modal.classList.add('hidden');
      modal.classList.remove('flex');
    }
    // 仅出现一次：代理状态波动（检测间隔 3 分钟）不再重复弹窗，徽标仍随状态显隐。
  }
}

if (window.api.onProxyStatus) window.api.onProxyStatus((data) => updateProxyUI(data));
if (window.api.onProxyDetected) window.api.onProxyDetected((data) => updateProxyUI(data));

window.closeProxyModal = function() {
  const modal = document.getElementById('proxy-modal');
  if (modal) { modal.classList.add('hidden'); modal.classList.remove('flex'); }
};

window.showProxyModal = function() {
  const modal = document.getElementById('proxy-modal');
  if (modal) { modal.classList.remove('hidden'); modal.classList.add('flex'); }
};

document.addEventListener('click', (e) => {
  if (e.target.closest('#proxy-bar-close')) {
    e.stopPropagation();
    const bar = document.getElementById('proxy-warning-bar');
    if (bar) bar.classList.add('hidden');
  }
});

const checkProxyBtn = document.getElementById('check-proxy-btn');
if (checkProxyBtn) {
  checkProxyBtn.onclick = async () => {
    const status = document.getElementById('proxy-status');
    if (!status) return;
    status.textContent = t('proxyChecking');
    status.className = 'text-xs text-slate-500 mt-1';

    const res = await window.api.checkProxy();
    if (res.error) {
      status.textContent = t('proxyCheckFailed') + res.error;
      status.className = 'text-xs text-red-500 mt-1';
    } else if (res.hasProxy) {
      status.textContent = t('proxyDetected') + res.proxy;
      status.className = 'text-xs text-orange-500 mt-1';
      updateProxyUI(res);
    } else {
      status.textContent = t('proxyNoDetected');
      status.className = 'text-xs text-green-600 mt-1';
      updateProxyUI(res);
    }
  };
}

// ============================================================
// AI 配置
// ============================================================
async function loadAiProviders() {
  try {
    const res = await window.api.aiProviders();
    cache.aiProviders = res.providers || [];
  } catch (e) { cache.aiProviders = []; }
}

function renderAiProviderSelect() {
  const sel = document.getElementById('ai-custom-provider');
  if (!sel) return;
  sel.innerHTML = '';
  if (!cache.aiProviders.length) {
    sel.innerHTML = '<option value="">无可用提供商</option>';
    return;
  }
  cache.aiProviders.forEach(p => {
    const opt = document.createElement('option');
    opt.value = p.id;
    // noAuth：免 Key（不发 Authorization）；free：有免费额度，正常 Bearer 鉴权
    opt.textContent = p.name + (p.noAuth ? ' (免 Key)' : (p.free ? ' (有免费)' : ''));
    sel.appendChild(opt);
  });
  if (cache.aiProvider) sel.value = cache.aiProvider;
  renderAiModelSelect();
}

function renderAiModelSelect() {
  const provSel = document.getElementById('ai-custom-provider');
  const modelSel = document.getElementById('ai-custom-model');
  if (!provSel || !modelSel) return;
  const pid = provSel.value;
  const provider = cache.aiProviders.find(p => p.id === pid);
  modelSel.innerHTML = '';
  if (!provider) {
    modelSel.innerHTML = '<option value="">请先选择提供商</option>';
    return;
  }
  provider.models.forEach(m => {
    const opt = document.createElement('option');
    opt.value = m;
    opt.textContent = m;
    modelSel.appendChild(opt);
  });
  if (cache.aiModel && provider.models.includes(cache.aiModel)) modelSel.value = cache.aiModel;
  else modelSel.value = provider.defaultModel || provider.models[0] || '';
  // 固定 Key 接口（如 key=free 的免费接口）：自动填入配置 Key
  const keyEl = document.getElementById('ai-custom-key');
  if (keyEl && provider.apiKey && !keyEl.value.trim()) keyEl.value = provider.apiKey;
  updateKeyUrlHint();
}

function updateKeyUrlHint() {
  const provSel = document.getElementById('ai-custom-provider');
  const hintEl = document.getElementById('ai-custom-keyurl');
  const keyInput = document.getElementById('ai-custom-key');
  if (!provSel || !hintEl) return;
  const pid = provSel.value;
  const provider = cache.aiProviders.find(p => p.id === pid);
  if (provider && provider.noAuth) {
    hintEl.innerHTML = '<span class="text-green-600">该提供商免 Key（noAuth），请求不发送 Authorization 头</span>';
    if (keyInput) { keyInput.disabled = true; keyInput.placeholder = '免 Key 提供商无需填写 API Key'; }
  } else if (provider && provider.apiKey) {
    if (keyInput) {
      keyInput.disabled = false;
      keyInput.placeholder = '该接口固定使用 Key：' + provider.apiKey;
      if (!keyInput.value.trim()) keyInput.value = provider.apiKey;
    }
    hintEl.innerHTML = `<span class="text-green-600">该接口固定使用 Key：${escapeHtml(provider.apiKey)}（已自动填入，无需修改）</span>`;
  } else {
    if (keyInput) { keyInput.disabled = false; keyInput.placeholder = '粘贴你的 API Key'; }
    if (provider && provider.keyUrl) {
      hintEl.innerHTML = `获取 Key：<a href="${escapeHtml(provider.keyUrl)}" target="_blank" class="underline text-sky-500">${escapeHtml(provider.keyUrl)}</a>`;
    } else {
      hintEl.innerHTML = '';
    }
  }
}

function renderAiModeUI() {
  const builtinCard = document.getElementById('ai-mode-builtin');
  const customCard = document.getElementById('ai-mode-custom');
  const builtinSection = document.getElementById('ai-builtin-section');
  const customSection = document.getElementById('ai-custom-section');

  if (!builtinCard || !customCard) return;

  builtinCard.classList.toggle('active', cache.aiMode === 'builtin');
  customCard.classList.toggle('active', cache.aiMode === 'custom');

  if (builtinSection) builtinSection.classList.toggle('hidden', cache.aiMode !== 'builtin');
  if (customSection) customSection.classList.toggle('hidden', cache.aiMode !== 'custom');

  if (cache.aiMode === 'custom') {
    renderAiProviderSelect();
    const keyEl = document.getElementById('ai-custom-key');
    if (keyEl && !keyEl.value) keyEl.value = cache.aiApiKey || '';
    const provSel = document.getElementById('ai-custom-provider');
    if (provSel) provSel.value = cache.aiProvider || (cache.aiProviders[0]?.id || '');
    renderAiModelSelect();
  }
}

const aiModeBuiltinCard = document.getElementById('ai-mode-builtin');
if (aiModeBuiltinCard) {
  aiModeBuiltinCard.onclick = () => {
    cache.aiMode = 'builtin';
    setSettingDraft('aiMode', 'builtin');
    renderAiModeUI();
    loadAiUsage();
  };
}

const aiModeCustomCard = document.getElementById('ai-mode-custom');
if (aiModeCustomCard) {
  aiModeCustomCard.onclick = () => {
    cache.aiMode = 'custom';
    setSettingDraft('aiMode', 'custom');
    renderAiModeUI();
  };
}

const aiCustomProviderSel = document.getElementById('ai-custom-provider');
if (aiCustomProviderSel) {
  aiCustomProviderSel.onchange = () => {
    renderAiModelSelect();
    const info = cache.aiProviders.find(p => p.id === aiCustomProviderSel.value);
    const keyEl = document.getElementById('ai-custom-key');
    if (keyEl && info) {
      if (info.apiKey) keyEl.value = info.apiKey;
      else if (info.noAuth) keyEl.value = '';
    }
  };
}

const aiCustomTestBtn = document.getElementById('ai-custom-test');
if (aiCustomTestBtn) {
  aiCustomTestBtn.onclick = async () => {
    const provider = document.getElementById('ai-custom-provider').value;
    const model = document.getElementById('ai-custom-model').value;
    const apiKey = document.getElementById('ai-custom-key').value.trim();
    const providerInfo = cache.aiProviders.find(p => p.id === provider);
    const resultEl = document.getElementById('ai-custom-result');

    if (!provider) return (resultEl.innerHTML = '<span class="text-red-500">请选择提供商</span>');
    const effectiveKey = (providerInfo && providerInfo.apiKey) || apiKey;
    if (!effectiveKey && !(providerInfo && providerInfo.noAuth)) return (resultEl.innerHTML = '<span class="text-red-500">请输入 API Key</span>');

    resultEl.innerHTML = '<span class="text-slate-500">测试中...</span>';
    aiCustomTestBtn.disabled = true;

    try {
      const res = await window.api.testAiCustom({ provider, apiKey: effectiveKey, model });
      if (res.error) {
        resultEl.innerHTML = `<span class="text-red-500">❌ ${escapeHtml(res.error)}</span>`;
      } else {
        resultEl.innerHTML = `<span class="text-green-600">✅ 连接成功！回复：${escapeHtml((res.content || '').slice(0, 30))}</span>`;
      }
    } catch (e) {
      resultEl.innerHTML = `<span class="text-red-500">❌ ${escapeHtml(e.message)}</span>`;
    }
    aiCustomTestBtn.disabled = false;
  };
}

const aiCustomSaveBtn = document.getElementById('ai-custom-save');
if (aiCustomSaveBtn) {
  aiCustomSaveBtn.onclick = async () => {
    const provider = document.getElementById('ai-custom-provider').value;
    const model = document.getElementById('ai-custom-model').value;
    const apiKey = document.getElementById('ai-custom-key').value.trim();
    const providerInfo = cache.aiProviders.find(p => p.id === provider);
    const resultEl = document.getElementById('ai-custom-result');

    if (!provider) return (resultEl.innerHTML = '<span class="text-red-500">请选择提供商</span>');
    const savedKey = (providerInfo && (providerInfo.apiKey || (providerInfo.noAuth ? '' : apiKey))) || apiKey;
    if (!savedKey && !(providerInfo && providerInfo.noAuth)) return (resultEl.innerHTML = '<span class="text-red-500">请输入 API Key</span>');

    cache.aiProvider = provider;
    cache.aiModel = model;
    cache.aiApiKey = savedKey;
    cache.aiMode = 'custom';

    setSettingDraft('aiProvider', provider);
    setSettingDraft('aiModel', model);
    setSettingDraft('aiApiKey', savedKey);
    setSettingDraft('aiMode', 'custom');

    resultEl.innerHTML = '<span class="text-green-600">✅ 已修改，点击「保存设置」后启用自备 Key 模式</span>';
    tryUnlockAchievement('ai_custom');
  };
}

async function loadAiUsage() {
  const textEl = document.getElementById('ai-usage-text');
  if (!textEl) return;
  textEl.textContent = '加载中...';
  try {
    const res = await window.api.aiUsage();
    if (res.error) {
      // 额度读取失败：给出明确原因 + 手动刷新入口，不写死默认额度
      textEl.textContent = `加载失败：${res.error}（点击右侧刷新重试）`;
      return;
    }
    // 一律使用服务端返回的 used / limit / isPro 展示，客户端不硬编码每日额度
    const used = Number(res.used);
    const limit = Number(res.limit);
    const usedText = Number.isFinite(used) ? used : 0;
    const proTag = res.isPro ? '（PRO）' : '（免费）';
    if (Number.isFinite(limit) && limit > 0) {
      textEl.textContent = `已用 ${usedText} / ${limit} 次${proTag}`;
    } else {
      textEl.textContent = `已用 ${usedText} 次${proTag}（服务端未返回额度上限）`;
    }
    cache.aiUsage = { used: usedText, limit: limit || 0, isPro: !!res.isPro };
  } catch (e) {
    textEl.textContent = `加载失败：${e.message}（点击右侧刷新重试）`;
  }
}

const refreshAiUsageBtn = document.getElementById('refresh-ai-usage');
if (refreshAiUsageBtn) {
  refreshAiUsageBtn.onclick = () => loadAiUsage();
}
// ============================================================
// 卡密激活
// ============================================================
const activateBtn = document.getElementById('activate-btn');
if (activateBtn) {
  activateBtn.onclick = async () => {
    const code = document.getElementById('license-input').value.trim();
    const result = document.getElementById('activate-result');
    if (!code) { mbToast('请输入卡密', 'warn'); return; }

    result.innerHTML = '<span class="text-slate-500"><i class="fas fa-spinner fa-spin mr-1"></i>激活中...</span>';
    const res = await window.api.activateLicense(code);

    if (res.success) {
      result.innerHTML = `<span class="text-green-600">✅ ${res.message || '激活成功！'} · ${LEVEL_NAME[res.level] || res.level}</span>`;
      cache.isPremium = true;
      cache.premiumLevel = res.level;
      updatePremiumUI(true, res.level);
      loadTheme();
      tryUnlockAchievement('premium_buyer');
    } else {
      result.innerHTML = `<span class="text-red-500">❌ ${res.error || '激活失败'}</span>`;
    }
  };
}

function updatePremiumUI(isPremium, level) {
  const badge = document.getElementById('premium-badge');
  const statusText = document.getElementById('status-text');
  const statusIcon = document.getElementById('premium-status-icon');
  const statusLabel = document.getElementById('premium-status-text');
  const statusDesc = document.getElementById('premium-status-desc');
  const activateSection = document.getElementById('activate-section');

  const displayName = LEVEL_NAME[level] || 'PRO';
  const userRank = isPremium ? (LEVEL_RANK[level] || 0) : 0;

  ['echo-post-box', 'custom-theme-box', 'script-box'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.classList.toggle('locked', userRank < 1);
  });

  if (isPremium) {
    if (badge) badge.style.display = 'inline-block';
    if (statusText) {
      statusText.textContent = `已激活 (${displayName})`;
      statusText.className = 'text-yellow-600 font-bold';
    }
    if (statusIcon) {
      statusIcon.textContent = '👑';
      statusIcon.className = 'w-12 h-12 rounded-full bg-yellow-100 flex items-center justify-center text-2xl';
    }
    if (statusLabel) statusLabel.textContent = `已激活 · ${displayName}`;
    if (statusDesc) statusDesc.textContent = '感谢支持！';
    if (activateSection) activateSection.style.display = 'none';
  } else {
    if (badge) badge.style.display = 'none';
    if (statusText) {
      statusText.textContent = '未激活';
      statusText.className = '';
    }
    if (statusIcon) {
      statusIcon.textContent = '🔒';
      statusIcon.className = 'w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center text-2xl';
    }
    if (statusLabel) statusLabel.textContent = '未激活';
    if (statusDesc) statusDesc.textContent = '输入卡密解锁 PRO 功能';
    if (activateSection) activateSection.style.display = 'block';
  }
}

// ============================================================
// GC 进度条
// ============================================================
function updateGcProgress(balance, target) {
  const wrapper = document.getElementById('gc-progress-wrapper');
  const text = document.getElementById('gc-progress-text');
  const fill = document.getElementById('gc-progress-bar-fill');
  if (!wrapper || !text || !fill) return;

  if (!target || target <= 0) {
    wrapper.classList.remove('show');
    return;
  }
  wrapper.classList.add('show');
  const pct = Math.min(100, (balance / target) * 100);
  text.textContent = `${balance.toFixed(1)} / ${target}`;
  fill.style.width = pct + '%';
}

window.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'mb-gc-balance') {
    updateGcProgress(e.data.balance, e.data.target);
  }
});

// ============================================================
// 自定义脚本
// ============================================================
async function loadCustomScript() {
  try {
    const script = await window.api.getCustomScript();
    const el = document.getElementById('custom-script');
    if (el) el.value = script || '';
  } catch (e) {}
}

const saveScriptBtn = document.getElementById('save-script-btn');
if (saveScriptBtn) {
  saveScriptBtn.onclick = () => {
    if (getUserRank() < 1) { mbToast('需要激活 PRO', 'warn'); return; }
    const script = document.getElementById('custom-script').value;
    if (script.length > 20000) { mbToast('保存失败（脚本可能过长，上限 20KB）', 'error'); return; }
    setSettingDraft('customScript', script);
    mbToast('脚本已修改，点击「保存设置」后生效（刷新主页后应用）✓', 'success');
  };
}

// ============================================================
// 数据导出/导入
// ============================================================
const exportDataBtn = document.getElementById('export-data-btn');
if (exportDataBtn) {
  exportDataBtn.onclick = async () => {
    const resultEl = document.getElementById('data-result');
    const res = await window.api.exportData();
    if (res.canceled) return;
    if (res.success) {
      resultEl.innerHTML = `<span class="text-green-600">✅ 已导出到：${escapeHtml(res.path)}</span>`;
    } else {
      resultEl.innerHTML = `<span class="text-red-500">❌ ${escapeHtml(res.error || '导出失败')}</span>`;
    }
  };
}

const importDataBtn = document.getElementById('import-data-btn');
if (importDataBtn) {
  importDataBtn.onclick = async () => {
    const resultEl = document.getElementById('data-result');
    if (!(await mbConfirm('导入将覆盖当前配置（不含卡密激活状态），确定继续？', { title: '导入配置', okText: '继续导入', danger: true }))) return;
    const res = await window.api.importData();
    if (res.canceled) return;
    if (res.success) {
      resultEl.innerHTML = '<span class="text-green-600">✅ 导入成功，即将重启</span>';
      setTimeout(() => location.reload(), 1500);
    } else {
      resultEl.innerHTML = `<span class="text-red-500">❌ ${escapeHtml(res.error || '导入失败')}</span>`;
    }
  };
}

// ============================================================
// 云端同步
// ============================================================
// 云端配置状态条：非阻塞横幅。失败时展示分类原因（超时/DNS/网络/HTTP/解析）与手动「重试」入口
// v1.0.16 增加关闭按钮：关闭本次提示（本次会话不再显示）、「忽略本次」记住忽略（localStorage 持久化）
function cloudConfigIgnored() {
  try { return localStorage.getItem('mb-cloud-config-ignore') === '1'; } catch (e) { return false; }
}
function renderCloudConfigStatus(status) {
  const bar = document.getElementById('cloud-config-bar');
  const textEl = document.getElementById('cloud-config-text');
  const retryBtn = document.getElementById('cloud-config-retry');
  if (!bar || !textEl || !retryBtn) return;
  // 首次同步进行中：不显示横幅，避免启动时闪烁
  if (!status || status.pending) { bar.classList.add('hidden'); return; }
  if (status.ok && status.ready) {
    // 正常就绪：不显示横幅，不打扰用户
    bar.classList.add('hidden');
    return;
  }
  // 用户已选择「忽略本次」：本次会话内不再提示（重试仍可手动从设置触发）
  if (cloudConfigIgnored()) { bar.classList.add('hidden'); return; }
  bar.classList.remove('hidden');
  bar.classList.add('flex');
  const ts = status.at ? new Date(status.at).toLocaleTimeString() : '';
  if (status.ready && status.source === 'cache') {
    textEl.textContent = `${t('cloudConfigFallback')}（${status.message || '使用本地缓存'}）${ts ? ' · ' + ts : ''}`;
  } else if (status.ok) {
    textEl.textContent = `${t('cloudConfigFallback')}：服务端未返回签名密钥${ts ? ' · ' + ts : ''}`;
  } else {
    textEl.textContent = `${t('cloudConfigFallback')}：${status.message || '未知错误'}${ts ? ' · ' + ts : ''}`;
  }
  retryBtn.disabled = false;
  retryBtn.innerHTML = `<i class="fas fa-rotate-right mr-1"></i>${t('cloudConfigRetry')}`;
}

async function refreshCloudConfigBar() {
  try {
    const status = await window.api.getCloudConfigStatus();
    renderCloudConfigStatus(status);
  } catch (e) {}
}

if (window.api.onCloudConfigStatus) window.api.onCloudConfigStatus((status) => renderCloudConfigStatus(status))
if (window.api.onInAppNotification) {
  window.api.onInAppNotification((data) => {
    if (!data) return;
    mbToast(`${data.title || '提示'}${data.body ? '：' + data.body : ''}`, 'info', 4200);
  });
}
const cloudConfigRetryBtn = document.getElementById('cloud-config-retry');
if (cloudConfigRetryBtn) {
  cloudConfigRetryBtn.onclick = async () => {
    const textEl = document.getElementById('cloud-config-text');
    cloudConfigRetryBtn.disabled = true;
    cloudConfigRetryBtn.innerHTML = `<i class="fas fa-spinner fa-spin mr-1"></i>${t('cloudConfigRetrying')}`;
    if (textEl) textEl.textContent = '正在重新拉取云端配置...';
    try {
      const res = await window.api.retryCloudConfig();
      renderCloudConfigStatus(res.status);
      if (res.success) mbToast(t('cloudConfigReady'), 'success');
      else mbToast(`${t('cloudConfigFallback')}：${res.status?.message || '请稍后再试'}`, 'warn', 4200);
    } catch (e) {
      renderCloudConfigStatus({ ok: false, ready: false, message: e.message || '重试失败' });
    } finally {
      cloudConfigRetryBtn.disabled = false;
      cloudConfigRetryBtn.innerHTML = `<i class="fas fa-rotate-right mr-1"></i>${t('cloudConfigRetry')}`;
    }
  };
}

// v1.0.16：关闭本次提示（仅隐藏，下次状态变化仍可能提示）
const cloudConfigCloseBtn = document.getElementById('cloud-config-close');
if (cloudConfigCloseBtn) {
  cloudConfigCloseBtn.onclick = () => {
    const bar = document.getElementById('cloud-config-bar');
    if (bar) { bar.classList.add('hidden'); bar.classList.remove('flex'); }
    mbToast('已关闭云端配置提示（可到「设置 → 云端同步」手动重试）', 'info', 2600);
  };
}
// v1.0.16：「忽略本次」记住忽略（localStorage 持久化，本次会话内不再提示）
const cloudConfigIgnoreBtn = document.getElementById('cloud-config-ignore');
if (cloudConfigIgnoreBtn) {
  cloudConfigIgnoreBtn.onclick = () => {
    try { localStorage.setItem('mb-cloud-config-ignore', '1'); } catch (e) {}
    const bar = document.getElementById('cloud-config-bar');
    if (bar) { bar.classList.add('hidden'); bar.classList.remove('flex'); }
    mbToast('已忽略云端配置未就绪提示，本次会话不再提醒', 'info', 2600);
  };
}

const syncCloudBtn = document.getElementById('sync-cloud-btn');
if (syncCloudBtn) {
  syncCloudBtn.onclick = async () => {
    const resultEl = document.getElementById('sync-cloud-result');
    resultEl.innerHTML = '<span class="text-slate-500">同步中...</span>';
    const res = await window.api.syncCloudConfig();
    if (res.config && res.config.sponsorList) SPONSORS = res.config.sponsorList;
    if (res.config) cache.cloudConfig = res.config;
    renderCloudConfigStatus(res.status);
    if (res.success) {
      resultEl.innerHTML = `<span class="text-green-600">✅ 同步完成${res.status && res.status.source === 'cache' ? '（使用本地缓存）' : ''}</span>`;
    } else {
      const msg = res.status?.message || '请检查网络';
      resultEl.innerHTML = `<span class="text-red-500">❌ 同步失败：${escapeHtml(msg)}</span>`;
    }
  };
}

window.api.onCloudAnnouncement((data) => {
  const bar = document.getElementById('cloud-announcement');
  const text = document.getElementById('cloud-announcement-text');
  if (!bar || !text || !data) return;
  if (data.enabled === false || !data.text) {
    bar.classList.add('hidden');
    return;
  }
  text.textContent = data.text;
  bar.classList.remove('hidden');
});

window.api.onCloudSponsors((list) => {
  if (Array.isArray(list)) {
    SPONSORS = list;
    renderSponsors();
  }
});

const cloudAnnouncementClose = document.getElementById('cloud-announcement-close');
if (cloudAnnouncementClose) {
  cloudAnnouncementClose.onclick = () => {
    document.getElementById('cloud-announcement').classList.add('hidden');
  };
}

// ============================================================
// 答案模板
// ============================================================
async function loadTemplates() {
  cache.templates = await window.api.getTemplates() || [];
  renderTemplates();
}

function templateDisplayName(t) {
  const title = String((t && (t.title ?? t.name)) || '').trim();
  if (title && title !== '未知') return title;
  const content = String((t && (t.content ?? t.text ?? t.body)) || '');
  const firstLine = (content.split(/\r?\n/)[0] || '').trim().slice(0, 30);
  return firstLine || '未命名模板';
}

function renderTemplates() {
  const list = document.getElementById('template-list');
  if (!list) return;
  if (!cache.templates.length) {
    list.innerHTML = emptyHtml('fa-layer-group', '还没有模板，点右上角"新增"添加');
    return;
  }
  list.innerHTML = cache.templates.map((t, i) => `
    <div class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
      <div class="flex justify-between items-start mb-2">
        <div class="font-bold text-sm text-slate-700">${escapeHtml(templateDisplayName(t))}</div>
        <div class="flex gap-2">
          <button class="template-edit text-xs text-slate-400 hover:text-sky-500" data-idx="${i}"><i class="fas fa-pen"></i></button>
          <button class="template-del text-xs text-slate-400 hover:text-red-500" data-idx="${i}"><i class="fas fa-trash"></i></button>
        </div>
      </div>
      <div class="text-sm text-slate-600 whitespace-pre-wrap">${escapeHtml(t.content || '')}</div>
    </div>
  `).join('');

  list.querySelectorAll('.template-edit').forEach(btn => {
    btn.onclick = () => editTemplate(parseInt(btn.dataset.idx));
  });
  list.querySelectorAll('.template-del').forEach(btn => {
    btn.onclick = async () => {
      const i = parseInt(btn.dataset.idx);
      if (!(await mbConfirm('确定删除该模板？', { title: '删除模板', okText: '删除', danger: true }))) return;
      cache.templates.splice(i, 1);
      await window.api.setTemplates(cache.templates);
      renderTemplates();
    };
  });
}

async function editTemplate(idx) {
  const isNew = idx === -1;
  const t = isNew ? { title: '', content: '' } : cache.templates[idx];

  const title = await mbPrompt('模板标题', t.title || '', '例如：年龄段');
  if (title === null) return;

  // 模板内容启用多行输入（Ctrl+Enter 提交），保留换行
  const content = await mbPrompt('模板内容', t.content || '', '例如：25-30岁\n可多行填写（Ctrl+Enter 确定）', true);
  if (content === null) return;

  if (isNew) cache.templates.push({ title, content });
  else cache.templates[idx] = { title, content };

  await window.api.setTemplates(cache.templates);
  renderTemplates();
}

const templateAddBtn = document.getElementById('template-add-btn');
if (templateAddBtn) {
  templateAddBtn.onclick = () => editTemplate(-1);
}

// ============================================================
// 回声洞
// ============================================================
async function loadEcho() {
  const box = document.getElementById('echo-list');
  if (!box) return;
  box.innerHTML = loadingHtml('加载中...');

  const res = await window.api.echoList();
  if (res.error) {
    box.innerHTML = `<div class="mb-empty" style="color:#ef4444;"><i class="fas fa-circle-exclamation"></i><div>${escapeHtml(res.error)}</div></div>`;
    return;
  }
  const list = res.messages || [];
  if (list.length === 0) {
    box.innerHTML = emptyHtml('fa-comment-dots', '还没有留言，快来抢沙发～');
    return;
  }
  box.innerHTML = list.map(m => `
    <div class="bg-white p-5 rounded-xl shadow-sm border border-slate-200">
      <div class="flex items-center justify-between mb-3">
        <div class="flex items-center gap-2">
          <div class="w-8 h-8 rounded-full flex items-center justify-center text-white font-bold text-xs" style="background:var(--primary);">${escapeHtml((m.nickname || '匿').slice(0, 1))}</div>
          <span class="font-bold text-sm text-slate-700">${escapeHtml(m.nickname || '匿名用户')}</span>
        </div>
        <span class="text-xs text-slate-400">${formatTime(m.created_at)}</span>
      </div>
      <p class="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">${escapeHtml(m.content)}</p>
      <div class="mt-3 flex justify-end gap-3">
        <button class="echo-like-btn text-xs text-slate-400 hover:text-sky-500" data-id="${m.id}">
          <i class="fas fa-thumbs-up"></i> <span>${m.likes || 0}</span>
        </button>
        <button class="echo-report-btn text-xs text-slate-400 hover:text-red-500" data-id="${m.id}">
          <i class="fas fa-flag"></i>
        </button>
      </div>
    </div>
  `).join('');

  box.querySelectorAll('.echo-like-btn').forEach(btn => {
    btn.onclick = async () => {
      const r = await window.api.echoLike(btn.dataset.id);
      if (r.success) {
        const span = btn.querySelector('span');
        span.textContent = parseInt(span.textContent) + 1;
        btn.classList.add('text-sky-500');
      }
    };
  });
  box.querySelectorAll('.echo-report-btn').forEach(btn => {
    btn.onclick = () => openReport('echo', btn.dataset.id);
  });
}

const echoContentEl = document.getElementById('echo-content');
if (echoContentEl) {
  echoContentEl.addEventListener('input', function() {
    document.getElementById('echo-count').textContent = `${this.value.length} / 500`;
  });
}

const echoSubmitBtn = document.getElementById('echo-submit');
if (echoSubmitBtn) {
  echoSubmitBtn.onclick = async () => {
    if (getUserRank() < 1) { mbToast('需要激活 PRO 才能留言', 'warn'); return; }
    const content = document.getElementById('echo-content').value.trim();
    const nickname = document.getElementById('echo-nickname').value.trim();
    if (!content) { mbToast('请输入内容', 'warn'); return; }

    const res = await window.api.echoPost({ content, nickname });
    if (res.success) {
      document.getElementById('echo-content').value = '';
      document.getElementById('echo-count').textContent = '0 / 500';
      await window.api.setConfig('nickname', nickname);
      loadEcho();
      tryUnlockAchievement('first_echo');
    } else {
      mbToast('发布失败：' + (res.error || '未知错误'), 'error');
    }
  };
}

// ============================================================
// 被踢记录
// ============================================================
const kickLookupBtn = document.getElementById('kick-lookup-btn');
if (kickLookupBtn) {
  kickLookupBtn.onclick = async () => {
    const code = document.getElementById('kick-lookup-code').value.trim();
    if (!code) { mbToast('请输入问卷编号', 'warn'); return; }

    const box = document.getElementById('kick-results');
    const statsBox = document.getElementById('kick-stats-box');
    box.innerHTML = loadingHtml('查询中...');
    if (statsBox) statsBox.classList.add('hidden');

    const [res, stats] = await Promise.all([
      window.api.lookupKickouts(code),
      window.api.kickoutStats(code),
    ]);

    if (statsBox && stats && !stats.error && stats.total > 0) {
      const riskMap = {
        high: { text: '高危', color: '#ef4444', icon: 'fa-skull-crossbones' },
        medium: { text: '中等', color: '#f97316', icon: 'fa-exclamation-triangle' },
        low: { text: '低危', color: '#22c55e', icon: 'fa-shield-halved' },
      };
      const risk = riskMap[stats.riskLevel] || { text: '未知', color: '#94a3b8', icon: 'fa-circle-info' };
      const top = (stats.positions || []).slice(0, 5).map(p =>
        `<div class="flex justify-between text-xs py-1"><span class="text-slate-600">${escapeHtml(p.position)}</span><span class="font-bold text-red-500">${p.n} 人</span></div>`
      ).join('');

      statsBox.innerHTML = `
        <div class="bg-white p-5 rounded-xl border-2 shadow-sm" style="border-color:${risk.color};">
          <div class="flex items-center gap-3 mb-3">
            <i class="fas ${risk.icon} text-2xl" style="color:${risk.color};"></i>
            <div>
              <div class="font-black text-base" style="color:${risk.color};">风险等级：${risk.text}</div>
              <div class="text-xs text-slate-500">共 ${stats.total} 人次被踢记录</div>
            </div>
          </div>
          <div class="border-t border-slate-100 pt-2">
            <div class="text-xs font-bold text-slate-500 mb-1">高频被踢位置：</div>
            ${top || '<div class="text-xs text-slate-400">暂无数据</div>'}
          </div>
        </div>
      `;
      statsBox.classList.remove('hidden');
    }

    if (res.error) {
      box.innerHTML = `<div class="mb-empty" style="color:#ef4444;"><i class="fas fa-circle-exclamation"></i><div>${escapeHtml(res.error)}</div></div>`;
      return;
    }
    const list = res.kickouts || [];
    if (list.length === 0) {
      box.innerHTML = `<div class="bg-white rounded-xl border border-slate-200">${emptyHtml('fa-inbox', '暂时没有人分享过')}</div>`;
      return;
    }
    box.innerHTML = list.map(k => `
      <div class="bg-red-50 p-4 rounded-lg border border-red-200 flex justify-between items-start">
        <div class="flex-1">
          <div class="flex items-center gap-2 mb-1">
            <i class="fas fa-map-marker-alt text-red-500"></i>
            <span class="font-bold text-sm text-red-700">${escapeHtml(k.position)}</span>
          </div>
          ${k.notes ? `<p class="text-xs text-slate-600 mt-1">${escapeHtml(k.notes)}</p>` : ''}
          <div class="text-xs text-slate-400 mt-2">${formatTime(k.created_at)}</div>
        </div>
        <div class="flex flex-col gap-1 ml-3">
          <button class="upvote-btn text-xs text-slate-400 hover:text-sky-500" data-id="${k.id}" data-type="kickout">
            <i class="fas fa-thumbs-up"></i> <span>${k.upvotes || 0}</span>
          </button>
          <button class="report-btn text-xs text-slate-400 hover:text-red-500" data-id="${k.id}" data-type="kickout">
            <i class="fas fa-flag"></i>
          </button>
        </div>
      </div>
    `).join('');
    bindActions(box);
  };
}

// ============================================================
// 问卷记录
// ============================================================
const surveyLookupBtn = document.getElementById('survey-lookup-btn');
if (surveyLookupBtn) {
  surveyLookupBtn.onclick = async () => {
    const code = document.getElementById('survey-lookup-code').value.trim();
    if (!code) { mbToast('请输入问卷编号', 'warn'); return; }

    const box = document.getElementById('survey-results');
    box.innerHTML = loadingHtml('查询中...');

    const res = await window.api.lookupSurveys(code);
    if (res.error) {
      box.innerHTML = `<div class="mb-empty" style="color:#ef4444;"><i class="fas fa-circle-exclamation"></i><div>${escapeHtml(res.error)}</div></div>`;
      return;
    }
    const list = res.records || [];
    if (list.length === 0) {
      box.innerHTML = `<div class="bg-white rounded-xl border border-slate-200">${emptyHtml('fa-book-open', '暂时没有人分享过')}</div>`;
      return;
    }
    box.innerHTML = list.map((r, i) => {
      let answers = {};
      try { answers = JSON.parse(r.answers); } catch {}
      return `
        <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <div class="flex justify-between items-center mb-3">
            <span class="text-xs font-bold text-slate-500">记录 #${i + 1}</span>
            <div class="flex gap-2">
              <button class="upvote-btn text-xs text-slate-400 hover:text-sky-500" data-id="${r.id}" data-type="survey">
                <i class="fas fa-thumbs-up"></i> <span>${r.upvotes || 0}</span>
              </button>
              <button class="report-btn text-xs text-slate-400 hover:text-red-500" data-id="${r.id}" data-type="survey">
                <i class="fas fa-flag"></i>
              </button>
            </div>
          </div>
          <div class="text-sm space-y-1">
            ${Object.entries(answers).map(([q, a]) => `<div><strong>${escapeHtml(String(q))}：</strong>${escapeHtml(String(a))}</div>`).join('') || '<em class="text-slate-400">无可用答案</em>'}
          </div>
          <div class="text-xs text-slate-400 mt-3">${formatTime(r.created_at)}</div>
        </div>
      `;
    }).join('');
    bindActions(box);
  };
}

function bindActions(container) {
  container.querySelectorAll('.upvote-btn').forEach(btn => {
    btn.onclick = async () => {
      const res = await window.api.upvote({ type: btn.dataset.type, id: btn.dataset.id });
      if (res.success) {
        const span = btn.querySelector('span');
        span.textContent = parseInt(span.textContent) + 1;
        btn.classList.add('text-sky-500');
      }
    };
  });
  container.querySelectorAll('.report-btn').forEach(btn => {
    btn.onclick = () => openReport(btn.dataset.type, btn.dataset.id);
  });
}

async function openReport(type, id) {
  const reason = await mbPrompt('请输入举报原因', '', '简短描述问题');
  if (!reason) return;
  window.api.report({ targetType: type, targetId: parseInt(id), reason }).then(res => {
    if (res.success) mbToast('✅ 举报已提交，感谢反馈', 'success');
    else mbToast('❌ ' + (res.error || '举报失败'), 'error');
  });
}

// ============================================================
// 历史记录
// ============================================================
async function loadHistory() {
  const list = document.getElementById('history-list');
  if (!list) return;
  const history = await window.api.historyList();
  if (!history || history.length === 0) {
    list.innerHTML = emptyHtml('fa-clock-rotate-left', '暂无历史记录');
    return;
  }
  const icons = {
    page: 'fa-globe text-sky-500',
    ai: 'fa-robot text-sky-500',
    activate: 'fa-key text-yellow-500',
    upgrade: 'fa-arrow-up text-green-500',
    kickout: 'fa-skull-crossbones text-red-500',
    survey: 'fa-bookmark text-blue-500',
    echo: 'fa-comment-dots text-purple-500',
    report: 'fa-flag text-red-500',
    gc: 'fa-bullseye text-green-500',
    email: 'fa-envelope text-blue-500',
    script: 'fa-code text-purple-500',
    attention: 'fa-eye text-orange-500',
    feedback: 'fa-comment-medical text-cyan-500',
    achievement: 'fa-trophy text-yellow-500',
  };
  list.innerHTML = history.map(h => {
    const isPage = h.type === 'page' && /^https?:\/\//i.test(h.detail || '');
    const reopenBtn = isPage
      ? `<button class="reopen-page-btn text-xs text-sky-600 hover:underline font-bold ml-2" data-url="${escapeHtml(h.detail)}"><i class="fas fa-arrow-up-right-from-square mr-1"></i>${escapeHtml(t('historyReopen'))}</button>`
      : '';
    return `
    <div class="bg-white p-4 rounded-lg border border-slate-200 flex items-start gap-3">
      <i class="fas ${icons[h.type] || 'fa-circle text-slate-400'} mt-1"></i>
      <div class="flex-1">
        <div class="font-bold text-sm text-slate-700">${escapeHtml(h.title)}</div>
        ${h.detail ? `<div class="text-xs text-slate-500 mt-1 break-all">${escapeHtml(h.detail)}</div>` : ''}
        <div class="text-xs text-slate-400 mt-1">${formatTime(h.time)} ${reopenBtn}</div>
      </div>
    </div>`;
  }).join('');
  list.querySelectorAll('.reopen-page-btn').forEach(btn => {
    btn.onclick = () => {
      const url = btn.dataset.url;
      if (url) {
        createTab(url);
        const homeBtn = document.querySelector('.sidebar-item[data-page="home"]');
        if (homeBtn) homeBtn.click();
      }
    };
  });
}

const historyClearBtn = document.getElementById('history-clear-btn');
if (historyClearBtn) {
  historyClearBtn.onclick = async () => {
    if (!(await mbConfirm('确定清空所有历史记录吗？', { title: '清空历史记录', okText: '清空', danger: true }))) return;
    await window.api.historyClear();
    loadHistory();
  };
}

// ============================================================
// 邮件助手
// ============================================================
const EMAIL_PROMPTS = {
  multiple_accounts: '用户被判定为多账号违规。请写一封礼貌的申诉邮件，说明自己只使用了一个账号，可能因为共用网络或设备导致误判，请求人工复核。',
  vpn_detected: '用户被检测到使用 VPN。请写一封申诉邮件，说明自己使用 VPN 是为了工作/学习需要，并非恶意规避地区限制，请求解封。',
  task_reversal: '用户因任务撤销导致余额为负。请写一封邮件，说明任务撤销并非自己责任，请求恢复余额或取消负数。',
  withdraw_rejected: '用户的提现请求被拒绝。请写一封邮件，礼貌询问拒绝原因，并请求重新审核。',
  account_banned: '用户账号被永久封禁。请写一封诚恳的申诉邮件，说明自己一直遵守规则，请求复核并解封。',
  custom: '用户遇到了账号问题，请写一封通用申诉邮件。',
};

const emailGenerateBtn = document.getElementById('email-generate');
if (emailGenerateBtn) {
  emailGenerateBtn.onclick = async () => {
    const reason = document.getElementById('email-reason').value;
    const account = document.getElementById('email-account').value.trim() || '（未填写）';
    const extra = document.getElementById('email-extra').value.trim();
    const btn = emailGenerateBtn;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin mr-2"></i>生成中...';
    btn.disabled = true;

    try {
      const prompt = `${EMAIL_PROMPTS[reason]}\n\n用户账号：${account}\n${extra ? '补充说明：' + extra : ''}\n\n要求：\n1. 邮件标题单独一行，以「主题：」开头\n2. 正文用中文，语气诚恳、礼貌、简洁\n3. 不要过于卑微或情绪化\n4. 结尾署名用户账号\n5. 收件邮箱是 admin@moonbazaar.de5.net`;
      const result = await window.api.askAI({ systemPrompt: '你是一位擅长写申诉邮件的助手，语气礼貌专业，逻辑清晰。', prompt });
      if (result.error) mbToast('生成失败：' + result.error, 'error');
      else document.getElementById('email-output').value = result.content;
    } catch (e) {
      mbToast('生成失败：' + e.message, 'error');
    }
    btn.innerHTML = '<i class="fas fa-magic mr-2"></i>AI 生成邮件';
    btn.disabled = false;
  };
}

const emailCopyBtn = document.getElementById('email-copy');
if (emailCopyBtn) {
  emailCopyBtn.onclick = () => {
    const text = document.getElementById('email-output').value;
    if (!text) { mbToast('请先生成邮件', 'warn'); return; }
    navigator.clipboard.writeText(text);
    const btn = emailCopyBtn;
    btn.innerHTML = '<i class="fas fa-check mr-1"></i>已复制';
    setTimeout(() => btn.innerHTML = '<i class="fas fa-copy mr-1"></i>复制', 2000);
  };
}

const emailSendBtn = document.getElementById('email-send');
if (emailSendBtn) {
  emailSendBtn.onclick = () => {
    const text = document.getElementById('email-output').value;
    if (!text) { mbToast('请先生成邮件', 'warn'); return; }
    const subjectMatch = text.match(/主题[:：]\s*(.+)/);
    const subject = subjectMatch ? subjectMatch[1].trim() : '账号申诉';
    const body = text.replace(/主题[:：].+\n?/, '').trim();
    window.api.openMailto({ to: 'admin@moonbazaar.de5.net', subject, body });
  };
}

// ============================================================
// 标准邮箱接入（IMAP / POP3 / Exchange，v1.0.16）
// 凭据经主进程 safeStorage 加密存本机；这里只回显配置状态，绝不回显明文。
// ============================================================
let mailAccountList = [];
let mailEditingId = null;

function mailEl(tag, cls, text) { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = String(text); return n; }

async function renderMailAccounts() {
  const box = document.getElementById('mail-account-list');
  if (!box) return;
  try { mailAccountList = await window.api.mailListAccounts(); } catch (e) { mailAccountList = []; }
  if (!Array.isArray(mailAccountList) || mailAccountList.length === 0) {
    box.innerHTML = '<div class="text-xs text-slate-400">尚未配置邮箱，点右上角「添加邮箱」接入 IMAP/POP3/Exchange</div>';
    return;
  }
  box.innerHTML = '';
  mailAccountList.forEach(a => {
    const row = mailEl('div', 'flex items-center justify-between py-2 border-b border-slate-100 last:border-0');
    const info = mailEl('div', 'flex items-center gap-3 text-sm');
    const typeBadge = { imap: 'IMAP', pop3: 'POP3', exchange: 'Exchange' }[a.type] || a.type;
    info.appendChild(mailEl('span', 'font-bold', a.label));
    info.appendChild(mailEl('span', 'text-xs px-2 py-0.5 rounded bg-sky-100 text-sky-700 font-bold', typeBadge));
    info.appendChild(mailEl('span', 'text-xs text-slate-400', `${a.username}${a.host ? ' · ' + a.host : ''}`));
    info.appendChild(mailEl('span', 'text-xs ' + (a.hasCredential ? 'text-green-600' : 'text-red-400'), a.hasCredential ? '● 已配置凭据' : '○ 未配置凭据'));
    row.appendChild(info);
    const actions = mailEl('div', 'flex items-center gap-2');
    const fetchBtn = mailEl('button', 'text-xs text-white bg-sky-500 hover:bg-sky-600 font-bold px-3 py-1 rounded', '拉取');
    fetchBtn.onclick = () => fetchMailInbox(a.id, a.label);
    const editBtn = mailEl('button', 'text-xs text-slate-600 bg-slate-100 hover:bg-slate-200 font-bold px-3 py-1 rounded', '编辑');
    editBtn.onclick = () => openMailForm(a);
    const delBtn = mailEl('button', 'text-xs text-red-500 hover:text-red-700 font-bold px-2 py-1', '删除');
    delBtn.onclick = async () => {
      if (!(await mbConfirm(`确定删除邮箱「${a.label}」吗？本地凭据将一并清除。`, { title: '删除邮箱', okText: '删除', danger: true }))) return;
      await window.api.mailDeleteAccount(a.id);
      renderMailAccounts();
    };
    actions.appendChild(fetchBtn); actions.appendChild(editBtn); actions.appendChild(delBtn);
    row.appendChild(actions);
    box.appendChild(row);
  });
}

function openMailForm(a) {
  const form = document.getElementById('mail-account-form');
  if (!form) return;
  form.classList.remove('hidden');
  mailEditingId = a ? a.id : null;
  document.getElementById('mail-cfg-label').value = a ? a.label : '';
  document.getElementById('mail-cfg-type').value = a ? a.type : 'imap';
  document.getElementById('mail-cfg-host').value = a ? a.host : '';
  document.getElementById('mail-cfg-port').value = a ? a.port : '';
  document.getElementById('mail-cfg-user').value = a ? a.username : '';
  document.getElementById('mail-cfg-pass').value = '';
  document.getElementById('mail-cfg-tls').checked = a ? a.tls !== false : true;
  document.getElementById('mail-cfg-result').textContent = a ? '编辑账户（留空密码则保留原凭据）' : '';
  toggleExchangeExtra();
}

function toggleExchangeExtra() {
  const type = document.getElementById('mail-cfg-type').value;
  document.getElementById('mail-cfg-exchange-extra').classList.toggle('hidden', type !== 'exchange');
  if (type === 'exchange') document.getElementById('mail-cfg-pass').placeholder = 'Graph Token（或留空用下方字段）';
  else document.getElementById('mail-cfg-pass').placeholder = '授权码';
}

function collectMailForm() {
  return {
    id: mailEditingId,
    label: document.getElementById('mail-cfg-label').value.trim(),
    type: document.getElementById('mail-cfg-type').value,
    host: document.getElementById('mail-cfg-host').value.trim(),
    port: Number(document.getElementById('mail-cfg-port').value) || 0,
    username: document.getElementById('mail-cfg-user').value.trim(),
    password: document.getElementById('mail-cfg-pass').value,
    tls: document.getElementById('mail-cfg-tls').checked,
    graphToken: document.getElementById('mail-cfg-graph-token').value.trim(),
  };
}

async function fetchMailInbox(id, label) {
  const listBox = document.getElementById('mail-inbox-list');
  const inboxBox = document.getElementById('mail-inbox-box');
  if (!listBox) return;
  listBox.innerHTML = '<div class="text-slate-400 text-xs">拉取中...</div>';
  inboxBox.classList.remove('hidden');
  try {
    const res = await window.api.mailFetchInbox(id, { limit: 20 });
    if (!res || res.error) { listBox.innerHTML = `<div class="text-red-500 text-xs">${res?.error || '拉取失败'}</div>`; return; }
    const msgs = res.messages || [];
    if (msgs.length === 0) { listBox.innerHTML = '<div class="text-slate-400 text-xs">收件箱为空</div>'; return; }
    listBox.innerHTML = '';
    msgs.forEach(m => {
      const card = mailEl('div', 'border border-slate-100 rounded-lg p-3');
      const head = mailEl('div', 'flex items-center justify-between mb-1');
      head.appendChild(mailEl('span', 'font-bold text-slate-800', m.subject || '(无主题)'));
      head.appendChild(mailEl('span', 'text-xs text-slate-400', m.date ? String(m.date).slice(0, 19).replace('T', ' ') : ''));
      card.appendChild(head);
      card.appendChild(mailEl('div', 'text-xs text-slate-500 mb-1', '发件人：' + (m.from || '-')));
      card.appendChild(mailEl('div', 'text-xs text-slate-600 whitespace-pre-wrap', (m.text || m.body || '').slice(0, 800)));
      listBox.appendChild(card);
    });
  } catch (e) {
    listBox.innerHTML = `<div class="text-red-500 text-xs">拉取失败：${e.message}</div>`;
  }
}

const mailAddBtn = document.getElementById('mail-account-add');
if (mailAddBtn) mailAddBtn.onclick = () => openMailForm(null);

const mailCancelBtn = document.getElementById('mail-cfg-cancel');
if (mailCancelBtn) mailCancelBtn.onclick = () => { document.getElementById('mail-account-form').classList.add('hidden'); mailEditingId = null; };

const mailTypeSel = document.getElementById('mail-cfg-type');
if (mailTypeSel) mailTypeSel.onchange = toggleExchangeExtra;

const mailSaveBtn = document.getElementById('mail-cfg-save');
if (mailSaveBtn) {
  mailSaveBtn.onclick = async () => {
    const payload = collectMailForm();
    if (!payload.label) { mbToast('请填写账户名称', 'warn'); return; }
    if (!payload.username && payload.type !== 'exchange') { mbToast('请填写账号', 'warn'); return; }
    const res = await window.api.mailSaveAccount(payload);
    if (res && res.error) { mbToast(res.error, 'error'); return; }
    mbToast('邮箱已保存（凭据已本机加密）', 'success');
    document.getElementById('mail-account-form').classList.add('hidden');
    mailEditingId = null;
    renderMailAccounts();
  };
}

const mailTestBtn = document.getElementById('mail-cfg-test');
if (mailTestBtn) {
  mailTestBtn.onclick = async () => {
    const payload = collectMailForm();
    const resultEl = document.getElementById('mail-cfg-result');
    resultEl.textContent = '测试中...';
    const res = await window.api.mailTestConnection(payload);
    resultEl.textContent = res && res.success ? `✅ 连接成功（${res.protocol}，${res.count} 封）` : `❌ ${res?.error || '连接失败'}`;
  };
}

const mailInboxCloseBtn = document.getElementById('mail-inbox-close');
if (mailInboxCloseBtn) mailInboxCloseBtn.onclick = () => document.getElementById('mail-inbox-box').classList.add('hidden');

// 进入邮件页时刷新账户列表
const emailPageNav = document.querySelector('.sidebar-item[data-page="email"]');
if (emailPageNav) {
  const orig = emailPageNav.onclick;
  emailPageNav.onclick = async (e) => { if (orig) await orig(e); renderMailAccounts(); };
}

// ============================================================
// 用户反馈
// ============================================================
const fbBugBtn = document.getElementById('fb-bug-btn');
if (fbBugBtn) {
  fbBugBtn.onclick = () => window.api.openExternal(`${GH_BASE}/issues/new?template=bug_report.yml`);
}

const fbFeatureBtn = document.getElementById('fb-feature-btn');
if (fbFeatureBtn) {
  fbFeatureBtn.onclick = () => window.api.openExternal(`${GH_BASE}/issues/new?template=feature_request.yml`);
}

const fbListBtn = document.getElementById('fb-list-btn');
if (fbListBtn) {
  fbListBtn.onclick = () => window.api.openExternal(`${GH_BASE}/issues`);
}

const fbVoteBtn = document.getElementById('fb-vote-btn');
if (fbVoteBtn) {
  fbVoteBtn.onclick = () => {
    const nav = document.querySelector('.sidebar-item[data-page="feature-votes"]');
    if (nav) nav.click();
  };
}

// ============================================================
// 功能投票（v1.0.23）：GitHub feature-vote 标签 + 应用内票数；未登录 GitHub 也可投票
// ============================================================
const featureVotesState = { items: [], loading: false, deviceId: '', submitting: false, loaded: false };
const FV_STATUS_TEXT = { open: '开放投票', planned: '计划中', in_progress: '开发中', done: '已完成', wontfix: '暂不采纳', closed: '已关闭' };
const FV_STATUS_CLASS = {
  open: 'bg-sky-100 text-sky-700', planned: 'bg-green-100 text-green-700', in_progress: 'bg-yellow-100 text-yellow-800',
  done: 'bg-purple-100 text-purple-700', wontfix: 'bg-slate-200 text-slate-600', closed: 'bg-slate-200 text-slate-600',
};
function featureVotesSetStatus(text, isError) {
  const el = document.getElementById('fv-status');
  if (!el) return;
  el.textContent = text || '';
  el.className = 'text-xs mb-3 ' + (isError ? 'text-red-500' : 'text-slate-500');
}
function renderFeatureVotes() {
  const listEl = document.getElementById('fv-list');
  if (!listEl) return;
  const items = featureVotesState.items || [];
  if (!items.length) {
    listEl.innerHTML = '<div class="text-center text-slate-400 text-sm py-8 bg-white border border-slate-200 rounded-xl">暂无建议，欢迎提交第一条！</div>';
    return;
  }
  listEl.innerHTML = items.map(it => {
    const st = String(it.status || 'open');
    const badge = FV_STATUS_CLASS[st] || FV_STATUS_CLASS.open;
    const gh = it.githubUrl || it.github_url || '';
    const votes = Number(it.votes != null ? it.votes : ((it.appVotes || 0) + (it.githubVotes || 0))) || 0;
    return `
      <div class="bg-white border border-slate-200 rounded-xl p-4" data-fv-id="${escapeHtml(it.id)}">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0">
            <div class="flex items-center gap-2 flex-wrap">
              <div class="font-bold text-sm text-slate-900">${escapeHtml(it.title || '')}</div>
              <span class="text-xs px-2 py-0.5 rounded-full font-bold ${badge}">${escapeHtml(FV_STATUS_TEXT[st] || st)}</span>
            </div>
            <div class="text-xs text-slate-500 mt-1 break-words">${escapeHtml(it.summary || '')}</div>
            <div class="text-xs text-slate-400 mt-2">应用内 ${Number(it.appVotes || 0)} 票 · GitHub 👍 ${Number(it.githubVotes || 0)}${gh ? ` · <button type="button" class="fv-open-gh text-sky-600 underline" data-url="${escapeHtml(gh)}">GitHub 链接</button>` : ''}</div>
          </div>
          <button type="button" class="fv-vote-btn flex-shrink-0 ${it.voted ? 'bg-slate-100 text-slate-400 cursor-default' : 'bg-sky-600 hover:bg-sky-700 text-white'} font-bold px-3 py-2 rounded-lg text-xs" data-id="${escapeHtml(it.id)}" ${it.voted ? 'disabled' : ''}>
            <i class="fas fa-thumbs-up mr-1"></i>${it.voted ? '已投票' : '投票'} <span class="fv-vote-count">${votes}</span>
          </button>
        </div>
      </div>`;
  }).join('');
  listEl.querySelectorAll('.fv-open-gh').forEach(btn => {
    btn.onclick = () => { const u = btn.getAttribute('data-url'); if (u && /^https?:\/\//i.test(u)) window.api.openExternal(u); };
  });
  listEl.querySelectorAll('.fv-vote-btn').forEach(btn => {
    btn.onclick = async () => {
      const id = btn.getAttribute('data-id');
      if (!id || btn.disabled) return;
      btn.disabled = true;
      try {
        const res = await window.api.voteFeature({ id, deviceId: featureVotesState.deviceId });
        if (res && res.ok) {
          const item = (featureVotesState.items || []).find(x => x.id === id);
          if (item) {
            item.voted = true;
            item.appVotes = Number(res.appVotes || item.appVotes || 0);
            item.githubVotes = Number(res.githubVotes != null ? res.githubVotes : item.githubVotes || 0);
            item.votes = Number(res.votes != null ? res.votes : (item.appVotes + item.githubVotes));
          }
          renderFeatureVotes();
          featureVotesSetStatus(res.alreadyVoted ? '该设备已投过这一条，票数已是最新' : '投票成功，感谢支持！');
        } else {
          btn.disabled = false;
          featureVotesSetStatus((res && res.error) || '投票失败，请重试', true);
        }
      } catch (e) {
        btn.disabled = false;
        featureVotesSetStatus('投票失败：' + (e && e.message ? e.message : '网络错误') + '，可重试', true);
      }
    };
  });
}
async function loadFeatureVotes(force) {
  const listEl = document.getElementById('fv-list');
  if (!listEl || featureVotesState.loading) return;
  featureVotesState.loading = true;
  featureVotesSetStatus('加载中…');
  try {
    if (!featureVotesState.deviceId) {
      try { featureVotesState.deviceId = (await window.api.getDeviceId()) || ''; } catch (e) { featureVotesState.deviceId = ''; }
    }
    const res = await window.api.featureVotes(featureVotesState.deviceId);
    if (res && res.ok) {
      featureVotesState.items = Array.isArray(res.items) ? res.items : [];
      featureVotesState.loaded = true;
      renderFeatureVotes();
      const src = res.githubAvailable === false ? 'GitHub 暂不可用，已显示缓存/应用内建议' : '已同步 GitHub 投票榜';
      featureVotesSetStatus(`${src} · 共 ${featureVotesState.items.length} 条 · 点击右侧按钮投票（每设备每条限投 1 次）`);
    } else {
      featureVotesSetStatus((res && (res.error || res.message)) || '加载失败，请点击刷新重试', true);
    }
  } catch (e) {
    featureVotesSetStatus('加载失败：' + (e && e.message ? e.message : '网络错误') + '，请点击刷新重试', true);
  } finally {
    featureVotesState.loading = false;
  }
}
(function bindFeatureVoteControls() {
  const refreshBtn = document.getElementById('fv-refresh-btn');
  if (refreshBtn) refreshBtn.onclick = () => loadFeatureVotes(true);
  const ghBtn = document.getElementById('fv-github-template-btn');
  if (ghBtn) ghBtn.onclick = () => window.api.openExternal(`${GH_BASE}/issues/new?template=feature_vote.yml&labels=feature-vote&title=%5BFeature+Vote%5D+`);
  const submitBtn = document.getElementById('fv-submit-btn');
  if (submitBtn) submitBtn.onclick = async () => {
    if (featureVotesState.submitting) return;
    const msg = document.getElementById('fv-submit-msg');
    const title = (document.getElementById('fv-title')?.value || '').trim();
    const summary = (document.getElementById('fv-summary')?.value || '').trim();
    const setMsg = (t, err) => { if (msg) { msg.textContent = t; msg.className = 'text-xs ' + (err ? 'text-red-500' : 'text-green-600'); } };
    if (title.length < 4 || title.length > 80) return setMsg('标题需为 4~80 字', true);
    if (summary.length < 5 || summary.length > 500) return setMsg('摘要需为 5~500 字', true);
    featureVotesState.submitting = true;
    submitBtn.disabled = true;
    setMsg('提交中…', false);
    try {
      const res = await window.api.submitFeatureVote({ title, summary, deviceId: featureVotesState.deviceId });
      if (res && res.ok) {
        setMsg(res.message || '已提交', false);
        document.getElementById('fv-title').value = '';
        document.getElementById('fv-summary').value = '';
        await loadFeatureVotes(true);
      } else {
        setMsg((res && res.error) || '提交失败，请重试；也可点击上方 GitHub 模板提交', true);
      }
    } catch (e) {
      setMsg('提交失败：' + (e && e.message ? e.message : '网络错误') + '，可重试', true);
    } finally {
      featureVotesState.submitting = false;
      submitBtn.disabled = false;
    }
  };
})();

// ============================================================
// 成就系统
// ============================================================
async function loadAchievements() {
  const grid = document.getElementById('achievements-grid');
  const countEl = document.getElementById('ach-count');
  const totalEl = document.getElementById('ach-total');
  if (!grid) return;

  grid.innerHTML = loadingHtml('加载中...');
  if (totalEl) totalEl.textContent = ACHIEVEMENT_DEFS.length;

  try {
    const res = await window.api.getAchievements();
    const unlocked = res.achievements || [];
    const unlockedIds = new Set(unlocked.map(a => a.achievement_id));

    const achBadge = document.getElementById('ach-badge');
    if (achBadge) {
      if (unlocked.length > 0) {
        achBadge.style.display = 'inline-block';
        achBadge.textContent = unlocked.length;
      } else {
        achBadge.style.display = 'none';
      }
    }

    if (countEl) countEl.textContent = unlocked.length;

    grid.innerHTML = ACHIEVEMENT_DEFS.map(def => {
      const isUnlocked = unlockedIds.has(def.id);
      const unlockedInfo = unlocked.find(a => a.achievement_id === def.id);
      const unlockedTime = unlockedInfo ? formatTime(unlockedInfo.unlocked_at) : '';

      return `
        <div class="bg-white rounded-xl p-5 shadow-sm border-2 transition text-center ${isUnlocked ? 'border-yellow-300' : 'border-slate-200 opacity-60'}">
          <div class="inline-flex items-center justify-center w-14 h-14 rounded-full mb-3"
               style="background: ${isUnlocked ? `linear-gradient(135deg, ${def.color}, color-mix(in srgb, ${def.color} 60%, #000))` : '#e2e8f0'};">
            <i class="fas ${def.icon} text-white text-xl"></i>
          </div>
          <div class="font-black text-sm mb-1 ${isUnlocked ? 'text-slate-800' : 'text-slate-400'}">${def.name}</div>
          <div class="text-xs text-slate-500 leading-tight">${def.desc}</div>
          ${isUnlocked ? `<div class="text-xs text-yellow-500 mt-2 font-bold"><i class="fas fa-check mr-1"></i>${unlockedTime}</div>` : '<div class="text-xs text-slate-300 mt-2"><i class="fas fa-lock"></i></div>'}
        </div>
      `;
    }).join('');
  } catch (e) {
    grid.innerHTML = `<div class="text-center text-red-500 py-12">加载失败：${escapeHtml(e.message)}</div>`;
  }
}

async function tryUnlockAchievement(achievementId, meta) {
  try {
    const def = ACHIEVEMENT_DEFS.find(d => d.id === achievementId);
    if (!def) return;

    const res = await window.api.unlockAchievement({ achievementId, meta: meta || {} });
    if (res.newly) {
      showAchievementPopup(def);
      const achBadge = document.getElementById('ach-badge');
      if (achBadge) {
        const cur = parseInt(achBadge.textContent) || 0;
        achBadge.style.display = 'inline-block';
        achBadge.textContent = cur + 1;
      }
    }
  } catch (e) {
    console.warn('[Ach] 解锁失败:', e.message);
  }
}

function showAchievementPopup(def) {
  const popup = document.createElement('div');
  popup.style.cssText = `
    position:fixed;top:80px;right:24px;z-index:99999;
    background:linear-gradient(135deg,#f1c40f,#f39c12);
    color:#fff;padding:16px 22px;border-radius:14px;
    box-shadow:0 12px 40px rgba(241,196,15,0.5);
    display:flex;align-items:center;gap:14px;
    animation:ach-pop 0.5s ease-out;
    font-family:-apple-system,'PingFang SC','Microsoft YaHei',sans-serif;
    max-width:320px;
  `;
  popup.innerHTML = `
    <div style="font-size:32px;"><i class="fas ${def.icon}"></i></div>
    <div>
      <div style="font-size:11px;opacity:0.85;font-weight:700;">🏆 成就解锁</div>
      <div style="font-size:15px;font-weight:900;margin-top:2px;">${def.name}</div>
      <div style="font-size:11px;opacity:0.9;margin-top:2px;">${def.desc}</div>
    </div>
  `;
  document.body.appendChild(popup);
  setTimeout(() => {
    popup.style.transition = 'opacity 0.4s, transform 0.4s';
    popup.style.opacity = '0';
    popup.style.transform = 'translateX(20px)';
    setTimeout(() => popup.remove(), 400);
  }, 4000);
}

// ============================================================
// 恢复出厂
// ============================================================
const restoreBtn = document.getElementById('restore-btn');
if (restoreBtn) {
  restoreBtn.onclick = async () => {
    const c1 = await mbConfirm('确定要恢复出厂设置吗？\n\n这会清空所有本地配置（人设、主题、历史记录、答案模板等），但不会影响已激活的卡密。', { title: '恢复出厂设置（第 1 步 / 共 2 步）', okText: '继续', danger: true });
    if (!c1) return;
    const c2 = await mbConfirm('再次确认：此操作不可撤销，所有本地配置将被清空且无法恢复。', { title: '恢复出厂设置（第 2 步 / 共 2 步）', okText: '确认清空', danger: true });
    if (!c2) return;
    await window.api.restoreFactory();
    location.reload();
  };
}

// ============================================================
// 更新（v1.0.15）：国内源优先，非阻塞提示条，禁止 alert/confirm
// ============================================================
const UPDATE_FALLBACK_LINKS = {
  downloadUrl: 'https://pan.moonbazaar.de5.net/update/latest/MoonBazaarHelper-Setup.exe',
  proxyUrl: 'https://pan.moonbazaar.de5.net/update/latest/MoonBazaarHelper-Setup.exe',
  portableUrl: 'https://pan.moonbazaar.de5.net/update/latest/MoonBazaarHelper-Portable.exe',
  githubUrl: 'https://github.com/wts114514/moonbazaar-auto/releases/latest',
  githubDownloadUrl: 'https://github.com/wts114514/moonbazaar-auto/releases/latest',
  githubPortableUrl: 'https://github.com/wts114514/moonbazaar-auto/releases/latest',
};
let lastUpdateLinks = { ...UPDATE_FALLBACK_LINKS };

function mergeUpdateLinks(data) {
  const d = data && typeof data === 'object' ? data : {};
  const direct = (v) => (typeof v === 'string' && /^https:\/\/pan\.moonbazaar\.de5\.net\/(update\/|s\/|d\/|files\/android\/)/i.test(v) ? v : '');
  const http = (v) => (typeof v === 'string' && /^https?:\/\//i.test(v) ? v : '');
  const domestic = direct(d.downloadUrl) || direct(d.proxyUrl);
  lastUpdateLinks = {
    downloadUrl: domestic || lastUpdateLinks.downloadUrl || UPDATE_FALLBACK_LINKS.downloadUrl,
    proxyUrl: domestic || lastUpdateLinks.proxyUrl || UPDATE_FALLBACK_LINKS.proxyUrl,
    portableUrl: direct(d.portableUrl) || direct(d.portableDownloadUrl) || lastUpdateLinks.portableUrl || UPDATE_FALLBACK_LINKS.portableUrl,
    githubUrl: http(d.githubUrl) || lastUpdateLinks.githubUrl || UPDATE_FALLBACK_LINKS.githubUrl,
    githubDownloadUrl: http(d.githubDownloadUrl) || lastUpdateLinks.githubDownloadUrl || UPDATE_FALLBACK_LINKS.githubDownloadUrl,
    githubPortableUrl: http(d.githubPortableUrl) || lastUpdateLinks.githubPortableUrl || UPDATE_FALLBACK_LINKS.githubPortableUrl,
  };
  return lastUpdateLinks;
}

function openUpdateLink(url) {
  if (!url) return;
  if (window.api && window.api.openExternal) {
    try { window.api.openExternal(url); return; } catch (e) {}
  }
  window.open(url, '_blank');
}

function setUpdateBtn(id, visible, label) {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.toggle('hidden', !visible);
  if (label) el.textContent = label;
}

function hideUpdateBanner() {
  const banner = document.getElementById('update-banner');
  if (banner) banner.classList.add('hidden');
}

function renderUpdateState(state, data = {}) {
  const banner = document.getElementById('update-banner');
  const text = document.getElementById('update-text');
  const resultEl = document.getElementById('update-result');
  if (!banner || !text) return;
  const links = mergeUpdateLinks(data);
  const version = data.version || '';
  banner.dataset.mode = state === 'portable-available' ? 'portable' : 'install';
  if (state === 'latest') {
    hideUpdateBanner();
    if (resultEl) resultEl.innerHTML = `<span class="text-green-600">✅ 当前已是最新版 v${escapeHtml(data.currentVersion || data.version || '')}</span>`;
    return;
  }
  banner.classList.remove('hidden');
  // 先隐藏全部动作按钮，再按状态显示
  ['update-pan-btn', 'update-github-btn', 'update-install-btn', 'update-retry-btn', 'update-ignore-btn', 'update-close-btn']
    .forEach(id => setUpdateBtn(id, false));
  if (state === 'available') {
    text.textContent = `发现新版本 v${version}，正在从国内源下载最新版安装包...`;
    setUpdateBtn('update-close-btn', true);
    if (resultEl) resultEl.innerHTML = `<span class="text-blue-500">📦 正在下载最新版安装包 v${escapeHtml(version)}...</span>`;
  } else if (state === 'downloading') {
    text.textContent = `正在下载最新版安装包... ${data.percent || 0}%`;
    setUpdateBtn('update-close-btn', true);
    if (resultEl) resultEl.innerHTML = `<span class="text-blue-500">📦 正在下载最新版安装包... ${data.percent || 0}%</span>`;
  } else if (state === 'downloaded') {
    text.textContent = `新版本 v${version} 已下载完成`;
    setUpdateBtn('update-install-btn', true, '重启安装');
    setUpdateBtn('update-close-btn', true);
    if (resultEl) resultEl.innerHTML = `<span class="text-green-600">✅ 新版本 v${escapeHtml(version)} 已下载完成，点击“重启安装”</span>`;
  } else if (state === 'error') {
    const msg = data.message || '更新源暂不可用';
    text.textContent = `❌ 更新失败：${msg}`;
    setUpdateBtn('update-pan-btn', true, '网盘直链下载');
    setUpdateBtn('update-github-btn', true, 'GitHub 备用');
    setUpdateBtn('update-retry-btn', true, '重试');
    setUpdateBtn('update-close-btn', true);
    if (resultEl) {
      resultEl.innerHTML = `<div class="text-red-500">❌ 更新失败：${escapeHtml(msg)}</div>
        <div class="mt-1 text-xs text-slate-500">可通过顶部提示条选择「网盘直链下载」「GitHub 备用」或「重试」。</div>`;
    }
  } else if (state === 'manual') {
    text.textContent = `发现新版本 v${version}（国内源直链可手动下载）`;
    setUpdateBtn('update-pan-btn', true, '网盘直链下载');
    setUpdateBtn('update-github-btn', true, 'GitHub 备用');
    setUpdateBtn('update-retry-btn', true, '重试');
    setUpdateBtn('update-close-btn', true);
    if (resultEl) {
      resultEl.innerHTML = `<div class="text-blue-500">📦 发现新版本 v${escapeHtml(version)}，自动更新源不可用，请点击顶部提示条手动下载。</div>`;
    }
  } else if (state === 'portable-available') {
    text.textContent = `📦 发现新版 v${version}（便携版需手动更新），请前往网盘/GitHub 下载便携包`;
    setUpdateBtn('update-pan-btn', true, '网盘下载');
    setUpdateBtn('update-github-btn', true, 'GitHub 备用');
    setUpdateBtn('update-ignore-btn', true, '忽略');
    setUpdateBtn('update-retry-btn', true, '重试');
    if (resultEl) {
      resultEl.innerHTML = `<div class="text-blue-500">📦 发现新版 v${escapeHtml(version)}（便携版不做原地替换更新），请使用顶部提示条下载便携包。</div>`;
    }
  }
  // 动作按钮统一事件（按钮内容随状态更新，链接取 lastUpdateLinks）
  const bindOnce = (id, fn) => {
    const el = document.getElementById(id);
    if (el && !el.dataset.mbBound) { el.dataset.mbBound = '1'; el.addEventListener('click', fn); }
  };
  bindOnce('update-pan-btn', () => {
    const mode = document.getElementById('update-banner')?.dataset.mode;
    openUpdateLink(mode === 'portable' ? lastUpdateLinks.portableUrl : lastUpdateLinks.downloadUrl);
  });
  bindOnce('update-github-btn', () => {
    const mode = document.getElementById('update-banner')?.dataset.mode;
    openUpdateLink(mode === 'portable'
      ? (lastUpdateLinks.githubPortableUrl || lastUpdateLinks.githubUrl)
      : (lastUpdateLinks.githubDownloadUrl || lastUpdateLinks.githubUrl));
  });
  bindOnce('update-retry-btn', () => triggerUpdateRetry());
  bindOnce('update-ignore-btn', () => hideUpdateBanner());
  bindOnce('update-close-btn', () => hideUpdateBanner());
  bindOnce('update-install-btn', async () => {
    const r = await window.api.installUpdate();
    if (r && r.error) mbToast(r.error, 'warn');
  });
}

async function handleManualUpdateResult(res) {
  const resultEl = document.getElementById('update-result');
  if (!res || typeof res !== 'object') {
    renderUpdateState('error', { message: '检查更新返回为空' });
    return;
  }
  if (res.error) {
    mergeUpdateLinks(res);
    renderUpdateState('error', res);
    return;
  }
  if (res.latest) {
    renderUpdateState('latest', res);
    return;
  }
  if (res.isPortable) {
    renderUpdateState('portable-available', res);
    return;
  }
  if (res.manual) {
    renderUpdateState('manual', res);
    return;
  }
  mergeUpdateLinks(res);
  renderUpdateState('available', res);
  if (resultEl) resultEl.innerHTML = `<span class="text-blue-500">📦 发现新版本 v${escapeHtml(res.version || '')}，正在从国内源下载最新版安装包...</span>`;
}

async function triggerUpdateRetry() {
  const resultEl = document.getElementById('update-result');
  if (resultEl) resultEl.innerHTML = '<span class="text-slate-500"><i class="fas fa-spinner fa-spin mr-1"></i>正在重试检查更新...</span>';
  try {
    const res = await (window.api.retryUpdate ? window.api.retryUpdate() : window.api.checkUpdate());
    await handleManualUpdateResult(res);
  } catch (e) {
    renderUpdateState('error', { message: e.message || '重试失败' });
  }
}

const checkUpdateBtn = document.getElementById('check-update-btn');
if (checkUpdateBtn) {
  checkUpdateBtn.onclick = async () => {
    const result = document.getElementById('update-result');
    if (result) result.innerHTML = '<span class="text-slate-500"><i class="fas fa-spinner fa-spin mr-1"></i>正在检查更新...</span>';
    try {
      const res = await window.api.checkUpdate();
      await handleManualUpdateResult(res);
    } catch (e) {
      renderUpdateState('error', { message: e.message || '检查更新失败' });
    }
  };
}

if (window.api.onUpdateStatus) {
  window.api.onUpdateStatus((data) => {
    if (!data) return;
    if (data.status === 'available') renderUpdateState('available', data);
    else if (data.status === 'downloading') renderUpdateState('downloading', data);
    else if (data.status === 'downloaded') renderUpdateState('downloaded', data);
    else if (data.status === 'latest') renderUpdateState('latest', data);
    else if (data.status === 'error') renderUpdateState('error', data);
    else if (data.status === 'portable-available') renderUpdateState('portable-available', data);
  });
}

if (window.api.onForceUpdate) {
  window.api.onForceUpdate((data) => {
    const banner = document.getElementById('update-banner');
    const text = document.getElementById('update-text');
    const installBtn = document.getElementById('update-install-btn');
    if (!banner) return;
    banner.classList.remove('hidden');
    banner.style.background = 'linear-gradient(90deg, #dc2626, #b91c1c)';
    text.textContent = `⚠️ 当前版本 v${data.currentVersion} 已过旧，请更新到 v${data.minVersion}`;
    ['update-pan-btn', 'update-github-btn', 'update-retry-btn', 'update-ignore-btn'].forEach(id => setUpdateBtn(id, false));
    setUpdateBtn('update-install-btn', true, '前往下载');
    installBtn.onclick = () => {
      openUpdateLink(data.proxyUrl || data.downloadUrl || data.githubUrl);
    };
    const closeBtn = document.getElementById('update-close-btn');
    if (closeBtn) closeBtn.style.display = 'none';
  });
}

// ============================================================
// 窗口控制
// ============================================================
const winMin = document.getElementById('win-min');
if (winMin) winMin.onclick = () => window.api.windowMinimize();

const winMax = document.getElementById('win-max');
if (winMax) {
  winMax.onclick = async () => {
    const isMax = await window.api.windowMaximize();
    const icon = document.getElementById('win-max-icon');
    if (icon) icon.className = isMax ? 'far fa-clone' : 'far fa-square';
  };
}

const winClose = document.getElementById('win-close');
if (winClose) winClose.onclick = () => window.api.windowClose();

// 关闭窗口前：主进程询问是否存在未保存草稿，确认后丢弃草稿并带上当前标签列表再真正退出
function collectOpenTabUrls() {
  return (typeof tabs !== 'undefined' && Array.isArray(tabs))
    ? tabs.map(t => t.url).filter(u => typeof u === 'string' && u.trim())
    : [];
}
if (window.api.onRequestCloseCheck) {
  window.api.onRequestCloseCheck(async () => {
    let allow = true;
    if (settingsDirty) {
      allow = await mbConfirm('设置未保存，是否离开？', { title: '设置未保存', okText: '离开', cancelText: '留在此页' });
      if (allow) discardSettingsDraft();
    }
    window.api.closeCheckResponse({ allow, urls: collectOpenTabUrls() });
  });
}

// ============================================================
// 关于页面
// ============================================================
async function loadAbout() {
  try {
    const version = await window.api.getAppVersion();
    const el = document.getElementById('about-version');
    if (el) el.textContent = version;
  } catch (e) {}

  const badge = document.getElementById('about-premium-badge');
  if (badge) {
    if (cache.isPremium) {
      badge.innerHTML = `<span class="inline-block text-white text-xs font-bold px-3 py-1 rounded-full" style="background: linear-gradient(135deg, #f1c40f, #f39c12);">
        <i class="fas fa-crown mr-1"></i>${LEVEL_NAME[cache.premiumLevel] || 'PRO'}
      </span>`;
    } else {
      badge.innerHTML = '';
    }
  }

  const setStat = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };
  setStat('stat-total', '···');
  setStat('stat-week', '···');
  setStat('stat-day', '···');

  try {
    const res = await fetch('https://api.moonbazaar.de5.net/api/stats/public');
    const data = await res.json();
    setStat('stat-total', data.total ?? '--');
    setStat('stat-week', data.activeWeek ?? '--');
    setStat('stat-day', data.activeDay ?? '--');
  } catch (e) {
    setStat('stat-total', '--');
    setStat('stat-week', '--');
    setStat('stat-day', '--');
  }

  renderSponsors();
  loadGcChart();
}

function renderSponsors() {
  const list = document.getElementById('sponsor-list');
  if (!list) return;
  if (!SPONSORS.length) {
    list.innerHTML = '<div class="text-xs text-slate-400 text-center w-full py-2">还没有赞助者，来成为第一个吧～</div>';
    return;
  }
  const colorMap = {
    gold:   'linear-gradient(135deg, #f1c40f, #f39c12)',
    silver: 'linear-gradient(135deg, #94a3b8, #64748b)',
    bronze: 'linear-gradient(135deg, #cd7f32, #a0522d)',
  };
  list.innerHTML = SPONSORS.map(s => `
    <span class="inline-block text-white text-xs font-bold px-3 py-1 rounded-full"
          style="background:${colorMap[s.level] || colorMap.bronze}">
      ${escapeHtml(s.name)}
    </span>
  `).join('');
}

async function loadGcChart() {
  const canvas = document.getElementById('gc-chart');
  const emptyEl = document.getElementById('gc-chart-empty');
  const summaryEl = document.getElementById('gc-chart-summary');
  if (!canvas) return;

  try {
    const res = await window.api.gcHistory(30);
    const records = res.records || [];

    if (records.length < 2) {
      if (emptyEl) emptyEl.style.display = 'flex';
      if (summaryEl) summaryEl.innerHTML = '';
      return;
    }
    if (emptyEl) emptyEl.style.display = 'none';

    const points = records.map(r => ({ t: new Date(r.recorded_at).getTime(), v: r.balance }));
    const minV = Math.min(...points.map(p => p.v));
    const maxV = Math.max(...points.map(p => p.v));
    const minT = points[0].t;
    const maxT = points[points.length - 1].t;

    const dpr = window.devicePixelRatio || 1;
    const W = canvas.parentElement.clientWidth;
    const H = 180;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';

    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, W, H);

    const padding = { left: 36, right: 12, top: 12, bottom: 24 };
    const plotW = W - padding.left - padding.right;
    const plotH = H - padding.top - padding.bottom;

    const xOf = (t) => padding.left + ((t - minT) / Math.max(1, maxT - minT)) * plotW;
    const yOf = (v) => padding.top + (1 - (v - minV) / Math.max(1, maxV - minV)) * plotH;

    const primary = getComputedStyle(document.documentElement).getPropertyValue('--primary').trim() || '#2993c7';
    const gridColor = getComputedStyle(document.documentElement).getPropertyValue('--border').trim() || '#e2e8f0';
    const textColor = getComputedStyle(document.documentElement).getPropertyValue('--text-muted').trim() || '#64748b';

    ctx.strokeStyle = gridColor;
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const y = padding.top + (i / 4) * plotH;
      ctx.beginPath();
      ctx.moveTo(padding.left, y);
      ctx.lineTo(padding.left + plotW, y);
      ctx.stroke();

      const val = maxV - (i / 4) * (maxV - minV);
      ctx.fillStyle = textColor;
      ctx.font = '10px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(val.toFixed(0), padding.left - 4, y + 3);
    }

    ctx.beginPath();
    ctx.moveTo(xOf(points[0].t), padding.top + plotH);
    points.forEach(p => ctx.lineTo(xOf(p.t), yOf(p.v)));
    ctx.lineTo(xOf(points[points.length - 1].t), padding.top + plotH);
    ctx.closePath();
    const grad = ctx.createLinearGradient(0, padding.top, 0, padding.top + plotH);
    grad.addColorStop(0, primary + '55');
    grad.addColorStop(1, primary + '05');
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.beginPath();
    points.forEach((p, i) => {
      if (i === 0) ctx.moveTo(xOf(p.t), yOf(p.v));
      else ctx.lineTo(xOf(p.t), yOf(p.v));
    });
    ctx.strokeStyle = primary;
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.stroke();

    points.forEach(p => {
      ctx.beginPath();
      ctx.arc(xOf(p.t), yOf(p.v), 2.5, 0, Math.PI * 2);
      ctx.fillStyle = primary;
      ctx.fill();
    });

    ctx.fillStyle = textColor;
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(new Date(minT).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' }), padding.left + 30, H - 6);
    ctx.fillText(new Date(maxT).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' }), padding.left + plotW - 30, H - 6);

    const gained = points[points.length - 1].v - points[0].v;
    const days = Math.max(1, Math.round((maxT - minT) / 86400000));
    const avg = gained / days;
    if (summaryEl) {
      summaryEl.innerHTML = `
        <div><div class="text-slate-500">总收益</div><div class="text-lg font-black ${gained >= 0 ? 'text-green-500' : 'text-red-500'}">${gained >= 0 ? '+' : ''}${gained.toFixed(1)}</div></div>
        <div><div class="text-slate-500">日均</div><div class="text-lg font-black text-sky-500">${avg >= 0 ? '+' : ''}${avg.toFixed(2)}</div></div>
        <div><div class="text-slate-500">当前</div><div class="text-lg font-black" style="color:var(--primary);">${points[points.length - 1].v.toFixed(1)}</div></div>
      `;
    }
  } catch (e) {
    console.warn('GC 曲线加载失败:', e);
  }
}

// ============================================================
// 崩溃上报
// ============================================================
window.addEventListener('error', (e) => {
  try {
    window.api.reportCrash({
      errorType: 'renderer-error',
      message: e.message || '',
      stack: (e.error && e.error.stack) || '',
    });
  } catch (err) {}
});

window.addEventListener('unhandledrejection', (e) => {
  try {
    const reason = e.reason;
    window.api.reportCrash({
      errorType: 'renderer-unhandled-rejection',
      message: reason instanceof Error ? reason.message : String(reason),
      stack: reason instanceof Error ? reason.stack : '',
    });
  } catch (err) {}
});

// ============================================================
// 首次使用引导
// ============================================================
const ONBOARDING_STEPS = [
  {
    icon: 'fa-hand-sparkles',
    title: '欢迎使用 MoonBazaar Helper',
    body: `
      <p class="text-sm text-slate-600 leading-relaxed mb-4">
        这是一款桌面端问卷辅助工具，帮你更高效地完成 MoonBazaar 平台的问卷任务，赚取 Gascoin 积分。
      </p>
      <div class="bg-sky-50 border border-sky-200 rounded-lg p-4 text-xs text-sky-700">
        <i class="fas fa-info-circle mr-1"></i>
        整个引导只有 4 步，大约 30 秒看完。
      </div>
    `,
  },
  {
    icon: 'fa-sign-in-alt',
    title: '第一步：登录 MoonBazaar',
    body: `
      <p class="text-sm text-slate-600 leading-relaxed mb-4">
        点侧边栏 <b>主页</b>，在弹出的浏览器中登录你的 MoonBazaar 账号。
      </p>
      <div class="bg-yellow-50 border border-yellow-200 rounded-lg p-4 text-xs text-yellow-700">
        <i class="fas fa-lightbulb mr-1"></i>
        <b>提示：</b>登录状态会记住，下次打开不用重新登。
      </div>
    `,
  },
  {
    icon: 'fa-robot',
    title: '第二步：选择 AI 模式',
    body: `
      <p class="text-sm text-slate-600 leading-relaxed mb-4">
        进入 <b>设置</b> → <b>AI 配置</b>，两种模式可选：
      </p>
      <div class="bg-sky-50 border border-sky-200 rounded-lg p-4 text-xs text-sky-700 mb-3">
        <b>🎁 内置 AI（推荐新手）</b><br>
        零配置，无需 API Key。每日额度由服务端实时下发并展示。
      </div>
      <div class="bg-purple-50 border border-purple-200 rounded-lg p-4 text-xs text-purple-700">
        <b>🔑 自备 API Key（推荐重度用户）</b><br>
        填自己的 Key，无限次使用。支持 15 家 AI 提供商（含 Pollinations、Ollama、JarvisClaw 免 Key 选项与 4 家免费接口）。
      </div>
    `,
  },
  {
    icon: 'fa-rocket',
    title: '第三步：开始做问卷',
    body: `
      <p class="text-sm text-slate-600 leading-relaxed mb-4">
        回到 <b>主页</b>，点开任意问卷，选中题目文字，右下角会弹出 <b>🤖 AI 帮我答</b> 按钮。
      </p>
      <p class="text-xs text-slate-500 leading-relaxed mb-3">
        点击后 AI 会生成参考答案，点「插入到页面」即可填进问卷输入框。
      </p>
      <div class="bg-green-50 border border-green-200 rounded-lg p-4 text-xs text-green-700">
        <i class="fas fa-magic mr-1"></i>
        <b>进阶：</b>在「答案模板」页面保存常用答案，答题时点「📋 模板」一键插入，比 AI 更快。
      </div>
      <p class="text-xs text-slate-400 text-center mt-6">
        按 <code class="bg-slate-100 px-1 rounded">Ctrl + /</code> 随时查看所有快捷键
      </p>
    `,
  },
];

let obCurrentStep = 0;

function startOnboarding() {
  const modal = document.getElementById('onboarding-modal');
  if (!modal) return;
  obCurrentStep = 0;
  renderOnboardingStep();
  modal.classList.add('show');
}

function renderOnboardingStep() {
  const step = ONBOARDING_STEPS[obCurrentStep];
  const contentEl = document.getElementById('ob-content');
  const nextBtn = document.getElementById('ob-next');

  contentEl.innerHTML = `
    <div class="ob-icon-circle"><i class="fas ${step.icon}"></i></div>
    <h2 class="text-xl font-black text-center mb-4">${step.title}</h2>
    ${step.body}
  `;

  document.querySelectorAll('.ob-dot').forEach(dot => {
    dot.classList.toggle('active', parseInt(dot.dataset.step) === obCurrentStep);
  });

  if (obCurrentStep === ONBOARDING_STEPS.length - 1) {
    nextBtn.innerHTML = '<i class="fas fa-check mr-1"></i>开始使用';
  } else {
    nextBtn.innerHTML = '下一步 <i class="fas fa-arrow-right ml-1"></i>';
  }
}

const obNextBtn = document.getElementById('ob-next');
if (obNextBtn) {
  obNextBtn.onclick = async () => {
    if (obCurrentStep < ONBOARDING_STEPS.length - 1) {
      obCurrentStep++;
      renderOnboardingStep();
    } else {
      await finishOnboarding();
    }
  };
}

const obSkipBtn = document.getElementById('ob-skip');
if (obSkipBtn) {
  obSkipBtn.onclick = async () => {
    await finishOnboarding();
  };
}

async function finishOnboarding() {
  const modal = document.getElementById('onboarding-modal');
  if (modal) modal.classList.remove('show');
  try {
    await window.api.setOnboardingDone();
  } catch (e) {}
}

const replayOnboardingBtn = document.getElementById('replay-onboarding-btn');
if (replayOnboardingBtn) {
  replayOnboardingBtn.onclick = async () => {
    await window.api.resetOnboarding();
    startOnboarding();
  };
}

// ============================================================
// 🥚 隐藏彩蛋系统
// ============================================================
let logoClickCount = 0;
let logoClickTimer = null;

function triggerEasterEgg(emojis, msg) {
  const container = document.createElement('div');
  container.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:99999;overflow:hidden;';
  document.body.appendChild(container);
  
  for (let i = 0; i < 60; i++) {
    const star = document.createElement('div');
    star.textContent = emojis[Math.floor(Math.random() * emojis.length)];
    star.style.cssText = `
      position: absolute;
      top: -30px;
      left: ${Math.random() * 100}%;
      font-size: ${14 + Math.random() * 18}px;
      animation: star-fall ${2 + Math.random() * 3}s linear forwards;
      animation-delay: ${Math.random() * 1.2}s;
    `;
    container.appendChild(star);
  }
  setTimeout(() => container.remove(), 7000);

  const toast = document.createElement('div');
  toast.textContent = msg;
  toast.style.cssText = `
    position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);
    background:linear-gradient(135deg,#f1c40f,#f39c12);
    color:#fff;padding:16px 32px;border-radius:12px;
    font-weight:900;font-size:18px;z-index:100000;
    box-shadow:0 10px 40px rgba(241,196,15,0.5);
    animation: egg-pop 0.3s ease-out;
  `;
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 3500);
}

function setupEasterEgg() {
  // 1. 连点 Logo 5 次
  const logoEl = document.querySelector('aside .text-lg.font-black');
  if (logoEl) {
    logoEl.style.cursor = 'pointer';
    logoEl.style.userSelect = 'none';
    logoEl.onclick = () => {
      logoClickCount++;
      clearTimeout(logoClickTimer);
      logoClickTimer = setTimeout(() => { logoClickCount = 0; }, 2000);
      if (logoClickCount >= 5) {
        logoClickCount = 0;
        triggerEasterEgg(['✨', '⭐', '💫', '🌟', '👑', '💎'], '👑 恭喜发现彩蛋！感谢你的支持～');
      }
    };
  }

  // 2. 双击版本号触发「金币雨」
  const versionEl = document.querySelector('aside .p-3.border-t #app-version');
  if (versionEl) {
    versionEl.style.cursor = 'pointer';
    versionEl.style.userSelect = 'none';
    versionEl.ondblclick = () => {
      triggerEasterEgg(['💰', '🪙', '💎', '💵', '🤑'], '🤑 恭喜发财！大吉大利！');
    };
  }
}

setTimeout(setupEasterEgg, 500);

// 3. 快捷键 Ctrl + Shift + M 触发流星雨
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey && e.shiftKey && (e.key === 'm' || e.key === 'M')) {
    e.preventDefault();
    triggerEasterEgg(['🌙', '🌠', '✨', '☄️', '🌌'], '🌌 欢迎来到浩瀚宇宙！');
  }
});

// ============================================================
// 多标签浏览器 + webview
// ============================================================
const tabs = [];
let activeTabId = null;
let tabCounter = 0;

const webviewContainer = document.getElementById('webview-container');

// 网页访问历史：同一 URL 短时间内只记一次，避免重定向/刷新刷屏
const lastPageVisit = { url: '', at: 0 };
function recordPageVisit(u, title) {
  if (!u || !/^https?:\/\//i.test(u)) return;
  const now = Date.now();
  if (lastPageVisit.url === u && now - lastPageVisit.at < 60000) return;
  lastPageVisit.url = u;
  lastPageVisit.at = now;
  try { window.api.recordPageVisit({ title: title || u, url: u }); } catch (e) {}
}

function createWebviewHtml() {
  return `<mb-webview allowpopups useragent="${UA}" partition="persist:moonbazaar" style="width:100%;height:100%;"></mb-webview>`;
}

async function initBrowser() {
  // 启动还原：保存过标签时用非阻塞提示条询问。
  // 不再用同步 confirm()——它会阻塞渲染线程并抢走焦点，导致启动后前几秒无法输入。
  let saved = [];
  try {
    const list = await window.api.getOpenTabs();
    if (Array.isArray(list)) saved = list.filter(u => typeof u === 'string' && u.trim());
  } catch (e) {}
  createTab(HOME_URL);
  if (saved.length > 0) showRestoreTabsBar(saved);
  bindToolbar();
  // v1.0.16：设置开启「启动自动打开标签页」时，非阻塞地追加 4 个常用站点标签页。
  if (cache.autoOpenTabs) openAutoOpenSites();
}

// 启动自动打开 4 个常用站点标签页（非阻塞：不抢焦点，仅后台创建标签页）。
function openAutoOpenSites() {
  const sites = getAutoOpenSites();
  sites.forEach((site) => {
    try { createTab(site.url, false); } catch (e) { /* 单个站点失败不影响其余 */ }
  });
  const first = sites[0];
  if (first) try { createTab(first.url, true); } catch (e) {}
}

// 自动打开站点列表：优先云端配置（后台 /api/config 下发），本地 DEFAULT_AUTO_OPEN_SITES 兜底。
function getAutoOpenSites() {
  const remote = (cache.cloudConfig && Array.isArray(cache.cloudConfig.autoOpenSites)) ? cache.cloudConfig.autoOpenSites : null;
  if (remote && remote.length) {
    return remote.filter(s => s && typeof s.url === 'string' && /^https?:\/\//i.test(s.url))
      .map(s => ({ name: s.name || s.url, url: s.url }));
  }
  return DEFAULT_AUTO_OPEN_SITES;
}

// 非阻塞的「还原上次页面」提示条：固定底部小条，不覆盖全屏、不阻塞 JS、不抢焦点。
function showRestoreTabsBar(saved) {
  const old = document.getElementById('restore-tabs-bar');
  if (old) old.remove();
  const bar = document.createElement('div');
  bar.id = 'restore-tabs-bar';
  bar.style.cssText = 'position:fixed;left:50%;bottom:22px;transform:translateX(-50%);z-index:9500;display:flex;align-items:center;gap:10px;max-width:calc(100vw - 40px);background:#154963;color:#fff;padding:10px 16px;border-radius:12px;box-shadow:0 10px 30px rgba(0,0,0,.28);font-size:13px;font-weight:600;';
  const text = document.createElement('span');
  text.textContent = t('restorePagesTitle');
  const mkBtn = (label, bg) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.style.cssText = `background:${bg};color:#fff;border:none;border-radius:8px;padding:5px 12px;font-weight:700;cursor:pointer;flex-shrink:0;`;
    return b;
  };
  const yes = mkBtn(currentLang === 'en' ? 'Restore' : '还原', '#2993c7');
  const no = mkBtn(currentLang === 'en' ? 'Ignore' : '忽略', 'rgba(255,255,255,.18)');
  yes.onclick = () => {
    bar.remove();
    saved.forEach((url, i) => createTab(url, i === 0));
  };
  no.onclick = () => bar.remove();
  bar.appendChild(text); bar.appendChild(yes); bar.appendChild(no);
  document.body.appendChild(bar);
}

function createTab(url = HOME_URL, activate = true) {
  const id = ++tabCounter;

  const wrapper = document.createElement('div');
  wrapper.className = 'webview-wrapper single';
  wrapper.dataset.tabId = id;

  const mainPane = document.createElement('div');
  mainPane.className = 'webview-pane pane-main active-pane';
  mainPane.innerHTML = createWebviewHtml() + '<span class="pane-label">主窗格</span>';

  const splitPane = document.createElement('div');
  splitPane.className = 'webview-pane pane-split';
  splitPane.innerHTML = createWebviewHtml() + '<span class="pane-label">副窗格</span>';

  wrapper.appendChild(mainPane);
  wrapper.appendChild(splitPane);
  webviewContainer.appendChild(wrapper);

  const webview = mainPane.querySelector('mb-webview');
  const splitWebview = splitPane.querySelector('mb-webview');

  const tab = {
    id, url, title: '加载中...',
    webview, splitWebview,
    splitUrl: '', splitTitle: '',
    isSplit: false, activePane: 'main', loading: true,
    wrapper, mainPane, splitPane,
  };
  tabs.push(tab);

  webview.addEventListener('did-start-loading', () => {
    tab.loading = true;
    renderTabs();
  });

  webview.addEventListener('did-stop-loading', () => {
    tab.loading = false;
    try {
      tab.url = (typeof webview.getURL === 'function') ? webview.getURL() : (webview.src || url);
    } catch (e) { tab.url = webview.src || url; }

    if (activeTabId === tab.id && tab.activePane === 'main') {
      const urlInput = document.getElementById('nav-url');
      if (urlInput) urlInput.value = tab.url;
    }
    if (activeTabId === tab.id) updateNavButtons(getActiveWebview());
    renderTabs();
  });

  webview.addEventListener('did-navigate', (e) => {
    tab.url = e.url || webview.src || url;
    if (activeTabId === tab.id && tab.activePane === 'main') {
      const urlInput = document.getElementById('nav-url');
      if (urlInput) urlInput.value = tab.url;
    }
    recordPageVisit(tab.url, tab.title);
  });

  webview.addEventListener('page-title-updated', (e) => {
    tab.title = e.title || webview.src || url;
    renderTabs();
  });

  splitWebview.addEventListener('did-stop-loading', () => {
    try {
      tab.splitUrl = (typeof splitWebview.getURL === 'function') ? splitWebview.getURL() : (splitWebview.src || '');
    } catch (e) { tab.splitUrl = splitWebview.src || ''; }
    if (activeTabId === tab.id && tab.activePane === 'split') {
      const urlInput = document.getElementById('nav-url');
      if (urlInput) urlInput.value = tab.splitUrl;
    }
    if (activeTabId === tab.id) updateNavButtons(getActiveWebview());
  });

  splitWebview.addEventListener('did-navigate', (e) => {
    tab.splitUrl = e.url || splitWebview.src || '';
    if (activeTabId === tab.id && tab.activePane === 'split') {
      const urlInput = document.getElementById('nav-url');
      if (urlInput) urlInput.value = tab.splitUrl;
    }
    recordPageVisit(tab.splitUrl, tab.splitTitle);
  });

  splitWebview.addEventListener('page-title-updated', (e) => {
    tab.splitTitle = e.title || splitWebview.src || '';
  });

  mainPane.addEventListener('click', () => {
    if (!tab.isSplit) return;
    setActivePane(tab, 'main');
  });
  splitPane.addEventListener('click', () => {
    if (!tab.isSplit) return;
    setActivePane(tab, 'split');
  });

  setTimeout(() => { webview.src = url; }, 50);

  renderTabs();
  if (activate) switchTab(id);
  return tab;
}

function setActivePane(tab, pane) {
  if (!tab) return;
  tab.activePane = pane;
  tab.mainPane.classList.toggle('active-pane', pane === 'main');
  tab.splitPane.classList.toggle('active-pane', pane === 'split');

  const urlInput = document.getElementById('nav-url');
  if (urlInput) {
    urlInput.value = pane === 'main' ? (tab.url || '') : (tab.splitUrl || '');
  }
  updateNavButtons(getActiveWebview());
}

function switchTab(id) {
  activeTabId = id;
  tabs.forEach(t => t.wrapper.classList.toggle('active', t.id === id));

  const tab = tabs.find(t => t.id === id);
  if (tab) {
    const urlInput = document.getElementById('nav-url');
    if (urlInput) {
      urlInput.value = (tab.isSplit && tab.activePane === 'split') ? (tab.splitUrl || '') : (tab.url || '');
    }
    const splitBtn = document.getElementById('nav-split');
    if (splitBtn) {
      if (tab.isSplit) splitBtn.classList.add('active');
      else splitBtn.classList.remove('active');
    }
    updateNavButtons(getActiveWebview());
  }
  renderTabs();
}

function closeTab(id) {
  const idx = tabs.findIndex(t => t.id === id);
  if (idx < 0) return;
  const tab = tabs[idx];
  tab.wrapper.remove();
  tabs.splice(idx, 1);

  if (tabs.length === 0) { createTab(); return; }
  if (activeTabId === id) switchTab(tabs[Math.max(0, idx - 1)].id);
  else renderTabs();
}

function renderTabs() {
  const bar = document.getElementById('tab-bar');
  if (!bar) return;
  bar.innerHTML = '';

  tabs.forEach(t => {
    const isActive = t.id === activeTabId;
    const el = document.createElement('div');
    el.className = 'tab-item' + (isActive ? ' active' : '');
    const titleText = (t.title || t.url || '新标签').slice(0, 20);
    el.innerHTML = `
      ${t.loading
        ? '<i class="fas fa-spinner fa-spin" style="font-size:10px;color:#94a3b8;"></i>'
        : '<i class="fas fa-globe" style="font-size:10px;color:#94a3b8;"></i>'}
      ${t.isSplit ? '<i class="fas fa-columns tab-split-icon" title="分屏中"></i>' : ''}
      <span class="tab-title" title="${escapeHtml(t.title || t.url)}">${escapeHtml(titleText)}</span>
      <span class="tab-close" title="关闭"><i class="fas fa-times"></i></span>
    `;
    el.onclick = (e) => {
      if (e.target.closest('.tab-close')) return;
      switchTab(t.id);
    };
    el.querySelector('.tab-close').onclick = (e) => {
      e.stopPropagation();
      closeTab(t.id);
    };
    bar.appendChild(el);
  });

  const addBtn = document.createElement('div');
  addBtn.className = 'tab-add';
  addBtn.innerHTML = '<i class="fas fa-plus"></i>';
  addBtn.title = '新建标签页 (Ctrl+T)';
  addBtn.onclick = () => createTab();
  bar.appendChild(addBtn);
}

function getActiveTab() { return tabs.find(t => t.id === activeTabId); }
function getActiveWebview() {
  const tab = getActiveTab();
  if (!tab) return null;
  if (tab.isSplit && tab.activePane === 'split') return tab.splitWebview;
  return tab.webview;
}

function updateNavButtons(wv) {
  const back = document.getElementById('nav-back');
  const forward = document.getElementById('nav-forward');
  if (!back || !forward) return;
  if (!wv) { back.disabled = true; forward.disabled = true; return; }
  try {
    back.disabled = typeof wv.canGoBack === 'function' ? !wv.canGoBack() : true;
    forward.disabled = typeof wv.canGoForward === 'function' ? !wv.canGoForward() : true;
  } catch (e) { back.disabled = true; forward.disabled = true; }
}

// ============================================================
// 分屏
// ============================================================
function toggleSplit() {
  const tab = getActiveTab();
  if (!tab) return;
  if (tab.isSplit) closeSplit(tab);
  else openSplitModal();
}

function openSplitModal() {
  const modal = document.getElementById('split-modal');
  const list = document.getElementById('split-modal-list');
  if (!modal || !list) return;
  const tab = getActiveTab();
  if (!tab) return;

  list.innerHTML = '';

  const sec1 = document.createElement('div');
  sec1.className = 'split-modal-section';
  sec1.textContent = '快捷页面';
  list.appendChild(sec1);

  const quick = [
    { icon: 'fa-copy',     title: '复制当前页',       desc: tab.url || HOME_URL,        url: tab.url || HOME_URL },
    { icon: 'fa-home',     title: 'MoonBazaar 主页',  desc: 'moonbazaar.xyz/home',        url: HOME_URL },
    { icon: 'fa-trophy',   title: '排行榜',           desc: 'moonbazaar.xyz/home/toplist', url: LEADERBOARD_URL },
    { icon: 'fa-comments', title: '聊天室',           desc: 'minnit.chat',                url: CHAT_URL },
  ];
  quick.forEach(q => list.appendChild(buildSplitOption(q)));

  const sec2 = document.createElement('div');
  sec2.className = 'split-modal-section';
  sec2.textContent = '其他已打开的标签';
  list.appendChild(sec2);

  const others = tabs.filter(t => t.id !== tab.id);
  if (others.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'split-option';
    empty.style.cursor = 'default';
    empty.style.opacity = '0.55';
    empty.innerHTML = `
      <i class="fas fa-window-restore"></i>
      <div class="split-option-text">
        <div class="split-option-title">暂无其他标签</div>
        <div class="split-option-desc">按 Ctrl+T 新建标签页后再来试试</div>
      </div>`;
    list.appendChild(empty);
  } else {
    others.forEach(t => {
      list.appendChild(buildSplitOption({
        icon: 'fa-file',
        title: t.title || '新标签',
        desc: t.url || '',
        url: t.url,
      }));
    });
  }

  modal.classList.add('show');
}

function buildSplitOption(opt) {
  const el = document.createElement('div');
  el.className = 'split-option';
  el.innerHTML = `
    <i class="fas ${opt.icon}"></i>
    <div class="split-option-text">
      <div class="split-option-title">${escapeHtml(opt.title)}</div>
      <div class="split-option-desc">${escapeHtml(opt.desc || '')}</div>
    </div>`;
  el.onclick = () => {
    const tab = getActiveTab();
    if (tab) setSplit(tab, opt.url);
  };
  return el;
}

function closeSplitModal() {
  const modal = document.getElementById('split-modal');
  if (modal) modal.classList.remove('show');
}

function setSplit(tab, url) {
  if (!tab || !url) return;
  tab.isSplit = true;
  tab.wrapper.classList.remove('single');
  tab.wrapper.classList.add('split');
  tab.splitUrl = url;
  tab.splitWebview.src = url;
  setActivePane(tab, 'split');
  const splitBtn = document.getElementById('nav-split');
  if (splitBtn) splitBtn.classList.add('active');
  renderTabs();
  closeSplitModal();
}

function closeSplit(tab) {
  if (!tab || !tab.isSplit) return;
  tab.isSplit = false;
  tab.wrapper.classList.remove('split');
  tab.wrapper.classList.add('single');
  try { tab.splitWebview.src = 'about:blank'; } catch (e) {}
  tab.splitUrl = '';
  setActivePane(tab, 'main');
  const splitBtn = document.getElementById('nav-split');
  if (splitBtn) splitBtn.classList.remove('active');
  renderTabs();
}

const splitModalCloseBtn = document.getElementById('split-modal-close');
if (splitModalCloseBtn) splitModalCloseBtn.onclick = closeSplitModal;
const splitCancelBtn = document.getElementById('split-cancel');
if (splitCancelBtn) splitCancelBtn.onclick = closeSplitModal;
const splitCustomUrlBtn = document.getElementById('split-custom-url');
if (splitCustomUrlBtn) {
  splitCustomUrlBtn.onclick = async () => {
    const input = await mbPrompt('请输入要在副窗格打开的网址', 'https://', 'https://example.com');
    if (!input) return;
    let url = input.trim();
    if (!url) return;
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
    const tab = getActiveTab();
    if (tab) setSplit(tab, url);
  };
}
const splitModalEl = document.getElementById('split-modal');
if (splitModalEl) {
  splitModalEl.addEventListener('click', (e) => {
    if (e.target === splitModalEl) closeSplitModal();
  });
}

// ============================================================
// 工具栏
// ============================================================
function bindToolbar() {
  const navBack = document.getElementById('nav-back');
  if (navBack) navBack.onclick = () => {
    const wv = getActiveWebview();
    if (!wv) return;
    try { if (typeof wv.goBack === 'function') wv.goBack(); } catch (e) {}
  };

  const navForward = document.getElementById('nav-forward');
  if (navForward) navForward.onclick = () => {
    const wv = getActiveWebview();
    if (!wv) return;
    try { if (typeof wv.goForward === 'function') wv.goForward(); } catch (e) {}
  };

  const navReload = document.getElementById('nav-reload');
  if (navReload) navReload.onclick = () => {
    const wv = getActiveWebview();
    if (!wv) return;
    try {
      if (typeof wv.reload === 'function') { wv.reload(); return; }
      const currentSrc = wv.src || HOME_URL;
      wv.src = 'about:blank';
      setTimeout(() => { wv.src = currentSrc; }, 50);
    } catch (e) {}
  };

  const navHome = document.getElementById('nav-home');
  if (navHome) navHome.onclick = () => {
    const wv = getActiveWebview();
    if (!wv) return;
    wv.src = HOME_URL;
  };

  const navGo = document.getElementById('nav-go');
  const navUrl = document.getElementById('nav-url');
  const doNavigate = () => {
    const url = navUrl.value.trim();
    const wv = getActiveWebview();
    if (!url || !wv) return;
    const finalUrl = /^https?:\/\//i.test(url) ? url : 'https://' + url;
    wv.src = finalUrl;
  };
  if (navGo) navGo.onclick = doNavigate;
  if (navUrl) {
    navUrl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') doNavigate();
    });
  }

  const navSplit = document.getElementById('nav-split');
  if (navSplit) navSplit.onclick = () => toggleSplit();
}

// ============================================================
// 主进程新窗口 → 新建标签
// ============================================================
if (window.api.onOpenInWebview) {
  window.api.onOpenInWebview((url) => {
    if (!url) return;
    console.log('[MB] 新建标签打开:', url);
    createTab(url);
  });
}

// ============================================================
// 快捷键面板
// ============================================================
const shortcutModal = document.getElementById('shortcut-modal');
const shortcutClose = document.getElementById('shortcut-close');
if (shortcutClose) shortcutClose.onclick = () => shortcutModal.classList.remove('show');
if (shortcutModal) {
  shortcutModal.addEventListener('click', (e) => {
    if (e.target === shortcutModal) shortcutModal.classList.remove('show');
  });
}

// ============================================================
// 快捷键
// ============================================================
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey && !e.shiftKey && e.key === '/') {
    e.preventDefault();
    shortcutModal?.classList.toggle('show');
    return;
  }
  if (e.ctrlKey && e.shiftKey && (e.key === 'D' || e.key === 'd')) {
    e.preventDefault();
    toggleSplit();
    return;
  }
  if (e.ctrlKey && !e.shiftKey && (e.key === 't' || e.key === 'T')) {
    e.preventDefault();
    createTab();
    return;
  }
  if (e.ctrlKey && !e.shiftKey && (e.key === 'w' || e.key === 'W')) {
    e.preventDefault();
    if (activeTabId) closeTab(activeTabId);
    return;
  }
  if (e.ctrlKey && !e.shiftKey && (e.key === 'l' || e.key === 'L')) {
    e.preventDefault();
    document.getElementById('nav-url')?.focus();
    return;
  }
});

// ============================================================
// 退出登录
// ============================================================
const logoutBtn = document.getElementById('logout-btn');
if (logoutBtn) {
  logoutBtn.onclick = async () => {
    if (!(await mbConfirm('确定退出 MoonBazaar 登录？\n\n会清除 moonbazaar.xyz 的所有 Cookie，下次打开主页需要重新登录。', { title: '退出登录', okText: '退出登录', danger: true }))) return;

    const resultEl = document.getElementById('logout-result');
    logoutBtn.disabled = true;
    logoutBtn.innerHTML = '<i class="fas fa-spinner fa-spin mr-1"></i>清除中...';
    resultEl.innerHTML = '';

    try {
      const res = await window.api.clearCookiesForDomain('moonbazaar.xyz');
      if (res.success) {
        resultEl.innerHTML = `<span class="text-green-600">✅ 已退出登录，清除了 ${res.removed} 个 Cookie</span>`;
        try {
          document.querySelectorAll('mb-webview').forEach(wv => {
            try { wv.reload(); } catch (e) {}
          });
        } catch (e) {}
      } else {
        resultEl.innerHTML = `<span class="text-red-500">❌ ${escapeHtml(res.error || '清除失败')}</span>`;
      }
    } catch (e) {
      resultEl.innerHTML = `<span class="text-red-500">❌ ${escapeHtml(e.message)}</span>`;
    }

    logoutBtn.disabled = false;
    logoutBtn.innerHTML = '<i class="fas fa-sign-out-alt mr-1"></i>退出 MoonBazaar 登录';
  };
}

// ============================================================
// 语言切换
// ============================================================
function bindLanguageSelector() {
  const langSelect = document.getElementById('lang-select');
  if (!langSelect) return;
  langSelect.onchange = (e) => {
    // 只改草稿，不提前应用语言；保存设置后由主进程 language-changed 事件统一刷新
    setSettingDraft('language', e.target.value);
  };
}

if (window.api.onLanguageChanged) {
  window.api.onLanguageChanged((lang) => {
    if (lang && lang !== currentLang) {
      currentLang = lang;
      applyLanguage();
    }
  });
}

setTimeout(bindLanguageSelector, 200);

// ============================================================
// 启动：检查激活 + 加载成就 + 补拉代理状态
// ============================================================
(async () => {
  try {
    const res = await window.api.checkLicense();
    if (res && res.activated) {
      cache.isPremium = true;
      cache.premiumLevel = res.level;
      updatePremiumUI(true, res.level);
      tryUnlockAchievement('premium_buyer');
    }
  } catch (e) {
    console.error('检查激活失败:', e);
  }

  try {
    const achRes = await window.api.getAchievements();
    if (achRes && achRes.achievements && achRes.achievements.length > 0) {
      const badge = document.getElementById('ach-badge');
      if (badge) {
        badge.style.display = 'inline-block';
        badge.textContent = achRes.achievements.length;
      }
    }
  } catch (e) {}

  try {
    if (window.api.getProxyStatus) {
      const st = await window.api.getProxyStatus();
      if (st && st.hasProxy) updateProxyUI(st);
    }
  } catch (e) {}
})();

function startProxyMonitor() {
  // 代理 UI 由主进程推送更新，这里留空即可
}
// ============================================================
// v1.0.19 多账号 / 封禁 / 站点数据 / 游戏安全 / 完整性 UI
// 所有顶层绑定均先检查元素存在，避免静默失效；启动末尾打自检日志
// ============================================================
const mbV1019 = {
  txOffset: 0,
  ban: null,
  integrity: null,
};

function mbOn(id, event, fn) {
  const el = document.getElementById(id);
  if (el) el.addEventListener(event, fn);
  else console.warn('[v1.0.19] 缺失元素:', id);
}

function mbSetText(id, text) {
  const el = document.getElementById(id);
  if (el) el.textContent = text;
}

function mbShowBanBanner(ban) {
  const box = document.getElementById('site-ban-banner');
  if (!box) return;
  mbV1019.ban = ban;
  if (ban && ban.banned) {
    box.classList.remove('hidden');
    box.textContent = `⛔ 账号已被封禁：${ban.reason || '未提供原因'}${ban.date ? `（封禁日期：${ban.date}）` : ''}。网络层已前置拦截站点请求，请切换账号或申诉。`;
  } else {
    box.classList.add('hidden');
  }
  const nav = document.querySelector('.sidebar-item[data-page="site"]');
  if (nav) {
    nav.style.color = ban && ban.banned ? '#dc2626' : '';
    nav.title = ban && ban.banned ? `已封禁：${ban.reason || '未提供原因'}` : '站点数据';
  }
}

function renderAccountList() {
  const box = document.getElementById('accounts-list');
  if (!box || !window.api?.accountsList) return;
  window.api.accountsList().then(res => {
    if (!res || !res.ok) { box.textContent = '读取账号失败'; return; }
    if (!res.encryption) {
      box.innerHTML = `<div class="text-amber-700 bg-amber-50 border rounded p-3 mb-2">系统加密（safeStorage）当前不可用，已拒绝明文保存账号凭据。</div>`;
    }
    if (!res.accounts.length) {
      box.innerHTML = '<div class="text-slate-400">暂无已保存账号。在内置浏览器登录 moonbazaar.xyz 后点「保存当前浏览器登录」。</div>';
      return;
    }
    box.innerHTML = res.accounts.map(a => {
      const ban = a.ban && a.ban.banned ? `<span class="text-red-600 font-bold ml-2">⛔ 已封禁：${escapeHtml(a.ban.reason || '未提供原因')}</span>` : '';
      return `<div class="flex items-center justify-between border border-slate-200 rounded-lg px-4 py-2.5">
        <div class="min-w-0"><span class="font-bold">${escapeHtml(a.username || '未命名账号')}</span>
          <span class="text-xs text-slate-400 ml-2">${escapeHtml(a.key)}</span>${ban}</div>
        <div class="flex gap-2">
          ${a.isCurrent ? '<span class="text-xs font-bold text-green-600">当前</span>' : `<button class="acc-select text-xs font-bold px-3 py-1 rounded bg-blue-50 text-blue-700 hover:bg-blue-100" data-key="${escapeHtml(a.key)}">切换</button>`}
          <button class="acc-remove text-xs font-bold px-3 py-1 rounded bg-slate-100 text-slate-500 hover:bg-slate-200" data-key="${escapeHtml(a.key)}">移除</button>
        </div>
      </div>`;
    }).join('');
    box.querySelectorAll('.acc-select').forEach(b => {
      b.onclick = async () => {
        const r = await window.api.accountsSelect(b.dataset.key);
        if (r && r.ok) { mbToast('已切换账号，旧任务已取消'); renderAccountList(); renderSiteDashboard(); }
        else mbToast(r?.error || '切换失败', 'error');
      };
    });
    box.querySelectorAll('.acc-remove').forEach(b => {
      b.onclick = async () => {
        const r = await window.api.accountsRemove(b.dataset.key);
        if (r && r.ok) { mbToast('已移除账号'); renderAccountList(); }
      };
    });
  }).catch(e => mbToast('账号列表读取失败: ' + e.message, 'error'));
}

function renderSiteTable(rows) {
  if (!rows || !rows.length) return '<div class="text-slate-400">暂无记录</div>';
  return `<div class="space-y-1 max-h-56 overflow-y-auto">${rows.slice(0, 30).map(r =>
    `<div class="flex justify-between gap-2 border-b border-slate-100 pb-1">
      <span class="truncate">${escapeHtml(r.createdAt || '')} ${escapeHtml(r.typeName || r.description || '')}</span>
      <span class="${r.gain ? 'text-green-600' : 'text-red-500'} font-bold whitespace-nowrap">${r.gain ? '+' : ''}${escapeHtml(r.amount || '0')}</span>
    </div>`).join('')}</div>`;
}

async function renderSiteDashboard({ appendTx = false } = {}) {
  const box = document.getElementById('site-dashboard');
  if (!box || !window.api?.siteDashboard) return;
  const fallback = document.getElementById('site-fallback');
  if (fallback) fallback.classList.add('hidden');
  try {
    const res = await window.api.siteDashboard();
    const d = res.data || {};
    const err = d.errors || {};
    if (res.needsWebview && fallback) {
      fallback.classList.remove('hidden');
      fallback.innerHTML = '站点接口不可用或登录态已失效，请切回「主页」的内置浏览器登录后重试。';
    }
    if (d.account) {
      mbSetText('site-account', `${escapeHtml(d.account.username || '未命名')} · UID ${escapeHtml(d.account.uid || '—')}<br>邮箱 ${escapeHtml(d.account.emailMasked || '—')} · 注册 ${escapeHtml(d.account.registeredAt || '—')}`);
      const accountEl = document.getElementById('site-account');
      if (accountEl) accountEl.innerHTML = `${escapeHtml(d.account.username || '未命名')} · UID ${escapeHtml(d.account.uid || '—')}<br>邮箱 ${escapeHtml(d.account.emailMasked || '—')} · 注册 ${escapeHtml(d.account.registeredAt || '—')}<br>地区 ${escapeHtml(d.account.countryCode || '—')}`;
    } else if (err.account) mbSetText('site-account', err.account);
    mbSetText('site-balance', d.account ? `${d.account.balanceGc || '—'} GC · 地区 ${escapeHtml(d.account.countryCode || '—')}` : (err.account || '—'));
    if (d.transactions) {
      mbV1019.txOffset = d.transactions.rows.length;
      const txEl = document.getElementById('site-tx');
      if (txEl) txEl.innerHTML = `共 ${d.transactions.total} 条 · 已加载 ${d.transactions.rows.length} 条` + renderSiteTable(d.transactions.rows);
      const more = document.getElementById('site-tx-more');
      if (more) more.classList.toggle('hidden', mbV1019.txOffset >= d.transactions.total);
    } else mbSetText('site-tx', err.transactions || '—');
    const wd = d.withdraw;
    const wdEl = document.getElementById('site-withdraw');
    if (wd && wdEl) wdEl.innerHTML = `余额 ${escapeHtml(wd.balanceGc || '—')} GC<br>提现方式：${(wd.methods || []).map(m => escapeHtml(m.name)).join(' / ') || '—'}<br>记录条目提示：${wd.recordHint ?? '—'}`;
    else mbSetText('site-withdraw', err.withdraw || '—');
    const ref = d.referral;
    const refEl = document.getElementById('site-referral');
    if (ref && refEl) refEl.innerHTML = `邀请 ${(ref.items || []).length} 人${ref.hasMore ? '（还有更多）' : ''}<br>自定义码 ${escapeHtml(ref.customCode || '—')}<br>链接 ${escapeHtml(ref.customLink || ref.uidLink || '—')}`;
    else mbSetText('site-referral', err.referral || '—');
    const lot = d.lottery;
    const lotEl = document.getElementById('site-lottery');
    if (lot && lotEl) lotEl.innerHTML = `房间 ${lot.currentPlayers}/${lot.maxPlayers} · 入场 ${lot.entryCost} GC · 奖池 ${lot.prizeGc} GC<br>已加入 ${lot.alreadyJoined ? '是' : '否'} · 自动加入设置 ${lot.autoJoinEnabled ? '开启' : '关闭'}`;
    else mbSetText('site-lottery', err.lottery || '—');
    const cur = await window.api.accountsList();
    const active = (cur.accounts || []).find(a => a.isCurrent);
    mbShowBanBanner(active ? active.ban : null);
  } catch (e) {
    mbSetText('site-account', '站点面板加载失败：' + e.message);
  }
  if (appendTx && window.api.siteTransactions) {
    try {
      const more = await window.api.siteTransactions(100, mbV1019.txOffset);
      if (more && more.ok) {
        const txEl = document.getElementById('site-tx');
        if (txEl) txEl.innerHTML = `共 ${more.data.total} 条 · 已加载 ${mbV1019.txOffset + more.data.rows.length} 条` + renderSiteTable(more.data.rows);
        mbV1019.txOffset += more.data.rows.length;
        const b = document.getElementById('site-tx-more');
        if (b) b.classList.toggle('hidden', mbV1019.txOffset >= more.data.total);
      }
    } catch (e) { mbToast('加载更多流水失败: ' + e.message, 'error'); }
  }
}

function renderIntegrity(state) {
  if (!state) return;
  mbV1019.integrity = state;
  const box = document.getElementById('integrity-state');
  if (box) {
    const ok = state.ok;
    box.innerHTML = `<span class="${ok ? 'text-green-600' : 'text-red-600'} font-bold">${ok ? '✅ 校验通过' : '⚠️ 校验未通过（非阻塞，自动更新已禁用）'}</span>
      <div class="text-xs text-slate-500 mt-1">基线模式：${escapeHtml(state.mode || '')} · 校验时间：${state.checkedAt ? new Date(state.checkedAt).toLocaleString() : '—'}</div>
      ${state.tampered?.length ? `<div class="text-xs text-red-600 mt-1">异常文件：${state.tampered.map(escapeHtml).join(', ')}</div>` : ''}
      ${state.warnings?.length ? `<div class="text-xs text-amber-700 mt-1">${state.warnings.map(escapeHtml).join('; ')}</div>` : ''}`;
  }
  const banner = document.getElementById('integrity-banner');
  if (banner) banner.classList.toggle('hidden', !!state.ok);
  if (!state.ok) mbSetText('integrity-banner-text', `完整性校验未通过（${(state.tampered || []).join(', ') || '基线缺失'}），自动更新已禁用，不影响正常使用`);
}

function renderGameState(state) {
  if (!state) return;
  mbSetText('game-status', `自动模式：${state.running ? '运行中' : '关闭'} · 次数 ${state.spins || 0} · 赢 ${state.wins || 0} · 输 ${state.losses || 0} · 净收益 ${state.netGc || 0} GC${state.stopReason ? ` · 停止原因：${state.stopReason}` : ''}`);
  const log = document.getElementById('game-log');
  if (log && Array.isArray(state.lines) && state.lines.length) {
    log.textContent = state.lines.slice(-60).map(l => `${l.time}  ${l.text}`).join('\n');
    log.scrollTop = log.scrollHeight;
  }
}

mbOn('site-refresh', 'click', () => renderSiteDashboard());
mbOn('site-ban-check', 'click', async () => {
  try {
    const r = await window.api.accountBanCheck();
    if (r && r.ok) { mbShowBanBanner(r.ban); mbToast(r.ban?.banned ? '账号已被封禁，已拦截请求' : '未检测到封禁'); renderSiteDashboard(); }
    else mbToast(r?.error || '检测失败', 'error');
  } catch (e) { mbToast('封禁检测失败: ' + e.message, 'error'); }
});
mbOn('site-tx-more', 'click', () => renderSiteDashboard({ appendTx: true }));
mbOn('accounts-capture', 'click', async () => {
  try {
    const r = await window.api.accountsCapture({});
    if (r && r.ok) { mbToast('已加密保存当前浏览器登录态'); renderAccountList(); renderSiteDashboard(); }
    else mbToast(r?.error || '保存失败', 'error');
  } catch (e) { mbToast('保存失败: ' + e.message, 'error'); }
});
mbOn('accounts-verify', 'click', async () => {
  const r = await window.api.integrityRecheck();
  renderIntegrity(r);
  mbToast(r && r.ok ? '完整性校验通过' : '完整性校验异常，请查看日志', r && r.ok ? 'info' : 'error');
});
mbOn('game-spin-once', 'click', async () => {
  const r = await window.api.gameSpinOnce();
  mbToast(r && r.ok ? '单次抽奖已完成' : (r?.error || '抽奖失败'), r && r.ok ? 'info' : 'error');
  const st = await window.api.gameStatus();
  renderGameState(st);
});
mbOn('game-start', 'click', async () => {
  const ack = document.getElementById('game-risk-ack');
  if (!ack || !ack.checked) { mbToast('请先勾选风险提示，自动模式默认关闭', 'error'); return; }
  const r = await window.api.gameStart({
    stopProfit: Number(document.getElementById('game-profit')?.value) || 0,
    stopLoss: Number(document.getElementById('game-loss')?.value) || 0,
    intervalMs: Number(document.getElementById('game-interval')?.value) || 3000,
    maxSpins: Number(document.getElementById('game-max')?.value) || 20,
    riskAck: 'GAME_AUTOMATION_RISK_V1',
  });
  mbToast(r && r.ok ? '受控自动抽奖已启动' : (r?.error || '启动失败'), r && r.ok ? 'info' : 'error');
  if (r && r.status) renderGameState(r.status);
});
mbOn('game-stop', 'click', async () => { await window.api.gameStop(); mbToast('已手动停止'); });
mbOn('game-export', 'click', async () => { const r = await window.api.gameExportLog(); if (r && r.ok) mbToast('日志已导出'); });
mbOn('game-clear', 'click', async () => { await window.api.gameClearLog(); const st = await window.api.gameStatus(); renderGameState(st); });
mbOn('integrity-recheck', 'click', async () => renderIntegrity(await window.api.integrityRecheck()));
mbOn('integrity-restore', 'click', async () => { const r = await window.api.integrityRestore(); renderIntegrity(r); mbToast('已按当前安装文件刷新本地基线（不代表验证来源真实性）'); });
mbOn('integrity-export', 'click', async () => { const r = await window.api.integrityExportLog(); if (r && r.ok) mbToast('校验日志已导出'); });
mbOn('integrity-banner-recheck', 'click', async () => renderIntegrity(await window.api.integrityRecheck()));
mbOn('integrity-banner-export', 'click', async () => { const r = await window.api.integrityExportLog(); if (r && r.ok) mbToast('校验日志已导出'); });
mbOn('integrity-banner-close', 'click', () => { const b = document.getElementById('integrity-banner'); if (b) b.classList.add('hidden'); });

if (window.api?.onIntegrityStatus) window.api.onIntegrityStatus(renderIntegrity);
if (window.api?.onGameState) window.api.onGameState(renderGameState);
if (window.api?.onGameLog) window.api.onGameLog((line) => {
  const log = document.getElementById('game-log');
  if (log) { log.textContent += `\n${line.time}  ${line.text}`; log.scrollTop = log.scrollHeight; }
});

(async () => {
  try {
    if (window.api?.integrityStatus) renderIntegrity(await window.api.integrityStatus());
    if (window.api?.gameStatus) renderGameState(await window.api.gameStatus());
    if (window.api?.accountsList) {
      const res = await window.api.accountsList();
      const active = (res.accounts || []).find(a => a.isCurrent);
      if (active) mbShowBanBanner(active.ban);
    }
  } catch (e) { console.warn('[v1.0.19] 初始化异常:', e.message); }
  console.log('[v1.0.19] 多账号/站点面板/游戏安全/完整性 UI 自检完成');
})();

// 云端 UI/插件/配置热更新：仅应用已验签的公开 CSS/配置，失败时保持内置默认（无白屏、无完整性告警）
if (window.api && typeof window.api.onUiHotUpdate === 'function') {
  window.api.onUiHotUpdate((bundle) => {
    if (!bundle || !bundle.files) return;
    window.__mbCloudUi = bundle.files;
    const css = bundle.files['chrome-theme.css'];
    if (typeof css === 'string' && css.length < 200000) {
      let el = document.getElementById('mb-cloud-ui-theme');
      if (!el) { el = document.createElement('style'); el.id = 'mb-cloud-ui-theme'; document.head.appendChild(el); }
      el.textContent = css;
    }
    let ann = null;
    try { ann = JSON.parse(bundle.files['announcement.json'] || 'null'); } catch (e) {}
    window.__mbCloudAnnouncement = ann;
  });
}

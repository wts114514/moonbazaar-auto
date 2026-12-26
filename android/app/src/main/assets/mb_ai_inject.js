// ============================================================
// MoonBazaar Helper — WebView 答题注入（移植自桌面端 preload-inject.js）
// 功能：题目提取 / 中文数字与 A-E 选项匹配 / 否定项保护 / 单选多选 / input+change 触发
// 悬浮按钮与答案弹窗不阻挡问卷输入：按钮固定右上角小尺寸，弹窗可关闭且不覆盖当前聚焦输入框
// ============================================================
(function () {
  if (window.__mbAiInjected) return;
  window.__mbAiInjected = true;

  var CN_NUM = { '一':1, '二':2, '两':2, '三':3, '四':4, '五':5, '六':6, '七':7, '八':8, '九':9, '十':10 };
  function parseOrdinal(text) {
    var s = String(text || '');
    var m = s.match(/第\s*([0-9一二两三四五六七八九十]+)\s*(?:个|项|选项|题)/);
    if (m) {
      var v = /^[0-9]+$/.test(m[1]) ? parseInt(m[1], 10) : CN_NUM[m[1]] || 0;
      if (v > 0) return v - 1;
    }
    m = s.match(/(?:选|选择|答案(?:是)?)\s*[「『"'【（(]?\s*([A-Ea-e])/);
    if (m) return m[1].toUpperCase().charCodeAt(0) - 65;
    return -1;
  }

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
  if (!el || el.nodeType !== 1) return false;
  if (el.closest && el.closest('[data-mb-ai-ui="1"]')) return false;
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

  // 0) 中文数字 / A-E 显式指定（A-E 以当前题目选项序号为准）
  var ordinal = parseOrdinal(questionText);
  if (ordinal >= 0 && optIndex === ordinal) score += 260;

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
  if (window.__mbAiActiveInput && document.contains(window.__mbAiActiveInput)) {
    const qEl = findQuestionForElement(window.__mbAiActiveInput);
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

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c];
    });
  }

  function insertAnswerIntoActive(text) {
    var el = window.__mbAiActiveInput;
    if (!el || !document.contains(el)) {
      var act = document.activeElement;
      if (act && /^(TEXTAREA|INPUT)$/.test(act.tagName) && !/^(radio|checkbox|button|submit)$/i.test(act.type || '')) el = act;
    }
    if (!el) return false;
    try {
      if (el.isContentEditable) {
        el.focus(); el.innerText = String(text);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      }
      var proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      var setter = Object.getOwnPropertyDescriptor(proto, 'value');
      if (setter && setter.set) setter.set.call(el, String(text));
      else el.value = String(text);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    } catch (e) { return false; }
  }


  // ============================================================
  // v1.0.1 选区缓存 + 右上角可拖动 AI 工具栏 + 非阻塞弹窗
  // 对齐桌面端：AI 帮我答 / 翻译 / 模板 / 工具箱设置
  // 悬浮按钮固定右上角小尺寸，弹窗可关闭且不覆盖当前聚焦输入框
  // ============================================================
  var lastValidSelection = '';
  var SELECTION_MAX_AGE = 30 * 60 * 1000;
  var lastSelectionAt = 0;

  function readLiveSelection() {
    var wins = [window];
    try {
      var frames = document.querySelectorAll('iframe');
      for (var i = 0; i < frames.length; i++) {
        try { if (frames[i].contentWindow && frames[i].contentDocument) wins.push(frames[i].contentWindow); } catch (e) {}
      }
    } catch (e) {}
    for (var w = 0; w < wins.length; w++) {
      try {
        var sel = wins[w].getSelection ? wins[w].getSelection() : null;
        if (!sel || sel.isCollapsed || !sel.rangeCount) continue;
        var text = String(sel.toString() || '').trim();
        if (text) return text;
      } catch (e) {}
    }
    return '';
  }

  function cacheSelection() {
    var text = readLiveSelection();
    if (text) { lastValidSelection = text; lastSelectionAt = Date.now(); }
    return text;
  }

  function effectiveSelection() {
    var live = cacheSelection();
    if (live) return live;
    if (lastValidSelection && Date.now() - lastSelectionAt < SELECTION_MAX_AGE) return lastValidSelection;
    return '';
  }

  ['mouseup', 'touchend', 'touchstart', 'keyup', 'selectionchange', 'mousedown'].forEach(function (ev) {
    document.addEventListener(ev, function () { cacheSelection(); }, true);
  });

  function popupShow(html) {
    var popup = document.getElementById('mb-ai-popup');
    if (!popup) return;
    popup.innerHTML = html;
    popup.style.display = 'block';
  }

  function popupClose() {
    var popup = document.getElementById('mb-ai-popup');
    if (popup) popup.style.display = 'none';
  }

  function templateList() {
    var raw = (window.MBAndroidBridge && window.MBAndroidBridge.getTemplates)
      ? window.MBAndroidBridge.getTemplates() : '[]';
    var arr = [];
    try { arr = JSON.parse(raw); } catch (e) {}
    if (!Array.isArray(arr)) return [];
    return arr.map(function (t) {
      if (typeof t === 'string') return { title: (t.split(/\r?\n/)[0] || '').trim().slice(0, 30) || '未命名模板', content: t };
      var content = String(t.content || t.text || t.body || '');
      var title = String(t.title || t.name || '').trim() || (content.split(/\r?\n/)[0] || '').trim().slice(0, 30) || '未命名模板';
      return { title: title, content: content };
    });
  }

  function showTemplatePopup() {
    var list = templateList();
    if (!list.length) { popupShow('<b>还没有模板</b><br>请在「答案模板」页添加。'); return; }
    var html = '<div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;"><b>📋 选择模板</b><button id="mb-ai-popup-close" style="margin-left:auto;border:0;background:#e2e8f0;border-radius:6px;padding:2px 8px;cursor:pointer;">✕</button></div>';
    html += '<div style="max-height:30vh;overflow:auto;">' + list.map(function (t, i) {
      return '<div class="mb-ai-tpl" data-idx="' + i + '" style="border:1px solid #e2e8f0;border-radius:8px;padding:8px;margin-bottom:6px;cursor:pointer;">' +
        '<b>' + escapeHtml(t.title) + '</b><div style="font-size:12px;color:#64748b;white-space:pre-wrap;">' + escapeHtml(String(t.content).slice(0, 100)) + '</div></div>';
    }).join('') + '</div>';
    popupShow(html);
    var close = document.getElementById('mb-ai-popup-close');
    if (close) close.onclick = popupClose;
    var items = document.querySelectorAll('.mb-ai-tpl');
    for (var i = 0; i < items.length; i++) {
      items[i].onclick = (function (idx) {
        return function () {
          var t = list[idx];
          popupClose();
          if (!insertAnswerIntoActive(t.content)) popupShow('<b style="color:#b91c1c">请先点击问卷输入框，再选模板</b>');
        };
      })(parseInt(items[i].getAttribute('data-idx'), 10));
    }
  }

  function showToolboxPopup() {
    var sel = effectiveSelection();
    var html = '<div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;"><b>🧰 网页工具箱</b><button id="mb-ai-popup-close" style="margin-left:auto;border:0;background:#e2e8f0;border-radius:6px;padding:2px 8px;cursor:pointer;">✕</button></div>' +
      '<div style="font-size:12px;color:#64748b;margin-bottom:8px;">最近选区：' + escapeHtml(sel ? sel.slice(0, 80) : '（无）') + '</div>' +
      '<div style="display:flex;gap:6px;flex-wrap:wrap;">' +
      '<button id="mb-tb-copy" style="border:0;background:#2993c7;color:#fff;border-radius:6px;padding:6px 10px;cursor:pointer;">复制选中文字</button>' +
      '<button id="mb-tb-extract" style="border:0;background:#154963;color:#fff;border-radius:6px;padding:6px 10px;cursor:pointer;">提取题目</button>' +
      '<button id="mb-tb-match" style="border:0;background:#8b5cf6;color:#fff;border-radius:6px;padding:6px 10px;cursor:pointer;">匹配选项</button>' +
      '<button id="mb-tb-clear" style="border:0;background:#e2e8f0;color:#334155;border-radius:6px;padding:6px 10px;cursor:pointer;">清遮罩</button>' +
      '</div><div id="mb-tb-result" style="margin-top:8px;font-size:12px;color:#334155;white-space:pre-wrap;"></div>';
    popupShow(html);
    var close = document.getElementById('mb-ai-popup-close');
    if (close) close.onclick = popupClose;
    var res = document.getElementById('mb-tb-result');
    function say(s) { if (res) res.textContent = s; }
    document.getElementById('mb-tb-copy').onclick = function () {
      var text = effectiveSelection() || (document.body.innerText || '').slice(0, 2000);
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { say('已复制 ' + text.length + ' 字'); });
      else say('复制不可用：' + text.slice(0, 60));
    };
    document.getElementById('mb-tb-extract').onclick = function () { say(formatQuestionsForResult(extractQuestions())); };
    document.getElementById('mb-tb-match').onclick = function () {
      var answer = effectiveSelection();
      if (!answer) { say('请先选中一段答案文字'); return; }
      var r = autoSelectOptionForAnswer(answer);
      say(r.ok ? '已选择：' + (r.option ? r.option.text : '') : ('未匹配：' + (r.reason || '匹配度不足')));
    };
    document.getElementById('mb-tb-clear').onclick = function () {
      var vw = window.innerWidth, vh = window.innerHeight, n = 0;
      var all = document.querySelectorAll('body *');
      for (var i = 0; i < all.length; i++) {
        var el = all[i];
        if (el.closest && el.closest('[data-mb-ai-ui="1"]')) continue;
        try {
          var cs = window.getComputedStyle(el);
          if (cs.position !== 'fixed' && cs.position !== 'absolute') continue;
          var z = parseInt(cs.zIndex, 10);
          if (!isFinite(z) || z < 30) continue;
          var r = el.getBoundingClientRect();
          if (r.width >= Math.max(240, vw * 0.35) && r.height >= Math.max(160, vh * 0.25)) {
            el.style.setProperty('display', 'none', 'important'); n++;
          }
        } catch (e) {}
      }
      say('已隐藏 ' + n + ' 个遮挡层');
    };
  }

  function buildAiToolbar() {
    if (document.getElementById('mb-ai-toolbar')) return;
    var bar = document.createElement('div');
    bar.id = 'mb-ai-toolbar';
    bar.setAttribute('data-mb-ai-ui', '1');
    bar.style.cssText = 'position:fixed;top:8px;right:8px;z-index:2147483000;display:flex;gap:6px;align-items:center;' +
      'background:rgba(20,40,60,.88);color:#fff;padding:6px 8px;border-radius:10px;font:12px/1.2 sans-serif;' +
      'box-shadow:0 2px 10px rgba(0,0,0,.25);touch-action:none;';
    var defs = [
      ['AI 帮我答', '#2b7de9', function () {
        var sel = effectiveSelection();
        if (!sel) { popupShow('<b>请先用鼠标/长按选中题目文字，再点「AI 帮我答」</b>'); return; }
        popupShow('<b>题目</b><br>' + escapeHtml(sel) + '<br><span style="color:#64748b">正在请求云端 AI…</span>');
        if (window.MBAndroidBridge && window.MBAndroidBridge.requestAI) {
          window.MBAndroidBridge.requestAI(JSON.stringify({ text: sel, selection: sel }));
        } else popupShow('<b style="color:#b91c1c">原生 AI 桥未就绪</b>');
      }],
      ['翻译', '#8b5cf6', function () {
        var sel = effectiveSelection();
        if (!sel) { popupShow('<b>请先选中要翻译的文字，再点「翻译」</b>'); return; }
        popupShow('<b>🌐 正在翻译</b><br>' + escapeHtml(sel));
        if (window.MBAndroidBridge && window.MBAndroidBridge.requestTranslate) {
          window.MBAndroidBridge.requestTranslate(JSON.stringify({ text: sel }));
        } else popupShow('<b style="color:#b91c1c">原生翻译桥未就绪</b>');
      }],
      ['模板', '#22c55e', showTemplatePopup],
      ['工具箱', '#59a21a', showToolboxPopup],
    ];
    defs.forEach(function (d) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = d[0];
      btn.setAttribute('data-mb-ai-action', d[0]);
      btn.style.cssText = 'border:0;background:' + d[1] + ';color:#fff;padding:5px 9px;border-radius:6px;font-weight:700;cursor:pointer;';
      btn.addEventListener('mousedown', function () { cacheSelection(); }, true);
      btn.addEventListener('touchstart', function () { cacheSelection(); }, true);
      btn.onclick = d[2];
      bar.appendChild(btn);
    });
    var close = document.createElement('button');
    close.type = 'button'; close.textContent = '✕';
    close.style.cssText = 'border:0;background:transparent;color:#fff;font-size:14px;cursor:pointer;';
    close.onclick = popupClose;
    bar.appendChild(close);
    document.body.appendChild(bar);

    // 可拖动（仅拖动工具栏背景，不影响按钮点击与问卷输入）
    var sx = 0, sy = 0, ox = 0, oy = 0, dragging = false;
    bar.addEventListener('touchstart', function (e) {
      if (e.target !== bar) return;
      dragging = true; sx = e.touches[0].clientX; sy = e.touches[0].clientY;
      ox = bar.offsetLeft; oy = bar.offsetTop;
    }, { passive: true });
    bar.addEventListener('touchmove', function (e) {
      if (!dragging) return;
      bar.style.left = Math.max(0, Math.min(window.innerWidth - 120, ox + e.touches[0].clientX - sx)) + 'px';
      bar.style.top = Math.max(0, Math.min(window.innerHeight - 50, oy + e.touches[0].clientY - sy)) + 'px';
      bar.style.right = 'auto';
    }, { passive: true });
    bar.addEventListener('touchend', function () { dragging = false; });

    var popup = document.createElement('div');
    popup.id = 'mb-ai-popup';
    popup.setAttribute('data-mb-ai-ui', '1');
    popup.style.cssText = 'position:fixed;left:8px;right:8px;bottom:8px;max-height:42vh;overflow:auto;z-index:2147482999;' +
      'background:#fff;color:#18222c;border:1px solid #cbd5e1;border-radius:12px;padding:12px;' +
      'box-shadow:0 4px 20px rgba(0,0,0,.25);font:14px/1.5 sans-serif;display:none;';
    document.body.appendChild(popup);
  }

  window.MBAI = {
    extractQuestions: function () { return extractQuestions().map(function (q) {
      return { index: q.index, text: q.text, type: q.type, options: q.options.map(function (o) { return o.text; }) };
    }); },
    getSelectionText: function () { return effectiveSelection(); },
    autoSelectOptionForAnswer: function (answer) {
      var r = autoSelectOptionForAnswer(answer);
      return { ok: r.ok, reason: r.reason || '', score: r.score || 0,
        question: r.question ? r.question.text : '', option: r.option ? r.option.text : '' };
    },
    onAnswer: function (answer) {
      var chosen = autoSelectOptionForAnswer(answer);
      var inserted = chosen.ok ? false : insertAnswerIntoActive(answer);
      popupShow('<b>AI 回答</b><br>' + escapeHtml(answer) +
        '<br><span style="color:' + (chosen.ok ? '#15803d' : '#64748b') + '">' +
        (chosen.ok ? '已自动勾选：' + escapeHtml(chosen.option) + '（' + Math.round(chosen.score) + ' 分）' :
          (inserted ? '已插入输入框' : '请手动复制或填写')) + '</span>');
      return JSON.stringify({ selected: !!chosen.ok, inserted: inserted, option: chosen.option || '' });
    },
    onTranslate: function (text) {
      var inserted = insertAnswerIntoActive(text);
      popupShow('<b>🌐 翻译结果</b><br>' + escapeHtml(text) +
        '<br><span style="color:#64748b">' + (inserted ? '已插入当前输入框' : '请手动复制或填写') + '</span>');
      return JSON.stringify({ inserted: inserted });
    },
    showError: function (msg) { popupShow('<b style="color:#b91c1c">请求失败</b><br>' + escapeHtml(msg)); },
    setTemplate: function (text) { window.__mbAiTemplate = String(text || ''); },
    insertTemplate: function () { return insertAnswerIntoActive(window.__mbAiTemplate || ''); }
  };

  document.addEventListener('focusin', function (e) {
    var t = e.target;
    if (t && /^(TEXTAREA|INPUT)$/.test(t.tagName) && !/^(radio|checkbox|button|submit)$/i.test(t.type || '')) window.__mbAiActiveInput = t;
  }, true);
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (t && (t.isContentEditable || /^(TEXTAREA|INPUT)$/.test(t.tagName))) window.__mbAiActiveInput = t;
  }, true);

  function boot() { buildAiToolbar(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();

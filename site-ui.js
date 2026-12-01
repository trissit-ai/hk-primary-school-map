/*!
 * site-ui.js — 全站共用 UI（繁简切换 + 课文子页 K歌/朗读）
 *
 * 部署：仓库根目录；由 work/tools/inject_site_ui.py 幂等注入到 23 个页面。
 * 简繁字典：vendor/opencc.cn2t.js（OpenCC-JS 1.0.5 UMD，仓库本地自带，不依赖外部 CDN）。
 * 默认简体；点「繁体」时才懒加载字典，简体访客零额外下载。
 * 选择存 localStorage，同源跨页共用。
 *
 * 【2026-12-01 状态】题 3 选项未获 Tris 回答，按推荐值 A 执行，待复核：
 *   K歌 = 现有播放器；朗读 = 浏览器 SpeechSynthesis 逐行读课文正文；
 *   占位页按钮如实禁用；系统无粤语语音时退化为普通话并在页面提示，不假装粤语。
 * 逐字 KTV 字幕（#lyric / #subBand）刻意不转换，避免破坏按字符索引对齐的时间轴。
 */
(function () {
  'use strict';

  var KEY = 'hkmap-zh-variant';
  var me = document.currentScript;
  var base = (me && me.src) ? me.src : location.href;
  var DICT = new URL('vendor/opencc.cn2t.js', base).href;

  /* 不参与转换的节点：脚本/样式/表单/SVG + 逐字字幕 + 统计占位 */
  var SKIP = 'script,style,noscript,textarea,svg,iframe,object,embed,canvas,template,' +
    '#audioB64,#calibOut,#lyric,#subBand,#idleHint,' +
    '#busuanzi_container_page_pv,#busuanzi_container_site_uv';

  var mode = 'hans';
  try { if (localStorage.getItem(KEY) === 'hant') mode = 'hant'; } catch (e) {}
  var conv = null, loading = false, applying = false;
  var origTitle = document.title;

  /* ---------- 通用小工具 ---------- */
  function skipped(n) {
    var p = n.parentNode;
    while (p) {
      if (p.nodeType === 1 && p.matches && p.matches(SKIP)) return true;
      p = p.parentNode;
    }
    return false;
  }
  function eachText(root, fn) {
    if (!root) return;
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null, false), n;
    while ((n = w.nextNode())) { if (!skipped(n)) fn(n); }
  }
  function toHant(n) {
    var cur = n.nodeValue;
    if (!cur || !cur.trim() || !conv) return;
    if (n.__hkConv === cur) return;                 // 已是本次转换结果，避免反复触发
    var t = conv(cur);
    if (t === cur) return;
    n.__hkOrig = cur; n.__hkConv = t; n.nodeValue = t;
  }
  function applyAll() {
    if (!conv) return;
    applying = true;
    try {
      eachText(document.body, toHant);
      document.title = conv(origTitle);
    } finally { applying = false; }
  }
  function restoreAll() {
    applying = true;
    try {
      eachText(document.body, function (n) {
        // 只还原仍是我们写入的繁体串的节点；被播放器/JS 改过的节点不动，避免破坏状态
        if (n.__hkConv !== undefined && n.nodeValue === n.__hkConv) {
          n.nodeValue = n.__hkOrig;
          delete n.__hkConv; delete n.__hkOrig;
        }
      });
      document.title = origTitle;
    } finally { applying = false; }
  }
  function loadDict(cb) {
    if (conv) { cb(); return; }
    if (loading) { pending.push(cb); return; }
    loading = true;
    var s = document.createElement('script');
    s.src = DICT; s.async = true;
    s.onload = function () {
      try {
        var raw = window.OpenCC.Converter({ from: 'cn', to: 'hk' });
        // 香港用字为准；出版社正式名称是「啟思」，OpenCC hk 默认给异体「啓思」，统一修正
        conv = function (x) { return raw(x).replace(/啓/g, '啟'); };
      } catch (e) { conv = null; }
      loading = false; cb(); flushPending();
    };
    s.onerror = function () { loading = false; conv = null; cb(); flushPending(); };
    document.head.appendChild(s);
  }
  var pending = [];
  function flushPending() { var a = pending.splice(0); a.forEach(function (f) { f(); }); }

  /* 动态内容（抽屉说明、课堂提示、目录卡片等）也跟着转换；
     逐字字幕在 SKIP 里，不受影响。 */
  if (window.MutationObserver) {
    var mo = new MutationObserver(function (muts) {
      if (applying || mode !== 'hant' || !conv) return;
      applying = true;
      try {
        muts.forEach(function (m) {
          if (m.type === 'characterData') {
            if (!skipped(m.target)) toHant(m.target);
          } else if (m.addedNodes) {
            for (var i = 0; i < m.addedNodes.length; i++) {
              var n = m.addedNodes[i];
              if (n.nodeType === 3) { if (!skipped(n)) toHant(n); }
              else if (n.nodeType === 1) eachText(n, toHant);
            }
          }
        });
      } finally { applying = false; }
    });
    mo.observe(document.body, { childList: true, subtree: true, characterData: true });
  }

  /* ---------- 样式（中性半透明，深/浅背景都能读） ---------- */
  var css = '' +
    '.hkui-wrap{display:inline-flex;align-items:center;gap:6px;flex:0 0 auto;color:inherit}' +
    /* 根首站顶栏是深蓝灰，继承 body 的深色字会看不清；固定浮层用深底白字 */
    '.hkui-fixed{position:fixed;right:14px;top:14px;z-index:9998;padding:5px;' +
      'border:1px solid rgba(255,255,255,.34);border-radius:999px;color:#F2F6FA;' +
      'background:rgba(24,34,44,.78);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}' +
    '.hkui-fixed .hkui-group{border-color:rgba(255,255,255,.42)}' +
    '.hkui-fixed .hkui-group button.on{background:rgba(255,255,255,.22)}' +
    '.hkui-group{display:inline-flex;align-items:center;gap:2px;flex:0 0 auto;white-space:nowrap;' +
      'border:1px solid rgba(128,128,128,.5);border-radius:999px;padding:2px;' +
      'font:400 13px/1 -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif}' +
    '.hkui-group button{font:inherit;color:inherit;background:transparent;border:0;' +
      'border-radius:999px;padding:6px 10px;cursor:pointer;opacity:.75;white-space:nowrap}' +
    '.hkui-group button.on{opacity:1;font-weight:600;background:rgba(128,128,128,.32)}' +
    '.hkui-group button:disabled{opacity:.4;cursor:not-allowed}' +
    '.hkui-toast{position:fixed;left:50%;top:70px;z-index:10000;' +
      'transform:translateX(-50%) translateY(-8px);max-width:88vw;text-align:center;' +
      'background:rgba(20,20,20,.9);color:#fff;border-radius:999px;padding:9px 16px;' +
      'font:400 13px/1.5 -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;' +
      'opacity:0;pointer-events:none;transition:opacity .25s,transform .25s}' +
    '.hkui-toast.show{opacity:1;transform:translateX(-50%) translateY(0)}' +
    '@media (max-width:720px){' +
      '.hkui-group button{padding:5px 7px;font-size:12px}' +
      '.hkui-wrap{gap:4px}' +
      'body[data-hkui-player] .right > .hkui-wrap{position:fixed;top:64px;right:8px;' +
        'z-index:9998;padding:4px;border-radius:999px;background:rgba(128,128,128,.18)}' +
    '}';
  var st = document.createElement('style');
  st.textContent = css;
  document.head.appendChild(st);

  var toastEl = null, toastTimer = null;
  function hint(msg) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'hkui-toast';
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 3200);
  }

  /* ---------- 控件 ---------- */
  function mkGroup(cls, items, onChange, initial) {
    var g = document.createElement('div');
    g.className = 'hkui-group ' + cls;
    g.setAttribute('role', 'group');
    items.forEach(function (it) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = it.label;
      b.setAttribute('data-v', it.value);
      b.setAttribute('aria-label', it.aria || it.label);
      if (it.value === initial) b.classList.add('on');
      b.addEventListener('click', function () {
        if (b.disabled) return;
        Array.prototype.forEach.call(g.children, function (x) { x.classList.remove('on'); });
        b.classList.add('on');
        onChange(it.value);
      });
      g.appendChild(b);
    });
    g.sync = function (v) {
      Array.prototype.forEach.call(g.children, function (b) {
        b.classList.toggle('on', b.getAttribute('data-v') === v);
      });
    };
    return g;
  }

  function lessonLines() {
    // 01 成品页主脚本的顶层 const TIMELINE 在同一全局词法环境，可直接引用
    try {
      if (typeof TIMELINE !== 'undefined' && TIMELINE.length)
        return TIMELINE.map(function (x) { return x.text; });
    } catch (e) {}
    // 兜底：注入脚本写入的 JSON，避免依赖脚本顺序
    var el = document.getElementById('hkLessonLines');
    if (el) { try { var a = JSON.parse(el.textContent); if (a && a.length) return a; } catch (e) {} }
    return [];
  }

  function speak(lines) {
    if (!('speechSynthesis' in window) || !window.SpeechSynthesisUtterance) {
      hint('此浏览器不支持语音朗读'); return;
    }
    var sy = window.speechSynthesis;
    sy.cancel();
    var voices = sy.getVoices() || [];
    var yue = voices.filter(function (v) { return /HK|yue/i.test(v.lang); });
    var zh = voices.filter(function (v) { return /^zh/i.test(v.lang); });
    var pick = yue[0] || zh[0] || null;
    lines.forEach(function (t) {
      var u = new SpeechSynthesisUtterance(t);
      if (pick) { u.voice = pick; u.lang = pick.lang; }
      else u.lang = 'zh-CN';
      u.rate = 0.86;
      sy.speak(u);
    });
    if (!pick) hint('系统没有中文语音，朗读可能没有声音');
    else if (!/HK|yue/i.test(pick.lang)) hint('系统没有粤语语音，已用普通话朗读课文');
  }

  function mount() {
    var right = document.querySelector('header.nav .right');      // 01 成品页
    var pill = document.querySelector('.navpill');                // 工具09 目录页 / 20 个占位页
    var host = right || pill;
    var wrap = document.createElement('div');
    wrap.className = 'hkui-wrap' + (host ? '' : ' hkui-fixed');

    /* 1) 繁简切换：23 页都有 */
    var zhGroup = mkGroup('hkui-zh',
      [{ label: '简体', value: 'hans', aria: '切换为简体中文' },
       { label: '繁体', value: 'hant', aria: '切换为繁体中文' }],
      function (v) {
        mode = v;
        try { localStorage.setItem(KEY, v); } catch (e) {}
        if (v === 'hant') {
          loadDict(function () {
            if (conv) applyAll();
            else { hint('繁体字典加载失败，已保持简体'); mode = 'hans'; zhGroup.sync('hans'); }
          });
        } else restoreAll();
      }, mode);
    wrap.appendChild(zhGroup);

    /* 2) K歌 / 朗读：仅 21 个课文子页 */
    var isLesson = /\/tool09\/\d+_[^\/]+\/index\.html$/.test(location.pathname) ||
                   /\/tool09\/\d+_[^\/]+\/$/.test(location.pathname);
    if (isLesson) {
      var lines = lessonLines();
      var ready = lines.length > 0;
      var modeGroup = mkGroup('hkui-mode',
        [{ label: 'K歌', value: 'k', aria: 'K歌跟唱模式' },
         { label: '朗读', value: 'r', aria: '朗读课文模式' }],
        function (v) {
          if (!ready) return;
          if (v === 'k') {
            if ('speechSynthesis' in window) window.speechSynthesis.cancel();
          } else speak(lines);
        }, 'k');
      if (!ready) {
        Array.prototype.forEach.call(modeGroup.children, function (b) { b.disabled = true; });
        modeGroup.children[0].title = '歌曲待生成，本页尚未上线 K歌';
        modeGroup.children[1].title = '待权威课文全文，暂不能朗读';
      }
      wrap.appendChild(modeGroup);
    }

    if (host) host.appendChild(wrap);       // 追加到末尾，不破坏「HOME 键最左」规范
    else document.body.appendChild(wrap);   // 根首站：固定右上角

    if (mode === 'hant') loadDict(function () { if (conv) applyAll(); });
  }

  /* 注入点固定在 </body> 前，body 已存在，直接挂载；
     不再等 DOMContentLoaded —— 目录页的两个阻塞式 CDN <script> 会把它拖后。 */
  if (document.body) mount();
  else {
    var bootTimer = setInterval(function () {
      if (document.body) { clearInterval(bootTimer); mount(); }
    }, 16);
  }
})();

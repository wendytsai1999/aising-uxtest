// 作業三 UX 評估：後台使用紀錄＋任務列（只在網址帶 ?pid=受試者編號 時啟動）
// 記錄：每頁停留時間、點擊順序（動線）、點了哪些功能、每題任務的開始／完成／跳過。
// 不記錄：歌聲、打字內容、姓名、IP。
// 用法：給受試者的連結＝ index.html?pid=P01。編號存在這台電腦的瀏覽器，換頁後沿用。
// 結束測試：任一頁網址加 ?pid=end，停止記錄並清掉任務進度。
// 備用：網址加 ?uxexport=1 會下載這台電腦上的紀錄備份。
(function () {
  'use strict';

  // ★ 部署 Google Apps Script 後，把網址貼在這裡
  var ENDPOINT = 'https://script.google.com/macros/s/AKfycbwq59Uk3bW0R1u7TKDUNHHm54mHs3ts8i7kIv-UEz0Up6YjkKZx0yG-lH0YzpRbRRMU/exec';
  // ★ 全部任務做完後要受試者去填的問卷網址（Google 表單的「預先填入」連結）
  //   {pid} 會換成受試者編號，{page} 會換成他做任務時停最久的頁面；空白就只顯示「請回到問卷」
  var FORM_URL = 'https://docs.google.com/forms/d/e/1FAIpQLSdXn1fHklVd2qBqAknToALQThTKSZiIUQ30xeTeZ-cs3ysndA/viewform?usp=pp_url&entry.619108452={pid}&entry.818475673={page}';

  // 任務文字（給目標，不給步驟）
  var TASKS = [
    '你想練〈倒帶〉，但不確定自己唱不唱得上去。請讓網站告訴你，這首歌該怎麼唱才適合你。',
    '用伴奏、Key 比原調低一個，從副歌開始唱〈倒帶〉，唱完拿到 AI 的評分。',
    '把這次唱的歌存到電腦，要伴奏版，不要有原唱。',
    '你之前唱過兩次〈愛如潮水〉，想知道自己有沒有進步。'
  ];

  var PID_KEY = 'aising.ux.pid';
  var SID_KEY = 'aising.ux.sid';
  var TASK_KEY = 'aising.ux.task';       // 目前第幾題：-1＝還沒開始，0..3，4＝全部做完
  var BACKUP_KEY = 'aising.ux.backup';
  var DWELL_KEY = 'aising.ux.dwell';     // 做任務期間，每頁畫面看得到的累計毫秒（給問卷第 1 題用）
  var PAGE_NAME = { index: '登入頁', home: '首頁', practice: '練唱頁', report: '報告頁', records: '紀錄頁' };

  var params = new URLSearchParams(location.search);
  var pidParam = params.get('pid');
  try {
    if (pidParam === 'end') {
      localStorage.removeItem(PID_KEY); localStorage.removeItem(TASK_KEY); localStorage.removeItem(DWELL_KEY); sessionStorage.removeItem(SID_KEY);
      return;
    }
    if (pidParam && pidParam !== localStorage.getItem(PID_KEY)) {
      localStorage.setItem(PID_KEY, pidParam);
      localStorage.setItem(TASK_KEY, '-1'); // 新的受試者：任務從頭開始
      localStorage.removeItem(DWELL_KEY);
    }
  } catch (e) { /* 私密模式等情況 */ }
  var pid = null;
  try { pid = localStorage.getItem(PID_KEY); } catch (e) { /* 略過 */ }
  if (!pid) return; // 沒有編號＝一般瀏覽，不記錄

  // 頁面最上方留一條給任務列（fit.js 會看這個 class，把整頁往下移、縮放時把它算進去）
  var BAR_H = 64;
  document.documentElement.classList.add('has-uxbar');

  var sid;
  try {
    sid = sessionStorage.getItem(SID_KEY);
    if (!sid) { sid = Date.now().toString(36) + Math.random().toString(36).slice(2, 6); sessionStorage.setItem(SID_KEY, sid); }
  } catch (e) { sid = 'nosession'; }

  function getTask() { try { var n = parseInt(localStorage.getItem(TASK_KEY), 10); return isNaN(n) ? -1 : n; } catch (e) { return -1; } }
  function setTask(n) { try { localStorage.setItem(TASK_KEY, String(n)); } catch (e) { /* 略過 */ } }

  var page = (location.pathname.split('/').pop() || 'index.html').replace('.html', '') || 'index';
  var queue = [];
  var seq = 0;
  var enterAt = Date.now();
  var visibleMs = 0;
  var visibleSince = document.visibilityState === 'visible' ? enterAt : null;

  function log(type, extra) {
    var t = getTask();
    var ev = { seq: ++seq, t: new Date().toISOString(), page: page, type: type, task: t >= 0 && t < TASKS.length ? 'T' + (t + 1) : '' };
    if (extra) for (var k in extra) ev[k] = extra[k];
    queue.push(ev);
    if (queue.length >= 20) flush(false);
  }

  function flush(leaving) {
    if (!queue.length) return;
    var body = JSON.stringify({ pid: pid, sid: sid, events: queue });
    queue = [];
    backup(body);
    if (!ENDPOINT) return;
    var sent = false;
    if (navigator.sendBeacon) {
      try { sent = navigator.sendBeacon(ENDPOINT, new Blob([body], { type: 'text/plain;charset=utf-8' })); } catch (e) { sent = false; }
    }
    if (!sent) {
      try { fetch(ENDPOINT, { method: 'POST', mode: 'no-cors', keepalive: leaving, headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: body }); } catch (e) { /* 略過 */ }
    }
  }

  function backup(body) {
    try {
      var old = JSON.parse(localStorage.getItem(BACKUP_KEY) || '[]');
      old.push(body);
      localStorage.setItem(BACKUP_KEY, JSON.stringify(old.slice(-400)));
    } catch (e) { /* 略過 */ }
  }

  // 點到的是哪個功能：給每個按鈕一個固定的名字，試算表才能對照功能清單
  var CLICKABLE = 'button, a, input, select, [role="button"], [role="menuitem"], [role="option"], [data-act], [data-li], [data-song], [data-id]';
  function describe(node) {
    var t = node.closest ? node.closest(CLICKABLE) : null;
    if (!t || t.closest('[data-ux-bar]')) return null;
    var d = t.dataset || {};
    var href = t.tagName === 'A' ? (t.getAttribute('href') || '').split('?')[0].split('/').pop() : '';
    var key = t.id ||
      (d.act && 'act:' + d.act) || (d.mode && 'mode:' + d.mode) || (d.key && 'key:' + d.key) ||
      (d.play && 'play:' + d.play) || (d.dl && 'dl:' + d.dl) || (d.song && 'song:' + d.song) ||
      (d.id && 'song:' + d.id) || (d.li !== undefined && 'lyric') || (d.tour !== undefined && 'tour') ||
      (d.g !== undefined && 'demo:' + d.g + '-' + d.i) || (href && 'href:' + href) ||
      t.getAttribute('aria-label') || t.tagName.toLowerCase();
    var text = (t.getAttribute('aria-label') || t.textContent || t.value || '').replace(/\s+/g, ' ').trim().slice(0, 30);
    var sec = t.closest('[id^="step-"], #report, #track, .nav, .tour, [role="dialog"], .mic-ask');
    var section = '';
    if (sec) section = sec.id || (sec.classList.contains('nav') ? 'nav' : sec.classList.contains('tour') ? 'tour' : sec.classList.contains('mic-ask') ? 'mic' : 'dialog');
    return { target: key, label: text, section: section };
  }

  function visibleNow() { return visibleMs + (visibleSince ? Date.now() - visibleSince : 0); }

  // 進入頁面（順便記是不是按了重新整理）
  var navType = '';
  try { var nav = performance.getEntriesByType('navigation')[0]; navType = nav ? nav.type : ''; } catch (e) { /* 略過 */ }
  // 報告頁多記這次練唱的歌、Key、伴唱、從第幾句開始唱（第 2 題的系統判定要用）
  var enterLabel = document.title;
  if (page === 'report') {
    try {
      var take = (JSON.parse(sessionStorage.getItem('aising.demo.v1') || '{}') || {}).take;
      if (take) {
        var lines = Object.keys(take.sung || {}).map(Number).filter(function (n) { return !isNaN(n); });
        enterLabel += ' song=' + take.song + ' key=' + take.key + ' mode=' + take.mode +
          ' first=' + (lines.length ? Math.min.apply(null, lines) : '');
      }
    } catch (e) { /* 略過 */ }
  }
  log('page_enter', { label: enterLabel, target: document.referrer ? document.referrer.split('?')[0].split('/').pop() : '', nav: navType });

  // 停留時間累計（只算做任務期間），做完四題時找出停最久的頁面
  var dwellAdded = 0;
  function addDwell() {
    var t = getTask();
    if (t < 0 || t >= TASKS.length) return;
    var now = visibleNow(), add = now - dwellAdded;
    dwellAdded = now;
    if (add <= 0) return;
    try {
      var d = JSON.parse(localStorage.getItem(DWELL_KEY) || '{}');
      d[page] = (d[page] || 0) + add;
      localStorage.setItem(DWELL_KEY, JSON.stringify(d));
    } catch (e) { /* 略過 */ }
  }
  function longestPage() {
    var d = {}, best = '', max = -1;
    try { d = JSON.parse(localStorage.getItem(DWELL_KEY) || '{}'); } catch (e) { /* 略過 */ }
    for (var k in d) if (k !== 'index' && d[k] > max) { max = d[k]; best = k; }
    return PAGE_NAME[best] || best;
  }

  // 點擊：用 capture 階段，按鈕自己的程式擋掉事件也記得到
  document.addEventListener('click', function (e) {
    if (e.target.closest && e.target.closest('[role="option"][data-id]')) return; // 首頁選歌用 mousedown 記
    var info = describe(e.target);
    if (info) log('click', info);
  }, true);
  // 首頁選歌清單：網站在 mousedown 就選好並重畫，click 會抓不到，所以改在這裡記
  document.addEventListener('mousedown', function (e) {
    var li = e.target.closest && e.target.closest('[role="option"][data-id]');
    if (li) log('click', describe(li));
  }, true);

  var left = false;
  document.addEventListener('visibilitychange', function () {
    if (left) return;
    if (document.visibilityState === 'hidden') {
      if (visibleSince) { visibleMs += Date.now() - visibleSince; visibleSince = null; }
      log('tab_hidden');
      flush(true);
    } else {
      visibleSince = Date.now();
      log('tab_visible');
    }
  });

  window.addEventListener('pagehide', function () {
    if (left) return;
    left = true;
    addDwell();
    log('page_leave', { dur: Date.now() - enterAt, vis: visibleNow() });
    flush(true);
  });

  setInterval(function () { flush(false); }, 15000);

  // ---------- 任務列 ----------
  var css = '' +
    'html.has-uxbar body{padding-top:' + BAR_H + 'px}' +
    'html.has-uxbar .toast{top:' + (BAR_H + 16) + 'px}' +
    'html.has-uxbar .mic-ask{top:' + (BAR_H + 8) + 'px}' +
    '.uxbar{position:fixed;left:0;right:0;top:0;height:' + BAR_H + 'px;z-index:2147483000;box-sizing:border-box;' +
    'display:flex;align-items:center;gap:16px;padding:0 24px;background:#fff;border-bottom:2px solid #1E1E1E;' +
    "font-family:'Huninn','Zen Maru Gothic',sans-serif;color:#1E1E1E;font-size:15px;line-height:1.45;letter-spacing:.04em}" +
    '.uxbar__no{flex-shrink:0;font-weight:700;letter-spacing:.08em;font-size:14px;background:#F7E7A6;border-radius:999px;padding:4px 12px}' +
    '.uxbar__text{flex:1;margin:0;min-width:0}' +
    '.uxbar__btns{flex-shrink:0;display:flex;gap:8px}' +
    '.uxbar__btn{font:inherit;font-size:14px;border:2px solid #1E1E1E;border-radius:999px;padding:6px 16px;background:#fff;color:#1E1E1E;cursor:pointer;text-decoration:none;white-space:nowrap}' +
    '.uxbar__btn--main{background:#E8BE1E;font-weight:700}';
  var style = document.createElement('style');
  style.textContent = css;
  (document.head || document.documentElement).appendChild(style);

  function render() {
    var bar = document.querySelector('[data-ux-bar]');
    if (!bar) {
      bar = document.createElement('div');
      bar.className = 'uxbar';
      bar.setAttribute('data-ux-bar', '');
      bar.setAttribute('role', 'region');
      bar.setAttribute('aria-label', '測試任務');
      document.body.appendChild(bar);
      bar.addEventListener('click', onBar);
    }
    var n = getTask();
    var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
    var head, text, btns;
    if (n < 0) {
      head = '測試說明';
      text = '等一下會有 ' + TASKS.length + ' 個小任務，一次一個，顯示在這一條。請照自己的想法操作，不用急，沒有對錯。準備好就按「開始」。';
      btns = '<button class="uxbar__btn uxbar__btn--main" data-ux="start">開始</button>';
    } else if (n < TASKS.length) {
      head = '任務 ' + (n + 1) + '／' + TASKS.length;
      text = TASKS[n];
      btns = '<button class="uxbar__btn uxbar__btn--main" data-ux="done">' + (n === TASKS.length - 1 ? '完成' : '完成，下一題') + '</button>' +
        '<button class="uxbar__btn" data-ux="skip">做不到，跳過</button>';
    } else {
      head = '任務全部完成';
      text = FORM_URL ? '謝謝你！最後請按右邊的按鈕填問卷（約 5 分鐘）。' : '謝謝你！請回到問卷繼續填寫。';
      var formUrl = FORM_URL.replace('{pid}', encodeURIComponent(pid)).replace('{page}', encodeURIComponent(longestPage()));
      btns = FORM_URL ? '<a class="uxbar__btn uxbar__btn--main" data-ux="form" href="' + esc(formUrl) + '" target="_blank" rel="noopener">去填問卷</a>' : '';
    }
    bar.innerHTML = '<span class="uxbar__no">' + esc(head) + '</span>' +
      '<p class="uxbar__text">' + esc(text) + '</p><div class="uxbar__btns">' + btns + '</div>';
  }

  // 按完成／跳過當下，首頁「已儲存」的內容（第 1 題的系統判定要用；用鍵盤選歌也抓得到）
  function savedState() {
    try {
      var s = (JSON.parse(sessionStorage.getItem('aising.demo.v1') || '{}') || {}).saved;
      if (!s) return 'saved=none';
      return 'saved range=' + (s.range ? 1 : 0) + ' pitch=' + (s.pitch ? 1 : 0) + ' song=' + (s.song || '');
    } catch (e) { return ''; }
  }

  function onBar(e) {
    var b = e.target.closest('[data-ux]');
    if (!b) return;
    var act = b.getAttribute('data-ux');
    var n = getTask();
    if (act === 'form') { log('task_bar', { target: 'form' }); flush(false); return; }
    if (act === 'start') {
      setTask(0);
      log('task_start', { target: 'T1' });
    } else if (act === 'done' || act === 'skip') {
      if (n + 1 >= TASKS.length) addDwell(); // 最後一題：把目前這頁的時間也算進去
      log(act === 'done' ? 'task_done' : 'task_skip', { target: 'T' + (n + 1), label: savedState() });
      setTask(n + 1);
      if (n + 1 < TASKS.length) log('task_start', { target: 'T' + (n + 2) });
      else log('task_all_done');
    }
    flush(false);
    render();
  }

  function ready(fn) { if (document.body) fn(); else document.addEventListener('DOMContentLoaded', fn); }
  ready(render);

  // 其他分頁改了任務進度（例如受試者開了兩個分頁）時同步
  window.addEventListener('storage', function (e) { if (e.key === TASK_KEY) render(); });

  if (params.get('uxexport') === '1') {
    window.addEventListener('load', function () {
      var data = localStorage.getItem(BACKUP_KEY) || '[]';
      var a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
      a.download = 'ux-log-' + pid + '.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
    });
  }
})();

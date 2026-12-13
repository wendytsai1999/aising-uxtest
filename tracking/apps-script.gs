// 作業三 UX 評估：Google 試算表收件箱（第二版）
// 1. 收資料：測試版網頁的 js/ux-log.js 會把紀錄送到這裡，寫進「原始紀錄」工作表。
// 2. 整理：在 Apps Script 編輯器選 summarize 按「執行」，會產生五張分析表：
//    「任務完成」「停留時間」「首頁各步驟」「動線」「功能點擊」。
// 依據：Hilbert & Redmiles (2000) 建議記錄的三類資料（時間、實際與預期的使用順序、功能使用次數）。

// 收紀錄的試算表（網址 /d/ 後面那串）
var SS_ID = '120H7mCns8pnvLlLyghKsNKfbCVE007KH9uyRuDuUca8';
function ss_() { return SpreadsheetApp.openById(SS_ID); }

var RAW = '原始紀錄';
var HEAD = ['收到時間', '受試者', '測試編號', '序號', '發生時間', '頁面', '事件', '目標', '文字', '區塊', '停留毫秒', '可見毫秒', '任務', '導覽類型'];

var TASKS = ['T1', 'T2', 'T3', 'T4'];
var TASK_NAME = {
  T1: '找出倒帶適合的唱法',
  T2: '照建議唱並拿到評分',
  T3: '只重練最差的一句',
  T4: '看愛如潮水有沒有進步'
};

// 功能清單：[頁面, 區塊（* 表示不限）, 目標（結尾 * 表示開頭相同即可）, 功能名稱]
// 沒被點過的功能也會列出來（點擊 0 次）。
var FEATURES = [
  ['index', '*', 'google-btn', '登入：以 Google 帳號登入'],
  ['index', '*', 'act:pick', '登入：選帳號'],
  ['home', 'dialog', 'act:primary', '首頁：彈窗主要按鈕（歡迎／耳麥提醒）'],
  ['home', 'tour', '*', '首頁：導覽（下一步／Skip）'],
  ['home', 'mic', '*', '首頁：麥克風權限'],
  ['home', 'step-range', 'act:start', '首頁 01 測音域：開始／重新'],
  ['home', 'step-range', 'act:stop', '首頁 01 測音域：停止'],
  ['home', 'step-pitch', 'act:start', '首頁 02 聽音跟唱：開始／重新'],
  ['home', 'step-pitch', 'act:stop', '首頁 02 聽音跟唱：停止'],
  ['home', 'step-pitch', 'act:replay', '首頁 02 聽音跟唱：再聽一次'],
  ['home', 'step-pitch', 'act:resume', '首頁 02 聽音跟唱：繼續'],
  ['home', '*', 'song:*', '首頁 03 選歌：選一首歌'],
  ['home', '*', 'save-btn', '首頁：儲存'],
  ['home', '*', 'act:go-practice', '首頁報告：唱歌去'],
  ['home', '*', 'skip-btn', '首頁：直接練唱'],
  ['home', '*', 'tour-btn', '首頁：導覽說明'],
  ['practice', '*', 'song-btn', '練唱：換歌'],
  ['practice', '*', 'play-btn', '練唱：播放／暫停'],
  ['practice', '*', 'rec-btn', '練唱：錄音'],
  ['practice', '*', 'progress', '練唱：拖進度條'],
  ['practice', '*', 'lyric', '練唱：點歌詞跳句'],
  ['practice', '*', 'mode:*', '練唱：原唱／伴唱'],
  ['practice', '*', 'key:*', '練唱：升降 Key'],
  ['practice', '*', 'skip-intro', '練唱：跳過前奏'],
  ['practice', '*', 'show-pitch', '練唱：音高線開關'],
  ['practice', '*', 'volume', '練唱：音量'],
  ['practice', '*', 'analyze-btn', '練唱：AI 分析'],
  ['practice', 'dialog', 'act:primary', '練唱：沒分析就離開 → 放棄'],
  ['practice', 'dialog', 'act:secondary', '練唱：沒分析就離開 → 取消'],
  ['report', '*', 'href:practice.html', '報告：再唱一次／去練唱'],
  ['report', '*', 'play:me', '報告：播我的歌聲'],
  ['report', '*', 'play:orig', '報告：播原唱'],
  ['report', '*', 'dl:*', '報告：下載'],
  ['records', '*', 'act:check', '紀錄：勾選'],
  ['records', '*', 'act:view', '紀錄：查看'],
  ['records', '*', 'act:del', '紀錄：刪除'],
  ['records', '*', 'track-btn', '紀錄：綜合分析'],
  ['*', 'nav', '*', '上方導覽列']
];

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var body = JSON.parse(e.postData.contents);
    var sh = sheet_(RAW, HEAD);
    var now = new Date();
    var rows = (body.events || []).map(function (ev) {
      return [now, body.pid, body.sid, ev.seq, ev.t, ev.page, ev.type,
        ev.target || '', ev.label || '', ev.section || '', ev.dur || '', ev.vis || '', ev.task || '', ev.nav || ''];
    });
    if (rows.length) sh.getRange(sh.getLastRow() + 1, 1, rows.length, HEAD.length).setValues(rows);
    return ContentService.createTextOutput('ok');
  } finally {
    lock.releaseLock();
  }
}

// 用瀏覽器打開部署網址時，顯示這行字，代表部署成功
function doGet() {
  return ContentService.createTextOutput('A-ISING 紀錄收件箱運作中');
}

function sheet_(name, head) {
  var ss = ss_();
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  if (head && sh.getLastRow() === 0) sh.appendRow(head);
  return sh;
}

function rawEvents_() {
  var sh = sheet_(RAW, HEAD);
  if (sh.getLastRow() < 2) return [];
  var seen = {};
  return sh.getRange(2, 1, sh.getLastRow() - 1, HEAD.length).getValues().map(function (r) {
    var page = String(r[5]), target = String(r[7]), section = String(r[9]);
    // 選歌的建議清單浮在卡片外面，點擊算在 03 選歌
    if (page === 'home' && target.indexOf('song:') === 0 && !section) section = 'step-song';
    return { pid: String(r[1]), sid: String(r[2]), seq: Number(r[3]), t: String(r[4]), ms: Date.parse(r[4]) || 0,
      page: page, type: String(r[6]), target: target, label: String(r[8]), section: section,
      dur: Number(r[10]) || 0, vis: Number(r[11]) || 0, task: String(r[12] || ''), nav: String(r[13] || '') };
  }).filter(function (e) {
    // 同一筆可能因為重送而重複，用 測試編號＋序號＋發生時間 去重
    var k = e.pid + '|' + e.sid + '|' + e.seq + '|' + e.t;
    if (seen[k]) return false;
    seen[k] = 1;
    return true;
  }).sort(function (a, b) {
    return a.pid < b.pid ? -1 : a.pid > b.pid ? 1 : (a.ms - b.ms) || (a.seq - b.seq);
  });
}

function write_(name, rows) {
  var ss = ss_();
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  sh.clear();
  var w = rows.reduce(function (m, r) { return Math.max(m, r.length); }, 0);
  rows = rows.map(function (r) { while (r.length < w) r.push(''); return r; });
  sh.getRange(1, 1, rows.length, w).setValues(rows);
  sh.setFrozenRows(1);
}

function sec_(ms) { return Math.round(ms / 100) / 10; }

function match_(pattern, value) {
  if (pattern === '*') return true;
  if (pattern.slice(-1) === '*') return value.indexOf(pattern.slice(0, -1)) === 0;
  return pattern === value;
}

function feature_(e) {
  for (var i = 0; i < FEATURES.length; i++) {
    var f = FEATURES[i];
    if (match_(f[0], e.page) && match_(f[1], e.section) && match_(f[2], e.target)) return i;
  }
  return -1;
}

// 系統判定：任務期間有沒有做到該做的事
function reached_(task, evs) {
  function clicked(page, target, section) {
    return evs.some(function (e) {
      return e.type === 'click' && e.page === page && e.target === target && (!section || e.section === section);
    });
  }
  if (task === 'T1') return clicked('home', 'act:start', 'step-range') && clicked('home', 'save-btn');
  if (task === 'T2') return evs.some(function (e) { return e.type === 'page_enter' && e.page === 'report'; });
  if (task === 'T3') {
    var jumped = false;
    return evs.some(function (e) {
      if (e.type !== 'click' || e.page !== 'practice') return false;
      if (e.target === 'lyric' || e.target === 'progress') jumped = true;
      return jumped && e.target === 'rec-btn';
    });
  }
  if (task === 'T4') return clicked('records', 'track-btn');
  return false;
}

function summarize() {
  var ev = rawEvents_();
  var pids = [], pages = [];
  ev.forEach(function (e) {
    if (pids.indexOf(e.pid) < 0) pids.push(e.pid);
    if (pages.indexOf(e.page) < 0) pages.push(e.page);
  });
  function of(p) { return ev.filter(function (e) { return e.pid === p; }); }

  // 1. 任務完成：每題按了「完成」或「跳過」、花幾秒、系統判定有沒有做到
  var t0 = [['受試者'].concat(TASKS.map(function (t) { return t + ' ' + TASK_NAME[t]; }))];
  var tm = [['受試者'].concat(TASKS.map(function (t) { return t + ' 秒數'; }))];
  var doneN = {}, reachN = {};
  pids.forEach(function (p) {
    var mine = of(p), row = [p], trow = [p];
    TASKS.forEach(function (t) {
      var inT = mine.filter(function (e) { return e.task === t; });
      var start = inT.filter(function (e) { return e.type === 'task_start'; })[0];
      var end = mine.filter(function (e) { return (e.type === 'task_done' || e.type === 'task_skip') && e.task === t; }).pop();
      if (!start && !end) { row.push('沒做'); trow.push(''); return; }
      var said = end ? (end.type === 'task_done' ? '完成' : '跳過') : '沒按完成';
      var ok = reached_(t, inT);
      if (end && end.type === 'task_done') doneN[t] = (doneN[t] || 0) + 1;
      if (ok) reachN[t] = (reachN[t] || 0) + 1;
      row.push(said + '／系統判定' + (ok ? '有做到' : '沒做到'));
      trow.push(start && end ? sec_(end.ms - start.ms) : '');
    });
    t0.push(row);
    tm.push(trow);
  });
  var n = pids.length || 1;
  t0.push(['']);
  t0.push(['自評完成率'].concat(TASKS.map(function (t) { return Math.round((doneN[t] || 0) / n * 100) + '%'; })));
  t0.push(['系統判定完成率'].concat(TASKS.map(function (t) { return Math.round((reachN[t] || 0) / n * 100) + '%'; })));
  t0.push(['']);
  write_('任務完成', t0.concat(tm));

  // 2. 停留時間：每位受試者在每一頁「畫面看得到」的總秒數
  var dwell = {};
  ev.forEach(function (e) {
    if (e.type !== 'page_leave') return;
    var k = e.pid + '|' + e.page;
    dwell[k] = (dwell[k] || 0) + e.vis;
  });
  var t1 = [['受試者'].concat(pages.map(function (p) { return p + '（秒）'; }))];
  pids.forEach(function (p) {
    t1.push([p].concat(pages.map(function (pg) { return sec_(dwell[p + '|' + pg] || 0); })));
  });
  write_('停留時間', t1);

  // 3. 首頁各步驟：在該區塊第一次點擊到最後一次點擊相隔幾秒、點了幾下
  var SECS = [['step-range', '01 測音域'], ['step-pitch', '02 聽音跟唱'], ['step-song', '03 選歌'], ['report', '首頁報告']];
  var t2 = [['受試者'].concat(SECS.reduce(function (a, s) { return a.concat([s[1] + ' 秒數', s[1] + ' 點擊']); }, []))];
  pids.forEach(function (p) {
    var row = [p];
    SECS.forEach(function (s) {
      var c = of(p).filter(function (e) { return e.type === 'click' && e.page === 'home' && e.section === s[0]; });
      row.push(c.length > 1 ? sec_(c[c.length - 1].ms - c[0].ms) : 0, c.length);
    });
    t2.push(row);
  });
  write_('首頁各步驟', t2);

  // 4. 動線：依序走過的頁面（連續重新整理合併，另外算次數），整體與每一題
  var t3 = [['受試者', '範圍', '換頁次數', '重新整理次數', '動線']];
  pids.forEach(function (p) {
    function path(evs) {
      var list = [], reload = 0;
      evs.filter(function (e) { return e.type === 'page_enter' || e.type === 'task_start'; }).forEach(function (e) {
        if (e.nav === 'reload') reload++;
        if (list[list.length - 1] !== e.page) list.push(e.page);
      });
      return [Math.max(list.length - 1, 0), reload, list.join(' → ')];
    }
    var mine = of(p);
    t3.push([p, '全部'].concat(path(mine)));
    TASKS.forEach(function (t) {
      var inT = mine.filter(function (e) { return e.task === t; });
      if (inT.length) t3.push([p, t + ' ' + TASK_NAME[t]].concat(path(inT)));
    });
  });
  write_('動線', t3);

  // 5. 功能點擊：功能清單上每一項被幾個人點過、總共幾次（0 次也列）；清單外的點擊列在下面
  var cnt = FEATURES.map(function () { return { n: 0, who: {} }; });
  var other = {};
  ev.forEach(function (e) {
    if (e.type !== 'click') return;
    var i = feature_(e);
    if (i >= 0) { cnt[i].n++; cnt[i].who[e.pid] = 1; return; }
    var k = e.page + '|' + e.section + '|' + e.target;
    if (!other[k]) other[k] = { e: e, n: 0, who: {} };
    other[k].n++;
    other[k].who[e.pid] = 1;
  });
  var t4 = [['功能', '頁面', '目標', '點過的人數', '總點擊次數']];
  FEATURES.forEach(function (f, i) { t4.push([f[3], f[0], f[2], Object.keys(cnt[i].who).length, cnt[i].n]); });
  t4.push(['']);
  t4.push(['（清單外的點擊）', '頁面', '目標', '點過的人數', '總點擊次數', '按鈕文字', '區塊']);
  Object.keys(other).forEach(function (k) {
    var o = other[k];
    t4.push(['', o.e.page, o.e.target, Object.keys(o.who).length, o.n, o.e.label, o.e.section]);
  });
  write_('功能點擊', t4);
}

// 作業三 UX 評估：Google 試算表收件箱（第二版）
// 1. 收資料：測試版網頁的 js/ux-log.js 會把紀錄送到這裡，寫進「原始紀錄」工作表。
// 2. 整理：summarize 會產生六張分析表：
//    「任務完成」「停留時間」「首頁各步驟」「動線」「功能點擊」「問卷分數」（SUS、PU）。
//    已設定自動執行（setupAuto）：每次有人交問卷、以及每小時各跑一次；也可以在上方選 summarize 按「執行」手動跑。
// 3. 問卷已建好（createForm_ 只在第一次用過，名稱後面加 _ 讓它不出現在下拉選單）。
// 依據：Hilbert & Redmiles (2000) 的介面事件分析類型（轉換、次數與摘要統計、序列偵測、序列比較）。

// 收紀錄的試算表（網址 /d/ 後面那串）
var SS_ID = '120H7mCns8pnvLlLyghKsNKfbCVE007KH9uyRuDuUca8';
function ss_() { return SpreadsheetApp.openById(SS_ID); }

var RAW = '原始紀錄';
var HEAD = ['收到時間', '受試者', '測試編號', '序號', '發生時間', '頁面', '事件', '目標', '文字', '區塊', '停留毫秒', '可見毫秒', '任務', '導覽類型'];

var TASKS = ['T1', 'T2', 'T3', 'T4'];
var TASK_NAME = {
  T1: '找出倒帶適合的唱法',
  T2: '伴奏、Key −1、從副歌唱並拿到評分',
  T3: '下載伴奏版',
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
  ['report', '*', 'dl-btn', '報告：打開下載選單'],
  ['report', '*', 'dl:original', '報告：下載 我的歌聲＋原唱人聲'],
  ['report', '*', 'dl:inst', '報告：下載 我的歌聲＋伴奏'],
  ['records', '*', 'act:check', '紀錄：勾選'],
  ['records', '*', 'act:view', '紀錄：查看'],
  ['records', '*', 'act:del', '紀錄：刪除'],
  ['records', '*', 'track-btn', '紀錄：綜合分析'],
  ['*', 'nav', '*', '上方導覽列']
];

// 收件過濾：編號要英文字母開頭（P01、TEST-A）；文字一律當純文字存（開頭是 = + - @ 會被試算表當公式，前面加 ' 擋掉）；
// 每次最多收 200 筆、每格最多 300 字。不合格的整包不收。
var PID_RE = /^[A-Za-z][A-Za-z0-9_-]{0,19}$/;
function txt_(v) {
  v = String(v === undefined || v === null ? '' : v).slice(0, 300);
  return /^[=+\-@]/.test(v) ? "'" + v : v;
}
function num_(v) { var n = Number(v); return v === '' || v === undefined || v === null || isNaN(n) ? '' : n; }

function doPost(e) {
  var body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return ContentService.createTextOutput('bad'); }
  if (!body || !PID_RE.test(String(body.pid || '')) || !Array.isArray(body.events)) return ContentService.createTextOutput('bad');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = sheet_(RAW, HEAD);
    var now = new Date();
    var rows = body.events.slice(0, 200).map(function (ev) {
      ev = ev || {};
      return [now, body.pid, txt_(body.sid), num_(ev.seq), txt_(ev.t), txt_(ev.page), txt_(ev.type),
        txt_(ev.target), txt_(ev.label), txt_(ev.section), num_(ev.dur), num_(ev.vis), txt_(ev.task), txt_(ev.nav)];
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

// 〈倒帶〉副歌的句子編號（data/rewind.json 的 lines，從 0 起算）
var CHORUS = [[14, 21], [36, 43], [44, 51]];
function isChorus_(n) { return CHORUS.some(function (r) { return n >= r[0] && n <= r[1]; }); }

// 系統判定：任務期間有沒有做到該做的事
function reached_(task, evs) {
  function clicked(page, target, section) {
    return evs.some(function (e) {
      return e.type === 'click' && e.page === page && e.target === target && (!section || e.section === section);
    });
  }
  if (task === 'T1') {
    // 按完成／跳過時記下的「已儲存」內容：有音域、選了〈倒帶〉才算（新版紀錄）
    var end = evs.filter(function (e) { return (e.type === 'task_done' || e.type === 'task_skip') && e.label.indexOf('saved') === 0; }).pop();
    if (end) return /range=1/.test(end.label) && /song=rewind(\s|$)/.test(end.label);
    return clicked('home', 'act:start', 'step-range') && clicked('home', 'save-btn');   // 舊版紀錄沒有這欄
  }
  if (task === 'T2') {
    // 進到報告頁時，這次練唱是〈倒帶〉、伴奏、Key −1，而且第一句有唱的是副歌
    // （點副歌歌詞跳句時，播放會從前一句尾巴開始，所以副歌前一句也算）
    return evs.some(function (e) {
      if (e.type !== 'page_enter' || e.page !== 'report') return false;
      var m = /first=(\d+)/.exec(e.label);
      return e.label.indexOf('song=rewind') >= 0 && e.label.indexOf('key=-1') >= 0 &&
        e.label.indexOf('mode=inst') >= 0 && !!m && (isChorus_(Number(m[1])) || isChorus_(Number(m[1]) + 1));
    });
  }
  if (task === 'T3') return clicked('report', 'dl:inst');
  if (task === 'T4') {
    // 按「綜合分析」的當下，兩筆〈愛如潮水〉都有勾（依勾選的點擊重算；進到紀錄頁時勾選會清空）
    var on = {};
    return evs.some(function (e) {
      if (e.page !== 'records') return false;
      if (e.type === 'page_enter') { on = {}; return false; }
      if (e.type !== 'click') return false;
      if (e.target === 'act:check') { on[e.label] = !on[e.label]; return false; }
      if (e.target !== 'track-btn') return false;
      return Object.keys(on).filter(function (k) { return on[k] && k.indexOf('愛如潮水') >= 0; }).length >= 2;
    });
  }
  return false;
}

function summarize() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(60000)) return;   // 另一次 summarize 還在跑
  try { summarize_(); } finally { lock.releaseLock(); }
}

function summarize_() {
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

  scoreSurvey_();
}

// ---------- 問卷（Google 表單） ----------
// 題目文字和設計文件一致：SUS 依 Brooke (1996)，第 8 題依 Lewis (2018) 用「笨拙」；PU 依 Davis (1989) 改寫。
var FORM_DESC = '謝謝你完成剛才的任務！這份問卷約 5 分鐘，答案沒有對錯，請依照剛才使用的感覺作答。\n填寫時請不要關掉這個分頁，關掉的話已填的答案可能會不見。';
var FORM_PID = '受試者編號（自動帶入，不用改）';
var FORM_PAGE = '剛才做任務時，你停留最久的頁面（自動帶入，不用改）';
var SUS_ITEMS = [
  '我想我會願意經常使用 A-ISING。',
  '我覺得 A-ISING 不必要地複雜。',
  '我覺得 A-ISING 很容易使用。',
  '我想我需要有懂技術的人協助，才能使用 A-ISING。',
  '我覺得 A-ISING 的各項功能整合得很好。',
  '我覺得 A-ISING 有太多不一致的地方。',
  '我想大部分的人都能很快學會使用 A-ISING。',
  '我覺得 A-ISING 用起來很笨拙。',
  '我對使用 A-ISING 很有信心。',
  '我需要先學很多東西，才能開始使用 A-ISING。'
];
var PU_ITEMS = [
  '使用 A-ISING 會讓我更快找到自己唱不準的地方。',
  '使用 A-ISING 會提升我的練唱成效。',
  '使用 A-ISING 會讓我的練唱時間更有效率。',
  '使用 A-ISING 會讓我唱得更準。',
  '使用 A-ISING 會讓練唱這件事變得比較容易。',
  '整體來說，我覺得 A-ISING 對練唱會有幫助。'
];
var OPEN_ITEMS = [
  '在上面這一頁停留的時候，你在看什麼、想什麼？',
  '整個流程中，哪一步讓你最不確定下一步要做什麼？',
  '如果你真的要練唱，哪個功能你會用、哪個不會用？為什麼？'
];

function createForm_() {
  var form = FormApp.create('A-ISING 使用後問卷');
  form.setDescription(FORM_DESC);
  try { form.setRequireLogin(false); } catch (e) { /* 個人帳號沒有這個設定 */ }
  form.setCollectEmail(false);

  var pidItem = form.addTextItem().setTitle(FORM_PID);

  form.addPageBreakItem().setTitle('基本資料');
  form.addMultipleChoiceItem().setTitle('性別').setChoiceValues(['女', '男', '其他', '不想回答']).setRequired(true);
  form.addTextItem().setTitle('年齡').setRequired(true);
  form.addMultipleChoiceItem().setTitle('平常唱歌的頻率')
    .setChoiceValues(['幾乎不唱', '偶爾（例如去 KTV）', '常常唱', '有上過歌唱課']).setRequired(true);
  form.addMultipleChoiceItem().setTitle('有沒有用過練唱 App 或網站？').setChoiceValues(['有', '沒有']).setRequired(true);

  form.addPageBreakItem().setTitle('第一部分：使用感受（共 10 題）')
    .setHelpText('請依照你同意的程度作答：1 非常不同意，5 非常同意。');
  SUS_ITEMS.forEach(function (t) {
    form.addScaleItem().setTitle(t).setBounds(1, 5).setLabels('非常不同意', '非常同意').setRequired(true);
  });

  form.addPageBreakItem().setTitle('第二部分：對練唱的幫助（共 6 題）')
    .setHelpText('想像你真的用 A-ISING 練唱，請依照你同意的程度作答：1 非常不同意，7 非常同意。');
  PU_ITEMS.forEach(function (t) {
    form.addScaleItem().setTitle(t).setBounds(1, 7).setLabels('非常不同意', '非常同意').setRequired(true);
  });

  form.addPageBreakItem().setTitle('第三部分：簡單聊聊（共 3 題）').setHelpText('寫一兩句就好。');
  var pageItem = form.addTextItem().setTitle(FORM_PAGE);
  OPEN_ITEMS.forEach(function (t) { form.addParagraphTextItem().setTitle(t).setRequired(true); });

  form.setDestination(FormApp.DestinationType.SPREADSHEET, SS_ID);

  // 預先填入連結：{pid}、{page} 由 ux-log.js 換成實際的值
  var url = form.createResponse()
    .withItemResponse(pidItem.createResponse('PIDXX'))
    .withItemResponse(pageItem.createResponse('PAGEXX'))
    .toPrefilledUrl().replace('PIDXX', '{pid}').replace('PAGEXX', '{page}');

  var sh = sheet_('問卷設定');
  sh.clear();
  sh.getRange(1, 1, 4, 2).setValues([
    ['表單編輯網址', form.getEditUrl()],
    ['受試者填寫網址', form.getPublishedUrl()],
    ['預先填入連結（貼到 ux-log.js 的 FORM_URL）', url],
    ['表單 ID', form.getId()]
  ]);
  Logger.log(url);
}

// 問卷分數：每位受試者的 SUS（0–100）和 PU（1–7 平均），接在 summarize 後面跑
// 照表單上「1–5 分」和「1–7 分」題目的順序找欄位，所以在表單上改題目文字也算得出來；
// 只要不調整 SUS、PU 題目的先後順序就好。
function scoreSurvey_() {
  var ss = ss_();
  var sh = ss.getSheets().filter(function (s) { return s.getFormUrl && s.getFormUrl(); })[0];
  if (!sh || sh.getLastRow() < 2) return;
  var form = FormApp.openByUrl(sh.getFormUrl());
  var sus = [], pu = [], pidT = '', pageT = '';
  form.getItems().forEach(function (it) {
    if (it.getType() === FormApp.ItemType.SCALE) {
      var up = it.asScaleItem().getUpperBound();
      if (up === 5) sus.push(it.getTitle());
      if (up === 7) pu.push(it.getTitle());
    }
    if (it.getTitle().indexOf('受試者編號') >= 0) pidT = it.getTitle();
    if (it.getTitle().indexOf('停留最久') >= 0) pageT = it.getTitle();
  });
  var data = sh.getDataRange().getValues(), head = data[0];
  function col(t) { return head.indexOf(t); }
  var out = [['受試者', '停最久的頁面', 'SUS（0–100）', 'PU 平均（1–7）']];
  data.slice(1).forEach(function (r) {
    var s = 0, ok = sus.length === 10;
    sus.forEach(function (t, i) {
      var v = Number(r[col(t)]);
      if (!v) ok = false;
      s += i % 2 === 0 ? v - 1 : 5 - v;   // 奇數題（第 1、3…題）分數 − 1，偶數題 5 − 分數
    });
    var p = pu.length ? pu.reduce(function (a, t) { return a + Number(r[col(t)] || 0); }, 0) / pu.length : '';
    out.push([r[col(pidT)], r[col(pageT)], ok ? s * 2.5 : '', p === '' ? '' : Math.round(p * 100) / 100]);
  });
  write_('問卷分數', out);
}

// 已經建好的表單：重新套用說明文字，並讓自動帶入的兩格不必填（改了 FORM_DESC 後可再執行一次）
function applyFormSettings_() {
  var id = sheet_('問卷設定').getRange(4, 2).getValue();
  var form = FormApp.openById(id);
  form.setDescription(FORM_DESC);
  form.getItems(FormApp.ItemType.TEXT).forEach(function (it) {
    var t = it.getTitle();
    if (t === FORM_PID || t === FORM_PAGE) it.asTextItem().setRequired(false);
  });
}

// ---------- 自動執行＋受試者連結 ----------
var SITE = 'https://wendytsai1999.github.io/aising-uxtest/';
var N_PARTICIPANTS = 8;

// 執行一次即可：建立自動觸發（交問卷時、每小時），並把受試者連結寫進「問卷設定」
function setupAuto() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'summarize') ScriptApp.deleteTrigger(t);
  });
  var formId = sheet_('問卷設定').getRange(4, 2).getValue();
  ScriptApp.newTrigger('summarize').forForm(formId).onFormSubmit().create();
  ScriptApp.newTrigger('summarize').timeBased().everyHours(1).create();
  writeLinks_();
}

function writeLinks_() {
  var sh = sheet_('問卷設定');
  var rows = [['受試者連結（每人一個，問卷會在任務做完後自動出現）', '']];
  for (var i = 1; i <= N_PARTICIPANTS; i++) {
    var pid = 'P' + (i < 10 ? '0' + i : i);
    rows.push([pid, SITE + '?pid=' + pid]);
  }
  rows.push(['同一台電腦換人前（或改用無痕視窗、換人前全部關掉）', SITE + '?pid=end']);
  sh.getRange(6, 1, sh.getMaxRows() - 5, 2).clearContent();
  sh.getRange(6, 1, rows.length, 2).setValues(rows);
  sh.getRange(6, 1).setFontWeight('bold');
  sh.autoResizeColumn(1);
}

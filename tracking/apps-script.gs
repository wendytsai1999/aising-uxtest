// 作業三 UX 評估：Google 試算表收件箱（第三版）
// 這個程式做兩件事：
// 1. 收資料（doPost）：測試版網頁會把受試者的每一個操作送過來，每個操作寫成「原始紀錄」的一列。
//    寫進去的時候順便把代號翻成中文，例如 click → 「點擊 click」。
// 2. 整理（summarize）：把「原始紀錄」和問卷回覆整理成分析表。
//    已設定自動執行：每次有人交問卷、以及每小時各一次（setupAuto 設定的），不用自己按。
//    說明都寫在註解裡（格子右上角的小黑三角，滑鼠移過去就看得到）：
//    欄名的註解＝這一欄從哪裡來、怎麼算；有些表每一格也有註解，寫這一格是用「原始紀錄」第幾列算出來的。
// 依據：Hilbert & Redmiles (2000) 的介面事件分析類型（轉換、次數與摘要統計、序列偵測、序列比較）。

// 收紀錄的試算表（網址 /d/ 後面那串）
var SS_ID = '120H7mCns8pnvLlLyghKsNKfbCVE007KH9uyRuDuUca8';
function ss_() { return SpreadsheetApp.openById(SS_ID); }
function sheet_(name) { var ss = ss_(); return ss.getSheetByName(name) || ss.insertSheet(name); }

// ---------- 原始紀錄的欄位 ----------
var RAW = '原始紀錄';
var HEAD = ['受試者', '發生時間', '頁面', '事件', '按鈕', '區塊', '補充', '停留毫秒', '可見毫秒', '任務', '進入方式', '流水號', '分頁編號', '收到時間'];
// 滑鼠移到「原始紀錄」第一列的欄名上，會出現這些說明
var HEAD_NOTE = [
  '受試者編號（連結裡 ?pid= 後面那串，例如 P01）。',
  '這個操作在受試者電腦上發生的時間（精確到千分之一秒）。後面所有「秒數」都是用這一欄相減算出來的。',
  '發生在哪一頁：首頁 home、練唱頁 practice、報告頁 report、紀錄頁 records。',
  '發生了什麼事：進入頁面、離開頁面、點擊、點到不能點的地方、切走（看不到這頁）、切回來、任務開始、換題（做到這題的動作，自動換下一題）、跳過這題、四題都結束、導覽結束、拖進度條、系統提示（網站跳出的提醒或彈窗）、做了別題的動作。任務列（上方黃色那條）不記錄。',
  '點了哪個按鈕：中文名稱＋程式代號。只有「點擊」才有。對不到名稱的會寫「未命名按鈕」（正常情況應該沒有）。',
  '按鈕在畫面的哪一塊，例如「測音域區 step-range」「彈窗 dialog」。沒有特別區塊就空白。',
  '補充說明，例如：按鈕上的字、勾了哪一筆紀錄、練唱時的設定（Key、伴奏…）、導覽怎麼結束、進度條從幾秒拖到幾秒、點到不能點的地方是哪段字。',
  '只有「離開頁面」和「導覽結束」有：在這一頁（或導覽）總共待了幾毫秒（1000 毫秒＝1 秒），包含切到別的分頁的時間。',
  '只有「離開頁面」有：在這一頁、而且畫面真的看得到的毫秒數（切到別的分頁或縮小視窗的時間不算）。',
  '這個操作發生時正在做第幾題（T1–T4）。還沒開始或四題都做完時是空白。',
  '只有「進入頁面」有：怎麼進來的。點連結或按鈕 navigate、重新整理 reload、上一頁或下一頁 back_forward。',
  '同一個分頁裡的第幾個操作（1、2、3…），用來排序和找出重複送來的資料。',
  '每打開一個新分頁就換一個亂數編號。同一位受試者如果同時開了兩個分頁，可以用這欄分開。',
  '試算表收到這筆資料的時間（網頁是每幾秒整批送一次，所以會比「發生時間」晚一點）。分析不用這欄。'
];
function col_(name) { return HEAD.indexOf(name); }

var TASKS = ['T1', 'T2', 'T3', 'T4'];
var TASK_NAME = {
  T1: '找出〈倒帶〉適合自己的唱法（測音域、選歌、儲存）',
  T2: '伴奏、Key −1、跳過前奏唱〈倒帶〉並拿到評分',
  T3: '下載伴奏版（不要原唱）',
  T4: '比較兩次〈愛如潮水〉有沒有進步'
};

// ---------- 代號 → 中文 ----------
var PAGE_ZH = { home: '首頁', practice: '練唱頁', report: '報告頁', records: '紀錄頁' };
var EVENT_ZH = {
  page_enter: '進入頁面', page_leave: '離開頁面', click: '點擊', dead_click: '點到不能點的地方',
  tab_hidden: '切走', tab_visible: '切回來',
  task_start: '任務開始', task_next: '換題', task_skip: '跳過這題', task_all_done: '四題都結束',
  tour_end: '導覽結束', seek: '拖進度條', prompt: '系統提示', action: '做了別題的動作', task_bar: '按去填問卷'
};
var SECTION_ZH = {
  'step-range': '測音域區', 'step-pitch': '聽音跟唱區', 'step-song': '選歌區', report: '首頁報告區',
  track: '綜合分析區', nav: '左側導覽列', tour: '使用導覽', dialog: '彈窗'
};
var NAV_ZH = { navigate: '點連結或按鈕', reload: '重新整理', back_forward: '上一頁或下一頁', prerender: '預先載入' };
var SONG_ZH = { rewind: '倒帶', tide: '愛如潮水' };
var TRIGGER_ZH = { save: '首頁儲存', analyze: 'AI 分析', download: '下載', track: '綜合分析' };

// 功能清單：網站上每一個能點的東西。[頁面, 區塊, 按鈕代號, 中文名稱]
// 「*」表示不限；代號結尾是 * 表示開頭一樣就算（例如 song:* 代表任何一首歌）。
// 由上往下找，第一個對到的就是它。沒被點過的功能在「功能點擊」也會列出來（0 次）。
var FEATURES = [
  // 每頁都有
  ['*', 'tour', 'act:next', '導覽：下一步'],
  ['*', 'tour', 'act:prev', '導覽：上一步'],
  ['*', 'tour', 'act:skip', '導覽：Skip'],
  ['*', 'nav', 'href:home.html', '左側導覽列：首頁'],
  ['*', 'nav', 'href:practice.html', '左側導覽列：練唱'],
  ['*', 'nav', 'href:report.html', '左側導覽列：報告'],
  ['*', 'nav', 'href:records.html', '左側導覽列：紀錄'],
  ['*', 'nav', 'act:logout', '左側導覽列：登出'],
  ['*', '*', 'tour', '使用導覽（自己再打開）'],
  // 首頁
  ['home', 'dialog', 'act:primary', '首頁彈窗：右邊按鈕'],
  ['home', 'dialog', 'act:secondary', '首頁彈窗：左邊按鈕'],
  ['home', '*', 'tour-btn', '使用導覽（自己再打開）'],
  ['home', 'step-range', 'act:start', '測音域：開始／重新'],
  ['home', 'step-range', 'act:stop', '測音域：停止'],
  ['home', 'step-range', 'act:close-alert', '測音域：關掉提醒（用這次結果）'],
  ['home', 'step-pitch', 'act:start', '聽音跟唱：開始／重新'],
  ['home', 'step-pitch', 'act:stop', '聽音跟唱：停止'],
  ['home', 'step-pitch', 'act:replay', '聽音跟唱：再聽一次'],
  ['home', 'step-pitch', 'act:resume', '聽音跟唱：繼續'],
  ['home', 'step-pitch', 'act:close-alert', '聽音跟唱：關掉提醒（用這次結果）'],
  ['home', '*', 'song-input', '選歌：輸入框'],
  ['home', '*', 'song:*', '選歌：選一首歌'],
  ['home', '*', 'save-btn', '首頁：儲存'],
  ['home', '*', 'skip-btn', '首頁：直接練唱'],
  ['home', '*', 'act:go-practice', '首頁報告：唱歌去'],
  // 練唱頁
  ['practice', 'dialog', 'act:primary', '練唱頁彈窗：右邊按鈕'],
  ['practice', 'dialog', 'act:secondary', '練唱頁彈窗：左邊按鈕'],
  ['practice', '*', 'song-btn', '練唱：打開換歌選單'],
  ['practice', '*', 'song:*', '練唱：換一首歌'],
  ['practice', '*', 'mode:original', '練唱：原唱'],
  ['practice', '*', 'mode:inst', '練唱：伴奏'],
  ['practice', '*', 'volume', '練唱：音量'],
  ['practice', '*', 'key:-1', '練唱：Key 降一個（−）'],
  ['practice', '*', 'key:1', '練唱：Key 升一個（＋）'],
  ['practice', '*', 'skip-intro', '練唱：跳過前奏開關'],
  ['practice', '*', 'show-pitch', '練唱：音高線開關'],
  ['practice', '*', 'rec-btn', '練唱：開始／暫停／繼續'],
  ['practice', '*', 'progress', '練唱：進度條'],
  ['practice', '*', 'analyze-btn', '練唱：AI 分析'],
  // 報告頁
  ['report', '*', 'play:me', '報告逐句：播我的歌聲'],
  ['report', '*', 'play:orig', '報告逐句：播原唱'],
  ['report', '*', 'mode:original', '報告整首：有原唱人聲'],
  ['report', '*', 'mode:inst', '報告整首：無原唱人聲'],
  ['report', '*', 'whole-play', '報告整首：播放／暫停'],
  ['report', '*', 'whole-prog', '報告整首：進度條'],
  ['report', '*', 'dl-btn', '報告：打開下載選單'],
  ['report', '*', 'dl:original', '報告：下載 我的歌聲＋原唱人聲'],
  ['report', '*', 'dl:inst', '報告：下載 我的歌聲＋伴奏'],
  ['report', '*', 'href:practice.html', '報告：去練唱／再唱一次'],
  ['report', '*', 'href:records.html', '報告：歷史紀錄'],
  ['report', '*', 'act:retry', '報告產生失敗：再試一次'],
  // 紀錄頁
  ['records', 'dialog', 'act:primary', '紀錄頁彈窗：右邊按鈕'],
  ['records', 'dialog', 'act:secondary', '紀錄頁彈窗：左邊按鈕'],
  ['records', '*', 'act:check', '紀錄：勾選一筆'],
  ['records', '*', 'act:view', '紀錄：查看'],
  ['records', '*', 'act:del', '紀錄：刪除一筆'],
  ['records', '*', 'act:del-voice', '紀錄：刪除聲音資料'],
  ['records', '*', 'track-btn', '紀錄：綜合分析'],
  ['records', '*', 'act:retry', '綜合分析失敗：再試一次']
];

function match_(pattern, value) {
  if (pattern === '*') return true;
  if (pattern.slice(-1) === '*') return value.indexOf(pattern.slice(0, -1)) === 0;
  return pattern === value;
}
function feature_(page, section, code) {
  for (var i = 0; i < FEATURES.length; i++) {
    var f = FEATURES[i];
    if (match_(f[0], page) && match_(f[1], section) && match_(f[2], code)) return i;
  }
  return -1;
}
function zh_(map, code) { return code ? (map[code] ? map[code] + ' ' + code : code) : ''; }
function sectionZh_(page, sec) {
  if (sec === 'report' && page !== 'home') return '報告內容 report';
  return zh_(SECTION_ZH, sec);
}
// 中文欄位最後一段就是代號（「點擊 click」→ click）
function code_(v) { var s = String(v || '').trim(); return s ? s.split(' ').pop() : ''; }

// 練唱設定的白話寫法：「〈倒帶〉、伴奏、Key −1、有開跳過前奏、有拖進度條（song=rewind key=-1 …）」
function settingsZh_(label) {
  function get(k) { var m = new RegExp('(?:^|\\s)' + k + '=(\\S*)').exec(label); return m ? m[1] : null; }
  var song = get('song');
  if (song === null) return label;
  var key = Number(get('key'));
  var parts = ['〈' + (SONG_ZH[song] || song) + '〉', get('mode') === 'inst' ? '伴奏' : '原唱',
    'Key ' + (key > 0 ? '+' + key : key < 0 ? '−' + (-key) : '0（原調）')];
  if (get('skip') !== null) parts.push(get('skip') === '1' ? '有開跳過前奏' : '沒開跳過前奏');
  if (get('seek') !== null) parts.push(get('seek') === '1' ? '有拖進度條' : '沒拖進度條');
  return parts.join('、') + '（' + label + '）';
}
function savedZh_(label) {
  if (label === 'saved=none') return '還沒儲存（saved=none）';
  var m = /range=(\d) pitch=(\d) song=(\S*)/.exec(label);
  if (!m) return label;
  return '已儲存：' + (m[1] === '1' ? '有' : '沒有') + '測音域、' + (m[2] === '1' ? '有' : '沒有') + '聽音跟唱、' +
    (m[3] ? '選了〈' + (SONG_ZH[m[3]] || m[3]) + '〉' : '沒選歌') + '（' + label + '）';
}
function tourZh_(label) {
  var m = /how=(\w+) step=(\d+)\/(\d+) auto=(\d)/.exec(label);
  if (!m) return label;
  var how = { done: '看完（按到最後一步）', skip: '按 Skip 跳過', esc: '按 Esc 關掉' }[m[1]] || m[1];
  return how + '，看到第 ' + m[2] + '／' + m[3] + ' 步，' + (m[4] === '1' ? '第一次進來自動播' : '自己按「使用導覽」打開') + '（' + label + '）';
}
// 補充欄：依事件種類寫成白話
function extra_(ev, page, featureName) {
  var type = String(ev.type || ''), label = String(ev.label || ''), target = String(ev.target || '');
  if (type === 'page_enter') {
    var from = target ? '從 ' + (PAGE_ZH[target.replace('.html', '')] || target) + ' 來' : '';
    var set = page === 'report' && label.indexOf('song=') >= 0 ? '這次練唱：' + settingsZh_(label.slice(label.indexOf('song='))) : '';
    return [from, set].filter(String).join('；');
  }
  if (type === 'click') return label && label !== 'on' && featureName.indexOf(label) < 0 ? '按鈕上的字：' + label : '';
  if (type === 'dead_click') return '點到「' + label + '」（' + target + '）';
  if (type === 'task_start') return TASK_NAME[target] || '';
  if (type === 'task_next' || type === 'task_skip') {
    if (label.indexOf('saved') === 0) return savedZh_(label);
    if (label.indexOf('song=') === 0) return settingsZh_(label);
    if (label.indexOf('dl:') === 0) return '選了「' + (label === 'dl:inst' ? '我的歌聲＋伴奏' : '我的歌聲＋原唱人聲') + '」（' + label + '）';
    return label ? (type === 'task_next' && target === 'T4' ? '勾選的紀錄：' + label : label) : '';
  }
  if (type === 'tour_end') return tourZh_(label);
  if (type === 'action') return '做了「' + (TRIGGER_ZH[target] || target) + '」，但不是目前這題要的動作' + (label ? '（' + label + '）' : '');
  return label;
}

// ---------- 收資料 ----------
// 收件過濾：編號要英文字母開頭（P01、TEST-A）；文字一律當純文字存（開頭是 = + - @ 會被試算表當公式，前面加 ' 擋掉）；
// 每次最多收 200 筆、每格最多 300 字。不合格的整包不收。
var PID_RE = /^[A-Za-z][A-Za-z0-9_-]{0,19}$/;
function txt_(v) {
  v = String(v === undefined || v === null ? '' : v).slice(0, 300);
  return /^[=+\-@]/.test(v) ? "'" + v : v;
}
function num_(v) { var n = Number(v); return v === '' || v === undefined || v === null || isNaN(n) ? '' : n; }
function time_(v) { var d = new Date(v); return isNaN(d.getTime()) ? txt_(v) : d; }

function doPost(e) {
  var body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return ContentService.createTextOutput('bad'); }
  if (!body || !PID_RE.test(String(body.pid || '')) || !Array.isArray(body.events)) return ContentService.createTextOutput('bad');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = rawSheet_();
    var now = new Date();
    var rows = body.events.slice(0, 200).map(function (ev) {
      ev = ev || {};
      var page = String(ev.page || ''), type = String(ev.type || ''), sec = String(ev.section || ''), target = String(ev.target || '');
      // 選歌的建議清單浮在卡片外面，點擊算在選歌區
      if (page === 'home' && type === 'click' && target.indexOf('song:') === 0 && !sec) sec = 'step-song';
      var btn = '', fname = '';
      if (type === 'click') {
        var i = feature_(page, sec, target);
        fname = i >= 0 ? FEATURES[i][3] : '未命名按鈕';
        btn = fname + ' ' + target;
      } else if (type === 'task_bar') {
        btn = '去填問卷 ' + target;
      }
      return [body.pid, time_(ev.t), zh_(PAGE_ZH, page), zh_(EVENT_ZH, type), txt_(btn), sectionZh_(page, sec),
        txt_(extra_(ev, page, fname)), num_(ev.dur), num_(ev.vis),
        type === 'task_start' || type === 'task_next' || type === 'task_skip' ? txt_(target) : txt_(ev.task),
        zh_(NAV_ZH, String(ev.nav || '')), num_(ev.seq), txt_(body.sid), now];
    });
    if (rows.length) {
      var r0 = sh.getLastRow() + 1;
      sh.getRange(r0, 1, rows.length, HEAD.length).setValues(rows);
      sh.getRange(r0, 2, rows.length, 1).setNumberFormat('yyyy/mm/dd hh:mm:ss.000');
      sh.getRange(r0, HEAD.length, rows.length, 1).setNumberFormat('yyyy/mm/dd hh:mm:ss');
    }
    return ContentService.createTextOutput('ok');
  } finally {
    lock.releaseLock();
  }
}

// 用瀏覽器打開部署網址時，顯示這行字，代表部署成功
function doGet() {
  return ContentService.createTextOutput('A-ISING 紀錄收件箱運作中');
}

function rawSheet_() {
  var ss = ss_();
  var sh = ss.getSheetByName(RAW) || ss.insertSheet(RAW);
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, HEAD.length).setValues([HEAD]).setFontWeight('bold')
      .setNotes([HEAD_NOTE]);
    sh.setFrozenRows(1);
  }
  return sh;
}

// 讀原始紀錄 → 依受試者、發生時間排好；重複送來的同一筆只留一次（分頁編號＋流水號＋發生時間相同）
// 每一筆記下它在「原始紀錄」是第幾列（row），寫進註解，方便回去對照。
function rawEvents_() {
  var sh = rawSheet_();
  if (sh.getLastRow() < 2) return [];
  var seen = {};
  return sh.getRange(2, 1, sh.getLastRow() - 1, HEAD.length).getValues().map(function (r, i) {
    var t = r[col_('發生時間')];
    var ms = t instanceof Date ? t.getTime() : (Date.parse(t) || 0);
    return {
      row: i + 2,
      pid: String(r[col_('受試者')]), ms: ms, page: code_(r[col_('頁面')]), type: code_(r[col_('事件')]),
      target: code_(r[col_('按鈕')]), section: code_(r[col_('區塊')]), extra: String(r[col_('補充')]),
      dur: Number(r[col_('停留毫秒')]) || 0, vis: Number(r[col_('可見毫秒')]) || 0,
      task: String(r[col_('任務')] || ''), nav: code_(r[col_('進入方式')]),
      seq: Number(r[col_('流水號')]) || 0, sid: String(r[col_('分頁編號')])
    };
  }).filter(function (e) {
    if (!e.pid || !e.type) return false;
    var k = e.pid + '|' + e.sid + '|' + e.seq + '|' + e.ms;
    if (seen[k]) return false;
    seen[k] = 1;
    return true;
  }).sort(function (a, b) {
    return a.pid < b.pid ? -1 : a.pid > b.pid ? 1 : (a.ms - b.ms) || (a.seq - b.seq);
  });
}

// 寫一張分析表。rows 裡可以放三種列：
//   陣列                              → 一般的一列（沒有註解）
//   { head: [欄名…], notes: [註解…] } → 欄名列（粗體），註解放在欄名格上，滑鼠移過去才看得到
//   { v: [值…], n: [註解…] }          → 資料列，每一格各有自己的註解（寫這一格是原始紀錄哪幾列算出來的）
// 第 1 列是欄名，資料從第 2 列開始。
function write_(name, rows) {
  var ss = ss_();
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  sh.clear();
  sh.clearNotes();
  sh.setFrozenRows(0);
  // 把整張表的數字格式設回「一般」：以前寫過「50%」的格子會被試算表記成百分比格式，
  // 不改回來的話，同一格放 5.8 會顯示成 580%（只用 clearFormat 清不掉，實測過）
  sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns()).clearFormat().setNumberFormat('General');
  var vals = [], notes = [], heads = [];
  rows.forEach(function (r, i) {
    if (Array.isArray(r)) { vals.push(r); notes.push([]); return; }
    if (r.head) heads.push(i + 1);
    vals.push(r.head || r.v);
    notes.push(r.notes || r.n || []);
  });
  var w = vals.reduce(function (m, r) { return Math.max(m, r.length); }, 1);
  function pad(list) { return list.map(function (r) { r = r.slice(); while (r.length < w) r.push(''); return r; }); }
  if (vals.length) {
    var rg = sh.getRange(1, 1, vals.length, w);
    rg.setValues(pad(vals));
    rg.setNotes(pad(notes).map(function (r) { return r.map(function (x) { return x || ''; }); }));
  }
  heads.forEach(function (n) { sh.getRange(n, 1, 1, w).setFontWeight('bold'); });
  for (var c = 1; c <= w; c++) sh.setColumnWidth(c, 150);
  sh.setFrozenRows(1);
  return sh;
}

function sec_(ms) { return Math.round(ms / 100) / 10; }
function pct_(a, b) { return b ? "'" + Math.round(a / b * 100) + '%' : ''; }   // 前面加 ' 讓試算表把它當成文字，不會變成百分比格式

// ---------- 寫註解用的小工具 ----------
// 時間寫成「時:分:秒.毫秒」（和原始紀錄「發生時間」欄顯示的一樣）
function clock_(ms) {
  try { return Utilities.formatDate(new Date(ms), ss_().getSpreadsheetTimeZone(), 'HH:mm:ss.SSS'); }
  catch (err) { return new Date(ms).toISOString().slice(11, 23); }
}
// 列號清單：第 3、8、12 列
function rows_(evs) { return evs.length ? '第 ' + evs.map(function (e) { return e.row; }).join('、') + ' 列' : ''; }
// 「事件」是某種的列，有幾列、是哪幾列
function countNote_(what, evs) {
  return evs.length ? what + '：\n' + rows_(evs) + '\n共 ' + evs.length + ' 列' : '原始紀錄裡沒有' + what + ' → 0';
}
// 補充欄去掉最後括號裡的程式代號，只留中文
function plain_(x) { return String(x || '').replace(/（[^（）]*(=|dl:)[^（）]*）$/, ''); }

// 切走的時間：從「切走」到下一次「切回來」（或下一次「進入頁面」）。回傳 [開始, 結束, 切走那列, 切回來那列]
function hiddenSpans_(mine) {
  var spans = [], from = null;
  mine.forEach(function (e) {
    if (e.type === 'tab_hidden' && from === null) from = e;
    else if ((e.type === 'tab_visible' || e.type === 'page_enter') && from !== null) { spans.push([from.ms, e.ms, from.row, e.row]); from = null; }
  });
  if (from !== null) spans.push([from.ms, Infinity, from.row, null]);
  return spans;
}
// 一段時間 [a, b] 裡面，切走的毫秒數
function hiddenIn_(spans, a, b) {
  return spans.reduce(function (s, x) { return s + Math.max(0, Math.min(b, x[1]) - Math.max(a, x[0])); }, 0);
}
// 一段時間 [a, b] 裡面，每一次切走各幾毫秒（寫註解用）
function hiddenList_(spans, a, b) {
  return spans.map(function (x) {
    return { ms: Math.max(0, Math.min(b, x[1]) - Math.max(a, x[0])), from: x[2], to: x[3] };
  }).filter(function (x) { return x.ms > 0; });
}
// 「總秒數 − 切走 = 扣掉切走的秒數」的註解
function seenNote_(totalMs, parts) {
  if (!parts.length) return '這段時間沒有切到別的分頁，\n所以和總秒數一樣：' + sec_(totalMs) + ' 秒';
  var hid = parts.reduce(function (s, x) { return s + x.ms; }, 0);
  return '總秒數 ' + sec_(totalMs) + ' 秒\n' + parts.map(function (x) {
    return '− 切走 ' + sec_(x.ms) + ' 秒（第 ' + x.from + ' 列切走 → ' + (x.to ? '第 ' + x.to + ' 列切回來' : '之後沒有切回來') + '）';
  }).join('\n') + '\n＝ ' + sec_(totalMs - hid) + ' 秒';
}

// ---------- 系統判定：換題的那一筆（換題 task_next）有沒有做對 ----------
// 每一題的要求（寫在註解和「各題統計」裡）
var TASK_RULE = {
  T1: '儲存時有測音域，歌是〈倒帶〉',
  T2: '〈倒帶〉、伴奏、Key −1、跳過前奏（有開「跳過前奏」或有拖進度條）',
  T3: '下載「我的歌聲＋伴奏」',
  T4: '勾選的紀錄剛好兩筆，兩筆都是〈愛如潮水〉'
};
// 回傳沒做到的項目；空的＝全部做到（成功）
function misses_(task, endEv) {
  var x = endEv.extra, miss = [];
  function has(k) { return new RegExp('(^|[\\s（(])' + k + '(?![\\w-])').test(x); }
  if (task === 'T1') {
    if (!has('range=1')) miss.push('沒有測音域');
    if (!has('song=rewind')) miss.push('歌不是〈倒帶〉');
  } else if (task === 'T2') {
    if (!has('song=rewind')) miss.push('歌不是〈倒帶〉');
    if (!has('mode=inst')) miss.push('不是伴奏');
    if (!has('key=-1')) miss.push('Key 不是 −1');
    if (!has('skip=1') && !has('seek=1')) miss.push('沒開跳過前奏，也沒拖進度條');
  } else if (task === 'T3') {
    if (!has('dl:inst')) miss.push('下載的不是「我的歌聲＋伴奏」');
  } else if (task === 'T4') {
    var list = x.replace(/^勾選的紀錄：/, '').split('、').filter(String);
    if (list.length !== 2) miss.push('勾了 ' + list.length + ' 筆，不是 2 筆');
    if (list.some(function (s) { return s.indexOf('愛如潮水') < 0; })) miss.push('有勾到不是〈愛如潮水〉的紀錄');
  }
  return miss;
}

// 每位受試者每一題的結果（任務完成、每人總覽都用）
function taskResults_(mine) {
  var spans = hiddenSpans_(mine), out = {};
  TASKS.forEach(function (t) {
    var start = mine.filter(function (e) { return e.type === 'task_start' && e.task === t; })[0];
    var end = mine.filter(function (e) { return (e.type === 'task_next' || e.type === 'task_skip') && e.task === t; }).pop();
    if (!start) { out[t] = null; return; }
    var inT = mine.filter(function (e) { return e.task === t; });
    var r = { started: true, ended: !!end, ok: false, why: '', total: '', seen: '', start: start, end: end, miss: [],
      clickEv: inT.filter(function (e) { return e.type === 'click'; }),
      promptEv: inT.filter(function (e) { return e.type === 'prompt'; }),
      deadEv: inT.filter(function (e) { return e.type === 'dead_click'; }) };
    r.clicks = r.clickEv.length; r.prompts = r.promptEv.length; r.dead = r.deadEv.length;
    if (end) {
      r.miss = end.type === 'task_next' ? misses_(t, end) : [];
      r.ok = end.type === 'task_next' && !r.miss.length;
      r.why = r.ok ? '' : end.type === 'task_skip' ? '跳過' : '做錯';
      r.totalMs = end.ms - start.ms;
      r.hid = hiddenList_(spans, start.ms, end.ms);
      r.total = sec_(r.totalMs);
      r.seen = sec_(r.totalMs - hiddenIn_(spans, start.ms, end.ms));
    }
    out[t] = r;
  });
  return out;
}

// 「結果」那一格的註解
function resultNote_(t, r) {
  if (!r) return '原始紀錄裡沒有這個人這一題的「任務開始」列 → 沒開始';
  if (!r.ended) return '有「任務開始」（第 ' + r.start.row + ' 列），\n但沒有「換題」或「跳過這題」的列 → 沒有結束紀錄';
  if (r.end.type === 'task_skip') return '根據：原始紀錄第 ' + r.end.row + ' 列\n「事件」是「跳過這題」→ 失敗（跳過）';
  return '根據：原始紀錄第 ' + r.end.row + ' 列（這題結束時記下的設定）\n設定：' + plain_(r.end.extra) +
    '\n' + t + ' 要求：' + TASK_RULE[t] + '\n' +
    (r.ok ? '全部符合 → 成功' : '不符合：' + r.miss.join('、') + ' → 失敗（做錯）');
}

// ---------- 整理 ----------
function summarize() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(60000)) return;   // 另一次 summarize 還在跑
  try { summarize_(); } finally { lock.releaseLock(); }
}

var PAGE_ORDER = ['home', 'practice', 'report', 'records'];

function summarize_() {
  var ev = rawEvents_();
  var pids = [];
  ev.forEach(function (e) { if (pids.indexOf(e.pid) < 0) pids.push(e.pid); });
  var byPid = {};
  pids.forEach(function (p) { byPid[p] = ev.filter(function (e) { return e.pid === p; }); });
  var results = {};
  pids.forEach(function (p) { results[p] = taskResults_(byPid[p]); });

  // 1. 任務完成（每一格都有註解）
  var t1 = [{ head: ['受試者', '任務', '結果', '失敗原因', '總秒數', '實際在看秒數', '點擊次數', '系統提示次數'],
    notes: ['原始紀錄的「受試者」欄', '每人 T1–T4 各一列；滑到格子上看這題從原始紀錄第幾列開始',
      '有照題目做完＝成功，其他＝失敗；滑到格子上看根據哪一列、怎麼判斷',
      '按「跳過這題」＝跳過；沒照題目做＝做錯', '這題結束的時間 − 開始的時間（原始紀錄「發生時間」欄）',
      '總秒數 − 切到別的分頁的時間', '做這題時點了幾下（原始紀錄「事件」欄是「點擊」的列）',
      '做這題時跳出幾次提醒（原始紀錄「事件」欄是「系統提示」的列）'] }];
  var stat = {};
  TASKS.forEach(function (t) { stat[t] = { start: [], ok: [], skip: [], wrong: [] }; });
  pids.forEach(function (p) {
    TASKS.forEach(function (t) {
      var r = results[p][t];
      var nTask = TASK_NAME[t] + (r ? '\n開始：原始紀錄第 ' + r.start.row + ' 列（任務開始）' + (r.ended ? '\n結束：第 ' + r.end.row + ' 列（' + (r.end.type === 'task_skip' ? '跳過這題' : '換題') + '）' : '') : '');
      if (!r) { t1.push({ v: [p, t, '沒開始', '', '', '', '', ''], n: ['', nTask, resultNote_(t, r)] }); return; }
      stat[t].start.push(p);
      var nClick = countNote_('「任務」是 ' + t + '、「事件」是「點擊」的列', r.clickEv);
      var nPrompt = countNote_('「任務」是 ' + t + '、「事件」是「系統提示」的列', r.promptEv);
      if (!r.ended) { t1.push({ v: [p, t, '沒有結束紀錄', '', '', '', r.clicks, r.prompts], n: ['', nTask, resultNote_(t, r), '', '', '', nClick, nPrompt] }); return; }
      if (r.ok) stat[t].ok.push(p); else if (r.why === '跳過') stat[t].skip.push(p); else stat[t].wrong.push(p);
      var nWhy = r.ok ? '' : r.why === '跳過' ? '第 ' + r.end.row + ' 列「事件」是「跳過這題」' : '第 ' + r.end.row + ' 列是「換題」，但 ' + r.miss.join('、');
      var nTotal = '第 ' + r.end.row + ' 列的發生時間 ' + clock_(r.end.ms) + '\n− 第 ' + r.start.row + ' 列的發生時間 ' + clock_(r.start.ms) + '\n＝ ' + r.total + ' 秒';
      t1.push({ v: [p, t, r.ok ? '成功' : '失敗', r.why, r.total, r.seen, r.clicks, r.prompts],
        n: ['', nTask, resultNote_(t, r), nWhy, nTotal, seenNote_(r.totalMs, r.hid), nClick, nPrompt] });
    });
  });
  t1.push([]);
  t1.push({ head: ['各題統計', '任務', '怎樣算成功', '開始的人數', '成功人數', '成功率', '失敗：跳過', '失敗：做錯'],
    notes: ['', '', '程式判斷「成功」用的條件', '上面這一題有「任務開始」的人數', '上面「結果」是成功的人數',
      '成功人數 ÷ 開始的人數', '上面「失敗原因」是跳過的人數', '上面「失敗原因」是做錯的人數'] });
  function who(list) { return list.length ? list.join('、') : ''; }
  TASKS.forEach(function (t) {
    var s = stat[t];
    t1.push({ v: ['', t + ' ' + TASK_NAME[t], TASK_RULE[t], s.start.length, s.ok.length, pct_(s.ok.length, s.start.length), s.skip.length, s.wrong.length],
      n: ['', '', '', who(s.start), who(s.ok), s.start.length ? s.ok.length + ' ÷ ' + s.start.length : '', who(s.skip), who(s.wrong)] });
  });
  write_('任務完成', t1);

  // 2. 使用導覽（每一列＝原始紀錄裡一列「導覽結束」）
  var t2 = [{ head: ['受試者', '怎麼結束', '看到第幾步', '總共幾步', '秒數', '怎麼打開的'],
    notes: ['原始紀錄「事件」欄是「導覽結束」的列，一列一次', '那列的「補充」欄', '那列的「補充」欄', '那列的「補充」欄',
      '那列的「停留毫秒」÷ 1000', '那列的「補充」欄'] }];
  ev.forEach(function (e) {
    if (e.type !== 'tour_end') return;
    var m = /how=(\w+) step=(\d+)\/(\d+) auto=(\d)/.exec(e.extra);
    if (!m) return;
    var src = '原始紀錄第 ' + e.row + ' 列的「補充」：\n' + plain_(e.extra);
    t2.push({ v: [e.pid, { done: '看完', skip: 'Skip', esc: '按 Esc' }[m[1]] || m[1], Number(m[2]), Number(m[3]),
      sec_(e.dur), m[4] === '1' ? '第一次進來自動播' : '自己按「使用導覽」'],
      n: ['原始紀錄第 ' + e.row + ' 列', src, src, src, '原始紀錄第 ' + e.row + ' 列的「停留毫秒」\n' + e.dur + ' ÷ 1000 ＝ ' + sec_(e.dur) + ' 秒', src] });
  });
  write_('使用導覽', t2);

  // 3. 停留時間
  var h3 = ['受試者'], hn3 = ['原始紀錄的「受試者」欄'];
  PAGE_ORDER.forEach(function (pg) {
    h3.push(PAGE_ZH[pg] + ' 看得到秒數', PAGE_ZH[pg] + ' 總秒數');
    hn3.push('這頁畫面真的有顯示的時間（原始紀錄「離開頁面」列的「可見毫秒」加總）', '這頁開著的時間，包含切走（原始紀錄「離開頁面」列的「停留毫秒」加總）');
  });
  h3.push('合計 看得到秒數', '合計 總秒數');
  hn3.push('四頁的看得到秒數相加', '四頁的總秒數相加');
  var t3 = [{ head: h3, notes: hn3 }];
  function sumNote(what, field, list) {
    if (!list.length) return '原始紀錄裡沒有這頁的「離開頁面」列 → 0';
    var s = list.reduce(function (a, e) { return a + e[field]; }, 0);
    return '「頁面」是' + what + '、「事件」是「離開頁面」的列，\n把「' + (field === 'vis' ? '可見毫秒' : '停留毫秒') + '」加起來：\n' +
      list.map(function (e) { return '第 ' + e.row + ' 列 ' + e[field]; }).join('\n') + '\n＝ ' + s + ' 毫秒 ＝ ' + sec_(s) + ' 秒';
  }
  pids.forEach(function (p) {
    var row = [p], nn = [''], sv = 0, sd = 0, pv = [], pd = [];
    PAGE_ORDER.forEach(function (pg) {
      var list = byPid[p].filter(function (e) { return e.type === 'page_leave' && e.page === pg; });
      var v = list.reduce(function (a, e) { return a + e.vis; }, 0), d = list.reduce(function (a, e) { return a + e.dur; }, 0);
      sv += v; sd += d;
      pv.push(PAGE_ZH[pg] + ' ' + v); pd.push(PAGE_ZH[pg] + ' ' + d);
      row.push(sec_(v), sec_(d));
      nn.push(sumNote(PAGE_ZH[pg], 'vis', list), sumNote(PAGE_ZH[pg], 'dur', list));
    });
    row.push(sec_(sv), sec_(sd));
    nn.push('四頁的可見毫秒相加：\n' + pv.join(' + ') + '\n＝ ' + sv + ' 毫秒 ＝ ' + sec_(sv) + ' 秒',
      '四頁的停留毫秒相加：\n' + pd.join(' + ') + '\n＝ ' + sd + ' 毫秒 ＝ ' + sec_(sd) + ' 秒');
    t3.push({ v: row, n: nn });
  });
  write_('停留時間', t3);

  // 4. 首頁各步驟：從點到某一區開始算，到點到別區或離開首頁為止
  var SECS = [['step-range', '測音域'], ['step-pitch', '聽音跟唱'], ['step-song', '選歌'], ['report', '首頁報告']];
  var h4 = ['受試者'], hn4 = ['原始紀錄的「受試者」欄'];
  SECS.forEach(function (s) {
    h4.push(s[1] + ' 總秒數', s[1] + ' 扣掉切走秒數', s[1] + ' 點擊次數');
    hn4.push('在首頁點到「' + SECTION_ZH[s[0]] + '」開始，到點了別區或離開首頁為止的時間（原始紀錄「發生時間」相減，來回好幾段就加總）',
      '總秒數 − 這段時間切到別的分頁的時間', '原始紀錄「頁面」是首頁、「區塊」是' + SECTION_ZH[s[0]] + '、「事件」是「點擊」的列數');
  });
  var t4 = [{ head: h4, notes: hn4 }];
  pids.forEach(function (p) {
    var mine = byPid[p], spans = hiddenSpans_(mine), acc = {};
    SECS.forEach(function (s) { acc[s[0]] = { segs: [], clicks: [] }; });
    var cur = null, from = null;
    function close(e) {
      if (cur) acc[cur].segs.push({ a: from, b: e });
      cur = null;
    }
    mine.forEach(function (e) {
      if (e.page !== 'home') return;
      if (e.type === 'page_leave') { close(e); return; }
      if (e.type !== 'click' && e.type !== 'dead_click') return;
      var inSec = acc[e.section] ? e.section : null;
      if (inSec && e.type === 'click') acc[inSec].clicks.push(e);
      if (inSec === cur) return;
      close(e);
      if (inSec) { cur = inSec; from = e; }
    });
    if (mine.length) close(mine[mine.length - 1]);
    var row = [p], nn = [''];
    SECS.forEach(function (s) {
      var a = acc[s[0]], tot = 0, parts = [];
      var lines = a.segs.map(function (g) {
        var ms = g.b.ms - g.a.ms;
        tot += ms;
        parts = parts.concat(hiddenList_(spans, g.a.ms, g.b.ms));
        return '第 ' + g.a.row + ' 列 ' + clock_(g.a.ms) + ' → 第 ' + g.b.row + ' 列 ' + clock_(g.b.ms) + '：' + sec_(ms) + ' 秒';
      });
      row.push(sec_(tot), sec_(tot - parts.reduce(function (x, y) { return x + y.ms; }, 0)), a.clicks.length);
      nn.push(lines.length ? '從點到這區那列，到點了別區或離開首頁那列：\n' + lines.join('\n') + (lines.length > 1 ? '\n加總 ＝ ' + sec_(tot) + ' 秒' : '') : '沒有點過這一區 → 0',
        lines.length ? seenNote_(tot, parts) : '沒有點過這一區 → 0',
        countNote_('「頁面」是首頁、「區塊」是' + SECTION_ZH[s[0]] + '、「事件」是「點擊」的列', a.clicks));
    });
    t4.push({ v: row, n: nn });
  });
  write_('首頁各步驟', t4);

  // 5. 動線
  var t5 = [{ head: ['受試者', '範圍', '換頁次數', '重新整理次數', '按上一頁次數', '走過的頁面'],
    notes: ['原始紀錄的「受試者」欄', '全部＝這個人所有的列；T1–T4＝原始紀錄「任務」欄是這題的列',
      '原始紀錄「事件」是「進入頁面」、「進入方式」不是「重新整理」的列數（第一次進網站那頁不算）',
      '原始紀錄「事件」是「進入頁面」、「進入方式」是「重新整理」的列數',
      '原始紀錄「事件」是「進入頁面」、「進入方式」是「上一頁或下一頁」的列數',
      '依時間把「進入頁面」列的「頁面」串起來；同一頁連續出現只寫一次'] }];
  function path(evs) {
    var list = [], seq = [], moves = [], reload = [], back = [];
    evs.forEach(function (e) {
      if (e.type === 'task_start' && !list.length) { list.push(e.page); seq.push('第 ' + e.row + ' 列（任務開始）' + PAGE_ZH[e.page]); }
      if (e.type !== 'page_enter') return;
      if (e.nav === 'reload') reload.push(e);
      else if (list.length) moves.push(e);
      if (e.nav === 'back_forward') back.push(e);
      if (list[list.length - 1] !== e.page) { list.push(e.page); seq.push('第 ' + e.row + ' 列 ' + (PAGE_ZH[e.page] || e.page)); }
    });
    return { v: [moves.length, reload.length, back.length, list.map(function (x) { return PAGE_ZH[x] || x; }).join(' → ')],
      n: [countNote_('「事件」是「進入頁面」、「進入方式」不是「重新整理」的列', moves),
        countNote_('「事件」是「進入頁面」、「進入方式」是「重新整理」的列', reload),
        countNote_('「事件」是「進入頁面」、「進入方式」是「上一頁或下一頁」的列', back),
        seq.length ? seq.join('\n→ ') : ''] };
  }
  pids.forEach(function (p) {
    var mine = byPid[p], a = path(mine);
    t5.push({ v: [p, '全部'].concat(a.v), n: ['', '這個人所有的列（原始紀錄第 ' + mine[0].row + ' 列起）'].concat(a.n) });
    TASKS.forEach(function (t) {
      var inT = mine.filter(function (e) { return e.task === t; });
      if (!inT.length) return;
      var b = path(inT);
      t5.push({ v: [p, t + ' ' + TASK_NAME[t]].concat(b.v), n: ['', '原始紀錄「任務」欄是 ' + t + ' 的列（第 ' + inT[0].row + ' 列到第 ' + inT[inT.length - 1].row + ' 列之間）'].concat(b.n) });
    });
  });
  write_('動線', t5);

  // 6. 功能點擊（註解只放在欄名上）
  var cnt = FEATURES.map(function () { return { n: 0, who: {} }; });
  var unnamed = {}, dead = {};
  ev.forEach(function (e) {
    if (e.type === 'click') {
      var i = feature_(e.page, e.section, e.target);
      if (i >= 0) { cnt[i].n++; cnt[i].who[e.pid] = 1; return; }
      var k = e.page + '|' + e.section + '|' + e.target;
      if (!unnamed[k]) unnamed[k] = { e: e, n: 0, who: {} };
      unnamed[k].n++; unnamed[k].who[e.pid] = 1;
    } else if (e.type === 'dead_click') {
      var d = e.page + '|' + e.section + '|' + e.extra;
      if (!dead[d]) dead[d] = { e: e, n: 0, who: {} };
      dead[d].n++; dead[d].who[e.pid] = 1;
    }
  });
  var t6 = [{ head: ['功能', '頁面', '按鈕代號', '點過的人數', '總點擊次數'],
    notes: ['網站上每個能點的東西一列，沒人點過也會列出來（名稱＝原始紀錄「按鈕」欄前面的中文）',
      '這個功能在哪一頁（「每頁」＝每一頁都有）', '原始紀錄「按鈕」欄最後面的英文代號',
      '原始紀錄「事件」是「點擊」、「按鈕」是這個功能的列，有幾個不同的受試者', '同樣那些列，總共幾列'] }];
  FEATURES.forEach(function (f, i) {
    t6.push([f[3], f[0] === '*' ? '每頁' : PAGE_ZH[f[0]], f[2], Object.keys(cnt[i].who).length, cnt[i].n]);
  });
  t6.push([]);
  t6.push({ head: ['未命名按鈕', '頁面', '按鈕代號', '點過的人數', '總點擊次數', '區塊', '補充'],
    notes: ['原始紀錄「按鈕」欄寫「未命名按鈕」的列（功能清單裡沒有的按鈕）。正常應該是空的；有東西代表清單漏了，要補',
      '那些列的「頁面」', '那些列「按鈕」欄最後面的代號', '有幾個不同的受試者', '總共幾列', '那些列的「區塊」', '那些列的「補充」'] });
  Object.keys(unnamed).forEach(function (k) {
    var o = unnamed[k];
    t6.push(['', PAGE_ZH[o.e.page] || o.e.page, o.e.target, Object.keys(o.who).length, o.n, o.e.section, o.e.extra]);
  });
  t6.push([]);
  t6.push({ head: ['點到不能點的地方', '頁面', '區塊', '點過的人數', '總點擊次數', '點到哪裡'],
    notes: ['原始紀錄「事件」是「點到不能點的地方」的列（受試者以為能點的字或圖）。點到同一個地方的算一組，次數多的排前面',
      '那組的「頁面」', '那組的「區塊」', '有幾個不同的受試者', '總共幾列', '那組的「補充」：點到的字（括號裡是網頁元素種類）'] });
  Object.keys(dead).sort(function (a, b) { return dead[b].n - dead[a].n; }).forEach(function (k) {
    var o = dead[k];
    t6.push(['', PAGE_ZH[o.e.page] || o.e.page, SECTION_ZH[o.e.section] || o.e.section, Object.keys(o.who).length, o.n, o.e.extra]);
  });
  write_('功能點擊', t6);

  // 7–8. 問卷
  var survey = scoreSurvey_();

  // 9. 每人總覽（註解只放在欄名上：每一欄都是從別張分析表搬過來的）
  var t9 = [{ head: ['受試者'].concat(TASKS, ['成功題數', '跳過題數', '四題總秒數', '四題實際在看秒數', '四題點擊次數', '系統提示次數',
    '點到不能點的地方次數', '第一次的導覽', 'SUS（0–100）', 'PU 平均（1–7）']),
    notes: ['原始紀錄的「受試者」欄，加上只有交問卷的人',
      '「任務完成」表 T1 那列的「結果」（失敗的話括號寫「失敗原因」）', '「任務完成」表 T2 那列的「結果」', '「任務完成」表 T3 那列的「結果」', '「任務完成」表 T4 那列的「結果」',
      'T1–T4 是「成功」的題數', 'T1–T4 是「失敗（跳過）」的題數',
      '「任務完成」表四題的「總秒數」相加', '「任務完成」表四題的「實際在看秒數」相加', '「任務完成」表四題的「點擊次數」相加',
      '「任務完成」表四題的「系統提示次數」相加', '原始紀錄「任務」欄是 T1–T4、「事件」是「點到不能點的地方」的列數',
      '「使用導覽」表裡「第一次進來自動播」那一列的「怎麼結束」', '「問卷分數」表的「SUS」欄', '「問卷分數」表的「PU 平均」欄'] }];
  var all = pids.slice();
  Object.keys(survey).forEach(function (p) { if (all.indexOf(p) < 0) all.push(p); });
  all.forEach(function (p) {
    var res = results[p] || {}, row = [p], ok = 0, skip = 0, tot = 0, seen = 0, clicks = 0, prompts = 0, deadN = 0;
    TASKS.forEach(function (t) {
      var r = res[t];
      if (!r) { row.push(''); return; }
      row.push(!r.ended ? '沒有結束紀錄' : r.ok ? '成功' : '失敗（' + r.why + '）');
      if (r.ok) ok++;
      if (r.why === '跳過') skip++;
      tot += Number(r.total) || 0; seen += Number(r.seen) || 0;
      clicks += r.clicks; prompts += r.prompts; deadN += r.dead;
    });
    var tour = (byPid[p] || []).filter(function (e) { return e.type === 'tour_end' && /auto=1/.test(e.extra); })[0];
    var how = tour ? (/how=done/.test(tour.extra) ? '看完' : /how=skip/.test(tour.extra) ? 'Skip' : '按 Esc') : '';
    var s = survey[p] || {};
    row.push(ok, skip, Math.round(tot * 10) / 10, Math.round(seen * 10) / 10, clicks, prompts, deadN, how,
      s.sus === undefined ? '' : s.sus, s.pu === undefined ? '' : s.pu);
    t9.push(row);
  });
  write_('每人總覽', t9);

  var old = ss_().getSheetByName('說明');   // 以前的「說明」工作表已拿掉，改成註解
  if (old) ss_().deleteSheet(old);
}

// ---------- 問卷（Google 表單） ----------
// 題目文字和設計文件一致：SUS 依 Brooke (1996) 標準版（正反題不變），中文寫得更白話（Lewis, 2018：小幅改字不影響信效度），
// 第 8 題依 Lewis (2018) 用「笨拙」；PU 依 Davis (1989) 改寫。
var FORM_DESC = '謝謝你完成剛才的任務！這份問卷約 5 分鐘，答案沒有對錯，請依照剛才使用的感覺作答。\n填寫時請不要關掉這個分頁，關掉的話已填的答案可能會不見。';
var FORM_PID = '受試者編號（自動帶入，不用改）';
var FORM_PAGE = '剛才做任務時，你停留最久的頁面（自動帶入，不用改）';
var SUS_ITEMS = [
  '我想我會願意經常使用 A-ISING。',
  '我覺得 A-ISING 設計得太複雜，很多地方其實可以更簡單。',
  '我覺得 A-ISING 很容易使用。',
  '我覺得要有懂技術的人幫忙，我才會用 A-ISING。',
  '我覺得 A-ISING 的各個功能之間銜接得很順。',
  '我覺得 A-ISING 很多地方前後不一樣（例如同樣的功能，在不同頁面的樣子或用法不同）。',
  '我想大部分的人都能很快學會使用 A-ISING。',
  '我覺得 A-ISING 用起來很笨拙、不順手。',
  '我使用 A-ISING 時很有信心，知道自己在做什麼。',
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

// 問卷分數：每位受試者的 SUS（0–100）和 PU（1–7 平均），寫成「問卷計分明細」（看得到公式）和「問卷分數」兩張表
// 照表單上「1–5 分」和「1–7 分」題目的順序找欄位，所以在表單上改題目文字也算得出來；
// 只要不調整 SUS、PU 題目的先後順序就好。回傳 { 受試者: { sus, pu, page } } 給「每人總覽」用。
function colLetter_(n) { var s = ''; while (n > 0) { var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }

function scoreSurvey_() {
  var out = {};
  var ss = ss_();
  var sh = ss.getSheets().filter(function (s) { return s.getFormUrl && s.getFormUrl(); })[0];
  var rows = [];
  if (sh && sh.getLastRow() >= 2) {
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
    var data = sh.getDataRange().getValues(), head = data[0].map(String);
    var col = function (t) { return head.indexOf(t); };
    data.slice(1).forEach(function (r) {
      var pid = String(r[col(pidT)] || '').trim();
      if (!pid) return;
      rows.push({ pid: pid, page: r[col(pageT)], sus: sus.map(function (t) { return Number(r[col(t)]) || ''; }),
        pu: pu.map(function (t) { return Number(r[col(t)]) || ''; }) });
    });
  }

  // 問卷計分明細：每題「原始」旁邊就是「換算」（換算的格子是公式，點一下就看得到怎麼算）
  // 欄位：A 受試者；B–U 是 SUS1 原始、SUS1 換算、SUS2 原始、SUS2 換算…；V 換算合計；W SUS 分數；X–AC PU1–PU6；AD PU 平均
  var head1 = ['受試者'], n7 = ['表單回應的「受試者編號」'];
  for (var i = 1; i <= 10; i++) {
    head1.push('SUS' + i + ' 原始', 'SUS' + i + ' 換算');
    n7.push('表單回應 SUS 第 ' + i + ' 題的分數（1–5）',
      i % 2 === 1 ? '正面題：原始分數 − 1（0–4）' : '反面題：5 − 原始分數（0–4）');
  }
  head1.push('換算合計', 'SUS 分數（合計×2.5）');
  n7.push('SUS1–SUS10 的換算分數相加（0–40）', '換算合計 × 2.5（0–100 分）');
  for (i = 1; i <= 6; i++) { head1.push('PU' + i); n7.push('表單回應 PU 第 ' + i + ' 題的分數（1–7）'); }
  head1.push('PU 平均');
  n7.push('PU1–PU6 的平均，取到小數 2 位');
  var t7 = [{ head: head1, notes: n7 }];
  rows.forEach(function (x, k) {
    var rr = k + 2;   // 第 1 列是欄名，資料從第 2 列開始
    var row = [x.pid], conv = [];
    for (var j = 0; j < 10; j++) {
      var c = colLetter_(2 + 2 * j) + rr;   // 這題「原始」的格子
      row.push(x.sus[j] === undefined ? '' : x.sus[j]);
      row.push(j % 2 === 0 ? '=' + c + '-1' : '=5-' + c);   // 第 1、3、5、7、9 題：分數−1；第 2、4、6、8、10 題：5−分數
      conv.push(colLetter_(3 + 2 * j) + rr);
    }
    row.push('=SUM(' + conv.join(',') + ')');
    row.push('=' + colLetter_(22) + rr + '*2.5');
    for (j = 0; j < 6; j++) row.push(x.pu[j] === undefined ? '' : x.pu[j]);
    row.push('=ROUND(AVERAGE(' + colLetter_(24) + rr + ':' + colLetter_(29) + rr + '),2)');
    t7.push(row);
  });
  write_('問卷計分明細', t7);

  // 問卷分數（只放結果）
  var t8 = [{ head: ['受試者', '停最久的頁面', 'SUS（0–100）', 'PU 平均（1–7）'],
    notes: ['表單回應的「受試者編號」（同一人交兩次，以最後一次為準）', '表單回應的「停留最久的頁面」（網站自動帶入：做任務時畫面看得到最久的那頁）',
      '「問卷計分明細」表的「SUS 分數」', '「問卷計分明細」表的「PU 平均」'] }];
  rows.forEach(function (x) {
    var ok = x.sus.length === 10 && x.sus.every(function (v) { return v !== ''; });
    var s = 0;
    x.sus.forEach(function (v, j) { s += j % 2 === 0 ? v - 1 : 5 - v; });
    var pv = x.pu.filter(function (v) { return v !== ''; });
    var p = pv.length ? Math.round(pv.reduce(function (a, v) { return a + v; }, 0) / pv.length * 100) / 100 : '';
    var sus = ok ? s * 2.5 : '';
    t8.push([x.pid, x.page, sus, p]);
    out[x.pid] = { sus: sus, pu: p, page: x.page };   // 同一人交兩次，以最後一次為準
  });
  write_('問卷分數', t8);
  return out;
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


// ---------- 一次性的工具（名稱後面加 _，不會出現在上方的下拉選單，避免誤按） ----------
// 把表單上 10 題 SUS 的題目換成 SUS_ITEMS 的文字（只改題目文字，順序、分數範圍都不動）
function updateSusTitles_() {
  var form = FormApp.openById(sheet_('問卷設定').getRange(4, 2).getValue());
  var items = form.getItems(FormApp.ItemType.SCALE).filter(function (it) { return it.asScaleItem().getUpperBound() === 5; });
  if (items.length !== SUS_ITEMS.length) throw new Error('表單上 1–5 分的題目不是 10 題，沒有改');
  items.forEach(function (it, i) { it.setTitle(SUS_ITEMS[i]); });
}
// 清掉所有紀錄：原始紀錄（換成新欄位）、表單所有回覆、表單回覆工作表的資料列，再重算一次分析表
function resetData_() {
  var ss = ss_();
  var raw = ss.getSheetByName(RAW);
  if (raw) { raw.clear(); raw.clearNotes(); raw.setFrozenRows(0); }
  rawSheet_();
  var form = FormApp.openById(sheet_('問卷設定').getRange(4, 2).getValue());
  form.deleteAllResponses();
  ss.getSheets().forEach(function (s) {
    if (s.getFormUrl && s.getFormUrl() && s.getLastRow() > 1) s.deleteRows(2, s.getLastRow() - 1);
  });
  summarize_();
}

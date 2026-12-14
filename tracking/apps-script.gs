// 作業三 UX 評估：Google 試算表收件箱（第三版）
// 這個程式做兩件事：
// 1. 收資料（doPost）：測試版網頁會把受試者的每一個操作送過來，每個操作寫成「原始紀錄」的一列。
//    寫進去的時候順便把代號翻成中文，例如 click → 「點擊 click」。
// 2. 整理（summarize）：把「原始紀錄」和問卷回覆整理成分析表。
//    已設定自動執行：每次有人交問卷、以及每小時各一次（setupAuto 設定的），不用自己按。
//    每張表在做什麼、每一欄怎麼算，寫在「說明」工作表。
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
  '發生了什麼事，例如「點擊 click」「切走 tab_hidden」「換題 task_next」。完整清單見「說明」工作表。',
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
function rawEvents_() {
  var sh = rawSheet_();
  if (sh.getLastRow() < 2) return [];
  var seen = {};
  return sh.getRange(2, 1, sh.getLastRow() - 1, HEAD.length).getValues().map(function (r) {
    var t = r[col_('發生時間')];
    var ms = t instanceof Date ? t.getTime() : (Date.parse(t) || 0);
    return {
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

// 寫一張分析表：第 1 列灰字說明、第 2 列欄名、第 3 列起是資料
function write_(name, note, rows) {
  var ss = ss_();
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  sh.clear();
  sh.setFrozenRows(0);
  var w = rows.reduce(function (m, r) { return Math.max(m, r.length); }, 1);
  rows = rows.map(function (r) { r = r.slice(); while (r.length < w) r.push(''); return r; });
  sh.getRange(1, 1).setValue(note).setFontColor('#777777').setFontStyle('italic');
  if (rows.length) sh.getRange(2, 1, rows.length, w).setValues(rows);
  sh.getRange(2, 1, 1, w).setFontWeight('bold');
  sh.setFrozenRows(2);
  return sh;
}

function sec_(ms) { return Math.round(ms / 100) / 10; }
function pct_(a, b) { return b ? Math.round(a / b * 100) + '%' : ''; }

// 切走的時間：從「切走」到下一次「切回來」（或下一次「進入頁面」）。回傳 [開始, 結束] 的清單
function hiddenSpans_(mine) {
  var spans = [], from = null;
  mine.forEach(function (e) {
    if (e.type === 'tab_hidden' && from === null) from = e.ms;
    else if ((e.type === 'tab_visible' || e.type === 'page_enter') && from !== null) { spans.push([from, e.ms]); from = null; }
  });
  if (from !== null) spans.push([from, Infinity]);
  return spans;
}
// 一段時間 [a, b] 裡面，切走的毫秒數
function hiddenIn_(spans, a, b) {
  return spans.reduce(function (s, x) { return s + Math.max(0, Math.min(b, x[1]) - Math.max(a, x[0])); }, 0);
}

// ---------- 系統判定：換題的那一筆（換題 task_next）有沒有做對 ----------
function judge_(task, endEv) {
  var x = endEv.extra;
  function has(k) { return new RegExp('(^|[\\s（(])' + k + '(?![\\w-])').test(x); }
  if (task === 'T1') return has('range=1') && has('song=rewind');
  if (task === 'T2') return has('song=rewind') && has('key=-1') && has('mode=inst') && (has('skip=1') || has('seek=1'));
  if (task === 'T3') return has('dl:inst');
  if (task === 'T4') {
    var list = x.replace(/^勾選的紀錄：/, '').split('、');
    return list.length === 2 && list.every(function (s) { return s.indexOf('愛如潮水') >= 0; });
  }
  return false;
}

// 每位受試者每一題的結果（任務完成、每人總覽都用）
function taskResults_(mine) {
  var spans = hiddenSpans_(mine), out = {};
  TASKS.forEach(function (t) {
    var start = mine.filter(function (e) { return e.type === 'task_start' && e.task === t; })[0];
    var end = mine.filter(function (e) { return (e.type === 'task_next' || e.type === 'task_skip') && e.task === t; }).pop();
    if (!start) { out[t] = null; return; }
    var r = { started: true, ended: !!end, ok: false, why: '', total: '', seen: '', clicks: 0, prompts: 0, dead: 0 };
    var inT = mine.filter(function (e) { return e.task === t; });
    r.clicks = inT.filter(function (e) { return e.type === 'click'; }).length;
    r.prompts = inT.filter(function (e) { return e.type === 'prompt'; }).length;
    r.dead = inT.filter(function (e) { return e.type === 'dead_click'; }).length;
    if (end) {
      r.ok = end.type === 'task_next' && judge_(t, end);
      r.why = r.ok ? '' : end.type === 'task_skip' ? '跳過' : '做錯';
      r.total = sec_(end.ms - start.ms);
      r.seen = sec_(end.ms - start.ms - hiddenIn_(spans, start.ms, end.ms));
    }
    out[t] = r;
  });
  return out;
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

  // 1. 任務完成
  var t1 = [['受試者', '任務', '結果', '失敗原因', '總秒數', '實際在看秒數', '點擊次數', '系統提示次數']];
  var stat = {};
  TASKS.forEach(function (t) { stat[t] = { start: 0, ok: 0, skip: 0, wrong: 0 }; });
  pids.forEach(function (p) {
    TASKS.forEach(function (t) {
      var r = results[p][t];
      if (!r) { t1.push([p, t, '沒開始', '', '', '', '', '']); return; }
      stat[t].start++;
      if (!r.ended) { t1.push([p, t, '沒有結束紀錄', '', '', '', r.clicks, r.prompts]); return; }
      if (r.ok) stat[t].ok++; else if (r.why === '跳過') stat[t].skip++; else stat[t].wrong++;
      t1.push([p, t, r.ok ? '成功' : '失敗', r.why, r.total, r.seen, r.clicks, r.prompts]);
    });
  });
  t1.push([]);
  t1.push(['各題統計', '任務', '開始的人數', '成功人數', '成功率', '失敗：跳過', '失敗：做錯']);
  TASKS.forEach(function (t) {
    var s = stat[t];
    t1.push(['', t + ' ' + TASK_NAME[t], s.start, s.ok, pct_(s.ok, s.start), s.skip, s.wrong]);
  });
  write_('任務完成', '每位受試者每一題做得怎樣。成功＝做到換題動作而且做對；失敗分「跳過」（按了跳過這題）和「做錯」（有換題但設定不對）。成功率＝成功人數 ÷ 開始這題的人數。詳細算法見「說明」。', t1);

  // 2. 使用導覽
  var t2 = [['受試者', '怎麼結束', '看到第幾步', '總共幾步', '秒數', '怎麼打開的']];
  ev.forEach(function (e) {
    if (e.type !== 'tour_end') return;
    var m = /how=(\w+) step=(\d+)\/(\d+) auto=(\d)/.exec(e.extra);
    if (!m) return;
    t2.push([e.pid, { done: '看完', skip: 'Skip', esc: '按 Esc' }[m[1]] || m[1], Number(m[2]), Number(m[3]),
      sec_(e.dur), m[4] === '1' ? '第一次進來自動播' : '自己按「使用導覽」']);
  });
  write_('使用導覽', '每看一次使用導覽一列。「看完」＝按到最後一步；Skip＝中途按 Skip；按 Esc＝按鍵盤 Esc 關掉。導覽的時間不算在任務一裡面。', t2);

  // 3. 停留時間
  var h3 = ['受試者'];
  PAGE_ORDER.forEach(function (pg) { h3.push(PAGE_ZH[pg] + ' 看得到秒數', PAGE_ZH[pg] + ' 總秒數'); });
  h3.push('合計 看得到秒數', '合計 總秒數');
  var t3 = [h3];
  pids.forEach(function (p) {
    var row = [p], sv = 0, sd = 0;
    PAGE_ORDER.forEach(function (pg) {
      var v = 0, d = 0;
      byPid[p].forEach(function (e) { if (e.type === 'page_leave' && e.page === pg) { v += e.vis; d += e.dur; } });
      sv += v; sd += d;
      row.push(sec_(v), sec_(d));
    });
    row.push(sec_(sv), sec_(sd));
    t3.push(row);
  });
  write_('停留時間', '每位受試者在每一頁總共待多久（從開始到結束全部，包含導覽）。「看得到」＝畫面真的在眼前；「總秒數」＝包含切到別的分頁或縮小視窗的時間。', t3);

  // 4. 首頁各步驟
  var SECS = [['step-range', '測音域'], ['step-pitch', '聽音跟唱'], ['step-song', '選歌'], ['report', '首頁報告']];
  var h4 = ['受試者'];
  SECS.forEach(function (s) { h4.push(s[1] + ' 總秒數', s[1] + ' 扣掉切走秒數', s[1] + ' 點擊次數'); });
  var t4 = [h4];
  pids.forEach(function (p) {
    var mine = byPid[p], spans = hiddenSpans_(mine), acc = {};
    SECS.forEach(function (s) { acc[s[0]] = { tot: 0, seen: 0, n: 0 }; });
    var cur = null, from = 0;
    function close(ms) {
      if (cur) { acc[cur].tot += ms - from; acc[cur].seen += ms - from - hiddenIn_(spans, from, ms); }
      cur = null;
    }
    mine.forEach(function (e) {
      if (e.page !== 'home') return;
      if (e.type === 'page_leave') { close(e.ms); return; }
      if (e.type !== 'click' && e.type !== 'dead_click') return;
      var inSec = acc[e.section] ? e.section : null;
      if (inSec && e.type === 'click') acc[inSec].n++;
      if (inSec === cur) return;
      close(e.ms);
      if (inSec) { cur = inSec; from = e.ms; }
    });
    close(mine.length ? mine[mine.length - 1].ms : 0);
    var row = [p];
    SECS.forEach(function (s) { row.push(sec_(acc[s[0]].tot), sec_(acc[s[0]].seen), acc[s[0]].n); });
    t4.push(row);
  });
  write_('首頁各步驟', '首頁四個區塊各花多久、點幾下。時間＝從點了這一區開始，到點了別的地方或離開首頁為止（一個人來回好幾次就加總）。', t4);

  // 5. 動線
  var t5 = [['受試者', '範圍', '換頁次數', '重新整理次數', '按上一頁次數', '走過的頁面']];
  function path(evs) {
    var list = [], moves = 0, reload = 0, back = 0;
    evs.forEach(function (e) {
      if (e.type === 'task_start' && !list.length) list.push(e.page);
      if (e.type !== 'page_enter') return;
      if (e.nav === 'reload') reload++;
      else if (list.length) moves++;
      if (e.nav === 'back_forward') back++;
      if (list[list.length - 1] !== e.page) list.push(e.page);
    });
    return [moves, reload, back, list.map(function (x) { return PAGE_ZH[x] || x; }).join(' → ')];
  }
  pids.forEach(function (p) {
    var mine = byPid[p];
    t5.push([p, '全部'].concat(path(mine)));
    TASKS.forEach(function (t) {
      var inT = mine.filter(function (e) { return e.task === t; });
      if (inT.length) t5.push([p, t + ' ' + TASK_NAME[t]].concat(path(inT)));
    });
  });
  write_('動線', '每位受試者依序走過哪些頁面。「全部」＝從頭到尾；T1–T4＝只看做那一題的期間。連續重新整理同一頁只寫一次頁名，次數另外算。', t5);

  // 6. 功能點擊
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
  var t6 = [['功能', '頁面', '按鈕代號', '點過的人數', '總點擊次數']];
  FEATURES.forEach(function (f, i) {
    t6.push([f[3], f[0] === '*' ? '每頁' : PAGE_ZH[f[0]], f[2], Object.keys(cnt[i].who).length, cnt[i].n]);
  });
  t6.push([]);
  t6.push(['未命名按鈕（功能清單沒有的按鈕；正常應該是空的，有東西代表清單漏了要補）', '頁面', '按鈕代號', '點過的人數', '總點擊次數', '區塊', '補充']);
  Object.keys(unnamed).forEach(function (k) {
    var o = unnamed[k];
    t6.push(['', PAGE_ZH[o.e.page] || o.e.page, o.e.target, Object.keys(o.who).length, o.n, o.e.section, o.e.extra]);
  });
  t6.push([]);
  t6.push(['點到不能點的地方（受試者以為能點的字或圖）', '頁面', '區塊', '點過的人數', '總點擊次數', '點到哪裡']);
  Object.keys(dead).sort(function (a, b) { return dead[b].n - dead[a].n; }).forEach(function (k) {
    var o = dead[k];
    t6.push(['', PAGE_ZH[o.e.page] || o.e.page, SECTION_ZH[o.e.section] || o.e.section, Object.keys(o.who).length, o.n, o.e.extra]);
  });
  write_('功能點擊', '網站上每一個能點的東西被幾個人點過、總共點幾次（0 次也列出來）。下面兩塊：清單漏掉的按鈕、受試者點到不能點的地方。', t6);

  // 7–8. 問卷
  var survey = scoreSurvey_();

  // 9. 每人總覽
  var t9 = [['受試者'].concat(TASKS, ['成功題數', '跳過題數', '四題總秒數', '四題實際在看秒數', '四題點擊次數', '系統提示次數',
    '點到不能點的地方次數', '第一次的導覽', 'SUS（0–100）', 'PU 平均（1–7）'])];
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
  write_('每人總覽', '一個人一列，把各張表的重點放在一起。秒數、點擊、提示都只算做 T1–T4 的期間。', t9);

  explain_();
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

  // 問卷計分明細：原始分數 → 換算分數（儲存格裡是公式，點一下就看得到怎麼算）
  var head1 = ['受試者'];
  for (var i = 1; i <= 10; i++) head1.push('SUS' + i + ' 原始');
  for (i = 1; i <= 10; i++) head1.push('SUS' + i + ' 換算');
  head1.push('換算合計', 'SUS 分數（合計×2.5）');
  for (i = 1; i <= 6; i++) head1.push('PU' + i);
  head1.push('PU 平均');
  var t7 = [head1];
  rows.forEach(function (x, k) {
    var rr = k + 3;   // 第 1 列說明、第 2 列欄名，資料從第 3 列開始
    var row = [x.pid];
    for (var j = 0; j < 10; j++) row.push(x.sus[j] === undefined ? '' : x.sus[j]);
    for (j = 0; j < 10; j++) {
      var c = colLetter_(2 + j) + rr;
      row.push(j % 2 === 0 ? '=' + c + '-1' : '=5-' + c);   // 第 1、3、5、7、9 題：分數−1；第 2、4、6、8、10 題：5−分數
    }
    row.push('=SUM(' + colLetter_(12) + rr + ':' + colLetter_(21) + rr + ')');
    row.push('=' + colLetter_(22) + rr + '*2.5');
    for (j = 0; j < 6; j++) row.push(x.pu[j] === undefined ? '' : x.pu[j]);
    row.push('=ROUND(AVERAGE(' + colLetter_(24) + rr + ':' + colLetter_(29) + rr + '),2)');
    t7.push(row);
  });
  write_('問卷計分明細', 'SUS：第 1、3、5、7、9 題（正面題）換算＝分數−1；第 2、4、6、8、10 題（反面題）換算＝5−分數；10 題換算加總 ×2.5＝SUS 分數（0–100）。PU：6 題平均（1–7）。點儲存格可以看到公式。', t7);

  // 問卷分數（只放結果）
  var t8 = [['受試者', '停最久的頁面', 'SUS（0–100）', 'PU 平均（1–7）']];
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
  write_('問卷分數', '每位受試者的 SUS 和 PU（算法看「問卷計分明細」）。SUS 68 分大約是一般網站的平均。', t8);
  return out;
}

// ---------- 「說明」工作表：每張表每一欄怎麼算 ----------
var EXPLAIN = [
  ['共通', '資料來源', '全部的秒數、次數都是從「原始紀錄」算出來的；問卷分數從表單回覆算出來。'],
  ['共通', '秒數怎麼算', '兩列的「發生時間」相減。例如某一題的總秒數＝這題「換題」或「跳過這題」那列的發生時間 − 這題「任務開始」那列的發生時間。'],
  ['共通', '扣掉切走', '「切走」那列到下一次「切回來」（或下一次「進入頁面」）中間這段，代表受試者沒在看這個網站（切到別的分頁、縮小視窗）。算「實際在看」時，把落在這段時間裡的切走時間扣掉。'],
  ['共通', '點擊', '只算點到能點的東西（按鈕、連結、勾選框、滑桿、選單）。點到空白處或文字不算點擊，另外記成「點到不能點的地方」。任務列上的東西（包括「跳過這題」「去填問卷」）都不算點擊。'],
  ['共通', '任務期間', '從「任務開始」那列到這題「換題」或「跳過這題」那列。原始紀錄的「任務」欄就是這段期間發生的事屬於哪一題。'],

  ['原始紀錄', '整張表', '網站即時送過來的每一個操作，一個操作一列。這張表不要手動改（改了會影響所有分析）；要刪測試資料可以整列刪。滑鼠移到欄名上可以看每一欄的意思。'],
  ['原始紀錄', '事件種類', '進入頁面、離開頁面、點擊、點到不能點的地方、切走、切回來、任務開始、換題（做到這題的動作，自動換下一題）、跳過這題、四題都結束、導覽結束、拖進度條、系統提示（網站跳出的提醒或彈窗）、做了別題的動作（例如做第 1 題時先按了 AI 分析，不會換題）。任務列（上方黃色那條）的字和按鈕都不記錄，只有按「跳過這題」會記成「跳過這題」事件。'],

  ['任務完成', '結果', '成功＝做到換題動作，而且做對（看下面各題的判定）。失敗＝按了「跳過這題」，或有換題但做錯。'],
  ['任務完成', 'T1 判定', '按「儲存」那一刻，儲存的資料裡有測音域結果，而且選的歌是〈倒帶〉（看 T1「換題」那列的補充欄）。'],
  ['任務完成', 'T2 判定', '按「AI 分析」（或歌唱完自動分析）那一刻，這次練唱是〈倒帶〉、伴奏、Key −1，而且有開「跳過前奏」或有拖進度條（拖到哪都算）（看 T2「換題」那列的補充欄）。'],
  ['任務完成', 'T3 判定', '下載選的是「我的歌聲＋伴奏」（dl:inst）。'],
  ['任務完成', 'T4 判定', '按「綜合分析」時，勾的剛好是兩筆，而且兩筆都是〈愛如潮水〉。'],
  ['任務完成', '失敗原因', '跳過＝按了任務列的「跳過這題」；做錯＝有做到換題動作，但上面的判定沒過。'],
  ['任務完成', '總秒數', '這題「換題／跳過這題」的發生時間 − 這題「任務開始」的發生時間。'],
  ['任務完成', '實際在看秒數', '總秒數 − 這段期間裡切走的時間。'],
  ['任務完成', '點擊次數', '「任務」欄是這一題、而且事件是「點擊」的列數（所有頁面都算）。'],
  ['任務完成', '系統提示次數', '「任務」欄是這一題、而且事件是「系統提示」的列數。'],
  ['任務完成', '各題統計', '開始的人數＝有這題「任務開始」的人；成功率＝成功人數 ÷ 開始的人數。'],

  ['使用導覽', '怎麼結束', '看「導覽結束」那列的補充欄：看完（按到最後一步）、Skip、按 Esc。'],
  ['使用導覽', '秒數', '「導覽結束」那列的停留毫秒 ÷ 1000（從導覽出現到結束）。導覽結束後才出現任務一，所以不算進任務時間。'],

  ['停留時間', '看得到秒數', '把這個人在這一頁所有「離開頁面」那列的「可見毫秒」加起來 ÷ 1000。'],
  ['停留時間', '總秒數', '把這個人在這一頁所有「離開頁面」那列的「停留毫秒」加起來 ÷ 1000（包含切走的時間）。'],

  ['首頁各步驟', '總秒數', '首頁四區（測音域、聽音跟唱、選歌、首頁報告）：從點了這一區開始，到點了別的地方（別區、儲存鈕、導覽列…）或離開首頁為止，算這一段的發生時間相減；來回好幾次就加總。'],
  ['首頁各步驟', '扣掉切走秒數', '總秒數 − 這些時段裡切走的時間。'],
  ['首頁各步驟', '點擊次數', '首頁上「區塊」是這一區的「點擊」列數。'],

  ['動線', '換頁次數', '「進入頁面」的列數（第一頁和重新整理不算）。'],
  ['動線', '重新整理次數', '「進入頁面」而且進入方式是「重新整理」的列數。'],
  ['動線', '按上一頁次數', '「進入頁面」而且進入方式是「上一頁或下一頁」的列數。'],
  ['動線', '走過的頁面', '依發生時間排出「進入頁面」的頁名。'],

  ['功能點擊', '點過的人數／總點擊次數', '「按鈕」欄是這個功能的點擊，有幾個不同的受試者、總共幾列。'],
  ['功能點擊', '未命名按鈕', '程式的功能清單裡沒有的按鈕。正常應該是空的；有東西代表清單漏了，要補進程式的 FEATURES。'],
  ['功能點擊', '點到不能點的地方', '事件是「點到不能點的地方」的列，依點到的字分組。次數多的地方，代表受試者以為那裡可以點。'],

  ['問卷計分明細', 'SUS', '第 1、3、5、7、9 題（正面題）：分數 − 1；第 2、4、6、8、10 題（反面題）：5 − 分數；10 題加總 × 2.5 ＝ 0–100 分（Brooke, 1996）。'],
  ['問卷計分明細', 'PU', '6 題（1–7 分）的平均（Davis, 1989）。'],
  ['問卷分數', '整張表', '只放每人的 SUS、PU 結果和「停最久的頁面」（表單自動帶入）。'],

  ['每人總覽', '各欄', 'T1–T4 結果、成功題數、跳過題數、秒數、點擊、提示，都來自「任務完成」（四題加總）；點到不能點的地方次數只算任務期間；第一次的導覽來自「使用導覽」裡自動播的那次；SUS、PU 來自「問卷分數」。']
];
function explain_() {
  var sh = write_('說明', '每張工作表在做什麼、每一欄怎麼算。summarize 每次都會重寫這張表，要改說明請改程式裡的 EXPLAIN。', [['工作表', '欄位', '怎麼算']].concat(EXPLAIN));
  sh.setColumnWidth(1, 110); sh.setColumnWidth(2, 170); sh.setColumnWidth(3, 760);
  sh.getRange(3, 3, EXPLAIN.length, 1).setWrap(true);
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

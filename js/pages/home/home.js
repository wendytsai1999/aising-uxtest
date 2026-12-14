// 首頁：三個步驟、儲存、報告、第一次／再次進入的提示
import { store } from '../../store.js';
import { loadSongs, loadDemoUser } from '../../data.js';
import { today } from '../../util.js';
import { renderNav } from '../../components/nav.js';
import { openDialog } from '../../components/dialog.js';
import { showToast } from '../../components/toast.js';
import { askMic } from '../../components/mic-prompt.js';
import { RangeStep } from './range-step.js';
import { PitchStep } from './pitch-step.js';
import { SongStep } from './song-step.js';
import { reportHTML, playAnalyzing } from './report.js';
import { startTour } from '../../components/tour.js';
import { ux } from '../../ux.js';

// 使用導覽的步驟（第一步沒有 target＝畫面中間的歡迎卡）
const TOUR = [
  { title: '歡迎來到 A-ISING！', text: '第一次來嗎？花 30 秒帶你看一下這個網頁怎麼用。之後也可以按右上角「使用導覽」再看一次。' },
  { target: '.nav', place: 'right', title: '左邊是導覽列', text: '首頁、練唱、報告、紀錄都在這裡切換。現在在首頁，先認識你的聲音。' },
  { target: '#step-range', place: 'right', title: '01 測音域', text: '按「開始」，用平常唱歌的聲音從最低音慢慢唱到最高音，系統會記下你唱得到的範圍。' },
  { target: '#step-pitch', place: 'right', title: '02 聽音跟唱', text: '聽到提示音後，跟著唱出同一個音，一共五個音，看看你唱得準不準。' },
  { target: '#step-song', place: 'left', title: '03 選歌', text: '輸入想練的歌，系統會用你的音域判斷適不適合，並建議要升或降幾個 Key。' },
  { target: '#save-btn', place: 'right', title: 'AI 分析，產生聲音報告', text: '三個步驟做完按「AI 分析」，下面就會出現你的聲音報告和推薦。' },
  { target: '#skip-btn', place: 'top', title: '想先唱再說？', text: '也可以按「直接練唱」跳過測驗，之後再回來補測。準備好了就開始吧！' }
];

const pick = (o) => ({ range: o?.range ?? null, pitch: o?.pitch ?? null, song: o?.song ?? null });
const same = (a, b) => JSON.stringify(pick(a)) === JSON.stringify(pick(b));

async function main() {
  let songs, demo;
  try {
    [songs, demo] = await Promise.all([loadSongs(), loadDemoUser()]);
  } catch (err) {
    document.querySelector('.main').innerHTML = `<p style="font-size:16px;line-height:2">讀不到 data 資料夾裡的 JSON。<br>請用 VS Code 的 Live Server（或 GitHub Pages）開這個網頁，不要直接雙擊 HTML 檔。</p>`;
    throw err;
  }

  renderNav(document.getElementById('nav'), { active: 'home', initial: demo.user.initial });
  document.querySelector('[data-act="logout"]').addEventListener('click', () => store.update((d) => { d.loggedIn = false; }));

  // 已儲存的資料（報告用）和這次畫面上的資料（按儲存才會寫回去）
  let saved = store.get().saved;
  const draft = pick(saved);
  let busy = null;

  const saveBtn = document.getElementById('save-btn');
  const saveNote = document.getElementById('save-note');
  const reportBox = document.getElementById('report');

  const ctx = {
    songs,
    getDraft: () => draft,
    setDraft(key, value) { draft[key] = value; refresh(); },
    isBusy: () => busy,
    setBusy(v) { busy = v; refresh(); },
    countRun(key) { store.update((d) => { d.runs[key] += 1; }); },
    async ensureMic() {
      if (store.get().micAllowed) return true;
      const ok = await askMic();
      if (ok) {
        store.update((d) => { d.micAllowed = true; });
        return true;
      }
      await openDialog({ eyebrow: 'MICROPHONE', heading: '需要麥克風權限', body: '請點網址列左邊的鎖頭圖示，把「麥克風」改成允許，並重新整理。' });
      return false;
    },
    // 第一次用 first，之後（按重新）用 retest，結果稍微不一樣
    rangePlan() {
      const v = store.get().runs.range > 0 ? 'retest' : 'first';
      return { ...demo.range[v], autoStop: demo.range.autoStopSeconds, stepSec: demo.range.stepSec };
    },
    pitchPlan() {
      const v = store.get().runs.pitch > 0 ? 'retest' : 'first';
      return { targets: demo.pitch.targets, outcomes: demo.pitch[v], retry: true };
    }
  };

  const steps = [
    new RangeStep(document.getElementById('step-range'), ctx),
    new PitchStep(document.getElementById('step-pitch'), ctx),
    new SongStep(document.getElementById('step-song'), ctx)
  ];

  function refresh() {
    steps.forEach((s) => s.updateLock?.());
    const hasData = !!(draft.range || draft.pitch || draft.song);
    const changed = !saved || !same(draft, saved);
    saveBtn.disabled = !!busy || !hasData || !changed;
    saveBtn.classList.toggle('btn--primary', !saveBtn.disabled);
    if (saved && changed && hasData) saveNote.textContent = '有新的結果，按 AI 分析後才會更新下面的報告';
    else if (saved) saveNote.textContent = `已分析・${saved.date}`;
    else saveNote.textContent = '';
  }

  function showReport() {
    if (!saved) { reportBox.classList.add('is-hidden'); return; }
    reportBox.classList.remove('is-hidden');
    reportBox.innerHTML = reportHTML(saved, songs);
  }

  // 首頁「AI 分析」鈕（程式裡仍叫 save）：分析中 → 報告 → 按鈕旁「已分析・日期」
  saveBtn.addEventListener('click', async () => {
    if (saveBtn.disabled) return;
    ctx.setBusy('save');
    reportBox.classList.remove('is-hidden');
    reportBox.scrollIntoView({ behavior: 'smooth', block: 'start' });
    await playAnalyzing(reportBox);
    saved = { ...pick(draft), date: today() };
    store.update((d) => { d.saved = saved; });
    showReport();
    ctx.setBusy(null);
    showToast('分析完成');
    ux('trigger', { name: 'save' });   // 測試版：任務一在這裡換題
  });

  const goPractice = () => { location.href = 'practice.html'; };
  reportBox.addEventListener('click', (e) => { if (e.target.closest('[data-act="go-practice"]')) goPractice(); });

  // 直接練唱：沒有任何測驗資料時先確認
  document.getElementById('skip-btn').addEventListener('click', async () => {
    if (!draft.range && !draft.pitch) {
      const r = await openDialog({
        eyebrow: 'SKIP', heading: '要直接練唱嗎？',
        body: '跳過後不會產生聲音報告，Key 會維持原 Key。之後可以隨時回首頁補測。',
        secondary: '回去測驗', primary: '直接練唱'
      });
      if (r !== 'primary') return;
    }
    goPractice();
  });

  refresh();
  showReport();

  // 測試版：不放「展示情境」面板

  // 標題右邊「使用導覽」：隨時可以再看一次
  document.getElementById('tour-btn').addEventListener('click', () => startTour(TOUR));

  // 測試版：第一次進入 → 注意事項 → 使用導覽（看完或 Skip 後，任務列才出現任務一）。
  // 「看過」記在導覽結束之後，所以導覽途中重新整理會從注意事項重來。拿掉了每次進首頁的耳麥提醒。
  if (!store.get().seenWelcome) {
    await openDialog({
      eyebrow: 'BEFORE YOU START', heading: '注意事項', logAsPrompt: false,
      bodyHTML: `
        <div class="dialog__body"><span class="dialog__text">網站裡的歌聲、分數、紀錄都是預設資料，系統不會真的錄音，但介面與操作流程都和實際使用時相同。<br><br>任務共四個，畫面上方一次出現一個，請照你直覺的方式操作；完成後會自動換下一題。<br><br>請一次做完四個任務和問卷（約 15–20 分鐘），中途不要關掉這個分頁。</span></div>`
    });
    await startTour(TOUR, { auto: true });
    store.update((d) => { d.seenWelcome = true; });
  }
}

main();

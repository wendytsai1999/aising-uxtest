// 測試版：把網站上發生的事（換題動作、系統提示、拖進度條、導覽結束）告訴 js/ux-log.js。
// 沒有受試者編號時 ux-log.js 不會接收，什麼事都不會發生。
export function ux(type, detail = {}) {
  document.dispatchEvent(new CustomEvent('aising-ux', { detail: { type, ...detail } }));
}

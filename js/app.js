// The website as an app: works offline, can be put on the home screen.
let ask = null, note = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); ask = e; });
export const standalone = () => matchMedia('(display-mode: standalone),(display-mode: fullscreen)').matches && !document.fullscreenElement || navigator.standalone === true;
export const canInstall = () => !!ask;
export async function install() { const a = ask; ask = null; if (a) { a.prompt(); try { await a.userChoice; } catch (_) {} } }
const iOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const installHelp = () => (iOS() ? 'In Safari, tap Share, then Add to Home Screen. The game then opens full screen. It starts with empty progress there: move yours with Your progress below.' : '');
export const offlineOk = () => 'serviceWorker' in navigator && !!navigator.serviceWorker.controller;
if ('serviceWorker' in navigator && !window.__noSW) {
  navigator.serviceWorker.register(new URL('../sw.js', import.meta.url)).catch(() => {}); // (the game runs without it)
  navigator.serviceWorker.addEventListener('message', (e) => {
    const m = e.data || {}; if (!note) return;
    if (m.saved !== undefined) note(m.saved < 100 ? `Saving circuits: ${m.saved}%` : 'All circuits are saved. The game now works without a connection.');
    if (m.failed) note('The circuits could not be saved. Check your connection and try again.');
  });
}
export function saveAll(say) { note = say; say('Saving circuits: 0%'); navigator.serviceWorker.controller.postMessage('save-all'); }

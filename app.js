// Pivo na stůl! – celá obrazovka a instalace jako aplikace (PWA). Autor: KSWDZA_AI
'use strict';

const AppShell = (() => {
  const de = document.documentElement;
  const fsOk = !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);   // iPhone celou obrazovku stránce nedovolí
  const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
  const mm = (q) => !!(window.matchMedia && matchMedia(q).matches);
  const installed = () => mm('(display-mode: standalone)') || mm('(display-mode: fullscreen)') && !fsEl() || navigator.standalone === true;
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let promptEv = null;   // nabídka instalace od prohlížeče (Chrome, Edge, Samsung)

  const fsLabel = (short) => (fsEl() ? (short ? '🗗' : '🗗 Zmenšit') : (short ? '⛶' : '⛶ Celá obrazovka'));
  const fsHidden = () => !fsOk || (mm('(display-mode: fullscreen)') && !fsEl());   // nainstalovaná aplikace už celou obrazovku má
  const instHidden = () => installed() || !(promptEv || ios);

  // tlačítka pro obrazovky kreslené skriptem (garáž, nabídka na mobilu)
  function html(short = false) {
    return `<button class="fsBtn ${short ? '' : 'grow'} ${fsHidden() ? 'hidden' : ''}" ${short ? 'data-short="1" title="Celá obrazovka"' : ''}>${fsLabel(short)}</button>`
      + (short ? '' : `<button class="instBtn grow ${instHidden() ? 'hidden' : ''}">📲 Nainstalovat</button>`);
  }
  function refresh() {
    document.querySelectorAll('.fsBtn').forEach((b) => { b.classList.toggle('hidden', fsHidden()); b.textContent = fsLabel(!!b.dataset.short); });
    document.querySelectorAll('.instBtn').forEach((b) => b.classList.toggle('hidden', instHidden()));
  }
  function toggleFs() {
    if (fsEl()) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
    const f = de.requestFullscreen || de.webkitRequestFullscreen;
    if (!f) return;
    const p = f.call(de, { navigationUI: 'hide' });
    if (p && p.catch) p.catch(() => {});
  }
  async function install() {
    if (promptEv) {
      const e = promptEv; promptEv = null;
      e.prompt();
      try { await e.userChoice; } catch (err) { /* zavřeno */ }
      refresh(); return;
    }
    if (ios) alert('Na iPhonu a iPadu: ťukni v Safari na Sdílet (čtvereček se šipkou nahoru) a pak na „Přidat na plochu“. Hra se pak spouští z plochy přes celou obrazovku.');
  }

  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('.fsBtn, .instBtn');
    if (!b) return;
    if (b.classList.contains('fsBtn')) toggleFs(); else install();
  });
  document.addEventListener('fullscreenchange', refresh);
  document.addEventListener('webkitfullscreenchange', refresh);
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); promptEv = e; refresh(); });
  window.addEventListener('appinstalled', () => { promptEv = null; refresh(); });
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
  refresh();

  return { html, refresh };
})();

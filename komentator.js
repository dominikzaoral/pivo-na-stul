// Pivo na stůl! – komentátor na tabletu: titulky a hlas prohlížeče (čeština). Autor: KSWDZA_AI
'use strict';

const Komentator = (() => {
  let on = false, voice = null, showUntil = 0;
  const synth = typeof speechSynthesis !== 'undefined' ? speechSynthesis : null;

  function pickVoice() {
    if (!synth) return;
    const vs = synth.getVoices();
    voice = vs.find((v) => /^cs/i.test(v.lang)) || null;
  }
  if (synth) { pickVoice(); synth.onvoiceschanged = pickVoice; }

  // zapnutí musí přijít z kliknutí (prohlížeč jinak hlas nepustí)
  function enable(flag) {
    on = !!flag;
    if (on && synth) { synth.cancel(); const u = new SpeechSynthesisUtterance(' '); u.volume = 0; synth.speak(u); }
  }

  // řekne text; méně důležité hlášky zahodí, když se zrovna mluví
  function say(text, p = 3) {
    if (!on || !text) return;
    caption(text);
    if (!synth) return;
    if (synth.speaking || synth.pending) { if (p < 5) return; synth.cancel(); }
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'cs-CZ'; if (voice) u.voice = voice; u.rate = 1.08; u.pitch = 1.05;
    synth.speak(u);
  }
  // z hlášek jednoho snímku vybere tu nejdůležitější
  function frame(list) {
    if (!list || !list.length) return;
    const best = list.slice().sort((a, b) => b.p - a.p)[0];
    say(best.text, best.p);
  }

  function caption(text) {
    const el = $('caption'); if (!el) return;
    const ov = $('overlay'); if (ov && !ov.classList.contains('hidden')) return;   // konečná obrazovka: bez titulků
    el.textContent = '🎙️ ' + text; el.classList.add('on');
    showUntil = Date.now() + 3200;
    setTimeout(() => { if (Date.now() >= showUntil) el.classList.remove('on'); }, 3300);
  }

  // pauza: umlčet rozjetou hlášku
  function stop() { if (synth) synth.cancel(); showUntil = 0; const el = $('caption'); if (el) el.classList.remove('on'); }

  return { enable, say, frame, stop, hasCzech: () => !!voice };
})();

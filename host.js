// Pivo na stůl! – tablet: lobby, kola, animace. Autor: KSWDZA_AI
'use strict';

const Host = (() => {
  const FRAME_MS = 380, BEAM_MS = 900;   // střelba má vlastní animaci (výstřel, rozprsk)
  let progStart = 0;
  let paused = 0, pausedPerf = 0;   // pauza hry (Date.now() a performance.now() v okamžiku pauzy, 0 = běží)
  let limit = 0;   // Zavíračka: po kolika kolech závod skončí (0 = bez limitu)
  const SOON = { coop: true, limit: true };   // zatím nehratelné: Směna a Zavíračka (v lobby zešedlé); povolit = false
  let peer = null, code = '', players = [], size = 'male', mapId = SIZES.male.maps[0], mode = 'race', level = 'normal', stops = 3, st = null, phase = 'lobby', round = 0;
  let timerEnd = 0, anim = null, logLines = [], roundLog = [], lastReg = -1, bubbles = {}, eventShown = 0, idTries = 0, plans = null, reveal = null, reacts = [], lastId = 0, resumeStage = 'round', endAsk = 0, startAsk = 0, preRound = null, ownPaths = null, lastReveal = null, lastWhy = {};
  const SAVE = 'pivovar-save', CODE = 'pivovar-code';
  // zpestření zapnutá v lobby (pamatuje si tablet)
  let opts = (() => {
    const def = Object.fromEntries(Object.keys(EXTRAS).map((k) => [k, true]));
    try { return { ...def, ...JSON.parse(localStorage.getItem('pivovar-opts') || '{}') }; } catch (e) { return def; }
  })();

  function start() {
    show('home', false); show('hostLobby');
    $('modes').innerHTML = `<button data-x="race" class="grow">🏁 Závod</button><button data-x="coop" class="grow"${SOON.coop ? ' disabled title="Připravujeme"' : ''}>🍺 Směna${SOON.coop ? ' <small>– připravujeme</small>' : ' (spolupráce)'}</button>`;
    $('modes').querySelectorAll('button').forEach((b) => (b.onclick = () => { if (b.disabled) return; mode = b.dataset.x; markMap(); }));
    $('sizes').innerHTML = Object.entries(SIZES).map(([id, s]) => `<button data-z="${id}" class="grow">${esc(s.name)}</button>`).join('');
    $('sizes').querySelectorAll('button').forEach((b) => (b.onclick = () => { size = b.dataset.z; mapId = SIZES[size].maps[0]; markMap(); }));
    markMap();
    // rozehraná hra po obnovení tabletu: Start ji zahodí jen po druhém ťuknutí
    $('btnStart').onclick = () => {
      if (sessionStorage.getItem(SAVE) && Date.now() - startAsk > 4000) {
        startAsk = Date.now(); $('btnStart').textContent = 'Zahodit rozehranou hru? Ťukni znovu';
        setTimeout(() => { if (Date.now() - startAsk >= 3900) markMap(); }, 4000); return;
      }
      startAsk = 0; sessionStorage.removeItem(SAVE); startRace();
    };
    $('btnAgain').onclick = toLobby;
    // Ukončit hru: druhé ťuknutí do 4 s potvrdí (vlastní potvrzení místo okna prohlížeče)
    $('btnEnd').onclick = () => {
      const b = $('btnEnd');
      if (Date.now() - endAsk < 4000) { endAsk = 0; b.textContent = '⏹ Ukončit hru'; endEarly(); return; }
      endAsk = Date.now(); b.textContent = 'Opravdu? Ťukni znovu';
      setTimeout(() => { if (Date.now() - endAsk >= 3900) b.textContent = '⏹ Ukončit hru'; }, 4000);
    };
    $('btnGo').onclick = () => { if (phase === 'pause') resumeRound(); };
    $('btnReveal').onclick = () => { if (phase === 'reveal' && reveal && !paused) endReveal(); };
    $('btnPause').onclick = togglePause;
    showResume(); refresh();   // po obnovení tabletu hned vidět, na koho se čeká
    openPeer();
    setInterval(heartbeat, 2000);
    requestAnimationFrame(loop);
    // tablet na pozadí (zhasnutá obrazovka, jiná záložka) nemá snímky – hra ale musí běžet dál
    setInterval(() => { if (performance.now() - lastLoop > 400) loop(performance.now(), true); }, 250);
  }
  // lobby: režim → roboti → velikost → plán (náhledy) → obtížnost
  function markMap() {
    if (phase === 'lobby') { if (SOON.coop) mode = 'race'; if (SOON.limit) limit = 0; }   // zatím nehratelné režimy
    const coop = mode === 'coop';
    $('modes').querySelectorAll('button').forEach((b) => b.classList.toggle('sel', b.dataset.x === mode));
    $('sizes').querySelectorAll('button').forEach((b) => b.classList.toggle('sel', b.dataset.z === size));
    $('maps').innerHTML = SIZES[size].maps.map((id) => `<button data-m="${id}" class="${id === mapId ? 'sel' : ''}"><canvas></canvas>${esc(MAPS[id].name)}</button>`).join('');
    $('maps').querySelectorAll('button').forEach((b) => {
      b.onclick = () => { mapId = b.dataset.m; markMap(); };
      const c = b.querySelector('canvas'), m = loadMap(b.dataset.m, coop ? null : stops);
      c.width = 240; c.height = 200;
      const ctx = c.getContext('2d'), cs = Math.min(240 / m.w, 200 / m.h);
      ctx.fillStyle = '#2b1b11'; ctx.fillRect(0, 0, 240, 200);
      drawBoard(ctx, m, (240 - cs * m.w) / 2, (200 - cs * m.h) / 2, cs);
    });
    $('levelsLbl').textContent = coop ? 'Obtížnost' : 'Obtížnost – počet zastávek';
    $('levels').innerHTML = coop
      ? Object.entries(Shift.LEVELS).map(([id, l]) => `<button data-l="${id}" class="grow ${id === level ? 'sel' : ''}">${l.name}</button>`).join('')
      : Array.from({ length: MAX_STOPS }, (_, i) => i + 1).map((n) => `<button data-n="${n}" class="grow ${n === stops ? 'sel' : ''}">${n}</button>`).join('')
        + `<button id="btnLimit" class="${limit ? 'sel' : ''}" ${SOON.limit ? 'disabled title="Připravujeme"' : 'title="Zavíračka: po tolika kolech vyhraje, kdo je nejdál"'}>⏰ Zavíračka${SOON.limit ? ' <small>– připravujeme</small>' : `: ${limit ? limit + ' kol' : 'ne'}`}</button>`;
    $('levels').querySelectorAll('button[data-n],button[data-l]').forEach((b) => (b.onclick = () => { if (coop) level = b.dataset.l; else stops = +b.dataset.n; markMap(); }));
    if ($('btnLimit') && !SOON.limit) $('btnLimit').onclick = () => { const L = [0, 6, 8, 10, 15, 20]; limit = L[(L.indexOf(limit) + 1) % L.length]; markMap(); };
    startBtn();
    $('btnRules').onclick = Napoveda.open;
    $('extras').innerHTML = Object.entries(EXTRAS).map(([k, x]) => `<button data-o="${k}" class="${opts[k] ? 'sel' : ''}" title="${esc(x.text)}">${opts[k] ? '✓' : '✗'} ${x.icon} ${esc(x.name)}</button>`).join('');
    $('extras').querySelectorAll('button').forEach((b) => (b.onclick = () => { opts[b.dataset.o] = !opts[b.dataset.o]; localStorage.setItem('pivovar-opts', JSON.stringify(opts)); markMap(); }));
  }

  function openPeer() {
    code = sessionStorage.getItem(CODE) || randomCode(); sessionStorage.setItem(CODE, code);   // po obnovení stránky stejný kód
    $('hostCode').textContent = code; $('hostMsg').textContent = 'Připojuji se k síti…';
    peer = new Peer(PEER_PREFIX + code);
    peer.on('open', () => { $('hostMsg').textContent = ''; drawQr(); });
    peer.on('connection', onConn);
    peer.on('disconnected', () => { try { peer.reconnect(); } catch (e) { /* další pokus později */ } });
    peer.on('error', (e) => {
      if (e.type === 'unavailable-id') {   // starý tablet se ještě odhlašuje: chvíli zkoušet stejný kód, pak nový
        peer.destroy(); if (++idTries > 5) { sessionStorage.removeItem(CODE); idTries = 0; }
        setTimeout(openPeer, idTries ? 2000 : 0); return;
      }
      if (e.type !== 'peer-unavailable') $('hostMsg').textContent = 'Chyba sítě: ' + e.type;
    });
  }

  function drawQr() {
    const url = location.origin + location.pathname + '?j=' + code;
    if (typeof qrcode === 'undefined') { $('qr').textContent = url; return; }
    const qr = qrcode(0, 'M'); qr.addData(url); qr.make();
    $('qr').innerHTML = qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
  }

  function onConn(conn) {
    conn.on('data', (m) => {
      if (!m || typeof m !== 'object') return;
      if (m.t === 'hello') {   // jen první hello na spojení; jméno musí být text
        if (players.some((x) => x.conn === conn)) return;
        return hello(conn, (typeof m.name === 'string' && m.name.trim() ? m.name.trim() : 'Robot').slice(0, 12), m.look, typeof m.dev === 'string' ? m.dev.slice(0, 40) : '', m.color, m.ver);
      }
      const p = players.find((x) => x.conn === conn);
      if (p) { p.seen = Date.now(); if (m.t !== 'pong') onMsg(p, m); }
    });
    conn.on('close', () => { const p = players.find((x) => x.conn === conn); if (p) drop(p); });
  }
  function drop(p) {
    const c = p.conn; p.online = false; p.conn = null; p.offAt = Date.now();
    try { if (c) c.close(); } catch (e) { /* už je zavřené */ }
    onLeave(p); refresh();
  }
  // heartbeat: zhasnutý telefon nemusí spojení zavřít – kdo 10 s neodpoví, je odpojený
  function heartbeat() {
    for (const p of players) if (p.online) { if (Date.now() - (p.seen || 0) > 10000) drop(p); else send(p, { t: 'ping' }); }
  }

  // barva se losuje při příchodu do garáže a drží se i do dalších her
  const freeColor = () => pick(COLORS.filter((c) => !players.some((p) => p.color === c))) || COLORS[0];
  // po obnovení tabletu dostane hráč v lobby barvu z rozehrané hry
  const goneColors = {};   // jméno → barva hráče, který vypadl z garáže (po návratu dostane zase svou)
  function dropOffline() { for (const p of players) if (!p.online) goneColors[p.name.toLowerCase()] = p.color; players = players.filter((p) => p.online); }
  function savedColor(name) {
    const g = goneColors[name.toLowerCase()];
    if (g && !players.some((q) => q.color === g)) return g;
    let s = null; try { s = JSON.parse(sessionStorage.getItem(SAVE)); } catch (e) { /* nic */ }
    const o = s && s.players.find((q) => q.name.toLowerCase() === name.toLowerCase());
    return o && !players.some((q) => q.color === o.color) ? o.color : null;
  }

  // barva, kterou si mobil pamatuje z minula (jen když ji nikdo jiný nemá)
  const wantColor = (p, c) => (COLORS.includes(c) && !players.some((q) => q !== p && q.color === c) ? c : null);
  function hello(conn, name, look, dev, want, ver) {
    let p = players.find((x) => x.name.toLowerCase() === name.toLowerCase());
    if (p && p.conn !== conn) {
      // tentýž telefon (stejné zařízení, u starého uložení stejný vzhled) robota převezme hned;
      // jiný telefon jen robota, který je přes minutu odpojený (hráčovi umřel mobil)
      const same = p.dev ? p.dev === dev : JSON.stringify(cleanLook(look)) === JSON.stringify(p.look);
      const away = !p.online && Date.now() - (p.offAt || 0) > 60000;
      if (same || away) {
        if (p.online && p.conn) { const old = p.conn; try { old.send({ t: 'taken' }); setTimeout(() => { try { old.close(); } catch (e) { /* nic */ } }, 300); } catch (e) { /* už je zavřené */ } }
      } else if (!p.online && p.racing) {
        const wait = Math.ceil((60000 - (Date.now() - (p.offAt || 0))) / 1000);
        try { conn.send({ t: 'busy', name: p.name, s: wait }); setTimeout(() => { try { conn.close(); } catch (e) { /* nic */ } }, 300); } catch (e) { /* nic */ }
        return;
      } else { let k = 2; while (players.some((x) => x.name.toLowerCase() === `${name} ${k}`.toLowerCase())) k++; name = `${name} ${k}`; p = null; }
    }
    if (!p) {
      if (players.length >= 6) { conn.send({ t: 'full' }); return; }
      p = { id: newId(), name, racing: false };
      players.push(p);
    }
    p.conn = conn; p.online = true; p.look = cleanLook(look); p.seen = Date.now(); if (dev) p.dev = dev;
    if (!p.color) p.color = savedColor(p.name) || wantColor(p, want) || freeColor();
    p.ver = ver || '';   // mobil se starou verzí (bez obnovení stránky) ukáže tablet v lobby
    p.garSig = '';   // garáž (barvy, připravenost) mobilu pošle refresh znovu
    send(p, { t: 'hello', name: p.name, color: p.color, racing: p.racing, running: !!st && !p.racing, phase, ver: window.VER });
    if (p.racing && phase === 'program' && !p.submitted && timerEnd && timerEnd - Date.now() < 20000) {   // návrat po výpadku: aspoň 20 s na program
      timerEnd = Date.now() + 20000; racers().filter((x) => x !== p).forEach((x) => send(x, { t: 'timer', ms: 20000 }));
    }
    if (p.racing && phase === 'program') sendDeal(p);
    if (p.racing && (phase === 'shop' || phase === 'count')) sendShop(p);
    if (p.racing && (phase === 'exec' || phase === 'reveal')) {   // návrat během jízdy: karty, jízda, odhalení i „co se ti stalo“
      sendDeal(p); send(p, execMsg(p));
      if (phase === 'reveal' && lastReveal) send(p, lastReveal);
      if (lastWhy[p.id]) send(p, { t: 'why', text: lastWhy[p.id] });
    }
    if (phase === 'pause' && racers().every((x) => x.online)) resumeRound();   // obnovená hra: všichni zpět
    if (paused) send(p, { t: 'pause', on: true });
    refresh();
  }

  // odpojený hráč nikoho nezdržuje: v obchodě se přeskočí, při programování ostatní čekají nejvýš 20 s
  function onLeave(p) {
    if (!st || !p.racing) return;
    if (phase === 'shop' && st.shop.order[st.shop.turn] === p.id) { st.shop.done.push(p.id); st.shop.late.push(p.id); nextBuyer(); }
    const on = racers().filter((x) => x.online);
    if (phase === 'program' && !p.submitted && on.length) {   // na vypadlého se čeká: aspoň 20 s, a když už všichni ostatní mají, nejvýš 20 s
      const t = Date.now() + 20000;
      if (timerEnd ? timerEnd < t : on.every((x) => x.submitted)) { timerEnd = t; racers().forEach((x) => send(x, { t: 'timer', ms: 20000 })); }
    }
  }

  function send(p, m) { if (p.conn && p.conn.open) { try { p.conn.send(m); } catch (e) { /* vyřeší close */ } } }
  const racers = () => players.filter((p) => p.racing);
  // id robota se nikdy neopakuje (ani po odchodu hráčů)
  const newId = () => { lastId = Math.max(lastId, ...players.map((p) => +String(p.id).slice(1) || 0)) + 1; return 'r' + lastId; };

  function refresh() {
    const on = players.filter((p) => p.online);
    // po obnovení tabletu: hráči rozehrané hry, kteří se ještě nepřipojili, jsou v seznamu taky (čekají)
    let saved = null; if (!st) try { saved = JSON.parse(sessionStorage.getItem(SAVE)); } catch (e) { /* nic */ }
    const wait = saved ? saved.players.filter((q) => q.racing && !players.some((p) => p.name.toLowerCase() === q.name.toLowerCase())).map((q) => ({ ...q, id: 'w' + q.id, online: false, wait: true })) : [];
    const all = players.concat(wait);
    $('hostRoster').classList.toggle('many', all.length >= 4);   // od 4 hráčů dva sloupce – lobby se vejde na 1024×768
    $('hostRoster').innerHTML = all.length
      ? all.map((p) => `<li class="${p.online ? '' : 'off'}"><span class="who"><canvas data-r="${p.id}" width="88" height="88"></canvas>${esc(p.name)}</span><span class="tag ${p.online && !p.ready ? 'wait' : ''}">${p.online ? (p.ver !== window.VER ? '⚠ obnov stránku' : p.ready ? '✓ připraven' : '⏳ vybírá') : p.wait ? 'čeká se' : 'bez spojení'}</span></li>`).join('')
      : '<li class="off">Zatím nikdo…</li>';
    $('hostRoster').querySelectorAll('canvas').forEach((c) => {
      const p = all.find((x) => x.id === c.dataset.r);
      drawRobot(c.getContext('2d'), 44, 50, 0, 64, p.color, '', 1, p.look, true);
    });
    startBtn(); garageAll();
    renderSide();
  }
  // Start jde vždy (s aspoň jedním hráčem); tlačítko jen ukáže, kolik je připraveno
  function startBtn() {
    const on = players.filter((p) => p.online), ready = on.filter((p) => p.ready).length, b = $('btnStart');
    b.disabled = !on.length;
    if (Date.now() - startAsk < 3800) return;   // běží dotaz na zahození rozehrané hry
    b.textContent = (mode === 'coop' ? 'Začít směnu' : 'Start závodu') + (on.length && ready < on.length ? ` (připraveno ${ready}/${on.length})` : '');
  }
  // garáž mobilům mimo závod: vlastní barva, připravenost a barvy zamčené ostatními (připravení a hrající) – posílá se jen změna
  function garageAll() {
    for (const p of players) {
      if (!p.online || p.racing) continue;
      const taken = players.filter((q) => q !== p && (q.racing || (q.ready && q.online))).map((q) => ({ color: q.color, name: q.name }));
      const m = { t: 'garage', color: p.color, ready: !!p.ready, running: !!st, taken }, sig = JSON.stringify(m);
      if (p.garSig !== sig) { p.garSig = sig; send(p, m); }
    }
  }
  // výběr barvy a Připraven z garáže; barvu zamčenou jiným robotem vzít nejde
  function garageMsg(p, m) {
    if (p.racing) return;
    const locked = (c) => players.some((q) => q !== p && q.color === c && (q.racing || (q.ready && q.online)));
    if (m.t === 'color' && COLORS.includes(m.color) && !p.ready && !locked(m.color)) p.color = m.color;
    if (m.t === 'ready') p.ready = !!m.on && !st && !locked(p.color);
    p.garSig = ''; refresh();
  }

  // ---------- závod ----------
  function startRace() {
    const map = loadMap(mapId, mode === 'coop' ? null : stops), starts = shuffle(map.starts);
    dropOffline();
    // nepřipravený hráč mohl mít stejnou barvu jako jiný: dostane volnou (připravení mají barvy jisté)
    const used = new Set(players.filter((p) => p.ready).map((p) => p.color));
    players.filter((p) => !p.ready).forEach((p) => { if (used.has(p.color)) p.color = COLORS.find((c) => !used.has(c) && !players.some((q) => q !== p && q.color === c)) || p.color; used.add(p.color); });
    players.forEach((p, i) => {
      Object.assign(p, { racing: true, x: starts[i][0], y: starts[i][1], dir: 0, dmg: 0, next: 1, rx: starts[i][0], ry: starts[i][1], dead: false, down: false, prog: [], prev: [], energy: Upgrades.START_ENERGY, ups: [], tmp: {},
        loaded: false, wreck: false, fell: false, ghost: false, secret: null, draft: null, submitted: false, reboot: false, junk: 0 });
    });
    st = { map, robots: racers(), kegs: map.kegs, frames: [], winner: null, mode, upDeck: Upgrades.deck(mode, players.filter((p) => p.racing).length), upUsed: [], log: [], say: [], stats: {}, opts: { ...opts }, limit: mode === 'coop' ? 0 : limit };
    if (mode === 'coop') Shift.init(st, level);
    Komentator.enable(opts.voice);
    Komentator.say(mode === 'coop' ? 'Směna začíná. Hosté mají žízeň!' : 'Hospoda otevírá. Závod začíná!', 9);
    round = 0; logLines = []; roundLog = []; anim = null; reveal = null; plans = null; reacts = [];
    $('btnAgain').textContent = mode === 'coop' ? 'Nová směna' : 'Nový závod';
    show('hostLobby', false); show('hostGame'); show('overlay', false);
    players.forEach((p) => send(p, { t: 'hello', name: p.name, color: p.color, racing: true }));
    newRound();
  }

  // ---------- kolo: obchod → odpočet → programování ----------
  function newRound() {
    meSent = {}; lastWhy = {}; lastReveal = null;
    save('round');   // obnova po pádu tabletu začne tímto kolem
    round++; timerEnd = 0; lastReg = -1;
    Events.clear(st);   // konec dočasných změn plánu z minulého kola
    for (const r of racers()) Object.assign(r, { tmp: {}, armorUsed: false, brakeUsed: false, hurtRound: false, submitted: false, ghost: !!(st.opts.ghost && r.fell) });
    st.log = [];
    if (st.opts.events) {
      const e = EVENTS[Events.draw(st)];
      eventShown = performance.now();
      $('eventInfo').classList.remove('fresh'); void $('eventInfo').offsetWidth; $('eventInfo').classList.add('fresh');   // nová událost: karta v panelu zabliká, plán zůstane volný
      Komentator.say(`Kolo ${round}. ${e.name}! ${e.text}`, 6);
    }
    Secrets.refresh(st, round);
    if (st.mode !== 'coop' && st.limit && round === st.limit) Komentator.say('Poslední kolo před zavíračkou!', 8);
    logLines = [`— Kolo ${round} —`].concat(st.log);   // log ukazuje jen aktuální kolo
    startShop();
  }

  // obchod: hráči + 1 vylepšení, náhodné pořadí, každý vybere nebo nechce
  function startShop() {
    phase = 'shop';
    const n = racers().length + 1;
    if (st.upDeck.length < n) { st.upDeck = st.upDeck.concat(shuffle(st.upUsed)); st.upUsed = []; }   // dobrat z použitých
    // nabídka bez dvou stejných karet; kdo nemá ani 1 ⚡, dostane spropitné; nakupuje se od nejchudšího
    const pickIds = []; for (let i = 0; i < st.upDeck.length && pickIds.length < n; ) { if (pickIds.includes(st.upDeck[i])) i++; else pickIds.push(st.upDeck.splice(i, 1)[0]); }
    for (const r of racers()) if (!(r.energy > 0) && r.online) { Rules.gain(st, r, 1); logLines = logLines.concat(`💰 ${r.name} dostává spropitné (+1 ⚡)`).slice(-8); }
    st.shop = { offer: pickIds.map((id, i) => ({ k: round * 10 + i, id })), order: shuffle(racers()).sort((a, b) => (a.energy || 0) - (b.energy || 0)).map((r) => r.id), turn: -1, until: 0, countEnd: 0, done: [], skip: [], late: [] };
    nextBuyer();
  }
  function nextBuyer() {
    const s = st.shop;
    // přeskočit odpojené a ty, kdo si z nabídky nemůže koupit nic (málo energie, už má…)
    const skip = (id) => { const p = players.find((x) => x.id === id); return !p.online || s.offer.every((o) => Upgrades.check(st, p, o.id)); };
    for (s.turn++; s.turn < s.order.length && skip(s.order[s.turn]); s.turn++) { s.done.push(s.order[s.turn]); s.skip.push(s.order[s.turn]); }
    if (s.turn >= s.order.length || !s.offer.length) {
      st.upDeck = shuffle(st.upDeck.concat(s.offer.map((o) => o.id)));   // neprodané zpět do balíčku
      phase = 'count'; s.countEnd = Date.now() + Upgrades.COUNT_SECONDS * 1000;
    } else s.until = Date.now() + Upgrades.SHOP_SECONDS * 1000;
    racers().forEach(sendShop); refresh();
  }
  function sendShop(r) {
    const s = st.shop, buyer = s.order[s.turn], me = r;
    send(r, {
      t: 'shop', round, mode: st.mode, mapId, stops: st.mode === 'coop' ? null : st.map.last,
      event: st.map.event || null, secret: st.opts.secrets ? r.secret : null,
      offer: s.offer.map((o) => ({ k: o.k, id: o.id, cost: Upgrades.cost(st, o.id), why: Upgrades.check(st, me, o.id) || '', opts: buyer === me.id ? Upgrades.options(st, me, o.id) : null })),
      order: s.order.map((id) => { const p = players.find((x) => x.id === id); return { id, name: p.name, color: p.color, done: s.done.includes(id), skip: s.skip.includes(id), late: (s.late || []).includes(id) }; }),
      buyer, myTurn: buyer === me.id && phase === 'shop', left: phase === 'shop' ? s.until - Date.now() : 0, count: phase === 'count' ? s.countEnd - Date.now() : 0,
      me: { energy: me.energy, ups: me.ups, tmp: me.tmp, dmg: me.dmg, dir: me.dir, color: me.color, loaded: !!me.loaded, next: me.next, skip: s.skip.includes(me.id) },
    });
  }
  function shopMsg(r, m) {
    const s = st.shop;
    if (phase !== 'shop' || s.order[s.turn] !== r.id) return;
    if (m.t === 'buy') {
      const o = s.offer.find((q) => q.k === m.k); if (!o) return;
      try {
        const tg = players.find((p) => p.id === m.arg), en0 = tg ? tg.energy || 0 : 0;
        const had = r.ups.slice(), msg = Upgrades.buy(st, r, o.id, m.arg, m.replace);
        if (!UPGRADES[o.id].perm) st.upUsed.push(o.id);                       // okamžité se po použití vrací do odhazovacího balíčku
        st.upUsed.push(...had.filter((id) => !r.ups.includes(id)));           // odhozené trvalé taky
        logLines = logLines.concat(msg).slice(-8); s.offer = s.offer.filter((q) => q !== o);
        const U = UPGRADES[o.id], vic = (U.pick === 'robot' || U.pick === 'near') && players.find((p) => p.id === m.arg);
        const eff = { sabotaz: ' (+1 🔧)', prepeti: ` (−${en0 - (tg ? tg.energy || 0 : 0)} ⚡)`, vymena: ' – prohodili jste si místo' }[o.id] || '';
        if (vic) send(vic, { t: 'note', text: `${U.icon} Robot ${r.name} na tebe použil ${U.name}${eff}` });   // oběť ví, kdo to byl a co jí to udělalo
        if (st.say.length) { Komentator.frame(st.say); st.say = []; }
      }
      catch (e) { send(r, { t: 'shopErr', msg: e.message }); return; }
    }
    s.done.push(r.id); nextBuyer();
  }

  function dealCards() {
    phase = 'program'; timerEnd = 0; progStart = Date.now();
    const lockedIds = new Set();
    for (const r of racers()) {
      r.submitted = false; r.locked = {}; r.draft = null;
      const n = Rules.locked(r);
      // zamčený krok s červenou kartou si nechá pohyb, který padl; nezahraná 🎲 (robot spadl dřív) zmizí a krok dostane kartu z balíčku
      for (let s = 5 - n; s < 5; s++) if (r.prev[s] && r.prev[s].k !== 'X') { r.locked[s] = r.prev[s]; lockedIds.add(r.prev[s].id); }
    }
    const deck = shuffle(DECK.filter((c) => !lockedIds.has(c.id)));
    for (const r of racers()) {
      for (let s = 5 - Rules.locked(r); s < 5; s++) if (!r.locked[s]) r.locked[s] = deck.pop();
      const hs = Rules.handSize(r), jn = Math.min(r.junk || 0, hs);   // červené karty zaberou místo normálních
      r.hand = deck.splice(0, hs - jn).concat(junkCards(jn, 1000 + (st.junkSeq || 0))); st.junkSeq = (st.junkSeq || 0) + jn;
      sendDeal(r);
    }
    st.cardDeck = deck;
    save('program');   // nákupy z obchodu i událost kola přežijí obnovení tabletu
    refresh();
  }

  function sendDeal(r) {
    send(r, {
      t: 'deal', round, limit: st.mode === 'coop' ? 0 : st.limit || 0, mapId, stops: st.mode === 'coop' ? null : st.map.last, hand: r.hand, locked: r.locked, submitted: r.submitted ? (r.down ? 'down' : true) : false,
      prog: r.submitted && !r.down ? (r.prog || []).map((c) => (c ? c.id : null)) : null,
      me: { x: r.x, y: r.y, dir: r.dir, dmg: r.dmg, next: r.next, color: r.color, loaded: !!r.loaded, look: r.look, energy: r.energy, ups: r.ups, tmp: r.tmp, newHand: r.tmp.newHand === 1, reboot: !!r.reboot, faceDef: r.reboot ? Rules.faceTo(st, r) : null },
      sockets: st.map.sockets.map((k) => k.charged),
      mode: st.mode || 'race', orders: st.orders || [], shift: st.mode === 'coop' ? { delivered: st.delivered, target: st.target, mood: st.mood, rounds: st.rounds } : null,
      others: othersOf(r),
      kegs: st.kegs.map((k) => [k.x, k.y]), timer: timerEnd ? timerEnd - Date.now() : 0, draft: r.draft || null,
      event: st.map.event || null, mods: Mods.list(st), secret: st.opts.secrets ? r.secret : null, ghost: !!r.ghost,
    });
  }
  const othersOf = (r) => racers().filter((o) => o !== r && !o.dead).map((o) => ({ x: o.x, y: o.y, dir: o.dir, color: o.color, look: o.look, down: !!(o.down && o.submitted) }));
  // dočasné změny plánu všem mobilům (bez nového rozdání karet)
  const sendMods = () => racers().forEach((r) => send(r, { t: 'mods', mods: Mods.list(st), event: st.map.event || null }));

  function onMsg(r, m) {
    if (m.t === 'look') { r.look = cleanLook(m.look); refresh(); return; }
    if (m.t === 'color' || m.t === 'ready') return garageMsg(r, m);
    if (paused && m.t !== 'look' && m.t !== 'react') return;   // v pauze se nehraje
    if (m.t === 'buy' || m.t === 'pass') return shopMsg(r, m);
    if (m.t === 'react') {   // emoji z mobilu nad robota
      if (!st || !st.opts.reactions || !r.racing) return;
      const now = performance.now(), e = REACTS[m.e | 0];
      if (!e || now - (r.reactT || 0) < REACT_GAP - 200) return;
      r.reactT = now;
      reacts.push({ e, color: r.color, to: racers().some((x) => x.id === m.to) ? m.to : r.id, t: now, dx: (Math.random() - 0.5) * 0.7 });
      if (reacts.length > 40) reacts.shift();
      return;
    }
    if (m.t === 'ghost') {   // skřítek po pádu rozlije pivo na volné pole
      if (phase !== 'program' || !r.ghost || !Mods.free(st, m.x | 0, m.y | 0)) return;
      Mods.set(st, m.x | 0, m.y | 0, '~'); r.ghost = false; saveSoon();
      logLines = logLines.concat(`👻 ${r.name} rozlévá pivo`).slice(-8);
      Komentator.say(`Skřítek ${r.name} rozlévá pivo. Pozor, klouže to!`, 4);
      sendMods(); refresh(); return;
    }
    if (phase !== 'program' || !r.racing || r.submitted) return;
    if (m.t === 'draft') { if (Array.isArray(m.slots)) r.draft = m.slots.slice(0, 5); saveSoon(); return; }   // rozpracovaný program
    if (m.t === 'face') { if (r.reboot && [0, 1, 2, 3].includes(m.dir)) { r.dir = m.dir; saveSoon(); refresh(); } return; }   // směr po návratu z pádu
    if (m.t === 'newhand') {   // Nová ruka: vymění nezamčené karty v ruce
      if (r.tmp.newHand !== 1) return;
      // nové karty se berou z balíčku dřív, než se stará ruka vrátí (jinak by mohly přijít tytéž)
      // červené karty Nová ruka nevymění
      const red = r.hand.filter((c) => c.k === 'X'), old = r.hand.filter((c) => c.k !== 'X'), fresh = st.cardDeck.splice(0, old.length), back = shuffle(old.slice());
      r.tmp.newHand = 2; r.hand = fresh.concat(back.splice(0, old.length - fresh.length), red); st.cardDeck = shuffle(st.cardDeck.concat(back)); r.draft = null;
      save('program'); sendDeal(r); return;
    }
    if (m.t === 'down') { r.down = true; r.prog = []; r.submitted = true; racers().filter((x) => x !== r).forEach((x) => send(x, { t: 'others', others: othersOf(x) })); }   // náhled ostatních: do odstávky se nestřílí
    if (m.t === 'program' && Array.isArray(m.slots) && m.slots.length === 5) {
      const pool = new Map(r.hand.map((c) => [c.id, c])), used = new Set(), prog = [];
      for (let s = 0; s < 5; s++) {
        if (r.locked[s]) { prog.push(r.locked[s]); continue; }
        const c = pool.get(m.slots[s]);
        if (!c || used.has(c.id)) return;
        used.add(c.id); prog.push(c);
      }
      r.prog = prog; r.submitted = true;
    }
    if (!r.submitted) return;
    save('program');   // odeslaný program přežije obnovení tabletu
    progress();
  }
  // po odeslání programu: od poloviny odeslaných běží odpočet, když mají všichni, jede se
  function progress() {
    const done = racers().filter((x) => x.submitted).length;
    if (!timerEnd && done >= Math.ceil(racers().length / 2) && done < racers().length) {
      timerEnd = Date.now() + PROGRAM_SECONDS * 1000;
      racers().forEach((x) => send(x, { t: 'timer', ms: PROGRAM_SECONDS * 1000 }));
    }
    if (racers().filter((x) => x.online).every((x) => x.submitted)) { if (!waitLost()) execute(); }
    refresh();
  }
  // vypadl někdo až během programování? počká se na něj nejvýš 20 s (krátký výpadek ≠ odstávka)
  function waitLost() {
    if (!racers().some((x) => !x.online && !x.submitted && (x.offAt || 0) > progStart)) return false;
    const t = Date.now() + 20000;
    if (!timerEnd || timerEnd > t) { timerEnd = t; racers().forEach((x) => send(x, { t: 'timer', ms: 20000 })); }
    return true;
  }

  function execute() {
    for (const r of racers()) if (!r.submitted) {
      r.submitted = true;
      if (!r.online) { r.down = true; r.prog = []; logLines = logLines.concat(`Robot ${r.name} je bez spojení – odstávka`).slice(-8); continue; }
      // čas vypršel: rozpracované kroky zůstanou, prázdné se doplní náhodně
      const hand = r.hand.slice(), take = (id) => { const i = hand.findIndex((c) => c.id === id); return i < 0 ? null : hand.splice(i, 1)[0]; };
      const prog = [0, 1, 2, 3, 4].map((s) => r.locked[s] || take((r.draft || [])[s]));
      const rest = shuffle(hand); let n = 0;
      r.prog = prog.map((c) => c || (n++, rest.pop()));
      send(r, { t: 'auto', n });
    }
    save('exec');   // obnovení tabletu během jízdy přehraje kolo se stejnými programy
    phase = 'exec';
    // plán podle programu (jako náhled na mobilu, bez ostatních robotů) – pro odhalení po kole
    ownPaths = Object.fromEntries(racers().map((r) => [r.id, r.down || r.dead ? [] : Rules.preview(st.map, { ...r, mode: st.mode, tmp: { ...r.tmp }, ups: (r.ups || []).slice() }, r.prog)]));
    plans = st.opts.reveal ? racers().map((r) => ({ id: r.id, x: r.x, y: r.y, cards: r.down ? [] : r.prog.map((c) => (c ? c.k : null)), path: ownPaths[r.id] })) : null;
    racers().forEach((r) => send(r, execMsg(r)));
    // stav před kolem: Ukončit hru během jízdy počítá jen dohraná kola (kolo je spočítané předem, animace ho jen přehrává)
    preRound = { winner: st.winner, stats: JSON.parse(JSON.stringify(st.stats || {})), bots: racers().map((r) => ({ r, next: r.next, x: r.x, y: r.y, dir: r.dir, dead: r.dead, rx: r.rx, ry: r.ry })) };
    const frames = Rules.runRound(st);
    anim = { frames, i: 0, t: performance.now() };
    roundLog = st.log.slice();   // log se ukazuje postupně s animací
    refresh();
  }

  function execMsg(r) {
    const people = racers().map((x) => ({ id: x.id, name: x.name, color: x.color }));
    return { t: 'exec', prog: r.down ? [] : r.prog.map((c) => (c ? c.id : null)), people, reactions: !!st.opts.reactions };
  }

  // mobil: proč robot skončil jinde než v náhledu (i bez odhalení programů)
  function whyNotes(frames) {
    lastWhy = {};
    const nm = (id) => (players.find((p) => p.id === id) || {}).name || '?';
    const who = (list) => (list.length > 1 ? `roboti ${list.slice(0, -1).join(', ')} a ${list[list.length - 1]}` : `robot ${list[0]}`);
    for (const r of racers()) {
      const lines = [], hurt = harm(frames || [], r.id);
      if (hurt) lines.push(`🔧 Toto kolo: ${hurt}.`);
      const path = ownPaths && ownPaths[r.id], end = path && path[path.length - 1];
      const off = end && !end.unknown && (!!r.dead !== !!end.dead || (!r.dead && (end.x !== r.x || end.y !== r.y)));
      if (!off) { if (lines.length) { lastWhy[r.id] = lines.join('\n'); send(r, { t: 'why', text: lastWhy[r.id] }); } continue; }
      const w = (st.why && st.why[r.id]) || [], ids = (k) => [...new Set(w.filter((s) => s.startsWith(k + ':')).map((s) => nm(s.slice(k.length + 1))))];
      const pushed = ids('push'), blocked = ids('block'), parts = [];
      if (pushed.length) parts.push(`${pushed.length > 1 ? 'strčili' : 'strčil'} tě ${who(pushed)}`);
      if (blocked.length) parts.push(`cestu ti ${blocked.length > 1 ? 'zastoupili' : 'zastoupil'} ${who(blocked)}`);
      if (w.includes('wreck:')) parts.push('po zásazích ses rozpadl');
      const text = parts.length ? parts.join(', ') : 'do cesty ti vjeli ostatní roboti';
      lines.unshift(`🤔 Jinde než v náhledu: ${text}.`);
      lastWhy[r.id] = lines.join('\n'); send(r, { t: 'why', text: lastWhy[r.id] });
    }
    ownPaths = null;
  }
  // co robota v kole poškodilo: pistole (kdo), pára, pád
  function harm(frames, id) {
    const gun = {}, nm = (pid) => (players.find((p) => p.id === pid) || {}).name || '?';
    let steam = 0, falls = 0;
    for (const f of frames) {
      for (const b of f.beams || []) if (b.to === id && b.hurt) { if (b.gun) gun[nm(b.from)] = (gun[nm(b.from)] || 0) + b.hurt; else if (b.steam) steam += b.hurt; }
      for (const e of f.ev || []) if (e.t === 'fall' && e.to === id) falls++;
    }
    const out = Object.entries(gun).map(([n, k]) => `pistole robota ${n} −${k}`);
    if (steam) out.push(`pára −${steam}`);
    if (falls) out.push(`pád −2${falls > 1 ? ` (${falls}×)` : ''}`);
    return out.join(', ');
  }

  function afterRound() {
    const frames = anim && anim.frames;
    anim = null; logLines = logLines.concat(roundLog).slice(-8); roundLog = [];
    whyNotes(frames);
    const last = st.winner || (st.mode !== 'coop' && st.limit && round >= st.limit);   // vítěz se vyhlásí hned, bez odhalení
    if (plans && !last) startReveal(); else { plans = null; finishRound(); }
  }

  // ---------- pauza (někdo si odběhne) ----------
  // zastaví odpočty, jízdu i odhalení; po návratu se všechny lhůty posunou o délku pauzy
  function togglePause() {
    if (!st || phase === 'lobby') return;
    if (!paused) {
      paused = Date.now(); pausedPerf = performance.now();
      Komentator.stop();
      players.forEach((p) => send(p, { t: 'pause', on: true }));
    } else {
      const d = Date.now() - paused, dp = performance.now() - pausedPerf;
      paused = 0;
      if (timerEnd) timerEnd += d;
      if (st.shop) { if (st.shop.until) st.shop.until += d; if (st.shop.countEnd) st.shop.countEnd += d; }
      if (anim) anim.t += dp;
      if (reveal) reveal.until += dp;
      eventShown += dp;
      for (const b of Object.values(bubbles)) b.t += dp;
      for (const r of reacts) r.t += dp;
      players.forEach((p) => send(p, { t: 'pause', on: false }));
      if (phase === 'program' && timerEnd) racers().forEach((x) => send(x, { t: 'timer', ms: timerEnd - Date.now() }));
      if (phase === 'shop' || phase === 'count') racers().forEach((x) => sendShop(x));
    }
    refresh();
  }

  // ---------- odhalení programů po kole ----------
  const REVEAL_MS = 7000;
  function startReveal() {
    let top = null;
    for (const p of plans) {
      const r = racers().find((x) => x.id === p.id), end = p.path[p.path.length - 1];
      if (!r || !end || end.unknown) continue;   // s náhodným pohybem se program s výsledkem srovnat nedá
      const fell = !!r.dead && !end.dead, saved = !r.dead && end.dead, d = r.dead || end.dead ? 0 : Math.abs(end.x - r.x) + Math.abs(end.y - r.y);
      const score = fell ? 100 : saved ? 60 : d;
      if (score >= 1 && (!top || score > top.score)) top = { id: r.id, name: r.name, score, kind: fell ? 'fell' : saved ? 'saved' : 'off', d };
    }
    const dice = plans.filter((p) => { const e = p.path[p.path.length - 1]; return e && e.unknown; }).map((p) => racers().find((x) => x.id === p.id)).filter(Boolean).map((r) => r.name);
    const text = !top && dice.length ? `${dice.join(' a ')} ${dice.length > 1 ? 'hráli' : 'hrál'} 🎲 náhodný pohyb – kam ${dice.length > 1 ? 'dojedou' : 'dojede'}, nevěděl nikdo.`
      : !top ? 'Všichni jeli podle programu.'
      : top.kind === 'fell' ? `Robot ${top.name} měl podle programu dojet jinam – a spadl!`
      : top.kind === 'saved' ? `Robot ${top.name} měl podle programu spadnout, a přece jede dál!`
      : `Robot ${top.name} skončil o ${top.d} ${top.d === 1 ? 'pole' : top.d < 5 ? 'pole' : 'polí'} jinde, než chtěl program.`;
    reveal = { until: performance.now() + REVEAL_MS, top: top && top.id, text };
    phase = 'reveal';
    if (top) Komentator.say(text, 5);
    const list = plans.map((p) => { const r = racers().find((x) => x.id === p.id); return { name: r.name, color: r.color, cards: p.cards, top: top && top.id === p.id }; });
    lastReveal = { t: 'reveal', list, text };
    racers().forEach((r) => send(r, lastReveal));
    refresh();
  }
  function endReveal() { reveal = null; plans = null; finishRound(); }

  function finishRound() {
    let closing = false, winners = null;
    if (!st.winner && st.mode !== 'coop' && st.limit && round >= st.limit) { winners = leaders(); st.winner = winners[0]; closing = true; }
    if (st.winner) {
      sessionStorage.removeItem(SAVE);
      phase = 'over';
      const tie = winners && winners.length > 1, wn = (winners || [st.winner]).map((r) => r.name).join(' a ');
      $('ovTitle').textContent = `${closing ? 'ZAVÍRAČKA! ' : ''}${tie ? 'REMÍZA' : 'VÍTĚZ'}: ${wn.toUpperCase()}`;
      Komentator.say(closing ? (tie ? `Zavíračka! Remíza: ${wn}.` : `Zavíračka! Nejdál dojel robot ${st.winner.name}.`) : `A vítězem je ${wn}! Na zdraví!`, 9);
      $('ovStats').textContent = `Odehraných kol: ${round}. Pořadí: ` + ranking().map((r) => `${r.name} (${r.next - 1}/${st.map.last}${closing && r.next <= st.map.last ? `, ${distTo(r)} ${distTo(r) === 1 ? 'pole' : distTo(r) < 5 ? 'pole' : 'polí'} k zastávce ${r.next}` : ''})`).join(', ');
      const tr = showTrophies();
      show('overlay');
      players.filter((p) => !p.racing).forEach((p) => send(p, { t: 'lobby' }));
      sendMe();
      racers().forEach((r) => send(r, { t: 'over', winner: wn, me: (winners || [st.winner]).includes(r), closing, tie, trophies: mine(tr, r) }));
      return;
    }
    const n0 = st.log.length, open = racers().filter((r) => r.secret && !r.secret.done);
    Rules.endRound(st);
    open.filter((r) => r.secret && r.secret.done).forEach((r) => send(r, { t: 'hit', me: true, text: `🤫 Tajný úkol splněn! +${Secrets.REWARD} ⚡` }));
    const res = st.mode === 'coop' ? Shift.endRound(st, round) : null;
    if (st.say && st.say.length) { Komentator.frame(st.say); st.say = []; }   // tajné úkoly vyhodnocené na konci kola hned
    logLines = logLines.concat(st.log.slice(n0)).slice(-8);
    if (st.mode === 'coop') {
      if (res) {
        sessionStorage.removeItem(SAVE);
        phase = 'over';
        $('ovTitle').textContent = res.win ? 'SMĚNA ZVLÁDNUTÁ 🍺' : 'SMĚNA NEZVLÁDNUTÁ';
        $('ovStats').textContent = `${res.why} Obslouženo ${st.delivered}/${st.target}, zmeškáno ${st.missed}, bouraček ${st.crashes}, kol ${round}/${st.rounds}.`;
        const tr = showTrophies();
        Komentator.say(res.win ? 'Směna zvládnutá! Na zdraví!' : res.why, 9);
        show('overlay');
        players.filter((p) => !p.racing).forEach((p) => send(p, { t: 'lobby' }));
        racers().forEach((r) => send(r, { t: 'over', coop: true, win: res.win, why: res.why, delivered: st.delivered, target: st.target, trophies: mine(tr, r) }));
        return;
      }
    }
    nextRound();
  }

  // další kolo počká, dokud je rozťuknuté Ukončit hru (nebo pauza) – jinak by se před koncem hry ještě rozjelo
  function nextRound() {
    const g = st;
    const wait = () => { if (st !== g || phase === 'over' || phase === 'lobby') return; if (paused || Date.now() - endAsk < 4000) { setTimeout(wait, 300); return; } newRound(); };
    wait();
  }

  // ---------- rozehraná hra přežije obnovení stránky tabletu ----------
  let saveT = 0;
  const saveSoon = () => { clearTimeout(saveT); saveT = setTimeout(() => { if (phase === 'program') save('program'); }, 800); };
  function save(stage) {
    clearTimeout(saveT);
    try {
      const { robots, frames, ...rest } = st;
      sessionStorage.setItem(SAVE, JSON.stringify({ stage, round, mapId, mode, level, stops, size, logLines, st: rest, players: players.map(({ conn, ...p }) => p) }));
    } catch (e) { /* bez uložení se hraje dál */ }
  }
  function showResume() {
    let s = null; try { s = JSON.parse(sessionStorage.getItem(SAVE)); } catch (e) { /* nic */ }
    $('resume').innerHTML = s ? `<div class="evt" style="text-align:left"><b>↩ Rozehraná hra</b> – kolo ${s.stage === 'round' ? s.round + 1 : s.round}, ${s.players.filter((p) => p.racing).map((p) => esc(p.name)).join(', ')}
      <div class="row" style="margin-top:8px"><button class="pri grow" id="btnResume">Pokračovat</button><button id="btnDrop">Zahodit</button></div></div>` : '';
    if (!s) return;
    ({ mapId, mode, level, stops, size } = s); limit = (s.st && s.st.limit) || 0; markMap();
    $('btnDrop').onclick = () => { sessionStorage.removeItem(SAVE); showResume(); refresh(); };
    $('btnResume').onclick = () => {
      ({ round, mapId, mode, level, stops, size } = s); logLines = s.logLines || []; roundLog = []; resumeStage = s.stage || 'round';
      const now = players;   // kdo už se mezitím připojil, zůstane připojený
      players = s.players.map((p) => { const o = now.find((q) => q.name.toLowerCase() === p.name.toLowerCase() && q.online); return { ...p, conn: o ? o.conn : null, online: !!o, seen: o ? Date.now() : 0 }; });   // staré „naposledy viděn“ z uložení by heartbeat hned odpojil
      now.filter((q) => q.online && !players.some((p) => p.conn === q.conn)).forEach((q) => players.length < 6 && players.push({ ...q, id: newId(), racing: false }));
      st = { ...s.st, robots: racers(), frames: [] };
      Komentator.enable(st.opts && st.opts.voice);
      phase = 'pause'; anim = null; reveal = null; plans = null;
      $('btnAgain').textContent = mode === 'coop' ? 'Nová směna' : 'Nový závod';
      show('hostLobby', false); show('hostGame'); show('overlay', false);
      players.filter((p) => p.online).forEach((p) => send(p, { t: 'hello', name: p.name, color: p.color, racing: p.racing, running: !p.racing }));
      if (racers().every((x) => x.online)) resumeRound(); else refresh();
    };
  }

  // Zavíračka: nejvíc projetých zastávek, při shodě nejblíž další (po pádu se počítá místo návratu)
  // Zavíračka: nejvíc projetých zastávek, při shodě nejkratší cesta po plánu k další (spadlý robot se měří z místa návratu); úplná shoda = remíza
  function distTo(r) { const c = st.map.cps[r.next]; if (!c) return 0; return Rules.walkDist(st, r.dead ? r.rx : r.x, r.dead ? r.ry : r.y, c[0], c[1]); }
  function leaders() { const rk = ranking(), a = rk[0]; return rk.filter((r) => r.next === a.next && distTo(r) === distTo(a)); }
  function ranking() {
    return racers().slice().sort((a, b) => (b === st.winner) - (a === st.winner) || b.next - a.next || distTo(a) - distTo(b));
  }

  // obnovená hra pokračuje tam, kde se uložila: začátek kola, programování (po obchodě), nebo jízda (stejné programy)
  function resumeRound() {
    if (resumeStage === 'exec') { phase = 'program'; racers().forEach((r) => sendDeal(r)); execute(); }   // programy jsou uložené; mobil dostane karty znovu, ať ukáže svůj program
    else if (resumeStage === 'program') {   // karty zůstanou, odeslané programy taky; odpočet se rozběhne znovu
      phase = 'program'; timerEnd = 0; progStart = Date.now();
      racers().forEach((r) => { sendDeal(r); send(r, { t: 'hit', text: r.down ? '↩ Tablet se obnovil – tvoje odstávka platí' : r.submitted ? '↩ Tablet se obnovil – tvůj odeslaný program platí' : '↩ Tablet se obnovil – karty zůstaly, skládej dál' }); });
      progress();
    } else newRound();
  }

  // trofeje na konci hry (tablet ukáže všechny, mobil jen své)
  function showTrophies() {
    const tr = st.opts.trophies ? Trophies.list(st) : [];
    $('ovTrophies').innerHTML = tr.map((t) => `<div class="trophy"><span class="ic">${t.icon}</span><div><b>${esc(t.name)}</b> <span class="sub">${esc(t.text)} (${t.value})</span><div>${t.names.map(esc).join(', ')}</div></div></div>`).join('');
    return tr;
  }
  const mine = (tr, r) => tr.filter((t) => t.ids.includes(r.id)).map((t) => ({ icon: t.icon, name: t.name, text: t.text }));

  // ukončení uprostřed hry: průběžné pořadí a trofeje, pak tlačítkem do lobby
  function endEarly() {
    if (!st || phase === 'over' || phase === 'lobby') { toLobby(); return; }
    if (paused) { paused = 0; players.forEach((p) => send(p, { t: 'pause', on: false })); }
    if (phase === 'exec' && preRound) {   // rozjeté kolo se nepočítá: pořadí a trofeje podle stavu před ním
      st.winner = preRound.winner; st.stats = preRound.stats;
      preRound.bots.forEach((b) => Object.assign(b.r, { next: b.next, x: b.x, y: b.y, dir: b.dir, dead: b.dead, rx: b.rx, ry: b.ry }));
    }
    const played = ['shop', 'count', 'program', 'exec'].includes(phase) ? round - 1 : round;   // rozehrané (i rozjeté) kolo se nepočítá
    const po = played ? `Po ${played} ${played === 1 ? 'kole' : 'kolech'}` : 'Před koncem 1. kola';
    anim = null; reveal = null; plans = null; timerEnd = 0; phase = 'over'; sessionStorage.removeItem(SAVE);
    $('ovTitle').textContent = 'HRA UKONČENA';
    $('ovStats').textContent = st.mode === 'coop'
      ? `${po}: obslouženo ${st.delivered}/${st.target}, zmeškáno ${st.missed}.`
      : `${po}. Průběžné pořadí: ` + ranking().map((r, i) => `${i + 1}. ${r.name} (${Math.min(r.next - 1, st.map.last)}/${st.map.last})`).join(', ') + '. Při stejném počtu zastávek je výš, kdo má kratší cestu k další.';
    sendMe();
    const tr = showTrophies(); $('step').textContent = ''; eventShown = 0; Komentator.stop(); $('caption').classList.remove('on');
    show('overlay');
    players.filter((p) => !p.racing).forEach((p) => send(p, { t: 'lobby' }));
    racers().forEach((r) => send(r, { t: 'over', ended: true, text: $('ovStats').textContent, trophies: mine(tr, r) }));   // i po ukončení vlastní trofeje
    refresh();
  }

  function toLobby() {
    if (paused) players.forEach((p) => send(p, { t: 'pause', on: false }));
    paused = 0; phase = 'lobby'; st = null; anim = null; reveal = null; plans = null; reacts = []; timerEnd = 0; sessionStorage.removeItem(SAVE); showResume();
    dropOffline();
    players.forEach((p) => { p.racing = false; p.ready = false; send(p, { t: 'lobby' }); });   // do další hry se potvrzuje znovu
    show('hostGame', false); show('hostLobby'); refresh();
  }

  // ---------- vykreslení ----------
  // během jízdy panel ukazuje stav podle přehrávaného snímku (neprozradí konec kola)
  const shown = (r) => { const f = anim && anim.frames[anim.i], b = f && f.robots.find((q) => q.id === r.id); return b ? { ...r, dmg: b.dmg, energy: b.en, next: b.next, loaded: b.loaded } : r; };
  function renderSide() {
    if (!st) return;
    $('btnGo').classList.toggle('hidden', phase !== 'pause');
    const coop = st.mode === 'coop', of = coop ? `/${st.rounds}` : st.limit ? `/${st.limit}` : '';
    $('phase').textContent = phase === 'shop' || phase === 'count' ? `Kolo ${round}${of}: obchod` : phase === 'program' ? `Kolo ${round}${of}: programování` : phase === 'exec' ? `Kolo ${round}${of}: jízda` : phase === 'reveal' ? `Kolo ${round}${of}: odhalení programů` : phase === 'pause' ? 'Obnovená hra' : 'Konec hry';
    const s = st.shop;
    const e = EVENTS[st.map.event];
    $('eventInfo').innerHTML = e ? `<div class="evt"><b>${e.icon} ${esc(e.name)}</b><div>${esc(e.text)}</div></div>` : '';
    $('shopInfo').innerHTML = (phase === 'shop' || phase === 'count') && s
      ? s.offer.map((o) => { const u = UPGRADES[o.id]; return `<div class="pl" style="grid-template-columns:auto 1fr auto"><span>${u.icon}</span><span>${esc(u.name)}</span><b style="color:var(--acc)">${Upgrades.cost(st, o.id)}⚡</b></div>`; }).join('')
        + `<div class="sub" style="font-size:13px">Pořadí: ${s.order.map((id) => { const p = players.find((x) => x.id === id); return id === s.order[s.turn] && phase === 'shop' ? `<b style="color:${p.color}">▶ ${esc(p.name)}</b>` : `<span style="opacity:${s.done.includes(id) ? 0.45 : 1}">${esc(p.name)}${s.skip.includes(id) ? ' (nic)' : ''}</span>`; }).join(' · ')}</div>`
      : '';
    $('revealInfo').innerHTML = reveal && plans ? `<div class="reveal">${plans.map((p) => { const r = players.find((x) => x.id === p.id); return revealRow(r.name, r.color, p.cards, reveal.top === p.id); }).join('')}</div>` : '';
    $('btnReveal').classList.toggle('hidden', !reveal);
    $('btnPause').textContent = paused ? '▶ Pokračovat' : '⏸ Pauza';
    $('btnPause').classList.toggle('pri', !!paused);
    $('side').classList.toggle('many', racers().length >= 5);   // 5–6 hráčů: hustší panel a kratší log
    $('side').classList.toggle('coop', st.mode === 'coop');   // Směna má navíc objednávky: hustší panel
    $('side').classList.toggle('rv', !!reveal || phase === 'shop' || phase === 'count');   // při odhalení a v obchodě úspornější panel (vejde se na 1024×768)   // při odhalení úspornější panel (vejde se na 1024×768)
    $('shiftInfo').innerHTML = coop
      ? `<div class="sh"><b>Obslouženo ${st.delivered}/${st.target}</b><span>hosté ${'❤️'.repeat(Math.max(0, st.mood))}${'🖤'.repeat(Shift.MOOD - Math.max(0, st.mood))}</span></div>`
        + (st.orders.length ? `<div class="ords">${st.orders.map((o) => `<span>Stůl ${o.table} <b style="color:${o.left <= 2 ? 'var(--bad)' : 'var(--acc)'}">${o.left} ${o.left === 1 ? 'kolo' : o.left < 5 ? 'kola' : 'kol'}</b></span>`).join('')}</div>` : '')
      : '';
    $('players').innerHTML = racers().map((r0) => {
      const r = shown(r0);
      const stt = !r.online ? 'bez spojení' : phase === 'shop' ? (st.shop.order[st.shop.turn] === r.id ? 'nakupuje…' : '') : phase !== 'program' ? (r.down ? 'odstávka' : '') : r.submitted ? (r.down ? 'odstávka ✓' : 'program hotový ✓') : 'skládá program…';
      const ups = `⚡${r.energy || 0} ${r.junk ? `<span title="Červené karty v ruce">🟥×${r.junk}</span> ` : ''}${(r.ups || []).map((id) => `<span title="${esc(UPGRADES[id].name)}">${UPGRADES[id].icon}</span>`).join('')}`;
      const pips = Array.from({ length: 10 }, (_, i) => `<i class="${i < r.dmg ? 'd' : ''}"></i>`).join('');
      const goal = (phase === 'shop' || phase === 'count' ? `⚡${r.energy || 0} 🔧${r.dmg} ` : '') + (r.ghost ? '👻 ' : '') + (coop ? (r.loaded ? '🍺' : '–') : `→ ${r.next > st.map.last ? '🏁' : r.next}`);   // v obchodě i energie a poškození (jinak schované)
      return `<div class="pl"><span class="dot" style="background:${r.color}"></span><b>${esc(r.name)}</b><span>${goal}</span><span class="st">${stt}</span><span class="hp">${pips}</span><span class="st" style="grid-column:1/-1">${ups}</span></div>`;
    }).join('');
    const wait = players.filter((p) => !p.racing && p.online);
    if (wait.length) $('players').innerHTML += `<div class="sub" style="font-size:13px">V garáži čeká: ${wait.map((p) => `<b style="color:${p.color}">${esc(p.name)}</b>`).join(', ')} – přidá se do další hry.</div>`;
    let lines = anim ? logLines.concat(roundLog.slice(0, anim.frames[anim.i].ln)).slice(-8) : logLines;
    if (racers().length >= 5) lines = lines.slice(-4);
    $('log').innerHTML = lines.map((l) => `<div>${esc(l)}</div>`).join('');
  }

  let lastLoop = 0;
  function loop(now, tick) {
    if (!tick) requestAnimationFrame(loop);
    lastLoop = performance.now();
    if (!st || $('hostGame').classList.contains('hidden')) return;
    if (paused) now = pausedPerf;   // v pauze stojí animace i odpočty
    const c = $('board'), dpr = Math.min(2, devicePixelRatio || 1), w = c.clientWidth * dpr, h = c.clientHeight * dpr;
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const ctx = c.getContext('2d'), map = st.map, cs = Math.floor(Math.min(w / map.w, h / map.h));
    const ox = Math.floor((w - cs * map.w) / 2), oy = Math.floor((h - cs * map.h) / 2);
    ctx.fillStyle = '#2b1b11'; ctx.fillRect(0, 0, w, h);
    drawBoard(ctx, map, ox, oy, cs);
    if (st.mode === 'coop') {
      for (const [x, y] of map.starts) drawBar(ctx, ox + (x + 0.5) * cs, oy + (y + 0.5) * cs, cs);
      const pulse = 0.6 + 0.4 * Math.sin(now / 250);
      for (const o of st.orders) { const [x, y] = map.cps[o.table]; ctx.globalAlpha = pulse; drawRing(ctx, ox + (x + 0.5) * cs, oy + (y + 0.5) * cs, cs, o.left <= 2 ? '#ff5a6b' : '#ffc04d', String(o.left)); ctx.globalAlpha = 1; }
    }

    let robots = racers().map((r) => ({ id: r.id, x: r.x, y: r.y, dir: r.dir, dead: r.dead, loaded: r.loaded })), kegs = st.kegs, beams = null, prev = null, k = 1;
    if (anim) {
      const f = anim.frames[anim.i], dur = f.beams ? BEAM_MS : FRAME_MS;
      k = Math.min(1, (now - anim.t) / (dur * 0.7));
      prev = anim.frames[Math.max(0, anim.i - 1)];
      robots = f.robots; kegs = f.kegs; beams = f.beams;
      if (f.sk) f.sk.forEach((v, i) => (map.sockets[i].charged = v));
      $('step').textContent = f.label;
      const m = /^Krok (\d)/.exec(f.label);
      if (m && +m[1] - 1 !== lastReg) { lastReg = +m[1] - 1; racers().forEach((r) => send(r, { t: 'reg', n: lastReg })); }
      if (!paused && now - anim.t > dur) { anim.i++; anim.t = now; if (anim.i >= anim.frames.length) { sendMe(); afterRound(); return; } sendMe(anim.frames[anim.i]); quips(anim.frames[anim.i - 1], anim.frames[anim.i], now); hitNotes(anim.frames[anim.i]); Komentator.frame(anim.frames[anim.i].say); renderSide(); }
    } else if (phase === 'shop') {
      const left = Math.max(0, Math.ceil((st.shop.until - Date.now()) / 1000));
      $('step').textContent = `Obchod: nakupuje ${players.find((p) => p.id === st.shop.order[st.shop.turn]).name} (${left} s)`;
      if (!paused && Date.now() > st.shop.until) { st.shop.done.push(st.shop.order[st.shop.turn]); st.shop.late.push(st.shop.order[st.shop.turn]); nextBuyer(); }
    } else if (phase === 'count') {
      const left = Math.max(0, Math.ceil((st.shop.countEnd - Date.now()) / 1000));
      $('step').textContent = `Programování začne za ${left} s`;
      if (!paused && Date.now() > st.shop.countEnd) dealCards();
    } else if (phase === 'reveal' && reveal) {
      $('step').textContent = '🔍 Odhalení programů – kdo co chtěl';
      if (!paused && now > reveal.until) endReveal();   // a snímek se dokreslí (jinak chvíli plán bez robotů)
    } else if (phase === 'pause') {
      const miss = racers().filter((x) => !x.online).map((x) => x.name);
      $('step').textContent = `Čekám na hráče: ${miss.join(', ')}. Ať na mobilu ťuknou na Připojit znovu.`;
    } else if (phase === 'program') {
      const left = timerEnd ? Math.max(0, Math.ceil((timerEnd - Date.now()) / 1000)) : 0;
      $('step').textContent = timerEnd ? `Zbývá ${left} s, pak se doplní náhodné karty.` : 'Skládejte programy na mobilech.';
      if (!paused && timerEnd && Date.now() > timerEnd) execute();
    }

    if (reveal && plans) drawPlans(ctx, ox, oy, cs, now);
    const lerp = (a, b) => a + (b - a) * k;
    for (const kg of kegs) {
      const p = prev && prev.kegs.find((q) => q.id === kg.id) || kg;
      drawKeg(ctx, ox + (lerp(p.x, kg.x) + 0.5) * cs, oy + (lerp(p.y, kg.y) + 0.5) * cs, cs);
    }
    const bt = beams && anim ? Math.min(1, (now - anim.t) / BEAM_MS) : 1;   // průběh střelby 0..1
    const shaken = new Set(beams && bt > SHOT_FLY && bt < 0.85 ? beams.filter((b) => b.to && b.hurt).map((b) => b.to) : []);
    if (beams) for (const b of beams) drawShot(ctx, b, ox, oy, cs, bt, now);
    const pos = {};
    for (const r of robots) {
      const pl = players.find((p) => p.id === r.id); if (!pl) continue;
      const p = (prev && prev.robots.find((q) => q.id === r.id)) || r;
      if (r.dead && p.dead) continue;
      let d0 = p.dir, d1 = r.dir; if (d1 - d0 > 2) d0 += 4; if (d0 - d1 > 2) d1 += 4;
      const alpha = r.dead ? 1 - k : 1, scale = r.dead ? 1 - k * 0.6 : 1;
      const sh = shaken.has(r.id) ? Math.sin(now / 22) * cs * 0.07 : 0;   // zasažený robot se otřese
      const rx = ox + (lerp(p.x, r.x) + 0.5) * cs + sh, ry = oy + (lerp(p.y, r.y) + 0.5) * cs;
      const off = pl.down && pl.submitted && !r.dead;   // odstávka: robot zešedne a spí
      drawRobot(ctx, rx, ry, lerp(d0, d1), cs * scale, off ? '#8a8a8a' : pl.color, pl.name[0].toUpperCase(), off ? alpha * 0.6 : alpha, pl.look);
      if (off) { ctx.font = `${cs * 0.45}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('💤', rx + cs * 0.32, ry - cs * 0.38); }
      if (r.loaded && !r.dead) drawKeg(ctx, rx + cs * 0.3, ry - cs * 0.3, cs * 0.45);
      pos[r.id] = [rx, ry]; lastPos[r.id] = pos[r.id];
    }
    if (beams) for (const b of beams) if (b.to && b.hurt && bt > SHOT_FLY) drawSplash(ctx, b, ox, oy, cs, bt);
    if (reveal) drawRevealBanner(ctx, w, h, cs, oy, now);
    drawReacts(ctx, cs, now);
    if (paused) drawPause(ctx, w, h, cs);
    for (const [id, b] of Object.entries(bubbles)) {
      const age = now - b.t;
      if (age > QUIP_MS) { delete bubbles[id]; continue; }
      const at = pos[id] || b.at; b.at = at;
      if (at) drawBubble(ctx, at[0], at[1], cs, b.text, Math.min(1, (QUIP_MS - age) / 400));
    }
  }

  // plánované cesty: čárkovaně v barvě robota, na konci průsvitný robot (nebo ✖ při pádu)
  function drawPlans(ctx, ox, oy, cs, now) {
    const a = Math.min(1, (REVEAL_MS - (reveal.until - now)) / 400);
    for (const p of plans) {
      const pl = players.find((x) => x.id === p.id); if (!pl || !p.path.length) continue;
      const hot = reveal.top === p.id, cx = (x) => ox + (x + 0.5) * cs, cy = (y) => oy + (y + 0.5) * cs;
      ctx.save(); ctx.globalAlpha = a * (hot ? 0.75 + 0.25 * Math.sin(now / 160) : 0.8);
      ctx.strokeStyle = pl.color; ctx.lineWidth = cs * (hot ? 0.14 : 0.08); ctx.setLineDash([cs * 0.18, cs * 0.12]); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(cx(p.x), cy(p.y));
      let end = null;
      for (const q of p.path) { if (q.unknown) { end = q; break; } for (const [tx, ty] of q.cells || []) ctx.lineTo(cx(tx), cy(ty)); ctx.lineTo(cx(q.x), cy(q.y)); end = q; if (q.dead) break; }   // po projetých polích (i po pásu), ne šikmo
      ctx.stroke(); ctx.setLineDash([]);
      if (end.unknown) { ctx.font = `${cs * 0.6}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('🎲', cx(end.x), cy(end.y)); }
      else if (end.dead) {
        ctx.strokeStyle = pl.color; ctx.lineWidth = cs * 0.12; const e = cs * 0.25;
        ctx.beginPath(); ctx.moveTo(cx(end.x) - e, cy(end.y) - e); ctx.lineTo(cx(end.x) + e, cy(end.y) + e); ctx.moveTo(cx(end.x) + e, cy(end.y) - e); ctx.lineTo(cx(end.x) - e, cy(end.y) + e); ctx.stroke();
      } else drawRobot(ctx, cx(end.x), cy(end.y), end.dir, cs * 0.9, pl.color, '', a * 0.35, pl.look);
      ctx.restore();
    }
  }
  // rozdělí text do řádků, které se vejdou do šířky maxW (podle aktuálního písma)
  // tabule přes plán: hra stojí
  function drawPause(ctx, w, h, cs) {
    const mins = Math.floor((Date.now() - paused) / 60000), secs = Math.floor((Date.now() - paused) / 1000) % 60;
    $('step').textContent = `⏸ Pauza ${mins}:${String(secs).padStart(2, '0')} – hra stojí, odpočty se nepočítají.`;
    ctx.fillStyle = '#1a100aa8'; ctx.fillRect(0, 0, w, h);
    const bw = Math.min(w * 0.8, cs * 9), bh = cs * 3.2, bx = (w - bw) / 2, by = (h - bh) / 2;
    ctx.fillStyle = '#f3e6c4f5'; ctx.strokeStyle = '#5a3820'; ctx.lineWidth = cs * 0.08;
    ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, cs * 0.3); ctx.fill(); ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#7a3b1a'; ctx.font = `${cs * 1.1}px 'Alfa Slab One', Georgia, serif`;
    ctx.fillText('⏸ PAUZA', w / 2, by + cs * 1.15, bw - cs);
    ctx.fillStyle = '#3a2414'; ctx.font = `${cs * 0.45}px system-ui`;
    ctx.fillText('Hra pokračuje tlačítkem ▶ Pokračovat', w / 2, by + cs * 2.4, bw - cs);
  }

  // ---------- střelba: výstřel piva z pistole, obláčky páry, rozprsk a −1 u zasaženého ----------
  const SHOT_FLY = 0.45;   // část snímku, kdy výstřel letí; pak rozprsk u cíle
  function drawShot(ctx, b, ox, oy, cs, bt, now) {
    const DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0], d = b.d != null ? b.d : 0;
    const sx = ox + (b.x1 + 0.5 + DX[d] * (b.steam ? 0.45 : 0.38)) * cs, sy = oy + (b.y1 + 0.5 + DY[d] * (b.steam ? 0.45 : 0.38)) * cs;
    const ex = ox + (b.x2 + 0.5 - (b.to ? DX[d] * 0.3 : -DX[d] * 0.4)) * cs, ey = oy + (b.y2 + 0.5 - (b.to ? DY[d] * 0.3 : -DY[d] * 0.4)) * cs;
    const len = Math.hypot(ex - sx, ey - sy), head = Math.min(1, bt / SHOT_FLY), tail = Math.max(0, (bt - 0.6) / 0.4);   // proud dorazí a pak dojde
    if (head <= tail) return;
    const px = -DY[d], py = DX[d];   // kolmice pro vlnění
    ctx.save();
    if (b.steam) {   // pára: bílé obláčky, které se rozplývají
      for (let i = 0; i < 9; i++) {
        const f = tail + (head - tail) * (i / 8), w = Math.sin(now / 90 + i * 1.7) * cs * 0.1;
        ctx.globalAlpha = 0.55 * (1 - tail) * (0.5 + f / 2);
        ctx.fillStyle = '#f2f6ff'; ctx.beginPath(); ctx.arc(sx + (ex - sx) * f + px * w, sy + (ey - sy) * f + py * w, cs * (0.12 + f * 0.22), 0, 7); ctx.fill();
      }
    } else {   // pistole: dávka piva (jantar s pěnou), okraj v barvě robota
      const n = Math.max(6, Math.round(len / (cs * 0.16)));
      for (let i = 0; i <= n; i++) {
        const f = tail + (head - tail) * (i / n), w = Math.sin(now / 45 + i) * cs * 0.04;
        const x = sx + (ex - sx) * f + px * w, y = sy + (ey - sy) * f + py * w, r = cs * (0.07 + 0.04 * Math.sin(i * 2.3 + now / 60));
        ctx.globalAlpha = 0.95; ctx.fillStyle = b.c; ctx.beginPath(); ctx.arc(x, y, r + cs * 0.025, 0, 7); ctx.fill();
        ctx.fillStyle = i % 3 ? '#f2b632' : '#fff4d6'; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
      }
      if (bt < SHOT_FLY + 0.1) {   // záblesk u trysky
        ctx.globalAlpha = 0.8; ctx.fillStyle = '#fff4d6'; ctx.beginPath(); ctx.arc(sx, sy, cs * 0.13, 0, 7); ctx.fill();
      }
    }
    ctx.restore();
  }
  function drawSplash(ctx, b, ox, oy, cs, bt) {
    const k = (bt - SHOT_FLY) / (1 - SHOT_FLY), cx = ox + (b.x2 + 0.5) * cs, cy = oy + (b.y2 + 0.5) * cs;
    ctx.save();
    for (let i = 0; i < 10; i++) {   // kapky se rozletí do kruhu
      const a = i / 10 * Math.PI * 2 + b.x2, r = cs * (0.25 + 0.45 * k);
      ctx.globalAlpha = Math.max(0, 1 - k); ctx.fillStyle = b.steam ? '#f2f6ff' : i % 2 ? '#f2b632' : '#fff4d6';
      ctx.beginPath(); ctx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r - k * cs * 0.15, cs * 0.06 * (1 - k * 0.5), 0, 7); ctx.fill();
    }
    ctx.globalAlpha = Math.min(1, (1 - k) * 2); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `bold ${cs * 0.5}px system-ui`; ctx.lineWidth = cs * 0.08; ctx.strokeStyle = '#2b1b11'; ctx.fillStyle = '#ff6b5e';
    const ty = cy - cs * (0.55 + k * 0.4);
    ctx.strokeText('−1', cx + cs * 0.3, ty); ctx.fillText('−1', cx + cs * 0.3, ty);
    ctx.restore();
  }
  // zásahy na mobily: zasažený i střelec se to dozví hned při jízdě
  // hlavička mobilu (→ zastávka, 🔧, ⚡) se mění s jízdou – posílá se jen změna
  let meSent = {};
  function sendMe(f) {
    for (const r of racers()) {
      const b = f && f.robots.find((q) => q.id === r.id), m = b ? { next: b.next, dmg: b.dmg, en: b.en, loaded: b.loaded } : { next: r.next, dmg: r.dmg, en: r.energy || 0, loaded: !!r.loaded };
      const k = JSON.stringify(m); if (meSent[r.id] === k) continue;
      meSent[r.id] = k; send(r, { t: 'me', ...m });
    }
  }
  function hitNotes(f) {
    if (!f) return;
    for (const e of f.ev || []) {   // pád, případně kdo ho strčil
      if (e.t === 'secret') { const w = players.find((p) => p.id === e.who); if (w) send(w, { t: 'hit', me: true, text: `🤫 Tajný úkol splněn! +${Secrets.REWARD} ⚡` }); continue; }
      const t = players.find((p) => p.id === e.to); if (!t) continue;
      const by = e.by && players.find((p) => p.id === e.by);
      send(t, { t: 'hit', me: true, text: by ? `🕳️ Robot ${by.name} tě shodil` : '🕳️ Tvůj robot spadl' });
      if (by) send(by, { t: 'hit', text: `🎳 Tvůj robot shodil robota ${t.name}` });
    }
    for (const b of f.beams || []) {
      const t = b.to && b.hurt && players.find((p) => p.id === b.to); if (!t) continue;   // neublížilo (odstávka, štít, pancíř) = žádná zpráva
      if (b.gun) {
        const sh = players.find((p) => p.id === b.from); if (!sh) continue;
        send(t, { t: 'hit', me: true, text: `💥 Robot ${sh.name} tě zasáhl (−1 🔧)` });
        send(sh, { t: 'hit', text: `🎯 Trefa! Tvůj robot zasáhl robota ${t.name}` });
      } else if (b.steam) send(t, { t: 'hit', me: true, text: '♨️ Opařila tě pára (−1 🔧)' });
    }
  }

  function wrapText(ctx, text, maxW) {
    const out = []; let line = '';
    for (const word of String(text).split(' ')) {
      const t = line ? line + ' ' + word : word;
      if (line && ctx.measureText(t).width > maxW) { out.push(line); line = word; } else line = t;
    }
    if (line) out.push(line);
    return out;
  }
  function drawRevealBanner(ctx, w, h, cs, oy, now) {
    const a = Math.min(1, (REVEAL_MS - (reveal.until - now)) / 300, (reveal.until - now) / 400);
    const fs = Math.max(14, cs * 0.42); ctx.save(); ctx.globalAlpha = Math.max(0, a); ctx.font = `bold ${fs}px system-ui`;
    const t = '🔍 ' + reveal.text, lines = wrapText(ctx, t, w * 0.94 - fs * 2), lh = fs * 1.3;   // dlouhý text se zalomí
    const bw = Math.min(w * 0.94, Math.max(...lines.map((l) => ctx.measureText(l).width)) + fs * 2), bh = fs * 0.7 + lines.length * lh;
    ctx.fillStyle = '#f3e6c4f5'; ctx.strokeStyle = '#5a3820'; ctx.lineWidth = 3;
    // nápis nahoře, ledaže by tam zakryl robota a dole ne – pak dole
    const rows = Math.max(0, Math.ceil((fs * 0.5 + bh - oy) / cs)), H = st.map.h;
    const hit = (lo, hi) => racers().filter((r) => !r.dead && r.y >= lo && r.y < hi).length;
    const y0 = rows && hit(0, rows) > hit(H - rows, H) ? h - fs * 0.5 - bh : fs * 0.5;
    ctx.beginPath(); ctx.roundRect((w - bw) / 2, y0, bw, bh, Math.min(bh / 2, fs)); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#5a2a10'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    lines.forEach((l, i) => ctx.fillText(l, w / 2, y0 + fs * 0.35 + (i + 0.5) * lh));
    ctx.restore();
  }
  // reakce z mobilů: emoji stoupá nad robotem a mizí
  const REACT_MS = 1900, lastPos = {};
  function drawReacts(ctx, cs, now) {
    reacts = reacts.filter((f) => now - f.t < REACT_MS);
    for (const f of reacts) {
      const at = lastPos[f.to]; if (!at) continue;
      const g = (now - f.t) / REACT_MS, x = at[0] + f.dx * cs, y = at[1] - cs * 0.5 - g * cs * 1.8, r = cs * 0.36;
      ctx.save(); ctx.globalAlpha = 1 - g * g;
      ctx.fillStyle = f.color; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
      ctx.font = `${r * 1.25}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(f.e, x, y + r * 0.08);
      ctx.restore();
    }
  }

  // hláška hráče, když jeho robot dojede na zastávku, doručí sud nebo spadne
  const QUIP_MS = 2600;
  function quips(a, b, now) {
    for (const r of b.robots) {
      const o = a.robots.find((q) => q.id === r.id), pl = players.find((p) => p.id === r.id);
      if (!o || !pl) continue;
      const fell = !o.dead && r.dead, stop = r.next > o.next, served = o.loaded && !r.loaded && !r.dead;
      if (fell || stop || served) { const t = quipText(cleanLook(pl.look)); if (t) bubbles[r.id] = { text: t, t: now, at: null }; }
    }
  }

  return { start };
})();

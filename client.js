// Pivo na stůl! – mobil: karty a program robota. Autor: KSWDZA_AI
'use strict';

const Client = (() => {
  let peer = null, conn = null, code = '', name = '', color = null;
  let gar = { ready: false, running: false, taken: [] }, garText = '';   // garáž: připravenost a barvy zamčené ostatními
  let deal = null, map = null, slots = [], sent = false, timerEnd = 0, execProg = null, reg = -1;
  let people = [], reactOn = false, reactTo = null, reactAt = 0, revealMsg = null;   // reakce a odhalení programů
  let shop = null, shopEnd = 0, sel = null, shopErr = '', notesRound = 0;   // obchod s vylepšeními
  let mine = null;   // moje energie a vylepšení {energy, ups, tmp, mode, secret}
  let ghostSel = null, ghostSent = false, whyMsg = '', lastSecret = '', notes = [];   // notes = co na mě kdo použil v obchodě   // skřítek po pádu: vybrané pole pro louži
  // pohled mini mapy: z = přiblížení (1 = celý plán), cx/cy = střed v políčkách; drží se přes kola
  let view = { z: 1, cx: 0, cy: 0, mapId: null };
  let lost = 0, autoNote = 0, lastTry = 0, taken = false, lastHost = 0, pausedNow = false;   // kdy se ztratilo spojení (zkouší se znovu 2 minuty); kolik karet doplnil tablet
  const MAX_ZOOM = 4;
  // vzhled robota si pamatuje telefon; poprvé se vylosuje
  let look = (() => {
    try { const l = JSON.parse(localStorage.getItem('pivovar-look')); if (l) return cleanLook(l); } catch (e) { /* nový hráč */ }
    return { hat: 1 + Math.floor(Math.random() * (LOOK.hats.length - 1)), face: Math.floor(Math.random() * LOOK.faces.length), quip: Math.floor(Math.random() * LOOK.quips.length) };
  })();

  function start(c, n) {
    code = c; name = n;
    show('home', false); show('client');
    top();
    status('Hledám hru ' + code + '…');
    peer = new Peer();
    peer.on('open', () => { if (!conn || !conn.open) connect(); });   // 'open' přijde i po obnově spojení s brokerem – nezakládat druhé spojení
    peer.on('disconnected', () => { try { peer.reconnect(); } catch (e) { /* nic */ } });
    peer.on('error', (e) => {
      if (e.type === 'peer-unavailable' && lost && Date.now() - lost < 120000) { status('Tablet zatím neodpovídá, zkouším to znovu…', true); setTimeout(retry, 3000); return; }
      status(e.type === 'peer-unavailable' ? `Hra ${code} neexistuje. Je kód správně a běží tablet?` : 'Chyba sítě: ' + e.type, true, true);
    });
    setInterval(tick, 250);
    $('cMore').onclick = () => { const b = $('cBody'); b.scrollBy({ top: b.clientHeight * 0.7, behavior: 'smooth' }); };
    window.addEventListener('resize', () => { if ($('mini')) drawMini(); });
  }

  function connect() {
    const c = peer.connect(PEER_PREFIX + code, { reliable: true });
    const old = conn; conn = c;
    if (old && old.open) { try { old.close(); } catch (e) { /* už je zavřené */ } }
    // po výpadku smí žít jen jedno spojení: vyhraje to, které se otevře první, ostatní se zavřou
    // (dvě živá spojení = tablet pinguje jedno, mobil odpovídá druhým a „taken“ ze starého ho odstaví)
    c.on('open', () => {
      if (c !== conn && conn && conn.open) { try { c.close(); } catch (e) { /* nic */ } return; }
      const other = conn; conn = c;
      if (other && other !== c) { try { other.close(); } catch (e) { /* nic */ } }
      lost = 0; lastHost = Date.now(); c.send({ t: 'hello', name, look, dev: device(), color: localStorage.getItem('pivovar-color') || '', ver: window.VER });
    });
    c.on('data', (m) => { if (c === conn) onData(m); });   // zprávy starého spojení se ignorují
    c.on('close', () => { if (c !== conn || taken) return; lost = lost || Date.now(); status('Spojení s tabletem se ztratilo. Zkouším to znovu…', true); setTimeout(retry, 3000); });
  }
  function retry() { if (taken || (conn && conn.open)) return; lastTry = Date.now(); peer.open ? connect() : peer.reconnect(); }
  const send = (m) => { if (conn && conn.open) conn.send(m); };

  function top(info = '') {
    $('cName').innerHTML = (color ? `<span class="dot" style="background:${color}"></span>` : '') + esc(name);
    $('cInfo').textContent = info;   // prázdný štítek se skryje (CSS :empty)
    const on = mine && (deal || shop);
    $('cUps').classList.toggle('hidden', !on);
    if (on) $('cUps').textContent = `⚡${mine.energy} · 🧰 ${mine.ups.length}/${Upgrades.MAX_PERM}`;
    if (!on) $('upsSheet').classList.add('hidden');
  }

  // přehled mých vylepšení (spodní panel)
  function showUps() {
    const m = mine, t = m.tmp || {}, card = (id, extra = '') => { const u = UPGRADES[id]; return `<div class="upg"><span class="ic">${u.icon}</span><div><b>${esc(u.name)}</b><div class="tx">${esc(extra || Upgrades.text(id, m.mode))}</div></div><span></span></div>`; };
    const now = [];
    if (t.cards) now.push(card('karty', `+${t.cards} karty do ruky.`));
    if (t.newHand === 1) now.push(card('ruka', 'Při programování můžeš jednou vyměnit karty v ruce.'));
    if (t.unlock) now.push(card('odemceni'));
    if (t.prio) now.push(card('prednost'));
    const empty = Math.max(0, Upgrades.MAX_PERM - m.ups.length);
    $('upsBody').innerHTML = `<div class="row" style="justify-content:space-between;align-items:center"><b style="font-size:18px">🧰 Moje vylepšení</b><b style="color:var(--acc);font-size:18px">⚡ ${m.energy}/${Upgrades.MAX_ENERGY}</b></div>
      <h3>Trvalá (${m.ups.length}/${Upgrades.MAX_PERM})</h3>
      ${m.ups.map((id) => card(id)).join('')}${'<div class="upg empty"><span class="ic">＋</span><div>Volné místo – kup v obchodě</div><span></span></div>'.repeat(empty)}
      ${now.length ? `<h3>Jen v tomto kole</h3>${now.join('')}` : ''}
      ${m.secret ? `<h3>Tajný úkol</h3>${secretHtml(m.secret)}` : ''}
      <h3>Jak získat energii</h3>
      <div class="hint" style="text-align:left">⚡ Průjezd nabitou zásuvkou +${m.ups.includes('baterie') ? 2 : 1} · konec kola na zásuvce +1 a oprava 1 · ${m.mode === 'coop' ? 'doručený sud' : 'zastávka'} +1 (odstávka energii nedává)${m.ups.includes('dynamo') ? ' · kolo bez poškození +1' : ''}</div>
      <div class="row"><button id="upsRules" class="grow">📖 Pravidla</button>${AppShell.html(true)}<button id="upsClose" class="grow">Zavřít</button></div>`;
    $('upsSheet').classList.remove('hidden');
    $('upsClose').onclick = () => $('upsSheet').classList.add('hidden');
    $('upsRules').onclick = () => { $('upsSheet').classList.add('hidden'); Napoveda.open(); };
  }
  $('cUps').onclick = showUps;
  // legenda hlavičky (ťuknutím na štítek)
  $('cInfo').onclick = () => {
    if (!deal) return;
    toast(deal.mode === 'coop' ? '🍺 = vezeš sud · obsloužené stoly / cíl · 🔧 = poškození (10 = rozpad)'
      : `→ = další zastávka (🏁 = cíl) · 🔧 = poškození (10 = rozpad) · ${deal.limit ? '⏰ = kolo / poslední kolo' : 'kolo = číslo kola'} · ⚡ = energie · 🧰 = trvalá vylepšení (ťukni na ně)`);
  };
  // řádek s událostí kola a tajným úkolem
  // short = při programování jen jeden řádek (ťuknutím se rozbalí), ať karty a Odeslat zůstanou na obrazovce
  const eventHtml = (id, short) => { const e = EVENTS[id]; return e ? `<div class="evt${short ? ' short' : ''}" ${short ? 'onclick="this.classList.toggle(\'short\')"' : ''}><b>${e.icon} ${esc(e.name)}</b> – ${esc(e.text)}</div>` : ''; };
  const secretHtml = (s) => (s ? `<div class="secret">🤫 <b>Tajný úkol${s.done ? ' splněn ✓' : ''}:</b> ${esc(s.text)}${s.need > 1 && !s.done ? ` (${s.got}/${s.need})` : ''}${s.done ? '' : ` · +${Secrets.REWARD} ⚡`}</div>` : '');
  // plán podle tabletu: zastávky, zásuvky, dočasné louže a pásy, událost
  function buildMap(m) {
    map = loadMap(m.mapId, m.stops);
    (m.sockets || []).forEach((v, i) => map.sockets[i] && (map.sockets[i].charged = v));
    Mods.apply(map, m.mods); map.event = m.event || null;
  }
  $('upsSheet').onclick = (e) => { if (e.target.id === 'upsSheet') $('upsSheet').classList.add('hidden'); };

  // moje trofeje pod výsledkem hry
  function myTrophies(list) {
    if (!list || !list.length) return;
    const el = $('cBody').querySelector('.screen'); if (!el) return;
    el.insertAdjacentHTML('beforeend', `<div class="sub">Tvoje trofeje:</div>${list.map((t) => `<div class="trophy"><span class="ic">${t.icon}</span><div><b>${esc(t.name)}</b><div class="sub">${esc(t.text)}</div></div></div>`).join('')}`);
  }

  function status(text, again, other) {
    deal = null; shop = null; mine = null; $('cTimer').textContent = ''; pausedNow = false; $('cPause').classList.add('hidden'); $('cUps').classList.add('hidden'); $('upsSheet').classList.add('hidden');
    $('cBody').innerHTML = `<div class="screen center" style="position:static;flex:1"><div class="sub" style="font-size:20px">${esc(text)}</div>${again ? '<button class="pri" id="cRetry">Připojit znovu</button>' : ''}${other ? '<button id="cOther">Zadat jiný kód</button>' : ''}</div>`;
    if (again) $('cRetry').onclick = () => { taken = false; status('Hledám hru ' + code + '…'); retry(); };
    if (other) $('cOther').onclick = () => { location.href = location.pathname; };
  }

  // trvalé id telefonu: robota po výpadku převezme jen tentýž telefon
  function device() {
    let d = localStorage.getItem('pivovar-dev');
    if (!d) { d = Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem('pivovar-dev', d); }
    return d;
  }
  function onData(m) {
    if (!m || typeof m !== 'object') return;
    lastHost = Date.now();
    if (m.t === 'ping') { send({ t: 'pong' }); return; }
    if (m.t === 'busy') { taken = true; status(`Robot ${m.name} se před chvílí odpojil z jiného telefonu. Jestli je tvůj, zkus to znovu za ${m.s} s, nebo se připoj s jiným jménem.`, true, true); return; }
    if (m.t === 'full') status('Hra je plná (6 robotů).');
    if (m.t === 'hello' && m.ver && m.ver !== window.VER) {   // tablet má jinou verzi: jednou obnovit stránku (bez mezipaměti) a připojit se znovu
      if (sessionStorage.getItem('pivovar-reload') !== m.ver) {
        sessionStorage.setItem('pivovar-reload', m.ver); sessionStorage.setItem('pivovar-autojoin', '1'); taken = true;
        status('Načítám novou verzi hry…'); location.replace(`${location.pathname}?j=${code}&r=${Date.now()}`); return;
      }
      toast('Tablet a mobil mají jinou verzi hry. Obnov stránku na tabletu.');
    }
    if (m.t === 'hello') { name = m.name; color = m.color; gar.running = !!m.running; top(); if (!m.racing) garage(m.running ? 'Závod právě běží, přidáš se do dalšího. Zatím si vyšňoř robota.' : 'Jsi v garáži. Než tablet spustí hru, vyšňoř si robota.'); else if (!deal && !shop) status(m.phase === 'exec' || m.phase === 'reveal' ? 'Připojeno. Kolo právě jede – sleduj tablet, karty dostaneš v dalším kole.' : 'Připojeno. Hra pokračuje, jakmile budou všichni zpět.'); }
    if (m.t === 'taken') { taken = true; status('Robota převzalo jiné zařízení se stejným jménem.', true, true); }
    if (m.t === 'garage') { gar = { ready: !!m.ready, running: !!m.running, taken: m.taken || [] }; color = m.color; top(); if ($('gar')) garage(garText); return; }
    if (m.t === 'lobby') { gar.ready = false; gar.running = false; top(); garage('Hra skončila. Čekáme na další – můžeš robota přestrojit.'); }
    if (m.t === 'deal') { shop = null; if (!deal || deal.round !== m.round) autoNote = 0; onDeal(m); }
    if (m.t === 'shop') onShop(m);
    if (m.t === 'shopErr') { shopErr = m.msg; renderShop(); }
    if (m.t === 'mods' && deal) { deal.mods = m.mods; deal.event = m.event; buildMap(deal); if ($('mini')) drawMini(); }
    if (m.t === 'others' && deal) { deal.others = m.others || []; if ($('mini')) drawMini(); }
    if (m.t === 'timer') timerEnd = Date.now() + m.ms;
    if (m.t === 'note') { notes.push(m.text); toast(m.text); navigator.vibrate && navigator.vibrate([40, 40, 40]); if (shop) renderShop(); return; }
    if (m.t === 'hit') { toast(m.text); navigator.vibrate && navigator.vibrate(m.me ? [40, 40, 40] : 30); return; }   // zásah při jízdě
    if (m.t === 'pause') { pausedNow = !!m.on; $('cPause').classList.toggle('hidden', !pausedNow); if (pausedNow) $('upsSheet').classList.add('hidden'); }
    if (m.t === 'auto') { autoNote = m.n || 0; navigator.vibrate && navigator.vibrate(300); }
    if (m.t === 'exec') { execProg = m.prog; reg = -1; timerEnd = 0; people = m.people || []; reactOn = !!m.reactions; revealMsg = null; whyMsg = ''; renderExec(); }
    if (m.t === 'why') { whyMsg = m.text; renderExec(); navigator.vibrate && navigator.vibrate(30); }
    if (m.t === 'reveal') { revealMsg = m; renderExec(); }
    if (m.t === 'reg') { reg = m.n; renderExec(); }
    if (m.t === 'me' && deal) { Object.assign(deal.me, { next: m.next, dmg: m.dmg, loaded: m.loaded }); if (mine) mine.energy = m.en; top(head()); }   // hlavička jede s robotem
    if (m.t === 'over' && m.ended) { status(`⏹ Hra ukončena. ${m.text}`); myTrophies(m.trophies); return; }
    if (m.t === 'over' && m.coop) { status(m.win ? `🍺 Směna zvládnutá! Obslouženo ${m.delivered}/${m.target}.` : `${m.why} Obslouženo ${m.delivered}/${m.target}.`); myTrophies(m.trophies); navigator.vibrate && navigator.vibrate(m.win ? [100, 60, 100, 60, 400] : 300); return; }
    if (m.t === 'over') { status(`${m.closing ? '⏰ Zavíračka! ' : ''}${m.me ? (m.tie ? '🏆 Remíza – vyhráváš spolu s dalšími!' : '🏆 Vítězství!') : `Vítěz: ${m.winner}. Příště to vyjde!`}`); myTrophies(m.trophies); navigator.vibrate && navigator.vibrate(m.me ? [100, 60, 100, 60, 400] : 300); }
  }

  // garáž: barva, doplněk, obličej a hláška; Připraven zamkne barvu ostatním a povolí start na tabletu
  function garage(text) {
    const typing = document.activeElement && document.activeElement.id === 'gOwn';   // přerender během psaní nesmí vzít fokus
    deal = null; shop = null; mine = null; garText = text; $('cTimer').textContent = ''; $('cUps').classList.add('hidden'); $('upsSheet').classList.add('hidden');
    const rd = gar.ready ? 'disabled' : '', lockOf = (c) => gar.taken.find((t) => t.color === c), mineLock = lockOf(color);
    const own = look.quip === LOOK.quips.length;
    const row = (k, label, list) => `<div class="pick"><button data-k="${k}" data-d="-1" ${rd}>◀</button><div><small>${label}</small><b>${esc(list[look[k]])}</b></div><button data-k="${k}" data-d="1" ${rd}>▶</button></div>`;
    const colors = COLORS.map((c) => { const l = lockOf(c); return `<button data-c="${c}" class="${c === color ? 'sel' : ''}" style="background:${c}" ${l || gar.ready ? 'disabled' : ''} aria-label="${l ? 'Barvu má ' + esc(l.name) : 'Barva'}">${l ? '🔒' : c === color ? '✓' : ''}</button>`; }).join('');
    const ready = gar.running
      ? '<div class="hint">Připraven ťukneš, až závod skončí.</div>'
      : `<div class="row sendRow"><button class="pri grow" id="gReady" ${!gar.ready && mineLock ? 'disabled' : ''}>${gar.ready ? '✓ Připraven – ťukni pro úpravu' : mineLock ? `Barvu už má ${esc(mineLock.name)} – vyber jinou` : 'Připraven'}</button></div>
        <div class="hint">${gar.ready ? 'Čekáme na ostatní a na start z tabletu.' : 'Až budeš mít robota hotového, ťukni na Připraven. Barva se tím zamkne ostatním.'}</div>`;
    $('cBody').innerHTML = `<div class="garage"><div class="sub" style="text-align:center">${esc(text)}</div><canvas id="gar" width="360" height="360"></canvas>
      <div class="pick colorPick"><small>Barva</small><div class="colors">${colors}</div></div>
      ${row('hat', 'Na hlavě', LOOK.hats)}${row('face', 'Obličej', LOOK.faces)}${row('quip', 'Hláška', [...LOOK.quips, '✏️ Vlastní hláška'])}
      ${own ? `<div class="ownQuip"><input id="gOwn" maxlength="${OWN_MAX}" placeholder="Napiš svou hlášku" value="${esc(look.own || '')}" ${rd}><small id="gOwnN">${[...(look.own || '')].length}/${OWN_MAX}</small></div>` : ''}
      <div class="hint">Hlášku ukáže tablet, když tvůj robot dojede na zastávku, doručí sud nebo spadne. 🔒 = barvu už si zamkl jiný robot.</div>
      <button id="gRules">📖 Pravidla</button><div class="row">${AppShell.html()}</div>${ready}</div>`;
    $('gRules').onclick = Napoveda.open;
    if ($('gReady')) $('gReady').onclick = () => { gar.ready = !gar.ready; send({ t: 'ready', on: gar.ready }); garage(text); };   // tablet případně opraví
    $('cBody').querySelectorAll('.colors button').forEach((b) => (b.onclick = () => {
      if (gar.ready || lockOf(b.dataset.c)) return;
      color = b.dataset.c; localStorage.setItem('pivovar-color', color);
      send({ t: 'color', color }); top(); garage(text);
    }));
    const lists = { hat: LOOK.hats, face: LOOK.faces, quip: [...LOOK.quips, ''] };
    $('cBody').querySelectorAll('.pick button[data-k]').forEach((b) => (b.onclick = () => {
      if (gar.ready) return;
      const k = b.dataset.k, n = lists[k].length;
      look[k] = (look[k] + +b.dataset.d + n) % n;
      localStorage.setItem('pivovar-look', JSON.stringify(look));
      send({ t: 'look', look });
      garage(text);
    }));
    const paint = () => {
      const ctx = $('gar').getContext('2d');
      ctx.clearRect(0, 0, 360, 360);
      drawRobot(ctx, 180, 222, 0, 280, color || '#8a93a8', '', 1, look, true);
      const q = quipText(look);
      if (q) drawBubble(ctx, 180, 62, 62, q);
    };
    paint();
    if ($('gOwn')) {   // vlastní hláška: překreslí jen obrázek (pole neztratí fokus), tabletu pošle po chvilce
      let tm = 0;
      const save = () => { clearTimeout(tm); look.own = cleanOwn($('gOwn').value).trim(); localStorage.setItem('pivovar-look', JSON.stringify(look)); send({ t: 'look', look }); };
      $('gOwn').oninput = () => { look.own = cleanOwn($('gOwn').value); if ($('gOwn').value !== look.own) $('gOwn').value = look.own; $('gOwnN').textContent = `${[...look.own].length}/${OWN_MAX}`; paint(); clearTimeout(tm); tm = setTimeout(save, 600); };
      $('gOwn').onchange = save;
      $('gOwn').onkeydown = (e) => { if (e.key === 'Enter') $('gOwn').blur(); };
      if (typing && !gar.ready) { const i = $('gOwn'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
    }
  }

  // 1000+ = červená karta; v zamčeném kroku už s pohybem, který padl
  const cardById = (id) => DECK[id] || (deal && Object.values(deal.locked || {}).find((c) => c && c.id === id)) || (id >= 1000 ? { id, k: 'X', p: 0 } : undefined);
  // vzhled karty po vylepšeních: Turbo, Hydraulika mění pohyb, Rychlé relé a Přednost prioritu (žlutě)
  function cardView(c) {
    const ups = (mine && mine.ups) || [], t = (mine && mine.tmp) || {}, T = CARD_TYPES[c.k];
    const v = { icon: T.icon, name: T.name, mod: false, p: c.k === 'X' || c.from === 'X' ? 0 : c.p + (ups.includes('rele') ? 100 : 0) + (t.prio ? 300 : 0) };   // červená jede vždy poslední
    if (c.k === 'F2' && ups.includes('turbo')) Object.assign(v, { icon: '⤊', name: 'Vpřed 3', mod: true });
    if (c.k === 'B' && ups.includes('hydraulika')) Object.assign(v, { icon: '⇊', name: 'Couvni 2', mod: true });
    if (c.from === 'X') v.name = '🎲 ' + v.name;   // pohyb, který padl z červené karty
    return v;
  }
  const cardHtml = (c, cls = '', attr = '') => {
    if (!c) return `<div class="card empty ${cls}" ${attr}>${attr.includes('data-s') ? attr.match(/data-s="(\d)"/)[1] * 1 + 1 : ''}</div>`;
    const v = cardView(c);
    return `<div class="card ${cls} ${v.mod ? 'mod' : ''} ${c.k === 'X' || c.from === 'X' ? 'junk' : ''}" ${attr}><span class="p ${v.p !== c.p ? 'mod' : ''}">${v.p}</span><b>${v.icon}</b><span class="nm">${v.name}</span></div>`;
  };

  function onDeal(m) {
    const fresh = !deal || deal.round !== m.round;
    if (fresh) { ghostSel = null; ghostSent = false; }
    deal = m; buildMap(m); sent = m.submitted; execProg = null; reg = -1; revealMsg = null;
    mine = { energy: m.me.energy, ups: m.me.ups || [], tmp: m.me.tmp || {}, mode: m.mode, secret: m.secret };
    if (view.mapId !== m.mapId) view = map.w > 13 ? { z: Math.min(MAX_ZOOM, map.w / 12), cx: m.me.x + 0.5, cy: m.me.y + 0.5, mapId: m.mapId } : { z: 1, cx: map.w / 2, cy: map.h / 2, mapId: m.mapId };
    else if (fresh && view.z > 1) { view.cx = m.me.x + 0.5; view.cy = m.me.y + 0.5; }   // nové kolo: přiblížená mapa najede na vlastního robota
    timerEnd = m.timer > 0 ? Date.now() + m.timer : 0;
    color = m.me.color;
    slots = [0, 1, 2, 3, 4].map((s) => m.locked[s] || null);
    if (m.prog) slots = slots.map((c, s) => c || m.hand.find((h) => h.id === m.prog[s]) || null);   // odeslaný program (po obnovení tabletu nebo mobilu)
    if (m.draft && !m.submitted) {   // po obnovení mobilu vrátit rozložené karty
      const left = m.hand.slice();
      m.draft.forEach((id, s) => { if (slots[s] || id == null) return; const i = left.findIndex((c) => c.id === id); if (i >= 0) slots[s] = left.splice(i, 1)[0]; });
    }
    top(head());
    renderProgram();
    if (m.secret && !m.secret.done && m.secret.text !== lastSecret) toast(`🤫 Nový tajný úkol: ${m.secret.text} (+${Secrets.REWARD} ⚡)`);   // jinak se snadno přehlédne pod ohybem
    if (m.secret) lastSecret = m.secret.text;
    requestAnimationFrame(() => { if ($('mini')) drawMini(); });   // po rozvržení stránky ještě jednou (jinak mapa na chvíli přeteče)
    navigator.vibrate && navigator.vibrate(60);
  }

  // hlavička: další zastávka (Směna: sud a obsloužené stoly), poškození, kolo
  function head() {
    const m = deal;
    return m.mode === 'coop'
      ? `${m.me.loaded ? '🍺' : '○'} ${m.shift.delivered}/${m.shift.target} · 🔧${m.me.dmg}`
      : `→${m.me.next > map.last ? '🏁' : m.me.next} 🔧${m.me.dmg} ${m.limit ? `⏰${m.round}/${m.limit}` : `kolo ${m.round}`}`;
  }

  function renderProgram() {
    const usedIds = new Set(slots.filter(Boolean).map((c) => c.id));
    const full = slots.every(Boolean);
    const ghost = deal.ghost && !ghostSent;
    // panel skřítka zůstane i po rozlití (jen ztichne) – karty pod ním neposkočí
    // skřítek hned pod mapou (na ni se ťuká) – jeden řádek s tlačítkem, aby ruka a Odeslat zůstaly na obrazovce
    const gh = deal.ghost && (!sent || !ghostSent) ? `<div class="ghostBox"><div>👻 <b>Skřítek:</b> ${ghostSent ? 'louže rozlitá ✓' : ghostSel ? 'pole vybráno – potvrď.' : 'ťukni na mapě na volné pole.'}</div><button id="bGhost" class="pri" ${ghostSel && !ghostSent ? '' : 'disabled'}>${ghostSent ? 'Rozlito ✓' : 'Rozlít pivo sem'}</button></div>` : '';
    $('cBody').innerHTML = `${eventHtml(deal.event, true)}<div class="miniWrap"><canvas id="mini" class="${!sent && (deal.me.reboot || deal.ghost) ? 'sm' : ''}"></canvas></div>${gh}
      ${!sent && deal.me.reboot ? `<div class="evt faceBox">🔄 <b>Restart po pádu</b> – nic není zamčené. Natoč robota:
        <div class="opts faceOpts">${[0, 1, 2, 3].map((d) => `<button data-face="${d}" class="${deal.me.dir === d ? 'sel' : ''}">${['↑', '→', '↓', '←'][d]}${d === deal.me.faceDef ? ` <small>${deal.mode === 'coop' ? 'doprostřed' : 'k zastávce'}</small>` : ''}</button>`).join('')}</div></div>` : ''}
      <div class="hint">${sent === 'down' ? 'Odstávka: robot toto kolo stojí a celý se opraví. Čekáme na ostatní…' : sent ? 'Program odeslán. Čekáme na ostatní…' : deal.mode === 'coop' ? 'Karty nikomu neukazuj – řekni nahlas, kudy pojedeš. Bouračka poškodí oba roboty.' : 'Ťukni na kartu, přidá se do dalšího kroku. Ťuknutím na krok ji vrátíš.'}</div>
      <div class="slots">${slots.map((c, s) => cardHtml(c, deal.locked[s] ? 'lock' : '', `data-s="${s}"`)).join('')}</div>
      ${sent ? '' : `<div class="hand${deal.hand.length > 10 ? ' wide' : ''}">${deal.hand.map((c) => cardHtml(c, usedIds.has(c.id) ? 'used' : '', `data-c="${c.id}"`)).join('')}</div>
      <div class="row sendRow"><button class="grow" id="bDown">Odstávka</button>${deal.me.newHand ? '<button id="bNewHand" class="nh">♻️ Nová ruka</button>' : ''}<button class="pri grow" id="bSend" ${full ? '' : 'disabled'}>Odeslat program</button></div>
      ${deal.hand.some((c) => c.k === 'X') ? `<div class="evt">🎲 <b>Červené karty: ${deal.hand.filter((c) => c.k === 'X').length}</b> (za pád). Náhodný pohyb jede v kroku jako poslední (priorita 0), náhled za ním cestu nezná. Karta položená do programu zmizí, odstávka zahodí všechny.</div>` : ''}
      ${!deal.me.reboot && deal.me.dmg >= 7 ? `<div class="evt">🔧 <b>Poškození ${deal.me.dmg}/10.</b> Odstávka tě celou opraví${deal.hand.some((c) => c.k === 'X') ? ' a zahodí červené karty' : ''} – jinak hrozí rozpad a zamčené kroky.</div>` : ''}
      ${secretHtml(deal.secret)}
      ${deal.hand.some((c) => { const v = cardView(c); return v.mod || v.p !== c.p && c.k !== 'X'; }) ? '<div class="hint">Žlutě = karta změněná tvým vylepšením (Turbo, Hydraulika, Rychlé relé, Přednost).</div>' : ''}
      <div class="hint">Náhled cesty počítá s pásy, točnami a tvými vylepšeními. Ostatní roboti a sudy se pohnou jinak – jen je označí ! (stojí ti v cestě). ✋ = krok do zdi, 🎯 = můžeš zasáhnout. Pára (${deal.event === 'pretlak' ? 'Přetlak: pára vyrazí po každém kroku' : 'pára vyrazí po 2. a 4. kroku'}).</div>
      <div class="hint">Odstávka: robot celé kolo stojí a opraví se úplně (energii nedává). Karty v 🔒 zamčených krocích zůstávají z minula.</div>`}
      ${sent ? secretHtml(deal.secret) : ''}`;
    syncReset();
    if ($('bGhost')) $('bGhost').onclick = () => { if (!ghostSel) return; send({ t: 'ghost', x: ghostSel[0], y: ghostSel[1] }); ghostSent = true; ghostSel = null; renderProgram(); };
    // volba směru po návratu z pádu (výchozí: k další zastávce); náhled cesty se hned přepočítá
    $('cBody').querySelectorAll('[data-face]').forEach((b) => (b.onclick = () => { deal.me.dir = +b.dataset.face; send({ t: 'face', dir: deal.me.dir }); renderProgram(); }));
    if (!sent) {
      $('cBody').querySelectorAll('[data-c]').forEach((el) => (el.onclick = () => {
        const c = cardById(+el.dataset.c);
        if (usedIds.has(c.id)) return;
        const s = slots.findIndex((x) => !x); if (s < 0) return;
        slots[s] = c; renderProgram(); sendDraft();
      }));
      $('cBody').querySelectorAll('[data-s]').forEach((el) => (el.onclick = () => {
        const s = +el.dataset.s; if (deal.locked[s]) return;
        slots[s] = null; renderProgram(); sendDraft();
      }));
      let nhAsk = 0;   // Nová ruka je jednorázová: potvrdit druhým ťuknutím
      if ($('bNewHand')) $('bNewHand').onclick = () => {
        if (Date.now() - nhAsk > 4000) { nhAsk = Date.now(); $('bNewHand').textContent = '♻️ Opravdu? Ťukni znovu'; return; }
        send({ t: 'newhand' }); slots = slots.map((c, i) => (deal.locked[i] ? c : null));
      };
      $('bSend').onclick = () => { send({ t: 'program', slots: slots.map((c) => c.id) }); sent = true; renderProgram(); };
      $('bDown').onclick = () => {
        const b = $('bDown');
        if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Opravdu? Ťukni znovu'; b.style.borderColor = 'var(--bad)'; if (!deal.me.dmg && !deal.hand.some((c) => c.k === 'X')) toast('Nemáš co opravit – odstávkou jen vynecháš kolo.'); return; }
        send({ t: 'down' }); sent = 'down'; slots = [null, null, null, null, null]; renderProgram();
      };
    }
    bindMini();
    fitView();
    syncReset();
    drawMini();
  }

  // přiblížená mapa: výřez vždy ukáže robota i celou známou cestu náhledu (posune se, případně oddálí)
  function fitView() {
    const c = $('mini');
    if (!c || !c.clientWidth || !deal || sent || view.z <= 1.01) return;
    const me = deal.me, path = Rules.preview(map, { ...me, rx: me.x, ry: me.y }, slots), pts = [[me.x, me.y]];
    for (let i = 0; i < path.length; i++) {
      const p = path[i]; if (!slots[i] || p.unknown) break;
      pts.push(...(p.cells || []), [p.x, p.y]); if (p.dead) break;
    }
    const cl = (v, n) => Math.max(0, Math.min(n - 1, v)), xs = pts.map((q) => cl(q[0], map.w)), ys = pts.map((q) => cl(q[1], map.h));
    const M = 0.5, x0 = Math.min(...xs) - M, x1 = Math.max(...xs) + 1 + M, y0 = Math.min(...ys) - M, y1 = Math.max(...ys) + 1 + M;
    let g = geom(c);
    const need = Math.max((x1 - x0) / (g.w / g.cs), (y1 - y0) / (g.H / g.cs));
    if (need > 1) { view.z = Math.max(1, view.z / need); g = geom(c); }
    const vw = g.w / g.cs, vh = g.H / g.cs;
    if (x0 < view.cx - vw / 2) view.cx = x0 + vw / 2; else if (x1 > view.cx + vw / 2) view.cx = x1 - vw / 2;
    if (y0 < view.cy - vh / 2) view.cy = y0 + vh / 2; else if (y1 > view.cy + vh / 2) view.cy = y1 - vh / 2;
  }

  // ---------- mini mapa: přiblížení dvěma prsty, posun jedním, dvojité ťuknutí přiblíží/oddálí ----------
  function geom(c) {
    const dpr = Math.min(2, devicePixelRatio || 1), w = c.clientWidth * dpr, h = c.clientHeight * dpr;
    // nahoře pruh pro tlačítko Celý plán / Přiblížit (velký plán vždy, malý jen při přiblížení) – tlačítko nikdy nezakryje pole
    const T = map.w > 13 || view.z > 1.01 ? 40 * dpr : 0, H = h - T;
    const cs = Math.min(w / map.w, H / map.h) * view.z;
    // střed nesmí plán odjet z obrazovky
    const clamp = (v, size, px) => (size * cs <= px ? size / 2 : Math.max(px / 2 / cs, Math.min(size - px / 2 / cs, v)));
    view.cx = clamp(view.cx, map.w, w); view.cy = clamp(view.cy, map.h, H);
    return { dpr, w, h, T, H, cs, ox: w / 2 - view.cx * cs, oy: T + H / 2 - view.cy * cs };
  }

  function bindMini() {
    const c = $('mini'), pts = new Map();
    let last = null, lastTap = 0, moved = false;
    const local = (e) => { const r = c.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1); return [(e.clientX - r.left) * dpr, (e.clientY - r.top) * dpr]; };
    const zoomAt = (px, py, f) => {
      const g = geom(c), mx = (px - g.ox) / g.cs, my = (py - g.oy) / g.cs; // políčko pod prsty
      const z = Math.max(1, Math.min(MAX_ZOOM, view.z * f)), cs = g.cs / view.z * z;
      view.z = z; view.cx = mx - (px - g.w / 2) / cs; view.cy = my - (py - g.T - g.H / 2) / cs;
    };
    const state = () => { const a = [...pts.values()]; return a.length >= 2 ? { mx: (a[0][0] + a[1][0]) / 2, my: (a[0][1] + a[1][1]) / 2, d: Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]) } : { mx: a[0][0], my: a[0][1], d: 0 }; };
    c.onpointerdown = (e) => { try { c.setPointerCapture(e.pointerId); } catch (err) { /* simulovaný dotyk */ } pts.set(e.pointerId, local(e)); last = state(); moved = false; };
    c.onpointermove = (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, local(e)); const s = state();
      if (last && pts.size >= 2 && last.d) zoomAt(s.mx, s.my, s.d / last.d);
      if (last) { const cs = geom(c).cs; view.cx -= (s.mx - last.mx) / cs; view.cy -= (s.my - last.my) / cs; if (Math.hypot(s.mx - last.mx, s.my - last.my) > 3) moved = true; }
      last = s; drawMini();
    };
    const up = (e) => {
      if (!pts.has(e.pointerId)) return;
      const p = pts.get(e.pointerId); pts.delete(e.pointerId);
      if (!pts.size && !moved) {
        const now = Date.now();
        if (now - lastTap < 300) { zoomAt(p[0], p[1], view.z > 1.5 ? 1 / view.z : 2.5); lastTap = 0; drawMini(); syncReset(); }
        else { lastTap = now; ghostTap(p); }
      }
      last = pts.size ? state() : null;
      if (!pts.size) syncReset();
    };
    c.onpointerup = up; c.onpointercancel = up;
    c.onwheel = (e) => { e.preventDefault(); const [x, y] = local(e); zoomAt(x, y, e.deltaY < 0 ? 1.2 : 1 / 1.2); drawMini(); syncReset(); };
  }
  // tlačítko „Celý plán“ jen při přiblížení
  // skřítek: ťuknutí na mini mapu vybere volné pole pro louži
  function ghostTap(p) {
    if (!deal || !deal.ghost || ghostSent) return;
    const g = geom($('mini')), x = Math.floor((p[0] - g.ox) / g.cs), y = Math.floor((p[1] - g.oy) / g.cs);
    const busy = [[deal.me.x, deal.me.y], ...deal.others.map((o) => [o.x, o.y]), ...deal.kegs, ...map.sockets.map((k) => [k.x, k.y]), ...map.starts];
    if (Rules.tile({ map }, x, y) !== '.' || busy.some(([bx, by]) => bx === x && by === y)) return;
    ghostSel = [x, y]; drawMini();
    if ($('bGhost')) { $('bGhost').disabled = false; $('bGhost').previousElementSibling.innerHTML = '👻 <b>Skřítek:</b> pole vybráno – potvrď.'; }
  }

  // rozpracovaný program: když vyprší čas, tablet ho doplní a nezahodí
  const sendDraft = () => send({ t: 'draft', slots: slots.map((c) => (c ? c.id : null)) });

  function syncReset() {
    const wrap = $('mini') && $('mini').parentElement; if (!wrap) return;
    // přepínač: přiblížená mapa → „Celý plán“, celý velký plán → „🔍 Přiblížit“ (zpět na vlastního robota)
    let b = $('miniReset');
    const big = map && map.w > 13, me = deal && deal.me;
    if (!b && (view.z > 1.01 || big)) { b = document.createElement('button'); b.id = 'miniReset'; wrap.appendChild(b); }
    if (!b) return;
    if (view.z <= 1.01 && !big) { b.remove(); return; }
    b.textContent = view.z > 1.01 ? 'Celý plán' : '🔍 Přiblížit';
    b.onclick = () => {
      if (view.z > 1.01) view.z = 1;
      else if (me) { view.z = Math.min(MAX_ZOOM, map.w / 12); view.cx = me.x + 0.5; view.cy = me.y + 0.5; }
      drawMini(); syncReset();
    };
  }


  // ---------- obchod s vylepšeními ----------
  function onShop(m) {
    const fresh = !shop || shop.round !== m.round;
    shop = m; deal = null; shopEnd = Date.now() + (m.myTurn ? m.left : m.count);
    if (fresh || !m.myTurn || !m.offer.some((o) => o.k === (sel && sel.k))) sel = null;
    if (fresh) shopErr = '';
    if (m.round !== notesRound) notes = [];   // poznámky platí jen pro toto kolo
    notesRound = m.round;
    color = m.me.color;
    mine = { energy: m.me.energy, ups: m.me.ups || [], tmp: m.me.tmp || {}, mode: m.mode, secret: m.secret };
    top(`🔧 ${m.me.dmg}`);
    if (m.myTurn && fresh === false && navigator.vibrate) navigator.vibrate(80);
    renderShop();
  }

  function renderShop() {
    if (!shop) return;
    const m = shop, me = m.me, full = me.ups.length >= Upgrades.MAX_PERM;
    const who = m.order.find((o) => o.id === m.buyer);
    const head = m.count ? `Programování začne za chvilku…` : m.myTurn ? '<b>Jsi na řadě!</b> Vyber vylepšení, nebo nic.' : `Vybírá <b style="color:${who ? who.color : '#fff'}">${esc(who ? who.name : '')}</b>…`;
    const card = (o) => {
      const u = UPGRADES[o.id], dis = !!o.why;   // nedostupné zašedne i tomu, kdo čeká na řadu
      return `<div class="upg ${dis ? 'dis' : ''} ${sel && sel.k === o.k ? 'sel' : ''}" data-k="${o.k}">
        <span class="ic">${u.icon}</span><div><b>${esc(u.name)}</b> <span class="tag">${u.perm ? 'trvalé' : 'okamžité'}</span><div class="tx">${esc(Upgrades.text(o.id, m.mode))}</div>${dis ? `<div class="why">${esc(o.why)}</div>` : ''}</div><b class="cost">${o.cost !== u.cost ? `<s style="opacity:.5">${u.cost}</s> ` : ''}${o.cost}⚡</b></div>`;
    };
    let pick = '';
    if (m.myTurn && sel) {
      const o = m.offer.find((q) => q.k === sel.k), u = UPGRADES[o.id];
      if (o.opts) pick += `<div class="hint">Vyber:</div><div class="opts">${o.opts.map((q) => `<button data-a="${esc(String(q.v))}" class="${sel.arg === q.v ? 'sel' : ''}">${q.color ? `<span class="dot" style="background:${q.color}"></span>` : ''}${esc(q.label)}</button>`).join('')}</div>`;
      if (u.perm && full) pick += `<div class="hint">Máš 3 trvalá vylepšení – které odhodíš?</div><div class="opts">${me.ups.map((id) => `<button data-r="${id}" class="${sel.replace === id ? 'sel' : ''}">${UPGRADES[id].icon} ${esc(UPGRADES[id].name)}</button>`).join('')}</div>`;
      const ready = (!o.opts || sel.arg !== undefined) && (!u.perm || !full || sel.replace);
      const need = o.opts && sel.arg === undefined ? 'nejdřív vyber výše' : u.perm && full && !sel.replace ? 'nejdřív vyber, co odhodíš' : '';
      pick += `<button class="pri" id="bBuy" ${ready ? '' : 'disabled'}>${ready ? `Koupit: ${esc(u.name)}${o.opts && sel.arg !== undefined ? ` → ${esc((o.opts.find((q) => q.v == sel.arg) || {}).name || (o.opts.find((q) => q.v == sel.arg) || {}).label || '')}` : ''} (${o.cost}⚡)` : `Koupit – ${need}`}</button>`;
      pick = `<div class="shopPick">${pick}</div>`;   // ne .pick – to je výběr vzhledu v garáži
    }
    $('cBody').innerHTML = `<div class="shop">
      ${eventHtml(m.event)}
      ${notes.map((t) => `<div class="evt">${esc(t)}</div>`).join('')}
      <div class="sub" style="text-align:center">${head}</div>
      ${me.skip ? '<div class="hint" style="text-align:center">Z nabídky teď nic nemůžeš koupit ani použít (málo ⚡ nebo nejde použít), tvůj nákup se přeskočil.</div>' : ''}
      <div class="hint">Tvoje vylepšení (${me.ups.length}/${Upgrades.MAX_PERM}): ${me.ups.length ? me.ups.map((id) => `${UPGRADES[id].icon} ${esc(UPGRADES[id].name)}`).join(' · ') : 'zatím žádné'}</div>
      ${m.offer.length ? m.offer.map((o) => card(o) + (sel && sel.k === o.k ? pick : '')).join('') : '<div class="hint">Nabídka je vyprodaná.</div>'}
      ${shopErr ? `<div class="why" style="text-align:center">${esc(shopErr)}</div>` : ''}
      <div class="hint">Pořadí: ${m.order.map((o) => `<span style="color:${o.color};opacity:${o.done ? 0.45 : 1}">${o.id === m.buyer && !m.count ? '▶ ' : ''}${esc(o.name)}${o.skip ? ' (nic)' : o.late ? ' (čas)' : o.done ? ' ✓' : ''}</span>`).join(' · ')}</div>
      <div class="row sendRow">${m.myTurn ? '<button id="bPass" class="grow">Nechci nic</button>' : ''}</div>
    </div>`;
    if (!m.myTurn) return;
    $('cBody').querySelectorAll('.upg').forEach((el) => (el.onclick = () => {
      if (el.classList.contains('dis')) return;
      const k = +el.dataset.k; sel = sel && sel.k === k ? null : { k }; shopErr = '';
      const o = sel && m.offer.find((q) => q.k === k);
      if (o && o.opts && o.opts.length === 1) sel.arg = o.opts[0].v;   // jediná možnost = rovnou vybraná (o ťuknutí míň)
      renderShop();
    }));
    $('cBody').querySelectorAll('[data-a]').forEach((b) => (b.onclick = () => {
      const o = m.offer.find((q) => q.k === sel.k), q = o.opts.find((x) => String(x.v) === b.dataset.a); sel.arg = q.v; renderShop();
    }));
    $('cBody').querySelectorAll('[data-r]').forEach((b) => (b.onclick = () => { sel.replace = b.dataset.r; renderShop(); }));
    if ($('bBuy')) $('bBuy').onclick = () => send({ t: 'buy', k: sel.k, arg: sel.arg, replace: sel.replace });
    $('bPass').onclick = () => send({ t: 'pass' });
  }

  function renderExec() {
    if (!deal) return;
    const prog = execProg ? execProg.map((id) => (id == null ? null : cardById(id))) : [];
    const main = revealMsg
      ? `<div class="sub" style="font-size:20px">🔍 Odhalení programů</div><div class="evt">${esc(revealMsg.text)}</div>
        <div class="reveal">${revealMsg.list.map((p) => revealRow(p.name, p.color, p.cards, p.top)).join('')}</div>`
      : `<div class="sub" style="font-size:22px">${prog.length ? 'Roboti jedou – sleduj tablet!' : 'Odstávka – robot stojí a opravuje se.'}</div>
        ${autoNote ? `<div class="evt">⏱ Čas vypršel: ${autoNote === 1 ? '1 krok doplněn' : autoNote < 5 ? `${autoNote} kroky doplněny` : `${autoNote} kroků doplněno`} náhodnou kartou.</div>` : ''}
        <div class="slots" style="width:100%">${prog.map((c, i) => cardHtml(c, i === reg ? 'now' : '')).join('')}</div>`;
    $('cBody').innerHTML = `<div class="screen center" style="position:static;flex:1">${notes.concat(whyMsg || []).map((t) => `<div class="evt" style="white-space:pre-line;text-align:left">${esc(t)}</div>`).join('')}${main}${reactHtml()}</div>`;
    bindReacts();
  }

  // reakce: komu (výchozí vlastní robot) a emoji; tablet je ukáže nad robotem
  const myPid = () => (people.find((p) => p.name === name) || {}).id;
  function reactHtml() {
    if (!reactOn || !people.length) return '';
    const to = reactTo || myPid(), cool = Date.now() - reactAt < REACT_GAP;
    return `<div class="reacts ${cool ? 'cool' : ''}" id="reacts"><div class="hint">Reakce nad robota:</div>
      <div class="rTo">${people.map((p) => `<button data-to="${p.id}" class="${p.id === to ? 'sel' : ''}"><span class="dot" style="background:${p.color}"></span>${p.name === name ? 'můj' : esc(p.name)}</button>`).join('')}</div>
      <div class="rEm">${REACTS.map((e, i) => `<button data-e="${i}">${e}</button>`).join('')}</div></div>`;
  }
  function bindReacts() {
    const box = $('reacts'); if (!box) return;
    box.querySelectorAll('[data-to]').forEach((b) => (b.onclick = () => { reactTo = b.dataset.to; renderExec(); }));
    box.querySelectorAll('[data-e]').forEach((b) => (b.onclick = () => {
      if (Date.now() - reactAt < REACT_GAP) return;
      reactAt = Date.now(); send({ t: 'react', e: +b.dataset.e, to: reactTo || myPid() });
      navigator.vibrate && navigator.vibrate(20);
      box.classList.add('cool'); setTimeout(() => { const x = $('reacts'); if (x) x.classList.remove('cool'); }, REACT_GAP);
    }));
  }

  function drawMini() {
    const c = $('mini'); if (!c) return;
    const { w, h, T, H, cs, ox, oy } = geom(c);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#2b1b11'; ctx.fillRect(0, 0, w, h);
    drawBoard(ctx, map, ox, oy, cs);
    if (deal.mode === 'coop') {
      for (const [x, y] of map.starts) drawBar(ctx, ox + (x + 0.5) * cs, oy + (y + 0.5) * cs, cs);
      for (const o of deal.orders) { const [x, y] = map.cps[o.table]; drawRing(ctx, ox + (x + 0.5) * cs, oy + (y + 0.5) * cs, cs, o.left <= 2 ? '#ff5a6b' : '#ffc04d', String(o.left)); }
    }
    for (const [x, y] of deal.kegs) drawKeg(ctx, ox + (x + 0.5) * cs, oy + (y + 0.5) * cs, cs);
    for (const o of deal.others) drawRobot(ctx, ox + (o.x + 0.5) * cs, oy + (o.y + 0.5) * cs, o.dir, cs, o.color, '', 0.8, o.look);
    const me = deal.me;
    // náhled cesty (bez ostatních robotů a sudů – ti ti ji můžou překazit)
    const path = Rules.preview(map, { ...me, rx: me.x, ry: me.y }, slots);
    let px = me.x, py = me.y;
    ctx.strokeStyle = '#ffffffcc'; ctx.lineWidth = cs * 0.08; ctx.setLineDash([cs * 0.15, cs * 0.1]);
    ctx.beginPath(); ctx.moveTo(ox + (px + 0.5) * cs, oy + (py + 0.5) * cs);
    for (const p of path) { if (p.unknown) break; for (const [tx, ty] of p.cells || []) ctx.lineTo(ox + (tx + 0.5) * cs, oy + (ty + 0.5) * cs); ctx.lineTo(ox + (p.x + 0.5) * cs, oy + (p.y + 0.5) * cs); }   // po polích, i po pásu
    ctx.stroke(); ctx.setLineDash([]);
    drawRobot(ctx, ox + (me.x + 0.5) * cs, oy + (me.y + 0.5) * cs, me.dir, cs * 1.15, me.color, '', 1, me.look);
    if (me.loaded) drawKeg(ctx, ox + (me.x + 0.8) * cs, oy + (me.y + 0.2) * cs, cs * 0.45);
    const end = path.filter((p, i) => slots[i]).pop();
    if (end) {
      if (end.unknown) { ctx.font = `${cs * 0.8}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('🎲', ox + (end.x + 0.5) * cs, oy + (end.y + 0.5) * cs); }
      else if (end.dead) {   // pád: ✕ na okraji plánu (pád ven z plánu by jinak skončil mimo obrázek)
        const ex = Math.max(-0.3, Math.min(map.w - 0.7, end.x)), ey = Math.max(-0.3, Math.min(map.h - 0.7, end.y));
        ctx.fillStyle = '#ff5a6b'; ctx.strokeStyle = '#2b1b11'; ctx.lineWidth = cs * 0.08; ctx.font = `bold ${cs * 0.9}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.strokeText('✕', ox + (ex + 0.5) * cs, oy + (ey + 0.5) * cs); ctx.fillText('✕', ox + (ex + 0.5) * cs, oy + (ey + 0.5) * cs);
      }
      else drawRobot(ctx, ox + (end.x + 0.5) * cs, oy + (end.y + 0.5) * cs, end.dir, cs, me.color, '', 0.45);
    }
    if (ghostSel && deal.ghost && !ghostSent) {
      const [gx, gy] = ghostSel;
      ctx.strokeStyle = '#ffc04d'; ctx.lineWidth = cs * 0.1; ctx.setLineDash([cs * 0.15, cs * 0.1]);
      ctx.strokeRect(ox + gx * cs + 2, oy + gy * cs + 2, cs - 4, cs - 4); ctx.setLineDash([]);
      ctx.font = `${cs * 0.6}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('👻', ox + (gx + 0.5) * cs, oy + (gy + 0.5) * cs);
    }
    const cp = deal.mode === 'coop' ? null : map.cps[me.next];
    if (cp) { ctx.strokeStyle = '#ffc04d'; ctx.lineWidth = cs * 0.1; ctx.beginPath(); ctx.arc(ox + (cp[0] + 0.5) * cs, oy + (cp[1] + 0.5) * cs, cs * 0.55, 0, 7); ctx.stroke(); }
    pathMarks(ctx, ox, oy, cs, me, path);   // značky až nad prstencem zastávky
    if (cp) {
      const tx = ox + (cp[0] + 0.5) * cs, ty = oy + (cp[1] + 0.5) * cs;
      // přiblížená mapa: zastávka mimo výřez → šipka na okraji ukazuje, kudy k ní
      const m = Math.min(Math.max(18, cs * 0.5), h * 0.09);   // odznak se šipkou: stejně malý i při velkém přiblížení
      if (tx < 0 || ty < T || tx > w || ty > h) {
        const cx = w / 2, cy = T + H / 2, dx = tx - cx, dy = ty - cy, k = Math.min((w / 2 - m) / Math.abs(dx || 1e-6), (H / 2 - m) / Math.abs(dy || 1e-6));
        const ax = cx + dx * k, ay = cy + dy * k, a = Math.atan2(dy, dx), r = m * 0.8;
        ctx.save(); ctx.translate(ax, ay);
        ctx.fillStyle = '#2b1b11e6'; ctx.strokeStyle = '#ffc04d'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#ffc04d'; ctx.font = `bold ${r}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(me.next), 0, r * 0.05);
        ctx.rotate(a); ctx.beginPath(); ctx.moveTo(r * 1.55, 0); ctx.lineTo(r * 1.05, -r * 0.45); ctx.lineTo(r * 1.05, r * 0.45); ctx.fill();
        ctx.restore();
      }
    }
  }

  // náhled: ⚠ = na cestě (i uprostřed Vpřed 2/3) teď stojí robot nebo sud, ✋ = krok do zdi (robot stojí), 🎯 = robot, kterého můžeš po kroku zasáhnout
  function pathMarks(ctx, ox, oy, cs, me, path) {
    const others = deal.others.filter((o) => !o.dead), kegs = deal.kegs || [], blocks = others.map((o) => [o.x, o.y]).concat(kegs);
    const warn = new Set(), wet = new Set(), bump = new Set(), DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0];
    path.forEach((p, i) => {
      if (!slots[i] || p.unknown) return;
      for (const [cx, cy] of (p.cells || []).concat([[p.x, p.y]])) for (const [bx, by] of blocks) if (bx === cx && by === cy) warn.add(bx + ',' + by);
      if (p.bump) bump.add(p.x + ',' + p.y);
      if (p.dead) return;
      if (deal.mode === 'coop' || deal.event === 'ucpane') return;   // Ucpané pistole: nikdo nestřílí
      for (const d of (me.ups || []).includes('zadni') ? [p.dir, (p.dir + 2) % 4] : [p.dir]) {
        let x = p.x, y = p.y;
        for (let k = 0; k < 3; k++) {
          x += DX[d]; y += DY[d];
          const t = Rules.tile({ map }, x, y); if (t === null || t === '#') break;
          const o = others.find((q) => q.x === x && q.y === y);
          if (o) { if (!o.down) wet.add(o.x + ',' + o.y); break; }   // robotovi v odstávce zásah neublíží
          if (kegs.some(([kx, ky]) => kx === x && ky === y)) break;
        }
      }
    });
    // značka = barevný odznak s obrysem, dost velký i na malé mapě
    const R = Math.max(9, cs * 0.3);
    const badge = (k, fx, fy, bg, txt, dark) => {
      const [x, y] = k.split(',').map(Number), px = ox + (x + fx) * cs, py = oy + (y + fy) * cs;
      ctx.fillStyle = bg; ctx.strokeStyle = '#2b1b11'; ctx.lineWidth = Math.max(2, R * 0.22);
      ctx.beginPath(); ctx.arc(px, py, R, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = dark ? '#2b1b11' : '#fff'; ctx.font = `bold ${R * 1.3}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(txt, px, py + R * 0.06);
    };
    for (const k of warn) badge(k, 0.8, 0.2, '#ffc04d', '!', true);
    for (const k of wet) badge(k, 0.2, 0.2, '#ff5a6b', '🎯');
    for (const k of bump) badge(k, 0.5, 0.82, '#fffaf0', '✋');
  }

  // krátká zpráva přes obrazovku (zásahy při jízdě)
  let toastT = 0, toasts = [];
  function toast(text) {
    const el = $('cToast'); toasts = toasts.concat(text).slice(-4);   // zprávy z téže chvíle se skládají pod sebe
    el.innerHTML = toasts.map((t) => `<div>${esc(t)}</div>`).join(''); el.classList.remove('hidden');
    clearTimeout(toastT); toastT = setTimeout(() => { el.classList.add('hidden'); toasts = []; }, 2200 + 800 * (toasts.length - 1));
  }
  // pod okrajem je ještě něco (karty, tajný úkol) → šipka „níž“
  function moreHint() {
    const b = $('cBody'), el = $('cMore'); if (!b || !el) return;
    const more = !pausedNow && b.scrollHeight - b.scrollTop - b.clientHeight > 30;
    const bar = b.querySelector('.sendRow');   // při programování je šipka pod tlačítky ve spodní liště, nic nepřekrývá
    if (bar) bar.classList.toggle('more', more);
    el.classList.toggle('hidden', !more || !!bar);
  }

  function tick() {
    moreHint();
    // pojistka: když se po ztrátě spojení nic nestalo, zkus to znovu (nejdéle 2 minuty)
    if (lost && !taken && !(conn && conn.open) && Date.now() - lastTry > 6000 && Date.now() - lost < 120000) retry();
    // tablet 12 s mlčí (posílá ping každé 2 s) → spojení je mrtvé, i když se nezavřelo
    if (conn && conn.open && lastHost && Date.now() - lastHost > 12000) { lastHost = 0; try { conn.close(); } catch (e) { /* nic */ } }
    $('cTimer').textContent = pausedNow ? '⏸' : shop && (shop.myTurn || shop.count) ? Math.max(0, Math.ceil((shopEnd - Date.now()) / 1000)) + ' s'
      : timerEnd && deal && !sent ? Math.max(0, Math.ceil((timerEnd - Date.now()) / 1000)) + ' s' : '';
  }

  return { start };
})();

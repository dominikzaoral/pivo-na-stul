// Pivo na stůl! – pravidla, karty, plány a vyhodnocení pohybu. Autor: KSWDZA_AI
'use strict';

const DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0];
const ARROW = ['↑', '→', '↓', '←'];

// Plány jsou v maps.js (MAPS, SIZES).

const BELT = { '>': [1, 0], '<': [3, 0], '^': [0, 0], 'v': [2, 0], 'R': [1, 1], 'L': [3, 1], 'U': [0, 1], 'D': [2, 1] };

const CARD_TYPES = {
  F1: { name: 'Vpřed 1', icon: '↑', n: 18, pr: [490, 650] },
  F2: { name: 'Vpřed 2', icon: '⇈', n: 12, pr: [670, 780] },
  F3: { name: 'Vpřed 3', icon: '⤊', n: 6, pr: [790, 840] },
  B:  { name: 'Couvni', icon: '↓', n: 6, pr: [430, 480] },
  L:  { name: 'Vlevo', icon: '↶', n: 18, pr: [70, 410] },
  R:  { name: 'Vpravo', icon: '↷', n: 18, pr: [80, 420] },
  U:  { name: 'Otočka', icon: '⟲', n: 6, pr: [10, 60] },
  X:  { name: 'Náhodný pohyb', icon: '🎲', n: 0, pr: [0, 0], junk: 1 },   // červená karta za pád: není v balíčku, zahráním zmizí
};
const JUNK_MAX = 3;                                  // nejvíc červených karet v ruce
const JUNK_ROLL = ['F1', 'F2', 'B', 'L', 'R', 'U'];  // co může náhodný pohyb udělat
const junkCards = (n, from = 1000) => Array.from({ length: n }, (_, i) => ({ id: from + i, k: 'X', p: 0 }));   // id musí být v závodě jedinečné

function makeDeck() {
  const deck = [];
  for (const [k, t] of Object.entries(CARD_TYPES)) {
    const step = t.n > 1 ? (t.pr[1] - t.pr[0]) / (t.n - 1) : 0;
    for (let i = 0; i < t.n; i++) deck.push({ id: deck.length, k, p: Math.round(t.pr[0] + i * step) });
  }
  return deck;
}
const DECK = makeDeck();

// číslo zastávky podle znaku plánu: 1–9, 0 = 10; jinak 0
const stopNo = (c) => (c === '0' ? 10 : c >= '1' && c <= '9' ? +c : 0);
const MAX_STOPS = 10;
// stops: kolik zastávek se v závodě jede (vyšší čísla se z plánu odstraní); bez stops prvních 5 (Směna)
function loadMap(id, stops) {
  const m = MAPS[id], tiles = m.rows.map((r) => r.split('')), cps = {}, starts = [], kegs = [], sockets = [];
  tiles.forEach((row, y) => row.forEach((c, x) => {
    const n = stopNo(c);
    if (n) { if (n > (stops || 5)) row[x] = '.'; else cps[n] = [x, y]; }
    if (c === 's') { starts.push([x, y]); row[x] = '.'; }
    if (c === 'k') { kegs.push({ id: 'k' + kegs.length, x, y }); row[x] = '.'; }
    if (c === 'e') { sockets.push({ x, y, charged: true, wait: 0 }); row[x] = '.'; }
  }));
  return { id, name: m.name, size: m.size, w: tiles[0].length, h: tiles.length, tiles, vents: m.vents, cps, last: Math.max(...Object.keys(cps).map(Number)), starts, kegs, sockets };
}

const Rules = (() => {
  const tile = (st, x, y) => (x < 0 || y < 0 || x >= st.map.w || y >= st.map.h ? null : st.map.tiles[y][x]);
  const alive = (st) => st.robots.filter((r) => !r.dead);
  const at = (st, x, y) => alive(st).find((r) => r.x === x && r.y === y) || st.kegs.find((k) => k.x === x && k.y === y);

  function snap(st, label, beams) {
    st.frames.push({
      label, beams: beams || null, ev: st.pend && st.pend.length ? st.pend.splice(0) : null,
      robots: st.robots.map((r) => ({ id: r.id, x: r.x, y: r.y, dir: r.dir, dead: r.dead, dmg: r.dmg, next: r.next, loaded: !!r.loaded, en: r.energy || 0 })),
      sk: st.map.sockets.map((k) => k.charged),
      kegs: st.kegs.map((k) => ({ id: k.id, x: k.x, y: k.y })),
      say: st.say && st.say.length ? st.say.splice(0) : undefined,
      ln: st.log.length,
    });
  }
  const ev = (st) => st.map.event;
  const any = (a) => a[Math.floor(Math.random() * a.length)];
  // hláška pro komentátora (p = důležitost) – jen ve skutečné hře, ne v náhledu
  const say = (st, p, text) => { if (st.say) st.say.push({ p, text }); };
  // statistika a tajné úkoly: typ události u robota (data = číslo nebo cílový robot)
  function note(st, r, type, data) {
    if (!r || !st.stats || r.id[0] !== 'r') return;
    const s = st.stats[r.id] || (st.stats[r.id] = {});
    s[type] = (s[type] || 0) + (typeof data === 'number' ? data : 1);
    Secrets.note(st, r, type, data);
  }

  // proč robot skončil jinde než v náhledu: kdo ho strčil nebo mu zastoupil cestu (jen ve skutečné hře)
  function why(st, r, k, o) {
    if (!st.why || !r || r.id[0] !== 'r' || (o && o.id[0] !== 'r')) return;
    const w = st.why[r.id] || (st.why[r.id] = []), s = k + ':' + (o ? o.id : '');
    if (!w.includes(s)) w.push(s);
  }

  function fall(st, e) {
    if (e.id[0] === 'k') { st.kegs = st.kegs.filter((k) => k !== e); return; }
    e.dead = true; e.hurtRound = true;
    if (st.pend) st.pend.push({ t: 'fall', to: e.id });   // mobil se dozví, že spadl (a kdo ho strčil)
    const before = e.dmg;
    if (e.dmg + 2 >= 10) { e.dmg = 9; e.wreck = true; } else e.dmg += 2;   // pád na 10 poškození = jako rozpad: po návratu 2
    note(st, e, 'dmg', e.wreck ? 10 - before : 2);   // trofej Smolař počítá i pády
    st.log.push(`Robot ${e.name} spadl` + (e.loaded ? ' i se sudem' : '') + (e.wreck ? ' a rozpadl se' : ''));
    e.loaded = false; e.fell = true;
    note(st, e, 'fall'); say(st, 2, any(['{n} padá!', 'Bum! {n} je dole.', 'Žbluňk! {n} padá.', '{n} mizí ze hry!']).replace('{n}', e.name));
  }

  function hurt(st, r, n) {
    if (r.dead || r.down || n <= 0) return 0;   // robot v odstávce je vypnutý: pára ani pistole mu neublíží
    if (has(r, 'pancir') && !r.armorUsed) { r.armorUsed = true; n--; st.log.push(`${r.name}: pancíř odrazil zásah`); if (!n) return 0; }
    r.dmg += n; r.hurtRound = true; note(st, r, 'hit', n); note(st, r, 'dmg', n);
    if (r.dmg >= 10) { why(st, r, 'wreck'); r.dead = true; r.wreck = true; r.fell = true; r.dmg = 9; r.loaded = false; st.log.push(`Robot ${r.name} se rozpadl`); say(st, 3, `${r.name} se rozpadá na šroubky!`); }
    return n;
  }

  // průjezd zásuvkou: nabitá dá energii (Velká baterie 2)
  function enter(st, e) {
    if (e.id[0] !== 'r' || e.dead) return;
    stopAt(st, e);
    const k = st.map.sockets.find((q) => q.x === e.x && q.y === e.y);
    if (k && k.charged && ev(st) !== 'vypadek') { k.charged = false; k.wait = 2; gain(st, e, (has(e, 'baterie') ? 2 : 1) + (ev(st) === 'happy' ? 1 : 0)); note(st, e, 'socket'); }
  }
  // zastávka se počítá i při průjezdu (jen v závodě, jen další v pořadí)
  function stopAt(st, r) {
    if (st.mode === 'coop' || !r.next || stopNo(tile(st, r.x, r.y)) !== r.next) return;
    r.rx = r.x; r.ry = r.y; r.next++;
    if (r.id === 'rp') return;   // náhled cesty na mobilu
    gain(st, r, 1); note(st, r, 'stop');
    st.log.push(`Robot ${r.name} projel zastávku ${r.next - 1} (+1 ⚡)`);
    say(st, 3, any(['{n} má zastávku {k}!', 'Zastávka {k}: {n} je tam!', '{n} odškrtává zastávku {k}.']).replace('{n}', r.name).replace('{k}', r.next - 1));
    if (r.next > st.map.last && !st.winner) st.winner = r;   // vítěze vyhlásí tablet až po dojetí kola
  }
  function gain(st, r, n) { const was = r.energy || 0; r.energy = Math.min(Upgrades.MAX_ENERGY, was + n); note(st, r, 'energy', r.energy - was); }
  // Záchranná brzda: jednou za kolo zastaví robota před pádem
  function brake(st, e, t) {
    if (e.id[0] === 'r' && (t === null || t === 'O') && has(e, 'zachrana') && !e.brakeUsed) { e.brakeUsed = true; st.log.push(`${e.name}: záchranná brzda!`); return true; }
    return false;
  }

  // posun o 1 pole se strkáním; by = robot, který řetěz strkání začal (shození se počítá jemu)
  function push(st, e, dir, by) {
    const nx = e.x + DX[dir], ny = e.y + DY[dir], t = tile(st, nx, ny);
    if (t === '#') { if (e.id === 'rp') st.bump = [nx, ny]; return false; }   // náhled: krok do zdi
    if (brake(st, e, t)) return false;
    if (t !== null) {
      const o = at(st, nx, ny);
      const bots = o && e.id[0] === 'r' && o.id[0] === 'r';
      if (bots && st.mode === 'coop') {   // ve Směně se bourání trestá (Nárazníky chrání)
        if (!has(e, 'narazniky')) hurt(st, e, 1);
        if (!has(o, 'narazniky')) hurt(st, o, 1);
        st.crashes = (st.crashes || 0) + 1;
        const pair = [e.id, o.id].sort().join('-');   // do logu jen první bouračka dvojice v kole
        if (!(st.crashLog = st.crashLog || []).includes(pair)) { st.crashLog.push(pair); st.log.push(`Bouračka: ${e.name} a ${o.name}`); }
        if (e.dead) return false;
      }
      if (bots && has(o, 'podvozek')) { why(st, e, 'block', o); return false; }        // Těžký podvozek: nejde strčit
      const src = by || e;
      if (o && !o.dead && !push(st, o, dir, src)) { why(st, e, 'block', o); return false; }
      if (bots) why(st, o, 'push', src);
      if (bots && src.id[0] === 'r' && !src.down) {   // robot v odstávce stojí: když ho někdo strčí do dalšího, nestrká on
        note(st, src, 'push', o);
        if (o.dead) { const f = (st.pend || []).find((q) => q.to === o.id && !q.by); if (f) f.by = src.id; note(st, src, 'pitPush', o); say(st, 4, `${src.name} posílá do sklepa soupeře: ${o.name}!`); }
      }
      if (bots && st.mode !== 'coop' && has(e, 'narazniky')) hurt(st, o, 1);
    }
    e.x = nx; e.y = ny;
    if (e.id === 'rp' && st.trail) st.trail.push([nx, ny]);   // náhled: všechna projetá pole, i uprostřed Vpřed 2/3
    if (t === null || t === 'O') fall(st, e); else enter(st, e);
    return true;
  }

  function move(st, r, dir, steps, label) {
    let moved = false;
    for (let i = 0; i < steps && !r.dead; i++) { if (!push(st, r, dir)) break; moved = true; note(st, r, 'tiles'); r.roundTiles = (r.roundTiles || 0) + 1; snap(st, label); }
    // louže: sklouznutí o pole (Mokrá podlaha o 2); když sklouzne na další louži, klouže znovu
    for (let k = 0; moved && k < 30 && !r.dead && tile(st, r.x, r.y) === '~' && !has(r, 'gumy'); k++) {
      let slid = false;
      for (let i = 0; i < (ev(st) === 'mokro' ? 2 : 1) && !r.dead; i++) if (push(st, r, dir)) slid = true; else break;
      if (!slid) break;
      note(st, r, 'slide'); snap(st, label + ' – klouže po pivu!');
    }
  }

  function card(st, r, c) {
    let label = `${r.name}: ${CARD_TYPES[c.k].name}`;
    if (c.k === 'X') {   // červená karta: náhodný pohyb; náhled ho předem nezná
      if (st.preview) { r.unknown = true; return; }
      // padlý pohyb nahradí kartu v programu: když se krok zamkne, zůstane v něm tenhle pohyb (červený, priorita 0)
      c = { id: c.id, k: JUNK_ROLL[Math.floor(Math.random() * JUNK_ROLL.length)], p: 0, from: 'X', spent: c.spent };
      if (r.prog && r.prog[st.reg] && r.prog[st.reg].id === c.id) r.prog[st.reg] = c;
      label = `${r.name}: 🎲 náhodný pohyb → ${CARD_TYPES[c.k].name}`;
      st.log.push(label.replace(': ', ' – '));
    }
    if (c.k[0] === 'F') move(st, r, r.dir, c.k === 'F2' && has(r, 'turbo') ? 3 : +c.k[1], label);
    else if (c.k === 'B') move(st, r, (r.dir + 2) % 4, has(r, 'hydraulika') ? 2 : 1, label);
    else { r.dir = (r.dir + { L: 3, R: 1, U: 2 }[c.k]) % 4; snap(st, label); }
  }

  function belts(st, expressOnly) {
    const ents = alive(st).concat(st.kegs);
    const movers = ents.filter((e) => { const b = BELT[tile(st, e.x, e.y)]; return b && (!expressOnly || b[1]) && !has(e, 'kotva'); });
    if (!movers.length) return false;
    const tgt = new Map(movers.map((e) => { const d = BELT[tile(st, e.x, e.y)][0]; return [e, [e.x + DX[d], e.y + DY[d]]]; }));
    const blocked = new Set(), braked = new Set();
    for (const e of movers) { const [x, y] = tgt.get(e), t = tile(st, x, y); if (e.id[0] === 'r' && (t === null || t === 'O') && has(e, 'zachrana') && !e.brakeUsed) { blocked.add(e); braked.add(e); } }
    let changed = true;
    while (changed) {
      changed = false;
      for (const e of movers) {
        if (blocked.has(e)) continue;
        const [x, y] = tgt.get(e);
        const clash = movers.some((o) => o !== e && tgt.get(o)[0] === x && tgt.get(o)[1] === y);
        const o = at(st, x, y);
        const stuck = tile(st, x, y) === '#' || clash || (o && (!tgt.has(o) || blocked.has(o)));
        if (stuck) {
          blocked.add(e); changed = true;
          if (tile(st, x, y) !== '#') why(st, e, 'block', o || movers.find((q) => q !== e && q.id[0] === 'r' && tgt.get(q)[0] === x && tgt.get(q)[1] === y));
        }
      }
    }
    for (const e of braked) brake(st, e, null);
    const pr = (e) => (e.prog && e.prog[st.reg] ? prio(e, e.prog[st.reg]) : -1);
    movers.sort((a, b) => pr(b) - pr(a));
    for (const e of movers) if (!blocked.has(e)) {
      const [x, y] = tgt.get(e); e.x = x; e.y = y; note(st, e, 'belt');
      if (e.id === 'rp' && st.trail) st.trail.push([x, y]);   // náhled: i pole projetá pásem (čára jde po pásu, ne šikmo)
      const t = tile(st, x, y); if (t === null || t === 'O') fall(st, e); else enter(st, e);
    }
    return true;
  }

  function trace(st, x, y, dir, max = 99) {
    let cx = x, cy = y;
    for (let i = 0; i < max; i++) {
      const nx = cx + DX[dir], ny = cy + DY[dir], t = tile(st, nx, ny);
      if (t === null || t === '#') return { x2: cx, y2: cy, hit: null };
      cx = nx; cy = ny;
      const o = at(st, cx, cy);
      if (o) return { x2: cx, y2: cy, hit: o.id[0] === 'k' ? null : o };
    }
    return { x2: cx, y2: cy, hit: null };
  }

  function factory(st, reg) {
    if (belts(st, true)) snap(st, 'Rychlé pásy');
    if (belts(st, false)) snap(st, 'Pásy');
    let g = false;
    const turn = ev(st) === 'tocny' ? 2 : 1;
    for (const r of alive(st)) { const t = tile(st, r.x, r.y); if ((t === '(' || t === ')') && !has(r, 'gyro')) { r.dir = (r.dir + (t === '(' ? 4 - turn : turn)) % 4; g = true; note(st, r, 'gear'); } }
    if (g) snap(st, 'Točny');
    const beams = [], hits = [], shots = [];
    const steam = 1;
    if (Rules.steamNow(st)) for (const [x, y, d] of st.map.vents) { const b = trace(st, x, y, d), bm = { x1: x, y1: y, ...b, c: '#e8f4ff', steam: true, d, to: b.hit && b.hit.id, hurt: 0 }; beams.push(bm); if (b.hit && !has(b.hit, 'stit')) hits.push([b.hit, steam, bm]); }
    if (st.mode !== 'coop' && ev(st) !== 'ucpane') for (const r of alive(st).filter((q) => !q.down)) {   // robot v odstávce nestřílí
      for (const d of has(r, 'zadni') ? [r.dir, (r.dir + 2) % 4] : [r.dir]) { const b = trace(st, r.x, r.y, d, 3); if (b.hit) { const bm = { x1: r.x, y1: r.y, ...b, c: r.color, gun: true, d, from: r.id, to: b.hit.id, hurt: 0 }; beams.push(bm); hits.push([b.hit, 1, bm, r]); } }
    }
    const hitNames = [];
    for (const [h, n, bm, r] of hits) {
      const got = hurt(st, h, n); if (bm) bm.hurt += got;
      if (got > 0) hitNames.push(h.name);
      if (r && got > 0 && h.id[0] === 'r') { note(st, r, 'shoot', h); shots.push(`${r.name} → ${h.name}`); }   // Ostrostřelec a tajný úkol jen za skutečný zásah
    }
    if (shots.length) st.log.push(`🔫 ${shots.join(', ')}`);   // kdo koho trefil – i bez komentátora
    const guns = st.mode !== 'coop' && ev(st) !== 'ucpane';   // Ucpané pistole: krok pistolí se neukazuje
    const what = Rules.steamNow(st) ? (guns ? 'Pára a pistole' : 'Pára') : guns ? 'Pistole' : '';
    if (what || hits.length) snap(st, hitNames.length ? `${what}: zásah ${[...new Set(hitNames)].join(', ')}` : what, beams);
    if (st.mode === 'coop') return shift(st);
    for (const r of alive(st)) stopAt(st, r);   // točnou nebo strčením na zastávku
  }

  // Směna: nakládka u výčepu (startovní pole), doručení na stůl s objednávkou
  function shift(st) {
    const msgs = [];
    for (const r of alive(st)) {
      const t = tile(st, r.x, r.y);
      if (!r.loaded && st.map.starts.some(([x, y]) => x === r.x && y === r.y)) { r.loaded = true; r.rx = r.x; r.ry = r.y; msgs.push(`${r.name}: sud naložen`); }
      else if (r.loaded && stopNo(t)) {
        const o = st.orders.find((q) => q.table === stopNo(t));
        if (o) { st.orders = st.orders.filter((q) => q !== o); r.loaded = false; r.rx = r.x; r.ry = r.y; st.delivered++; gain(st, r, 1); note(st, r, 'deliver'); say(st, 3, `${r.name} doručuje sud na stůl ${stopNo(t)}. Hosté jásají!`); msgs.push(`${r.name}: stůl ${stopNo(t)} obsloužen 🍺 (+1 ⚡)`); }
      }
    }
    if (msgs.length) { st.log.push(...msgs); snap(st, msgs.join(' · ')); }
  }

  const isRed = (c) => c && (c.k === 'X' || c.from === 'X');
  const prio = (r, c) => (isRed(c) ? 0 : c.p + (has(r, 'rele') ? 100 : 0) + (r.tmp && r.tmp.prio ? 300 : 0));   // červená karta jede vždy poslední

  // provede celé kolo; programy jsou v r.prog (5 karet) nebo r.down = odstávka
  function runRound(st) {
    st.frames = []; st.log = []; st.crashLog = []; st.pend = []; st.why = {};
    for (const r of st.robots) { r.roundTiles = 0; r.fell = false; }
    snap(st, 'Start kola');
    for (let reg = 0; reg < 5 && !st.winner; reg++) {
      st.reg = reg; snap(st, `Krok ${reg + 1}`);
      // shoda priorit (jen červené karty, priorita 0) se losuje v každém kroku znovu
      const lot = new Map(alive(st).map((r) => [r, Math.random()]));
      const order = alive(st).filter((r) => !r.down && r.prog[reg]).sort((a, b) => prio(b, b.prog[reg]) - prio(a, a.prog[reg]) || lot.get(a) - lot.get(b));
      if (order.filter((r) => isRed(r.prog[reg])).length > 1) st.log.push(`🎲 Krok ${reg + 1}: pořadí červených karet losem – ${order.filter((r) => isRed(r.prog[reg])).map((r) => r.name).join(', ')}`);
      for (const r of order) if (!r.dead) card(st, r, r.prog[reg]);
      factory(st, reg);
    }
    return st.frames;
  }

  // pole v dráze páry z trysky
  function steamed(st, x, y) {
    return st.map.vents.some(([vx, vy, d]) => { const b = trace({ ...st, robots: [], kegs: [] }, vx, vy, d); return d % 2 ? vy === y && Math.min(vx, b.x2) <= x && x <= Math.max(vx, b.x2) && x !== vx : vx === x && Math.min(vy, b.y2) <= y && y <= Math.max(vy, b.y2) && y !== vy; });
  }
  // výchozí směr po návratu: k cíli, ale ne tam, kde je do 2 polí sklep, okraj nebo zeď
  function faceTo(st, r) {
    const c = st.mode !== 'coop' && st.map.cps[r.next] ? st.map.cps[r.next] : [(st.map.w - 1) / 2, (st.map.h - 1) / 2];
    const dx = c[0] - r.x, dy = c[1] - r.y;
    // riziko: pád vpřed (do 2 polí) > pád při Couvni > zeď hned před robotem (jen zdrží)
    const fwd = (d) => { for (let k = 1; k <= 2; k++) { const t = tile(st, r.x + DX[d] * k, r.y + DY[d] * k); if (t === null || t === 'O') return 4; if (t === '#') return k === 1 ? 1 : 0; } return 0; };
    const back = (d) => { const t = tile(st, r.x - DX[d], r.y - DY[d]); return t === null || t === 'O' ? 2 : 0; };
    const risk = (d) => fwd(d) + back(d);
    const toward = (d) => DX[d] * dx + DY[d] * dy;
    return [0, 1, 2, 3].sort((a, b) => risk(a) - risk(b) || toward(b) - toward(a) || (a === r.dir ? -1 : b === r.dir ? 1 : 0))[0];
  }
  // vzdálenost po plánu (bez zdí a sklepů) – pro pořadí v Zavíračce
  function walkDist(st, x, y, tx, ty) {
    const seen = new Set([x + ',' + y]); let q = [[x, y]], d = 0;
    while (q.length) {
      const nq = [];
      for (const [px, py] of q) {
        if (px === tx && py === ty) return d;
        for (let k = 0; k < 4; k++) { const nx = px + DX[k], ny = py + DY[k], t = tile(st, nx, ny), key = nx + ',' + ny;
          if (t === null || t === '#' || t === 'O' || seen.has(key)) continue; seen.add(key); nq.push([nx, ny]); }
      }
      q = nq; d++;
    }
    return Math.abs(tx - x) + Math.abs(ty - y) + 100;   // nedosažitelné: až za všemi dosažitelnými
  }
  function freeCell(st, x, y) {
    for (let rad = 0; rad < 6; rad++)
      for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) {
        const nx = x + dx, ny = y + dy, t = tile(st, nx, ny);
        if (t !== null && t !== '#' && t !== 'O' && !BELT[t] && !at(st, nx, ny) && !steamed(st, nx, ny)) return [nx, ny];
      }
    return [x, y];
  }

  function endRound(st) {
    // zásuvka na konci kola: +1 energie a oprava 1 poškození; Dynamo: kolo bez poškození = +1 energie
    for (const r of alive(st)) {
      if (ev(st) !== 'vypadek' && st.map.sockets.some((k) => k.x === r.x && k.y === r.y)) { gain(st, r, ev(st) === 'happy' ? 2 : 1); r.dmg = Math.max(0, r.dmg - 1); }
      if (has(r, 'dynamo') && !r.hurtRound && !r.down) gain(st, r, 1);
    }
    for (const k of st.map.sockets) if (!k.charged && --k.wait <= 0 && !alive(st).some((r) => r.x === k.x && r.y === k.y)) k.charged = true;
    Secrets.endRound(st);
    for (const r of st.robots) {
      r.reboot = !!r.dead;   // restart po pádu: další kolo bez zamčených kroků
      // zahrané červené karty zmizí (karta, která zůstane v zamčeném kroku, se znovu nepočítá)
      for (const c of r.prog || []) if (isRed(c) && !c.spent) { c.spent = true; r.junk = Math.max(0, (r.junk || 0) - 1); }
      if (r.down) { r.dmg = 0; r.down = false; r.junk = 0; r.wreck = false; note(st, r, 'down'); }   // odstávka: plná oprava, zahodí červené karty, energie nic
      if (r.dead) r.junk = Math.min(JUNK_MAX, (r.junk || 0) + 1);   // pád nebo rozpad = červená karta do ruky
      if (r.dead) {
        const [x, y] = freeCell(st, r.rx, r.ry); r.x = x; r.y = y; r.dead = false;
        r.dir = faceTo(st, r);   // po návratu míří k další zastávce (Směna: do středu plánu)
        if (r.wreck) { r.dmg = 2; r.wreck = false; }
      } else if (stopNo(tile(st, r.x, r.y))) r.dmg = Math.max(0, r.dmg - 1); // zastávka opravuje
      r.prev = r.prog; r.prog = [];
    }
  }

  const locked = (r) => (r.tmp && r.tmp.unlock || r.reboot ? 0 : Math.min(5, Math.max(0, r.dmg - (has(r, 'chladic') ? 5 : 4))));
  const handSize = (r) => Math.max(9 - r.dmg, 5 - locked(r)) + (has(r, 'pamet') ? 1 : 0) + (r.tmp ? r.tmp.cards || 0 : 0);

  // náhled cesty jen pro jednoho robota (bez ostatních), pro mobil
  function preview(map, rb, prog) {
    const st = { map: { ...map, sockets: [] }, mode: rb.mode || 'race', robots: [{ ...rb, id: 'rp', name: 'ty', dead: false, down: false, prog, brakeUsed: false, unknown: false }], kegs: [], frames: [], log: [], preview: true };
    const r = st.robots[0], path = [];
    for (let reg = 0; reg < 5; reg++) {
      st.bump = null; st.trail = [];
      if (r.unknown) { path.push({ x: r.x, y: r.y, dir: r.dir, dead: false, next: r.next, unknown: true }); continue; }   // za náhodným pohybem cesta není známá
      if (!r.dead && prog[reg]) card(st, r, prog[reg]);
      if (r.unknown) { path.push({ x: r.x, y: r.y, dir: r.dir, dead: false, next: r.next, unknown: true }); continue; }
      if (!r.dead) { st.reg = reg; belts(st, true); belts(st, false); const t = tile(st, r.x, r.y), n = ev(st) === 'tocny' ? 2 : 1; if ((t === '(' || t === ')') && !has(r, 'gyro')) r.dir = (r.dir + (t === '(' ? 4 - n : n)) % 4; }
      path.push({ x: r.x, y: r.y, dir: r.dir, dead: r.dead, next: r.next, cells: st.trail, bump: st.bump });
    }
    return path;
  }

  // pára vyrazí jen po 2. a 4. kroku, při události Přetlak po každém
  const steamNow = (st) => ev(st) === 'pretlak' || st.reg % 2 === 1;
  return { runRound, endRound, locked, handSize, preview, tile, hurt, at, gain, note, say, steamed, steamNow, faceTo, walkDist, enter };
})();

// Směna (kooperace): objednávky, spokojenost hostů, konec směny
const Shift = {
  ROUNDS: 14, MOOD: 3,
  LEVELS: { easy: { name: 'Lehká', extra: 2, deadline: 7 }, normal: { name: 'Normální', extra: 3, deadline: 6 }, hard: { name: 'Těžká', extra: 5, deadline: 5 } },
  init(st, level = 'normal') {
    const n = st.robots.length, L = Shift.LEVELS[level] || Shift.LEVELS.normal, S = SIZES[st.map.size] || { rounds: Shift.ROUNDS, bonus: 0 };
    Object.assign(st, { mode: 'coop', level, rounds: S.rounds, deadline: L.deadline + S.bonus, orders: [], delivered: 0, crashes: 0, mood: Shift.MOOD, target: n + L.extra, open: n <= 2 ? 2 : 3, missed: 0 });
    st.robots.forEach((r) => (r.loaded = true)); // směna začíná s plnými sudy
    Shift.refill(st);
  },
  refill(st) {
    while (st.orders.length < st.open) {
      const free = Object.keys(st.map.cps).map(Number).filter((t) => !st.orders.some((o) => o.table === t));
      if (!free.length) break;
      st.orders.push({ table: free[Math.floor(Math.random() * free.length)], left: st.deadline });
    }
  },
  // volá se po každém kole; vrací null (hraje se dál) nebo výsledek
  endRound(st, round) {
    for (const o of st.orders) o.left--;
    const late = st.orders.filter((o) => o.left <= 0);
    if (late.length) { st.mood -= late.length; st.missed += late.length; st.orders = st.orders.filter((o) => o.left > 0); late.forEach((o) => st.log.push(`Zmeškaná objednávka: stůl ${o.table} 😠`)); }
    Shift.refill(st);
    if (st.delivered >= st.target) return { win: true, why: 'Všechny objednávky vyřízené!' };
    if (st.mood <= 0) return { win: false, why: 'Hosté odešli naštvaní.' };
    if (round >= st.rounds) return { win: false, why: 'Zavíračka – nestihli jste to.' };
    return null;
  },
};

// ---------- vylepšení robotů ----------
// perm = trvalé (max 3 najednou), jinak okamžité; only = jen v režimu race/coop; pick = co musí hráč vybrat
const UPGRADES = {
  pancir:     { name: 'Pancíř z tácků', icon: '🛡️', perm: 1, cost: 4, n: 2, text: 'První poškození v každém kole se nepočítá.' },
  chladic:    { name: 'Chladič', icon: '❄️', perm: 1, cost: 3, n: 2, text: 'Kroky se zamykají až od poškození 6.' },
  pamet:      { name: 'Rozšířená paměť', icon: '🧠', perm: 1, cost: 4, n: 2, text: '+1 karta do ruky.' },
  stit:       { name: 'Parní štít', icon: '♨️', perm: 1, cost: 4, n: 2, text: 'Pára z trysek ti neublíží.' },
  turbo:      { name: 'Turbo', icon: '🚀', perm: 1, cost: 3, n: 2, text: 'Karta Vpřed 2 jede o 3 pole.' },
  hydraulika: { name: 'Hydraulika', icon: '🔧', perm: 1, cost: 2, n: 2, text: 'Karta Couvni jede o 2 pole.' },
  rele:       { name: 'Rychlé relé', icon: '⚡', perm: 1, cost: 3, n: 2, text: 'Všechny tvoje karty mají o 100 vyšší prioritu.' },
  baterie:    { name: 'Velká baterie', icon: '🔋', perm: 1, cost: 3, n: 2, text: 'Ze zásuvky bereš 2 energie.' },
  dynamo:     { name: 'Dynamo', icon: '⚙️', perm: 1, cost: 3, n: 2, text: 'Projeté kolo bez poškození = +1 energie (odstávka se nepočítá).' },
  gumy:       { name: 'Protiskluzové gumy', icon: '🛞', perm: 1, cost: 2, n: 2, text: 'Na louži neklouzáš.' },
  gyro:       { name: 'Gyroskop', icon: '🧭', perm: 1, cost: 3, n: 1, text: 'Točny tě neotočí.' },
  kotva:      { name: 'Kotevní brzda', icon: '⚓', perm: 1, cost: 2, n: 1, text: 'Pásy tě nepovezou.' },
  podvozek:   { name: 'Těžký podvozek', icon: '🏋️', perm: 1, cost: 4, n: 1, text: 'Jiní roboti tě nemůžou strčit.' },
  zachrana:   { name: 'Záchranná brzda', icon: '🪂', perm: 1, cost: 4, n: 1, text: 'Jednou za kolo tě zastaví na kraji sklepa nebo plánu.' },
  narazniky:  { name: 'Nárazníky', icon: '🥊', perm: 1, cost: 2, n: 2, text: 'Koho strčíš, dostane 1 poškození.', coopText: 'Bouračka tě nepoškodí.' },
  zadni:      { name: 'Zadní pistole', icon: '🔫', perm: 1, cost: 3, n: 2, only: 'race', text: 'Střílíš i dozadu.' },
  oprava:     { name: 'Rychlá oprava', icon: '🩹', cost: 2, n: 5, text: '−2 poškození.' },
  natoceni:   { name: 'Natočení', icon: '🔄', cost: 1, n: 4, pick: 'dir', text: 'Natočíš robota libovolným směrem na plánu (nahoru, doprava, dolů, doleva).' },
  karty:      { name: 'Karty navíc', icon: '🃏', cost: 1, n: 4, text: 'V tomto kole +3 karty do ruky.' },
  ruka:       { name: 'Nová ruka', icon: '♻️', cost: 1, n: 2, text: 'V tomto kole si můžeš při programování jednou vyměnit karty v ruce za nové z balíčku.' },
  uskok:      { name: 'Úkrok', icon: '↔️', cost: 2, n: 3, pick: 'side', text: 'Posuneš se o 1 pole vlevo nebo vpravo od směru robota (jen na volné a bezpečné pole).' },
  odemceni:   { name: 'Odemčení', icon: '🔓', cost: 2, n: 3, text: 'V tomto kole se odemknou zamčené kroky.' },
  prednost:   { name: 'Přednost', icon: '⏩', cost: 1, n: 3, text: 'V tomto kole mají tvoje karty o 300 vyšší prioritu.' },
  sabotaz:    { name: 'Sabotáž', icon: '💥', cost: 2, n: 3, only: 'race', pick: 'robot', text: 'Vybraný robot dostane 1 poškození (robota s 9 poškozeními vybrat nejde).' },
  prepeti:    { name: 'Přepětí', icon: '🔌', cost: 1, n: 2, only: 'race', pick: 'robot', text: 'Vybranému robotovi vezmeš 2 energie a dostaneš je ty.' },
  vymena:     { name: 'Výměna místa', icon: '🔀', cost: 3, n: 1, only: 'race', pick: 'near', text: 'Prohodíš se s robotem do vzdálenosti 3 polí, oba si směr ponecháte.' },
  sud:        { name: 'Plný sud', icon: '🍺', cost: 3, n: 2, only: 'coop', text: 'Prázdný robot hned naloží sud.' },
  zdrzeni:    { name: 'Zdržení objednávky', icon: '⏳', cost: 2, n: 2, only: 'coop', pick: 'order', text: 'Jedna objednávka dostane +2 kola.' },
  host:       { name: 'Spokojený host', icon: '😊', cost: 4, n: 1, only: 'coop', text: '+1 srdíčko spokojenosti (max 3).' },
};
function has(r, id) { return !!(r && r.ups && r.ups.includes(id)); }

const Upgrades = {
  MAX_PERM: 3, MAX_ENERGY: 10, START_ENERGY: 3, SHOP_SECONDS: 30, COUNT_SECONDS: 2,
  text(id, mode) { const u = UPGRADES[id]; return mode === 'coop' && u.coopText ? u.coopText : u.text; },
  // počet kopií: n platí pro 4 hráče, jinak poměrně (aspoň 1)
  copies(id, players) { return Math.max(1, Math.round(UPGRADES[id].n * players / 4)); },
  deck(mode, players) {
    const d = [];
    for (const [id, u] of Object.entries(UPGRADES)) if (!u.only || u.only === mode) for (let i = 0; i < Upgrades.copies(id, players); i++) d.push(id);
    for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
    return d;
  },
  // pole pro Úkrok: vlevo / vpravo od směru robota, jen volné a bezpečné
  side(st, r, s) {
    const d = (r.dir + (s === 'L' ? 3 : 1)) % 4, x = r.x + DX[d], y = r.y + DY[d], t = Rules.tile(st, x, y);
    return t !== null && t !== '#' && t !== 'O' && !Rules.at(st, x, y) ? [x, y] : null;
  },
  // možnosti výběru u vylepšení s pick; [] = nejde použít
  options(st, r, id) {
    const u = UPGRADES[id], others = st.robots.filter((o) => o !== r && o.racing !== false && !o.dead);
    if (u.pick === 'dir') return [0, 1, 2, 3].filter((d) => d !== r.dir).map((d) => ({ v: d, label: ['↑ Nahoru', '→ Doprava', '↓ Dolů', '← Doleva'][d] }));
    if (u.pick === 'side') return ['L', 'R'].filter((s) => Upgrades.side(st, r, s)).map((s) => ({ v: s, label: `${s === 'L' ? 'Vlevo' : 'Vpravo'} od robota = na plánu ${ARROW[(r.dir + (s === 'L' ? 3 : 1)) % 4]}` }));
    // sabotáž robota v obchodě nerozbije (s 9 poškozeními nejde vybrat)
    if (u.pick === 'robot') return others.filter((o) => (id !== 'prepeti' || (o.energy || 0) > 0) && (id !== 'sabotaz' || o.dmg < 9)).map((o) => ({ v: o.id, label: `${o.name} (${id === 'prepeti' ? '⚡' + (o.energy || 0) : '🔧' + o.dmg})`, name: o.name, color: o.color }));
    if (u.pick === 'near') return others.filter((o) => Math.abs(o.x - r.x) + Math.abs(o.y - r.y) <= 3).map((o) => ({ v: o.id, label: o.name, color: o.color }));
    if (u.pick === 'order') return (st.orders || []).map((o) => ({ v: o.table, label: `Stůl ${o.table} (${o.left} kol)` }));
    return null;
  },
  // '' = lze koupit, jinak důvod
  cost(st, id) { return Math.max(1, UPGRADES[id].cost - (st.map && st.map.event === 'vyprodej' ? 1 : 0)); },
  check(st, r, id) {
    const u = UPGRADES[id];
    if (!u) return 'Neznámé vylepšení.';
    if (u.perm && has(r, id)) return 'Už ho máš.';
    if ((r.energy || 0) < Upgrades.cost(st, id)) return 'Málo energie.';
    if (r.dead) return 'Robot je mimo hru.';
    if (id === 'oprava' && !r.dmg) return 'Nemáš žádné poškození.';
    if (id === 'odemceni' && !Rules.locked(r)) return 'Nemáš zamčené kroky.';
    if (id === 'natoceni' && r.reboot) return 'Po restartu natočíš robota zdarma.';
    if (id === 'sud' && r.loaded) return 'Už vezeš sud.';
    if (id === 'host' && st.mood >= Shift.MOOD) return 'Hosté jsou spokojení.';
    const o = Upgrades.options(st, r, id);
    if (o && !o.length) return 'Teď nejde použít.';
    return '';
  },
  // koupě: vrátí text do logu, nebo vyhodí chybu
  buy(st, r, id, arg, replace) {
    const why = Upgrades.check(st, r, id); if (why) throw new Error(why);
    const u = UPGRADES[id], o = Upgrades.options(st, r, id);
    if (o && !o.some((q) => q.v === arg)) throw new Error('Vyber cíl.');
    r.ups = r.ups || []; r.tmp = r.tmp || {};
    if (u.perm && r.ups.length >= Upgrades.MAX_PERM) {
      if (!r.ups.includes(replace)) throw new Error('Vyber, které vylepšení odhodíš.');
      r.ups = r.ups.filter((x) => x !== replace);
    }
    r.energy -= Upgrades.cost(st, id); Rules.note(st, r, 'buy');
    const tgt = st.robots.find((q) => q.id === arg);
    let msg = `${r.name} kupuje ${u.name}`;
    if (u.perm) r.ups.push(id);
    else if (id === 'oprava') r.dmg = Math.max(0, r.dmg - 2);
    else if (id === 'natoceni') r.dir = arg;
    else if (id === 'karty') r.tmp.cards = (r.tmp.cards || 0) + 3;
    else if (id === 'ruka') r.tmp.newHand = 1;
    else if (id === 'uskok') { [r.x, r.y] = Upgrades.side(st, r, arg); Rules.enter(st, r); }
    else if (id === 'odemceni') r.tmp.unlock = true;
    else if (id === 'prednost') r.tmp.prio = 1;
    else if (id === 'sabotaz') { if (tgt.dmg >= 9) throw new Error('Robot má už 9 poškození.'); Rules.hurt(st, tgt, 1); msg += ` → ${tgt.name}`; Rules.say(st, 3, `Sabotáž! ${r.name} míří na: ${tgt.name}.`); }
    else if (id === 'prepeti') { const n = Math.min(2, tgt.energy || 0); tgt.energy -= n; Rules.gain(st, r, n); msg += ` → ${tgt.name}`; }
    else if (id === 'vymena') { [r.x, r.y, tgt.x, tgt.y] = [tgt.x, tgt.y, r.x, r.y]; msg += ` → ${tgt.name}`; Rules.enter(st, r); Rules.enter(st, tgt); }
    else if (id === 'sud') r.loaded = true;
    else if (id === 'zdrzeni') st.orders.find((q) => q.table === arg).left += 2;
    else if (id === 'host') st.mood = Math.min(Shift.MOOD, st.mood + 1);
    return msg;
  },
};

// ---------- zpestření (zapíná se v lobby) ----------
const EXTRAS = {
  events:   { name: 'Události kola', icon: '🎲', text: 'Před každým kolem padne karta události, která platí jedno kolo.' },
  voice:    { name: 'Komentátor', icon: '🎙️', text: 'Tablet nahlas komentuje pády, zastávky a sabotáže.' },
  trophies: { name: 'Trofeje', icon: '🏆', text: 'Na konci hry tituly jako Kamikadze nebo Buldozer.' },
  secrets:  { name: 'Tajné úkoly', icon: '🤫', text: 'Každý má na mobilu tajný úkol za +2 ⚡.' },
  ghost:    { name: 'Skřítek po pádu', icon: '👻', text: 'Kdo spadne, smí v dalším kole rozlít pivo na plán.' },
  reveal:   { name: 'Odhalení programů', icon: '🔍', text: 'Po kole tablet ukáže programy všech a největší překvapení.' },
  reactions:{ name: 'Reakce z mobilu', icon: '😂', text: 'Během jízdy hráči posílají emoji nad roboty.' },
};
// reakce, které hráči posílají z mobilu nad roboty
const REACTS = ['🍺', '😂', '💀', '😱', '👏'];
const REACT_GAP = 1200;   // ms mezi dvěma reakcemi jednoho hráče

// dočasné změny plánu na jedno kolo (louže skřítka, události); tablet i mobily je aplikují stejně
const Mods = {
  set(st, x, y, t) { st.mods = st.mods || []; st.mods.push({ x, y, t, o: st.map.tiles[y][x] }); st.map.tiles[y][x] = t; },
  clear(st) { for (const m of (st.mods || []).reverse()) st.map.tiles[m.y][m.x] = m.o; st.mods = []; },
  list(st) { return (st.mods || []).map((m) => [m.x, m.y, m.t]); },
  apply(map, list) { for (const [x, y, t] of list || []) map.tiles[y][x] = t; },
  // volné pole podlahy: bez robota, sudu, zásuvky a výčepu
  free(st, x, y) {
    if (Rules.tile(st, x, y) !== '.') return false;
    if (st.robots.some((r) => !r.dead && r.x === x && r.y === y) || st.kegs.some((k) => k.x === x && k.y === y)) return false;
    return !st.map.sockets.some((k) => k.x === x && k.y === y) && !st.map.starts.some(([sx, sy]) => sx === x && sy === y);
  },
};

const EVENTS = {
  klid:     { name: 'Klidná směna', icon: '😌', w: 3, text: 'Dnes se nic zvláštního neděje.' },
  happy:    { name: 'Happy hour', icon: '🍻', text: 'Zásuvky dávají o 1 energii víc.' },
  vypadek:  { name: 'Výpadek proudu', icon: '🔌', text: 'Zásuvky nedávají energii ani neopravují.' },
  zpet:     { name: 'Zpětný chod', icon: '🔁', text: 'Všechny pásy jedou obráceně.' },
  trubka:   { name: 'Prasklá trubka', icon: '💦', text: 'Na plánu přibyly 3 louže.' },
  mokro:    { name: 'Mokrá podlaha', icon: '🧽', text: 'Na louži klouzáš o 2 pole.' },
  pretlak:  { name: 'Přetlak v kotlích', icon: '♨️', text: 'Pára z trysek vyrazí po každém kroku, ne jen po 2. a 4.' },
  tocny:    { name: 'Rozjeté točny', icon: '🌀', text: 'Točny otáčejí o 180°.' },
  nalada:   { name: 'Dobrá nálada', icon: '😄', text: 'Všichni dostanou o 1 kartu víc.' },
  vyprodej: { name: 'Výprodej', icon: '🏷️', text: 'Vylepšení jsou o 1 energii levnější (nejméně za 1 ⚡).' },
  inspekce: { name: 'Inspekce', icon: '🕵️', only: 'race', text: 'Hned na začátku kola: kdo má nejvíc energie, odevzdá 2. Při shodě odevzdají všichni nejbohatší, když mají všichni stejně, nikdo.' },
  ucpane:   { name: 'Ucpané pistole', icon: '🚱', only: 'race', text: 'Roboti dnes nestřílejí.' },
  stamgast: { name: 'Štamgasti počkají', icon: '🧔', only: 'coop', text: 'Všechny objednávky mají o 1 kolo víc.' },
  zizen:    { name: 'Žízeň', icon: '🥵', only: 'coop', text: 'Přibyla objednávka navíc.' },
};
const FLIP = { '>': '<', '<': '>', '^': 'v', 'v': '^', 'R': 'L', 'L': 'R', 'U': 'D', 'D': 'U' };

const Events = {
  // vylosuje událost kola a provede okamžité účinky; vrací id
  draw(st) {
    const pool = [];
    for (const [id, e] of Object.entries(EVENTS)) if ((!e.only || e.only === st.mode) && id !== st.lastEvent) for (let i = 0; i < (e.w || 1); i++) pool.push(id);
    const id = pool[Math.floor(Math.random() * pool.length)];
    st.map.event = id; st.lastEvent = id;
    const racers = st.robots.filter((r) => r.racing !== false);
    if (id === 'zpet') st.map.tiles.forEach((row, y) => row.forEach((t, x) => FLIP[t] && Mods.set(st, x, y, FLIP[t])));
    if (id === 'trubka') {
      const cells = [];
      st.map.tiles.forEach((row, y) => row.forEach((t, x) => Mods.free(st, x, y) && cells.push([x, y])));
      for (let i = 0; i < 3 && cells.length; i++) { const [x, y] = cells.splice(Math.floor(Math.random() * cells.length), 1)[0]; Mods.set(st, x, y, '~'); }
    }
    if (id === 'nalada') racers.forEach((r) => { r.tmp = r.tmp || {}; r.tmp.cards = (r.tmp.cards || 0) + 1; });
    if (id === 'inspekce') {
      const top = Math.max(...racers.map((r) => r.energy || 0)), rich = racers.filter((r) => r.energy === top);
      if (top > 0 && rich.length === racers.length) st.log.push('Inspekce: všichni mají stejně energie, nikdo nic neodevzdá.');
      else if (top > 0) racers.filter((r) => r.energy === top).forEach((r) => { r.energy = Math.max(0, r.energy - 2); st.log.push(`Inspekce: ${r.name} odevzdává 2 ⚡`); });
    }
    if (id === 'stamgast') (st.orders || []).forEach((o) => o.left++);
    if (id === 'zizen') {
      const free = Object.keys(st.map.cps).map(Number).filter((t) => !st.orders.some((o) => o.table === t));
      if (free.length) st.orders.push({ table: free[Math.floor(Math.random() * free.length)], left: st.deadline });
    }
    return id;
  },
  clear(st) { Mods.clear(st); st.map.event = null; },
};

// tajné úkoly: ev = typ události z Rules.note, need = kolikrát, target = míří na jiného robota
const SECRETS = {
  strc:     { ev: 'push', need: 1, target: true, only: 'race', text: (t) => `Strč robota ${t}.` },
  sklep:    { ev: 'pitPush', need: 1, only: 'race', text: () => 'Strč někoho do sklepa nebo z plánu.' },
  zasah:    { ev: 'shoot', need: 1, only: 'race', target: true, text: (t) => `Zasáhni pistolí robota ${t}.` },
  zasuvky:  { ev: 'socket', need: 2, text: () => 'Vyber 2 nabité zásuvky.' },
  louze:    { ev: 'slide', need: 2, text: () => 'Sklouzni 2× po louži.' },
  pas:      { ev: 'belt', need: 4, text: () => 'Nech se pásy svézt aspoň o 4 pole.' },
  tocna:    { ev: 'gear', need: 2, text: () => 'Nech se 2× otočit točnou.' },
  vedle:    { ev: 'endNext', need: 1, target: true, text: (t) => `Skonči kolo hned vedle robota ${t}.` },
  bezskody: { ev: 'clean', need: 2, text: () => 'Odjeď 2 kola po sobě bez poškození (odstávka se nepočítá).' },
  daleko:   { ev: 'far', need: 1, text: () => 'Ujeď za jedno kolo aspoň 8 polí.' },
  sudy:     { ev: 'deliver', need: 2, only: 'coop', text: () => 'Doruč 2 sudy.' },
};
const Secrets = {
  REWARD: 2, EXPIRE: 5,
  // nový úkol pro robota (bez opakování posledního)
  assign(st, r, round) {
    const others = st.robots.filter((o) => o !== r && o.racing !== false);
    const ids = Object.keys(SECRETS).filter((id) => (!SECRETS[id].only || SECRETS[id].only === st.mode) && (!SECRETS[id].target || others.length) && id !== (r.secret && r.secret.id));
    const id = ids[Math.floor(Math.random() * ids.length)], d = SECRETS[id];
    const t = d.target ? others[Math.floor(Math.random() * others.length)] : null;
    r.secret = { id, target: t && t.id, text: d.text(t && t.name), got: 0, need: d.need, since: round, done: false };
  },
  // na začátku kola: chybějící, splněné nebo prošlé úkoly vyměnit
  refresh(st, round) {
    if (!st.opts || !st.opts.secrets) return;
    for (const r of st.robots) if (r.racing !== false && (!r.secret || r.secret.done || round - r.secret.since >= Secrets.EXPIRE)) Secrets.assign(st, r, round);
  },
  note(st, r, type, data) {
    const s = r.secret;
    if (!st.opts || !st.opts.secrets || !s || s.done || SECRETS[s.id].ev !== type) return;
    if (SECRETS[s.id].target && !(data && data.id === s.target)) return;
    s.got += typeof data === 'number' ? data : 1;
    if (s.got >= s.need) Secrets.complete(st, r);
  },
  complete(st, r) {
    const s = r.secret; s.done = true; s.got = s.need;
    Rules.gain(st, r, Secrets.REWARD); Rules.note(st, r, 'secret');
    st.log.push(`🤫 ${r.name} plní tajný úkol: ${s.text} (+${Secrets.REWARD} ⚡)`);
    Rules.say(st, 5, `Tajný úkol splněn! ${r.name}: ${s.text}`);
    if (st.pend) st.pend.push({ t: 'secret', who: r.id });   // mobil to oznámí hned při jízdě
  },
  // úkoly vyhodnocované na konci kola
  endRound(st) {
    if (!st.opts || !st.opts.secrets) return;
    for (const r of st.robots) {
      const s = r.secret; if (!s || s.done || r.racing === false) continue;
      const ev = SECRETS[s.id].ev;
      if (ev === 'clean') { if (r.hurtRound) s.got = 0; else if (!r.down) Secrets.note(st, r, 'clean', 1); }   // odstávka se nepočítá
      if (ev === 'far' && (r.roundTiles || 0) >= 8) Secrets.note(st, r, 'far', 1);
      if (ev === 'endNext' && !r.dead) {
        const t = st.robots.find((o) => o.id === s.target);
        if (t && !t.dead && Math.abs(t.x - r.x) + Math.abs(t.y - r.y) === 1) Secrets.note(st, r, 'endNext', t);
      }
    }
  },
};

// trofeje na konci hry podle statistik (st.stats[id][typ])
const TROPHIES = [
  { key: 'fall', icon: '💥', name: 'Kamikadze', text: 'nejvíc pádů' },
  { key: 'pitPush', icon: '🕳️', name: 'Vyhazovač', text: 'nejvíc soupeřů ve sklepě' },
  { key: 'push', icon: '🚜', name: 'Buldozer', text: 'nejvíc strčení' },
  { key: 'shoot', icon: '🎯', name: 'Ostrostřelec', text: 'nejvíc zásahů pistolí' },
  { key: 'dmg', icon: '🩹', name: 'Smolař', text: 'nejvíc poškození (zásahy i pády)' },
  { key: 'tiles', icon: '🏃', name: 'Maratonec', text: 'nejvíc ujetých polí' },
  { key: 'tiles', low: true, icon: '🐌', name: 'Šnek', text: 'nejméně ujetých polí' },
  { key: 'energy', icon: '⚡', name: 'Elektrikář', text: 'nejvíc získané energie' },
  { key: 'buy', icon: '🛒', name: 'Nákupčí', text: 'nejvíc nákupů' },
  { key: 'deliver', icon: '🍺', name: 'Výčepní', text: 'nejvíc doručených sudů' },
  { key: 'secret', icon: '🤫', name: 'Tajný agent', text: 'nejvíc splněných tajných úkolů' },
  { key: 'down', icon: '🛠️', name: 'Věčně v servisu', text: 'nejvíc odstávek' },
];
const Trophies = {
  MAX_EACH: 2,
  list(st) {
    const all = st.robots.filter((r) => r.racing !== false), out = [], got = {};
    if (all.length < 2) return out;
    const val = (r, k) => ((st.stats || {})[r.id] || {})[k] || 0;
    for (const t of TROPHIES) {
      const rs = t.low && st.winner ? all.filter((r) => r !== st.winner) : all;   // vítěz není Šnek
      if (rs.length < 2) continue;
      const vals = rs.map((r) => val(r, t.key));
      const best = t.low ? Math.min(...vals) : Math.max(...vals);
      if (!t.low && best <= 0) continue;
      if (t.low && best === Math.max(...vals)) continue;
      const who = rs.filter((r) => val(r, t.key) === best);
      if (who.length === rs.length || who.some((r) => (got[r.id] || 0) >= Trophies.MAX_EACH)) continue;   // nejvýš 2 tituly na robota
      who.forEach((r) => (got[r.id] = (got[r.id] || 0) + 1));
      out.push({ ...t, value: best, ids: who.map((r) => r.id), names: who.map((r) => r.name) });
    }
    return out;
  },
};

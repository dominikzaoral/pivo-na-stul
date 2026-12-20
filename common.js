// Pivo na stůl! – společné věci a úvodní obrazovka. Autor: KSWDZA_AI
'use strict';

const PEER_PREFIX = 'pivovar-hra-';
const CODE_CHARS = 'ABCDEFGHJKLMNPRSTUVXYZ';
const COLORS = ['#ff5a6b', '#ff8a3d', '#ffc04d', '#fff35c', '#c6f04a', '#5be38b', '#2ee6c8', '#4fd1ff', '#5b8cff', '#8c7dff', '#c77dff', '#ff4dd8', '#ff8fd1', '#e0457b',
  '#ffc2a8', '#ffe9a8', '#b5f5d0', '#b8e2ff', '#e3c8ff', '#f4f1ea'];
const PROGRAM_SECONDS = 45;

const $ = (id) => document.getElementById(id);
const show = (id, on = true) => $(id).classList.toggle('hidden', !on);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const shuffle = (arr) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const randomCode = () => Array.from({ length: 4 }, () => pick(CODE_CHARS)).join('');

async function keepAwake() { try { if ('wakeLock' in navigator) await navigator.wakeLock.request('screen'); } catch (e) { /* nevadí */ } }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') keepAwake(); });

// vykreslení plánu (tablet i mini mapa v mobilu)
function drawBoard(ctx, map, ox, oy, cs) {
  for (let y = 0; y < map.h; y++) for (let x = 0; x < map.w; x++) {
    const t = map.tiles[y][x], px = ox + x * cs, py = oy + y * cs;
    drawPlanks(ctx, px, py, cs, x, y);
    ctx.save(); ctx.translate(px + cs / 2, py + cs / 2);
    if (t === '#') {
      // kotel = zeď: měděná nádoba shora na cihlovém podstavci, zabírá celé pole
      drawBricks(ctx, cs);
      ctx.fillStyle = '#9c5a2c'; ctx.beginPath(); ctx.arc(0, 0, cs * 0.4, 0, 7); ctx.fill();
      ctx.strokeStyle = '#e0a060'; ctx.lineWidth = cs * 0.05; ctx.stroke();
      ctx.strokeStyle = '#6b3a1a'; ctx.lineWidth = cs * 0.035; ctx.beginPath(); ctx.arc(0, 0, cs * 0.27, 0, 7); ctx.stroke();
      ctx.fillStyle = '#e0a060'; ctx.beginPath(); ctx.arc(0, 0, cs * 0.08, 0, 7); ctx.fill();
      for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { ctx.beginPath(); ctx.arc(a * cs * 0.38, b * cs * 0.38, cs * 0.04, 0, 7); ctx.fill(); }
    } else if (t === 'O') {
      // otevřený sklepní poklop: černá díra se schody dolů, mosazný rám a odklopené víko nahoře
      ctx.fillStyle = '#0b0604'; ctx.fillRect(-cs * 0.42, -cs * 0.36, cs * 0.84, cs * 0.78);
      ctx.fillStyle = '#3a2414'; for (let i = 0; i < 3; i++) ctx.fillRect(-cs * 0.34, -cs * 0.22 + i * cs * 0.17, cs * 0.68, cs * 0.05);
      ctx.strokeStyle = '#e0b866'; ctx.setLineDash([cs * 0.1, cs * 0.08]); ctx.lineWidth = cs * 0.06; ctx.strokeRect(-cs * 0.42, -cs * 0.36, cs * 0.84, cs * 0.78); ctx.setLineDash([]);
      ctx.fillStyle = '#5a3620'; ctx.fillRect(-cs * 0.44, -cs * 0.5, cs * 0.88, cs * 0.12); ctx.fillStyle = '#c9963f'; ctx.fillRect(-cs * 0.3, -cs * 0.46, cs * 0.08, cs * 0.05); ctx.fillRect(cs * 0.22, -cs * 0.46, cs * 0.08, cs * 0.05);
    } else if (t === '~') {
      // louže piva: zlatá skvrna s pěnovým okrajem a odleskem
      const blob = [[-0.14, -0.08, 0.27], [0.15, -0.12, 0.22], [0.1, 0.16, 0.24], [-0.16, 0.15, 0.2]];
      for (const [fill, add] of [['#fff3d6', 0.05], ['#f0a818', 0]]) { ctx.fillStyle = fill; ctx.beginPath(); for (const [bx, by, r] of blob) { ctx.moveTo(cs * (bx + r + add), cs * by); ctx.arc(cs * bx, cs * by, cs * (r + add), 0, 7); } ctx.fill(); }
      ctx.fillStyle = '#ffd36b'; ctx.beginPath(); ctx.ellipse(-cs * 0.1, -cs * 0.1, cs * 0.12, cs * 0.06, -0.5, 0, 7); ctx.fill();
      ctx.fillStyle = '#fff'; for (const [bx, by] of [[0.2, -0.02], [0.05, 0.22], [-0.22, 0.05]]) { ctx.beginPath(); ctx.arc(cs * bx, cs * by, cs * 0.035, 0, 7); ctx.fill(); }
    } else if (BELT[t]) {
      drawBelt(ctx, map, x, y, cs);
    } else if (t === '(' || t === ')') {
      ctx.fillStyle = 'rgba(40,20,8,.35)'; ctx.beginPath(); ctx.arc(0, 0, cs * 0.45, 0, 7); ctx.fill();
      ctx.strokeStyle = '#e0b866'; ctx.lineWidth = cs * 0.08;
      ctx.beginPath(); ctx.arc(0, 0, cs * 0.3, 0.3, Math.PI * 1.7); ctx.stroke();
      const a = t === ')' ? Math.PI * 1.7 : 0.3, s = t === ')' ? 1 : -1;
      ctx.fillStyle = '#e0b866'; ctx.beginPath();
      const ex = Math.cos(a) * cs * 0.3, ey = Math.sin(a) * cs * 0.3;
      ctx.moveTo(ex + cs * 0.12, ey); ctx.lineTo(ex - cs * 0.12, ey); ctx.lineTo(ex, ey + s * cs * 0.15); ctx.fill();
    } else if (stopNo(t)) {
      // kulatý dřevěný stůl se stínem a číslem
      ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.arc(0, cs * 0.05, cs * 0.44, 0, 7); ctx.fill();
      const g = ctx.createRadialGradient(-cs * 0.1, -cs * 0.12, cs * 0.05, 0, 0, cs * 0.43);
      g.addColorStop(0, '#d29d63'); g.addColorStop(0.85, '#a87545'); g.addColorStop(1, '#6e431f');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, cs * 0.42, 0, 7); ctx.fill();
      ctx.strokeStyle = '#5a3418'; ctx.lineWidth = cs * 0.04; ctx.stroke();
      const num = String(stopNo(t));
      ctx.font = `${cs * (num.length > 1 ? 0.36 : 0.46)}px 'Alfa Slab One', Georgia, serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#5a3418'; ctx.fillText(num, 0, cs * 0.07); ctx.fillStyle = '#fff3d6'; ctx.fillText(num, 0, cs * 0.03);
    }
    ctx.restore();
  }
  for (const k of map.sockets || []) drawSocket(ctx, ox + (k.x + 0.5) * cs, oy + (k.y + 0.5) * cs, cs, k.charged);
  // tryska: kotel s červeným okrajem a malou šipkou směru; obláčky ukazují dosah páry až ke zdi, štítek kroky, kdy pouští páru
  const every = map.event === 'pretlak';
  for (const [x, y, d] of map.vents) {
    let n = 0, tx = x + DX[d], ty = y + DY[d];
    while (tx >= 0 && ty >= 0 && tx < map.w && ty < map.h && map.tiles[ty][tx] !== '#') { n++; tx += DX[d]; ty += DY[d]; }
    ctx.save(); ctx.translate(ox + (x + 0.5) * cs, oy + (y + 0.5) * cs);
    ctx.strokeStyle = '#ff5a3c'; ctx.lineWidth = Math.max(2, cs * 0.09); ctx.beginPath(); ctx.roundRect(-cs * 0.45, -cs * 0.45, cs * 0.9, cs * 0.9, cs * 0.12); ctx.stroke();
    ctx.rotate((d * Math.PI) / 2);
    // řada obláčků (ne souvislý pruh – ten se pletl s pásem)
    for (let i = 0; i < n * 2; i++) {
      const yy = -cs * (0.75 + i * 0.5), a = 0.34 - (0.26 * i) / Math.max(1, n * 2);
      ctx.fillStyle = `rgba(235,245,255,${a.toFixed(2)})`; ctx.beginPath(); ctx.arc((i % 2 ? 1 : -1) * cs * 0.06, yy, cs * 0.13, 0, 7); ctx.fill();
    }
    // malá šipka na okraji kotle (uvnitř pole) ukazuje směr páry
    ctx.fillStyle = '#e8f4ff'; ctx.beginPath(); ctx.moveTo(0, -cs * 0.5); ctx.lineTo(cs * 0.15, -cs * 0.28); ctx.lineTo(-cs * 0.15, -cs * 0.28); ctx.fill();
    ctx.rotate((-d * Math.PI) / 2);   // štítek vždy vodorovně
    if (cs >= 14) { ctx.fillStyle = every ? '#ffc04d' : '#ffd9cf'; ctx.font = `bold ${cs * 0.26}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(every ? '1–5' : '2·4', 0, d === 2 ? -cs * 0.12 : cs * 0.14); }
    ctx.restore();
  }
}

// prkenná podlaha hospody: dvě prkna na pole, spáry a sesazené stykové hrany
function drawPlanks(ctx, px, py, cs, x, y) {
  ctx.fillStyle = (x + y) % 2 ? '#74492a' : '#7a4f2e'; ctx.fillRect(px, py, cs, cs);
  const lw = Math.max(1, cs * 0.03);
  ctx.fillStyle = 'rgba(30,14,4,.32)'; ctx.fillRect(px, py + cs / 2 - lw / 2, cs, lw); ctx.fillRect(px, py + cs - lw, cs, lw);
  ctx.fillStyle = 'rgba(30,14,4,.22)'; ctx.fillRect(px + cs * ((x * 7 + y * 3) % 5 + 0.5) / 5, py, lw, cs / 2); ctx.fillRect(px + cs * ((x * 3 + y * 5 + 2) % 5 + 0.5) / 5, py + cs / 2, lw, cs / 2);
  ctx.fillStyle = 'rgba(255,220,170,.06)'; ctx.fillRect(px, py + cs * 0.12, cs, lw); ctx.fillRect(px, py + cs * 0.62, cs, lw);
}
// cihlový podstavec kotle (souřadnice od středu pole)
function drawBricks(ctx, cs) {
  ctx.fillStyle = '#8c3f2b'; ctx.fillRect(-cs / 2, -cs / 2, cs, cs);
  ctx.fillStyle = '#4d1f14'; const lw = Math.max(1, cs * 0.035);
  for (let i = 0; i < 4; i++) {
    const yy = -cs / 2 + (i * cs) / 4; ctx.fillRect(-cs / 2, yy, cs, lw);
    for (let j = 0; j < 3; j++) ctx.fillRect(-cs / 2 + ((j + (i % 2 ? 0.5 : 0)) * cs) / 2.5, yy, lw, cs / 4);
  }
}

// zásuvka s energií: nabitá svítí žlutě s bleskem, vybitá je šedá
function drawSocket(ctx, x, y, cs, charged) {
  ctx.save(); ctx.translate(x, y);
  if (charged) { ctx.fillStyle = 'rgba(255,214,64,.25)'; ctx.beginPath(); ctx.arc(0, 0, cs * 0.48, 0, 7); ctx.fill(); }
  ctx.fillStyle = charged ? '#3b2a18' : '#2a1d12'; ctx.strokeStyle = charged ? '#f4c95d' : '#6b5238'; ctx.lineWidth = cs * 0.06;
  ctx.beginPath(); ctx.roundRect(-cs * 0.32, -cs * 0.32, cs * 0.64, cs * 0.64, cs * 0.14); ctx.fill(); ctx.stroke();
  ctx.fillStyle = charged ? '#ffd640' : '#6b5238';
  ctx.beginPath(); ctx.moveTo(cs * 0.05, -cs * 0.24); ctx.lineTo(-cs * 0.13, cs * 0.04); ctx.lineTo(-cs * 0.01, cs * 0.04); ctx.lineTo(-cs * 0.06, cs * 0.24); ctx.lineTo(cs * 0.14, -cs * 0.05); ctx.lineTo(cs * 0.02, -cs * 0.05); ctx.closePath(); ctx.fill();
  ctx.restore();
}

// pás: rovný úsek, zatáčka (oblouk – robot jede dál, NEotočí se) a konec pásu (pruhy v barvě pásu – tady robota vysype)
function beltAt(map, x, y) { const t = x < 0 || y < 0 || x >= map.w || y >= map.h ? null : map.tiles[y][x]; return t && BELT[t] ? BELT[t] : null; }
function drawBelt(ctx, map, x, y, cs) {
  const [d, fast] = BELT[map.tiles[y][x]], back = (d + 2) % 4;
  // odkud na pole pás přivádí (sousední pás, který míří sem)
  const feeds = [0, 1, 2, 3].filter((k) => k !== d && (beltAt(map, x + DX[k], y + DY[k]) || [])[0] === (k + 2) % 4);
  const side = feeds.filter((k) => k !== back), behind = feeds.includes(back);
  const next = beltAt(map, x + DX[d], y + DY[d]), end = !next || next[0] === back;
  const bg = fast ? '#3d2410' : '#2d2a27', track = fast ? '#6a3f18' : '#4a443d', ink = fast ? '#ffc35a' : '#e8dcc0';
  ctx.fillStyle = bg; ctx.fillRect(-cs / 2, -cs / 2, cs, cs);
  const chev = (px, py, ang, sc = 1) => {
    ctx.save(); ctx.translate(px, py); ctx.rotate(ang); ctx.fillStyle = ink;
    for (const off of fast ? [-0.13, 0.13] : [0]) { ctx.beginPath(); ctx.moveTo(0, (off - 0.16) * cs * sc); ctx.lineTo(cs * 0.22 * sc, (off + 0.08) * cs * sc); ctx.lineTo(-cs * 0.22 * sc, (off + 0.08) * cs * sc); ctx.fill(); }
    ctx.restore();
  };
  const curve = (k) => { // oblouk ze strany k do směru d
    const cx = (DX[k] + DX[d]) * cs / 2, cy = (DY[k] + DY[d]) * cs / 2;
    const a1 = Math.atan2(DY[k] * cs / 2 - cy, DX[k] * cs / 2 - cx), a2 = Math.atan2(DY[d] * cs / 2 - cy, DX[d] * cs / 2 - cx);
    let diff = a2 - a1; while (diff > Math.PI) diff -= 2 * Math.PI; while (diff <= -Math.PI) diff += 2 * Math.PI;
    ctx.strokeStyle = track; ctx.lineWidth = cs * 0.56; ctx.beginPath(); ctx.arc(cx, cy, cs / 2, a1, a2, diff < 0); ctx.stroke();
    return { cx, cy, mid: a1 + diff / 2, diff };
  };
  if (side.length && !behind) {
    // zatáčka: oblouk(y) a šipka po oblouku
    ctx.save(); ctx.beginPath(); ctx.rect(-cs / 2, -cs / 2, cs, cs); ctx.clip();
    for (const k of side) curve(k);
    for (const k of side) {
      const cx = (DX[k] + DX[d]) * cs / 2, cy = (DY[k] + DY[d]) * cs / 2, mid = Math.atan2(-cy, -cx), cc = { cx, cy, mid }, px = cc.cx + Math.cos(cc.mid) * cs / 2, py = cc.cy + Math.sin(cc.mid) * cs / 2;
      chev(px, py, Math.atan2(DY[d] - DY[k], DX[d] - DX[k]) + Math.PI / 2, 0.9);
    }
    ctx.restore();
  } else {
    // rovně (případně s přítokem z boku)
    ctx.save(); ctx.beginPath(); ctx.rect(-cs / 2, -cs / 2, cs, cs); ctx.clip();
    for (const k of side) curve(k);
    ctx.restore();
    ctx.save(); ctx.rotate((d * Math.PI) / 2); ctx.fillStyle = track; ctx.fillRect(-cs * 0.28, -cs / 2, cs * 0.56, cs); ctx.restore();
    chev(0, 0, (d * Math.PI) / 2);
  }
  if (end) {
    // konec pásu: pruhy v barvě pásu na výstupní hraně (žlutá by vypadala jako zeď)
    ctx.save(); ctx.rotate((d * Math.PI) / 2); ctx.beginPath(); ctx.rect(-cs / 2, -cs / 2, cs, cs * 0.16); ctx.clip();
    ctx.fillStyle = ink; ctx.fillRect(-cs / 2, -cs / 2, cs, cs * 0.16);
    ctx.fillStyle = bg; for (let i = -6; i < 6; i++) { ctx.beginPath(); ctx.moveTo(i * cs * 0.16, -cs / 2); ctx.lineTo(i * cs * 0.16 + cs * 0.08, -cs / 2); ctx.lineTo(i * cs * 0.16 + cs * 0.24, -cs * 0.34); ctx.lineTo(i * cs * 0.16 + cs * 0.16, -cs * 0.34); ctx.fill(); }
    ctx.restore();
  }
}

// personalizace robota (volí si hráč v garáži; barvu losuje tablet)
const LOOK = {
  hats: ['Nic', 'Kšiltovka', 'Korunka', 'Kulich', 'Rohy', 'Anténa', 'Pivní pěna', 'Cylindr',
    'Svatozář', 'Kovbojský klobouk', 'Kuchařská čepice', 'Mašle', 'Helma', 'Párty čepička', 'Kytka', 'Půllitr'],
  faces: ['Klidný', 'Naštvaný', 'Ospalý', 'Brýle', 'Pirát', 'Šťastný', 'Překvapený', 'Mrká', 'Knír', 'Zamilovaný'],
  quips: ['Na zdraví!', 'Uhni!', 'To nebyla moje vina!', 'Ještě jedno!', 'Kdo to tu rozlil?', 'Pozor, jedu!', 'Hups…', 'Platím!', 'Jsem tu první!', 'Bez komentáře.',
    'Další rundu!', 'Mám žízeň!', 'Já nic, já muzikant.', 'Sorry jako!', 'To se vypije.', 'Kde je pípa?', 'Ťuk!', 'Ještě nezavírejte!', 'Hlavně klid.', 'Pivo nebo život!'],
};
// vlastní hláška = poslední položka výběru (quip === LOOK.quips.length), text v look.own
const OWN_MAX = 24;
const cleanOwn = (s) => [...(typeof s === 'string' ? s : '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trimStart()].slice(0, OWN_MAX).join('');
function cleanLook(l) {
  const n = (v, max) => (Number.isInteger(v) && v >= 0 && v < max ? v : 0);
  l = l && typeof l === 'object' ? l : {};
  return { hat: n(l.hat, LOOK.hats.length), face: n(l.face, LOOK.faces.length), quip: n(l.quip, LOOK.quips.length + 1), own: cleanOwn(l.own).trim() };
}
// text hlášky robota; prázdná vlastní = žádná bublina
const quipText = (l) => (l.quip === LOOK.quips.length ? l.own || '' : LOOK.quips[l.quip] || '');

// robot: tělo se otáčí podle směru, obličej a doplněk zůstávají rovně; bez look se kreslí písmeno label
function drawRobot(ctx, x, y, dir, cs, color, label, alpha = 1, look = null, noArrow = false) {   // noArrow: garáž a lobby (šipka by zakryla klobouk)
  const D = '#05070f';
  ctx.save(); ctx.globalAlpha = alpha; ctx.translate(x, y); ctx.rotate((dir * Math.PI) / 2);
  ctx.fillStyle = color; ctx.strokeStyle = D; ctx.lineWidth = cs * 0.05;
  ctx.beginPath(); ctx.roundRect(-cs * 0.32, -cs * 0.28, cs * 0.64, cs * 0.6, cs * 0.1); ctx.fill(); ctx.stroke();
  ctx.rotate((-dir * Math.PI) / 2);
  if (!look) {
    ctx.fillStyle = D; ctx.font = `bold ${cs * 0.34}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label, 0, cs * 0.03);
  } else {
    drawFace(ctx, cs, look.face, dir);
    drawHat(ctx, cs, look.hat, color);
  }
  // směr jízdy: výrazná šipka v barvě robota s bílým okrajem před robotem, kreslí se až nakonec (nezakryje ji klobouk)
  if (noArrow) { ctx.restore(); return; }
  ctx.rotate((dir * Math.PI) / 2);
  ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(0, -cs * 0.66); ctx.lineTo(cs * 0.21, -cs * 0.4); ctx.lineTo(0, -cs * 0.46); ctx.lineTo(-cs * 0.21, -cs * 0.4); ctx.closePath();
  ctx.strokeStyle = D; ctx.lineWidth = cs * 0.12; ctx.stroke();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = cs * 0.05; ctx.stroke();
  ctx.fillStyle = color; ctx.fill();
  ctx.restore();
}

function drawFace(ctx, cs, face, dir) {
  const D = '#05070f', ey = -cs * 0.02, ex = cs * 0.13, er = cs * 0.085;
  const lx = DX[Math.round(dir) % 4 >= 0 ? Math.round(dir) % 4 : 0] * er * 0.45, ly = DY[Math.round(dir) % 4 >= 0 ? Math.round(dir) % 4 : 0] * er * 0.45;
  const eye = (cx, open = 1) => {
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(cx, ey, er, er * open, 0, 0, 7); ctx.fill();
    if (open > 0.4) { ctx.fillStyle = D; ctx.beginPath(); ctx.arc(cx + lx, ey + ly * open, er * 0.5, 0, 7); ctx.fill(); }
  };
  ctx.strokeStyle = D; ctx.lineWidth = cs * 0.045; ctx.lineCap = 'round';
  const happy = (cx) => { ctx.beginPath(); ctx.arc(cx, ey + er * 0.5, er * 0.85, Math.PI + 0.35, -0.35); ctx.stroke(); };   // zavřené veselé oko ^
  const heart = (cx) => { const r = er * 0.62, y0 = ey - er * 0.15; ctx.fillStyle = '#ff3b5c'; ctx.beginPath(); ctx.arc(cx - r * 0.55, y0, r * 0.6, Math.PI, 0); ctx.arc(cx + r * 0.55, y0, r * 0.6, Math.PI, 0); ctx.lineTo(cx, y0 + r * 1.25); ctx.closePath(); ctx.fill(); ctx.lineWidth = cs * 0.025; ctx.stroke(); ctx.lineWidth = cs * 0.045; };
  if (face === 5) { happy(-ex); happy(ex); }
  else if (face === 6) { // překvapený: velké oči a zvednuté obočí
    const o = er; ctx.fillStyle = '#fff'; for (const cx of [-ex, ex]) { ctx.beginPath(); ctx.arc(cx, ey, o * 1.15, 0, 7); ctx.fill(); ctx.fillStyle = D; ctx.beginPath(); ctx.arc(cx, ey, o * 0.4, 0, 7); ctx.fill(); ctx.fillStyle = '#fff'; }
    ctx.beginPath(); ctx.arc(-ex, ey - er * 0.6, er * 1.1, Math.PI + 0.7, -0.7); ctx.moveTo(ex + er * 0.85, ey - er * 1.5); ctx.arc(ex, ey - er * 0.6, er * 1.1, Math.PI + 0.7, -0.7); ctx.stroke();
  } else if (face === 7) { happy(-ex); eye(ex); }   // mrká
  else if (face === 9) { heart(-ex); heart(ex); }   // zamilovaný
  else if (face === 3) { // brýle
    eye(-ex); eye(ex);
    ctx.beginPath(); ctx.arc(-ex, ey, er * 1.35, 0, 7); ctx.moveTo(ex + er * 1.35, ey); ctx.arc(ex, ey, er * 1.35, 0, 7); ctx.moveTo(-ex + er * 1.35, ey); ctx.lineTo(ex - er * 1.35, ey); ctx.stroke();
  } else if (face === 4) { // pirát
    eye(ex);
    ctx.fillStyle = D; ctx.beginPath(); ctx.arc(-ex, ey, er * 1.25, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-cs * 0.32, -cs * 0.2); ctx.lineTo(cs * 0.3, -cs * 0.1); ctx.stroke();
  } else if (face === 2) { // ospalý
    eye(-ex, 0.35); eye(ex, 0.35);
    ctx.beginPath(); ctx.moveTo(-ex - er, ey - er * 0.35); ctx.lineTo(-ex + er, ey - er * 0.35); ctx.moveTo(ex - er, ey - er * 0.35); ctx.lineTo(ex + er, ey - er * 0.35); ctx.stroke();
  } else {
    eye(-ex); eye(ex);
    if (face === 1) { // naštvaný – obočí
      ctx.lineWidth = cs * 0.06; ctx.beginPath(); ctx.moveTo(-ex - er, ey - er * 1.7); ctx.lineTo(-ex + er, ey - er * 0.9); ctx.moveTo(ex + er, ey - er * 1.7); ctx.lineTo(ex - er, ey - er * 0.9); ctx.stroke();
    }
  }
  // pusa
  ctx.lineWidth = cs * 0.045; ctx.beginPath();
  if (face === 1) { ctx.moveTo(-cs * 0.1, cs * 0.2); ctx.lineTo(cs * 0.1, cs * 0.2); }
  else if (face === 2) ctx.arc(0, cs * 0.19, cs * 0.04, 0, 7);
  else if (face === 5) { ctx.moveTo(-cs * 0.13, cs * 0.12); ctx.arc(0, cs * 0.12, cs * 0.13, 0, Math.PI); ctx.closePath(); ctx.fillStyle = D; ctx.fill(); }   // široký úsměv
  else if (face === 6) { ctx.moveTo(cs * 0.06, cs * 0.2); ctx.arc(0, cs * 0.2, cs * 0.06, 0, 7); ctx.fillStyle = D; ctx.fill(); }   // „ó“
  else if (face === 8) {   // knír a pod ním malý úsměv
    ctx.fillStyle = D;
    for (const s of [-1, 1]) { ctx.moveTo(0, cs * 0.12); ctx.quadraticCurveTo(s * cs * 0.1, cs * 0.06, s * cs * 0.2, cs * 0.12); ctx.quadraticCurveTo(s * cs * 0.12, cs * 0.17, 0, cs * 0.15); }
    ctx.fill(); ctx.beginPath(); ctx.arc(0, cs * 0.17, cs * 0.05, 0.4, Math.PI - 0.4);
  }
  else ctx.arc(0, cs * 0.12, cs * 0.1, 0.35, Math.PI - 0.35);
  ctx.stroke();
}

function drawHat(ctx, cs, hat, color) {
  const D = '#05070f', top = -cs * 0.28;
  ctx.strokeStyle = D; ctx.lineWidth = cs * 0.04;
  const shape = (fill, f) => { ctx.fillStyle = fill; ctx.beginPath(); f(); ctx.fill(); ctx.stroke(); };
  if (hat === 1) { // kšiltovka
    shape('#2f6fe4', () => { ctx.arc(-cs * 0.02, top, cs * 0.2, Math.PI, 0); ctx.closePath(); });
    shape('#2f6fe4', () => ctx.roundRect(cs * 0.1, top - cs * 0.04, cs * 0.26, cs * 0.06, cs * 0.03));
  } else if (hat === 2) { // korunka
    shape('#ffd23f', () => { ctx.moveTo(-cs * 0.2, top); ctx.lineTo(-cs * 0.22, top - cs * 0.24); ctx.lineTo(-cs * 0.1, top - cs * 0.1); ctx.lineTo(0, top - cs * 0.28); ctx.lineTo(cs * 0.1, top - cs * 0.1); ctx.lineTo(cs * 0.22, top - cs * 0.24); ctx.lineTo(cs * 0.2, top); ctx.closePath(); });
  } else if (hat === 3) { // kulich
    shape('#e8414f', () => { ctx.arc(0, top, cs * 0.22, Math.PI, 0); ctx.closePath(); });
    shape('#fff', () => ctx.roundRect(-cs * 0.25, top - cs * 0.04, cs * 0.5, cs * 0.08, cs * 0.04));
    shape('#fff', () => ctx.arc(0, top - cs * 0.25, cs * 0.08, 0, 7));
  } else if (hat === 4) { // rohy
    for (const s of [-1, 1]) shape('#f3ead2', () => { ctx.moveTo(s * cs * 0.14, top + cs * 0.02); ctx.quadraticCurveTo(s * cs * 0.34, top - cs * 0.06, s * cs * 0.36, top - cs * 0.3); ctx.quadraticCurveTo(s * cs * 0.22, top - cs * 0.12, s * cs * 0.04, top + cs * 0.02); ctx.closePath(); });
  } else if (hat === 5) { // anténa
    ctx.strokeStyle = '#c9d2e3'; ctx.lineWidth = cs * 0.05; ctx.beginPath(); ctx.moveTo(cs * 0.12, top); ctx.lineTo(cs * 0.2, top - cs * 0.26); ctx.stroke(); ctx.strokeStyle = D;
    ctx.lineWidth = cs * 0.04; shape('#ff5a6b', () => ctx.arc(cs * 0.2, top - cs * 0.3, cs * 0.08, 0, 7));
  } else if (hat === 6) { // pivní pěna
    const foam = [[-0.18, 0.11], [-0.04, 0.14], [0.12, 0.12], [0.24, 0.08]];
    for (const [fill, add] of [[D, 0.03], ['#fff8e6', 0]]) { ctx.fillStyle = fill; ctx.beginPath(); for (const [dx, r] of foam) { ctx.moveTo(cs * (dx + r + add), top - cs * 0.02); ctx.arc(cs * dx, top - cs * 0.02, cs * (r + add), 0, 7); } ctx.fill(); }
  } else if (hat === 7) { // cylindr
    shape('#1d1f2b', () => ctx.roundRect(-cs * 0.15, top - cs * 0.34, cs * 0.3, cs * 0.32, cs * 0.03));
    shape('#1d1f2b', () => ctx.roundRect(-cs * 0.26, top - cs * 0.05, cs * 0.52, cs * 0.07, cs * 0.03));
    ctx.fillStyle = color; ctx.fillRect(-cs * 0.15, top - cs * 0.12, cs * 0.3, cs * 0.05);
  } else if (hat === 8) { // svatozář
    ctx.lineWidth = cs * 0.09; ctx.beginPath(); ctx.ellipse(0, top - cs * 0.16, cs * 0.21, cs * 0.065, 0, 0, 7); ctx.stroke();
    ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = cs * 0.045; ctx.stroke(); ctx.strokeStyle = D; ctx.lineWidth = cs * 0.04;
  } else if (hat === 9) { // kovbojský klobouk
    shape('#9a6332', () => ctx.roundRect(-cs * 0.16, top - cs * 0.27, cs * 0.32, cs * 0.26, [cs * 0.1, cs * 0.1, 0, 0]));
    shape('#9a6332', () => { ctx.moveTo(-cs * 0.38, top - cs * 0.1); ctx.quadraticCurveTo(0, top + cs * 0.06, cs * 0.38, top - cs * 0.1); ctx.quadraticCurveTo(0, top - cs * 0.01, -cs * 0.38, top - cs * 0.1); ctx.closePath(); });
    ctx.fillStyle = '#4a2b14'; ctx.fillRect(-cs * 0.16, top - cs * 0.1, cs * 0.32, cs * 0.05);
  } else if (hat === 10) { // kuchařská čepice
    shape('#fff', () => { ctx.arc(-cs * 0.11, top - cs * 0.2, cs * 0.1, 0, 7); ctx.moveTo(cs * 0.21, top - cs * 0.2); ctx.arc(cs * 0.11, top - cs * 0.2, cs * 0.1, 0, 7); ctx.moveTo(cs * 0.12, top - cs * 0.27); ctx.arc(0, top - cs * 0.27, cs * 0.12, 0, 7); });
    shape('#fff', () => ctx.roundRect(-cs * 0.17, top - cs * 0.17, cs * 0.34, cs * 0.17, cs * 0.03));
  } else if (hat === 11) { // mašle
    for (const s of [-1, 1]) shape('#e8414f', () => { ctx.moveTo(0, top - cs * 0.07); ctx.lineTo(s * cs * 0.22, top - cs * 0.2); ctx.lineTo(s * cs * 0.22, top + cs * 0.04); ctx.closePath(); });
    shape('#e8414f', () => ctx.arc(0, top - cs * 0.07, cs * 0.06, 0, 7));
  } else if (hat === 12) { // stavební helma
    shape('#ffc21a', () => { ctx.arc(0, top - cs * 0.01, cs * 0.24, Math.PI, 0); ctx.closePath(); });
    shape('#ffc21a', () => ctx.roundRect(-cs * 0.32, top - cs * 0.04, cs * 0.64, cs * 0.06, cs * 0.03));
    shape('#ffc21a', () => ctx.roundRect(-cs * 0.04, top - cs * 0.26, cs * 0.08, cs * 0.22, cs * 0.03));
  } else if (hat === 13) { // párty čepička (nakřivo, ať se neplete se šipkou směru)
    shape('#b04ae0', () => { ctx.moveTo(-cs * 0.17, top); ctx.lineTo(cs * 0.17, top - cs * 0.02); ctx.lineTo(cs * 0.12, top - cs * 0.34); ctx.closePath(); });
    ctx.fillStyle = '#ffd23f'; for (const [dx, dy] of [[-0.06, -0.06], [0.07, -0.1], [0.05, -0.2]]) { ctx.beginPath(); ctx.arc(cs * dx, top + cs * dy, cs * 0.03, 0, 7); ctx.fill(); }
    shape('#ffd23f', () => ctx.arc(cs * 0.12, top - cs * 0.36, cs * 0.06, 0, 7));
  } else if (hat === 14) { // kytka za uchem
    const fx = cs * 0.2, fy = top - cs * 0.04;
    for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; shape('#ff8fc8', () => ctx.arc(fx + Math.cos(a) * cs * 0.08, fy + Math.sin(a) * cs * 0.08, cs * 0.06, 0, 7)); }
    shape('#ffd23f', () => ctx.arc(fx, fy, cs * 0.05, 0, 7));
  } else if (hat === 15) { // půllitr na hlavě
    ctx.lineWidth = cs * 0.05; ctx.beginPath(); ctx.arc(cs * 0.13, top - cs * 0.13, cs * 0.07, -1.3, 1.3); ctx.stroke(); ctx.lineWidth = cs * 0.04;
    shape('#f2b632', () => ctx.roundRect(-cs * 0.13, top - cs * 0.26, cs * 0.25, cs * 0.26, cs * 0.03));
    const foam = [[-0.09, 0.06], [0, 0.07], [0.08, 0.06]];
    for (const [fill, add] of [[D, 0.025], ['#fff8e6', 0]]) { ctx.fillStyle = fill; ctx.beginPath(); for (const [dx, r] of foam) { ctx.moveTo(cs * (dx + r + add), top - cs * 0.27); ctx.arc(cs * dx, top - cs * 0.27, cs * (r + add), 0, 7); } ctx.fill(); }
  }
}

// bublina s hláškou nad robotem
// řádek odhalení programu: jméno a 5 karet (ikony), tablet i mobil
function revealRow(name, color, cards, top) {
  const cs = cards.length ? cards.map((k) => (k ? `<i title="${esc(CARD_TYPES[k].name)}">${CARD_TYPES[k].icon}</i>` : '<i>·</i>')).join('') : '<span class="sub">odstávka</span>';
  return `<div class="rvRow ${top ? 'top' : ''}"><span class="dot" style="background:${color}"></span><b>${esc(name)}</b><span class="rvCards">${cs}</span></div>`;
}

function drawBubble(ctx, x, y, cs, text, alpha = 1) {
  const fs = Math.max(13, cs * 0.38);
  ctx.save(); ctx.globalAlpha = alpha; ctx.font = `bold ${fs}px system-ui`;
  let w = ctx.measureText(text).width + fs, f = fs;
  if (w > ctx.canvas.width - 8) { f = fs * (ctx.canvas.width - 8) / w; ctx.font = `bold ${f}px system-ui`; w = ctx.measureText(text).width + f; }   // dlouhá vlastní hláška se zmenší
  const h = fs * 1.6, bx = Math.max(w / 2 + 4, Math.min(ctx.canvas.width - w / 2 - 4, x)), by = Math.max(h + 4, y - cs * 0.7);
  ctx.fillStyle = '#fff6dd'; ctx.strokeStyle = '#05070f'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(bx - w / 2, by - h, w, h, h / 2); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - fs * 0.3, by - 1); ctx.lineTo(x, by + fs * 0.5); ctx.lineTo(x + fs * 0.3, by - 1); ctx.fill();
  ctx.fillStyle = '#05070f'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, bx, by - h / 2);
  ctx.restore();
}

// výčep (místo nakládky ve Směně)
function drawBar(ctx, x, y, cs) {
  ctx.fillStyle = 'rgba(255,192,77,.18)'; ctx.fillRect(x - cs / 2 + 2, y - cs / 2 + 2, cs - 4, cs - 4);
  ctx.fillStyle = '#ffc04d'; ctx.fillRect(x - cs * 0.14, y - cs * 0.12, cs * 0.24, cs * 0.3);
  ctx.fillStyle = '#fff6dd'; ctx.fillRect(x - cs * 0.16, y - cs * 0.2, cs * 0.28, cs * 0.09);
  ctx.strokeStyle = '#ffc04d'; ctx.lineWidth = cs * 0.05; ctx.beginPath(); ctx.arc(x + cs * 0.13, y + cs * 0.03, cs * 0.08, -1.4, 1.4); ctx.stroke();
}

function drawRing(ctx, x, y, cs, color, label) {
  ctx.strokeStyle = color; ctx.lineWidth = cs * 0.1; ctx.beginPath(); ctx.arc(x, y, cs * 0.55, 0, 7); ctx.stroke();
  if (label) { ctx.fillStyle = color; ctx.font = `bold ${cs * 0.3}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label, x + cs * 0.42, y - cs * 0.42); }
}

// sud: kovový pivní sud (stříbrný válec s obručemi a narážecí hlavou) – odlišný od měděných kotlů
function drawKeg(ctx, x, y, cs) {
  const g = ctx.createLinearGradient(x - cs * 0.28, 0, x + cs * 0.28, 0);
  g.addColorStop(0, '#8d97a6'); g.addColorStop(0.45, '#f2f5fa'); g.addColorStop(1, '#7d8796');
  ctx.fillStyle = g; ctx.strokeStyle = '#2b3240'; ctx.lineWidth = cs * 0.04;
  ctx.beginPath(); ctx.roundRect(x - cs * 0.27, y - cs * 0.3, cs * 0.54, cs * 0.62, cs * 0.08); ctx.fill(); ctx.stroke();
  ctx.lineWidth = cs * 0.06; ctx.beginPath();
  for (const k of [-0.12, 0.14]) { ctx.moveTo(x - cs * 0.27, y + cs * k); ctx.lineTo(x + cs * 0.27, y + cs * k); }
  ctx.stroke();
  ctx.fillStyle = '#2b3240'; ctx.beginPath(); ctx.roundRect(x - cs * 0.1, y - cs * 0.38, cs * 0.2, cs * 0.1, cs * 0.03); ctx.fill();
}

function homeInit() {
  const code = (new URLSearchParams(location.search).get('j') || '').toUpperCase();
  $('joinCode').value = code || sessionStorage.getItem('pivovar-join') || '';   // po obnovení mobilu zůstane kód hry
  $('joinName').value = localStorage.getItem('pivovar-name') || '';
  $('btnHost').onclick = () => { keepAwake(); Host.start(); };
  $('btnJoin').onclick = () => {
    const c = $('joinCode').value.trim().toUpperCase(), n = $('joinName').value.trim();
    if (c.length !== 4) return ($('homeMsg').textContent = 'Kód hry má 4 písmena.');
    if (!n) return ($('homeMsg').textContent = 'Napiš svoje jméno.');
    localStorage.setItem('pivovar-name', n); sessionStorage.setItem('pivovar-join', c); keepAwake(); Client.start(c, n);
  };
  if (code) { $('btnHost').classList.add('hidden'); $('joinName').focus(); }
  if (code && sessionStorage.getItem('pivovar-autojoin') && $('joinName').value) { sessionStorage.removeItem('pivovar-autojoin'); $('btnJoin').click(); }   // po obnovení kvůli nové verzi
  else if (sessionStorage.getItem('pivovar-save')) $('btnHost').textContent = '↩ Pokračovat v rozehrané hře (tablet)';   // po obnovení tabletu je hned vidět, že hra běží
  if (typeof Peer === 'undefined') $('homeMsg').textContent = 'Nenačetla se knihovna PeerJS – je zařízení online?';
}
window.addEventListener('DOMContentLoaded', homeInit);

// Pivo na stůl! – stručná pravidla s obrázky herních prvků (lobby na tabletu). Autor: KSWDZA_AI
'use strict';

const Napoveda = (() => {
  // obrázek prvku = malý výřez plánu nakreslený stejnými funkcemi jako hra
  const CS = 40;
  function tileImg(rows, extra = {}) {
    const tiles = rows.map((r) => r.split('')), w = tiles[0].length, h = tiles.length;
    const cv = document.createElement('canvas');
    cv.width = w * CS * 2; cv.height = h * CS * 2; cv.style.width = w * CS + 'px'; cv.style.height = h * CS + 'px';
    const ctx = cv.getContext('2d'); ctx.scale(2, 2);
    const map = { w, h, tiles, vents: extra.vents || [], sockets: extra.sockets || [] };
    drawBoard(ctx, map, 0, 0, CS);
    const c = (x) => (x + 0.5) * CS;
    if (extra.bar) for (const [x, y] of extra.bar) drawBar(ctx, c(x), c(y), CS);
    if (extra.ring) { const [x, y, col, lbl] = extra.ring; drawRing(ctx, c(x), c(y), CS * 0.8, col, lbl); }
    if (extra.keg) for (const [x, y] of extra.keg) drawKeg(ctx, c(x), c(y), CS);
    if (extra.robot) for (const [x, y, d, col, look] of extra.robot) drawRobot(ctx, c(x), c(y), d, CS, col, '', 1, look || { hat: 1, face: 0, quip: -1 });
    if (extra.spray) { const [x1, y1, x2] = extra.spray; ctx.strokeStyle = COLORS[0]; ctx.lineWidth = CS * 0.12; ctx.globalAlpha = 0.7; ctx.beginPath(); ctx.moveTo(c(x1) + CS * 0.3, c(y1)); ctx.lineTo(c(x2), c(y1)); ctx.stroke(); ctx.globalAlpha = 1; }
    return cv;
  }

  // prvky plánu: [název, popis, rows, extra]
  const ELEMENTS = [
    ['Robot', 'Tvůj robot. Bílá šipka ukazuje, kam robot míří (vpřed). Robot strčí robota nebo sud před sebou, i celou řadu. Shodí-li tak někoho, počítá se to tomu, kdo strkal.', ['..'], { robot: [[0, 0, 1, COLORS[1]]], keg: [[1, 0]] }],
    ['Zastávka', 'Závod: projeď je popořadě, stačí přes ni přejet (i na pásu). Kdo spadne, vrací se na poslední projetou. Kdo na ní skončí kolo, opraví 1 poškození.', ['1']],
    ['Zásuvka ⚡', 'Průjezd nabitou (žlutou) = +1 energie. Znovu se nabije za 2 kola. Kdo na ní skončí kolo (nabité i vybité), dostane ještě +1 energii a opraví 1 – zastavit na nabité zásuvce tedy dá +2.', ['..'], { sockets: [{ x: 0, y: 0, charged: true }, { x: 1, y: 0, charged: false }] }],
    ['Kotel', 'Zeď. Neprojedeš ani nestrčíš.', ['#']],
    ['Kotel s tryskou', 'Kotel je pevný jako zeď (projet nejde, náhled ukáže ✋). Pára vyrazí jen po 2. a 4. kroku (štítek 2·4), až k nejbližší zdi nebo sudu (sud páru zastaví). První robot v cestě dostane 1 poškození. Při události Přetlak vyrazí po každém kroku (štítek 1–5). Na start ani na zastávku nikdy nemíří.', ['#..'], { vents: [[0, 0, 1]] }],
    ['Sklep', 'Kdo sem vjede nebo vyjede z plánu, spadne: +2 poškození (kdyby tím mělo 10, počítá se to jako rozpad – vrátí se s poškozením 2) a do konce kola je mimo hru. Další kolo začne na poslední projeté zastávce (nebo na startu), bez zamčených kroků (restart). Směr si vybereš na mobilu, výchozí je k další zastávce (ne do sklepa ani do zdi). Za každý pád dostaneš do ruky červenou kartu 🎲.', ['O']],
    ['Rozlité pivo', 'Kdo na louži zastaví po pohybu, sklouzne o pole dál ve směru jízdy. Když sklouzne na další louži, klouže dál.', ['~']],
    ['Pás', 'Po každém kroku posune robota (i sud) o 1 pole. Robota neotočí.', ['>>>']],
    ['Rychlý pás', 'Posune o 2 pole (jednou samostatně, podruhé s ostatními pásy).', ['RRR']],
    ['Zatáčka pásu', 'Oblouk = pás pokračuje jinam a veze robota dál. Robot se přitom neotočí.', ['>v', '.v']],
    ['Konec pásu', 'Pruhy na kraji = tady pás robota vysype na další pole.', ['>>.']],
    ['Točny', 'Po každém kroku otočí robota o 90° doleva nebo doprava.', ['()']],
    ['Sud', 'Překážka, kterou jde strčit. Pásy ho vezou, ve sklepě zmizí.', ['.'], { keg: [[0, 0]] }],
    ['Pivní pistole robota', 'Jen v Závodě: po každém kroku vystřelí dopředu na 3 pole – i do spoluhráčů, nechtěně. Zásah = 1 poškození. Na mobilu ukáže 🎯, koho můžeš cestou zasáhnout.', ['....'], { robot: [[0, 0, 1, COLORS[0]]], spray: [0, 0, 3] }],
  ];

  const HTML = `
  <div class="rulesBox">
    <div class="row" style="justify-content:space-between;align-items:center"><h2 style="margin:0">📖 Pivo na stůl!</h2><button id="rulesClose">Zavřít</button></div>

    <h2 class="part">🚀 Jak spustit</h2>
    <ol>
      <li><b>Tablet:</b> otevři <b>dominikzaoral.github.io/pivo-na-stul</b> a ťukni na <b>Tohle je herní plán (tablet)</b>. Tablet ukáže QR kód a kód hry. Polož ho doprostřed stolu, ať na něj všichni vidí.</li>
      <li><b>Mobily (2–6 hráčů):</b> naskenujte QR kód, nebo otevřete stejnou stránku, zadejte kód hry a jméno a ťukněte na <b>Připojit robota</b>.</li>
      <li><b>Garáž na mobilu:</b> vyber barvu, vzhled a hlášku robota a ťukni na <b>Připraven</b>. Barva se tím ostatním zamkne (🔒).</li>
      <li><b>Tablet:</b> vyber velikost plánu, plán, počet zastávek (1–10) a zpestření. Pak <b>Start</b>.</li>
      <li><b>Celá obrazovka:</b> tlačítko <b>⛶</b> skryje lištu prohlížeče (na tabletu i na mobilu). <b>📲 Nainstalovat</b> přidá hru na plochu jako aplikaci, která pak běží přes celou obrazovku. Na iPhonu a iPadu: Safari → Sdílet → Přidat na plochu.</li>
    </ol>

    <h2 class="part">🎯 O co jde</h2>
    <ul>
      <li>Každý řídí robota-číšníka v hospodě. <b>Cíl: projet zastávky popořadě 1 → 2 → … jako první.</b> Stačí přes zastávku přejet.</li>
      <li>Robota neřídíš živě. Každé kolo na mobilu <b>tajně složíš program z 5 kroků</b> z karet. Pak všichni roboti jedou naráz krok po kroku na tabletu.</li>
      <li>Plány se kříží: roboti se strkají, shazují se do sklepa, vezou je pásy a zasahuje je pára a pivní pistole.</li>
      <li><b>Kolo:</b> 🛒 obchod → 🃏 programování → 🤖 jízda. Opakuje se, dokud někdo nedojede.</li>
    </ul>

    <h2 class="part">📖 Pravidla</h2>

    <h3>Kolo</h3>
    <ol>
      <li><b>Obchod:</b> kdo nemá ani 1 ⚡, dostane spropitné +1 ⚡. Hráči kupují od nejchudšího (při shodě náhodně) vylepšení za energii ⚡ (nebo nic), každý má 30 s. Kdo si nemůže nic z nabídky koupit ani použít, je přeskočen (u jména „nic“); komu vyprší čas, má u jména „čas“. Nabídka je společná: co si někdo koupí, z nabídky zmizí i ostatním. Po posledním hráči začne za 2 s programování.</li>
      <li><b>Programování:</b> z karet v ruce poskládej na mobilu 5 kroků. Karty nikomu neukazuj, jen o nich mluv. Jakmile má polovina hotovo, běží 45 s. Když čas vyprší, tvoje rozložené karty zůstanou a prázdné kroky se doplní náhodně.</li>
      <li><b>Jízda:</b> po krocích 1–5. V každém kroku jede dřív karta s vyšším číslem (priorita, vpravo nahoře na kartě). Po každém kroku se pohnou pásy, točny, vyrazí pára (jen po 2. a 4. kroku) a každý robot sám vystřelí dopředu. Pás veze i robota v odstávce. Kolo vždy dojede do konce, vítěz se vyhlásí až potom.</li>
    </ol>

    <h3>Vítězství a pořadí</h3>
    <ul>
      <li><b>Závod:</b> vyhraje, kdo první projede všechny zastávky popořadě. Víc zastávek znamená víc křižování plánu a strkanic.</li>
      <li>Když dva roboti projedou cíl ve stejném kroku, vyhraje ten s vyšší prioritou karty.</li>
      <li><b>Průběžné pořadí</b> (na tabletu i při ukončení hry): víc projetých zastávek, při shodě kratší cesta po plánu k další (kolem zdí a sklepů; spadlý robot se měří z místa návratu).</li>
      <li><i>Režimy Směna (spolupráce) a ⏰ Zavíračka (hra na počet kol) zatím připravujeme – v lobby jsou zašedlé.</i></li>
    </ul>

    <h3>Karty</h3>
    <div class="ruleCards">${Object.values(CARD_TYPES).map((t) => `<div class="card ${t.junk ? 'junk' : ''}"><b>${t.icon}</b>${t.name}<span class="cnt">${t.junk ? 'za pád · 0' : `${t.n}× · ${t.pr[0]}–${t.pr[1]}`}</span></div>`).join('')}</div>
    <ul>
      <li>Balíček má ${DECK.length} karet (počet × rozsah priority). Vlevo a Vpravo otočí na místě o 90°, Otočka o 180°.</li>
      <li><b>Náhled cesty</b> na mobilu počítá s pásy, točnami, zdmi, loužemi a tvými vylepšeními. Ostatní roboti a sudy se při jízdě pohnou po svém, párou ani pistolemi náhled nepočítá. Značky: <b>!</b> žlutě = na cestě (i uprostřed Vpřed 2/3) ti teď stojí robot nebo sud, ✋ = krok do zdi (robot zůstane stát), 🎯 = robot, kterého cestou můžeš zasáhnout, ✕ = pád.</li>
    </ul>

    <h3>Prvky plánu</h3>
    <div class="ruleGrid" id="ruleGrid"></div>

    <h3>Poškození</h3>
    <ul>
      <li>Do ruky dostaneš 9 karet minus poškození, ale vždy aspoň tolik, kolik máš volných kroků.</li>
      <li><b>Pád</b> do sklepa nebo z plánu: +2 🔧 a 🎲 červená karta. Příští kolo se robot vrátí na poslední projetou zastávku.</li>
      <li>Od 5 poškození se zamykají kroky od posledního: karta v nich zůstává z minulého kola. Po pádu nebo rozpadu je další kolo bez zamčených kroků (restart). Od 7 poškození mobil radí odstávku.</li>
      <li><b>🎲 Červená karta – náhodný pohyb:</b> dostaneš ji za každý pád nebo rozpad (nejvíc 3). Je v ruce místo jedné normální karty, dokud ji nezahraješ. V kroku jede vždy jako poslední (priorita 0, ani Rychlé relé a Přednost ji neposunou) a udělá náhodně Vpřed 1, Vpřed 2, Couvni, Vlevo, Vpravo nebo Otočku. Karta položená do programu po kole zmizí (i když na ni kvůli pádu nedojde). Když se krok s ní zamkne, zůstane v něm pohyb, který padl. Má-li v kroku červenou kartu víc robotů, jejich pořadí se losuje. Odstávka zahodí všechny.</li>
      <li>10 poškození = rozpad (zásahy párou a pistolí, nebo pád, který by poškození dotáhl na 10). Robot začne znovu s poškozením 2. Sabotáž robota s 9 poškozeními vybrat nejde.</li>
      <li><b>Odstávka:</b> robot celé kolo stojí vypnutý (na tabletu šedý s 💤): nestřílí a pára ani pistole mu neublíží (strčit ho jde, i do sklepa – pak spadne jako každý jiný). Na konci kola se úplně opraví a zahodí červené karty. Energii nedává a pro tajný úkol „bez poškození“ se nepočítá.</li>
    </ul>

    <h3>Energie a vylepšení</h3>
    <ul>
      <li><b>Energie ⚡:</b> na startu 3, nejvýš 10. Přibývá ze zásuvek a za projetou zastávku.</li>
      <li><b>Trvalá vylepšení:</b> nejvýš 3. Čtvrté nahradí jedno z nich. Zůstávají i po pádu.</li>
      <li><b>Okamžitá vylepšení:</b> platí hned po nákupu nebo jen v tomto kole.</li>
      <li><b>Na mobilu:</b> hlavička ukazuje → další zastávku, 🔧 poškození a číslo kola (ťukni na ni a vysvětlí se). Tlačítko ⚡ · 🧰 ukáže energii, vylepšení, tajný úkol a pravidla. Karty změněné vylepšením svítí žlutě a náhled cesty s nimi počítá.</li>
      <li><b>Úkrok</b> a podobné volby se počítají od směru robota („vlevo od robota“); obchod u nich ukáže i šipku na plánu.</li>
      <li><b>Sabotáž, Přepětí, Výměna místa:</b> zasažený hráč se to hned dozví na mobilu (kdo a co). Výprodej zlevní vylepšení nejvýš na 1 ⚡.</li>
    </ul>
    <div class="ruleEvents">${Object.entries(UPGRADES).filter(([, u]) => u.only !== 'coop').map(([id, u]) => `<div><b>${u.icon} ${esc(u.name)}</b> <span class="tag">${u.perm ? 'trvalé' : 'okamžité'}</span> <span class="tag">${u.cost} ⚡</span><div class="tx">${esc(u.text)}</div></div>`).join('')}</div>

    <h3>Zpestření (zapíná se v lobby)</h3>
    <ul>
      <li><b>🎲 Události kola:</b> před obchodem padne karta, která platí jedno kolo. Na tabletu je v panelu vpravo (na začátku kola zabliká), na mobilu nahoře.</li>
      <li><b>🎙️ Komentátor:</b> tablet nahlas komentuje pády, zastávky, sabotáže a tajné úkoly (a ukazuje titulky).</li>
      <li><b>🏆 Trofeje:</b> na konci hry tituly podle statistik, třeba Kamikadze, Buldozer nebo Šnek.</li>
      <li><b>🤫 Tajné úkoly:</b> každý má na mobilu tajný úkol. Najdeš ho na mobilu pod kartami a v 🧰 Moje vylepšení. Splněný = +2 ⚡, mobil to hned oznámí a tablet ho prozradí; pak dostaneš nový (mobil ho oznámí). Nesplněný se po 5 kolech vymění.</li>
      <li><b>👻 Skřítek po pádu:</b> kdo spadl, smí v dalším kole ťuknout na mini mapu na volné pole a potvrdit tlačítkem „Rozlít pivo sem“ (hned pod mapou). Louže platí to kolo.</li>
      <li><b>🔍 Odhalení programů:</b> po každém kole tablet na 7 s ukáže karty všech a čárkovaně cestu, kterou by robot jel sám. Komentátor vybere největší překvapení (pád, nebo cíl úplně jinde). Tlačítko Dál to zkrátí. Kdo skončí jinde než v náhledu, tomu mobil po kole napíše proč (kdo ho strčil nebo mu zastoupil cestu) – i bez odhalení.</li>
      <li><b>😂 Reakce z mobilu:</b> během jízdy a odhalení vyber robota a ťukni na emoji (🍺 😂 💀 😱 👏). Vyletí nad ním na tabletu, nejvýš jedno za ~1 s.</li>
    </ul>
    <div class="ruleEvents">${Object.values(EVENTS).filter((e) => e.only !== 'coop').map((e) => `<div><b>${e.icon} ${esc(e.name)}</b><div class="tx">${esc(e.text)}</div></div>`).join('')}</div>

    <h3>Během hry</h3>
    <ul>
      <li><b>Pozdní příchod:</b> kdo se připojí během závodu, počká v garáži a hraje od dalšího závodu.</li>
      <li><b>⏸ Pauza:</b> tlačítko vpravo dole na tabletu zastaví hru (odpočty, jízdu i odhalení), mobily se zakryjí. ▶ Pokračovat hru pustí dál s tím časem, který zbýval.</li>
      <li><b>⏹ Ukončit hru:</b> ťukni dvakrát (podruhé do 4 s). Hra skončí s průběžným pořadím a trofejemi; rozehrané kolo (i to, které právě jede) se nepočítá. Během těch 4 s po prvním ťuknutí se další kolo nerozjede; když podruhé neťukneš, hra jede dál.</li>
      <li><b>Výpadek mobilu:</b> mobil se po ztrátě spojení sám připojí znovu (do 2 minut). Tablet si každé 2 s ověřuje, že mobil žije – kdo 10 s neodpoví (zhasnutý telefon), je odpojený a nikoho nezdržuje. Robota převezme jen tentýž telefon; z jiného telefonu až po minutě odpojení.</li>
      <li><b>Výpadek během programování:</b> kdo vypadne, má na návrat aspoň 20 s (odpočet se případně prodlouží); když už mají všichni ostatní hotovo, čeká se na něj nejvýš 20 s. Po návratu má na program aspoň 20 s a najde své rozložené karty. Kdo se nevrátí nebo je odpojený, když se jede, má odstávku.</li>
      <li><b>Obnovení tabletu:</b> během programování zůstanou po Pokračovat karty v ruce, rozložené kroky i odeslané programy; odpočet běží znovu. Během jízdy se kolo po Pokračovat přehraje se stejnými programy. Start závodu pak rozehranou hru zahodí až po druhém ťuknutí – pro pokračování je tlačítko Pokračovat.</li>
    </ul>
    <button id="rulesClose2" class="pri" style="width:100%;margin-top:16px">Zavřít</button>
  </div>`;

  function open() {
    let el = $('rules');
    if (!el) {
      el = document.createElement('div'); el.id = 'rules'; el.innerHTML = HTML; document.body.appendChild(el);
      const grid = el.querySelector('#ruleGrid');
      for (const [name, text, rows, extra] of ELEMENTS) {
        const item = document.createElement('div'); item.className = 'ruleItem';
        const pic = document.createElement('div'); pic.className = 'pic'; pic.appendChild(tileImg(rows, extra));
        item.appendChild(pic);
        item.insertAdjacentHTML('beforeend', `<div><b>${esc(name)}</b><div class="tx">${esc(text)}</div></div>`);
        grid.appendChild(item);
      }
      el.querySelector('#rulesClose').onclick = close;
      el.querySelector('#rulesClose2').onclick = close;
      el.onclick = (e) => { if (e.target === el) close(); };
    }
    el.classList.remove('hidden'); el.scrollTop = 0;
  }
  function close() { $('rules').classList.add('hidden'); }
  return { open, close };
})();

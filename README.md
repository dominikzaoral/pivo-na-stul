# Pivo na stůl!

Párty závod robotů-číšníků po hospodě pro 2–6 hráčů. Pohyb robota se programuje kartami: každý si na mobilu tajně složí 5 kroků a pak všichni roboti jedou najednou na tabletu – pásy, točny, sklepní poklopy, louže, pára z kotlů a pivní pistole ostatních robotů.

**Hrát:** https://dominikzaoral.github.io/pivo-na-stul/

## Jak hrát
1. Na tabletu (nebo notebooku) otevři stránku a zvol **Tohle je herní plán (tablet)**.
2. Ostatní naskenují QR kód mobilem (nebo zadají kód hry) a napíšou své jméno. V garáži si přestrojí robota.
3. Na tabletu vyber režim, plán a zpestření a spusť závod. Pravidla jsou ve hře pod tlačítkem **Pravidla**.

## Režimy
- **Závod** – kdo první projede všechny zastávky. Volitelně Zavíračka (limit kol).
- **Směna** – spolupráce: rozvážejte sudy ke stolům, než hosté ztratí trpělivost.

## Technika
- Čisté HTML a JavaScript bez instalace a bez vlastního serveru.
- Spojení tablet–mobil přes WebRTC (PeerJS). Data jdou mezi zařízeními napřímo, veřejný server PeerJS jen pomáhá navázat spojení. Všechna zařízení potřebují internet.
- Každý tablet má vlastní kód hry, takže může hrát víc skupin zároveň.
- Celá obrazovka: tlačítko ⛶ (úvod, lobby, garáž, panel tabletu, nabídka ⚡ · 🧰 na mobilu). Na iPhonu to prohlížeč nedovolí – tam pomůže instalace.
- Instalace jako aplikace (PWA): tlačítko 📲 Nainstalovat (Chrome, Edge, Android), na iPhonu a iPadu Safari → Sdílet → Přidat na plochu. Nainstalovaná hra běží přes celou obrazovku. Service worker bere soubory vždy nejdřív ze sítě, takže nové verze se projeví hned.
- Tlačítko ⏸ Pauza na tabletu zastaví hru, když si někdo odběhne. Rozehraná hra přežije obnovení stránky tabletu.

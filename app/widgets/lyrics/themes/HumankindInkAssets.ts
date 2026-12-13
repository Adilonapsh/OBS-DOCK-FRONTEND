// Aset SVG maskot sketsa tinta untuk tema HumanKind Ink.
// Markup diambil persis dari referensi "HumanKind Ink Illustration Kinetic
// Lyric Studio" supaya karakter, arsiran stipple, dan filter goyang tinta sama.

export const INK_DEFS = `
  <svg width="0" height="0" style="position:absolute" aria-hidden="true">
    <defs>
      <pattern id="inkStip" width="3" height="3" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="0.6" fill="#141414"/><circle cx="2.5" cy="2.5" r="0.4" fill="#141414"/></pattern>
      <pattern id="inkHatch" width="3.6" height="3.6" patternUnits="userSpaceOnUse" patternTransform="rotate(-35)"><line x1="0" y1="0" x2="0" y2="3.6" stroke="#141414" stroke-width="1"/></pattern>
      <pattern id="inkDark" width="2.2" height="2.2" patternUnits="userSpaceOnUse"><circle cx="1.1" cy="1.1" r="1" fill="#141414"/></pattern>
      <filter id="inkRough" x="-4%" y="-4%" width="108%" height="108%">
        <feTurbulence type="fractalNoise" baseFrequency="0.045 0.06" numOctaves="2" seed="9" result="r"><animate attributeName="seed" values="9;3;6;12" dur="0.8s" calcMode="discrete" repeatCount="indefinite"/></feTurbulence>
        <feDisplacementMap in="SourceGraphic" in2="r" scale="4.5"/>
      </filter>
      <filter id="inkWob" x="-6%" y="-6%" width="112%" height="112%">
        <feTurbulence type="fractalNoise" baseFrequency="0.055" numOctaves="2" seed="4" result="n"><animate attributeName="seed" values="4;7;2;9" dur="0.5s" calcMode="discrete" repeatCount="indefinite"/></feTurbulence>
        <feDisplacementMap in="SourceGraphic" in2="n" scale="1.8"/>
      </filter>
    </defs>
  </svg>`;

// Rumput sketsa di bawah karakter yang duduk di tanah.
const grass = (x: number, y: number, n = 3) =>
  Array.from({ length: n }, (_, i) =>
    `<path class="g" d="M${x + i * 15} ${y} l2-7 l3 7 l3-9 l3 9 l3-6 l2 6"/>`,
  ).join('');

// Lebar tiap maskot dalam em dari ukuran font baris (rasio asli referensi).
const mk = (vb: string, w: number, body: string) =>
  `<svg viewBox="${vb}" class="hk-mk" style="width:${w}em;height:auto;overflow:visible;display:block"><g filter="url(#inkWob)">${body}</g></svg>`;

export const MASCOT_SVGS = {
  // Monster putih: jambul, telinga babi, tanduk kecil, mata terpejam, tali dada bergir, ransel & lengan mekanik
  monsterLeft: mk('0 0 124 134', 0.83, `
      <path class="o" d="M84 30 L99 11 L97 42Z"/>
      <rect class="o" x="3" y="46" width="28" height="70" rx="10"/>
      <path class="s" d="M3 76 H31 V116 H3Z"/>
      <circle class="o" cx="15" cy="55" r="9"/><circle class="o" cx="15" cy="55" r="4.5" style="stroke-width:2"/><circle class="k" cx="15" cy="55" r="1.6"/>
      <path class="o br" d="M30 42 C32 24 46 16 54 8 L58 17 L65 7 L69 18 L77 12 C93 26 100 50 108 76 C115 98 113 118 96 122 L40 122 C22 122 17 100 24 82 C27 66 28 54 30 42Z"/>
      <path class="s" d="M90 40 C101 62 108 92 108 112 C108 120 101 122 96 122 L88 122 C99 100 96 70 82 44Z"/>
      <path class="s" d="M40 106 C60 96 84 98 96 108 V121 H40Z"/>
      <path class="o" d="M32 38 L17 32 L9 43 L20 53 L32 51Z" style="stroke-width:2.6"/>
      <path class="s" d="M12 42 L20 50 L30 50 L30 40Z"/><path class="l" d="M16 36 L24 46"/>
      <path class="l" style="stroke-width:3" d="M45 46 q6 6 12 0 M74 42 q6 6 12 0"/>
      <path class="l" d="M42 41 l3 -2 M86 37 l3 -2"/>
      <path class="l" d="M63 52 q3 3 6 0"/>
      <ellipse class="s" cx="40" cy="54" rx="6" ry="3.5"/><ellipse class="s" cx="92" cy="50" rx="5" ry="3"/>
      <path class="l" d="M50 20 l1 6 M64 22 l0 6 M75 24 l-2 5 M96 60 l6 2 M99 76 l6 2"/>
      <path class="o" d="M22 70 L100 57 L105 75 L27 92Z" style="stroke-width:2.8"/>
      <path class="d" d="M24 72 L99 60 L103 73 L28 89Z"/>
      <path class="o" d="M43 69 m-7 0 a7 7 0 1 0 14 0 a7 7 0 1 0 -14 0" style="stroke-width:2.4"/><circle class="k" cx="43" cy="69" r="2.6"/>
      <circle class="o" cx="84" cy="62" r="4.5" style="stroke-width:2.2"/><circle class="k" cx="84" cy="62" r="1.4"/>
      <g class="arm"><path class="l" style="stroke-width:4.5" d="M25 84 L14 94 L21 106 L13 115"/>
      <circle class="o" cx="15" cy="94" r="6.5" style="stroke-width:2.4"/><circle class="k" cx="15" cy="94" r="2.2"/>
      <path class="o" d="M5 113 L21 111 L25 122 L3 125Z" style="stroke-width:2.4"/>
      <path class="l" d="M9 114 L8 123 M14 113 L14 124 M19 112 L20 123"/></g>
      <path class="l" d="M50 100 C62 88 84 90 91 104"/>
      ${grass(0, 126, 7)}`),

  // Anak bertopi beruang: topi gelap berbulu, hidung hitam, mata setengah terpejam, taring, rompi berkantong
  bearKid: mk('0 0 86 94', 0.58, `
      <circle class="o" cx="17" cy="21" r="11"/><circle class="d" cx="17" cy="21" r="7"/><circle class="o" cx="17" cy="21" r="3.5" style="stroke-width:1.6"/>
      <circle class="o" cx="67" cy="21" r="11"/><circle class="d" cx="67" cy="21" r="7"/><circle class="o" cx="67" cy="21" r="3.5" style="stroke-width:1.6"/>
      <ellipse class="o" cx="43" cy="53" rx="19" ry="14"/>
      <path class="s" d="M56 46 C62 52 60 62 50 66 C60 64 66 54 62 46Z"/>
      <path class="o" d="M12 40 C8 10 76 10 74 40 L70 52 L43 44 L16 52Z"/>
      <path class="d" d="M12 40 C8 10 76 10 74 40 L70 52 L43 44 L16 52Z"/>
      <path class="l" style="stroke:#fff;stroke-width:1.4" d="M20 22 q6 -5 12 -2 M52 18 q8 -2 13 4 M26 30 q4 -3 8 -1"/>
      <ellipse class="k" cx="43" cy="41" rx="5.5" ry="3.8"/><ellipse cx="41.5" cy="39.8" rx="1.6" ry="0.9" fill="#fff"/>
      <path class="l" style="stroke-width:2.4" d="M31 53 h8 M48 53 h8"/><circle class="k bl" cx="36" cy="55.5" r="1.8"/><circle class="k bl" cx="52" cy="55.5" r="1.8"/>
      <path class="l" style="stroke-width:2.2" d="M38 61 q5 3 10 -1"/><path class="k" d="M45 60.5 l1.6 3.4 l1.6 -3.8Z"/>
      <path class="o" d="M22 67 L16 88 L34 88 L40 78 L50 78 L58 88 L72 88 L64 67Z"/>
      <path class="h" d="M44 68 L64 67 L72 88 L58 88 L50 78Z"/>
      <path class="l" d="M24 76 H34 M54 76 H66 M39 67 L43 74 L47 67"/>
      <rect class="o" x="25" y="72" width="9" height="6" rx="1" style="stroke-width:1.5"/>
      <path class="l" d="M18 84 L33 84 M60 84 L71 84"/>
      ${grass(10, 91, 4)}`),

  // Anak mohawk: rambut hitam runcing, plester silang, memar, anting, syal & perban kaki
  mohawkKid: mk('0 0 82 94', 0.55, `
      <path class="k" d="M23 30 C18 14 26 6 33 12 C34 0 46 -1 46 10 C54 4 62 12 54 22 C58 26 56 30 56 32Z"/>
      <path class="l" style="stroke:#fff;stroke-width:1.3" d="M32 12 L33 21 M41 8 L41 19 M49 12 L48 21 M27 20 L29 27"/>
      <rect class="o" x="21" y="24" width="38" height="34" rx="15"/>
      <path class="s" d="M48 27 C58 32 59 48 50 57 L56 56 C63 46 61 32 54 26Z"/>
      <ellipse class="s" cx="29" cy="47" rx="5.5" ry="4"/>
      <rect class="o" x="25" y="29" width="14" height="5.5" rx="1.8" transform="rotate(-24 32 32)" style="stroke-width:1.9"/>
      <path class="l" style="stroke-width:1.3" d="M30 29 l1.5 4 M34 27.5 l1.5 4"/>
      <circle class="o" cx="20" cy="43" r="3.4" style="stroke-width:1.8"/>
      <circle class="k bl" cx="35" cy="41" r="2.4"/><circle class="k bl" cx="48" cy="40" r="2.4"/>
      <circle cx="34.3" cy="40.3" r="0.8" fill="#fff"/><circle cx="47.3" cy="39.3" r="0.8" fill="#fff"/>
      <path class="l" d="M41 42 l-2.5 6 h4"/>
      <path class="k" d="M35 50 Q42 58 49 50Z"/><path class="k" style="fill:#fff" d="M40 51 h4 v2.4 h-4z"/>
      <path class="o" d="M23 57 Q41 68 58 57 L59 64 Q41 75 22 64Z" style="stroke-width:2.6"/>
      <path class="h" d="M23 58 Q41 68 58 58 L58 63 Q41 73 23 63Z"/>
      <path class="o" d="M25 65 L20 88 L35 88 L40 76 L50 88 L64 88 L56 65Z"/>
      <path class="h" d="M46 66 L56 65 L64 88 L50 88Z"/>
      <path class="l" d="M20 78 L34 74 M20 84 L35 80 M51 78 L63 82 M52 84 L63 88"/>
      <path class="l" d="M30 68 H44 M24 70 l4 4 M58 70 l-3 5"/>
      ${grass(8, 91, 4)}`),

  // Penjelajah di dalam huruf U: fedora berbulu, syal, kaki menjuntai dengan kaus kaki belang
  explorerInU: mk('0 0 80 86', 0.52, `
      <path class="o lg1" d="M30 69 L25 83 L37 85 L41 71Z"/>
      <path class="o lg2" d="M42 71 L47 85 L58 82 L53 68Z"/>
      <path class="l" d="M27 77 h10 M26 81 h10 M46 76 h9 M47 80 h9"/>
      <path class="k" d="M23 82 h14 v4 h-14z M45 82 h14 v4 h-14z"/>
      <circle class="o" cx="40" cy="35" r="12.5"/>
      <path class="s" d="M46 26 C52 30 52 40 46 46 C54 44 56 32 50 26Z"/>
      <path class="l" style="stroke-width:2.2" d="M33 35 q2.5 -2.6 5 0 M43 35 q2.5 -2.6 5 0"/>
      <ellipse class="s" cx="33" cy="40" rx="3.5" ry="2"/>
      <path class="l" style="stroke-width:2.2" d="M36 41 q4 3.5 8 0"/>
      <ellipse class="o" cx="40" cy="23" rx="31" ry="7"/>
      <path class="o" d="M22 22 C20 8 30 3 40 5 C50 3 60 8 58 22Z"/>
      <path class="k" d="M22 17 Q40 22 58 17 L58 22 Q40 27 22 22Z"/>
      <path class="l" d="M36 6 q4 4 8 0"/>
      <path class="o" d="M55 14 L69 3 L64 17Z" style="stroke-width:2"/><path class="l" style="stroke-width:1.2" d="M58 13 L66 7"/>
      <path class="o" d="M28 46 Q40 55 52 46 L54 53 Q40 62 26 53Z" style="stroke-width:2.6"/><path class="h" d="M28 47 Q40 55 52 47 L53 52 Q40 60 27 52Z"/>
      <path class="o" d="M29 54 L51 54 L58 71 L26 71Z"/>
      <path class="h" d="M43 55 L51 54 L58 71 L46 71Z"/>
      <path class="l" d="M33 55 L31 70 M48 55 L51 70 M36 62 h8"/>`),

  // Anak bertanduk rusa: rambut acak-acakan, bintik wajah, telinga runcing, jubah & kaki berperban
  antlerKid: mk('0 0 100 94', 0.64, `
      <path class="l ant" style="stroke-width:3.2" d="M34 28 C25 18 24 9 29 2 M27 13 L17 9 M29 21 L20 22"/>
      <path class="l ant" style="stroke-width:3.2" d="M64 26 C73 14 72 8 69 -2 M71 9 L81 6 M71 17 L81 15"/>
      <path class="l" style="stroke-width:1.1;stroke:#fff" d="M30 20 C27 14 27 9 29 5 M68 18 C71 11 71 6 70 2"/>
      <path class="o" d="M82 70 C96 78 96 90 84 92 L72 80Z"/>
      <path class="o" d="M33 56 L66 56 L82 84 L22 84Z"/>
      <path class="h" d="M52 57 L66 56 L82 84 L58 84Z"/>
      <path class="l" d="M42 56 L50 69 L58 56 M31 70 H69 M36 77 H64"/><circle class="k" cx="50" cy="70" r="2.3"/>
      <path class="o" d="M33 82 L28 92 L41 92 L46 82Z"/><path class="l" d="M30 86 h11 M29 90 h11"/>
      <path class="o" d="M70 42 L82 38 L73 52Z" style="stroke-width:2.4"/>
      <path class="o" d="M27 42 L22 30 L30 31 L27 20 L38 25 L43 13 L50 22 L58 13 L62 24 L72 19 L72 31 L79 33 L73 44 C72 53 62 58 50 58 C37 58 28 52 27 42Z"/>
      <path class="s" d="M30 28 C42 20 58 20 72 30 L73 40 C60 32 42 32 29 40Z"/>
      <path class="o" d="M32 40 L38 49 L44 40 L51 47 L57 40 L63 48 L68 40 C69 53 60 58 50 58 C40 58 31 53 32 40Z" style="stroke-width:2.4"/>
      <circle class="k bl" cx="42" cy="49" r="2.2"/><circle class="k bl" cx="58" cy="49" r="2.2"/>
      <circle cx="41.4" cy="48.4" r="0.7" fill="#fff"/><circle cx="57.4" cy="48.4" r="0.7" fill="#fff"/>
      <circle class="k" cx="38" cy="53" r="0.7"/><circle class="k" cx="36" cy="51" r="0.7"/><circle class="k" cx="62" cy="53" r="0.7"/><circle class="k" cx="64" cy="51" r="0.7"/>
      <path class="l" style="stroke-width:2.2" d="M46 54 q4 3.5 8 0"/>`),

  // Makhluk kecil mengintip di atas huruf: telinga runcing, topi kerucut belang, dua tangan mungil
  peekCone: mk('0 0 60 58', 0.39, `
      <path class="o ear" d="M38 18 L51 4 L53 24Z" style="stroke-width:2.6"/><path class="s" d="M42 17 L50 8 L51 20Z"/>
      <path class="o" d="M9 46 C4 26 16 16 30 16 C46 16 57 28 52 46Z"/>
      <path class="s" d="M40 22 C52 28 53 40 50 46 L52 46 C57 38 52 26 42 21Z"/>
      <path class="o" d="M17 19 L25 1 L34 17Z" style="stroke-width:2.6"/>
      <path class="l" style="stroke-width:1.6" d="M20 13 H31 M23 8 H28"/>
      <path class="l" style="stroke-width:2.2" d="M19 33 q3 3 6 0 M35 33 q3 3 6 0"/>
      <ellipse class="s" cx="19" cy="39" rx="4" ry="2.4"/><ellipse class="s" cx="42" cy="39" rx="4" ry="2.4"/>
      <path class="l" style="stroke-width:2" d="M27 38 q3 3 6 0"/>
      <ellipse class="o" cx="13" cy="48" rx="6.5" ry="5" style="stroke-width:2.4"/><path class="l" style="stroke-width:1.2" d="M11 46 v4 M15 46 v4"/>
      <ellipse class="o" cx="47" cy="48" rx="6.5" ry="5" style="stroke-width:2.4"/><path class="l" style="stroke-width:1.2" d="M45 46 v4 M49 46 v4"/>`),

  // Gadis dua cepol: rambut hitam pekat, profil menghadap kiri, pipi merona, kaos hati, celana hitam & sepatu
  bunsGirl: mk('0 0 90 102', 0.61, `
      <path class="k" d="M74 76 C90 84 84 96 66 98 L60 88Z"/>
      <path class="k" d="M26 76 L66 76 L76 94 L52 99 L36 97 L22 88Z"/>
      <path class="o ft" d="M13 92 L34 89 L37 100 L11 101Z" style="stroke-width:2.4"/><path class="l" style="stroke-width:1.3" d="M17 94 h6 M26 93 h5"/>
      <path class="o" d="M28 50 L60 50 L66 78 L25 78Z"/>
      <path class="h" d="M54 51 L60 50 L66 78 L56 78Z"/>
      <path class="k" d="M43 66 C43 66 35 60 35 56 C35 53.5 37.4 52 39.6 52 C41.2 52 42.4 53 43 54 C43.6 53 44.8 52 46.4 52 C48.6 52 51 53.5 51 56 C51 60 43 66 43 66Z"/>
      <path class="o" d="M58 54 L74 70 L66 78 L54 64Z"/><path class="l" d="M60 72 L66 66"/>
      <circle class="k bn" cx="63" cy="15" r="14"/><circle class="k bn" cx="24" cy="14" r="10"/>
      <circle class="l" style="stroke:#fff;stroke-width:1" cx="63" cy="15" r="9" stroke-dasharray="2 3"/>
      <circle class="o" cx="40" cy="34" r="16"/>
      <path class="k" d="M23 38 C15 14 36 6 52 14 C68 22 62 44 56 50 L55 36 C46 26 34 28 30 42Z"/>
      <path class="l" style="stroke-width:2.2" d="M24 36 l5 2"/><circle class="k" cx="30" cy="38" r="2.2"/><circle cx="29.4" cy="37.4" r="0.7" fill="#fff"/>
      <path class="l" style="stroke-width:2" d="M26 32 l7 -1.5"/>
      <ellipse class="s" cx="31" cy="44" rx="5" ry="3"/>
      <path class="l" style="stroke-width:2.2" d="M25 48 q4 2.5 8 -0.5"/>
      <path class="l" d="M34 52 q6 3 12 0"/>`),

  // Anjing/rubah kecil bajak laut: bulu runcing, penutup mata & tali, alis garang, rompi & papan/pedang
  piratePup: mk('0 0 78 80', 0.52, `
      <path class="o" d="M12 32 L6 10 L26 21 L33 13 L40 21 L47 13 L54 21 L72 10 L66 32 L72 46 L64 48 C64 58 54 63 40 63 C26 63 14 58 14 48 L6 46Z"/>
      <path class="s" d="M56 28 C66 36 64 54 50 62 C62 58 70 46 64 30Z"/>
      <path class="o" d="M18 17 L12 12 L22 18Z" style="stroke-width:1.6"/>
      <path class="l" d="M34 22 l2 6 M42 22 l-1 6"/>
      <path class="l" style="stroke-width:3" d="M43 33 L59 27"/>
      <circle class="k bl" cx="50" cy="38" r="2.6"/><circle cx="49.2" cy="37.2" r="0.8" fill="#fff"/>
      <path class="l" style="stroke-width:2.2" d="M10 33 L70 40"/>
      <path class="k" d="M20 38 C20 28 36 28 37 38 C37 47 22 48 20 38Z"/>
      <path class="l" style="stroke:#fff;stroke-width:1.3" d="M24 34 L32 40"/>
      <ellipse class="k" cx="40" cy="47" rx="3.4" ry="2.4"/>
      <path class="l" style="stroke-width:2" d="M35 53 q5 3 10 0 M26 56 l-4 2 M54 56 l4 2"/>
      <path class="o" d="M20 63 L58 63 L62 78 L16 78Z"/>
      <path class="h" d="M48 64 L58 63 L62 78 L46 78Z"/>
      <path class="l" d="M28 64 L26 78 M40 70 h10"/>
      <path class="o pl" d="M28 74 L70 52 L76 60 L34 80Z" style="stroke-width:2.6"/>
      <path class="h pl" d="M32 74 L70 55 L73 59 L35 77Z"/>
      ${grass(2, 79, 5)}`),
};

// Garis dasar + rerumputan sketsa di bawah huruf (viewBox asli referensi).
export const GRASS_STRIP = `
  <svg viewBox="0 0 700 26" style="width:100%;height:0.16em;overflow:visible;display:block" fill="none">
    <line x1="20" y1="20" x2="680" y2="20" stroke="#141414" stroke-width="1.5" stroke-linecap="round" stroke-dasharray="14 6 24 5 18 8"/>
    <path d="M55 20 L50 10 M55 20 L57 8 M55 20 L62 13" stroke="#141414" stroke-width="1.8" stroke-linecap="round"/>
    <path d="M185 20 L180 11 M185 20 L189 9" stroke="#141414" stroke-width="1.8" stroke-linecap="round"/>
    <path d="M340 20 L335 10 M340 20 L341 7 M340 20 L347 12" stroke="#141414" stroke-width="1.8" stroke-linecap="round"/>
    <path d="M515 20 L510 11 M515 20 L517 8" stroke="#141414" stroke-width="1.8" stroke-linecap="round"/>
    <path d="M645 20 L640 10 M645 20 L648 7 M645 20 L653 13" stroke="#141414" stroke-width="1.8" stroke-linecap="round"/>
  </svg>`;

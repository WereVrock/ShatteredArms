// ===== SagaPortrait.js =====
// Small flat SVG portraits for the Saga's speakers. One function per face
// shape, a few accessories per look. Nothing here is loaded from files.

const OUT = '#14100a';

function goblinFace(skin, shade) {
  return `
    <path d="M14 52 L2 40 L19 44 Z" fill="${skin}" stroke="${OUT}" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M86 52 L98 40 L81 44 Z" fill="${skin}" stroke="${OUT}" stroke-width="1.6" stroke-linejoin="round"/>
    <ellipse cx="50" cy="52" rx="31" ry="34" fill="${skin}" stroke="${OUT}" stroke-width="2"/>
    <ellipse cx="50" cy="66" rx="19" ry="14" fill="${shade}" opacity="0.28"/>
    <ellipse cx="38" cy="47" rx="5.2" ry="4" fill="#f0e6a0" stroke="${OUT}" stroke-width="1.2"/>
    <ellipse cx="62" cy="47" rx="5.2" ry="4" fill="#f0e6a0" stroke="${OUT}" stroke-width="1.2"/>
    <circle cx="38.5" cy="47.5" r="1.9" fill="${OUT}"/><circle cx="61.5" cy="47.5" r="1.9" fill="${OUT}"/>
    <path d="M47 55 L50 61 L53 55" fill="none" stroke="${OUT}" stroke-width="1.4" stroke-linecap="round"/>`;
}

function humanFace(skin) {
  return `
    <ellipse cx="50" cy="52" rx="25" ry="31" fill="${skin}" stroke="${OUT}" stroke-width="2"/>
    <ellipse cx="25.5" cy="53" rx="3.5" ry="6" fill="${skin}" stroke="${OUT}" stroke-width="1.4"/>
    <ellipse cx="74.5" cy="53" rx="3.5" ry="6" fill="${skin}" stroke="${OUT}" stroke-width="1.4"/>
    <ellipse cx="40" cy="49" rx="3.6" ry="2.6" fill="#f4efe4" stroke="${OUT}" stroke-width="1"/>
    <ellipse cx="60" cy="49" rx="3.6" ry="2.6" fill="#f4efe4" stroke="${OUT}" stroke-width="1"/>
    <circle cx="40.5" cy="49.3" r="1.5" fill="#2a1c10"/><circle cx="59.5" cy="49.3" r="1.5" fill="#2a1c10"/>
    <path d="M50 52 L47.5 61 L52.5 61" fill="none" stroke="${OUT}" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>`;
}

function skullFace(bone) {
  return `
    <path d="M24 54 C24 28 34 18 50 18 C66 18 76 28 76 54 L76 64 C76 70 70 72 66 72 L62 86 L38 86 L34 72 C30 72 24 70 24 64 Z"
      fill="${bone}" stroke="${OUT}" stroke-width="2" stroke-linejoin="round"/>
    <ellipse cx="38.5" cy="50" rx="8" ry="9" fill="${OUT}"/><ellipse cx="61.5" cy="50" rx="8" ry="9" fill="${OUT}"/>
    <circle cx="38.5" cy="50" r="2.2" fill="#9fe6c8"/><circle cx="61.5" cy="50" r="2.2" fill="#9fe6c8"/>
    <path d="M50 58 L46 67 L54 67 Z" fill="${OUT}"/>
    <path d="M40 78 V86 M46 78 V86 M54 78 V86 M60 78 V86" stroke="${OUT}" stroke-width="1.5"/>`;
}

function shoulders(color) {
  return `<path d="M6 100 C8 82 24 78 50 78 C76 78 92 82 94 100 Z" fill="${color}" stroke="${OUT}" stroke-width="2" stroke-linejoin="round"/>`;
}

const LOOKS = {
  'goblin-warlord': () =>
    shoulders('#4a3220') +
    `<path d="M26 82 L50 92 L74 82" fill="none" stroke="#c9a54a" stroke-width="2.5"/>` +
    goblinFace('#7ca63f', '#3d5a1a') +
    // hood and brow
    `<path d="M16 48 C14 18 34 6 50 6 C66 6 86 18 84 48 L72 36 C60 30 40 30 28 36 Z" fill="#3a2a1e" stroke="${OUT}" stroke-width="2" stroke-linejoin="round"/>` +
    `<path d="M30 38 C42 33 58 33 70 38" fill="none" stroke="#c9a54a" stroke-width="2"/>` +
    // tusks and scar
    `<path d="M40 70 L38 78 L44 71 Z M60 70 L62 78 L56 71 Z" fill="#f1ecd8" stroke="${OUT}" stroke-width="1.2" stroke-linejoin="round"/>` +
    `<path d="M33 40 L45 58" stroke="#8a2a22" stroke-width="2.4" stroke-linecap="round"/>`,

  'goblin-elder': () =>
    shoulders('#5d5340') +
    goblinFace('#8aa65a', '#4a5e2a') +
    `<path d="M50 30 C44 22 38 24 36 30 M50 30 C56 20 64 24 62 30" fill="none" stroke="#e8e4d4" stroke-width="2.4" stroke-linecap="round"/>` +
    `<path d="M32 62 C34 86 44 94 50 94 C56 94 66 86 68 62 C62 70 38 70 32 62 Z" fill="#ece8d8" stroke="${OUT}" stroke-width="1.6" stroke-linejoin="round"/>` +
    `<path d="M30 40 C36 36 44 38 46 41 M70 40 C64 36 56 38 54 41" fill="none" stroke="#e8e4d4" stroke-width="3" stroke-linecap="round"/>`,

  'goblin-kid': () =>
    shoulders('#6a5a3a') +
    goblinFace('#a3c862', '#5a7a2a') +
    `<path d="M24 36 C28 14 72 14 76 36 C60 28 40 28 24 36 Z" fill="#8a4a2a" stroke="${OUT}" stroke-width="2" stroke-linejoin="round"/>` +
    `<circle cx="38" cy="40" r="0" fill="none"/>` +
    `<path d="M44 66 Q50 71 56 66" fill="none" stroke="${OUT}" stroke-width="1.6" stroke-linecap="round"/>` +
    `<circle cx="30" cy="57" r="2.2" fill="#d9885a" opacity="0.6"/><circle cx="70" cy="57" r="2.2" fill="#d9885a" opacity="0.6"/>`,

  'goblin-hag': () =>
    shoulders('#5a3c46') +
    goblinFace('#8e9c58', '#4a5028') +
    `<path d="M14 54 C10 18 36 6 50 6 C64 6 90 18 86 54 C80 40 74 34 66 32 L34 32 C26 34 20 40 14 54 Z" fill="#7a3e3e" stroke="${OUT}" stroke-width="2" stroke-linejoin="round"/>` +
    `<path d="M32 66 C40 72 60 72 68 66" fill="none" stroke="${OUT}" stroke-width="1.5" stroke-linecap="round"/>` +
    `<path d="M36 62 L38 69 M64 62 L62 69" stroke="#f1ecd8" stroke-width="2" stroke-linecap="round"/>`,

  'goblin-rival': () =>
    shoulders('#5a2a24') +
    goblinFace('#a0a040', '#5a5a1a') +
    `<path d="M40 22 L44 4 L50 18 L56 2 L60 22 Z" fill="#d23a2a" stroke="${OUT}" stroke-width="1.6" stroke-linejoin="round"/>` +
    `<path d="M36 70 L35 79 L42 71 Z M64 70 L65 79 L58 71 Z" fill="#f1ecd8" stroke="${OUT}" stroke-width="1.2" stroke-linejoin="round"/>` +
    `<path d="M28 36 L44 42 M72 36 L56 42" stroke="${OUT}" stroke-width="3" stroke-linecap="round"/>`,

  'goblin': () =>
    shoulders('#5a4a2c') + goblinFace('#86ac4c', '#46602a') +
    `<path d="M26 36 C30 22 70 22 74 36 C60 30 40 30 26 36 Z" fill="#6b5a3a" stroke="${OUT}" stroke-width="2"/>`,

  'human': () =>
    shoulders('#4a5a6a') + humanFace('#d5a57a') +
    `<path d="M24 44 C22 18 40 10 50 10 C62 10 78 20 76 44 C70 32 62 28 50 28 C38 28 30 32 24 44 Z" fill="#6a4a30" stroke="${OUT}" stroke-width="2" stroke-linejoin="round"/>` +
    `<path d="M42 70 Q50 74 58 70" fill="none" stroke="${OUT}" stroke-width="1.4" stroke-linecap="round"/>`,

  'human-rogue': () =>
    shoulders('#3a3a2e') + humanFace('#c9966a') +
    `<path d="M16 46 C12 20 34 6 50 6 C66 6 88 20 84 46 L70 36 C60 30 40 30 30 36 Z" fill="#4a3a28" stroke="${OUT}" stroke-width="2" stroke-linejoin="round"/>` +
    `<path d="M34 64 C42 76 58 76 66 64 C60 72 40 72 34 64 Z" fill="#2c2418" opacity="0.85"/>` +
    `<path d="M30 37 L70 37" stroke="#8a7a50" stroke-width="2.5"/>`,

  'human-reeve': () =>
    shoulders('#5c4a3a') + humanFace('#d3a67e') +
    `<path d="M22 40 C22 16 38 8 50 8 C62 8 78 16 78 40 L62 30 C56 28 44 28 38 30 Z" fill="#8a8a96" stroke="${OUT}" stroke-width="2" stroke-linejoin="round"/>` +
    `<path d="M34 62 C36 80 46 86 50 86 C54 86 64 80 66 62 C60 70 40 70 34 62 Z" fill="#8a6a46" stroke="${OUT}" stroke-width="1.5" stroke-linejoin="round"/>` +
    `<path d="M33 41 C38 38 44 40 46 43 M67 41 C62 38 56 40 54 43" stroke="#6b6b74" stroke-width="3" stroke-linecap="round" fill="none"/>`,

  'skeleton': () =>
    shoulders('#3a3a40') + skullFace('#d8d2c0') +
    `<path d="M24 40 C24 14 76 14 76 40 L70 36 C60 30 40 30 30 36 Z" fill="#6a6a74" stroke="${OUT}" stroke-width="2" stroke-linejoin="round"/>`,

  'skeleton-coat': () =>
    `<path d="M4 100 C6 80 22 74 50 74 C78 74 94 80 96 100 Z" fill="#2a2430" stroke="${OUT}" stroke-width="2"/>` +
    `<path d="M34 76 L50 96 L66 76" fill="#e5ddc8" stroke="${OUT}" stroke-width="1.6" stroke-linejoin="round"/>` +
    skullFace('#e5ddc8') +
    `<path d="M26 26 L74 26 L70 12 L30 12 Z" fill="#241e2c" stroke="${OUT}" stroke-width="2" stroke-linejoin="round"/>` +
    `<path d="M20 28 L80 28" stroke="${OUT}" stroke-width="3" stroke-linecap="round"/>` +
    `<path d="M30 20 L70 20" stroke="#8a6ac4" stroke-width="2"/>` +
    `<circle cx="50" cy="72" r="0"/>`,

  'veil': () =>
    `<path d="M2 100 C4 74 24 66 50 66 C76 66 96 74 98 100 Z" fill="#241c32" stroke="${OUT}" stroke-width="2"/>` +
    `<path d="M20 50 C20 16 36 6 50 6 C64 6 80 16 80 50 L84 94 L16 94 Z" fill="#33284a" stroke="${OUT}" stroke-width="2" stroke-linejoin="round"/>` +
    `<ellipse cx="50" cy="48" rx="19" ry="25" fill="#c9b6e0" opacity="0.28"/>` +
    `<path d="M40 46 Q43 43 46 46 M54 46 Q57 43 60 46" fill="none" stroke="#e8dcf4" stroke-width="1.6" stroke-linecap="round"/>` +
    `<path d="M45 60 Q50 63 55 60" fill="none" stroke="#e8dcf4" stroke-width="1.4" stroke-linecap="round" opacity="0.8"/>` +
    `<path d="M34 30 L38 94 M66 30 L62 94 M50 16 L50 94" stroke="#6a548c" stroke-width="0.9" opacity="0.7"/>` +
    `<path d="M30 80 L70 80" stroke="#c0394a" stroke-width="1.4" stroke-dasharray="3 3"/>`
};

export function portraitSvg(look, color = '#c8b27a') {
  const body = (LOOKS[look] || LOOKS.human)();
  return `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" class="saga-portrait-svg">
    <circle cx="50" cy="50" r="48" fill="${color}" opacity="0.22"/>
    <g>${body}</g>
    <circle cx="50" cy="50" r="48" fill="none" stroke="${color}" stroke-width="2.5" opacity="0.8"/>
  </svg>`;
}

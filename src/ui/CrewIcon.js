// Icon of the "Leave carrier" command button: the shooter and the carrier (the
// one with the bow on his back). Off: side by side, tied together. On: the
// shooter is gone ahead, the carrier stays behind.

function goblin(x, y) {
  return `<g transform="translate(${x} ${y})" fill="currentColor">
    <circle cx="4" cy="2.6" r="2.6"/>
    <path d="M0.3 12 V9.4 Q0.3 6 4 6 Q7.7 6 7.7 9.4 V12 Z"/>
  </g>`;
}

// The crossbow above the carrier's head.
function bow(x, y) {
  return `<path transform="translate(${x} ${y})" d="M0 4 Q4.5 -1.5 9 4 M4.5 1 V5"
    fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>`;
}

const TOGETHER = goblin(2, 8) + bow(1.5, 2) + goblin(14, 8)
  + `<path d="M5 22.5 H19" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>`;

const LEFT_BEHIND = goblin(1, 11.5) + bow(0.5, 5.5) + goblin(15, 1)
  + `<path d="M11 19.5 H22 M18.5 16 L22 19.5 L18.5 23" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;

export function crewIcon(leaving) {
  return `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
  ${leaving ? LEFT_BEHIND : TOGETHER}
</svg>`;
}

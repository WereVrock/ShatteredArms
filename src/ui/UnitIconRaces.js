// Race portraits shared by every unit-icon composition, including mounted units.
import { raceOf } from '../config/RaceConfig.js';
import { beastLayer } from './UnitIconBeasts.js';

// Original skull artwork, normalized by raceBadge below.
function skullLayer() {
  return `
    <circle cx="15" cy="15" r="13" fill="#d8d0b8" stroke="#a89c80" stroke-width="1.2"/>
    <rect x="8" y="26" width="14" height="8" rx="1" fill="#d8d0b8" stroke="#a89c80" stroke-width="1.2"/>
    <circle cx="10" cy="15" r="3.5" fill="#1a1408"/>
    <circle cx="20" cy="15" r="3.5" fill="#1a1408"/>
    <polygon points="15,21 12,25 18,25" fill="#1a1408"/>
  `;
}

// Animated artwork: a puppet board (kukla tahtası). A control bar with
// strings running down to a skull puppet and its body block.
function puppetLayer() {
  return `
    <rect x="3" y="2" width="28" height="4" rx="1.5" fill="#7a5a34" stroke="#3f2a1a" stroke-width="1.1"/>
    <path d="M9 6 L13 17 M18 6 L18 14 M27 6 L23 17" fill="none" stroke="#e8dfc4" stroke-width=".9"/>
    <circle cx="18" cy="20" r="6.5" fill="#d8d0b8" stroke="#a89c80" stroke-width="1.1"/>
    <circle cx="16" cy="19.5" r="1.3" fill="#1a1408"/>
    <circle cx="20" cy="19.5" r="1.3" fill="#1a1408"/>
    <rect x="12" y="27" width="12" height="7" rx="1" fill="#8b6038" stroke="#3f2a1a" stroke-width="1.1"/>
  `;
}

// Original goblin artwork, normalized by raceBadge below.
function goblinLayer() {
  return `
    <!-- Ear and profile face right; the hooked nose and jutting jaw define the silhouette. -->
    <path d="M 76 13 L 64 4 L 73 21 Z" fill="#6a8a3a" stroke="#3d5220" stroke-width="1.2" stroke-linejoin="round"/>
    <path d="M 73 12 Q 74 3 84 4 Q 92 4 93 11 L 99 19 Q 98 21 93 20 L 91 22 L 96 24 Q 94 29 85 29 Q 75 28 72 21 Z" fill="#6a8a3a" stroke="#3d5220" stroke-width="1.2" stroke-linejoin="round"/>
    <path d="M 84 12 L 90 14" stroke="#26371a" stroke-width="2"/>
    <circle cx="88" cy="15" r="1.7" fill="#1a1408"/>
    <path d="M 85 23 Q 90 25 95 24" fill="none" stroke="#1a1408" stroke-width="1.2"/>
  `;
}

// Elite goblin steel cap, drawn over goblinLayer's head (same coordinates).
function eliteHelm() {
  return `
    <path d="M 71.5 15 Q 70 1 84 1 Q 96 1.5 95 13 L 93 14.5 Q 84 12.5 71.5 15 Z" fill="#8d949b" stroke="#40454b" stroke-width="1.2" stroke-linejoin="round"/>
    <path d="M 72 13 Q 84 10.5 94 12" fill="none" stroke="#c9ced3" stroke-width="1.6"/>
    <path d="M 83 2 Q 84 7 83.5 11" fill="none" stroke="#40454b" stroke-width="1"/>
  `;
}

// Faces use a 36 x 36 tile. Distinct silhouettes remain legible on army cards.
function face(race) {
  if (race === 'freeFolk') return `<path d="M8 22 Q10 19 11 11 Q12 6 15 7 Q18 9 21 7 Q25 6 26 11 L28 22 Q31 22 34 19 Q35 24 30 26 Q18 30 6 26 Q1 24 2 19 Q5 22 8 22Z" fill="#8b6038" stroke="#3f2a1a" stroke-width="1.3" stroke-linejoin="round"/><path d="M10 20 Q18 23 27 20 L28 23 Q18 26 9 23Z" fill="#493021"/><path d="M16 21 Q18 22 20 21" fill="none" stroke="#d5b97a" stroke-width="1.2"/>`;
  if (race === 'goblinElite') return `<g transform="translate(-64 3)">${goblinLayer()}${eliteHelm()}</g>`;
  if (race === 'goblin' || race === 'champion') return `<g transform="translate(-64 3)">${goblinLayer()}</g>`;
  if (race === 'skeleton') return `<g transform="translate(3 0)">${skullLayer()}</g>`;
  if (race === 'animated') return `<g transform="translate(3 0)">${puppetLayer()}</g>`;
  if (race === 'chargob') return `<g transform="scale(.36)">${beastLayer('chargob', { fill: '#7a6a5c', stroke: '#2e241a', cut: '#1a1408', trim: '#e8dfc4' })}</g>`;
  if (race === 'elf') return `
    <path d="M9 29 Q5 20 8 10 Q10 2 19 2 Q27 2 28 10 L25 13 L14 29Z" fill="#9a7c3d" stroke="#564626" stroke-width="1"/>
    <path d="M13 8 Q19 5 24 9 Q26 11 26 14 Q26 16 28.5 19 Q29 20 26 20.5 L26 23 Q27 24 25 25 Q23 28 19 30 Q16 30 13 27 Q10 23 10 17 Q10 11 13 8Z" fill="#e2c29f" stroke="#765b4a" stroke-width="1" stroke-linejoin="round"/>
    <path d="M13 16 Q8 12 3 9 Q7 17 12 20 Q15 20 15 17Z" fill="#e2c29f" stroke="#765b4a" stroke-width="1" stroke-linejoin="round"/>
    <path d="M7 12 Q10 15 13 17" fill="none" stroke="#b48c79" stroke-width=".7"/>
    <path d="M9 14 Q8 5 16 3 Q24 1 27 8 Q23 6 19 7 Q15 8 12 13 L11 16Z" fill="#d5bb62"/>
    <path d="M20 14 Q22 13 24 14" fill="none" stroke="#846b4d" stroke-width=".8"/>
    <path d="M21 16 Q23 15 25 16 Q23 17.5 21 16Z" fill="#4c5144"/>
    <path d="M23 24 Q24.5 24.5 26 23.8" fill="none" stroke="#a27068" stroke-width=".8"/>
    <path d="M11 20 Q9 26 11 31" fill="none" stroke="#d5bb62" stroke-width="2" stroke-linecap="round"/>`;
  const skin = { human: '#d3a078', elf: '#e2c29f', dwarf: '#c99570',
    hobgoblin: '#99a24e', orc: '#71824a', troll: '#929084' }[race] || '#d3a078';
  const ears = race === 'hobgoblin' || race === 'orc'
      ? '<path d="M9 12 L1 9 L8 23 M27 12 L35 9 L28 23"/>' : '';
  let details = '';
  if (race === 'dwarf') details = '<path d="M7 17 L12 21 L18 18 L24 21 L29 17 L28 29 L18 36 L8 29Z" fill="#894f29"/><path d="M12 24 L14 31 M18 24 V33 M24 24 L22 31" stroke="#d8a35f"/><path d="M6 13 Q6 0 18 2 Q30 0 30 13Z" fill="#9a9da0"/>';
  else if (race === 'orc' || race === 'troll') details = '<path d="M9 25 Q18 32 27 25" fill="#30261b"/><path d="M10 28 L9 19 L15 28 M26 28 L27 19 L21 28" fill="#eee1bb"/>' + (race === 'troll' ? '<path d="M6 10 L9 1 L15 5 L20 0 L26 5 L30 13" fill="#53594b"/><ellipse cx="18" cy="21" rx="5" ry="4" fill="#777265"/>' : '<path d="M8 12 L15 15 M28 12 L21 15" stroke="#344322" stroke-width="3"/>');
  else if (race === 'hobgoblin') details = '<path d="M7 13 L14 16 M29 13 L22 16" stroke="#4b5228" stroke-width="3"/><path d="M12 27 L12 22 L15 27 M24 27 L24 22 L21 27" fill="#e8dfbc"/>';
  else details = '<path d="M8 15 Q4 0 18 2 Q32 0 28 15 L23 7 L10 10Z" fill="#60432e"/><path d="M12 26 H24" stroke="#704534"/>';
  return `<g fill="${skin}" stroke="#302b23" stroke-width="1.2">${ears}<path d="M8 10 Q18 1 28 10 L28 24 Q18 38 8 24Z"/></g><path d="M10 17 H14 M22 17 H26" stroke="#25251e" stroke-width="2.5"/>${details}`;
}

export function raceBadge(typeDef) {
  if (!typeDef) return '';
  let race = typeDef.id?.startsWith('freeFolk') ? 'freeFolk' : raceOf(typeDef).id;
  if (race === 'goblin' && typeDef.bodyVariant === 'goblinElite') race = 'goblinElite';
  return `<g data-race-badge="${race}" transform="translate(54.8 54.8) scale(1.2)"><circle cx="18" cy="18" r="18" fill="#201f20" stroke="#b6a57b" stroke-width="1.2"/>${face(race)}</g>`;
}

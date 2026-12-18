// Decides the NEXT campaign battle early (terrain seed, biome, enemy army)
// so the between-battle screens can show it and the player builds the army
// to match. CampaignFlow._beginBattle consumes the same object, so what was
// shown is exactly what is fought.
import { generateAIRoster } from './CampaignBattleBuilder.js';
import { CampaignState } from './CampaignState.js';
import { singleBiomeIdFor } from '../sim/BiomeField.js';
import { UnitTypes } from '../config/UnitTypes.js';
import { unitIconSvg } from '../ui/UnitIcon.js';

function randomSeed() {
  return ((Math.random() * 0x7fffffff) | 0) || 1;
}

// Returns state.nextBattle for `battleIndex`, creating it when missing.
export function ensureNextBattle(state, battleIndex) {
  const nb = state.nextBattle;
  if (nb && nb.index === battleIndex) return nb;
  const seed = randomSeed();
  state.nextBattle = {
    index: battleIndex,
    seed,
    biomeId: singleBiomeIdFor(seed),
    aiRoster: generateAIRoster(battleIndex, state.aiRoster, state.difficulty)
  };
  CampaignState.save(state);
  return state.nextBattle;
}

function biomeLabel(id) {
  return id.charAt(0).toUpperCase() + id.slice(1);
}

// DOM block for the left info panel: biome + enemy units grouped by type.
export function buildNextBattleElement(nb) {
  const wrap = document.createElement('div');
  wrap.className = 'campaign-next-battle';

  const head = document.createElement('div');
  head.className = 'campaign-info-section';
  head.textContent = `Next battle — ${biomeLabel(nb.biomeId)}`;
  wrap.appendChild(head);

  const groups = new Map();
  for (const e of nb.aiRoster) {
    const g = groups.get(e.typeId) || { typeId: e.typeId, units: 0, men: 0 };
    g.units += 1;
    g.men += e.aliveCount;
    groups.set(e.typeId, g);
  }
  for (const g of groups.values()) {
    const typeDef = UnitTypes[g.typeId];
    if (!typeDef) continue;
    const row = document.createElement('div');
    row.className = 'campaign-info-card';
    const icon = document.createElement('div');
    icon.className = 'campaign-info-card-icon';
    icon.innerHTML = unitIconSvg(typeDef);
    row.appendChild(icon);
    const name = document.createElement('div');
    name.textContent = `${typeDef.displayName} ×${g.units} (${g.men})`;
    row.appendChild(name);
    wrap.appendChild(row);
  }
  return wrap;
}

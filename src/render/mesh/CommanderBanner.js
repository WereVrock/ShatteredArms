// ===== CommanderBanner.js =====
// The commander's banner (see sim/Commander.js), carried in the free hand of
// his bannerman (the soldier with `cmdBannerman`).
//   goblin kinds and orcs: a skull pole (the officers' skull pole, mesh/
//     OfficerSkullPole.js) hung with ragged team-colour rags. The rags are one
//     ClothSheet (cloth physics like every banner and cape).
//   everyone else: the ordinary cloth banner (BannerBuilder.js).
// Returns { swing, bannerRoot }. `swing` pivots at the hand: SoldierView
// rotates it side to side while the bannerman waves (an order was given).
// `bannerRoot` is the cloth's own group (wind yaw turns it about the pole).
import * as THREE from 'three';
import { cachedGeometry, cachedMaterial } from './MeshCache.js';
import { mergeColoredGeometries, paint, partMatrix } from './MeshMerge.js';
import { clothGeometry, clothMaterial, steps } from './ClothSheet.js';
import { addSkullPole } from './OfficerSkullPole.js';
import { createBannerKit, POLE_LENGTH, POLE_LEAN, HOIST_DROP } from './BannerBuilder.js';

const SKULL_LOOK = new Set(['goblin', 'goblinElite', 'goblinSlave', 'hobgoblin', 'goblinWarlord', 'orc', 'orcBrute']);

// The goblin officer pole's own numbers (OfficerSkullPole.js, held in the hand).
const GOBLIN_HAND = [-0.14, 0.38, 0.05];
const POLE_OUT_LEAN = 0.16;
const POLE_LEN = 0.70;
const RAG_DROP = 0.16; // how far below the skull the rags are sewn on
const DIRT = 0x3a3022;

export function commanderBannerUsesSkull(bodyVariant) {
  return SKULL_LOOK.has(bodyVariant);
}

// Ragged rags hanging off the pole, streaming out along -X and drooping. The
// tail edge is torn: its length varies across the sheet.
function ragSpec(teamHex, slot) {
  const phase = slot * 1.37;
  const base = new THREE.Color(teamHex);
  const dirt = new THREE.Color(DIRT);
  const tmp = new THREE.Color();
  return {
    us: steps(0, 1, 14),
    vs: steps(-1, 1, 12),
    phase,
    rest(u, v) {
      const torn = 0.55 + 0.45 * Math.abs(Math.sin(v * 5.3 + 1.1)) + 0.12 * Math.sin(v * 13.0);
      const reach = 0.46 * torn;
      const y = v * 0.14 - 0.16 * u * u * torn;
      return [-u * reach, y, 0];
    },
    flapDir: () => [0, 0.1, 1],
    wave(u, v, t) {
      const amp = 0.09 * Math.pow(u, 1.2);
      return amp * (Math.sin(u * 8.0 - t * 6.8 + phase + v * 1.3)
        + 0.4 * Math.sin(u * 14.0 + v * 2.2 - t * 10.2 + phase * 1.7));
    },
    color(u, v) {
      const t = Math.min(0.85, 0.12 + 0.32 * u + 0.14 * Math.sin(v * 9.0 + u * 3.0));
      return tmp.copy(base).lerp(dirt, t).getHex();
    }
  };
}

function skullPoleGeometry() {
  return cachedGeometry('commanderBanner.skullPole', () => {
    const entries = [];
    const add = (geo, hex, p = [0, 0, 0, 0, 0, 0]) => {
      entries.push({ geometry: paint(geo, hex), matrix: partMatrix(...p) });
    };
    addSkullPole(add, false, true, false);
    const geo = mergeColoredGeometries(entries);
    // Re-centre on the hand so the swing group can pivot there.
    geo.translate(-GOBLIN_HAND[0], -GOBLIN_HAND[1], -GOBLIN_HAND[2]);
    return geo;
  });
}

function skullKit(teamHex, slot, hand) {
  const s = Math.max(1, Math.min(1.8, hand.handY / GOBLIN_HAND[1]));
  const swing = new THREE.Group();
  swing.position.set(-hand.handX, hand.handY, hand.handZ);
  swing.scale.setScalar(s);
  const mat = cachedMaterial('commanderBanner.skullMat', () => new THREE.MeshLambertMaterial({ vertexColors: true }));
  swing.add(new THREE.Mesh(skullPoleGeometry(), mat));

  const bannerRoot = new THREE.Group();
  const d = POLE_LEN - RAG_DROP;
  bannerRoot.position.set(-d * Math.sin(POLE_OUT_LEAN), d * Math.cos(POLE_OUT_LEAN), 0);
  const geo = clothGeometry(`commanderBanner.rags.${teamHex}.${slot}`, () => ragSpec(teamHex, slot));
  bannerRoot.add(new THREE.Mesh(geo, clothMaterial()));
  swing.add(bannerRoot);
  return { swing, bannerRoot };
}

function clothKit(teamHex, typeId, slot, hand) {
  const kit = createBannerKit(teamHex, typeId, slot);
  const swing = new THREE.Group();
  swing.position.set(-hand.handX, hand.handY, hand.handZ);
  const along = (dist) => [-dist * Math.sin(POLE_LEAN), dist * Math.cos(POLE_LEAN), 0];
  const [mx, my, mz] = along(POLE_LENGTH / 2);
  kit.pole.position.set(mx, my, mz);
  kit.pole.rotation.z = POLE_LEAN;
  const [hx, hy, hz] = along(POLE_LENGTH - HOIST_DROP);
  kit.bannerRoot.position.set(hx, hy, hz);
  swing.add(kit.pole);
  swing.add(kit.bannerRoot);
  return { swing, bannerRoot: kit.bannerRoot };
}

// teamHex: the soldier's team colour; hand: the body's SWORD_ARM_ANCHORS entry.
export function createCommanderBanner(teamHex, bodyVariant, typeId, slot, hand) {
  return commanderBannerUsesSkull(bodyVariant)
    ? skullKit(teamHex, slot, hand)
    : clothKit(teamHex, typeId, slot, hand);
}

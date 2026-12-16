import { CombatConfig } from '../config/CombatConfig.js';
import { ChargobBody } from './ChargobBody.js';
import { CorpseRules } from './CorpseRules.js';
import { CavalryRideThrough } from './CavalryRideThrough.js';

// Physical collision between soldiers. Runs after MovementSystem so that any
// voluntary movement has already been applied; the collision pass then pushes
// overlapping pairs apart.
//
// Uses the shared SpatialGrid. Cell size is 2.0, query radius 1 cell covers
// ±2 world units of neighbourhood — more than enough for a 0.5 separation
// threshold, and cheap.
//
// Push is split by inverse mass: two colliding soldiers each take a share of
// the correction proportional to the OTHER's mass over the total. A cavalry
// man (mass 4.5) hitting an archer (0.9) shoves the archer 83% of the overlap
// and barely moves itself.
//
// Knocked-down soldiers are skipped — they are on the ground and don't shove
// or get shoved. Dead soldiers are excluded (isAlive() check).
//
// Does NOT set movedThisTick on the pushed soldiers: being shoved is not
// voluntary movement, so FacingSystem won't turn them to face the shove
// direction, and a braced spearman stays braced while being pressed.
//
// CHARGOB BEASTS are not circles: see ChargobBody. A pair with a beast is
// tested circle by circle (the beast has a row of circles along its body), so
// a handler cannot stand inside the head. Dead beasts stay in the way: their
// corpses are immovable obstacles for everybody alive (_blockByCorpses).

const _ca = { x: 0, z: 0, r: 0 };
const _cb = { x: 0, z: 0, r: 0 };

export class CollisionSystem {
  constructor(spatialGrid) {
    this.spatialGrid = spatialGrid;
    // Reusable candidate buffer. Every alive soldier runs one nearby
    // query per tick, so the previous version allocated ~2000 arrays
    // per tick. The buffer is only used within a single soldier's
    // inner loop, so reuse is safe.
    this._nearbyBuf = [];
    this._corpses = [];
  }

  update(allSoldiers) {
    // Default radius for any unit type that doesn't declare collisionRadius.
    // Two default soldiers therefore still separate at exactly minSeparation.
    const defaultRadius = CombatConfig.collision.minSeparation / 2;
    const beastBound = ChargobBody.BOUND_RADIUS;

    // Upper bound for any pair's separation, used only to reject far
    // candidates cheaply (see the distance test in the inner loop).
    let maxRadius = defaultRadius;
    for (let i = 0; i < allSoldiers.length; i++) {
      const def = allSoldiers[i].unitTypeDef;
      const r = def.chargobBeast === true ? beastBound : def.collisionRadius;
      if (r !== undefined && r > maxRadius) maxRadius = r;
    }

    for (const a of allSoldiers) {
      if (!a.isAlive()) continue;
      if (a.state === 'knockedDown') continue;

      const aBeast = a.unitTypeDef.chargobBeast === true;
      const radiusA = aBeast ? beastBound : (a.unitTypeDef.collisionRadius ?? defaultRadius);
      // A beast is long: its neighbours can be farther than one cell away.
      const nearby = this.spatialGrid.queryNearbyInto(
        this._nearbyBuf, a.pos.x, a.pos.z, aBeast ? 2 : 1);

      const farSep = radiusA + maxRadius;
      const farSepSq = farSep * farSep;

      for (const b of nearby) {
        // Pair ownership first (also covers b === a): half the candidates
        // leave here without touching isAlive() or state.
        if (a.id >= b.id) continue;
        // Any pair this far apart is also past its own minSep.
        const fdx = b.pos.x - a.pos.x;
        const fdz = b.pos.z - a.pos.z;
        if (fdx * fdx + fdz * fdz >= farSepSq) continue;
        if (!b.isAlive()) continue;
        if (b.state === 'knockedDown') continue;

        // A beast is a row of circles, not one circle.
        if (aBeast || b.unitTypeDef.chargobBeast === true) {
          this._collideBodies(a, b, defaultRadius);
          continue;
        }

        // Pair separation is the sum of both radii, so a horseman shoves
        // further out than a footman without changing infantry-vs-infantry.
        const radiusB = b.unitTypeDef.collisionRadius ?? defaultRadius;
        const minSep = radiusA + radiusB;
        const minSepSq = minSep * minSep;

        const dx = b.pos.x - a.pos.x;
        const dz = b.pos.z - a.pos.z;
        const dSq = dx * dx + dz * dz;
        if (dSq >= minSepSq) continue;

        // Extremely rare co-location — nudge them apart along +X.
        if (dSq < 0.0001) {
          a.pos.x -= 0.01;
          b.pos.x += 0.01;
          continue;
        }

        const d = Math.sqrt(dSq);
        const overlap = minSep - d;
        const nx = dx / d;
        const nz = dz / d;

        const massA = CavalryRideThrough.massAgainst(a, b);
        const massB = CavalryRideThrough.massAgainst(b, a);
        const totalMass = massA + massB;

        // Each soldier is pushed by the OTHER's mass share. Heavy attacker
        // pushes light defender far; light attacker barely moves heavy one.
        const pushA = overlap * (massB / totalMass);
        const pushB = overlap * (massA / totalMass);

        a.pos.x -= nx * pushA;
        a.pos.z -= nz * pushA;
        b.pos.x += nx * pushB;
        b.pos.z += nz * pushB;

        // Mark both soldiers as externally moved. MovementSystem reads
        // (and clears) this on the soldier's next walk decision, so the
        // slot-walk logic knows the displacement was not voluntary.
        a.pushedSinceLastMovement = true;
        b.pushedSinceLastMovement = true;
      }
    }

    this._blockByCorpses(allSoldiers, defaultRadius);
  }

  // Circle-by-circle collision of a pair where at least one is a chargob beast.
  _collideBodies(a, b, defaultRadius) {
    const na = ChargobBody.count(a);
    const nb = ChargobBody.count(b);
    const massA = a.effectiveMass;
    const massB = b.effectiveMass;
    const totalMass = massA + massB;

    for (let i = 0; i < na; i++) {
      for (let j = 0; j < nb; j++) {
        // Re-read every time: an earlier push moved the soldiers.
        const ca = ChargobBody.circle(a, i, defaultRadius, _ca);
        const cb = ChargobBody.circle(b, j, defaultRadius, _cb);
        const minSep = ca.r + cb.r;
        const dx = cb.x - ca.x;
        const dz = cb.z - ca.z;
        const dSq = dx * dx + dz * dz;
        if (dSq >= minSep * minSep) continue;

        if (dSq < 0.0001) {
          a.pos.x -= 0.01;
          b.pos.x += 0.01;
          continue;
        }

        const d = Math.sqrt(dSq);
        const overlap = minSep - d;
        const nx = dx / d;
        const nz = dz / d;
        const pushA = overlap * (massB / totalMass);
        const pushB = overlap * (massA / totalMass);

        a.pos.x -= nx * pushA;
        a.pos.z -= nz * pushA;
        b.pos.x += nx * pushB;
        b.pos.z += nz * pushB;
        a.pushedSinceLastMovement = true;
        b.pushedSinceLastMovement = true;
      }
    }
  }

  // Dead chargob beasts are immovable obstacles: every living soldier is pushed
  // out of their (flank-lying) body. Thrown / knocked-down soldiers fly over.
  _blockByCorpses(allSoldiers, defaultRadius) {
    const corpses = this._corpses;
    corpses.length = 0;
    // Corpses fade away within a second unless "Permanent corpses" is on.
    if (!CorpseRules.permanent) return;
    for (let i = 0; i < allSoldiers.length; i++) {
      const s = allSoldiers[i];
      if (!s.isAlive() && ChargobBody.isBody(s)) corpses.push(s);
    }
    if (corpses.length === 0) return;

    const grow = ChargobBody.CORPSE_GROW;
    const corpseReach = ChargobBody.BOUND_RADIUS * grow;
    const beastBound = ChargobBody.BOUND_RADIUS;

    for (let i = 0; i < allSoldiers.length; i++) {
      const a = allSoldiers[i];
      if (!a.isAlive() || a.state === 'knockedDown' || a.airborneTicksLeft > 0) continue;
      const aBeast = a.unitTypeDef.chargobBeast === true;
      const reachA = aBeast ? beastBound : (a.unitTypeDef.collisionRadius ?? defaultRadius);
      const na = ChargobBody.count(a);

      for (let k = 0; k < corpses.length; k++) {
        const c = corpses[k];
        const fdx = c.pos.x - a.pos.x;
        const fdz = c.pos.z - a.pos.z;
        const far = reachA + corpseReach;
        if (fdx * fdx + fdz * fdz >= far * far) continue;

        for (let m = 0; m < ChargobBody.count(c); m++) {
          for (let j = 0; j < na; j++) {
            const ca = ChargobBody.circle(a, j, defaultRadius, _ca);
            const cb = ChargobBody.circle(c, m, defaultRadius, _cb, grow);
            const minSep = ca.r + cb.r;
            const dx = ca.x - cb.x;
            const dz = ca.z - cb.z;
            const dSq = dx * dx + dz * dz;
            if (dSq >= minSep * minSep) continue;
            if (dSq < 0.0001) {
              a.pos.x += 0.01;
              continue;
            }
            const d = Math.sqrt(dSq);
            const overlap = minSep - d;
            a.pos.x += (dx / d) * overlap;
            a.pos.z += (dz / d) * overlap;
            a.pushedSinceLastMovement = true;
          }
        }
      }
    }
  }
}
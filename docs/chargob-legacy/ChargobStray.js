import { ChargobHerdConfig as H } from '../config/ChargobHerdConfig.js';
import { ChargobHerdArea } from './ChargobHerdArea.js';
import { ChargobTension } from './ChargobTension.js';

// Strays. A beast (beast.beastStray) becomes a stray when
//   - its run is over (ChargobTension.advanceRuns), or
//   - HERD STRAY: it was pushed out of the herd area and no handler
//     (formation) stands near it. This one can be switched off:
//     ChargobHerdConfig.strayEnabled = false, or in the browser console
//     window.__chargobNoStray = true. Then such a beast is only pushed back in.
// A stray stands still. ChargobUnitAI sends a handler who pulls it back; it
// is a stray no more once it is back inside the area.

function formationNear(unit, b, r2) {
  const soldiers = unit.soldiers;
  for (let i = 0; i < soldiers.length; i++) {
    const s = soldiers[i];
    if (!s.isAlive()) continue;
    const st = s.state;
    if (st === 'routing' || st === 'shattered') continue;
    const dx = s.pos.x - b.pos.x;
    const dz = s.pos.z - b.pos.z;
    if (dx * dx + dz * dz <= r2) return true;
  }
  return false;
}

export const ChargobStray = {
  enabled() {
    if (!H.strayEnabled) return false;
    if (typeof window !== 'undefined' && window.__chargobNoStray === true) return false;
    return true;
  },

  // Per tick, after ChargobHerdArea.update.
  update(unit, line) {
    const herd = unit._herd;
    if (!herd) return;
    const on = ChargobStray.enabled();
    const r2 = H.strayHandlerRadius * H.strayHandlerRadius;

    for (let i = 0; i < line.length; i++) {
      const b = line[i];
      ChargobTension.ensure(b);

      if (b.runTicks > 0) {
        b.strayOutTicks = 0;
        continue;
      }

      if (b.beastStray) {
        b.strayTicks++;
        if (b.strayTicks >= H.strayMinTicks
            && ChargobHerdArea.overshoot(herd, b.pos.x, b.pos.z) < H.strayReturnMargin) {
          b.beastStray = false;
          b.strayTicks = 0;
        }
        continue;
      }

      if (!on) {
        b.strayOutTicks = 0;
        continue;
      }

      const st = b.state;
      if (st === 'engaged' || st === 'staggered' || st === 'knockedDown' || b.airborneTicksLeft > 0) {
        b.strayOutTicks = 0;
        continue;
      }

      const over = ChargobHerdArea.overshoot(herd, b.pos.x, b.pos.z);
      if (over > H.strayOutside && !formationNear(unit, b, r2)) b.strayOutTicks++;
      else b.strayOutTicks = 0;

      if (b.strayOutTicks >= H.strayOutTicks) {
        b.beastStray = true;
        b.strayTicks = 0;
        b.strayOutTicks = 0;
      }
    }
  }
};
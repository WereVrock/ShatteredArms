// Animated race (experimental): Animators revive skeletons by channel, a dead
// Animator takes its three skeletons with it, and "Abandon animated" vanishes
// the skeletons 5 s later. No enemies, so nothing else moves them.
import { unit, FACE_SOUTH } from './helpers.js';

const HZ = 15;
const SEC = (s) => Math.round(s * HZ);

let log = null;

function skeletonsOf(u) {
  return u.soldiers.filter((s) => s.isAnimated && !s.isAnimator);
}

export default {
  id: 'animated-channel',
  name: 'Animated: channel, linked death, abandon',
  description: 'One animated spearman unit. A killed skeleton is revived by its Animator after the channel. A killed Animator takes its skeletons with it. Abandon vanishes the rest after 5 s.',
  maxTicks: SEC(90),
  aiTeams: [],
  build() {
    log = { revivedAt: null, killedAt: null, animatorKilledAt: null, vanishedAfter: null, abandonAt: null, abandonedVanishAt: null, notes: [] };
    return [
      unit('blue-animated', 'blue', 'animatedSpearmanNoShield', -6, 0, FACE_SOUTH, { rows: 3, cols: 4 })
    ];
  },
  onTick(ctx) {
    const u = ctx.sim.unitsById.get('blue-animated');
    if (!u) return;
    const skel = skeletonsOf(u);
    if (ctx.tick === 2) {
      const animators = u.soldiers.filter((s) => s.isAnimator);
      log.notes.push(`setup: ${animators.length} animators, ${skel.length} skeletons, ${u.soldiers.length} soldiers`);
    }
    // Kill one skeleton at t = 10 s (the unit has settled into its formation by then).
    if (ctx.tick === SEC(10)) {
      const victim = skel[0];
      victim.hp = 0;
      victim.state = 'dead';
      log.killedAt = ctx.tick;
      log.victimId = victim.id;
    }
    // Revival: the victim's slot is alive again, with a new id.
    if (log.killedAt !== null && log.revivedAt === null && ctx.tick > log.killedAt) {
      const alive = skeletonsOf(u).filter((s) => s.isAlive()).length;
      if (alive === skel.length) log.revivedAt = ctx.tick;
    }
    // Kill an Animator at t = 40 s: its skeletons vanish at once.
    if (ctx.tick === SEC(40)) {
      const animator = u.soldiers.find((s) => s.isAnimator && s.isAlive());
      const bound = skeletonsOf(u).filter((s) => s.animatorId === animator.id && s.isAlive()).length;
      log.notes.push(`killing animator ${animator.id} with ${bound} living skeletons bound`);
      animator.hp = 0;
      animator.state = 'dead';
      log.animatorKilledAt = ctx.tick;
    }
    if (log.animatorKilledAt !== null && log.vanishedAfter === null) {
      const left = skeletonsOf(u).filter((s) => s.isAlive()).length;
      if (ctx.tick > log.animatorKilledAt) {
        log.notes.push(`t+${ctx.tick - log.animatorKilledAt} ticks after animator death: ${left} skeletons alive`);
        log.vanishedAfter = ctx.tick;
      }
    }
    // Abandon at t = 60 s: skeletons vanish 5 s later.
    if (ctx.tick === SEC(60)) {
      log.notes.push(`abandon accepted: ${u.abandonAnimated()}`);
      log.abandonAt = ctx.tick;
    }
    if (ctx.tick === SEC(60) + 2) {
      const free = ctx.sim.unitsById.get('blue-animated~free');
      const serial = u.orderSerial;
      u.issueFormationOrder(u.formationOrigin.x + 3, u.formationOrigin.z, u.formationFacing, 4);
      const fserial = free ? free.orderSerial : -1;
      if (free) free.issueFormationOrder(0, 0, 0, 4);
      log.notes.push(`split: free unit ${free ? free.soldiers.length : 'MISSING'} soldiers, original ${u.soldiers.length}; animators took order: ${u.orderSerial !== serial}; free unit took order: ${free ? free.orderSerial !== fserial : 'n/a'}`);
    }
    if (log.abandonAt !== null && log.abandonedVanishAt === null) {
      const free = ctx.sim.unitsById.get('blue-animated~free');
      const alive = free ? free.soldiers.filter((s) => s.isAlive()).length : 99;
      if (free && alive === 0) log.abandonedVanishAt = ctx.tick;
    }
  },
  onEnd(ctx) {
    const rev = log.revivedAt !== null ? `${((log.revivedAt - log.killedAt) / HZ).toFixed(2)} s after the kill` : 'NOT revived';
    ctx.log(`revival: ${rev} (channel 15 s rested)`);
    for (const n of log.notes) ctx.log(n);
    const ab = log.abandonedVanishAt !== null ? `${((log.abandonedVanishAt - log.abandonAt) / HZ).toFixed(2)} s after abandon` : 'skeletons did NOT crumble';
    ctx.log(`abandon: ${ab} (expected about 5 s)`);
  }
};

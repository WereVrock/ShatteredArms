// Animated race (experimental): Animators hold back, fight when switched on,
// provoked or left alone with no skeletons, and rout together (all skeletons
// then collapse). No enemies: states are poked directly.
import { unit, FACE_SOUTH } from './helpers.js';

const HZ = 15;
const SEC = (s) => Math.round(s * HZ);
const notes = [];

const animatorsOf = (u) => u.soldiers.filter((s) => s.isAnimator);
const skeletonsOf = (u) => u.soldiers.filter((s) => s.isAnimated && !s.isAnimator);
const fighting = (u) => animatorsOf(u).filter((a) => a.animatorFighting).length;

export default {
  id: 'animated-fight',
  name: 'Animated: hold back, fight toggle, group rout',
  description: 'Animators hold back by default, fight on the toggle, when hurt or when no skeleton is left; routed Animators collapse the skeletons.',
  maxTicks: SEC(40),
  aiTeams: [],
  build() {
    notes.length = 0;
    return [
      unit('a', 'blue', 'animatedSwordsmanNoShield', -6, 0, FACE_SOUTH, { rows: 3, cols: 4 }),
      unit('b', 'blue', 'animatedSpearmanNoShield', 6, 0, FACE_SOUTH, { rows: 3, cols: 4 })
    ];
  },
  onTick(ctx) {
    const a = ctx.sim.unitsById.get('a');
    const b = ctx.sim.unitsById.get('b');
    if (!a || !b) return;
    const t = ctx.tick;
    if (t === SEC(3)) {
      const an = animatorsOf(a)[0];
      notes.push(`start: ${fighting(a)}/${animatorsOf(a).length} fighting, weapon ${an.unitTypeDef.weaponType}/${an.unitTypeDef.weaponMatchupKey}, spear unit animator weapon ${animatorsOf(b)[0].unitTypeDef.weaponType}`);
      notes.push(`toggle allowed: ${a.canToggleAnimatorsFight()}`);
      a.setAnimatorsFight(true);
    }
    if (t === SEC(4)) {
      notes.push(`toggle on: ${fighting(a)}/${animatorsOf(a).length} fighting`);
      a.setAnimatorsFight(false);
    }
    if (t === SEC(6)) notes.push(`toggle off: ${fighting(a)} fighting`);
    if (t === SEC(7)) animatorsOf(a)[0].hp -= 1;
    if (t === SEC(8)) notes.push(`one hurt: ${fighting(a)} fighting (expect 1)`);
    if (t === SEC(18)) notes.push(`10 s after the hit: ${fighting(a)} fighting (expect 0)`);
    if (t === SEC(20)) {
      for (const s of skeletonsOf(a)) { s.hp = 0; s.state = 'dead'; }
    }
    if (t === SEC(21)) notes.push(`no skeleton left: ${fighting(a)}/${animatorsOf(a).length} fighting, toggle allowed ${a.canToggleAnimatorsFight()}`);
    // Unit b: break the Animators' morale; the group rout should take them all.
    if (t === SEC(25)) {
      notes.push(`b before: ${skeletonsOf(b).filter((s) => s.isAlive()).length} skeletons alive`);
    }
    // Hold the Animators at zero morale for two seconds (morale regrows each tick otherwise).
    if (t >= SEC(25) && t < SEC(27)) for (const s of animatorsOf(b)) s.morale = -50;
    if (t === SEC(25) + 2) {
      const states = animatorsOf(b).map((s) => s.state).join(',');
      const free = ctx.sim.unitsById.get('b~free');
      notes.push(`b after: animators ${states}; split-off unit ${free ? free.soldiers.filter((s) => s.isAlive()).length + ' skeletons alive, uncontrolled=' + free.uncontrolled : 'MISSING'}`);
    }
  },
  onEnd(ctx) {
    for (const n of notes) ctx.log(n);
  }
};

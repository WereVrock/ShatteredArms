// What an attack order on a unit's companions is aimed at (unit.focusPart):
//   null    the handlers (and every unit without parts)
//   'herd'  the beasts standing in the herd
//   number  one detached hound, stray or charging beast (its soldier id)
// Every reader of an attack target goes through here, so a beast order keeps
// working after the handlers are dead and ends when its beasts are gone.

function aimsAtBeasts(target, part) {
  return part !== null && part !== undefined && target.companionKind !== 'horse';
}

export const FocusPart = {
  // The part a click on beast `b` selects.
  ofBeast(b) {
    return b.beastStray || b.beastDetached ? b.id : 'herd';
  },

  // Living soldiers the order is aimed at.
  members(target, part) {
    if (!aimsAtBeasts(target, part)) return target.getAliveSoldiers();
    return target.companions.filter(b => b.isAlive()
      && (part === 'herd' ? !b.beastStray && !b.beastDetached : b.id === part));
  },

  gone(target, part) {
    if (!aimsAtBeasts(target, part)) return target.isDefeated();
    return FocusPart.members(target, part).length === 0;
  },

  center(target, part) {
    if (!aimsAtBeasts(target, part)) return target.getCenter();
    const list = FocusPart.members(target, part);
    if (list.length === 0) return target.getCenter();
    let x = 0;
    let z = 0;
    for (const s of list) {
      x += s.pos.x;
      z += s.pos.z;
    }
    return { x: x / list.length, z: z / list.length };
  }
};

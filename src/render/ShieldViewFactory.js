import { SoldierMeshFactory } from './SoldierMeshFactory.js';

// Picks the correct procedural shield mesh for a unit's body variant.
//
// Goblins get a small round crude shield; every other body variant gets
// the larger banner shield. The variant parameter is exactly the value
// Soldier.bodyVariant holds ('blob', 'skeleton', or 'goblin'), so the
// composer can pass it straight through.
//
// Mirrors WeaponViewFactory: a tiny picker class, so the composer stays
// free of branch-on-variant code and adding a new shield design later
// is one new entry here plus one new builder in ShieldBuilder.js.
export class ShieldViewFactory {
  // teamColorHex is the team's display colour (TeamColors[teamId]), used
  // only by shields whose face carries team-coloured heraldry — today,
  // the Warlord shield's crest. Optional: the icon path omits it and
  // the Warlord shield's builder falls back to a neutral crest colour.
  // officerCrestSeed (goblin / goblinElite only): a stable per-officer-role
  // string (see SoldierModelComposer) that gives a shielded goblin
  // commander's shield a painted emblem instead of the plain disc.
static createForBodyVariant(bodyVariant, teamColorHex, officerCrestSeed, smallRound = false) {
    // The goblin family (goblin / goblinElite) shares the small round
    // crude shield — elite is the same body frame at a higher rank.
    if (bodyVariant === 'goblin' || bodyVariant === 'goblinElite') {
      return SoldierMeshFactory.createGoblinShield(officerCrestSeed);
    }
    // Long spearmen's small round buckler (goblins keep their own disc).
    if (smallRound && bodyVariant !== 'hobgoblin' && bodyVariant !== 'goblinWarlord') {
      return SoldierMeshFactory.createBuckler();
    }
    if (bodyVariant === 'hobgoblin') return SoldierMeshFactory.createHobgoblinShield();
    if (bodyVariant === 'goblinWarlord') {
      return SoldierMeshFactory.createWarlordShield(teamColorHex);
    }
    if (bodyVariant === 'dwarf') return SoldierMeshFactory.createDwarfShield();
    return SoldierMeshFactory.createShield();
  }
}
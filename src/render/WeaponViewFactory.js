import { SoldierMeshFactory } from './SoldierMeshFactory.js';
import { lancePennonSlot } from './mesh/LancePennon.js';
import { createSkullStaff } from './mesh/SkullStaffBuilder.js';

// Picks the correct procedural weapon mesh for a unit's weaponType.
//
// `bodyVariant` is optional. When supplied, it selects a variant-appropriate
// mesh for weapon types that have one:
//   - sword:  goblins get a crude, shorter blade (SwordBuilder.createCrudeSword).
//   - spear:  goblins get darker wood and a flint tip (SpearBuilder.createGoblinSpear).
//   - bow:    goblins get a shorter, simpler shortbow (BowBuilder.createGoblinShortbow).
// Every other weapon type has no body-variant variant today.
//
// Callers that don't know the body variant (e.g. any tool that wants a
// neutral icon) can omit it and get the standard weapon.
const RECT_SWORD_VARIANTS = new Set(['hobgoblin', 'skeleton', 'dwarf', 'orc']);

export class WeaponViewFactory {
static createForWeaponType(weaponType, bodyVariant, useClub = false, teamColor = undefined, weaponModel = undefined) {
    // A unit type's own look (UnitTypes `weaponModel`) on a shared combat type.
    if (weaponModel === 'battleAxe') return SoldierMeshFactory.createBattleAxe();
    // Animator's staff (Animated race, see Animators.js).
    if (weaponModel === 'skullStaff') return createSkullStaff();
    // The goblin family (goblin / goblinElite) shares the small-kit
    // weapon meshes. Elite is a cosmetic rank-up on the same frame, so
    // the same goblin spear / shortbow / crude sword apply.
    const isGoblinFamily = bodyVariant === 'goblin' || bodyVariant === 'goblinElite';
    // Short spear. Currently one builder for every body variant — a
    // body-variant-specific short spear would be a separate builder if
    // needed later. Checked before 'spear' so 'shortSpear' cannot fall
    // through into the standard-spear branch by accident.
    if (weaponType === 'shortSpear') return SoldierMeshFactory.createShortSpear();
    if (weaponType === 'spear') {
      if (isGoblinFamily) return SoldierMeshFactory.createGoblinSpear();
      return SoldierMeshFactory.createSpear();
    }
    if (weaponType === 'bow') {
      if (isGoblinFamily) return SoldierMeshFactory.createGoblinShortbow();
      return SoldierMeshFactory.createBow();
    }
    if (weaponType === 'lance') {
      // Skeleton riders carry a bare lance: no pennon.
      const pennonSlot = bodyVariant === 'skeleton'
        ? null
        : lancePennonSlot(SoldierMeshFactory.getSeed());
      return SoldierMeshFactory.createLance(teamColor, pennonSlot);
    }
    if (weaponType === 'giantClub') return SoldierMeshFactory.createGiantClub();
    if (weaponType === 'sword') {
      // The slave's club is a blunt visual on top of the crude sword's
      // mechanical stats: the sim treats it as a sword swing (the swing
      // animation lives in the sword-arm branch of SoldierModelComposer,
      // driven by unitTypeDef.weaponType === 'sword'), and only the
      // mesh differs. This is the exact pattern the crude goblin sword
      // uses — a visual variant on a shared combat type.
      if (bodyVariant === 'goblinSlave' || useClub) return SoldierMeshFactory.createClub();
      // Tier 0: only humans and elves carry the pointed sword. Dwarves, orcs,
      // hobgoblins and skeletons get the rectangular one; goblins keep their
      // own (the elite's is the small rectangular one). At the other tiers
      // the standard blade is a plain rectangle already.
      if (SoldierMeshFactory.getTier() === 0) {
        if (bodyVariant === 'goblinElite') return SoldierMeshFactory.createRectSword(true);
        if (RECT_SWORD_VARIANTS.has(bodyVariant)) return SoldierMeshFactory.createRectSword();
      }
      if (isGoblinFamily) return SoldierMeshFactory.createCrudeSword();
      return SoldierMeshFactory.createSword();
    }
    return SoldierMeshFactory.createSpear();
  }
}
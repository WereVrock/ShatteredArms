// Battle-only death extras, render side (the sim knows nothing about them):
//   - some fallen soldiers' weapons end up planted in the ground,
//   - a living horse sometimes survives its rider and bolts off the field.
// Props are drawn through the soldier instancer, so a planted spear costs no
// extra draw call.
import * as THREE from 'three';
import { ActiveTerrain } from '../session/ActiveTerrain.js';
import { SoldierMeshFactory } from './SoldierMeshFactory.js';
import { WeaponViewFactory } from './WeaponViewFactory.js';
import { LodTier } from './LodConfig.js';
import { getTeamColor } from './TeamColors.js';
import { GraphicsMode } from './GraphicsMode.js';
import { gaitProfileFor, advanceGallopPhase, applyGallop } from './MountGait.js';
import { BloodPoolField } from './BloodEffects.js';
import { GoreCuts } from './gore/GoreCuts.js';
import { bipedFallYaw } from './CorpseGroundFit.js';
import { raceOfSoldier } from '../config/RaceConfig.js';
import { BoneBurst } from './BoneBurst.js';
import { SkeletonCollapse } from './SkeletonCollapse.js';

const HORSE_FLEE_CHANCE = 0.15;
const GREEN_BLOOD_RACE_IDS = new Set(['goblin', 'hobgoblin']);

// Chance per weapon type that it sticks in the ground. Others never do.
const STICK_CHANCE = { spear: 0.40, shortSpear: 0.40, lance: 0.40, sword: 0.25 };
const MAX_PLANTED = 400;          // oldest disappear beyond this
const MAX_BONE_BURSTS = 160;      // piles of bones left on the field
const DROP_SECONDS = 0.38;
const QUIVER_SECONDS = 0.45;
const BURY_DEPTH = 0.20;
const BURY_DEPTH_SWORD = 0.08;    // a sword only bites in a hand's width
const MAX_LEAN_RAD = 0.50;        // from vertical
const GOBLIN_WEAPON_SCALE = 0.7;  // as in SoldierModelComposer

const FLEE_SPEED = 4.2;
const FLEE_TURN_RATE = 3.5;       // rad/s
const FLEE_MAX_SECONDS = 16;
const FLEE_LOOKAHEAD = 2.0;

const _box = new THREE.Box3();

class PlantedWeapon {
  constructor(soldier, tier) {
    const type = soldier.unitTypeDef;
    const variant = soldier.bodyVariant;
    SoldierMeshFactory.setTier(tier);
    const weapon = WeaponViewFactory.createForWeaponType(type.weaponType, variant, false, getTeamColor(soldier.teamId), type.weaponModel);
    SoldierMeshFactory.setTier(LodTier.DETAILED);
    if (variant === 'goblin' || variant === 'goblinElite') {
      weapon.scale.setScalar(GOBLIN_WEAPON_SCALE);
    }
    weapon.position.set(0, 0, 0);
    weapon.rotation.set(0, 0, 0);
    // Weapons are built along +Z, tip forward: length from hand to tip.
    this.tipLength = _box.setFromObject(weapon).max.z;
    this.buryDepth = type.weaponType === 'sword' ? BURY_DEPTH_SWORD : BURY_DEPTH;
    this.weapon = weapon;
    this.soldierId = soldier.id;

    this.group = new THREE.Group();
    this.group.add(weapon);

    const angle = Math.random() * Math.PI * 2;
    const reach = 0.35 + Math.random() * 0.45;
    this.x = soldier.pos.x + Math.sin(angle) * reach;
    this.z = soldier.pos.z + Math.cos(angle) * reach;
    this.group.position.set(this.x, 0, this.z);
    this.group.rotation.y = Math.random() * Math.PI * 2;

    // rotation.x = PI/2 points the tip straight down.
    this.endPitch = Math.PI / 2 - (Math.random() - 0.5) * 2 * MAX_LEAN_RAD;
    this.ground = ActiveTerrain.heightAt(this.x, this.z);
    this.endY = this.ground + this.tipLength * Math.sin(this.endPitch) - this.buryDepth;
    this.age = 0;
    this.done = false;
    this._dirty = true;
    this._apply(0);
  }

  update(dt) {
    if (this.done || dt <= 0) return true;
    this.age += dt;
    this._apply(this.age);
    this.done = this.age >= DROP_SECONDS + QUIVER_SECONDS;
    this._dirty = true;
    return true;
  }

  _apply(age) {
    const t = Math.min(1, age / DROP_SECONDS);
    const fall = t * t;
    let pitch = 0.3 + (this.endPitch - 0.3) * fall;
    if (t >= 1) {
      const q = Math.min(1, (age - DROP_SECONDS) / QUIVER_SECONDS);
      pitch += Math.sin(q * Math.PI * 7) * 0.10 * (1 - q);
    }
    this.weapon.rotation.x = pitch;
    const startY = this.ground + 1.1;
    this.group.position.y = startY + (this.endY - startY) * fall;
  }
}

class FleeingHorse {
  constructor(soldier, tier) {
    this.soldier = soldier;
    this.mountType = soldier.unitTypeDef.mountType;   // undefined = horse, 'beast' = hobgoblin mount
    this.group = new THREE.Group();
    this.horse = null;
    this.tier = tier;
    this._buildHorse(tier);

    this.soldierId = soldier.id;
    this.x = soldier.pos.x;
    this.z = soldier.pos.z;
    this.heading = soldier.facing;
    // Wheels round and bolts back the way it came, more or less.
    this.goal = soldier.facing + Math.PI + (Math.random() - 0.5) * 2.0;
    this.speed = 1.0;
    this.phase = Math.random() * Math.PI * 2;
    this.age = 0;
    this._dirty = true;
    this._place(0, 0);
  }

  // (Re)builds the mount at a detail tier. The fleeing mount outlives its
  // rider's view, so it follows the camera's LOD itself.
  _buildHorse(tier) {
    if (this.horse) this.group.remove(this.horse);
    SoldierMeshFactory.setTier(tier);
    SoldierMeshFactory.setSeed(this.soldier.id);   // same coat as under the rider
    const horse = this.mountType === 'beast'
      ? SoldierMeshFactory.createBeastMount()
      : SoldierMeshFactory.createHorseBase();
    SoldierMeshFactory.setTier(LodTier.DETAILED);
    horse.rotation.order = 'YXZ';
    horse.traverse((o) => { if (o.isMesh) o.castShadow = o.parent === horse; });
    this.horse = horse;
    this.group.add(horse);
    this.tier = tier;
    this._dirty = true;
  }

  _updateLod(cameraPos) {
    if (!cameraPos) return;
    const dx = cameraPos.x - this.x;
    const dz = cameraPos.z - this.z;
    const tier = GraphicsMode.tierForDistanceWithHysteresis(Math.sqrt(dx * dx + dz * dz), this.tier);
    if (tier !== this.tier) this._buildHorse(tier);
  }

  // Returns false once the horse is gone.
  update(dt, cameraPos) {
    if (dt <= 0) return true;
    this.age += dt;
    this._updateLod(cameraPos);
    if (this.age > FLEE_MAX_SECONDS) return false;

    const terrain = ActiveTerrain.get();
    if (terrain && this._blocked(terrain, this.goal)) {
      // Water or rock ahead: swing to the nearest open direction.
      let found = false;
      for (let i = 1; i <= 8 && !found; i++) {
        for (const sign of [1, -1]) {
          const a = this.goal + sign * i * 0.4;
          if (!this._blocked(terrain, a)) { this.goal = a; found = true; break; }
        }
      }
      if (!found) return false;
    }

    let diff = this.goal - this.heading;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    const step = FLEE_TURN_RATE * dt;
    this.heading += Math.max(-step, Math.min(step, diff));
    this.speed = Math.min(FLEE_SPEED, this.speed + dt * 5);
    this.x += Math.sin(this.heading) * this.speed * dt;
    this.z += Math.cos(this.heading) * this.speed * dt;
    if (terrain && terrain.cellIndexAt(this.x, this.z) < 0) return false;

    this._place(this.speed, dt);
    this._dirty = true;
    return true;
  }

  _blocked(terrain, angle) {
    return terrain.isBlocked(
      this.x + Math.sin(angle) * FLEE_LOOKAHEAD,
      this.z + Math.cos(angle) * FLEE_LOOKAHEAD);
  }

  _place(speed, dt) {
    const profile = gaitProfileFor(this.mountType);
    this.phase = advanceGallopPhase(this.phase, profile, speed, dt);
    const legs = this.horse.userData.horseLegs;
    const g = applyGallop(legs, this.phase, 1, profile);
    this.horse.rotation.x = g.pitch;
    this.group.position.set(this.x, ActiveTerrain.heightAt(this.x, this.z) + g.bob, this.z);
    this.group.rotation.y = this.heading;
  }
}

export class DeathEffects {
  constructor(scene, instancer) {
    this.scene = scene;
    this.instancer = instancer;
    this.props = new Set();
    this._planted = [];
    this._bones = [];
    this._cuts = new GoreCuts((p) => this._add(p), (p) => this._remove(p));
    this._bloodPool = new BloodPoolField(scene);
  }

  // Call for every soldier view before its sync.
  check(view) {
    const s = view.soldier;
    if (s.state !== 'dead') {
      // Revived: horse and weapon come back.
      if (view.deathHandled) this._removePropsOf(s.id);
      return;
    }
    if (view.deathHandled) return;
    view.deathHandled = true;

    // Blood and cuts are recorded for every death, whatever the gore setting
    // says; update() decides whether they show.
    // Bones don't bleed. A man on foot bleeds under where his body lands.
    if (!this._inWater(s) && s.bodyVariant !== 'skeleton') {
      const yaw = bipedFallYaw(s);
      const reach = view.horseBase ? 0 : 0.4;
      const greenBlood = GREEN_BLOOD_RACE_IDS.has(raceOfSoldier(s).id);
      this._bloodPool.spawn(s.pos.x + Math.sin(yaw) * reach, s.pos.z + Math.cos(yaw) * reach, greenBlood);
    }
    if (GraphicsMode.disableAnimations) {
      this._cuts.add(view);
      return;
    }

    const type = s.unitTypeDef;
    const livingHorse =!!view.horseBase
      && (!type.mountType || type.mountType === 'beast')
      && s.bodyVariant !== 'skeleton' && !s.isThrall && !s.hideMount;
    if (livingHorse && Math.random() < HORSE_FLEE_CHANCE) {
      view.mountFled = true;
      this._add(new FleeingHorse(s, view._tier));
    }

    const chance = STICK_CHANCE[type.weaponType];
    if (chance && view.weapon && !type.scytheWeapon && !type.clubWeapon
        && s.bodyVariant !== 'goblinSlave' && Math.random() < chance
        && !this._inWater(s)) {
      view.weaponDropped = true;
      const weapon = new PlantedWeapon(s, view._tier);
      this._add(weapon);
      this._planted.push(weapon);
      if (this._planted.length > MAX_PLANTED) this._remove(this._planted.shift());
    }

    // A skeleton on foot bursts into flying bones (after the weapon roll: a planted weapon stays planted).
    if (s.bodyVariant === 'skeleton' && !view.horseBase && !this._inWater(s)) {
      // Its own bones when the model can be taken apart, else loose bones.
      const fall = SkeletonCollapse.tryCreate(view);
      if (fall) view.shattered = true;
      const burst = fall || new BoneBurst(s);
      this._add(burst);
      this._bones.push(burst);
      if (this._bones.length > MAX_BONE_BURSTS) this._remove(this._bones.shift());
    }

    // Last: a weapon already planted in the ground can't leave with a hand.
    // (A shattered skeleton is already in pieces.)
    if (!view.shattered) this._cuts.add(view);
  }

  update(dt, cameraPos) {
    this._bloodPool.setVisible(GraphicsMode.goreEnabled);
    this._cuts.update(dt, GraphicsMode.goreIntense);
    for (const prop of this.props) {
      if (!prop.update(dt, cameraPos)) this._remove(prop);
    }
  }

  // Drops every prop, cut and blood pool (a viewer that rebuilds its battle, e.g. the main menu).
  dispose() {
    this._cuts.clear();
    for (const prop of [...this.props]) this._remove(prop);
    this._planted = [];
    this._bones = [];
    this._bloodPool.dispose();
  }

  _inWater(s) {
    const terrain = ActiveTerrain.get();
    return !!terrain && terrain.isBlocked(s.pos.x, s.pos.z);
  }

  _removePropsOf(soldierId) {
    this._cuts.remove(soldierId);
    for (const prop of this.props) {
      if (prop.soldierId === soldierId) this._remove(prop);
    }
    this._planted = this._planted.filter((p) => p.soldierId !== soldierId);
    this._bones = this._bones.filter((p) => p.soldierId !== soldierId);
  }

  _add(prop) {
    this.props.add(prop);
    this.scene.add(prop.group);
    this.instancer.adopt(prop);
  }

  _remove(prop) {
    this.props.delete(prop);
    this.instancer.release(prop);
  }
}

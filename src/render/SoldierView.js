import * as THREE from 'three';
import { ActiveTerrain } from '../session/ActiveTerrain.js';
import { groundSinkAt } from './GroundSink.js';
import { SoldierModelComposer } from './SoldierModelComposer.js';
import { applyCorpseFate, corpseFadeActive } from './CorpseFate.js';
import { SoldierMeshFactory } from './SoldierMeshFactory.js';
import { createRoutingFlag, syncRoutingFlag } from './RoutingFlag.js';
import { ArrowArc } from '../sim/ArrowArc.js';
import { SpearWall } from '../sim/SpearWall.js';
import { layoutBowString } from './mesh/BowBuilder.js';
import { officerDefOf } from './mesh/OfficerInsignia.js';
import { layoutMegabowDraw, layoutMegabowDeploy } from './mesh/MegabowBuilder.js';
import { KNEEL_STAGE_CROUCH, LEAP_TUCK_FIRST_STAGE, KNEEL_STAGE_KNEEL, KNEEL_REAR_HIP_RAD } from './KneelPose.js?v=leap-tuck';
import { isDown, getUpProgress, bipedGetUpPose, applyGetUpLegs, mountFallProgress, resetMountLegs } from './GetUpMotion.js?v=ground-fit';
import { fitGetUpToGround } from './GetUpGroundFit.js';
import { CombatConfig } from '../config/CombatConfig.js';
import { isCavalry } from '../config/UnitClasses.js';
import { GraphicsMode } from './GraphicsMode.js';
import { Wind } from './Wind.js';
import { POLE_LEAN } from './mesh/BannerBuilder.js';
import { applyBipedFall, mountSlope } from './CorpseGroundFit.js';
import { crumbles, applySkeletonCrumble, resetSkeletonCrumble, CRUMBLE_DURATION } from './SkeletonCrumble.js';
import { riderIsThrown, applyThrownRider } from './RiderThrow.js';
import {
  SIDE_FALL,
  sideFallPose,
  applySideFallLegs,
  chargobDeathPose,
  applyChargobDeathLegs,
  chargobDeathSeed
} from './ChargobDeathMotion.js';
import { ChargobAttackMotion, CHARGOB_ATTACK_DURATION } from './ChargobAttackMotion.js';
import { idleBreathLevel, applyIdleBreath } from './IdleBreath.js';
import { stepChannelBlend, applyChannelPose } from './ChannelMotion.js';
import { ConjureFx, CONJURE_SECONDS, conjureBodyDepth, conjureBodyScale } from './ConjureMotion.js';
import { stepRootPlant, rootPlantPose, applyRootShieldPose } from './RootPlantMotion.js';
import { stepTwinGuard, twinShieldSlot, bashPose, BASH_SECONDS } from './TwinShieldMotion.js';
import { gaitProfileFor, advanceGallopPhase, applyGallop } from './MountGait.js';
import { LodTier, baseTierOf } from './LodConfig.js';
import { commanderRank, bannerWaving, applyBannerWave } from './CommanderBannerWave.js';
import { runKind, speedK, leanTarget, strideLength, runPose, weightFactor } from './RunMotion.js';
import { getTintedMaterial, quantizeTint } from './TintedMaterialCache.js';
import { initExtraTints, syncExtraTints } from './ExtraTints.js';
import {
  SWORD_SWING_COMBO_FROM, SWORD_SWING_DURATION, pickSwing, sampleSwing, swordRestPose
} from './SwordSwing.js';
const COMMAND_GESTURE_DURATION = 0.9;

const ATTACK_ANIM_DURATION = 0.18;
const BLOCK_FLASH_DURATION = 0.22;
const DEATH_FALL_DURATION = 0.55;

// A rider without a mount under him (the horse bolted) lies this high.
const THROWN_RIDER_LIFT = 0.12;
const GALLOP_SMOOTHING = 0.10;

// Soldiers at this LOD tier or farther are fully synced every second frame
// (staggered across soldiers) instead of every frame.
const FAR_TIER = 4;

// LOD model rebuilds allowed per frame. A camera orbit moves hundreds of
// soldiers across tier thresholds in the same frame, and each rebuild
// composes a whole new model; doing them all at once is a visible hitch.
// Over budget, a soldier keeps its current model for a few frames and
// retries. A view that has never synced is exempt, so the first frame of a
// battle still tiers everyone at once. Reset every frame by BattleRenderer.
// Views whose LOD tier should change but have not been rebuilt yet (the
// comment above describes the old per-frame count budget; it is replaced by
// this queue). Each frame BattleRenderer calls processLodQueue, which rebuilds
// the NEAREST views first until a time budget is spent, so soldiers close to
// the camera are never left on a far model behind thousands of distant ones.
let _lodRebuilds = 0;
let _lodDeferred = 0;
const _lodQueue = [];

export function processLodQueue(cameraPos, unitsById, budgetMs) {
  const q = _lodQueue;
  if (q.length === 0) return;

  // Drop entries whose tier no longer needs to change.
  let w = 0;
  for (let i = 0; i < q.length; i++) {
    const v = q[i];
    // Tier 0 is a real tier, so test for null, not for falsy.
    if (v._lodWant == null || v._lodWant === v._tier) {
      v._lodWant = null;
      v._lodQueued = false;
      continue;
    }
    q[w++] = v;
  }
  q.length = w;
  if (w === 0) return;

  q.sort((a, b) => a._lodDist - b._lodDist);

  const t0 = performance.now();
  let done = 0;
  while (done < q.length) {
    // The first entry is always processed, so the queue cannot stall.
    if (done > 0 && performance.now() - t0 >= budgetMs) break;
    const v = q[done++];
    const tier = v._lodWant;
    v._lodWant = null;
    v._lodQueued = false;
    v._buildModel(tier);
    // Pose the new model now (delta 0) so it never shows one default-pose frame.
    v.sync(cameraPos, unitsById, 0);
    _lodRebuilds++;
  }
  q.splice(0, done);
  _lodDeferred += q.length;
}
// One-line summary since the last call (read by the frame diagnostic).
export function drainLodStats() {
  const s = `lodRebuilds=${_lodRebuilds} lodDeferred=${_lodDeferred} lodQueue=${_lodQueue.length}`;
  _lodRebuilds = 0;
  _lodDeferred = 0;
  return s;
}

// A far soldier does one full sync every FAR_SYNC_PERIOD frames; the
// skipped frames' time is carried into the next full sync. The sim only
// moves soldiers at 15 Hz, so at far-tier distance a 4-frame period is
// below what the eye can separate. Set to 2 for the previous half-rate.
const FAR_SYNC_PERIOD = 4;
let _syncPhaseCounter = 0;

// Sync period for soldiers below the far tier: 1 = every frame, 2 = every
// second frame (staggered across soldiers, skipped time is carried into the
// next full sync). Set once per frame by BattleRenderer.
let _nearSyncPeriod = 1;
export function setNearSyncPeriod(n) {
  _nearSyncPeriod = n >= 2 ? 2 : 1;
}

// Blood-thrall body tint. A raised skeleton blends toward this dark blood
// red so a friendly undead reads as a blood-thrall rather than as a
// normal skeleton on the champion's team. The blend runs after the
// hp-scaled base colour write, so a wounded thrall still dims visibly
// toward black — the red is the thrall read, the dimming is the health
// read, and both survive.
//
// Applied once per sync, only when soldier.isThrall is true (and skipped
// on riderless mounts — a beast is not an animated corpse).
const THRALL_TINT_COLOR = new THREE.Color(0x8a0e0e);
const THRALL_TINT_BLEND = 0.78;

const SHIELD_LATERAL = 0.18;
// Long spearman buckler held out to the left, turned side-on.
const STANCE_SIDE_LATERAL = 0.27;
const STANCE_SIDE_BACK = 0.22;
const STANCE_SIDE_LATERAL_FULL = 0.27;
const STANCE_SIDE_BACK_FULL = 0.22;
const MOUNTED_SHIELD_SPIN_RAD = 0.20;
const MOUNTED_SHIELD_LATERAL_EXTRA = 0.04;

const BOW_MAX_DRAW = 0.18;
const BOW_MAX_FLEX_RAD = 0.35;
const BOW_ARROW_REST_CENTER_Z = 0.25;
const BOW_DRAW_SMOOTHING = 0.35;

const SWORD_REST_RAD = -Math.PI / 2 + 0.20;

// Goblin sword rest pose: the blade leans forward and out, so it stays clear
// of the horns and spikes of the elite helms.
const GOBLIN_SWORD_FORWARD_RAD = 0.32;
const GOBLIN_SWORD_SPLAY_RAD = 0.10;

// Raised-spear swing. When a spearman's spear is up (a friendly in the
// way, or bad footing), he can't thrust as part of a wall — he chops with
// the shaft instead. The chop is ADDED on top of the weapon's resting
// pitch (set by _applyWeaponPitch from spearRaiseAmount), so the arc
// starts wherever the spear happens to be held.
//
//   WINDUP: spear rises a little further at the start (delta negative).
//   DOWN:   total downward swing from the resting pitch, past horizontal.
//
// Strike occupies SPEAR_SWING_STRIKE_END - SPEAR_SWING_STRIKE_START of
// the clip; the rest is windup and recovery. Same duration as the sword
// swing so the arc reads at battle zoom.
const SPEAR_SWING_DURATION = 0.30;
const SPEAR_SWING_WINDUP = 0.35;
const SPEAR_SWING_DOWN = 1.80;
const SPEAR_SWING_STRIKE_START = 0.20;
const SPEAR_SWING_STRIKE_END = 0.55;

// Short spear. Distinct stance from the normal spear:
//   - idle/marching: held at a FIXED diagonal-up angle, never raised or
//     lowered. spearRaiseAmount is deliberately ignored — the visual is
//     decoupled from the SpearWall brace state, and there is no walk-
//     cycle bobbing on the weapon.
//   - attack:        swings DOWN to horizontal and thrusts forward,
//                    then returns to the diagonal-up stance.
//
// SHORT_SPEAR_IDLE_RAD is the fixed idle pitch. Negative = tip up (same
// sign convention as the normal spear's raise: -amount * fullRaiseRad).
// -0.9 rad ≈ 52° — clearly diagonal without being near-vertical, so the
// tip clears the next rank's heads while the line is marching.
//
// The thrust duration is slightly longer than ATTACK_ANIM_DURATION (0.18)
// because the tip has to travel from diagonal to horizontal, a larger
// angular sweep than a normal thrust from the resting horizontal pose.
const SHORT_SPEAR_IDLE_RAD = -0.9;
const SHORT_SPEAR_THRUST_DURATION = 0.22;

// Megabow carrier deployment (kneel + hinge tilt). _megabowDeploy runs 0..1.
// The steps are per synced frame, like the other smoothing factors here.
const MEGABOW_DEPLOY_STEP = 0.035;
const MEGABOW_RETRACT_STEP = 0.05;
// Leg pose thresholds: crouch pose above CROUCH_FROM, full kneel above KNEEL_FROM.
const MEGABOW_CROUCH_FROM = 0.12;
const MEGABOW_KNEEL_FROM = 0.60;
// The string only starts drawing once the bow is mostly deployed.
const MEGABOW_DRAW_FROM = 0.70;
// Aim limits (radians) and smoothing of the aim values.
const MEGABOW_DEFAULT_PITCH = 0.35;
const MEGABOW_MIN_PITCH = 0.08;
const MEGABOW_MAX_PITCH = 0.90;
const MEGABOW_MAX_YAW = 1.10;
const MEGABOW_AIM_SMOOTHING = 0.20;

const LANCE_RANK_BASE_RAISE = [0.00, 0.75, 0.88, 0.95];

const WALK_STRIDE_LENGTH = 1.2;
const WALK_LEG_SWING_RAD = 0.55;
const WALK_SPEED_SMOOTHING = 0.15;
const WALK_AMP_SMOOTHING = 0.12;
const WALK_MIN_SPEED = 0.05;
const WALK_IDLE_EPSILON = 0.001;

// Forward pitch applied to the torso while running. Combined with the
// wider leg swing from the run pose array, this is the classic "leaning
// into the stride" silhouette that distinguishes a run from a fast walk
// even at battle zoom. Small (8.6 degrees) so it reads as posture, not
// as toppling. Smoothly ramped in _updateRunLean, not snapped, so a
// gait toggle mid-march does not pop.
const RUN_FORWARD_LEAN_RAD = 0.15;
const RUN_LEAN_SMOOTHING = 0.15;

// Wind-yaw for banners, officer/Warlord capes and lance pennons (see
// _applyWindYaw). FLY_AXIS is the compass angle (facing convention) the
// cloth's own fly edge points to when its wind-yaw group is at rotation 0:
// banner and pennon stream sideways off the pole/shaft by default (-X,
// i.e. -PI/2 from facing); a cape's default drape is already behind the
// back (-Z, i.e. PI from facing) so rotation 0 already matches "running".
const WIND_FLY_AXIS_SIDE = -Math.PI / 2;
const WIND_FLY_AXIS_BEHIND = Math.PI;
const WIND_TURN_SMOOTHING = 0.06;
// How far a cloth may swing off its own fly axis before clamping. Past this,
// the flat panel would sweep across the body and clip straight through the
// carrier's own head/torso (verified in-game: a banner swung ~180 deg off
// axis drapes right over the bearer's helmet) — a real flag pinned that
// close to the body would catch on it long before swinging that far round.
const WIND_MAX_SWING_RAD = 2.0;
// A cape hangs from both shoulders over the back: swung far off it, it ends up
// pinned to one shoulder and hangs beside the body instead of behind it.
const WIND_CAPE_MAX_SWING_RAD = 0.3;
// Scratch objects for _setWorldYaw (avoids allocating per soldier per frame).
const _windUpAxis = new THREE.Vector3(0, 1, 0);
const _windParentQuat = new THREE.Quaternion();
const _windWorldYawQuat = new THREE.Quaternion();

// Rotates `node` by `yaw` radians around the WORLD (not local) Y axis, on
// top of whatever its parent chain already applies. A plain `node.rotation.y
// = yaw` only works when every ancestor's own rotation is itself a pure yaw.
// Conjugating by the parent's current world rotation makes the result always
// a true world-Y swing regardless of any tilt. Used by the capes; banners and
// pennons turn around their own pole instead.
function _setWorldYaw(node, yaw) {
  const parent = node.parent;
  if (!parent) { node.rotation.y = yaw; return; }
  parent.getWorldQuaternion(_windParentQuat);
  _windWorldYawQuat.setFromAxisAngle(_windUpAxis, yaw);
  node.quaternion.copy(_windParentQuat).invert()
    .multiply(_windWorldYawQuat)
    .multiply(_windParentQuat);
}

const _bannerPoleAxis = new THREE.Vector3(-Math.sin(POLE_LEAN), Math.cos(POLE_LEAN), 0);
const _shaftAxis = new THREE.Vector3(0, 0, 1);
const _flyDir = new THREE.Vector3();
const _downDir = new THREE.Vector3();
// Pull of gravity on a pennon, relative to the wind's.
const PENNON_SAG = 0.3;

// Turns a lance pennon around its shaft (the lance's local Z) so its fly edge
// comes as close as it can to the world yaw `yaw`. Any other rotation would
// lift the hoist off the shaft. With the wind blowing along the shaft (couched
// lance), gravity decides and the pennon hangs down.
function _swivelOnShaft(node, yaw) {
  if (!node.parent) return;
  node.parent.getWorldQuaternion(_windParentQuat);
  _windWorldYawQuat.setFromAxisAngle(_windUpAxis, yaw);
  _flyDir.set(-1, 0, 0).applyQuaternion(_windParentQuat).applyQuaternion(_windWorldYawQuat);
  _windParentQuat.invert();
  _flyDir.applyQuaternion(_windParentQuat);
  _downDir.set(0, -PENNON_SAG, 0).applyQuaternion(_windParentQuat);
  _flyDir.add(_downDir);
  node.quaternion.setFromAxisAngle(_shaftAxis, Math.atan2(-_flyDir.y, -_flyDir.x));
}

const KNEE_BASE_RAD = 0.10;
const KNEE_SWING_RAD = 0.80;

const HORSE_STRIDE_LENGTH = 2.0;
const HORSE_LEG_SWING_RAD = 0.5;
const HORSE_REAR_SWING_SCALE = 0.85;
const HORSE_REAR_PHASE_LAG = 0.35;
const HORSE_BOB_AMPLITUDE = 0.03;

const RIDER_THIGH_OUT_RAD = 1.05;

// LOD STRATEGY — SINGLE TIER, DISCARD ON CHANGE
//
// This class builds EXACTLY ONE tier model per soldier. A tier change
// composes the new tier, re-parents the flag, and drops the old model
// from the scene graph entirely. With hysteresis in place (see
// LodConfig.tierForDistanceWithHysteresis) tier changes are rare enough
// that the rebuild cost is invisible — and the scene graph stays at one
// tier's worth of nodes per soldier instead of four.
//
// The only scene-graph node owned outside the current tier model is the
// routing flag, which is re-parented on every tier change.

export class SoldierView {
  constructor(soldier, scene) {
    this.soldier = soldier;
    this._scene = scene;

    // Initial tier: whatever the player's settings say is the most
    // detailed tier they allow. If LOD is off, that IS the tier the
    // soldier will stay at forever, and no rebuild ever happens. If LOD
    // is on, the first sync re-tiers against the actual camera distance.
    this._tier = GraphicsMode.modelDetail;

    // Flag position varies by body variant — a goblin's head is well
    // below a human's, so the flag height has to match.
    const flagY = (soldier.bodyVariant === 'goblin'
      || soldier.bodyVariant === 'goblinSlave'
      || soldier.bodyVariant === 'goblinElite') ? 0.85
      : (soldier.bodyVariant === 'troll' ? 2.6 : 1.15);
    this.flag = createRoutingFlag();
    this.flag.position.set(-0.18, flagY, -0.1);
    this.flag.visible = false;

    this.group = new THREE.Group();
    // Officers no longer get an arbitrary scale bump — rank reads from gear
    // (OfficerInsignia: gold fan crest + cloak for captain, silver ridge +
    // sash for lieutenant), not from height. See the "biggest soldier
    // becomes officer" note on campaign promotion for the intended source
    // of any future size difference.

    this._currentModel = null;
    // Twin-shield dwarf: guard progress (0 split .. 1 both front) and bash clock.
    this._twinK = 0;
    // Long spearman shield: 0 out to the side .. 1 in front.
    this._shieldK = 0;
    this._bashT = 0;
    this._buildModel(this._tier);

    scene.add(this.group);

    this.attackAnimTimeLeft = 0;
    // Chargob gore runs on its own clock: a rider strikes at the same time.
    this._goreTimeLeft = 0;
    this.blockFlashTimeLeft = 0;
    this.shattered = false;   // skeleton came apart into props (SkeletonCollapse)
    this.deathProgress = 0;

    // An officer fights with a sword whatever the unit carries (see OfficerInsignia).
    const def = soldier.officer ? officerDefOf(soldier.unitTypeDef) : soldier.unitTypeDef;
    this._clubWeapon = def.clubWeapon === true;
    const beastMounted = def.scytheWeapon === true;
    // A riderless mount has no weapon mesh (see SoldierModelComposer's
    // riderless branch). Every weapon-animation branch must be disabled
    // on a null weapon, or _applyWeaponPitch / _applyAttackAnim crash
    // on the first frame.
    const hasWeapon = !!this.weapon;
    this._isBow = hasWeapon && !beastMounted && def.weaponType === 'bow';
    this._isSword = hasWeapon && !beastMounted
      && (def.weaponType === 'sword' || def.weaponType === 'giantClub');
    this._isLance = hasWeapon && !beastMounted && def.weaponType === 'lance';
    this._isShortSpear = hasWeapon && !beastMounted && def.weaponType === 'shortSpear';
    // A crew-served megabow's CARRIER carries the weapon and animates
    // its draw; the SHOOTER (front cell) fires but has no weapon mesh.
    // This flag routes the carrier's per-frame animation to
    // _applyMegabowDraw instead of _applyBowDraw. Set once in the
    // constructor — crewRole and rangedWeaponType never change for a
    // soldier, and every LOD rebuild produces a weapon (or doesn't) the
    // same way, so the flag stays correct across _buildModel.
    this._isMegabowCarrier = hasWeapon
      && !beastMounted
      && !soldier.officer
      && soldier.crewRole === 'carrier'
      && soldier.unitTypeDef.rangedWeaponType === 'crossbow';
    this._aimTarget = null;
    // Megabow carrier: deployment progress and smoothed aim (see
    // _applyMegabowDraw). Stay 0 / default for every other soldier.
    this._megabowDeploy = 0;
    this._megabowPitch = MEGABOW_DEFAULT_PITCH;
    this._megabowYaw = 0;
    this._bowDrawProgress = 0;

    // Sword swing (see SwordSwing.js).
    this._swing = null;
    this._swingCount = 0;
    this._swingFrom = {};
    this._swingPose = null;
    this._swingRest = {};
    this._swingOut = {};

    this._walkPhase = 0;
    this._walkSpeed = 0;
    this._walkAmplitude = 0;
    this._prevWalkX = soldier.pos.x;
    this._prevWalkZ = soldier.pos.z;
    this._lastLegPoseIdx = -1;
    // Which pose array the last _applyLegPose call used. A gait change
    // swaps the array reference without changing _lastLegPoseIdx, so the
    // dirty check must compare both to detect a real change.
    this._lastLegPoseGeometries = null;
    // Current forward-pitch applied to the torso. Smoothed toward the
    // target (RUN_FORWARD_LEAN_RAD while running, 0 otherwise) so a gait
    // toggle does not pop the body upright in one frame.
    this._runLean = 0;
    // Blend 0..1 of the run style (0 = walking) and of the charge style on
    // top of it (0 = plain run); see RunMotion.js.
    this._runMix = 0;
    this._chargeMix = 0;

    // Wind-yaw smoothed angles (see _applyWindYaw). One slot per possible
    // cloth; harmless if the soldier has none of them.
    this._bannerYaw = 0;
    this._capeYaw = 0;
    this._pennonYaw = 0;

    this._horsePhase = 0;
    this._horseAmplitude = 0;
    this._gallop = 0;
    this._gallopPhase = (soldier.id % 7) * 0.9;

    // Death extras, decided by DeathEffects (battle renderer only).
    this.deathHandled = false;
    this.mountFled = false;
    this.weaponDropped = false;
    this.weaponSevered = false;   // left with a cut-off hand (gore/GoreCuts.js)

    this._syncCache = null;

    // Half-rate sync state for far soldiers. The phase alternates per
    // call; the stagger spreads views evenly across the two frame parities.
    this._skipCounter = _syncPhaseCounter++ % FAR_SYNC_PERIOD;
    this._carriedDelta = 0;
    this._forceSync = false;

    this._usingStaticLegs = false;

    // True once a full sync has rewritten this view's node tree. The
    // instancer clears it after re-walking the tree; while it stays clear
    // the tree is unchanged and the instancer replays its last walk.
    this._dirty = true;
  }

  // Builds a fresh model at the given tier and installs it as the active
  // model. Disposes the previous model's scene-graph contribution if one
  // existed. Sets every sub-reference the per-frame sync path reads.
  _buildModel(tier) {
    const old = this._currentModel;
    if (old) {
      old.rider.remove(this.flag);
      this.group.remove(old.group);
    }

    SoldierMeshFactory.setTier(tier);
    if (SoldierMeshFactory.setSeed) SoldierMeshFactory.setSeed(this.soldier.id);
    else console.error('SoldierMeshFactory.setSeed is missing: replace SoldierMeshFactory.js with the latest version');
    const model = SoldierModelComposer.compose(
      this.soldier.unitTypeDef,
      this.soldier.teamId,
      this.soldier.bodyVariant,
      this.soldier.crewRole,
      this.soldier.officer ? this.soldier.officer.rank : commanderRank(this.soldier),
      this.soldier.bannerman,
      this.soldier.cmdBannerman
    );
    SoldierMeshFactory.setTier(LodTier.DETAILED);

    model.group.visible = true;
    this.group.add(model.group);
    model.rider.add(this.flag);

    this._currentModel = model;
    this._tier = tier;

    this.rider = model.rider;
    this.body = model.body;
    this.shield = model.shield;
    this.shield2 = model.shield2 || null;
    this.weapon = model.weapon;
    this.weaponArm = model.weaponArm;
    this.offhandArm = model.offhandArm;
    this.offhandWeapon = model.offhandWeapon;
    this.horseBase = model.horseBase;
    this.banner = model.banner;
    // Wind-yaw nodes (see _applyWindYaw): looked up once per model build,
    // not per frame. Null when this soldier has none of them.
    this._officerCapeYawNode = this.body.getObjectByName('officerCapeYaw') || null;
    this._warlordCapeYawNode = this.body.getObjectByName('warlordCapeYaw') || null;
    this._pennonYawNode = this.weapon ? this.weapon.getObjectByName('lancePennonYaw') || null : null;
    this._hasWindCloth = !!(this.banner || this._officerCapeYawNode
      || this._warlordCapeYawNode || this._pennonYawNode);
    // Tracks the flag this model was BUILT with, so sync() can notice a
    // mid-battle handoff (Bannerman.update reassigning the carrier) and
    // rebuild — the composer only reads soldier.bannerman at build time.
    this._builtBannerman = this.soldier.bannerman;
    this._builtCmdBanner = this.soldier.cmdBannerman;

    // YXZ euler order so body.rotation.x is a BODY-LOCAL pitch (forward
    // lean relative to the soldier's facing) rather than a world-axis
    // rotation. With the default 'XYZ' order, rotation.x applies around
    // the world X axis after rotation.y has already turned the body —
    // a running soldier facing sideways would lean left instead of
    // forward. See the lean write in sync() and RUN_FORWARD_LEAN_RAD.
    if (this.body) this.body.rotation.order = 'YXZ';

    this.body.userData.unitId = this.soldier.unitId;

    this._legLeftPivot = this.body.userData.legLeftPivot || null;
    this._legRightPivot = this.body.userData.legRightPivot || null;
    this._legLeftKnee = this.body.userData.legLeftKnee || null;
    this._legRightKnee = this.body.userData.legRightKnee || null;
    // Base hip positions, captured once per model build. The mounted
    // pose translates each pivot outward on X and forward on Z to clear
    // a broad mount; without the base values, repeated per-frame writes
    // would accumulate and walk the pivots off the body.
    this._legBaseX = this._legLeftPivot ? this._legLeftPivot.position.x : 0;
    this._legBaseXRight = this._legRightPivot ? this._legRightPivot.position.x : 0;
    this._legBaseZ = this._legLeftPivot ? this._legLeftPivot.position.z : 0;
    // Euler order 'ZYX' on the hip and knee pivots. With the default
    // 'XYZ' order, the forward-tilt X rotation is applied AFTER the
    // out-splay Z rotation, and it gets rotated into the splay axis
    // instead of pitching the leg forward — the thigh tips out further
    // and the shin stays forward of vertical. 'ZYX' applies X first
    // (pitch forward in body frame) then Z (splay out), which is the
    // composition the mounted pose needs. For unmounted soldiers (no
    // rotation is ever written) and for the horse / skeleton horse
    // mounted pose (only Z is written), the order has no visible effect
    // because there is no X component to reorder.
    if (this._legLeftPivot)  this._legLeftPivot.rotation.order  = 'ZYX';
    if (this._legRightPivot) this._legRightPivot.rotation.order = 'ZYX';
    if (this._legLeftKnee)   this._legLeftKnee.rotation.order   = 'ZYX';
    if (this._legRightKnee)  this._legRightKnee.rotation.order  = 'ZYX';
    this._staticLegsMesh = this.body.userData.staticLegsMesh || null;
    this._staticLegsPoseGeometries =
      this.body.userData.staticLegsPoseGeometries || null;
    this._staticLegsRunPoseGeometries =
      this.body.userData.staticLegsRunPoseGeometries || null;
    this._staticLegsPoseCount =
      this.body.userData.staticLegsPoseCount || 0;
    this._staticLegsRunPoseCount =
      this.body.userData.staticLegsRunPoseCount || 0;
    this._horseLegs = (this.horseBase && this.horseBase.userData.horseLegs) || null;
    this._tailPivot = (this.horseBase && this.horseBase.userData.tailPivot) || null;
    this._isChargob = this.soldier.unitTypeDef.mountType === 'chargob';
    this._chargobAttack = this._isChargob ? new ChargobAttackMotion() : null;
    // Mounts pitch (gallop) about their own side axis, not the world's.
    if (this.horseBase) this.horseBase.rotation.order = 'YXZ';
    this._fallShape = this.horseBase ? this._pickFallShape() : null;

    this._baseShieldColor = this.shield
      ? this.shield.material.color.clone()
      : null;
    this._baseColor = this.body.userData.baseMaterial.color.clone();

    // Sword rest pose. Goblins hold the blade tilted forward and out.
    const bodyVariant = this.soldier.bodyVariant;
    const goblinKit = bodyVariant === 'goblin' || bodyVariant === 'goblinElite';
    this._swordRestRad = SWORD_REST_RAD + (goblinKit ? GOBLIN_SWORD_FORWARD_RAD : 0);
    this._swordSplay = goblinKit ? -GOBLIN_SWORD_SPLAY_RAD : 0;

    // Tint state for the shared-material system (see TintedMaterialCache).
    // The body's own material is only a template now: every mesh that used
    // it is collected here and later pointed at a shared tinted material.
    this._thrallBaseColor = this._baseColor.clone()
      .lerp(THRALL_TINT_COLOR, THRALL_TINT_BLEND);
    this._bodyTemplate = this.body.userData.baseMaterial;
    this._bodyMeshes = [];

    // Skin and hair are OPTIONAL. Only the human blob body currently sets
    // these templates; every other body builder leaves them undefined, so
    // _skinTemplate / _hairTemplate stay null and the empty arrays below
    // short-circuit _applyBodyTint's skin/hair branches. See
    // BlobBodyBuilder.js and the skin-tone / hair-tone constants there.
    this._skinTemplate = this.body.userData.skinMaterial || null;
    this._skinMeshes = [];
    this._skinBaseColor = this._skinTemplate
      ? this._skinTemplate.color.clone()
      : null;
    this._thrallSkinBaseColor = this._skinBaseColor
      ? this._skinBaseColor.clone().lerp(THRALL_TINT_COLOR, THRALL_TINT_BLEND)
      : null;

    this._hairTemplate = this.body.userData.hairMaterial || null;
    this._hairMeshes = [];
    this._hairBaseColor = this._hairTemplate
      ? this._hairTemplate.color.clone()
      : null;
    this._thrallHairBaseColor = this._hairBaseColor
      ? this._hairBaseColor.clone().lerp(THRALL_TINT_COLOR, THRALL_TINT_BLEND)
      : null;

    // Clothing and trouser-coloured legs. Before the collection below, so the
    // leg mesh no longer counts as torso.
    initExtraTints(this);

    this.body.traverse((o) => {
      if (!o.isMesh) return;
      if (o.material === this._bodyTemplate) this._bodyMeshes.push(o);
      else if (this._skinTemplate && o.material === this._skinTemplate) this._skinMeshes.push(o);
      else if (this._hairTemplate && o.material === this._hairTemplate) this._hairMeshes.push(o);
    });
    this._bodyTintLevel = -1;
    this._bodyTintThrall = false;
    this._shieldTemplate = this.shield ? this.shield.material : null;
    this._shieldTintLevel = -1;
    this._corpseShadowsOff = false;

    if (this.weapon) {
      delete this.weapon.userData.basePos;
      this.weapon.userData.thrustOffset = 0;
    }

    this._usingStaticLegs = this.body.userData.staticLegsActive === true;
    this._lastLegPoseIdx = -1;

    this._forceSync = true;
  }

  setAimTarget(x, z) {
    this._aimTarget = { x, z };
  }

triggerAttackAnim() {
    if (GraphicsMode.disableAnimations) return;
    // Shield bash (twin-shield dwarf): no weapon, the shields do the work.
    if (this.shield2 && !this.weapon) {
      if (this._bashT <= 0) this._bashT = 1e-4;
      return;
    }
    if (this._isChargob) {
      this._goreTimeLeft = CHARGOB_ATTACK_DURATION;
      this._chargobAttack.start();
      if (!this.weapon) return;
    }
    if (this._isShortSpear) {
      this.attackAnimTimeLeft = SHORT_SPEAR_THRUST_DURATION;
      return;
    }
    if (this._isSpearRaised()) {
      // A raised spearman chops; the arc needs longer than a thrust.
      this.attackAnimTimeLeft = SPEAR_SWING_DURATION;
      return;
    }
    if (this._isSword) {
      this._startSwordSwing();
      return;
    }
    this.attackAnimTimeLeft = ATTACK_ANIM_DURATION;
  }

  // The officer's order: sword up, then pointed forward.
  triggerCommandGesture() {
    if (!this._isSword || GraphicsMode.disableAnimations || this.soldier.state === 'dead') return;
    if (this.attackAnimTimeLeft > 0) return;
    swordRestPose(this._swordRestRad, this._swingFrom);
    this._swing = 'command';
    this._swingDuration = COMMAND_GESTURE_DURATION;
    this.attackAnimTimeLeft = COMMAND_GESTURE_DURATION;
  }

  _startSwordSwing() {
    const running = this.attackAnimTimeLeft > 0;
    const p = 1 - this.attackAnimTimeLeft / (this._swingDuration || SWORD_SWING_DURATION);
    if (running && p < SWORD_SWING_COMBO_FROM) return;
    if (running && this._swingPose) Object.assign(this._swingFrom, this._swingPose);
    else swordRestPose(this._swordRestRad, this._swingFrom);
    this._swingCount++;
    this._swing = pickSwing(this._swing, running,
      (this.soldier.id | 0) * 31 + this._swingCount,
      this._clubWeapon);
    // A slow attacker (attackSpeedMultiplier < 1 — giant trolls at 0.2) gets
    // one long, heavy swing stretched to match, instead of the same snappy
    // 0.34s cut everyone else uses after its long wind-up between blows.
    // Never compressed below the base duration — faster-than-base attackers
    // keep today's feel unchanged.
    const speedMult = this.soldier.unitTypeDef.attackSpeedMultiplier ?? 1;
    this._swingDuration = SWORD_SWING_DURATION * Math.max(1, 1 / speedMult);
    this.attackAnimTimeLeft = this._swingDuration;
  }

  // The swing pose this frame will show (the clock itself advances in
  // _applyAttackAnim), or null when no swing runs.
  _sampleSwordSwing(deltaSeconds) {
    this._swingPose = null;
    if (!this._isSword || this.attackAnimTimeLeft <= 0 || !this._swing ||
        this.soldier.state === 'dead' || GraphicsMode.disableAnimations) return null;
    const left = Math.max(0, this.attackAnimTimeLeft - deltaSeconds);
    this._swingPose = sampleSwing(this._swing, 1 - left / (this._swingDuration || SWORD_SWING_DURATION),
      this._swingFrom, swordRestPose(this._swordRestRad, this._swingRest), this._swingOut);
    return this._swingPose;
  }

  triggerBlockFlash() {
    if (GraphicsMode.disableAnimations) return;
    this.blockFlashTimeLeft = BLOCK_FLASH_DURATION;
  }

  sync(cameraPos, unitsById, deltaSeconds) {
    const s = this.soldier;
    // Live settings and death visibility must precede the idle/LOD early returns.
    syncRoutingFlag(this);

    // Bannerman handoff (Bannerman.update reassigns the carrier on the sim
    // side instantly): rebuild so the right soldier shows the banner mesh.
    if (s.bannerman !== this._builtBannerman || s.cmdBannerman !== this._builtCmdBanner) this._buildModel(this._tier);

    // Revived (champion Blood Pact): stand up again with a fresh model.
    if (this.deathProgress > 0 && s.state !== 'dead') this._resetDeath();

    this._maybeUpdateLod(cameraPos);

    // Far soldiers: sync every second frame and carry the skipped time
    // into the next full sync so timers and walk phase stay correct. A
    // pending forced sync (new model after a tier change) is never skipped.
    const syncPeriod = baseTierOf(this._tier) >= FAR_TIER ? FAR_SYNC_PERIOD : _nearSyncPeriod;
    if (syncPeriod > 1 && !this._forceSync) {
      this._skipCounter = (this._skipCounter + 1) % syncPeriod;
      if (this._skipCounter !== 0) {
        this._carriedDelta += deltaSeconds;
        return;
      }
      deltaSeconds += this._carriedDelta;
    }
    this._carriedDelta = 0;

    const c = this._syncCache;
    const hpRatio = s.maxHp > 0 ? s.hp / s.maxHp : 0;
    const hpBand = Math.max(0, Math.min(10, (hpRatio * 10) | 0));

    const shieldRatio = (s.hasShield && CombatConfig.shieldMaxHp > 0)
      ? Math.max(0, Math.min(1, s.shieldHp / CombatConfig.shieldMaxHp))
      : 0;
    const shieldBand = s.hasShield
      ? Math.max(0, Math.min(10, (shieldRatio * 10) | 0))
      : -1;

    const drawBand = this._isBow
      ? Math.max(0, Math.min(10, (this._bowDrawProgress * 10) | 0))
      : -1;

    const raiseBand = Math.max(0, Math.min(10, ((s.spearRaiseAmount || 0) * 10) | 0));

    // `this._walkSpeed > 0` must be part of the "still doing work" set —
    // otherwise the frame on which a soldier STOPS is also the frame the
    // dirty check sees no position change, short-circuits, and skips
    // _updateWalkSpeed. The EMA would then never decay, the walk cycle
    // would never settle, and the leg animation would never complete its
    // transition back to rest. (Same reasoning for _walkAmplitude; either
    // one staying positive keeps the full sync running until both reach
    // zero.)
    const rootPlanted = s.rootActive === true && s.hasShield && s.state !== 'dead';
    const rootT = this._rootT || 0;

    this._breathTime = (this._breathTime || 0) + deltaSeconds;
    const breath = GraphicsMode.disableAnimations ? 0 : idleBreathLevel(
      s, this._breathTime, s.id, this._tier, this.attackAnimTimeLeft > 0);

    // _rise is null on a standing man; one more sync after he is up resets him.
    const down = isDown(s);
    const animating =
      down || this._rise != null || Boolean(this._getUpGroundLift) ||
      rootT !== (rootPlanted ? 1 : 0) ||
      (this.shield && s.unitTypeDef?.shieldStance === true && this._shieldK !== (s.shieldFront ? 1 : 0)) ||
      (this.shield2 !== null && (this._bashT > 0 || this._twinK !== (s.twinFront ? 1 : 0))) ||
      (deltaSeconds > 0 && (this.attackAnimTimeLeft > 0 || this._goreTimeLeft > 0)) ||
      (deltaSeconds > 0 && this.blockFlashTimeLeft > 0) ||
      (deltaSeconds > 0 && s.state === 'dead' && this.deathProgress < 1) ||
      corpseFadeActive(this) ||
      this._walkAmplitude > 0 ||
      this._walkSpeed > 0 ||
      (s.isAnimator && (s.channelProgress > 0 || this._channelK > 0)) ||
      (s.conjured === true && !this._conjureDone) ||
      this._horseAmplitude > 0 ||
      this._gallop > 0 ||
      (this._tailPivot !== null && s.state !== 'dead') ||
      this._bowDrawProgress > 0 ||
      this._megabowDeploy > 0 ||
      s.crewPlanted === true ||
      (s.airborneTicksLeft > 0 && s.airborneTotalTicks > 0) ||
      // The cloth itself flaps through its own shared geometry (see
      // ClothSheet.js), not through this view's nodes — but the wind-yaw
      // rotation IS one of this view's nodes, and the wind keeps drifting
      // even while a soldier stands perfectly still, so it needs its own
      // entry here (gated off while cloth is frozen, same as the cloth).
      (this._hasWindCloth && !GraphicsMode.staticCloth && !GraphicsMode.disableAnimations) ||
      bannerWaving(this, s);

    if (!this._forceSync && c &&
        !animating &&
        s.pos.x === c.x && s.pos.z === c.z &&
        s.facing === c.facing &&
        s.state === c.state &&
        s.isRouting === c.isRouting &&
        hpBand === c.hpBand &&
        shieldBand === c.shieldBand &&
        drawBand === c.drawBand &&
        raiseBand === c.raiseBand &&
        breath === c.breath) {
      return;
    }

    this._forceSync = false;
    this._dirty = true;
    if (!c) {
      this._syncCache = {
        x: NaN, z: NaN, facing: NaN,
        state: null, isRouting: false,
        hpBand: -1, shieldBand: -1, drawBand: -1, raiseBand: -1, breath: 0
      };
    }
    const cache = this._syncCache;
    cache.x = s.pos.x;
    cache.z = s.pos.z;
    cache.facing = s.facing;
    cache.state = s.state;
    cache.isRouting = s.isRouting;
    cache.hpBand = hpBand;
    cache.shieldBand = shieldBand;
    cache.drawBand = drawBand;
    cache.raiseBand = raiseBand;
    cache.breath = breath;

    if (s.state === 'dead' && this.deathProgress < 1) {
      const duration = this._fallShape && !this._riderOnly()
        ? this._fallShape.duration
        : crumbles(s, this.horseBase) ? CRUMBLE_DURATION : DEATH_FALL_DURATION;
      this.deathProgress = Math.min(1, this.deathProgress + deltaSeconds / duration);
    }

    // A corpse that has finished toppling lies on the ground inside its
    // own silhouette; its shadow adds nothing but draw calls.
    if (s.state === 'dead' && this.deathProgress >= 1 && !this._corpseShadowsOff) {
      this._corpseShadowsOff = true;
      this.group.traverse((o) => { if (o.isMesh) o.castShadow = false; });
    }

    // Terrain-aware placement. Before the elevation batch this wrote the
    // foot at world Y = airborneY (0 when grounded), which was correct only
    // on flat terrain — a soldier standing on a hill was drawn airborneY
    // units BELOW the ground mesh and read as buried. Airborne Y is an
    // offset above the local ground (see _computeAirborneY), so the two
    // add: elevated soldiers sit on the hill, thrown soldiers arc over it.
    const groundY = ActiveTerrain.heightAt(s.pos.x, s.pos.z);
    const airborneY = this._computeAirborneY(s);
    // Soft ground swallows the feet; a corpse lies only half as deep.
    const sink = airborneY > 0 ? 0
      : groundSinkAt(ActiveTerrain.get(), s.pos.x, s.pos.z) *
        (s.state === 'dead' ? 0.4 : this.soldier.unitTypeDef.mountType ? 1.25 : 1);
    this._rootT = s.state === 'dead' ? 0
      : stepRootPlant(rootT, rootPlanted, deltaSeconds, GraphicsMode.disableAnimations);
    const rootPose = this._rootT > 0 && this.shield ? rootPlantPose(this._rootT) : null;
    // Shield bash clock (twin-shield dwarf), 0 when not bashing.
    if (this._bashT > 0) {
      this._bashT = s.state === 'dead' || GraphicsMode.disableAnimations
        ? 0 : this._bashT + deltaSeconds / BASH_SECONDS;
      if (this._bashT >= 1) this._bashT = 0;
    }
    const bash = bashPose(this._bashT);
    // Run bounce + torso twist from last frame's stride phase (one frame of
    // lag is invisible); the lean and style blends are advanced here too.
    this._updateRunLean(s, deltaSeconds);
    let runBob = 0;
    let runTwist = 0;
    if (this._runMix > 0.001) {
      const rp = runPose(this._walkPhase, this._runMix, this._chargeMix,
        Math.min(1, this._walkAmplitude / WALK_LEG_SWING_RAD), weightFactor(s.unitTypeDef));
      runBob = rp.bob;
      runTwist = rp.twist;
    }
    // Raised by an Animator: rises out of the ground as the bones join (ConjureMotion.js).
    const conjureP = this._stepConjure(s, deltaSeconds);
    this.group.position.set(s.pos.x,
      groundY + airborneY - sink - (rootPose ? rootPose.crouch : 0) + runBob
        - (conjureP < 1 ? conjureBodyDepth(conjureP) : 0), s.pos.z);

    const wasDown = this._rise != null;
    this._rise = !down ? null : GraphicsMode.disableAnimations ? 0
      : getUpProgress(s, this._rise || 0, deltaSeconds);
    if (wasDown && !down && this.horseBase) resetMountLegs(this._horseLegs);
    const getUp = down && !this.horseBase ? bipedGetUpPose(this._rise) : null;

    // Death / knockdown rotation. Mounted units (horses, hounds, beasts) are
    // quadrupeds: they never end up standing on nose or tail, they fall onto a
    // flank. Their facing is on the group so the roll is about their own spine.
    if (this.horseBase) {
      this._applyMountRotation(s);
    } else {
      let rotX = 0;
      if (s.airborneTicksLeft > 0 && s.airborneTotalTicks > 0) {
        const t = 1 - s.airborneTicksLeft / s.airborneTotalTicks;
        // A thrown man tumbles end over end for the whole flight. A
        // leaper somersaults instead — one full forward flip timed to
        // land exactly upright at t=1, same formula, same arc.
        rotX = Math.PI * 2 * t;
      }
      const leapFlip = s.leaping && !GraphicsMode.disableAnimations;
      this.group.rotation.order = 'YXZ';
      this.group.rotation.set(rotX, leapFlip || getUp ? s.facing : 0, getUp ? getUp.roll : 0);
      if (leapFlip) {
        // Rotate about the waist, rather than sweeping the feet around the ground.
        const pivot = 0.6;
        this.group.position.y += pivot * (1 - Math.cos(rotX));
        this.group.position.x -= Math.sin(s.facing) * pivot * Math.sin(rotX);
        this.group.position.z -= Math.cos(s.facing) * pivot * Math.sin(rotX);
      }
      // The dead topple their own way and rest on the slope.
      if (this.deathProgress > 0) {
        if (crumbles(s, this.horseBase)) {
          // Shattered: its bones are loose props (SkeletonCollapse); else squash.
          if (this.shattered) this.body.visible = false;
          else applySkeletonCrumble(this.body, this.deathProgress, this.soldier.id);
        }
        else applyBipedFall(this.group, s, this.deathProgress, rotX);
      }
    }

    // Facing of the parts under the group (mounted: the group already has it).
    const partFacing = this.horseBase || getUp || (s.leaping && !GraphicsMode.disableAnimations) ? 0 : s.facing;
    const swing = this._sampleSwordSwing(deltaSeconds);
    const twist = (swing ? swing.twist : 0) + runTwist;
    const swingLean = swing ? swing.lean : 0;
    if (swing && !this.horseBase) {
      this.group.position.x += Math.sin(s.facing) * swing.lunge;
      this.group.position.z += Math.cos(s.facing) * swing.lunge;
    }
    this.body.rotation.y = partFacing + twist;
    // Forward pitch while running. Body euler order is 'YXZ' (set in
    // _buildModel), so rotation.x pitches in the body's local frame —
    // leaning into the direction of travel, not into world +Z. Smoothed
    // toward the target so a mid-march gait toggle eases instead of pops.
    this.body.rotation.x = this._runLean + swingLean + (rootPose ? rootPose.lean : 0) + bash.lean
      + (getUp ? getUp.lean : 0);
    // A crumbling skeleton owns body.scale (applySkeletonCrumble ran above);
    // breath would reset scale.y to 1 and leave it standing.
    if (!(this.deathProgress > 0 && crumbles(s, this.horseBase))) applyIdleBreath(this.body, breath);
    // A mounted rider keeps his shape; only the man on foot grows out of a heap.
    if (conjureP < 1 && !this.horseBase) this.body.scale.set(...conjureBodyScale(conjureP, s.id));
    // Riderless mounts have a null weapon (see SoldierModelComposer's
    // riderless branch). Skip the yaw reset for them.
    if (this.weapon) {
      this.weapon.rotation.y = 0;
      this.weapon.visible = !this.weaponDropped && !this.weaponSevered && !this.shattered;
    }
    this._applyWeaponPitch(s);
    this._applyAttackAnim(deltaSeconds);
    if (s.isAnimator) {
      const k = stepChannelBlend(this, s.channelProgress > 0 && s.state !== 'dead' && !GraphicsMode.disableAnimations, deltaSeconds);
      applyChannelPose(this, k, this._breathTime);
    }
    this._applyBowDraw(s);

    if (this.horseBase) {
      this.horseBase.rotation.y = 0;
      // hideMount is set on a bodyguard whose rider died after a
      // successful Orphaned Mount roll. The beast is now a separate
      // unit; the corpse topples alone. See Soldier.hideMount.
      this.horseBase.visible = !this._riderOnly();
    }

    if (this.shield) {
      // Long spearmen swing the shield between side (marching) and front.
      let stanceK = 0;
      const stanceActive = s.unitTypeDef?.shieldStance === true;
      const smallShield = stanceActive && s.unitTypeDef.fullShield !== true;
      if (stanceActive) {
        const goal = s.shieldFront ? 1 : 0;
        const step = deltaSeconds / 0.25;
        this._shieldK = GraphicsMode.disableAnimations ? goal
          : goal > this._shieldK ? Math.min(goal, this._shieldK + step)
          : Math.max(goal, this._shieldK - step);
        stanceK = this._shieldK * this._shieldK * (3 - 2 * this._shieldK);
      }
      const sideK = 1 - stanceK;
      const lateralBase = s.shieldSide === 'front' ? 0
        : -(stanceActive ? (smallShield ? STANCE_SIDE_LATERAL : STANCE_SIDE_LATERAL_FULL) : SHIELD_LATERAL) * sideK;
      const lateralExtra = (this.horseBase && s.shieldSide !== 'front')
        ? -MOUNTED_SHIELD_LATERAL_EXTRA
        : 0;
      const lateral = lateralBase + lateralExtra;
      // The shield rides with the leaning torso, or a running body pokes
      // out through it.
      const forward = (s.shieldSide === 'front' ? 0.32 : 0.30)
        - (stanceActive ? (smallShield ? STANCE_SIDE_BACK : STANCE_SIDE_BACK_FULL) * sideK : 0)
        + Math.sin(this._runLean + swingLean * 0.5) * 0.55;
      // Out to the side the buckler turns side-on, away from the spear.
      const shieldFacing = partFacing + twist - (stanceActive ? Math.PI / 2 * sideK : 0);
      // Offsets follow the body's facing; only the shield's own yaw turns.
      const sinF = Math.sin(partFacing + twist);
      const cosF = Math.cos(partFacing + twist);
      // This carry height was authored on the stock goblin build. A runt's
      // shield rode up over its head and a hulk's sank into its chest, so the
      // body's own published proportions scale the whole offset: the shield
      // now travels to the shoulder of the build wearing it. Unset — so 1 —
      // for every body that does not publish them.
      const anchorK = this.body.userData.anchorScaleY || 1;
      const anchorW = this.body.userData.anchorScaleX || 1;
      this.shield.position.set(
        (cosF * lateral + sinF * forward) * anchorW,
        0.55 * anchorK,
        (-sinF * lateral + cosF * forward) * anchorW
      );
      this.shield.rotation.order = 'YXZ';
      this.shield.rotation.set(
        this._runLean,
        shieldFacing,
        this.horseBase ? -MOUNTED_SHIELD_SPIN_RAD : 0
      );
      this.shield.visible = s.hasShield && !this.shattered;
      if (this.shield2) this.shield2.visible = s.hasShield && !this.shattered;

      const shieldRatioExact = Math.max(0, Math.min(1,
        s.shieldHp / CombatConfig.shieldMaxHp));
      const tint = 0.15 + 0.85 * shieldRatioExact;
      this._applyShieldTint(tint);

      this._applyBlockFlash(deltaSeconds);
      if (this.shield2) {
        this._placeTwinShields(s, deltaSeconds, shieldFacing, forward, anchorK, anchorW, rootPose, bash);
      } else if (rootPose) {
        applyRootShieldPose(this.shield, rootPose, shieldFacing, lateral);
      }
    }

    if (this._hasWindCloth) this._applyWindYaw(s, deltaSeconds);
    applyBannerWave(this, s);

    const hpRatioExact = Math.max(0, s.hp / s.maxHp);
    const deathDim = 1 - 0.5 * this.deathProgress;
    // Thrall tint. Blended from the team base colour toward green, then
    // hp- and death-dimmed exactly like a normal soldier — the tint is a
    // hue shift on the base, not a replacement, so a nearly-dead thrall
    // still reads as nearly-dead.
    this._applyBodyTint(s, hpRatioExact, deathDim);

    this._updateWalkSpeed(s, deltaSeconds);
    if (getUp || (wasDown && !this.horseBase)) applyGetUpLegs(this, getUp);
    if (!getUp) this._applyWalkCycle(s, deltaSeconds);
    this._applyHorseWalkCycle(s, deltaSeconds);
    if (this._isChargob) this._applyChargobAttack(deltaSeconds);
    if (this.horseBase && s.state === 'dead') this._applyMountDeath(s);
    else if (this.horseBase && down) {
      applySideFallLegs(this._horseLegs, mountFallProgress(this._rise),
        this._houndDeathSide(), this._deathSeed());
    }
    this._applyTail(s);
    if (down) {
      const settle = getUp ? Math.min(1, (1 - this._rise) * 5) : 0;
      const baseY = this.group.position.y;
      fitGetUpToGround(this.group, groundY, settle);
      this._getUpGroundLift = this.group.position.y - baseY;
      this._getUpGroundRelease = 0;
    } else if (this._getUpGroundLift) {
      // On a slope, the normal standing pose can sit lower than the
      // fully supported recovery pose. Release that offset over a few frames.
      if (s.state === 'dead' || s.airborneTicksLeft > 0) {
        this._getUpGroundLift = 0;
      } else {
        const t = Math.min(1, this._getUpGroundRelease);
        this.group.position.y += this._getUpGroundLift * (1 - t * t * (3 - 2 * t));
        this._getUpGroundRelease += deltaSeconds / 0.18;
        if (t === 1) this._getUpGroundLift = 0;
      }
    }
    applyCorpseFate(this, deltaSeconds);
  }

  // True when only the rider is left to draw: the mount became its own unit
  // (hideMount) or the horse bolted.
  _riderOnly() {
    return this.mountFled || this.soldier.hideMount === true;
  }

  _pickFallShape() {
    const mountType = this.soldier.unitTypeDef.mountType;
    if (SIDE_FALL[mountType]) return SIDE_FALL[mountType];
    return (this.soldier.bodyVariant === 'skeleton' || this.soldier.bodyVariant === 'animator') ? SIDE_FALL.skeletonHorse : SIDE_FALL.horse;
  }

  _deathSeed() {
    if (this._seed === undefined) this._seed = chargobDeathSeed(this.soldier.id);
    return this._seed;
  }

  _resetDeath() {
    resetSkeletonCrumble(this.body);
    this.body.visible = true;
    this.shattered = false;
    this.deathProgress = 0;
    this.deathHandled = false;
    this.mountFled = false;
    this.weaponDropped = false;
    this.weaponSevered = false;
    this._fadeLevel = 1;
    this._corpseT = 0;
    if (this._stone) this._stone.visible = false;
    this._buildModel(this._tier);
  }

  // Group rotation and offset of a mounted soldier: yaw = facing, then pitch
  // (thrown through the air) and roll (onto a flank) in its own frame.
  _applyMountRotation(s) {
    const group = this.group;
    group.rotation.order = 'YXZ';
    let pitch = 0;
    if (s.airborneTicksLeft > 0 && s.airborneTotalTicks > 0) {
      pitch = Math.PI * 2 * (1 - s.airborneTicksLeft / s.airborneTotalTicks);
    }
    const side = this._houndDeathSide();
    const dead = s.state === 'dead' && this.deathProgress > 0;

    if (dead && this._riderOnly()) {
      group.rotation.set(pitch, s.facing, side * (Math.PI / 2) * this.deathProgress);
      group.position.y += THROWN_RIDER_LIFT * this.deathProgress;
      return;
    }

    let pose = null;
    if (dead) {
      pose = this._isChargob
        ? chargobDeathPose(this.deathProgress, side, this._deathSeed())
        : sideFallPose(this.deathProgress, side, this._fallShape);
    } else if (isDown(s)) {
      pose = sideFallPose(mountFallProgress(this._rise), side, this._fallShape);
    }
    if (!pose) {
      group.rotation.set(pitch, s.facing, 0);
      return;
    }
    const slope = dead ? mountSlope(s, side, this.deathProgress) : null;
    group.rotation.set(pitch + (slope ? slope.pitch : 0), s.facing,
      pose.rotZ + (slope ? slope.roll : 0));
    group.position.x += pose.offX * Math.cos(s.facing);
    group.position.z -= pose.offX * Math.sin(s.facing);
    group.position.y += pose.offY;
  }

  // Runs after the walk cycle, so it overrides the trot / gallop transforms.
  _applyMountDeath(s) {
    const riderBaseY = this.horseBase.userData.riderMountHeight ?? 0;
    this.horseBase.position.y = 0;
    if (!this._isChargob) this.horseBase.rotation.x = 0;
    this.rider.position.z = 0;
    if (this._riderOnly()) {
      // The rider drops out of the saddle to the ground.
      const left = 1 - this.deathProgress;
      this.rider.position.y = riderBaseY * left * left;
      return;
    }
    this.rider.position.y = riderBaseY;
    const apply = this._isChargob ? applyChargobDeathLegs : applySideFallLegs;
    apply(this._horseLegs, this.deathProgress, this._houndDeathSide(), this._deathSeed());
    if (riderIsThrown(this)) applyThrownRider(this, this._houndDeathSide());
  }

  // Wound / death dimming (and the thrall hue shift) through SHARED
  // materials. Only touches the meshes when the quantised step or the
  // thrall flag actually changes, so a stable soldier costs two compares.
_applyBodyTint(s, hpRatio, deathDim) {
    syncExtraTints(this, s, hpRatio, deathDim);
    if (this._bodyMeshes.length === 0) return;
    const thrall = !!(s.isThrall && !s.isRiderlessMount);
    const level = quantizeTint((0.4 + 0.6 * hpRatio) * deathDim);
    if (level === this._bodyTintLevel && thrall === this._bodyTintThrall) return;
    this._bodyTintLevel = level;
    this._bodyTintThrall = thrall;

    // Torso (and legs — they share the torso template).
    const base = thrall ? this._thrallBaseColor : this._baseColor;
    const mat = getTintedMaterial(this._bodyTemplate, base, level);
    for (const mesh of this._bodyMeshes) mesh.material = mat;

    // Head (skin). Only present on the human blob body — see
    // BlobBodyBuilder. The base colour is the per-soldier random skin
    // tone; the tint cache shares material instances across soldiers at
    // the same (skin tone, level) pair.
    if (this._skinMeshes.length > 0 && this._skinTemplate) {
      const skinBase = thrall ? this._thrallSkinBaseColor : this._skinBaseColor;
      const skinMat = getTintedMaterial(this._skinTemplate, skinBase, level);
      for (const mesh of this._skinMeshes) mesh.material = skinMat;
    }

    // Hair. Same treatment as skin — separate tint cache entry per
    // (hair tone, level) pair.
    if (this._hairMeshes.length > 0 && this._hairTemplate) {
      const hairBase = thrall ? this._thrallHairBaseColor : this._hairBaseColor;
      const hairMat = getTintedMaterial(this._hairTemplate, hairBase, level);
      for (const mesh of this._hairMeshes) mesh.material = hairMat;
    }
  }

  // Shield damage dimming through shared materials.
  _applyShieldTint(tint) {
    if (!this._shieldTemplate) return;
    const level = quantizeTint(tint);
    if (level === this._shieldTintLevel) return;
    this._shieldTintLevel = level;
    this.shield.material = getTintedMaterial(
      this._shieldTemplate, this._baseShieldColor, level);
    if (this.shield2) this.shield2.material = this.shield.material;
  }

  // Twin-shield dwarf: both shields. The front shield is `this.shield`, the
  // side shield `this.shield2`; TwinShieldMotion says where each sits for the
  // guard (split / both front), the planted slam and the bash. Runs after the
  // block flash, whose scale on `this.shield` both shields share.
  _placeTwinShields(s, deltaSeconds, facing, forward, anchorK, anchorW, rootPose, bash) {
    this._twinK = stepTwinGuard(this._twinK, s.twinFront === true, deltaSeconds,
      GraphicsMode.disableAnimations);
    const sin = Math.sin(facing);
    const cos = Math.cos(facing);
    const spread = rootPose ? rootPose.scale : 1;
    const flash = this.shield.scale.x;
    const pair = [this.shield, this.shield2];
    for (let i = 0; i < 2; i++) {
      const m = pair[i];
      const slot = twinShieldSlot(i, this._twinK, spread);
      const fwd = forward + slot.forward + bash.forward;
      m.position.set(
        (cos * slot.lateral + sin * fwd) * anchorW,
        (0.55 + bash.lift) * anchorK,
        (-sin * slot.lateral + cos * fwd) * anchorW
      );
      m.rotation.order = 'YXZ';
      m.rotation.set(this._runLean + bash.pitch, facing + slot.yaw, 0);
      m.scale.set(flash, flash, 1);
      // Planted: both slam down side by side (no pull to the centre).
      if (rootPose) applyRootShieldPose(m, rootPose, facing, 0);
    }
  }

_maybeUpdateLod(cameraPos) {
    const s = this.soldier;
    const dx = cameraPos.x - s.pos.x;
    const dz = cameraPos.z - s.pos.z;
    const distXZ = Math.sqrt(dx * dx + dz * dz);

    const newTier = GraphicsMode.tierForDistanceWithHysteresis(distXZ, this._tier);
    if (newTier === this._tier) {
      this._lodWant = null;
      return;
    }

    // A view that has never synced is tiered at once (first frame of a battle).
    if (this._syncCache === null) {
      _lodRebuilds++;
      this._buildModel(newTier);
      return;
    }

    // Otherwise queue it; BattleRenderer rebuilds nearest-first (processLodQueue).
    this._lodWant = newTier;
    this._lodDist = distXZ;
    if (!this._lodQueued) {
      this._lodQueued = true;
      _lodQueue.push(this);
    }
  }

  _updateWalkSpeed(s, deltaSeconds) {
    const dx = s.pos.x - this._prevWalkX;
    const dz = s.pos.z - this._prevWalkZ;
    this._prevWalkX = s.pos.x;
    this._prevWalkZ = s.pos.z;

    const dt = deltaSeconds > 1e-4 ? deltaSeconds : 1e-4;
    const instantSpeed = Math.sqrt(dx * dx + dz * dz) / dt;
    this._walkSpeed += (instantSpeed - this._walkSpeed) * WALK_SPEED_SMOOTHING;
    if (this._walkSpeed < 0.01) this._walkSpeed = 0;
  }

// Ramps the forward torso lean toward its target for this frame.
  // Target is RUN_FORWARD_LEAN_RAD while running, 0 otherwise; the
  // exponential smoothing is frame-rate independent enough for a
  // purely cosmetic pose (a slight overshoot or undershoot on a very
  // low-FPS frame is invisible). A dead or knocked-down soldier
  // never leans — the corpse rotation would combine with it and
  // produce a weird compound pose.
  _updateRunLean(s, deltaSeconds) {
    let target = 0;
    const grounded = s.gaitRunning && s.state !== 'dead'
      && !isDown(s)
      && s.airborneTicksLeft <= 0;
    const blend = Math.min(1, RUN_LEAN_SMOOTHING * (deltaSeconds / 0.016));
    // Styled run (bounce, twist, speed lean, charge): foot men only, near
    // enough to see it, setting on. Everything else keeps the plain lean.
    const styled = grounded && !this.horseBase && GraphicsMode.runMotion
      && !GraphicsMode.disableAnimations && baseTierOf(this._tier) < 3;
    const kind = styled ? runKind(s) : 0;
    this._runMix += ((kind > 0 ? 1 : 0) - this._runMix) * blend;
    this._chargeMix += ((kind === 2 ? 1 : 0) - this._chargeMix) * blend;
    if (this._runMix < 0.001) this._runMix = 0;
    if (this._chargeMix < 0.001) this._chargeMix = 0;
    if (styled) {
      target = leanTarget(this._runMix, this._chargeMix, speedK(this._walkSpeed));
    } else if (grounded) {
      target = RUN_FORWARD_LEAN_RAD;
    }
    this._runLean += (target - this._runLean) * blend;
    if (Math.abs(this._runLean) < 0.001) this._runLean = 0;
  }

  // Banner / officer-or-Warlord cape / lance pennon: an extra yaw on top of
  // whatever the soldier's own facing already applies. Standing (or
  // marching, not sprinting), the cloth swings to the downwind side like a
  // real flag on a pole; sprinting or charging, the air it is punching
  // through pins it straight out behind, overriding the wind. `flyAxis` is
  // the compass angle the cloth's own fly edge already points to at
  // rotation 0 (see the WIND_FLY_AXIS_* constants) — the formula below
  // solves for the extra local yaw that lands the fly edge on the target
  // world angle, clamped to +-WIND_MAX_SWING_RAD so it can never swing far
  // enough round to sweep through the carrier's own body. Smoothed
  // (shortest-path, wrap-safe) so a wind gust or a walk/run toggle eases
  // instead of snapping. Banners and pennons turn around their pole/shaft so
  // they stay attached to it; capes use _setWorldYaw.
  _applyWindYaw(s, deltaSeconds) {
    if (GraphicsMode.staticCloth || GraphicsMode.disableAnimations) return;
    const windAngle = Wind.current();
    if (windAngle === null) return;
    const running = s.gaitRunning === true && s.state !== 'dead' && !isDown(s);
    const blend = Math.min(1, WIND_TURN_SMOOTHING * (deltaSeconds / 0.016));

    const stepTarget = (flyAxis, maxSwing = WIND_MAX_SWING_RAD) => {
      const worldTarget = running ? s.facing + Math.PI : windAngle;
      let local = worldTarget - s.facing - flyAxis;
      local = Math.atan2(Math.sin(local), Math.cos(local)); // normalize to (-PI, PI]
      return Math.max(-maxSwing, Math.min(maxSwing, local));
    };
    const ease = (current, target) => {
      let d = (target - current) % (Math.PI * 2);
      if (d > Math.PI) d -= Math.PI * 2;
      if (d < -Math.PI) d += Math.PI * 2;
      const next = current + d * blend;
      return Math.atan2(Math.sin(next), Math.cos(next));
    };

    if (this.banner) {
      this._bannerYaw = ease(this._bannerYaw, stepTarget(WIND_FLY_AXIS_SIDE));
      // Around the pole itself, so the hoist edge stays on it.
      this.banner.root.quaternion.setFromAxisAngle(_bannerPoleAxis, this._bannerYaw);
    }
    const capeNode = this._officerCapeYawNode || this._warlordCapeYawNode;
    if (capeNode) {
      this._capeYaw = ease(this._capeYaw, stepTarget(WIND_FLY_AXIS_BEHIND, WIND_CAPE_MAX_SWING_RAD));
      _setWorldYaw(capeNode, this._capeYaw);
    }
    if (this._pennonYawNode) {
      this._pennonYaw = ease(this._pennonYaw, stepTarget(WIND_FLY_AXIS_SIDE));
      _swivelOnShaft(this._pennonYawNode, this._pennonYaw);
    }
  }

// Walk cycle. When the composer produced pose geometries (every foot
  // soldier), this is a single geometry swap on the merged leg mesh — no
  // per-pivot rotation, one draw call per soldier whether idle or walking.
  //
  // Mounted soldiers keep the animated pivots; they never received pose
  // geometries because a rider's legs are not part of the walk cycle.
  _applyWalkCycle(s, deltaSeconds) {
    if (!this._legLeftPivot || !this._legRightPivot) return;

    if (this.horseBase) {
      if (s.state === 'dead' && this._riderOnly()) {
        // No barrel to straddle any more: legs fall back under the hips.
        this._legLeftPivot.position.x = this._legBaseX;
        this._legRightPivot.position.x = this._legBaseXRight;
        this._legLeftPivot.position.z = this._legRightPivot.position.z = this._legBaseZ;
        for (const p of [this._legLeftPivot, this._legRightPivot,
          this._legLeftKnee, this._legRightKnee]) {
          if (p) p.rotation.set(0, 0, 0);
        }
        return;
      }

      // Per-mount pose overrides. A broad mount — the beast, whose body
      // is wider than the horse's barrel, and which seats its rider
      // lower relative to its back — needs the hip pivots moved outward
      // AND forward, and needs the thigh pitched forward and the shin
      // pitched back, before the whole leg clears the body. Without
      // these the horse-tuned defaults leave the knee inside the mount
      // and the shin emerges from the mount's interior, reading as
      // clipping. A mount builder declares its own values in userData;
      // absent values fall back to the original horse-tuned defaults,
      // so the horse and skeleton horse poses are unchanged.
      //
      // The pose composes as:
      //   hip  translate +outX on X, +forwardZ on Z
      //   hip  Rz(±outRad) · Rx(-forwardRad)   — thigh out AND forward
      //   knee Rz(∓outRad) · Rx(+shinBackRad)  — shin back down past vertical
      // Because both pivots use Euler order 'ZYX' (set in _buildModel),
      // the X rotations pitch in the body frame and are not twisted by
      // the Z splay. Net result: thigh points out-forward-down, shin
      // drops down-and-behind — the classic rider's leg over a barrel.
      const outRad     = this.horseBase.userData.riderThighOutRad     ?? RIDER_THIGH_OUT_RAD;
      const outX       = this.horseBase.userData.riderThighOutX       ?? 0;
      const forwardZ   = this.horseBase.userData.riderThighForwardZ   ?? 0;
      const forwardRad = this.horseBase.userData.riderThighForwardRad ?? 0;
      const shinBack   = this.horseBase.userData.riderShinBackRad     ?? 0;

      this._legLeftPivot.position.x  = this._legBaseX     - outX;
      this._legRightPivot.position.x = this._legBaseXRight + outX;
      this._legLeftPivot.position.z  = this._legBaseZ + forwardZ;
      this._legRightPivot.position.z = this._legBaseZ + forwardZ;

      this._legLeftPivot.rotation.x  = -forwardRad;
      this._legRightPivot.rotation.x = -forwardRad;
      this._legLeftPivot.rotation.z  = -outRad;
      this._legRightPivot.rotation.z = outRad;

      if (this._legLeftKnee) {
        this._legLeftKnee.rotation.x = shinBack;
        this._legLeftKnee.rotation.z = outRad;
      }
      if (this._legRightKnee) {
        this._legRightKnee.rotation.x = shinBack;
        this._legRightKnee.rotation.z = -outRad;
      }
      return;
    }

    if (GraphicsMode.disableAnimations) {
      this._applyLegPose(0);
      return;
    }

    const dt = deltaSeconds > 1e-4 ? deltaSeconds : 1e-4;

    const grounded = s.state !== 'dead'
      && !isDown(s)
      && s.airborneTicksLeft <= 0;

    const targetAmp = (grounded && this._walkSpeed > WALK_MIN_SPEED)
      ? WALK_LEG_SWING_RAD
      : 0;
    this._walkAmplitude += (targetAmp - this._walkAmplitude) * WALK_AMP_SMOOTHING;
    if (this._walkAmplitude < WALK_IDLE_EPSILON) this._walkAmplitude = 0;

    // Snap amplitude to zero the instant ground speed drops below the
    // walk threshold. The EMA above decays asymptotically and would take
    // ~1.6 s to cross the idle epsilon — long enough that the pose would
    // stay mid-stride after the soldier has clearly stopped. Snapping
    // sends the pose straight to 0 (rest), which is exactly what the
    // eye expects when a soldier halts.
    if (this._walkSpeed < WALK_MIN_SPEED) {
      this._walkAmplitude = 0;
    }

    // A running stride is longer than a walking one (RunMotion.strideLength).
    const stride = this._runMix > 0
      ? strideLength(WALK_STRIDE_LENGTH, this._runMix, this._chargeMix)
      : WALK_STRIDE_LENGTH;
    this._walkPhase += (this._walkSpeed * dt / stride) * Math.PI * 2;

    // Pose selection. When the walk amplitude has settled to zero, use
    // the rest pose at index 0 — both legs straight, no knee flex.
    // Otherwise map the walk phase to a walk pose at index 1..N.
    //
    // An earlier version always mapped phase to a walk pose, which left
    // an idle soldier frozen in whatever mid-stride position it stopped
    // at: the walk amplitude snapping to zero only cleared a flag, it
    // did not change which geometry was displayed. The rest pose baked
    // at index 0 is the fix — it is the pose the eye expects a soldier
    // to settle into when it halts.
    // Pick the walk or run pose array. A running soldier uses the wider
    // baked amplitude (RUN_LEG_SWING_RAD / RUN_KNEE_SWING_RAD), so the
    // same physical leg cycle reads as a real stride instead of "walking
    // faster". Falls back to walk poses when the run array is absent
    // (older models, mounted units, ultra tier).
    const useRun = s.gaitRunning === true &&
      this._staticLegsRunPoseGeometries !== null;
    const poseGeometries = useRun
      ? this._staticLegsRunPoseGeometries
      : this._staticLegsPoseGeometries;
    const poseCount = useRun
      ? this._staticLegsRunPoseCount
      : this._staticLegsPoseCount;

    let poseIdx;
    if (this._walkAmplitude < WALK_IDLE_EPSILON || poseCount === 0) {
      poseIdx = 0;
    } else {
      const phaseNorm = ((this._walkPhase / (Math.PI * 2)) % 1 + 1) % 1;
      // +1: skip past the rest pose at index 0 to the walk poses.
      // The final % guards against a phase of exactly 1.0 landing one
      // past the array end after the initial modulo.
      poseIdx = 1 + (Math.floor(phaseNorm * poseCount) % poseCount);
    }

    // Kneeling megabow carrier: the kneel poses sit after the walk poses in
    // both pose arrays.
    if (s.leaping && s.airborneTicksLeft > 0 && poseGeometries) {
      const t = 1 - s.airborneTicksLeft / s.airborneTotalTicks;
      const tuck = Math.sin(Math.PI * t);
      const stage = Math.min(2, Math.floor(tuck * 3));
      this._applyLegPose(poseCount + 1 + LEAP_TUCK_FIRST_STAGE + stage, poseGeometries);
      return;
    }
    const kneelIdx = this._kneelPoseIndex();
    if (kneelIdx >= 0 && poseGeometries) {
      this._applyLegPose(kneelIdx, poseGeometries);
      return;
    }
    this._applyLegPose(poseIdx, poseGeometries);
  }

  // Writes `poseIdx` to the merged leg mesh. Cached so a soldier whose
  // phase is stable does not pay the geometry-reference assignment every
  // frame. When pose geometries are absent (mounted, ultra tier), this is
  // a no-op — those soldiers either have no merged leg mesh at all or
  // use the animated pivots directly.
  _applyLegPose(poseIdx, poseGeometries) {
    if (!this._staticLegsMesh || !poseGeometries) return;
    if (poseIdx === this._lastLegPoseIdx &&
        poseGeometries === this._lastLegPoseGeometries) return;
    this._lastLegPoseIdx = poseIdx;
    this._lastLegPoseGeometries = poseGeometries;
    this._staticLegsMesh.userData.poseIdx = poseIdx;
    this._staticLegsMesh.geometry = poseGeometries[poseIdx];
  }

  _applyHorseWalkCycle(s, deltaSeconds) {
    if (!this._horseLegs) return;

    if (GraphicsMode.disableAnimations) {
      const legs = this._horseLegs;
      legs.fl.rotation.x = 0;
      legs.fr.rotation.x = 0;
      legs.bl.rotation.x = 0;
      legs.br.rotation.x = 0;
      this.horseBase.position.y = 0;
      const riderBaseY = this.horseBase.userData.riderMountHeight ?? 0;
      this.rider.position.y = riderBaseY;
      return;
    }

    const dt = deltaSeconds > 1e-4 ? deltaSeconds : 1e-4;

    const grounded = s.state !== 'dead'
      && !isDown(s)
      && s.airborneTicksLeft <= 0;

    const targetAmp = (grounded && this._walkSpeed > WALK_MIN_SPEED)
      ? HORSE_LEG_SWING_RAD
      : 0;
    this._horseAmplitude += (targetAmp - this._horseAmplitude) * WALK_AMP_SMOOTHING;
    if (this._horseAmplitude < 0.001) this._horseAmplitude = 0;

    this._horsePhase += (this._walkSpeed * dt / HORSE_STRIDE_LENGTH) * Math.PI * 2;

    const p = this._horsePhase;
    const amp = this._horseAmplitude;
    const legs = this._horseLegs;

    const frontSwing = Math.sin(p) * amp;
    const rearSwing = Math.sin(p - HORSE_REAR_PHASE_LAG) * amp * HORSE_REAR_SWING_SCALE;

    legs.fl.rotation.x = frontSwing;
    legs.fr.rotation.x = -frontSwing;
    legs.br.rotation.x = rearSwing;
    legs.bl.rotation.x = -rearSwing;

    const intensity = amp / HORSE_LEG_SWING_RAD;
    let bob = HORSE_BOB_AMPLITUDE * intensity * Math.abs(Math.sin(p));
    const riderBaseY = this.horseBase.userData.riderMountHeight ?? 0;

    // Chargobs keep their own heavy walk (and use rotation.x for the bite).
    if (!this._isChargob) {
      const running = targetAmp > 0 && (s.gaitRunning === true || s.chargeActive === true
        || s.isRouting === true || s.houndMode === 'attacking' || s.houndMode === 'rogue');
      this._gallop += ((running ? 1 : 0) - this._gallop) * GALLOP_SMOOTHING;
      if (!running && this._gallop < 0.01) this._gallop = 0;

      const profile = gaitProfileFor(this.soldier.unitTypeDef.mountType);
      this._gallopPhase = advanceGallopPhase(this._gallopPhase, profile, this._walkSpeed, dt);
      for (const key in legs) legs[key].scale.y = 1;
      let pitch = 0;
      if (this._gallop > 0) {
        const g = applyGallop(legs, this._gallopPhase, this._gallop, profile);
        pitch = g.pitch;
        bob = bob * (1 - this._gallop) + g.bob;
      }
      this.horseBase.rotation.x = pitch;
      // The saddle follows the rocking back; the rider leans with it.
      const saddle = riderBaseY * this.horseBase.scale.y;
      this.rider.position.z = Math.sin(pitch) * saddle;
      this.body.rotation.x += pitch * 0.6;
    }

    this.horseBase.position.y = bob;
    this.rider.position.y = riderBaseY + bob;
  }

// Chargob tail swish. The builder's onBeforeRender hook never runs when
  // the SoldierInstancer is on (view trees are detached from the scene).
  _applyTail(s) {
    const pivot = this._tailPivot;
    if (!pivot) return;
    const a = pivot.userData.tailAnim;
    if (!a) return;
    if (GraphicsMode.disableAnimations || s.state === 'dead') return;

    const boost = s.chargeActive ? 1.6 : 1;
    const t = performance.now() * 0.001 * a.freq * boost + a.phase;
    const amp = a.amp * (s.chargeActive ? 1.3 : 1);
    pivot.rotation.y = Math.sin(t) * amp;
    pivot.rotation.x = Math.sin(t * 0.6 + 1.3) * amp * 0.25;
    if (a.tip) {
      a.tip.rotation.y = Math.sin(t - 1.1) * amp * 1.1;
      a.tip.rotation.x = Math.sin(t * 0.6 + 0.5) * amp * 0.4;
    }
  }

// Chargob gore (ChargobAttackMotion). Runs after the walk cycle.
  _applyChargobAttack(deltaSeconds) {
    const base = this.horseBase;
    if (!base) {
      this._goreTimeLeft = 0;
      return;
    }
    if (GraphicsMode.disableAnimations || this.soldier.state === 'dead' || this._goreTimeLeft <= 0) {
      this._goreTimeLeft = 0;
      this._chargobAttack.reset(base, this._horseLegs);
      this.rider.position.z = 0;
      return;
    }
    this._goreTimeLeft = Math.max(0, this._goreTimeLeft - deltaSeconds);
    const p = 1 - this._goreTimeLeft / CHARGOB_ATTACK_DURATION;
    this._chargobAttack.apply(base, this._horseLegs, p);
    // A rider's seat rides the pitching back.
    const seat = base.userData.riderMountHeight ?? 0;
    const pitch = base.rotation.x;
    const hips = 0.3 * this.rider.scale.y;   // LegBuilder.LEG_HIP_Y
    const sat = seat + hips;
    this.rider.position.y = base.position.y + sat * Math.cos(pitch) - hips;
    this.rider.position.z = base.position.z + sat * Math.sin(pitch);
    this.body.rotation.x += pitch * 0.6;
  }

_computeAirborneY(s) {
    if (s.airborneTicksLeft <= 0) return 0;
    const total = s.airborneTotalTicks || 1;
    const t = 1 - s.airborneTicksLeft / total;
    return Math.sin(Math.PI * t) * (s.throwPeakHeight || 0);
  }

_applyAttackAnim(deltaSeconds) {
    // Chargobs have no weapon; their attack runs after the walk cycle.
    if (this._isBow || !this.weapon) return;

    if (GraphicsMode.disableAnimations) {
      if (this.attackAnimTimeLeft > 0) {
        this.attackAnimTimeLeft = 0;
        this.weapon.userData.thrustOffset = 0;
        this._applyWeaponThrust(0);
      }
      return;
    }

    if (this.attackAnimTimeLeft <= 0) {
      this.weapon.userData.thrustOffset = 0;
      this._applyWeaponThrust(0);
      return;
    }

    this.attackAnimTimeLeft = Math.max(0, this.attackAnimTimeLeft - deltaSeconds);

    if (this._isShortSpear) {
      const p = 1 - this.attackAnimTimeLeft / SHORT_SPEAR_THRUST_DURATION;
      this._applyShortSpearAttack(p);
      return;
    }

    if (this._isSpearRaised()) {
      const p = 1 - this.attackAnimTimeLeft / SPEAR_SWING_DURATION;
      this._applyRaisedSpearSwing(p);
      return;
    }

    if (this._isSword && this.weaponArm) {
      this._applySwordSwing();
      return;
    }

    const t = this.attackAnimTimeLeft / ATTACK_ANIM_DURATION;
    const thrust = Math.sin((1 - t) * Math.PI) * 0.35;
    this._applyWeaponThrust(thrust);
  }



  // True when the soldier is a spearman whose spear is up. Reuses the
  // sim-side check so the animation and the damage penalty agree on the
  // same threshold. Guards against a null weapon (riderless mount) and a
  // beast mount (whose weaponType is inherited from its source but whose
  // scythe is not a spear that can be raised into a swing).
  //
  // Short spear opts out entirely: its visual stance is fixed diagonal,
  // so the raised-spear CHOP animation never applies. The unit may still
  // brace mechanically in the sim if its UnitType declares spear-wall
  // behaviour — that is a data decision outside this class.
  _isSpearRaised() {
    if (!this.weapon) return false;
    if (this._isShortSpear) return false;
    // Beast-mounted and hound-mounted units do not raise a spear into a
    // chop swing. The hound is riderless and its `bite` weapon never
    // reaches SpearWall, but the explicit `hound` term keeps the contract
    // clean for any future hound-mounted polearm unit.
    const mountType = this.soldier.unitTypeDef.mountType;
    if (this.soldier.unitTypeDef.scytheWeapon || mountType === 'hound') return false;
    return SpearWall.isSpearRaised(this.soldier);
  }

  _applyRaisedSpearSwing(p) {
    // Overhead chop from the raised position. The weapon's base pitch was
    // already set this frame by _applyWeaponPitch (from spearRaiseAmount);
    // the swing delta is ADDED on top, so the arc starts wherever the
    // spear is held:
    //   p = 0.00  windup starts, delta 0 (spear at raised pitch)
    //   p = 0.20  windup peak, delta -WINDUP (spear further up)
    //   p = 0.55  strike end,  delta +DOWN (spear past horizontal, tip down)
    //   p = 1.00  recovery complete, delta 0 (back to raised pitch)
    let delta;
    if (p < SPEAR_SWING_STRIKE_START) {
      const u = p / SPEAR_SWING_STRIKE_START;
      delta = -SPEAR_SWING_WINDUP * u;
    } else if (p < SPEAR_SWING_STRIKE_END) {
      const u = (p - SPEAR_SWING_STRIKE_START) /
        (SPEAR_SWING_STRIKE_END - SPEAR_SWING_STRIKE_START);
      // Ease-in on the strike so it accelerates into the chop.
      const eased = u * u;
      delta = -SPEAR_SWING_WINDUP +
        (SPEAR_SWING_WINDUP + SPEAR_SWING_DOWN) * eased;
    } else {
      const u = (p - SPEAR_SWING_STRIKE_END) /
        (1 - SPEAR_SWING_STRIKE_END);
      // Ease-out recovery back to the raised pitch pose.
      const eased = 1 - (1 - u) * (1 - u);
      delta = SPEAR_SWING_DOWN * (1 - eased);
    }
    this.weapon.rotation.x += delta;
  }

  _applySwordSwing() {
    const pose = this._swingPose;
    if (!pose) return;
    if (this.offhandArm && this._swingCount % 2 === 0) {
      this.offhandArm.rotation.set(pose.arm, -pose.yaw, -this._swordSplay);
      this.offhandWeapon.rotation.x = pose.pitch - pose.arm;
      this.offhandWeapon.rotation.z = -pose.roll;
      return;
    }
    this.weaponArm.rotation.set(pose.arm, pose.yaw, this._swordSplay);
    // The wrist makes up what the shoulder pitch does not.
    this.weapon.rotation.x = pose.pitch - pose.arm;
    this.weapon.rotation.z = pose.roll;
  }

  // Death side for a hound — left flank (rotZ = -π/2) or right
  // (rotZ = +π/2). Deterministic per soldier so a fallen hound does not
  // flip sides on a camera scroll or a paused frame. Uses a hash of the
  // soldier id so a unit of dying hounds spreads both ways instead of
  // collapsing in lockstep.
  _houndDeathSide() {
    const id = this.soldier.id;
    let n = 0;
    if (typeof id === 'number') {
      n = id;
    } else if (typeof id === 'string') {
      for (let i = 0; i < id.length; i++) {
        n = ((n * 31) + id.charCodeAt(i)) | 0;
      }
    }
    return (n & 1) ? 1 : -1;
  }

  _applyWeaponThrust(thrustAmount) {
    if (!this.weapon) return;
    const basePos = this.weapon.userData.basePos
      || (this.weapon.userData.basePos = this.weapon.position.clone());
    this.weapon.position.set(basePos.x, basePos.y, basePos.z + thrustAmount);
  }

_applyWeaponPitch(s) {
    if (!this.weapon) return;
    if (this._isBow) {
      if (!this._aimTarget) {
        if (this.weaponArm) this.weaponArm.rotation.x = 0;
        this.weapon.rotation.x = 0;
        return;
      }
      const aim = ArrowArc.computeAim(s.pos.x, s.pos.z, this._aimTarget.x, this._aimTarget.z);
      if (this.weaponArm) {
        this.weaponArm.rotation.x = -aim.pitch;
        this.weapon.rotation.x = 0;
      } else {
        this.weapon.rotation.x = -aim.pitch;
      }
      return;
    }

    // Short spear: fixed diagonal-up stance, never modulated by
    // spearRaiseAmount. The attack animation layers its own rotation
    // delta on top of this base value (see _applyShortSpearAttack).
    if (this._isShortSpear) {
      this.weapon.rotation.x = SHORT_SPEAR_IDLE_RAD;
      return;
    }

    if (this._isSword) {
      if (this.offhandArm) {
        this.offhandArm.rotation.set(0, 0, -this._swordSplay);
        this.offhandWeapon.rotation.set(this._swordRestRad, 0, 0);
      }
      this.weapon.rotation.x = this._swordRestRad;
      this.weapon.rotation.z = 0;
      // The arm is only written during a slash, so without this reset it kept
      // its last swing angle after the first attack. A running slash
      // overrides these values afterwards (_applyAttackAnim).
      if (this.weaponArm) {
        // Swing yaw first, then the pitch of the shoulder.
        this.weaponArm.rotation.order = 'YXZ';
        this.weaponArm.rotation.set(0, 0, this._swordSplay);
      }
      return;
    }

    if (this._isLance) {
      const rank = Math.min(
        s.formationRank || 0,
        LANCE_RANK_BASE_RAISE.length - 1
      );
      const rankBase = LANCE_RANK_BASE_RAISE[rank];
      const amount = Math.max(s.spearRaiseAmount || 0, rankBase);
      const maxRad = CombatConfig.spearHandling.fullRaiseRad;
      this.weapon.rotation.x = -amount * maxRad;
      return;
    }

    const amount = s.spearRaiseAmount || 0;
    const maxRad = CombatConfig.spearHandling.fullRaiseRad;
    this.weapon.rotation.x = -amount * maxRad;
  }

  _applyBowDraw(s) {
    if (!this._isBow || !this.weapon) return;

    // Megabow carriers animate their weapon with a different driver —
    // three prods flexing + a windlass + a single shared nock. The
    // standard layoutBowString path only knows about a single bow's
    // two limb pivots, so route crew carriers elsewhere before that
    // method touches userData it does not have.
    if (this._isMegabowCarrier) {
      this._applyMegabowDraw(s);
      return;
    }

    if (!this.weapon.userData?.topLimbPivot) return;

    if (GraphicsMode.disableAnimations) {
      layoutBowString(this.weapon, 0, 0);
      const nockedArrow = this.weapon.userData.nockedArrow;
      if (nockedArrow) nockedArrow.visible = false;
      return;
    }

    // Denominator for the draw curve. Reads the cooldown THIS draw
    // cycle was started with — RangedCombatSystem stamps
    // s.bowDrawMaxTicks on every shooter when it arms a wind-up or
    // releases a volley, and that value already carries the unit's
    // fatigue-scaled cadence
    // (CombatConfig.fatigue.maxRangedCooldownAtZeroFatigue). Reading the
    // static CombatConfig.rangedCooldownTicks instead clamps a fatigued
    // unit's 60-tick cycle at 35: the string sits slack for the first
    // 25 ticks and the visible draw runs only across the tail — the
    // archer reads as late, not tired. Falls back to the static base
    // when no cycle has ever been stamped (a fresh archer that has not
    // fired yet, or a build that never ran the ranged path).
    //
    // The Math.min clamp below is defensive: under normal flow
    // attackCooldownTicks is always <= bowDrawMaxTicks during a cycle
    // (both were stamped from the same value at fire time), but a
    // stale value from a prior cycle should never push targetProgress
    // negative.
    const maxCooldown = s.bowDrawMaxTicks || CombatConfig.rangedCooldownTicks || 1;
    let targetProgress = 0;
    if (s.state === 'ranged' && s.attackCooldownTicks > 0) {
      const cooldownLeft = Math.min(s.attackCooldownTicks, maxCooldown);
      targetProgress = 1 - cooldownLeft / maxCooldown;
    }

    this._bowDrawProgress += (targetProgress - this._bowDrawProgress) * BOW_DRAW_SMOOTHING;
    if (this._bowDrawProgress < 0.001) this._bowDrawProgress = 0;

    const nockZ = -this._bowDrawProgress * BOW_MAX_DRAW;
    const flexAngle = this._bowDrawProgress * BOW_MAX_FLEX_RAD;

    layoutBowString(this.weapon, nockZ, flexAngle);

    const nockedArrow = this.weapon.userData.nockedArrow;
    if (this._bowDrawProgress > 0.05) {
      nockedArrow.visible = true;
      nockedArrow.position.set(0, 0, nockZ + BOW_ARROW_REST_CENTER_Z);
    } else {
      nockedArrow.visible = false;
    }
  }

  // Megabow draw driver — the crew CARRIER's per-frame animation.
  //
  // Drives the whole mechanical draw cycle (three prods flexing, three
  // strings tightening into a V bundle, winch winding, bolt sliding
  // back with the nock) from a single drawProgress in [0, 1]. See
  // layoutMegabowDraw in MegabowBuilder.js for the model contract.
  //
  // TRIGGER SOURCE — READ THIS IF THE ANIMATION DOES NOT PLAY
  // The sim-side fire event is emitted for the SHOOTER (`attackerId`
  // in the ranged fire event), not the carrier. There are two ways the
  // carrier's draw progress can be derived:
  //
  //   A) The crew system mirrors the shooter's state onto the carrier
  //      (both enter 'ranged', both share the cooldown countdown).
  //      This is the design of every crew-served weapon in real-time
  //      games, because otherwise the carrier would walk toward its
  //      formation slot during the fire cycle while the shooter stood
  //      still aiming — visibly broken. If (A) holds, the code below
  //      drives the animation correctly out of the box.
  //
  //   B) The crew system only marks the shooter, leaving the carrier
  //      in 'idle' / 'marching' the whole battle. If (B) is the actual
  //      behaviour, this method returns targetProgress = 0 always and
  //      the animation silently fails. The fix is to add a
  //      triggerMegabowShot() method here and call it from
  //      BattleRenderer._applyRangedEvent when the attacker is a crew
  //      shooter (look up the paired carrier via CrewPairing), then
  //      drive drawProgress from a wall-clock countdown instead of
  //      soldier state.
  //
  // The `s.bowDrawMaxTicks` field is the cooldown value stamped on the
  // SHOOTER at fire time (see RangedCombatSystem). Its presence on the
  // carrier is therefore the clearest indicator of which model (A or B)
  // applies. If bowDrawMaxTicks is undefined on carriers, fall back to
  // the unit type's declared rangedCooldownTicks (90 for the
  // megabowman) so at least the draw rate matches the intended cadence
  // even if the animation only plays when the carrier happens to be
  // in 'ranged' state.
// Megabow carrier driver. Three layers, all fed by the sim:
  //
  //   DEPLOY  When CrewFireControl plants the carrier (s.crewPlanted) the
  //           carrier kneels (leg pose + rider drop) and the hinge tips the
  //           bow forward over the head, sliding it through the carriage.
  //           When released everything runs backwards: the bow hangs
  //           upright on the back again.
  //   AIM     Pitch / yaw come from _aimTarget (setAimTarget). Without an
  //           aim target a default pitch is used.
  //   DRAW    attackCooldownTicks / bowDrawMaxTicks stamped by
  //           RangedCombatSystem._stampHolder drive the string draw, but it
  //           is only visible once the bow is mostly deployed.
  //
  // s.crewPlanted is undefined on snapshot soldiers (multiplayer guest);
  // then the 'ranged' state is used as the planted signal.
  _applyMegabowDraw(s) {
    if (!this.weapon || !this.weaponArm) return;

    const animated = !GraphicsMode.disableAnimations;
    const planted = s.crewPlanted !== undefined
      ? s.crewPlanted === true
      : s.state === 'ranged';
    const wantDeploy = animated && planted && s.state !== 'dead';

    if (animated) {
      const step = wantDeploy ? MEGABOW_DEPLOY_STEP : -MEGABOW_RETRACT_STEP;
      this._megabowDeploy = Math.max(0, Math.min(1, this._megabowDeploy + step));
    } else {
      this._megabowDeploy = 0;
      this._bowDrawProgress = 0;
    }
    const deploy = this._megabowDeploy;

    // --- aim ---
    let pitchGoal = MEGABOW_DEFAULT_PITCH;
    let yawGoal = 0;
    if (this._aimTarget) {
      const aim = ArrowArc.computeAim(s.pos.x, s.pos.z, this._aimTarget.x, this._aimTarget.z);
      pitchGoal = Math.max(MEGABOW_MIN_PITCH, Math.min(MEGABOW_MAX_PITCH, aim.pitch));
      let yaw = Math.atan2(this._aimTarget.x - s.pos.x, this._aimTarget.z - s.pos.z) - s.facing;
      yaw = ((yaw + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
      yawGoal = Math.max(-MEGABOW_MAX_YAW, Math.min(MEGABOW_MAX_YAW, yaw));
    }
    this._megabowPitch += (pitchGoal - this._megabowPitch) * MEGABOW_AIM_SMOOTHING;
    this._megabowYaw += (yawGoal - this._megabowYaw) * MEGABOW_AIM_SMOOTHING;

    // --- draw ---
    const maxCooldown = s.bowDrawMaxTicks
      || this.soldier.unitTypeDef.rangedCooldownTicks
      || CombatConfig.rangedCooldownTicks
      || 1;
    let targetProgress = 0;
    if (animated && s.state === 'ranged' && s.attackCooldownTicks > 0) {
      const cooldownLeft = Math.min(s.attackCooldownTicks, maxCooldown);
      targetProgress = 1 - cooldownLeft / maxCooldown;
    }
    this._bowDrawProgress += (targetProgress - this._bowDrawProgress) * BOW_DRAW_SMOOTHING;
    if (this._bowDrawProgress < 0.001) this._bowDrawProgress = 0;

    const t = Math.max(0, Math.min(1, (deploy - MEGABOW_DRAW_FROM) / (1 - MEGABOW_DRAW_FROM)));
    const drawVisible = t * t * (3 - 2 * t);

    // The bow's own frame is rotated by the harness mount; _applyWeaponPitch
    // may have written a bow pitch here, so reset it.
    this.weapon.rotation.x = 0;
    layoutMegabowDeploy(this.weapon, this.weaponArm, deploy, this._megabowPitch, this._megabowYaw);
    layoutMegabowDraw(this.weapon, this._bowDrawProgress * drawVisible);

    // --- kneel drop: lowers the whole rider so the rear knee touches the ground ---
    this.rider.position.y = -this._kneelDrop() * deploy;
  }

  // How far a kneeling body sinks so the rear knee touches the ground.
  _kneelDrop() {
    const hip = this._legLeftPivot ? this._legLeftPivot.position.y : 0.21;
    const thigh = this._legLeftKnee ? -this._legLeftKnee.position.y : 0.105;
    return Math.max(0, hip - thigh * Math.cos(KNEEL_REAR_HIP_RAD));
  }

  _applyBlockFlash(deltaSeconds) {
    if (GraphicsMode.disableAnimations) {
      this.blockFlashTimeLeft = 0;
      this.shield.scale.set(1, 1, 1);
      return;
    }
    if (this.blockFlashTimeLeft <= 0) {
      this.shield.scale.set(1, 1, 1);
      return;
    }
    this.blockFlashTimeLeft = Math.max(0, this.blockFlashTimeLeft - deltaSeconds);
    const t = this.blockFlashTimeLeft / BLOCK_FLASH_DURATION;
    const bump = 1 + Math.sin(t * Math.PI) * 0.4;
    this.shield.scale.set(bump, bump, 1);
  }

// Index into the leg pose arrays for the current deployment, or -1 when
  // the legs should follow the normal walk cycle. Kneel poses sit after the
  // walk poses: poseCount + 1 + stage (see SoldierModelComposer).
  _kneelPoseIndex() {
    const d = this._megabowDeploy;
    if (!(d > MEGABOW_CROUCH_FROM)) return -1;
    if (!this._staticLegsPoseGeometries || !(this._staticLegsPoseCount > 0)) return -1;
    const stage = d >= MEGABOW_KNEEL_FROM ? KNEEL_STAGE_KNEEL : KNEEL_STAGE_CROUCH;
    return this._staticLegsPoseCount + 1 + stage;
  }

// Short spear thrust. The weapon's idle stance is a fixed diagonal-
  // up angle (SHORT_SPEAR_IDLE_RAD, set every frame by _applyWeaponPitch).
  // The attack adds a rotation delta that cancels that angle — bringing
  // the weapon to horizontal — plus a small forward positional lunge.
  // Both peak at the middle of the animation and return to zero, so the
  // spear snaps back to its fixed diagonal stance the instant the attack
  // ends. There is no windup or recovery pose beyond this curve: the
  // short spear reads as a quick forward jab from a ready diagonal, not
  // as a raised-spear chop.
  //
  // p is the attack progress in [0, 1]. sin(p * π) is 0 at both ends and
  // 1 at the midpoint, giving a smooth out-and-back arc with no
  // discontinuity between the resting diagonal stance and the thrust.
  _applyShortSpearAttack(p) {
    const curve = Math.sin(p * Math.PI);
    // Cancel the idle diagonal and reach horizontal at the peak. Idle
    // is negative (tip up), so the delta is positive.
    this.weapon.rotation.x += -SHORT_SPEAR_IDLE_RAD * curve;
    // Small forward lunge; the spear also gets visual reach from the
    // rotation alone, so the positional thrust stays modest.
    this._applyWeaponThrust(curve * 0.30);
  }

  // Advances the conjure clock of a skeleton raised by an Animator and drives
  // its bones. Returns progress 0..1; 1 when not (or no longer) conjuring.
  _stepConjure(s, deltaSeconds) {
    if (s.conjured !== true || this._conjureDone) return 1;
    if (GraphicsMode.disableAnimations || s.state === 'dead') {
      this._endConjure();
      return 1;
    }
    this._conjureT = (this._conjureT || 0) + deltaSeconds;
    const p = Math.min(1, this._conjureT / CONJURE_SECONDS);
    if (p >= 1) {
      this._endConjure();
      return 1;
    }
    if (!this._conjureFx) this._conjureFx = new ConjureFx(this._scene, s);
    this._conjureFx.update(p, this.horseBase ? 2.0 : 1.5, this._conjureT);
    return p;
  }

  _endConjure() {
    this._conjureDone = true;
    if (this._conjureFx) { this._conjureFx.dispose(); this._conjureFx = null; }
    if (!this.horseBase) this.body.scale.set(1, 1, 1);
  }

  dispose(scene) {
    if (this._conjureFx) this._endConjure();
    if (this.flag.userData.icon) scene.remove(this.flag.userData.icon);
    scene.remove(this.group);
  }
}


// Dismemberment, render side only: some of the dead lose a head, a leg or the
// hand holding their weapon; horses their head or a leg. The severed piece is
// made of the soldier's OWN meshes, with a red cap on both sides of the cut.
//
// Every cut is rolled and recorded whatever the gore setting is; the setting
// only decides whether it is SHOWN (see update), so it can be changed during
// or after a battle.
//
// This file keeps the record; CutRoll.js picks, FootCuts / HorseCuts change the
// model, SeveredPiece.js is the part on the ground.
import * as THREE from 'three';
import { ActiveTerrain } from '../../session/ActiveTerrain.js';
import { GraphicsMode } from '../GraphicsMode.js';
import { bipedFallYaw } from '../CorpseGroundFit.js';
import { riderIsThrown, riderLanding } from '../RiderThrow.js';
import { rollCut } from './CutRoll.js';
import { cutHead, cutLeg, cutHand } from './FootCuts.js';
import { cutTorso } from './TorsoCut.js';
import { cutHorseHead, cutHorseLeg } from './HorseCuts.js';
import { SeveredPiece, FLIGHT_SECONDS } from './SeveredPiece.js';

const CUTTERS = {
  head: cutHead,
  leg: cutLeg,
  hand: cutHand,
  torso: cutTorso,
  horseHead: cutHorseHead,
  horseLeg: cutHorseLeg
};

// Corpse frame ({ along, side }, see FootCuts) to a world point.
function toWorld(pos, yaw, { along, side }) {
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  return new THREE.Vector3(
    pos.x + sin * along + cos * side, 0, pos.z + cos * along - sin * side);
}

// All cuts of a battle. `addProp` / `removeProp` are DeathEffects' prop list.
export class GoreCuts {
  constructor(addProp, removeProp) {
    this._addProp = addProp;
    this._removeProp = removeProp;
    this._cuts = new Map();   // soldierId -> cut
    this._shown = false;
  }

  add(view) {
    const roll = rollCut(view);
    if (!roll) return;
    if (GraphicsMode.disableAnimations) roll.age = FLIGHT_SECONDS;
    this._cuts.set(view.soldier.id, { ...roll, view, applied: null });
  }

  remove(soldierId) {
    const cut = this._cuts.get(soldierId);
    if (!cut) return;
    this._undo(cut);
    this._cuts.delete(soldierId);
  }

  clear() {
    for (const id of [...this._cuts.keys()]) this.remove(id);
  }

  // Call every frame. `shown` follows the gore setting.
  update(dt, shown) {
    const turnedOn = shown && !this._shown;
    this._shown = shown;
    for (const cut of this._cuts.values()) {
      if (!shown) {
        // Hidden cuts still age: switched on later, the piece already lies.
        cut.age += dt;
        this._undo(cut);
        continue;
      }
      if (turnedOn && dt <= 0) cut.age = FLIGHT_SECONDS;
      // A detail-level change replaces the model: cut the new one.
      if (!cut.applied || cut.applied.body !== cut.view.body) {
        this._undo(cut);
        this._apply(cut);
      }
      const { piece, links } = cut.applied;
      if (dt > 0 && cut.age < FLIGHT_SECONDS) {
        cut.age += dt;
        if (piece) piece.place(cut.age);
      }
      for (const [src, dst] of links) {
        if (dst.material === src.material) continue;
        dst.material = src.material;
        cut.view._dirty = true;
        if (piece) piece._dirty = true;
      }
    }
  }

  _apply(cut) {
    const view = cut.view;
    const s = view.soldier;
    const applied = cut.applied = { body: view.body, piece: null, links: [], hidden: [], added: [], weapon: false };
    // A thrown rider's own cuts lie around where they landed, like a man's on
    // foot; the horse's stay with the horse.
    const thrown = (cut.kind === 'head' || cut.kind === 'hand') && riderIsThrown(view)
      ? riderLanding(s, view._houndDeathSide()) : null;
    const mounted = cut.mounted && !thrown;
    const pos = thrown || s.pos;
    const ctx = {
      mounted,
      dry: s.bodyVariant === 'skeleton',
      // The way the corpse lies: a man on foot topples some way; a rider goes
      // over sideways with the horse.
      yaw: thrown ? thrown.yaw : mounted ? s.facing : bipedFallYaw(s),
      fallX: mounted ? -view._houndDeathSide() : 0
    };
    const parts = CUTTERS[cut.kind](cut, applied, ctx);
    if (!parts) return;

    const from = toWorld(pos, ctx.yaw, parts.from);
    from.y = ActiveTerrain.heightAt(from.x, from.z) + 0.15;
    const to = toWorld(pos, ctx.yaw, parts.to);
    parts.rot.y += ctx.yaw;
    applied.piece = new SeveredPiece(s.id, parts.scale, parts.content, from, to, parts.rot);
    applied.piece.place(cut.age);
    this._addProp(applied.piece);
    view._dirty = true;
  }

  // Puts the body back together.
  _undo(cut) {
    const applied = cut.applied;
    if (!applied) return;
    cut.applied = null;
    if (applied.piece) this._removeProp(applied.piece);
    for (const node of applied.hidden) node.visible = true;
    for (const node of applied.added) node.removeFromParent();
    if (applied.weapon) {
      cut.view.weaponSevered = false;
      if (cut.view.weapon) cut.view.weapon.visible = !cut.view.weaponDropped;
    }
    cut.view._dirty = true;
  }
}

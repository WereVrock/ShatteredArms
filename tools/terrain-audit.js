import * as THREE from 'three';
import { TerrainMap } from '../src/sim/TerrainMap.js';
import { TerrainType, TerrainConfig } from '../src/config/TerrainConfig.js';
import { BiomeList } from '../src/config/BiomeConfig.js';
import { UnitTypes } from '../src/config/UnitTypes.js';
import { TerrainGenerator } from '../src/sim/TerrainGenerator.js';
import { TerrainCollisionSystem } from '../src/sim/TerrainCollisionSystem.js';
import { TerrainPlacement } from '../src/sim/TerrainPlacement.js';
import { dryFootprint, drySegment } from '../src/sim/TerrainBarrier.js';
import { BattleSimulation } from '../src/sim/BattleSimulation.js';
import { BoundsSystem } from '../src/sim/BoundsSystem.js';
import { CombatConfig } from '../src/config/CombatConfig.js';
import { unit } from '../src/headless/scenarios/helpers.js';
import { buildHarborBoat } from '../src/render/mesh/HarborBoat.js';
import { watchContextLoss } from '../src/render/ContextRecovery.js';
import houndsAcrossWater from '../src/headless/scenarios/houndsAcrossWater.js';

const output = document.querySelector('#result');
const button = document.querySelector('#run');
const pause = () => new Promise(resolve => setTimeout(resolve, 0));
function assert(ok, message) { if (!ok) throw new Error(message); }
function allOf(u) { return [...u.soldiers, ...u.companions].filter(s => s.isAlive()); }
function dry(t, s) { return dryFootprint(t, s.pos.x, s.pos.z, s.unitTypeDef.collisionRadius ?? TerrainConfig.defaultSoldierRadius); }

async function run() {
  button.disabled = true; output.textContent = '';
  const log = line => { output.textContent += line + '\n'; };
  try {
    const t = new TerrainMap({minX:-30,maxX:30,minZ:-30,maxZ:30});
    for (let z = -30; z < 30; z += 2) t.fillCircle(1,z+1,1.1,TerrainType.SHALLOW_WATER);
    t.touch();
    assert(!drySegment(t,-5,0,5,0,0.3),'High-speed stride crossed water');
    assert(!drySegment(t,-1,-1,3,3,0.3),'Diagonal corner cut');
    assert(!dryFootprint(t,-0.1,0,0.3),'Footprint overlaps shore');
    const c = new TerrainCollisionSystem(t);
    const s = {pos:{x:5,z:0},terrainSafeX:-5,terrainSafeZ:0,unitTypeDef:{collisionRadius:0.3},isAlive:()=>true};
    c.update([s]); assert(s.pos.x < 0 && dry(t,s),'Tunnelling correction failed');
    s.pos.x = s.terrainSafeX = 1;
    c.update([s]); assert(dry(t,s),'Wet spawn recovery failed');
    log('PASS: swept strides, diagonal corners, footprint clearance, wet spawn recovery');

    const edge = CombatConfig.mapBounds.maxX;
    const coast = new TerrainMap({minX:edge-12,maxX:edge+12,minZ:-12,maxZ:12});
    for (let z=-11;z<12;z+=2) coast.fillCircle(edge-1,z,1.1,TerrainType.SHALLOW_WATER);
    coast.touch();
    const boundsSystem = new BoundsSystem();
    for (const priorX of [edge-5,edge+3]) {
      const man = {pos:{x:edge+3,z:0},terrainSafeX:priorX,terrainSafeZ:0,
        unitTypeDef:{collisionRadius:0.3},state:'moving',isAlive:()=>true};
      boundsSystem.update([man],coast);
      assert(man.pos.x<=edge && dry(coast,man),'Boundary clamp entered water');
      assert(man.terrainSafeX===man.pos.x,'Boundary left stale safe point');
    }
    const router = {pos:{x:edge+3,z:0},state:'routing',isAlive:()=>true};
    boundsSystem.update([router],coast);
    assert(router.pos.x===edge+3,'Boundary blocked routing extraction');
    log('PASS: coastal boundary clamp, outside safe-point recovery, routing exemption');
    if (new URLSearchParams(location.search).has('boundary')) {
      log('COMPLETE: focused boundary regression'); return;
    }

    let types = 0, companions = 0;
    for (const id of Object.keys(UnitTypes)) {
      const u = unit('audit-'+id,'blue',id,1,1,0,{rows:1,cols:2});
      u.placementTerrain = t;
      u.issueInstantMoveOrder(1,1,0);
      for (const man of allOf(u)) assert(dry(t,man),id+' wet deployment '+man.id);
      companions += u.companions.length; types++;
    }
    log(`PASS: deployment of ${types} unit types, including ${companions} companions`);

    const moving = ['swordsman','horsemen','goblinHoundHandler','goblinChargob','orcBeastRider',
      ...Object.keys(UnitTypes).filter(id=>UnitTypes[id].horseHerd)].filter(id=>UnitTypes[id]);
    for (const id of moving) {
      const u = unit('live-'+id,'blue',id,-12,0,Math.PI/2,{rows:2,cols:3});
      TerrainPlacement.settleUnits([u],t);
      const sim = new BattleSimulation([u]); sim.setTerrain(t);
      u.issueMoveOrder(14,0,Math.PI/2);
      for (let tick=0;tick<150;tick++) {
        sim.tick();
        for (const man of allOf(u)) assert(dry(t,man),`${id} wet on tick ${tick}`);
      }
      await pause();
    }
    log('PASS: live movement into an impassable water strip: '+moving.join(', '));

    const packSim = new BattleSimulation(houndsAcrossWater.build());
    const ctx = {sim:packSim,tick:0,log:message=>{ assert(!message.includes('FAILED'),message); log(message); }};
    houndsAcrossWater.onTick(ctx);
    for (let tick=0;tick<600;tick++) {
      packSim.tick(); ctx.tick=tick+1;
      for (const man of packSim.getAllSoldiers()) if (man.isAlive())
        assert(dry(packSim.terrain,man),'Hound detour entered water');
      if (tick%60===0) await pause();
    }
    houndsAcrossWater.onEnd(ctx);
    log('PASS: existing 600-tick hound detour scenario');

    const bounds = {minX:-300,maxX:300,minZ:-300,maxZ:300};
    let maps = 0, boats = 0;
    for (const biome of [...BiomeList.map(b=>b.id),'auto']) {
      for (const seed of [1,17,93]) {
        const terrain = TerrainGenerator.generate({seed,biome,bounds,region:bounds});
        assert(terrain.height.data.every(Number.isFinite),`${biome}/${seed}: invalid height`);
        for (let i=0;i<terrain.types.length;i++) {
          const type=terrain.types[i];
          if (type !== TerrainType.SHALLOW_WATER && type !== TerrainType.DEEP_WATER) continue;
          assert(terrain.isBlocked(terrain.cellCenterX(i%terrain.cols),terrain.cellCenterZ(Math.floor(i/terrain.cols))),`${biome}: walkable water`);
        }
        for (const boat of terrain.boats || []) {
          assert(terrain.isBlocked(boat.x,boat.z),`${biome}: beached boat`); boats++;
        }
        maps++; await pause();
      }
      log('PASS: '+biome+' (3 seeds)');
    }
    log(`PASS: ${maps} generated maps; ${boats} valid boat berths. COMPLETE`);
  } catch (e) { log('FAIL: '+e.stack); }
  finally { button.disabled = false; }
}
button.addEventListener('click',run);

const renderer = new THREE.WebGLRenderer({canvas:document.querySelector('#boat'),antialias:true});
renderer.setSize(900,500,false);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x9bb7c8);
scene.add(new THREE.HemisphereLight(0xffffff,0x52402a,2));
const sun = new THREE.DirectionalLight(0xffedcd,2); sun.position.set(8,16,5); scene.add(sun);
const built = buildHarborBoat(); scene.add(new THREE.Mesh(built.geometry,built.material));
const sea = new THREE.Mesh(new THREE.PlaneGeometry(200,200),new THREE.MeshLambertMaterial({color:0x527f89}));
sea.rotation.x=-Math.PI/2; sea.position.y=-0.02; scene.add(sea);
const camera = new THREE.PerspectiveCamera(42,1.8,0.1,300); camera.position.set(10,8,12); camera.lookAt(0,1.8,0);
const render=()=>renderer.render(scene,camera);
watchContextLoss(renderer.domElement,{onRestored:render}); render();
run();

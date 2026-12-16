import * as THREE from 'three';
import { MergedMesh } from '../camp/CampGeometry.js';

// Small clinker-built coastal boat, bow along +X, waterline at Y=0.
// One merged vertex-coloured geometry, shared by every harbor instance.
export function buildHarborBoat() {
  const m = new MergedMesh();
  const stations = [-4, -3.4, -2.4, -1, 0.7, 2.2, 3.3, 4];
  const widths = [0.06, 0.65, 1.12, 1.35, 1.32, 1.02, 0.5, 0.03];
  const rim = i => 0.82 + Math.pow(Math.abs(stations[i]) / 4, 3) * 0.5;
  const quad = (a, b, c, d, color) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3));
    m.add(g, { color }); g.dispose();
  };
  for (const side of [-1, 1]) {
    for (let i = 0; i < stations.length - 1; i++) {
      // Five strakes make a curved hull, with dark seams and a solid rim.
      for (let band = 0; band < 5; band++) {
        const point = (j, f) => [stations[j], -0.5 + (rim(j) + 0.5) * f,
          side * widths[j] * (0.28 + 0.72 * Math.sin(f * Math.PI / 2))];
        const a = point(i, band / 5), b = point(i + 1, band / 5);
        const c = point(i + 1, (band + 1) / 5), d = point(i, (band + 1) / 5);
        quad(a, b, c, d, [0x503326, 0x68452e, 0x765237, 0x89613e, 0x795237][band]);
        m.strut(d, c, 0.022, 0x38291e);
      }
      m.strut([stations[i], rim(i), side * widths[i]],
        [stations[i + 1], rim(i + 1), side * widths[i + 1]], 0.075, 0xae8250);
    }
  }
  // Raised floor keeps transparent water out of the visible interior.
  for (let i = 1; i < stations.length - 2; i++) {
    quad([stations[i], 0.16, -widths[i] * 0.85], [stations[i + 1], 0.16, -widths[i + 1] * 0.85],
      [stations[i + 1], 0.16, widths[i + 1] * 0.85], [stations[i], 0.16, widths[i] * 0.85], 0x977044);
  }
  for (const x of [-2.2, -0.5, 1.5]) m.box({ x, y: 0.55, w: 0.38, h: 0.13, d: 2.12, color: 0xb18a56 });
  m.cyl({ x: 0.5, y: 0.17, h: 5.4, r: 0.09, r2: 0.055, color: 0x64462f });
  m.strut([-2, 4.65, 0], [2.4, 4.85, 0], 0.065, 0x65472f);
  // Furled canvas belongs on a moored boat; no full sail cutting the pier.
  m.strut([-1.9, 4.55, 0], [2.3, 4.75, 0], 0.18, 0xd5c8a4, 8);
  for (const x of [-1.5, -0.7, 0.2, 1.1, 1.9])
    m.strut([x, 4.36 + (x + 2) * 0.045, 0], [x, 4.8 + (x + 2) * 0.045, 0], 0.022, 0x57442d);
  for (const side of [-1, 1])
    m.strut([0.5, 5.35, 0], [-1.5, 0.9, side * 1.28], 0.018, 0x99845c);
  m.strut([-3.6, 0.7, 0], [-4.3, 0.7, 0], 0.055, 0x62422c);
  m.box({ x: -3.95, y: -0.3, w: 0.36, h: 1.2, d: 0.1, color: 0x61432e });
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const mesh = m.build(material);
  return { geometry: mesh.geometry, material };
}

export function addHarborBoats(view) {
  const boats = view.terrain.boats || [];
  if (!boats.length) return;
  const { geometry, material } = buildHarborBoat();
  view._disposables.push(geometry, material);
  const mesh = view._registerMesh(new THREE.InstancedMesh(geometry, material, boats.length), 'harbor-boat');
  const d = new THREE.Object3D();
  boats.forEach((b, i) => {
    d.position.set(b.x, b.y, b.z);
    d.rotation.y = -b.angle;
    d.scale.set(b.length / 4, 1, 1);
    d.updateMatrix(); mesh.setMatrixAt(i, d.matrix);
  });
  view._finish(mesh);
}

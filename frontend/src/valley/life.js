// What lives in the valley: woods, a town, a bridge, boats, clouds and rain.
import * as THREE from "three";
import { river, road, surface, place, hash, N, SEA } from "./shape.js";
import { WELL } from "./paint.js";

// Adds it all to the scene. Returns what moves: functions of the time.
export function addLife({ scene, shade, uniforms, now, height, M, firs, oaks, homes }) {
  // ---- trees and houses; a second town waits for the land-use scene ----
  const grow = { head: "attribute float aLate, aTree;\n",
    vertex: "float size = aTree > .5 ? 1. - aLate * utown : mix(1., utown, aLate); transformed *= size;" };
  const m = new THREE.Matrix4(), c = new THREE.Color(), turn = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3(), S = new THREE.Vector3();
  function scatter(geometry, items) {
    const mesh = new THREE.InstancedMesh(geometry, shade(new THREE.MeshLambertMaterial(), grow), items.length);
    items.forEach((t, n) => {
      mesh.setMatrixAt(n, m.compose(P.set(t.x, t.y, t.z), turn.setFromAxisAngle(UP, t.r ?? 0), S.set(t.w, t.t, t.l ?? t.w)));
      mesh.setColorAt(n, c.set(t.c).multiplyScalar(t.k ?? 1));
    });
    for (const [name, key] of [["aLate", "late"], ["aTree", "tree"]]) geometry.setAttribute(name, new THREE.InstancedBufferAttribute(Float32Array.from(items, (t) => t[key] ?? 0), 1));
    mesh.customDepthMaterial = shade(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), grow);
    mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
    scene.add(mesh);
  }
  // a ridged roof: a triangle drawn along the house
  const gable = new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-.60, 0), new THREE.Vector2(.60, 0), new THREE.Vector2(0, .52)]), { depth: 1.16, bevelEnabled: false }).translate(0, 0, -.58);
  scatter(new THREE.ConeGeometry(1, 1, 8).translate(0, .5, 0), firs);
  scatter(new THREE.IcosahedronGeometry(1, 1).translate(0, .75, 0), oaks);
  scatter(new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0), homes);
  scatter(gable.clone(), homes.map((t) => ({ ...t, y: t.y + t.t, t: .9, c: t.roof })));

  const movers = [];
  const part = (geometry, color, x = 0, y = 0, z = 0) => {
    const b = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide }));
    b.position.set(x, y, z); b.castShadow = b.receiveShadow = true;
    return b;
  };
  const block = (w, h, d, color, x, y, z) => part(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), color, x, y, z);
  const group = (...kids) => { const g = new THREE.Group(); g.add(...kids); scene.add(g); return g; };
  const light = (thing) => { thing.traverse((o) => { o.castShadow = false; }); return thing; };      // it moves: no shadow

  // the church, the bridge, and the well that goes down to the groundwater
  const church = group(block(.9, 2.5, .9, 0xfffaf0), part(new THREE.ConeGeometry(.74, 1.7, 4).rotateY(Math.PI / 4).translate(0, .85, 0), 0x52708f, 0, 2.5, 0),
    block(1.1, 1.3, 2, 0xfffaf0, 0, 0, 1.3), part(gable.clone().scale(1.1, 1.2, 1.8), 0xb95c40, 0, 1.3, 1.3));
  church.position.copy(place(.655, river(.655) + .118)); church.rotation.y = Math.PI / 4;
  const bridge = group(block(6.6, .2, .95, 0xf4ecdc), block(6.6, .18, .1, 0xffffff, 0, .2, .46), block(6.6, .18, .1, 0xffffff, 0, .2, -.46),
    ...[-1.5, 0, 1.5].map((x) => block(.28, 1.9, .8, 0xe2d8c4, x, -1.9, 0)));
  bridge.position.copy(place(.668, river(.668))).setY(surface(.668) + .72); bridge.rotation.y = Math.PI / 4;
  const top = height(M, Math.round((WELL / N + .5) * M));
  group(part(new THREE.CylinderGeometry(.2, .2, top - 1.9, 16).translate(0, (top - 1.9) / 2, 0), 0xffffff, N / 2 + .06, 2.3, WELL),
    block(1.5, 1.2, 1.7, 0xfffaf0, N / 2 - 1.1, top - .1, WELL), part(gable.clone().scale(1.5, 1.4, 1.75), 0xc8694a, N / 2 - 1.1, top + 1.1, WELL));

  const ahead = new THREE.Vector3();
  for (let n = 0; n < 7; n++) {
    const car = light(group(block(.34, .3, .62, [0xd8593a, 0xffffff, 0x17508f, 0xe8a33d][n % 4])));
    movers.push((time) => {
      const d = .30 + .48 * ((n / 7 + time * .012) % 1);
      car.position.copy(place(d, river(d) + road(d), .03)); car.lookAt(ahead.copy(place(d + .004, river(d + .004) + road(d + .004), .03)));
    });
  }

  // wind turbines on the hills
  const blade = new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(-.09, 0), new THREE.Vector2(.20, .5), new THREE.Vector2(.03, 3.5), new THREE.Vector2(-.05, 3.5)]));
  for (const [d, side] of [[.585, .44], [.625, .52], [.545, .53]]) {
    const blades = new THREE.Group();
    for (let n = 0; n < 3; n++) { const b = part(blade, 0xffffff); b.rotation.z = n * Math.PI * 2 / 3; blades.add(b); }
    blades.position.set(0, 6.4, .47);
    const mill = group(part(new THREE.CylinderGeometry(.11, .24, 6.4, 12).translate(0, 3.2, 0), 0xffffff), block(.34, .34, .9, 0xffffff, 0, 6.25, 0), light(blades));
    mill.position.copy(place(d, side)); mill.rotation.y = Math.PI / 4 + .25;
    movers.push((time) => { blades.rotation.z = time * .8 + d * 40; });
  }

  // sailing boats
  const sail = (...points) => new THREE.ShapeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))));
  const main = sail([.06, .3], [.06, 2.5], [-.95, .42]), jib = sail([.16, .3], [.16, 2.1], [.85, .3]);
  const hull = new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(1, .3, .34);
  for (let n = 0; n < 3; n++) {
    const boat = light(group(part(hull, 0x17508f, 0, .26, 0), part(main, n === 1 ? 0xf0b04c : 0xffffff), part(jib, 0xffffff)));
    movers.push((time) => {
      const a = time * .05 + n * 2.1;
      boat.position.set(N / 2 - 4.6 - n * 2.3 + Math.cos(a), SEA + .03 * Math.sin(time * 1.4 + n), N / 2 - 3.4 - (2 - n) * 2.1 + Math.sin(a));
      boat.rotation.set(.04 * Math.sin(time + n), -Math.PI / 4 + .5 * Math.sin(a), 0);
    });
  }

  // soft clouds, darker when it rains
  const white = new THREE.Color(0xffffff), storm = new THREE.Color(0x8598ad), fluff = new THREE.MeshLambertMaterial({ emissive: 0xb9cbdb, emissiveIntensity: .55 });
  const ball = new THREE.SphereGeometry(1, 24, 16), puffs = [[0, 0, 0, 2.3], [-2.4, -.35, .3, 1.6], [2.5, -.3, -.2, 1.75], [-1, .7, -.5, 1.6], [1.2, .85, .2, 1.7], [4.3, -.7, .1, 1.05], [-4, -.75, 0, 1]];
  [[-31, 25, 4], [-18, 31, -14], [6, 35, -35], [24, 29, -38], [37, 25, -14], [-4, 37, -20]].forEach(([x, y, z], n) => {
    const cloud = group(...puffs.slice(0, 5 + n % 3).map(([a, b, e, r]) => {
      const puff = new THREE.Mesh(ball, fluff);
      puff.position.set(a, b, e); puff.scale.set(r * 1.15, r * .74, r);
      return puff;
    }));
    cloud.rotation.y = Math.PI / 4;
    movers.push((time) => { const go = Math.sin(time * .05 + n * 1.9) * 3.2; cloud.position.set(x + go, y, z - go); cloud.scale.setScalar((.62 + .12 * (n % 3)) * (1 + .55 * now.rain)); });
  });
  movers.push(() => { fluff.color.copy(white).lerp(storm, now.rain); fluff.emissiveIntensity = .55 - .32 * now.rain; });

  // rain
  const drops = 1100, from = new Float32Array(drops * 6), shape = new THREE.BufferGeometry();
  shape.setAttribute("position", new THREE.BufferAttribute(from, 3));
  const rain = new THREE.LineSegments(shape, new THREE.LineBasicMaterial({ color: 0xe6f3ff, transparent: true, opacity: 0 }));
  rain.frustumCulled = false;
  scene.add(rain);
  movers.push(() => {
    rain.material.opacity = now.rain * .5; rain.visible = now.rain > .02;
    if (!rain.visible) return;
    for (let n = 0; n < drops; n++) {
      const y = 34 - ((hash(n, 3) + uniforms.uTime.value * .8) % 1) * 32, x = (hash(n, 1) - .5) * N, z = (hash(n, 2) - .5) * N;
      from.set([x, y, z, x - .12, y + 1.3, z + .12], n * 6);
    }
    shape.attributes.position.needsUpdate = true;
  });
  return movers;
}

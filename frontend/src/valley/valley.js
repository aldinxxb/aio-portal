// A valley from the snow to the sea, made like a fine relief model and cut open on its two front
// sides. It has a few dials (river level, rain, water table, pollution, snow line, town) that the
// interface turns: the landscape shows each water problem instead of describing it.
import * as THREE from "three";
import { bed, surface, at, clamp, N, SEA } from "./shape.js";
import { bake, join } from "./bake.js";
import { kept, keep, posterKey } from "./keep.js";
import { declare, grain, landPaint, wallPaint, waterPaint, rgb } from "./paint.js";
import { addLife } from "./life.js";

export { at };

const M = 300;                      // mesh cells per side
const still = matchMedia("(prefers-reduced-motion:reduce)").matches;
const CALM = { level: 0, rain: 0, table: 0, dirt: 0, snow: 18, town: 0, warm: 0 };

// The numbers are worked out in workers as soon as this module loads, while the page draws:
// a band of rows each, and one for the trees and houses.
function inWorker(job) {
  return new Promise((done, fail) => {
    const worker = new Worker(new URL("./bake.worker.js", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }) => { done(data); worker.terminate(); };
    worker.onerror = (e) => { fail(e); worker.terminate(); };
    worker.postMessage(job);
  });
}
const baked = (async () => {
  const found = await kept("bake");             // worked out on an earlier visit (see keep.js)
  if (found?.H?.length === (M + 1) * (M + 1)) return found;
  const made = await work();
  keep("bake", made);
  return made;
})();

async function work() {
  try {
    const parts = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1)), V = M + 1;
    const cuts = Array.from({ length: parts + 1 }, (_, k) => Math.round(k * V / parts));
    const [rest, ...bands] = await Promise.all([inWorker({}), ...cuts.slice(1).map((to, k) => inWorker({ M, from: cuts[k], to }))]);
    return join(M, bands, rest);
  } catch {
    return bake(M);                                   // no workers here: worked out on the page
  }
}

export async function start(canvas, onFrame) {
  const { H, D, OFF, AO, GRAIN, firs, oaks, homes } = await baked;
  performance.mark("valley-baked");
  const dials = { ...CALM }, now = { ...CALM };
  const uniforms = { uTime: { value: 0 } };
  for (const key of Object.keys(dials)) uniforms["u" + key] = { value: dials[key] };
  let shades = 0;
  function shade(material, { head = "", vertex = "", fragHead = "", colour = "" }) {
    const own = `valley${shades++}`;                 // each material keeps its own program
    material.customProgramCacheKey = () => own;
    material.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uniforms);
      sh.vertexShader = declare + head + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n" + vertex);
      sh.fragmentShader = declare + (colour ? grain : "") + fragHead + sh.fragmentShader.replace("#include <color_fragment>", "#include <color_fragment>\n" + colour);
    };
    return material;
  }

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;            // the land does not move: its shadows are drawn once
  renderer.shadowMap.needsUpdate = true;
  const scene = new THREE.Scene(); if (import.meta.env.DEV) window.__v = { scene, renderer };
  const camera = new THREE.PerspectiveCamera(17, 1, 60, 700);

  scene.add(new THREE.HemisphereLight(0xd3e7ff, 0xb8a888, 1.8));
  const sun = new THREE.DirectionalLight(0xffedd0, 2.75);
  sun.position.set(-58, 62, 26);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 52, bottom: -52, near: 1, far: 190 });
  sun.shadow.bias = -.0004; sun.shadow.normalBias = .42;
  scene.add(sun);

  // ---- the ground ----
  const V = M + 1;
  const height = (i, j) => H[clamp(j, 0, M) * V + clamp(i, 0, M)];
  const attr = (g, name, values, size = 1) => g.setAttribute(name, new THREE.BufferAttribute(Float32Array.from(values), size));
  function sheet(heights, keep) {
    const g = new THREE.BufferGeometry(), pos = new Float32Array(V * V * 3), index = new Uint32Array(M * M * 6);
    for (let n = 0; n < V * V; n++) { pos[n * 3] = ((n % V) / M - .5) * N; pos[n * 3 + 1] = heights(n); pos[n * 3 + 2] = (Math.floor(n / V) / M - .5) * N; }
    let k = 0;
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
      const a = j * V + i, b = a + 1, e = a + V, f = e + 1;
      if (keep && !(keep(a) || keep(b) || keep(e) || keep(f))) continue;
      if ((i + j) % 2) index.set([a, e, b, b, e, f], k); else index.set([a, e, f, a, f, b], k);
      k += 6;
    }
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setIndex(new THREE.BufferAttribute(index.subarray(0, k), 1));
    g.setAttribute("aD", new THREE.BufferAttribute(D, 1));
    g.setAttribute("aOff", new THREE.BufferAttribute(OFF, 1));
    return g;
  }
  const landShape = sheet((n) => H[n]);
  landShape.computeVertexNormals();
  landShape.setAttribute("aAo", new THREE.BufferAttribute(AO, 1));
  landShape.setAttribute("aGrain", new THREE.BufferAttribute(GRAIN, 3));
  const land = new THREE.Mesh(landShape, shade(new THREE.MeshLambertMaterial(), landPaint));
  land.castShadow = land.receiveShadow = true;
  scene.add(land);

  // ---- the two open sides: soil, sand, groundwater, rock ----
  const rim = [];                                    // along the left front edge, then the right one
  for (let i = 0; i <= M; i++) rim.push([i, M, 0]);
  for (let j = M; j >= 0; j--) rim.push([M, j, 1]);
  function wall(low, high, keep) {
    const pos = [], normal = [], top = [], table = [], along = [], index = [];
    rim.forEach(([i, j, face], k) => {
      const n = j * V + i, d = D[n], h = H[n];
      for (const y of [low(n), high(n)]) {
        pos.push((i / M - .5) * N, y, (j / M - .5) * N); normal.push(face, 0, 1 - face);
        top.push(h); table.push(bed(d) - .3 + .36 * Math.max(0, h - bed(d))); along.push(k / rim.length);
      }
      const next = rim[k + 1];
      if (next && next[2] === face && (!keep || keep(n))) { const a = k * 2; index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    });
    const g = new THREE.BufferGeometry();
    attr(g, "position", pos, 3); attr(g, "normal", normal, 3); attr(g, "aTop", top); attr(g, "aTable", table); attr(g, "aAlong", along);
    g.setIndex(index);
    return g;
  }
  scene.add(new THREE.Mesh(wall(() => -1.6, (n) => H[n]), shade(new THREE.MeshLambertMaterial(), wallPaint)));

  // ---- the water lies on the valley and is seen where it stands above the ground ----
  const waterShape = sheet((n) => surface(D[n]), (n) => D[n] > .10 && surface(D[n]) + 2 > H[n]);
  const up = new Float32Array(V * V * 3); for (let n = 1; n < up.length; n += 3) up[n] = 1;
  waterShape.setAttribute("normal", new THREE.BufferAttribute(up, 3));
  waterShape.setAttribute("aG", new THREE.BufferAttribute(H, 1));
  const water = new THREE.Mesh(waterShape, shade(new THREE.MeshLambertMaterial({ transparent: true }), waterPaint));
  scene.add(water);
  scene.add(new THREE.Mesh(wall((n) => Math.min(H[n], SEA), () => SEA, (n) => H[n] < SEA), shade(new THREE.MeshLambertMaterial(), {
    head: "varying vec3 vP;\n", vertex: "vP = position; transformed.y += step(2.94, position.y) * ulevel * .12;", fragHead: "varying vec3 vP;\n",
    colour: `diffuseColor.rgb = mix(${rgb(0x1c5a9c)}, ${rgb(0x4ba3da)}, smoothstep(.6, 3., vP.y));`,
  })));

  // ---- trees, houses and everything that moves ----
  const movers = addLife({ scene, shade, uniforms, now, height, M, firs, oaks, homes });

  // ---- the soft shadow of the whole model on the table ----
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(190, 190).rotateX(-Math.PI / 2).translate(0, -1.62, 0), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: "varying vec2 p; void main(){ p = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
    fragmentShader: `varying vec2 p; void main(){ vec2 q = abs(p - vec2(2.5, 1.)) - ${(N / 2 - 3).toFixed(1)}; float far = length(max(q, 0.)) + min(max(q.x, q.y), 0.);
      gl_FragColor = vec4(.07, .22, .40, .26 * pow(1. - smoothstep(0., 24., far), 2.2)); }`,
  })));

  // ---- camera: turns a little with the pointer, moves closer to the chosen problem ----
  const CENTRE = new THREE.Vector3(0, 8, 0);
  const aim = { zoom: 1, at: CENTRE.clone() }, eye = { zoom: 1, at: CENTRE.clone(), turn: 0 };
  let pointer = 0;
  const onPointer = (e) => { pointer = e.clientX / innerWidth - .5; };
  addEventListener("pointermove", onPointer);
  function look() {
    const w = canvas.clientWidth, h = canvas.clientHeight, wide = innerWidth > 860;
    const room = wide ? w * .64 : w;                  // the width the model may take
    const far = Math.max(60 / (room / h), wide ? 56 : 34) / Math.tan(camera.fov * Math.PI / 360) / eye.zoom;
    const a = Math.PI / 4 - .10 + eye.turn, up = .60;
    camera.aspect = w / h;
    camera.position.set(Math.sin(a) * Math.cos(up), Math.sin(up), Math.cos(a) * Math.cos(up)).multiplyScalar(far).add(eye.at);
    camera.near = far - 90; camera.far = far + 160;
    camera.lookAt(eye.at);
    if (wide) camera.setViewOffset(w, h, -w * .175, -h * .035, w, h); else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
  function resize() { renderer.setSize(canvas.clientWidth, canvas.clientHeight, false); look(); }
  const watch = new ResizeObserver(resize);
  watch.observe(canvas);

  const p = new THREE.Vector3();
  const project = (v) => {
    p.copy(v).project(camera);
    return [(p.x + 1) / 2 * canvas.clientWidth, (1 - p.y) / 2 * canvas.clientHeight];
  };
  let last = performance.now(), running = 0, life = 4;
  function frame(t) {
    running = requestAnimationFrame(frame);
    const calm = Object.keys(dials).every((key) => Math.abs(dials[key] - now[key]) < .004) && Math.abs(aim.zoom - eye.zoom) < .001;
    if (calm && t - last < 30) return;               // nothing is changing: the water can do with half the frames
    const dt = Math.min(.05, (t - last) / 1000); last = t;
    const ease = still ? 1 : 1 - Math.exp(-dt * 2.4);
    if (Math.abs(dials.town - now.town) > .004) renderer.shadowMap.needsUpdate = true;
    for (const key of Object.keys(dials)) { now[key] += (dials[key] - now[key]) * ease; uniforms["u" + key].value = now[key]; }
    if (!still) { uniforms.uTime.value += dt; life += dt; }
    movers.forEach((move) => move(life));
    eye.zoom += (aim.zoom - eye.zoom) * ease; eye.at.lerp(aim.at, ease);
    eye.turn += ((still ? 0 : -pointer * .16) - eye.turn) * ease;
    sun.color.setRGB(1, .86 - .10 * now.warm, .66 - .24 * now.warm); sun.intensity = 2.75 - 1.1 * now.rain;
    look();
    renderer.render(scene, camera);
    onFrame(project);
  }
  resize();
  // the shaders are compiled without holding the page, then the first frame is drawn
  performance.mark("valley-built");
  await renderer.compileAsync(scene, camera).catch(() => {});
  performance.mark("valley-compiled");
  renderer.render(scene, camera);
  // the first frame, calm and centred, kept as a picture for the next visit in a window this size
  const size = [canvas.clientWidth, canvas.clientHeight];
  canvas.toBlob((blob) => { if (blob) keep(posterKey(...size), blob); }, "image/webp", .85);
  onFrame(project);
  performance.mark("valley-ready");
  running = requestAnimationFrame(frame);
  return {
    set: (wanted) => { Object.assign(dials, CALM, wanted); },
    focus: (spot, zoom) => { aim.zoom = zoom; aim.at.copy(CENTRE); if (spot) aim.at.copy(at(spot)).multiplyScalar(.1).setY(CENTRE.y); },
    stop: () => {
      cancelAnimationFrame(running); watch.disconnect(); removeEventListener("pointermove", onPointer);
      scene.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); });
      renderer.dispose();
    },
  };
}

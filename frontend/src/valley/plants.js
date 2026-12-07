// Where the trees and the houses stand: worked out once, away from the page (see bake.js).
import { ground, plain, width, river, road, place, hash, fbm, smooth, mix, N } from "./shape.js";

export function plants() {
  const slope = (d, s) => Math.hypot(ground(d + .006, s) - ground(d - .006, s), ground(d, s + .012) - ground(d, s - .012)) / 1.36;
  const firs = [], oaks = [], homes = [], gap = .82;
  const suburb = (d, s) => Math.hypot((d - .515) / .085, (s + .47) / .17) < 1 + .35 * (fbm(d * 30, s * 14) - .5);
  for (let a = -N / 2 + .6; a < N / 2 - .5; a += gap) for (let b = -N / 2 + .6; b < N / 2 - .5; b += gap) {
    const x = a + (hash(a, b) - .5) * gap * .9, z = b + (hash(b, a + 2) - .5) * gap * .9;
    if (Math.max(x, z) > N / 2 - .5) continue;
    const u = x / N + .5, v = z / N + .5, d = (u + v) / 2, s = u - v, far = Math.abs(s - river(d)), r = hash(a * 3.1, b * 1.7), h = ground(d, s);
    if (d > .80 || h < 4 || far < width(d) * 1.9) continue;
    const wood = fbm(x * .085 + 20, z * .085 + 4), k = .86 + .3 * wood + .1 * r;
    if (far < plain(d) + .012) {                     // on the plain: a few trees along the river
      if (far < width(d) * 1.9 + .012 && r > .62 && d > .3) oaks.push({ x, y: h - .05, z, w: .40 + .16 * r, t: .5 + .2 * r, c: 0x6f9f4c, k, tree: 1 });
      continue;
    }
    const limit = 17.5 + wood * 3;                   // the trees stop below the rock and the snow
    if (h > limit || slope(d, s) > 1.25 || (wood + r * .22 < mix(.56, .45, smooth(6, 12, h)) && !(r > .955 && h < 10)) || Math.abs(s - river(d) - road(d)) < .012) continue;
    const late = suburb(d, s) ? 1 : 0, thin = 1 - .4 * smooth(limit - 4, limit, h);
    if (h > 8.5 + 4 * wood * r) firs.push({ x, y: h - .1, z, w: (.40 + .14 * r) * thin, t: (1.25 + .6 * r) * thin, c: [0x2f6f4a, 0x3a7d4d, 0x276244][Math.floor(r * 97) % 3], k, late, tree: 1 });
    else oaks.push({ x, y: h - .05, z, w: .40 + .22 * r, t: .46 + .26 * r, c: [0x5b9447, 0x6ba24c, 0x4c8745][Math.floor(r * 97) % 3], k, late, tree: 1 });
  }
  const roofs = [0xc8694a, 0xd27c58, 0xb95c40], walls = [0xfffaf0, 0xf8ead2, 0xffffff];
  function home(d, s, late, r) {
    const p = place(d, s);
    homes.push({ x: p.x, y: p.y - .15, z: p.z, w: .62 + .2 * r, l: .82 + .35 * hash(r, 2), t: .72 + .4 * hash(3, r),
                 r: Math.PI / 4 + (r > .5 ? Math.PI / 2 : 0) + (hash(r, 9) - .5) * .16, late, c: walls[Math.floor(r * 97) % 3], roof: roofs[Math.floor(r * 53) % 3] });
  }
  for (let a = 0; a < 17; a++) for (let b = 0; b < 6; b++) {
    const r = hash(a + 3, b + 7), d = .588 + a * .0125, across = .068 + b * .0245;
    if (Math.abs(across - .098) < .006 || Math.abs(d - .668) < .005 || across > plain(d) - .004) continue;
    const out = Math.hypot((d - .67) / .10, (across - .10) / .10);      // from the middle of the town
    if (r > .97 - .22 * out) continue;
    home(d + (hash(a, b) - .5) * .003, river(d) + across + (hash(b, a) - .5) * .006, out > 1.02 ? 1 : 0, r);
  }
  for (let a = 0; a < 13; a++) for (let b = 0; b < 12; b++) {
    const r = hash(a + 31, b + 17), d = .435 + a * .0132 + (hash(b, a) - .5) * .007, s = -.31 - b * .03 + .012 * Math.sin(a * .9) + (hash(a, b) - .5) * .016;
    if (r > .16 && suburb(d, s) && slope(d, s) < 1.2) home(d, s, 1, r);
  }
  return { firs, oaks, homes };
}

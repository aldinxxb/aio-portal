// The heavy part of the valley, all numbers: the height of the ground on a fine grid, how much
// light reaches each point, its slow noise, and where the trees and houses stand. It runs in
// workers, a band of rows each, so the page stays responsive and the work is shared out.
import { ground, river, fbm, clamp, N } from "./shape.js";
import { plants } from "./plants.js";

const REACH = 14;                          // how far the light test looks around a point

// rows [from, to) of the grid; heights are worked out a little beyond, for the light test
export function band(M, from, to) {
  const V = M + 1, low = Math.max(0, from - REACH), high = Math.min(V, to + REACH);
  const all = new Float32Array((high - low) * V);
  for (let j = low; j < high; j++) for (let i = 0; i < V; i++) {
    const u = i / M, v = j / M;
    all[(j - low) * V + i] = ground((u + v) / 2, u - v);
  }
  const count = (to - from) * V;
  const H = all.slice((from - low) * V, (to - low) * V), D = new Float32Array(count), OFF = new Float32Array(count);
  const AO = new Float32Array(count), GRAIN = new Float32Array(count * 3);
  const height = (i, j) => all[(clamp(j, low, high - 1) - low) * V + clamp(i, 0, M)];
  // hollows receive less light than crests
  const round = [[1, 0], [-1, 0], [0, 1], [0, -1], [.7, .7], [-.7, .7], [.7, -.7], [-.7, -.7]];
  for (let k = 0; k < count; k++) {
    const i = k % V, j = from + (k - i) / V, u = i / M, v = j / M, d = (u + v) / 2, y = H[k];
    D[k] = d; OFF[k] = u - v - river(d);
    let around = 0;
    for (const r of [3, 7, 14]) for (const [a, b] of round) around += (height(i + Math.round(a * r), j + Math.round(b * r)) - y) / r;
    AO[k] = clamp(1 - around / 24 * 1.5, .62, 1.12);
    // slow noise: broad patches, crags, and small folds lit from the sun's side
    const x = (u - .5) * N + 90, z = (v - .5) * N + 90, f = x * .55 + y * .22, g = z * .55 + y * .22;
    GRAIN[k * 3] = fbm(x * .22, z * .22);
    GRAIN[k * 3 + 1] = fbm((x - z + 200) * .55, (y * .5 + x * .2) * .55);
    GRAIN[k * 3 + 2] = fbm(f + .22, g - .10) - fbm(f - .22, g + .10);
  }
  return { from, H, D, OFF, AO, GRAIN };
}

// the whole grid put together from its bands
export function join(M, bands, rest) {
  const V = M + 1, count = V * V;
  const out = { M, H: new Float32Array(count), D: new Float32Array(count), OFF: new Float32Array(count), AO: new Float32Array(count), GRAIN: new Float32Array(count * 3), ...rest };
  for (const b of bands) for (const key of ["H", "D", "OFF", "AO"]) out[key].set(b[key], b.from * V);
  for (const b of bands) out.GRAIN.set(b.GRAIN, b.from * V * 3);
  return out;
}

export const bake = (M) => join(M, [band(M, 0, M + 1)], plants());

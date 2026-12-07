// The shape of the valley. d goes from the summit (0) to the sea (1), s across the valley.

export const N = 80;                       // length of a side
export const SEA = 2.95;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const mix = (a, b, t) => a + (b - a) * t;

export const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y), u = smooth(0, 1, x - i), v = smooth(0, 1, y - j);
  return mix(mix(hash(i, j), hash(i + 1, j), u), mix(hash(i, j + 1), hash(i + 1, j + 1), u), v);
}
export const fbm = (x, y) => noise(x, y) * .55 + noise(x * 2.1, y * 2.1) * .3 + noise(x * 4.3, y * 4.3) * .15;
const crest = (x, y) => Math.pow(1 - Math.abs(2 * noise(x, y) - 1), 2);
function ridges(x, y) {
  const a = crest(x, y), b = crest(x * 2.1 + 7, y * 2.1 + 3), c = crest(x * 4.3 + 1, y * 4.3 + 8);
  return a * .56 + b * (.12 + .2 * a) + c * (.04 + .12 * b) + crest(x * 8.7, y * 8.7) * .05 * a;
}

export const river = (d) => .16 * Math.sin(d * 8.2 + .4) * smooth(.1, .5, d);
export const bed = (d) => 2.6 + 13 * Math.pow(clamp((.86 - d) / .86), 1.6);
export const plain = (d) => .03 + .17 * smooth(.36, .64, d);
export const width = (d) => .007 + .031 * smooth(.14, .62, d) + .04 * smooth(.78, .88, d);      // half the river, wider at its mouth
export const road = (d) => -(width(Math.min(d, .78)) * 1.75 + .036 * smooth(.36, .6, d));
export const surface = (d) => Math.max(SEA, bed(d) + .35);

export function ground(d, s) {
  const off = Math.abs(s - river(d)), w = width(d), x = (d + s / 2) * 5.2, y = (d - s / 2) * 5.2;
  const away = Math.max(0, off - plain(d)), high = smooth(.62, .22, d);
  const rise = 1 - Math.exp(-away * mix(2.6, 3.6, high));
  const rough = mix(fbm(x * 1.1 + 4, y * 1.1 + 9), ridges(x * .95 + 2.3, y * .95 + 5.1) * 1.25, high);
  const amp = (3.2 + 21 * Math.pow(1 - d, 1.6)) * (1 - .35 * smooth(.3, 1, Math.abs(s)));
  const hill = bed(d) + .75 + off * 1.4 + amp * rise * (.3 + 1.05 * rough) + 7.5 * smooth(.25, .07, d) * (.45 + .7 * rough);
  const channel = bed(d) - .95 * (1 - Math.pow(Math.min(1, off / w), 2)) + .1;      // a hollow: low water leaves a thread
  const shore = Math.max(.8, 3.1 - (d - .85) * 24 + fbm(d * 18, s * 18) * .6);
  const land = mix(hill, shore, smooth(.79, .88, d + .035 * (noise(s * 7, 3) - .5)));
  return mix(land, Math.min(land, channel), smooth(.09, .14, d) * (1 - smooth(w * .95, w * 1.7, off)));
}
export const place = (d, s, up = 0) => ({ x: (d + s / 2 - .5) * N, y: ground(d, s) + up, z: (d - s / 2 - .5) * N });

// a spot named by the interface: on the ground (d, s) or on the open side of the valley (cut, y)
export const at = (spot) => ("cut" in spot ? { x: N / 2, y: spot.y, z: spot.cut } : place(spot.d, spot.s, spot.up ?? 0));

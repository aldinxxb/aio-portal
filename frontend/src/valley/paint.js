// How the valley is painted: the ground, its open sides and the water.
import { Color } from "three";
import { N } from "./shape.js";

export const WELL = -13;                   // where the well stands on the open side

// colours are written as on the web and handed to the shaders in linear light
export const rgb = (hex) => { const c = new Color(hex); return `vec3(${[c.r, c.g, c.b].map((v) => v.toFixed(4)).join(",")})`; };

export const declare = "uniform float uTime, ulevel, urain, utable, udirt, usnow, utown, uwarm;\n";
export const grain = `
  float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
  float fbm(vec2 p){ return noise(p)*.55 + noise(p*2.1)*.3 + noise(p*4.3)*.15; }
  float wide(float d){ return .007 + .031 * smoothstep(.14, .62, d) + .04 * smoothstep(.78, .88, d); }
  float line(float x, float w){ float a = fwidth(x); return 1. - smoothstep(w, w + a * 1.5, abs(x)); }          // a line at x = 0
  float rule(float x, float w){ float a = fwidth(x); return 1. - smoothstep(w, w + a * 1.5, abs(fract(x + .5) - .5)); }   // a line at every whole x
`;

export const landPaint = {
  head: "attribute float aD, aOff, aAo; attribute vec3 aGrain; varying float vD, vOff, vAo; varying vec3 vP, vUp, vGrain;\n",
  vertex: "vD = aD; vOff = aOff; vAo = aAo; vP = position; vUp = normal; vGrain = aGrain;",
  fragHead: "varying float vD, vOff, vAo; varying vec3 vP, vUp, vGrain;\n",
  colour: `
    float h = vP.y, side = abs(vOff), steep = 1. - normalize(vUp).y;
    float n = vGrain.x, crag = vGrain.y, fine = noise(vP.xz * 1.6) * .65 + noise(vP.xz * 4.8) * .35;
    vec3 earth = mix(${rgb(0xb4cc77)}, ${rgb(0x86b262)}, smoothstep(.3, .7, n));
    earth = mix(earth, ${rgb(0x5f9357)}, smoothstep(5., 9., h + n * 3.));
    earth = mix(earth, ${rgb(0x9db37c)}, smoothstep(15., 18.5, h + n * 2.));
    earth = mix(earth, mix(${rgb(0x8d8f90)}, ${rgb(0xaaa59b)}, fine), smoothstep(.20, .36, steep + (fine - .5) * .12) * smoothstep(9., 15., h));
    earth = mix(earth, mix(${rgb(0x9a9a98)}, ${rgb(0xb5b0a6)}, fine), smoothstep(18.5, 21., h + n * 2.));
    earth = mix(earth, ${rgb(0xcfa763)}, uwarm * .62 * (1. - smoothstep(13., 19., h)));
    // the fields: long strips that follow the river
    float flatland = .03 + .17 * smoothstep(.36, .64, vD), bank = side - wide(vD);
    float inField = smoothstep(0., .006, flatland + .008 + .055 * step(0., vOff) * smoothstep(.55, .62, vD) - side) * smoothstep(.016, .021, bank) * smoothstep(.36, .38, vD) * (1. - smoothstep(.798, .808, vD));
    float bend = vD * 19. + vOff * 2.2, row = floor(bend), across = vOff * (13. + 8. * hash(vec2(row, 3.))) + hash(vec2(row, 5.)) * 3.;
    float pick = hash(vec2(row * 3. + 1., floor(across) + 11.));
    vec3 crop = pick < .24 ? ${rgb(0xe6cd84)} : pick < .46 ? ${rgb(0xa6c66a)} : pick < .64 ? ${rgb(0xc8d488)} : pick < .80 ? ${rgb(0x86b25c)} : pick < .92 ? ${rgb(0xd9b36a)} : ${rgb(0xb0a3cf)};
    crop = mix(crop, ${rgb(0x6f9a55)}, max(rule(bend, .012), rule(across, .014)) * .65);
    crop = mix(crop, ${rgb(0xcf9f55)}, uwarm * .6);
    earth = mix(earth, crop, inField);
    // a road on each side of the river, and the one over the bridge
    float lane = wide(min(vD, .78)) * 1.75 + .036 * smoothstep(.36, .6, vD);
    float road = max(line(vOff + lane, .0034 + .001 * vD), line(vOff - .098, .0036) * smoothstep(.57, .58, vD)) * smoothstep(.22, .24, vD) * (1. - smoothstep(.77, .80, vD));
    road = max(road, line(vD - .668, .0021) * step(-lane, vOff) * step(vOff, .098));
    earth = mix(earth, ${rgb(0xf4ecdc)}, road);
    earth = mix(earth, ${rgb(0xd9cba4)}, (1. - smoothstep(.004, .014, bank)) * smoothstep(.1, .2, vD) * .8);
    earth = mix(earth, mix(${rgb(0xf0dcae)}, ${rgb(0xe4c88f)}, fine), smoothstep(.79, .815, vD) * (1. - smoothstep(3.7, 4.5, h + n)));
    float snow = smoothstep(-.7, .9, h + (n - .5) * 4. + (fine - .5) * 2.4 - usnow - max(0., steep - .42 - (crag - .5) * .34) * 26.);
    earth = mix(earth, ${rgb(0xf8fbff)}, snow);
    earth = mix(earth, ${rgb(0xc4dcef)}, .20 * smoothstep(.45, .05, vD) * (1. - snow));          // the air in between
    earth *= 1. + vGrain.z * smoothstep(12., 19., h) * mix(1.5, .75, snow);
    diffuseColor.rgb = earth * mix(vAo, 1., snow * .35) * (.96 + .08 * fine);`,
};

export const wallPaint = {
  head: "attribute float aTop, aTable, aAlong; varying float vTop, vTable, vAlong; varying vec3 vP;\n",
  vertex: "vTop = aTop; vTable = aTable; vAlong = aAlong; vP = position;",
  fragHead: "varying float vTop, vTable, vAlong; varying vec3 vP;\n",
  colour: `
    float y = vP.y, x = vP.x - vP.z, deep = vTop - y, wave = fbm(vec2(x * .07, y * .5)) - .5, a = fwidth(y);
    float pull = (.9 - utable * .55) * exp(-abs(vP.z - (${WELL.toFixed(1)})) / 5.5) * step(${(N / 2 - .1).toFixed(1)}, vP.x);   // the well draws the water down
    float table = min(vTable + utable - pull, vTop - .5);
    vec3 sand = mix(${rgb(0xeac98c)}, ${rgb(0xd9ae68)}, smoothstep(0., 9., deep));
    sand = mix(sand, ${rgb(0xc99853)}, .35 * rule(deep * .42 + wave * .9, .035));
    vec3 wet = mix(${rgb(0x5fb0e2)}, ${rgb(0x1d62ab)}, smoothstep(0., 8., table - y));
    // small tilted squares, as in the logo, thinning out towards the water table
    vec2 g = vec2(x + y, x - y) * .475, q = abs(fract(g) - .5);
    float big = .30 * hash(floor(g)) * smoothstep(0., 5., table - y), e = fwidth(g.x) * .8;
    wet = mix(wet, ${rgb(0xa8d8f5)}, .42 * (1. - smoothstep(big - e, big + e, max(q.x, q.y))) * step(.05, big));
    vec3 rock = mix(${rgb(0x1b4a80)}, ${rgb(0x12335c)}, smoothstep(2., -1.6, y));
    vec3 layer = mix(wet, sand, smoothstep(table - a, table + a, y) * smoothstep(2.6, 4.2, vTop));
    layer = mix(layer, ${rgb(0xe9f6ff)}, line(y - table, .07) * .9 * step(3.2, vTop));
    layer = mix(layer, rock, 1. - smoothstep(1.1 + wave * 2.2 - a, 1.1 + wave * 2.2 + a, y));
    layer = mix(layer, ${rgb(0x8a6138)}, (1. - smoothstep(.42 - a, .42 + a, deep)) * step(3.2, vTop));
    vec3 band = vAlong < .5 ? mix(${rgb(0x2f86cf)}, ${rgb(0xe8a33d)}, smoothstep(.1, .5, vAlong)) : mix(${rgb(0xe8a33d)}, ${rgb(0x3d9a3c)}, smoothstep(.5, .9, vAlong));
    diffuseColor.rgb = mix(band, layer, smoothstep(-.98 - a, -.98 + a, y));`,
};

export const waterPaint = {
  head: "attribute float aG, aD, aOff; varying float vDeep, vD, vOff; varying vec3 vP;\n",
  vertex: `transformed.y += ulevel * mix(1., .12, smoothstep(.76, .90, aD)) * smoothstep(.14, .42, aD);
    vDeep = transformed.y - aG; vD = aD; vOff = aOff; vP = transformed;`,
  fragHead: "varying float vDeep, vD, vOff; varying vec3 vP;\n",
  colour: `
    if (vDeep < 0.) discard;
    float sea = smoothstep(.80, .88, vD);
    vec3 blue = mix(${rgb(0x7fcbe6)}, ${rgb(0x2b86c9)}, smoothstep(.05, .85, vDeep));
    blue = mix(blue, ${rgb(0x1f6db4)}, smoothstep(.8, 2.4, vDeep));
    float run = mix(noise(vec2(vOff * 130., vD * 46. - uTime * .9)), noise(vP.xz * vec2(.5, .9) + uTime * .25), sea);
    blue += (smoothstep(.62, .9, run) * .10 - smoothstep(.45, .1, run) * .025) * (1. - sea * .45);
    float swell = vDeep - .10 - .07 * sin(uTime * .8 + noise(vP.xz * .3) * 6.);
    blue = mix(blue, ${rgb(0xf4fbff)}, max(line(swell, .035) * sea, (1. - smoothstep(0., .05, vDeep)) * .5));
    float front = smoothstep(.60, .66, vD + vOff * .15) * (1. - smoothstep(.60 + udirt * .30, .74 + udirt * .30, vD + .03 * noise(vP.xz * .4))) * step(.01, udirt);
    diffuseColor.rgb = mix(blue, ${rgb(0x9a6a2c)}, front * .82);
    diffuseColor.a = smoothstep(0., .05, vDeep) * mix(.82, .95, smoothstep(.1, .9, vDeep));`,
};

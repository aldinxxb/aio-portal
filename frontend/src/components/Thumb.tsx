import type { ReactNode } from "react";

// A small drawing of what an expected output looks like, so the user sees what they will get.
// One size for all (240 × 96): maps show the river in its land, series run from left to right.
const W = 240, H = 96, BASE = 82;
const path = (f: (t: number) => number) =>
  Array.from({ length: 81 }, (_, i) => `${i ? "L" : "M"}${(16 + i / 80 * 208).toFixed(1)} ${f(i / 80).toFixed(1)}`).join("");
const wave = (at: number, rise: number) => (t: number) => { const x = Math.max(0, t - at) / rise; return Math.pow(x, 2.4) * Math.exp(2.4 * (1 - x)); };
const flood = wave(.12, .24);
const NAVY = "#17508f", BLUE = "#4b9ad8", SAND = "#e8a33d", GREEN = "#5aa04c", BROWN = "#a9743a";

const RIVER = "M-10 34C34 22 62 40 98 49S160 66 192 54 226 44 254 46";
const Land = ({ children, fill = "#dfe9c4" }: { children: ReactNode; fill?: string }) => (
  <>
    <path d="M0 0H240V96H0Z" fill={fill} />
    <path d="M-4 70L60 84 84 100M60 84L118 76 134 100M118 76L240 84M30 -4L44 18 110 22 124 -4M110 22L176 28 240 14M176 28L168 -4" fill="none" stroke="#fff" strokeWidth="1.5" opacity=".7" />
    {children}
  </>
);
const Town = () => <g fill="#8c5a44">{[[128, 60], [137, 64], [146, 62], [133, 71], [143, 72], [153, 69], [120, 33], [130, 31]].map(([x, y]) => <rect key={`${x}${y}`} x={x} y={y} width="6" height="5" rx="1" />)}</g>;
// water spread unevenly along the river
const SPREAD = "M-10 22C30 8 52 26 84 32S128 24 160 38 214 22 254 30V62C220 60 214 78 178 76S120 88 88 68 30 58 -10 50Z";
const INNER = "M-10 28C30 16 58 32 90 40S140 38 164 48 216 34 254 38V54C222 52 212 66 184 65S124 72 92 58 32 48 -10 42Z";
const River = ({ w, c }: { w: number; c: string }) => <path d={RIVER} fill="none" stroke={c} strokeWidth={w} strokeLinecap="round" />;
const Series = ({ f, c = BLUE, line = NAVY, children }: { f: (t: number) => number; c?: string; line?: string; children?: ReactNode }) => (
  <>
    <path d="M16 22H224M16 42H224M16 62H224" stroke="#d6e4f0" strokeWidth="1" />
    <path d={`${path(f)}L224 ${BASE}L16 ${BASE}Z`} fill={c} opacity=".32" />
    <path d={path(f)} fill="none" stroke={line} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
    <path d={`M16 ${BASE}H224`} stroke="#8ea6be" strokeWidth="1.5" />
    {children}
  </>
);
const contours = (c: string) => [0, 1, 2, 3, 4].map((i) => <ellipse key={i} cx="150" cy="40" rx={26 + i * 30} ry={11 + i * 15} transform="rotate(-12 150 40)" fill="none" stroke={c} strokeWidth="1.8" opacity={1 - i * .13} />);
const blots = (colours: string[]) => [[40, 22, 46], [112, 70, 52], [190, 24, 48], [228, 78, 40], [78, 40, 26], [160, 46, 24]]
  .map(([x, y, r], i) => <ellipse key={i} cx={x} cy={y} rx={r} ry={r * .56} fill={colours[i % colours.length]} opacity=".75" />);

const DRAWINGS: Record<string, ReactNode> = {
  FloodExtentMap: <Land><path d={SPREAD} fill="#a9d6f2" /><path d={INNER} fill="#6bb0e0" /><River w={6} c={NAVY} /><Town /></Land>,
  FloodHazardMap: <Land><path d={SPREAD} fill="#f7dd9a" /><path d={INNER} fill="#ee9f58" /><River w={13} c="#cf5338" /><River w={5} c={NAVY} /><Town /></Land>,
  SoilMoistureMap: <Land fill="#e9d3a4">{blots(["#8cc0de", "#c9d7a0", "#5b9ccb"])}</Land>,
  RechargeMap: <Land fill="#e3eccb">{blots(["#a6d3ee", "#6fb3df", "#cfe6f3"])}<River w={5} c={NAVY} /></Land>,
  PiezometricMap: <Land fill="#e4f1fa">{contours(BLUE)}<River w={5} c={NAVY} /></Land>,
  BedEvolutionMap: <Land><River w={22} c="#e9d3a4" /><path d={RIVER} fill="none" stroke="#d3573b" strokeWidth="12" strokeDasharray="46 60" /><path d={RIVER} fill="none" stroke={BLUE} strokeWidth="12" strokeDasharray="46 60" strokeDashoffset="-53" /></Land>,
  Hydrograph: <Series f={(t) => 76 - 46 * flood(t)}>{[10, 19, 26, 15, 7].map((h, i) => <rect key={i} x={24 + i * 10} y="8" width="7" height={h} fill={BLUE} />)}</Series>,
  PeakFlow: <Series f={(t) => 76 - 54 * flood(t)}><path d="M92 22H224" stroke={SAND} strokeWidth="2" strokeDasharray="5 4" /><circle cx="91" cy="22" r="5.5" fill={SAND} stroke="#fff" strokeWidth="2" /></Series>,
  WaterLevelSeries: <Series f={(t) => 64 - 36 * flood(t * .9) - 3 * Math.sin(t * 22)}><path d="M16 44H224" stroke="#d3573b" strokeWidth="1.8" strokeDasharray="5 4" /></Series>,
  SedimentLoad: <Series f={(t) => 78 - 40 * flood(t) - 24 * wave(.5, .16)(t)} c={BROWN} line={BROWN}>{[[52, 72], [70, 64], [88, 70], [106, 60], [122, 73], [146, 66], [164, 58], [180, 72], [84, 52]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="2.2" fill={BROWN} />)}</Series>,
  LowFlowIndicator: <Series f={(t) => 48 + 22 * Math.sin(t * 6.3 - .6) + 2 * Math.sin(t * 40)}><path d="M16 56H224" stroke={SAND} strokeWidth="2" strokeDasharray="5 4" /></Series>,
  EvapotranspirationSeries: <Series f={(t) => 74 - 46 * Math.pow(Math.sin(t * Math.PI), 2) - 2.5 * Math.sin(t * 45)} c={GREEN} line="#3c7d36" />,
  GroundwaterLevelSeries: <Series f={(t) => 46 - 13 * Math.sin(t * 9 + .6) + 10 * t} />,
  PollutantConcentrationSeries: <Series f={(t) => 76 - 12 * flood(t) - 50 * wave(.34, .09)(t) - 22 * wave(.64, .07)(t)} c="#a08bc8" line="#6f57a3" />,
  PollutantLoadEstimate: <>{[[0, "#a08bc8", 150], [1, SAND, 96], [2, GREEN, 62]].map(([i, c, w]) => <rect key={i} x="24" y={18 + +i * 22} width={w} height="14" rx="3" fill={String(c)} />)}<path d="M24 10V86" stroke="#8ea6be" strokeWidth="1.5" /></>,
  WaterBalance: <g fill="none"><path d="M14 30C90 30 110 20 226 20" stroke={GREEN} strokeWidth="20" opacity=".85" /><path d="M14 47C90 47 120 50 226 50" stroke={BLUE} strokeWidth="14" /><path d="M14 59C90 59 110 76 226 76" stroke={NAVY} strokeWidth="10" /></g>,
};

export default function Thumb({ output }: { output: string }) {
  return (
    <svg className="thumb" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width={W} height={H} fill="#f1f7fc" />
      {DRAWINGS[output] ?? (/Map/.test(output) ? DRAWINGS.RechargeMap : DRAWINGS.Hydrograph)}
    </svg>
  );
}

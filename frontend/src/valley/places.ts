// Where each water problem and each job of a model is found in the valley.
export type Spot = { d: number; s: number; up?: number } | { cut: number; y: number };   // on the ground, or on the open side
export type Dials = { level: number; rain: number; table: number; dirt: number; snow: number; town: number; warm: number };

const river = (d: number) => .16 * Math.sin(d * 8.2 + .4) * Math.min(1, Math.max(0, (d - .1) / .4));
const on = (d: number, up = .9): Spot => ({ d, s: river(d), up });

export type Problem = { id: string; name: string; line: string; spot: Spot; see: Partial<Dials> };
export const PROBLEMS: Problem[] = [
  { id: "ClimateChange", name: "Climate", line: "Less snow, warmer summers", spot: { d: .13, s: .03, up: .4 }, see: { snow: 25, warm: .55, level: -.3 } },
  { id: "Drought", name: "Drought", line: "The river runs low", spot: on(.40), see: { level: -.78, table: -1.5, warm: 1, snow: 27 } },
  { id: "LandUseChange", name: "Land use", line: "A town replaces the forest", spot: { d: .50, s: -.52, up: 1.6 }, see: { town: 1 } },
  { id: "Flood", name: "Floods", line: "The river leaves its bed", spot: on(.60), see: { level: 1.35, rain: 1 } },
  { id: "WaterQuality", name: "Pollution", line: "Something gets into the water", spot: { d: .89, s: .05, up: 1.6 }, see: { dirt: 1, level: .25 } },
  { id: "WaterAvailabilty", name: "Water supply", line: "Wells take more than the rain brings back", spot: { cut: -13, y: 6.5 }, see: { table: -3.2 } },
];

// where each job of a model happens
export const WHERE: Record<string, Spot> = {
  Role_PET: { d: .44, s: .46, up: 3 }, Role_Interception: { d: .46, s: .40, up: 3 }, Role_Snow: { d: .14, s: .04, up: .4 },
  Role_ActualET: { d: .56, s: .34, up: 2.6 }, Role_SoilWaterBudget: { cut: -24, y: 9 }, Role_ExcessRainfall: { d: .36, s: -.30, up: 1.4 },
  Role_RunoffTransform: { d: .47, s: -.20, up: 1.2 }, Role_Baseflow: { cut: -4, y: 4 }, Role_GroundwaterFlow: { cut: -8, y: 3.6 },
  Role_ChannelRouting: on(.54), Role_Hydraulics: { d: .68, s: .05, up: 2.6 }, Role_SedimentTransport: on(.76), Role_Morphology: on(.82),
  Role_PollutantLoading: { d: .66, s: .10, up: 3 }, Role_SoluteTransport: on(.80), Role_HeatTransport: on(.62), Role_Updating: on(.84),
};

// What each step of a workflow does, in plain words (simple view).
import type { Chain, Ref } from "./api";

const DOES: Record<string, string> = {
  Role_PET: "Estimates how much water the air can take up",
  Role_Interception: "Counts the rain held by plants",
  Role_Snow: "Follows snow and its melt",
  Role_SoilWaterBudget: "Follows the water in the soil",
  Role_ActualET: "Computes what evaporates and what plants use",
  Role_ExcessRainfall: "Works out how much rain runs off",
  Role_RunoffTransform: "Turns runoff into river flow",
  Role_Baseflow: "Adds the slow flow from the ground",
  Role_GroundwaterFlow: "Computes groundwater levels and flow",
  Role_ChannelRouting: "Carries the flow down the river",
  Role_Hydraulics: "Computes water levels and speed",
  Role_SedimentTransport: "Moves sand and gravel",
  Role_Morphology: "Updates the shape of the river bed",
  Role_PollutantLoading: "Estimates the pollution washed off",
  Role_SoluteTransport: "Carries pollution in the water",
  Role_HeatTransport: "Follows the water temperature",
  Role_Updating: "Corrects the forecast with the latest measurements",
};

// the jobs of one step, as one sentence
export function does(roles: Ref[]): string {
  const said = roles.map((r) => DOES[r.id] ?? r.label ?? r.id);
  return said.map((s, i) => (i === 0 ? s : s.charAt(0).toLowerCase() + s.slice(1))).join(", then ");
}

// How demanding a workflow is: run time first, then data to gather and software to link.
export const effort = (c: Chain) => c.run_cost * 8 + c.inputs.length + (c.software.length - 1) * 3;

// A clearly lighter and a clearly more detailed workflow than the one shown (best ranked first).
export function alternatives(shown: Chain, all: Chain[]): { simpler: Chain | null; detailed: Chain | null } {
  const ready = all.filter((c) => c.id !== shown.id && c.status === "runnable");
  const find = (ok: (d: number) => boolean, lighter = false) => {
    const found = ready.filter((c) => ok(effort(c) - effort(shown)) && (!lighter || c.run_cost < Math.max(shown.run_cost, 1)));
    const known = found.filter((c) => c.kind === "reference");
    // in a software already used by the workflow shown, when there is one
    return known.find((c) => c.software.some((s) => shown.software.some((x) => x.id === s.id))) ?? known[0] ?? found[0] ?? null;
  };
  return { simpler: find((d) => d <= -3, true), detailed: find((d) => d >= 3) };
}

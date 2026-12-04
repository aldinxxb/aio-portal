"""Study rules: what the whole study asks of a WORKFLOW (not of one method).

The ontology attaches rules to each answer (Forecasting -> continuous simulation...).
rules.py applies them to single methods. A user, though, is shown workflows: several
methods working together. Here every rule is applied to a workflow as a whole:

  * the ontology's method rules, on the workflow's combined facts
    (a rule about a capability passes when one step has it; a rule about lightness,
     "lumped or semi-distributed", passes only when every step is);
  * the ontology's data rules, on the datasets that would feed the workflow
    (current conditions -> data still updated; climate change -> projections...);
  * rules the answers imply together, written here because they combine several facts:
    the water entity and the processes it takes part in, outputs that need a long
    continuous run, the size of the study area, a closed water balance...

Two strengths, as in the ontology:
  hard  the workflow cannot answer the study as asked -> shown "to check", with the reason
  soft  a preference -> moves the "fit" between 0 and 1, with one sentence of why

Layering: studyrules.py -> requirements.py, timesteps.py (through k, the loaded knowledge).
"""
from types import SimpleNamespace

from app import config, requirements

# outputs that summarise a long period: an event model cannot give them
# hydraulics that compute uniform or steady flow (no flood timing, no storage)
STEADY_HYDRAULICS = {"ManningsEquation", "StandardStepMethod"}
LONG_OUTPUTS = {"LowFlowIndicator", "WaterBalance", "RechargeMap", "GroundwaterLevelSeries",
                "EvapotranspirationSeries", "SoilMoistureMap"}
LAND_DRIVERS = {"LandUseChangeFactor", "Urbanization", "Impreviousness"}
MANAGED_DRIVERS = {"WaterDemand", "RegulationPolicy", "WaterInfrastructure"}
AQUIFERS = {"Aquifer", "AlluvialAquifer", "KarstAquifer"}
URBAN = {"UrbanArea", "UrbanDrainageNetwork"}
STORAGE = {"Lake", "Reservoir"}
SNOW = {"SnowPack", "Glacier"}
MAP_OUTPUTS_FLOOD = {"FloodExtentMap", "FloodHazardMap"}
FINE = {"Hourly", "SubHourly"}
SMALL_KM2 = 50          # below: a flood peaks within hours (time of concentration < 1 day)
LARGE_KM2 = 10_000      # above: water takes days to cross the basin; routing is needed
# rain applied on the 2D mesh of a hydraulic model: published studies go up to about 232 km2
RAIN_ON_GRID_KM2 = 250
RAIN_ON_GRID = {"ShallowWaterEquations2D"}   # (the diffusive wave of MIKE SHE is a catchment model)
TIME_SERIES_KINDS = {"forcing", "boundary"}

# the ontology's own rules a workflow is already judged on elsewhere
ALREADY_APPLIED = {
    "produces-expected-output",       # the workflow must deliver the outputs (chains.recommend)
    "spatially-distributed-output",   # maps need a gridded step (chains.recommend)
}


# ----------------------------------------------------------------------------
# The study: everything the rules need, computed once per request
# ----------------------------------------------------------------------------

def make(k, challenge: str, objective: str | None = None, intent: str | None = None,
         scenario: str | None = None, entity: str | None = None, drivers=(), outputs=(),
         available=(), area_km2: float | None = None, datasets: list[str] | None = None,
         area_known: bool = False, period: tuple[int | None, int | None] | None = None,
         periods: dict[str, tuple[int | None, int | None]] | None = None) -> SimpleNamespace:
    """The study as the rules see it.

    datasets: the datasets that can feed the study (those covering the area); None = the
    whole catalogue. area_known: datasets were narrowed to the study area (for the wording).
    period: the years the study covers (first, last); periods: the years of the user's own
    series, {variable: (first, last)}.
    """
    problem = SimpleNamespace(challenge=challenge, objective=objective, intent=intent, scenario=scenario,
                              entity=entity, drivers=list(drivers), outputs=list(outputs),
                              available_variables=list(available))
    found = requirements.collect(problem)
    effective = requirements.effective_drivers(problem)
    scenario = requirements.effective_scenario(problem)      # asked, or implied by the drivers
    study = SimpleNamespace(
        challenge=challenge, objective=objective, intent=intent, scenario=scenario, entity=entity,
        drivers=effective, outputs=set(outputs), available=set(available), area_km2=area_km2,
        area_known=area_known,
        entity_name=(k.labels.get(entity) or entity).lower() if entity else None,
        method_rules=[r for r in found if r["kind"] == "method"],
        driver_variables={d: set(k.driver_variables.get(d, set())) for d in effective},
        entity_processes=set(k.entity_processes.get(entity, set())) if entity else set(),
        # what the water body does that matters for THIS challenge (an urban area's recharge
        # does not matter for a flood); all its processes when none does
        entity_relevant=(set(k.entity_processes.get(entity, set())) & set(k.primary.get(challenge, set())))
        or set(k.entity_processes.get(entity, set())) if entity else set(),
        period=period if period and any(period) else None,
        periods=dict(periods or {}),
        data_rules=[],
    )
    pool = set(k.datasets) if datasets is None else set(datasets)
    data = [r for r in found if r["kind"] == "data" and r["on_property"]]
    demanded = {(r["on_property"], frozenset(r["allowed_values"])) for r in data if r["strength"] == "hard"}
    for req in data:
        if req["strength"] != "hard" and (req["on_property"], frozenset(req["allowed_values"])) in demanded:
            continue                                   # a preference already demanded by a hard rule
        study.data_rules.append(data_rule(k, req, pool, study))
    study.pool = pool
    study.extra_rules = extra_rules(study)
    return study


def hard_modes(study) -> list[set[str]]:
    """The temporal modes the study's hard rules demand (chains.context(modes=...))."""
    return [set(r["allowed_values"]) for r in study.method_rules
            if r["strength"] == "hard" and r["on_property"] == "hasTemporalMode"]


# ----------------------------------------------------------------------------
# Data rules: which variables can come from data that meets the rule
# ----------------------------------------------------------------------------

def dataset_meets(k, req: dict, dataset: str, variable: str) -> bool:
    facts = k.datasets.get(dataset, {})
    prop, allowed = req["on_property"], set(req["allowed_values"])
    if prop == "hasTemporalNature":
        return facts.get("nature") in allowed
    if prop == "hasProvenance":
        return bool(facts.get("provenance", {}).get(variable, set()) & allowed)
    if prop == "isOngoing":
        wanted = (req.get("allowed_literal") or "true").lower() == "true"
        return facts.get("ongoing") is wanted
    return True


def data_rule(k, req: dict, pool: set[str], study) -> dict:
    """A data rule with the variables it concerns and those good data exists for."""
    # a rule coming only from drivers concerns the drivers' variables (projections of rain,
    # temperature...), the others every time series the workflow is fed with
    drivers = set(study.drivers)
    concerns = None
    if req["because"] and set(req["because"]) <= drivers:
        concerns = set().union(*(study.driver_variables.get(d, set()) for d in req["because"]))
    meets = set()
    for variable, sources in k.data.items():
        if concerns is not None and variable not in concerns:
            continue
        if any(s["dataset"] in pool and dataset_meets(k, req, s["dataset"], variable) for s in sources):
            meets.add(variable)
    # a variable derived from data that meets the rule meets it too (humidity from dew point...)
    changed = True
    while changed:
        changed = False
        for variable, ways in k.derivations.items():
            if variable not in meets and (concerns is None or variable in concerns) \
                    and any(way["inputs"] <= meets for way in ways):
                meets.add(variable)
                changed = True
    return {**req, "concerns": concerns, "meets": meets}


# ----------------------------------------------------------------------------
# A workflow's combined facts
# ----------------------------------------------------------------------------

def workflow_facts(k, verdict: dict) -> SimpleNamespace:
    methods = verdict["methods"]

    def union(prop: str) -> set[str]:
        found: set[str] = set()
        for m in methods:
            found |= set(k.facts.get(m, {}).get(prop, []))
        return found

    def count(prop: str) -> int:
        return sum(len(k.facts.get(m, {}).get(prop, [])) for m in methods)

    takes = union("requiresMandatoryInput") | union("acceptsOptionalInput") | union("hasPhysicalParameter")
    gridded = any("FullyDistributed" in k.facts.get(m, {}).get("hasSpatialRepresentation", [])
                  or set(k.facts.get(m, {}).get("hasDimensionality", [])) & {"Dim2D", "Dim3D"} for m in methods)
    two_d = bool(union("hasDimensionality") & {"Dim2D", "Dim3D"})

    def one(m: str, prop: str) -> str | None:
        return next(iter(k.facts.get(m, {}).get(prop, [])), None)
    return SimpleNamespace(
        basis={m: one(m, "hasProcessBasis") for m in methods if one(m, "hasProcessBasis")},
        cost={m: one(m, "hasComputationalCost") for m in methods if one(m, "hasComputationalCost")},
        scales={m: set(k.facts.get(m, {}).get("hasApplicationScale", [])) for m in methods},
        methods=methods, modes=set(verdict["modes"]), covers=set(verdict["covers"]),
        produced=set(verdict["produced"]), takes=takes, physical=count("hasPhysicalParameter"),
        calibrated=count("hasCalibrationParameter"), typical=union("hasTypicalTimeStep"),
        representations=[set(k.facts.get(m, {}).get("hasSpatialRepresentation", [])) for m in methods],
        gridded=gridded, two_d=two_d, verdict=verdict,
    )


def names(k, ids) -> str:
    return ", ".join(sorted(k.labels.get(i) or i for i in ids))


def physical_share(k, W) -> tuple[float, str] | None:
    """Share of the steps that are physically based (ontology: hasProcessBasis).

    None when no step has its basis recorded: the caller falls back to counting parameters.
    """
    if not W.basis:
        return None
    physical = [m for m, b in W.basis.items() if b == "PhysicalBasis"]
    other = [m for m, b in W.basis.items() if b != "PhysicalBasis"]
    detail = f"{len(physical)} of {len(W.basis)} steps physically based"
    if other:
        detail += " (" + names(k, other) + ": " + " / ".join(sorted({names(k, [W.basis[m]]) for m in other})) + ")"
    return len(physical) / len(W.basis), detail


def physical_check(k, W):
    """Rule check: physically based preferred (share of steps; parameters when no basis is known)."""
    found = physical_share(k, W)
    if found is not None:
        return found
    return ("pass" if W.physical > W.calibrated else "fail"), \
        f"{W.physical} physical vs {W.calibrated} calibrated parameters"


def light_check(k, W, s=None):
    """Rule check: no heavy step (ontology: hasComputationalCost); lumped when cost is unknown."""
    if W.cost:
        heavy = [m for m, c in W.cost.items() if c == "HighCost"]
        return ("fail", "heavy to run: " + names(k, heavy)) if heavy else ("pass", "no heavy step")
    return ontology_rule(k, {"rule_id": None, "on_property": "hasSpatialRepresentation",
                             "allowed_values": ["Lumped", "SemiDistributed"]}, W, s)


# ----------------------------------------------------------------------------
# The ontology's method rules, on a whole workflow
# ----------------------------------------------------------------------------

def ontology_rule(k, req: dict, W, study) -> tuple[str, str]:
    rule, prop = req["rule_id"], req["on_property"]
    if rule == "driver-variable-is-input":
        if not study.driver_variables:
            return "unknown", "no driver to check"
        hit = [d for d, variables in study.driver_variables.items() if variables & W.takes]
        return ("pass", "a step takes the driver " + names(k, hit) + " as input") if hit else \
            ("fail", "no step takes a variable of " + names(k, study.driver_variables) + " as input")
    if rule == "few-calibration-parameters":
        ok = W.calibrated <= config.MAX_CALIBRATION_PARAMETERS
        return ("pass" if ok else "fail"), f"{W.calibrated} calibration parameters in all"
    if rule == "physical-parameters-dominant":
        found = physical_share(k, W)
        if found is not None:
            share, detail = found
            return ("pass" if share >= 0.5 else "fail"), detail
        return ("pass" if W.physical > W.calibrated else "fail"), \
            f"{W.physical} physical vs {W.calibrated} calibrated parameters"
    if rule == "calibration-data-available":
        calibration = W.verdict["calibration"]
        if not calibration["needed"]:
            return "unknown", "nothing to calibrate"
        return ("pass", "measured data to calibrate it") if calibration["ok"] else \
            ("fail", "no measured data to calibrate it")
    if rule == "produces-state-variable":
        states = W.produced & k.states
        return ("pass", "computes " + names(k, states)) if states else ("fail", "computes no state variable")
    if rule:
        return "unknown", f"rule '{rule}' is not applied to workflows"
    allowed = set(req["allowed_values"])
    if prop == "hasTemporalMode":
        if not W.modes:
            return "unknown", "temporal mode not recorded"
        return ("pass", "runs " + names(k, W.modes & allowed)) if W.modes & allowed else \
            ("fail", "runs " + names(k, W.modes) + " only")
    if prop == "hasSpatialRepresentation" and allowed <= {"Lumped", "SemiDistributed"}:
        known = [r for r in W.representations if r]
        if not known:
            return "unknown", "spatial representation not recorded"
        ok = all(r & allowed for r in known)
        return ("pass", "every step is " + " or ".join(names(k, [a]) for a in sorted(allowed))) if ok else \
            ("fail", "some steps are finer than " + " or ".join(names(k, [a]) for a in sorted(allowed)))
    have = set()
    for m in W.methods:
        have |= set(k.facts.get(m, {}).get(prop, []))
    if not have:
        return "unknown", f"{prop} not recorded"
    if have & allowed:
        return "pass", "a step is " + names(k, have & allowed)
    return "fail", "no step is " + " or ".join(names(k, [a]) for a in sorted(allowed))


# ----------------------------------------------------------------------------
# Rules the answers imply together
# ----------------------------------------------------------------------------

def rule(rule_id: str, label: str, strength: str, weight: float, rationale: str, because: list, check) -> dict:
    return {"id": rule_id, "label": label, "strength": strength, "weight": weight,
            "rationale": rationale, "because": [b for b in because if b], "check": check}


def continuous_steps(k, W, s):
    """Every step runs continuously (a step with no recorded mode is not judged)."""
    event_only = [m for m in W.methods if set(k.facts.get(m, {}).get("hasTemporalMode", [])) - {"SteadyState"} == {"EventBased"}]
    if event_only:
        return "fail", "event-based only: " + names(k, event_only)
    if not W.modes and not any(k.facts.get(m, {}).get("hasTemporalMode") for m in W.methods):
        return "unknown", "temporal mode not recorded"
    return "pass", "runs continuously"


def roles_in(W, role: str) -> list[str]:
    return [m for m, roles in W.verdict.get("roles_of", {}).items() if role in roles]


def any_fine(W) -> bool:
    return bool(W.typical & FINE)


def extra_rules(study) -> list[dict]:
    """The rules this study implies beyond the ontology's own, each with its check."""
    found: list[dict] = []
    entity, outputs = study.entity, study.outputs

    # ---- outputs that need a long continuous run -------------------------------
    long_outputs = sorted(outputs & LONG_OUTPUTS)
    if long_outputs:
        found.append(rule(
            "Study_LongPeriodContinuous", "continuous simulation for long-period outputs", "hard", 0.0,
            "Low flows, recharge or a water balance build up between events: an event model cannot give them.",
            long_outputs, continuous_steps))
    if "WaterBalance" in outputs:
        def closure(k, W, s):
            missing = []
            if "Evapotranspiration" not in W.covers:
                missing.append("evapotranspiration")
            if not W.covers & {"Runoff", "ChannelFlow", "Infiltration"}:
                missing.append("runoff")
            if not W.covers & {"Baseflow", "GroundWaterFlow", "Recharge"}:
                missing.append("groundwater or baseflow")
            return ("pass", "every term of the balance is modelled") if not missing else \
                ("fail", "does not model " + ", ".join(missing))
        found.append(rule("Study_WaterBalanceClosure", "every term of the water balance modelled", "hard", 0.0,
                          "A water balance only closes if evaporation, runoff and the groundwater part are all computed.",
                          ["WaterBalance"], closure))

    # ---- the water entity: the processes it takes part in -------------------------
    if study.entity_processes:
        procs = study.entity_processes

        def touches(k, W, s):
            hit = W.covers & procs
            return ("pass", "models " + names(k, hit)) if hit else \
                ("fail", "models none of " + names(k, procs))
        found.append(rule("Study_EntityProcess", f"models a process of the {study.entity_name}", "hard", 0.0,
                          "A study of a water body needs at least one of the processes that body takes part in.",
                          [entity], touches))

        relevant = study.entity_relevant
        narrowed = relevant != procs

        def share(k, W, s):
            hit = W.covers & relevant
            return (len(hit) / len(relevant), f"{len(hit)} of {len(relevant)}"
                    + (f" that matter for {names(k, [study.challenge]).lower()}" if narrowed else "")
                    + ": " + (names(k, hit) or "none"))
        found.append(rule("Study_EntityShare", f"processes of the {study.entity_name} covered", "soft", 0.15,
                          "The more of the water body's processes a workflow models, the more complete the answer."
                          " Only those that matter for the challenge count (an urban area's recharge does not"
                          " change a flood).",
                          [entity], share))

    if entity in AQUIFERS - {"KarstAquifer"}:          # karst: see Study_KarstReservoir
        found.append(rule("Study_AquiferFlow", "groundwater flow modelled", "soft", 0.10,
                          "An aquifer study is stronger when heads and flow are computed, not only a baseflow reservoir.",
                          [entity], lambda k, W, s: ("pass", "computes groundwater flow") if "GroundWaterFlow" in W.covers
                          else ("fail", "no groundwater flow step")))
    if entity == "KarstAquifer":
        def karst(k, W, s):
            # the step that computes the groundwater flow decides; else the baseflow/recharge steps
            def steps(processes):
                return [m for m in W.methods if set(k.facts.get(m, {}).get("modelsProcess", [])) & processes]
            ground = steps({"GroundWaterFlow"}) or steps({"Baseflow", "Recharge"})
            kinds = {m: W.basis[m] for m in ground if m in W.basis}
            if not kinds:
                return "unknown", "no groundwater step with a known basis"
            darcy = [m for m, b in kinds.items() if b == "PhysicalBasis"]
            if darcy:
                return "fail", "groundwater computed with Darcy's law (" + names(k, darcy) + ")"
            return "pass", "reservoir-type groundwater (" + names(k, kinds) + ")"
        found.append(rule("Study_KarstReservoir", "reservoir-type groundwater for karst", "soft", 0.15,
                          "Karst water flows fast through conduits, not slowly through pores: Darcy-based"
                          " models misrepresent it; reservoir models calibrated on spring flow are standard.",
                          [entity], karst))
    if entity == "Estuary":
        found.append(rule("Study_SeaBoundary", "sea level as the downstream boundary", "hard", 0.0,
                          "In an estuary the tide pushes water upstream: a model must take the sea level at its mouth.",
                          [entity], lambda k, W, s: ("pass", "takes the sea level")
                          if "SeaLevel" in W.takes else ("fail", "no step takes the sea level")))
    if entity in URBAN:
        found.append(rule("Study_UrbanStep", "hourly or finer time step", "soft", 0.10,
                          "Urban runoff peaks within minutes to an hour: a daily step misses it.",
                          [entity], lambda k, W, s: ("pass", "a step runs hourly or finer") if any_fine(W)
                          else ("fail", "no step runs hourly or finer")))
        found.append(rule("Study_UrbanImpervious", "impervious fraction represented", "soft", 0.10,
                          "In a city, the share of sealed ground drives runoff.",
                          [entity], lambda k, W, s: ("pass", "takes the impervious fraction")
                          if "ImperviousFraction" in W.takes else ("fail", "does not take the impervious fraction")))
    if entity == "Floodplain" or (entity == "River" and outputs & MAP_OUTPUTS_FLOOD):
        found.append(rule("Study_Floodplain2D", "2D hydraulics for the floodplain", "soft", 0.10,
                          "Water spreading over a floodplain moves in two directions: 2D models map it best.",
                          [entity], lambda k, W, s: ("pass", "a 2D/3D step") if W.two_d else ("fail", "no 2D step")))
    if entity in SNOW:
        found.append(rule("Study_SnowTemperature", "air temperature drives the melt", "soft", 0.10,
                          "Snow and ice melt are driven by air temperature, which must be an input.",
                          [entity], lambda k, W, s: ("pass", "takes air temperature") if "AirTemperature" in W.takes
                          else ("fail", "does not take air temperature")))
    if entity in STORAGE:
        found.append(rule("Study_StorageRegulation", "releases and abstractions represented", "soft", 0.05,
                          "A lake or reservoir is managed: releases and abstractions change its level.",
                          [entity], lambda k, W, s: ("pass", "takes abstractions") if "WaterAbstraction" in W.takes
                          else ("fail", "no abstraction input")))
    if entity == "Wetland":
        found.append(rule("Study_WetlandExchange", "groundwater and evaporation both modelled", "soft", 0.10,
                          "A wetland lives on the exchange between groundwater, surface water and evaporation.",
                          [entity], lambda k, W, s: ("pass", "both modelled")
                          if W.covers & {"GroundWaterFlow", "Baseflow"} and "Evapotranspiration" in W.covers
                          else ("fail", "misses groundwater or evaporation")))

    # ---- the goal ---------------------------------------------------------------
    if study.objective == "Simulation":
        def validation(k, W, s):
            calibration = W.verdict["calibration"]
            if calibration["needed"]:
                return ("pass", "measured data to calibrate and check it") if calibration["ok"] else \
                    ("fail", "no measured data to check the results")
            return "unknown", "nothing to calibrate"
        found.append(rule("Study_ValidationData", "measured data to check the results", "soft", 0.10,
                          "Any simulation should be compared with observations before it is trusted.",
                          ["Simulation"], validation))
    if study.objective == "Forecasting":
        found.append(rule("Study_ForecastFast", "fast runs (no heavy step)", "soft", 0.15,
                          "An operational forecast is re-run every time new data arrives.",
                          ["Forecasting"], light_check))
    if study.objective == "Optimization":
        managed = [d for d in study.drivers if d in MANAGED_DRIVERS]
        control = set().union(*(study.driver_variables.get(d, set()) for d in managed)) if managed \
            else ({"WaterAbstraction"} if entity in STORAGE | {"HydraulicInfrastructure"} else set())
        if control:
            found.append(rule("Study_ControlIsInput", "what you manage is a model input", "soft", 0.10,
                              "You can only optimise what the model takes as an input (releases, abstractions, works).",
                              ["Optimization"] + managed, lambda k, W, s, c=control: (
                                  ("pass", "takes " + names(k, W.takes & c)) if W.takes & c
                                  else ("fail", "does not take " + names(k, c)))))
    if study.objective == "Optimization":
        found.append(rule("Study_OptimizationFast", "fast runs (no heavy step)", "soft", 0.10,
                          "An optimisation runs the model hundreds of times: each run must be quick.",
                          ["Optimization"], light_check))
    if study.objective == "Estimation":
        def ungauged(k, W, s):
            calibration = W.verdict["calibration"]
            if not calibration["needed"] or calibration["ok"]:
                return "unknown", "measured data exists to calibrate"
            return physical_check(k, W)
        found.append(rule("Study_UngaugedPhysical", "physically based where nothing is measured", "soft", 0.10,
                          "Without measurements, calibrated parameters cannot be set: measurable ones can.",
                          ["Estimation"], ungauged))

    if study.objective == "Forecasting":
        found.append(rule("Study_ForecastUpdating", "updated with the latest observations", "soft", 0.20,
                          "An operational forecast corrects the model with the last observed flow before each run:"
                          " it removes most of the error at short lead times.",
                          ["Forecasting"], lambda k, W, s: ("pass", "updates with " + names(k, roles_in(W, "Role_Updating")))
                          if roles_in(W, "Role_Updating") else ("fail", "no updating step: errors of the model run unchanged into the forecast")))

    # ---- event floods: the soil's wetness before the storm --------------------------
    if study.challenge == "Flood":
        def antecedent(k, W, s):
            if roles_in(W, "Role_SoilWaterBudget") or not roles_in(W, "Role_ExcessRainfall"):
                return "unknown", "the model tracks soil moisture itself"
            sources = [v for v in ("SoilMoisture", "SoilWetnessIndex")
                       if v in s.available or any(src["dataset"] in s.pool for src in k.data.get(v, []))]
            if sources:
                return "pass", "start each event from " + names(k, sources) + " (e.g. SIM soil wetness index)"
            return "fail", "no soil moisture data: test dry, average and wet starting conditions"
        found.append(rule("Study_AntecedentMoisture", "soil wetness at the start of each event", "soft", 0.10,
                          "An event model's flood depends heavily on how wet the soil is before the storm"
                          " (curve-number class, Green–Ampt deficit, Horton capacity): it must be set from data"
                          " or tested, or a continuous model must provide it.",
                          ["Flood"], antecedent))

    # ---- hydraulics: dynamic flow for flood levels and maps ----------------------------
    def hydraulics(k, W, s):
        steps = roles_in(W, "Role_Hydraulics")
        if not steps:
            return "unknown", "no hydraulic step"
        steady = [m for m in steps if m in STEADY_HYDRAULICS
                  or set(k.facts.get(m, {}).get("hasTemporalMode", [])) == {"SteadyState"}]
        if len(steady) == len(steps):
            return "fail", names(k, steady) + ": steady flow, peak levels for one discharge only (screening or design levels)"
        return "pass", "unsteady flow: " + names(k, [m for m in steps if m not in steady])
    found.append(rule("Study_HydraulicsDynamic", "unsteady hydraulics", "soft", 0.05,
                      "Unsteady 1D or 2D models give flood timing, floodplain storage and backwater;"
                      " a steady or uniform-flow calculation gives peak levels for one discharge only.",
                      ["workflow"], hydraulics))

    # ---- no heavier than the result needs ----------------------------------------------
    if outputs:
        def needed(k, W, s):
            heavy = [m for m in roles_in(W, "Role_Hydraulics") if W.cost.get(m) == "HighCost"]
            if any("MapForm" in k.output_forms.get(o, set()) for o in s.outputs):
                return "unknown", "a map is asked for"
            if not roles_in(W, "Role_Hydraulics"):
                return "unknown", "no hydraulic step"
            return ("fail", names(k, heavy) + " is heavy to run, and no map is asked for") if heavy else                 ("pass", "light enough for the result asked for")
        found.append(rule("Study_NoHeavierThanNeeded", "no heavier than the result needs", "soft", 0.10,
                          "A 2D flood model takes hours to run and a fine mesh to build: it is worth it for a flood"
                          " map, not for a flow at one point.", sorted(outputs), needed))

    # ---- intent, scenario, drivers ------------------------------------------------
    if (study.intent == "ImpactAnalysis" or study.scenario == "WhatIfScenario") and study.scenario != "FutureScenario":
        found.append(rule("Study_ImpactPhysical", "physically based method preferred", "soft", 0.10,
                          "Parameters calibrated on today's conditions may not hold once the driver changes.",
                          [study.scenario or study.intent], lambda k, W, s: physical_check(k, W)))
    if study.scenario == "FutureScenario" or study.challenge == "ClimateChange":
        found.append(rule("Study_FutureContinuous", "long continuous runs", "soft", 0.10,
                          "Climate change shows over decades: it needs continuous runs, not single events.",
                          [study.scenario or study.challenge], lambda k, W, s: (
                              ("unknown", "temporal mode not recorded") if not W.modes else
                              ("pass", "runs continuously") if "Continuous" in W.modes else
                              ("fail", "event-based only"))))
    land = [d for d in study.drivers if d in LAND_DRIVERS]
    if land:
        found.append(rule("Study_LandChangeDistributed", "spatially explicit, to place the change", "soft", 0.10,
                          "A land-use change happens somewhere: a lumped model cannot say where it matters.",
                          land, lambda k, W, s: (
                              ("pass", "a step is distributed") if W.gridded or any(
                                  r & {"SemiDistributed", "FullyDistributed"} for r in W.representations)
                              else ("fail", "every step is lumped"))))

    # ---- the size of the study area ------------------------------------------------
    area = study.area_km2

    def rain_on_grid(k, W, s, a=area):
        if not set(roles_in(W, "Role_RunoffTransform")) & RAIN_ON_GRID:
            return "unknown", "no rain-on-grid step"
        if a is None:
            return "fail", f"only for catchments under about {RAIN_ON_GRID_KM2} km²: check the size of yours"
        if a > RAIN_ON_GRID_KM2:
            return "fail", f"your area is {a:,.0f} km²"
        return "pass", f"your area is {a:,.0f} km²"
    found.append(rule("Study_RainOnGridSize", "small catchment for rain on a 2D mesh",
                      # size known: a limit; unknown: a caution that lowers the rank
                      "soft" if area is None else "hard", 0.10 if area is None else 0.0,
                      "Rain applied directly on a 2D mesh suits short, single storms on small catchments:"
                      " infiltrated water never returns to the river, and the mesh gets too heavy on large ones.",
                      ["area"], rain_on_grid))
    if area is not None and area < SMALL_KM2 and study.challenge == "Flood":
        found.append(rule("Study_SmallCatchmentStep", "hourly or finer for a small catchment", "soft", 0.10,
                          f"A catchment of {area:.0f} km² peaks within hours: a daily step misses the flood.",
                          ["area"], lambda k, W, s: ("pass", "a step runs hourly or finer") if any_fine(W)
                          else ("fail", "no step runs hourly or finer")))
    if area is not None and area > LARGE_KM2:
        found.append(rule("Study_LargeBasinRouting", "channel routing for a large basin", "soft", 0.10,
                          f"Across {area:,.0f} km², water takes days to reach the outlet: it must be routed.",
                          ["area"], lambda k, W, s: ("pass", "routes the flow in the channels")
                          if "ChannelFlow" in W.covers else ("fail", "no routing step")))
    # ---- calibration: parameters the measured series can identify -------------------
    def identifiable(k, W, s):
        calibration = W.verdict["calibration"]
        if not calibration["needed"] or not W.calibrated:
            return "unknown", "nothing to calibrate"
        series = calibration.get("measured", [])
        if not series:
            return "unknown", "no measured series (see the calibration note)"
        limit = config.MAX_CALIBRATION_PARAMETERS * len(series)
        detail = f"{W.calibrated} calibrated parameters for {len(series)} measured series ({names(k, series)})"
        if W.calibrated <= limit:
            return "pass", detail
        return "fail", detail + ": fix some from the literature or add a second series (e.g. a groundwater level)"
    found.append(rule("Study_Identifiable", "parameters the data can identify", "soft", 0.10,
                      f"One observed series constrains about {config.MAX_CALIBRATION_PARAMETERS} parameters:"
                      " beyond that, many parameter sets fit equally well and the results are not trustworthy.",
                      ["calibration"], identifiable))

    # ---- steps that must share their spatial units ---------------------------------
    def interfaces(k, W, s):
        roles = W.verdict.get("roles_of", {})
        checked, bad = 0, []
        for i in k.interfaces:
            if not i["spatial_match"]:
                continue
            for a in W.methods:
                for b in W.methods:
                    if a == b or i["from"] not in roles.get(a, []) or i["to"] not in roles.get(b, []):
                        continue
                    checked += 1
                    ra = set(k.facts.get(a, {}).get("hasSpatialRepresentation", []))
                    rb = set(k.facts.get(b, {}).get("hasSpatialRepresentation", []))
                    if ra and rb and not (ra & rb) and not ({"UnitLevelFormulation"} & (ra | rb)):
                        bad.append(f"{names(k, [a])} → {names(k, [b])}")
        if not checked:
            return "unknown", "no link that needs matching units"
        return ("pass", "linked steps share their spatial units") if not bad else \
            ("fail", "different spatial units: " + "; ".join(bad))
    found.append(rule("Study_SpatialMatch", "linked steps share their spatial units", "soft", 0.10,
                      "Runoff produced per sub-basin cannot feed a grid-cell transform (or the reverse)"
                      " without an aggregation step, which adds error.",
                      ["workflow"], interfaces))

    if area is not None:
        def scale(k, W, s, a=area):
            ranges = {m: [k.scale_km2[x] for x in W.scales.get(m, set()) if x in k.scale_km2] for m in W.methods}
            ranges = {m: r for m, r in ranges.items() if r}
            if not ranges:
                return "unknown", "application scale not recorded"
            # a distributed workflow applies its methods to each sub-basin or cell: only a step
            # that is lumped over the whole area must be made for its full size. Any step is
            # out of place on an area smaller than it is made for (a regional model on 20 km²).
            # routing between sub-basins means each lumped step is applied per sub-basin
            distributed = any(r & {"SemiDistributed", "FullyDistributed"} for r in W.representations) \
                and bool(roles_in(W, "Role_ChannelRouting") or W.gridded)
            routed = bool(roles_in(W, "Role_ChannelRouting"))
            lumped = {m for m in W.methods
                      if (set(k.facts.get(m, {}).get("hasSpatialRepresentation", [])) == {"Lumped"} and not routed)
                      or not distributed}
            small = [m for m, r in ranges.items() if a < min(lo for lo, _ in r)]
            large = [m for m, r in ranges.items() if m in lumped and a > max(hi for _, hi in r)]
            if small:
                return "fail", names(k, small) + f" made for larger areas than {a:,.0f} km²"
            if large:
                return "fail", names(k, large) + f" lumped over {a:,.0f} km², more than it is made for"
            return "pass", f"suits {a:,.0f} km²" + (" (applied per sub-basin or cell)" if distributed else "")
        found.append(rule("Study_ApplicationScale", "made for an area of this size", "soft", 0.10,
                          "Methods are built and tested for a range of sizes: outside it, their assumptions"
                          " (uniform rain, no routing, fine mesh...) may not hold.",
                          ["area"], scale))
    return found


# ----------------------------------------------------------------------------
# Judging one workflow
# ----------------------------------------------------------------------------

GRID_RULE = {"id": "Study_ForcingGrid", "label": "open data finer than the study area", "strength": "soft",
             "weight": 0.10, "because": ["area"],
             "rationale": "A grid cell larger than the catchment averages the rain over land that is not in it:"
                          " peaks are smoothed and misplaced."}


CLASS_RULE = {"id": "Study_ClassificationMaps", "label": "maps finer than the zones to delimit", "strength": "soft",
              "weight": 0.10, "because": ["Classification"],
              "rationale": "Zones can only be as sharp as the land-cover, soil and terrain maps behind them:"
                           " at least about 100 cells over the area."}
PERIOD_RULE = {"id": "Study_PeriodCovered", "label": "data over your study period", "strength": "soft",
               "weight": 0.15, "because": ["period"],
               "rationale": "A model can only be run and checked over years its forcing and its"
                            " observations cover."}


def year(date: str | None) -> int | None:
    return int(date[:4]) if date and date[:4].isdigit() else None


def dataset_covers(facts: dict, first: int, last: int) -> bool:
    """A dataset's period covers the years (no end date = still updated; no dates = a map)."""
    start, end = year(facts.get("start")), year(facts.get("end"))
    if start is None and end is None:
        return facts.get("nature") not in ("TimeSeriesRecord", "RealTimeFeed")
    return (start is None or start <= first) and (end is None or end >= last)


def run_extra(k, study, W) -> list[tuple]:
    """The study's own rules (not the ontology's) on a workflow: (rule, status, detail, score)."""
    found = []
    for req in study.extra_rules:
        answer = req["check"](k, W, study)
        if isinstance(answer[0], float):               # a share between 0 and 1
            share, detail = answer
            found.append((req, "pass" if share >= 0.5 else "fail", detail, share))
        else:
            found.append((req, answer[0], answer[1], None))
    return found


def judge_setup(k, study, verdict: dict) -> list[dict]:
    """The study's own rules on a user's set-up (its ontology rules are judged by setup.py)."""
    return [{"requirement": req["id"], "label": req["label"], "strength": req["strength"], "status": status,
             "detail": detail, "rationale": req["rationale"]}
            for req, status, detail, _ in run_extra(k, study, workflow_facts(k, verdict))]


def judge(k, study, verdict: dict, input_kind) -> dict:
    """All study rules on one workflow (verdict from chains.evaluate).

    input_kind(variable) -> "forcing", "boundary", "static"... (from chains.py)
    Returns the hard failures (reasons), every rule with its result, and the fit (0-1,
    None when no soft rule could be decided).
    """
    W = workflow_facts(k, verdict)
    results: list[dict] = []
    hard: list[str] = []

    def add(req: dict, status: str, detail: str, score: float | None = None) -> None:
        if score is None:
            score = 1.0 if status == "pass" else 0.0 if status == "fail" else None
        results.append({"id": req["id"], "label": req["label"], "strength": req["strength"],
                        "weight": req["weight"], "status": status, "detail": detail,
                        "score": score, "rationale": req.get("rationale"), "because": req.get("because", [])})
        if req["strength"] == "hard" and status == "fail":
            hard.append(f"Needed for your study: {req['label']} — {detail}.")

    for req in study.method_rules:
        if req["rule_id"] in ALREADY_APPLIED:
            continue
        if req["strength"] == "hard" and req["on_property"] == "hasTemporalMode":
            continue                                   # chains.evaluate reports it (ctx.modes)
        status, detail = ontology_rule(k, req, W, study)
        add(req, status, detail)

    for req, status, detail, share in run_extra(k, study, W):
        add(req, status, detail, share)

    # data rules: the time series the workflow is fed with, from data that meets the rule
    series = {i["id"]: i["state"] for i in verdict["inputs"] if input_kind(i["id"]) in TIME_SERIES_KINDS}
    where = "in your area" if study.area_known else "in the catalogue"
    # what only feeds the PET step: forecasts use its climatology (interannual means)
    pet_only = set()
    for m in roles_in(W, "Role_PET"):
        pet_only |= set(k.facts.get(m, {}).get("requiresMandatoryInput", []))
    for m in W.methods:
        if m not in roles_in(W, "Role_PET"):
            pet_only -= set(k.facts.get(m, {}).get("requiresMandatoryInput", []))
    for req in study.data_rules:
        concerned = {v: state for v, state in series.items()
                     if (req["concerns"] is None or v in req["concerns"])
                     and not (req["id"] == "Req_ForecastData" and v in pet_only)}
        from_data = [v for v, state in concerned.items() if state != "have"]
        if not from_data:
            add(req, "unknown" if not concerned else "pass",
                "no time series to check" if not concerned else "you bring these series yourself")
            continue
        good = [v for v in from_data if v in req["meets"]]
        bad = [v for v in from_data if v not in req["meets"]]
        if req["strength"] == "hard":
            if bad:
                add(req, "fail", f"no dataset {where} gives " + names(k, bad) + " that way; bring your own")
            else:
                add(req, "pass", "available for " + names(k, good))
        else:
            share = len(good) / len(from_data)
            add(req, "pass" if share >= 0.5 else "fail",
                ("available for " + names(k, good)) if good else "no dataset of this kind for " + names(k, bad),
                share)

    # the grid of the open data feeding the workflow, against the size of the study area
    if study.area_km2:
        coarse, fine = [], []
        for v, state in series.items():
            if state != "open_data":
                continue
            sizes = [k.datasets[d]["grid_km"][v] for d in study.pool
                     if d in k.datasets and v in k.datasets[d].get("grid_km", {})]
            if not sizes:
                continue                               # stations or ungridded: nothing to compare
            (coarse if min(sizes) ** 2 > study.area_km2 else fine).append((v, min(sizes)))
        if coarse or fine:
            add(GRID_RULE, "fail" if coarse else "pass",
                ("coarser than your area: " + ", ".join(f"{names(k, [v])} {g:g} km" for v, g in coarse)
                 + "; prefer local stations or a finer product") if coarse else
                "finest grids: " + ", ".join(f"{names(k, [v])} {g:g} km" for v, g in fine))

    # classification: the static maps must be finer than the zones they delimit
    if study.objective == "Classification" and study.area_km2:
        statics = [i["id"] for i in verdict["inputs"] + verdict["parameters"]
                   if input_kind(i["id"]) == "static" and i["state"] == "open_data"]
        need = (study.area_km2 / 100) ** 0.5            # at least ~100 cells over the area
        coarse, fine = [], []
        for v in statics:
            sizes = [k.datasets[d]["grid_km"][v] for d in study.pool
                     if d in k.datasets and v in k.datasets[d].get("grid_km", {})]
            if sizes:
                (fine if min(sizes) <= need else coarse).append((v, min(sizes)))
        if coarse or fine:
            add(CLASS_RULE, "fail" if coarse else "pass",
                (f"coarser than {need:.2g} km (100 cells over your area): "
                 + ", ".join(f"{names(k, [v])} {g:g} km" for v, g in coarse)) if coarse else
                "fine enough: " + ", ".join(f"{names(k, [v])} {g:g} km" for v, g in fine))

    # the study period: the series feeding the workflow must cover it
    if study.period:
        first, last = study.period
        first = first or last
        last = last or first
        targets = set(verdict["calibration"].get("measured", []))
        wanted = {v: state for v, state in series.items()}
        wanted.update({v: "open_data" for v in targets if v not in study.available})
        covered, short = [], []
        for v, state in wanted.items():
            # an open dataset of the area over the whole period, or the user's own series
            ok = any(dataset_covers(k.datasets.get(src["dataset"], {}), first, last)
                     for src in k.data.get(v, []) if src["dataset"] in study.pool)
            if not ok and (state == "have" or v in study.available):
                start, end = study.periods.get(v, (None, None))
                if start is None and end is None:
                    continue                           # the user's series: years not given
                ok = (start is None or start <= first) and (end is None or end >= last)
            (covered if ok else short).append(v)
        if covered or short:
            add(PERIOD_RULE, "fail" if short else "pass",
                (f"no series over {first}–{last} for " + names(k, short)) if short else
                f"{first}–{last} covered for " + names(k, covered))

    known = [r for r in results if r["strength"] == "soft" and r["score"] is not None and r["weight"] > 0]
    total = sum(r["weight"] for r in known)
    fit = round(sum(r["weight"] * r["score"] for r in known) / total, 3) if total else None
    return {"hard": hard, "rules": results, "fit": fit}

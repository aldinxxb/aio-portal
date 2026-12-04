"""Study rules on whole workflows: reference cases a hydrologist would expect.

Each case is a study (goal, scenario, water entity, area...) and what an expert would
recommend or refuse for it. A new rule must not silently break one of them.
"""
import pytest
from fastapi.testclient import TestClient

from app import chains, geo, knowledge, studyrules
from app.main import app

client = TestClient(app)


@pytest.fixture(scope="module")
def k():
    return knowledge.load()


def workflows(**body) -> list[dict]:
    body.setdefault("outputs", ["Hydrograph"])
    response = client.post("/chains", json=body)
    assert response.status_code == 200, response.text
    return response.json()["chains"]


def rule(chain: dict, rule_id: str) -> dict | None:
    return next((r for r in (chain["study_fit"] or {}).get("rules", []) if r["id"] == rule_id), None)


# ---- reference cases -----------------------------------------------------------------------

def test_large_basin_low_flows_prefer_routed_continuous_models():
    """Low flows on a Loire-sized basin: a routed, spatial, continuous model, not a lumped one."""
    found = workflows(challenge="Drought", objective="Simulation", outputs=["LowFlowIndicator"],
                      area_km2=110_000, available_variables=["Precipitation", "AirTemperature"])
    top = [c["id"] for c in found[:3]]
    assert set(top) <= {"RC_SWAT_ContinuousWB", "RC_MIKESHE_MIKE11", "RC_MIKESHE_LinearReservoirSZ"}
    gr4j = next(c for c in found if c["id"] == "RC_GR4J_Daily")
    assert rule(gr4j, "Study_LargeBasinRouting")["status"] == "fail"
    assert found.index(gr4j) > 2


def test_long_period_outputs_need_continuous_runs():
    for chain in workflows(challenge="Drought", outputs=["LowFlowIndicator"]):
        modes = {m["id"] for m in chain["temporal_modes"]}
        assert not modes or "Continuous" in modes or chain["status"] == "check"   # no mode recorded: unknown


def test_aquifer_study_flags_flood_workflows_without_groundwater():
    found = workflows(challenge="Flood", entity="Aquifer", available_variables=["Precipitation"])
    flagged = [c for c in found if any("process of the aquifer" in r for r in c["reasons"])]
    assert flagged, "some flood workflows model no aquifer process"
    groundwater = {"Baseflow", "GroundWaterFlow", "Recharge", "PollutantTransport"}
    for chain in found:
        if chain not in flagged:
            assert {p["id"] for p in chain["covers"]} & groundwater


def test_urbanization_impact_needs_the_driver_as_input():
    found = workflows(challenge="Flood", intent="ImpactAnalysis", scenario="WhatIfScenario",
                      drivers=["Urbanization"], available_variables=["Precipitation"])
    runnable = [c for c in found if c["status"] == "runnable"]
    assert runnable
    for chain in runnable:
        assert rule(chain, "Req_DriverIsInput")["status"] == "pass"
    # "place the change" is a preference: a lumped workflow stays, with a lower fit
    placed = [c["study_fit"]["fit"] for c in runnable if rule(c, "Study_LandChangeDistributed")["status"] == "pass"]
    lumped = [c["study_fit"]["fit"] for c in runnable if rule(c, "Study_LandChangeDistributed")["status"] == "fail"]
    assert placed and (not lumped or max(lumped) < max(placed))      # other rules move the fit too


def test_future_climate_without_projections_is_explained():
    found = workflows(challenge="ClimateChange", outputs=["GroundwaterLevelSeries"],
                      available_variables=["Precipitation"])
    assert found
    for chain in found:
        # a workflow fed by recharge and flow has no climate input at all: flagged for that instead
        assert any("climate projections" in r or "driver is a method input" in r for r in chain["reasons"])
        assert "climate projections preferred" not in [r["label"] for r in chain["study_fit"]["rules"]]


def test_current_conditions_check_that_data_is_still_updated():
    """The 'ongoing data' rule holds a literal (true), not a list of values: it must be applied."""
    found = workflows(challenge="Flood", scenario="CurrentScenario")
    statuses = {rule(c, "Req_OngoingData")["status"] for c in found if rule(c, "Req_OngoingData")}
    assert statuses and statuses <= {"pass", "fail"}


def test_entity_coverage_and_fit_are_reported():
    chain = workflows(challenge="Flood", entity="UrbanArea", available_variables=["Precipitation"])[0]
    share = rule(chain, "Study_EntityShare")
    assert share and "of 2 that matter for flood" in share["detail"]   # infiltration, runoff
    assert 0 <= chain["study_fit"]["fit"] <= 1


def test_without_a_problem_the_ranking_still_works():
    found = workflows(challenge="Flood", outputs=[])
    assert found and all(c["score"] is not None for c in found)


# ---- rules adapted to the context --------------------------------------------------------

def test_threshold_detection_accepts_a_daily_step_for_drought():
    labels = [r["label"] for r in client.post("/requirements", json={
        "challenge": "Drought", "objective": "ThresholdDetection"}).json()]
    assert "daily or finer time step preferred" in labels
    flood = [r["label"] for r in client.post("/requirements", json={
        "challenge": "Flood", "objective": "ThresholdDetection"}).json()]
    assert "fine time step preferred" in flood


def test_threshold_detection_with_outputs_asks_for_the_output_not_any_state():
    ids = [r["id"] for r in client.post("/requirements", json={
        "challenge": "Flood", "objective": "ThresholdDetection", "outputs": ["Hydrograph"]}).json()]
    assert "Req_ProducesStateVariable" not in ids
    assert "Req_ProducesExpectedOutput" in ids


def test_small_flood_catchment_wants_an_hourly_step(k):
    steps = [{"method": s["method"], "role": s["role"], "software": s["software"]}
             for s in k.chains["RC_GR4J_Daily"]["steps"]]
    study = studyrules.make(k, "Flood", outputs=["Hydrograph"], area_km2=20)
    verdict = chains.evaluate(k, steps, chains.context(study=study), "Flood")
    small = next(r for r in verdict["study"]["rules"] if r["id"] == "Study_SmallCatchmentStep")
    assert small["status"] == "fail"


def test_calibrating_against_modelled_data_is_called_circular(k):
    steps = [{"method": s["method"], "role": s["role"], "software": s["software"]}
             for s in k.chains["RC_GR4J_Daily"]["steps"]]
    targets = set()
    for s in steps:
        targets |= set(k.facts[s["method"]].get("isCalibratedAgainst", []))
    ctx = chains.context(obtainable=set(k.obtainable), measured=set())   # data exists, none measured
    verdict = chains.evaluate(k, steps, ctx, "Drought")
    assert any("copy another model" in r for r in verdict["reasons"])


# ---- size of the study area --------------------------------------------------------------

def test_area_of_a_square_degree_at_45_north():
    square = [[[0, 44.5], [1, 44.5], [1, 45.5], [0, 45.5], [0, 44.5]]]
    assert 8600 < geo.polygons_km2([square]) < 8900


def test_area_of_a_basin_is_computed_from_its_outline():
    area = geo.area_km2("basins", "FRF")             # Adour-Garonne, about 116 000 km²
    if area is None:
        pytest.skip("basin outlines not cached")
    assert 90_000 < area < 140_000


# ---- phase 2: facts added to the ontology (process basis, run cost, scale sizes, sea level) ----

def test_karst_flags_darcy_groundwater():
    """Karst flows through conduits: a Darcy-based groundwater step is not the right tool."""
    found = workflows(challenge="Drought", entity="KarstAquifer", outputs=["GroundwaterLevelSeries"],
                      available_variables=["Precipitation"])
    swat_modflow = next(c for c in found if "MODFLOW" in c["label"])
    assert rule(swat_modflow, "Study_KarstReservoir")["status"] == "fail"
    assert "Darcy" in rule(swat_modflow, "Study_KarstReservoir")["detail"]


def test_estuary_needs_the_sea_level_at_its_mouth():
    found = workflows(challenge="Flood", entity="Estuary", available_variables=["Precipitation"])
    with_sea = [c for c in found if rule(c, "Study_SeaBoundary")["status"] == "pass"]
    without = [c for c in found if rule(c, "Study_SeaBoundary")["status"] == "fail"]
    assert with_sea and without
    assert all(c["status"] == "check" and any("sea level" in r for r in c["reasons"]) for c in without)


def test_forecasting_prefers_workflows_without_heavy_steps():
    found = workflows(challenge="Flood", objective="Forecasting", available_variables=["Precipitation"])
    heavy = [c for c in found if rule(c, "Study_ForecastFast") and rule(c, "Study_ForecastFast")["status"] == "fail"]
    assert heavy and all("heavy" in rule(c, "Study_ForecastFast")["detail"] for c in heavy)
    assert any("2D" in rule(c, "Study_ForecastFast")["detail"] for c in heavy)


def test_lumped_model_over_a_large_basin_is_out_of_its_range():
    found = workflows(challenge="Drought", outputs=["LowFlowIndicator"], area_km2=116_000,
                      available_variables=["Precipitation"])
    gr4j = next(c for c in found if c["id"] == "RC_GR4J_Daily")
    swat = next(c for c in found if c["id"] == "RC_SWAT_ContinuousWB")
    assert rule(gr4j, "Study_ApplicationScale")["status"] == "fail"
    assert rule(swat, "Study_ApplicationScale")["status"] == "pass"     # distributed: per sub-basin


def test_physically_based_is_read_from_the_process_basis(k):
    assert k.facts["GR4Jmodel"]["hasProcessBasis"] == ["ConceptualBasis"]
    assert k.facts["ShallowWaterEquations2D"]["hasComputationalCost"] == ["HighCost"]
    found = workflows(challenge="Flood", scenario="FutureScenario", drivers=["ClimateChangeFactor"],
                      available_variables=["Precipitation"])
    details = [rule(c, "Req_PhysicallyBased")["detail"] for c in found if rule(c, "Req_PhysicallyBased")]
    assert details and all("physically based" in d for d in details)


def test_coarse_open_data_on_a_tiny_catchment_is_flagged(k):
    steps = [{"method": s["method"], "role": s["role"], "software": s["software"]}
             for s in k.chains["RC_GR4J_Daily"]["steps"]]
    study = studyrules.make(k, "Flood", outputs=["Hydrograph"], area_km2=5)
    verdict = chains.evaluate(k, steps, chains.context(study=study), "Flood")
    grid = next(r for r in verdict["study"]["rules"] if r["id"] == "Study_ForcingGrid")
    assert grid["status"] == "fail" and "coarser than your area" in grid["detail"]


def test_scale_sizes_come_from_the_ontology(k):
    assert k.scale_km2["CatchmentScale"] == (10.0, 10000.0)
    assert k.scale_km2["RegionalScale"][0] == 10000.0


# ---- the scenario follows from the drivers; the intent is no longer needed ----------------

def test_scenario_is_implied_by_a_change_driver():
    from types import SimpleNamespace
    from app import requirements

    def urr(**kw):
        return SimpleNamespace(**{"challenge": "Flood", "scenario": None, "drivers": [], **kw})
    assert requirements.effective_scenario(urr(drivers=["Urbanization"])) == "WhatIfScenario"
    assert requirements.effective_scenario(urr(drivers=["ClimateChangeFactor"])) == "FutureScenario"
    assert requirements.effective_scenario(urr(challenge="ClimateChange")) == "FutureScenario"
    assert requirements.effective_scenario(urr(drivers=["Rainfall"])) is None          # a forcing, not a change
    assert requirements.effective_scenario(urr(scenario="HistoricalScenario", drivers=["Urbanization"])) == "HistoricalScenario"


def test_urbanization_without_intent_gets_the_impact_rules():
    """What the 'impact analysis' intent added now comes from the urbanization driver alone."""
    found = workflows(challenge="Flood", drivers=["Urbanization"], available_variables=["Precipitation"])
    chain = found[0]
    assert rule(chain, "Req_DriverIsInput")["status"] == "pass"
    assert rule(chain, "Study_ImpactPhysical") is not None


def test_a_past_study_prefers_observed_data():
    ids = [r["id"] for r in client.post("/requirements", json={
        "challenge": "Drought", "scenario": "HistoricalScenario"}).json()]
    assert "Req_ObservedData" in ids


# ---- rules added before the workshop: period, identifiability, spatial units, maps; karst ----

ADOUR = {"layer": "basins", "id": "FRF", "name": "Adour-Garonne", "bbox": [-1.8, 42.7, 4.3, 46.4]}
OWN = [{"variable": "Precipitation", "step": "Daily", "start": 2000, "end": 2020, "form": "series"},
       {"variable": "Discharge", "step": "Daily", "start": 2005, "end": 2020, "form": "series"}]


def assessed(**body) -> list[dict]:
    response = client.post("/opendata/assess", json={"area": ADOUR, "data": OWN, **body})
    assert response.status_code == 200, response.text
    return response.json()["workflows"]["chains"]


def test_karst_gets_a_reservoir_workflow_first():
    found = workflows(challenge="Drought", entity="KarstAquifer", outputs=["GroundwaterLevelSeries"],
                      available_variables=["Precipitation"])
    assert found[0]["id"] == "RC_GARDENIA_Karst"
    assert rule(found[0], "Study_KarstReservoir")["status"] == "pass"


def test_study_period_is_checked_against_own_and_open_series():
    found = assessed(challenge="Drought", objective="Simulation", outputs=["LowFlowIndicator"],
                     period_start=1980, period_end=2020)
    statuses = {rule(c, "Study_PeriodCovered")["status"] for c in found if rule(c, "Study_PeriodCovered")}
    assert statuses == {"pass", "fail"}           # it tells workflows apart
    # own rainfall starts in 2000, but open rainfall of the area covers 1980: not reported short
    for c in found:
        r = rule(c, "Study_PeriodCovered")
        if r and r["status"] == "fail":
            assert "precipitation" not in r["detail"].split("for", 1)[1]


def test_identifiability_counts_parameters_per_measured_series():
    found = workflows(challenge="Flood", available_variables=["Precipitation", "Discharge"])
    details = [rule(c, "Study_Identifiable")["detail"] for c in found if rule(c, "Study_Identifiable")]
    assert details and all("measured series" in d for d in details)


def test_linked_steps_with_different_spatial_units_are_flagged(k):
    steps = [{"method": "GR4Jmodel", "role": "Role_ExcessRainfall", "software": "Python-R"},   # lumped
             {"method": "ModClark", "role": "Role_RunoffTransform", "software": "HEC-HMS"}]    # gridded
    verdict = chains.evaluate(k, steps, chains.context(study=studyrules.make(k, "Flood")), "Flood")
    match = next(r for r in verdict["study"]["rules"] if r["id"] == "Study_SpatialMatch")
    assert match["status"] == "fail" and "Clark" in match["detail"]


def test_classification_checks_the_map_resolution():
    found = assessed(challenge="Flood", objective="Classification", outputs=["FloodHazardMap"])
    assert any(rule(c, "Study_ClassificationMaps") for c in found)


def test_method_ranking_includes_the_fit_of_its_best_workflow():
    body = client.post("/recommend", json={"challenge": "Drought", "entity": "KarstAquifer",
                                           "outputs": ["GroundwaterLevelSeries"],
                                           "available_variables": ["Precipitation"]}).json()
    fits = {r["id"]: r["study_fit"] for r in body["results"] if r.get("study_fit")}
    assert fits.get("Two-zoneGroundwaterModel", {}).get("fit", 0) > fits.get("FiniteDifferenceGroundwaterFlow", {}).get("fit", 1)


# ---- workflow review (Dec 2026): hydrological and hydraulic consistency ---------------------

def test_low_flow_workflows_never_contain_event_only_methods(k):
    found = workflows(challenge="Drought", outputs=["LowFlowIndicator"], available_variables=["Precipitation"])
    assert found
    for chain in found:
        for step in chain["steps"]:
            modes = set(k.facts[step["method"]["id"]].get("hasTemporalMode", [])) - {"SteadyState"}
            assert modes != {"EventBased"}, (chain["label"], step["method"]["id"])


def test_an_event_step_cannot_feed_a_continuous_one(k):
    steps = [{"order": 1, "method": "Green-Ampt", "role": "Role_ExcessRainfall", "software": "SWAT"},
             {"order": 2, "method": "BoussinesqEquation", "role": "Role_GroundwaterFlow", "software": "FEFLOW"}]
    if set(k.facts["Green-Ampt"].get("hasTemporalMode", [])) != {"EventBased"}:
        pytest.skip("Green-Ampt is not event-only in this ontology")
    verdict = chains.evaluate(k, steps, chains.context(), "Drought", coupling="OfflineOneWay")
    assert verdict["status"] == "check"


def test_climate_change_recharge_maps_have_workflows():
    found = workflows(challenge="ClimateChange", outputs=["RechargeMap"], available_variables=["Precipitation"])
    ids = {c["id"] for c in found}
    assert {"RC_SWAT_MODFLOW", "RC_SIM2"} <= ids
    assert "RC_GARDENIA_Karst" not in ids                  # lumped: one value, no map


def test_swat_sub_daily_uses_green_ampt(k):
    methods = [s["method"] for s in k.chains["RC_SWAT_TELEMAC2D_Inundation"]["steps"]]
    assert "Green-Ampt" in methods and "SCS-CN" not in methods


def test_no_two_individuals_are_merged_by_the_reasoner(k):
    """A single-valued fact changed in place once made Green-Ampt 'the same as' SCS-CN."""
    assert k.facts["Green-Ampt"]["hasProcessBasis"] == ["PhysicalBasis"]
    assert k.facts["SCS-CN"]["hasProcessBasis"] == ["EmpiricalBasis"]


def test_forecasting_prefers_a_workflow_with_updating():
    found = workflows(challenge="Flood", objective="Forecasting", available_variables=["Precipitation", "Discharge"])
    grp = next(c for c in found if c["id"] == "RC_GRP_Forecast")
    assert rule(grp, "Study_ForecastUpdating")["status"] == "pass"
    others = [rule(c, "Study_ForecastUpdating")["status"] for c in found if c["id"] != "RC_GRP_Forecast"]
    assert others and set(others) == {"fail"}


def test_event_floods_ask_for_the_soil_wetness_before_the_storm():
    found = workflows(challenge="Flood", available_variables=["Precipitation"])
    event = next(c for c in found if c["id"] == "RC_HMS_EventFlood")
    assert rule(event, "Study_AntecedentMoisture")["status"] in ("pass", "fail")


def test_steady_or_uniform_hydraulics_are_flagged_as_screening():
    found = workflows(challenge="Flood", outputs=["WaterLevelSeries"], available_variables=["Precipitation", "Discharge"])
    steady = next(c for c in found if c["id"] == "RC_RAS1D_Steady")
    assert rule(steady, "Study_HydraulicsDynamic")["status"] == "fail"
    unsteady = next(c for c in found if c["id"] == "RC_HMS_RAS1D_Inundation")
    assert rule(unsteady, "Study_HydraulicsDynamic")["status"] == "pass"


def test_estuary_has_a_tide_workflow():
    found = workflows(challenge="Flood", entity="Estuary", outputs=["FloodExtentMap"],
                      available_variables=["Precipitation", "Discharge"])
    estuary = next(c for c in found if c["id"] == "RC_TELEMAC2D_Estuary")
    assert rule(estuary, "Study_SeaBoundary")["status"] == "pass"


def test_snow_catchments_get_a_light_snow_workflow():
    found = workflows(challenge="Drought", entity="SnowPack", outputs=["LowFlowIndicator"],
                      available_variables=["Precipitation", "AirTemperature"])
    assert "RC_GR4J_CemaNeige" in {c["id"] for c in found}


def test_semi_distributed_gr4j_suits_a_large_basin():
    found = workflows(challenge="Drought", outputs=["LowFlowIndicator"], area_km2=116_000,
                      available_variables=["Precipitation"])
    semi = next(c for c in found if c["id"] == "RC_GR4J_SemiDistributed")
    lumped = next(c for c in found if c["id"] == "RC_GR4J_Daily")
    assert rule(semi, "Study_ApplicationScale")["status"] == "pass"
    assert rule(lumped, "Study_ApplicationScale")["status"] == "fail"


# ---- literature search (Dec 2026): published practices added as workflows ----------------------

@pytest.mark.parametrize("chain, methods", [
    ("RC_HMS_Iber_Warning", {"SCS-CN", "SCS-UH", "Muskingum-Cunge", "ShallowWaterEquations2D"}),
    ("RC_TELEMAC2D_RainOnGrid", {"SCS-CN", "ShallowWaterEquations2D"}),
    ("RC_MIKESHE_FEFLOW", {"Penman-Monteih", "LayeredSoilWaterBudget", "DarcyEquation3D"}),
    ("RC_MIKE11_FEFLOW", {"DarcyEquation3D", "Saint-VenantEquations1D"}),
])
def test_published_practices_can_run(k, chain, methods):
    steps = k.chains[chain]["steps"]
    assert {s["method"] for s in steps} == methods
    for s in steps:                                          # each method exists in the software named
        assert s["software"] in k.facts[s["method"]]["canBeImplementedIn"]
    verdict = chains.evaluate(k, steps, chains.context(), None, None, k.chains[chain]["coupling"])
    assert verdict["status"] == "runnable", verdict["reasons"]


def test_river_aquifer_workflow_keeps_both_models():
    """The river model is the point of the workflow: it must not be set aside as optional."""
    found = workflows(challenge="Drought", outputs=["GroundwaterLevelSeries"], available_variables=["Precipitation"])
    chain = next(c for c in found if c["id"] == "RC_MIKE11_FEFLOW")
    assert {s["method"]["id"] for s in chain["steps"]} == {"DarcyEquation3D", "Saint-VenantEquations1D"}


def test_smash_is_not_a_curve_number_model(k):
    assert "SMASH" not in k.facts["SCS-CN"]["canBeImplementedIn"]


@pytest.mark.parametrize("area, status, strength", [(None, "fail", "soft"), (20, "pass", "hard"), (5_000, "fail", "hard")])
def test_rain_on_grid_is_for_small_catchments(area, status, strength):
    body = {"challenge": "Flood", "outputs": ["FloodExtentMap"], "available_variables": ["Precipitation"]}
    found = workflows(**body, **({"area_km2": area} if area else {}))
    for chain in (c for c in found if c["id"] in ("RC_TELEMAC2D_RainOnGrid", "RC_RAS2D_RainOnGrid")):
        size = rule(chain, "Study_RainOnGridSize")
        assert (size["status"], size["strength"]) == (status, strength)
        assert (chain["status"] == "check") == (area == 5_000)
    # a catchment model on a grid (MIKE SHE) is not concerned
    assert rule(next(c for c in found if c["id"] == "RC_MIKESHE_MIKEFLOOD"), "Study_RainOnGridSize") is None
    if area != 20:
        assert found[0]["id"] not in ("RC_TELEMAC2D_RainOnGrid", "RC_RAS2D_RainOnGrid")


def test_a_hydrograph_does_not_call_for_a_2d_flood_model():
    """The portal puts one answer forward: it must not be heavier than the result asked for."""
    found = workflows(challenge="Flood", outputs=["Hydrograph"], available_variables=["Precipitation"])
    assert found[0]["run_cost"] < 2
    heavy = next(c for c in found if c["id"] == "RC_SWAT_TELEMAC2D_Inundation")
    assert rule(heavy, "Study_NoHeavierThanNeeded")["status"] == "fail" and heavy["status"] == "runnable"
    # for a flood map, the 2D model is the right tool
    maps = workflows(challenge="Flood", outputs=["FloodExtentMap"], available_variables=["Precipitation"])
    assert maps[0]["run_cost"] == 2

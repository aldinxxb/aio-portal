"""Collects the requirements that a URR implies.

A requirement is a rule the ontology attaches to a problem-definition value:
choosing 'Forecasting' adds 'continuous simulation required', and so on.
This file asks the ontology for each chosen value and merges the answers.

Layering: requirements.py -> ontology.py  (never queries or GraphDB directly).
"""
from app import ontology


def chosen_values(urr) -> list[str]:
    """Every problem-definition value the user picked, plus the challenge itself.

    Challenges such as ClimateChange carry requirements of their own, and when the
    user skips the driver step, the challenge's default driver is assumed so that
    driver-based rules still apply.
    """
    values = [urr.challenge]
    for single in (urr.objective, urr.intent, effective_scenario(urr)):
        if single:
            values.append(single)
    values += list(urr.drivers)
    values += list(urr.outputs)

    if not urr.drivers:
        for driver in ontology.list_drivers(urr.challenge):
            if driver["default"]:
                values.append(driver["id"])
    return values


# Drivers that describe a CHANGE to the water system (not natural forcings such as rainfall):
# choosing one tells what kind of scenario the study is, so the user is not asked again.
CLIMATE_DRIVERS = {"ClimateChangeFactor"}
CHANGE_DRIVERS = {"LandUseChangeFactor", "Urbanization", "Impreviousness", "RegulationPolicy",
                  "WaterDemand", "WaterInfrastructure"}


def effective_scenario(urr) -> str | None:
    """The scenario the user chose, else the one their answers imply.

    The scenario is asked only where it matters most (the data entry: it decides which data
    are needed). Elsewhere it follows from the challenge and the drivers:
      climate change (challenge or driver)            -> future scenario
      a land-use, demand, works or regulation driver  -> what-if scenario
    """
    if getattr(urr, "scenario", None):
        return urr.scenario
    drivers = set(getattr(urr, "drivers", None) or [])
    if urr.challenge == "ClimateChange" or drivers & CLIMATE_DRIVERS:
        return "FutureScenario"
    if drivers & CHANGE_DRIVERS or urr.challenge == "LandUseChange":
        return "WhatIfScenario"
    return None


def effective_drivers(urr) -> list[str]:
    """The drivers the rules should work with: the user's, or the default one."""
    if urr.drivers:
        return list(urr.drivers)
    return [d["id"] for d in ontology.list_drivers(urr.challenge) if d["default"]]


def collect(urr) -> list[dict]:
    """All requirements implied by the URR, merged, each with the values that caused it."""
    merged: dict[str, dict] = {}
    for value in chosen_values(urr):
        for req in ontology.requirements_of(value):
            entry = merged.setdefault(req["id"], {**req, "because": []})
            if value not in entry["because"]:
                entry["because"].append(value)

    found = [adapt(r, urr) for r in merged.values()]
    found = [r for r in found if r is not None]
    # hard rules first, then soft (heaviest first), then the rest
    order = {"hard": 0, "soft": 1, "none": 2}
    return sorted(found, key=lambda r: (order[r["strength"]], -r["weight"], r["id"]))


# Challenges whose water moves slowly: a daily time step resolves them (low flows, recharge).
SLOW_CHALLENGES = {"Drought", "WaterAvailabilty", "ClimateChange"}
FINE_STEPS = {"Hourly", "SubHourly"}


def adapt(req: dict, urr) -> dict | None:
    """A rule of the ontology, read in the context of the whole study.

    * "fine time step preferred" (threshold detection, detection) means hourly for a flood,
      but a daily step resolves a drought or a groundwater threshold: for slow challenges,
      daily is accepted too.
    * "produces a state variable" (threshold detection) stands for "computes the variable the
      threshold is set on". Once outputs are chosen, "produces the expected output" says that
      exactly, and a groundwater model computing heads no longer passes a flood threshold study.
    """
    if (req["on_property"] == "hasTypicalTimeStep" and set(req["allowed_values"]) <= FINE_STEPS
            and urr.challenge in SLOW_CHALLENGES):
        return {**req, "allowed_values": sorted(set(req["allowed_values"]) | {"Daily"}),
                "label": "daily or finer time step preferred",
                "rationale": (req["rationale"] or "") + " For a slow challenge (drought, low flows,"
                             " groundwater), a daily step is fine enough."}
    if req["rule_id"] == "produces-state-variable" and list(urr.outputs):
        return None
    return req
# AIO – Open Data & Water Modelling DSS

An open decision support system (DSS), driven by an ontology, that helps hydrologists, hydraulic engineers and hydrogeologists choose models and open data for a water study.
It is developed in the **AIO – Agir et Innover pour l'Eau** project (Université Côte d'Azur, GéoAzur, IMREDD).

The portal has four entries:

| Entry | Question it answers |
|---|---|
| **Start from data** (home) | *What can I do with my data, here?* Choose a study area of France (river basins down to BD Topage watersheds), declare your data, discover the open data of the area, and get the workflows you can run. |
| **Start from a modeling approach** | *Does my method or software fit my study?* Describe your set-up; the portal diagnoses it, checks its data and proposes improvements. |
| **Start from a water challenge** | *Which models and data fit my water issue?* Ranked workflows for a challenge, objective and expected output. |
| **AIO ontology** | Browse the ontology behind the recommendations: classes, properties, diagrams, alignments, downloads. |

Every study has a shareable link, and a diagnosis can be exported as a report (PDF or Markdown).

## The AIO ontology (0.9.0)

A core and three extensions, each in its own namespace and named graph:

| Module | Namespace | Content |
|---|---|---|
| core | `https://w3id.org/aio#` | water system, problem, data and modelling axes |
| requirements | `https://w3id.org/aio/requirements#` | what methods and objectives require |
| workflow | `https://w3id.org/aio/workflow#` | workflows, templates, roles |
| software | `https://w3id.org/aio/software#` | software and their modules |

Alignments to ENVO, SWEET, BFO, RO, SOSA, schema.org and I-ADOPT are in `ontology/aio-alignments.ttl`;
see [`ontology/README-modules.md`](ontology/README-modules.md).

## Architecture

```
ontology/   Turtle files of the modules (loaded into GraphDB, one named graph each)
graphdb/    GraphDB repository configuration and sample queries
backend/    FastAPI service: SPARQL queries (backend/queries/*.rq), recommendation engine, open data, geo layers
frontend/   React + TypeScript + Vite single-page app
```

## Running it

With Docker:

```
docker compose up --build
```

- portal: http://localhost:8080 (it reaches the API through its own server, at `/api`)
- API: http://localhost:8000 (OpenAPI docs at `/docs`)
- GraphDB: http://localhost:7200 (repository `aio`, loaded with the ontology modules on start)

The API and GraphDB answer on this PC only; the portal is open to the network.

To install it on a server, see [DEPLOY.md](DEPLOY.md).

### Earlier interfaces

- `main`: the current portal. A valley of water problems as the start page, one recommendation first,
  the open data explorer; the **Expert view** switch in the top bar shows method names, parameters and rule details.
- `previous-interface`: the simplified interface before the valley start page (one answer first).
- `classic-interface` (v0.10.0): the first interface, kept as it was.

To open an earlier one: `git switch previous-interface` (or `classic-interface`), then `docker compose up --build`.
`git switch main` returns to the current one.

### Sharing it in a workshop

Colleagues on the same network open `http://<your-PC-address>:8080` in their browser, with
nothing to install. On Windows:

1. Find the address: `ipconfig` (IPv4 address of the Wi-Fi or Ethernet adapter, e.g. 192.168.1.71).
2. Allow the portal through the firewall once (PowerShell as administrator):
   `New-NetFirewallRule -DisplayName "AIO portal workshop" -Direction Inbound -Protocol TCP -LocalPort 8080 -Action Allow`
   and remove it afterwards with `Remove-NetFirewallRule -DisplayName "AIO portal workshop"`.
3. Keep the PC awake and plugged in. Open each map layer once beforehand so the outlines are cached.

Some institutional networks block traffic between PCs: try it from a colleague's PC before the day.

For development, run GraphDB with Docker, then:

```
cd backend && python -m venv .venv && .venv/Scripts/pip install -r requirements.txt   # Linux/macOS: .venv/bin/pip
.venv/Scripts/uvicorn app.main:app --reload --port 8000
cd frontend && npm install && npm run dev
```

Backend tests: `cd backend && .venv/Scripts/python -m pytest -q`.

Geographic layers (Sandre river basins, IGN regions and departments, BD Topage watersheds) are fetched on first use and cached in `backend/cache/` (with Docker: the `geo-cache` volume, kept across rebuilds).

## Licence

- **Code** (backend, frontend, scripts): [MIT](LICENSE); what it covers is detailed in [NOTICE](NOTICE).
- **AIO ontology** (`ontology/*.ttl`): [CC BY 4.0](ontology/LICENSE), as declared in each module's header (`dct:license`).
- The partner logos remain the property of their owners; open data and map layers fetched at run time keep their own licences.

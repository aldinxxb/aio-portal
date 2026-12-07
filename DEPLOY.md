# Deploying the AIO portal on a server

A note for the IT team, to prepare the discussion on hosting the portal. It describes what runs,
what it needs, and the choices to make. The code is public: https://github.com/aldinxxb/aio-portal

## In short

- One command starts everything: `docker compose up -d --build` (Docker Engine with the Compose plugin).
- The portal is one web address. Only one port has to be reachable by users.
- It holds no user accounts and no personal data. The only stored data are the ontology database
  and a cache of map outlines.

## What runs

`docker-compose.yml` starts four containers:

| Container | Role | Port |
|---|---|---|
| `frontend` | nginx: serves the web app, and passes `/api/...` to the backend | `8080` → 80, open to the network |
| `backend` | the API (Python 3.13, FastAPI): recommendations, open data, map layers | `8000`, this machine only |
| `graphdb` | the database holding the AIO ontology ([GraphDB](https://graphdb.ontotext.com/) 10.8.0, free edition) | `7200`, this machine only |
| `graphdb-init` | runs once at start: creates the `aio` repository and loads `ontology/*.ttl`, then stops | none |

The browser only ever talks to `frontend`. It reaches the API through the same address, at `/api`,
so there is no cross-origin set-up to do. The database and the API stay unreachable from the network.

## Install

```
git clone https://github.com/aldinxxb/aio-portal.git
cd aio-portal
docker compose up -d --build
```

The first start takes a few minutes: images are downloaded and built, and the ontology is loaded.
The portal then answers on `http://<server>:8080`.

Check it:

- `docker compose ps`: `frontend`, `backend` and `graphdb` are running; `graphdb-init` exited with code 0.
- `curl http://localhost:8080/api/health` (or open the portal and pick a water problem).

## Update

When a new version is pushed to the `main` branch:

```
git pull
docker compose up -d --build
```

The database and the map cache are kept (they are Docker volumes). An ontology change is loaded
only into a new repository: to reload it, see "Reload the ontology" below.

## Points to decide together

### Address and HTTPS

The portal itself speaks plain HTTP on port 8080. For a public or institutional address, the usual set-up is
a reverse proxy (the institution's nginx, Apache, Traefik, Caddy…) with the domain name and the TLS certificate,
forwarding to `http://127.0.0.1:8080`.

- To keep 8080 off the network then, change its line in `docker-compose.yml` to `"127.0.0.1:8080:80"`.
- Long requests: the first display of a map layer is fetched from Sandre and simplified, which can take
  minutes. The portal's own nginx allows 600 s on `/api/`; the proxy in front should allow as much.
- The app is a single page, addressed with `#/...`: no rewrite rules are needed.

### Machine

A small virtual machine is enough: Linux, 2 vCPU, 4 GB of memory (GraphDB is the main user), about
10 GB of disk for the images, the database and the map cache. Load is light: a few people at a time.

### Network access from the server

- **At build time:** Docker Hub (images), the npm registry (`registry.npmjs.org`) and PyPI (`pypi.org`).
- **At run time,** for the map outlines, fetched once and then cached:
  `services.sandre.eaufrance.fr` (river basins and watersheds) and `cdn.jsdelivr.net`
  (simplified IGN boundaries of regions and departments).

If the server has no internet access at run time, the maps can be fetched elsewhere once and the
cache copied in (the `geo-cache` volume).

### Data and backups

| Volume | Contents | Backup |
|---|---|---|
| `graphdb-data` | the loaded ontology | not needed: rebuilt from `ontology/*.ttl` in the repository |
| `geo-cache` | map outlines from Sandre and IGN | optional: saves the first-time fetch |

Everything else comes from the repository. Nothing users do is stored on the server: a study lives in
its link (the address in the browser).

### Licences

- Code: MIT. Ontology: CC BY 4.0. See `LICENSE` and `NOTICE`.
- GraphDB free edition: free to use, under Ontotext's licence. Check that it suits the institution.
- Open data and map layers keep their own licences.

### Security

- No login, no user data, no upload. The API only reads the database.
- The GraphDB workbench (port 7200) can edit the database: keep it bound to `127.0.0.1` as it is.
- To keep the base images patched, rebuild now and then: `docker compose build --pull && docker compose up -d`.

## Operations

- Logs: `docker compose logs -f backend` (or `frontend`, `graphdb`).
- Restart: `docker compose restart`. The containers do not restart on their own after a reboot:
  add `restart: unless-stopped` to each service, or start the stack from a system service.
- Stop: `docker compose down` (the volumes are kept; `down -v` deletes them).

### Reload the ontology

`graphdb-init` loads the ontology only if the `aio` repository does not exist yet. After an ontology
change, delete the database volume and start again:

```
docker compose down
docker volume rm aio-portal_graphdb-data
docker compose up -d
```

## Versions

| Branch | What it is |
|---|---|
| `main` | the current portal, to deploy |
| `previous-interface` | the interface before the valley start page (one answer first) |
| `classic-interface` | the first interface (v0.10.0) |

## Questions and follow-up

Use the repository's **Issues** tab (https://github.com/aldinxxb/aio-portal/issues) for questions,
problems or requests about the deployment.

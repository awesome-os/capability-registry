# Awesome-OS Capability Registry

Zero-dependency native TypeScript (`erasableSyntaxOnly`) service providing the **Awesome-OS Capability Registry Search** web UI, JSON API, and **Awesome-OS Capability Mirrors** health dashboard across microarchitecture, embedded, and WASI tiers.

## Endpoints

- `GET /` — Dark-theme Awesome-OS Capability Registry Search UI (filter by query, tier, and architecture).
- `GET /mirrors` — Awesome-OS Capability Mirrors health dashboard (`10 / 10 synced`, `HEALTHY`).
- `GET /api/capabilities?q=&tier=&arch=` — JSON capability search API.
- `GET /api/mirrors` — JSON mirror health telemetry API.

## Commands

```bash
npm run build:prebuilt
npm test
npm start
```

## License

Apache-2.0 — Copyright 2027 AwesomeOs contributors.

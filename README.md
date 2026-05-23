# Aegis

Autonomous Emergency Ground Intelligence System. This repo currently contains a React/Vite Indoor GPS production surface for:

- full-screen Google Maps-style building search
- browser-location-centered outdoor map
- building selection and confirmation
- Gemini-backed source extraction after confirmation
- managed-agent progress derived from the current `BuildingBundle`
- route and 3D output only after a production bundle passes validation

## Getting Started

```bash
npm install
cp .env.example .env
npm run dev
```

Set your browser Maps key in `.env`:

```bash
VITE_GOOGLE_MAPS_API_KEY=your_google_maps_browser_key_here
VITE_GOOGLE_MAPS_MAP_ID=your_google_maps_map_id_here
VITE_GEMINI_API_KEY=your_gemini_browser_key_here
VITE_GEMINI_MODEL=gemini-2.5-flash
```

Open the local URL Vite prints.

`VITE_GOOGLE_MAPS_API_KEY` is required for production building search. `VITE_GEMINI_API_KEY` is required for source-backed extraction after a Google Places result is confirmed. Without Gemini, the runtime only accepts an explicitly imported production `BuildingBundle` JSON that passes schema and source-guard validation.

## Google Maps API

Enable these APIs in the same Google Cloud project:

- Maps JavaScript API
- Places API
- Places API (New)

## Checks

Run the build and test suite:

```bash
npm run check
```

## Ground Truth Benchmarks

The `insideout-3d` library includes a first executable SF benchmark:

- `sfMontgomeryStationGroundTruthBundle`: a compact Montgomery Street Station seed with OSM-backed entrances, levels, corridors, stairs, elevators, Muni/BART platform destinations, and BART official-map evidence.
- `sfMontgomeryStationGroundTruthBenchmark`: route cases for fastest non-accessible routing and elevator-only accessible routing.
- `sfGroundTruthDataOptions`: a ranked source list. Montgomery Station is the primary automated benchmark; Japan Center is the next POI-heavy candidate; SFO is kept as an official manual reference until an open graph/model export is confirmed; SF CityGML is exterior-only context.

Example comparison:

```ts
import {
  compareBundleToGroundTruth,
  sfMontgomeryStationGroundTruthBenchmark
} from "./src/insideout-3d";

const report = compareBundleToGroundTruth(finalGeneratedBundle, sfMontgomeryStationGroundTruthBenchmark);

if (!report.passed) {
  console.table(report.caseComparisons.map(({ caseId, score, issues }) => ({ caseId, score, issues: issues.join("; ") })));
}
```

Run only the ground-truth tests with:

```bash
npm run test -- groundTruth
```

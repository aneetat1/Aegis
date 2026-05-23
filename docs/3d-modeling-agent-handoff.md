# InsideOut 3D Modeling Handoff

This is the implementation contract between the managed-agent data swarm and the agent building the website 3D view.

Core rule: the 3D view should render a source-backed `BuildingBundle`; it should not browse, scrape, invent missing floors, or write ad hoc Three.js scene logic from model text. The model can extract and adjust geometry, but deterministic code owns validation, routing, floor stacking, and render primitives.

## What Is Already Prebuilt

The reusable 3D module lives in `src/insideout-3d`.

- `schema.ts`: strict `BuildingBundle` data contract and cross-reference validation.
- `templates.ts`: room/corridor/connector/barrier template constructors.
- `geometry.ts`: coordinate transforms, polygon utilities, centroids, bounds, and route-length helpers.
- `routing.ts`: deterministic Dijkstra route finder with accessibility and stair/escalator constraints.
- `scene.ts`: source-backed bundle-to-render-scene compiler.
- `modelPresets.ts`: prebuilt render/model presets for rooms, corridors, elevators, stairs, escalators, ramps, route lines, and labels.

The React view agent should import from:

```ts
import {
  compileBuildingScene,
  findRoute,
  TEMPLATE_LIBRARY,
  validateBuildingBundle,
  type BuildingBundle,
  type InsideOutScene
} from './insideout-3d';
```

## Data Flow

```txt
Source/vision/OSM agents
  -> normalized BuildingBundle
  -> validateBuildingBundle
  -> findRoute
  -> compileBuildingScene
  -> React Three Fiber / Three.js renderer
```

The model-facing extraction agents should output structured JSON matching `BuildingBundle`. The renderer should consume `InsideOutScene`, not raw model prose.

## Template Library

Use these templates before asking the model to invent new geometry.

| Template | Use when source shows | Required data | Accuracy rule |
| --- | --- | --- | --- |
| `floor.plate` | Floor outline, exterior footprint, or space bounds | polygon or derived bounds, elevation, floor height | Use traced floor outline first; derived bounds are acceptable with padding and uncertainty. |
| `space.rectangular_room` | Rectangular classroom, office, store, suite | width, depth, origin, rotation | Use only for bbox-like source geometry or clear rectangular rooms. |
| `space.l_shaped_room` | Concave room/store footprint | width, depth, cutout dimensions, origin, rotation | Use vertex tweaks to match the source; mark estimated cutouts as `inferred_adjusted`. |
| `space.open_area` | Lobby, atrium, food court, open common area | polygon | Render as floor fill, not full-height walls. |
| `corridor.straight` | Straight hallway/route channel | centerline and width, or polygon | Corridors drive routes; low-confidence corridors need uncertainty badges. |
| `corridor.elbow` | L-shaped hallway or corner turn | polygon or centerline segments | Keep corner graph nodes explicit for turn-by-turn directions. |
| `connector.elevator_shaft` | Elevator icon/room/lift label | levels, per-floor anchors, footprint | Mark accessible only if an elevator is source-backed. |
| `connector.stair_switchback` | Stair icon/stairwell | levels, per-floor anchors, footprint | Never include in accessible route mode. |
| `connector.escalator_run` | Escalator icon/moving stairs | levels, per-floor anchors, direction if known | Direction is unknown unless source says otherwise. |
| `connector.ramp_run` | Ramp/accessibility path | levels or grade, centerline, width | Mark accessible only when slope/accessibility source supports it. |
| `entrance.portal` | Exterior/interior entrance marker | floor, point, label | Align with official/photo evidence where available. |
| `barrier.wall_segment` | Wall, restricted edge, closed door | polyline, thickness | Barrier geometry should invalidate route edges crossing it in future verifier passes. |

Near-term additions worth building after the base renderer is connected:

- `door.opening`: graph transition through room/corridor walls.
- `room.repeated_stack`: same room geometry across many floors.
- `atrium.void`: vertical empty space through multiple floors.
- `corridor.curved`: curved mall/airport paths.
- `restroom.icon_cluster`: repeated amenity marker set.
- `mall.anchor_store`: large destination with multiple entrances.

## Bundle Fields The Data Agents Must Fill

Minimum useful bundle:

```ts
type MinimumUsefulBundle = {
  schemaVersion: 'insideout.bundle.v1';
  buildingIdentity: {
    name: string;
    sourceConfidence: number;
  };
  sourceRegistry: SourceRegistryItem[];
  floors: Floor[];
  spaces: Space[];
  walkableAreas: WalkableArea[];
  verticalConnectors: VerticalConnector[];
  routeGraph: RouteGraph;
  uncertainties: Uncertainty[];
};
```

Critical accuracy fields:

- `sourceIds`: every rendered object should point at one or more sources.
- `evidence`: source page/artifact/confidence notes when known.
- `confidence`: 0 to 1 confidence per object.
- `accuracy`: `source_traced`, `source_aligned`, `inferred_adjusted`, or `template_estimate`.
- `uncertainties`: anything that the 3D view should badge, dim, block, or ask the user to confirm.

## Coordinate Contract

Use meters whenever possible. If the source is a floor-plan image, the data agents can emit source pixel coordinates, but each floor must define:

```json
{
  "coordinateSystem": {
    "units": "source_pixels",
    "metersPerUnit": 0.05,
    "origin": [120, 880],
    "rotationDegrees": -8,
    "yAxis": "down"
  }
}
```

The scene compiler converts those points into world meters. Three.js/R3F should treat:

- `x`: horizontal plan X in meters.
- `y`: vertical elevation in meters.
- `z`: horizontal plan Y/depth in meters.

Do not manually flip or rotate coordinates in the renderer. If alignment is wrong, fix the floor `coordinateSystem` in the bundle.

## Confidence Rendering Rules

Recommended UI treatment:

- `confidence >= 0.85`: normal rendering.
- `0.70 <= confidence < 0.85`: render normally with subtle uncertainty badge or outline.
- `confidence < 0.70`: render dim/translucent and include in the uncertainty panel.
- `severity: blocking`: do not route through it.

Low-confidence hallway inference belongs in `uncertainties`; route-critical uncertainty should block or visibly qualify the affected route.

## React/R3F Rendering Guidance

The 3D view should render from `InsideOutScene`.

Suggested primitive mapping:

- `scene.floors`: extruded slab meshes.
- `scene.spaces`: extruded polygons; low wall blocks for corridors/open areas.
- `scene.walkableAreas`: flat tinted surfaces above slabs.
- `scene.barriers`: raised line meshes or thin wall boxes.
- `scene.connectors`: elevator shafts, stair blocks, escalator/ramp surfaces.
- `scene.labels`: text sprites or HTML labels, hidden/decluttered by zoom level.
- `scene.graphEdges`: debug-only graph overlay.
- `scene.routes`: highlighted route tube/line.
- `scene.uncertainties`: badges, outline color, or side-panel rows.

The current app also includes a zero-dependency isometric canvas preview in `src/components/IndoorModelPreview.tsx`. It renders from `InsideOutScene`, supports pointer panning and wheel zoom, and uses the same prebuilt model preset registry.

For performance, use `scene.instancingGroups`. If `shouldInstance` is true for a repeated primitive group, render it through `THREE.InstancedMesh` or an R3F instancing helper instead of one mesh per room/label. Three.js documents `InstancedMesh` as the way to reduce draw calls for many objects with the same geometry/material.

If swapping the canvas preview to WebGL, use React-18-compatible packages:

```bash
npm install three@0.184.0 @react-three/fiber@8.18.0 @react-three/drei@9.122.0
```

Do not install `@react-three/fiber@9.x` while this app is on React 18; the latest 9.x line currently expects React 19.

## Verification Checklist For The 3D View Agent

Run these before calling the 3D model accurate:

1. `npm run check`
2. Confirm `validateBuildingBundle(bundle)` has no `error` issues.
3. Confirm route mode:
   - fastest route may use stairs/escalators.
   - accessible route does not use stairs/escalators and only uses accessible edges.
4. Confirm every visible room/store label comes from `label` or `ref`, not renderer-generated text.
5. Confirm all floor elevations are read from `floor.elevationM`.
6. Confirm no renderer-side coordinate flip/rotation is added.
7. Confirm low-confidence objects show visible uncertainty treatment.
8. For large buildings, inspect `scene.stats.estimatedStaticDrawCalls` and `scene.instancingGroups`.

Current automated coverage:

- Template geometry and vertex tweaking.
- Bundle validation and broken graph endpoint detection.
- Accessible route using elevator instead of stairs.
- Multi-floor route elevation.
- Instancing hints for many repeated rooms.

## Source Basis

This split follows the current project architecture doc: `InsideOut_Managed_Agents_Data_Architecture.docx` says the 3D model coding agent should receive one normalized, source-backed building bundle and render only what that bundle supports.

External references checked on May 23, 2026:

- OGC IndoorGML 2.0 describes indoor navigation around spaces, semantic properties, connectivity, and logical/metric navigation networks: https://www.ogc.org/announcement/ogc-publishes-indoorgml-2-0-part-1-conceptual-model-standard/
- OSM Simple Indoor Tagging models floors, room refs/names, corridors, walls, doors, elevators, stairs, and escalators: https://wiki.openstreetmap.org/wiki/Simple_Indoor_Tagging
- Three.js `InstancedMesh` is appropriate for repeated same-geometry/same-material objects to reduce draw calls: https://threejs.org/docs/api/en/objects/InstancedMesh

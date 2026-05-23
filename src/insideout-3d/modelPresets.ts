import type { ConnectorPrimitive, SpacePrimitive } from "./scene.js";
import type { SpaceType, VerticalConnector } from "./schema.js";

export type ModelPresetSource = "canvas_builtin" | "three_primitive" | "drei_helper" | "gltf_ready";

export interface ModelPreset {
  id: string;
  label: string;
  source: ModelPresetSource;
  geometry: "extruded_polygon" | "flat_polygon" | "shaft" | "stacked_steps" | "sloped_run" | "line_tube" | "billboard";
  appliesTo: string[];
  rendererHint: string;
  swapGuidance: string;
}

export const MODEL_PRESETS: Record<string, ModelPreset> = {
  "floor.source-backed-slab": {
    id: "floor.source-backed-slab",
    label: "Source-backed floor slab",
    source: "canvas_builtin",
    geometry: "extruded_polygon",
    appliesTo: ["floor.plate"],
    rendererHint: "Extrude the floor polygon with a thin slab and transparent neutral material.",
    swapGuidance: "In a Three.js renderer, replace with ExtrudeGeometry using the same floor polygon and slab thickness."
  },
  "space.room-block": {
    id: "space.room-block",
    label: "Room/store block",
    source: "canvas_builtin",
    geometry: "extruded_polygon",
    appliesTo: ["room", "store", "service", "restroom", "restricted", "unknown"],
    rendererHint: "Extrude the source polygon to a low architectural volume; draw low-confidence geometry translucent.",
    swapGuidance: "Can be swapped for a Three.js ExtrudeGeometry mesh or an instanced room mesh when shapes repeat."
  },
  "space.walkable-strip": {
    id: "space.walkable-strip",
    label: "Walkable corridor strip",
    source: "canvas_builtin",
    geometry: "flat_polygon",
    appliesTo: ["corridor", "lobby", "open_area", "entrance_zone"],
    rendererHint: "Render as a low, tinted surface so route lines remain readable.",
    swapGuidance: "Can be swapped for a materialized R3F mesh with the same polygon and a route-safe material."
  },
  "connector.elevator-glass-shaft": {
    id: "connector.elevator-glass-shaft",
    label: "Elevator shaft",
    source: "canvas_builtin",
    geometry: "shaft",
    appliesTo: ["elevator"],
    rendererHint: "Draw vertical shaft between per-floor anchors with door markers at each floor.",
    swapGuidance: "Can be swapped for a GLTF elevator cabin/shaft model anchored to connector.floorAnchors."
  },
  "connector.switchback-stairs": {
    id: "connector.switchback-stairs",
    label: "Switchback stairs",
    source: "canvas_builtin",
    geometry: "stacked_steps",
    appliesTo: ["stairs"],
    rendererHint: "Draw stacked step marks and a vertical transition line; never mark as accessible without source support.",
    swapGuidance: "Can be swapped for a prebuilt stair GLTF or repeated step InstancedMesh."
  },
  "connector.escalator-run": {
    id: "connector.escalator-run",
    label: "Escalator run",
    source: "canvas_builtin",
    geometry: "sloped_run",
    appliesTo: ["escalator"],
    rendererHint: "Draw a sloped run with a direction-neutral treatment unless source data specifies direction.",
    swapGuidance: "Can be swapped for a GLTF escalator or sloped belt mesh."
  },
  "connector.access-ramp": {
    id: "connector.access-ramp",
    label: "Access ramp",
    source: "canvas_builtin",
    geometry: "sloped_run",
    appliesTo: ["ramp"],
    rendererHint: "Draw a green sloped run only when accessibility evidence supports it.",
    swapGuidance: "Can be swapped for a sloped PlaneGeometry/ExtrudeGeometry surface."
  },
  "route.active-tube": {
    id: "route.active-tube",
    label: "Active route tube",
    source: "drei_helper",
    geometry: "line_tube",
    appliesTo: ["route.active"],
    rendererHint: "Draw above all geometry with a high-contrast, source-backed route material.",
    swapGuidance: "In R3F, use Drei Line or TubeGeometry over the compiled route points."
  },
  "label.billboard": {
    id: "label.billboard",
    label: "Room label billboard",
    source: "drei_helper",
    geometry: "billboard",
    appliesTo: ["label.text"],
    rendererHint: "Draw labels at compiled label positions and declutter when zoomed out.",
    swapGuidance: "In R3F, use Drei Text/Html with distance-based visibility."
  }
};

export function modelPresetForSpace(space: Pick<SpacePrimitive, "type">): ModelPreset {
  return MODEL_PRESETS[isWalkableSpaceType(space.type) ? "space.walkable-strip" : "space.room-block"];
}

export function modelPresetForConnector(connector: Pick<ConnectorPrimitive, "kind">): ModelPreset {
  const presetIdByKind: Record<VerticalConnector["kind"], string> = {
    elevator: "connector.elevator-glass-shaft",
    stairs: "connector.switchback-stairs",
    escalator: "connector.escalator-run",
    ramp: "connector.access-ramp"
  };
  return MODEL_PRESETS[presetIdByKind[connector.kind]];
}

export function modelPresetForMaterialKey(materialKey: string): ModelPreset | undefined {
  return Object.values(MODEL_PRESETS).find((preset) => preset.appliesTo.includes(materialKey));
}

function isWalkableSpaceType(type: SpaceType): boolean {
  return type === "corridor" || type === "lobby" || type === "open_area" || type === "entrance_zone";
}

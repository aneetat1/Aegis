import type { EvidenceRef, Space, SpaceType, VerticalConnector, WallOrBarrier, WalkableArea } from "./schema.js";
import type { Vec2 } from "./geometry.js";
import { lShapePolygon, polylineToThinPolygon, rectanglePolygon, transformLocalPolygon } from "./geometry.js";

export type TemplateId =
  | "floor.plate"
  | "space.rectangular_room"
  | "space.l_shaped_room"
  | "space.open_area"
  | "corridor.straight"
  | "corridor.elbow"
  | "connector.elevator_shaft"
  | "connector.stair_switchback"
  | "connector.escalator_run"
  | "connector.ramp_run"
  | "entrance.portal"
  | "barrier.wall_segment";

export interface TemplateDefinition {
  id: TemplateId;
  label: string;
  expectedSourceObjects: string[];
  requiredDimensions: string[];
  accuracyNotes: string;
  rendererNotes: string;
}

export const TEMPLATE_LIBRARY: Record<TemplateId, TemplateDefinition> = {
  "floor.plate": {
    id: "floor.plate",
    label: "Floor plate",
    expectedSourceObjects: ["exterior footprint", "floor outline", "walkable area bounds"],
    requiredDimensions: ["polygon or bbox", "elevationM", "floorHeightM"],
    accuracyNotes: "Use traced floor outlines when available; otherwise compute from all source-backed spaces plus padding.",
    rendererNotes: "Render as a thin slab below rooms; keep transparent when stacking floors."
  },
  "space.rectangular_room": {
    id: "space.rectangular_room",
    label: "Rectangular room/store",
    expectedSourceObjects: ["room polygon", "store footprint", "OCR room label"],
    requiredDimensions: ["widthM", "depthM", "origin", "rotationDegrees"],
    accuracyNotes: "Prefer source-traced polygons. Use this template only when the source gives bbox-like geometry.",
    rendererNotes: "Extrude as a low wall block or translucent room volume with the label anchored at centroid."
  },
  "space.l_shaped_room": {
    id: "space.l_shaped_room",
    label: "L-shaped room/store",
    expectedSourceObjects: ["concave room footprint", "store outline"],
    requiredDimensions: ["widthM", "depthM", "cutoutWidthM", "cutoutDepthM", "origin", "rotationDegrees"],
    accuracyNotes: "Use vertex tweaks to match image evidence. Mark as inferred_adjusted if the cutout is estimated.",
    rendererNotes: "Extrude as a single polygon; avoid decomposing into two overlapping rectangles."
  },
  "space.open_area": {
    id: "space.open_area",
    label: "Open area/lobby",
    expectedSourceObjects: ["atrium", "lobby", "common area", "food court"],
    requiredDimensions: ["polygon"],
    accuracyNotes: "Open areas may not have walls. Keep walkability separate from visual footprint.",
    rendererNotes: "Render as tinted floor fill, not a full-height block."
  },
  "corridor.straight": {
    id: "corridor.straight",
    label: "Straight corridor",
    expectedSourceObjects: ["corridor centerline", "hallway polygon"],
    requiredDimensions: ["centerline", "widthM"],
    accuracyNotes: "Corridors drive routes; do not infer through rooms unless verifier approves.",
    rendererNotes: "Render as low floor strip and route-safe area."
  },
  "corridor.elbow": {
    id: "corridor.elbow",
    label: "Elbow corridor",
    expectedSourceObjects: ["L-shaped hallway", "corner corridor"],
    requiredDimensions: ["polygon or two centerline segments", "widthM"],
    accuracyNotes: "Keep corner nodes explicit so directions can say turn left/right.",
    rendererNotes: "Render as a single walkable polygon with visible corner graph node."
  },
  "connector.elevator_shaft": {
    id: "connector.elevator_shaft",
    label: "Elevator shaft",
    expectedSourceObjects: ["elevator icon", "elevator room", "lift label"],
    requiredDimensions: ["levelsConnected", "floorAnchors", "footprint"],
    accuracyNotes: "Accessible by default only when the source confirms elevator use; otherwise require verifier note.",
    rendererNotes: "Render vertical translucent shaft plus per-floor door markers."
  },
  "connector.stair_switchback": {
    id: "connector.stair_switchback",
    label: "Switchback stairs",
    expectedSourceObjects: ["stairs icon", "stairwell footprint"],
    requiredDimensions: ["levelsConnected", "floorAnchors", "footprint"],
    accuracyNotes: "Never use as accessible route unless a ramp/chairlift source explicitly says so.",
    rendererNotes: "Render stair block with diagonal treads or icon; route edge should show vertical transition."
  },
  "connector.escalator_run": {
    id: "connector.escalator_run",
    label: "Escalator",
    expectedSourceObjects: ["escalator icon", "moving stairs label"],
    requiredDimensions: ["levelsConnected", "floorAnchors", "direction optional"],
    accuracyNotes: "Escalator direction can be time-dependent; treat direction as unknown unless source says otherwise.",
    rendererNotes: "Render sloped strip between floor elevations; avoid using for wheelchair routes."
  },
  "connector.ramp_run": {
    id: "connector.ramp_run",
    label: "Ramp",
    expectedSourceObjects: ["ramp label", "accessibility map"],
    requiredDimensions: ["levelsConnected or grade", "centerline", "widthM"],
    accuracyNotes: "Only mark accessible when slope/access source supports it.",
    rendererNotes: "Render as sloped walkable surface."
  },
  "entrance.portal": {
    id: "entrance.portal",
    label: "Building entrance",
    expectedSourceObjects: ["entrance icon", "door marker", "official address/photo"],
    requiredDimensions: ["floorId", "point", "label"],
    accuracyNotes: "Align with exterior/photo evidence when possible; otherwise mark as inferred.",
    rendererNotes: "Render doorway marker and make it selectable as a route start."
  },
  "barrier.wall_segment": {
    id: "barrier.wall_segment",
    label: "Wall/barrier segment",
    expectedSourceObjects: ["wall line", "restricted boundary", "closed door"],
    requiredDimensions: ["polyline", "thicknessM"],
    accuracyNotes: "Barrier geometry prevents route edges from being trusted across it.",
    rendererNotes: "Render as thin raised line; color restricted barriers differently from normal walls."
  }
};

export interface SpaceTemplateInput {
  id: string;
  floorId: string;
  templateId: Extract<TemplateId, "space.rectangular_room" | "space.l_shaped_room" | "space.open_area" | "corridor.straight" | "corridor.elbow">;
  type: SpaceType;
  origin: Vec2;
  rotationDegrees?: number;
  widthM?: number;
  depthM?: number;
  cutoutWidthM?: number;
  cutoutDepthM?: number;
  polygon?: readonly Vec2[];
  centerline?: readonly Vec2[];
  corridorWidthM?: number;
  vertexTweaksM?: readonly Vec2[];
  label?: string;
  ref?: string;
  confidence: number;
  sourceIds?: string[];
  evidence?: EvidenceRef[];
  accuracy?: Space["accuracy"];
}

export function createSpaceFromTemplate(input: SpaceTemplateInput): Space {
  const localPolygon = buildSpaceLocalPolygon(input);
  return {
    id: input.id,
    floorId: input.floorId,
    type: input.type,
    label: input.label,
    ref: input.ref,
    polygon: clonePolygon(transformLocalPolygon(localPolygon, input.origin, input.rotationDegrees ?? 0, input.vertexTweaksM)),
    heightM: defaultHeightForSpace(input.type),
    templateId: input.templateId,
    accuracy: input.accuracy ?? "template_estimate",
    sourceIds: input.sourceIds ?? [],
    evidence: input.evidence ?? [],
    confidence: input.confidence
  };
}

export interface WalkableTemplateInput {
  id: string;
  floorId: string;
  templateId: Extract<TemplateId, "corridor.straight" | "corridor.elbow" | "space.open_area">;
  polygon?: readonly Vec2[];
  centerline?: readonly Vec2[];
  widthM?: number;
  confidence: number;
  evidence?: EvidenceRef[];
}

export function createWalkableAreaFromTemplate(input: WalkableTemplateInput): WalkableArea {
  const polygon = input.polygon ? [...input.polygon] : polylineToThinPolygon(input.centerline ?? [], input.widthM ?? 2.4);
  return {
    id: input.id,
    floorId: input.floorId,
    type: input.templateId === "space.open_area" ? "open_area" : "corridor",
    polygon: clonePolygon(polygon),
    pathCenterline: input.centerline ? clonePolygon(input.centerline) : undefined,
    evidence: input.evidence ?? [],
    confidence: input.confidence
  };
}

export interface ConnectorTemplateInput {
  id: string;
  kind: VerticalConnector["kind"];
  label?: string;
  levelsConnected: string[];
  floorAnchors: VerticalConnector["floorAnchors"];
  footprint?: readonly Vec2[];
  isAccessible?: boolean;
  confidence: number;
  evidence?: EvidenceRef[];
}

export function createVerticalConnectorFromTemplate(input: ConnectorTemplateInput): VerticalConnector {
  return {
    id: input.id,
    kind: input.kind,
    label: input.label,
    levelsConnected: input.levelsConnected,
    floorAnchors: input.floorAnchors,
    footprint: input.footprint ? clonePolygon(input.footprint) : undefined,
    isAccessible: input.isAccessible ?? input.kind === "elevator",
    evidence: input.evidence ?? [],
    confidence: input.confidence
  };
}

export interface BarrierTemplateInput {
  id: string;
  floorId: string;
  polyline: readonly Vec2[];
  thicknessM?: number;
  confidence: number;
  evidence?: EvidenceRef[];
}

export function createWallBarrierFromTemplate(input: BarrierTemplateInput): WallOrBarrier {
  return {
    id: input.id,
    floorId: input.floorId,
    kind: "wall",
    polyline: clonePolygon(input.polyline),
    thicknessM: input.thicknessM ?? 0.16,
    evidence: input.evidence ?? [],
    confidence: input.confidence
  };
}

function buildSpaceLocalPolygon(input: SpaceTemplateInput): Vec2[] {
  if (input.polygon) {
    return [...input.polygon];
  }

  switch (input.templateId) {
    case "space.rectangular_room":
    case "space.open_area":
      requireDimensions(input, ["widthM", "depthM"]);
      return rectanglePolygon(input.widthM!, input.depthM!);
    case "space.l_shaped_room":
      requireDimensions(input, ["widthM", "depthM", "cutoutWidthM", "cutoutDepthM"]);
      return lShapePolygon(input.widthM!, input.depthM!, input.cutoutWidthM!, input.cutoutDepthM!);
    case "corridor.straight":
    case "corridor.elbow":
      if (!input.centerline || input.centerline.length < 2) {
        requireDimensions(input, ["widthM", "depthM"]);
        return rectanglePolygon(input.widthM!, input.depthM!);
      }
      return polylineToThinPolygon(input.centerline, input.corridorWidthM ?? 2.4);
    default:
      throw new Error(`Unsupported space template ${input.templateId}`);
  }
}

function requireDimensions(input: SpaceTemplateInput, keys: (keyof SpaceTemplateInput)[]): void {
  for (const key of keys) {
    if (typeof input[key] !== "number") {
      throw new Error(`${input.templateId} requires ${String(key)}`);
    }
  }
}

function clonePolygon(polygon: readonly Vec2[]): [number, number][] {
  return polygon.map((point): [number, number] => [point[0], point[1]]);
}

function defaultHeightForSpace(type: SpaceType): number {
  switch (type) {
    case "corridor":
    case "open_area":
    case "lobby":
    case "entrance_zone":
      return 0.08;
    case "stairs":
    case "elevator":
    case "escalator":
      return 2.6;
    default:
      return 2.8;
  }
}

import type { BuildingBundle, Floor, RouteEdge, RouteNode, Space, Uncertainty, VerticalConnector, WallOrBarrier, WalkableArea } from "./schema.js";
import type { Vec2, Vec3 } from "./geometry.js";
import {
  asVec3,
  boundsForPolygons,
  inflateBounds,
  normalizePolygonWinding,
  polygonArea,
  polygonCentroid,
  toWorldPoint,
  toWorldPolygon
} from "./geometry.js";
import { routeNodesFromIds, type RouteResult } from "./routing.js";
import { validateBuildingBundle, type ValidationIssue } from "./schema.js";

export interface CompileSceneOptions {
  route?: RouteResult;
  floorPaddingM?: number;
  instancingThreshold?: number;
}

export interface SceneMaterial {
  key: string;
  color: string;
  opacity: number;
  metalness?: number;
  roughness?: number;
}

export interface FloorPlatePrimitive {
  id: string;
  floorId: string;
  levelRef: string;
  polygon: Vec2[];
  elevationM: number;
  thicknessM: number;
  materialKey: string;
  confidence: number;
}

export interface SpacePrimitive {
  id: string;
  floorId: string;
  sourceObjectId: string;
  type: Space["type"];
  label?: string;
  ref?: string;
  polygon: Vec2[];
  centroid: Vec2;
  elevationM: number;
  heightM: number;
  areaM2: number;
  materialKey: string;
  confidence: number;
  accuracy: Space["accuracy"];
  evidenceSourceIds: string[];
}

export interface WalkablePrimitive {
  id: string;
  floorId: string;
  polygon: Vec2[];
  pathCenterline?: Vec2[];
  elevationM: number;
  materialKey: string;
  confidence: number;
}

export interface BarrierPrimitive {
  id: string;
  floorId: string;
  points: Vec3[];
  thicknessM: number;
  materialKey: string;
  confidence: number;
}

export interface ConnectorPrimitive {
  id: string;
  kind: VerticalConnector["kind"];
  label?: string;
  anchors: Array<{ floorId: string; point: Vec3 }>;
  footprint?: Vec2[];
  materialKey: string;
  isAccessible: boolean;
  confidence: number;
}

export interface LabelPrimitive {
  id: string;
  floorId: string;
  sourceObjectId: string;
  text: string;
  position: Vec3;
  confidence: number;
  materialKey: string;
}

export interface GraphEdgePrimitive {
  id: string;
  kind: RouteEdge["kind"];
  from: Vec3;
  to: Vec3;
  materialKey: string;
  accessible: boolean;
  confidence: number;
}

export interface RoutePrimitive {
  id: string;
  points: Vec3[];
  nodeIds: string[];
  edgeIds: string[];
  materialKey: string;
  distanceM: number;
  accessible: boolean;
}

export interface UncertaintyPrimitive {
  id: string;
  objectId?: string;
  severity: Uncertainty["severity"];
  issue: string;
  materialKey: string;
  recommendedTreatment: Uncertainty["recommendedTreatment"];
}

export interface InstancingGroup {
  key: string;
  primitiveKind: "space" | "label" | "connector" | "barrier";
  count: number;
  shouldInstance: boolean;
}

export interface InsideOutScene {
  schemaVersion: "insideout.scene.v1";
  buildingName: string;
  materials: SceneMaterial[];
  floors: FloorPlatePrimitive[];
  spaces: SpacePrimitive[];
  walkableAreas: WalkablePrimitive[];
  barriers: BarrierPrimitive[];
  connectors: ConnectorPrimitive[];
  labels: LabelPrimitive[];
  graphEdges: GraphEdgePrimitive[];
  routes: RoutePrimitive[];
  uncertainties: UncertaintyPrimitive[];
  instancingGroups: InstancingGroup[];
  validationIssues: ValidationIssue[];
  stats: {
    floorCount: number;
    spaceCount: number;
    graphNodeCount: number;
    graphEdgeCount: number;
    estimatedStaticDrawCalls: number;
    lowConfidencePrimitiveCount: number;
  };
}

const MATERIALS: SceneMaterial[] = [
  { key: "floor.slab", color: "#d8dde3", opacity: 0.46, roughness: 0.82 },
  { key: "space.room", color: "#8bb9d9", opacity: 0.72, roughness: 0.7 },
  { key: "space.store", color: "#a5c882", opacity: 0.76, roughness: 0.68 },
  { key: "space.corridor", color: "#f1d48b", opacity: 0.45, roughness: 0.85 },
  { key: "space.open", color: "#d9c9f2", opacity: 0.38, roughness: 0.86 },
  { key: "space.restricted", color: "#c5605d", opacity: 0.52, roughness: 0.75 },
  { key: "connector.elevator", color: "#4f7cff", opacity: 0.82, roughness: 0.45 },
  { key: "connector.stairs", color: "#6d7782", opacity: 0.82, roughness: 0.7 },
  { key: "connector.escalator", color: "#8a6edb", opacity: 0.82, roughness: 0.58 },
  { key: "connector.ramp", color: "#4cae74", opacity: 0.82, roughness: 0.58 },
  { key: "barrier.wall", color: "#2c3440", opacity: 0.9, roughness: 0.9 },
  { key: "graph.edge", color: "#5f6b7a", opacity: 0.25, roughness: 0.8 },
  { key: "route.active", color: "#ff5c35", opacity: 1, roughness: 0.35 },
  { key: "label.text", color: "#17202a", opacity: 1, roughness: 0.5 },
  { key: "uncertainty.warning", color: "#f0a202", opacity: 0.8, roughness: 0.6 },
  { key: "uncertainty.blocking", color: "#d7263d", opacity: 0.86, roughness: 0.6 }
];

export function compileBuildingScene(input: unknown, options: CompileSceneOptions = {}): InsideOutScene {
  const validation = validateBuildingBundle(input);
  if (!validation.bundle) {
    throw new Error(`Cannot compile invalid bundle: ${validation.issues.map((issue) => issue.message).join("; ")}`);
  }
  const bundle = validation.bundle;
  const errors = validation.issues.filter((issue) => issue.severity === "error");
  if (errors.length > 0) {
    throw new Error(`Cannot compile bundle with validation errors: ${errors.map((issue) => issue.message).join("; ")}`);
  }

  const floorById = new Map(bundle.floors.map((floor) => [floor.id, floor]));
  const nodeById = new Map(bundle.routeGraph.nodes.map((node) => [node.id, node]));
  const edgeById = new Map(bundle.routeGraph.edges.map((edge) => [edge.id, edge]));
  const floorPlates = compileFloorPlates(bundle, options.floorPaddingM ?? 2);
  const spaces = bundle.spaces.map((space) => compileSpace(space, getFloor(floorById, space.floorId)));
  const walkableAreas = bundle.walkableAreas.map((area) => compileWalkableArea(area, getFloor(floorById, area.floorId)));
  const barriers = bundle.wallsOrBarriers.map((barrier) => compileBarrier(barrier, getFloor(floorById, barrier.floorId)));
  const connectors = bundle.verticalConnectors.map((connector) => compileConnector(connector, floorById));
  const labels = compileLabels(spaces);
  const graphEdges = bundle.routeGraph.edges.map((edge) => compileGraphEdge(edge, nodeById, floorById));
  const routes = options.route && !options.route.blocked ? [compileRoute(bundle, options.route, nodeById, edgeById, floorById)] : [];
  const uncertainties = bundle.uncertainties.map((uncertainty) => ({
    id: uncertainty.id,
    objectId: uncertainty.objectId,
    severity: uncertainty.severity,
    issue: uncertainty.issue,
    materialKey: uncertainty.severity === "blocking" ? "uncertainty.blocking" : "uncertainty.warning",
    recommendedTreatment: uncertainty.recommendedTreatment
  }));
  const instancingGroups = buildInstancingGroups(spaces, barriers, connectors, labels, options.instancingThreshold ?? 25);

  return {
    schemaVersion: "insideout.scene.v1",
    buildingName: bundle.buildingIdentity.name,
    materials: MATERIALS,
    floors: floorPlates,
    spaces,
    walkableAreas,
    barriers,
    connectors,
    labels,
    graphEdges,
    routes,
    uncertainties,
    instancingGroups,
    validationIssues: validation.issues,
    stats: {
      floorCount: bundle.floors.length,
      spaceCount: bundle.spaces.length,
      graphNodeCount: bundle.routeGraph.nodes.length,
      graphEdgeCount: bundle.routeGraph.edges.length,
      estimatedStaticDrawCalls: estimateDrawCalls(instancingGroups, spaces.length + barriers.length + connectors.length + labels.length + floorPlates.length + walkableAreas.length + graphEdges.length + routes.length),
      lowConfidencePrimitiveCount: countLowConfidence([...spaces, ...walkableAreas, ...barriers, ...connectors])
    }
  };
}

function compileFloorPlates(bundle: BuildingBundle, paddingM: number): FloorPlatePrimitive[] {
  const spacesByFloor = new Map<string, Space[]>();
  for (const space of bundle.spaces) {
    spacesByFloor.set(space.floorId, [...(spacesByFloor.get(space.floorId) ?? []), space]);
  }

  return bundle.floors.map((floor) => {
    const polygon = floor.footprint
      ? toWorldPolygon(floor.footprint, floor.coordinateSystem)
      : floorPlateFromSpaces(floor, spacesByFloor.get(floor.id) ?? [], paddingM);
    return {
      id: `floor:${floor.id}`,
      floorId: floor.id,
      levelRef: floor.levelRef,
      polygon: normalizePolygonWinding(polygon, "counterclockwise"),
      elevationM: floor.elevationM,
      thicknessM: floor.slabThicknessM,
      materialKey: "floor.slab",
      confidence: floor.confidence
    };
  });
}

function floorPlateFromSpaces(floor: Floor, spaces: Space[], paddingM: number): Vec2[] {
  const polygons = spaces.map((space) => toWorldPolygon(space.polygon, floor.coordinateSystem));
  return inflateBounds(boundsForPolygons(polygons), paddingM);
}

function compileSpace(space: Space, floor: Floor): SpacePrimitive {
  const polygon = normalizePolygonWinding(toWorldPolygon(space.polygon, floor.coordinateSystem), "counterclockwise");
  const centroid = space.centroid ? toWorldPoint(space.centroid, floor.coordinateSystem) : polygonCentroid(polygon);
  return {
    id: `space:${space.id}`,
    floorId: space.floorId,
    sourceObjectId: space.id,
    type: space.type,
    label: space.label,
    ref: space.ref,
    polygon,
    centroid,
    elevationM: floor.elevationM,
    heightM: space.heightM ?? defaultHeightForSpace(space.type, floor.floorHeightM),
    areaM2: polygonArea(polygon),
    materialKey: materialForSpace(space),
    confidence: space.confidence,
    accuracy: space.accuracy,
    evidenceSourceIds: [...new Set([...space.sourceIds, ...space.evidence.map((item) => item.sourceId)])]
  };
}

function compileWalkableArea(area: WalkableArea, floor: Floor): WalkablePrimitive {
  return {
    id: `walkable:${area.id}`,
    floorId: area.floorId,
    polygon: normalizePolygonWinding(toWorldPolygon(area.polygon, floor.coordinateSystem), "counterclockwise"),
    pathCenterline: area.pathCenterline?.map((point) => toWorldPoint(point, floor.coordinateSystem)),
    elevationM: floor.elevationM + 0.025,
    materialKey: "space.corridor",
    confidence: area.confidence
  };
}

function compileBarrier(barrier: WallOrBarrier, floor: Floor): BarrierPrimitive {
  return {
    id: `barrier:${barrier.id}`,
    floorId: barrier.floorId,
    points: barrier.polyline.map((point) => asVec3(toWorldPoint(point, floor.coordinateSystem), floor.elevationM + 1.1)),
    thicknessM: barrier.thicknessM,
    materialKey: "barrier.wall",
    confidence: barrier.confidence
  };
}

function compileConnector(connector: VerticalConnector, floorById: Map<string, Floor>): ConnectorPrimitive {
  return {
    id: `connector:${connector.id}`,
    kind: connector.kind,
    label: connector.label,
    anchors: connector.floorAnchors.map((anchor) => {
      const floor = getFloor(floorById, anchor.floorId);
      return {
        floorId: anchor.floorId,
        point: asVec3(toWorldPoint(anchor.point, floor.coordinateSystem), floor.elevationM + 0.12)
      };
    }),
    footprint: connector.footprint ? toWorldPolygon(connector.footprint, getFloor(floorById, connector.floorAnchors[0].floorId).coordinateSystem) : undefined,
    materialKey: materialForConnector(connector.kind),
    isAccessible: connector.isAccessible,
    confidence: connector.confidence
  };
}

function compileLabels(spaces: SpacePrimitive[]): LabelPrimitive[] {
  return spaces
    .filter((space) => space.label || space.ref)
    .map((space) => ({
      id: `label:${space.sourceObjectId}`,
      floorId: space.floorId,
      sourceObjectId: space.sourceObjectId,
      text: space.ref ? `${space.ref}${space.label && space.label !== space.ref ? ` ${space.label}` : ""}` : space.label!,
      position: asVec3(space.centroid, space.elevationM + Math.min(space.heightM + 0.3, 3.4)),
      confidence: space.confidence,
      materialKey: "label.text"
    }));
}

function compileGraphEdge(edge: RouteEdge, nodeById: Map<string, RouteNode>, floorById: Map<string, Floor>): GraphEdgePrimitive {
  const from = getNode(nodeById, edge.from);
  const to = getNode(nodeById, edge.to);
  return {
    id: `graphEdge:${edge.id}`,
    kind: edge.kind,
    from: pointForNode(from, floorById, 0.18),
    to: pointForNode(to, floorById, 0.18),
    materialKey: "graph.edge",
    accessible: edge.accessible,
    confidence: edge.confidence
  };
}

function compileRoute(bundle: BuildingBundle, route: RouteResult, nodeById: Map<string, RouteNode>, edgeById: Map<string, RouteEdge>, floorById: Map<string, Floor>): RoutePrimitive {
  const nodes = routeNodesFromIds(bundle, route.nodeIds);
  return {
    id: "route:active",
    points: nodes.map((node) => pointForNode(node, floorById, 0.34)),
    nodeIds: route.nodeIds,
    edgeIds: route.edgeIds,
    materialKey: "route.active",
    distanceM: route.distanceM,
    accessible: route.edgeIds.every((edgeId) => edgeById.get(edgeId)?.accessible ?? false)
  };
}

function pointForNode(node: RouteNode, floorById: Map<string, Floor>, yOffsetM: number): Vec3 {
  const floor = getFloor(floorById, node.floorId);
  return asVec3(toWorldPoint(node.point, floor.coordinateSystem), floor.elevationM + yOffsetM);
}

function buildInstancingGroups(
  spaces: SpacePrimitive[],
  barriers: BarrierPrimitive[],
  connectors: ConnectorPrimitive[],
  labels: LabelPrimitive[],
  threshold: number
): InstancingGroup[] {
  const groups = new Map<string, InstancingGroup>();
  for (const item of spaces) addGroup(groups, `space:${item.materialKey}:${item.type}`, "space");
  for (const item of barriers) addGroup(groups, `barrier:${item.materialKey}`, "barrier");
  for (const item of connectors) addGroup(groups, `connector:${item.materialKey}:${item.kind}`, "connector");
  for (const item of labels) addGroup(groups, `label:${item.materialKey}`, "label");
  return [...groups.values()].map((group) => ({ ...group, shouldInstance: group.count >= threshold }));
}

function addGroup(groups: Map<string, InstancingGroup>, key: string, primitiveKind: InstancingGroup["primitiveKind"]): void {
  const group = groups.get(key) ?? { key, primitiveKind, count: 0, shouldInstance: false };
  group.count += 1;
  groups.set(key, group);
}

function estimateDrawCalls(groups: InstancingGroup[], primitiveCount: number): number {
  const instancedSavings = groups.reduce((sum, group) => (group.shouldInstance ? sum + group.count - 1 : sum), 0);
  return Math.max(1, primitiveCount - instancedSavings);
}

function countLowConfidence(items: Array<{ confidence: number }>): number {
  return items.filter((item) => item.confidence < 0.8).length;
}

function getFloor(floorById: Map<string, Floor>, floorId: string): Floor {
  const floor = floorById.get(floorId);
  if (!floor) throw new Error(`Unknown floor ${floorId}`);
  return floor;
}

function getNode(nodeById: Map<string, RouteNode>, nodeId: string): RouteNode {
  const node = nodeById.get(nodeId);
  if (!node) throw new Error(`Unknown route node ${nodeId}`);
  return node;
}

function defaultHeightForSpace(type: Space["type"], floorHeightM: number): number {
  switch (type) {
    case "corridor":
    case "open_area":
    case "lobby":
    case "entrance_zone":
      return 0.06;
    case "stairs":
    case "elevator":
    case "escalator":
      return Math.max(2.4, floorHeightM - 0.8);
    default:
      return Math.max(2.6, floorHeightM - 1.1);
  }
}

function materialForSpace(space: Space): string {
  switch (space.type) {
    case "store":
      return "space.store";
    case "corridor":
    case "lobby":
    case "entrance_zone":
      return "space.corridor";
    case "open_area":
      return "space.open";
    case "restricted":
      return "space.restricted";
    default:
      return "space.room";
  }
}

function materialForConnector(kind: VerticalConnector["kind"]): string {
  switch (kind) {
    case "elevator":
      return "connector.elevator";
    case "stairs":
      return "connector.stairs";
    case "escalator":
      return "connector.escalator";
    case "ramp":
      return "connector.ramp";
  }
}

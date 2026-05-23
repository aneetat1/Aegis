import { z } from "zod";

const point2 = z.tuple([z.number().finite(), z.number().finite()]);
const polygon = z.array(point2).min(3);
const polyline = z.array(point2).min(2);

export const confidenceSchema = z.number().min(0).max(1);

export const evidenceRefSchema = z.object({
  sourceId: z.string().min(1),
  artifactId: z.string().min(1).optional(),
  page: z.number().int().positive().optional(),
  note: z.string().optional(),
  confidence: confidenceSchema
});

export const sourceRegistryItemSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  sourceType: z.enum([
    "user_upload",
    "official_website",
    "official_pdf",
    "official_image",
    "osm_indoor",
    "overture_building",
    "municipal_gis",
    "street_view_or_photo",
    "public_web",
    "inference"
  ]),
  uri: z.string().optional(),
  fetchedAt: z.string().optional(),
  trustLevel: z.enum(["primary", "high", "medium", "low", "inferred"]),
  notes: z.string().optional()
});

export const coordinateSystemSchema = z.object({
  units: z.enum(["meters", "source_pixels"]),
  metersPerUnit: z.number().positive(),
  origin: point2.default([0, 0]),
  rotationDegrees: z.number().default(0),
  yAxis: z.enum(["up", "down"]).default("up")
});

export const floorSchema = z.object({
  id: z.string().min(1),
  levelIndex: z.number(),
  levelRef: z.string().min(1),
  elevationM: z.number(),
  floorHeightM: z.number().positive().default(4),
  slabThicknessM: z.number().positive().default(0.18),
  sourceImageIds: z.array(z.string()).default([]),
  coordinateSystem: coordinateSystemSchema,
  footprint: polygon.optional(),
  confidence: confidenceSchema.default(1)
});

export const spaceTypeSchema = z.enum([
  "room",
  "store",
  "corridor",
  "lobby",
  "open_area",
  "restroom",
  "service",
  "entrance_zone",
  "stairs",
  "elevator",
  "escalator",
  "restricted",
  "unknown"
]);

export const spaceSchema = z.object({
  id: z.string().min(1),
  floorId: z.string().min(1),
  type: spaceTypeSchema,
  label: z.string().optional(),
  ref: z.string().optional(),
  category: z.string().optional(),
  polygon,
  centroid: point2.optional(),
  heightM: z.number().positive().optional(),
  templateId: z.string().optional(),
  accuracy: z.enum(["source_traced", "source_aligned", "inferred_adjusted", "template_estimate"]).default("source_traced"),
  sourceIds: z.array(z.string().min(1)).default([]),
  evidence: z.array(evidenceRefSchema).default([]),
  confidence: confidenceSchema
});

export const walkableAreaSchema = z.object({
  id: z.string().min(1),
  floorId: z.string().min(1),
  type: z.enum(["corridor", "open_area", "lobby", "entrance_zone"]),
  polygon,
  pathCenterline: polyline.optional(),
  evidence: z.array(evidenceRefSchema).default([]),
  confidence: confidenceSchema
});

export const wallOrBarrierSchema = z.object({
  id: z.string().min(1),
  floorId: z.string().min(1),
  kind: z.enum(["wall", "barrier", "restricted_boundary", "closed_door", "unknown"]),
  polyline,
  thicknessM: z.number().positive().default(0.16),
  evidence: z.array(evidenceRefSchema).default([]),
  confidence: confidenceSchema
});

export const verticalConnectorSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(["elevator", "stairs", "escalator", "ramp"]),
  label: z.string().optional(),
  levelsConnected: z.array(z.string().min(1)).min(2),
  floorAnchors: z.array(
    z.object({
      floorId: z.string().min(1),
      point: point2,
      graphNodeId: z.string().optional(),
      doorId: z.string().optional()
    })
  ).min(2),
  footprint: polygon.optional(),
  isAccessible: z.boolean().default(false),
  evidence: z.array(evidenceRefSchema).default([]),
  confidence: confidenceSchema
});

export const routeNodeSchema = z.object({
  id: z.string().min(1),
  floorId: z.string().min(1),
  point: point2,
  kind: z.enum(["entrance", "junction", "destination", "connector", "door", "landmark"]),
  label: z.string().optional(),
  sourceObjectId: z.string().optional(),
  accessible: z.boolean().default(true),
  confidence: confidenceSchema.default(1)
});

export const routeEdgeSchema = z.object({
  id: z.string().min(1),
  from: z.string().min(1),
  to: z.string().min(1),
  kind: z.enum(["walk", "door", "stairs", "elevator", "escalator", "ramp"]),
  distanceM: z.number().nonnegative(),
  weightM: z.number().nonnegative(),
  accessible: z.boolean().default(true),
  confidence: confidenceSchema.default(1),
  sourceObjectIds: z.array(z.string()).default([])
});

export const routeGraphSchema = z.object({
  nodes: z.array(routeNodeSchema),
  edges: z.array(routeEdgeSchema)
});

export const entranceSchema = z.object({
  id: z.string().min(1),
  floorId: z.string().min(1),
  label: z.string().min(1),
  kind: z.enum(["main", "secondary", "emergency", "service", "transit"]),
  point: point2,
  spaceId: z.string().min(1).optional(),
  graphNodeId: z.string().min(1).optional(),
  isAccessible: z.boolean().default(true),
  sourceIds: z.array(z.string().min(1)).default([]),
  evidence: z.array(evidenceRefSchema).default([]),
  confidence: confidenceSchema
});

export const poiSchema = z.object({
  id: z.string().min(1),
  floorId: z.string().min(1),
  label: z.string().min(1),
  type: z.enum(["store", "service", "amenity", "landmark", "restroom", "information", "security", "exit"]),
  category: z.string().optional(),
  spaceId: z.string().min(1).optional(),
  graphNodeId: z.string().min(1).optional(),
  point: point2.optional(),
  tags: z.array(z.string().min(1)).default([]),
  sourceIds: z.array(z.string().min(1)).default([]),
  evidence: z.array(evidenceRefSchema).default([]),
  confidence: confidenceSchema
});

export const accessibilityMetadataSchema = z.object({
  wheelchairAccessible: z.boolean(),
  accessibleEntrances: z.array(z.string().min(1)).default([]),
  accessibleVerticalConnectorIds: z.array(z.string().min(1)).default([]),
  accessibleRouteNodeIds: z.array(z.string().min(1)).default([]),
  elevatorOnlyRouteAvailable: z.boolean(),
  avoidStairsRouteAvailable: z.boolean(),
  notes: z.array(z.string().min(1)).default([])
}).default({
  wheelchairAccessible: false,
  accessibleEntrances: [],
  accessibleVerticalConnectorIds: [],
  accessibleRouteNodeIds: [],
  elevatorOnlyRouteAvailable: false,
  avoidStairsRouteAvailable: false,
  notes: []
});

export const routeDirectionStepSchema = z.object({
  id: z.string().min(1),
  floorId: z.string().min(1),
  action: z.enum(["enter", "continue", "turn_left", "turn_right", "take_elevator", "take_stairs", "take_escalator", "arrive"]),
  instruction: z.string().min(1),
  fromNodeId: z.string().min(1).optional(),
  toNodeId: z.string().min(1).optional(),
  edgeId: z.string().min(1).optional(),
  landmarkPoiId: z.string().min(1).optional(),
  distanceM: z.number().nonnegative().optional(),
  accessible: z.boolean().default(true)
});

export const routeDirectionSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  profile: z.enum(["accessible", "fastest", "avoid_stairs", "escalator_ok"]),
  startNodeId: z.string().min(1),
  destinationNodeId: z.string().min(1),
  nodeIds: z.array(z.string().min(1)).min(1),
  edgeIds: z.array(z.string().min(1)),
  totalDistanceM: z.number().nonnegative(),
  totalWeightM: z.number().nonnegative(),
  estimatedTimeSeconds: z.number().nonnegative().optional(),
  steps: z.array(routeDirectionStepSchema).min(1),
  confidence: confidenceSchema
});

export const agentTodoSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  role: z.enum(["source", "parser", "vision", "graph", "accessibility", "directions", "verifier", "master", "three_d"]),
  progressDetail: z.string().min(1),
  completionSummary: z.string().min(1),
  timeline: z.object({
    offsetMs: z.number().int().nonnegative(),
    durationMs: z.number().int().positive()
  }),
  inputs: z.array(z.string().min(1)).default([]),
  todos: z.array(z.string().min(1)).min(1),
  outputs: z.array(z.string().min(1)).min(1),
  handoffTo: z.array(z.string().min(1)).default([]),
  acceptanceCriteria: z.array(z.string().min(1)).min(1)
});

export const agentHandoffSchema = z.object({
  api: z.object({
    provider: z.literal("gemini"),
    apiKeyEnvVar: z.string().min(1),
    modelEnvVar: z.string().min(1),
    defaultModel: z.string().min(1),
    endpoint: z.string().min(1),
    serverRoute: z.string().min(1).optional()
  }),
  masterAgent: agentTodoSchema,
  subAgents: z.array(agentTodoSchema).min(1),
  threeDHandoff: z.object({
    targetAgents: z.array(z.string().min(1)).min(1),
    requiredInputs: z.array(z.string().min(1)).min(1),
    renderContract: z.array(z.string().min(1)).min(1),
    verificationChecklist: z.array(z.string().min(1)).min(1)
  }),
  finalPassChecklist: z.array(
    z.object({
      id: z.string().min(1),
      ownerAgentId: z.string().min(1),
      item: z.string().min(1),
      status: z.enum(["todo", "done"])
    })
  ).min(1)
}).optional();

export const uncertaintySchema = z.object({
  id: z.string().min(1),
  objectId: z.string().min(1).optional(),
  severity: z.enum(["info", "warning", "blocking"]),
  issue: z.string().min(1),
  recommendedTreatment: z.enum(["show_badge", "dim_geometry", "hide_from_route", "ask_for_user_confirmation", "block_route"]),
  evidence: z.array(evidenceRefSchema).default([])
});

export const buildingBundleSchema = z.object({
  schemaVersion: z.literal("insideout.bundle.v1"),
  buildingIdentity: z.object({
    name: z.string().min(1),
    formattedAddress: z.string().optional(),
    placeId: z.string().optional(),
    lat: z.number().optional(),
    lng: z.number().optional(),
    sourceConfidence: confidenceSchema
  }),
  sourceRegistry: z.array(sourceRegistryItemSchema),
  exterior: z.object({
    footprint: polygon.optional(),
    heightM: z.number().positive().nullable().optional(),
    numFloors: z.number().int().positive().nullable().optional()
  }).default({}),
  floors: z.array(floorSchema).min(1),
  spaces: z.array(spaceSchema).default([]),
  entrances: z.array(entranceSchema).default([]),
  pointsOfInterest: z.array(poiSchema).default([]),
  walkableAreas: z.array(walkableAreaSchema).default([]),
  wallsOrBarriers: z.array(wallOrBarrierSchema).default([]),
  verticalConnectors: z.array(verticalConnectorSchema).default([]),
  routeGraph: routeGraphSchema,
  accessibility: accessibilityMetadataSchema,
  routeDirections: z.array(routeDirectionSchema).default([]),
  uncertainties: z.array(uncertaintySchema).default([]),
  agentHandoff: agentHandoffSchema,
  handoffInstructions: z.string().default("Render only source-backed geometry; mark inferred areas visibly.")
});

export type EvidenceRef = z.infer<typeof evidenceRefSchema>;
export type SourceRegistryItem = z.infer<typeof sourceRegistryItemSchema>;
export type Floor = z.infer<typeof floorSchema>;
export type SpaceType = z.infer<typeof spaceTypeSchema>;
export type Space = z.infer<typeof spaceSchema>;
export type WalkableArea = z.infer<typeof walkableAreaSchema>;
export type WallOrBarrier = z.infer<typeof wallOrBarrierSchema>;
export type VerticalConnector = z.infer<typeof verticalConnectorSchema>;
export type RouteNode = z.infer<typeof routeNodeSchema>;
export type RouteEdge = z.infer<typeof routeEdgeSchema>;
export type RouteGraph = z.infer<typeof routeGraphSchema>;
export type Entrance = z.infer<typeof entranceSchema>;
export type PointOfInterest = z.infer<typeof poiSchema>;
export type AccessibilityMetadata = z.infer<typeof accessibilityMetadataSchema>;
export type RouteDirectionStep = z.infer<typeof routeDirectionStepSchema>;
export type RouteDirection = z.infer<typeof routeDirectionSchema>;
export type AgentTodo = z.infer<typeof agentTodoSchema>;
export type AgentHandoff = z.infer<typeof agentHandoffSchema>;
export type Uncertainty = z.infer<typeof uncertaintySchema>;
export type BuildingBundle = z.infer<typeof buildingBundleSchema>;

export interface ValidationIssue {
  severity: "error" | "warning";
  code: string;
  message: string;
  objectId?: string;
}

export function parseBuildingBundle(input: unknown): BuildingBundle {
  return buildingBundleSchema.parse(input);
}

export function validateBuildingBundle(input: unknown): { bundle?: BuildingBundle; issues: ValidationIssue[] } {
  const parsed = buildingBundleSchema.safeParse(input);
  if (!parsed.success) {
    return {
      issues: parsed.error.issues.map((issue) => ({
        severity: "error",
        code: "schema",
        message: `${issue.path.join(".")}: ${issue.message}`
      }))
    };
  }

  const bundle = parsed.data;
  const issues: ValidationIssue[] = [];
  const sourceIds = new Set(bundle.sourceRegistry.map((source) => source.id));
  const floorIds = new Set(bundle.floors.map((floor) => floor.id));
  const spaceIds = new Set(bundle.spaces.map((space) => space.id));
  const graphNodeIds = new Set(bundle.routeGraph.nodes.map((node) => node.id));
  const graphEdgeIds = new Set(bundle.routeGraph.edges.map((edge) => edge.id));
  const connectorIds = new Set(bundle.verticalConnectors.map((connector) => connector.id));
  const entranceIds = new Set(bundle.entrances.map((entrance) => entrance.id));
  const poiIds = new Set(bundle.pointsOfInterest.map((poi) => poi.id));

  pushDuplicateIssues(bundle.sourceRegistry.map((source) => source.id), "source", issues);
  pushDuplicateIssues(bundle.floors.map((floor) => floor.id), "floor", issues);
  pushDuplicateIssues(bundle.spaces.map((space) => space.id), "space", issues);
  pushDuplicateIssues(bundle.entrances.map((entrance) => entrance.id), "entrance", issues);
  pushDuplicateIssues(bundle.pointsOfInterest.map((poi) => poi.id), "poi", issues);
  pushDuplicateIssues(bundle.routeGraph.nodes.map((node) => node.id), "route_node", issues);
  pushDuplicateIssues(bundle.routeGraph.edges.map((edge) => edge.id), "route_edge", issues);

  for (const space of bundle.spaces) {
    if (!floorIds.has(space.floorId)) {
      issues.push({ severity: "error", code: "unknown_floor", objectId: space.id, message: `Space ${space.id} references missing floor ${space.floorId}` });
    }
    for (const sourceId of space.sourceIds) {
      if (!sourceIds.has(sourceId)) {
        issues.push({ severity: "warning", code: "unknown_source", objectId: space.id, message: `Space ${space.id} references missing source ${sourceId}` });
      }
    }
    for (const evidence of space.evidence) {
      if (!sourceIds.has(evidence.sourceId)) {
        issues.push({ severity: "warning", code: "unknown_evidence_source", objectId: space.id, message: `Space ${space.id} evidence references missing source ${evidence.sourceId}` });
      }
    }
  }

  for (const area of bundle.walkableAreas) {
    if (!floorIds.has(area.floorId)) {
      issues.push({ severity: "error", code: "unknown_floor", objectId: area.id, message: `Walkable area ${area.id} references missing floor ${area.floorId}` });
    }
  }

  for (const barrier of bundle.wallsOrBarriers) {
    if (!floorIds.has(barrier.floorId)) {
      issues.push({ severity: "error", code: "unknown_floor", objectId: barrier.id, message: `Barrier ${barrier.id} references missing floor ${barrier.floorId}` });
    }
  }

  for (const entrance of bundle.entrances) {
    if (!floorIds.has(entrance.floorId)) {
      issues.push({ severity: "error", code: "unknown_floor", objectId: entrance.id, message: `Entrance ${entrance.id} references missing floor ${entrance.floorId}` });
    }
    if (entrance.spaceId && !spaceIds.has(entrance.spaceId)) {
      issues.push({ severity: "warning", code: "unknown_entrance_space", objectId: entrance.id, message: `Entrance ${entrance.id} references missing space ${entrance.spaceId}` });
    }
    if (entrance.graphNodeId && !graphNodeIds.has(entrance.graphNodeId)) {
      issues.push({ severity: "warning", code: "unknown_entrance_graph_node", objectId: entrance.id, message: `Entrance ${entrance.id} references missing graph node ${entrance.graphNodeId}` });
    }
    for (const sourceId of entrance.sourceIds) {
      if (!sourceIds.has(sourceId)) {
        issues.push({ severity: "warning", code: "unknown_source", objectId: entrance.id, message: `Entrance ${entrance.id} references missing source ${sourceId}` });
      }
    }
  }

  for (const poi of bundle.pointsOfInterest) {
    if (!floorIds.has(poi.floorId)) {
      issues.push({ severity: "error", code: "unknown_floor", objectId: poi.id, message: `POI ${poi.id} references missing floor ${poi.floorId}` });
    }
    if (poi.spaceId && !spaceIds.has(poi.spaceId)) {
      issues.push({ severity: "warning", code: "unknown_poi_space", objectId: poi.id, message: `POI ${poi.id} references missing space ${poi.spaceId}` });
    }
    if (poi.graphNodeId && !graphNodeIds.has(poi.graphNodeId)) {
      issues.push({ severity: "warning", code: "unknown_poi_graph_node", objectId: poi.id, message: `POI ${poi.id} references missing graph node ${poi.graphNodeId}` });
    }
    for (const sourceId of poi.sourceIds) {
      if (!sourceIds.has(sourceId)) {
        issues.push({ severity: "warning", code: "unknown_source", objectId: poi.id, message: `POI ${poi.id} references missing source ${sourceId}` });
      }
    }
  }

  for (const connector of bundle.verticalConnectors) {
    for (const floorId of connector.levelsConnected) {
      if (!floorIds.has(floorId)) {
        issues.push({ severity: "error", code: "unknown_connector_floor", objectId: connector.id, message: `Connector ${connector.id} references missing floor ${floorId}` });
      }
    }
    for (const anchor of connector.floorAnchors) {
      if (!floorIds.has(anchor.floorId)) {
        issues.push({ severity: "error", code: "unknown_connector_anchor_floor", objectId: connector.id, message: `Connector ${connector.id} has anchor on missing floor ${anchor.floorId}` });
      }
      if (anchor.graphNodeId && !graphNodeIds.has(anchor.graphNodeId)) {
        issues.push({ severity: "warning", code: "unknown_connector_graph_node", objectId: connector.id, message: `Connector ${connector.id} anchor references missing graph node ${anchor.graphNodeId}` });
      }
    }
  }

  for (const node of bundle.routeGraph.nodes) {
    if (!floorIds.has(node.floorId)) {
      issues.push({ severity: "error", code: "unknown_graph_floor", objectId: node.id, message: `Route node ${node.id} references missing floor ${node.floorId}` });
    }
    if (node.sourceObjectId && !spaceIds.has(node.sourceObjectId) && !bundle.verticalConnectors.some((connector) => connector.id === node.sourceObjectId)) {
      issues.push({ severity: "warning", code: "unknown_graph_source_object", objectId: node.id, message: `Route node ${node.id} sourceObjectId ${node.sourceObjectId} is not a known space or connector` });
    }
  }

  for (const edge of bundle.routeGraph.edges) {
    if (!graphNodeIds.has(edge.from) || !graphNodeIds.has(edge.to)) {
      issues.push({ severity: "error", code: "unknown_graph_endpoint", objectId: edge.id, message: `Route edge ${edge.id} references missing endpoint ${edge.from} -> ${edge.to}` });
    }
    if (!edge.accessible && edge.kind === "elevator") {
      issues.push({ severity: "warning", code: "inaccessible_elevator", objectId: edge.id, message: `Elevator edge ${edge.id} is marked inaccessible; verify this is intentional` });
    }
  }

  for (const entranceId of bundle.accessibility.accessibleEntrances) {
    if (!entranceIds.has(entranceId)) {
      issues.push({ severity: "warning", code: "unknown_accessible_entrance", objectId: entranceId, message: `Accessibility metadata references missing entrance ${entranceId}` });
    }
  }
  for (const connectorId of bundle.accessibility.accessibleVerticalConnectorIds) {
    if (!connectorIds.has(connectorId)) {
      issues.push({ severity: "warning", code: "unknown_accessible_connector", objectId: connectorId, message: `Accessibility metadata references missing connector ${connectorId}` });
    }
  }
  for (const nodeId of bundle.accessibility.accessibleRouteNodeIds) {
    if (!graphNodeIds.has(nodeId)) {
      issues.push({ severity: "warning", code: "unknown_accessible_node", objectId: nodeId, message: `Accessibility metadata references missing route node ${nodeId}` });
    }
  }

  for (const routeDirection of bundle.routeDirections) {
    if (!graphNodeIds.has(routeDirection.startNodeId)) {
      issues.push({ severity: "error", code: "unknown_route_start", objectId: routeDirection.id, message: `Route direction ${routeDirection.id} references missing start node ${routeDirection.startNodeId}` });
    }
    if (!graphNodeIds.has(routeDirection.destinationNodeId)) {
      issues.push({ severity: "error", code: "unknown_route_destination", objectId: routeDirection.id, message: `Route direction ${routeDirection.id} references missing destination node ${routeDirection.destinationNodeId}` });
    }
    for (const nodeId of routeDirection.nodeIds) {
      if (!graphNodeIds.has(nodeId)) {
        issues.push({ severity: "error", code: "unknown_route_node", objectId: routeDirection.id, message: `Route direction ${routeDirection.id} references missing route node ${nodeId}` });
      }
    }
    for (const edgeId of routeDirection.edgeIds) {
      if (!graphEdgeIds.has(edgeId)) {
        issues.push({ severity: "error", code: "unknown_route_edge", objectId: routeDirection.id, message: `Route direction ${routeDirection.id} references missing route edge ${edgeId}` });
      }
    }
    for (const step of routeDirection.steps) {
      if (!floorIds.has(step.floorId)) {
        issues.push({ severity: "error", code: "unknown_direction_floor", objectId: step.id, message: `Direction step ${step.id} references missing floor ${step.floorId}` });
      }
      if (step.fromNodeId && !graphNodeIds.has(step.fromNodeId)) {
        issues.push({ severity: "error", code: "unknown_direction_from_node", objectId: step.id, message: `Direction step ${step.id} references missing fromNodeId ${step.fromNodeId}` });
      }
      if (step.toNodeId && !graphNodeIds.has(step.toNodeId)) {
        issues.push({ severity: "error", code: "unknown_direction_to_node", objectId: step.id, message: `Direction step ${step.id} references missing toNodeId ${step.toNodeId}` });
      }
      if (step.edgeId && !graphEdgeIds.has(step.edgeId)) {
        issues.push({ severity: "error", code: "unknown_direction_edge", objectId: step.id, message: `Direction step ${step.id} references missing edge ${step.edgeId}` });
      }
      if (step.landmarkPoiId && !poiIds.has(step.landmarkPoiId)) {
        issues.push({ severity: "warning", code: "unknown_direction_landmark", objectId: step.id, message: `Direction step ${step.id} references missing POI ${step.landmarkPoiId}` });
      }
    }
  }

  for (const uncertainty of bundle.uncertainties) {
    if (uncertainty.recommendedTreatment === "block_route" && uncertainty.severity !== "blocking") {
      issues.push({ severity: "warning", code: "uncertainty_severity_mismatch", objectId: uncertainty.id, message: `Uncertainty ${uncertainty.id} blocks routes but is not marked blocking` });
    }
  }

  return { bundle, issues };
}

function pushDuplicateIssues(ids: string[], kind: string, issues: ValidationIssue[]): void {
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) {
      issues.push({ severity: "error", code: `duplicate_${kind}_id`, objectId: id, message: `Duplicate ${kind} id ${id}` });
    }
    seen.add(id);
  }
}

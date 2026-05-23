import {
  validateBuildingBundle,
  type BuildingBundle,
  type RouteDirection,
  type ValidationIssue
} from "../insideout-3d/schema.js";

const NON_PRODUCTION_TERMS = [
  /\bdemo\b/i,
  /\bmvp\b/i,
  /\bfake\b/i,
  /\bmock\b/i,
  /\bsample\b/i,
  /\bplaceholder\b/i,
  /\bsimulat(?:e|ed|ion|or|ing)?\b/i,
  /\bsynthetic\b/i,
  /\bhardcoded\b/i
];

export type ProductionBundleParseResult = {
  bundle?: BuildingBundle;
  issues: ValidationIssue[];
};

export type ProductionRouteCompleteness = "full" | "partial";

export type ProductionBundleOptions = {
  routeCompleteness?: ProductionRouteCompleteness;
};

export function parseProductionBuildingBundle(
  input: unknown,
  options: ProductionBundleOptions = {}
): ProductionBundleParseResult {
  const validation = validateBuildingBundle(input);
  const productionIssues = validation.bundle ? validateProductionBundle(validation.bundle, options) : [];

  return {
    bundle: validation.bundle,
    issues: [...validation.issues, ...productionIssues]
  };
}

export function validateProductionBundle(
  bundle: BuildingBundle,
  options: ProductionBundleOptions = {}
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const routeCompleteness = options.routeCompleteness ?? "full";

  if (bundle.sourceRegistry.length === 0) {
    issues.push({
      severity: "error",
      code: "missing_sources",
      message: "Production bundles must include at least one source_registry record."
    });
  }

  const hasNonInferredSource = bundle.sourceRegistry.some(
    (source) => source.sourceType !== "inference" && source.trustLevel !== "inferred"
  );
  if (!hasNonInferredSource) {
    issues.push({
      severity: "error",
      code: "missing_source_backed_evidence",
      message: "Production bundles must include at least one non-inferred source."
    });
  }

  if (routeCompleteness === "full" && (bundle.routeGraph.nodes.length === 0 || bundle.routeGraph.edges.length === 0)) {
    issues.push({
      severity: "error",
      code: "missing_route_graph",
      message: "Production bundles must include routeGraph nodes and edges."
    });
  }

  if (routeCompleteness === "full" && bundle.routeDirections.length === 0) {
    issues.push({
      severity: "error",
      code: "missing_route_directions",
      message: "Full production bundles must include at least one route direction."
    });
  }

  for (const routeDirection of bundle.routeDirections) {
    if (routeCompleteness === "full" && routeDirection.edgeIds.length === 0) {
      issues.push({
        severity: "error",
        code: "empty_route_direction_edges",
        objectId: routeDirection.id,
        message: `Route direction ${routeDirection.id} must include source-backed edge IDs.`
      });
    }
  }

  const renderableObjectCount =
    bundle.spaces.length +
    bundle.entrances.length +
    bundle.pointsOfInterest.length +
    bundle.walkableAreas.length +
    bundle.wallsOrBarriers.length +
    bundle.verticalConnectors.length;
  if (routeCompleteness === "partial" && renderableObjectCount === 0) {
    issues.push({
      severity: "error",
      code: "missing_partial_geometry",
      message: "Partial production bundles must include at least one source-backed renderable object."
    });
  }

  pushEvidenceCoverageIssues(bundle, routeCompleteness, issues);

  const searchableRecords = [
    ["buildingIdentity", bundle.buildingIdentity.name, bundle.buildingIdentity.placeId],
    ...bundle.sourceRegistry.map((source) => [
      `source:${source.id}`,
      source.id,
      source.title,
      source.uri,
      source.notes
    ]),
    ...bundle.uncertainties.map((uncertainty) => [
      `uncertainty:${uncertainty.id}`,
      uncertainty.id,
      uncertainty.issue
    ])
  ];

  for (const [objectId, ...values] of searchableRecords) {
    const joined = values.filter(Boolean).join(" ");
    if (containsNonProductionTerm(joined)) {
      issues.push({
        severity: "error",
        code: "non_production_bundle_marker",
        objectId,
        message: `${objectId} contains demo, placeholder, or simulated-data language.`
      });
    }
  }

  return issues;
}

export function productionBlockers(issues: readonly ValidationIssue[]): ValidationIssue[] {
  return issues.filter((issue) => issue.severity === "error");
}

export function formatValidationIssues(issues: readonly ValidationIssue[]): string {
  if (issues.length === 0) {
    return "No validation issues.";
  }

  return issues.map((issue) => `${issue.code}: ${issue.message}`).join(" ");
}

export function selectRouteDirection(bundle: BuildingBundle, accessible: boolean): RouteDirection | undefined {
  const preferredProfiles = accessible ? ["accessible", "avoid_stairs"] : ["fastest", "escalator_ok"];

  for (const profile of preferredProfiles) {
    const routeDirection = bundle.routeDirections.find((candidate) => candidate.profile === profile);
    if (routeDirection) {
      return routeDirection;
    }
  }

  return bundle.routeDirections[0];
}

function containsNonProductionTerm(value: string): boolean {
  return NON_PRODUCTION_TERMS.some((pattern) => pattern.test(value));
}

function pushEvidenceCoverageIssues(
  bundle: BuildingBundle,
  routeCompleteness: ProductionRouteCompleteness,
  issues: ValidationIssue[]
): void {
  for (const space of bundle.spaces) {
    pushSourceBackedObjectIssue("space", space.id, space.sourceIds, space.evidence, issues);
  }

  for (const entrance of bundle.entrances) {
    pushSourceBackedObjectIssue("entrance", entrance.id, entrance.sourceIds, entrance.evidence, issues);
  }

  for (const poi of bundle.pointsOfInterest) {
    pushSourceBackedObjectIssue("poi", poi.id, poi.sourceIds, poi.evidence, issues);
  }

  for (const area of bundle.walkableAreas) {
    pushEvidenceOnlyObjectIssue("walkable_area", area.id, area.evidence, issues);
  }

  for (const barrier of bundle.wallsOrBarriers) {
    pushEvidenceOnlyObjectIssue("barrier", barrier.id, barrier.evidence, issues);
  }

  for (const connector of bundle.verticalConnectors) {
    pushEvidenceOnlyObjectIssue("vertical_connector", connector.id, connector.evidence, issues);
  }

  for (const edge of bundle.routeGraph.edges) {
    if (edge.sourceObjectIds.length === 0) {
      issues.push({
        severity: "error",
        code: "missing_route_edge_source_objects",
        objectId: edge.id,
        message: `Route edge ${edge.id} must reference source-backed spaces or connectors.`
      });
    }
  }

  if (
    routeCompleteness === "partial" &&
    (bundle.routeGraph.nodes.length === 0 || bundle.routeGraph.edges.length === 0) &&
    !bundle.uncertainties.some(
      (uncertainty) =>
        uncertainty.severity === "blocking" &&
        (uncertainty.recommendedTreatment === "block_route" ||
          uncertainty.recommendedTreatment === "hide_from_route")
    )
  ) {
    issues.push({
      severity: "error",
      code: "missing_partial_route_blocker",
      message: "Partial bundles without a complete route graph must include a blocking route uncertainty."
    });
  }
}

function pushSourceBackedObjectIssue(
  kind: string,
  id: string,
  sourceIds: readonly string[],
  evidence: readonly { sourceId: string }[],
  issues: ValidationIssue[]
): void {
  if (sourceIds.length === 0 || evidence.length === 0) {
    issues.push({
      severity: "error",
      code: "missing_source_evidence",
      objectId: id,
      message: `${kind} ${id} must include sourceIds and evidence before it can be rendered.`
    });
  }
}

function pushEvidenceOnlyObjectIssue(
  kind: string,
  id: string,
  evidence: readonly { sourceId: string }[],
  issues: ValidationIssue[]
): void {
  if (evidence.length === 0) {
    issues.push({
      severity: "error",
      code: "missing_source_evidence",
      objectId: id,
      message: `${kind} ${id} must include source evidence before it can be rendered.`
    });
  }
}

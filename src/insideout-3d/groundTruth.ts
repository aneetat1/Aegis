import type { BuildingBundle, RouteEdge, RouteNode } from "./schema.js";
import type { Vec2 } from "./geometry.js";
import { findRouteAlternatives, type RouteAlternativesOptions, type RouteOptions, type RouteResult } from "./routing.js";
import { validateBuildingBundle } from "./schema.js";

export type GroundTruthFit = "primary" | "secondary" | "manual_reference" | "rejected";

export interface GroundTruthSource {
  title: string;
  uri: string;
  sourceType: "osm_indoor" | "official_pdf" | "official_website" | "municipal_gis" | "public_web";
  trustLevel: "primary" | "high" | "medium" | "low";
  notes?: string;
}

export interface GroundTruthDataOption {
  id: string;
  name: string;
  location: string;
  fit: GroundTruthFit;
  sources: GroundTruthSource[];
  strengths: string[];
  risks: string[];
  implementationNotes: string[];
}

export interface GroundTruthEndpoint {
  nodeId?: string;
  label?: string;
  floorId?: string;
  kind?: RouteNode["kind"];
  point?: Vec2;
  toleranceM?: number;
}

export interface GroundTruthRouteCase {
  id: string;
  label: string;
  start: GroundTruthEndpoint;
  destination: GroundTruthEndpoint;
  routeOptions?: RouteOptions;
  acceptedRouteCount?: number;
  requiredEdgeKinds?: RouteEdge["kind"][];
  forbiddenEdgeKinds?: RouteEdge["kind"][];
  notes?: string;
}

export interface GroundTruthAcceptedRoute {
  route: RouteResult;
  nodeLabels: string[];
  edgeKinds: RouteEdge["kind"][];
  floorSequence: string[];
}

export interface GroundTruthBenchmark {
  id: string;
  label: string;
  buildingName: string;
  bundle: BuildingBundle;
  cases: GroundTruthRouteCase[];
  acceptedRoutesByCaseId: Record<string, GroundTruthAcceptedRoute[]>;
  generatedAt: string;
  sourceOptionIds: string[];
}

export interface CreateGroundTruthBenchmarkInput {
  id: string;
  label: string;
  bundle: BuildingBundle;
  cases: GroundTruthRouteCase[];
  sourceOptionIds?: string[];
  generatedAt?: string;
}

export interface GroundTruthCompareOptions {
  candidateStartNodeIdsByCaseId?: Record<string, string>;
  candidateDestinationNodeIdsByCaseId?: Record<string, string>;
  maxCandidateRoutes?: number;
  coordinateToleranceM?: number;
  passingScore?: number;
}

export interface RouteComparisonMetrics {
  score: number;
  distanceErrorRatio: number;
  distanceScore: number;
  geometryScore: number;
  edgeKindSequenceScore: number;
  floorSequenceScore: number;
  landmarkRecall: number;
  constraintScore: number;
  violationCount: number;
}

export interface GroundTruthCaseComparison {
  caseId: string;
  label: string;
  passed: boolean;
  score: number;
  bestCandidateRoute?: RouteResult;
  bestGroundTruthRoute?: GroundTruthAcceptedRoute;
  metrics?: RouteComparisonMetrics;
  issues: string[];
}

export interface GroundTruthComparisonReport {
  benchmarkId: string;
  candidateBuildingName: string;
  passed: boolean;
  score: number;
  passingScore: number;
  caseComparisons: GroundTruthCaseComparison[];
  validationIssues: ReturnType<typeof validateBuildingBundle>["issues"];
}

interface RouteProfile {
  points: Vec2[];
  nodeLabels: string[];
  edgeKinds: RouteEdge["kind"][];
  floorSequence: string[];
  violationCount: number;
}

const DEFAULT_COORDINATE_TOLERANCE_M = 8;
const DEFAULT_PASSING_SCORE = 0.82;

export function createGroundTruthBenchmark(input: CreateGroundTruthBenchmarkInput): GroundTruthBenchmark {
  const validation = validateBuildingBundle(input.bundle);
  const errors = validation.issues.filter((issue) => issue.severity === "error");
  if (!validation.bundle || errors.length > 0) {
    throw new Error(`Cannot create ground truth from invalid bundle: ${errors.map((issue) => issue.message).join("; ")}`);
  }

  const acceptedRoutesByCaseId: Record<string, GroundTruthAcceptedRoute[]> = {};
  for (const routeCase of input.cases) {
    const startNode = resolveEndpoint(validation.bundle, routeCase.start);
    const destinationNode = resolveEndpoint(validation.bundle, routeCase.destination);
    if (!startNode || !destinationNode) {
      throw new Error(`Ground truth case ${routeCase.id} references an endpoint that cannot be resolved`);
    }

    const routes = findRouteAlternatives(validation.bundle, startNode.id, destinationNode.id, {
      ...routeCase.routeOptions,
      maxRoutes: routeCase.acceptedRouteCount ?? 1
    });
    const blocked = routes.find((route) => route.blocked);
    if (blocked) {
      throw new Error(`Ground truth case ${routeCase.id} is unroutable: ${blocked.reason ?? "unknown reason"}`);
    }

    acceptedRoutesByCaseId[routeCase.id] = routes.map((route) => routeToAcceptedRoute(validation.bundle!, route));
  }

  return {
    id: input.id,
    label: input.label,
    buildingName: validation.bundle.buildingIdentity.name,
    bundle: validation.bundle,
    cases: input.cases,
    acceptedRoutesByCaseId,
    generatedAt: input.generatedAt ?? new Date().toISOString(),
    sourceOptionIds: input.sourceOptionIds ?? []
  };
}

export function compareBundleToGroundTruth(
  candidateInput: unknown,
  benchmark: GroundTruthBenchmark,
  options: GroundTruthCompareOptions = {}
): GroundTruthComparisonReport {
  const validation = validateBuildingBundle(candidateInput);
  const passingScore = options.passingScore ?? DEFAULT_PASSING_SCORE;
  if (!validation.bundle) {
    return {
      benchmarkId: benchmark.id,
      candidateBuildingName: "invalid bundle",
      passed: false,
      score: 0,
      passingScore,
      caseComparisons: benchmark.cases.map((routeCase) => ({
        caseId: routeCase.id,
        label: routeCase.label,
        passed: false,
        score: 0,
        issues: ["Candidate bundle failed schema validation"]
      })),
      validationIssues: validation.issues
    };
  }

  const candidate = validation.bundle;
  const caseComparisons = benchmark.cases.map((routeCase) =>
    compareCase(candidate, benchmark, routeCase, {
      ...options,
      passingScore
    })
  );
  const score =
    caseComparisons.length === 0
      ? 0
      : caseComparisons.reduce((sum, comparison) => sum + comparison.score, 0) / caseComparisons.length;

  return {
    benchmarkId: benchmark.id,
    candidateBuildingName: candidate.buildingIdentity.name,
    passed: caseComparisons.every((comparison) => comparison.passed),
    score,
    passingScore,
    caseComparisons,
    validationIssues: validation.issues
  };
}

function compareCase(
  candidate: BuildingBundle,
  benchmark: GroundTruthBenchmark,
  routeCase: GroundTruthRouteCase,
  options: Required<Pick<GroundTruthCompareOptions, "passingScore">> & GroundTruthCompareOptions
): GroundTruthCaseComparison {
  const issues: string[] = [];
  const startNode = resolveEndpoint(candidate, {
    ...routeCase.start,
    nodeId: options.candidateStartNodeIdsByCaseId?.[routeCase.id] ?? routeCase.start.nodeId
  });
  const destinationNode = resolveEndpoint(candidate, {
    ...routeCase.destination,
    nodeId: options.candidateDestinationNodeIdsByCaseId?.[routeCase.id] ?? routeCase.destination.nodeId
  });

  if (!startNode) issues.push("Candidate start endpoint could not be resolved");
  if (!destinationNode) issues.push("Candidate destination endpoint could not be resolved");
  if (!startNode || !destinationNode) {
    return { caseId: routeCase.id, label: routeCase.label, passed: false, score: 0, issues };
  }

  const candidateRoutes = findRouteAlternatives(candidate, startNode.id, destinationNode.id, {
    ...routeCase.routeOptions,
    maxRoutes: options.maxCandidateRoutes ?? Math.max(3, routeCase.acceptedRouteCount ?? 1)
  });
  const acceptedRoutes = benchmark.acceptedRoutesByCaseId[routeCase.id] ?? [];
  let best: {
    candidateRoute: RouteResult;
    groundTruthRoute: GroundTruthAcceptedRoute;
    metrics: RouteComparisonMetrics;
  } | undefined;

  for (const candidateRoute of candidateRoutes) {
    if (candidateRoute.blocked) continue;
    for (const groundTruthRoute of acceptedRoutes) {
      const metrics = scoreRoute(candidate, candidateRoute, benchmark.bundle, groundTruthRoute, routeCase, options.coordinateToleranceM);
      if (!best || metrics.score > best.metrics.score) {
        best = { candidateRoute, groundTruthRoute, metrics };
      }
    }
  }

  if (!best) {
    return {
      caseId: routeCase.id,
      label: routeCase.label,
      passed: false,
      score: 0,
      bestCandidateRoute: candidateRoutes[0],
      bestGroundTruthRoute: acceptedRoutes[0],
      issues: [...issues, candidateRoutes[0]?.reason ?? "Candidate route is blocked"]
    };
  }

  const missingRequiredKinds = (routeCase.requiredEdgeKinds ?? []).filter((kind) => !best.metrics || !routeUsesKind(candidate, best.candidateRoute, kind));
  if (missingRequiredKinds.length > 0) {
    issues.push(`Candidate route is missing required edge kind(s): ${missingRequiredKinds.join(", ")}`);
  }
  if (best.metrics.violationCount > 0) {
    issues.push(`Candidate route has ${best.metrics.violationCount} profile violation(s)`);
  }

  const passed = best.metrics.score >= options.passingScore && issues.length === 0;
  return {
    caseId: routeCase.id,
    label: routeCase.label,
    passed,
    score: best.metrics.score,
    bestCandidateRoute: best.candidateRoute,
    bestGroundTruthRoute: best.groundTruthRoute,
    metrics: best.metrics,
    issues
  };
}

function scoreRoute(
  candidate: BuildingBundle,
  candidateRoute: RouteResult,
  truthBundle: BuildingBundle,
  truthRoute: GroundTruthAcceptedRoute,
  routeCase: GroundTruthRouteCase,
  coordinateToleranceM?: number
): RouteComparisonMetrics {
  const candidateProfile = routeToProfile(candidate, candidateRoute, routeCase);
  const truthProfile = routeToProfile(truthBundle, truthRoute.route, routeCase);
  const distanceErrorRatio =
    truthRoute.route.distanceM <= 0
      ? candidateRoute.distanceM === 0
        ? 0
        : 1
      : Math.abs(candidateRoute.distanceM - truthRoute.route.distanceM) / truthRoute.route.distanceM;
  const distanceScore = clamp01(1 - distanceErrorRatio);
  const geometryScore = scoreGeometry(candidateProfile.points, truthProfile.points, coordinateToleranceM ?? DEFAULT_COORDINATE_TOLERANCE_M);
  const edgeKindSequenceScore = sequenceSimilarity(candidateProfile.edgeKinds, truthRoute.edgeKinds);
  const floorSequenceScore = sequenceSimilarity(candidateProfile.floorSequence, truthRoute.floorSequence);
  const landmarkRecall = recall(truthRoute.nodeLabels, candidateProfile.nodeLabels);
  const constraintScore = clamp01(1 - candidateProfile.violationCount * 0.25);
  const score =
    distanceScore * 0.25 +
    geometryScore * 0.2 +
    edgeKindSequenceScore * 0.2 +
    floorSequenceScore * 0.15 +
    landmarkRecall * 0.1 +
    constraintScore * 0.1;

  return {
    score,
    distanceErrorRatio,
    distanceScore,
    geometryScore,
    edgeKindSequenceScore,
    floorSequenceScore,
    landmarkRecall,
    constraintScore,
    violationCount: candidateProfile.violationCount
  };
}

function routeToAcceptedRoute(bundle: BuildingBundle, route: RouteResult): GroundTruthAcceptedRoute {
  const profile = routeToProfile(bundle, route, {});
  return {
    route,
    nodeLabels: profile.nodeLabels,
    edgeKinds: profile.edgeKinds,
    floorSequence: profile.floorSequence
  };
}

function routeToProfile(bundle: BuildingBundle, route: RouteResult, routeCase: Pick<GroundTruthRouteCase, "routeOptions" | "forbiddenEdgeKinds">): RouteProfile {
  const nodeById = new Map(bundle.routeGraph.nodes.map((node) => [node.id, node]));
  const edgeById = new Map(bundle.routeGraph.edges.map((edge) => [edge.id, edge]));
  const nodes = route.nodeIds.map((nodeId) => nodeById.get(nodeId)).filter((node): node is RouteNode => Boolean(node));
  const edges = route.edgeIds.map((edgeId) => edgeById.get(edgeId)).filter((edge): edge is RouteEdge => Boolean(edge));
  const forbiddenEdgeKinds = new Set<RouteEdge["kind"]>([
    ...(routeCase.forbiddenEdgeKinds ?? []),
    ...(routeCase.routeOptions?.avoidStairs ? (["stairs"] as const) : []),
    ...(routeCase.routeOptions?.avoidEscalators ? (["escalator"] as const) : [])
  ]);
  let violationCount = 0;
  if (routeCase.routeOptions?.accessibleOnly) {
    violationCount += nodes.filter((node) => !node.accessible).length;
    violationCount += edges.filter((edge) => !edge.accessible).length;
  }
  violationCount += edges.filter((edge) => forbiddenEdgeKinds.has(edge.kind)).length;

  return {
    points: nodes.map((node) => node.point),
    nodeLabels: nodes.map((node) => normalizeLabel(node.label)).filter(Boolean),
    edgeKinds: edges.map((edge) => edge.kind),
    floorSequence: collapseConsecutive(nodes.map((node) => node.floorId)),
    violationCount
  };
}

function routeUsesKind(bundle: BuildingBundle, route: RouteResult, kind: RouteEdge["kind"]): boolean {
  const edgeById = new Map(bundle.routeGraph.edges.map((edge) => [edge.id, edge]));
  return route.edgeIds.some((edgeId) => edgeById.get(edgeId)?.kind === kind);
}

function resolveEndpoint(bundle: BuildingBundle, endpoint: GroundTruthEndpoint): RouteNode | undefined {
  const nodes = bundle.routeGraph.nodes;
  if (endpoint.nodeId) {
    const exact = nodes.find((node) => node.id === endpoint.nodeId);
    if (exact) return exact;
  }

  const matchesEndpoint = (node: RouteNode) =>
    (!endpoint.floorId || node.floorId === endpoint.floorId) &&
    (!endpoint.kind || node.kind === endpoint.kind);

  if (endpoint.label) {
    const normalizedTarget = normalizeLabel(endpoint.label);
    const exactLabel = nodes.find((node) => matchesEndpoint(node) && normalizeLabel(node.label) === normalizedTarget);
    if (exactLabel) return exactLabel;
    const containsLabel = nodes.find((node) => matchesEndpoint(node) && normalizeLabel(node.label).includes(normalizedTarget));
    if (containsLabel) return containsLabel;
  }

  if (endpoint.point) {
    const toleranceM = endpoint.toleranceM ?? DEFAULT_COORDINATE_TOLERANCE_M;
    let best: { node: RouteNode; distanceM: number } | undefined;
    for (const node of nodes) {
      if (!matchesEndpoint(node)) continue;
      const distanceM = distance2(node.point, endpoint.point);
      if (distanceM <= toleranceM && (!best || distanceM < best.distanceM)) {
        best = { node, distanceM };
      }
    }
    return best?.node;
  }

  return undefined;
}

function scoreGeometry(candidatePoints: Vec2[], truthPoints: Vec2[], toleranceM: number): number {
  if (candidatePoints.length === 0 || truthPoints.length === 0) return 0;
  const truthToCandidate = averageNearestDistance(truthPoints, candidatePoints);
  const candidateToTruth = averageNearestDistance(candidatePoints, truthPoints);
  const meanDistance = (truthToCandidate + candidateToTruth) / 2;
  return clamp01(1 - meanDistance / Math.max(1, toleranceM * 2));
}

function averageNearestDistance(from: Vec2[], to: Vec2[]): number {
  return (
    from.reduce((sum, point) => {
      const nearest = to.reduce((best, candidate) => Math.min(best, distance2(point, candidate)), Infinity);
      return sum + nearest;
    }, 0) / from.length
  );
}

function sequenceSimilarity<T extends string>(a: readonly T[], b: readonly T[]): number {
  if (a.length === 0 && b.length === 0) return 1;
  if (a.length === 0 || b.length === 0) return 0;
  return (2 * longestCommonSubsequenceLength(a, b)) / (a.length + b.length);
}

function longestCommonSubsequenceLength<T extends string>(a: readonly T[], b: readonly T[]): number {
  const rows = Array.from({ length: a.length + 1 }, () => Array<number>(b.length + 1).fill(0));
  for (let row = 1; row <= a.length; row += 1) {
    for (let col = 1; col <= b.length; col += 1) {
      rows[row][col] = a[row - 1] === b[col - 1] ? rows[row - 1][col - 1] + 1 : Math.max(rows[row - 1][col], rows[row][col - 1]);
    }
  }
  return rows[a.length][b.length];
}

function recall(truthLabels: readonly string[], candidateLabels: readonly string[]): number {
  const truth = new Set(truthLabels.filter(Boolean));
  if (truth.size === 0) return 1;
  const candidate = new Set(candidateLabels.filter(Boolean));
  let hits = 0;
  for (const label of truth) {
    if (candidate.has(label)) hits += 1;
  }
  return hits / truth.size;
}

function collapseConsecutive<T>(values: readonly T[]): T[] {
  const collapsed: T[] = [];
  for (const value of values) {
    if (collapsed[collapsed.length - 1] !== value) collapsed.push(value);
  }
  return collapsed;
}

function normalizeLabel(label?: string): string {
  return (label ?? "").trim().toLowerCase();
}

function distance2(a: Vec2, b: Vec2): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

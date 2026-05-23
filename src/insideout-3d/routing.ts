import type { BuildingBundle, RouteEdge, RouteNode } from "./schema.js";

export interface RouteOptions {
  accessibleOnly?: boolean;
  avoidEscalators?: boolean;
  avoidStairs?: boolean;
  elevatorOnly?: boolean;
}

export interface RouteAlternativesOptions extends RouteOptions {
  maxRoutes?: number;
  maxDepth?: number;
  maxExploredStates?: number;
}

export interface RouteResult {
  nodeIds: string[];
  edgeIds: string[];
  distanceM: number;
  totalWeightM: number;
  blocked: boolean;
  reason?: string;
  steps: RouteStep[];
}

export type RouteStepKind = RouteEdge["kind"] | "start" | "arrive";

export interface RouteStep {
  id: string;
  kind: RouteStepKind;
  instruction: string;
  fromNodeId?: string;
  toNodeId?: string;
  edgeId?: string;
  floorId?: string;
  distanceM?: number;
}

export function findRoute(bundle: BuildingBundle, startNodeId: string, endNodeId: string, options?: RouteOptions): RouteResult;
export function findRoute(
  bundle: BuildingBundle,
  startNodeId: string,
  endNodeId: string,
  options: RouteOptions = {}
): RouteResult {
  if (!isBuildingBundle(bundle)) {
    return blockedRoute("A BuildingBundle is required to compute a route");
  }

  return findRouteInBundle(bundle, startNodeId, endNodeId, options);
}

function isBuildingBundle(value: unknown): value is BuildingBundle {
  return Boolean(
    value &&
      typeof value === "object" &&
      "schemaVersion" in value &&
      (value as { schemaVersion?: unknown }).schemaVersion === "insideout.bundle.v1" &&
      "routeGraph" in value &&
      Array.isArray((value as { routeGraph?: { nodes?: unknown } }).routeGraph?.nodes) &&
      Array.isArray((value as { routeGraph?: { edges?: unknown } }).routeGraph?.edges)
  );
}

function findRouteInBundle(bundle: BuildingBundle, startNodeId: string, endNodeId: string, options: RouteOptions = {}): RouteResult {
  const routeOptions = normalizeRouteOptions(options);
  const nodes = new Map(bundle.routeGraph.nodes.map((node) => [node.id, node]));
  if (!nodes.has(startNodeId)) {
    return blockedRoute(`Unknown start node ${startNodeId}`);
  }
  if (!nodes.has(endNodeId)) {
    return blockedRoute(`Unknown destination node ${endNodeId}`);
  }

  const adjacency = buildAdjacency(bundle.routeGraph.edges, routeOptions);
  const distances = new Map<string, number>();
  const previousNode = new Map<string, string>();
  const previousEdge = new Map<string, string>();
  const queue = new Set<string>();

  for (const node of bundle.routeGraph.nodes) {
    distances.set(node.id, node.id === startNodeId ? 0 : Infinity);
    queue.add(node.id);
  }

  while (queue.size > 0) {
    let currentNodeId: string | undefined;
    let bestDistance = Infinity;
    for (const nodeId of queue) {
      const distance = distances.get(nodeId) ?? Infinity;
      if (distance < bestDistance) {
        bestDistance = distance;
        currentNodeId = nodeId;
      }
    }

    if (!currentNodeId || bestDistance === Infinity) break;
    queue.delete(currentNodeId);
    if (currentNodeId === endNodeId) break;

    for (const edge of adjacency.get(currentNodeId) ?? []) {
      const nextNodeId = edge.from === currentNodeId ? edge.to : edge.from;
      if (!queue.has(nextNodeId)) continue;
      const nextNode = nodes.get(nextNodeId);
      if (routeOptions.accessibleOnly && nextNode && !nextNode.accessible) continue;
      const candidate = bestDistance + edge.weightM;
      if (candidate < (distances.get(nextNodeId) ?? Infinity)) {
        distances.set(nextNodeId, candidate);
        previousNode.set(nextNodeId, currentNodeId);
        previousEdge.set(nextNodeId, edge.id);
      }
    }
  }

  const totalWeightM = distances.get(endNodeId) ?? Infinity;
  if (!Number.isFinite(totalWeightM)) {
    return blockedRoute("No route satisfying constraints", totalWeightM);
  }

  const nodeIds: string[] = [];
  const edgeIds: string[] = [];
  for (let current: string | undefined = endNodeId; current; current = previousNode.get(current)) {
    nodeIds.unshift(current);
    const edgeId = previousEdge.get(current);
    if (edgeId) edgeIds.unshift(edgeId);
    if (current === startNodeId) break;
  }

  const edgeById = new Map(bundle.routeGraph.edges.map((edge) => [edge.id, edge]));
  const distanceM = edgeIds.reduce((sum, edgeId) => sum + (edgeById.get(edgeId)?.distanceM ?? 0), 0);
  const route = { nodeIds, edgeIds, distanceM, totalWeightM, blocked: false, steps: [] };

  return { ...route, steps: generateRouteSteps(bundle, route) };
}

export function findRouteAlternatives(
  bundle: BuildingBundle,
  startNodeId: string,
  endNodeId: string,
  options: RouteAlternativesOptions = {}
): RouteResult[] {
  const routeOptions = normalizeRouteOptions(options);
  const nodes = new Map(bundle.routeGraph.nodes.map((node) => [node.id, node]));
  if (!nodes.has(startNodeId)) {
    return [blockedRoute(`Unknown start node ${startNodeId}`)];
  }
  if (!nodes.has(endNodeId)) {
    return [blockedRoute(`Unknown destination node ${endNodeId}`)];
  }

  const maxRoutes = Math.max(1, options.maxRoutes ?? 3);
  const maxDepth = Math.max(2, options.maxDepth ?? bundle.routeGraph.nodes.length);
  const maxExploredStates = Math.max(1, options.maxExploredStates ?? 10_000);
  const adjacency = buildAdjacency(bundle.routeGraph.edges, routeOptions);
  const results: RouteResult[] = [];
  const resultKeys = new Set<string>();
  const queue: RouteSearchState[] = [
    {
      currentNodeId: startNodeId,
      nodeIds: [startNodeId],
      edgeIds: [],
      distanceM: 0,
      totalWeightM: 0
    }
  ];

  let exploredStates = 0;
  while (queue.length > 0 && results.length < maxRoutes && exploredStates < maxExploredStates) {
    const state = popBestState(queue);
    exploredStates += 1;

    if (state.currentNodeId === endNodeId) {
      const key = state.edgeIds.join(">");
      if (!resultKeys.has(key)) {
        resultKeys.add(key);
        results.push({
          nodeIds: state.nodeIds,
          edgeIds: state.edgeIds,
          distanceM: state.distanceM,
          totalWeightM: state.totalWeightM,
          blocked: false,
          steps: []
        });
      }
      continue;
    }

    if (state.nodeIds.length >= maxDepth) continue;

    for (const edge of adjacency.get(state.currentNodeId) ?? []) {
      const nextNodeId = edge.from === state.currentNodeId ? edge.to : edge.from;
      if (state.nodeIds.includes(nextNodeId)) continue;
      const nextNode = nodes.get(nextNodeId);
      if (routeOptions.accessibleOnly && nextNode && !nextNode.accessible) continue;

      queue.push({
        currentNodeId: nextNodeId,
        nodeIds: [...state.nodeIds, nextNodeId],
        edgeIds: [...state.edgeIds, edge.id],
        distanceM: state.distanceM + edge.distanceM,
        totalWeightM: state.totalWeightM + edge.weightM
      });
    }
  }

  if (results.length === 0) {
    return [blockedRoute("No route satisfying constraints")];
  }

  return results.map((route) => ({ ...route, steps: generateRouteSteps(bundle, route) }));
}

interface RouteSearchState {
  currentNodeId: string;
  nodeIds: string[];
  edgeIds: string[];
  distanceM: number;
  totalWeightM: number;
}

function popBestState(queue: RouteSearchState[]): RouteSearchState {
  let bestIndex = 0;
  let bestWeight = queue[0].totalWeightM;
  for (let index = 1; index < queue.length; index += 1) {
    if (queue[index].totalWeightM < bestWeight) {
      bestIndex = index;
      bestWeight = queue[index].totalWeightM;
    }
  }
  const [state] = queue.splice(bestIndex, 1);
  return state;
}

function buildAdjacency(edges: RouteEdge[], options: RouteOptions): Map<string, RouteEdge[]> {
  const adjacency = new Map<string, RouteEdge[]>();
  for (const edge of edges) {
    if (shouldSkipEdge(edge, options)) continue;
    addEdge(adjacency, edge.from, edge);
    addEdge(adjacency, edge.to, edge);
  }
  return adjacency;
}

function shouldSkipEdge(edge: RouteEdge, options: RouteOptions): boolean {
  if (options.accessibleOnly && !edge.accessible) return true;
  if (options.elevatorOnly && (edge.kind === "stairs" || edge.kind === "escalator" || edge.kind === "ramp")) return true;
  if (options.avoidStairs && edge.kind === "stairs") return true;
  if (options.avoidEscalators && edge.kind === "escalator") return true;
  return false;
}

function addEdge(adjacency: Map<string, RouteEdge[]>, nodeId: string, edge: RouteEdge): void {
  const edges = adjacency.get(nodeId) ?? [];
  edges.push(edge);
  adjacency.set(nodeId, edges);
}

export function routeNodesFromIds(bundle: BuildingBundle, nodeIds: readonly string[]): RouteNode[] {
  const nodeById = new Map(bundle.routeGraph.nodes.map((node) => [node.id, node]));
  return nodeIds.map((nodeId) => {
    const node = nodeById.get(nodeId);
    if (!node) throw new Error(`Route references unknown node ${nodeId}`);
    return node;
  });
}

export function generateRouteSteps(bundle: BuildingBundle, route: Pick<RouteResult, "nodeIds" | "edgeIds" | "blocked">): RouteStep[] {
  if (route.blocked || route.nodeIds.length === 0) return [];

  const nodes = routeNodesFromIds(bundle, route.nodeIds);
  const edgeById = new Map(bundle.routeGraph.edges.map((edge) => [edge.id, edge]));
  const steps: RouteStep[] = [
    {
      id: `start:${nodes[0].id}`,
      kind: "start",
      instruction: `Start at ${nodeLabel(bundle, nodes[0])} on ${floorLabel(bundle, nodes[0].floorId)}.`,
      toNodeId: nodes[0].id,
      floorId: nodes[0].floorId
    }
  ];

  route.edgeIds.forEach((edgeId, index) => {
    const edge = edgeById.get(edgeId);
    const fromNode = nodes[index];
    const toNode = nodes[index + 1];
    if (!edge || !fromNode || !toNode) {
      throw new Error(`Route references an invalid edge/node sequence at ${edgeId}`);
    }
    steps.push(edgeStep(bundle, edge, fromNode, toNode, index));
  });

  const destination = nodes[nodes.length - 1];
  steps.push({
    id: `arrive:${destination.id}`,
    kind: "arrive",
    instruction: `Arrive at ${nodeLabel(bundle, destination)} on ${floorLabel(bundle, destination.floorId)}.`,
    fromNodeId: destination.id,
    floorId: destination.floorId
  });

  return steps;
}

function normalizeRouteOptions(options: RouteOptions): RouteOptions {
  if (!options.elevatorOnly) return options;
  return {
    ...options,
    avoidEscalators: true,
    avoidStairs: true
  };
}

function blockedRoute(reason: string, totalWeightM = Infinity): RouteResult {
  return { nodeIds: [], edgeIds: [], distanceM: 0, totalWeightM, blocked: true, reason, steps: [] };
}

function edgeStep(bundle: BuildingBundle, edge: RouteEdge, fromNode: RouteNode, toNode: RouteNode, index: number): RouteStep {
  const destination = nodeLabel(bundle, toNode);
  const fromFloor = floorLabel(bundle, fromNode.floorId);
  const toFloor = floorLabel(bundle, toNode.floorId);
  const connector = edgeLandmarkLabel(bundle, edge, destination);
  const floorSuffix = fromNode.floorId === toNode.floorId ? "" : ` on ${toFloor}`;
  let instruction: string;

  switch (edge.kind) {
    case "elevator":
      instruction = `Take ${connector} from ${fromFloor} to ${toFloor}.`;
      break;
    case "stairs":
      instruction = `Take ${connector} from ${fromFloor} to ${toFloor}.`;
      break;
    case "escalator":
      instruction = `Take the escalator from ${fromFloor} to ${toFloor}.`;
      break;
    case "ramp":
      instruction = `Use the ramp toward ${destination}${floorSuffix}.`;
      break;
    case "door":
      instruction = `Pass through the door to ${destination}${floorSuffix}.`;
      break;
    case "walk":
    default:
      instruction = `Walk ${formatDistance(edge.distanceM)} to ${destination}${floorSuffix}.`;
      break;
  }

  return {
    id: `step:${index + 1}:${edge.id}`,
    kind: edge.kind,
    instruction,
    fromNodeId: fromNode.id,
    toNodeId: toNode.id,
    edgeId: edge.id,
    floorId: toNode.floorId,
    distanceM: edge.distanceM
  };
}

function nodeLabel(bundle: BuildingBundle, node: RouteNode): string {
  return node.label ?? (node.sourceObjectId ? sourceObjectLabel(bundle, node.sourceObjectId) : undefined) ?? node.id;
}

function edgeLandmarkLabel(bundle: BuildingBundle, edge: RouteEdge, fallback: string): string {
  for (const sourceObjectId of edge.sourceObjectIds) {
    const label = sourceObjectLabel(bundle, sourceObjectId);
    if (label) return label;
  }
  return fallback;
}

function sourceObjectLabel(bundle: BuildingBundle, sourceObjectId: string): string | undefined {
  const space = bundle.spaces.find((candidate) => candidate.id === sourceObjectId);
  if (space?.label) return space.label;

  const connector = bundle.verticalConnectors.find((candidate) => candidate.id === sourceObjectId);
  if (connector?.label) return connector.label;

  return undefined;
}

function floorLabel(bundle: BuildingBundle, floorId: string): string {
  const floor = bundle.floors.find((candidate) => candidate.id === floorId);
  return floor?.levelRef ? `floor ${floor.levelRef}` : floorId;
}

function formatDistance(distanceM: number): string {
  if (distanceM < 10) return `${Math.round(distanceM * 10) / 10} m`;
  return `${Math.round(distanceM)} m`;
}

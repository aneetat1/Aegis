import type { BuildingBundle, RouteEdge, RouteNode } from "./schema.js";

export interface RouteOptions {
  accessibleOnly?: boolean;
  avoidEscalators?: boolean;
  avoidStairs?: boolean;
}

export interface RouteResult {
  nodeIds: string[];
  edgeIds: string[];
  distanceM: number;
  totalWeightM: number;
  blocked: boolean;
  reason?: string;
}

export function findRoute(bundle: BuildingBundle, startNodeId: string, endNodeId: string, options: RouteOptions = {}): RouteResult {
  const nodes = new Map(bundle.routeGraph.nodes.map((node) => [node.id, node]));
  if (!nodes.has(startNodeId)) {
    return { nodeIds: [], edgeIds: [], distanceM: 0, totalWeightM: Infinity, blocked: true, reason: `Unknown start node ${startNodeId}` };
  }
  if (!nodes.has(endNodeId)) {
    return { nodeIds: [], edgeIds: [], distanceM: 0, totalWeightM: Infinity, blocked: true, reason: `Unknown destination node ${endNodeId}` };
  }

  const adjacency = buildAdjacency(bundle.routeGraph.edges, options);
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
      if (options.accessibleOnly && nextNode && !nextNode.accessible) continue;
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
    return { nodeIds: [], edgeIds: [], distanceM: 0, totalWeightM, blocked: true, reason: "No route satisfying constraints" };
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

  return { nodeIds, edgeIds, distanceM, totalWeightM, blocked: false };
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

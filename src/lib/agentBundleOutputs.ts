import type { AgentTodo, BuildingBundle, RouteDirection, RouteEdge } from "../insideout-3d/schema.js";

export type AgentBundleSummary = {
  sourceCount: number;
  floorCount: number;
  spaceCount: number;
  poiCount: number;
  connectorCount: number;
  graphNodeCount: number;
  graphEdgeCount: number;
  elevatorRouteExists: boolean;
  accessibleRouteExists: boolean;
  uncertaintyIssues: string[];
  routeDirectionCount: number;
};

export type RouteStatus = {
  blocked: boolean;
  distanceM: number;
  totalWeightM: number;
  elevatorRouteExists: boolean;
  reason?: string;
};

export function summarizeBundle(bundle: BuildingBundle, routeDirection?: RouteDirection): AgentBundleSummary {
  const accessibleRoute = routeDirection
    ? routeStatusFromDirection(bundle, routeDirection, {
        accessibleOnly: true,
        elevatorOnly: true,
      })
    : {
        blocked: !bundle.accessibility.elevatorOnlyRouteAvailable,
        distanceM: 0,
        totalWeightM: 0,
        elevatorRouteExists:
          bundle.accessibility.elevatorOnlyRouteAvailable &&
          bundle.accessibility.accessibleVerticalConnectorIds.length > 0,
      };

  return {
    sourceCount: bundle.sourceRegistry.length,
    floorCount: bundle.floors.length,
    spaceCount: bundle.spaces.length,
    poiCount: bundle.pointsOfInterest.length,
    connectorCount: bundle.verticalConnectors.length,
    graphNodeCount: bundle.routeGraph.nodes.length,
    graphEdgeCount: bundle.routeGraph.edges.length,
    elevatorRouteExists: !accessibleRoute.blocked && accessibleRoute.elevatorRouteExists,
    accessibleRouteExists: !accessibleRoute.blocked,
    uncertaintyIssues: bundle.uncertainties.map((uncertainty) => uncertainty.issue),
    routeDirectionCount: bundle.routeDirections.length,
  };
}

export function agentOutputFromBundle(agent: AgentTodo, summary: AgentBundleSummary): string {
  switch (agent.id) {
    case "source_scout_agent":
      return `${summary.sourceCount} ${pluralize("source", summary.sourceCount)} in source_registry`;
    case "parser_agent":
      return `${summary.floorCount} ${pluralize("floor", summary.floorCount)} / ${summary.spaceCount} ${pluralize("space", summary.spaceCount)} normalized`;
    case "vision_layout_agent":
      return `${summary.poiCount} ${pluralize("POI", summary.poiCount)} / ${summary.connectorCount} ${pluralize("connector", summary.connectorCount)} extracted`;
    case "graph_builder_agent":
      return `${summary.graphNodeCount} ${pluralize("node", summary.graphNodeCount)} / ${summary.graphEdgeCount} ${pluralize("edge", summary.graphEdgeCount)} in route_graph`;
    case "accessibility_agent":
      return summary.elevatorRouteExists
        ? "Elevator route exists in accessible profile"
        : summary.accessibleRouteExists
          ? "Accessible profile exists without elevator"
          : "No accessible elevator route in bundle";
    case "verifier_agent":
      return formatUncertaintyOutput(summary.uncertaintyIssues);
    case "directions_agent":
      return `${summary.routeDirectionCount} ${pluralize("route profile", summary.routeDirectionCount)} available`;
    case "three_d_compile_agent":
      return `${summary.floorCount} ${pluralize("floor", summary.floorCount)} / ${summary.spaceCount} ${pluralize("space", summary.spaceCount)} ready for 3D scene`;
    default:
      return agent.completionSummary;
  }
}

export function routeStatusFromDirection(
  bundle: BuildingBundle,
  routeDirection: RouteDirection,
  options: { accessibleOnly?: boolean; elevatorOnly?: boolean } = {},
): RouteStatus {
  const edgeById = new Map(bundle.routeGraph.edges.map((edge) => [edge.id, edge]));
  const edges: RouteEdge[] = [];

  for (const edgeId of routeDirection.edgeIds) {
    const edge = edgeById.get(edgeId);
    if (!edge) {
      return {
        blocked: true,
        distanceM: 0,
        totalWeightM: Infinity,
        elevatorRouteExists: false,
        reason: `Route profile references missing edge ${edgeId}.`,
      };
    }
    edges.push(edge);
  }

  if (options.accessibleOnly && edges.some((edge) => !edge.accessible)) {
    return {
      blocked: true,
      distanceM: routeDirection.totalDistanceM,
      totalWeightM: routeDirection.totalWeightM,
      elevatorRouteExists: edges.some((edge) => edge.kind === "elevator"),
      reason: "Route profile includes an edge that is not accessible.",
    };
  }

  if (options.elevatorOnly && edges.some((edge) => edge.kind === "stairs" || edge.kind === "escalator")) {
    return {
      blocked: true,
      distanceM: routeDirection.totalDistanceM,
      totalWeightM: routeDirection.totalWeightM,
      elevatorRouteExists: edges.some((edge) => edge.kind === "elevator"),
      reason: "Elevator profile includes stairs or escalators.",
    };
  }

  return {
    blocked: false,
    distanceM: routeDirection.totalDistanceM,
    totalWeightM: routeDirection.totalWeightM,
    elevatorRouteExists: edges.some((edge) => edge.kind === "elevator"),
  };
}

function formatUncertaintyOutput(issues: string[]): string {
  if (issues.length === 0) {
    return "No uncertainties listed in bundle";
  }

  return `${issues.length} ${pluralize("uncertainty", issues.length)}: ${issues.join("; ")}`;
}

function pluralize(noun: string, count: number): string {
  if (count === 1) {
    return noun;
  }

  if (noun.endsWith("y")) {
    return `${noun.slice(0, -1)}ies`;
  }

  return `${noun}s`;
}

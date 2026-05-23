import { describe, expect, it } from "vitest";
import { productionAgentHandoff } from "../src/data/productionAgentHandoff";
import { sfMontgomeryStationGroundTruthBundle } from "../src/insideout-3d/examples/sfMontgomeryStationGroundTruth";
import { agentOutputFromBundle, routeStatusFromDirection, summarizeBundle } from "../src/lib/agentBundleOutputs";
import type { AgentTodo, RouteDirection } from "../src/insideout-3d/schema";

describe("agent bundle outputs", () => {
  it("renders core managed-agent outputs from bundle counts", () => {
    const summary = summarizeBundle(sfMontgomeryStationGroundTruthBundle);

    expect(outputFor("source_scout_agent", summary)).toBe(
      `${sfMontgomeryStationGroundTruthBundle.sourceRegistry.length} sources in source_registry`,
    );
    expect(outputFor("vision_layout_agent", summary)).toBe(
      `${sfMontgomeryStationGroundTruthBundle.pointsOfInterest.length} POIs / ${sfMontgomeryStationGroundTruthBundle.verticalConnectors.length} connectors extracted`,
    );
    expect(outputFor("graph_builder_agent", summary)).toBe(
      `${sfMontgomeryStationGroundTruthBundle.routeGraph.nodes.length} nodes / ${sfMontgomeryStationGroundTruthBundle.routeGraph.edges.length} edges in route_graph`,
    );
    expect(outputFor("accessibility_agent", summary)).toBe("Elevator route exists in accessible profile");
  });

  it("changes output when cloned bundle data changes", () => {
    const mutated = structuredClone(sfMontgomeryStationGroundTruthBundle);
    mutated.sourceRegistry.push({
      ...mutated.sourceRegistry[0],
      id: "extra-test-source",
      title: "Extra test source",
    });
    mutated.pointsOfInterest.push({
      ...mutated.pointsOfInterest[0],
      id: "extra-test-poi",
      label: "Extra Test POI",
    });
    mutated.routeGraph.nodes.push({
      ...mutated.routeGraph.nodes[0],
      id: "extra_test_node",
      label: "Extra Test Node",
    });
    mutated.routeGraph.edges.push({
      ...mutated.routeGraph.edges[0],
      id: "extra_test_edge",
      from: "extra_test_node",
      to: mutated.routeGraph.nodes[0].id,
    });

    const summary = summarizeBundle(mutated);

    expect(outputFor("source_scout_agent", summary)).toBe(
      `${sfMontgomeryStationGroundTruthBundle.sourceRegistry.length + 1} sources in source_registry`,
    );
    expect(outputFor("vision_layout_agent", summary)).toBe(
      `${sfMontgomeryStationGroundTruthBundle.pointsOfInterest.length + 1} POIs / ${sfMontgomeryStationGroundTruthBundle.verticalConnectors.length} connectors extracted`,
    );
    expect(outputFor("graph_builder_agent", summary)).toBe(
      `${sfMontgomeryStationGroundTruthBundle.routeGraph.nodes.length + 1} nodes / ${sfMontgomeryStationGroundTruthBundle.routeGraph.edges.length + 1} edges in route_graph`,
    );
  });

  it("detects when an elevator-only profile is not actually elevator-safe", () => {
    const fastestRouteStatus = routeStatusFromDirection(sfMontgomeryStationGroundTruthBundle, stairsRouteDirection, {
      accessibleOnly: true,
      elevatorOnly: true,
    });

    expect(fastestRouteStatus.blocked).toBe(true);
    expect(fastestRouteStatus.reason).toBe("Route profile includes an edge that is not accessible.");
  });

  it("lists verifier uncertainties directly from the bundle", () => {
    const mutated = structuredClone(sfMontgomeryStationGroundTruthBundle);
    mutated.uncertainties = [
      {
        ...mutated.uncertainties[0],
        issue: "Live source must be refreshed before passenger routing.",
      },
    ];

    const summary = summarizeBundle(mutated);

    expect(outputFor("verifier_agent", summary)).toBe(
      "1 uncertainty: Live source must be refreshed before passenger routing.",
    );
  });
});

function outputFor(agentId: string, summary: ReturnType<typeof summarizeBundle>): string {
  return agentOutputFromBundle(agentById(agentId), summary);
}

function agentById(agentId: string): AgentTodo {
  const agent = productionAgentHandoff.subAgents.find((candidate) => candidate.id === agentId);
  if (!agent) {
    throw new Error(`Missing test agent ${agentId}`);
  }
  return agent;
}

const stairsRouteDirection: RouteDirection = {
  id: "test_stairs_route",
  label: "Stairs route",
  profile: "fastest",
  startNodeId: "osm-node-1677860418-l0",
  destinationNodeId: "a2-stairs-b1",
  nodeIds: ["osm-node-1677860418-l0", "a2-stairs-b1"],
  edgeIds: ["edge_a2_stairs_down"],
  totalDistanceM: 5,
  totalWeightM: 8,
  steps: [
    {
      id: "test_stairs_step",
      floorId: "L0",
      action: "take_stairs",
      instruction: "Take the A2 stairs.",
      fromNodeId: "osm-node-1677860418-l0",
      toNodeId: "a2-stairs-b1",
      edgeId: "edge_a2_stairs_down",
      distanceM: 5,
      accessible: false,
    },
  ],
  confidence: 0.9,
};

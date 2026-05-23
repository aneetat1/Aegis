import { describe, expect, it } from "vitest";
import { findRoute, generateRouteSteps } from "../../src/insideout-3d/index.js";
import { sfMontgomeryStationGroundTruthBundle } from "../../src/insideout-3d/examples/sfMontgomeryStationGroundTruth.js";

describe("bundle routing", () => {
  it("computes the fastest route from graph weights", () => {
    const route = findRoute(sfMontgomeryStationGroundTruthBundle, "osm-node-1677860418-l0", "osm-node-5015578938-b2");

    expect(route.blocked).toBe(false);
    expect(route.edgeIds).toContain("edge_a2_stairs_down");
    expect(route.edgeIds).toContain("edge_muni_stairs_down");
    expect(route.edgeIds).not.toContain("edge_platform_elevator_to_muni");
  });

  it("computes an elevator-only route instead of hardcoding directions", () => {
    const route = findRoute(sfMontgomeryStationGroundTruthBundle, "street-elevator-l0", "osm-node-5015578938-b2", {
      accessibleOnly: true,
      elevatorOnly: true
    });

    expect(route.blocked).toBe(false);
    expect(route.edgeIds).toContain("edge_street_elevator_down");
    expect(route.edgeIds).toContain("edge_platform_elevator_to_muni");
    expect(route.edgeIds).not.toContain("edge_muni_stairs_down");
    expect(route.steps.some((step) => step.kind === "elevator")).toBe(true);
  });

  it("generates route steps from graph nodes, edges, and floor metadata", () => {
    const route = findRoute(sfMontgomeryStationGroundTruthBundle, "street-elevator-l0", "osm-node-5015578938-b2", {
      accessibleOnly: true,
      elevatorOnly: true
    });
    const steps = generateRouteSteps(sfMontgomeryStationGroundTruthBundle, route);

    expect(steps[0]).toMatchObject({
      kind: "start",
      instruction: "Start at Street elevator on floor Street."
    });
    expect(steps.at(-1)).toMatchObject({
      kind: "arrive",
      instruction: "Arrive at Montgomery Street Muni platform on floor Muni Platform."
    });
    expect(steps.some((step) => step.edgeId === "edge_platform_elevator_to_muni" && step.kind === "elevator")).toBe(true);
  });
});

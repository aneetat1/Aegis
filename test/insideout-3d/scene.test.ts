import { describe, expect, it } from "vitest";
import { compileBuildingScene, demoAcademicBuildingBundle, findRoute, validateBuildingBundle } from "../../src/insideout-3d/index.js";

describe("building bundle to scene", () => {
  it("validates the demo bundle without errors", () => {
    const result = validateBuildingBundle(demoAcademicBuildingBundle);
    expect(result.issues.filter((issue) => issue.severity === "error")).toEqual([]);
  });

  it("compiles source-backed spaces, labels, connectors, graph edges, and route", () => {
    const route = findRoute(demoAcademicBuildingBundle, "entrance_main_node", "room_204_node", { accessibleOnly: true, avoidStairs: true });
    const scene = compileBuildingScene(demoAcademicBuildingBundle, { route });

    expect(route.blocked).toBe(false);
    expect(route.edgeIds).toContain("edge_elevator_vertical");
    expect(route.edgeIds).not.toContain("edge_stairs_vertical");
    expect(scene.floors).toHaveLength(2);
    expect(scene.spaces).toHaveLength(8);
    expect(scene.connectors).toHaveLength(2);
    expect(scene.labels.some((label) => label.text.includes("204"))).toBe(true);
    expect(scene.routes[0].points).toHaveLength(route.nodeIds.length);
    expect(scene.stats.lowConfidencePrimitiveCount).toBeGreaterThan(0);
  });

  it("uses deterministic floor elevations for multi-floor route points", () => {
    const route = findRoute(demoAcademicBuildingBundle, "entrance_main_node", "room_204_node", { accessibleOnly: true });
    const scene = compileBuildingScene(demoAcademicBuildingBundle, { route });
    const yValues = scene.routes[0].points.map((point) => point[1]);

    expect(Math.min(...yValues)).toBeCloseTo(0.34);
    expect(Math.max(...yValues)).toBeCloseTo(4.34);
  });
});

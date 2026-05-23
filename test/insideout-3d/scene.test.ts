import { describe, expect, it } from "vitest";
import { compileBuildingScene, findRoute, validateBuildingBundle } from "../../src/insideout-3d/index.js";
import { sfMontgomeryStationGroundTruthBundle } from "../../src/insideout-3d/examples/sfMontgomeryStationGroundTruth.js";

describe("building bundle to scene", () => {
  it("validates the ground-truth bundle without errors", () => {
    const result = validateBuildingBundle(sfMontgomeryStationGroundTruthBundle);
    expect(result.issues.filter((issue) => issue.severity === "error")).toEqual([]);
  });

  it("compiles source-backed spaces, labels, connectors, graph edges, and route", () => {
    const route = findRoute(sfMontgomeryStationGroundTruthBundle, "street-elevator-l0", "osm-node-5015578938-b2", {
      accessibleOnly: true,
      avoidStairs: true
    });
    const scene = compileBuildingScene(sfMontgomeryStationGroundTruthBundle, { route });

    expect(route.blocked).toBe(false);
    expect(route.edgeIds).toContain("edge_platform_elevator_to_muni");
    expect(route.edgeIds).not.toContain("edge_muni_stairs_down");
    expect(scene.floors).toHaveLength(4);
    expect(scene.spaces.length).toBeGreaterThanOrEqual(8);
    expect(scene.connectors.length).toBeGreaterThanOrEqual(2);
    expect(scene.labels.some((label) => label.text.includes("Muni"))).toBe(true);
    expect(scene.routes[0].points).toHaveLength(route.nodeIds.length);
    expect(scene.stats.lowConfidencePrimitiveCount).toBeGreaterThan(0);
  });

  it("uses deterministic floor elevations for multi-floor route points", () => {
    const route = findRoute(sfMontgomeryStationGroundTruthBundle, "street-elevator-l0", "osm-node-5015578938-b2", { accessibleOnly: true });
    const scene = compileBuildingScene(sfMontgomeryStationGroundTruthBundle, { route });
    const yValues = scene.routes[0].points.map((point) => point[1]);

    expect(Math.min(...yValues)).toBeLessThan(0);
    expect(Math.max(...yValues)).toBeGreaterThan(Math.min(...yValues));
  });

  it("preserves source evidence and uncertainty signals for visible primitives", () => {
    const scene = compileBuildingScene(sfMontgomeryStationGroundTruthBundle);

    expect(scene.spaces.every((space) => space.evidenceSourceIds.length > 0)).toBe(true);
    expect(scene.uncertainties.length).toBeGreaterThan(0);
    expect(scene.stats.lowConfidencePrimitiveCount).toBe(scene.uncertainties.length);
  });
});

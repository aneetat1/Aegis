import { describe, expect, it } from "vitest";
import { validateBuildingBundle } from "../../src/insideout-3d/index.js";
import { sfMontgomeryStationGroundTruthBundle } from "../../src/insideout-3d/examples/sfMontgomeryStationGroundTruth.js";

describe("bundle validation", () => {
  it("catches graph edges that point at missing nodes", () => {
    const broken = structuredClone(sfMontgomeryStationGroundTruthBundle);
    broken.routeGraph.edges[0] = {
      ...broken.routeGraph.edges[0],
      to: "missing_node"
    };

    const result = validateBuildingBundle(broken);
    expect(result.issues.some((issue) => issue.code === "unknown_graph_endpoint" && issue.severity === "error")).toBe(true);
  });

  it("flags unknown source references without blocking render compilation", () => {
    const broken = structuredClone(sfMontgomeryStationGroundTruthBundle);
    broken.spaces[0] = {
      ...broken.spaces[0],
      sourceIds: ["missing_source"]
    };

    const result = validateBuildingBundle(broken);
    expect(result.issues.some((issue) => issue.code === "unknown_source" && issue.severity === "warning")).toBe(true);
    expect(result.issues.some((issue) => issue.severity === "error")).toBe(false);
  });
});

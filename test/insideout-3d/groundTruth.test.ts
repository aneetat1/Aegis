import { describe, expect, it } from "vitest";
import {
  compareBundleToGroundTruth,
  findRouteAlternatives,
  sfGroundTruthDataOptions,
  sfMontgomeryStationGroundTruthBenchmark,
  sfMontgomeryStationGroundTruthBundle,
  validateBuildingBundle
} from "../../src/insideout-3d/index.js";

describe("SF ground truth benchmark", () => {
  it("keeps Montgomery Station as the primary executable option", () => {
    const primaryOption = sfGroundTruthDataOptions.find((option) => option.id === "sf-montgomery-station-osm-bart");

    expect(primaryOption?.fit).toBe("primary");
    expect(primaryOption?.strengths).toContain("Accessible and non-accessible alternatives");
    expect(sfGroundTruthDataOptions.some((option) => option.id === "sf-japan-center-osm")).toBe(true);
    expect(sfGroundTruthDataOptions.some((option) => option.id === "sfo-official-interactive-map")).toBe(true);
  });

  it("validates the Montgomery Station seed bundle", () => {
    const result = validateBuildingBundle(sfMontgomeryStationGroundTruthBundle);

    expect(result.issues.filter((issue) => issue.severity === "error")).toEqual([]);
  });

  it("finds multiple non-accessible route alternatives", () => {
    const alternatives = findRouteAlternatives(
      sfMontgomeryStationGroundTruthBundle,
      "osm-node-1677860418-l0",
      "osm-node-5015578938-b2",
      { maxRoutes: 2 }
    );

    expect(alternatives).toHaveLength(2);
    expect(alternatives[0].blocked).toBe(false);
    expect(alternatives[0].edgeIds).toContain("edge_a2_stairs_down");
  });

  it("scores an identical final output as a passing benchmark", () => {
    const report = compareBundleToGroundTruth(sfMontgomeryStationGroundTruthBundle, sfMontgomeryStationGroundTruthBenchmark);

    expect(report.passed).toBe(true);
    expect(report.score).toBeCloseTo(1);
    expect(report.caseComparisons.every((comparison) => comparison.passed)).toBe(true);
  });

  it("fails an accessible route when the candidate removes the platform elevator", () => {
    const candidate = structuredClone(sfMontgomeryStationGroundTruthBundle);
    candidate.routeGraph.edges = candidate.routeGraph.edges.filter((edge) => edge.kind !== "elevator");

    const report = compareBundleToGroundTruth(candidate, sfMontgomeryStationGroundTruthBenchmark);
    const accessibleComparison = report.caseComparisons.find((comparison) => comparison.caseId === "montgomery-elevator-to-muni-accessible");

    expect(report.passed).toBe(false);
    expect(accessibleComparison?.passed).toBe(false);
    expect(accessibleComparison?.issues.join(" ")).toContain("No route satisfying constraints");
  });
});

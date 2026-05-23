import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { sfMontgomeryStationGroundTruthBundle } from "../src/insideout-3d/examples/sfMontgomeryStationGroundTruth";
import { parseProductionBuildingBundle, productionBlockers } from "../src/lib/productionBundle";

describe("production runtime wiring", () => {
  it("does not import static building fixtures into the app runtime", () => {
    const app = readFileSync("src/App.tsx", "utf8");
    const routing = readFileSync("src/insideout-3d/routing.ts", "utf8");
    const publicIndex = readFileSync("src/insideout-3d/index.ts", "utf8");

    expect(existsSync("src/data/demoBuildingBundle.ts")).toBe(false);
    expect(existsSync("test/insideout-3d/demo-building-bundle.test.ts")).toBe(false);
    expect(app).not.toMatch(/demoBuildingBundle|DEFAULT_BUILDING|getDemoRouteDirection|activeBundle/);
    expect(app).not.toMatch(/allowNonProductionMarkers/);
    expect(app).toMatch(/runGeminiBuildingExtraction/);
    expect(app).toMatch(/parseProductionBuildingBundle/);
    expect(app).toMatch(/selectRouteDirection/);
    expect(routing).not.toMatch(/demoAcademicBuildingBundle|examples\/demoAcademicBuilding/);
    expect(publicIndex).not.toMatch(/examples\/demoAcademicBuilding/);
  });

  it("accepts source-backed ground-truth bundle JSON", () => {
    const result = parseProductionBuildingBundle(sfMontgomeryStationGroundTruthBundle);

    expect(result.bundle?.sourceRegistry.length).toBeGreaterThan(0);
    expect(productionBlockers(result.issues)).toEqual([]);
  });

  it("rejects static placeholder source markers before the app can render them", () => {
    const bundle = structuredClone(sfMontgomeryStationGroundTruthBundle);
    bundle.sourceRegistry[0] = {
      ...bundle.sourceRegistry[0],
      id: "simulated-directory-extraction",
      title: "Simulated MVP directory extraction",
      notes: "Placeholder geometry for a demo route."
    };

    const result = parseProductionBuildingBundle(bundle);
    const blockers = productionBlockers(result.issues);

    expect(blockers.map((issue) => issue.code)).toContain("non_production_bundle_marker");
  });

  it("does not expose a production-marker bypass", () => {
    const productionBundleSource = readFileSync("src/lib/productionBundle.ts", "utf8");
    const bundle = structuredClone(sfMontgomeryStationGroundTruthBundle);
    bundle.sourceRegistry[0] = {
      ...bundle.sourceRegistry[0],
      id: "simulated-directory-extraction",
      title: "Simulated MVP directory extraction",
      notes: "Placeholder geometry for a demo route."
    };

    const result = parseProductionBuildingBundle(bundle);

    expect(productionBundleSource).not.toMatch(/allowNonProductionMarkers/);
    expect(productionBlockers(result.issues).map((issue) => issue.code)).toContain("non_production_bundle_marker");
  });
});

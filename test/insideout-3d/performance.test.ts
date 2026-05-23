import { describe, expect, it } from "vitest";
import { compileBuildingScene, createSpaceFromTemplate } from "../../src/insideout-3d/index.js";
import { sfMontgomeryStationGroundTruthBundle } from "../../src/insideout-3d/examples/sfMontgomeryStationGroundTruth.js";

describe("scene performance hints", () => {
  it("marks repeated room primitives as instancing candidates", () => {
    const largeBundle = structuredClone(sfMontgomeryStationGroundTruthBundle);
    largeBundle.spaces = Array.from({ length: 60 }, (_, index) =>
      createSpaceFromTemplate({
        id: `room_${index}`,
        floorId: "L0",
        templateId: "space.rectangular_room",
        type: "room",
        origin: [(index % 12) * 6, Math.floor(index / 12) * 5],
        widthM: 5,
        depthM: 4,
        label: `Room ${index}`,
        ref: `${100 + index}`,
        confidence: 0.86,
        sourceIds: ["osm-montgomery-indoor-2026-05-23"],
        accuracy: "source_aligned"
      })
    );
    largeBundle.walkableAreas = [];
    largeBundle.wallsOrBarriers = [];
    largeBundle.verticalConnectors = [];
    largeBundle.routeGraph = { nodes: [], edges: [] };
    largeBundle.routeDirections = [];

    const scene = compileBuildingScene(largeBundle, { instancingThreshold: 20 });
    const roomGroup = scene.instancingGroups.find((group) => group.key === "space:space.room:room");

    expect(roomGroup?.count).toBe(60);
    expect(roomGroup?.shouldInstance).toBe(true);
    expect(scene.stats.estimatedStaticDrawCalls).toBeLessThan(80);
  });

  it("keeps very large scene output grouped for fast viewer navigation", () => {
    const largeBundle = structuredClone(sfMontgomeryStationGroundTruthBundle);
    largeBundle.spaces = Array.from({ length: 1000 }, (_, index) =>
      createSpaceFromTemplate({
        id: `dense_room_${index}`,
        floorId: index < 500 ? "L0" : "B1",
        templateId: "space.rectangular_room",
        type: index % 8 === 0 ? "store" : "room",
        origin: [(index % 40) * 5.2, Math.floor((index % 500) / 40) * 4.8],
        widthM: 4.6,
        depthM: 3.9,
        label: `Room ${index}`,
        ref: `${1000 + index}`,
        confidence: 0.86,
        sourceIds: ["osm-montgomery-indoor-2026-05-23"],
        accuracy: "source_aligned"
      })
    );
    largeBundle.walkableAreas = [];
    largeBundle.wallsOrBarriers = [];
    largeBundle.verticalConnectors = [];
    largeBundle.routeGraph = { nodes: [], edges: [] };
    largeBundle.routeDirections = [];

    const scene = compileBuildingScene(largeBundle, { instancingThreshold: 30 });
    const instancedCount = scene.instancingGroups
      .filter((group) => group.shouldInstance)
      .reduce((sum, group) => sum + group.count, 0);

    expect(scene.spaces).toHaveLength(1000);
    expect(instancedCount).toBeGreaterThan(900);
    expect(scene.stats.estimatedStaticDrawCalls).toBeLessThan(80);
  });
});

import { describe, expect, it } from "vitest";
import { compileBuildingScene, createSpaceFromTemplate, demoAcademicBuildingBundle } from "../../src/insideout-3d/index.js";

describe("scene performance hints", () => {
  it("marks repeated room primitives as instancing candidates", () => {
    const largeBundle = structuredClone(demoAcademicBuildingBundle);
    largeBundle.spaces = Array.from({ length: 60 }, (_, index) =>
      createSpaceFromTemplate({
        id: `room_${index}`,
        floorId: "L1",
        templateId: "space.rectangular_room",
        type: "room",
        origin: [(index % 12) * 6, Math.floor(index / 12) * 5],
        widthM: 5,
        depthM: 4,
        label: `Room ${index}`,
        ref: `${100 + index}`,
        confidence: 0.86,
        sourceIds: ["upload-floorplan-demo"],
        accuracy: "source_aligned"
      })
    );
    largeBundle.walkableAreas = [];
    largeBundle.wallsOrBarriers = [];
    largeBundle.verticalConnectors = [];
    largeBundle.routeGraph = { nodes: [], edges: [] };

    const scene = compileBuildingScene(largeBundle, { instancingThreshold: 20 });
    const roomGroup = scene.instancingGroups.find((group) => group.key === "space:space.room:room");

    expect(roomGroup?.count).toBe(60);
    expect(roomGroup?.shouldInstance).toBe(true);
    expect(scene.stats.estimatedStaticDrawCalls).toBeLessThan(80);
  });
});

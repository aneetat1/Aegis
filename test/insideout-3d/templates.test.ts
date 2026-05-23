import { describe, expect, it } from "vitest";
import { createSpaceFromTemplate } from "../../src/insideout-3d/templates.js";
import { polygonArea } from "../../src/insideout-3d/geometry.js";

describe("3D templates", () => {
  it("creates rectangular room geometry in meters", () => {
    const room = createSpaceFromTemplate({
      id: "room_101",
      floorId: "L1",
      templateId: "space.rectangular_room",
      type: "room",
      origin: [10, 5],
      widthM: 6,
      depthM: 4,
      confidence: 0.9
    });

    expect(room.polygon).toHaveLength(4);
    expect(polygonArea(room.polygon)).toBeCloseTo(24);
    expect(room.templateId).toBe("space.rectangular_room");
  });

  it("supports vertex tweaks for source-aligned L-shaped rooms", () => {
    const room = createSpaceFromTemplate({
      id: "room_l",
      floorId: "L1",
      templateId: "space.l_shaped_room",
      type: "room",
      origin: [0, 0],
      widthM: 8,
      depthM: 8,
      cutoutWidthM: 3,
      cutoutDepthM: 3,
      vertexTweaksM: [[0, 0], [0.2, 0], [0, 0], [0, -0.1], [0, 0], [0, 0]],
      confidence: 0.74,
      accuracy: "inferred_adjusted"
    });

    expect(room.polygon).toHaveLength(6);
    expect(room.accuracy).toBe("inferred_adjusted");
    expect(polygonArea(room.polygon)).toBeGreaterThan(54);
  });
});

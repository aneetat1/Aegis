import { describe, expect, it } from "vitest";
import {
  MODEL_PRESETS,
  compileBuildingScene,
  modelPresetForConnector,
  modelPresetForSpace
} from "../../src/insideout-3d/index.js";
import { sfMontgomeryStationGroundTruthBundle } from "../../src/insideout-3d/examples/sfMontgomeryStationGroundTruth.js";

describe("prebuilt model presets", () => {
  it("covers every core connector type with a swappable render preset", () => {
    for (const kind of ["elevator", "stairs", "escalator", "ramp"] as const) {
      const preset = modelPresetForConnector({ kind });
      expect(preset).toBeDefined();
      expect(preset.appliesTo).toContain(kind);
      expect(preset.swapGuidance.length).toBeGreaterThan(20);
    }
  });

  it("maps spaces to prebuilt room or walkable geometry presets", () => {
    expect(modelPresetForSpace({ type: "room" }).id).toBe("space.room-block");
    expect(modelPresetForSpace({ type: "store" }).id).toBe("space.room-block");
    expect(modelPresetForSpace({ type: "corridor" }).id).toBe("space.walkable-strip");
    expect(modelPresetForSpace({ type: "lobby" }).id).toBe("space.walkable-strip");
  });

  it("keeps scene primitives compatible with available presets", () => {
    const scene = compileBuildingScene(sfMontgomeryStationGroundTruthBundle);
    const presetIds = new Set(Object.keys(MODEL_PRESETS));

    expect(scene.spaces.every((space) => presetIds.has(modelPresetForSpace(space).id))).toBe(true);
    expect(scene.connectors.every((connector) => presetIds.has(modelPresetForConnector(connector).id))).toBe(true);
    expect(presetIds.has("route.active-tube")).toBe(true);
    expect(presetIds.has("label.billboard")).toBe(true);
  });
});

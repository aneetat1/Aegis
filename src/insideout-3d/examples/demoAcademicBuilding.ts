import type { BuildingBundle } from "../schema.js";

export const demoAcademicBuildingBundle: BuildingBundle = {
  schemaVersion: "insideout.bundle.v1",
  buildingIdentity: {
    name: "Demo Academic Building",
    formattedAddress: "1 Demo Walk, Example City",
    sourceConfidence: 0.92
  },
  sourceRegistry: [
    {
      id: "upload-floorplan-demo",
      title: "Uploaded demo floor plans",
      sourceType: "user_upload",
      trustLevel: "primary",
      notes: "Synthetic two-floor example for template and route validation."
    },
    {
      id: "inferred-hallways-demo",
      title: "Verifier-approved hallway inference",
      sourceType: "inference",
      trustLevel: "inferred"
    }
  ],
  exterior: {
    numFloors: 2,
    heightM: 8
  },
  floors: [
    {
      id: "L1",
      levelIndex: 1,
      levelRef: "1",
      elevationM: 0,
      floorHeightM: 4,
      slabThicknessM: 0.18,
      sourceImageIds: ["upload-floorplan-demo"],
      coordinateSystem: {
        units: "meters",
        metersPerUnit: 1,
        origin: [0, 0],
        rotationDegrees: 0,
        yAxis: "up"
      },
      confidence: 0.94
    },
    {
      id: "L2",
      levelIndex: 2,
      levelRef: "2",
      elevationM: 4,
      floorHeightM: 4,
      slabThicknessM: 0.18,
      sourceImageIds: ["upload-floorplan-demo"],
      coordinateSystem: {
        units: "meters",
        metersPerUnit: 1,
        origin: [0, 0],
        rotationDegrees: 0,
        yAxis: "up"
      },
      confidence: 0.94
    }
  ],
  spaces: [
    {
      id: "entrance_main",
      floorId: "L1",
      type: "entrance_zone",
      label: "Main Entrance",
      polygon: [[-4, -2], [4, -2], [4, 2], [-4, 2]],
      heightM: 0.08,
      templateId: "entrance.portal",
      accuracy: "source_aligned",
      sourceIds: ["upload-floorplan-demo"],
      evidence: [{ sourceId: "upload-floorplan-demo", confidence: 0.92, note: "Entrance label and door marker." }],
      confidence: 0.92
    },
    {
      id: "hall_l1",
      floorId: "L1",
      type: "corridor",
      label: "Main Hall",
      polygon: [[4, -2], [26, -2], [26, 2], [4, 2]],
      heightM: 0.06,
      templateId: "corridor.straight",
      accuracy: "inferred_adjusted",
      sourceIds: ["inferred-hallways-demo"],
      evidence: [{ sourceId: "inferred-hallways-demo", confidence: 0.68, note: "Centerline inferred from visible hallway." }],
      confidence: 0.68
    },
    {
      id: "stairs_l1",
      floorId: "L1",
      type: "stairs",
      label: "Stairs A",
      polygon: [[22, -8], [26, -8], [26, -4], [22, -4]],
      templateId: "connector.stair_switchback",
      accuracy: "source_aligned",
      sourceIds: ["upload-floorplan-demo"],
      evidence: [{ sourceId: "upload-floorplan-demo", confidence: 0.9, note: "Stair icon." }],
      confidence: 0.9
    },
    {
      id: "elevator_l1",
      floorId: "L1",
      type: "elevator",
      label: "Elevator A",
      polygon: [[22, 4], [26, 4], [26, 8], [22, 8]],
      templateId: "connector.elevator_shaft",
      accuracy: "source_aligned",
      sourceIds: ["upload-floorplan-demo"],
      evidence: [{ sourceId: "upload-floorplan-demo", confidence: 0.88, note: "Elevator icon." }],
      confidence: 0.88
    },
    {
      id: "hall_l2",
      floorId: "L2",
      type: "corridor",
      label: "Second Floor Hall",
      polygon: [[4, -2], [30, -2], [30, 2], [4, 2]],
      heightM: 0.06,
      templateId: "corridor.straight",
      accuracy: "inferred_adjusted",
      sourceIds: ["inferred-hallways-demo"],
      evidence: [{ sourceId: "inferred-hallways-demo", confidence: 0.68, note: "Centerline inferred from visible hallway." }],
      confidence: 0.68
    },
    {
      id: "room_204",
      floorId: "L2",
      type: "room",
      label: "Room 204",
      ref: "204",
      polygon: [[30, -4], [38, -4], [38, 4], [30, 4]],
      templateId: "space.rectangular_room",
      accuracy: "source_traced",
      sourceIds: ["upload-floorplan-demo"],
      evidence: [{ sourceId: "upload-floorplan-demo", confidence: 0.95, note: "OCR label 204 inside traced room." }],
      confidence: 0.95
    },
    {
      id: "stairs_l2",
      floorId: "L2",
      type: "stairs",
      label: "Stairs A",
      polygon: [[22, -8], [26, -8], [26, -4], [22, -4]],
      templateId: "connector.stair_switchback",
      accuracy: "source_aligned",
      sourceIds: ["upload-floorplan-demo"],
      evidence: [{ sourceId: "upload-floorplan-demo", confidence: 0.9, note: "Stair icon." }],
      confidence: 0.9
    },
    {
      id: "elevator_l2",
      floorId: "L2",
      type: "elevator",
      label: "Elevator A",
      polygon: [[22, 4], [26, 4], [26, 8], [22, 8]],
      templateId: "connector.elevator_shaft",
      accuracy: "source_aligned",
      sourceIds: ["upload-floorplan-demo"],
      evidence: [{ sourceId: "upload-floorplan-demo", confidence: 0.88, note: "Elevator icon." }],
      confidence: 0.88
    }
  ],
  walkableAreas: [
    {
      id: "walk_l1",
      floorId: "L1",
      type: "corridor",
      polygon: [[4, -2], [26, -2], [26, 2], [4, 2]],
      pathCenterline: [[0, 0], [12, 0], [24, 0]],
      evidence: [{ sourceId: "inferred-hallways-demo", confidence: 0.68 }],
      confidence: 0.68
    },
    {
      id: "walk_l2",
      floorId: "L2",
      type: "corridor",
      polygon: [[4, -2], [30, -2], [30, 2], [4, 2]],
      pathCenterline: [[24, 0], [34, 0]],
      evidence: [{ sourceId: "inferred-hallways-demo", confidence: 0.68 }],
      confidence: 0.68
    }
  ],
  wallsOrBarriers: [
    {
      id: "room_204_north_wall",
      floorId: "L2",
      kind: "wall",
      polyline: [[30, -4], [38, -4]],
      thicknessM: 0.16,
      evidence: [{ sourceId: "upload-floorplan-demo", confidence: 0.94 }],
      confidence: 0.94
    }
  ],
  verticalConnectors: [
    {
      id: "stairs_a",
      kind: "stairs",
      label: "Stairs A",
      levelsConnected: ["L1", "L2"],
      floorAnchors: [
        { floorId: "L1", point: [24, -6], graphNodeId: "stairs_l1_node" },
        { floorId: "L2", point: [24, -6], graphNodeId: "stairs_l2_node" }
      ],
      footprint: [[22, -8], [26, -8], [26, -4], [22, -4]],
      isAccessible: false,
      evidence: [{ sourceId: "upload-floorplan-demo", confidence: 0.9 }],
      confidence: 0.9
    },
    {
      id: "elevator_a",
      kind: "elevator",
      label: "Elevator A",
      levelsConnected: ["L1", "L2"],
      floorAnchors: [
        { floorId: "L1", point: [24, 6], graphNodeId: "elevator_l1_node" },
        { floorId: "L2", point: [24, 6], graphNodeId: "elevator_l2_node" }
      ],
      footprint: [[22, 4], [26, 4], [26, 8], [22, 8]],
      isAccessible: true,
      evidence: [{ sourceId: "upload-floorplan-demo", confidence: 0.88 }],
      confidence: 0.88
    }
  ],
  routeGraph: {
    nodes: [
      { id: "entrance_main_node", floorId: "L1", point: [0, 0], kind: "entrance", label: "Main Entrance", sourceObjectId: "entrance_main", accessible: true, confidence: 0.92 },
      { id: "hall_l1_node", floorId: "L1", point: [12, 0], kind: "junction", label: "Main Hall", sourceObjectId: "hall_l1", accessible: true, confidence: 0.68 },
      { id: "stairs_l1_node", floorId: "L1", point: [24, -6], kind: "connector", label: "Stairs A L1", sourceObjectId: "stairs_a", accessible: false, confidence: 0.9 },
      { id: "stairs_l2_node", floorId: "L2", point: [24, -6], kind: "connector", label: "Stairs A L2", sourceObjectId: "stairs_a", accessible: false, confidence: 0.9 },
      { id: "elevator_l1_node", floorId: "L1", point: [24, 6], kind: "connector", label: "Elevator A L1", sourceObjectId: "elevator_a", accessible: true, confidence: 0.88 },
      { id: "elevator_l2_node", floorId: "L2", point: [24, 6], kind: "connector", label: "Elevator A L2", sourceObjectId: "elevator_a", accessible: true, confidence: 0.88 },
      { id: "hall_l2_node", floorId: "L2", point: [24, 0], kind: "junction", label: "Second Floor Hall", sourceObjectId: "hall_l2", accessible: true, confidence: 0.68 },
      { id: "room_204_node", floorId: "L2", point: [34, 0], kind: "destination", label: "Room 204", sourceObjectId: "room_204", accessible: true, confidence: 0.95 }
    ],
    edges: [
      { id: "edge_entrance_hall_l1", from: "entrance_main_node", to: "hall_l1_node", kind: "walk", distanceM: 12, weightM: 12, accessible: true, confidence: 0.8, sourceObjectIds: ["hall_l1"] },
      { id: "edge_hall_stairs_l1", from: "hall_l1_node", to: "stairs_l1_node", kind: "walk", distanceM: 9, weightM: 9, accessible: false, confidence: 0.82, sourceObjectIds: ["hall_l1", "stairs_a"] },
      { id: "edge_hall_elevator_l1", from: "hall_l1_node", to: "elevator_l1_node", kind: "walk", distanceM: 9, weightM: 9, accessible: true, confidence: 0.82, sourceObjectIds: ["hall_l1", "elevator_a"] },
      { id: "edge_stairs_vertical", from: "stairs_l1_node", to: "stairs_l2_node", kind: "stairs", distanceM: 8, weightM: 18, accessible: false, confidence: 0.9, sourceObjectIds: ["stairs_a"] },
      { id: "edge_elevator_vertical", from: "elevator_l1_node", to: "elevator_l2_node", kind: "elevator", distanceM: 4, weightM: 22, accessible: true, confidence: 0.88, sourceObjectIds: ["elevator_a"] },
      { id: "edge_stairs_hall_l2", from: "stairs_l2_node", to: "hall_l2_node", kind: "walk", distanceM: 8, weightM: 8, accessible: false, confidence: 0.82, sourceObjectIds: ["hall_l2", "stairs_a"] },
      { id: "edge_elevator_hall_l2", from: "elevator_l2_node", to: "hall_l2_node", kind: "walk", distanceM: 8, weightM: 8, accessible: true, confidence: 0.82, sourceObjectIds: ["hall_l2", "elevator_a"] },
      { id: "edge_hall_room_204", from: "hall_l2_node", to: "room_204_node", kind: "walk", distanceM: 10, weightM: 10, accessible: true, confidence: 0.9, sourceObjectIds: ["hall_l2", "room_204"] }
    ]
  },
  uncertainties: [
    {
      id: "uncertain_hall_width",
      objectId: "hall_l1",
      severity: "info",
      issue: "Hall width is inferred from the drawn corridor rather than a scale annotation.",
      recommendedTreatment: "show_badge",
      evidence: [{ sourceId: "inferred-hallways-demo", confidence: 0.68 }]
    }
  ],
  handoffInstructions: "Render only source-backed geometry; hallway width is verifier-approved but should show a low-confidence badge."
};

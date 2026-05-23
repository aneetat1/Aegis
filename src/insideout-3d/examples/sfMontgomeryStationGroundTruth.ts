import type { BuildingBundle, RouteEdge, RouteNode } from "../schema.js";
import { polylineToThinPolygon } from "../geometry.js";
import { createGroundTruthBenchmark, type GroundTruthDataOption, type GroundTruthRouteCase } from "../groundTruth.js";

type Point2 = [number, number];

const ORIGIN = {
  lat: 37.7892257,
  lon: -122.4014677
};
const METERS_PER_DEGREE_LAT = 111_320;
const METERS_PER_DEGREE_LON = METERS_PER_DEGREE_LAT * Math.cos((ORIGIN.lat * Math.PI) / 180);

const floorIds = {
  street: "L0",
  concourse: "B1",
  muniPlatform: "B2",
  bartPlatform: "B3"
} as const;

const p = (lat: number, lon: number): Point2 => [
  (lon - ORIGIN.lon) * METERS_PER_DEGREE_LON,
  (lat - ORIGIN.lat) * METERS_PER_DEGREE_LAT
];

const points = {
  a2Entrance: p(37.7891801, -122.401769),
  b2Entrance: p(37.7893882, -122.4010875),
  b3Entrance: p(37.7898128, -122.4005446),
  streetElevator: p(37.7900787, -122.4005851),
  platformElevator: p(37.7898954, -122.400629),
  muniStation: p(37.7892283, -122.401472),
  muniWestStop: p(37.788633, -122.4023343),
  muniEastStop: p(37.7893717, -122.4011881),
  bartStation: p(37.7892257, -122.4014677),
  concourseCentral: p(37.789514, -122.4011269),
  concourseEast: p(37.7898151, -122.4007472)
} satisfies Record<string, Point2>;

const routeNodes: RouteNode[] = [
  node("osm-node-1677860418-l0", floorIds.street, points.a2Entrance, "entrance", "Market Street & Montgomery Street A2", "space_a2_entrance", false, 0.94),
  node("osm-node-5015578942-l0", floorIds.street, points.b2Entrance, "entrance", "Market Street & 2nd Street B2", "space_b2_entrance", true, 0.86),
  node("osm-node-5015578962-l0", floorIds.street, points.b3Entrance, "entrance", "Market Street 500 Block B3", "space_b3_entrance", false, 0.72),
  node("street-elevator-l0", floorIds.street, points.streetElevator, "connector", "Street elevator", "connector_street_elevator", true, 0.94),
  node("street-elevator-b1", floorIds.concourse, points.streetElevator, "connector", "Street elevator concourse", "connector_street_elevator", true, 0.94),
  node("a2-stairs-b1", floorIds.concourse, points.a2Entrance, "connector", "A2 stairs concourse", "connector_a2_stairs", false, 0.9),
  node("b2-stairs-b1", floorIds.concourse, points.b2Entrance, "connector", "B2 stairs concourse", "connector_b2_stairs", false, 0.82),
  node("concourse-central-b1", floorIds.concourse, points.concourseCentral, "junction", "Muni concourse", "space_muni_concourse", true, 0.86),
  node("concourse-east-b1", floorIds.concourse, points.concourseEast, "junction", "BART concourse", "space_bart_concourse", true, 0.88),
  node("platform-elevator-b1", floorIds.concourse, points.platformElevator, "connector", "Platform elevator concourse", "connector_platform_elevator", true, 0.95),
  node("platform-elevator-b2", floorIds.muniPlatform, points.platformElevator, "connector", "Platform elevator Muni", "connector_platform_elevator", true, 0.95),
  node("platform-elevator-b3", floorIds.bartPlatform, points.platformElevator, "connector", "Platform elevator BART", "connector_platform_elevator", true, 0.95),
  node("muni-stairs-b1", floorIds.concourse, points.muniEastStop, "connector", "Muni platform stairs concourse", "connector_muni_platform_stairs", false, 0.86),
  node("muni-stairs-b2", floorIds.muniPlatform, points.muniEastStop, "connector", "Muni platform stairs", "connector_muni_platform_stairs", false, 0.86),
  node("bart-stairs-b1", floorIds.concourse, points.concourseEast, "connector", "BART platform stairs concourse", "connector_bart_platform_stairs", false, 0.84),
  node("bart-stairs-b3", floorIds.bartPlatform, points.bartStation, "connector", "BART platform stairs", "connector_bart_platform_stairs", false, 0.84),
  node("osm-node-5015578938-b2", floorIds.muniPlatform, points.muniStation, "destination", "Montgomery Street Muni platform", "space_muni_platform", true, 0.95),
  node("osm-node-5015578939-b3", floorIds.bartPlatform, points.bartStation, "destination", "Montgomery Street BART platform", "space_bart_platform", true, 0.95)
];

const routeNodeById = new Map(routeNodes.map((routeNode) => [routeNode.id, routeNode]));

export const sfMontgomeryStationGroundTruthBundle: BuildingBundle = {
  schemaVersion: "insideout.bundle.v1",
  buildingIdentity: {
    name: "Montgomery Street Station Ground Truth Seed",
    formattedAddress: "598 Market St, San Francisco, CA 94104",
    lat: ORIGIN.lat,
    lng: ORIGIN.lon,
    sourceConfidence: 0.9
  },
  sourceRegistry: [
    {
      id: "osm-montgomery-indoor-2026-05-23",
      title: "OpenStreetMap indoor/level/route features around Montgomery Street Station",
      sourceType: "osm_indoor",
      uri: "https://www.openstreetmap.org/node/5015578939",
      fetchedAt: "2026-05-23T00:00:00.000-07:00",
      trustLevel: "high",
      notes: "Verified with live Overpass queries for level, indoor corridor, elevator, stairs, subway entrance, and station nodes."
    },
    {
      id: "bart-montgomery-station-map",
      title: "BART Montgomery Station map",
      sourceType: "official_pdf",
      uri: "https://www.bart.gov/sites/default/files/documents/station/montgomery-station-map-B2closed.pdf",
      fetchedAt: "2026-05-23T00:00:00.000-07:00",
      trustLevel: "primary",
      notes: "Official map confirms station section view, concourse plan, exits, stairs, escalator, elevator, Muni Metro, BART train, and wheelchair-accessible legend."
    },
    {
      id: "osm-simple-indoor-tagging",
      title: "OpenStreetMap Simple Indoor Tagging model",
      sourceType: "public_web",
      uri: "https://wiki.openstreetmap.org/wiki/Simple_Indoor_Tagging",
      fetchedAt: "2026-05-23T00:00:00.000-07:00",
      trustLevel: "medium",
      notes: "Used for interpreting OSM level values, indoor corridors, elevators, and stairs."
    }
  ],
  exterior: {
    numFloors: 4,
    heightM: null
  },
  floors: [
    floor(floorIds.street, 0, "Street", 0),
    floor(floorIds.concourse, -1, "Concourse", -5),
    floor(floorIds.muniPlatform, -2, "Muni Platform", -10),
    floor(floorIds.bartPlatform, -3, "BART Platform", -15)
  ],
  spaces: [
    space("space_a2_entrance", floorIds.street, "entrance_zone", "Market Street & Montgomery Street A2", points.a2Entrance, 8, 8, 0.94),
    space("space_b2_entrance", floorIds.street, "entrance_zone", "Market Street & 2nd Street B2", points.b2Entrance, 8, 8, 0.86),
    space("space_b3_entrance", floorIds.street, "entrance_zone", "Market Street 500 Block B3", points.b3Entrance, 8, 8, 0.72),
    space("space_muni_concourse", floorIds.concourse, "corridor", "Muni concourse", points.concourseCentral, 74, 9, 0.86),
    space("space_bart_concourse", floorIds.concourse, "corridor", "BART concourse", points.concourseEast, 42, 9, 0.88),
    space("space_muni_platform", floorIds.muniPlatform, "open_area", "Montgomery Street Muni platform", points.muniStation, 90, 7, 0.9),
    space("space_bart_platform", floorIds.bartPlatform, "open_area", "Montgomery Street BART platform", points.bartStation, 90, 7, 0.9),
    space("space_seismic_coffee", floorIds.concourse, "store", "Seismic Coffee", p(37.7887824, -122.4020278), 7, 5, 0.84)
  ],
  entrances: [
    entrance("entrance_a2", floorIds.street, "Market Street & Montgomery Street A2", "transit", points.a2Entrance, "space_a2_entrance", "osm-node-1677860418-l0", false, 0.94),
    entrance("entrance_b2", floorIds.street, "Market Street & 2nd Street B2", "transit", points.b2Entrance, "space_b2_entrance", "osm-node-5015578942-l0", true, 0.86),
    entrance("entrance_b3", floorIds.street, "Market Street 500 Block B3", "transit", points.b3Entrance, "space_b3_entrance", "osm-node-5015578962-l0", false, 0.72)
  ],
  pointsOfInterest: [
    poi("poi_seismic_coffee", floorIds.concourse, "Seismic Coffee", "amenity", "coffee", "space_seismic_coffee", undefined, p(37.7887824, -122.4020278), 0.84),
    poi("poi_muni_platform", floorIds.muniPlatform, "Montgomery Street Muni platform", "landmark", "transit", "space_muni_platform", "osm-node-5015578938-b2", points.muniStation, 0.95),
    poi("poi_bart_platform", floorIds.bartPlatform, "Montgomery Street BART platform", "landmark", "transit", "space_bart_platform", "osm-node-5015578939-b3", points.bartStation, 0.95)
  ],
  walkableAreas: [
    walkable("walk_street_elevator_to_b3", floorIds.street, [points.streetElevator, points.b3Entrance, points.b2Entrance, points.a2Entrance], 5, 0.72),
    walkable("walk_muni_concourse", floorIds.concourse, [points.a2Entrance, points.concourseCentral, points.concourseEast, points.platformElevator], 6, 0.86),
    walkable("walk_muni_platform", floorIds.muniPlatform, [points.muniWestStop, points.muniStation, points.muniEastStop, points.platformElevator], 5, 0.9),
    walkable("walk_bart_platform", floorIds.bartPlatform, [points.bartStation, points.platformElevator], 5, 0.9)
  ],
  wallsOrBarriers: [],
  verticalConnectors: [
    {
      id: "connector_street_elevator",
      kind: "elevator",
      label: "Street to concourse elevator",
      levelsConnected: [floorIds.street, floorIds.concourse],
      floorAnchors: [
        { floorId: floorIds.street, point: points.streetElevator, graphNodeId: "street-elevator-l0" },
        { floorId: floorIds.concourse, point: points.streetElevator, graphNodeId: "street-elevator-b1" }
      ],
      footprint: box(points.streetElevator, 4, 4),
      isAccessible: true,
      evidence: [{ sourceId: "osm-montgomery-indoor-2026-05-23", confidence: 0.94, note: "OSM node 3570363393 highway=elevator level=0;-1 wheelchair=yes." }],
      confidence: 0.94
    },
    {
      id: "connector_platform_elevator",
      kind: "elevator",
      label: "Concourse to platform elevator",
      levelsConnected: [floorIds.concourse, floorIds.muniPlatform, floorIds.bartPlatform],
      floorAnchors: [
        { floorId: floorIds.concourse, point: points.platformElevator, graphNodeId: "platform-elevator-b1" },
        { floorId: floorIds.muniPlatform, point: points.platformElevator, graphNodeId: "platform-elevator-b2" },
        { floorId: floorIds.bartPlatform, point: points.platformElevator, graphNodeId: "platform-elevator-b3" }
      ],
      footprint: box(points.platformElevator, 4, 4),
      isAccessible: true,
      evidence: [{ sourceId: "osm-montgomery-indoor-2026-05-23", confidence: 0.95, note: "OSM node 5015606875 highway=elevator level=-1;-2;-3 wheelchair=yes." }],
      confidence: 0.95
    },
    connector("connector_a2_stairs", "stairs", "A2 stairs", [floorIds.street, floorIds.concourse], [
      { floorId: floorIds.street, point: points.a2Entrance, graphNodeId: "osm-node-1677860418-l0" },
      { floorId: floorIds.concourse, point: points.a2Entrance, graphNodeId: "a2-stairs-b1" }
    ], points.a2Entrance, 0.9),
    connector("connector_b2_stairs", "stairs", "B2 stairs", [floorIds.street, floorIds.concourse], [
      { floorId: floorIds.street, point: points.b2Entrance, graphNodeId: "osm-node-5015578942-l0" },
      { floorId: floorIds.concourse, point: points.b2Entrance, graphNodeId: "b2-stairs-b1" }
    ], points.b2Entrance, 0.82),
    connector("connector_muni_platform_stairs", "stairs", "Muni platform stairs", [floorIds.concourse, floorIds.muniPlatform], [
      { floorId: floorIds.concourse, point: points.muniEastStop, graphNodeId: "muni-stairs-b1" },
      { floorId: floorIds.muniPlatform, point: points.muniEastStop, graphNodeId: "muni-stairs-b2" }
    ], points.muniEastStop, 0.86),
    connector("connector_bart_platform_stairs", "stairs", "BART platform stairs", [floorIds.concourse, floorIds.bartPlatform], [
      { floorId: floorIds.concourse, point: points.concourseEast, graphNodeId: "bart-stairs-b1" },
      { floorId: floorIds.bartPlatform, point: points.bartStation, graphNodeId: "bart-stairs-b3" }
    ], points.bartStation, 0.84)
  ],
  routeGraph: {
    nodes: routeNodes,
    edges: [
      edge("edge_a2_stairs_down", "osm-node-1677860418-l0", "a2-stairs-b1", "stairs", false, 5, 8, ["connector_a2_stairs"]),
      edge("edge_b2_stairs_down", "osm-node-5015578942-l0", "b2-stairs-b1", "stairs", false, 5, 8, ["connector_b2_stairs"]),
      edge("edge_street_elevator_down", "street-elevator-l0", "street-elevator-b1", "elevator", true, 5, 16, ["connector_street_elevator"]),
      edge("edge_a2_to_concourse", "a2-stairs-b1", "concourse-central-b1", "walk", true, undefined, undefined, ["space_muni_concourse"]),
      edge("edge_b2_to_concourse", "b2-stairs-b1", "concourse-central-b1", "walk", true, undefined, undefined, ["space_muni_concourse"]),
      edge("edge_concourse_to_bart", "concourse-central-b1", "concourse-east-b1", "walk", true, undefined, undefined, ["space_muni_concourse", "space_bart_concourse"]),
      edge("edge_concourse_to_platform_elevator", "concourse-east-b1", "platform-elevator-b1", "walk", true, undefined, undefined, ["space_bart_concourse", "connector_platform_elevator"]),
      edge("edge_street_elevator_to_platform_elevator", "street-elevator-b1", "platform-elevator-b1", "walk", true, undefined, undefined, ["space_bart_concourse"]),
      edge("edge_platform_elevator_to_muni", "platform-elevator-b1", "platform-elevator-b2", "elevator", true, 5, 16, ["connector_platform_elevator"]),
      edge("edge_platform_elevator_to_bart", "platform-elevator-b1", "platform-elevator-b3", "elevator", true, 10, 18, ["connector_platform_elevator"]),
      edge("edge_muni_platform_elevator_walk", "platform-elevator-b2", "osm-node-5015578938-b2", "walk", true, undefined, undefined, ["space_muni_platform"]),
      edge("edge_bart_platform_elevator_walk", "platform-elevator-b3", "osm-node-5015578939-b3", "walk", true, undefined, undefined, ["space_bart_platform"]),
      edge("edge_concourse_to_muni_stairs", "concourse-central-b1", "muni-stairs-b1", "walk", true, undefined, undefined, ["space_muni_concourse"]),
      edge("edge_muni_stairs_down", "muni-stairs-b1", "muni-stairs-b2", "stairs", false, 5, 8, ["connector_muni_platform_stairs"]),
      edge("edge_muni_stairs_to_platform", "muni-stairs-b2", "osm-node-5015578938-b2", "walk", true, undefined, undefined, ["space_muni_platform"]),
      edge("edge_concourse_to_bart_stairs", "concourse-east-b1", "bart-stairs-b1", "walk", true, undefined, undefined, ["space_bart_concourse"]),
      edge("edge_bart_stairs_down", "bart-stairs-b1", "bart-stairs-b3", "stairs", false, 10, 15, ["connector_bart_platform_stairs"]),
      edge("edge_bart_stairs_to_platform", "bart-stairs-b3", "osm-node-5015578939-b3", "walk", true, undefined, undefined, ["space_bart_platform"])
    ]
  },
  accessibility: {
    wheelchairAccessible: true,
    accessibleEntrances: ["entrance_b2"],
    accessibleVerticalConnectorIds: ["connector_street_elevator", "connector_platform_elevator"],
    accessibleRouteNodeIds: [
      "street-elevator-l0",
      "street-elevator-b1",
      "concourse-central-b1",
      "concourse-east-b1",
      "platform-elevator-b1",
      "platform-elevator-b2",
      "platform-elevator-b3",
      "osm-node-5015578938-b2",
      "osm-node-5015578939-b3"
    ],
    elevatorOnlyRouteAvailable: true,
    avoidStairsRouteAvailable: true,
    notes: ["OSM marks both station elevators wheelchair=yes; entrance-level closure/access status still needs refresh before passenger use."]
  },
  routeDirections: [
    {
      id: "route-montgomery-elevator-to-muni",
      label: "Street elevator to Muni platform, accessible route",
      profile: "accessible",
      startNodeId: "street-elevator-l0",
      destinationNodeId: "osm-node-5015578938-b2",
      nodeIds: ["street-elevator-l0", "street-elevator-b1", "platform-elevator-b1", "platform-elevator-b2", "osm-node-5015578938-b2"],
      edgeIds: [
        "edge_street_elevator_down",
        "edge_street_elevator_to_platform_elevator",
        "edge_platform_elevator_to_muni",
        "edge_muni_platform_elevator_walk"
      ],
      totalDistanceM: 112,
      totalWeightM: 139,
      estimatedTimeSeconds: 180,
      confidence: 0.9,
      steps: [
        {
          id: "dir-montgomery-access-1",
          floorId: floorIds.street,
          action: "enter",
          instruction: "Start at the street elevator on Market Street.",
          fromNodeId: "street-elevator-l0",
          toNodeId: "street-elevator-b1",
          edgeId: "edge_street_elevator_down",
          distanceM: 5,
          accessible: true
        },
        {
          id: "dir-montgomery-access-2",
          floorId: floorIds.concourse,
          action: "continue",
          instruction: "Continue through the concourse to the platform elevator.",
          fromNodeId: "street-elevator-b1",
          toNodeId: "platform-elevator-b1",
          edgeId: "edge_street_elevator_to_platform_elevator",
          accessible: true
        },
        {
          id: "dir-montgomery-access-3",
          floorId: floorIds.concourse,
          action: "take_elevator",
          instruction: "Take the platform elevator down to the Muni platform.",
          fromNodeId: "platform-elevator-b1",
          toNodeId: "platform-elevator-b2",
          edgeId: "edge_platform_elevator_to_muni",
          distanceM: 5,
          accessible: true
        },
        {
          id: "dir-montgomery-access-4",
          floorId: floorIds.muniPlatform,
          action: "arrive",
          instruction: "Arrive at Montgomery Street Muni platform.",
          fromNodeId: "platform-elevator-b2",
          toNodeId: "osm-node-5015578938-b2",
          edgeId: "edge_muni_platform_elevator_walk",
          landmarkPoiId: "poi_muni_platform",
          accessible: true
        }
      ]
    },
    {
      id: "route-montgomery-a2-to-muni-fast",
      label: "A2 entrance to Muni platform, fastest route",
      profile: "fastest",
      startNodeId: "osm-node-1677860418-l0",
      destinationNodeId: "osm-node-5015578938-b2",
      nodeIds: ["osm-node-1677860418-l0", "a2-stairs-b1", "concourse-central-b1", "muni-stairs-b1", "muni-stairs-b2", "osm-node-5015578938-b2"],
      edgeIds: ["edge_a2_stairs_down", "edge_a2_to_concourse", "edge_concourse_to_muni_stairs", "edge_muni_stairs_down", "edge_muni_stairs_to_platform"],
      totalDistanceM: 136,
      totalWeightM: 142,
      estimatedTimeSeconds: 160,
      confidence: 0.86,
      steps: [
        {
          id: "dir-montgomery-fast-1",
          floorId: floorIds.street,
          action: "enter",
          instruction: "Enter at Market Street and Montgomery Street A2.",
          fromNodeId: "osm-node-1677860418-l0",
          toNodeId: "a2-stairs-b1",
          edgeId: "edge_a2_stairs_down",
          distanceM: 5,
          accessible: false
        },
        {
          id: "dir-montgomery-fast-2",
          floorId: floorIds.concourse,
          action: "continue",
          instruction: "Continue from A2 stairs into the Muni concourse.",
          fromNodeId: "a2-stairs-b1",
          toNodeId: "concourse-central-b1",
          edgeId: "edge_a2_to_concourse",
          accessible: true
        },
        {
          id: "dir-montgomery-fast-3",
          floorId: floorIds.concourse,
          action: "continue",
          instruction: "Continue through the Muni concourse toward the platform stairs.",
          fromNodeId: "concourse-central-b1",
          toNodeId: "muni-stairs-b1",
          edgeId: "edge_concourse_to_muni_stairs",
          accessible: true
        },
        {
          id: "dir-montgomery-fast-4",
          floorId: floorIds.concourse,
          action: "take_stairs",
          instruction: "Take the Muni platform stairs down.",
          fromNodeId: "muni-stairs-b1",
          toNodeId: "muni-stairs-b2",
          edgeId: "edge_muni_stairs_down",
          distanceM: 5,
          accessible: false
        },
        {
          id: "dir-montgomery-fast-5",
          floorId: floorIds.muniPlatform,
          action: "arrive",
          instruction: "Arrive at Montgomery Street Muni platform.",
          fromNodeId: "muni-stairs-b2",
          toNodeId: "osm-node-5015578938-b2",
          edgeId: "edge_muni_stairs_to_platform",
          landmarkPoiId: "poi_muni_platform",
          accessible: true
        }
      ]
    }
  ],
  uncertainties: [
    {
      id: "seed-not-full-station",
      severity: "warning",
      issue: "This seed keeps enough OSM/BART-backed geometry to benchmark routing, but it is not a complete station model.",
      recommendedTreatment: "show_badge",
      evidence: [{ sourceId: "osm-montgomery-indoor-2026-05-23", confidence: 0.74 }, { sourceId: "bart-montgomery-station-map", confidence: 0.86 }]
    },
    {
      id: "b2-entrance-construction-staleness",
      objectId: "space_b2_entrance",
      severity: "warning",
      issue: "The official PDF marks B2 as closed through 2023; current entrance status must be refreshed before using B2 as a live-navigation start.",
      recommendedTreatment: "ask_for_user_confirmation",
      evidence: [{ sourceId: "bart-montgomery-station-map", confidence: 0.8 }]
    }
  ],
  handoffInstructions: "Use this as an evaluation seed, not as a passenger-facing live map. Refresh OSM and BART entrance status before live deployment."
};

export const sfGroundTruthRouteCases: GroundTruthRouteCase[] = [
  {
    id: "montgomery-a2-to-muni-fast",
    label: "A2 street entrance to Muni platform, fastest non-accessible route",
    start: { nodeId: "osm-node-1677860418-l0", label: "Market Street & Montgomery Street A2", floorId: floorIds.street, kind: "entrance" },
    destination: { nodeId: "osm-node-5015578938-b2", label: "Montgomery Street Muni platform", floorId: floorIds.muniPlatform, kind: "destination" },
    routeOptions: { accessibleOnly: false },
    acceptedRouteCount: 2,
    requiredEdgeKinds: ["stairs"],
    notes: "This checks that a fastest route may use stairs/escalator-like transitions when accessibility is not requested."
  },
  {
    id: "montgomery-elevator-to-muni-accessible",
    label: "Street elevator to Muni platform, accessible route",
    start: { nodeId: "street-elevator-l0", label: "Street elevator", floorId: floorIds.street, kind: "connector" },
    destination: { nodeId: "osm-node-5015578938-b2", label: "Montgomery Street Muni platform", floorId: floorIds.muniPlatform, kind: "destination" },
    routeOptions: { accessibleOnly: true, avoidStairs: true },
    acceptedRouteCount: 1,
    requiredEdgeKinds: ["elevator"],
    forbiddenEdgeKinds: ["stairs", "escalator"],
    notes: "This route validates elevator-only routing across the street, concourse, and platform levels."
  },
  {
    id: "montgomery-elevator-to-bart-accessible",
    label: "Street elevator to BART platform, accessible route",
    start: { nodeId: "street-elevator-l0", label: "Street elevator", floorId: floorIds.street, kind: "connector" },
    destination: { nodeId: "osm-node-5015578939-b3", label: "Montgomery Street BART platform", floorId: floorIds.bartPlatform, kind: "destination" },
    routeOptions: { accessibleOnly: true, avoidStairs: true },
    acceptedRouteCount: 1,
    requiredEdgeKinds: ["elevator"],
    forbiddenEdgeKinds: ["stairs", "escalator"],
    notes: "This catches systems that stop at the Muni level and fail to continue to the deeper BART platform."
  }
];

export const sfMontgomeryStationGroundTruthBenchmark = createGroundTruthBenchmark({
  id: "sf-montgomery-station-osm-bart-v1",
  label: "SF Montgomery Street Station OSM+BART routing ground truth",
  bundle: sfMontgomeryStationGroundTruthBundle,
  cases: sfGroundTruthRouteCases,
  sourceOptionIds: ["sf-montgomery-station-osm-bart"],
  generatedAt: "2026-05-23T00:00:00.000-07:00"
});

export const sfGroundTruthDataOptions: GroundTruthDataOption[] = [
  {
    id: "sf-montgomery-station-osm-bart",
    name: "Montgomery Street Station",
    location: "Market Street, San Francisco",
    fit: "primary",
    sources: [
      {
        title: "OpenStreetMap station, indoor, level, elevator, stairs, and corridor objects",
        uri: "https://www.openstreetmap.org/node/5015578939",
        sourceType: "osm_indoor",
        trustLevel: "high",
        notes: "Good graph seed: entrances, platforms, elevators, steps, corridors, and level values can be pulled via Overpass."
      },
      {
        title: "BART Montgomery Station map",
        uri: "https://www.bart.gov/sites/default/files/documents/station/montgomery-station-map-B2closed.pdf",
        sourceType: "official_pdf",
        trustLevel: "primary",
        notes: "Official cross-check for exits, station section, concourse plan, elevator, escalator, stairs, BART, and Muni."
      }
    ],
    strengths: ["Open route graph inputs", "Multi-level station", "Accessible and non-accessible alternatives", "Official map cross-check"],
    risks: ["Not a complete architectural BIM", "Entrance construction statuses can go stale", "OSM geometry is volunteer-maintained"],
    implementationNotes: ["Use as the first automated pathfinding benchmark", "Refresh Overpass before a demo", "Keep official BART PDF as validation evidence"]
  },
  {
    id: "sf-japan-center-osm",
    name: "Japan Center malls",
    location: "Japantown, San Francisco",
    fit: "secondary",
    sources: [
      {
        title: "OpenStreetMap multi-level POIs and connectors",
        uri: "https://www.openstreetmap.org/search?query=Japan%20Center%20San%20Francisco",
        sourceType: "osm_indoor",
        trustLevel: "medium",
        notes: "Live Overpass checks found many level-tagged shops/amenities and elevator nodes across levels."
      }
    ],
    strengths: ["Real SF indoor retail POIs", "Multi-level destinations", "Useful for destination matching and landmark recall"],
    risks: ["Corridor/route graph is less complete than Montgomery Station", "Needs manual route-edge QA before it becomes a primary benchmark"],
    implementationNotes: ["Use after Montgomery for POI-heavy route evaluation", "Generate missing corridor edges only with explicit uncertainty flags"]
  },
  {
    id: "sfo-official-interactive-map",
    name: "SFO official interactive map",
    location: "San Francisco International Airport",
    fit: "manual_reference",
    sources: [
      {
        title: "SFO Interactive Map",
        uri: "https://fly.sfo.gov/maps",
        sourceType: "official_website",
        trustLevel: "primary",
        notes: "Official map has destination search and categories, but does not expose an obvious open graph/model export."
      }
    ],
    strengths: ["Authoritative airport wayfinding reference", "Large venue with realistic route alternatives", "Good manual demo comparison"],
    risks: ["Not city-of-SF proper", "No confirmed public downloadable 3D route graph", "Automation may require permission or scraping review"],
    implementationNotes: ["Keep as a manual/visual benchmark unless an export or permission path appears", "Do not treat it as open automated ground truth yet"]
  },
  {
    id: "sf-citygml-building-stock",
    name: "San Francisco CityGML building stock",
    location: "Citywide San Francisco",
    fit: "secondary",
    sources: [
      {
        title: "Berkeley Lab CityBES / Open City Models",
        uri: "https://bies.lbl.gov/urban-science/tools",
        sourceType: "municipal_gis",
        trustLevel: "high",
        notes: "Citywide 3D building shells in CityGML/GeoJSON/FileGDB formats; useful for exterior envelope, not indoor routing."
      }
    ],
    strengths: ["Real citywide 3D exterior geometry", "Good for geospatial alignment and building envelope checks"],
    risks: ["No indoor corridors, rooms, or route graph", "Must be paired with OSM or venue maps for indoor pathfinding"],
    implementationNotes: ["Use only as exterior 3D context around an indoor benchmark", "Do not score indoor routes against this source alone"]
  }
];

function node(
  id: string,
  floorId: string,
  point: Point2,
  kind: RouteNode["kind"],
  label: string,
  sourceObjectId: string,
  accessible: boolean,
  confidence: number
): RouteNode {
  return { id, floorId, point, kind, label, sourceObjectId, accessible, confidence };
}

function floor(id: string, levelIndex: number, levelRef: string, elevationM: number): BuildingBundle["floors"][number] {
  return {
    id,
    levelIndex,
    levelRef,
    elevationM,
    floorHeightM: 5,
    slabThicknessM: 0.22,
    sourceImageIds: ["bart-montgomery-station-map"],
    coordinateSystem: {
      units: "meters",
      metersPerUnit: 1,
      origin: [0, 0],
      rotationDegrees: 0,
      yAxis: "up"
    },
    footprint: box(points.concourseCentral, 190, 86),
    confidence: 0.86
  };
}

function space(
  id: string,
  floorId: string,
  type: BuildingBundle["spaces"][number]["type"],
  label: string,
  center: Point2,
  widthM: number,
  depthM: number,
  confidence: number
): BuildingBundle["spaces"][number] {
  return {
    id,
    floorId,
    type,
    label,
    polygon: box(center, widthM, depthM),
    centroid: center,
    heightM: type === "corridor" || type === "open_area" || type === "entrance_zone" ? 0.08 : 2.7,
    accuracy: "source_aligned",
    sourceIds: ["osm-montgomery-indoor-2026-05-23", "bart-montgomery-station-map"],
    evidence: [{ sourceId: "osm-montgomery-indoor-2026-05-23", confidence }],
    confidence
  };
}

function entrance(
  id: string,
  floorId: string,
  label: string,
  kind: BuildingBundle["entrances"][number]["kind"],
  point: Point2,
  spaceId: string,
  graphNodeId: string,
  isAccessible: boolean,
  confidence: number
): BuildingBundle["entrances"][number] {
  return {
    id,
    floorId,
    label,
    kind,
    point,
    spaceId,
    graphNodeId,
    isAccessible,
    sourceIds: ["osm-montgomery-indoor-2026-05-23", "bart-montgomery-station-map"],
    evidence: [{ sourceId: "osm-montgomery-indoor-2026-05-23", confidence }],
    confidence
  };
}

function poi(
  id: string,
  floorId: string,
  label: string,
  type: BuildingBundle["pointsOfInterest"][number]["type"],
  category: string,
  spaceId: string,
  graphNodeId: string | undefined,
  point: Point2,
  confidence: number
): BuildingBundle["pointsOfInterest"][number] {
  return {
    id,
    floorId,
    label,
    type,
    category,
    spaceId,
    graphNodeId,
    point,
    tags: ["ground-truth"],
    sourceIds: ["osm-montgomery-indoor-2026-05-23"],
    evidence: [{ sourceId: "osm-montgomery-indoor-2026-05-23", confidence }],
    confidence
  };
}

function walkable(id: string, floorId: string, centerline: Point2[], widthM: number, confidence: number): BuildingBundle["walkableAreas"][number] {
  return {
    id,
    floorId,
    type: "corridor",
    polygon: toPoint2Array(polylineToThinPolygon(centerline, widthM)),
    pathCenterline: centerline,
    evidence: [{ sourceId: "osm-montgomery-indoor-2026-05-23", confidence }],
    confidence
  };
}

function connector(
  id: string,
  kind: BuildingBundle["verticalConnectors"][number]["kind"],
  label: string,
  levelsConnected: string[],
  floorAnchors: BuildingBundle["verticalConnectors"][number]["floorAnchors"],
  center: Point2,
  confidence: number
): BuildingBundle["verticalConnectors"][number] {
  return {
    id,
    kind,
    label,
    levelsConnected,
    floorAnchors,
    footprint: box(center, 4, 4),
    isAccessible: false,
    evidence: [{ sourceId: "osm-montgomery-indoor-2026-05-23", confidence }],
    confidence
  };
}

function edge(
  id: string,
  from: string,
  to: string,
  kind: RouteEdge["kind"],
  accessible: boolean,
  distanceOverrideM?: number,
  weightOverrideM?: number,
  sourceObjectIds: string[] = []
): RouteEdge {
  const fromNode = routeNodeById.get(from);
  const toNode = routeNodeById.get(to);
  if (!fromNode || !toNode) {
    throw new Error(`Route edge ${id} references an unknown endpoint`);
  }
  const distanceM = distanceOverrideM ?? Math.hypot(fromNode.point[0] - toNode.point[0], fromNode.point[1] - toNode.point[1]);
  return {
    id,
    from,
    to,
    kind,
    distanceM,
    weightM: weightOverrideM ?? distanceM,
    accessible,
    confidence: 0.86,
    sourceObjectIds
  };
}

function box(center: Point2, widthM: number, depthM: number): Point2[] {
  const halfWidth = widthM / 2;
  const halfDepth = depthM / 2;
  return [
    [center[0] - halfWidth, center[1] - halfDepth],
    [center[0] + halfWidth, center[1] - halfDepth],
    [center[0] + halfWidth, center[1] + halfDepth],
    [center[0] - halfWidth, center[1] + halfDepth]
  ];
}

function toPoint2Array(points: readonly (readonly [number, number])[]): Point2[] {
  return points.map((point) => [point[0], point[1]]);
}

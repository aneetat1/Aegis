import type { AgentHandoff, AgentTodo } from "../insideout-3d/schema.js";

type RequiredAgentHandoff = NonNullable<AgentHandoff>;

const sourceBackedAgentAcceptance = [
  "Every emitted object includes sourceIds, evidence, confidence, and an uncertainty when support is weak.",
  "The agent writes structured JSON only; no prose is handed to the renderer.",
  "The verifier can trace each route edge to a known space, connector, or explicit uncertainty."
];

export const productionAgentHandoff: RequiredAgentHandoff = {
  api: {
    provider: "gemini",
    apiKeyEnvVar: "GEMINI_API_KEY",
    modelEnvVar: "GEMINI_MODEL",
    defaultModel: "gemini-3.5-flash",
    endpoint: "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
    serverRoute: "/api/agents/building-extraction"
  },
  masterAgent: {
    id: "master_consolidation_agent",
    label: "Master Agent",
    role: "master",
    progressDetail: "Validating bundle contract and agent outputs.",
    completionSummary: "Bundle validation and agent handoff complete.",
    timeline: { offsetMs: 0, durationMs: 520 },
    inputs: ["buildingBundle", "agentHandoff"],
    todos: [
      "Run a grounded source-scout pass with Google Search before extraction.",
      "Validate the BuildingBundle schema.",
      "Reject unsupported or unverified route geometry.",
      "Assign structured work to each specialist agent and hand verified geometry to the 3D scene agent."
    ],
    outputs: ["agentTodos", "threeDHandoff", "finalPassChecklist"],
    handoffTo: [
      "source_scout_agent",
      "vision_layout_agent",
      "graph_builder_agent",
      "accessibility_agent",
      "verifier_agent"
    ],
    acceptanceCriteria: sourceBackedAgentAcceptance
  },
  subAgents: [
    {
      id: "source_scout_agent",
      label: "Source Scout",
      role: "source",
      progressDetail: "Counting source registry records.",
      completionSummary: "Source registry counted.",
      timeline: { offsetMs: 120, durationMs: 620 },
      inputs: ["sourceRegistry"],
      todos: [
        "Count usable source records.",
        "Flag low-trust source coverage.",
        "Pass source IDs to downstream extraction agents."
      ],
      outputs: ["sourceCount", "sourceTrustSummary"],
      handoffTo: ["vision_layout_agent", "verifier_agent"],
      acceptanceCriteria: sourceBackedAgentAcceptance
    },
    {
      id: "parser_agent",
      label: "Document Parser",
      role: "parser",
      progressDetail: "Normalizing floors, spaces, and route profiles.",
      completionSummary: "Bundle structure normalized.",
      timeline: { offsetMs: 740, durationMs: 720 },
      inputs: ["floors", "spaces", "routeDirections"],
      todos: [
        "Validate floor identifiers.",
        "Normalize coordinate systems.",
        "Check route profile references."
      ],
      outputs: ["floorCount", "spaceCount", "routeDirectionCount"],
      handoffTo: ["vision_layout_agent", "graph_builder_agent"],
      acceptanceCriteria: sourceBackedAgentAcceptance
    },
    {
      id: "vision_layout_agent",
      label: "Vision Agent",
      role: "vision",
      progressDetail: "Extracting POIs and vertical connectors.",
      completionSummary: "POIs and connectors extracted.",
      timeline: { offsetMs: 1460, durationMs: 760 },
      inputs: ["pointsOfInterest", "verticalConnectors"],
      todos: [
        "Count POIs extracted from the bundle.",
        "Count stairs, elevators, escalators, and ramps.",
        "Pass landmark anchors to routing and rendering."
      ],
      outputs: ["poiCount", "connectorCount"],
      handoffTo: ["graph_builder_agent", "accessibility_agent"],
      acceptanceCriteria: sourceBackedAgentAcceptance
    },
    {
      id: "graph_builder_agent",
      label: "Graph Agent",
      role: "graph",
      progressDetail: "Reading route graph nodes and edges.",
      completionSummary: "Route graph counted.",
      timeline: { offsetMs: 2220, durationMs: 760 },
      inputs: ["routeGraph.nodes", "routeGraph.edges"],
      todos: [
        "Count route graph nodes.",
        "Count route graph edges.",
        "Reject routes with missing graph endpoints."
      ],
      outputs: ["graphNodeCount", "graphEdgeCount"],
      handoffTo: ["accessibility_agent", "directions_agent"],
      acceptanceCriteria: sourceBackedAgentAcceptance
    },
    {
      id: "accessibility_agent",
      label: "Accessibility Agent",
      role: "accessibility",
      progressDetail: "Checking elevator-safe route availability.",
      completionSummary: "Accessibility route checked.",
      timeline: { offsetMs: 2980, durationMs: 680 },
      inputs: ["accessibility", "routeDirections", "routeGraph.edges"],
      todos: [
        "Verify an accessible profile exists.",
        "Check that elevator profiles avoid stairs and escalators.",
        "Block unsupported accessible routing."
      ],
      outputs: ["elevatorRouteExists"],
      handoffTo: ["directions_agent", "verifier_agent"],
      acceptanceCriteria: sourceBackedAgentAcceptance
    },
    {
      id: "directions_agent",
      label: "Directions Agent",
      role: "directions",
      progressDetail: "Compiling route profiles.",
      completionSummary: "Route profiles compiled.",
      timeline: { offsetMs: 3660, durationMs: 620 },
      inputs: ["routeDirections"],
      todos: [
        "Select the requested route profile.",
        "Regenerate directions from graph edges.",
        "Keep route cards synchronized with routeGraph."
      ],
      outputs: ["routeDirectionCount", "routeDistance"],
      handoffTo: ["three_d_compile_agent", "verifier_agent"],
      acceptanceCriteria: sourceBackedAgentAcceptance
    },
    {
      id: "verifier_agent",
      label: "Verifier",
      role: "verifier",
      progressDetail: "Listing bundle uncertainties.",
      completionSummary: "Uncertainties listed.",
      timeline: { offsetMs: 4280, durationMs: 660 },
      inputs: ["uncertainties"],
      todos: [
        "List all uncertainty issues.",
        "Block route-critical uncertainty when marked blocking.",
        "Expose uncertainty text to the user."
      ],
      outputs: ["uncertaintyIssues"],
      handoffTo: ["three_d_compile_agent"],
      acceptanceCriteria: sourceBackedAgentAcceptance
    },
    {
      id: "three_d_compile_agent",
      label: "3D Scene Agent",
      role: "three_d",
      progressDetail: "Compiling render primitives from bundle geometry.",
      completionSummary: "3D scene inputs ready.",
      timeline: { offsetMs: 4940, durationMs: 760 },
      inputs: ["floors", "spaces", "walkableAreas", "verticalConnectors", "routeGraph"],
      todos: [
        "Compile source-backed floor plates.",
        "Compile spaces and connectors.",
        "Overlay verified route geometry only."
      ],
      outputs: ["sceneStats", "routeOverlay"],
      handoffTo: [],
      acceptanceCriteria: sourceBackedAgentAcceptance
    }
  ],
  threeDHandoff: {
    targetAgents: ["three_d_compile_agent"],
    requiredInputs: [
      "buildingBundle.floors",
      "buildingBundle.spaces",
      "buildingBundle.walkableAreas",
      "buildingBundle.verticalConnectors",
      "buildingBundle.routeGraph",
      "routeResult"
    ],
    renderContract: [
      "Render only geometry present in the current BuildingBundle.",
      "Draw route overlays from routeResult.edgeIds and routeResult.nodeIds.",
      "Surface uncertainties from buildingBundle.uncertainties."
    ],
    verificationChecklist: [
      "No static building fixture is imported by the app runtime.",
      "Route card distances are computed from routeGraph.",
      "Agent completion text is derived from the current bundle."
    ]
  },
  finalPassChecklist: [
    {
      id: "final_bundle_validation",
      ownerAgentId: "master_consolidation_agent",
      item: "Current bundle passes schema and production source guard.",
      status: "todo"
    },
    {
      id: "final_route_graph",
      ownerAgentId: "graph_builder_agent",
      item: "Route graph contains real nodes and edges.",
      status: "todo"
    },
    {
      id: "final_uncertainty",
      ownerAgentId: "verifier_agent",
      item: "Uncertainty list is visible in managed-agent output.",
      status: "todo"
    }
  ]
};

export const productionAgentTodos: AgentTodo[] = [
  productionAgentHandoff.masterAgent,
  ...productionAgentHandoff.subAgents
];

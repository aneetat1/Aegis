import { productionAgentHandoff } from "../src/data/productionAgentHandoff.js";
import type { BuildingBundle } from "../src/insideout-3d/schema.js";
import {
  formatValidationIssues,
  parseProductionBuildingBundle,
  productionBlockers
} from "../src/lib/productionBundle.js";
import type {
  BuildingExtractionRequest,
  GeminiBuildingExtractionResult,
  GeminiMasterAgentResult,
  ManagedThreeDHandoff,
  MasterAuditRequest,
  SourceScoutRecord,
  SourceScoutSummary
} from "../src/lib/managedAgentTypes.js";

const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta";

type GeminiPart = {
  text?: string;
};

type GeminiGroundingChunk = {
  web?: {
    uri?: string;
    title?: string;
  };
};

type GeminiGroundingMetadata = {
  webSearchQueries?: string[];
  groundingChunks?: GeminiGroundingChunk[];
};

type GeminiGenerateContentResponse = {
  candidates?: Array<{
    content?: {
      parts?: GeminiPart[];
    };
    groundingMetadata?: GeminiGroundingMetadata;
  }>;
  error?: {
    message?: string;
  };
};

type GeminiAgentConfig = {
  apiKey: string;
  model: string;
};

type GeminiExtractionEnvelope = {
  status?: unknown;
  bundle?: unknown;
  reason?: unknown;
  missingInputs?: unknown;
  sourceScout?: unknown;
  threeDHandoff?: unknown;
};

export async function runManagedBuildingExtraction(
  request: BuildingExtractionRequest,
  config: GeminiAgentConfig
): Promise<GeminiBuildingExtractionResult> {
  assertConfigured(config);
  assertBuildingRequest(request);

  const model = normalizeGeminiModel(config.model);
  const payload = await callGemini(model, config.apiKey, {
    systemInstruction: {
      parts: [
        {
          text: [
            "You are the InsideOut Gemini 3.5 Flash management agent.",
            "You must run source scouting first with Google Search grounding, then extract only source-backed indoor geometry.",
            "Return JSON only. Do not return prose, markdown fences, demo data, sample geometry, or approximate routeable geometry.",
            "A full status=ready bundle is allowed only when every routable floor, POI, connector, route node, route edge, and direction is backed by sourceRegistry/evidence.",
            "If floor plans, directory PDFs, official indoor maps, OSM indoor data, or elevator/accessibility sources support some visible geometry but not a full route graph, return status=partial with a source-backed partial BuildingBundle and a blocking route uncertainty.",
            "If there is not enough verifiable indoor source material to render anything honestly, return status=needs_sources.",
            "Never hide uncertainty. Never claim a full production Salesforce Tower route graph unless sources support it."
          ].join(" ")
        }
      ]
    },
    contents: [
      {
        role: "user",
        parts: [
          {
            text: JSON.stringify({
              selectedBuilding: {
                name: request.selectedBuildingName,
                address: request.selectedBuildingAddress,
                placeId: request.selectedBuildingPlaceId,
                location: request.selectedBuildingLocation
              },
              requiredModel: "gemini-3.5-flash",
              managementAgentWorkflow: [
                "1. Source scout: search for official venue pages, indoor maps, floor plan PDFs/images, OSM indoor data, municipal GIS, accessibility/elevator references, and credible public web sources.",
                "2. Source triage: separate verified sources from rejected or insufficient sources.",
                "3. Extraction: emit a BuildingBundle only for objects that have source IDs and evidence.",
                "4. Contract decision: ready means full route graph; partial means source-backed visual model but route graph blocked; needs_sources means no honest 3D handoff.",
                "5. 3D handoff: provide the target three_d_compile_agent with limitations and verification checklist."
              ],
              responseShape: {
                status: "ready | partial | needs_sources",
                sourceScout: {
                  searchedQueries: "string[]",
                  verifiedSources: "SourceScoutRecord[]",
                  rejectedSources: "SourceScoutRecord[]",
                  sourceGaps: "string[]"
                },
                bundle: "BuildingBundle when status is ready or partial",
                reason: "string when status is partial or needs_sources",
                missingInputs: "string[] when status is partial or needs_sources",
                threeDHandoff: "ManagedThreeDHandoff when status is ready or partial"
              },
              requiredSchemaVersion: "insideout.bundle.v1",
              requiredTopLevelKeys: [
                "schemaVersion",
                "buildingIdentity",
                "sourceRegistry",
                "floors",
                "spaces",
                "entrances",
                "pointsOfInterest",
                "walkableAreas",
                "wallsOrBarriers",
                "verticalConnectors",
                "routeGraph",
                "accessibility",
                "routeDirections",
                "uncertainties"
              ],
              productionRules: [
                "Every rendered space, POI, entrance, connector, walkable area, barrier, and route edge must include evidence.",
                "Route edges must reference source-backed spaces or connectors through sourceObjectIds.",
                "Partial bundles must keep routeGraph empty or visibly incomplete and include a blocking route uncertainty.",
                "Do not use any fixture or static example data.",
                "Use sourceRegistry.trustLevel and confidence to represent source quality."
              ],
              agentHandoff: productionAgentHandoff
            })
          }
        ]
      }
    ],
    tools: [{ google_search: {} }],
    generationConfig: {
      temperature: 0,
      responseMimeType: "application/json"
    }
  });

  const rawText = extractResponseText(payload);
  const parsedJson = parseJsonIfPossible(rawText);
  if (!parsedJson || typeof parsedJson !== "object") {
    throw new Error("Gemini management agent returned non-JSON output.");
  }

  const envelope = parsedJson as GeminiExtractionEnvelope;
  const sourceScout = normalizeSourceScout(envelope.sourceScout, payload);

  if (envelope.status === "needs_sources") {
    return {
      status: "needs_sources",
      rawText,
      parsedJson,
      model,
      reason: typeof envelope.reason === "string" ? envelope.reason : "Source-backed indoor data was not available.",
      missingInputs: normalizeStringArray(envelope.missingInputs),
      sourceScout
    };
  }

  if ((envelope.status !== "ready" && envelope.status !== "partial") || !envelope.bundle) {
    throw new Error("Gemini management agent must return status=ready, status=partial, or status=needs_sources.");
  }

  if (!hasGoogleSearchGrounding(payload)) {
    throw new Error("Gemini management agent did not return Google Search grounding metadata; refusing ungrounded extraction.");
  }

  const routeCompleteness = envelope.status === "ready" ? "full" : "partial";
  const productionBundle = parseProductionBuildingBundle(envelope.bundle, { routeCompleteness });
  const blockers = productionBlockers(productionBundle.issues);
  if (!productionBundle.bundle || blockers.length > 0) {
    throw new Error(`Gemini extraction returned a bundle that is not production-ready. ${formatValidationIssues(blockers)}`);
  }

  const threeDHandoff = normalizeThreeDHandoff(envelope.threeDHandoff, envelope.status);

  if (envelope.status === "partial") {
    return {
      status: "partial",
      rawText,
      parsedJson,
      model,
      bundle: productionBundle.bundle,
      reason: typeof envelope.reason === "string" ? envelope.reason : "Only a partial source-backed indoor model is available.",
      missingInputs: normalizeStringArray(envelope.missingInputs),
      sourceScout,
      threeDHandoff
    };
  }

  return {
    status: "ready",
    rawText,
    parsedJson,
    model,
    bundle: productionBundle.bundle,
    sourceScout,
    threeDHandoff
  };
}

export async function runManagedMasterAudit(
  request: MasterAuditRequest,
  config: GeminiAgentConfig
): Promise<GeminiMasterAgentResult> {
  assertConfigured(config);

  const model = normalizeGeminiModel(config.model);
  const payload = await callGemini(model, config.apiKey, {
    systemInstruction: {
      parts: [
        {
          text:
            "You are the InsideOut master consolidation agent. Audit the provided BuildingBundle and 3D handoff contract. Return only JSON with keys: summary, blockers, agentTodosReady, threeDHandoffReady, routeChecks, uncertaintyChecks. Do not invent new geometry or hide uncertainty."
        }
      ]
    },
    contents: [
      {
        role: "user",
        parts: [
          {
            text: JSON.stringify({
              selectedBuilding: {
                name: request.selectedBuildingName,
                address: request.selectedBuildingAddress
              },
              bundle: request.buildingBundle,
              agentHandoff: productionAgentHandoff
            })
          }
        ]
      }
    ],
    generationConfig: {
      temperature: 0.1,
      responseMimeType: "application/json"
    }
  });

  const rawText = extractResponseText(payload);
  return {
    rawText,
    parsedJson: parseJsonIfPossible(rawText),
    model
  };
}

function assertConfigured(config: GeminiAgentConfig): void {
  if (!config.apiKey.trim()) {
    throw new Error("Missing GEMINI_API_KEY on the server.");
  }
}

function assertBuildingRequest(request: BuildingExtractionRequest): void {
  if (!request.selectedBuildingName.trim()) {
    throw new Error("selectedBuildingName is required.");
  }
  if (!request.selectedBuildingAddress.trim()) {
    throw new Error("selectedBuildingAddress is required.");
  }
}

async function callGemini(model: string, apiKey: string, body: unknown): Promise<GeminiGenerateContentResponse> {
  const response = await fetch(`${GEMINI_API_BASE}/${model}:generateContent`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey
    },
    body: JSON.stringify(body)
  });

  const payload = (await response.json()) as GeminiGenerateContentResponse;
  if (!response.ok) {
    throw new Error(payload.error?.message ?? `Gemini request failed with HTTP ${response.status}`);
  }

  return payload;
}

function normalizeGeminiModel(model: string): string {
  const trimmed = model.trim() || productionAgentHandoff.api.defaultModel;
  const modelPath = trimmed.startsWith("models/") ? trimmed : `models/${trimmed}`;
  return modelPath
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

function parseJsonIfPossible(rawText: string): unknown | undefined {
  if (!rawText) return undefined;
  try {
    return JSON.parse(rawText);
  } catch {
    const fencedJson = rawText.match(/```(?:json)?\s*([\s\S]*?)\s*```/i)?.[1];
    if (!fencedJson) return undefined;
    try {
      return JSON.parse(fencedJson);
    } catch {
      return undefined;
    }
  }
}

function extractResponseText(payload: GeminiGenerateContentResponse): string {
  return payload.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("").trim() ?? "";
}

function hasGoogleSearchGrounding(payload: GeminiGenerateContentResponse): boolean {
  const metadata = payload.candidates?.[0]?.groundingMetadata;
  return Boolean(
    (metadata?.webSearchQueries && metadata.webSearchQueries.length > 0) ||
      metadata?.groundingChunks?.some((chunk) => Boolean(chunk.web?.uri))
  );
}

function normalizeSourceScout(input: unknown, payload: GeminiGenerateContentResponse): SourceScoutSummary {
  const candidate = input && typeof input === "object" ? (input as Partial<SourceScoutSummary>) : {};
  const groundingMetadata = payload.candidates?.[0]?.groundingMetadata;
  const groundedSources: SourceScoutRecord[] =
    groundingMetadata?.groundingChunks
      ?.map((chunk): SourceScoutRecord | undefined => {
        if (!chunk.web?.uri && !chunk.web?.title) return undefined;
        return {
          title: chunk.web.title ?? chunk.web.uri ?? "Grounded web source",
          uri: chunk.web.uri,
          sourceType: "public_web",
          trustLevel: "medium",
          usefulFor: ["Gemini Google Search grounding"],
          limitations: []
        };
      })
      .filter((record): record is SourceScoutRecord => Boolean(record)) ?? [];

  return {
    searchedQueries:
      normalizeStringArray(candidate.searchedQueries).length > 0
        ? normalizeStringArray(candidate.searchedQueries)
        : normalizeStringArray(groundingMetadata?.webSearchQueries),
    verifiedSources:
      normalizeSourceScoutRecords(candidate.verifiedSources).length > 0
        ? normalizeSourceScoutRecords(candidate.verifiedSources)
        : groundedSources,
    rejectedSources: normalizeSourceScoutRecords(candidate.rejectedSources),
    sourceGaps: normalizeStringArray(candidate.sourceGaps)
  };
}

function normalizeThreeDHandoff(input: unknown, status: "ready" | "partial"): ManagedThreeDHandoff {
  const candidate = input && typeof input === "object" ? (input as Partial<ManagedThreeDHandoff>) : {};
  const routeContract = status === "ready" ? "full_route_graph" : "source_backed_partial_indoor_model";

  return {
    targetAgentId: "three_d_compile_agent",
    routeContract,
    requiredInputs: normalizeStringArray(candidate.requiredInputs).length
      ? normalizeStringArray(candidate.requiredInputs)
      : productionAgentHandoff.threeDHandoff.requiredInputs,
    limitations: normalizeStringArray(candidate.limitations).length
      ? normalizeStringArray(candidate.limitations)
      : [
          routeContract === "full_route_graph"
            ? "Render only the validated full route graph."
            : "Full indoor routing is blocked until source-backed route edges and elevator/accessibility evidence are available."
        ],
    verificationChecklist: normalizeStringArray(candidate.verificationChecklist).length
      ? normalizeStringArray(candidate.verificationChecklist)
      : productionAgentHandoff.threeDHandoff.verificationChecklist
  };
}

function normalizeStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function normalizeSourceScoutRecords(value: unknown): SourceScoutRecord[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item): SourceScoutRecord | undefined => {
      if (!item || typeof item !== "object") return undefined;
      const candidate = item as Partial<SourceScoutRecord>;
      if (typeof candidate.title !== "string" || !candidate.title.trim()) return undefined;
      return {
        title: candidate.title,
        uri: typeof candidate.uri === "string" ? candidate.uri : undefined,
        sourceType: typeof candidate.sourceType === "string" ? candidate.sourceType : "public_web",
        trustLevel: typeof candidate.trustLevel === "string" ? candidate.trustLevel : "medium",
        usefulFor: normalizeStringArray(candidate.usefulFor),
        limitations: normalizeStringArray(candidate.limitations)
      };
    })
    .filter((record): record is SourceScoutRecord => Boolean(record));
}

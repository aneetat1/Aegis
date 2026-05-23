import type {
  BuildingExtractionRequest,
  GeminiBuildingExtractionResult,
  GeminiMasterAgentResult,
  MasterAuditRequest
} from "./managedAgentTypes.js";

export type {
  GeminiBuildingExtractionResult,
  GeminiMasterAgentResult,
  ManagedThreeDHandoff,
  SourceScoutSummary
} from "./managedAgentTypes.js";

const DEFAULT_AGENT_API_BASE = "";

export async function runGeminiBuildingExtraction(
  options: BuildingExtractionRequest
): Promise<GeminiBuildingExtractionResult> {
  return postAgentRequest<GeminiBuildingExtractionResult>("/api/agents/building-extraction", options);
}

export async function runGeminiMasterAgentPass(options: MasterAuditRequest): Promise<GeminiMasterAgentResult> {
  return postAgentRequest<GeminiMasterAgentResult>("/api/agents/master-audit", options);
}

async function postAgentRequest<TResponse>(path: string, body: unknown): Promise<TResponse> {
  const response = await fetch(`${agentApiBase()}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(body)
  });

  const payload = (await response.json()) as unknown;
  if (!response.ok) {
    const errorMessage =
      payload && typeof payload === "object" && "error" in payload && typeof payload.error === "string"
        ? payload.error
        : `Agent request failed with HTTP ${response.status}`;
    throw new Error(errorMessage);
  }

  return payload as TResponse;
}

function agentApiBase(): string {
  const env = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env;
  return (env?.VITE_AGENT_API_BASE ?? DEFAULT_AGENT_API_BASE).replace(/\/$/, "");
}

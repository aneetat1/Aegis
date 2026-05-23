import type { BuildingBundle } from "../insideout-3d/schema.js";

export type SourceScoutRecord = {
  title: string;
  uri?: string;
  sourceType: string;
  trustLevel: string;
  usefulFor: string[];
  limitations: string[];
};

export type SourceScoutSummary = {
  searchedQueries: string[];
  verifiedSources: SourceScoutRecord[];
  rejectedSources: SourceScoutRecord[];
  sourceGaps: string[];
};

export type ManagedThreeDHandoff = {
  targetAgentId: "three_d_compile_agent";
  routeContract: "full_route_graph" | "source_backed_partial_indoor_model";
  requiredInputs: string[];
  limitations: string[];
  verificationChecklist: string[];
};

export type GeminiMasterAgentResult = {
  rawText: string;
  parsedJson?: unknown;
  model: string;
};

export type GeminiBuildingExtractionResult =
  | {
      status: "ready";
      rawText: string;
      parsedJson: unknown;
      model: string;
      bundle: BuildingBundle;
      sourceScout: SourceScoutSummary;
      threeDHandoff: ManagedThreeDHandoff;
    }
  | {
      status: "partial";
      rawText: string;
      parsedJson: unknown;
      model: string;
      bundle: BuildingBundle;
      reason: string;
      missingInputs: string[];
      sourceScout: SourceScoutSummary;
      threeDHandoff: ManagedThreeDHandoff;
    }
  | {
      status: "needs_sources";
      rawText: string;
      parsedJson: unknown;
      model: string;
      reason: string;
      missingInputs: string[];
      sourceScout?: SourceScoutSummary;
    };

export type BuildingExtractionRequest = {
  selectedBuildingName: string;
  selectedBuildingAddress: string;
  selectedBuildingPlaceId?: string;
  selectedBuildingLocation?: { lat: number; lng: number };
};

export type MasterAuditRequest = {
  buildingBundle: BuildingBundle;
  selectedBuildingName: string;
  selectedBuildingAddress: string;
};

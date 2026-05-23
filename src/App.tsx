import { ChangeEvent, FormEvent, Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  Accessibility,
  Building2,
  Check,
  ChevronRight,
  FileUp,
  Loader2,
  MapPin,
  Navigation,
  Search,
  Sparkles,
} from 'lucide-react';
import { productionAgentHandoff } from './data/productionAgentHandoff';
import { findRoute, type RouteResult } from './insideout-3d/routing';
import type { BuildingBundle } from './insideout-3d/schema';
import { agentOutputFromBundle, summarizeBundle } from './lib/agentBundleOutputs';
import {
  runGeminiBuildingExtraction,
  runGeminiMasterAgentPass,
  type GeminiMasterAgentResult,
  type ManagedThreeDHandoff,
  type SourceScoutSummary,
} from './lib/geminiAgents';
import { loadGoogleMaps } from './lib/googleMaps';
import {
  formatValidationIssues,
  parseProductionBuildingBundle,
  productionBlockers,
  selectRouteDirection,
} from './lib/productionBundle';

type LatLngLiteral = google.maps.LatLngLiteral;

type SelectedBuilding = {
  name: string;
  address: string;
  location: LatLngLiteral;
  placeId?: string;
};

type SearchSuggestion = {
  placeId: string;
  primaryText: string;
  secondaryText: string;
  fullText: string;
  placePrediction: google.maps.places.PlacePrediction;
};

type AgentStatus = 'queued' | 'running' | 'complete';
type BundleStatus = 'idle' | 'extracting' | 'ready' | 'error';
type BundleMode = 'full' | 'partial';

type AgentStep = {
  id: string;
  label: string;
  detail: string;
  output: string;
  offsetMs: number;
  durationMs: number;
};

const DEFAULT_CENTER: LatLngLiteral = { lat: 37.3252, lng: -121.9451 };
const IndoorModelPreview = lazy(() =>
  import('./components/IndoorModelPreview').then((module) => ({ default: module.IndoorModelPreview })),
);

function App() {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY ?? '';
  const mapId = import.meta.env.VITE_GOOGLE_MAPS_MAP_ID ?? '';
  const mapRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<google.maps.Map | null>(null);
  const placesLibraryRef = useRef<google.maps.PlacesLibrary | null>(null);
  const placesLibraryPromiseRef = useRef<Promise<google.maps.PlacesLibrary> | null>(null);
  const markerClassRef = useRef<typeof google.maps.marker.AdvancedMarkerElement | null>(null);
  const autocompleteSessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const latestAutocompleteRequestRef = useRef(0);
  const userMarkerRef = useRef<google.maps.marker.AdvancedMarkerElement | null>(null);
  const buildingMarkerRef = useRef<google.maps.marker.AdvancedMarkerElement | null>(null);
  const [mapState, setMapState] = useState<'loading' | 'ready' | 'error'>(apiKey ? 'loading' : 'error');
  const [mapMessage, setMapMessage] = useState(
    apiKey
      ? 'Loading Google Maps...'
      : 'Google Maps API key is required for production search.',
  );
  const [selectedBuilding, setSelectedBuilding] = useState<SelectedBuilding | null>(null);
  const [confirmedBuilding, setConfirmedBuilding] = useState<SelectedBuilding | null>(null);
  const [buildingBundle, setBuildingBundle] = useState<BuildingBundle | null>(null);
  const [bundleStatus, setBundleStatus] = useState<BundleStatus>('idle');
  const [bundleMode, setBundleMode] = useState<BundleMode>('full');
  const [bundleError, setBundleError] = useState<string | null>(null);
  const [sourceScout, setSourceScout] = useState<SourceScoutSummary | null>(null);
  const [threeDHandoff, setThreeDHandoff] = useState<ManagedThreeDHandoff | null>(null);
  const [manualSearch, setManualSearch] = useState('');
  const [runStartedAt, setRunStartedAt] = useState<number | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [accessibleRoute, setAccessibleRoute] = useState(true);
  const [geminiAudit, setGeminiAudit] = useState<GeminiMasterAgentResult | null>(null);
  const [geminiAuditError, setGeminiAuditError] = useState<string | null>(null);
  const [geminiAuditRunning, setGeminiAuditRunning] = useState(false);
  const [searchBusy, setSearchBusy] = useState(false);
  const [suggestions, setSuggestions] = useState<SearchSuggestion[]>([]);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [activeSuggestionIndex, setActiveSuggestionIndex] = useState(0);
  const searchDisabled = searchBusy || (Boolean(apiKey) && mapState === 'loading');

  function loadPlacesLibrary() {
    if (!apiKey.trim()) {
      return null;
    }

    if (!placesLibraryPromiseRef.current) {
      placesLibraryPromiseRef.current = loadGoogleMaps(apiKey).then(
        (maps) => maps.importLibrary('places') as Promise<google.maps.PlacesLibrary>,
      );
    }

    return placesLibraryPromiseRef.current;
  }

  useEffect(() => {
    if (!apiKey || !mapRef.current) {
      return;
    }

    let cancelled = false;

    async function initMap() {
      try {
        const maps = await loadGoogleMaps(apiKey);
        const placesLibraryPromise = loadPlacesLibrary();

        if (!placesLibraryPromise) {
          throw new Error('Missing VITE_GOOGLE_MAPS_API_KEY');
        }

        const [{ Map }, { AdvancedMarkerElement }, placesLibrary] = await Promise.all([
          maps.importLibrary('maps') as Promise<google.maps.MapsLibrary>,
          maps.importLibrary('marker') as Promise<google.maps.MarkerLibrary>,
          placesLibraryPromise,
        ]);

        if (cancelled || !mapRef.current) {
          return;
        }

        const map = new Map(mapRef.current, {
          center: DEFAULT_CENTER,
          zoom: 15,
          disableDefaultUI: true,
          clickableIcons: false,
          gestureHandling: 'greedy',
          keyboardShortcuts: true,
          mapId: mapId || undefined,
          backgroundColor: '#dce9db',
        });

        mapInstanceRef.current = map;
        placesLibraryRef.current = placesLibrary;
        markerClassRef.current = AdvancedMarkerElement;
        userMarkerRef.current = new AdvancedMarkerElement({
          map,
          position: DEFAULT_CENTER,
          title: 'Current location',
          content: createPulseMarker('You are here', 'user'),
        });

        setMapState('ready');
        setMapMessage('Search for a building to start.');

        navigator.geolocation?.getCurrentPosition(
          ({ coords }) => {
            const userLocation = { lat: coords.latitude, lng: coords.longitude };
            map.panTo(userLocation);
            map.setZoom(15);
            userMarkerRef.current?.map && (userMarkerRef.current.map = null);
            userMarkerRef.current = new AdvancedMarkerElement({
              map,
              position: userLocation,
              title: 'Current location',
              content: createPulseMarker('You are here', 'user'),
            });
          },
          () => {
            setMapMessage('Using configured map center. Browser location permission was not granted.');
          },
          { enableHighAccuracy: true, maximumAge: 60_000, timeout: 8_000 },
        );

      } catch (error) {
        if (!cancelled) {
          setMapState('error');
          setMapMessage(error instanceof Error ? error.message : 'Google Maps could not be loaded.');
        }
      }
    }

    void initMap();

    return () => {
      cancelled = true;
    };
  }, [apiKey, mapId]);

  useEffect(() => {
    if (runStartedAt === null) {
      return;
    }

    const timer = window.setInterval(() => {
      setElapsedMs(Date.now() - runStartedAt);
    }, 120);

    return () => window.clearInterval(timer);
  }, [runStartedAt]);

  useEffect(() => {
    const query = manualSearch.trim();
    const placesLibrary = placesLibraryRef.current;

    if (
      mapState !== 'ready' ||
      !placesLibrary?.AutocompleteSuggestion ||
      query.length < 2 ||
      selectedBuilding?.name.trim() === query
    ) {
      setSuggestions([]);
      setSuggestionsOpen(false);
      return;
    }

    const requestId = latestAutocompleteRequestRef.current + 1;
    latestAutocompleteRequestRef.current = requestId;
    let cancelled = false;

    const timer = window.setTimeout(() => {
      if (!autocompleteSessionTokenRef.current && placesLibrary.AutocompleteSessionToken) {
        autocompleteSessionTokenRef.current = new placesLibrary.AutocompleteSessionToken();
      }

      const center = mapInstanceRef.current?.getCenter();

      void placesLibrary.AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: query,
        includedPrimaryTypes: ['establishment'],
        locationBias: center ?? DEFAULT_CENTER,
        origin: center ?? DEFAULT_CENTER,
        sessionToken: autocompleteSessionTokenRef.current ?? undefined,
      })
        .then(({ suggestions: nextSuggestions }) => {
          if (cancelled || latestAutocompleteRequestRef.current !== requestId) {
            return;
          }

          const placeSuggestions = nextSuggestions
            .map((suggestion): SearchSuggestion | null => {
              const prediction = suggestion.placePrediction;
              if (!prediction) {
                return null;
              }

              return {
                placeId: prediction.placeId,
                primaryText: prediction.mainText?.text ?? prediction.text.text,
                secondaryText: prediction.secondaryText?.text ?? '',
                fullText: prediction.text.text,
                placePrediction: prediction,
              };
            })
            .filter((suggestion): suggestion is SearchSuggestion => suggestion !== null)
            .slice(0, 5);

          setSuggestions(placeSuggestions);
          setActiveSuggestionIndex(0);
          setSuggestionsOpen(placeSuggestions.length > 0);
        })
        .catch(() => {
          if (cancelled || latestAutocompleteRequestRef.current !== requestId) {
            return;
          }

          setSuggestions([]);
          setSuggestionsOpen(false);
        });
    }, 160);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [manualSearch, mapState, selectedBuilding]);

  function resetRunState() {
    setConfirmedBuilding(null);
    setBuildingBundle(null);
    setBundleStatus('idle');
    setBundleMode('full');
    setBundleError(null);
    setSourceScout(null);
    setThreeDHandoff(null);
    setRunStartedAt(null);
    setElapsedMs(0);
    setGeminiAudit(null);
    setGeminiAuditError(null);
    setGeminiAuditRunning(false);
  }

  function placeBuildingMarker(building: SelectedBuilding) {
    const map = mapInstanceRef.current;
    if (!map) {
      return;
    }

    map.panTo(building.location);
    map.setZoom(18);

    const MarkerClass = markerClassRef.current;
    if (!MarkerClass) {
      return;
    }

    buildingMarkerRef.current?.map && (buildingMarkerRef.current.map = null);
    buildingMarkerRef.current = new MarkerClass({
      map,
      position: building.location,
      title: building.name,
      content: createPulseMarker(building.name, 'building'),
    });
  }

  function selectBuildingResult(building: SelectedBuilding) {
    setSelectedBuilding(building);
    resetRunState();
    setManualSearch(building.name);
    placeBuildingMarker(building);
  }

  function handleSearchInputChange(value: string) {
    setManualSearch(value);

    if (selectedBuilding && value.trim() !== selectedBuilding.name.trim()) {
      setSelectedBuilding(null);
      resetRunState();
    }
  }

  async function selectSuggestion(suggestion: SearchSuggestion) {
    setSearchBusy(true);
    setSuggestionsOpen(false);
    setSuggestions([]);
    setManualSearch(suggestion.primaryText);
    setMapMessage(`Loading ${suggestion.primaryText}.`);

    try {
      const place = suggestion.placePrediction.toPlace();
      await place.fetchFields({
        fields: ['id', 'displayName', 'formattedAddress', 'location'],
      });

      if (!place.location) {
        setMapMessage('That autocomplete result did not include a map location. Try another result.');
        return;
      }

      selectBuildingResult({
        name: place.displayName ?? suggestion.primaryText,
        address: place.formattedAddress ?? (suggestion.secondaryText || 'Address unavailable'),
        location: place.location.toJSON(),
        placeId: place.id || suggestion.placeId,
      });
      autocompleteSessionTokenRef.current = null;
      setMapMessage('Google Places result selected. Confirm the building to run production extraction.');
    } catch (error) {
      setMapMessage(error instanceof Error ? error.message : 'Google Places autocomplete failed.');
    } finally {
      setSearchBusy(false);
    }
  }

  const selectedRouteDirection = useMemo(
    () => (buildingBundle ? selectRouteDirection(buildingBundle, accessibleRoute) : undefined),
    [accessibleRoute, buildingBundle],
  );
  const bundleSummary = useMemo(
    () => (buildingBundle ? summarizeBundle(buildingBundle, selectedRouteDirection) : null),
    [buildingBundle, selectedRouteDirection],
  );
  const agentSteps = useMemo<AgentStep[]>(
    () =>
      bundleSummary
        ? productionAgentHandoff.subAgents.map((agent) => ({
            id: agent.id,
            label: agent.label,
            detail: agent.progressDetail,
            output: agentOutputFromBundle(agent, bundleSummary),
            offsetMs: agent.timeline.offsetMs,
            durationMs: agent.timeline.durationMs,
          }))
        : [],
    [bundleSummary],
  );
  const agentProgress = useMemo(() => {
    if (runStartedAt === null || agentSteps.length === 0) {
      return 0;
    }

    const finalStep = agentSteps[agentSteps.length - 1];
    const totalMs = finalStep.offsetMs + finalStep.durationMs;
    return Math.min(100, Math.round((elapsedMs / totalMs) * 100));
  }, [agentSteps, elapsedMs, runStartedAt]);
  const computedRoute = useMemo<RouteResult | undefined>(() => {
    if (!buildingBundle || !selectedRouteDirection) {
      return undefined;
    }

    return findRoute(buildingBundle, selectedRouteDirection.startNodeId, selectedRouteDirection.destinationNodeId, {
      accessibleOnly: accessibleRoute,
      elevatorOnly: accessibleRoute,
    });
  }, [accessibleRoute, buildingBundle, selectedRouteDirection]);
  const routeModeLabel = selectedRouteDirection?.label ?? (accessibleRoute ? 'Accessible route' : 'Fastest route');

  const completedAgents = agentSteps.filter(
    (step) => runStartedAt !== null && elapsedMs >= step.offsetMs + step.durationMs,
  ).length;

  const runComplete = Boolean(buildingBundle) && runStartedAt !== null && completedAgents === agentSteps.length;
  const hasSearchResult = Boolean(selectedBuilding);

  function getAgentStatus(step: AgentStep): AgentStatus {
    if (runStartedAt === null || elapsedMs < step.offsetMs) {
      return 'queued';
    }

    if (elapsedMs < step.offsetMs + step.durationMs) {
      return 'running';
    }

    return 'complete';
  }

  function runMasterAuditForBundle(bundle: BuildingBundle, building: SelectedBuilding) {
    setGeminiAuditRunning(true);
    void runGeminiMasterAgentPass({
      buildingBundle: bundle,
      selectedBuildingName: building.name,
      selectedBuildingAddress: building.address,
    })
      .then((result) => {
        setGeminiAudit(result);
        setMapMessage(`Gemini master agent audit complete using ${result.model}.`);
      })
      .catch((error) => {
        const message = error instanceof Error ? error.message : 'Gemini master agent audit failed.';
        setGeminiAuditError(message);
        setMapMessage(message);
      })
      .finally(() => setGeminiAuditRunning(false));
  }

  function activateBundle(
    bundle: BuildingBundle,
    building: SelectedBuilding,
    mode: BundleMode,
    scout: SourceScoutSummary,
    handoff: ManagedThreeDHandoff,
  ) {
    setSelectedBuilding(building);
    setConfirmedBuilding(building);
    setBuildingBundle(bundle);
    setBundleStatus('ready');
    setBundleMode(mode);
    setBundleError(null);
    setSourceScout(scout);
    setThreeDHandoff(handoff);
    setRunStartedAt(Date.now());
    setElapsedMs(0);
    setGeminiAudit(null);
    setGeminiAuditError(null);
    runMasterAuditForBundle(bundle, building);
  }

  async function confirmBuilding() {
    const building = selectedBuilding;
    if (!building) {
      setMapMessage('Select a Google Places building before running production extraction.');
      return;
    }

    setConfirmedBuilding(building);
    setBuildingBundle(null);
    setBundleStatus('extracting');
    setBundleMode('full');
    setBundleError(null);
    setSourceScout(null);
    setThreeDHandoff(null);
    setRunStartedAt(null);
    setElapsedMs(0);
    setGeminiAudit(null);
    setGeminiAuditError(null);
    setGeminiAuditRunning(false);
    setMapMessage(`Extracting source-backed indoor bundle for ${building.name}.`);

    try {
      const extraction = await runGeminiBuildingExtraction({
        selectedBuildingName: building.name,
        selectedBuildingAddress: building.address,
        selectedBuildingPlaceId: building.placeId,
        selectedBuildingLocation: building.location,
      });

      if (extraction.status === 'needs_sources') {
        const missingInputs = extraction.missingInputs.length > 0 ? ` Missing inputs: ${extraction.missingInputs.join(', ')}.` : '';
        const message = `${extraction.reason}${missingInputs}`;
        setBundleStatus('error');
        setBundleError(message);
        setMapMessage(message);
        return;
      }

      const extractedBuilding = {
        ...building,
        name: extraction.bundle.buildingIdentity.name,
        address: extraction.bundle.buildingIdentity.formattedAddress ?? building.address,
      };
      const mode = extraction.status === 'partial' ? 'partial' : 'full';
      activateBundle(extraction.bundle, extractedBuilding, mode, extraction.sourceScout, extraction.threeDHandoff);
      setMapMessage(
        extraction.status === 'partial'
          ? `Partial source-backed model loaded from ${extraction.bundle.sourceRegistry.length} sources. Full route graph is blocked until missing inputs are provided.`
          : `${extraction.bundle.sourceRegistry.length} sources, ${extraction.bundle.routeGraph.nodes.length} route nodes, ${extraction.bundle.routeGraph.edges.length} route edges loaded.`,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Production bundle extraction failed.';
      setBundleStatus('error');
      setBundleError(message);
      setMapMessage(message);
    }
  }

  async function handleBundleImport(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }

    setBundleStatus('extracting');
    setBundleError(null);
    setGeminiAudit(null);
    setGeminiAuditError(null);
    setGeminiAuditRunning(false);
    setRunStartedAt(null);
    setElapsedMs(0);
    setMapMessage(`Validating ${file.name}.`);

    try {
      const parsed = JSON.parse(await file.text());
      const result = parseProductionBuildingBundle(parsed);
      const blockers = productionBlockers(result.issues);
      if (!result.bundle || blockers.length > 0) {
        throw new Error(formatValidationIssues(blockers));
      }

      const importedBuilding = selectedBuildingFromBundle(result.bundle);
      setManualSearch(importedBuilding.name);
      placeBuildingMarker(importedBuilding);
      activateBundle(
        result.bundle,
        importedBuilding,
        'full',
        sourceScoutFromBundle(result.bundle),
        threeDHandoffFromBundle(result.bundle),
      );
      setMapMessage(
        `${result.bundle.sourceRegistry.length} sources, ${result.bundle.routeGraph.nodes.length} route nodes, ${result.bundle.routeGraph.edges.length} route edges loaded from ${file.name}.`,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Bundle JSON import failed.';
      setBundleStatus('error');
      setBundleError(message);
      setMapMessage(message);
    }
  }

  async function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = manualSearch.trim();
    if (!query) {
      return;
    }

    if (suggestionsOpen && suggestions[activeSuggestionIndex]) {
      await selectSuggestion(suggestions[activeSuggestionIndex]);
      return;
    }

    setSearchBusy(true);

    try {
      let placesLibrary = placesLibraryRef.current;

      if (!placesLibrary?.Place) {
        const placesLibraryPromise = loadPlacesLibrary();

        if (placesLibraryPromise) {
          setMapMessage('Finishing Google Places setup before search.');
          placesLibrary = await placesLibraryPromise;
          placesLibraryRef.current = placesLibrary;
        }
      }

      if (!placesLibrary?.Place) {
        setMapMessage('Google Maps Places is required for production search.');
        return;
      }

      setMapMessage(`Searching Google Places for ${query}.`);
      const center = mapInstanceRef.current?.getCenter();
      const { places } = await placesLibrary.Place.searchByText({
        textQuery: query,
        fields: ['id', 'displayName', 'formattedAddress', 'location'],
        locationBias: center ?? DEFAULT_CENTER,
        maxResultCount: 1,
      });
      const place = places[0];

      if (!place?.location) {
        setMapMessage('No Google Places result with a map location. Try a more specific building name.');
        return;
      }

      selectBuildingResult({
        name: place.displayName ?? query,
        address: place.formattedAddress ?? 'Address unavailable',
        location: place.location.toJSON(),
        placeId: place.id,
      });
      autocompleteSessionTokenRef.current = null;
      setSuggestions([]);
      setSuggestionsOpen(false);
      setMapMessage('Google Places result selected. Confirm the building to run production extraction.');
    } catch (error) {
      setMapMessage(error instanceof Error ? error.message : 'Google Places search failed.');
    } finally {
      setSearchBusy(false);
    }
  }

  return (
    <main className="app-shell">
      <section className="map-stage" aria-label="Outdoor map search">
        <div className="map-layer" ref={mapRef} />
        {mapState !== 'ready' && <MapPlaceholderBackground />}
        <div className="map-scrim" />

        <div
          className={[
            'search-dock',
            hasSearchResult ? 'has-result' : '',
            confirmedBuilding ? 'run-active' : '',
          ]
            .filter(Boolean)
            .join(' ')}
          aria-label="Building search"
        >
          <form className="search-control" onSubmit={handleSearch}>
            <Search size={24} aria-hidden="true" />
            <input
              value={manualSearch}
              onChange={(event) => handleSearchInputChange(event.target.value)}
              onFocus={() => setSuggestionsOpen(suggestions.length > 0)}
              onKeyDown={(event) => {
                if (!suggestionsOpen || suggestions.length === 0) {
                  if (event.key === 'Escape') {
                    setSuggestionsOpen(false);
                  }
                  return;
                }

                if (event.key === 'ArrowDown') {
                  event.preventDefault();
                  setActiveSuggestionIndex((current) => (current + 1) % suggestions.length);
                } else if (event.key === 'ArrowUp') {
                  event.preventDefault();
                  setActiveSuggestionIndex((current) => (current - 1 + suggestions.length) % suggestions.length);
                } else if (event.key === 'Escape') {
                  setSuggestionsOpen(false);
                }
              }}
              placeholder="Search Google Maps"
              aria-label="Search buildings"
              aria-autocomplete="list"
              aria-expanded={suggestionsOpen}
              aria-controls="place-suggestions"
            />
            <button type="submit" disabled={searchDisabled}>
              {searchDisabled ? <Loader2 className="spin" size={18} /> : 'Search'}
            </button>
          </form>

          <label className="bundle-import">
            <FileUp size={16} />
            <span>Import Bundle JSON</span>
            <input type="file" accept="application/json,.json" onChange={(event) => void handleBundleImport(event)} />
          </label>

          {suggestionsOpen && suggestions.length > 0 && (
            <div className="suggestion-panel" id="place-suggestions" role="listbox">
              {suggestions.map((suggestion, index) => (
                <button
                  className={index === activeSuggestionIndex ? 'suggestion-row active' : 'suggestion-row'}
                  type="button"
                  key={suggestion.placeId}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setActiveSuggestionIndex(index)}
                  onClick={() => void selectSuggestion(suggestion)}
                  role="option"
                  aria-selected={index === activeSuggestionIndex}
                >
                  <MapPin size={17} />
                  <span>
                    <strong>{suggestion.primaryText}</strong>
                    {suggestion.secondaryText && <small>{suggestion.secondaryText}</small>}
                  </span>
                </button>
              ))}
            </div>
          )}

          {hasSearchResult && (
            <div className="confirm-sheet" aria-label="Selected building">
              <div className="confirm-copy">
                <span>Confirm building</span>
                <strong>{selectedBuilding?.name}</strong>
                <p>{selectedBuilding?.address}</p>
              </div>

              <div className="route-options">
                <button
                  className={accessibleRoute ? 'option-toggle active' : 'option-toggle'}
                  type="button"
                  onClick={() => setAccessibleRoute(true)}
                  aria-pressed={accessibleRoute}
                  title="Elevator route"
                >
                  <Accessibility size={18} />
                </button>
                <button
                  className={!accessibleRoute ? 'option-toggle active' : 'option-toggle'}
                  type="button"
                  onClick={() => setAccessibleRoute(false)}
                  aria-pressed={!accessibleRoute}
                  title="Fastest route"
                >
                  <Building2 size={18} />
                </button>
                <button
                  className="confirm-button"
                  type="button"
                  onClick={() => void confirmBuilding()}
                  disabled={bundleStatus === 'extracting'}
                >
                  {bundleStatus === 'extracting' ? <Loader2 className="spin" size={18} /> : <ChevronRight size={20} />}
                </button>
              </div>
            </div>
          )}

          {(bundleStatus === 'extracting' || bundleError) && (
            <div className={bundleError ? 'bundle-status error' : 'bundle-status'} role="status">
              {bundleStatus === 'extracting' && <Loader2 className="spin" size={16} />}
              <span>{bundleError ?? 'Validating source-backed building bundle.'}</span>
            </div>
          )}
        </div>

        {confirmedBuilding && buildingBundle && (
          <Suspense fallback={<ModelPreviewFallback buildingName={buildingBundle.buildingIdentity.name} />}>
            <IndoorModelPreview
              bundle={buildingBundle}
              progress={agentProgress}
              route={runComplete && computedRoute && !computedRoute.blocked ? computedRoute : undefined}
              routeModeLabel={routeModeLabel}
            />
          </Suspense>
        )}

        {confirmedBuilding && buildingBundle && (
          <aside className="agent-panel open" aria-label="Agent progress">
            <div className="agent-panel-header">
              <div>
                <span className="panel-eyebrow">Agents running</span>
                <h2>{confirmedBuilding.name}</h2>
              </div>
              <div className="progress-meter" aria-label={`${agentProgress}% complete`}>
                <span>{agentProgress}%</span>
              </div>
            </div>

            <div className="progress-track" aria-hidden="true">
              <div style={{ width: `${agentProgress}%` }} />
            </div>

            <ol className="agent-list">
              {agentSteps.map((step) => {
                const status = getAgentStatus(step);
                return (
                  <li className={`agent-step ${status}`} key={step.id}>
                    <span className="agent-dot">
                      {status === 'complete' && <Check size={14} />}
                      {status === 'running' && <Loader2 className="spin" size={14} />}
                    </span>
                    <div>
                      <strong>{step.label}</strong>
                      <p>{status === 'complete' ? step.output : step.detail}</p>
                    </div>
                  </li>
                );
              })}
            </ol>

            {runComplete && (
              <div className="route-card">
                <div className="route-card-title">
                  <Sparkles size={17} />
                  {bundleMode === 'partial' && (!computedRoute || computedRoute.blocked)
                    ? 'Partial source-backed model'
                    : !computedRoute || computedRoute.blocked
                      ? 'Indoor route blocked'
                      : `${routeModeLabel} ready`}
                </div>
                {!computedRoute || computedRoute.blocked ? (
                  <>
                    <p className="route-card-status">
                      {bundleMode === 'partial'
                        ? threeDHandoff?.limitations[0] ?? 'Full indoor routing is not source-backed yet.'
                        : computedRoute?.reason ?? 'No route profile is present in the current production bundle.'}
                    </p>
                    {sourceScout && sourceScout.verifiedSources.length > 0 && (
                      <p className="route-card-status">
                        Source scout verified {sourceScout.verifiedSources.length} source
                        {sourceScout.verifiedSources.length === 1 ? '' : 's'} before 3D handoff.
                      </p>
                    )}
                    {geminiAuditRunning && <p className="route-card-status">Gemini master audit running.</p>}
                    {geminiAudit && (
                      <p className="route-card-status">Gemini master audit complete with {geminiAudit.model}.</p>
                    )}
                    {geminiAuditError && <p className="route-card-status">{geminiAuditError}</p>}
                  </>
                ) : (
                  <>
                  <div className="route-card-meta">
                    <span>{Math.round(computedRoute.distanceM)} m</span>
                    <span>{Math.round(computedRoute.totalWeightM)} weighted meters</span>
                    <span>{computedRoute.steps.length} steps</span>
                  </div>
                  <ol>
                    {computedRoute.steps.map((step) => (
                      <li key={step.id}>{step.instruction}</li>
                    ))}
                  </ol>
                  {geminiAuditRunning && <p className="route-card-status">Gemini master audit running.</p>}
                  {geminiAudit && (
                    <p className="route-card-status">Gemini master audit complete with {geminiAudit.model}.</p>
                  )}
                  {geminiAuditError && <p className="route-card-status">{geminiAuditError}</p>}
                </>
              )}
            </div>
            )}
          </aside>
        )}

        <span className="sr-only" role="status">
          {mapMessage}
        </span>
      </section>
    </main>
  );
}

function createPulseMarker(label: string, tone: 'user' | 'building') {
  const marker = document.createElement('div');
  marker.className = `live-marker ${tone}`;
  marker.setAttribute('aria-label', label);
  marker.innerHTML = '<span></span>';
  return marker;
}

function ModelPreviewFallback({ buildingName }: { buildingName: string }) {
  return (
    <section className="model-panel model-loading" aria-label="Indoor 3D model preview loading">
      <div className="model-panel-header">
        <div>
          <span className="model-eyebrow">Live 3D bundle</span>
          <h2>{buildingName}</h2>
        </div>
        <Loader2 className="spin" size={22} aria-hidden="true" />
      </div>
      <div className="model-canvas-shell webgl" />
    </section>
  );
}

function selectedBuildingFromBundle(bundle: BuildingBundle): SelectedBuilding {
  return {
    name: bundle.buildingIdentity.name,
    address: bundle.buildingIdentity.formattedAddress ?? 'Address unavailable',
    location: {
      lat: bundle.buildingIdentity.lat ?? DEFAULT_CENTER.lat,
      lng: bundle.buildingIdentity.lng ?? DEFAULT_CENTER.lng,
    },
    placeId: bundle.buildingIdentity.placeId,
  };
}

function sourceScoutFromBundle(bundle: BuildingBundle): SourceScoutSummary {
  return {
    searchedQueries: [],
    verifiedSources: bundle.sourceRegistry.map((source) => ({
      title: source.title,
      uri: source.uri,
      sourceType: source.sourceType,
      trustLevel: source.trustLevel,
      usefulFor: ['buildingBundle'],
      limitations: source.notes ? [source.notes] : [],
    })),
    rejectedSources: [],
    sourceGaps: bundle.uncertainties.map((uncertainty) => uncertainty.issue),
  };
}

function threeDHandoffFromBundle(bundle: BuildingBundle): ManagedThreeDHandoff {
  return {
    targetAgentId: 'three_d_compile_agent',
    routeContract: 'full_route_graph',
    requiredInputs: [
      'buildingBundle.floors',
      'buildingBundle.spaces',
      'buildingBundle.verticalConnectors',
      'buildingBundle.routeGraph',
    ],
    limitations: bundle.uncertainties.map((uncertainty) => uncertainty.issue),
    verificationChecklist: [
      'Production bundle passed schema validation.',
      'Production bundle passed source-guard validation.',
      'Agent outputs are derived from the active bundle.',
    ],
  };
}

function MapPlaceholderBackground() {
  return (
    <div className="map-placeholder" aria-hidden="true">
      <div className="artery vertical main" />
      <div className="artery vertical secondary" />
      <div className="artery horizontal top" />
      <div className="artery horizontal mid" />
      <div className="artery horizontal bottom" />
      <div className="park one" />
      <div className="park two" />
      <div className="water" />
      <div className="placeholder-place cluster-a">
        <Navigation size={16} />
      </div>
      <div className="placeholder-place cluster-b">
        <Building2 size={15} />
      </div>
      <div className="placeholder-place cluster-c">
        <MapPin size={15} />
      </div>
      <div className="placeholder-pin">
        <span />
      </div>
    </div>
  );
}

export default App;

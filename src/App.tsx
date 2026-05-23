import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  Accessibility,
  BadgeCheck,
  Building2,
  Check,
  ChevronRight,
  CircleAlert,
  Loader2,
  LocateFixed,
  MapPin,
  Navigation,
  Radar,
  Search,
  Sparkles,
} from 'lucide-react';
import { loadGoogleMaps } from './lib/googleMaps';

type LatLngLiteral = google.maps.LatLngLiteral;

type SelectedBuilding = {
  name: string;
  address: string;
  location: LatLngLiteral;
  placeId?: string;
};

type AgentStatus = 'queued' | 'running' | 'complete';

type AgentStep = {
  id: string;
  label: string;
  detail: string;
  output: string;
  offsetMs: number;
  durationMs: number;
};

const DEFAULT_CENTER: LatLngLiteral = { lat: 37.3252, lng: -121.9451 };
const DEFAULT_BUILDING: SelectedBuilding = {
  name: 'Westfield Valley Fair',
  address: '2855 Stevens Creek Blvd, Santa Clara, CA',
  location: DEFAULT_CENTER,
  placeId: 'demo-westfield-valley-fair',
};

const agentSteps: AgentStep[] = [
  {
    id: 'address',
    label: 'Address Agent',
    detail: 'Locking venue boundary and entrances',
    output: 'Building footprint and main entrances found',
    offsetMs: 150,
    durationMs: 650,
  },
  {
    id: 'source',
    label: 'Source Scout Agents',
    detail: 'Collecting directory maps, PDFs, and venue pages',
    output: '7 candidate map sources ranked by confidence',
    offsetMs: 650,
    durationMs: 900,
  },
  {
    id: 'parser',
    label: 'Document Parser Agents',
    detail: 'Converting messy floor plans into map layers',
    output: '3 usable floor layers extracted',
    offsetMs: 1250,
    durationMs: 950,
  },
  {
    id: 'vision',
    label: 'Vision Layout Agents',
    detail: 'Finding labels, corridors, stairs, and elevators',
    output: '143 indoor objects localized',
    offsetMs: 1750,
    durationMs: 1100,
  },
  {
    id: 'graph',
    label: 'Graph Builder Agent',
    detail: 'Building weighted route nodes and connectors',
    output: '211 route nodes connected',
    offsetMs: 2550,
    durationMs: 850,
  },
  {
    id: 'accessibility',
    label: 'Accessibility Agent',
    detail: 'Generating elevator-only and avoid-stairs options',
    output: 'Accessible route variant ready',
    offsetMs: 3200,
    durationMs: 750,
  },
  {
    id: 'verifier',
    label: 'Verifier Agent',
    detail: 'Checking source support and uncertain labels',
    output: '2 uncertain labels flagged for review',
    offsetMs: 3750,
    durationMs: 850,
  },
  {
    id: 'directions',
    label: 'Direction Agent',
    detail: 'Writing landmark-based indoor directions',
    output: 'Step-by-step route package generated',
    offsetMs: 4450,
    durationMs: 700,
  },
];

const routeSteps = [
  'Enter through the main entrance and continue toward the central directory.',
  'Follow the primary corridor past the anchor stores for about 80 feet.',
  'Use the central escalators or elevator bank to move to the destination level.',
  'Turn toward the fashion wing and continue past the food court opening.',
  'Your destination will appear on the left side of the corridor.',
];

function App() {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY ?? '';
  const mapRef = useRef<HTMLDivElement | null>(null);
  const autocompleteHostRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<google.maps.Map | null>(null);
  const markerRef = useRef<google.maps.marker.AdvancedMarkerElement | null>(null);
  const [mapState, setMapState] = useState<'loading' | 'ready' | 'demo' | 'error'>(
    apiKey ? 'loading' : 'demo',
  );
  const [mapMessage, setMapMessage] = useState(
    apiKey ? 'Loading Google Maps...' : 'Add VITE_GOOGLE_MAPS_API_KEY to enable live Google Maps.',
  );
  const [selectedBuilding, setSelectedBuilding] = useState<SelectedBuilding | null>(null);
  const [confirmedBuilding, setConfirmedBuilding] = useState<SelectedBuilding | null>(null);
  const [manualSearch, setManualSearch] = useState('');
  const [runStartedAt, setRunStartedAt] = useState<number | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [accessibleRoute, setAccessibleRoute] = useState(true);

  useEffect(() => {
    if (!apiKey || !mapRef.current) {
      return;
    }

    let cancelled = false;
    let autocompleteElement: HTMLElement | null = null;

    async function initMap() {
      try {
        const maps = await loadGoogleMaps(apiKey);
        const [{ Map }, { AdvancedMarkerElement }, placesLibrary] = await Promise.all([
          maps.importLibrary('maps') as Promise<google.maps.MapsLibrary>,
          maps.importLibrary('marker') as Promise<google.maps.MarkerLibrary>,
          maps.importLibrary('places') as Promise<google.maps.PlacesLibrary>,
        ]);

        if (cancelled || !mapRef.current) {
          return;
        }

        const map = new Map(mapRef.current, {
          center: DEFAULT_CENTER,
          zoom: 16,
          disableDefaultUI: true,
          clickableIcons: true,
          gestureHandling: 'greedy',
          keyboardShortcuts: true,
          mapId: 'DEMO_MAP_ID',
          zoomControl: true,
        });

        mapInstanceRef.current = map;
        setMapState('ready');
        setMapMessage('Search for a building to start an InsideOut run.');

        const PlaceAutocompleteElement = (
          placesLibrary as google.maps.PlacesLibrary & {
            PlaceAutocompleteElement?: new (options?: unknown) => HTMLElement;
          }
        ).PlaceAutocompleteElement;

        if (PlaceAutocompleteElement && autocompleteHostRef.current) {
          autocompleteHostRef.current.innerHTML = '';
          autocompleteElement = new PlaceAutocompleteElement({
            includedPrimaryTypes: ['establishment'],
          });
          autocompleteElement.setAttribute('aria-label', 'Search for a building');
          autocompleteElement.setAttribute('placeholder', 'Search buildings, malls, hospitals...');
          autocompleteHostRef.current.appendChild(autocompleteElement);

          const handlePlaceSelect = async (event: Event) => {
            const prediction = (event as Event & { placePrediction?: { toPlace: () => google.maps.places.Place } })
              .placePrediction;
            if (!prediction) {
              return;
            }

            const place = prediction.toPlace();
            await place.fetchFields({
              fields: ['displayName', 'formattedAddress', 'location', 'id'],
            });

            if (!place.location) {
              setMapMessage('That result did not include a map location. Try another building.');
              return;
            }

            const building: SelectedBuilding = {
              name: place.displayName ?? 'Selected building',
              address: place.formattedAddress ?? 'Address unavailable',
              location: place.location.toJSON(),
              placeId: place.id,
            };

            setSelectedBuilding(building);
            setConfirmedBuilding(null);
            setRunStartedAt(null);
            setElapsedMs(0);
            map.panTo(building.location);
            map.setZoom(18);

            markerRef.current?.map && (markerRef.current.map = null);
            markerRef.current = new AdvancedMarkerElement({
              map,
              position: building.location,
              title: building.name,
            });
          };

          autocompleteElement.addEventListener('gmp-select', handlePlaceSelect);
          autocompleteElement.addEventListener('gmp-placeselect', handlePlaceSelect);
        }

        navigator.geolocation?.getCurrentPosition(
          ({ coords }) => {
            const userLocation = { lat: coords.latitude, lng: coords.longitude };
            map.panTo(userLocation);
            map.setZoom(16);
          },
          () => {
            setMapMessage('Using the demo mall area. Browser location permission was not granted.');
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
      autocompleteElement?.remove();
    };
  }, [apiKey]);

  useEffect(() => {
    if (runStartedAt === null) {
      return;
    }

    const timer = window.setInterval(() => {
      setElapsedMs(Date.now() - runStartedAt);
    }, 120);

    return () => window.clearInterval(timer);
  }, [runStartedAt]);

  const agentProgress = useMemo(() => {
    if (runStartedAt === null) {
      return 0;
    }

    const finalStep = agentSteps[agentSteps.length - 1];
    const totalMs = finalStep.offsetMs + finalStep.durationMs;
    return Math.min(100, Math.round((elapsedMs / totalMs) * 100));
  }, [elapsedMs, runStartedAt]);

  const completedAgents = agentSteps.filter(
    (step) => runStartedAt !== null && elapsedMs >= step.offsetMs + step.durationMs,
  ).length;

  const runComplete = runStartedAt !== null && completedAgents === agentSteps.length;

  function getAgentStatus(step: AgentStep): AgentStatus {
    if (runStartedAt === null || elapsedMs < step.offsetMs) {
      return 'queued';
    }

    if (elapsedMs < step.offsetMs + step.durationMs) {
      return 'running';
    }

    return 'complete';
  }

  function confirmBuilding(building = selectedBuilding ?? DEFAULT_BUILDING) {
    setSelectedBuilding(building);
    setConfirmedBuilding(building);
    setRunStartedAt(Date.now());
    setElapsedMs(0);
  }

  function handleDemoSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = manualSearch.trim();
    if (!query) {
      return;
    }

    setSelectedBuilding({
      ...DEFAULT_BUILDING,
      name: query,
      address: 'Demo building selected while Google Maps API key is not configured',
    });
  }

  return (
    <main className="app-shell">
      <section className="map-stage" aria-label="Outdoor map search">
        <div className="map-layer" ref={mapRef} />
        {mapState !== 'ready' && <DemoMapBackground />}

        <div className="map-scrim" />

        <div className="search-dock" aria-label="Building search">
          <div className="brand-chip">
            <span className="brand-mark">
              <Navigation size={18} strokeWidth={2.6} />
            </span>
            <span>InsideOut</span>
          </div>

          <div className="search-control">
            <Search size={22} aria-hidden="true" />
            {mapState === 'ready' ? (
              <div className="autocomplete-host" ref={autocompleteHostRef} />
            ) : (
              <form className="demo-search-form" onSubmit={handleDemoSearch}>
                <input
                  value={manualSearch}
                  onChange={(event) => setManualSearch(event.target.value)}
                  placeholder="Search buildings, malls, hospitals..."
                  aria-label="Search buildings"
                />
                <button type="submit">Search</button>
              </form>
            )}
          </div>

          <button
            className="locate-button"
            type="button"
            onClick={() => mapInstanceRef.current?.panTo(DEFAULT_CENTER)}
            aria-label="Recenter map"
            title="Recenter map"
          >
            <LocateFixed size={20} />
          </button>
        </div>

        <div className="status-strip" role="status">
          {mapState === 'loading' && <Loader2 className="spin" size={16} />}
          {mapState === 'ready' && <BadgeCheck size={16} />}
          {(mapState === 'demo' || mapState === 'error') && <CircleAlert size={16} />}
          <span>{mapMessage}</span>
        </div>

        <aside className="building-panel" aria-label="Selected building">
          <div className="panel-eyebrow">
            <MapPin size={15} />
            Building target
          </div>
          <h1>{selectedBuilding?.name ?? 'Search for a building'}</h1>
          <p>
            {selectedBuilding?.address ??
              'Pick the venue that Google Maps gets you to. InsideOut will handle navigation once you are inside.'}
          </p>

          <div className="route-options">
            <button
              className={accessibleRoute ? 'option-toggle active' : 'option-toggle'}
              type="button"
              onClick={() => setAccessibleRoute((value) => !value)}
              aria-pressed={accessibleRoute}
            >
              <Accessibility size={17} />
              Elevator route
            </button>
            <button className="option-toggle" type="button">
              <Building2 size={17} />
              Confirm venue
            </button>
          </div>

          <button
            className="confirm-button"
            type="button"
            onClick={() => confirmBuilding()}
            disabled={!selectedBuilding && mapState === 'ready'}
          >
            Confirm building
            <ChevronRight size={19} />
          </button>
        </aside>

        <aside className={confirmedBuilding ? 'agent-panel open' : 'agent-panel'} aria-label="Agent progress">
          <div className="agent-panel-header">
            <div>
              <span className="panel-eyebrow">
                <Radar size={15} />
                Managed agents
              </span>
              <h2>{confirmedBuilding ? confirmedBuilding.name : 'Awaiting confirmation'}</h2>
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
                Draft indoor route ready
              </div>
              <ol>
                {routeSteps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </div>
          )}
        </aside>
      </section>
    </main>
  );
}

function DemoMapBackground() {
  return (
    <div className="demo-map" aria-hidden="true">
      <div className="artery vertical main" />
      <div className="artery vertical secondary" />
      <div className="artery horizontal top" />
      <div className="artery horizontal mid" />
      <div className="artery horizontal bottom" />
      <div className="park one" />
      <div className="park two" />
      <div className="water" />
      <div className="demo-pin">
        <MapPin size={24} />
      </div>
    </div>
  );
}

export default App;

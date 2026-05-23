import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Layers, Minus, Plus, RotateCcw } from 'lucide-react';
import {
  AmbientLight,
  Box3,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  EdgesGeometry,
  ExtrudeGeometry,
  Group,
  Line,
  LineBasicMaterial,
  LineSegments,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  Scene,
  Shape,
  Sprite,
  SpriteMaterial,
  Texture,
  TubeGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
  SRGBColorSpace,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  compileBuildingScene,
  type BarrierPrimitive,
  type ConnectorPrimitive,
  type FloorPlatePrimitive,
  type GraphEdgePrimitive,
  type InsideOutScene,
  type LabelPrimitive,
  type RoutePrimitive,
  type SpacePrimitive,
  type WalkablePrimitive,
} from '../insideout-3d/scene';
import type { Vec2, Vec3 } from '../insideout-3d/geometry';
import type { RouteResult } from '../insideout-3d/routing';
import type { BuildingBundle } from '../insideout-3d/schema';

type IndoorModelPreviewProps = {
  bundle: BuildingBundle;
  route?: RouteResult;
  routeModeLabel: string;
  progress: number;
};

type SelectableInfo = {
  id: string;
  label: string;
  floorId?: string;
  kind: string;
  confidence: number;
};

type SceneBuildResult = {
  group: Group;
  bounds: Box3;
  selectables: Mesh[];
};

const ALL_FLOORS = 'all';
const FLOOR_VERTICAL_SCALE = 1.7;
const BACKGROUND_COLOR = '#fbfbf8';
const FLOOR_ZONE_COLORS = ['#2d8cff', '#ffd247', '#ed43bd', '#52dd62', '#27c9c4', '#a974ff'];
const SPACE_TYPE_COLORS: Partial<Record<SpacePrimitive['type'], string>> = {
  corridor: '#ffa85d',
  lobby: '#ff9f38',
  entrance_zone: '#ffbf67',
  open_area: '#b7f45b',
  elevator: '#346dff',
  stairs: '#425063',
  escalator: '#8b6cff',
  restroom: '#48c4dc',
  service: '#a7b0bd',
  restricted: '#e85252',
};

export function IndoorModelPreview({ bundle, route, routeModeLabel, progress }: IndoorModelPreviewProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<WebGLRenderer | null>(null);
  const sceneRef = useRef<Scene | null>(null);
  const cameraRef = useRef<PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const modelRef = useRef<Group | null>(null);
  const modelBoundsRef = useRef<Box3 | null>(null);
  const selectablesRef = useRef<Mesh[]>([]);
  const raycasterRef = useRef(new Raycaster());
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const [selectedFloorId, setSelectedFloorId] = useState<string>(ALL_FLOORS);
  const [selectedObject, setSelectedObject] = useState<SelectableInfo | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  const safeRoute = route && !route.blocked ? route : undefined;
  const scene = useMemo(() => compileBuildingScene(bundle, { route: safeRoute, instancingThreshold: 18 }), [bundle, safeRoute]);
  const floors = useMemo(() => [...scene.floors].sort((a, b) => a.elevationM - b.elevationM), [scene.floors]);
  const lowConfidenceCount = scene.stats.lowConfidencePrimitiveCount + scene.uncertainties.length;

  useEffect(() => {
    if (selectedFloorId === ALL_FLOORS || floors.some((floor) => floor.floorId === selectedFloorId)) {
      return;
    }

    setSelectedFloorId(ALL_FLOORS);
  }, [floors, selectedFloorId]);

  useEffect(() => {
    if (!selectedObject || selectedFloorId === ALL_FLOORS || selectedObject.floorId === selectedFloorId) {
      return;
    }

    setSelectedObject(null);
  }, [selectedFloorId, selectedObject]);

  const fitCamera = useCallback(() => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    const bounds = modelBoundsRef.current;
    if (!camera || !controls || !bounds || bounds.isEmpty()) return;

    fitCameraToBounds(camera, controls, bounds);
    rendererRef.current?.render(sceneRef.current!, camera);
  }, []);

  const zoomCamera = useCallback((factor: number) => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls) return;

    const offset = camera.position.clone().sub(controls.target).multiplyScalar(factor);
    camera.position.copy(controls.target.clone().add(offset));
    controls.update();
  }, []);

  const pickObject = useCallback((clientX: number, clientY: number) => {
    const mount = mountRef.current;
    const camera = cameraRef.current;
    if (!mount || !camera) return;

    const rect = mount.getBoundingClientRect();
    const pointer = new Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    const raycaster = raycasterRef.current;
    raycaster.setFromCamera(pointer, camera);

    const hit = raycaster.intersectObjects(selectablesRef.current, false)[0];
    if (!hit) {
      setSelectedObject(null);
      return;
    }

    setSelectedObject(hit.object.userData.selectable as SelectableInfo);
  }, []);

  useEffect(() => {
    if (webglUnavailable) return;

    const mount = mountRef.current;
    if (!mount) return;

    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      setWebglUnavailable(true);
      mount.replaceChildren();
      return;
    }

    renderer.outputColorSpace = SRGBColorSpace;
    renderer.setClearColor(new Color(BACKGROUND_COLOR), 0);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.domElement.setAttribute('aria-label', 'Interactive WebGL indoor building model');
    renderer.domElement.setAttribute('role', 'img');
    renderer.domElement.tabIndex = 0;
    mount.replaceChildren(renderer.domElement);

    const webglScene = new Scene();
    webglScene.background = new Color(BACKGROUND_COLOR);

    const camera = new PerspectiveCamera(48, 1, 0.1, 1200);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = true;
    controls.screenSpacePanning = true;
    controls.zoomToCursor = true;
    controls.maxPolarAngle = Math.PI * 0.48;

    const ambient = new AmbientLight(0xffffff, 2.3);
    const key = new DirectionalLight(0xffffff, 3.8);
    key.position.set(76, 135, 82);
    const fill = new DirectionalLight(0xd9ecff, 1.35);
    fill.position.set(-90, 58, -92);
    webglScene.add(ambient, key, fill, createGroundPlane());

    rendererRef.current = renderer;
    sceneRef.current = webglScene;
    cameraRef.current = camera;
    controlsRef.current = controls;

    const resizeObserver = new ResizeObserver(([entry]) => {
      const width = Math.max(1, entry.contentRect.width);
      const height = Math.max(1, entry.contentRect.height);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.render(webglScene, camera);
    });
    resizeObserver.observe(mount);

    let rafId = 0;
    const animate = () => {
      controls.update();
      renderer.render(webglScene, camera);
      rafId = window.requestAnimationFrame(animate);
    };
    animate();

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      controls.dispose();
      disposeObject(webglScene);
      renderer.dispose();
      mount.replaceChildren();
      rendererRef.current = null;
      sceneRef.current = null;
      cameraRef.current = null;
      controlsRef.current = null;
      modelRef.current = null;
      modelBoundsRef.current = null;
      selectablesRef.current = [];
    };
  }, [webglUnavailable]);

  useEffect(() => {
    if (webglUnavailable) return;

    const webglScene = sceneRef.current;
    if (!webglScene) return;

    if (modelRef.current) {
      webglScene.remove(modelRef.current);
      disposeObject(modelRef.current);
    }

    const result = buildThreeScene(scene, selectedFloorId, selectedObject?.id);
    modelRef.current = result.group;
    modelBoundsRef.current = result.bounds;
    selectablesRef.current = result.selectables;
    webglScene.add(result.group);
    fitCamera();
  }, [fitCamera, scene, selectedFloorId, selectedObject?.id, webglUnavailable]);

  return (
    <section className="model-panel" aria-label="Indoor 3D model preview">
      <div className="model-panel-header">
        <div>
          <span className="model-eyebrow">Live 3D bundle</span>
          <h2>{bundle.buildingIdentity.name}</h2>
        </div>
        <div className="model-controls" aria-label="3D model controls">
          <button type="button" onClick={() => zoomCamera(1.18)} title="Zoom out" aria-label="Zoom out">
            <Minus size={16} />
          </button>
          <button type="button" onClick={fitCamera} title="Reset view" aria-label="Reset view">
            <RotateCcw size={16} />
          </button>
          <button type="button" onClick={() => zoomCamera(0.84)} title="Zoom in" aria-label="Zoom in">
            <Plus size={16} />
          </button>
        </div>
      </div>

      <div className="floor-selector" role="tablist" aria-label="Displayed floors">
        <button
          className={selectedFloorId === ALL_FLOORS ? 'active' : ''}
          type="button"
          onClick={() => setSelectedFloorId(ALL_FLOORS)}
          aria-pressed={selectedFloorId === ALL_FLOORS}
          title="Show all floors"
        >
          <Layers size={15} />
          All
        </button>
        {floors.map((floor) => (
          <button
            className={selectedFloorId === floor.floorId ? 'active' : ''}
            type="button"
            key={floor.floorId}
            onClick={() => setSelectedFloorId(floor.floorId)}
            aria-pressed={selectedFloorId === floor.floorId}
            title={`Show floor ${floor.levelRef}`}
          >
            {floor.levelRef}
          </button>
        ))}
      </div>

      {webglUnavailable ? (
        <CanvasModelFallback scene={scene} progress={progress} />
      ) : (
        <div
          className="model-canvas-shell webgl"
          ref={mountRef}
          onPointerDown={(event) => {
            pointerStartRef.current = { x: event.clientX, y: event.clientY };
          }}
          onPointerUp={(event) => {
            const start = pointerStartRef.current;
            pointerStartRef.current = null;
            if (!start) return;

            const distance = Math.hypot(event.clientX - start.x, event.clientY - start.y);
            if (distance <= 4) pickObject(event.clientX, event.clientY);
          }}
        />
      )}

      {selectedObject && (
        <div className="model-selection" aria-live="polite">
          <strong>{selectedObject.label}</strong>
          <span>{selectedObject.floorId ?? 'multi-floor'}</span>
          <span>{Math.round(selectedObject.confidence * 100)}% confidence</span>
        </div>
      )}

      <div className="model-stats" aria-label="3D model statistics">
        <span>{scene.stats.floorCount} floors</span>
        <span>{scene.stats.spaceCount} spaces</span>
        <span>{scene.stats.estimatedStaticDrawCalls} draw-call target</span>
        <span>{lowConfidenceCount} uncertainty flags</span>
        <span>{safeRoute ? routeModeLabel : `${progress}% compiled`}</span>
      </div>
    </section>
  );
}

function CanvasModelFallback({ scene, progress }: { scene: InsideOutScene; progress: number }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const shellRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    if (!shellRef.current) return;

    const observer = new ResizeObserver(([entry]) => {
      setSize({
        width: Math.max(1, entry.contentRect.width),
        height: Math.max(1, entry.contentRect.height),
      });
    });
    observer.observe(shellRef.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || size.width <= 1 || size.height <= 1) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(size.width * dpr);
    canvas.height = Math.round(size.height * dpr);
    canvas.style.width = `${size.width}px`;
    canvas.style.height = `${size.height}px`;

    const context = canvas.getContext('2d');
    if (!context) return;

    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawFallbackScene(context, scene, size.width, size.height, progress);
  }, [progress, scene, size]);

  return (
    <div className="model-canvas-shell webgl" ref={shellRef}>
      <canvas ref={canvasRef} aria-label="2D indoor building model fallback" role="img" />
    </div>
  );
}

function drawFallbackScene(
  context: CanvasRenderingContext2D,
  scene: InsideOutScene,
  width: number,
  height: number,
  progress: number,
) {
  context.clearRect(0, 0, width, height);
  const gradient = context.createLinearGradient(0, 0, width, height);
  gradient.addColorStop(0, '#f4f7ef');
  gradient.addColorStop(1, '#e5ede3');
  context.fillStyle = gradient;
  context.fillRect(0, 0, width, height);

  const projection = createFallbackProjection(scene, width, height);
  const floors = [...scene.floors].sort((a, b) => a.elevationM - b.elevationM);

  floors.forEach((floor, index) => {
    const lift = index * 16;
    drawFallbackPolygon(context, floor.polygon, projection, `rgba(255, 255, 255, ${0.28 + index * 0.08})`, '#9cab9f', lift);
  });

  for (const area of scene.walkableAreas) {
    drawFallbackPolygon(context, area.polygon, projection, 'rgba(53, 128, 82, 0.18)', 'rgba(53, 128, 82, 0.26)', 0);
  }

  for (const space of scene.spaces) {
    const fill = space.confidence < 0.7 ? 'rgba(199, 120, 26, 0.24)' : 'rgba(70, 122, 200, 0.22)';
    drawFallbackPolygon(context, space.polygon, projection, fill, 'rgba(24, 36, 28, 0.22)', 0);
  }

  for (const route of scene.routes) {
    const points = route.points.map((point) => projection([point[0], point[2]]));
    if (points.length < 2) continue;
    context.beginPath();
    context.moveTo(points[0][0], points[0][1]);
    for (const point of points.slice(1)) context.lineTo(point[0], point[1]);
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.strokeStyle = '#ff5c35';
    context.lineWidth = 7;
    context.stroke();
    context.strokeStyle = '#fff6df';
    context.lineWidth = 2;
    context.stroke();
  }

  context.fillStyle = 'rgba(23, 34, 27, 0.72)';
  context.font = '800 12px Avenir Next, system-ui, sans-serif';
  context.fillText(`${progress}% compiled`, 16, height - 18);
}

function createFallbackProjection(scene: InsideOutScene, width: number, height: number) {
  const points: Vec2[] = [];
  for (const floor of scene.floors) points.push(...floor.polygon);
  for (const space of scene.spaces) points.push(...space.polygon);
  for (const area of scene.walkableAreas) points.push(...area.polygon);
  for (const route of scene.routes) points.push(...route.points.map((point): Vec2 => [point[0], point[2]]));

  const xs = points.map((point) => point[0]);
  const ys = points.map((point) => point[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const padding = 32;
  const scale = Math.min(
    (width - padding * 2) / Math.max(1, maxX - minX),
    (height - padding * 2) / Math.max(1, maxY - minY),
  );

  return (point: Vec2): Vec2 => [
    padding + (point[0] - minX) * scale,
    height - padding - (point[1] - minY) * scale,
  ];
}

function drawFallbackPolygon(
  context: CanvasRenderingContext2D,
  polygon: Vec2[],
  project: (point: Vec2) => Vec2,
  fillStyle: string,
  strokeStyle: string,
  lift: number,
) {
  if (polygon.length < 3) return;
  const first = project(polygon[0]);
  context.beginPath();
  context.moveTo(first[0], first[1] - lift);
  for (const point of polygon.slice(1)) {
    const projected = project(point);
    context.lineTo(projected[0], projected[1] - lift);
  }
  context.closePath();
  context.fillStyle = fillStyle;
  context.fill();
  context.strokeStyle = strokeStyle;
  context.lineWidth = 1;
  context.stroke();
}

function buildThreeScene(scene: InsideOutScene, selectedFloorId: string, selectedObjectId?: string): SceneBuildResult {
  const group = new Group();
  group.name = 'insideout-building-model';
  const selectables: Mesh[] = [];
  const visibleFloorIds = new Set(
    selectedFloorId === ALL_FLOORS ? scene.floors.map((floor) => floor.floorId) : [selectedFloorId],
  );
  const isolateFloor = selectedFloorId !== ALL_FLOORS;

  for (const floor of scene.floors) {
    if (!visibleFloorIds.has(floor.floorId)) continue;
    const mesh = createFloorMesh(scene, floor, isolateFloor);
    group.add(mesh);
    group.add(createPolygonEdges(mesh, isolateFloor ? '#7b8581' : '#b9c0bd', isolateFloor ? 0.72 : 0.42));
  }

  for (const area of scene.walkableAreas) {
    if (!visibleFloorIds.has(area.floorId)) continue;
    const mesh = createWalkableMesh(scene, area, isolateFloor);
    group.add(mesh);
  }

  for (const space of scene.spaces) {
    if (!visibleFloorIds.has(space.floorId)) continue;
    const mesh = createSpaceMesh(scene, space, isolateFloor, selectedObjectId === space.id);
    mesh.userData.selectable = selectableForSpace(space);
    selectables.push(mesh);
    group.add(mesh);
    group.add(createPolygonEdges(mesh, selectedObjectId === space.id ? '#0e4fb2' : '#17221b', selectedObjectId === space.id ? 0.9 : 0.18));
  }

  for (const barrier of scene.barriers) {
    if (!visibleFloorIds.has(barrier.floorId)) continue;
    group.add(...createBarrierMeshes(scene, barrier));
  }

  for (const edge of scene.graphEdges) {
    const floorId = floorIdForPoint(scene, edge.from);
    if (!floorId || !visibleFloorIds.has(floorId)) continue;
    const line = createGraphEdge(scene, edge);
    group.add(line);
  }

  for (const connector of scene.connectors) {
    const connectorMeshes = createConnectorMeshes(scene, connector, visibleFloorIds, isolateFloor, selectedObjectId === connector.id);
    for (const mesh of connectorMeshes) {
      mesh.userData.selectable = selectableForConnector(connector);
      selectables.push(mesh);
      group.add(mesh);
    }
  }

  for (const route of scene.routes) {
    group.add(...createRouteMeshes(scene, route, visibleFloorIds, isolateFloor));
  }

  for (const label of labelsForFloorMode(scene.labels, selectedFloorId)) {
    if (!visibleFloorIds.has(label.floorId)) continue;
    group.add(createLabelSprite(label));
  }

  for (const space of markerSpacesForFloorMode(scene.spaces, selectedFloorId)) {
    if (!visibleFloorIds.has(space.floorId)) continue;
    group.add(createPoiMarker(scene, space));
  }

  const bounds = new Box3().setFromObject(group);
  return { group, bounds, selectables };
}

function createFloorMesh(scene: InsideOutScene, floor: FloorPlatePrimitive, isolated: boolean) {
  const geometry = createPrismGeometry(floor.polygon, Math.max(0.08, floor.thicknessM * FLOOR_VERTICAL_SCALE));
  const topMaterial = new MeshStandardMaterial({
    color: isolated ? '#ffffff' : '#fafbf9',
    roughness: 0.82,
    metalness: 0.04,
    transparent: true,
    opacity: isolated ? 0.96 : 0.72,
    side: DoubleSide,
  });
  const sideMaterial = new MeshStandardMaterial({
    color: '#d8dedb',
    roughness: 0.82,
    metalness: 0.02,
    transparent: true,
    opacity: isolated ? 0.95 : 0.68,
    side: DoubleSide,
  });
  const mesh = new Mesh(geometry, [topMaterial, sideMaterial]);
  mesh.position.y = displayY(floor.elevationM - floor.thicknessM);
  mesh.name = floor.id;
  return mesh;
}

function createWalkableMesh(scene: InsideOutScene, area: WalkablePrimitive, isolated: boolean) {
  const geometry = createPrismGeometry(area.polygon, isolated ? 0.18 : 0.12);
  const material = new MeshStandardMaterial({
    color: '#ffb068',
    roughness: 0.74,
    transparent: true,
    opacity: area.confidence < 0.7 ? 0.42 : isolated ? 0.72 : 0.5,
    side: DoubleSide,
  });
  const mesh = new Mesh(geometry, material);
  mesh.position.y = displayY(area.elevationM) + 0.04;
  mesh.name = area.id;
  return mesh;
}

function createSpaceMesh(scene: InsideOutScene, space: SpacePrimitive, isolated: boolean, selected: boolean) {
  const height = displaySpaceHeight(space, isolated);
  const geometry = createPrismGeometry(space.polygon, height);
  const color = selected ? '#1d6dff' : colorForSpace(scene, space);
  const topMaterial = new MeshStandardMaterial({
    color,
    roughness: 0.54,
    metalness: 0.02,
    transparent: true,
    opacity: selected ? 0.98 : space.confidence < 0.7 ? 0.7 : 0.94,
    emissive: selected ? new Color('#123a7a') : new Color('#000000'),
    emissiveIntensity: selected ? 0.18 : 0,
    side: DoubleSide,
  });
  const sideMaterial = new MeshStandardMaterial({
    color: darkenHex(color, 0.72),
    roughness: 0.66,
    metalness: 0.02,
    transparent: true,
    opacity: selected ? 1 : space.confidence < 0.7 ? 0.78 : 0.96,
    side: DoubleSide,
  });
  const mesh = new Mesh(geometry, [topMaterial, sideMaterial]);
  mesh.position.y = displayY(space.elevationM) + 0.1;
  mesh.name = space.id;
  return mesh;
}

function createBarrierMeshes(scene: InsideOutScene, barrier: BarrierPrimitive) {
  const meshes: Mesh[] = [];
  const material = new MeshStandardMaterial({
    color: materialColor(scene, barrier.materialKey),
    roughness: 0.86,
    transparent: true,
    opacity: barrier.confidence < 0.7 ? 0.48 : 0.72,
  });

  for (let index = 0; index < barrier.points.length - 1; index += 1) {
    const start = pointToThree(barrier.points[index]);
    const end = pointToThree(barrier.points[index + 1]);
    const delta = end.clone().sub(start);
    const length = Math.max(0.1, Math.hypot(delta.x, delta.z));
    const geometry = new PlaneGeometry(length, 2.4 * FLOOR_VERTICAL_SCALE);
    const mesh = new Mesh(geometry, material.clone());
    mesh.position.set((start.x + end.x) / 2, displayY(barrier.points[index][1] - 1.1) + 1.2 * FLOOR_VERTICAL_SCALE, (start.z + end.z) / 2);
    mesh.rotation.y = Math.atan2(delta.x, delta.z);
    mesh.name = barrier.id;
    meshes.push(mesh);
  }

  return meshes;
}

function createGraphEdge(scene: InsideOutScene, edge: GraphEdgePrimitive) {
  const points = [pointToThree(edge.from), pointToThree(edge.to)];
  const geometry = new BufferGeometry().setFromPoints(points);
  const material = new LineBasicMaterial({
    color: materialColor(scene, edge.materialKey),
    transparent: true,
    opacity: edge.confidence < 0.7 ? 0.12 : 0.2,
  });
  const line = new Line(geometry, material);
  line.name = edge.id;
  return line;
}

function createConnectorMeshes(
  scene: InsideOutScene,
  connector: ConnectorPrimitive,
  visibleFloorIds: Set<string>,
  isolated: boolean,
  selected: boolean,
) {
  const meshes: Mesh[] = [];
  const color = selected ? '#2c7cff' : materialColor(scene, connector.materialKey);
  const material = new MeshStandardMaterial({
    color,
    roughness: 0.46,
    metalness: 0.08,
    transparent: true,
    opacity: selected ? 0.95 : connector.confidence < 0.7 ? 0.58 : 0.86,
    emissive: selected ? new Color('#123a7a') : new Color('#000000'),
    emissiveIntensity: selected ? 0.22 : 0,
  });

  const visibleAnchors = connector.anchors.filter((anchor) => visibleFloorIds.has(anchor.floorId));
  for (const anchor of visibleAnchors) {
    const geometry =
      connector.kind === 'elevator'
        ? new CylinderGeometry(1.45, 1.45, 0.78, 24)
        : new CylinderGeometry(1.16, 1.16, 0.56, 4);
    const mesh = new Mesh(geometry, material.clone());
    const point = pointToThree(anchor.point);
    mesh.position.set(point.x, point.y + 0.4, point.z);
    mesh.name = `${connector.id}:${anchor.floorId}`;
    meshes.push(mesh);
  }

  if (!isolated && connector.anchors.length > 1) {
    for (let index = 0; index < connector.anchors.length - 1; index += 1) {
      const start = pointToThree(connector.anchors[index].point).add(new Vector3(0, 0.4, 0));
      const end = pointToThree(connector.anchors[index + 1].point).add(new Vector3(0, 0.4, 0));
      meshes.push(createCylinderBetween(start, end, connector.kind === 'elevator' ? 0.5 : 0.34, material.clone(), connector.id));
    }
  }

  return meshes;
}

function createRouteMeshes(
  scene: InsideOutScene,
  route: RoutePrimitive,
  visibleFloorIds: Set<string>,
  isolated: boolean,
) {
  const segments = routePointSegments(scene, route.points, visibleFloorIds, isolated);
  const meshes: Mesh[] = [];
  const routeMaterial = new MeshStandardMaterial({
    color: '#e2562f',
    roughness: 0.32,
    metalness: 0.05,
    emissive: new Color('#8d1e04'),
    emissiveIntensity: 0.18,
  });

  for (const segment of segments) {
    if (segment.length < 2) continue;
    const curve = new CatmullRomCurve3(segment);
    const geometry = new TubeGeometry(curve, Math.max(8, segment.length * 8), 0.54, 12, false);
    const mesh = new Mesh(geometry, routeMaterial.clone());
    mesh.name = route.id;
    meshes.push(mesh);

    const beadMaterial = new MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.42,
      metalness: 0.02,
      emissive: new Color('#e2562f'),
      emissiveIntensity: 0.14,
    });
    segment.forEach((position, index) => {
      if (index === 0 || index === segment.length - 1) return;
      const bead = new Mesh(new CylinderGeometry(0.78, 0.78, 0.26, 18), beadMaterial.clone());
      bead.position.copy(position).add(new Vector3(0, 0.08, 0));
      bead.name = `${route.id}:waypoint`;
      meshes.push(bead);
    });
  }

  const endpointMaterial = new MeshStandardMaterial({ color: '#fff7cf', roughness: 0.4, emissive: new Color('#ff5c35'), emissiveIntensity: 0.25 });
  for (const point of [route.points[0], route.points[route.points.length - 1]]) {
    const floorId = floorIdForPoint(scene, point);
    if (!floorId || !visibleFloorIds.has(floorId)) continue;
    const marker = new Mesh(new CylinderGeometry(1.25, 1.25, 0.36, 24), endpointMaterial.clone());
    const position = pointToThree(point);
    marker.position.set(position.x, position.y + 0.44, position.z);
    meshes.push(marker);
  }

  return meshes;
}

function routePointSegments(scene: InsideOutScene, points: Vec3[], visibleFloorIds: Set<string>, isolated: boolean) {
  if (!isolated) {
    return [points.map((point) => pointToThree(point).add(new Vector3(0, 0.34, 0)))];
  }

  const segments: Vector3[][] = [];
  let current: Vector3[] = [];
  for (const point of points) {
    const floorId = floorIdForPoint(scene, point);
    if (floorId && visibleFloorIds.has(floorId)) {
      current.push(pointToThree(point).add(new Vector3(0, 0.34, 0)));
      continue;
    }

    if (current.length > 1) segments.push(current);
    current = [];
  }

  if (current.length > 1) segments.push(current);
  return segments;
}

function createLabelSprite(label: LabelPrimitive) {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d')!;
  const text = label.text.length > 24 ? `${label.text.slice(0, 21)}...` : label.text;
  const fontSize = 30;
  context.font = `800 ${fontSize}px Avenir Next, system-ui, sans-serif`;
  const textWidth = Math.min(420, Math.ceil(context.measureText(text).width));
  canvas.width = textWidth + 44;
  canvas.height = 58;
  context.font = `800 ${fontSize}px Avenir Next, system-ui, sans-serif`;
  context.textBaseline = 'middle';
  context.shadowColor = 'rgba(20, 24, 30, 0.16)';
  context.shadowBlur = 10;
  context.shadowOffsetY = 4;
  context.fillStyle = label.confidence < 0.7 ? 'rgba(255, 250, 232, 0.94)' : 'rgba(255, 255, 250, 0.96)';
  roundRect(context, 2, 4, canvas.width - 4, canvas.height - 8, 24);
  context.fill();
  context.shadowColor = 'transparent';
  context.shadowBlur = 0;
  context.shadowOffsetY = 0;
  context.strokeStyle = label.confidence < 0.7 ? 'rgba(199, 120, 26, 0.72)' : 'rgba(26, 34, 28, 0.2)';
  context.lineWidth = 3;
  context.stroke();
  context.fillStyle = '#17221b';
  context.textAlign = 'center';
  context.fillText(text, canvas.width / 2, canvas.height / 2 + 1, canvas.width - 32);

  const texture = new Texture(canvas);
  texture.needsUpdate = true;
  texture.colorSpace = SRGBColorSpace;
  const material = new SpriteMaterial({ map: texture, transparent: true, depthWrite: false });
  const sprite = new Sprite(material);
  const point = pointToThree(label.position);
  sprite.position.set(point.x, point.y + 1.7, point.z);
  sprite.scale.set(canvas.width / 13.5, canvas.height / 13.5, 1);
  sprite.name = label.id;
  return sprite;
}

function createPoiMarker(scene: InsideOutScene, space: SpacePrimitive) {
  const canvas = document.createElement('canvas');
  canvas.width = 88;
  canvas.height = 108;
  const context = canvas.getContext('2d')!;
  const color = colorForSpace(scene, space);
  const dark = darkenHex(color, 0.62);

  context.shadowColor = 'rgba(18, 25, 34, 0.25)';
  context.shadowBlur = 12;
  context.shadowOffsetY = 5;
  context.fillStyle = color;
  context.beginPath();
  context.arc(44, 38, 24, 0, Math.PI * 2);
  context.moveTo(44, 88);
  context.lineTo(30, 57);
  context.lineTo(58, 57);
  context.closePath();
  context.fill();
  context.shadowColor = 'transparent';
  context.strokeStyle = '#ffffff';
  context.lineWidth = 5;
  context.stroke();

  context.fillStyle = '#ffffff';
  context.font = '900 24px Avenir Next, system-ui, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(markerGlyph(space), 44, 38);
  context.strokeStyle = dark;
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(44, 62);
  context.lineTo(44, 98);
  context.stroke();

  const texture = new Texture(canvas);
  texture.needsUpdate = true;
  texture.colorSpace = SRGBColorSpace;
  const sprite = new Sprite(new SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
  const point = pointToThree([space.centroid[0], space.elevationM + space.heightM, space.centroid[1]]);
  sprite.position.set(point.x, point.y + 2.4, point.z);
  sprite.scale.set(4.2, 5.2, 1);
  sprite.name = `marker:${space.id}`;
  return sprite;
}

function labelsForFloorMode(labels: LabelPrimitive[], selectedFloorId: string) {
  if (selectedFloorId !== ALL_FLOORS) {
    return prioritizeLabels(labels.filter((label) => label.floorId === selectedFloorId), 10);
  }

  return prioritizeLabels(labels, 12);
}

function prioritizeLabels(labels: LabelPrimitive[], limit: number) {
  const dedupedByText = new Map<string, LabelPrimitive>();
  for (const label of labels) {
    const key = label.text.toLowerCase();
    const current = dedupedByText.get(key);
    if (!current || labelPriority(label) > labelPriority(current)) {
      dedupedByText.set(key, label);
    }
  }

  return [...dedupedByText.values()]
    .filter((label) => !/corridor|hall/i.test(label.text) || label.confidence >= 0.86 || labelPriority(label) >= 0.82)
    .filter((label) => label.confidence >= 0.68 || labelPriority(label) >= 0.78)
    .sort((a, b) => labelPriority(b) - labelPriority(a))
    .slice(0, limit);
}

function labelPriority(label: LabelPrimitive) {
  const anchorBoost = /entrance|food court|elevator|escalator|stairs|north|south|east|west/i.test(label.text) ? 0.16 : 0;
  const lengthPenalty = Math.min(label.text.length, 36) * 0.004;
  return label.confidence + anchorBoost - lengthPenalty;
}

function createPrismGeometry(polygon: Vec2[], height: number) {
  const shape = new Shape();
  polygon.forEach((point, index) => {
    const x = point[0];
    const y = -point[1];
    if (index === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  });
  shape.closePath();
  const geometry = new ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: false,
  });
  geometry.rotateX(-Math.PI / 2);
  return geometry;
}

function createPolygonEdges(mesh: Mesh, color: string, opacity: number) {
  const geometry = new EdgesGeometry(mesh.geometry);
  const material = new LineBasicMaterial({ color, transparent: true, opacity });
  const edges = new LineSegments(geometry, material);
  edges.position.copy(mesh.position);
  edges.rotation.copy(mesh.rotation);
  edges.scale.copy(mesh.scale);
  return edges;
}

function createCylinderBetween(start: Vector3, end: Vector3, radius: number, material: MeshStandardMaterial, name: string) {
  const direction = end.clone().sub(start);
  const length = Math.max(0.1, direction.length());
  const geometry = new CylinderGeometry(radius, radius, length, 16);
  const mesh = new Mesh(geometry, material);
  mesh.position.copy(start.clone().add(end).multiplyScalar(0.5));
  mesh.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), direction.normalize());
  mesh.name = name;
  return mesh;
}

function createGroundPlane() {
  const geometry = new PlaneGeometry(420, 260);
  const material = new MeshBasicMaterial({ color: '#f0f1ef', transparent: true, opacity: 0.86, side: DoubleSide });
  const plane = new Mesh(geometry, material);
  plane.rotation.x = -Math.PI / 2;
  plane.position.y = -0.45;
  plane.name = 'model-ground-plane';
  return plane;
}

function pointToThree(point: Vec3) {
  return new Vector3(point[0], displayY(point[1]), point[2]);
}

function displayY(value: number) {
  return value * FLOOR_VERTICAL_SCALE;
}

function displaySpaceHeight(space: SpacePrimitive, isolated: boolean) {
  if (space.type === 'corridor' || space.type === 'lobby' || space.type === 'entrance_zone' || space.type === 'open_area') {
    return isolated ? 0.46 : 0.34;
  }

  if (space.type === 'elevator' || space.type === 'stairs' || space.type === 'escalator') {
    return Math.max(1.45, space.heightM * FLOOR_VERTICAL_SCALE * 0.34);
  }

  return Math.max(1.32, Math.min(3.1, space.heightM * FLOOR_VERTICAL_SCALE * 0.46));
}

function colorForSpace(scene: InsideOutScene, space: SpacePrimitive) {
  const semanticColor = SPACE_TYPE_COLORS[space.type];
  if (semanticColor) return semanticColor;

  const floorIndex = [...scene.floors]
    .sort((a, b) => a.elevationM - b.elevationM)
    .findIndex((floor) => floor.floorId === space.floorId);
  return FLOOR_ZONE_COLORS[Math.max(0, floorIndex) % FLOOR_ZONE_COLORS.length];
}

function markerSpacesForFloorMode(spaces: SpacePrimitive[], selectedFloorId: string) {
  const visible = selectedFloorId === ALL_FLOORS ? spaces : spaces.filter((space) => space.floorId === selectedFloorId);
  return visible
    .filter((space) => Boolean(space.label || space.ref))
    .filter((space) => !['corridor', 'lobby', 'open_area'].includes(space.type))
    .sort((a, b) => markerPriority(b) - markerPriority(a))
    .slice(0, selectedFloorId === ALL_FLOORS ? 16 : 24);
}

function markerPriority(space: SpacePrimitive) {
  const typeBoost = space.type === 'entrance_zone' || space.type === 'elevator' || space.type === 'store' ? 0.2 : 0;
  return space.confidence + typeBoost;
}

function markerGlyph(space: SpacePrimitive) {
  switch (space.type) {
    case 'elevator':
      return 'E';
    case 'stairs':
      return 'S';
    case 'escalator':
      return 'UP';
    case 'entrance_zone':
      return 'IN';
    case 'restroom':
      return 'WC';
    case 'service':
      return 'i';
    default:
      return space.label?.slice(0, 1).toUpperCase() ?? space.ref?.slice(0, 1).toUpperCase() ?? '*';
  }
}

function darkenHex(color: string, factor: number) {
  const hex = color.replace('#', '');
  if (hex.length !== 6) return color;

  const red = Math.round(Number.parseInt(hex.slice(0, 2), 16) * factor);
  const green = Math.round(Number.parseInt(hex.slice(2, 4), 16) * factor);
  const blue = Math.round(Number.parseInt(hex.slice(4, 6), 16) * factor);
  return `#${toHex(red)}${toHex(green)}${toHex(blue)}`;
}

function toHex(value: number) {
  return Math.min(255, Math.max(0, value)).toString(16).padStart(2, '0');
}

function floorIdForPoint(scene: InsideOutScene, point: Vec3) {
  let closest: FloorPlatePrimitive | null = null;
  let closestDistance = Infinity;
  for (const floor of scene.floors) {
    const distance = Math.abs(point[1] - floor.elevationM);
    if (distance < closestDistance) {
      closest = floor;
      closestDistance = distance;
    }
  }
  return closestDistance <= 3.5 ? closest?.floorId : undefined;
}

function selectableForSpace(space: SpacePrimitive): SelectableInfo {
  return {
    id: space.id,
    label: space.label ?? space.ref ?? space.sourceObjectId,
    floorId: space.floorId,
    kind: space.type.replace('_', ' '),
    confidence: space.confidence,
  };
}

function selectableForConnector(connector: ConnectorPrimitive): SelectableInfo {
  return {
    id: connector.id,
    label: connector.label ?? connector.kind,
    kind: connector.kind,
    confidence: connector.confidence,
  };
}

function materialColor(scene: InsideOutScene, key: string) {
  return scene.materials.find((material) => material.key === key)?.color ?? '#8bb9d9';
}

function fitCameraToBounds(camera: PerspectiveCamera, controls: OrbitControls, bounds: Box3) {
  const center = new Vector3();
  const size = new Vector3();
  bounds.getCenter(center);
  bounds.getSize(size);
  const maxDim = Math.max(size.x, size.y * 1.4, size.z, 1);
  const distance = (maxDim / (2 * Math.tan((camera.fov * Math.PI) / 360))) * 0.82;

  camera.near = Math.max(0.1, distance / 90);
  camera.far = Math.max(500, distance * 6);
  camera.position.set(center.x + distance * 0.76, center.y + distance * 0.62, center.z + distance * 0.84);
  camera.updateProjectionMatrix();

  controls.target.copy(center);
  controls.minDistance = Math.max(8, maxDim * 0.12);
  controls.maxDistance = Math.max(180, maxDim * 3.4);
  controls.update();
}

function roundRect(context: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
  context.beginPath();
  context.moveTo(x + radius, y);
  context.lineTo(x + width - radius, y);
  context.quadraticCurveTo(x + width, y, x + width, y + radius);
  context.lineTo(x + width, y + height - radius);
  context.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  context.lineTo(x + radius, y + height);
  context.quadraticCurveTo(x, y + height, x, y + height - radius);
  context.lineTo(x, y + radius);
  context.quadraticCurveTo(x, y, x + radius, y);
  context.closePath();
}

function disposeObject(object: Group | Scene) {
  object.traverse((child: Object3D) => {
    const mesh = child as Mesh;
    if (mesh.geometry) mesh.geometry.dispose();

    const maybeMaterial = mesh.material as Mesh['material'] | undefined;
    if (Array.isArray(maybeMaterial)) {
      for (const material of maybeMaterial) disposeMaterial(material);
    } else if (maybeMaterial) {
      disposeMaterial(maybeMaterial);
    }
  });
}

function disposeMaterial(material: Material) {
  const maybeTexture = (material as SpriteMaterial).map;
  if (maybeTexture) maybeTexture.dispose();
  material.dispose();
}

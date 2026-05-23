export type Vec2 = readonly [number, number];
export type Vec3 = readonly [number, number, number];

export interface Bounds2 {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  depth: number;
}

export interface CoordinateSystem {
  units: "meters" | "source_pixels";
  metersPerUnit: number;
  origin: Vec2;
  rotationDegrees: number;
  yAxis: "up" | "down";
}

export const DEFAULT_COORDINATE_SYSTEM: CoordinateSystem = {
  units: "meters",
  metersPerUnit: 1,
  origin: [0, 0],
  rotationDegrees: 0,
  yAxis: "up"
};

export function assertFinitePoint(point: Vec2, context: string): void {
  if (!Number.isFinite(point[0]) || !Number.isFinite(point[1])) {
    throw new Error(`${context} contains a non-finite coordinate`);
  }
}

export function rotatePoint(point: Vec2, degrees: number): Vec2 {
  const radians = (degrees * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return [point[0] * cos - point[1] * sin, point[0] * sin + point[1] * cos];
}

export function translatePoint(point: Vec2, offset: Vec2): Vec2 {
  return [point[0] + offset[0], point[1] + offset[1]];
}

export function transformLocalPolygon(
  polygon: readonly Vec2[],
  origin: Vec2,
  rotationDegrees = 0,
  vertexTweaksM: readonly Vec2[] = []
): Vec2[] {
  return polygon.map((point, index) => {
    const tweak = vertexTweaksM[index] ?? [0, 0];
    return translatePoint(rotatePoint([point[0] + tweak[0], point[1] + tweak[1]], rotationDegrees), origin);
  });
}

export function toWorldPoint(point: Vec2, coordinateSystem: CoordinateSystem = DEFAULT_COORDINATE_SYSTEM): Vec2 {
  const localX = (point[0] - coordinateSystem.origin[0]) * coordinateSystem.metersPerUnit;
  const rawY = point[1] - coordinateSystem.origin[1];
  const localY = (coordinateSystem.yAxis === "down" ? -rawY : rawY) * coordinateSystem.metersPerUnit;
  return rotatePoint([localX, localY], coordinateSystem.rotationDegrees);
}

export function toWorldPolygon(
  polygon: readonly Vec2[],
  coordinateSystem: CoordinateSystem = DEFAULT_COORDINATE_SYSTEM
): Vec2[] {
  return polygon.map((point) => toWorldPoint(point, coordinateSystem));
}

export function signedArea(polygon: readonly Vec2[]): number {
  let total = 0;
  for (let index = 0; index < polygon.length; index += 1) {
    const current = polygon[index];
    const next = polygon[(index + 1) % polygon.length];
    total += current[0] * next[1] - next[0] * current[1];
  }
  return total / 2;
}

export function polygonArea(polygon: readonly Vec2[]): number {
  return Math.abs(signedArea(polygon));
}

export function normalizePolygonWinding(polygon: readonly Vec2[], winding: "clockwise" | "counterclockwise"): Vec2[] {
  const isCounterClockwise = signedArea(polygon) > 0;
  if ((winding === "counterclockwise" && isCounterClockwise) || (winding === "clockwise" && !isCounterClockwise)) {
    return [...polygon];
  }
  return [...polygon].reverse();
}

export function polygonCentroid(polygon: readonly Vec2[]): Vec2 {
  const area = signedArea(polygon);
  if (Math.abs(area) < 1e-9) {
    const bounds = boundsForPolygons([polygon]);
    return [(bounds.minX + bounds.maxX) / 2, (bounds.minY + bounds.maxY) / 2];
  }

  let x = 0;
  let y = 0;
  for (let index = 0; index < polygon.length; index += 1) {
    const current = polygon[index];
    const next = polygon[(index + 1) % polygon.length];
    const factor = current[0] * next[1] - next[0] * current[1];
    x += (current[0] + next[0]) * factor;
    y += (current[1] + next[1]) * factor;
  }

  return [x / (6 * area), y / (6 * area)];
}

export function boundsForPolygons(polygons: readonly (readonly Vec2[])[]): Bounds2 {
  const allPoints = polygons.flat();
  if (allPoints.length === 0) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, depth: 0 };
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const point of allPoints) {
    minX = Math.min(minX, point[0]);
    minY = Math.min(minY, point[1]);
    maxX = Math.max(maxX, point[0]);
    maxY = Math.max(maxY, point[1]);
  }

  return { minX, minY, maxX, maxY, width: maxX - minX, depth: maxY - minY };
}

export function inflateBounds(bounds: Bounds2, paddingM: number): Vec2[] {
  return [
    [bounds.minX - paddingM, bounds.minY - paddingM],
    [bounds.maxX + paddingM, bounds.minY - paddingM],
    [bounds.maxX + paddingM, bounds.maxY + paddingM],
    [bounds.minX - paddingM, bounds.maxY + paddingM]
  ];
}

export function asVec3(point: Vec2, elevationM: number): Vec3 {
  return [point[0], elevationM, point[1]];
}

export function pathLength(points: readonly Vec2[]): number {
  let total = 0;
  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1];
    const current = points[index];
    total += Math.hypot(current[0] - previous[0], current[1] - previous[1]);
  }
  return total;
}

export function rectanglePolygon(widthM: number, depthM: number): Vec2[] {
  const halfWidth = widthM / 2;
  const halfDepth = depthM / 2;
  return [
    [-halfWidth, -halfDepth],
    [halfWidth, -halfDepth],
    [halfWidth, halfDepth],
    [-halfWidth, halfDepth]
  ];
}

export function lShapePolygon(widthM: number, depthM: number, cutoutWidthM: number, cutoutDepthM: number): Vec2[] {
  const halfWidth = widthM / 2;
  const halfDepth = depthM / 2;
  return [
    [-halfWidth, -halfDepth],
    [halfWidth, -halfDepth],
    [halfWidth, halfDepth - cutoutDepthM],
    [halfWidth - cutoutWidthM, halfDepth - cutoutDepthM],
    [halfWidth - cutoutWidthM, halfDepth],
    [-halfWidth, halfDepth]
  ];
}

export function polylineToThinPolygon(points: readonly Vec2[], widthM: number): Vec2[] {
  if (points.length < 2) {
    throw new Error("Polyline needs at least two points");
  }

  const first = points[0];
  const last = points[points.length - 1];
  const dx = last[0] - first[0];
  const dy = last[1] - first[1];
  const length = Math.hypot(dx, dy);
  if (length === 0) {
    throw new Error("Polyline endpoints cannot be identical");
  }

  const nx = (-dy / length) * (widthM / 2);
  const ny = (dx / length) * (widthM / 2);
  return [
    [first[0] + nx, first[1] + ny],
    [last[0] + nx, last[1] + ny],
    [last[0] - nx, last[1] - ny],
    [first[0] - nx, first[1] - ny]
  ];
}

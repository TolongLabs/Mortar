/** Clamps an orbit target's horizontal coordinates inside the site's bounding box. */
export function clampToBounds(
  target: { x: number; z: number },
  bounds: { min: [number, number, number]; max: [number, number, number] }
): { x: number; z: number } {
  return {
    x: Math.min(bounds.max[0], Math.max(bounds.min[0], target.x)),
    z: Math.min(bounds.max[2], Math.max(bounds.min[2], target.z))
  }
}

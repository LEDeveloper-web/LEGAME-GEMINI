import type { AABB, MapSpec, Vec3 } from './types.ts';

export const PLAYER_RADIUS = 0.42;
export const PLAYER_HEIGHT_STAND = 1.75;
export const PLAYER_HEIGHT_CROUCH = 1.15;
export const EYE_HEIGHT_STAND = 1.56;
export const EYE_HEIGHT_CROUCH = 0.96;

export function resolvePlayerCollisions(
  pos: Vec3,
  map: MapSpec,
  radius = PLAYER_RADIUS
): Vec3 {
  let x = pos.x;
  let y = Math.max(0, pos.y);
  let z = pos.z;
  const bound = map.sizeHalf - radius - 0.5;
  if (x < -bound) x = -bound;
  if (x > bound) x = bound;
  if (z < -bound) z = -bound;
  if (z > bound) z = bound;

  for (const box of map.colliders) {
    if (y >= box.maxY - 0.05 || y + PLAYER_HEIGHT_STAND <= box.minY) {
      continue;
    }
    const closestX = Math.max(box.minX, Math.min(x, box.maxX));
    const closestZ = Math.max(box.minZ, Math.min(z, box.maxZ));
    const dx = x - closestX;
    const dz = z - closestZ;
    const distSq = dx * dx + dz * dz;
    if (distSq < radius * radius) {
      const dist = Math.sqrt(distSq);
      if (dist > 0.0001) {
        const push = radius - dist;
        x += (dx / dist) * push;
        z += (dz / dist) * push;
      } else {
        // Inside AABB: push out along shallowest axis
        const penLeft = Math.abs(x - box.minX);
        const penRight = Math.abs(box.maxX - x);
        const penFront = Math.abs(z - box.minZ);
        const penBack = Math.abs(box.maxZ - z);
        const minPen = Math.min(penLeft, penRight, penFront, penBack);
        if (minPen === penLeft) x = box.minX - radius;
        else if (minPen === penRight) x = box.maxX + radius;
        else if (minPen === penFront) z = box.minZ - radius;
        else z = box.maxZ + radius;
      }
    }
  }
  return { x, y, z };
}

export function rayIntersectsAABB(
  origin: Vec3,
  dir: Vec3,
  box: AABB,
  maxDist: number
): number | null {
  let tmin = 0;
  let tmax = maxDist;

  const axes: Array<['x' | 'y' | 'z', 'minX' | 'minY' | 'minZ', 'maxX' | 'maxY' | 'maxZ']> = [
    ['x', 'minX', 'maxX'] as never,
  ];
  void axes;

  // X slab
  if (Math.abs(dir.x) < 1e-8) {
    if (origin.x < box.minX || origin.x > box.maxX) return null;
  } else {
    const invD = 1 / dir.x;
    let t1 = (box.minX - origin.x) * invD;
    let t2 = (box.maxX - origin.x) * invD;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }

  // Y slab
  if (Math.abs(dir.y) < 1e-8) {
    if (origin.y < box.minY || origin.y > box.maxY) return null;
  } else {
    const invD = 1 / dir.y;
    let t1 = (box.minY - origin.y) * invD;
    let t2 = (box.maxY - origin.y) * invD;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }

  // Z slab
  if (Math.abs(dir.z) < 1e-8) {
    if (origin.z < box.minZ || origin.z > box.maxZ) return null;
  } else {
    const invD = 1 / dir.z;
    let t1 = (box.minZ - origin.z) * invD;
    let t2 = (box.maxZ - origin.z) * invD;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }

  return tmin >= 0 && tmin <= maxDist ? tmin : null;
}

export function raycastMapDistance(
  origin: Vec3,
  dir: Vec3,
  map: MapSpec,
  maxDist: number
): number {
  let closest = maxDist;
  for (const box of map.colliders) {
    const t = rayIntersectsAABB(origin, dir, box, closest);
    if (t !== null && t < closest) {
      closest = t;
    }
  }
  // Check ground hit (y = 0)
  if (dir.y < -0.0001 && origin.y > 0) {
    const tGround = -origin.y / dir.y;
    if (tGround > 0 && tGround < closest) {
      closest = tGround;
    }
  }
  return closest;
}

export function hasLineOfSight(
  a: Vec3,
  b: Vec3,
  map: MapSpec
): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (dist < 0.01) return true;
  const dir = { x: dx / dist, y: dy / dist, z: dz / dist };
  const hitDist = raycastMapDistance(a, dir, map, dist);
  return hitDist >= dist - 0.05;
}

export function raycastActorHit(
  origin: Vec3,
  dir: Vec3,
  targetPos: Vec3,
  crouching: boolean,
  maxDist: number
): { dist: number; headshot: boolean } | null {
  const height = crouching ? PLAYER_HEIGHT_CROUCH : PLAYER_HEIGHT_STAND;
  const headMinY = targetPos.y + height - 0.34;
  const headBox: AABB = {
    minX: targetPos.x - 0.22,
    minY: headMinY,
    minZ: targetPos.z - 0.22,
    maxX: targetPos.x + 0.22,
    maxY: targetPos.y + height + 0.06,
    maxZ: targetPos.z + 0.22,
  };
  const headHit = rayIntersectsAABB(origin, dir, headBox, maxDist);
  if (headHit !== null) {
    return { dist: headHit, headshot: true };
  }

  const bodyBox: AABB = {
    minX: targetPos.x - 0.36,
    minY: targetPos.y,
    minZ: targetPos.z - 0.36,
    maxX: targetPos.x + 0.36,
    maxY: headMinY,
    maxZ: targetPos.z + 0.36,
  };
  const bodyHit = rayIntersectsAABB(origin, dir, bodyBox, maxDist);
  if (bodyHit !== null) {
    return { dist: bodyHit, headshot: false };
  }
  return null;
}

export function computeLookDirection(yaw: number, pitch: number, spread = 0, rng?: () => number): Vec3 {
  const rand = rng ?? Math.random;
  const sx = spread > 0 ? (rand() - 0.5) * 2 * spread : 0;
  const sy = spread > 0 ? (rand() - 0.5) * 2 * spread : 0;
  const p = pitch + sy;
  const y = yaw + sx;
  const cosP = Math.cos(p);
  return {
    x: -Math.sin(y) * cosP,
    y: Math.sin(p),
    z: -Math.cos(y) * cosP,
  };
}

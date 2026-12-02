import * as THREE from 'three';
import type { AABB, MapSpec } from '../../shared/types.ts';
import { getProceduralTexture } from '../engine/textures.ts';

export interface BuiltMapScene {
  root: THREE.Group;
  flagAlphaMesh: THREE.Group;
  flagBravoMesh: THREE.Group;
  bombMesh: THREE.Group;
  bombSiteMarkers: THREE.Group;
  targetMeshes: THREE.Mesh[];
  triggerTargetHit: (mesh: THREE.Mesh) => void;
  updateAtmosphere: (dt: number, elapsedSec: number) => void;
  dispose: () => void;
}

export function build3DMap(
  map: MapSpec,
  maxAnisotropy: number,
  enableShadows: boolean
): BuiltMapScene {
  const root = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // Ground extending well beyond playable arena so outdoor worlds never float in a void
  const groundSize = map.indoor ? map.sizeHalf * 2 : map.sizeHalf * 5;
  const groundTex = getProceduralTexture(map.groundPattern, maxAnisotropy, map.indoor ? 16 : 42);
  const groundMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: groundTex,
      roughness: map.groundPattern === 'snow' ? 0.82 : 0.9,
      metalness: map.groundPattern === 'industrial' ? 0.25 : 0.04,
    })
  );
  const groundMesh = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(groundSize, groundSize)),
    groundMat
  );
  groundMesh.rotation.x = -Math.PI / 2;
  groundMesh.receiveShadow = enableShadows;
  root.add(groundMesh);

  // Tropical island outer ocean ring
  if (map.id === 'tropical_island') {
    const oceanMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x0284c7,
        roughness: 0.18,
        metalness: 0.35,
      })
    );
    const ocean = new THREE.Mesh(trackGeo(new THREE.RingGeometry(map.sizeHalf + 8, 220, 48)), oceanMat);
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.y = -0.15;
    root.add(ocean);
  }

  // Materials library per collider tag
  const matCache = new Map<string, THREE.MeshStandardMaterial>();
  const getTagMat = (tag: AABB['materialTag']) => {
    const key = tag || 'concrete';
    const ex = matCache.get(key);
    if (ex) return ex;
    const texKind =
      key === 'sandstone'
        ? 'sandstone'
        : key === 'crate' || key === 'wood'
        ? 'crate'
        : key === 'brick'
        ? 'brick'
        : key === 'snow'
        ? 'snow'
        : key === 'metal'
        ? 'container'
        : 'concrete';
    const mat = trackMat(
      new THREE.MeshStandardMaterial({
        map: getProceduralTexture(texKind, maxAnisotropy, 2),
        roughness: key === 'metal' ? 0.38 : 0.82,
        metalness: key === 'metal' ? 0.65 : 0.08,
      })
    );
    matCache.set(key, mat);
    return mat;
  };

  const darkTrimMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.65 })
  );
  const hazardMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.5, metalness: 0.3 })
  );
  const foliageMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: map.id === 'snow_facility' ? 0x1e463a : 0x2f6b3c,
      roughness: 0.88,
      metalness: 0.02,
    })
  );
  const trunkMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x5c4028, roughness: 0.92, metalness: 0.02 })
  );

  // Build composite 3-6 part props for every AABB collider
  for (const box of map.colliders) {
    const w = box.maxX - box.minX;
    const h = box.maxY - box.minY;
    const d = box.maxZ - box.minZ;
    const cx = (box.minX + box.maxX) / 2;
    const cz = (box.minZ + box.maxZ) / 2;

    const propGroup = new THREE.Group();
    propGroup.position.set(cx, box.minY, cz);

    if (box.propType === 'tree') {
      const trunk = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.28, 0.42, h * 0.48, 8)),
        trunkMat
      );
      trunk.position.y = h * 0.24;
      trunk.castShadow = enableShadows;
      propGroup.add(trunk);

      for (let tier = 0; tier < 3; tier++) {
        const cone = new THREE.Mesh(
          trackGeo(new THREE.ConeGeometry(w * (0.65 - tier * 0.14), h * 0.34, 8)),
          foliageMat
        );
        cone.position.y = h * (0.48 + tier * 0.2);
        cone.castShadow = enableShadows;
        cone.receiveShadow = enableShadows;
        propGroup.add(cone);
      }
    } else if (box.propType === 'tank') {
      const tank = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(w * 0.46, w * 0.48, h * 0.88, 16)),
        getTagMat('metal')
      );
      tank.position.y = h * 0.44;
      tank.castShadow = enableShadows;
      tank.receiveShadow = enableShadows;
      propGroup.add(tank);

      const cap = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(w * 0.3, w * 0.46, h * 0.12, 16)),
        darkTrimMat
      );
      cap.position.y = h * 0.94;
      propGroup.add(cap);

      const band = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(w * 0.48, w * 0.48, 0.28, 16)),
        hazardMat
      );
      band.position.y = h * 0.72;
      propGroup.add(band);
    } else if (box.propType === 'barrel') {
      const cyl = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(w * 0.38, w * 0.38, h, 12)),
        hazardMat
      );
      cyl.position.y = h * 0.5;
      cyl.castShadow = enableShadows;
      propGroup.add(cyl);

      const ring1 = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(w * 0.39, 0.05, 6, 14)),
        darkTrimMat
      );
      ring1.rotation.x = Math.PI / 2;
      ring1.position.y = h * 0.28;
      propGroup.add(ring1);

      const ring2 = ring1.clone();
      ring2.position.y = h * 0.72;
      propGroup.add(ring2);
    } else if (box.propType === 'vehicle') {
      const chassis = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(w * 0.95, h * 0.46, d * 0.9)),
        getTagMat('metal')
      );
      chassis.position.y = h * 0.35;
      chassis.castShadow = enableShadows;
      chassis.receiveShadow = enableShadows;
      propGroup.add(chassis);

      const cabin = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(w * 0.58, h * 0.36, d * 0.78)),
        darkTrimMat
      );
      cabin.position.set(0, h * 0.75, 0);
      cabin.castShadow = enableShadows;
      propGroup.add(cabin);

      const wheelGeo = trackGeo(new THREE.CylinderGeometry(h * 0.22, h * 0.22, 0.26, 12));
      for (const wx of [-w * 0.32, w * 0.32]) {
        for (const wz of [-d * 0.42, d * 0.42]) {
          const wheel = new THREE.Mesh(wheelGeo, darkTrimMat);
          wheel.rotation.x = Math.PI / 2;
          wheel.position.set(wx, h * 0.22, wz);
          propGroup.add(wheel);
        }
      }
    } else {
      // Composite building / bunker / container / crate with base plinth + body + roof parapet
      const body = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(w, h * 0.92, d)),
        getTagMat(box.materialTag)
      );
      body.position.y = h * 0.46;
      body.castShadow = enableShadows;
      body.receiveShadow = enableShadows;
      propGroup.add(body);

      const roofRim = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(w + 0.18, h * 0.08 + 0.08, d + 0.18)),
        darkTrimMat
      );
      roofRim.position.y = h * 0.96;
      roofRim.castShadow = enableShadows;
      propGroup.add(roofRim);

      const plinth = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(w + 0.12, 0.22, d + 0.12)),
        darkTrimMat
      );
      plinth.position.y = 0.11;
      propGroup.add(plinth);
    }

    root.add(propGroup);
  }

  // Perimeter: Indoor warehouse gets enclosing walls + roof beams; outdoor maps get natural perimeter barriers (ridges/fences/groves)
  const s = map.sizeHalf;
  if (map.indoor) {
    const wallMat = getTagMat('concrete');
    const wallH = 9;
    const walls: Array<[number, number, number, number]> = [
      [0, -s, s * 2, 1.2],
      [0, s, s * 2, 1.2],
      [-s, 0, 1.2, s * 2],
      [s, 0, 1.2, s * 2],
    ];
    for (const [wx, wz, ww, wd] of walls) {
      const m = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(ww, wallH, wd)), wallMat);
      m.position.set(wx, wallH / 2, wz);
      m.receiveShadow = enableShadows;
      root.add(m);
    }
    const ceiling = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(s * 2, s * 2)),
      darkTrimMat
    );
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.y = wallH;
    root.add(ceiling);
  } else {
    // Low tactical perimeter fence + natural instanced rock/ridge perimeter outside playable bounds
    const fenceMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.6, metalness: 0.5 })
    );
    const postGeo = trackGeo(new THREE.BoxGeometry(0.35, 2.2, 0.35));
    const railGeo = trackGeo(new THREE.BoxGeometry(s * 2, 0.18, 0.18));
    for (const zSign of [-1, 1]) {
      const rail = new THREE.Mesh(railGeo, fenceMat);
      rail.position.set(0, 1.3, zSign * s);
      root.add(rail);
    }
    const railZGeo = trackGeo(new THREE.BoxGeometry(0.18, 0.18, s * 2));
    for (const xSign of [-1, 1]) {
      const rail = new THREE.Mesh(railZGeo, fenceMat);
      rail.position.set(xSign * s, 1.3, 0);
      root.add(rail);
    }

    // Instanced outer perimeter terrain mounds/cliffs (>20 repeated items -> InstancedMesh!)
    const rockCount = 48;
    const rockGeo = trackGeo(new THREE.DodecahedronGeometry(4.5, 1));
    const rockMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: map.groundColor,
        roughness: 0.92,
        metalness: 0.05,
      })
    );
    const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < rockCount; i++) {
      const angle = (i / rockCount) * Math.PI * 2;
      const dist = s + 10 + (i % 4) * 7;
      dummy.position.set(Math.cos(angle) * dist, 1.2, Math.sin(angle) * dist);
      dummy.rotation.set(i * 0.4, i * 0.9, 0);
      const sc = 0.8 + (i % 5) * 0.25;
      dummy.scale.set(sc * 1.4, sc * 0.9, sc);
      dummy.updateMatrix();
      rockInst.setMatrixAt(i, dummy.matrix);
    }
    rockInst.instanceMatrix.needsUpdate = true;
    rockInst.computeBoundingSphere();
    root.add(rockInst);

    // Subtle boundary posts
    const postInst = new THREE.InstancedMesh(postGeo, fenceMat, 32);
    for (let i = 0; i < 32; i++) {
      const side = Math.floor(i / 8);
      const t = ((i % 8) / 7 - 0.5) * (s * 1.9);
      const px = side === 0 ? t : side === 1 ? t : side === 2 ? -s : s;
      const pz = side === 0 ? -s : side === 1 ? s : t;
      dummy.position.set(px, 1.1, pz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      postInst.setMatrixAt(i, dummy.matrix);
    }
    postInst.instanceMatrix.needsUpdate = true;
    postInst.computeBoundingSphere();
    root.add(postInst);
  }

  // CTF Flag Meshes
  const buildFlag = (colorHex: number, pos: { x: number; z: number }) => {
    const g = new THREE.Group();
    g.position.set(pos.x, 0, pos.z);
    const pole = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.05, 0.05, 2.8, 8)),
      darkTrimMat
    );
    pole.position.y = 1.4;
    g.add(pole);
    const banner = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.95, 0.55, 0.06)),
      trackMat(
        new THREE.MeshStandardMaterial({
          color: colorHex,
          emissive: colorHex,
          emissiveIntensity: 0.35,
          roughness: 0.5,
        })
      )
    );
    banner.position.set(0.48, 2.35, 0);
    g.add(banner);
    const pad = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(1.1, 1.2, 0.08, 16)),
      trackMat(new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.45 }))
    );
    pad.position.y = 0.04;
    g.add(pad);
    g.visible = false;
    root.add(g);
    return g;
  };

  const flagAlphaMesh = buildFlag(0x3b82f6, map.flagAlpha);
  const flagBravoMesh = buildFlag(0xef4444, map.flagBravo);

  // Bomb Site A & B tactical floor pads + beacons (visible in Bomb Defusal)
  const bombSiteMarkers = new THREE.Group();
  const buildSitePad = (siteLabel: 'A' | 'B', pos: { x: number; z: number }, hex: number) => {
    const g = new THREE.Group();
    g.position.set(pos.x, 0.03, pos.z);
    const ring = new THREE.Mesh(
      trackGeo(new THREE.RingGeometry(2.1, 2.5, 24)),
      trackMat(new THREE.MeshBasicMaterial({ color: hex, side: THREE.DoubleSide, transparent: true, opacity: 0.72 }))
    );
    ring.rotation.x = -Math.PI / 2;
    g.add(ring);

    const disc = new THREE.Mesh(
      trackGeo(new THREE.CircleGeometry(2.05, 24)),
      trackMat(new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0.14, depthWrite: false }))
    );
    disc.rotation.x = -Math.PI / 2;
    g.add(disc);

    const beacon = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.06, 0.06, 2.2, 8)),
      trackMat(new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0.45 }))
    );
    beacon.position.y = 1.1;
    g.add(beacon);

    const siteCanvas = document.createElement('canvas');
    siteCanvas.width = 64;
    siteCanvas.height = 64;
    const sCtx = siteCanvas.getContext('2d')!;
    sCtx.fillStyle = 'rgba(11, 14, 20, 0.8)';
    sCtx.beginPath();
    sCtx.arc(32, 32, 28, 0, Math.PI * 2);
    sCtx.fill();
    sCtx.strokeStyle = siteLabel === 'A' ? '#F59E0B' : '#38BDF8';
    sCtx.lineWidth = 4;
    sCtx.stroke();
    sCtx.fillStyle = '#FFFFFF';
    sCtx.font = 'bold 34px "Chakra Petch", sans-serif';
    sCtx.textAlign = 'center';
    sCtx.textBaseline = 'middle';
    sCtx.fillText(siteLabel, 32, 34);
    const siteTex = new THREE.CanvasTexture(siteCanvas);
    siteTex.colorSpace = THREE.SRGBColorSpace;
    const spriteMat = trackMat(new THREE.SpriteMaterial({ map: siteTex, transparent: true, depthWrite: false }));
    const sprite = new THREE.Sprite(spriteMat);
    sprite.position.y = 2.4;
    sprite.scale.set(1.1, 1.1, 1);
    g.add(sprite);
    bombSiteMarkers.add(g);
  };
  buildSitePad('A', map.bombSiteA, 0xf59e0b);
  buildSitePad('B', map.bombSiteB, 0x38bdf8);
  bombSiteMarkers.visible = false;
  root.add(bombSiteMarkers);

  // Bomb Site indicators & planted C4 mesh
  const bombMesh = new THREE.Group();
  const c4Body = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.36, 0.14, 0.26)),
    darkTrimMat
  );
  c4Body.position.y = 0.08;
  bombMesh.add(c4Body);
  const c4Light = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.06, 8, 8)),
    trackMat(new THREE.MeshBasicMaterial({ color: 0xef4444 }))
  );
  c4Light.position.set(0, 0.18, 0);
  bombMesh.add(c4Light);
  bombMesh.visible = false;
  root.add(bombMesh);

  // Training Arena reactive target plates
  const targetMeshes: THREE.Mesh[] = [];
  const targetHitTimers = new Map<THREE.Mesh, number>();
  if (map.id === 'training_arena') {
    const standMat = darkTrimMat;
    const coords = [
      [-14, -22],
      [-6, -24],
      [6, -24],
      [14, -22],
      [-18, 0],
      [18, 0],
    ];
    for (const [tx, tz] of coords) {
      const targetMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4, metalness: 0.3 })
      );
      const stand = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.08, 0.12, 1.2, 8)), standMat);
      stand.position.set(tx, 0.6, tz);
      root.add(stand);
      const plate = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.48, 0.48, 0.08, 16)), targetMat);
      plate.rotation.x = Math.PI / 2;
      plate.position.set(tx, 1.45, tz);
      plate.userData.isTarget = true;
      root.add(plate);
      targetMeshes.push(plate);
    }
  }

  // Atmospheric drifting dust / snow / industrial sparks motes
  const moteCount = 90;
  const motePositions = new Float32Array(moteCount * 3);
  const moteSpeeds = new Float32Array(moteCount);
  const spread = map.sizeHalf * 1.6;
  for (let i = 0; i < moteCount; i++) {
    motePositions[i * 3] = (Math.random() - 0.5) * spread;
    motePositions[i * 3 + 1] = 0.6 + Math.random() * 8;
    motePositions[i * 3 + 2] = (Math.random() - 0.5) * spread;
    moteSpeeds[i] = 0.35 + Math.random() * 0.7;
  }
  const moteGeo = trackGeo(new THREE.BufferGeometry());
  const moteAttr = new THREE.BufferAttribute(motePositions, 3);
  moteGeo.setAttribute('position', moteAttr);
  const moteColor =
    map.groundPattern === 'snow'
      ? 0xf8fafc
      : map.groundPattern === 'sand'
      ? 0xfde68a
      : map.groundPattern === 'industrial'
      ? 0xfb923c
      : 0xcbd5e1;
  const moteMat = trackMat(
    new THREE.PointsMaterial({
      color: moteColor,
      size: map.groundPattern === 'snow' ? 0.18 : 0.12,
      transparent: true,
      opacity: map.groundPattern === 'snow' ? 0.72 : 0.42,
      depthWrite: false,
    })
  );
  const motes = new THREE.Points(moteGeo, moteMat);
  root.add(motes);

  const isSnow = map.groundPattern === 'snow';

  const triggerTargetHit = (mesh: THREE.Mesh) => {
    targetHitTimers.set(mesh, 0.65);
    const mat = mesh.material as THREE.MeshStandardMaterial;
    mat.color.setHex(0x38bdf8);
    mat.emissive.setHex(0x0ea5e9);
    mat.emissiveIntensity = 0.7;
  };

  const updateAtmosphere = (dt: number, elapsedSec: number) => {
    // Animate drifting motes
    const arr = moteAttr.array as Float32Array;
    for (let i = 0; i < moteCount; i++) {
      const ix = i * 3;
      if (isSnow) {
        arr[ix + 1] -= moteSpeeds[i] * 1.4 * dt;
        arr[ix] += Math.sin(elapsedSec + i) * 0.25 * dt;
        if (arr[ix + 1] < 0.2) arr[ix + 1] = 8.5;
      } else {
        arr[ix] += Math.sin(elapsedSec * 0.6 + i) * 0.28 * dt;
        arr[ix + 1] += Math.cos(elapsedSec * 0.5 + i) * 0.12 * dt;
        if (arr[ix + 1] < 0.4) arr[ix + 1] = 7.5;
      }
    }
    moteAttr.needsUpdate = true;

    // Pulse C4 indicator when armed
    if (bombMesh.visible) {
      const pulse = 0.65 + Math.abs(Math.sin(elapsedSec * 8)) * 0.75;
      c4Light.scale.setScalar(pulse);
    }

    // Animate reactive steel target flip-back
    for (const plate of targetMeshes) {
      const rem = targetHitTimers.get(plate) || 0;
      if (rem > 0) {
        const next = Math.max(0, rem - dt);
        targetHitTimers.set(plate, next);
        plate.rotation.x = Math.PI / 2 + Math.sin((next / 0.65) * Math.PI) * 0.75;
        if (next === 0) {
          const mat = plate.material as THREE.MeshStandardMaterial;
          mat.color.setHex(0xf59e0b);
          mat.emissive.setHex(0x000000);
          mat.emissiveIntensity = 0;
          plate.rotation.x = Math.PI / 2;
        }
      }
    }
  };

  return {
    root,
    flagAlphaMesh,
    flagBravoMesh,
    bombMesh,
    bombSiteMarkers,
    targetMeshes,
    triggerTargetHit,
    updateAtmosphere,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}

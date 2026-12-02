import * as THREE from 'three';
import type { WeaponSpec } from '../../shared/types.ts';

export interface WeaponViewRig {
  group: THREE.Group;
  muzzleFlash: THREE.Mesh;
  muzzlePoint: THREE.Vector3;
  dispose: () => void;
}

export function buildCompositeWeaponModel(weapon: WeaponSpec): WeaponViewRig {
  const group = new THREE.Group();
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

  const gunMetal = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x262c36,
      metalness: 0.85,
      roughness: 0.28,
    })
  );
  const polymer = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x16191f,
      metalness: 0.12,
      roughness: 0.78,
    })
  );
  const accentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(weapon.colorAccent),
      metalness: 0.45,
      roughness: 0.35,
    })
  );
  const lensMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.45,
      metalness: 0.9,
      roughness: 0.1,
    })
  );

  let muzzleZ = -0.58;
  let muzzleY = 0.04;

  if (weapon.category === 'Melee') {
    // Curved Karambit blade (5 composite parts)
    const handle = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.022, 0.026, 0.16, 12)), polymer);
    handle.rotation.x = Math.PI / 4;
    handle.position.set(0, -0.02, -0.1);
    group.add(handle);

    const ring = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.025, 0.007, 8, 16)), accentMat);
    ring.position.set(0, -0.09, -0.03);
    ring.rotation.y = Math.PI / 2;
    group.add(ring);

    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(0, 0);
    bladeShape.quadraticCurveTo(0.04, 0.11, -0.02, 0.22);
    bladeShape.quadraticCurveTo(0.005, 0.11, -0.025, 0.01);
    bladeShape.closePath();
    const bladeGeo = trackGeo(
      new THREE.ExtrudeGeometry(bladeShape, {
        depth: 0.008,
        bevelEnabled: true,
        bevelThickness: 0.002,
        bevelSize: 0.002,
        bevelSegments: 2,
      })
    );
    const blade = new THREE.Mesh(bladeGeo, gunMetal);
    blade.position.set(-0.004, 0.03, -0.17);
    blade.rotation.y = Math.PI / 2;
    blade.rotation.z = -0.35;
    group.add(blade);

    const edge = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.005, 0.14, 0.014)), accentMat);
    edge.position.set(0, 0.09, -0.19);
    edge.rotation.x = -0.35;
    group.add(edge);
    muzzleZ = -0.22;
  } else if (weapon.category === 'Pistol') {
    // 6-part tactical pistol
    const frame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.048, 0.045, 0.26)), polymer);
    frame.position.set(0, 0, -0.12);
    group.add(frame);

    const slide = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.046, 0.042, 0.27)), gunMetal);
    slide.position.set(0, 0.036, -0.125);
    group.add(slide);

    const grip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.044, 0.13, 0.065)), polymer);
    grip.position.set(0, -0.075, -0.02);
    grip.rotation.x = 0.22;
    group.add(grip);

    const barrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.011, 0.011, 0.12, 12)), gunMetal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.036, -0.28);
    group.add(barrel);

    const sight = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.018, 0.016, 0.02)), accentMat);
    sight.position.set(0, 0.065, -0.23);
    group.add(sight);

    const triggerGuard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.018, 0.03, 0.06)), polymer);
    triggerGuard.position.set(0, -0.032, -0.09);
    group.add(triggerGuard);
    muzzleZ = -0.35;
    muzzleY = 0.036;
  } else {
    // Long guns: Assault Rifle, SMG, Shotgun, Sniper, LMG (8-10 parts)
    const isSniper = weapon.category === 'Sniper Rifle';
    const isShotgun = weapon.category === 'Shotgun';
    const isLmg = weapon.category === 'Machine Gun';
    const isSmg = weapon.category === 'SMG';

    const bodyLen = isSniper ? 0.56 : isSmg ? 0.34 : 0.44;
    const receiver = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.062, 0.088, bodyLen)), gunMetal);
    receiver.position.set(0, 0.01, -bodyLen * 0.4);
    group.add(receiver);

    const upperRail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.042, 0.018, bodyLen * 0.92)), polymer);
    upperRail.position.set(0, 0.062, -bodyLen * 0.4);
    group.add(upperRail);

    const handguard = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.054, 0.066, isSniper ? 0.32 : 0.24)),
      polymer
    );
    handguard.position.set(0, 0.012, -bodyLen * 0.95);
    group.add(handguard);

    const barrelLen = isSniper ? 0.52 : isSmg ? 0.22 : 0.34;
    const barrel = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.014, 0.016, barrelLen, 14)),
      gunMetal
    );
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.025, -bodyLen - barrelLen * 0.45);
    group.add(barrel);

    const muzzleBrake = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(isSmg ? 0.024 : 0.02, 0.02, isSmg ? 0.14 : 0.06, 12)),
      accentMat
    );
    muzzleBrake.rotation.x = Math.PI / 2;
    muzzleBrake.position.set(0, 0.025, -bodyLen - barrelLen * 0.9);
    group.add(muzzleBrake);
    muzzleZ = -bodyLen - barrelLen * 0.98;
    muzzleY = 0.025;

    const grip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.042, 0.125, 0.055)), polymer);
    grip.position.set(0, -0.078, -0.03);
    grip.rotation.x = 0.25;
    group.add(grip);

    const stock = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.046, 0.095, 0.22)), polymer);
    stock.position.set(0, -0.005, 0.12);
    group.add(stock);

    // Magazine / Ammo Box
    if (isLmg) {
      const boxMag = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.11, 0.12, 0.13)), accentMat);
      boxMag.position.set(0, -0.085, -0.2);
      group.add(boxMag);
    } else if (!isShotgun) {
      const mag = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.036, isSniper ? 0.08 : 0.15, 0.068)),
        gunMetal
      );
      mag.position.set(0, -0.095, -0.2);
      mag.rotation.x = -0.18;
      group.add(mag);
    } else {
      // Underbarrel tube + pump
      const tube = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.015, 0.015, 0.34, 12)), polymer);
      tube.rotation.x = Math.PI / 2;
      tube.position.set(0, -0.012, -0.45);
      group.add(tube);
      const pump = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.026, 0.026, 0.15, 12)), accentMat);
      pump.rotation.x = Math.PI / 2;
      pump.position.set(0, -0.012, -0.42);
      group.add(pump);
    }

    // Optic / Scope
    if (isSniper) {
      const scopeTube = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.024, 0.022, 0.26, 16)), gunMetal);
      scopeTube.rotation.x = Math.PI / 2;
      scopeTube.position.set(0, 0.1, -0.18);
      group.add(scopeTube);

      const frontBell = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.031, 0.024, 0.07, 16)), accentMat);
      frontBell.rotation.x = Math.PI / 2;
      frontBell.position.set(0, 0.1, -0.32);
      group.add(frontBell);

      const lens = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.026, 16)), lensMat);
      lens.position.set(0, 0.1, -0.356);
      lens.rotation.y = Math.PI;
      group.add(lens);
    } else {
      const holoHousing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.046, 0.044, 0.07)), polymer);
      holoHousing.position.set(0, 0.09, -0.16);
      group.add(holoHousing);
      const reticleGlass = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.032, 0.026)), lensMat);
      reticleGlass.position.set(0, 0.092, -0.16);
      group.add(reticleGlass);
    }
  }

  // Muzzle flash star
  const flashMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    })
  );
  const muzzleFlash = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.075, 0)), flashMat);
  muzzleFlash.position.set(0, muzzleY, muzzleZ - 0.04);
  muzzleFlash.visible = false;
  group.add(muzzleFlash);

  return {
    group,
    muzzleFlash,
    muzzlePoint: new THREE.Vector3(0, muzzleY, muzzleZ),
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}

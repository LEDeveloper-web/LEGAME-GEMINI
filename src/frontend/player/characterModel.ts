import * as THREE from 'three';
import type { TeamId } from '../../shared/types.ts';

export interface CharacterRig {
  group: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  headGroup: THREE.Group;
  hpBarFill: THREE.Mesh;
  hpBarBg: THREE.Mesh;
  nameSprite: THREE.Sprite;
  setLabel: (name: string, team: TeamId) => void;
  setHealthRatio: (ratio: number) => void;
  animateWalk: (speed: number, time: number, crouching: boolean) => void;
  dispose: () => void;
}

const sharedGeo = {
  torso: new THREE.BoxGeometry(0.52, 0.66, 0.3),
  vest: new THREE.BoxGeometry(0.56, 0.44, 0.34),
  head: new THREE.BoxGeometry(0.32, 0.32, 0.32),
  helmet: new THREE.BoxGeometry(0.37, 0.18, 0.37),
  visor: new THREE.BoxGeometry(0.28, 0.1, 0.04),
  limb: new THREE.BoxGeometry(0.18, 0.56, 0.18),
  gun: new THREE.BoxGeometry(0.08, 0.11, 0.48),
  shadow: new THREE.CircleGeometry(0.45, 20),
  hpBg: new THREE.PlaneGeometry(0.7, 0.08),
  hpFill: new THREE.PlaneGeometry(0.66, 0.05),
};

export function createCharacterRig(name: string, team: TeamId): CharacterRig {
  const group = new THREE.Group();
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const isZombie = team === 'zombie';
  const primaryColor =
    team === 'alpha'
      ? 0x1d4ed8
      : team === 'bravo'
      ? 0xb91c1c
      : team === 'zombie'
      ? 0x3f6212
      : 0xd97706;
  const accentColor =
    team === 'alpha'
      ? 0x38bdf8
      : team === 'bravo'
      ? 0xf87171
      : team === 'zombie'
      ? 0xa3e635
      : 0xfbbf24;

  const armorMat = new THREE.MeshStandardMaterial({
    color: primaryColor,
    roughness: 0.72,
    metalness: 0.18,
  });
  const vestMat = new THREE.MeshStandardMaterial({
    color: 0x1e242d,
    roughness: 0.85,
    metalness: 0.12,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: isZombie ? 0x65a30d : 0xd6a584,
    roughness: 0.65,
    metalness: 0.05,
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: accentColor,
    emissiveIntensity: 0.7,
    roughness: 0.15,
    metalness: 0.85,
  });
  const gunMat = new THREE.MeshStandardMaterial({
    color: 0x222730,
    roughness: 0.35,
    metalness: 0.8,
  });
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x000000,
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
  });

  materials.push(armorMat, vestMat, skinMat, visorMat, gunMat, shadowMat);

  // Contact shadow disc flush with y = 0.02
  const contactShadow = new THREE.Mesh(sharedGeo.shadow, shadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.02;
  group.add(contactShadow);

  // Legs pivoted from hip
  const leftLeg = new THREE.Mesh(sharedGeo.limb, armorMat);
  leftLeg.position.set(-0.14, 0.32, 0);
  leftLeg.castShadow = true;
  group.add(leftLeg);

  const rightLeg = new THREE.Mesh(sharedGeo.limb, armorMat);
  rightLeg.position.set(0.14, 0.32, 0);
  rightLeg.castShadow = true;
  group.add(rightLeg);

  // Torso + tactical vest
  const torso = new THREE.Mesh(sharedGeo.torso, armorMat);
  torso.position.y = 0.96;
  torso.castShadow = true;
  group.add(torso);

  const vest = new THREE.Mesh(sharedGeo.vest, vestMat);
  vest.position.y = 1.0;
  vest.castShadow = true;
  group.add(vest);

  // Head + Helmet + Glowing Tactical Visor
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.48, 0);
  const head = new THREE.Mesh(sharedGeo.head, skinMat);
  head.castShadow = true;
  headGroup.add(head);

  const helmet = new THREE.Mesh(sharedGeo.helmet, vestMat);
  helmet.position.y = 0.11;
  headGroup.add(helmet);

  const visor = new THREE.Mesh(sharedGeo.visor, visorMat);
  visor.position.set(0, 0.02, -0.165);
  headGroup.add(visor);
  group.add(headGroup);

  // Arms + Weapon
  const leftArm = new THREE.Mesh(sharedGeo.limb, armorMat);
  leftArm.position.set(-0.36, 0.96, -0.06);
  leftArm.rotation.x = isZombie ? 1.2 : 0.75;
  group.add(leftArm);

  const rightArm = new THREE.Mesh(sharedGeo.limb, armorMat);
  rightArm.position.set(0.36, 0.96, -0.06);
  rightArm.rotation.x = isZombie ? 1.2 : 0.85;
  group.add(rightArm);

  if (!isZombie) {
    const gun = new THREE.Mesh(sharedGeo.gun, gunMat);
    gun.position.set(0.24, 0.98, -0.32);
    group.add(gun);
  }

  // Health Bar above head
  const hpBgMat = new THREE.MeshBasicMaterial({ color: 0x0f172a, side: THREE.DoubleSide });
  const hpFillMat = new THREE.MeshBasicMaterial({ color: accentColor, side: THREE.DoubleSide });
  materials.push(hpBgMat, hpFillMat);

  const hpBarBg = new THREE.Mesh(sharedGeo.hpBg, hpBgMat);
  hpBarBg.position.set(0, 1.92, 0);
  group.add(hpBarBg);

  const hpBarFill = new THREE.Mesh(sharedGeo.hpFill, hpFillMat);
  hpBarFill.position.set(0, 1.92, 0.005);
  group.add(hpBarFill);

  // Nameplate sprite
  const labelCanvas = document.createElement('canvas');
  labelCanvas.width = 256;
  labelCanvas.height = 48;
  const labelTex = new THREE.CanvasTexture(labelCanvas);
  labelTex.colorSpace = THREE.SRGBColorSpace;
  textures.push(labelTex);
  const spriteMat = new THREE.SpriteMaterial({ map: labelTex, transparent: true, depthWrite: false });
  materials.push(spriteMat);

  const nameSprite = new THREE.Sprite(spriteMat);
  nameSprite.position.set(0, 2.16, 0);
  nameSprite.scale.set(1.35, 0.25, 1);
  group.add(nameSprite);

  let currentLabel = '';
  let currentTeam: TeamId = team;

  const setLabel = (newName: string, newTeam: TeamId) => {
    if (currentLabel === newName && currentTeam === newTeam) return;
    currentLabel = newName;
    currentTeam = newTeam;
    const ctx = labelCanvas.getContext('2d')!;
    ctx.clearRect(0, 0, 256, 48);
    ctx.fillStyle = 'rgba(11, 14, 20, 0.72)';
    ctx.fillRect(16, 6, 224, 34);
    ctx.font = 'bold 20px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle =
      newTeam === 'alpha'
        ? '#60A5FA'
        : newTeam === 'bravo'
        ? '#F87171'
        : newTeam === 'zombie'
        ? '#A3E635'
        : '#FBBF24';
    ctx.fillText(newName.slice(0, 18), 128, 24);
    labelTex.needsUpdate = true;
  };
  setLabel(name, team);

  return {
    group,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    headGroup,
    hpBarFill,
    hpBarBg,
    nameSprite,
    setLabel,
    setHealthRatio: (ratio: number) => {
      const clamped = Math.max(0.01, Math.min(1, ratio));
      hpBarFill.scale.x = clamped;
      hpBarFill.position.x = -(1 - clamped) * 0.33;
    },
    animateWalk: (speed: number, time: number, crouching: boolean) => {
      const stride = Math.min(1, speed / 4) * 0.55;
      leftLeg.rotation.x = Math.sin(time * 9) * stride;
      rightLeg.rotation.x = -Math.sin(time * 9) * stride;
      group.scale.y = crouching ? 0.72 : 1.0;
    },
    dispose: () => {
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}

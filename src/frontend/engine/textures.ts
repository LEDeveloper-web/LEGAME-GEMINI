import * as THREE from 'three';

const textureCache = new Map<string, THREE.CanvasTexture>();

function createCanvas(size = 256): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

export function getProceduralTexture(
  kind:
    | 'sand'
    | 'asphalt'
    | 'concrete'
    | 'snow'
    | 'grass'
    | 'industrial'
    | 'grid'
    | 'dirt'
    | 'crate'
    | 'container'
    | 'brick'
    | 'sandstone',
  maxAnisotropy = 4,
  repeat = 1
): THREE.CanvasTexture {
  const key = `${kind}:${repeat}`;
  const cached = textureCache.get(key);
  if (cached) return cached;

  const [canvas, ctx] = createCanvas(256);

  if (kind === 'sand' || kind === 'sandstone') {
    ctx.fillStyle = kind === 'sand' ? '#C7A676' : '#B89566';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2400; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,240,210,0.14)' : 'rgba(90,65,35,0.12)';
      ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
    }
    if (kind === 'sandstone') {
      ctx.strokeStyle = 'rgba(85,60,30,0.28)';
      ctx.lineWidth = 2;
      for (let y = 0; y < 256; y += 64) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(256, y);
        ctx.stroke();
      }
    }
  } else if (kind === 'asphalt') {
    ctx.fillStyle = '#363C47';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 3200; i++) {
      ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.16)';
      ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
    }
    ctx.fillStyle = 'rgba(245, 190, 65, 0.55)';
    ctx.fillRect(122, 16, 12, 84);
    ctx.fillRect(122, 148, 12, 84);
  } else if (kind === 'concrete') {
    ctx.fillStyle = '#6E7782';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2000; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.08)';
      ctx.fillRect(Math.random() * 256, Math.random() * 256, 3, 3);
    }
    ctx.strokeStyle = 'rgba(25,32,40,0.25)';
    ctx.lineWidth = 2;
    ctx.strokeRect(2, 2, 252, 252);
  } else if (kind === 'snow') {
    ctx.fillStyle = '#DCE8F2';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1800; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.4)' : 'rgba(148,175,205,0.22)';
      ctx.fillRect(Math.random() * 256, Math.random() * 256, 3, 2);
    }
  } else if (kind === 'grass') {
    ctx.fillStyle = '#5F8448';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2400; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(130,175,90,0.22)' : 'rgba(42,68,30,0.22)';
      ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 4);
    }
  } else if (kind === 'industrial') {
    ctx.fillStyle = '#42474F';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(20,24,30,0.45)';
    ctx.lineWidth = 3;
    for (let x = 0; x <= 256; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 256);
      ctx.stroke();
    }
    for (let y = 0; y <= 256; y += 64) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(245,158,11,0.5)';
    ctx.fillRect(0, 244, 256, 12);
  } else if (kind === 'grid') {
    ctx.fillStyle = '#262E3B';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(148,163,184,0.22)';
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(148,163,184,0.08)';
    for (let i = 64; i < 256; i += 64) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 256);
      ctx.moveTo(0, i);
      ctx.lineTo(256, i);
      ctx.stroke();
    }
  } else if (kind === 'dirt') {
    ctx.fillStyle = '#7A6856';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2400; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(165,140,115,0.18)' : 'rgba(55,42,30,0.2)';
      ctx.fillRect(Math.random() * 256, Math.random() * 256, 3, 3);
    }
  } else if (kind === 'crate') {
    ctx.fillStyle = '#8F6B43';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#593F22';
    ctx.lineWidth = 14;
    ctx.strokeRect(7, 7, 242, 242);
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(14, 14);
    ctx.lineTo(242, 242);
    ctx.stroke();
  } else if (kind === 'container') {
    ctx.fillStyle = '#2B5373';
    ctx.fillRect(0, 0, 256, 256);
    for (let x = 0; x < 256; x += 24) {
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(x, 0, 8, 256);
      ctx.fillStyle = 'rgba(255,255,255,0.1)';
      ctx.fillRect(x + 8, 0, 4, 256);
    }
  } else if (kind === 'brick') {
    ctx.fillStyle = '#844C3E';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(210,195,180,0.35)';
    ctx.lineWidth = 3;
    for (let y = 0; y < 256; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
      const offset = (y / 32) % 2 === 0 ? 0 : 32;
      for (let x = offset; x < 256; x += 64) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + 32);
        ctx.stroke();
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  textureCache.set(key, tex);
  return tex;
}

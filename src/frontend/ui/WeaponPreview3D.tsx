import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { WeaponSpec } from '../../shared/types.ts';
import { buildCompositeWeaponModel } from '../weapons/weaponModel.ts';

interface WeaponPreview3DProps {
  weapon: WeaponSpec;
}

export const WeaponPreview3D: React.FC<WeaponPreview3DProps> = ({ weapon }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const gpu = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const w = Math.max(1, container.clientWidth || 360);
    const h = Math.max(1, container.clientHeight || 220);
    const renderer = new THREE.WebGLRenderer({ antialias: !isSoftGl, alpha: true });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.setPixelRatio(isSoftGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(w, h);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(42, w / h, 0.05, 20);
    camera.position.set(0.45, 0.16, 0.55);
    camera.lookAt(0, 0, -0.15);

    const key = new THREE.DirectionalLight(0xfffbeb, 1.8);
    key.position.set(2, 3, 2);
    scene.add(key);
    scene.add(new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.8));

    const rig = buildCompositeWeaponModel(weapon);
    rig.group.position.set(0, 0, 0.18);
    scene.add(rig.group);

    let frameId = 0;
    let disposed = false;
    let targetYaw = 0.45;
    let currentYaw = 0.45;
    let targetPitch = 0.06;
    let currentPitch = 0.06;
    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    let lastInteractMs = 0;
    let lastTimeMs = performance.now();

    const canvas = renderer.domElement;
    canvas.style.cursor = 'grab';
    canvas.style.touchAction = 'none';

    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      lastInteractMs = performance.now();
      canvas.style.cursor = 'grabbing';
      canvas.setPointerCapture?.(e.pointerId);
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      targetYaw += dx * 0.012;
      targetPitch = THREE.MathUtils.clamp(targetPitch + dy * 0.008, -0.65, 0.65);
      lastInteractMs = performance.now();
    };
    const onPointerUp = (e: PointerEvent) => {
      dragging = false;
      canvas.style.cursor = 'grab';
      canvas.releasePointerCapture?.(e.pointerId);
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);

    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            const nw = Math.max(1, container.clientWidth);
            const nh = Math.max(1, container.clientHeight);
            camera.aspect = nw / nh;
            camera.updateProjectionMatrix();
            renderer.setSize(nw, nh);
          })
        : null;
    ro?.observe(container);

    const scheduleNext = () => {
      if (disposed) return;
      if (isSoftGl) {
        frameId = window.setTimeout(tick, 90);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    const onContextLost = (e: Event) => {
      e.preventDefault();
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
    };
    const onContextRestored = () => {
      if (!disposed) scheduleNext();
    };
    canvas.addEventListener('webglcontextlost', onContextLost);
    canvas.addEventListener('webglcontextrestored', onContextRestored);

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTimeMs) / 1000));
      lastTimeMs = now;

      if (!dragging && now - lastInteractMs > 1800) {
        targetYaw += 0.65 * dt;
        targetPitch = THREE.MathUtils.damp(targetPitch, 0.06, 3, dt);
      }
      currentYaw = THREE.MathUtils.damp(currentYaw, targetYaw, 14, dt);
      currentPitch = THREE.MathUtils.damp(currentPitch, targetPitch, 14, dt);
      rig.group.rotation.y = currentYaw;
      rig.group.rotation.x = currentPitch;

      renderer.render(scene, camera);
      scheduleNext();
    };
    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro?.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      rig.dispose();
      renderer.dispose();
    };
  }, [weapon]);

  return (
    <div className="relative w-full h-56 rounded-lg bg-[#0B0E14]/90 border border-white/10 overflow-hidden">
      <div ref={mountRef} className="w-full h-full" />
      <div className="pointer-events-none absolute bottom-2 right-2.5 text-[10px] font-mono-num text-slate-400">
        Drag to inspect 3D model
      </div>
    </div>
  );
};

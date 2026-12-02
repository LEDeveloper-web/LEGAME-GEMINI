import * as THREE from 'three';

interface Particle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  life: number;
  maxLife: number;
  gravity: number;
}

interface Tracer {
  line: THREE.Line;
  mat: THREE.LineBasicMaterial;
  life: number;
  maxLife: number;
}

export class VfxSystem {
  private group = new THREE.Group();
  private particles: Particle[] = [];
  private tracers: Tracer[] = [];
  private sharedGeo = new THREE.BoxGeometry(0.07, 0.07, 0.07);
  private sparkMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
  private bloodMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  private dustMat = new THREE.MeshBasicMaterial({ color: 0x94a3b8 });
  private targetSparkMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
  }

  public spawnImpact(pos: THREE.Vector3, isActor: boolean, count = 7, isTarget = false) {
    const mat = isActor ? this.bloodMat : isTarget ? this.targetSparkMat : this.sparkMat;
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= 160) break;
      const mesh = new THREE.Mesh(this.sharedGeo, mat);
      mesh.position.copy(pos);
      this.group.add(mesh);
      const maxLife = 0.35 + Math.random() * 0.25;
      this.particles.push({
        mesh,
        vx: (Math.random() - 0.5) * 6,
        vy: Math.random() * 4.5 + 1,
        vz: (Math.random() - 0.5) * 6,
        rx: (Math.random() - 0.5) * 14,
        ry: (Math.random() - 0.5) * 14,
        life: maxLife,
        maxLife,
        gravity: 14,
      });
    }
  }

  public spawnExplosion(pos: THREE.Vector3) {
    for (let i = 0; i < 28; i++) {
      if (this.particles.length >= 180) break;
      const mesh = new THREE.Mesh(this.sharedGeo, i % 2 === 0 ? this.sparkMat : this.dustMat);
      mesh.position.copy(pos);
      mesh.scale.setScalar(2.4);
      this.group.add(mesh);
      const maxLife = 0.75 + Math.random() * 0.45;
      this.particles.push({
        mesh,
        vx: (Math.random() - 0.5) * 14,
        vy: Math.random() * 11 + 3,
        vz: (Math.random() - 0.5) * 14,
        rx: (Math.random() - 0.5) * 10,
        ry: (Math.random() - 0.5) * 10,
        life: maxLife,
        maxLife,
        gravity: 12,
      });
    }
  }

  public spawnTracer(start: THREE.Vector3, end: THREE.Vector3, isEnemy = false) {
    const positions = new Float32Array([start.x, start.y, start.z, end.x, end.y, end.z]);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.LineBasicMaterial({
      color: isEnemy ? 0xf87171 : 0xfde047,
      transparent: true,
      opacity: isEnemy ? 0.65 : 0.85,
    });
    const line = new THREE.Line(geo, mat);
    this.group.add(line);
    const maxLife = isEnemy ? 0.11 : 0.085;
    this.tracers.push({ line, mat, life: maxLife, maxLife });
  }

  public update(dt: number) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.group.remove(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      p.vy -= p.gravity * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      if (p.mesh.position.y < 0.03) {
        p.mesh.position.y = 0.03;
        p.vy *= -0.35;
        p.vx *= 0.7;
        p.vz *= 0.7;
      }
      p.mesh.rotation.x += p.rx * dt;
      p.mesh.rotation.y += p.ry * dt;
      p.mesh.scale.setScalar(Math.max(0.1, p.life / p.maxLife));
    }

    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.life -= dt;
      if (t.life <= 0) {
        this.group.remove(t.line);
        t.line.geometry.dispose();
        t.mat.dispose();
        this.tracers.splice(i, 1);
      } else {
        t.mat.opacity = Math.max(0, (t.life / t.maxLife) * 0.85);
      }
    }
  }

  public dispose() {
    this.particles.forEach((p) => this.group.remove(p.mesh));
    this.tracers.forEach((t) => {
      this.group.remove(t.line);
      t.line.geometry.dispose();
      t.mat.dispose();
    });
    this.particles = [];
    this.tracers = [];
    this.sharedGeo.dispose();
    this.sparkMat.dispose();
    this.bloodMat.dispose();
    this.dustMat.dispose();
    this.targetSparkMat.dispose();
  }
}

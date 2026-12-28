import * as THREE from 'three';
import type { SimSnapshot } from '../simulation/simulation';
import type { FrameLoops, PresentationCue } from '../presentation/cues';

/**
 * Cartoon particle and effect layer: pooled low-poly shards, the mining beam,
 * impact sparks, thrust flames, pickup sparkles, debris bursts and the aim
 * reticle. Purely visual; it reads the read-only snapshot and presentation
 * cues and never mutates simulation state.
 */

export interface EffectsStyle {
  beamCore: string;
  beamGlow: string;
  reticle: string;
  ink: string;
  flameOuter: string;
  flameInner: string;
  colors: {
    sparks: readonly string[];
    pickup: readonly string[];
    debris: readonly string[];
    thrust: readonly string[];
  };
}

interface Particle {
  alive: boolean;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  rotation: THREE.Euler;
  spin: THREE.Vector3;
  size: number;
  life: number;
  maxLife: number;
  gravity: number;
  drag: number;
  color: THREE.Color;
}

interface SpawnOptions {
  count: number;
  colors: readonly string[];
  speedMin: number;
  speedMax: number;
  sizeMin: number;
  sizeMax: number;
  lifeMin: number;
  lifeMax: number;
  gravity: number;
  upBias: number;
  drag?: number;
  z?: number;
  angle?: number;
  angleSpread?: number;
}

const MAX_PARTICLES = 180;

export class EffectsSystem {
  private readonly particles: Particle[] = [];
  private readonly particleMesh: THREE.InstancedMesh;
  private readonly dummy = new THREE.Object3D();
  private readonly beamGroup = new THREE.Group();
  private readonly beamCore: THREE.Mesh;
  private readonly beamGlow: THREE.Mesh;
  private readonly beamImpact: THREE.Mesh;
  private readonly reticleGroup = new THREE.Group();
  private readonly reticleRing: THREE.Mesh;
  private readonly thrusterFlames: THREE.Mesh[] = [];
  private readonly thrusterInner: THREE.Mesh[] = [];
  private readonly thrusterGroup = new THREE.Group();
  private sparkTimer = 0;
  private thrustPuffTimer = 0;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly style: EffectsStyle,
  ) {
    const geometry = new THREE.OctahedronGeometry(1, 0);
    const material = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.particleMesh = new THREE.InstancedMesh(geometry, material, MAX_PARTICLES);
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.frustumCulled = false;
    this.particleMesh.renderOrder = 4;
    for (let index = 0; index < MAX_PARTICLES; index += 1) {
      this.particles.push({
        alive: false,
        position: new THREE.Vector3(),
        velocity: new THREE.Vector3(),
        rotation: new THREE.Euler(),
        spin: new THREE.Vector3(),
        size: 1,
        life: 0,
        maxLife: 1,
        gravity: 0,
        drag: 0,
        color: new THREE.Color(0xffffff),
      });
      this.dummy.position.set(0, 0, -50);
      this.dummy.scale.setScalar(0.0001);
      this.dummy.updateMatrix();
      this.particleMesh.setMatrixAt(index, this.dummy.matrix);
      this.particleMesh.setColorAt(index, new THREE.Color(0xffffff));
    }
    this.particleMesh.instanceColor!.needsUpdate = true;
    this.scene.add(this.particleMesh);

    // Mining beam: bright core box + wide soft glow + impact ring.
    this.beamCore = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial({ color: this.style.beamCore }),
    );
    this.beamGlow = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial({
        color: this.style.beamGlow,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
      }),
    );
    this.beamImpact = new THREE.Mesh(
      new THREE.TorusGeometry(5, 0.7, 4, 14),
      new THREE.MeshBasicMaterial({ color: this.style.beamCore }),
    );
    this.beamGroup.add(this.beamGlow, this.beamCore, this.beamImpact);
    this.beamGroup.visible = false;
    this.beamGroup.renderOrder = 3;
    this.scene.add(this.beamGroup);

    // Reticle: ink underlay ring, coloured ring, ticks, centre diamond.
    const ink = new THREE.MeshBasicMaterial({
      color: this.style.ink,
      depthTest: false,
      transparent: true,
    });
    const accent = new THREE.MeshBasicMaterial({
      color: this.style.reticle,
      depthTest: false,
      transparent: true,
    });
    const ringUnder = new THREE.Mesh(new THREE.TorusGeometry(8.2, 1.5, 4, 18), ink);
    ringUnder.position.z = -0.4;
    this.reticleRing = new THREE.Mesh(new THREE.TorusGeometry(8.2, 0.85, 4, 18), accent);
    this.reticleGroup.add(ringUnder, this.reticleRing);
    for (let index = 0; index < 4; index += 1) {
      const angle = (index / 4) * Math.PI * 2;
      const tick = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.3, 1), accent);
      tick.position.set(Math.cos(angle) * 12.4, Math.sin(angle) * 12.4, 0);
      tick.rotation.z = angle;
      this.reticleGroup.add(tick);
    }
    const centre = new THREE.Mesh(new THREE.OctahedronGeometry(2.1, 0), accent);
    this.reticleGroup.add(centre);
    this.reticleGroup.position.z = 2;
    this.reticleGroup.renderOrder = 10;
    this.reticleGroup.traverse((child) => {
      child.renderOrder = 10;
    });
    this.scene.add(this.reticleGroup);

    // Thrust flames are added to the ship group by attachShip().
    const flameMaterial = new THREE.MeshBasicMaterial({ color: this.style.flameOuter });
    const flameInnerMaterial = new THREE.MeshBasicMaterial({ color: this.style.flameInner });
    this.thrusterGroup.visible = false;
    for (const side of [-1, 1]) {
      const outerGeometry = new THREE.ConeGeometry(2.5, 11, 6);
      outerGeometry.rotateZ(Math.PI / 2);
      const innerGeometry = new THREE.ConeGeometry(1.4, 7, 6);
      innerGeometry.rotateZ(Math.PI / 2);
      const outer = new THREE.Mesh(outerGeometry, flameMaterial);
      outer.position.set(-27, side * 4.6, 4.6);
      const inner = new THREE.Mesh(innerGeometry, flameInnerMaterial);
      inner.position.set(-25.5, side * 4.6, 4.6);
      this.thrusterGroup.add(outer, inner);
      this.thrusterFlames.push(outer);
      this.thrusterInner.push(inner);
    }
  }

  attachShip(shipGroup: THREE.Group): void {
    if (this.thrusterGroup.parent) {
      this.thrusterGroup.parent.remove(this.thrusterGroup);
    }
    shipGroup.add(this.thrusterGroup);
  }

  dispose(): void {
    this.scene.remove(this.particleMesh, this.beamGroup, this.reticleGroup);
    if (this.thrusterGroup.parent) {
      this.thrusterGroup.parent.remove(this.thrusterGroup);
    }
    this.particleMesh.geometry.dispose();
  }

  update(
    dt: number,
    time: number,
    snapshot: SimSnapshot,
    cues: readonly PresentationCue[],
    loops: FrameLoops,
  ): void {
    this.updateParticles(dt);
    this.updateBeam(dt, time, snapshot, loops);
    this.updateReticle(time, snapshot);
    this.updateThrusters(dt, time, snapshot, loops.thrust);
    this.applyCues(cues, snapshot);
  }

  private applyCues(cues: readonly PresentationCue[], snapshot: SimSnapshot): void {
    for (const cue of cues) {
      switch (cue.kind) {
        case 'ore-collected':
          this.spawnBurst(cue.x, cue.y, {
            count: 6,
            colors: this.style.colors.pickup,
            speedMin: 18,
            speedMax: 55,
            sizeMin: 1.1,
            sizeMax: 2.2,
            lifeMin: 0.35,
            lifeMax: 0.7,
            gravity: 40,
            upBias: 1,
            z: 5,
          });
          break;
        case 'asteroid-destroyed':
          this.spawnBurst(cue.x, cue.y, {
            count: 16,
            colors: this.style.colors.debris,
            speedMin: 40,
            speedMax: 150,
            sizeMin: 1.6,
            sizeMax: 4.2,
            lifeMin: 0.6,
            lifeMax: 1.1,
            gravity: -140,
            upBias: 0.5,
            z: 8,
          });
          break;
        case 'cargo-sold':
          this.spawnBurst(snapshot.station.x, snapshot.station.y, {
            count: 10,
            colors: this.style.colors.pickup,
            speedMin: 30,
            speedMax: 90,
            sizeMin: 1.4,
            sizeMax: 2.8,
            lifeMin: 0.5,
            lifeMax: 0.9,
            gravity: 30,
            upBias: 0.8,
            z: 12,
          });
          break;
        case 'skill-node-bought':
          this.spawnBurst(snapshot.ship.x, snapshot.ship.y, {
            count: 12,
            colors: this.style.colors.sparks,
            speedMin: 30,
            speedMax: 80,
            sizeMin: 1.2,
            sizeMax: 2.4,
            lifeMin: 0.4,
            lifeMax: 0.8,
            gravity: 20,
            upBias: 0.6,
            z: 6,
          });
          break;
        case 'mission-complete':
        case 'gate-travel':
          this.spawnBurst(snapshot.ship.x, snapshot.ship.y, {
            count: cue.kind === 'mission-complete' ? 16 : 10,
            colors: this.style.colors.pickup,
            speedMin: 30,
            speedMax: 95,
            sizeMin: 1.3,
            sizeMax: 2.6,
            lifeMin: 0.4,
            lifeMax: 0.85,
            gravity: 25,
            upBias: 0.7,
            z: 6,
          });
          break;
        case 'transmission-ping':
        case 'docked':
        case 'undocked':
          break;
      }
    }
  }

  private updateBeam(dt: number, time: number, snapshot: SimSnapshot, loops: FrameLoops): void {
    const beam = snapshot.beam;
    const active = beam.active && !snapshot.docked && loops.miningBeam;
    if (!active) {
      this.beamGroup.visible = false;
      return;
    }
    const dx = beam.endX - beam.startX;
    const dy = beam.endY - beam.startY;
    const length = Math.hypot(dx, dy);
    if (length < 0.01) {
      this.beamGroup.visible = false;
      return;
    }
    this.beamGroup.visible = true;
    const flicker = 1 + 0.16 * Math.sin(time * 46);
    const midX = (beam.startX + beam.endX) / 2;
    const midY = (beam.startY + beam.endY) / 2;
    const angle = Math.atan2(dy, dx);

    this.beamCore.position.set(midX, midY, 5);
    this.beamCore.rotation.set(0, 0, angle);
    this.beamCore.scale.set(length, 1.5 * flicker, 1.5 * flicker);

    this.beamGlow.position.set(midX, midY, 4.6);
    this.beamGlow.rotation.set(0, 0, angle);
    this.beamGlow.scale.set(length, 4.4 * flicker, 1.5);

    const hasTarget = beam.targetId !== null;
    this.beamImpact.visible = hasTarget;
    this.beamImpact.position.set(beam.endX, beam.endY, 3);
    const impactPulse = hasTarget ? 1 + 0.22 * Math.sin(time * 34) : 0.6;
    this.beamImpact.scale.setScalar(impactPulse);

    this.sparkTimer += dt;
    while (this.sparkTimer >= 0.05) {
      this.sparkTimer -= 0.05;
      this.spawnBurst(beam.endX, beam.endY, {
        count: 2,
        colors: this.style.colors.sparks,
        speedMin: 30,
        speedMax: 110,
        sizeMin: 0.9,
        sizeMax: 1.9,
        lifeMin: 0.15,
        lifeMax: 0.35,
        gravity: -60,
        upBias: 0.7,
        z: 4,
        angle: angle + Math.PI,
        angleSpread: 1.5,
      });
    }
  }

  private updateReticle(time: number, snapshot: SimSnapshot): void {
    this.reticleGroup.position.set(snapshot.aim.x, snapshot.aim.y, 2);
    const pulse = 1 + 0.06 * Math.sin(time * 5);
    const mining = snapshot.beam.active ? 1.18 : 1;
    this.reticleGroup.scale.setScalar(pulse * mining);
    this.reticleRing.rotation.z = time * 0.7;
  }

  private updateThrusters(dt: number, time: number, snapshot: SimSnapshot, thrust: number): void {
    const level = Math.max(0, Math.min(1, thrust));
    this.thrusterGroup.visible = level > 0.02;
    if (this.thrusterGroup.visible) {
      const flicker = 0.85 + 0.25 * Math.sin(time * 38 + snapshot.ship.x * 0.05);
      for (let index = 0; index < this.thrusterFlames.length; index += 1) {
        const flame = this.thrusterFlames[index]!;
        const inner = this.thrusterInner[index]!;
        const length = 0.35 + level * 0.95;
        flame.scale.set(length * flicker, 0.8 + level * 0.25, 0.8 + level * 0.25);
        inner.scale.set((0.5 + level * 0.7) * flicker, 0.8, 0.8);
      }
    }

    if (level > 0.12) {
      this.thrustPuffTimer += dt;
      while (this.thrustPuffTimer >= 0.06) {
        this.thrustPuffTimer -= 0.06;
        const exhaustAngle = snapshot.ship.angle + Math.PI;
        const yaw = snapshot.ship.angle + Math.PI / 2;
        for (const side of [-1, 1]) {
          const offsetX = Math.cos(yaw) * 12 * side;
          const offsetY = Math.sin(yaw) * 12 * side;
          this.spawnBurst(snapshot.ship.x + offsetX, snapshot.ship.y + offsetY, {
            count: 1,
            colors: this.style.colors.thrust,
            speedMin: 35,
            speedMax: 70,
            sizeMin: 1.2,
            sizeMax: 2.2,
            lifeMin: 0.25,
            lifeMax: 0.45,
            gravity: 10,
            upBias: 0.3,
            z: 4,
            angle: exhaustAngle,
            angleSpread: 0.5,
          });
        }
      }
    }
  }

  private spawnBurst(x: number, y: number, options: SpawnOptions): void {
    const baseAngle = options.angle ?? 0;
    const spread = options.angleSpread ?? Math.PI * 2;
    for (let count = 0; count < options.count; count += 1) {
      const particle = this.particles.find((candidate) => !candidate.alive);
      if (!particle) return;
      const angle = baseAngle + (Math.random() - 0.5) * spread;
      const speed = options.speedMin + Math.random() * (options.speedMax - options.speedMin);
      particle.alive = true;
      particle.position.set(
        x + (Math.random() - 0.5) * 4,
        y + (Math.random() - 0.5) * 4,
        options.z ?? 4,
      );
      particle.velocity.set(
        Math.cos(angle) * speed,
        Math.sin(angle) * speed,
        options.upBias * (20 + Math.random() * 70),
      );
      particle.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, 0);
      particle.spin.set(
        (Math.random() - 0.5) * 8,
        (Math.random() - 0.5) * 8,
        (Math.random() - 0.5) * 8,
      );
      particle.size = options.sizeMin + Math.random() * (options.sizeMax - options.sizeMin);
      particle.maxLife = options.lifeMin + Math.random() * (options.lifeMax - options.lifeMin);
      particle.life = particle.maxLife;
      particle.gravity = options.gravity;
      particle.drag = options.drag ?? 1.6;
      const colorHex = options.colors[Math.floor(Math.random() * options.colors.length)] ?? this.style.beamCore;
      particle.color.set(colorHex);
    }
  }

  private updateParticles(dt: number): void {
    for (let index = 0; index < this.particles.length; index += 1) {
      const particle = this.particles[index]!;
      if (!particle.alive) continue;
      particle.life -= dt;
      if (particle.life <= 0) {
        particle.alive = false;
        this.dummy.position.set(0, 0, -50);
        this.dummy.scale.setScalar(0.0001);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.particleMesh.setMatrixAt(index, this.dummy.matrix);
        continue;
      }
      const damping = Math.max(0, 1 - particle.drag * dt);
      particle.velocity.x *= damping;
      particle.velocity.y *= damping;
      particle.velocity.z -= particle.gravity * dt;
      particle.position.x += particle.velocity.x * dt;
      particle.position.y += particle.velocity.y * dt;
      particle.position.z += particle.velocity.z * dt;
      if (particle.position.z < 1.2) {
        particle.position.z = 1.2;
        particle.velocity.z = Math.abs(particle.velocity.z) * 0.35;
        particle.velocity.x *= 0.7;
        particle.velocity.y *= 0.7;
      }
      particle.rotation.x += particle.spin.x * dt;
      particle.rotation.y += particle.spin.y * dt;
      particle.rotation.z += particle.spin.z * dt;

      const lifeFraction = Math.max(0, particle.life / particle.maxLife);
      const scale = particle.size * Math.min(1, lifeFraction * 2.2);
      this.dummy.position.copy(particle.position);
      this.dummy.rotation.copy(particle.rotation);
      this.dummy.scale.setScalar(scale);
      this.dummy.updateMatrix();
      this.particleMesh.setMatrixAt(index, this.dummy.matrix);
      this.particleMesh.setColorAt(index, particle.color);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) {
      this.particleMesh.instanceColor.needsUpdate = true;
    }
  }
}

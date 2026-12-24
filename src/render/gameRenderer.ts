import * as THREE from 'three';
import type { GameConfig } from '../simulation/types';
import type { SimSnapshot } from '../simulation/simulation';

export interface ScreenPoint {
  x: number;
  y: number;
  visible: boolean;
}

interface AsteroidVisual {
  group: THREE.Group;
  fillMaterial: THREE.MeshBasicMaterial;
  outlineMaterial: THREE.LineBasicMaterial;
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function polygonGeometry(points: Array<{ x: number; y: number }>): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  points.forEach((point, index) => {
    if (index === 0) shape.moveTo(point.x, point.y);
    else shape.lineTo(point.x, point.y);
  });
  shape.closePath();
  return new THREE.ShapeGeometry(shape);
}

function loopGeometry(points: Array<{ x: number; y: number }>): THREE.BufferGeometry {
  const positions = new Float32Array(points.length * 3);
  points.forEach((point, index) => {
    positions[index * 3] = point.x;
    positions[index * 3 + 1] = point.y;
    positions[index * 3 + 2] = 0;
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  return geometry;
}

export class GameRenderer {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.OrthographicCamera;
  private readonly shipGroup: THREE.Group;
  private readonly stationGroup: THREE.Group;
  private readonly asteroidVisuals = new Map<number, AsteroidVisual>();
  private readonly beamMesh: THREE.Mesh;
  private readonly reticle: THREE.Group;
  private readonly baseFill = new THREE.Color(0x3b4350);
  private readonly flashFill = new THREE.Color(0xd6e8ff);
  private readonly baseOutline = new THREE.Color(0x8b96a8);
  private readonly flashOutline = new THREE.Color(0xffffff);

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly config: GameConfig,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.scene.background = new THREE.Color(0x05070d);

    const height = config.view.height;
    const referenceWidth = config.view.referenceWidth;
    this.camera = new THREE.OrthographicCamera(
      -referenceWidth / 2,
      referenceWidth / 2,
      height / 2,
      -height / 2,
      0.1,
      100,
    );
    this.camera.position.set(config.ship.spawn.x, config.ship.spawn.y, 10);
    this.camera.updateMatrixWorld(true);

    this.addStars(config);
    this.shipGroup = this.createShip(config);
    this.scene.add(this.shipGroup);
    this.stationGroup = this.createStation(config);
    this.scene.add(this.stationGroup);
    this.createAsteroids(config);

    this.beamMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        color: 0x7df9ff,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      }),
    );
    this.beamMesh.visible = false;
    this.beamMesh.position.z = 1;
    this.scene.add(this.beamMesh);

    this.reticle = this.createReticle();
    this.scene.add(this.reticle);

    this.resize();
    window.addEventListener('resize', this.handleResize);
  }

  dispose(): void {
    window.removeEventListener('resize', this.handleResize);
    this.renderer.dispose();
  }

  screenToWorld(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const width = rect.width || window.innerWidth;
    const height = rect.height || window.innerHeight;
    const left = rect.width ? rect.left : 0;
    const top = rect.height ? rect.top : 0;
    const ndcX = ((clientX - left) / width) * 2 - 1;
    const ndcY = -(((clientY - top) / height) * 2 - 1);
    this.camera.updateMatrixWorld(true);
    const point = new THREE.Vector3(ndcX, ndcY, 0).unproject(this.camera);
    return { x: point.x, y: point.y };
  }

  projectToScreen(x: number, y: number): ScreenPoint {
    this.camera.updateMatrixWorld(true);
    const point = new THREE.Vector3(x, y, 0).project(this.camera);
    const rect = this.canvas.getBoundingClientRect();
    const width = rect.width || window.innerWidth;
    const height = rect.height || window.innerHeight;
    const left = rect.width ? rect.left : 0;
    const top = rect.height ? rect.top : 0;
    return {
      x: left + (point.x * 0.5 + 0.5) * width,
      y: top + (-point.y * 0.5 + 0.5) * height,
      visible:
        point.z >= -1 &&
        point.z <= 1 &&
        point.x >= -1 &&
        point.x <= 1 &&
        point.y >= -1 &&
        point.y <= 1,
    };
  }

  render(snapshot: SimSnapshot): void {
    const ship = snapshot.ship;
    this.shipGroup.position.set(ship.x, ship.y, 0);
    this.shipGroup.rotation.z = ship.angle;

    const lookAhead = this.config.ship.lookAheadSeconds;
    this.camera.position.set(
      ship.x + ship.vx * lookAhead,
      ship.y + ship.vy * lookAhead,
      10,
    );
    this.camera.updateMatrixWorld(true);

    const flashDuration = this.config.mining.flashDuration;
    const shakeAmplitude = this.config.mining.shakeAmplitude;
    for (const asteroid of snapshot.asteroids) {
      const visual = this.asteroidVisuals.get(asteroid.id);
      if (!visual) continue;
      visual.group.visible = asteroid.active;
      if (!asteroid.active) continue;

      const intensity =
        asteroid.flashTimer > 0 && flashDuration > 0
          ? Math.min(1, asteroid.flashTimer / flashDuration)
          : 0;
      const shake = intensity * shakeAmplitude;
      const shakeX = Math.sin(snapshot.time * 90 + asteroid.id * 1.7) * shake;
      const shakeY = Math.cos(snapshot.time * 77 + asteroid.id * 2.3) * shake;
      visual.group.position.set(asteroid.x + shakeX, asteroid.y + shakeY, 0);
      visual.fillMaterial.color.copy(this.baseFill).lerp(this.flashFill, intensity);
      visual.outlineMaterial.color
        .copy(this.baseOutline)
        .lerp(this.flashOutline, intensity);
    }

    this.stationGroup.position.set(snapshot.station.x, snapshot.station.y, 0);

    this.reticle.position.set(snapshot.aim.x, snapshot.aim.y, 2);

    const beam = snapshot.beam;
    if (beam.active) {
      const dx = beam.endX - beam.startX;
      const dy = beam.endY - beam.startY;
      const length = Math.hypot(dx, dy);
      if (length > 0.001) {
        this.beamMesh.visible = true;
        this.beamMesh.position.set(
          (beam.startX + beam.endX) / 2,
          (beam.startY + beam.endY) / 2,
          1,
        );
        this.beamMesh.rotation.z = Math.atan2(dy, dx);
        this.beamMesh.scale.set(length, 3.5, 1);
      } else {
        this.beamMesh.visible = false;
      }
    } else {
      this.beamMesh.visible = false;
    }

    this.renderer.render(this.scene, this.camera);
  }

  private readonly handleResize = (): void => {
    this.resize();
  };

  private resize(): void {
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.renderer.setSize(width, height);
    const viewHeight = this.config.view.height;
    const aspect = width / Math.max(1, height);
    const viewWidth = viewHeight * aspect;
    this.camera.left = -viewWidth / 2;
    this.camera.right = viewWidth / 2;
    this.camera.top = viewHeight / 2;
    this.camera.bottom = -viewHeight / 2;
    this.camera.updateProjectionMatrix();
  }

  private addStars(config: GameConfig): void {
    const random = mulberry32(248960);
    const count = 520;
    const marginX = 500;
    const marginY = 350;
    const positions = new Float32Array(count * 3);
    for (let index = 0; index < count; index += 1) {
      positions[index * 3] = -marginX + random() * (config.sector.width + marginX * 2);
      positions[index * 3 + 1] = -marginY + random() * (config.sector.height + marginY * 2);
      positions[index * 3 + 2] = -5;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const material = new THREE.PointsMaterial({
      color: 0x9fb4d8,
      size: 1.5,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
    });
    this.scene.add(new THREE.Points(geometry, material));
  }

  private createShip(config: GameConfig): THREE.Group {
    const r = config.ship.radius;
    const points = [
      { x: r, y: 0 },
      { x: -r * 0.75, y: -r * 0.72 },
      { x: -r * 0.35, y: 0 },
      { x: -r * 0.75, y: r * 0.72 },
    ];
    const group = new THREE.Group();
    const fill = new THREE.Mesh(
      polygonGeometry(points),
      new THREE.MeshBasicMaterial({ color: 0x22314d }),
    );
    const outline = new THREE.LineLoop(
      loopGeometry(points),
      new THREE.LineBasicMaterial({ color: 0xcfdcf5 }),
    );
    group.add(fill, outline);
    return group;
  }

  private createStation(config: GameConfig): THREE.Group {
    const group = new THREE.Group();
    const outerPoints: Array<{ x: number; y: number }> = [];
    for (let index = 0; index < 6; index += 1) {
      const angle = (index / 6) * Math.PI * 2 + Math.PI / 6;
      outerPoints.push({
        x: Math.cos(angle) * config.station.radius,
        y: Math.sin(angle) * config.station.radius,
      });
    }
    const innerPoints: Array<{ x: number; y: number }> = [];
    const innerRadius = config.station.radius * 0.55;
    const segments = 24;
    for (let index = 0; index < segments; index += 1) {
      const angle = (index / segments) * Math.PI * 2;
      innerPoints.push({
        x: Math.cos(angle) * innerRadius,
        y: Math.sin(angle) * innerRadius,
      });
    }
    const outer = new THREE.LineLoop(
      loopGeometry(outerPoints),
      new THREE.LineBasicMaterial({ color: 0xe7c77d }),
    );
    const inner = new THREE.LineLoop(
      loopGeometry(innerPoints),
      new THREE.LineBasicMaterial({ color: 0x9b8552 }),
    );
    const core = new THREE.Mesh(
      new THREE.CircleGeometry(4, 12),
      new THREE.MeshBasicMaterial({ color: 0xe7c77d }),
    );
    group.add(outer, inner, core);
    return group;
  }

  private createAsteroids(config: GameConfig): void {
    for (const slot of config.asteroids.slots) {
      const random = mulberry32(1000 + slot.id);
      const vertexCount = 7 + Math.floor(random() * 3);
      const points: Array<{ x: number; y: number }> = [];
      for (let index = 0; index < vertexCount; index += 1) {
        const angle = (index / vertexCount) * Math.PI * 2;
        const radiusScale = 0.72 + random() * 0.28;
        points.push({
          x: Math.cos(angle) * slot.radius * radiusScale,
          y: Math.sin(angle) * slot.radius * radiusScale,
        });
      }
      const group = new THREE.Group();
      const fillMaterial = new THREE.MeshBasicMaterial({ color: this.baseFill });
      const outlineMaterial = new THREE.LineBasicMaterial({ color: this.baseOutline });
      const fill = new THREE.Mesh(polygonGeometry(points), fillMaterial);
      const outline = new THREE.LineLoop(loopGeometry(points), outlineMaterial);
      group.add(fill, outline);
      group.position.set(slot.x, slot.y, 0);
      group.rotation.z = random() * Math.PI * 2;
      this.scene.add(group);
      this.asteroidVisuals.set(slot.id, {
        group,
        fillMaterial,
        outlineMaterial,
      });
    }
  }

  private createReticle(): THREE.Group {
    const group = new THREE.Group();
    const points: Array<{ x: number; y: number }> = [];
    const radius = 7;
    const segments = 24;
    for (let index = 0; index < segments; index += 1) {
      const angle = (index / segments) * Math.PI * 2;
      points.push({ x: Math.cos(angle) * radius, y: Math.sin(angle) * radius });
    }
    const ring = new THREE.LineLoop(
      loopGeometry(points),
      new THREE.LineBasicMaterial({
        color: 0xa9c7ff,
        transparent: true,
        opacity: 0.75,
      }),
    );
    group.add(ring);
    return group;
  }
}

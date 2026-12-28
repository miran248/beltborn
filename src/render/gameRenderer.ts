import * as THREE from 'three';
import type { AsteroidSlot, GameConfig } from '../simulation/types';
import type { SimSnapshot } from '../simulation/simulation';
import { derivePresentationFrame, type PresentationFrame } from '../presentation/cues';
import { MODEL_ASSETS, modelAssetPath, type ModelKey } from '../presentation/assets';
import {
  fitTiltedSector,
  groundNdcToWorld,
  projectPointToNdc,
  type TiltedCameraFit,
} from './tiltCamera';
import {
  createToonGradientMap,
  applyFlash,
  toonMaterial,
  type ToonMaterialBinding,
} from './toonMaterials';
import {
  buildModelInstance,
  createFallbackAsteroid,
  createFallbackShip,
  createFallbackStation,
  type ModelInstance,
  ModelLibrary,
} from './modelLibrary';
import { EffectsSystem } from './effects';
import {
  readPresentationExtras,
  type GateLike,
  type HazardLike,
} from './presentationExtras';

export interface ScreenPoint {
  x: number;
  y: number;
  visible: boolean;
}

interface AsteroidVisual {
  wrapper: THREE.Group;
  modelRoot: THREE.Group;
  bindings: ToonMaterialBinding[];
  slot: AsteroidSlot;
  baseRotation: number;
  spinSpeed: number;
  modelKey: ModelKey | null;
  usingModel: boolean;
}

interface GateVisual {
  wrapper: THREE.Group;
  halo: THREE.Mesh;
  haloMaterial: THREE.MeshBasicMaterial;
  appliedOpen: boolean | null;
}

interface HazardVisual {
  wrapper: THREE.Group;
  rings: THREE.Mesh[];
  core: THREE.Mesh;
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

function roundedRectShape(width: number, height: number, radius: number): THREE.Shape {
  const w = width / 2;
  const h = height / 2;
  const r = Math.max(0, Math.min(radius, w, h));
  const shape = new THREE.Shape();
  shape.moveTo(-w + r, -h);
  shape.lineTo(w - r, -h);
  shape.quadraticCurveTo(w, -h, w, -h + r);
  shape.lineTo(w, h - r);
  shape.quadraticCurveTo(w, h, w - r, h);
  shape.lineTo(-w + r, h);
  shape.quadraticCurveTo(-w, h, -w, h - r);
  shape.lineTo(-w, -h + r);
  shape.quadraticCurveTo(-w, -h, -w + r, -h);
  shape.closePath();
  return shape;
}

function roundedRectOutlinePoints(
  width: number,
  height: number,
  radius: number,
  segments = 4,
): THREE.Vector3[] {
  const w = width / 2;
  const h = height / 2;
  const r = Math.max(0, Math.min(radius, w, h));
  const points: THREE.Vector3[] = [];
  const corners: Array<[number, number, number]> = [
    [w - r, h - r, 0],
    [-w + r, h - r, Math.PI / 2],
    [-w + r, -h + r, Math.PI],
    [w - r, -h + r, (Math.PI * 3) / 2],
  ];
  for (const [cx, cy, startAngle] of corners) {
    for (let step = 0; step <= segments; step += 1) {
      const angle = startAngle + (step / segments) * (Math.PI / 2);
      points.push(new THREE.Vector3(cx + Math.cos(angle) * r, cy + Math.sin(angle) * r, 0));
    }
  }
  return points;
}

export class GameRenderer {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.OrthographicCamera;
  private readonly library: ModelLibrary;
  private readonly gradientMap: THREE.DataTexture;
  private readonly inkColor: THREE.Color;
  private readonly asteroidFlash: THREE.Color;
  private readonly effects: EffectsSystem;
  private readonly plateMaterial: THREE.MeshToonMaterial;
  private readonly asteroidVisuals = new Map<number, AsteroidVisual>();
  private readonly gateVisuals = new Map<string, GateVisual>();
  private readonly hazardVisuals = new Map<string, HazardVisual>();
  private fit: TiltedCameraFit;
  private shipRoot: THREE.Group;
  private stationRoot: THREE.Group;
  private previousSnapshot: SimSnapshot | null = null;
  private lastRenderTime = 0;
  private currentChapter = 1;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly config: GameConfig,
  ) {
    const look = config.presentation.look;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene.background = new THREE.Color(look.background);

    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 9000);
    this.fit = fitTiltedSector(
      config.sector,
      config.view.padding,
      config.presentation.camera.tiltDegrees,
      config.presentation.camera.heightHeadroom,
      window.innerWidth,
      window.innerHeight,
    );

    this.gradientMap = createToonGradientMap(look.toonSteps);
    this.inkColor = new THREE.Color(look.ink);
    this.asteroidFlash = new THREE.Color(look.asteroidFlash);
    this.library = new ModelLibrary();

    this.addStars();
    this.plateMaterial = this.addSectorPlate();
    this.addDockRangeRing();
    this.addLights();
    this.addEnvironmentProps();

    const fallbackStyle = {
      gradientMap: this.gradientMap,
      inkColor: this.inkColor,
      inkThickness: look.inkThickness,
    };

    // Ship (procedural fallback first, GLB swapped in when loaded).
    const shipFallback = createFallbackShip(fallbackStyle);
    this.shipRoot = shipFallback.group;
    this.scene.add(this.shipRoot);

    // Belt station.
    const stationFallback = createFallbackStation(fallbackStyle);
    this.stationRoot = stationFallback.group;
    this.scene.add(this.stationRoot);

    this.createAsteroids();

    this.effects = new EffectsSystem(this.scene, {
      beamCore: look.beamCore,
      beamGlow: look.beamGlow,
      reticle: look.reticle,
      ink: look.ink,
    });
    this.effects.attachShip(this.shipRoot);

    this.loadHeroModels();

    this.resize();
    window.addEventListener('resize', this.handleResize);
  }

  dispose(): void {
    window.removeEventListener('resize', this.handleResize);
    this.effects.dispose();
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
    return groundNdcToWorld(this.fit, ndcX, ndcY);
  }

  projectToScreen(x: number, y: number): ScreenPoint {
    const ndc = projectPointToNdc(this.fit, { x, y, z: 0 });
    const rect = this.canvas.getBoundingClientRect();
    const width = rect.width || window.innerWidth;
    const height = rect.height || window.innerHeight;
    const left = rect.width ? rect.left : 0;
    const top = rect.height ? rect.top : 0;
    return {
      x: left + (ndc.x * 0.5 + 0.5) * width,
      y: top + (-ndc.y * 0.5 + 0.5) * height,
      visible: ndc.x >= -1 && ndc.x <= 1 && ndc.y >= -1 && ndc.y <= 1,
    };
  }

  /** Select the sector plate tint for a chapter (1..4, post-game clamps to 4). */
  setChapter(chapter: number): void {
    const clamped = Math.max(1, Math.min(4, Math.round(chapter)));
    if (clamped === this.currentChapter) return;
    this.currentChapter = clamped;
    const tints = this.config.presentation.look.sectorPlateTints;
    const color = tints[clamped - 1] ?? this.config.presentation.look.sectorPlate;
    this.plateMaterial.color.set(color);
  }

  render(snapshot: SimSnapshot, frame?: PresentationFrame): void {
    const now = performance.now();
    const dt = this.lastRenderTime > 0 ? Math.min(0.1, (now - this.lastRenderTime) / 1000) : 1 / 60;
    this.lastRenderTime = now;

    const resolvedFrame =
      frame ??
      derivePresentationFrame(this.previousSnapshot, snapshot, this.frameOptions());
    this.previousSnapshot = snapshot;

    const ship = snapshot.ship;
    this.shipRoot.position.set(ship.x, ship.y, 0);
    this.shipRoot.rotation.z = ship.angle;

    this.stationRoot.position.set(snapshot.station.x, snapshot.station.y, 0);

    const flashDuration = this.config.mining.flashDuration;
    const shakeAmplitude = this.config.mining.shakeAmplitude;
    for (const asteroid of snapshot.asteroids) {
      const visual = this.asteroidVisuals.get(asteroid.id);
      if (!visual) continue;
      visual.wrapper.visible = asteroid.active;
      if (!asteroid.active) continue;
      const intensity =
        asteroid.flashTimer > 0 && flashDuration > 0
          ? Math.min(1, asteroid.flashTimer / flashDuration)
          : 0;
      const shake = intensity * shakeAmplitude;
      const shakeX = Math.sin(snapshot.time * 90 + asteroid.id * 1.7) * shake;
      const shakeY = Math.cos(snapshot.time * 77 + asteroid.id * 2.3) * shake;
      visual.wrapper.position.set(asteroid.x + shakeX, asteroid.y + shakeY, 0);
      visual.wrapper.rotation.z = visual.baseRotation + snapshot.time * visual.spinSpeed;
      applyFlash(visual.bindings, this.asteroidFlash, intensity);
    }

    const extras = readPresentationExtras(snapshot);
    if (extras.chapter !== null) {
      this.setChapter(extras.chapter);
    }
    this.renderGates(extras.gates, snapshot.time);
    this.renderHazards(extras.hazards, snapshot.time);

    this.effects.update(dt, snapshot.time, snapshot, resolvedFrame.cues, resolvedFrame.loops);

    this.renderer.render(this.scene, this.camera);
  }

  private frameOptions(): { minThrustSpeed: number; fullThrustSpeed: number } {
    const audio = this.config.presentation.audio;
    return {
      minThrustSpeed: this.config.ship.maxSpeed * audio.thrustMinSpeedRatio,
      fullThrustSpeed: this.config.ship.maxSpeed * audio.thrustFullSpeedRatio,
    };
  }

  private readonly handleResize = (): void => {
    this.resize();
  };

  private resize(): void {
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.renderer.setSize(width, height);
    this.fit = fitTiltedSector(
      this.config.sector,
      this.config.view.padding,
      this.config.presentation.camera.tiltDegrees,
      this.config.presentation.camera.heightHeadroom,
      width,
      height,
    );
    this.camera.left = -this.fit.viewWidth / 2;
    this.camera.right = this.fit.viewWidth / 2;
    this.camera.top = this.fit.viewHeight / 2;
    this.camera.bottom = -this.fit.viewHeight / 2;
    this.camera.position.set(this.fit.position.x, this.fit.position.y, this.fit.position.z);
    this.camera.up.set(this.fit.up.x, this.fit.up.y, this.fit.up.z);
    this.camera.lookAt(this.fit.target.x, this.fit.target.y, this.fit.target.z);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld(true);
  }

  private addLights(): THREE.DirectionalLight {
    const look = this.config.presentation.look;
    const centerX = this.config.sector.width / 2;
    const centerY = this.config.sector.height / 2;

    const hemi = new THREE.HemisphereLight(look.skyLight, look.groundLight, look.ambientIntensity);
    hemi.position.set(centerX, centerY, 600);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(look.sunLight, look.sunIntensity);
    sun.position.set(
      centerX - this.config.sector.width * 0.22,
      centerY - this.config.sector.height * 0.3,
      1200,
    );
    sun.target.position.set(centerX, centerY, 0);
    sun.castShadow = true;
    const radius = Math.hypot(this.config.sector.width / 2, this.config.sector.height / 2) + 220;
    const shadowSize = this.config.presentation.camera.shadowMapSize;
    sun.shadow.mapSize.set(shadowSize, shadowSize);
    const shadowCamera = sun.shadow.camera;
    shadowCamera.left = -radius;
    shadowCamera.right = radius;
    shadowCamera.top = radius;
    shadowCamera.bottom = -radius;
    shadowCamera.near = 100;
    shadowCamera.far = 3200;
    shadowCamera.updateProjectionMatrix();
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 1.2;
    this.scene.add(sun);
    this.scene.add(sun.target);
    return sun;
  }

  private addStars(): void {
    const random = mulberry32(248960);
    const count = 720;
    const marginX = 900;
    const marginY = 700;
    const positions = new Float32Array(count * 3);
    for (let index = 0; index < count; index += 1) {
      positions[index * 3] = -marginX + random() * (this.config.sector.width + marginX * 2);
      positions[index * 3 + 1] = -marginY + random() * (this.config.sector.height + marginY * 2);
      positions[index * 3 + 2] = -180 - random() * 60;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const material = new THREE.PointsMaterial({
      color: this.config.presentation.look.starColor,
      size: 2.4,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    this.scene.add(new THREE.Points(geometry, material));
  }

  private addSectorPlate(): THREE.MeshToonMaterial {
    const look = this.config.presentation.look;
    const width = this.config.sector.width;
    const height = this.config.sector.height;
    const centerX = width / 2;
    const centerY = height / 2;

    // Dark rim slab under the plate gives it thickness in the tilted camera.
    const rimShape = roundedRectShape(width + 42, height + 42, 64);
    const rim = new THREE.Mesh(
      new THREE.ShapeGeometry(rimShape),
      new THREE.MeshBasicMaterial({ color: look.sectorPlateRim }),
    );
    rim.position.set(centerX, centerY, -9);
    this.scene.add(rim);

    const plateMaterial = toonMaterial({
      color: look.sectorPlate,
      gradientMap: this.gradientMap,
      side: THREE.DoubleSide,
    });
    const plate = new THREE.Mesh(
      new THREE.ShapeGeometry(roundedRectShape(width, height, 48)),
      plateMaterial,
    );
    plate.position.set(centerX, centerY, 0);
    plate.receiveShadow = true;
    plate.name = 'sector_plate';
    this.scene.add(plate);

    // Chunky ink border.
    const borderMaterial = new THREE.MeshBasicMaterial({ color: look.ink });
    const borderHeight = 2.4;
    const borderThickness = 4;
    const borderZ = 0.8;
    const horizontal = new THREE.BoxGeometry(width, borderThickness, borderHeight);
    const vertical = new THREE.BoxGeometry(borderThickness, height, borderHeight);
    for (const side of [-1, 1]) {
      const horizontalEdge = new THREE.Mesh(horizontal, borderMaterial);
      horizontalEdge.position.set(centerX, centerY + side * (height / 2), borderZ);
      this.scene.add(horizontalEdge);
      const verticalEdge = new THREE.Mesh(vertical, borderMaterial);
      verticalEdge.position.set(centerX + side * (width / 2), centerY, borderZ);
      this.scene.add(verticalEdge);
    }

    // Rounded ink corner accent line around the plate.
    const outlinePoints = roundedRectOutlinePoints(width, height, 48, 3);
    const outlineGeometry = new THREE.BufferGeometry().setFromPoints(outlinePoints);
    const outline = new THREE.LineLoop(
      outlineGeometry,
      new THREE.LineBasicMaterial({ color: look.starColor, transparent: true, opacity: 0.22 }),
    );
    outline.position.set(centerX, centerY, 0.7);
    this.scene.add(outline);

    return plateMaterial;
  }

  private addDockRangeRing(): void {
    const station = this.config.station;
    const segments = 72;
    const points: THREE.Vector3[] = [];
    for (let index = 0; index < segments; index += 1) {
      const angle = (index / segments) * Math.PI * 2;
      points.push(
        new THREE.Vector3(
          Math.cos(angle) * station.dockRadius,
          Math.sin(angle) * station.dockRadius,
          1.2,
        ),
      );
    }
    const geometry = new THREE.BufferGeometry().setFromPoints(points);
    const material = new THREE.LineDashedMaterial({
      color: this.config.presentation.look.reticle,
      dashSize: 12,
      gapSize: 10,
      transparent: true,
      opacity: 0.42,
    });
    const ring = new THREE.LineLoop(geometry, material);
    ring.computeLineDistances();
    ring.position.set(station.x, station.y, 0);
    this.scene.add(ring);
  }

  private addEnvironmentProps(): void {
    for (const prop of this.config.presentation.environment.props) {
      const path = modelAssetPath(prop.model);
      if (!path) {
        console.warn(`beltborn: unknown environment prop model ${prop.model}`);
        continue;
      }
      const key = prop.model as ModelKey;
      void this.library.load(key).then((template) => {
        if (!template) return;
        const instance = buildModelInstance(template, {
          up: 'y',
          extent: prop.size,
          gradientMap: this.gradientMap,
          inkColor: this.inkColor,
          inkThickness: this.config.presentation.look.inkThickness,
          rotationDegrees: prop.rotationDegrees,
        });
        instance.group.position.set(prop.x, prop.y, 0);
        this.scene.add(instance.group);
      });
    }
  }

  private createAsteroids(): void {
    const variants = this.config.presentation.models.asteroidVariants;
    const look = this.config.presentation.look;
    for (const slot of this.config.asteroids.slots) {
      const random = mulberry32(1000 + slot.id);
      const wrapper = new THREE.Group();
      wrapper.position.set(slot.x, slot.y, 0);
      this.scene.add(wrapper);

      const fallback = createFallbackAsteroid(slot.radius, slot.id, {
        gradientMap: this.gradientMap,
        inkColor: this.inkColor,
        inkThickness: look.inkThickness,
      });
      wrapper.add(fallback.group);

      const variant = variants[slot.id % Math.max(1, variants.length)];
      const modelKey =
        variant && Object.prototype.hasOwnProperty.call(MODEL_ASSETS, variant)
          ? (variant as ModelKey)
          : null;
      const visual: AsteroidVisual = {
        wrapper,
        modelRoot: fallback.group,
        bindings: fallback.bindings,
        slot,
        baseRotation: random() * Math.PI * 2,
        spinSpeed: 0.08 + random() * 0.16,
        modelKey,
        usingModel: false,
      };
      this.asteroidVisuals.set(slot.id, visual);
    }
  }

  private loadHeroModels(): void {
    const look = this.config.presentation.look;

    void this.library.load('ship').then((template) => {
      if (!template) return;
      const instance = buildModelInstance(template, {
        up: 'z',
        extent: 48,
        gradientMap: this.gradientMap,
        inkColor: this.inkColor,
        inkThickness: look.inkThickness,
      });
      this.swapShip(instance);
    });

    void this.library.load('station').then((template) => {
      if (!template) return;
      const instance = buildModelInstance(template, {
        up: 'z',
        extent: 155,
        gradientMap: this.gradientMap,
        inkColor: this.inkColor,
        inkThickness: look.inkThickness,
      });
      this.swapStation(instance);
    });

    for (const [id, visual] of this.asteroidVisuals) {
      if (!visual.modelKey) continue;
      const key = visual.modelKey;
      void this.library.load(key).then((template) => {
        if (!template) return;
        const current = this.asteroidVisuals.get(id);
        if (!current || current.usingModel) return;
        const instance = buildModelInstance(template, {
          up: 'y',
          extent: current.slot.radius * 2.15,
          gradientMap: this.gradientMap,
          inkColor: this.inkColor,
          inkThickness: look.inkThickness,
        });
        current.wrapper.remove(current.modelRoot);
        current.wrapper.add(instance.group);
        current.modelRoot = instance.group;
        current.bindings = instance.bindings;
        current.usingModel = true;
      });
    }
  }

  private swapShip(instance: ModelInstance): void {
    this.scene.remove(this.shipRoot);
    this.shipRoot = instance.group;
    this.scene.add(this.shipRoot);
    this.effects.attachShip(this.shipRoot);
  }

  private swapStation(instance: ModelInstance): void {
    this.scene.remove(this.stationRoot);
    this.stationRoot = instance.group;
    this.scene.add(this.stationRoot);
  }

  private renderGates(gates: readonly GateLike[], time: number): void {
    const seen = new Set<string>();
    for (const gate of gates) {
      const key = String(gate.id);
      seen.add(key);
      let visual = this.gateVisuals.get(key);
      if (!visual) {
        const look = this.config.presentation.look;
        const wrapper = new THREE.Group();
        const haloMaterial = new THREE.MeshBasicMaterial({
          color: gate.open ? look.gateOpen : look.gateLocked,
        });
        const halo = new THREE.Mesh(
          new THREE.TorusGeometry(gate.radius ?? 70, 3.2, 4, 24),
          haloMaterial,
        );
        halo.position.z = 2;
        wrapper.add(halo);
        wrapper.position.set(gate.x, gate.y, 0);
        this.scene.add(wrapper);
        visual = { wrapper, halo, haloMaterial, appliedOpen: gate.open === true };
        this.gateVisuals.set(key, visual);

        void this.library.load('gate_simple').then((template) => {
          if (!template) return;
          const current = this.gateVisuals.get(key);
          if (!current) return;
          const instance = buildModelInstance(template, {
            up: 'y',
            extent: (gate.radius ?? 70) * 2.1,
            gradientMap: this.gradientMap,
            inkColor: this.inkColor,
            inkThickness: this.config.presentation.look.inkThickness,
          });
          current.wrapper.add(instance.group);
        });
      }
      visual.wrapper.visible = true;
      visual.wrapper.position.set(gate.x, gate.y, 0);
      const open = gate.open === true;
      if (visual.appliedOpen !== open) {
        visual.appliedOpen = open;
        const look = this.config.presentation.look;
        visual.haloMaterial.color.set(open ? look.gateOpen : look.gateLocked);
      }
      const idNumber = Number(gate.id);
      const phase = Number.isFinite(idNumber) ? idNumber : 0;
      const pulse = 1 + 0.06 * Math.sin(time * 3 + phase);
      visual.halo.scale.setScalar(open ? pulse : 1);
      visual.halo.rotation.z = open ? time * 0.6 : 0;
    }
    for (const [key, visual] of this.gateVisuals) {
      if (!seen.has(key)) {
        visual.wrapper.visible = false;
      }
    }
  }

  private renderHazards(hazards: readonly HazardLike[], time: number): void {
    const seen = new Set<string>();
    for (const hazard of hazards) {
      const key = String(hazard.id);
      seen.add(key);
      let visual = this.hazardVisuals.get(key);
      const radius = hazard.radius ?? 90;
      if (!visual) {
        const look = this.config.presentation.look;
        const wrapper = new THREE.Group();
        const rings: THREE.Mesh[] = [];
        const ringColor = hazard.kind === 'debris' ? look.hazardDebris : look.hazardStorm;
        const ringMaterial = new THREE.MeshBasicMaterial({
          color: ringColor,
          transparent: true,
          opacity: 0.5,
        });
        const ringGeometry = new THREE.TorusGeometry(radius, 2.4, 4, 28);
        for (let index = 0; index < 2; index += 1) {
          const ring = new THREE.Mesh(ringGeometry, ringMaterial);
          ring.position.z = 2 + index * 10;
          ring.rotation.z = index * 0.8;
          wrapper.add(ring);
          rings.push(ring);
        }
        const core = new THREE.Mesh(
          new THREE.CircleGeometry(radius * 0.82, 20),
          new THREE.MeshBasicMaterial({
            color: ringColor,
            transparent: true,
            opacity: 0.16,
            depthWrite: false,
          }),
        );
        core.position.z = 0.6;
        wrapper.add(core);
        wrapper.position.set(hazard.x, hazard.y, 0);
        this.scene.add(wrapper);
        visual = { wrapper, rings, core };
        this.hazardVisuals.set(key, visual);
      }
      visual.wrapper.visible = true;
      visual.wrapper.position.set(hazard.x, hazard.y, 0);
      visual.rings.forEach((ring, index) => {
        ring.rotation.z = time * (index === 0 ? 0.5 : -0.8);
        const pulse = 1 + 0.05 * Math.sin(time * 2.5 + index * 1.7);
        ring.scale.setScalar(pulse);
      });
      visual.core.rotation.z = time * 0.25;
    }
    for (const [key, visual] of this.hazardVisuals) {
      if (!seen.has(key)) {
        visual.wrapper.visible = false;
      }
    }
  }
}

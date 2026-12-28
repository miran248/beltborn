import * as THREE from 'three';
import type { AsteroidSlot, GameConfig, SectorDef, SectorTheme } from '../simulation/types';
import type { SimSnapshot } from '../simulation/simulation';
import type { PresentationFrame } from '../presentation/cues';
import { MODEL_ASSETS, modelAssetPath, type ModelKey } from '../presentation/assets';
import {
  fitSectorToWindow,
  groundToNdc,
  ndcToGround,
  type CameraFit,
} from './cameraFit';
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
  ModelLibrary,
} from './modelLibrary';
import { EffectsSystem } from './effects';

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
  appliedUnlocked: boolean | null;
}

interface StormVisual {
  rings: THREE.Mesh[];
  core: THREE.Mesh;
  ringMaterial: THREE.MeshBasicMaterial;
  coreMaterial: THREE.MeshBasicMaterial;
}

interface ScanTargetVisual {
  marker: THREE.Mesh;
  markerMaterial: THREE.MeshToonMaterial;
  ring: THREE.Mesh;
  ringMaterial: THREE.MeshBasicMaterial;
  appliedScanned: boolean | null;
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

function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function hexColor(value: number): string {
  return `#${value.toString(16).padStart(6, '0')}`;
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
  segments = 3,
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
  private readonly library = new ModelLibrary();
  private readonly gradientMap: THREE.DataTexture;
  private readonly inkColor: THREE.Color;
  private readonly hemi: THREE.HemisphereLight;
  private readonly sun: THREE.DirectionalLight;
  private readonly effects: EffectsSystem;
  private readonly sectorRoot = new THREE.Group();
  private readonly asteroidVisuals = new Map<number, AsteroidVisual>();
  private readonly gateVisuals = new Map<string, GateVisual>();
  private readonly rockVisuals = new Map<string, THREE.Group>();
  private readonly stormVisuals = new Map<string, StormVisual>();
  private readonly scanTargetVisuals = new Map<string, ScanTargetVisual>();
  private readonly debrisFieldVisuals: THREE.Group[] = [];
  private readonly sectorDisposables: Array<{ dispose(): void }> = [];
  private currentSector: SectorDef;
  private cameraFit: CameraFit;
  private shipRoot: THREE.Group;
  private stationWrapper: THREE.Group | null = null;
  private asteroidFlashColor = new THREE.Color(0xffffff);
  private lastRenderTime = 0;
  private sectorGeneration = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly config: GameConfig,
  ) {
    const look = config.presentation.look;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10000);
    this.currentSector = this.sectorConfig(config.startSectorId);
    this.cameraFit = fitSectorToWindow(
      { width: this.currentSector.width, height: this.currentSector.height },
      config.view.padding,
      config.view.tiltDegrees,
      window.innerWidth || 1,
      window.innerHeight || 1,
    );

    this.gradientMap = createToonGradientMap(look.toonSteps);
    this.inkColor = new THREE.Color(look.ink);

    this.hemi = new THREE.HemisphereLight(look.skyLight, look.groundLight, look.ambientIntensity);
    this.sun = new THREE.DirectionalLight(look.sunLight, look.sunIntensity);
    this.sun.castShadow = true;
    const shadowSize = config.presentation.camera.shadowMapSize;
    this.sun.shadow.mapSize.set(shadowSize, shadowSize);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 1.2;
    this.scene.add(this.hemi, this.sun, this.sun.target);

    this.effects = new EffectsSystem(this.scene, {
      beamCore: look.beamCore,
      beamGlow: look.beamGlow,
      reticle: look.reticle,
      ink: look.ink,
      flameOuter: look.flameOuter,
      flameInner: look.flameInner,
      colors: look.effectColors,
    });

    const fallbackStyle = {
      gradientMap: this.gradientMap,
      inkColor: this.inkColor,
      inkThickness: look.inkThickness,
    };
    const shipFallback = createFallbackShip(fallbackStyle);
    this.shipRoot = shipFallback.group;
    this.scene.add(this.shipRoot);
    this.effects.attachShip(this.shipRoot);
    this.loadShipModel();

    this.scene.add(this.sectorRoot);
    this.setSector(this.currentSector);

    this.resize();
    window.addEventListener('resize', this.handleResize);
  }

  dispose(): void {
    window.removeEventListener('resize', this.handleResize);
    this.clearSector();
    this.effects.dispose();
    this.renderer.dispose();
  }

  /** Screen ray onto the ground plane of the current sector. */
  screenToWorld(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const width = rect.width || window.innerWidth || 1;
    const height = rect.height || window.innerHeight || 1;
    const left = rect.width ? rect.left : 0;
    const top = rect.height ? rect.top : 0;
    const ndc = {
      x: ((clientX - left) / width) * 2 - 1,
      y: -(((clientY - top) / height) * 2 - 1),
    };
    const ground = ndcToGround(ndc, this.cameraFit);
    return { x: ground.x, y: ground.y };
  }

  projectToScreen(x: number, y: number): ScreenPoint {
    const ndc = groundToNdc({ x, y }, this.cameraFit);
    const rect = this.canvas.getBoundingClientRect();
    const width = rect.width || window.innerWidth || 1;
    const height = rect.height || window.innerHeight || 1;
    const left = rect.width ? rect.left : 0;
    const top = rect.height ? rect.top : 0;
    return {
      x: left + (ndc.x * 0.5 + 0.5) * width,
      y: top + (-ndc.y * 0.5 + 0.5) * height,
      visible: ndc.x >= -1 && ndc.x <= 1 && ndc.y >= -1 && ndc.y <= 1,
    };
  }

  render(snapshot: SimSnapshot, frame: PresentationFrame): void {
    const now = performance.now();
    const dt = this.lastRenderTime > 0 ? Math.min(0.1, (now - this.lastRenderTime) / 1000) : 1 / 60;
    this.lastRenderTime = now;

    if (snapshot.sector.id !== this.currentSector.id) {
      this.setSector(this.sectorConfig(snapshot.sector.id));
      this.resize();
    }

    const theme = this.currentSector.theme;
    const ship = snapshot.ship;
    this.shipRoot.position.set(ship.x, ship.y, 0);
    this.shipRoot.rotation.z = ship.angle;
    this.stationWrapper?.position.set(snapshot.station.x, snapshot.station.y, 0);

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
      applyFlash(visual.bindings, this.asteroidFlashColor, intensity);
    }

    for (const gate of snapshot.gates) {
      const visual = this.gateVisuals.get(gate.id);
      if (!visual) continue;
      if (visual.appliedUnlocked !== gate.unlocked) {
        visual.appliedUnlocked = gate.unlocked;
        visual.haloMaterial.color.setHex(
          gate.unlocked ? theme.gateColor : theme.gateLockedColor,
        );
      }
      const phase = hashString(gate.id) % 17;
      const pulse = 1 + 0.06 * Math.sin(snapshot.time * 3 + phase);
      visual.halo.scale.setScalar(gate.unlocked ? pulse : 1);
      visual.halo.rotation.z = gate.unlocked ? snapshot.time * 0.6 : 0;
    }

    const look = this.config.presentation.look;
    for (const target of snapshot.scanTargets) {
      const visual = this.scanTargetVisuals.get(target.id);
      if (!visual) continue;
      if (visual.appliedScanned !== target.scanned) {
        visual.appliedScanned = target.scanned;
        const color = target.scanned ? look.scanMarkerScanned : look.scanMarker;
        visual.markerMaterial.color.set(color);
        visual.markerMaterial.emissive.set(color);
        visual.ringMaterial.color.set(color);
      }
      const phase = hashString(target.id) % 11;
      const pulse = target.scanned ? 1 : 1 + 0.07 * Math.sin(snapshot.time * 4 + phase);
      visual.ring.scale.setScalar(pulse);
      visual.ringMaterial.opacity = target.scanned ? 0.16 : 0.42;
      visual.marker.scale.setScalar(target.scanned ? 0.75 : 1);
      visual.marker.rotation.z = target.scanned ? 0 : snapshot.time * 0.9;
    }

    this.renderHazards(snapshot, theme);
    this.effects.update(dt, snapshot.time, snapshot, frame.cues, frame.loops);
    this.renderer.render(this.scene, this.camera);
  }

  private sectorConfig(sectorId: string): SectorDef {
    const sector = this.config.sectors.find((candidate) => candidate.id === sectorId);
    if (!sector) {
      throw new Error(`beltborn: unknown sector ${sectorId}`);
    }
    return sector;
  }

  private readonly handleResize = (): void => {
    this.resize();
  };

  private resize(): void {
    const width = window.innerWidth || 1;
    const height = window.innerHeight || 1;
    this.renderer.setSize(width, height);

    const sector = this.currentSector;
    const fit = fitSectorToWindow(
      { width: sector.width, height: sector.height },
      this.config.view.padding,
      this.config.view.tiltDegrees,
      width,
      height,
    );
    this.cameraFit = fit;
    this.camera.left = -fit.viewWidth / 2;
    this.camera.right = fit.viewWidth / 2;
    this.camera.top = fit.viewHeight / 2;
    this.camera.bottom = -fit.viewHeight / 2;

    const distance = Math.hypot(sector.width, sector.height) * 2;
    this.camera.position.set(
      fit.center.x,
      fit.center.y - fit.sinTilt * distance,
      fit.cosTilt * distance,
    );
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(fit.center.x, fit.center.y, 0);
    this.camera.near = 0.1;
    this.camera.far = distance * 2 + 1000;
    this.camera.updateProjectionMatrix();
  }

  // -------------------------------------------------------------------------
  // Sector build
  // -------------------------------------------------------------------------

  private setSector(sector: SectorDef): void {
    this.clearSector();
    this.sectorGeneration += 1;
    this.currentSector = sector;
    const theme = sector.theme;
    this.asteroidFlashColor = new THREE.Color(theme.asteroidFlash);
    this.scene.background = new THREE.Color(theme.background);
    this.configureLights(sector);

    this.addStars(sector);
    this.addSectorPlate(sector);
    this.addDockRangeRing(sector);
    this.addEnvironmentProps(sector);
    this.addStation(sector);
    this.addAsteroids(sector);
    this.addGates(sector);
    this.addScanTargets(sector);
    this.addHazards(sector);
  }

  private clearSector(): void {
    for (const disposable of this.sectorDisposables) {
      disposable.dispose();
    }
    this.sectorDisposables.length = 0;
    this.sectorRoot.clear();
    this.asteroidVisuals.clear();
    this.gateVisuals.clear();
    this.rockVisuals.clear();
    this.stormVisuals.clear();
    this.scanTargetVisuals.clear();
    this.debrisFieldVisuals.length = 0;
    this.stationWrapper = null;
  }

  private track<T extends { dispose(): void }>(disposable: T): T {
    this.sectorDisposables.push(disposable);
    return disposable;
  }

  private configureLights(sector: SectorDef): void {
    const centerX = sector.width / 2;
    const centerY = sector.height / 2;
    this.hemi.position.set(centerX, centerY, 600);
    this.sun.position.set(
      centerX - sector.width * 0.22,
      centerY - sector.height * 0.3,
      1200,
    );
    this.sun.target.position.set(centerX, centerY, 0);
    this.sun.target.updateMatrixWorld();
    const radius = Math.hypot(sector.width / 2, sector.height / 2) + 220;
    const shadowCamera = this.sun.shadow.camera;
    shadowCamera.left = -radius;
    shadowCamera.right = radius;
    shadowCamera.top = radius;
    shadowCamera.bottom = -radius;
    shadowCamera.near = 100;
    shadowCamera.far = 3200;
    shadowCamera.updateProjectionMatrix();
  }

  private addStars(sector: SectorDef): void {
    const random = mulberry32(hashString(sector.id));
    const count = 720;
    const marginX = 900;
    const marginY = 700;
    const positions = new Float32Array(count * 3);
    for (let index = 0; index < count; index += 1) {
      positions[index * 3] = -marginX + random() * (sector.width + marginX * 2);
      positions[index * 3 + 1] = -marginY + random() * (sector.height + marginY * 2);
      positions[index * 3 + 2] = -180 - random() * 60;
    }
    const geometry = this.track(new THREE.BufferGeometry());
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const material = this.track(
      new THREE.PointsMaterial({
        color: sector.theme.starColor,
        size: 2.4,
        sizeAttenuation: false,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      }),
    );
    this.sectorRoot.add(new THREE.Points(geometry, material));
  }

  private addSectorPlate(sector: SectorDef): void {
    const look = this.config.presentation.look;
    const width = sector.width;
    const height = sector.height;
    const centerX = width / 2;
    const centerY = height / 2;

    const rimGeometry = this.track(
      new THREE.ShapeGeometry(roundedRectShape(width + 42, height + 42, 64)),
    );
    const rimMaterial = this.track(new THREE.MeshBasicMaterial({ color: look.sectorPlateRim }));
    const rim = new THREE.Mesh(rimGeometry, rimMaterial);
    rim.position.set(centerX, centerY, -9);
    this.sectorRoot.add(rim);

    const plateColor = new THREE.Color(look.sectorPlate).lerp(
      new THREE.Color(sector.theme.asteroidFill),
      0.35,
    );
    const plateMaterial = this.track(
      toonMaterial({
        color: plateColor,
        gradientMap: this.gradientMap,
        side: THREE.DoubleSide,
      }),
    );
    const plate = new THREE.Mesh(
      this.track(new THREE.ShapeGeometry(roundedRectShape(width, height, 48))),
      plateMaterial,
    );
    plate.position.set(centerX, centerY, 0);
    plate.receiveShadow = true;
    this.sectorRoot.add(plate);

    const borderMaterial = this.track(new THREE.MeshBasicMaterial({ color: look.ink }));
    const borderHeight = 2.4;
    const borderThickness = 4;
    const borderZ = 0.8;
    const horizontalGeometry = this.track(
      new THREE.BoxGeometry(width, borderThickness, borderHeight),
    );
    const verticalGeometry = this.track(
      new THREE.BoxGeometry(borderThickness, height, borderHeight),
    );
    for (const side of [-1, 1]) {
      const horizontalEdge = new THREE.Mesh(horizontalGeometry, borderMaterial);
      horizontalEdge.position.set(centerX, centerY + side * (height / 2), borderZ);
      this.sectorRoot.add(horizontalEdge);
      const verticalEdge = new THREE.Mesh(verticalGeometry, borderMaterial);
      verticalEdge.position.set(centerX + side * (width / 2), centerY, borderZ);
      this.sectorRoot.add(verticalEdge);
    }

    const outlineGeometry = this.track(
      new THREE.BufferGeometry().setFromPoints(roundedRectOutlinePoints(width, height, 48)),
    );
    const outline = new THREE.LineLoop(
      outlineGeometry,
      this.track(
        new THREE.LineBasicMaterial({
          color: sector.theme.starColor,
          transparent: true,
          opacity: 0.22,
        }),
      ),
    );
    outline.position.set(centerX, centerY, 0.7);
    this.sectorRoot.add(outline);
  }

  private addDockRangeRing(sector: SectorDef): void {
    const station = sector.station;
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
    const geometry = this.track(new THREE.BufferGeometry().setFromPoints(points));
    const material = this.track(
      new THREE.LineDashedMaterial({
        color: sector.theme.stationColor,
        dashSize: 12,
        gapSize: 10,
        transparent: true,
        opacity: 0.5,
      }),
    );
    const ring = new THREE.LineLoop(geometry, material);
    ring.computeLineDistances();
    ring.position.set(station.x, station.y, 0);
    this.sectorRoot.add(ring);
  }

  private addEnvironmentProps(sector: SectorDef): void {
    const look = this.config.presentation.look;
    const generation = this.sectorGeneration;
    for (const prop of this.config.presentation.environment.props) {
      const path = modelAssetPath(prop.model);
      if (!path) {
        console.warn(`beltborn: unknown environment prop model ${prop.model}`);
        continue;
      }
      const key = prop.model as ModelKey;
      const x = prop.xFraction * sector.width;
      const y = prop.yFraction * sector.height;
      void this.library.load(key).then((template) => {
        if (!template || generation !== this.sectorGeneration) return;
        const instance = buildModelInstance(template, {
          up: 'y',
          extent: prop.size,
          gradientMap: this.gradientMap,
          inkColor: this.inkColor,
          inkThickness: look.inkThickness,
          rotationDegrees: prop.rotationDegrees,
          colorOverrides: {
            metalRed: hexColor(sector.theme.stationColor),
            rock: hexColor(sector.theme.asteroidFill),
            rockTrack: hexColor(sector.theme.asteroidOutline),
          },
        });
        instance.group.position.set(x, y, 0);
        this.sectorRoot.add(instance.group);
      });
    }
  }

  private addStation(sector: SectorDef): void {
    const generation = this.sectorGeneration;
    const wrapper = new THREE.Group();
    wrapper.position.set(sector.station.x, sector.station.y, 0);
    this.stationWrapper = wrapper;
    this.sectorRoot.add(wrapper);

    const fallback = createFallbackStation({
      gradientMap: this.gradientMap,
      inkColor: this.inkColor,
      inkThickness: this.config.presentation.look.inkThickness,
    });
    wrapper.add(fallback.group);

    void this.library.load('station').then((template) => {
      if (!template || generation !== this.sectorGeneration || this.stationWrapper !== wrapper) return;
      const instance = buildModelInstance(template, {
        up: 'z',
        extent: 155,
        gradientMap: this.gradientMap,
        inkColor: this.inkColor,
        inkThickness: this.config.presentation.look.inkThickness,
      });
      wrapper.clear();
      wrapper.add(instance.group);
    });
  }

  private addAsteroids(sector: SectorDef): void {
    const look = this.config.presentation.look;
    const variants = this.config.presentation.models.asteroidVariants;
    const theme = sector.theme;
    const generation = this.sectorGeneration;
    for (const slot of sector.asteroids.slots) {
      const random = mulberry32(hashString(sector.id) + slot.id * 97);
      const wrapper = new THREE.Group();
      wrapper.position.set(slot.x, slot.y, 0);
      this.sectorRoot.add(wrapper);

      const fallback = createFallbackAsteroid(
        slot.radius,
        slot.id,
        {
          gradientMap: this.gradientMap,
          inkColor: this.inkColor,
          inkThickness: look.inkThickness,
        },
        theme.asteroidFill,
      );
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
      if (!modelKey) continue;

      const key = modelKey;
      void this.library.load(key).then((template) => {
        if (!template) return;
        if (generation !== this.sectorGeneration) return;
        const current = this.asteroidVisuals.get(slot.id);
        if (!current || current !== visual || current.usingModel) return;
        const instance = buildModelInstance(template, {
          up: 'y',
          extent: current.slot.radius * 2.15,
          gradientMap: this.gradientMap,
          inkColor: this.inkColor,
          inkThickness: look.inkThickness,
          colorOverrides: {
            rock: hexColor(theme.asteroidFill),
            rockTrack: hexColor(theme.asteroidOutline),
            crystal: hexColor(theme.gateColor),
          },
        });
        wrapper.remove(current.modelRoot);
        wrapper.add(instance.group);
        current.modelRoot = instance.group;
        current.bindings = instance.bindings;
        current.usingModel = true;
      });
    }
  }

  private addGates(sector: SectorDef): void {
    const look = this.config.presentation.look;
    const theme = sector.theme;
    const generation = this.sectorGeneration;
    for (const gate of sector.gates) {
      const wrapper = new THREE.Group();
      wrapper.position.set(gate.x, gate.y, 0);
      this.sectorRoot.add(wrapper);

      const haloMaterial = new THREE.MeshBasicMaterial({
        color: theme.gateLockedColor,
      });
      const haloGeometry = this.track(new THREE.TorusGeometry(gate.radius, 3.2, 4, 24));
      const halo = new THREE.Mesh(haloGeometry, haloMaterial);
      halo.position.z = 2;
      wrapper.add(halo);

      const visual: GateVisual = {
        wrapper,
        halo,
        haloMaterial,
        appliedUnlocked: null,
      };
      this.gateVisuals.set(gate.id, visual);

      void this.library.load('gate_simple').then((template) => {
        if (!template || generation !== this.sectorGeneration || this.gateVisuals.get(gate.id) !== visual) return;
        const instance = buildModelInstance(template, {
          up: 'y',
          extent: gate.radius * 2.1,
          gradientMap: this.gradientMap,
          inkColor: this.inkColor,
          inkThickness: look.inkThickness,
          colorOverrides: {
            metalRed: hexColor(theme.gateColor),
          },
        });
        wrapper.add(instance.group);
      });
    }
  }

  private addScanTargets(sector: SectorDef): void {
    const look = this.config.presentation.look;
    for (const target of sector.scanTargets) {
      const wrapper = new THREE.Group();
      wrapper.position.set(target.x, target.y, 0);
      this.sectorRoot.add(wrapper);

      const ringMaterial = this.track(
        new THREE.MeshBasicMaterial({
          color: look.scanMarker,
          transparent: true,
          opacity: 0.42,
        }),
      );
      const ring = new THREE.Mesh(
        this.track(new THREE.TorusGeometry(target.radius, 2.2, 4, 32)),
        ringMaterial,
      );
      ring.position.z = 1.3;
      wrapper.add(ring);

      const markerMaterial = this.track(
        toonMaterial({
          color: look.scanMarker,
          gradientMap: this.gradientMap,
          emissive: look.scanMarker,
          emissiveIntensity: 0.45,
        }),
      );
      const marker = new THREE.Mesh(
        this.track(new THREE.OctahedronGeometry(18, 0)),
        markerMaterial,
      );
      marker.position.z = 16;
      marker.castShadow = true;
      wrapper.add(marker);

      this.scanTargetVisuals.set(target.id, {
        marker,
        markerMaterial,
        ring,
        ringMaterial,
        appliedScanned: null,
      });
    }
  }

  private addHazards(sector: SectorDef): void {
    const look = this.config.presentation.look;
    const theme = sector.theme;
    const style = {
      gradientMap: this.gradientMap,
      inkColor: this.inkColor,
      inkThickness: look.inkThickness,
    };
    const rockColor = new THREE.Color(theme.asteroidFill).lerp(new THREE.Color(look.hazardRock), 0.35);

    for (const rock of sector.hazards.driftingRocks) {
      const wrapper = new THREE.Group();
      const fallback = createFallbackAsteroid(
        rock.radius,
        hashString(rock.id) % 1000,
        style,
        rockColor,
      );
      wrapper.add(fallback.group);
      wrapper.position.set(rock.x, rock.y, 0);
      this.sectorRoot.add(wrapper);
      this.rockVisuals.set(rock.id, wrapper);
    }

    for (const field of sector.hazards.debrisFields) {
      const group = new THREE.Group();
      const ringMaterial = new THREE.MeshBasicMaterial({
        color: look.hazardDebris,
        transparent: true,
        opacity: 0.55,
      });
      const ringGeometry = this.track(new THREE.TorusGeometry(field.radius, 2.2, 4, 28));
      const ring = new THREE.Mesh(ringGeometry, ringMaterial);
      ring.position.z = 1.4;
      group.add(ring);

      const disc = new THREE.Mesh(
        this.track(new THREE.CircleGeometry(field.radius * 0.94, 28)),
        this.track(
          new THREE.MeshBasicMaterial({
            color: look.hazardDebris,
            transparent: true,
            opacity: 0.09,
            depthWrite: false,
          }),
        ),
      );
      disc.position.z = 0.5;
      group.add(disc);

      const random = mulberry32(hashString(field.id) + 311);
      const markCount = 26;
      const shardGeometry = this.track(new THREE.OctahedronGeometry(2.4, 0));
      const shardMaterial = this.track(
        new THREE.MeshBasicMaterial({ color: look.hazardDebris }),
      );
      const shards = new THREE.InstancedMesh(shardGeometry, shardMaterial, markCount);
      const dummy = new THREE.Object3D();
      for (let index = 0; index < markCount; index += 1) {
        const angle = random() * Math.PI * 2;
        const distance = Math.sqrt(random()) * field.radius * 0.9;
        dummy.position.set(
          Math.cos(angle) * distance,
          Math.sin(angle) * distance,
          1.6 + random() * 1.4,
        );
        dummy.rotation.set(random() * Math.PI, random() * Math.PI, random() * Math.PI);
        dummy.scale.setScalar(0.6 + random() * 0.8);
        dummy.updateMatrix();
        shards.setMatrixAt(index, dummy.matrix);
      }
      shards.instanceMatrix.needsUpdate = true;
      group.add(shards);
      group.position.set(field.x, field.y, 0);
      this.sectorRoot.add(group);
      this.debrisFieldVisuals.push(group);
    }

    for (const storm of sector.hazards.ionStorms) {
      const group = new THREE.Group();
      const ringMaterial = new THREE.MeshBasicMaterial({
        color: theme.asteroidOutline,
        transparent: true,
        opacity: 0.28,
      });
      const ringGeometry = this.track(new THREE.TorusGeometry(storm.radius, 2.6, 4, 30));
      const rings: THREE.Mesh[] = [];
      for (let index = 0; index < 2; index += 1) {
        const ring = new THREE.Mesh(ringGeometry, ringMaterial);
        ring.position.z = 2 + index * 12;
        ring.rotation.z = index * 0.8;
        group.add(ring);
        rings.push(ring);
      }
      const coreMaterial = new THREE.MeshBasicMaterial({
        color: theme.asteroidOutline,
        transparent: true,
        opacity: 0.04,
        depthWrite: false,
      });
      const core = new THREE.Mesh(
        this.track(new THREE.CircleGeometry(storm.radius * 0.85, 24)),
        coreMaterial,
      );
      core.position.z = 0.6;
      group.add(core);
      group.position.set(storm.x, storm.y, 0);
      this.sectorRoot.add(group);
      this.stormVisuals.set(storm.id, { rings, core, ringMaterial, coreMaterial });
    }
  }

  private renderHazards(snapshot: SimSnapshot, theme: SectorTheme): void {
    const look = this.config.presentation.look;
    const time = snapshot.time;
    for (const rock of snapshot.hazards.driftingRocks) {
      const visual = this.rockVisuals.get(rock.id);
      if (visual) visual.position.set(rock.x, rock.y, 0);
    }
    for (const field of this.debrisFieldVisuals) {
      field.rotation.z = time * 0.08;
    }
    for (const storm of snapshot.hazards.ionStorms) {
      const visual = this.stormVisuals.get(storm.id);
      if (!visual) continue;
      if (storm.active) {
        const phase = hashString(storm.id) % 7;
        const pulse = 0.5 + 0.5 * Math.sin(time * 5 + phase);
        visual.ringMaterial.color.set(look.hazardStorm);
        visual.coreMaterial.color.set(look.hazardStorm);
        visual.ringMaterial.opacity = 0.7 + 0.25 * pulse;
        visual.coreMaterial.opacity = 0.14 + 0.1 * pulse;
        visual.rings.forEach((ring, index) => {
          ring.rotation.z = time * (index === 0 ? 0.5 : -0.8);
          ring.scale.setScalar(1 + 0.05 * Math.sin(time * 2.5 + index * 1.7));
        });
        visual.core.rotation.z = time * 0.25;
      } else {
        visual.ringMaterial.color.setHex(theme.asteroidOutline);
        visual.coreMaterial.color.setHex(theme.asteroidOutline);
        visual.ringMaterial.opacity = 0.28;
        visual.coreMaterial.opacity = 0.04;
        visual.rings.forEach((ring) => ring.scale.setScalar(1));
      }
    }
  }

  private loadShipModel(): void {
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
      this.scene.remove(this.shipRoot);
      this.shipRoot = instance.group;
      this.scene.add(this.shipRoot);
      this.effects.attachShip(this.shipRoot);
    });
  }
}

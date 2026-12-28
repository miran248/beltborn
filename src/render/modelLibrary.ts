import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MODEL_ASSETS, assetUrl, type ModelKey } from '../presentation/assets';
import { toonifyObject, type ToonMaterialBinding } from './toonMaterials';

export type ModelUpAxis = 'y' | 'z';

export interface ModelInstanceOptions {
  /** Z-up hero models (our Blender exports) or Y-up glTF models (Kenney kits). */
  up: ModelUpAxis;
  /** Target size of the larger horizontal dimension in world units. */
  extent: number;
  gradientMap: THREE.DataTexture;
  inkColor: THREE.ColorRepresentation;
  inkThickness: number;
  rotationDegrees?: number;
  colorOverrides?: Readonly<Record<string, THREE.ColorRepresentation>>;
  castShadow?: boolean;
}

export interface ModelInstance {
  group: THREE.Group;
  bindings: ToonMaterialBinding[];
  scale: number;
  size: THREE.Vector3;
}

export interface ModelLibraryListener {
  (key: ModelKey, template: THREE.Object3D): void;
}

const ALL_MODEL_KEYS = Object.keys(MODEL_ASSETS) as ModelKey[];

export class ModelLibrary {
  private readonly loader = new GLTFLoader();
  private readonly templates = new Map<ModelKey, THREE.Object3D>();
  private readonly pending = new Map<ModelKey, Promise<THREE.Object3D | null>>();
  private readonly failed = new Set<ModelKey>();

  constructor(private readonly listener?: ModelLibraryListener) {}

  getTemplate(key: ModelKey): THREE.Object3D | null {
    return this.templates.get(key) ?? null;
  }

  hasFailed(key: ModelKey): boolean {
    return this.failed.has(key);
  }

  load(key: ModelKey): Promise<THREE.Object3D | null> {
    const existing = this.templates.get(key);
    if (existing) return Promise.resolve(existing);
    const inFlight = this.pending.get(key);
    if (inFlight) return inFlight;
    const path = MODEL_ASSETS[key];
    const promise = this.loader
      .loadAsync(assetUrl(path))
      .then((gltf) => {
        const template = gltf.scene;
        this.templates.set(key, template);
        this.pending.delete(key);
        this.listener?.(key, template);
        return template;
      })
      .catch((error: unknown) => {
        this.failed.add(key);
        this.pending.delete(key);
        console.warn(`beltborn: could not load model ${path}`, error);
        return null;
      });
    this.pending.set(key, promise);
    return promise;
  }

  preload(keys: readonly ModelKey[]): void {
    for (const key of keys) {
      void this.load(key);
    }
  }

  preloadAll(): void {
    this.preload(ALL_MODEL_KEYS);
  }
}

function computeBounds(object: THREE.Object3D): THREE.Box3 {
  object.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(object);
}

/**
 * Build a normalized world instance from a loaded template: Z-up, centred on
 * the origin in XY, resting on z = 0, scaled so the larger horizontal extent
 * equals `extent`, with toon materials and ink outlines applied.
 */
export function buildModelInstance(
  template: THREE.Object3D,
  options: ModelInstanceOptions,
): ModelInstance {
  const oriented = new THREE.Group();
  const clone = template.clone(true);
  if (options.up === 'y') {
    // glTF Y-up -> world Z-up.
    clone.rotation.x = -Math.PI / 2;
  }
  oriented.add(clone);

  const bounds = computeBounds(oriented);
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const horizontalMax = Math.max(size.x, size.y, 0.0001);
  const scale = options.extent / horizontalMax;

  // `oriented` is identity-rotated, so its position is in Z-up world space and
  // is applied after the Y-up clone's rotation.
  oriented.position.set(-center.x, -center.y, -bounds.min.z);

  const group = new THREE.Group();
  group.add(oriented);
  group.scale.setScalar(scale);
  if (options.rotationDegrees) {
    group.rotation.z = (options.rotationDegrees * Math.PI) / 180;
  }

  const { bindings } = toonifyObject(group, {
    gradientMap: options.gradientMap,
    inkColor: options.inkColor,
    inkThickness: options.inkThickness,
    modelScale: scale,
    colorOverrides: options.colorOverrides,
    castShadow: options.castShadow ?? true,
    receiveShadow: true,
  });

  return { group, bindings, scale, size: size.multiplyScalar(scale) };
}

// ---------------------------------------------------------------------------
// Procedural low-poly fallbacks (shown until a GLB loads, or if loading fails)
// ---------------------------------------------------------------------------

function meshFromGeometry(
  geometry: THREE.BufferGeometry,
  color: THREE.ColorRepresentation,
  position: [number, number, number] = [0, 0, 0],
  scale: [number, number, number] = [1, 1, 1],
  rotation: [number, number, number] = [0, 0, 0],
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color }));
  mesh.position.set(...position);
  mesh.scale.set(...scale);
  mesh.rotation.set(...rotation);
  return mesh;
}

function cylinderAlongZ(radiusTop: number, radiusBottom: number, height: number, segments: number): THREE.BufferGeometry {
  const geometry = new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segments);
  geometry.rotateX(Math.PI / 2);
  return geometry;
}

function cylinderAlongX(radiusTop: number, radiusBottom: number, height: number, segments: number): THREE.BufferGeometry {
  const geometry = new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segments);
  geometry.rotateZ(-Math.PI / 2);
  return geometry;
}

export interface FallbackStyle {
  gradientMap: THREE.DataTexture;
  inkColor: THREE.ColorRepresentation;
  inkThickness: number;
}

export function createFallbackShip(style: FallbackStyle): ModelInstance {
  const group = new THREE.Group();
  const parts = new THREE.Group();
  parts.add(meshFromGeometry(new THREE.BoxGeometry(22, 9, 5), 0xf2a23a, [-1, 0, 4]));
  parts.add(meshFromGeometry(new THREE.ConeGeometry(4.6, 9, 6), 0x2fb6a8, [15.5, 0, 4], [1, 1, 1], [0, 0, -Math.PI / 2]));
  parts.add(
    meshFromGeometry(new THREE.SphereGeometry(3.6, 6, 4), 0x8be9ff, [6.5, 0, 8], [1.5, 0.95, 0.7]),
  );
  for (const side of [-1, 1]) {
    parts.add(meshFromGeometry(new THREE.BoxGeometry(13, 4.5, 4.6), 0xf7e2b4, [-4, side * 8.4, 3.2]));
    parts.add(meshFromGeometry(new THREE.BoxGeometry(10, 8.5, 1.2), 0xf2a23a, [-10, side * 10.5, 4.2]));
    parts.add(
      meshFromGeometry(cylinderAlongX(2.4, 2.4, 6, 6), 0x28324a, [-13.5, side * 4.6, 3.2]),
    );
    parts.add(
      meshFromGeometry(new THREE.ConeGeometry(2.4, 3.2, 6), 0xff7a59, [-17.6, side * 4.6, 3.2], [1, 1, 1], [0, 0, Math.PI / 2]),
    );
  }
  parts.add(meshFromGeometry(cylinderAlongX(1.5, 1.5, 9, 6), 0x28324a, [19, 0, 4]));
  group.add(parts);

  const scale = 1;
  const { bindings } = toonifyObject(group, {
    gradientMap: style.gradientMap,
    inkColor: style.inkColor,
    inkThickness: style.inkThickness,
    modelScale: scale,
  });
  return { group, bindings, scale, size: new THREE.Vector3(38, 30, 14) };
}

export function createFallbackStation(style: FallbackStyle): ModelInstance {
  const group = new THREE.Group();
  const parts = new THREE.Group();
  parts.add(meshFromGeometry(cylinderAlongZ(19, 20, 9, 6), 0x28324a, [0, 0, 4.5]));
  parts.add(meshFromGeometry(cylinderAlongZ(16, 16, 18, 6), 0xf7e7c6, [0, 0, 16]));
  parts.add(meshFromGeometry(new THREE.ConeGeometry(17, 7, 6), 0xd9623b, [0, 0, 29]));
  parts.add(meshFromGeometry(new THREE.TorusGeometry(41, 4.2, 4, 12), 0xf7e7c6, [0, 0, 5]));
  for (let index = 0; index < 6; index += 1) {
    const angle = (index / 6) * Math.PI * 2;
    parts.add(
      meshFromGeometry(
        new THREE.BoxGeometry(7, 9, 6.6),
        index % 2 === 0 ? 0x2fb6a8 : 0xd9623b,
        [Math.cos(angle) * 41, Math.sin(angle) * 41, 5.2],
        [1, 1, 1],
        [0, 0, angle],
      ),
    );
  }
  for (const side of [-1, 1]) {
    parts.add(meshFromGeometry(new THREE.BoxGeometry(24, 32, 1.5), 0x274b82, [0, side * 44, 18]));
    parts.add(meshFromGeometry(new THREE.BoxGeometry(5, 18, 2.4), 0x28324a, [0, side * 24, 18]));
  }
  parts.add(meshFromGeometry(cylinderAlongZ(0.7, 0.7, 14, 6), 0x28324a, [8, -4, 36]));
  parts.add(meshFromGeometry(new THREE.SphereGeometry(1.5, 6, 4), 0xff4d4d, [8, -4, 43.4]));
  group.add(parts);

  const { bindings } = toonifyObject(group, {
    gradientMap: style.gradientMap,
    inkColor: style.inkColor,
    inkThickness: style.inkThickness,
    modelScale: 1,
  });
  return { group, bindings, scale: 1, size: new THREE.Vector3(127, 94, 45) };
}

export function createFallbackAsteroid(radius: number, seed: number, style: FallbackStyle): ModelInstance {
  const geometry = new THREE.IcosahedronGeometry(radius, 0);
  const position = geometry.getAttribute('position');
  if (position) {
    for (let index = 0; index < position.count; index += 1) {
      const x = position.getX(index);
      const y = position.getY(index);
      const z = position.getZ(index);
      const wobble = 1 + 0.16 * Math.sin(x * 0.11 + y * 0.07 + seed * 1.9 + z * 0.05);
      position.setXYZ(index, x * wobble, y * wobble, z * wobble * 0.8);
    }
    position.needsUpdate = true;
  }
  geometry.computeVertexNormals();

  const group = new THREE.Group();
  const mesh = meshFromGeometry(geometry, 0xd98a62, [0, 0, radius * 0.55]);
  group.add(mesh);
  const { bindings } = toonifyObject(group, {
    gradientMap: style.gradientMap,
    inkColor: style.inkColor,
    inkThickness: style.inkThickness,
    modelScale: 1,
  });
  return { group, bindings, scale: 1, size: new THREE.Vector3(radius * 2, radius * 2, radius * 1.6) };
}

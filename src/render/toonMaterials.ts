import * as THREE from 'three';

/**
 * Toon material and ink outline helpers. The cartoon look is flat-shaded
 * MeshToonMaterial with a stepped gradient map, solar shadows and an inverted
 * hull ink outline drawn in the ink colour.
 */

export interface ToonMaterialOptions {
  color: THREE.ColorRepresentation;
  gradientMap: THREE.DataTexture;
  emissive?: THREE.ColorRepresentation;
  emissiveIntensity?: number;
  transparent?: boolean;
  opacity?: number;
  side?: THREE.Side;
}

export interface ToonMaterialBinding {
  material: THREE.MeshToonMaterial;
  baseColor: THREE.Color;
}

export function createToonGradientMap(steps: number): THREE.DataTexture {
  const count = Math.max(2, Math.floor(steps));
  const data = new Uint8Array(count * 4);
  for (let index = 0; index < count; index += 1) {
    // Darkest band still readable, top band full light.
    const value = Math.round(70 + (index / (count - 1)) * 185);
    data[index * 4] = value;
    data[index * 4 + 1] = value;
    data[index * 4 + 2] = value;
    data[index * 4 + 3] = 255;
  }
  const texture = new THREE.DataTexture(data, count, 1, THREE.RGBAFormat);
  texture.minFilter = THREE.NearestFilter;
  texture.magFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
}

export function toonMaterial(options: ToonMaterialOptions): THREE.MeshToonMaterial {
  const material = new THREE.MeshToonMaterial({
    color: options.color,
    gradientMap: options.gradientMap,
    transparent: options.transparent ?? false,
    opacity: options.opacity ?? 1,
    side: options.side ?? THREE.FrontSide,
  });
  // @types/three 0.170 lists flatShading only on MaterialParameters, while
  // the runtime Material keeps it as a selectable property.
  (material as unknown as { flatShading?: boolean }).flatShading = true;
  if (options.emissive !== undefined) {
    material.emissive = new THREE.Color(options.emissive);
    material.emissiveIntensity = options.emissiveIntensity ?? 1;
  }
  return material;
}

const OUTLINE_VERTEX_SHADER = /* glsl */ `
  uniform float thickness;
  void main() {
    vec3 inflated = position + normal * thickness;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(inflated, 1.0);
  }
`;

const OUTLINE_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 inkColor;
  void main() {
    gl_FragColor = vec4(inkColor, 1.0);
  }
`;

const outlineMaterialCache = new Map<string, THREE.ShaderMaterial>();

export function createOutlineMaterial(inkColor: THREE.ColorRepresentation, thickness: number): THREE.ShaderMaterial {
  const color = new THREE.Color(inkColor);
  const key = `${color.getHexString()}:${thickness.toFixed(4)}`;
  const cached = outlineMaterialCache.get(key);
  if (cached) return cached;
  const material = new THREE.ShaderMaterial({
    uniforms: {
      inkColor: { value: color },
      thickness: { value: thickness },
    },
    vertexShader: OUTLINE_VERTEX_SHADER,
    fragmentShader: OUTLINE_FRAGMENT_SHADER,
    side: THREE.BackSide,
  });
  outlineMaterialCache.set(key, material);
  return material;
}

export interface ToonifyOptions {
  gradientMap: THREE.DataTexture;
  inkColor: THREE.ColorRepresentation;
  /** Ink thickness in world units; converted to mesh-local units with `modelScale`. */
  inkThickness: number;
  modelScale: number;
  /** Optional colour override per material name (used for ore tints). */
  colorOverrides?: Readonly<Record<string, THREE.ColorRepresentation>>;
  castShadow?: boolean;
  receiveShadow?: boolean;
}

export interface ToonifyResult {
  bindings: ToonMaterialBinding[];
  outlineMeshes: THREE.Mesh[];
}

function sourceColor(material: THREE.Material): THREE.Color {
  const withColor = material as THREE.Material & { color?: THREE.Color };
  if (withColor.color instanceof THREE.Color) {
    return withColor.color.clone();
  }
  return new THREE.Color(0xffffff);
}

/**
 * Replaces every mesh material in `root` with flat-shaded toon materials and
 * adds an inverted-hull ink outline mesh as a child of each mesh. Geometry is
 * shared, not cloned.
 */
export function toonifyObject(root: THREE.Object3D, options: ToonifyOptions): ToonifyResult {
  const bindings: ToonMaterialBinding[] = [];
  const outlineMeshes: THREE.Mesh[] = [];
  const bindingsBySourceMaterial = new Map<string, THREE.MeshToonMaterial>();
  const outlineMaterial = createOutlineMaterial(
    options.inkColor,
    options.inkThickness / Math.max(0.0001, options.modelScale),
  );

  const meshes: THREE.Mesh[] = [];
  root.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      meshes.push(child as THREE.Mesh);
    }
  });

  for (const mesh of meshes) {
    const sourceMaterials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const converted = sourceMaterials.map((source) => {
      const cacheKey = `${source.uuid}:${source.name}`;
      const existing = bindingsBySourceMaterial.get(cacheKey);
      if (existing) return existing;

      const override = options.colorOverrides?.[source.name];
      const color = override !== undefined ? new THREE.Color(override) : sourceColor(source);
      const sourceWithEmissive = source as THREE.Material & {
        emissive?: THREE.Color;
        emissiveIntensity?: number;
      };
      const hasEmissive =
        sourceWithEmissive.emissive instanceof THREE.Color &&
        sourceWithEmissive.emissive.getHex() !== 0;
      const material = toonMaterial({
        color,
        gradientMap: options.gradientMap,
        emissive: hasEmissive ? sourceWithEmissive.emissive : undefined,
        emissiveIntensity: hasEmissive ? Math.min(1.5, sourceWithEmissive.emissiveIntensity ?? 1) : 0,
      });
      bindingsBySourceMaterial.set(cacheKey, material);
      bindings.push({ material, baseColor: material.color.clone() });
      return material;
    });

    mesh.material = Array.isArray(mesh.material) ? converted : converted[0]!;
    mesh.castShadow = options.castShadow ?? true;
    mesh.receiveShadow = options.receiveShadow ?? true;

    const outline = new THREE.Mesh(mesh.geometry, outlineMaterial);
    outline.name = `${mesh.name || 'mesh'}_ink`;
    outline.castShadow = false;
    outline.receiveShadow = false;
    outline.renderOrder = -1;
    mesh.add(outline);
    outlineMeshes.push(outline);
  }

  return { bindings, outlineMeshes };
}

export function applyFlash(bindings: readonly ToonMaterialBinding[], flashColor: THREE.Color, intensity: number): void {
  if (bindings.length === 0) return;
  const clamped = Math.max(0, Math.min(1, intensity));
  for (const binding of bindings) {
    binding.material.color.copy(binding.baseColor).lerp(flashColor, clamped);
  }
}

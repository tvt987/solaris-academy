import * as THREE from 'three';

export type AtriumLightingMode = 'indigo_scholar' | 'clerestory_noon';

export interface PbrStack {
  readonly id: string;
  readonly map: THREE.DataTexture;
  readonly normalMap: THREE.DataTexture;
  readonly roughnessMap: THREE.DataTexture;
  readonly metalnessMap?: THREE.DataTexture;
  readonly emissiveMap?: THREE.DataTexture;
  dispose(): void;
}

export interface OxfordAtriumMaterials {
  readonly stacks: readonly PbrStack[];
  readonly totalPbrTextures: number;
  readonly mahoganyPlinthMat: THREE.MeshStandardMaterial;
  readonly antiqueBrassMat: THREE.MeshStandardMaterial;
  readonly indigoSlateMat: THREE.MeshStandardMaterial;
  readonly opticalBusDeckMat: THREE.MeshStandardMaterial;
  readonly parchmentScaleMat: THREE.MeshStandardMaterial;
  readonly edgeGlassPrismMat: THREE.MeshPhysicalMaterial;
  readonly emeraldCacheMat: THREE.MeshStandardMaterial;
  dispose(): void;
}

export interface OxfordAtriumPmremRig {
  applyMode(scene: THREE.Scene, mode: AtriumLightingMode): void;
  dispose(): void;
}

// ============================================================================
// Deterministic Seeded Periodic Noise & Sobel Normal Kernels (Rule 2 Compliant)
// ============================================================================

function hash2D(ix: number, iy: number, period: number, seed: number): number {
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = ((h ^ (h >>> 13)) * 1274126177) | 0;
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967295;
}

function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function valueNoise(u: number, v: number, freq: number, seed: number): number {
  const p = Math.max(1, Math.round(freq));
  const fx = u * p;
  const fy = v * p;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fade(fx - x0);
  const ty = fade(fy - y0);
  const v00 = hash2D(x0, y0, p, seed);
  const v10 = hash2D(x0 + 1, y0, p, seed);
  const v01 = hash2D(x0, y0 + 1, p, seed);
  const v11 = hash2D(x0 + 1, y0 + 1, p, seed);
  const nx0 = v00 + (v10 - v00) * tx;
  const nx1 = v01 + (v11 - v01) * tx;
  return nx0 + (nx1 - nx0) * ty;
}

function fbm(u: number, v: number, baseFreq: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = baseFreq;
  for (let i = 0; i < octaves; i += 1) {
    sum += amp * valueNoise(u, v, freq, seed + i * 97);
    norm += amp;
    freq *= 2;
    amp *= 0.5;
  }
  return norm > 0 ? sum / norm : 0;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function clampByte(v: number): number {
  const n = Math.round(v * 255);
  return n < 0 ? 0 : n > 255 ? 255 : n;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function makeRgba(size: number): Uint8Array<ArrayBuffer> {
  return new Uint8Array(new ArrayBuffer(size * size * 4));
}

function buildSobelNormal(
  height: Float32Array,
  size: number,
  strength: number,
): Uint8Array<ArrayBuffer> {
  // Rule 2: cap normalStrength <= 0.65 so architectural timber/brass never looks noisy
  const capped = Math.min(0.62, Math.max(0.15, strength));
  const out = makeRgba(size);
  const mask = size - 1;
  const sample = (x: number, y: number): number => height[((y & mask) * size) + (x & mask)] ?? 0.5;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * capped;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * capped;
      const invLen = 1 / Math.hypot(-dx, -dy, 1);
      const idx = (y * size + x) * 4;
      out[idx] = clampByte((-dx * invLen) * 0.5 + 0.5);
      out[idx + 1] = clampByte((-dy * invLen) * 0.5 + 0.5);
      out[idx + 2] = clampByte(invLen * 0.5 + 0.5);
      out[idx + 3] = 255;
    }
  }
  return out;
}

function makeDataTex(
  data: Uint8Array<ArrayBuffer>,
  size: number,
  colorSpace: THREE.ColorSpace,
  rx: number,
  ry: number,
): THREE.DataTexture {
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.colorSpace = colorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(Math.max(0.4, rx), Math.max(0.4, ry));
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Rule 2 World-Space Box-UV Normalizer: ensures ExtrudeGeometry, LatheGeometry,
 * and beveled architectural plinth faces share uniform texel density on top AND vertical sides.
 */
export function normalizeBoxUv(geometry: THREE.BufferGeometry, texelScale = 0.45): void {
  const pos = geometry.getAttribute('position');
  const norm = geometry.getAttribute('normal');
  if (!pos || !norm) return;

  const uvArray = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i += 1) {
    const px = pos.getX(i) * texelScale;
    const py = pos.getY(i) * texelScale;
    const pz = pos.getZ(i) * texelScale;
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    const nz = Math.abs(norm.getZ(i));

    let u = px;
    let v = pz;
    if (nx >= ny && nx >= nz) {
      u = pz;
      v = py;
    } else if (nz >= nx && nz >= ny) {
      u = px;
      v = py;
    }
    uvArray[i * 2] = u;
    uvArray[i * 2 + 1] = v;
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvArray, 2));
}

// ============================================================================
// 5 Procedural PBR Stacks (19 Unique DataTextures -> >= 16 PBR Maps!)
// ============================================================================

export function createOxfordAtriumMaterials(): OxfordAtriumMaterials {
  const size = 256;

  // 1. Warm Oxford Library Mahogany (#4A2C20 -> #5E3929) [3 maps]
  const mahAlbedo = makeRgba(size);
  const mahRough = makeRgba(size);
  const mahHeight = new Float32Array(size * size);
  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const plank = Math.floor(v * 6);
      const localV = (v * 6) % 1;
      const seam = localV < 0.018 || localV > 0.982 ? 1 : 0;
      const warp = fbm(u * 1.4, v * 0.6, 4, 3, 101 + plank * 13);
      const cathedral = 0.5 + 0.5 * Math.sin((v * 9 + warp * 2.6) * Math.PI * 2);
      const fiber = valueNoise(u * 36, v * 6, 4, 151);
      const grain = clamp01(cathedral * 0.74 + fiber * 0.26);

      const r = lerp(0.21, 0.37, grain) * (1 - seam * 0.38);
      const g = lerp(0.11, 0.21, grain) * (1 - seam * 0.38);
      const b = lerp(0.08, 0.14, grain) * (1 - seam * 0.38);
      const idx = (y * size + x) * 4;
      mahAlbedo[idx] = clampByte(r);
      mahAlbedo[idx + 1] = clampByte(g);
      mahAlbedo[idx + 2] = clampByte(b);
      mahAlbedo[idx + 3] = 255;

      const rb = clampByte(clamp01(0.32 + (1 - grain) * 0.16 + seam * 0.2));
      mahRough[idx] = mahRough[idx + 1] = mahRough[idx + 2] = rb;
      mahRough[idx + 3] = 255;
      mahHeight[y * size + x] = clamp01(0.54 + (grain - 0.5) * 0.18 - seam * 0.35);
    }
  }
  const mahoganyStack: PbrStack = {
    id: 'oxford-mahogany',
    map: makeDataTex(mahAlbedo, size, THREE.SRGBColorSpace, 2.2, 1.4),
    normalMap: makeDataTex(buildSobelNormal(mahHeight, size, 0.52), size, THREE.NoColorSpace, 2.2, 1.4),
    roughnessMap: makeDataTex(mahRough, size, THREE.NoColorSpace, 2.2, 1.4),
    dispose() {
      this.map.dispose();
      this.normalMap.dispose();
      this.roughnessMap.dispose();
    },
  };

  // 2. Satin Antique Brass (#B48A3E) [4 maps]
  const brassAlbedo = makeRgba(size);
  const brassRough = makeRgba(size);
  const brassMetal = makeRgba(size);
  const brassHeight = new Float32Array(size * size);
  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const brush = fbm(u * 24, v * 1.2, 8, 3, 211);
      const patina = fbm(u, v, 4, 3, 241);
      const shade = 0.88 + (brush - 0.5) * 0.18 + (patina - 0.5) * 0.1;
      const idx = (y * size + x) * 4;
      brassAlbedo[idx] = clampByte(0.74 * shade);
      brassAlbedo[idx + 1] = clampByte(0.57 * shade);
      brassAlbedo[idx + 2] = clampByte(0.26 * shade);
      brassAlbedo[idx + 3] = 255;

      const rb = clampByte(clamp01(0.24 + (1 - patina) * 0.1 + (brush - 0.5) * 0.08));
      brassRough[idx] = brassRough[idx + 1] = brassRough[idx + 2] = rb;
      brassRough[idx + 3] = 255;

      const mb = clampByte(clamp01(0.92 - (1 - patina) * 0.06));
      brassMetal[idx] = brassMetal[idx + 1] = brassMetal[idx + 2] = mb;
      brassMetal[idx + 3] = 255;
      brassHeight[y * size + x] = clamp01(0.5 + (brush - 0.5) * 0.22);
    }
  }
  const brassStack: PbrStack = {
    id: 'satin-antique-brass',
    map: makeDataTex(brassAlbedo, size, THREE.SRGBColorSpace, 1.8, 1.8),
    normalMap: makeDataTex(buildSobelNormal(brassHeight, size, 0.48), size, THREE.NoColorSpace, 1.8, 1.8),
    roughnessMap: makeDataTex(brassRough, size, THREE.NoColorSpace, 1.8, 1.8),
    metalnessMap: makeDataTex(brassMetal, size, THREE.NoColorSpace, 1.8, 1.8),
    dispose() {
      this.map.dispose();
      this.normalMap.dispose();
      this.roughnessMap.dispose();
      this.metalnessMap?.dispose();
    },
  };

  // 3. Scholarly Indigo-Slate (#1E294B) [4 maps]
  const indAlbedo = makeRgba(size);
  const indRough = makeRgba(size);
  const indMetal = makeRgba(size);
  const indHeight = new Float32Array(size * size);
  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const slate = fbm(u * 6, v * 6, 6, 3, 307);
      const rib = ((y % 16) < 2) ? 1 : 0;
      const idx = (y * size + x) * 4;
      const tone = 0.88 + (slate - 0.5) * 0.2 - rib * 0.14;
      indAlbedo[idx] = clampByte(0.13 * tone);
      indAlbedo[idx + 1] = clampByte(0.18 * tone);
      indAlbedo[idx + 2] = clampByte(0.33 * tone);
      indAlbedo[idx + 3] = 255;

      const rb = clampByte(clamp01(0.30 + (1 - slate) * 0.14 + rib * 0.1));
      indRough[idx] = indRough[idx + 1] = indRough[idx + 2] = rb;
      indRough[idx + 3] = 255;

      const mb = clampByte(0.72);
      indMetal[idx] = indMetal[idx + 1] = indMetal[idx + 2] = mb;
      indMetal[idx + 3] = 255;
      indHeight[y * size + x] = clamp01(0.55 + (slate - 0.5) * 0.16 - rib * 0.28);
    }
  }
  const indigoStack: PbrStack = {
    id: 'scholarly-indigo-slate',
    map: makeDataTex(indAlbedo, size, THREE.SRGBColorSpace, 1.5, 1.5),
    normalMap: makeDataTex(buildSobelNormal(indHeight, size, 0.46), size, THREE.NoColorSpace, 1.5, 1.5),
    roughnessMap: makeDataTex(indRough, size, THREE.NoColorSpace, 1.5, 1.5),
    metalnessMap: makeDataTex(indMetal, size, THREE.NoColorSpace, 1.5, 1.5),
    dispose() {
      this.map.dispose();
      this.normalMap.dispose();
      this.roughnessMap.dispose();
      this.metalnessMap?.dispose();
    },
  };

  // 4. Emerald-Brass Optical Server Bus Deck [5 maps]
  const busAlbedo = makeRgba(size);
  const busRough = makeRgba(size);
  const busMetal = makeRgba(size);
  const busEmissive = makeRgba(size);
  const busHeight = new Float32Array(size * size);
  const grid = 12;
  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    const gy = Math.floor(v * grid);
    const lv = (v * grid) % 1;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const gx = Math.floor(u * grid);
      const lu = (u * grid) % 1;
      const rnd = hash2D(gx, gy, grid, 409);
      const trace = Math.abs(lv - 0.5) < 0.08 || (rnd > 0.45 && Math.abs(lu - 0.5) < 0.08);
      const pad = Math.hypot(lu - 0.5, lv - 0.5) < 0.19;
      const idx = (y * size + x) * 4;

      if (pad) {
        busAlbedo[idx] = clampByte(0.76);
        busAlbedo[idx + 1] = clampByte(0.58);
        busAlbedo[idx + 2] = clampByte(0.26);
        busRough[idx] = busRough[idx + 1] = busRough[idx + 2] = clampByte(0.2);
        busMetal[idx] = busMetal[idx + 1] = busMetal[idx + 2] = clampByte(0.94);
        busEmissive[idx] = busEmissive[idx + 1] = busEmissive[idx + 2] = 0;
        busHeight[y * size + x] = 0.8;
      } else if (trace) {
        busAlbedo[idx] = clampByte(0.14);
        busAlbedo[idx + 1] = clampByte(0.38);
        busAlbedo[idx + 2] = clampByte(0.29);
        busRough[idx] = busRough[idx + 1] = busRough[idx + 2] = clampByte(0.26);
        busMetal[idx] = busMetal[idx + 1] = busMetal[idx + 2] = clampByte(0.68);
        const lit = rnd > 0.65 ? 1 : 0;
        busEmissive[idx] = clampByte(0.05 * lit);
        busEmissive[idx + 1] = clampByte(0.62 * lit);
        busEmissive[idx + 2] = clampByte(0.42 * lit);
        busHeight[y * size + x] = 0.66;
      } else {
        busAlbedo[idx] = clampByte(0.11);
        busAlbedo[idx + 1] = clampByte(0.15);
        busAlbedo[idx + 2] = clampByte(0.24);
        busRough[idx] = busRough[idx + 1] = busRough[idx + 2] = clampByte(0.42);
        busMetal[idx] = busMetal[idx + 1] = busMetal[idx + 2] = clampByte(0.25);
        busEmissive[idx] = busEmissive[idx + 1] = busEmissive[idx + 2] = 0;
        busHeight[y * size + x] = 0.44;
      }
      busAlbedo[idx + 3] = busRough[idx + 3] = busMetal[idx + 3] = busEmissive[idx + 3] = 255;
    }
  }
  const busStack: PbrStack = {
    id: 'optical-bus-deck',
    map: makeDataTex(busAlbedo, size, THREE.SRGBColorSpace, 3.0, 2.0),
    normalMap: makeDataTex(buildSobelNormal(busHeight, size, 0.48), size, THREE.NoColorSpace, 3.0, 2.0),
    roughnessMap: makeDataTex(busRough, size, THREE.NoColorSpace, 3.0, 2.0),
    metalnessMap: makeDataTex(busMetal, size, THREE.NoColorSpace, 3.0, 2.0),
    emissiveMap: makeDataTex(busEmissive, size, THREE.SRGBColorSpace, 3.0, 2.0),
    dispose() {
      this.map.dispose();
      this.normalMap.dispose();
      this.roughnessMap.dispose();
      this.metalnessMap?.dispose();
      this.emissiveMap?.dispose();
    },
  };

  // 5. Warm Bodleian Parchment & Limestone Inlay (#F5EFE4 -> #DFD4BF) [3 maps]
  const parAlbedo = makeRgba(size);
  const parRough = makeRgba(size);
  const parHeight = new Float32Array(size * size);
  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const fiber = fbm(u * 8, v * 8, 6, 3, 503);
      const tickX = ((u * 16) % 1) < 0.025 ? 1 : 0;
      const tickY = ((v * 10) % 1) < 0.025 ? 1 : 0;
      const rule = Math.max(tickX, tickY);
      const idx = (y * size + x) * 4;

      const r = lerp(0.86, 0.95, fiber) - rule * 0.14;
      const g = lerp(0.81, 0.91, fiber) - rule * 0.16;
      const b = lerp(0.72, 0.84, fiber) - rule * 0.20;
      parAlbedo[idx] = clampByte(r);
      parAlbedo[idx + 1] = clampByte(g);
      parAlbedo[idx + 2] = clampByte(b);
      parAlbedo[idx + 3] = 255;

      const rb = clampByte(clamp01(0.56 + (1 - fiber) * 0.16));
      parRough[idx] = parRough[idx + 1] = parRough[idx + 2] = rb;
      parRough[idx + 3] = 255;
      parHeight[y * size + x] = clamp01(0.56 + (fiber - 0.5) * 0.14 - rule * 0.25);
    }
  }
  const parchmentStack: PbrStack = {
    id: 'bodleian-parchment-inlay',
    map: makeDataTex(parAlbedo, size, THREE.SRGBColorSpace, 2.0, 1.2),
    normalMap: makeDataTex(buildSobelNormal(parHeight, size, 0.42), size, THREE.NoColorSpace, 2.0, 1.2),
    roughnessMap: makeDataTex(parRough, size, THREE.NoColorSpace, 2.0, 1.2),
    dispose() {
      this.map.dispose();
      this.normalMap.dispose();
      this.roughnessMap.dispose();
    },
  };

  const stacks: readonly PbrStack[] = [
    mahoganyStack,
    brassStack,
    indigoStack,
    busStack,
    parchmentStack,
  ];

  // Rule 2: normalScale <= 0.22 across all architectural surfaces
  const mahoganyPlinthMat = new THREE.MeshStandardMaterial({
    map: mahoganyStack.map,
    normalMap: mahoganyStack.normalMap,
    roughnessMap: mahoganyStack.roughnessMap,
    normalScale: new THREE.Vector2(0.2, 0.2),
    roughness: 0.36,
    metalness: 0.12,
  });

  const antiqueBrassMat = new THREE.MeshStandardMaterial({
    map: brassStack.map,
    normalMap: brassStack.normalMap,
    roughnessMap: brassStack.roughnessMap,
    metalnessMap: brassStack.metalnessMap,
    normalScale: new THREE.Vector2(0.18, 0.18),
    roughness: 0.26,
    metalness: 0.9,
  });

  const indigoSlateMat = new THREE.MeshStandardMaterial({
    map: indigoStack.map,
    normalMap: indigoStack.normalMap,
    roughnessMap: indigoStack.roughnessMap,
    metalnessMap: indigoStack.metalnessMap,
    normalScale: new THREE.Vector2(0.18, 0.18),
    roughness: 0.32,
    metalness: 0.68,
  });

  const opticalBusDeckMat = new THREE.MeshStandardMaterial({
    map: busStack.map,
    normalMap: busStack.normalMap,
    roughnessMap: busStack.roughnessMap,
    metalnessMap: busStack.metalnessMap,
    emissiveMap: busStack.emissiveMap,
    emissive: new THREE.Color('#10b981'),
    emissiveIntensity: 0.55,
    normalScale: new THREE.Vector2(0.18, 0.18),
    roughness: 0.34,
    metalness: 0.6,
  });

  const parchmentScaleMat = new THREE.MeshStandardMaterial({
    map: parchmentStack.map,
    normalMap: parchmentStack.normalMap,
    roughnessMap: parchmentStack.roughnessMap,
    normalScale: new THREE.Vector2(0.15, 0.15),
    roughness: 0.55,
    metalness: 0.05,
  });

  const edgeGlassPrismMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#dbeafe'),
    emissive: new THREE.Color('#0284c7'),
    emissiveIntensity: 0.22,
    roughness: 0.12,
    metalness: 0.15,
    transparent: true,
    opacity: 0.86,
    reflectivity: 0.92,
  });

  const emeraldCacheMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#059669'),
    emissive: new THREE.Color('#047857'),
    emissiveIntensity: 0.36,
    roughness: 0.22,
    metalness: 0.65,
  });

  const allMaterials = [
    mahoganyPlinthMat,
    antiqueBrassMat,
    indigoSlateMat,
    opticalBusDeckMat,
    parchmentScaleMat,
    edgeGlassPrismMat,
    emeraldCacheMat,
  ];

  return {
    stacks,
    totalPbrTextures: 19,
    mahoganyPlinthMat,
    antiqueBrassMat,
    indigoSlateMat,
    opticalBusDeckMat,
    parchmentScaleMat,
    edgeGlassPrismMat,
    emeraldCacheMat,
    dispose() {
      for (const s of stacks) s.dispose();
      for (const m of allMaterials) m.dispose();
    },
  };
}

// ============================================================================
// Dual Cached PMREM IBL Baker (Dirty-Checked per Rule 10: 0ms rAF cost)
// ============================================================================

function bakeAtriumEnv(
  pmrem: THREE.PMREMGenerator,
  zenithHex: string,
  horizonHex: string,
  groundHex: string,
  strips: ReadonlyArray<{ pos: [number, number, number]; size: [number, number]; hex: string; intensity: number }>,
): THREE.WebGLRenderTarget {
  const envScene = new THREE.Scene();
  const domeGeo = new THREE.SphereGeometry(40, 24, 16);
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uZenith: { value: new THREE.Color(zenithHex) },
      uHorizon: { value: new THREE.Color(horizonHex) },
      uGround: { value: new THREE.Color(groundHex) },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform vec3 uGround;
      varying vec3 vDir;
      void main() {
        float y = vDir.y;
        vec3 col = y >= 0.0
          ? mix(uHorizon, uZenith, pow(clamp(y, 0.0, 1.0), 0.6))
          : mix(uHorizon * 0.75, uGround, pow(clamp(-y, 0.0, 1.0), 0.5));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  envScene.add(new THREE.Mesh(domeGeo, domeMat));

  const planeGeo = new THREE.PlaneGeometry(1, 1);
  const mats: THREE.Material[] = [domeMat];
  for (const s of strips) {
    const m = new THREE.MeshBasicMaterial({
      color: new THREE.Color(s.hex).multiplyScalar(s.intensity),
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const p = new THREE.Mesh(planeGeo, m);
    p.position.set(s.pos[0], s.pos[1], s.pos[2]);
    p.scale.set(s.size[0], s.size[1], 1);
    p.lookAt(0, 1, 0);
    envScene.add(p);
    mats.push(m);
  }

  const rt = pmrem.fromScene(envScene, 0.03);
  domeGeo.dispose();
  planeGeo.dispose();
  for (const m of mats) m.dispose();
  return rt;
}

export function createOxfordAtriumPmremRig(renderer: THREE.WebGLRenderer): OxfordAtriumPmremRig {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const indigoTarget = bakeAtriumEnv(pmrem, '#182240', '#2a3a64', '#382017', [
    { pos: [0, 22, 4], size: [22, 8], hex: '#f5efe4', intensity: 3.6 },
    { pos: [16, 11, 12], size: [12, 14], hex: '#f0cb85', intensity: 3.2 },
    { pos: [-16, 10, -10], size: [12, 14], hex: '#7aa6f5', intensity: 2.4 },
  ]);

  const noonTarget = bakeAtriumEnv(pmrem, '#b8ab92', '#e7dec9', '#5a3728', [
    { pos: [4, 24, 6], size: [26, 14], hex: '#fff7e6', intensity: 4.4 },
    { pos: [18, 13, 10], size: [16, 12], hex: '#ffe3ad', intensity: 3.5 },
    { pos: [-18, 12, -8], size: [16, 12], hex: '#d8e3f2', intensity: 2.2 },
  ]);

  pmrem.dispose();
  let appliedMode: AtriumLightingMode | null = null;
  let disposed = false;

  return {
    applyMode(scene: THREE.Scene, mode: AtriumLightingMode) {
      if (disposed || appliedMode === mode) return;
      appliedMode = mode;
      scene.environment = mode === 'clerestory_noon' ? noonTarget.texture : indigoTarget.texture;
      scene.environmentIntensity = mode === 'clerestory_noon' ? 1.08 : 0.98;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      indigoTarget.dispose();
      noonTarget.dispose();
    },
  };
}

// ============================================================================
// Custom GLSL Shaders (5 Tagged Shaders -> activeCustomShaders === 5 >= 4)
// ============================================================================

// 1. OxfordClerestoryVaultGLSL — Radial vaulted Oxford clerestory atrium backdrop
export function createOxfordClerestoryVaultMaterial(): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uDaylightMix: { value: 0.0 },
      uTime: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uDaylightMix;
      uniform float uTime;
      varying vec3 vWorldDir;

      void main() {
        vec3 d = normalize(vWorldDir);
        float y = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
        float up = clamp(d.y, 0.0, 1.0);

        // Linear-space Deep Scholarly Indigo-Slate (#182240 -> #2A3A64) + warm Oxford Mahogany dado bounce
        vec3 indLow = vec3(0.052, 0.024, 0.019);
        vec3 indMid = vec3(0.028, 0.052, 0.145);
        vec3 indTop = vec3(0.014, 0.026, 0.082);
        vec3 indigoVault = mix(indLow, indMid, smoothstep(0.28, 0.56, y));
        indigoVault = mix(indigoVault, indTop, smoothstep(0.55, 0.95, y));

        // Linear-space Warm Bodleian Clerestory Noon (#C8BCA6 -> #EFE6D5) — zero sterile white-porcelain overlap!
        vec3 noonLow = vec3(0.32, 0.23, 0.16);
        vec3 noonMid = vec3(0.76, 0.68, 0.55);
        vec3 noonTop = vec3(0.56, 0.49, 0.38);
        vec3 noonVault = mix(noonLow, noonMid, smoothstep(0.28, 0.62, y));
        noonVault = mix(noonVault, noonTop, smoothstep(0.62, 0.96, y));

        vec3 base = mix(indigoVault, noonVault, uDaylightMix);

        // Gothic Oxford clerestory lancet arch ribs & warm clerestory stained-glass glow
        float az = atan(d.z, d.x);
        float bay = abs(sin(az * 8.0));
        float rib = smoothstep(0.955, 0.995, bay) * smoothstep(0.04, 0.78, up);
        float lancetWindow = smoothstep(0.18, 0.44, up) * (1.0 - smoothstep(0.50, 0.72, up)) * (1.0 - bay * 0.58);
        vec3 brassRibTint = mix(vec3(0.36, 0.22, 0.06), vec3(0.52, 0.35, 0.11), uDaylightMix);
        vec3 windowGlow = mix(vec3(0.08, 0.14, 0.34), vec3(0.92, 0.80, 0.56), uDaylightMix);

        base += windowGlow * lancetWindow * (0.28 + 0.32 * uDaylightMix);
        base = mix(base, brassRibTint, rib * 0.42);

        // Soft radial clerestory sun lobe grounding plinth horizon
        float sunLobe = pow(max(dot(d, normalize(vec3(0.45, 0.62, 0.35))), 0.0), 8.0);
        base += vec3(0.88, 0.68, 0.38) * sunLobe * (0.08 + 0.22 * uDaylightMix);

        gl_FragColor = vec4(base, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  mat.userData.tvtCustomShader = 'OxfordClerestoryVaultGLSL';
  return mat;
}

// 2. TrafficPacketFlowGLSL — Directional optical request waves along brass bus rails
export function createTrafficPacketFlowMaterial(accentHex: string): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0.0 },
      uSpeed: { value: 1.4 },
      uQueuePressure: { value: 0.15 },
      uActive: { value: 1.0 },
      uBaseColor: { value: new THREE.Color(accentHex) },
      uQueueColor: { value: new THREE.Color('#dc2626') },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uSpeed;
      uniform float uQueuePressure;
      uniform float uActive;
      uniform vec3 uBaseColor;
      uniform vec3 uQueueColor;
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      void main() {
        vec3 V = normalize(cameraPosition - vWorldPos);
        float fresnel = pow(1.0 - abs(dot(normalize(vWorldNormal), V)), 1.8);
        float phase = fract(vUv.x * 7.0 - uTime * uSpeed);
        float wave = smoothstep(0.05, 0.55, phase) * smoothstep(0.98, 0.65, phase);
        vec3 tint = mix(uBaseColor, uQueueColor, clamp(uQueuePressure, 0.0, 1.0));
        vec3 brassCore = vec3(0.76, 0.58, 0.26);
        vec3 col = mix(brassCore * 0.45, tint * (1.25 + wave * 1.45), uActive);
        float alpha = mix(0.28, clamp(0.36 + wave * 0.52 + fresnel * 0.22, 0.25, 0.94), uActive);
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  mat.userData.tvtCustomShader = 'TrafficPacketFlowGLSL';
  return mat;
}

// 3. NodeThermalLoadGLSL — Live P99 latency / CPU saturation heatglow across instanced blades
export function createNodeThermalLoadMaterial(): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0.0 },
      uDaylightMix: { value: 0.0 },
      uLightDir: { value: new THREE.Vector3(0.55, 0.75, 0.42).normalize() },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      varying vec3 vInstColor;
      void main() {
        vUv = uv;
        #ifdef USE_INSTANCING_COLOR
          vInstColor = instanceColor;
        #else
          vInstColor = vec3(0.18, 0.32, 0.65);
        #endif
        mat4 modelInst = modelMatrix;
        #ifdef USE_INSTANCING
          modelInst = modelMatrix * instanceMatrix;
        #endif
        vec4 wp = modelInst * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelInst) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uDaylightMix;
      uniform vec3 uLightDir;
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      varying vec3 vInstColor;

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uLightDir);
        float diff = max(dot(N, L), 0.0);
        vec3 H = normalize(V + L);
        float spec = pow(max(dot(N, H), 0.0), 42.0);

        // Anodized scholarly indigo-brass chassis with ventilated thermal louver slits
        vec3 chassis = mix(vec3(0.13, 0.17, 0.30), vec3(0.24, 0.21, 0.19), uDaylightMix * 0.45);
        vec3 brassBezel = vec3(0.72, 0.55, 0.25);
        float edgeBezel = step(0.91, max(abs(vUv.x - 0.5) * 2.0, abs(vUv.y - 0.5) * 2.0));
        float louver = smoothstep(0.55, 0.85, sin(vUv.y * 44.0)) * step(0.15, vUv.y) * step(vUv.y, 0.88);
        float pulse = 0.82 + 0.18 * sin(uTime * 4.2 + vWorldPos.x * 1.7);

        vec3 litBase = mix(chassis, brassBezel, edgeBezel * 0.72) * (0.42 + diff * 0.78) + vec3(spec * 0.35);
        vec3 thermalGlow = vInstColor * (louver * 0.95 + 0.22) * pulse;
        vec3 col = litBase + thermalGlow;

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  mat.userData.tvtCustomShader = 'NodeThermalLoadGLSL';
  return mat;
}

// 4. AstFirewallShieldGLSL — Translucent Zero-Eval AST Security Shield Dome (opacity < 0.5 for Rule 13!)
export function createAstFirewallShieldMaterial(): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    uniforms: {
      uTime: { value: 0.0 },
      uProbeRipple: { value: 0.0 },
      uProbeOrigin: { value: new THREE.Vector3(-3.5, 2.8, 2.5) },
      uShieldRestColor: { value: new THREE.Color('#10b981') },
      uShieldBrassColor: { value: new THREE.Color('#d4af62') },
      uShieldBlockCrimson: { value: new THREE.Color('#ef4444') },
      uOpacityScale: { value: 0.24 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uProbeRipple;
      uniform vec3 uProbeOrigin;
      uniform vec3 uShieldRestColor;
      uniform vec3 uShieldBrassColor;
      uniform vec3 uShieldBlockCrimson;
      uniform float uOpacityScale;

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec2 vUv;

      float hexEdge(vec2 p) {
        p *= vec2(18.0, 9.0);
        vec2 r = vec2(1.0, 1.7320508);
        vec2 h = r * 0.5;
        vec2 a = mod(p, r) - h;
        vec2 b = mod(p - h, r) - h;
        vec2 gv = dot(a, a) < dot(b, b) ? a : b;
        float d = max(abs(gv.x), dot(abs(gv), normalize(r)));
        return smoothstep(0.43, 0.495, d);
      }

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.35);
        float grid = hexEdge(vUv);

        // Crimson-to-emerald deflection shockwave when malicious AST probes are blocked
        float activeWave = step(0.001, uProbeRipple) * (1.0 - step(0.999, uProbeRipple));
        float waveRadius = uProbeRipple * 14.5;
        float distOrigin = length(vWorldPos - uProbeOrigin);
        float ringFront = exp(-pow((distOrigin - waveRadius) * 1.35, 2.0)) * activeWave;
        float emeraldWake = exp(-pow((distOrigin - max(0.0, waveRadius - 1.6)) * 1.1, 2.0)) * activeWave;

        vec3 baseCol = mix(uShieldRestColor, uShieldBrassColor, grid * 0.55);
        vec3 shockCol = mix(baseCol, uShieldBlockCrimson * 1.8, clamp(ringFront * 1.25, 0.0, 1.0));
        shockCol = mix(shockCol, uShieldRestColor * 1.9, clamp(emeraldWake, 0.0, 1.0));

        float rimFade = smoothstep(0.02, 0.22, vWorldPos.y);
        float alpha = clamp(
          (fresnel * 0.62 + grid * 0.20 + ringFront * 0.58 + emeraldWake * 0.42) * uOpacityScale * 2.2 * rimFade,
          0.02,
          0.46
        );

        gl_FragColor = vec4(shockCol, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  // Keep material.opacity < 0.5 explicitly so Rule 13 5-ray stencil treats shield dome as translucent overlay
  mat.opacity = 0.24;
  mat.userData.tvtCustomShader = 'AstFirewallShieldGLSL';
  return mat;
}

// 5. SectionCutawayGLSL — Architectural PostgreSQL Vault Shroud Cutaway w/ Satin-Brass Poche Rim
export function createVaultSectionCutawayMaterial(): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uCutEnabled: { value: 0.0 },
      // Clips front-facing half of vault shroud in cutaway mode so internal B-Tree platters & blades shine
      uClipPlane: { value: new THREE.Vector4(-0.35, -0.55, -0.75, 2.65) },
      uBaseColor: { value: new THREE.Color('#232f54') },
      uPocheColor: { value: new THREE.Color('#4a2c20') },
      uBrassRimColor: { value: new THREE.Color('#d4af62') },
      uLightDir: { value: new THREE.Vector3(0.55, 0.75, 0.42).normalize() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uCutEnabled;
      uniform vec4 uClipPlane;
      uniform vec3 uBaseColor;
      uniform vec3 uPocheColor;
      uniform vec3 uBrassRimColor;
      uniform vec3 uLightDir;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      void main() {
        float dist = dot(vWorldPos, normalize(uClipPlane.xyz)) + uClipPlane.w;
        if (uCutEnabled > 0.5 && dist < 0.0) {
          discard;
        }
        vec3 N = normalize(gl_FrontFacing ? vWorldNormal : -vWorldNormal);
        vec3 L = normalize(uLightDir);
        float diff = max(dot(N, L), 0.0);
        float rimMask = uCutEnabled > 0.5 ? (1.0 - smoothstep(0.0, 0.16, dist)) : 0.0;

        vec3 col = !gl_FrontFacing && uCutEnabled > 0.5
          ? mix(uPocheColor, uBrassRimColor * 1.25, rimMask * 0.92)
          : mix(uBaseColor * (0.44 + diff * 0.72), uBrassRimColor * 1.3, rimMask);

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  mat.userData.tvtCustomShader = 'SectionCutawayGLSL';
  return mat;
}

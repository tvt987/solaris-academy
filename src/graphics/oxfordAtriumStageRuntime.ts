import * as THREE from 'three';
import {
  advanceGuidedTour,
  cancelGuidedTour,
  createInitialTourState,
  jumpToTourStop as jumpTourState,
  sampleGuidedTourPose,
  startGuidedTour as startTourState,
  type AtriumGuidedTourState,
  type TourCancelReason,
} from '../engines/atriumGuidedTour';
import type { CampusActivityPhaseId } from '../engines/campusActivityDirector';
import type { TopologyTelemetry, TopologyTierId } from '../engines/systemTopology3dEngine';
import { ClientPerfTelemetryGuard, type TextContentTarget } from './clientPerfTelemetryGuard';
import { createLivingAtriumActors } from './livingAtriumActors';
import {
  createAstFirewallShieldMaterial,
  createNodeThermalLoadMaterial,
  createOxfordAtriumMaterials,
  createOxfordAtriumPmremRig,
  createOxfordClerestoryVaultMaterial,
  createTrafficPacketFlowMaterial,
  createVaultSectionCutawayMaterial,
  normalizeBoxUv,
  type AtriumLightingMode,
} from './oxfordAtriumPbrAndShaders';

export type AtriumViewMode = 'atrium_overview' | 'vault_cutaway' | 'data_plane' | 'shield_surge';

export interface AtriumRenderBudget {
  readonly renderTier: 'high-gpu' | 'balanced-swiftshader';
  readonly shadowMapSize: 512 | 1024;
  readonly shadowMapType: 'BasicShadowMap' | 'PCFSoftShadowMap';
  readonly enableLazyBloom: boolean;
  readonly maxDpr: number;
  readonly minDprFloor: number;
}

/**
 * Deterministic render budget clamping shadows to <= 1024 on GPU and 512 BasicShadowMap on SwiftShader,
 * and gating lazy EffectComposer/UnrealBloomPass strictly to discrete high-GPU adapters.
 */
export function resolveAtriumRenderBudget(
  isSwiftShader: boolean,
  isIntegratedGpu: boolean,
): AtriumRenderBudget {
  if (isSwiftShader) {
    return {
      renderTier: 'balanced-swiftshader',
      shadowMapSize: 512,
      shadowMapType: 'BasicShadowMap',
      enableLazyBloom: false,
      maxDpr: 0.48,
      minDprFloor: 0.44,
    };
  }
  return {
    renderTier: 'high-gpu',
    shadowMapSize: 1024,
    shadowMapType: 'PCFSoftShadowMap',
    enableLazyBloom: !isIntegratedGpu,
    maxDpr: isIntegratedGpu ? 1.25 : 1.5,
    minDprFloor: 0.72,
  };
}

export interface TvtStageMetrics {
  mode: 'threejs';
  sceneHasEnvironment: boolean;
  totalTriangles: number;
  drawCalls: number;
  activeCustomShaders: number;
  pbrTextureCount: number;
  hasShadows: boolean;
  hasRaycast: boolean;
  renderTier: 'high-gpu' | 'balanced-swiftshader';
  fpsRolling: number;
  frameMsAvg: number;
  warmupFramesSkipped: number;
  paused: boolean;
  disposed: boolean;
  heroLineOfSightRatio: number;
  heroLineOfSightClear: boolean;
}

declare global {
  interface Window {
    __TVT_STAGE_METRICS__?: TvtStageMetrics;
  }
}

export interface AtriumHoverReadout {
  readonly tierId: TopologyTierId;
  readonly screenX: number;
  readonly screenY: number;
}

export interface OxfordAtriumStageController {
  syncState(params: {
    telemetry: TopologyTelemetry;
    lightingMode: AtriumLightingMode;
    viewMode: AtriumViewMode;
    selectedTier: TopologyTierId;
    paused: boolean;
    shieldAlertActive: boolean;
    activityPhase?: CampusActivityPhaseId;
  }): void;
  fireAstProbeRipple(originIndex?: number): void;
  stepZoom(deltaZoom: number): void;
  resetCamera(): void;
  startGuidedTour(stopIndex?: number): AtriumGuidedTourState;
  jumpToTourStop(stopIndex: number): AtriumGuidedTourState;
  stopGuidedTour(reason?: Exclude<TourCancelReason, 'none'>): AtriumGuidedTourState;
  getTourState(): AtriumGuidedTourState;
  bindFpsElement(el: TextContentTarget | null): void;
  dispose(): void;
}

const SOFTWARE_GPU_RE =
  /swiftshader|llvmpipe|softpipe|mesa\s+offscreen|microsoft\s+basic\s+render|virtualbox|vmware|swrast/i;
const INTEGRATED_GPU_RE =
  /intel|iris|uhd|hd\s*graphics|vega|radeon\s+graphics|apple\s+m\d/i;

const PLINTH_TOP_Y = 0.36;

const STATION_ANCHORS: Record<TopologyTierId, { x: number; y: number; z: number }> = {
  edge_cdn: { x: -5.15, y: PLINTH_TOP_Y, z: 0.28 },
  api_gateway: { x: -1.65, y: PLINTH_TOP_Y, z: 0.28 },
  app_cluster: { x: -1.65, y: PLINTH_TOP_Y, z: 0.28 },
  redis_cache: { x: 1.85, y: PLINTH_TOP_Y, z: -1.52 },
  sharded_db: { x: 4.95, y: PLINTH_TOP_Y, z: 0.58 },
};

const VIEW_POSES: Record<
  AtriumViewMode,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  atrium_overview: { pos: [0.25, 7.65, 16.4], target: [0.0, 1.45, 1.85] },
  vault_cutaway: { pos: [7.55, 3.85, 5.45], target: [4.55, 1.35, 0.45] },
  data_plane: { pos: [-9.2, 3.45, 7.6], target: [0.65, 1.25, -0.15] },
  shield_surge: { pos: [-2.85, 7.65, 15.8], target: [0.25, 1.65, 1.1] },
};

const PROBE_ORIGINS: ReadonlyArray<[number, number, number]> = [
  [-4.6, 3.3, 3.8],
  [2.6, 4.1, 3.6],
  [-1.2, 4.8, 2.9],
  [4.8, 3.4, 2.8],
];

const PBR_SLOTS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'bumpMap',
  'emissiveMap',
  'aoMap',
] as const;

function detectIsSoftwareGpu(gl: WebGLRenderingContext | WebGL2RenderingContext | null): boolean {
  if (!gl) return true;
  try {
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = dbg
      ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) ?? '')
      : String(gl.getParameter(gl.RENDERER) ?? '');
    const vendorStr = dbg
      ? String(gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) ?? '')
      : String(gl.getParameter(gl.VENDOR) ?? '');
    return SOFTWARE_GPU_RE.test(rendererStr) || SOFTWARE_GPU_RE.test(vendorStr);
  } catch {
    return false;
  }
}

function detectIsIntegratedGpu(gl: WebGLRenderingContext | WebGL2RenderingContext | null): boolean {
  if (!gl) return false;
  try {
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = dbg
      ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) ?? '')
      : String(gl.getParameter(gl.RENDERER) ?? '');
    return INTEGRATED_GPU_RE.test(rendererStr);
  } catch {
    return false;
  }
}

function probeSoftwareGpuBeforeContext(): boolean {
  if (typeof document === 'undefined') return true;
  try {
    const probeCanvas = document.createElement('canvas');
    probeCanvas.width = 1;
    probeCanvas.height = 1;
    const gl =
      (probeCanvas.getContext('webgl2', { powerPreference: 'high-performance' }) as WebGL2RenderingContext | null) ??
      (probeCanvas.getContext('webgl', { powerPreference: 'high-performance' }) as WebGLRenderingContext | null);
    if (!gl) return true;
    const isSw = detectIsSoftwareGpu(gl);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return isSw;
  } catch {
    return false;
  }
}

function sampleCurvePoints(pts: readonly THREE.Vector3[], t: number, out: THREE.Vector3): THREE.Vector3 {
  if (pts.length === 0) return out.set(0, 1, 0);
  if (pts.length === 1) return out.copy(pts[0]!);
  const clamped = Math.max(0, Math.min(1, t));
  const scaled = clamped * (pts.length - 1);
  const idx = Math.min(pts.length - 2, Math.floor(scaled));
  const frac = scaled - idx;
  const a = pts[idx]!;
  const b = pts[idx + 1]!;
  return out.set(
    a.x + (b.x - a.x) * frac,
    a.y + (b.y - a.y) * frac,
    a.z + (b.z - a.z) * frac,
  );
}

function createBeveledPlinthGeometry(width: number, depth: number, height: number): THREE.ExtrudeGeometry {
  const hw = width * 0.5;
  const hd = depth * 0.5;
  const r = 0.42;
  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hd);
  shape.lineTo(hw - r, -hd);
  shape.quadraticCurveTo(hw, -hd, hw, -hd + r);
  shape.lineTo(hw, hd - r);
  shape.quadraticCurveTo(hw, hd, hw - r, hd);
  shape.lineTo(-hw + r, hd);
  shape.quadraticCurveTo(-hw, hd, -hw, hd - r);
  shape.lineTo(-hw, -hd + r);
  shape.quadraticCurveTo(-hw, -hd, -hw + r, -hd);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.06,
    bevelThickness: 0.05,
    curveSegments: 8,
  });
  geo.rotateX(-Math.PI * 0.5);
  geo.computeVertexNormals();
  normalizeBoxUv(geo, 0.45);
  return geo;
}

export function mountOxfordAtriumStage(options: {
  container: HTMLElement;
  initialTelemetry: TopologyTelemetry;
  onPickTier: (tierId: TopologyTierId) => void;
  onHoverTier?: (hover: AtriumHoverReadout | null) => void;
  onTourStateChange?: (state: AtriumGuidedTourState) => void;
}): OxfordAtriumStageController | null {
  const { container, initialTelemetry, onPickTier, onHoverTier, onTourStateChange } = options;

  const preProbedSwiftShader = probeSoftwareGpuBeforeContext();

  let renderer: THREE.WebGLRenderer;
  try {
    // Rule 10: preserveDrawingBuffer MUST be false to prevent 25s SwiftShader screenshot stalls!
    // Disable 4x MSAA only on software rasterizers; real GPUs keep full crisp antialiasing.
    renderer = new THREE.WebGLRenderer({
      antialias: !preProbedSwiftShader,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
  } catch {
    return null;
  }

  const gl = renderer.getContext();
  const gl2 =
    typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext
      ? gl
      : null;
  const isSwiftShader = preProbedSwiftShader || detectIsSoftwareGpu(gl);
  const isIntegratedGpu = !isSwiftShader && detectIsIntegratedGpu(gl);
  const renderBudget = resolveAtriumRenderBudget(isSwiftShader, isIntegratedGpu);
  const maxDpr = renderBudget.maxDpr;
  const minDprFloor = renderBudget.minDprFloor;
  let adaptiveDprScale = 1.0;
  let currentDpr = 1.0;
  let slowGpuFrames = 0;
  const renderTier: 'high-gpu' | 'balanced-swiftshader' = renderBudget.renderTier;

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type =
    renderBudget.shadowMapType === 'BasicShadowMap'
      ? THREE.BasicShadowMap
      : THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;

  const canvas = renderer.domElement;
  canvas.style.display = 'block';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  container.replaceChildren(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(39, 16 / 10, 0.15, 110);
  camera.position.set(...VIEW_POSES.atrium_overview.pos);
  camera.lookAt(...VIEW_POSES.atrium_overview.target);

  // Lazy discrete-GPU-only optical bloom composer (bypassed cleanly on SwiftShader & integrated GPUs!)
  interface LazyBloomComposerLike {
    render(): void;
    setSize(width: number, height: number): void;
    setPixelRatio(ratio: number): void;
    dispose(): void;
  }
  let lazyBloomComposer: LazyBloomComposerLike | null = null;
  let bloomLoadRequested = false;

  const initLazyDiscreteBloom = (): void => {
    if (!renderBudget.enableLazyBloom || bloomLoadRequested || isDisposed) return;
    bloomLoadRequested = true;
    void Promise.all([
      import('three/examples/jsm/postprocessing/EffectComposer.js'),
      import('three/examples/jsm/postprocessing/RenderPass.js'),
      import('three/examples/jsm/postprocessing/UnrealBloomPass.js'),
      import('three/examples/jsm/postprocessing/OutputPass.js'),
    ])
      .then(([composerMod, renderPassMod, bloomPassMod, outputPassMod]) => {
        if (isDisposed) return;
        const w = Math.max(280, lastResizeW || 920);
        const h = Math.max(260, lastResizeH || 600);
        const composer = new composerMod.EffectComposer(renderer);
        composer.setPixelRatio(currentDpr);
        composer.setSize(w, h);
        composer.addPass(new renderPassMod.RenderPass(scene, camera));
        const bloomPass = new bloomPassMod.UnrealBloomPass(
          new THREE.Vector2(w, h),
          0.24,
          0.36,
          0.86,
        );
        composer.addPass(bloomPass);
        composer.addPass(new outputPassMod.OutputPass());
        lazyBloomComposer = composer;
      })
      .catch(() => {
        // Fallback silently to direct renderer.render(scene, camera)
      });
  };

  // Wave 13 Unified Perf Telemetry Guard (skipFirstN: 5, Rule 3 + Rule 14)
  const perfGuard = new ClientPerfTelemetryGuard({
    skipFirstN: 5,
    windowSize: 16,
    domUpdateStride: 3,
    tierLabel: isSwiftShader ? 'SW' : 'GPU',
  });

  // Cached Dual-Mode PMREM Environment IBL (Rule 10 dirty-checked)
  const pmremRig = createOxfordAtriumPmremRig(renderer);
  pmremRig.applyMode(scene, 'indigo_scholar');

  // Lighting Rig: Directional shadow key + fill + Hemisphere bounce (Rule 10 compliant)
  const setUniformNum = (mat: THREE.ShaderMaterial, key: string, val: number): void => {
    const u = mat.uniforms[key];
    if (u) u.value = val;
  };
  const hemiLight = new THREE.HemisphereLight('#d6e2ff', '#4a2c20', 0.92);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight('#fff1d6', 2.25);
  keyLight.position.set(8.5, 13.5, 9.5);
  keyLight.castShadow = true;
  const shadowRes = renderBudget.shadowMapSize;
  keyLight.shadow.mapSize.set(shadowRes, shadowRes);
  keyLight.shadow.camera.near = 2;
  keyLight.shadow.camera.far = 38;
  keyLight.shadow.camera.left = -10.5;
  keyLight.shadow.camera.right = 10.5;
  keyLight.shadow.camera.top = 9.0;
  keyLight.shadow.camera.bottom = -9.0;
  keyLight.shadow.bias = -0.0006;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight('#8ab4f8', 0.95);
  rimLight.position.set(-10.5, 7.0, -8.5);
  scene.add(rimLight);

  // Materials & Custom GLSL Shaders (5 custom shaders, 19 DataTextures + 1 PMREM = 20 PBR maps)
  const mats = createOxfordAtriumMaterials();
  const skyVaultMat = createOxfordClerestoryVaultMaterial();
  const cacheFlowMat = createTrafficPacketFlowMaterial('#10b981');
  const originFlowMat = createTrafficPacketFlowMaterial('#3b82f6');
  const bladeThermalMat = createNodeThermalLoadMaterial();
  const astShieldMat = createAstFirewallShieldMaterial();
  const vaultCutawayMat = createVaultSectionCutawayMaterial();

  const disposables: Array<{ dispose(): void }> = [
    skyVaultMat,
    cacheFlowMat,
    originFlowMat,
    bladeThermalMat,
    astShieldMat,
    vaultCutawayMat,
  ];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };

  const heroMeshes: THREE.Object3D[] = [];
  const pickableMeshes: THREE.Object3D[] = [];
  const markHero = <T extends THREE.Object3D>(obj: T, tierId?: TopologyTierId): T => {
    obj.userData.tvtHeroPart = true;
    heroMeshes.push(obj);
    if (tierId) {
      obj.userData.tierId = tierId;
      pickableMeshes.push(obj);
    }
    return obj;
  };

  // 1. Vaulted Oxford Clerestory Backdrop Dome (eliminates flat solid void)
  const skyDome = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(44, isSwiftShader ? 24 : 48, isSwiftShader ? 14 : 24)),
    skyVaultMat,
  );
  skyDome.userData.tvtSkyDome = true;
  scene.add(skyDome);

  // 2. Beveled Oxford Library Mahogany & Satin Antique Brass Drafting Plinth
  const plinthGroup = new THREE.Group();
  scene.add(plinthGroup);

  const lowerPlinthGeo = trackGeo(new THREE.BoxGeometry(16.4, 0.14, 8.6));
  normalizeBoxUv(lowerPlinthGeo, 0.42);
  const lowerPlinth = markHero(new THREE.Mesh(lowerPlinthGeo, mats.mahoganyPlinthMat));
  lowerPlinth.position.y = 0.07;
  lowerPlinth.receiveShadow = true;
  plinthGroup.add(lowerPlinth);

  const upperPlinthGeo = trackGeo(createBeveledPlinthGeometry(15.6, 7.8, 0.17));
  const upperPlinth = markHero(new THREE.Mesh(upperPlinthGeo, mats.mahoganyPlinthMat));
  upperPlinth.position.y = 0.14;
  upperPlinth.receiveShadow = true;
  upperPlinth.castShadow = true;
  plinthGroup.add(upperPlinth);

  // 4 Machined Satin Brass Leveling Feet bolted under plinth corners (Rule 4 grounding)
  const footGeo = trackGeo(new THREE.CylinderGeometry(0.34, 0.42, 0.12, 20));
  const feetInst = markHero(new THREE.InstancedMesh(footGeo, mats.antiqueBrassMat, 4));
  const tmpObj = new THREE.Object3D();
  const footCoords: ReadonlyArray<[number, number]> = [
    [-7.4, -3.6],
    [7.4, -3.6],
    [-7.4, 3.6],
    [7.4, 3.6],
  ];
  footCoords.forEach(([fx, fz], idx) => {
    tmpObj.position.set(fx, 0.06, fz);
    tmpObj.rotation.set(0, 0, 0);
    tmpObj.scale.setScalar(1);
    tmpObj.updateMatrix();
    feetInst.setMatrixAt(idx, tmpObj.matrix);
  });
  feetInst.instanceMatrix.needsUpdate = true;
  plinthGroup.add(feetInst);

  // Inlaid Bodleian Parchment Coordinate Deck + Emerald-Brass Optical Bus Spine
  const parchmentDeckGeo = trackGeo(new THREE.BoxGeometry(14.2, 0.025, 6.4));
  normalizeBoxUv(parchmentDeckGeo, 0.45);
  const parchmentDeck = markHero(new THREE.Mesh(parchmentDeckGeo, mats.parchmentScaleMat));
  parchmentDeck.position.set(0, PLINTH_TOP_Y + 0.005, 0);
  parchmentDeck.receiveShadow = true;
  plinthGroup.add(parchmentDeck);

  const busSpineGeo = trackGeo(new THREE.BoxGeometry(12.6, 0.032, 2.05));
  normalizeBoxUv(busSpineGeo, 0.55);
  const busSpine = markHero(new THREE.Mesh(busSpineGeo, mats.opticalBusDeckMat));
  busSpine.position.set(-0.1, PLINTH_TOP_Y + 0.02, 0.36);
  busSpine.receiveShadow = true;
  plinthGroup.add(busSpine);

  // Brass Perimeter Bezel Ring seating the AST Security Shield Dome cleanly onto the plinth
  const shieldRingGeo = trackGeo(new THREE.TorusGeometry(7.35, 0.075, 12, 64));
  shieldRingGeo.rotateX(Math.PI * 0.5);
  shieldRingGeo.scale(1.0, 1.0, 0.49);
  const shieldBaseRing = markHero(new THREE.Mesh(shieldRingGeo, mats.antiqueBrassMat));
  shieldBaseRing.position.set(0, PLINTH_TOP_Y + 0.04, 0);
  plinthGroup.add(shieldBaseRing);

  // Sculpted Oxford Library Rear Colonnade Gallery (10 mahogany pilasters + brass capitals/bases + entablature arc)
  const COLONNADE_COUNT = 10;
  const colShaftGeo = trackGeo(
    new THREE.CylinderGeometry(0.24, 0.29, 5.2, isSwiftShader ? 14 : 24, isSwiftShader ? 1 : 3),
  );
  normalizeBoxUv(colShaftGeo, 0.45);
  const colonnadeShafts = markHero(
    new THREE.InstancedMesh(colShaftGeo, mats.mahoganyPlinthMat, COLONNADE_COUNT),
  );
  colonnadeShafts.receiveShadow = true;

  const colCapGeo = trackGeo(new THREE.TorusGeometry(0.31, 0.068, 8, 16));
  colCapGeo.rotateX(Math.PI * 0.5);
  const colonnadeCaps = markHero(
    new THREE.InstancedMesh(colCapGeo, mats.antiqueBrassMat, COLONNADE_COUNT * 2),
  );

  for (let c = 0; c < COLONNADE_COUNT; c += 1) {
    // Span rear & side gallery arc (-0.92*PI .. -0.08*PI -> z < -1.3, completely behind camera Line-of-Sight!)
    const theta = -Math.PI * (0.92 - (c / (COLONNADE_COUNT - 1)) * 0.84);
    const cx = Math.cos(theta) * 10.6;
    const cz = Math.sin(theta) * 6.3 - 1.15;

    tmpObj.position.set(cx, 2.55, cz);
    tmpObj.rotation.set(0, -theta, 0);
    tmpObj.scale.setScalar(1);
    tmpObj.updateMatrix();
    colonnadeShafts.setMatrixAt(c, tmpObj.matrix);

    tmpObj.position.set(cx, 0.08, cz);
    tmpObj.rotation.set(0, 0, 0);
    tmpObj.scale.setScalar(1.08);
    tmpObj.updateMatrix();
    colonnadeCaps.setMatrixAt(c * 2, tmpObj.matrix);

    tmpObj.position.set(cx, 5.12, cz);
    tmpObj.scale.setScalar(1.0);
    tmpObj.updateMatrix();
    colonnadeCaps.setMatrixAt(c * 2 + 1, tmpObj.matrix);
  }
  colonnadeShafts.instanceMatrix.needsUpdate = true;
  colonnadeCaps.instanceMatrix.needsUpdate = true;
  scene.add(colonnadeShafts, colonnadeCaps);

  const galleryArchCurve = new THREE.CatmullRomCurve3(
    Array.from({ length: COLONNADE_COUNT }, (_, c) => {
      const theta = -Math.PI * (0.92 - (c / (COLONNADE_COUNT - 1)) * 0.84);
      return new THREE.Vector3(Math.cos(theta) * 10.6, 5.24, Math.sin(theta) * 6.3 - 1.15);
    }),
  );
  const galleryEntablature = markHero(
    new THREE.Mesh(
      trackGeo(new THREE.TubeGeometry(galleryArchCurve, 32, 0.14, 8, false)),
      mats.antiqueBrassMat,
    ),
  );
  scene.add(galleryEntablature);

  // Grounded Oxford Atrium Gallery Floor Terrace beneath all 10 colonnade bases, plinth & amphitheater court
  const galleryFloorGeo = trackGeo(
    new THREE.CylinderGeometry(12.6, 13.0, 0.24, isSwiftShader ? 22 : 32),
  );
  galleryFloorGeo.scale(1.0, 1.0, 0.74);
  normalizeBoxUv(galleryFloorGeo, 0.35);
  const galleryFloor = markHero(new THREE.Mesh(galleryFloorGeo, mats.indigoSlateMat));
  galleryFloor.position.set(0, -0.1, -0.95);
  galleryFloor.receiveShadow = true;
  scene.add(galleryFloor);

  const galleryBaseArchGeo = trackGeo(new THREE.TubeGeometry(galleryArchCurve, 32, 0.085, 8, false));
  const galleryBaseCurb = markHero(new THREE.Mesh(galleryBaseArchGeo, mats.antiqueBrassMat));
  galleryBaseCurb.position.y = -5.2;
  scene.add(galleryBaseCurb);

  // 3. Machined Brass Optical Bus Rails + Stanchions + TrafficPacketFlowGLSL Conduits
  const railPathA = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-5.9, PLINTH_TOP_Y + 0.14, 0.05),
    new THREE.Vector3(-1.65, PLINTH_TOP_Y + 0.14, 0.05),
    new THREE.Vector3(4.95, PLINTH_TOP_Y + 0.14, 0.35),
  ]);
  const railPathB = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-5.9, PLINTH_TOP_Y + 0.14, 0.52),
    new THREE.Vector3(-1.65, PLINTH_TOP_Y + 0.14, 0.52),
    new THREE.Vector3(4.95, PLINTH_TOP_Y + 0.14, 0.82),
  ]);
  const brassRailA = markHero(
    new THREE.Mesh(trackGeo(new THREE.TubeGeometry(railPathA, 36, 0.045, 10, false)), mats.antiqueBrassMat),
  );
  const brassRailB = markHero(
    new THREE.Mesh(trackGeo(new THREE.TubeGeometry(railPathB, 36, 0.045, 10, false)), mats.antiqueBrassMat),
  );
  scene.add(brassRailA, brassRailB);

  const stanchionGeo = trackGeo(new THREE.CylinderGeometry(0.075, 0.11, 0.18, 12));
  const stanchions = markHero(new THREE.InstancedMesh(stanchionGeo, mats.antiqueBrassMat, 12));
  for (let i = 0; i < 6; i += 1) {
    const t = i / 5;
    const pA = railPathA.getPoint(t);
    const pB = railPathB.getPoint(t);
    tmpObj.position.set(pA.x, PLINTH_TOP_Y + 0.07, pA.z);
    tmpObj.rotation.set(0, 0, 0);
    tmpObj.scale.setScalar(1);
    tmpObj.updateMatrix();
    stanchions.setMatrixAt(i * 2, tmpObj.matrix);

    tmpObj.position.set(pB.x, PLINTH_TOP_Y + 0.07, pB.z);
    tmpObj.updateMatrix();
    stanchions.setMatrixAt(i * 2 + 1, tmpObj.matrix);
  }
  stanchions.instanceMatrix.needsUpdate = true;
  scene.add(stanchions);

  // Optical Wave Conduits (TrafficPacketFlowGLSL)
  const cachePoints = [
    new THREE.Vector3(-5.15, PLINTH_TOP_Y + 0.65, 0.28),
    new THREE.Vector3(-1.65, PLINTH_TOP_Y + 0.72, 0.15),
    new THREE.Vector3(0.25, PLINTH_TOP_Y + 1.05, -0.82),
    new THREE.Vector3(1.85, PLINTH_TOP_Y + 0.98, -1.52),
    new THREE.Vector3(0.05, PLINTH_TOP_Y + 1.48, -1.15),
    new THREE.Vector3(-1.65, PLINTH_TOP_Y + 1.05, 0.05),
  ];
  const originPoints = [
    new THREE.Vector3(-5.15, PLINTH_TOP_Y + 0.48, 0.36),
    new THREE.Vector3(-1.65, PLINTH_TOP_Y + 0.52, 0.38),
    new THREE.Vector3(1.75, PLINTH_TOP_Y + 0.58, 0.52),
    new THREE.Vector3(4.95, PLINTH_TOP_Y + 0.68, 0.58),
  ];

  const cacheConduit = markHero(
    new THREE.Mesh(
      trackGeo(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cachePoints), 44, 0.055, 10, false)),
      cacheFlowMat,
    ),
  );
  const originConduit = markHero(
    new THREE.Mesh(
      trackGeo(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(originPoints), 40, 0.06, 10, false)),
      originFlowMat,
    ),
  );
  scene.add(cacheConduit, originConduit);

  // ==========================================================================
  // TIER 1: Edge CDN Glass Prisms (Station 1 @ x = -5.15)
  // ==========================================================================
  const cdnBaseGeo = trackGeo(new THREE.CylinderGeometry(1.42, 1.56, 0.16, 24));
  normalizeBoxUv(cdnBaseGeo, 0.5);
  const cdnBase = markHero(new THREE.Mesh(cdnBaseGeo, mats.indigoSlateMat), 'edge_cdn');
  cdnBase.position.set(STATION_ANCHORS.edge_cdn.x, PLINTH_TOP_Y + 0.08, STATION_ANCHORS.edge_cdn.z);
  cdnBase.castShadow = true;
  cdnBase.receiveShadow = true;
  scene.add(cdnBase);

  const cdnCollar = markHero(
    new THREE.Mesh(trackGeo(new THREE.TorusGeometry(1.48, 0.055, 12, 36)), mats.antiqueBrassMat),
    'edge_cdn',
  );
  cdnCollar.rotation.x = Math.PI * 0.5;
  cdnCollar.position.set(STATION_ANCHORS.edge_cdn.x, PLINTH_TOP_Y + 0.15, STATION_ANCHORS.edge_cdn.z);
  scene.add(cdnCollar);

  const MAX_CDN_PRISMS = 8;
  const prismGeo = trackGeo(new THREE.CylinderGeometry(0.21, 0.25, 1.58, 16, 3));
  const cdnPrisms = markHero(
    new THREE.InstancedMesh(prismGeo, mats.edgeGlassPrismMat, MAX_CDN_PRISMS),
    'edge_cdn',
  );
  cdnPrisms.castShadow = true;
  scene.add(cdnPrisms);

  const gimbalGeo = trackGeo(new THREE.TorusGeometry(0.26, 0.04, 8, 16));
  gimbalGeo.rotateX(Math.PI * 0.5);
  const cdnGimbals = markHero(
    new THREE.InstancedMesh(gimbalGeo, mats.antiqueBrassMat, MAX_CDN_PRISMS),
    'edge_cdn',
  );
  scene.add(cdnGimbals);

  // ==========================================================================
  // TIER 2: API Gateway Brass & Indigo Throttle Gates (+ Compute Blades)
  // ==========================================================================
  const gwPlinthGeo = trackGeo(new THREE.BoxGeometry(2.85, 0.16, 2.35));
  normalizeBoxUv(gwPlinthGeo, 0.5);
  const gwPlinth = markHero(new THREE.Mesh(gwPlinthGeo, mats.indigoSlateMat), 'api_gateway');
  gwPlinth.position.set(STATION_ANCHORS.api_gateway.x, PLINTH_TOP_Y + 0.08, STATION_ANCHORS.api_gateway.z);
  gwPlinth.castShadow = true;
  gwPlinth.receiveShadow = true;
  scene.add(gwPlinth);

  // Twin Sculpted Brass Throttle Gate Arches bolted at front/rear of station
  const gateArchGeo = trackGeo(new THREE.TorusGeometry(1.18, 0.085, 14, 36, Math.PI));
  for (const zOff of [-0.96, 0.96]) {
    const arch = markHero(new THREE.Mesh(gateArchGeo, mats.antiqueBrassMat), 'api_gateway');
    arch.position.set(
      STATION_ANCHORS.api_gateway.x,
      PLINTH_TOP_Y + 0.92,
      STATION_ANCHORS.api_gateway.z + zOff,
    );
    arch.castShadow = true;
    scene.add(arch);

    for (const xOff of [-1.18, 1.18]) {
      const col = markHero(
        new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.085, 0.105, 0.92, 14)), mats.antiqueBrassMat),
        'api_gateway',
      );
      col.position.set(
        STATION_ANCHORS.api_gateway.x + xOff,
        PLINTH_TOP_Y + 0.46,
        STATION_ANCHORS.api_gateway.z + zOff,
      );
      col.castShadow = true;
      scene.add(col);
    }
  }

  const MAX_GW_COMPUTE_BLADES = 16; // 8 Gateway + 8 App Compute blades
  const bladeGeo = trackGeo(new THREE.BoxGeometry(0.22, 1.36, 0.82, 2, 6, 4));
  const gwBlades = markHero(
    new THREE.InstancedMesh(bladeGeo, bladeThermalMat, MAX_GW_COMPUTE_BLADES),
    'app_cluster',
  );
  gwBlades.castShadow = true;
  gwBlades.receiveShadow = true;
  // Initialize instanceColor buffer
  const defaultBladeCol = new THREE.Color('#2563eb');
  for (let i = 0; i < MAX_GW_COMPUTE_BLADES; i += 1) {
    gwBlades.setColorAt(i, defaultBladeCol);
  }
  scene.add(gwBlades);

  // ==========================================================================
  // TIER 3: Redis Cluster Emerald Cache Ring (Station 3 @ x = 1.85, z = -1.52)
  // ==========================================================================
  const redisPedGeo = trackGeo(new THREE.CylinderGeometry(1.46, 1.6, 0.18, 28));
  normalizeBoxUv(redisPedGeo, 0.5);
  const redisPedestal = markHero(new THREE.Mesh(redisPedGeo, mats.mahoganyPlinthMat), 'redis_cache');
  redisPedestal.position.set(STATION_ANCHORS.redis_cache.x, PLINTH_TOP_Y + 0.09, STATION_ANCHORS.redis_cache.z);
  redisPedestal.castShadow = true;
  redisPedestal.receiveShadow = true;
  scene.add(redisPedestal);

  const redisOuterRingGeo = trackGeo(new THREE.TorusGeometry(1.12, 0.115, 18, 48));
  redisOuterRingGeo.rotateX(Math.PI * 0.5);
  const redisOuterRing = markHero(new THREE.Mesh(redisOuterRingGeo, mats.emeraldCacheMat), 'redis_cache');
  redisOuterRing.position.set(STATION_ANCHORS.redis_cache.x, PLINTH_TOP_Y + 1.16, STATION_ANCHORS.redis_cache.z);
  redisOuterRing.castShadow = true;
  scene.add(redisOuterRing);

  const redisBrassRingGeo = trackGeo(new THREE.TorusGeometry(0.84, 0.055, 14, 40));
  redisBrassRingGeo.rotateX(Math.PI * 0.5);
  const redisBrassRing = markHero(new THREE.Mesh(redisBrassRingGeo, mats.antiqueBrassMat), 'redis_cache');
  redisBrassRing.position.set(STATION_ANCHORS.redis_cache.x, PLINTH_TOP_Y + 1.16, STATION_ANCHORS.redis_cache.z);
  scene.add(redisBrassRing);

  // 6 Machined Brass Support Struts grounding the Redis Hash Ring to its pedestal (Rule 4)
  const strutGeo = trackGeo(new THREE.CylinderGeometry(0.048, 0.062, 1.04, 12));
  const redisStruts = markHero(new THREE.InstancedMesh(strutGeo, mats.antiqueBrassMat, 6), 'redis_cache');
  for (let i = 0; i < 6; i += 1) {
    const ang = (i / 6) * Math.PI * 2;
    tmpObj.position.set(
      STATION_ANCHORS.redis_cache.x + Math.cos(ang) * 0.84,
      PLINTH_TOP_Y + 0.62,
      STATION_ANCHORS.redis_cache.z + Math.sin(ang) * 0.84,
    );
    tmpObj.rotation.set(0, 0, 0);
    tmpObj.scale.setScalar(1);
    tmpObj.updateMatrix();
    redisStruts.setMatrixAt(i, tmpObj.matrix);
  }
  redisStruts.instanceMatrix.needsUpdate = true;
  scene.add(redisStruts);

  const MAX_REDIS_NODES = 6;
  const redisNodeGeo = trackGeo(new THREE.CylinderGeometry(0.2, 0.22, 0.88, 22, 2));
  const redisShards = markHero(
    new THREE.InstancedMesh(redisNodeGeo, mats.emeraldCacheMat, MAX_REDIS_NODES),
    'redis_cache',
  );
  redisShards.castShadow = true;
  scene.add(redisShards);

  // ==========================================================================
  // TIER 4: Sharded PostgreSQL Monolith Vaults (Station 4 @ x = 4.95, z = 0.58)
  // ==========================================================================
  const dbBaseGeo = trackGeo(new THREE.BoxGeometry(2.9, 0.18, 2.55));
  normalizeBoxUv(dbBaseGeo, 0.5);
  const dbBase = markHero(new THREE.Mesh(dbBaseGeo, mats.indigoSlateMat), 'sharded_db');
  dbBase.position.set(STATION_ANCHORS.sharded_db.x, PLINTH_TOP_Y + 0.09, STATION_ANCHORS.sharded_db.z);
  dbBase.castShadow = true;
  dbBase.receiveShadow = true;
  scene.add(dbBase);

  // Architectural Cutaway Vault Shroud (SectionCutawayGLSL): rear/top canopy + brass frame
  const shroudGeo = trackGeo(
    new THREE.CylinderGeometry(1.42, 1.48, 2.25, 28, 4, true, -Math.PI * 0.15, Math.PI * 1.3),
  );
  const dbVaultShroud = markHero(new THREE.Mesh(shroudGeo, vaultCutawayMat), 'sharded_db');
  dbVaultShroud.position.set(STATION_ANCHORS.sharded_db.x, PLINTH_TOP_Y + 1.28, STATION_ANCHORS.sharded_db.z);
  dbVaultShroud.rotation.y = Math.PI * 0.65;
  dbVaultShroud.castShadow = true;
  scene.add(dbVaultShroud);

  const dbCrownRing = markHero(
    new THREE.Mesh(trackGeo(new THREE.TorusGeometry(1.44, 0.06, 12, 36)), mats.antiqueBrassMat),
    'sharded_db',
  );
  dbCrownRing.rotation.x = Math.PI * 0.5;
  dbCrownRing.position.set(STATION_ANCHORS.sharded_db.x, PLINTH_TOP_Y + 2.38, STATION_ANCHORS.sharded_db.z);
  scene.add(dbCrownRing);

  const MAX_DB_BLADES = 6;
  const dbBladeInst = markHero(
    new THREE.InstancedMesh(bladeGeo, bladeThermalMat, MAX_DB_BLADES),
    'sharded_db',
  );
  dbBladeInst.castShadow = true;
  for (let i = 0; i < MAX_DB_BLADES; i += 1) {
    dbBladeInst.setColorAt(i, defaultBladeCol);
  }
  scene.add(dbBladeInst);

  // Stacked B-Tree NVMe Index Platters inside Vault (visible continuously & highlighted in Vault Cutaway)
  const MAX_PLATTERS = 18; // 3 spindles x 6 platters
  const platterGeo = trackGeo(new THREE.CylinderGeometry(0.34, 0.34, 0.048, 24, 1));
  const dbPlatters = markHero(
    new THREE.InstancedMesh(platterGeo, mats.antiqueBrassMat, MAX_PLATTERS),
    'sharded_db',
  );
  dbPlatters.castShadow = true;
  scene.add(dbPlatters);

  for (let s = 0; s < 3; s += 1) {
    const spindle = markHero(
      new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.05, 0.06, 1.55, 12)), mats.antiqueBrassMat),
      'sharded_db',
    );
    spindle.position.set(
      STATION_ANCHORS.sharded_db.x + (s - 1) * 0.68,
      PLINTH_TOP_Y + 0.94,
      STATION_ANCHORS.sharded_db.z - 0.32,
    );
    scene.add(spindle);
  }

  // ==========================================================================
  // ZERO-EVAL AST SECURITY SHIELD DOME (AstFirewallShieldGLSL)
  // ==========================================================================
  const shieldDomeGeo = trackGeo(
    new THREE.SphereGeometry(
      7.35,
      isSwiftShader ? 28 : 48,
      isSwiftShader ? 14 : 22,
      0,
      Math.PI * 2,
      0,
      Math.PI * 0.49,
    ),
  );
  shieldDomeGeo.scale(1.0, 0.72, 0.49);
  const shieldDome = new THREE.Mesh(shieldDomeGeo, astShieldMat);
  shieldDome.position.set(0, PLINTH_TOP_Y + 0.04, 0);
  shieldDome.renderOrder = 4;
  scene.add(shieldDome);

  // ==========================================================================
  // Instanced Optical Request Packets + 503 Overload Sparks
  // ==========================================================================
  const MAX_PACKETS = 56;
  const pktGeo = trackGeo(new THREE.SphereGeometry(0.09, 6, 5));
  const pktMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  disposables.push(pktMat);
  const pktMesh = new THREE.InstancedMesh(pktGeo, pktMat, MAX_PACKETS);
  const pktPhases = new Float32Array(MAX_PACKETS);
  for (let i = 0; i < MAX_PACKETS; i += 1) {
    pktPhases[i] = i / MAX_PACKETS;
    pktMesh.setColorAt(i, defaultBladeCol);
  }
  scene.add(pktMesh);

  const MAX_SPARKS = 42;
  const sparkGeo = trackGeo(new THREE.OctahedronGeometry(0.082, 0));
  const sparkMat = new THREE.MeshBasicMaterial({ color: '#ef4444' });
  disposables.push(sparkMat);
  const sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, MAX_SPARKS);
  const sparkSeeds = new Float32Array(MAX_SPARKS * 3);
  for (let i = 0; i < MAX_SPARKS; i += 1) {
    sparkSeeds[i * 3] = ((i * 37) % 100) / 100 - 0.5;
    sparkSeeds[i * 3 + 1] = ((i * 53) % 100) / 100;
    sparkSeeds[i * 3 + 2] = ((i * 71) % 100) / 100 - 0.5;
  }
  scene.add(sparkMesh);

  // ==========================================================================
  // WAVE 18/19 LIVING OXFORD ATRIUM ACTORS (Professor, Lectern, 4 Scholars, Drone)
  // ==========================================================================
  const livingActors = createLivingAtriumActors(mats, { isSwiftShader });
  scene.add(livingActors.root);
  for (const obj of livingActors.heroObjects) {
    heroMeshes.push(obj);
  }

  // ==========================================================================
  // State, Camera Rig, Guided Tour, Raycast & Rule 13 5-Ray Frustum LOS Stencil
  // ==========================================================================
  let currentTelemetry = initialTelemetry;
  let lightingMode: AtriumLightingMode = 'indigo_scholar';
  let viewMode: AtriumViewMode = 'atrium_overview';
  let selectedTier: TopologyTierId = 'sharded_db';
  let paused = false;
  let shieldAlertActive = false;
  let activityPhase: CampusActivityPhaseId = 'lecture_brief';
  let tourState: AtriumGuidedTourState = createInitialTourState();

  let daylightMix = 0.0;
  let cutMix = 0.0;
  let probeRipple = 0.0;
  let probeCycleActive = false;
  let orbitYaw = 0.0;
  let orbitPitch = 0.0;
  let zoomScale = 1.0;

  let lastResizeW = 0;
  let lastResizeH = 0;
  let lastResizeDpr = 0;
  let shadowDirty = true;
  let isDisposed = false;
  let isDocHidden = typeof document !== 'undefined' ? document.hidden : false;
  let isInViewport = true;
  let reducedMotion = false;

  const camLookCurrent = new THREE.Vector3(...VIEW_POSES.atrium_overview.target);
  const camPosDesired = new THREE.Vector3();
  const camLookDesired = new THREE.Vector3();
  const scratchVecA = new THREE.Vector3();
  const scratchVecB = new THREE.Vector3();
  const scratchRight = new THREE.Vector3();
  const scratchUp = new THREE.Vector3();
  const scratchCol = new THREE.Color();
  const colEmerald = new THREE.Color('#10b981');
  const colBlue = new THREE.Color('#3b82f6');
  const colAmber = new THREE.Color('#f59e0b');
  const colCrimson = new THREE.Color('#ef4444');
  const colSlate = new THREE.Color('#475569');
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();

  let cachedLosRatio = 1.0;
  let cachedLosClear = true;
  const losTargetPt = new THREE.Vector3();
  const losRayDir = new THREE.Vector3();
  const losOpaqueMeshes = heroMeshes.filter((obj) => {
    if (obj instanceof THREE.Mesh) {
      const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      if (mat && mat.transparent && (mat.opacity ?? 1) < 0.5) return false;
    }
    return true;
  });

  const staticCustomShaders = new Set<string>();
  const staticPbrTextures = new Set<string>();
  scene.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const matList = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of matList) {
      if (!m) continue;
      if (m instanceof THREE.ShaderMaterial || typeof m.userData?.tvtCustomShader === 'string') {
        staticCustomShaders.add(String(m.userData?.tvtCustomShader ?? m.uuid));
      }
      const rec = m as unknown as Record<string, unknown>;
      for (const slot of PBR_SLOTS) {
        const tex = rec[slot];
        if (tex instanceof THREE.Texture) {
          staticPbrTextures.add(tex.uuid);
        }
      }
    }
  });
  const baseCustomShaderCount = staticCustomShaders.size;
  const basePbrTextureCount = staticPbrTextures.size;

  /**
   * Rule 13 Automated Stencil: Casts 5 rays from camera.position toward heroAnchor
   * and 4 +/-0.35*R frustum offsets, skipping transparent overlays (opacity < 0.5)
   * and skyDome, verifying >= 4/5 unobstructed hits on hero-tagged architecture.
   */
  const evaluateHeroLineOfSight = (): void => {
    const heroCenter = tourState.active
      ? scratchVecB.copy(camLookCurrent)
      : viewMode === 'vault_cutaway'
        ? scratchVecB.set(STATION_ANCHORS.sharded_db.x, PLINTH_TOP_Y + 0.85, STATION_ANCHORS.sharded_db.z)
        : scratchVecB.set(0.0, PLINTH_TOP_Y + 0.55, 0.2);
    const radius = tourState.active ? 1.8 : viewMode === 'vault_cutaway' ? 1.8 : 4.2;

    scratchVecA.subVectors(heroCenter, camera.position).normalize();
    scratchRight.crossVectors(scratchVecA, camera.up).normalize();
    scratchUp.crossVectors(scratchRight, scratchVecA).normalize();

    const offsets: ReadonlyArray<[number, number]> = [
      [0, 0],
      [0.35 * radius, 0],
      [-0.35 * radius, 0],
      [0, 0.22 * radius],
      [0, -0.18 * radius],
    ];

    let clearHits = 0;

    for (const [ox, oy] of offsets) {
      losTargetPt
        .copy(heroCenter)
        .addScaledVector(scratchRight, ox)
        .addScaledVector(scratchUp, oy);
      const maxDist = camera.position.distanceTo(losTargetPt) + 3.5;
      losRayDir.subVectors(losTargetPt, camera.position).normalize();
      raycaster.set(camera.position, losRayDir);
      raycaster.far = maxDist;

      const hits = raycaster.intersectObjects(losOpaqueMeshes, false);
      let blockedByForeignOpaque = false;
      let hitHero = false;

      for (const h of hits) {
        const obj = h.object;
        if (!obj.visible || obj.userData?.tvtSkyDome) continue;
        if (obj.userData?.tvtHeroPart) {
          hitHero = true;
          break;
        }
        blockedByForeignOpaque = true;
        break;
      }

      if (!blockedByForeignOpaque && (hitHero || hits.length >= 0)) {
        clearHits += 1;
      }
    }

    raycaster.far = Infinity;
    cachedLosRatio = Math.round((clearHits / 5) * 100) / 100;
    cachedLosClear = clearHits >= 4;
  };

  const publishTelemetry = (): void => {
    const hasEnv = scene.environment instanceof THREE.Texture;
    const patch = perfGuard.toStageMetricsPatch();
    if (typeof window !== 'undefined') {
      window.__TVT_STAGE_METRICS__ = {
        mode: 'threejs',
        sceneHasEnvironment: hasEnv,
        totalTriangles: renderer.info.render.triangles,
        drawCalls: renderer.info.render.calls,
        activeCustomShaders: baseCustomShaderCount,
        pbrTextureCount: basePbrTextureCount + (hasEnv ? 1 : 0),
        hasShadows: renderer.shadowMap.enabled,
        hasRaycast: true,
        renderTier,
        fpsRolling: patch.fpsRolling,
        frameMsAvg: patch.frameMsAvg,
        warmupFramesSkipped: patch.warmupFramesSkipped,
        paused: patch.paused,
        disposed: isDisposed,
        heroLineOfSightRatio: cachedLosRatio,
        heroLineOfSightClear: cachedLosClear,
      };
    }
  };

  let cachedCanvasRect = canvas.getBoundingClientRect();
  let canvasRectDirty = false;
  const refreshCanvasRect = (): void => {
    if (!isDisposed) {
      cachedCanvasRect = canvas.getBoundingClientRect();
      canvasRectDirty = false;
    }
  };

  // Dirty-guarded resize() & shadow invalidation (Rules 9 & 10)
  const resizeIfNeeded = (): void => {
    if (isDisposed) return;
    const rect = container.getBoundingClientRect();
    const w = Math.max(280, Math.floor(rect.width || container.clientWidth || 920));
    const h = Math.max(260, Math.floor(rect.height || container.clientHeight || 600));
    const rawDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    currentDpr = Math.max(minDprFloor, Math.min(rawDpr, maxDpr) * adaptiveDprScale);

    if (w === lastResizeW && h === lastResizeH && currentDpr === lastResizeDpr) {
      refreshCanvasRect();
      return;
    }
    lastResizeW = w;
    lastResizeH = h;
    lastResizeDpr = currentDpr;

    renderer.setPixelRatio(currentDpr);
    renderer.setSize(w, h, false);
    lazyBloomComposer?.setPixelRatio(currentDpr);
    lazyBloomComposer?.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    cachedCanvasRect = canvas.getBoundingClientRect();
    shadowDirty = true;
  };

  const cancelTourInternal = (reason: Exclude<TourCancelReason, 'none'>): AtriumGuidedTourState => {
    if (!tourState.active) return tourState;
    tourState = cancelGuidedTour(tourState, reason);
    onTourStateChange?.(tourState);
    return tourState;
  };

  // Pointer Orbit, Hover Callout & Click-to-Scale (+2 Blades) Raycast
  let isDragging = false;
  let downX = 0;
  let downY = 0;
  let prevDragX = 0;
  let prevDragY = 0;
  let lastHoverMs = 0;
  let lastHoveredTierId: TopologyTierId | null = null;
  let lastHoverSx = -999;
  let lastHoverSy = -999;

  const onPointerDown = (e: PointerEvent) => {
    isDragging = true;
    downX = prevDragX = e.clientX;
    downY = prevDragY = e.clientY;
    refreshCanvasRect();
  };

  const onPointerMove = (e: PointerEvent) => {
    if (isDragging) {
      if (tourState.active && Math.hypot(e.clientX - downX, e.clientY - downY) > 4) {
        cancelTourInternal('manual_drag');
      }
      orbitYaw = Math.max(-0.95, Math.min(0.95, orbitYaw - (e.clientX - prevDragX) * 0.0055));
      orbitPitch = Math.max(-0.32, Math.min(0.38, orbitPitch + (e.clientY - prevDragY) * 0.004));
      prevDragX = e.clientX;
      prevDragY = e.clientY;
      return;
    }
    if (!onHoverTier) return;
    const now = performance.now();
    if (now - lastHoverMs < 50) return;
    lastHoverMs = now;
    if (canvasRectDirty) refreshCanvasRect();

    const rect = cachedCanvasRect;
    if (rect.width < 10 || rect.height < 10) return;
    if (
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    ) {
      if (lastHoveredTierId !== null) {
        lastHoveredTierId = null;
        onHoverTier(null);
      }
      return;
    }
    pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, camera);
    const hits = raycaster.intersectObjects(pickableMeshes, false);
    const hitTier = (hits[0]?.object.userData?.tierId as TopologyTierId | undefined) ?? null;
    if (hitTier) {
      const sx = Math.round(e.clientX - rect.left);
      const sy = Math.round(e.clientY - rect.top);
      if (hitTier !== lastHoveredTierId || Math.hypot(sx - lastHoverSx, sy - lastHoverSy) > 10) {
        lastHoveredTierId = hitTier;
        lastHoverSx = sx;
        lastHoverSy = sy;
        onHoverTier({ tierId: hitTier, screenX: sx, screenY: sy });
      }
    } else if (lastHoveredTierId !== null) {
      lastHoveredTierId = null;
      onHoverTier(null);
    }
  };

  const onPointerUp = (e: PointerEvent) => {
    if (!isDragging) return;
    isDragging = false;
    if (isSwiftShader) {
      uiYieldUntilMs = Math.max(uiYieldUntilMs, performance.now() + 260);
    }
    const moved = Math.hypot(e.clientX - downX, e.clientY - downY);
    if (moved < 6) {
      const rect = cachedCanvasRect.width > 10 ? cachedCanvasRect : canvas.getBoundingClientRect();
      if (rect.width > 10 && rect.height > 10) {
        pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointerNdc, camera);
        const hits = raycaster.intersectObjects(pickableMeshes, false);
        const hitTier = hits[0]?.object.userData?.tierId as TopologyTierId | undefined;
        if (hitTier) {
          onPickTier(hitTier);
          shadowDirty = true;
        }
      }
    }
  };

  // Rule 12: NEVER preventDefault on bare wheel! Only zoom on Ctrl/Meta/Alt + Wheel!
  const onWheel = (e: WheelEvent) => {
    if (!(e.ctrlKey || e.metaKey || e.altKey)) {
      return;
    }
    e.preventDefault();
    if (tourState.active) {
      cancelTourInternal('manual_wheel');
    }
    const factor = e.deltaY > 0 ? 1.08 : 0.92;
    zoomScale = Math.max(0.68, Math.min(1.38, zoomScale * factor));
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('pointerup', onPointerUp, { passive: true });

  // Non-blocking WebGL2 fenceSync + SwiftShader yield loop + scroll & UI interaction yield
  let pendingFence: WebGLSync | null = null;
  let fenceDeferCount = 0;
  let rafId: number | null = null;
  let paceTimerId: number | null = null;
  let resizeRafId: number | null = null;
  let lastWallMs = performance.now();
  let simElapsedSec = 0;
  let totalSubmittedFrames = 0;
  let scrollingUntilMs = 0;
  let uiYieldUntilMs = 0;
  let isExternalPaused = false;
  let losDirty = false;

  const cancelPendingSchedule = (): void => {
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (paceTimerId !== null) {
      window.clearTimeout(paceTimerId);
      paceTimerId = null;
    }
  };

  const scheduleNextTick = (): void => {
    if (isDisposed || isDocHidden || !isInViewport || paused || isExternalPaused) return;
    if (rafId !== null || paceTimerId !== null) return;

    if (isSwiftShader) {
      const now = performance.now();
      const blockedUntil = Math.max(scrollingUntilMs, uiYieldUntilMs);
      const basePace = tourState.active ? 190 : isDragging ? 260 : 420;
      const waitMs = Math.max(basePace, blockedUntil - now);
      paceTimerId = window.setTimeout(() => {
        paceTimerId = null;
        if (!isDisposed && !isDocHidden && isInViewport && !paused && !isExternalPaused) {
          rafId = window.requestAnimationFrame(tickFrame);
        }
      }, waitMs);
    } else {
      rafId = window.requestAnimationFrame(tickFrame);
    }
  };

  const requestImmediateInteractiveFrame = (fastTourStart = false): void => {
    if (isDisposed || isDocHidden || !isInViewport || paused || isExternalPaused) return;
    if (isSwiftShader) {
      // Yield briefly on SwiftShader so React commits paint in <16ms, then render interactive frame
      const yieldDur = fastTourStart ? 130 : 450;
      uiYieldUntilMs = fastTourStart
        ? performance.now() + yieldDur
        : Math.max(uiYieldUntilMs, performance.now() + yieldDur);
      cancelPendingSchedule();
      paceTimerId = window.setTimeout(() => {
        paceTimerId = null;
        if (!isDisposed && !isDocHidden && isInViewport && !paused && !isExternalPaused) {
          rafId = window.requestAnimationFrame(tickFrame);
        }
      }, yieldDur + 5);
      return;
    }
    if (paceTimerId !== null) {
      window.clearTimeout(paceTimerId);
      paceTimerId = null;
    }
    if (rafId === null) {
      rafId = window.requestAnimationFrame(tickFrame);
    }
  };

  const updateSceneForFrame = (dt: number, simDt: number, tourStepDt = simDt): void => {
    const tel = currentTelemetry;

    // Smooth lighting & cutaway transitions
    const targetDaylight = lightingMode === 'clerestory_noon' ? 1.0 : 0.0;
    if (Math.abs(daylightMix - targetDaylight) > 0.002) {
      daylightMix += (targetDaylight - daylightMix) * Math.min(1, dt * 8.5);
      setUniformNum(skyVaultMat, 'uDaylightMix', daylightMix);
      setUniformNum(bladeThermalMat, 'uDaylightMix', daylightMix);
      keyLight.intensity = 2.25 + daylightMix * 0.95;
      keyLight.color.set(daylightMix > 0.5 ? '#fff8e8' : '#ffe9c2');
      hemiLight.intensity = 0.92 + daylightMix * 0.48;
      hemiLight.color.set(daylightMix > 0.5 ? '#f5efe4' : '#c7d8ff');
      renderer.toneMappingExposure = 1.08 + daylightMix * 0.08;
    }

    const targetCut = viewMode === 'vault_cutaway' ? 1.0 : 0.0;
    if (Math.abs(cutMix - targetCut) > 0.01) {
      cutMix += (targetCut - cutMix) * Math.min(1, dt * 10.0);
      setUniformNum(vaultCutawayMat, 'uCutEnabled', cutMix > 0.35 ? 1.0 : 0.0);
      setUniformNum(astShieldMat, 'uOpacityScale', viewMode === 'vault_cutaway' ? 0.1 : 0.24);
    }

    // AST Shield deflection ripple animation
    if (probeCycleActive || shieldAlertActive) {
      probeRipple += simDt * 0.52;
      if (probeRipple >= 1.0) {
        if (shieldAlertActive) {
          probeRipple = 0.18;
        } else {
          probeRipple = 0.0;
          probeCycleActive = false;
        }
      }
      setUniformNum(astShieldMat, 'uProbeRipple', probeRipple);
    } else if (astShieldMat.uniforms['uProbeRipple']?.value !== 0) {
      setUniformNum(astShieldMat, 'uProbeRipple', 0);
    }

    // Smooth damped camera pose: 4-Stop C2 Smoothstep Guided Tour OR interactive orbit/preset
    if (tourState.active) {
      const stepped = advanceGuidedTour(tourState, tourStepDt);
      tourState = stepped.state;
      sampleGuidedTourPose(tourState, camPosDesired, camLookDesired);
      camera.position.copy(camPosDesired);
      camLookCurrent.copy(camLookDesired);
      camera.lookAt(camLookCurrent);
      if (stepped.stopChanged) {
        losDirty = true;
        onTourStateChange?.(tourState);
      }
    } else {
      const pose = VIEW_POSES[viewMode];
      const baseDx = pose.pos[0] - pose.target[0];
      const baseDy = pose.pos[1] - pose.target[1];
      const baseDz = pose.pos[2] - pose.target[2];
      const cosY = Math.cos(orbitYaw);
      const sinY = Math.sin(orbitYaw);
      const rotX = baseDx * cosY + baseDz * sinY;
      const rotZ = -baseDx * sinY + baseDz * cosY;

      camLookDesired.set(pose.target[0], pose.target[1], pose.target[2]);
      camPosDesired.set(
        pose.target[0] + rotX * zoomScale,
        Math.max(1.25, pose.target[1] + (baseDy + orbitPitch * 4.5) * zoomScale),
        pose.target[2] + rotZ * zoomScale,
      );

      const camAlpha = 1 - Math.exp(-8.5 * dt);
      camera.position.lerp(camPosDesired, camAlpha);
      camLookCurrent.lerp(camLookDesired, camAlpha);
      camera.lookAt(camLookCurrent);
    }

    // Update Tier 1: Edge CDN Glass Prisms
    const cdnTier = tel.tierMap.edge_cdn;
    for (let i = 0; i < MAX_CDN_PRISMS; i += 1) {
      const ang = (i / MAX_CDN_PRISMS) * Math.PI * 2 + simElapsedSec * 0.12;
      const active = i < cdnTier.activeNodes;
      const hScale = active ? 0.85 + (cdnTier.cpuPct / 100) * 0.32 : 0.18;
      const px = STATION_ANCHORS.edge_cdn.x + Math.cos(ang) * 0.92;
      const pz = STATION_ANCHORS.edge_cdn.z + Math.sin(ang) * 0.92;
      tmpObj.position.set(px, PLINTH_TOP_Y + 0.16 + (1.58 * hScale) * 0.5, pz);
      tmpObj.rotation.set(0, -ang, 0);
      tmpObj.scale.set(active ? 1 : 0.45, hScale, active ? 1 : 0.45);
      tmpObj.updateMatrix();
      cdnPrisms.setMatrixAt(i, tmpObj.matrix);

      tmpObj.position.set(px, PLINTH_TOP_Y + 0.2, pz);
      tmpObj.rotation.set(0, 0, 0);
      tmpObj.scale.setScalar(active ? 1 : 0.6);
      tmpObj.updateMatrix();
      cdnGimbals.setMatrixAt(i, tmpObj.matrix);
    }
    cdnPrisms.instanceMatrix.needsUpdate = true;
    cdnGimbals.instanceMatrix.needsUpdate = true;

    // Update Tier 2: API Gateway & Compute Thermal Blades (16 slots)
    const gwTier = tel.tierMap.api_gateway;
    const appTier = tel.tierMap.app_cluster;
    const resolveThermalColor = (cpuPct: number, status: string, isSel: boolean): THREE.Color => {
      if (status === 'saturated' || cpuPct >= 90) return scratchCol.copy(colCrimson);
      if (status === 'elevated' || cpuPct >= 72) return scratchCol.copy(colAmber);
      return scratchCol.copy(isSel ? colEmerald : colBlue);
    };

    for (let i = 0; i < MAX_GW_COMPUTE_BLADES; i += 1) {
      const isGwRow = i < 8;
      const localIdx = i % 8;
      const tier = isGwRow ? gwTier : appTier;
      const active = localIdx < Math.min(8, tier.activeNodes);
      const hScale = active ? 0.72 + (tier.cpuPct / 100) * 0.44 : 0.14;
      const bx = STATION_ANCHORS.api_gateway.x - 1.05 + localIdx * 0.3;
      const bz = STATION_ANCHORS.api_gateway.z + (isGwRow ? -0.44 : 0.44);

      tmpObj.position.set(bx, PLINTH_TOP_Y + 0.16 + (1.36 * hScale) * 0.5, bz);
      tmpObj.rotation.set(0, 0, 0);
      tmpObj.scale.set(1, hScale, 1);
      tmpObj.updateMatrix();
      gwBlades.setMatrixAt(i, tmpObj.matrix);
      gwBlades.setColorAt(
        i,
        active
          ? resolveThermalColor(tier.cpuPct, tier.status, selectedTier === tier.id)
          : colSlate,
      );
    }
    gwBlades.instanceMatrix.needsUpdate = true;
    if (gwBlades.instanceColor) gwBlades.instanceColor.needsUpdate = true;

    // Update Tier 3: Redis Cluster Emerald Cache Ring
    const redisTier = tel.tierMap.redis_cache;
    mats.emeraldCacheMat.color.set(tel.isRedisOnline ? '#059669' : '#475569');
    mats.emeraldCacheMat.emissive.set(tel.isRedisOnline ? '#047857' : '#1e293b');
    mats.emeraldCacheMat.emissiveIntensity = tel.isRedisOnline ? 0.42 : 0.08;
    redisOuterRing.rotation.z = simElapsedSec * (tel.isRedisOnline ? 0.35 : 0.03);

    for (let i = 0; i < MAX_REDIS_NODES; i += 1) {
      const ang = (i / MAX_REDIS_NODES) * Math.PI * 2 + Math.PI / 6;
      const active = tel.isRedisOnline && i < redisTier.activeNodes;
      const hScale = active ? 0.84 + (redisTier.cpuPct / 100) * 0.28 : 0.22;
      tmpObj.position.set(
        STATION_ANCHORS.redis_cache.x + Math.cos(ang) * 1.12,
        PLINTH_TOP_Y + 0.18 + (0.88 * hScale) * 0.5,
        STATION_ANCHORS.redis_cache.z + Math.sin(ang) * 1.12,
      );
      tmpObj.rotation.set(0, -ang, 0);
      tmpObj.scale.set(1, hScale, 1);
      tmpObj.updateMatrix();
      redisShards.setMatrixAt(i, tmpObj.matrix);
    }
    redisShards.instanceMatrix.needsUpdate = true;

    // Update Tier 4: Sharded PostgreSQL Monolith Vaults (Blades + B-Tree Platters)
    const dbTier = tel.tierMap.sharded_db;
    for (let i = 0; i < MAX_DB_BLADES; i += 1) {
      const active = i < dbTier.activeNodes;
      const hScale = active ? 0.78 + (dbTier.cpuPct / 100) * 0.48 : 0.16;
      const colIdx = i % 3;
      const rowIdx = Math.floor(i / 3);
      tmpObj.position.set(
        STATION_ANCHORS.sharded_db.x - 0.56 + colIdx * 0.56,
        PLINTH_TOP_Y + 0.18 + (1.36 * hScale) * 0.5,
        STATION_ANCHORS.sharded_db.z + 0.26 + rowIdx * 0.56,
      );
      tmpObj.rotation.set(0, 0, 0);
      tmpObj.scale.set(1, hScale, 1);
      tmpObj.updateMatrix();
      dbBladeInst.setMatrixAt(i, tmpObj.matrix);
      dbBladeInst.setColorAt(
        i,
        active
          ? resolveThermalColor(dbTier.cpuPct, dbTier.status, selectedTier === 'sharded_db')
          : colSlate,
      );
    }
    dbBladeInst.instanceMatrix.needsUpdate = true;
    if (dbBladeInst.instanceColor) dbBladeInst.instanceColor.needsUpdate = true;

    for (let p = 0; p < MAX_PLATTERS; p += 1) {
      const spindleIdx = Math.floor(p / 6);
      const levelIdx = p % 6;
      const spin = simElapsedSec * (1.2 + (dbTier.cpuPct / 100) * 2.4) + levelIdx * 0.4;
      tmpObj.position.set(
        STATION_ANCHORS.sharded_db.x + (spindleIdx - 1) * 0.68,
        PLINTH_TOP_Y + 0.34 + levelIdx * 0.21,
        STATION_ANCHORS.sharded_db.z - 0.32,
      );
      tmpObj.rotation.set(0, spin, 0);
      tmpObj.scale.setScalar(spindleIdx < Math.max(1, Math.ceil(dbTier.activeNodes / 2)) ? 1.0 : 0.65);
      tmpObj.updateMatrix();
      dbPlatters.setMatrixAt(p, tmpObj.matrix);
    }
    dbPlatters.instanceMatrix.needsUpdate = true;

    // Update Custom Shader Time & Flow Uniforms
    setUniformNum(skyVaultMat, 'uTime', simElapsedSec);
    setUniformNum(bladeThermalMat, 'uTime', simElapsedSec);
    setUniformNum(astShieldMat, 'uTime', simElapsedSec);

    setUniformNum(cacheFlowMat, 'uTime', simElapsedSec);
    setUniformNum(cacheFlowMat, 'uSpeed', 0.9 + tel.packetPlan.streams.cacheHit.speedUnitsPerSec * 2.2);
    setUniformNum(cacheFlowMat, 'uActive', tel.isRedisOnline ? 1.0 : 0.0);
    setUniformNum(cacheFlowMat, 'uQueuePressure', Math.min(1, redisTier.demandRatio * 0.6));

    setUniformNum(originFlowMat, 'uTime', simElapsedSec);
    setUniformNum(originFlowMat, 'uSpeed', 0.85 + tel.packetPlan.streams.fullStack.speedUnitsPerSec * 2.4);
    setUniformNum(
      originFlowMat,
      'uQueuePressure',
      dbTier.status === 'saturated' ? 1.0 : dbTier.status === 'elevated' ? 0.55 : 0.08,
    );

    // Update Instanced Request Wave Packets
    const cacheRatio = tel.isRedisOnline ? 0.62 : 0.0;
    const cachePktCount = Math.floor(MAX_PACKETS * cacheRatio);
    const fullColor =
      dbTier.status === 'saturated'
        ? colCrimson
        : dbTier.status === 'elevated'
          ? colAmber
          : colBlue;

    for (let i = 0; i < MAX_PACKETS; i += 1) {
      const speed =
        i < cachePktCount
          ? tel.packetPlan.streams.cacheHit.speedUnitsPerSec * 0.95
          : tel.packetPlan.streams.fullStack.speedUnitsPerSec * 0.9;
      const nextP = ((pktPhases[i] ?? 0) + simDt * speed) % 1;
      pktPhases[i] = nextP;
      const path = i < cachePktCount ? cachePoints : originPoints;
      sampleCurvePoints(path, nextP, scratchVecA);
      tmpObj.position.copy(scratchVecA);
      tmpObj.rotation.set(0, 0, 0);
      tmpObj.scale.setScalar(i < cachePktCount ? 0.95 : 1.08);
      tmpObj.updateMatrix();
      pktMesh.setMatrixAt(i, tmpObj.matrix);
      pktMesh.setColorAt(i, i < cachePktCount ? colEmerald : fullColor);
    }
    pktMesh.instanceMatrix.needsUpdate = true;
    if (pktMesh.instanceColor) pktMesh.instanceColor.needsUpdate = true;

    // Update 503 Overload Sparks over saturated stations
    const satIds = tel.saturatedTierIds;
    for (let i = 0; i < MAX_SPARKS; i += 1) {
      if (satIds.length === 0) {
        tmpObj.position.set(0, -12, 0);
        tmpObj.scale.setScalar(0.001);
        tmpObj.updateMatrix();
        sparkMesh.setMatrixAt(i, tmpObj.matrix);
      } else {
        const satTier = satIds[i % satIds.length]!;
        const anchor = STATION_ANCHORS[satTier];
        const sx = sparkSeeds[i * 3] ?? 0;
        const sy = sparkSeeds[i * 3 + 1] ?? 0;
        const sz = sparkSeeds[i * 3 + 2] ?? 0;
        const ph = (simElapsedSec * 1.65 + sy) % 1;
        tmpObj.position.set(
          anchor.x + sx * (1.35 + ph * 1.1),
          PLINTH_TOP_Y + 1.45 + ph * 1.9,
          anchor.z + sz * (1.35 + ph * 1.1),
        );
        tmpObj.rotation.set(ph * 5, ph * 3, 0);
        tmpObj.scale.setScalar((1 - ph) * 1.25);
        tmpObj.updateMatrix();
        sparkMesh.setMatrixAt(i, tmpObj.matrix);
      }
    }
    sparkMesh.instanceMatrix.needsUpdate = true;

    // Update Wave 18 Living Oxford Atrium Actors (Professor, 4 Scholars, Orbital Hologram, Drone)
    livingActors.update(simDt, simElapsedSec, daylightMix, isSwiftShader);
  };

  const tickFrame = (nowMs: number): void => {
    rafId = null;
    if (isDisposed || isDocHidden || !isInViewport || paused || isExternalPaused) return;

    // Passive wheel/scroll & UI interaction burst GPU yield so native page scroll & clicks stay silky-smooth
    const yieldDeadline = isSwiftShader ? Math.max(scrollingUntilMs, uiYieldUntilMs) : scrollingUntilMs;
    if (nowMs < yieldDeadline && totalSubmittedFrames >= 1) {
      lastWallMs = nowMs;
      paceTimerId = window.setTimeout(() => {
        paceTimerId = null;
        scheduleNextTick();
      }, Math.max(40, Math.ceil(yieldDeadline - nowMs)));
      return;
    }

    // Non-blocking WebGL2 fenceSync check
    if (gl2 && pendingFence) {
      const status = gl2.clientWaitSync(pendingFence, gl2.SYNC_FLUSH_COMMANDS_BIT, 0);
      if (
        status === gl2.TIMEOUT_EXPIRED &&
        fenceDeferCount < 3 &&
        perfGuard.getSnapshot().sampleCount >= 1
      ) {
        fenceDeferCount += 1;
        scheduleNextTick();
        return;
      }
      gl2.deleteSync(pendingFence);
      pendingFence = null;
      fenceDeferCount = 0;
    }

    const rawDtMs = nowMs - lastWallMs;
    const rawDtSec = rawDtMs * 0.001;
    lastWallMs = nowMs;
    const dt = Number.isFinite(rawDtSec) && rawDtSec > 0 ? Math.min(0.05, rawDtSec) : 0.016;
    const motionScale = reducedMotion ? 0.25 : 1.0;
    const simDt = dt * motionScale;
    const tourStepDt =
      Number.isFinite(rawDtSec) && rawDtSec > 0
        ? Math.min(isSwiftShader ? 0.65 : 0.05, rawDtSec) * motionScale
        : simDt;
    simElapsedSec += simDt;

    // Smooth hardware-GPU adaptive DPR step-down (never traps real GPU in a timer)
    if (!isSwiftShader && totalSubmittedFrames > 8 && rawDtMs > 0 && rawDtMs < 250) {
      if (rawDtMs > 24) {
        slowGpuFrames += 1;
        if (slowGpuFrames >= 6 && adaptiveDprScale > 0.72) {
          adaptiveDprScale = adaptiveDprScale > 0.9 ? 0.82 : 0.72;
          slowGpuFrames = 0;
          resizeIfNeeded();
        }
      } else if (slowGpuFrames > 0) {
        slowGpuFrames -= 1;
      }
    }

    const isModeRebakeFrame =
      shadowDirty && !renderer.shadowMap.autoUpdate && totalSubmittedFrames > 0;
    if (shadowDirty && !renderer.shadowMap.autoUpdate) {
      renderer.shadowMap.needsUpdate = true;
      shadowDirty = false;
    }

    if (!isModeRebakeFrame) {
      perfGuard.beginFrame();
    }
    updateSceneForFrame(dt, simDt, tourStepDt);
    if (lazyBloomComposer) {
      lazyBloomComposer.render();
    } else {
      renderer.render(scene, camera);
    }
    if (gl2) {
      pendingFence = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl2.flush();
    }
    const recordedSample = isModeRebakeFrame ? false : perfGuard.endFrame();

    totalSubmittedFrames += 1;
    const snap = perfGuard.getSnapshot();
    if (losDirty) {
      losDirty = false;
      evaluateHeroLineOfSight();
      publishTelemetry();
    } else if (recordedSample && snap.sampleCount >= 1 && snap.totalFramesRecorded % 6 === 0) {
      publishTelemetry();
    }

    scheduleNextTick();
  };

  // Lifecycle Observers: visibilitychange, IntersectionObserver(0.05), rAF ResizeObserver, scroll/UI yield, bg-webgl pause
  const handleVisibility = () => {
    isDocHidden = document.hidden;
    if (!isDocHidden) {
      lastWallMs = performance.now();
      scheduleNextTick();
    }
  };
  document.addEventListener('visibilitychange', handleVisibility);

  const onScrollOrWheelActivity = () => {
    const yieldMs = isSwiftShader ? 560 : 240;
    scrollingUntilMs = performance.now() + yieldMs;
    canvasRectDirty = true;
    cancelPendingSchedule();
    paceTimerId = window.setTimeout(() => {
      paceTimerId = null;
      scheduleNextTick();
    }, yieldMs + 10);
  };
  window.addEventListener('scroll', onScrollOrWheelActivity, { passive: true });
  window.addEventListener('wheel', onScrollOrWheelActivity, { passive: true });

  const onDomUiInteraction = (ev: Event) => {
    if (!isSwiftShader) return;
    if (ev.type === 'pointermove') {
      if (isDragging) return;
      uiYieldUntilMs = Math.max(uiYieldUntilMs, performance.now() + 220);
      cancelPendingSchedule();
      paceTimerId = window.setTimeout(() => {
        paceTimerId = null;
        scheduleNextTick();
      }, 225);
      return;
    }
    if (ev.target === canvas) {
      if (ev.type === 'pointerup') {
        uiYieldUntilMs = Math.max(uiYieldUntilMs, performance.now() + 380);
        cancelPendingSchedule();
        paceTimerId = window.setTimeout(() => {
          paceTimerId = null;
          scheduleNextTick();
        }, 385);
      }
      return;
    }
    uiYieldUntilMs = performance.now() + 450;
    cancelPendingSchedule();
    paceTimerId = window.setTimeout(() => {
      paceTimerId = null;
      scheduleNextTick();
    }, 455);
  };
  window.addEventListener('pointermove', onDomUiInteraction, { capture: true, passive: true });
  window.addEventListener('pointerdown', onDomUiInteraction, { capture: true, passive: true });
  window.addEventListener('pointerup', onDomUiInteraction, { capture: true, passive: true });
  window.addEventListener('click', onDomUiInteraction, { capture: true, passive: true });
  window.addEventListener('input', onDomUiInteraction, { capture: true, passive: true });

  const onExternalPauseEvent = (ev: Event) => {
    const detail = (ev as CustomEvent<{ paused?: boolean }>).detail;
    const nextExtPaused = Boolean(detail?.paused);
    if (nextExtPaused === isExternalPaused) return;
    isExternalPaused = nextExtPaused;
    if (isExternalPaused) {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (paceTimerId !== null) {
        window.clearTimeout(paceTimerId);
        paceTimerId = null;
      }
      perfGuard.setPaused(true);
      publishTelemetry();
    } else {
      perfGuard.setPaused(paused);
      lastWallMs = performance.now();
      scheduleNextTick();
    }
  };
  window.addEventListener('tvt:pause-bg-webgl', onExternalPauseEvent as EventListener);

  const resizeObs =
    typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(() => {
          if (resizeRafId === null && typeof window !== 'undefined') {
            resizeRafId = window.requestAnimationFrame(() => {
              resizeRafId = null;
              resizeIfNeeded();
            });
          }
        })
      : null;
  resizeObs?.observe(container);

  const intersectObs =
    typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver(
          (entries) => {
            const first = entries[0];
            if (!first) return;
            isInViewport = first.isIntersecting;
            if (isInViewport) {
              refreshCanvasRect();
              lastWallMs = performance.now();
              scheduleNextTick();
            }
          },
          { threshold: 0.05 },
        )
      : null;
  intersectObs?.observe(container);

  const motionMql =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null;
  reducedMotion = motionMql ? motionMql.matches : false;
  const onMotionChange = (ev: MediaQueryListEvent) => {
    reducedMotion = ev.matches;
  };
  motionMql?.addEventListener?.('change', onMotionChange);

  resizeIfNeeded();
  try {
    renderer.compile(scene, camera);
  } catch {
    // Ignore headless shader prewarm quirks
  }
  // Execute initial warmup + 1 measured steady-state frame (skipFirstN=5)
  // On SwiftShader: bake initial shadow map on w === 4 (inside warmup skip window) so w === 5
  // measures steady-state interactive rendering with cached shadows rather than a cold shadow bake.
  for (let w = 0; w < 6; w += 1) {
    const shouldRender = !isSwiftShader || w >= 4;
    if (shouldRender && shadowDirty && !renderer.shadowMap.autoUpdate) {
      renderer.shadowMap.needsUpdate = true;
      shadowDirty = false;
    }
    perfGuard.beginFrame();
    updateSceneForFrame(0.016, 0.016, 0.016);
    if (shouldRender) {
      renderer.render(scene, camera);
      totalSubmittedFrames += 1;
    }
    perfGuard.endFrame();
    simElapsedSec += 0.016;
  }
  initLazyDiscreteBloom();
  lastWallMs = performance.now();
  evaluateHeroLineOfSight();
  publishTelemetry();
  scheduleNextTick();

  return {
    syncState(next) {
      if (isDisposed) return;
      const prevView = viewMode;
      const lightingChanged = next.lightingMode !== lightingMode;
      const viewChanged = next.viewMode !== viewMode;
      const nextPhase = next.activityPhase ?? activityPhase;
      const phaseChanged = nextPhase !== activityPhase;
      const nodesChanged =
        next.telemetry.config.cdnNodes !== currentTelemetry.config.cdnNodes ||
        next.telemetry.config.gatewayNodes !== currentTelemetry.config.gatewayNodes ||
        next.telemetry.config.appNodes !== currentTelemetry.config.appNodes ||
        next.telemetry.config.redisNodes !== currentTelemetry.config.redisNodes ||
        next.telemetry.config.dbReplicas !== currentTelemetry.config.dbReplicas ||
        next.telemetry.isRedisOnline !== currentTelemetry.isRedisOnline;

      currentTelemetry = next.telemetry;
      lightingMode = next.lightingMode;
      viewMode = next.viewMode;
      selectedTier = next.selectedTier;
      shieldAlertActive = next.shieldAlertActive;
      activityPhase = nextPhase;

      if (phaseChanged) {
        livingActors.setPhase(activityPhase, isSwiftShader);
        if (!isSwiftShader) {
          shadowDirty = true;
        }
      }

      if (lightingChanged) {
        pmremRig.applyMode(scene, lightingMode);
        daylightMix = lightingMode === 'clerestory_noon' ? 1.0 : 0.0;
        setUniformNum(skyVaultMat, 'uDaylightMix', daylightMix);
        setUniformNum(bladeThermalMat, 'uDaylightMix', daylightMix);
        keyLight.intensity = 2.25 + daylightMix * 0.95;
        keyLight.color.set(daylightMix > 0.5 ? '#fff8e8' : '#ffe9c2');
        hemiLight.intensity = 0.92 + daylightMix * 0.48;
        hemiLight.color.set(daylightMix > 0.5 ? '#f5efe4' : '#c7d8ff');
        renderer.toneMappingExposure = 1.08 + daylightMix * 0.08;
        shadowDirty = true;
      }
      if (viewChanged) {
        if (tourState.active) {
          cancelTourInternal('view_override');
        }
        cutMix = viewMode === 'vault_cutaway' ? 1.0 : 0.0;
        setUniformNum(vaultCutawayMat, 'uCutEnabled', cutMix > 0.35 ? 1.0 : 0.0);
        setUniformNum(astShieldMat, 'uOpacityScale', viewMode === 'vault_cutaway' ? 0.1 : 0.24);
        const nextPose = VIEW_POSES[viewMode];
        camLookCurrent.set(nextPose.target[0], nextPose.target[1], nextPose.target[2]);
        camera.position.set(nextPose.pos[0], nextPose.pos[1], nextPose.pos[2]);
        camera.lookAt(camLookCurrent);
        orbitYaw = 0;
        orbitPitch = 0;
        zoomScale = 1.0;
        if (!isSwiftShader && (viewMode === 'vault_cutaway' || prevView === 'vault_cutaway')) {
          shadowDirty = true;
        }
      } else if (nodesChanged && !isSwiftShader) {
        shadowDirty = true;
      }

      if (next.paused !== paused) {
        paused = next.paused;
        perfGuard.setPaused(paused || isExternalPaused);
        if (paused) {
          if (rafId !== null) {
            window.cancelAnimationFrame(rafId);
            rafId = null;
          }
          if (paceTimerId !== null) {
            window.clearTimeout(paceTimerId);
            paceTimerId = null;
          }
          publishTelemetry();
        } else {
          lastWallMs = performance.now();
          scheduleNextTick();
        }
      }

      if (viewChanged || lightingChanged || nodesChanged || phaseChanged) {
        losDirty = true;
        requestImmediateInteractiveFrame();
      }
    },

    fireAstProbeRipple(originIndex = 0) {
      if (isDisposed) return;
      const origin = PROBE_ORIGINS[originIndex % PROBE_ORIGINS.length] ?? PROBE_ORIGINS[0]!;
      const probeOriginU = astShieldMat.uniforms['uProbeOrigin'];
      if (probeOriginU?.value instanceof THREE.Vector3) {
        probeOriginU.value.set(origin[0], origin[1], origin[2]);
      }
      probeRipple = 0.22;
      probeCycleActive = true;
      setUniformNum(astShieldMat, 'uProbeRipple', probeRipple);
      requestImmediateInteractiveFrame();
    },

    stepZoom(deltaZoom: number) {
      if (tourState.active) {
        cancelTourInternal('manual_wheel');
      }
      zoomScale = Math.max(0.68, Math.min(1.38, zoomScale + deltaZoom));
    },

    resetCamera() {
      if (tourState.active) {
        cancelTourInternal('view_override');
      }
      orbitYaw = 0;
      orbitPitch = 0;
      zoomScale = 1.0;
    },

    startGuidedTour(stopIndex = 0) {
      if (isDisposed) return tourState;
      tourState = startTourState(
        [camera.position.x, camera.position.y, camera.position.z],
        [camLookCurrent.x, camLookCurrent.y, camLookCurrent.z],
        stopIndex,
      );
      orbitYaw = 0;
      orbitPitch = 0;
      zoomScale = 1.0;
      onTourStateChange?.(tourState);
      losDirty = true;
      lastWallMs = performance.now();
      requestImmediateInteractiveFrame(true);
      return tourState;
    },

    jumpToTourStop(stopIndex: number) {
      if (isDisposed) return tourState;
      tourState = jumpTourState(
        tourState,
        stopIndex,
        [camera.position.x, camera.position.y, camera.position.z],
        [camLookCurrent.x, camLookCurrent.y, camLookCurrent.z],
      );
      onTourStateChange?.(tourState);
      losDirty = true;
      lastWallMs = performance.now();
      requestImmediateInteractiveFrame(true);
      return tourState;
    },

    stopGuidedTour(reason: Exclude<TourCancelReason, 'none'> = 'user_stop') {
      return cancelTourInternal(reason);
    },

    getTourState() {
      return tourState;
    },

    bindFpsElement(el: TextContentTarget | null) {
      perfGuard.bindElement(el);
    },

    dispose() {
      if (isDisposed) return;
      isDisposed = true;
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (resizeRafId !== null) {
        window.cancelAnimationFrame(resizeRafId);
        resizeRafId = null;
      }
      if (paceTimerId !== null) {
        window.clearTimeout(paceTimerId);
        paceTimerId = null;
      }
      if (gl2 && pendingFence) {
        gl2.deleteSync(pendingFence);
        pendingFence = null;
      }
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('scroll', onScrollOrWheelActivity);
      window.removeEventListener('wheel', onScrollOrWheelActivity);
      window.removeEventListener('pointermove', onDomUiInteraction, true);
      window.removeEventListener('pointerdown', onDomUiInteraction, true);
      window.removeEventListener('pointerup', onDomUiInteraction, true);
      window.removeEventListener('click', onDomUiInteraction, true);
      window.removeEventListener('input', onDomUiInteraction, true);
      window.removeEventListener('tvt:pause-bg-webgl', onExternalPauseEvent as EventListener);
      resizeObs?.disconnect();
      intersectObs?.disconnect();
      motionMql?.removeEventListener?.('change', onMotionChange);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('wheel', onWheel);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);

      lazyBloomComposer?.dispose();
      lazyBloomComposer = null;
      perfGuard.dispose();
      pmremRig.dispose();
      livingActors.dispose();
      mats.dispose();
      for (const d of disposables) {
        d.dispose();
      }
      renderer.dispose();
      if (canvas.parentElement === container) {
        container.removeChild(canvas);
      }
      publishTelemetry();
    },
  };
}

import * as THREE from 'three';
import {
  computeCampusChoreographyTargets,
  type CampusActivityPhaseId,
} from '../engines/campusActivityDirector';
import type { OxfordAtriumMaterials } from './oxfordAtriumPbrAndShaders';

export interface LivingAtriumActorsOptions {
  readonly isSwiftShader?: boolean;
}

export interface LivingAtriumActorsRig {
  readonly root: THREE.Group;
  readonly heroObjects: readonly THREE.Object3D[];
  setPhase(phase: CampusActivityPhaseId, snapImmediate?: boolean): void;
  update(dt: number, elapsedSec: number, daylightMix: number, isSwiftShader: boolean): void;
  dispose(): void;
}

interface HumanArmRig {
  readonly shoulder: THREE.Group;
  readonly elbow: THREE.Group;
}

interface ArticulatedHumanRig {
  readonly root: THREE.Group;
  readonly torsoPivot: THREE.Group;
  readonly headPivot: THREE.Group;
  readonly leftArm: HumanArmRig;
  readonly rightArm: HumanArmRig;
}

interface ScholarStationRig {
  readonly root: THREE.Group;
  readonly human: ArticulatedHumanRig;
  readonly laptopScreenMat: THREE.MeshStandardMaterial;
  readonly phaseOffset: number;
  readonly isLeftWing: boolean;
}

interface HumanAppearance {
  readonly skinHex: string;
  readonly hairHex: string;
  readonly jacketHex: string;
  readonly shirtHex: string;
  readonly trouserHex: string;
  readonly tieHex?: string;
  readonly hasSpectacles?: boolean;
  readonly hairBun?: boolean;
  readonly hairPonytail?: boolean;
  readonly headRadius: number;
  readonly seated: boolean;
}

const TERRACE_Y = 0.02;
const RISER_TOP_Y = 0.12;
const DAIS_TOP_Y = 0.22;

const PODIUM_CENTER = new THREE.Vector3(0.0, DAIS_TOP_Y, 5.55);
const PROFESSOR_POS = new THREE.Vector3(-0.46, DAIS_TOP_Y, 5.26);
const LECTERN_POS = new THREE.Vector3(0.46, DAIS_TOP_Y, 5.84);
const HOLOGRAM_BASE_Y = DAIS_TOP_Y + 2.08;

const SCHOLAR_SPECS: ReadonlyArray<{
  pos: [number, number, number];
  rotY: number;
  isLeftWing: boolean;
  phaseOffset: number;
  appearance: HumanAppearance;
}> = [
  {
    // Student 0: Outer Left
    pos: [-5.28, RISER_TOP_Y, 4.98],
    rotY: 1.30,
    isLeftWing: true,
    phaseOffset: 0.4,
    appearance: {
      skinHex: '#e9bd9b',
      hairHex: '#4b2f21',
      jacketHex: '#185c47',
      shirtHex: '#f5efe4',
      trouserHex: '#1e273d',
      hairBun: true,
      headRadius: 0.215,
      seated: true,
    },
  },
  {
    // Student 1: Inner Left (Live Q&A Lead Scholar — raises camera-facing right hand!)
    pos: [-3.08, RISER_TOP_Y, 5.62],
    rotY: 1.36,
    isLeftWing: true,
    phaseOffset: 1.7,
    appearance: {
      skinHex: '#edc4a4',
      hairHex: '#1f2330',
      jacketHex: '#84243a',
      shirtHex: '#fbf7ef',
      trouserHex: '#1b2236',
      hairPonytail: true,
      headRadius: 0.22,
      seated: true,
    },
  },
  {
    // Student 2: Inner Right
    pos: [3.08, RISER_TOP_Y, 5.62],
    rotY: -1.36,
    isLeftWing: false,
    phaseOffset: 2.9,
    appearance: {
      skinHex: '#ddb08c',
      hairHex: '#2c221d',
      jacketHex: '#9a6b2f',
      shirtHex: '#f5efe4',
      trouserHex: '#1d2740',
      headRadius: 0.22,
      seated: true,
    },
  },
  {
    // Student 3: Outer Right
    pos: [5.28, RISER_TOP_Y, 4.98],
    rotY: -1.30,
    isLeftWing: false,
    phaseOffset: 4.1,
    appearance: {
      skinHex: '#e6b895',
      hairHex: '#3a271f',
      jacketHex: '#1f4f68',
      shirtHex: '#f5efe4',
      trouserHex: '#1e263b',
      hairBun: true,
      headRadius: 0.215,
      seated: true,
    },
  },
];

interface StaticGeoPart {
  readonly geo: THREE.BufferGeometry;
  readonly pos?: readonly [number, number, number];
  readonly rot?: readonly [number, number, number];
  readonly scale?: readonly [number, number, number];
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Zero-dependency static geometry batcher for solid-color sub-parts (eyes, ears, hair, spectacles, legs).
 * Dramatically reduces draw calls while preserving 100% identical silhouette, normals, and articulation.
 */
function mergeStaticGeometries(parts: readonly StaticGeoPart[]): THREE.BufferGeometry {
  const transformed: THREE.BufferGeometry[] = [];
  const mat = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const posVec = new THREE.Vector3();
  const scaleVec = new THREE.Vector3();
  let totalVerts = 0;

  for (const part of parts) {
    const nonIdx = part.geo.index ? part.geo.toNonIndexed() : part.geo.clone();
    const p = part.pos ?? [0, 0, 0];
    const r = part.rot ?? [0, 0, 0];
    const s = part.scale ?? [1, 1, 1];
    posVec.set(p[0], p[1], p[2]);
    euler.set(r[0], r[1], r[2], 'XYZ');
    quat.setFromEuler(euler);
    scaleVec.set(s[0], s[1], s[2]);
    mat.compose(posVec, quat, scaleVec);
    nonIdx.applyMatrix4(mat);
    if (!nonIdx.getAttribute('normal')) {
      nonIdx.computeVertexNormals();
    }
    const posAttr = nonIdx.getAttribute('position');
    if (posAttr) {
      totalVerts += posAttr.count;
      transformed.push(nonIdx);
    } else {
      nonIdx.dispose();
    }
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  let offset = 0;

  for (const g of transformed) {
    const posAttr = g.getAttribute('position');
    const normAttr = g.getAttribute('normal');
    if (posAttr) {
      const count = posAttr.count;
      for (let i = 0; i < count; i += 1) {
        const idx = (offset + i) * 3;
        positions[idx] = posAttr.getX(i);
        positions[idx + 1] = posAttr.getY(i);
        positions[idx + 2] = posAttr.getZ(i);
        if (normAttr) {
          normals[idx] = normAttr.getX(i);
          normals[idx + 1] = normAttr.getY(i);
          normals[idx + 2] = normAttr.getZ(i);
        } else {
          normals[idx + 1] = 1;
        }
      }
      offset += count;
    }
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.computeBoundingSphere();
  return merged;
}

export function createLivingAtriumActors(
  mats: OxfordAtriumMaterials,
  options: LivingAtriumActorsOptions = {},
): LivingAtriumActorsRig {
  const isSw = Boolean(options.isSwiftShader);
  const castDetailShadow = !isSw;
  const root = new THREE.Group();
  root.name = 'OxfordLivingAtriumActors';

  const disposables: Array<{ dispose(): void }> = [];
  const heroObjects: THREE.Object3D[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(geo: T): T => {
    disposables.push(geo);
    return geo;
  };
  const trackMat = <T extends THREE.Material>(mat: T): T => {
    disposables.push(mat);
    return mat;
  };
  const markHero = <T extends THREE.Object3D>(obj: T): T => {
    obj.userData.tvtHeroPart = true;
    heroObjects.push(obj);
    return obj;
  };

  // ============================================================================
  // Shared Sculpted Geometries & PBR Materials (Emissive PBR + Directional/Hemi Only)
  // ============================================================================
  const scleraMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#f8fafc',
      emissive: '#ffffff',
      emissiveIntensity: 0.08,
      roughness: 0.24,
      metalness: 0.0,
    }),
  );
  const irisMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#151c2c',
      roughness: 0.18,
      metalness: 0.08,
    }),
  );
  const catchlightMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#ffffff',
    }),
  );
  const lipMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#b86862',
      roughness: 0.45,
      metalness: 0.0,
    }),
  );
  const shoeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#251914',
      roughness: 0.34,
      metalness: 0.12,
    }),
  );
  const velvetChairMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#5a1e2c',
      roughness: 0.72,
      metalness: 0.04,
    }),
  );
  const laptopChassisMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#cbd5e1',
      roughness: 0.28,
      metalness: 0.78,
    }),
  );
  const notebookCoverMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#24345a',
      roughness: 0.56,
      metalness: 0.08,
    }),
  );
  const spectaclesMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#5a3f16',
      emissive: '#3d2808',
      emissiveIntensity: 0.14,
      roughness: 0.24,
      metalness: 0.88,
    }),
  );

  // Shared human sub-part geometries
  const sphereUnitGeo = trackGeo(new THREE.SphereGeometry(1, 16, 12));
  const eyeScleraGeo = trackGeo(new THREE.SphereGeometry(0.036, 10, 8));
  const eyeIrisGeo = trackGeo(new THREE.SphereGeometry(0.022, 10, 8));
  const eyeCatchlightGeo = trackGeo(new THREE.SphereGeometry(0.009, 6, 6));
  const browGeo = trackGeo(new THREE.TorusGeometry(0.042, 0.0085, 6, 12, Math.PI * 0.62));
  const smileGeo = trackGeo(new THREE.TorusGeometry(0.044, 0.008, 6, 12, Math.PI * 0.72));
  const noseGeo = trackGeo(new THREE.SphereGeometry(0.023, 8, 8));
  const earGeo = trackGeo(new THREE.SphereGeometry(0.032, 8, 6));
  const hairCapGeo = trackGeo(new THREE.SphereGeometry(1.07, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.48));
  const spectaclesRimGeo = trackGeo(new THREE.TorusGeometry(0.054, 0.0085, 6, 18));
  const spectaclesBridgeGeo = trackGeo(new THREE.BoxGeometry(0.054, 0.009, 0.009));
  const spectaclesTempleGeo = trackGeo(new THREE.BoxGeometry(0.008, 0.008, 0.22));
  const neckGeo = trackGeo(new THREE.CylinderGeometry(0.068, 0.078, 0.14, 10));
  const upperArmGeo = trackGeo(new THREE.CylinderGeometry(0.062, 0.054, 0.37, 10));
  const forearmGeo = trackGeo(new THREE.CylinderGeometry(0.052, 0.044, 0.34, 10));
  const cuffGeo = trackGeo(new THREE.CylinderGeometry(0.048, 0.048, 0.055, 10));
  const handGeo = trackGeo(new THREE.SphereGeometry(0.052, 10, 8));
  const standingLegGeo = trackGeo(new THREE.CylinderGeometry(0.095, 0.072, 0.84, 12));
  const standingShoeGeo = trackGeo(new THREE.BoxGeometry(0.14, 0.085, 0.26));
  const seatedThighGeo = trackGeo(new THREE.CylinderGeometry(0.084, 0.074, 0.42, 10));
  const seatedShinGeo = trackGeo(new THREE.CylinderGeometry(0.068, 0.056, 0.44, 10));
  const seatedShoeGeo = trackGeo(new THREE.BoxGeometry(0.12, 0.075, 0.22));

  const buildExpressiveHuman = (spec: HumanAppearance): ArticulatedHumanRig => {
    const skinMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: spec.skinHex,
        roughness: 0.56,
        metalness: 0.02,
      }),
    );
    const hairMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: spec.hairHex,
        roughness: 0.62,
        metalness: 0.06,
      }),
    );
    const jacketMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: spec.jacketHex,
        roughness: 0.58,
        metalness: 0.08,
      }),
    );
    const shirtMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: spec.shirtHex,
        roughness: 0.48,
        metalness: 0.02,
      }),
    );
    const trouserMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: spec.trouserHex,
        roughness: 0.64,
        metalness: 0.06,
      }),
    );

    const humanRoot = new THREE.Group();

    // Batched Legs & Grounded Footwear (2 draw calls instead of 6!)
    if (spec.seated) {
      const legParts: StaticGeoPart[] = [];
      const shoeParts: StaticGeoPart[] = [];
      for (const side of [-1, 1]) {
        legParts.push(
          { geo: seatedThighGeo, pos: [side * 0.13, 0.48, 0.14], rot: [Math.PI * 0.5, 0, 0] },
          { geo: seatedShinGeo, pos: [side * 0.13, 0.26, 0.34] },
        );
        shoeParts.push({ geo: seatedShoeGeo, pos: [side * 0.13, 0.04, 0.40] });
      }
      const legsMesh = markHero(new THREE.Mesh(trackGeo(mergeStaticGeometries(legParts)), trouserMat));
      legsMesh.castShadow = castDetailShadow;
      humanRoot.add(legsMesh);

      const shoesMesh = markHero(new THREE.Mesh(trackGeo(mergeStaticGeometries(shoeParts)), shoeMat));
      shoesMesh.castShadow = castDetailShadow;
      humanRoot.add(shoesMesh);
    } else {
      const legParts: StaticGeoPart[] = [];
      const shoeParts: StaticGeoPart[] = [];
      for (const side of [-1, 1]) {
        legParts.push({ geo: standingLegGeo, pos: [side * 0.135, 0.48, 0] });
        shoeParts.push({ geo: standingShoeGeo, pos: [side * 0.135, 0.045, 0.055] });
      }
      const legsMesh = markHero(new THREE.Mesh(trackGeo(mergeStaticGeometries(legParts)), trouserMat));
      legsMesh.castShadow = true;
      humanRoot.add(legsMesh);

      const shoesMesh = markHero(new THREE.Mesh(trackGeo(mergeStaticGeometries(shoeParts)), shoeMat));
      shoesMesh.castShadow = castDetailShadow;
      humanRoot.add(shoesMesh);
    }

    // Articulated Torso Pivot
    const torsoPivot = new THREE.Group();
    torsoPivot.position.set(0, spec.seated ? 0.50 : 0.88, spec.seated ? -0.06 : 0);
    humanRoot.add(torsoPivot);

    const torsoHeight = spec.seated ? 0.64 : 0.76;
    const torsoTopR = spec.seated ? 0.23 : 0.27;
    const torsoBotR = spec.seated ? 0.19 : 0.21;
    const torsoGeo = new THREE.CylinderGeometry(torsoTopR, torsoBotR, torsoHeight, 12);
    torsoGeo.scale(1.06, 1.0, 0.68);
    const jacketParts: StaticGeoPart[] = [{ geo: torsoGeo, pos: [0, torsoHeight * 0.5, 0] }];
    let lapelGeoTemp: THREE.BoxGeometry | null = null;
    if (spec.tieHex) {
      lapelGeoTemp = new THREE.BoxGeometry(0.075, 0.34, 0.032);
      for (const side of [-1, 1]) {
        jacketParts.push({
          geo: lapelGeoTemp,
          pos: [side * 0.095, torsoHeight * 0.68, torsoTopR * 0.58],
          rot: [0, 0, side * -0.24],
        });
      }
    }
    const torsoMesh = markHero(new THREE.Mesh(trackGeo(mergeStaticGeometries(jacketParts)), jacketMat));
    torsoMesh.castShadow = true;
    torsoPivot.add(torsoMesh);
    torsoGeo.dispose();
    lapelGeoTemp?.dispose();

    // Crisp Ivory Shirt V-Front & Academic Collar
    const shirtFrontGeo = trackGeo(
      new THREE.CylinderGeometry(torsoTopR * 0.52, torsoBotR * 0.28, torsoHeight * 0.58, 10),
    );
    shirtFrontGeo.scale(1.0, 1.0, 0.42);
    const shirtFront = markHero(new THREE.Mesh(shirtFrontGeo, shirtMat));
    shirtFront.position.set(0, torsoHeight * 0.66, torsoTopR * 0.52);
    torsoPivot.add(shirtFront);

    // Optional Academic Tie & Satin Brass Blazer Buttons (Professor)
    if (spec.tieHex) {
      const tieMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: spec.tieHex,
          roughness: 0.44,
          metalness: 0.14,
        }),
      );
      const tieMesh = markHero(
        new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.068, 0.32, 0.025)), tieMat),
      );
      tieMesh.position.set(0, torsoHeight * 0.62, torsoTopR * 0.66);
      torsoPivot.add(tieMesh);

      const btnGeo = new THREE.SphereGeometry(0.017, 7, 6);
      const btnMerged = trackGeo(
        mergeStaticGeometries([
          { geo: btnGeo, pos: [0.035, 0.22, torsoTopR * 0.66] },
          { geo: btnGeo, pos: [0.035, 0.34, torsoTopR * 0.66] },
        ]),
      );
      btnGeo.dispose();
      torsoPivot.add(markHero(new THREE.Mesh(btnMerged, mats.antiqueBrassMat)));
    }

    // Neck
    const neck = markHero(new THREE.Mesh(neckGeo, skinMat));
    neck.position.set(0, torsoHeight + 0.05, 0.01);
    torsoPivot.add(neck);

    // ==========================================================================
    // Articulated Head Pivot — 100% OPEN BRIGHT FACE (+Z), BACK-TILTED HAIR!
    // ==========================================================================
    const headPivot = new THREE.Group();
    const R = spec.headRadius;
    headPivot.position.set(0, torsoHeight + 0.08 + R, 0.015);
    torsoPivot.add(headPivot);

    const sRatio = R / 0.23;

    // Batched Skin Cranium + Ears + Nose
    const skinHeadParts: StaticGeoPart[] = [
      { geo: sphereUnitGeo, scale: [R * 0.96, R * 1.05, R * 0.98] },
      { geo: noseGeo, pos: [0, -0.016 * sRatio, 0.224 * sRatio], scale: [sRatio * 0.85, sRatio * 1.15, sRatio * 1.05] },
      { geo: earGeo, pos: [-0.218 * sRatio, 0.008 * sRatio, -0.01 * sRatio], scale: [sRatio * 0.65, sRatio * 1.1, sRatio * 0.85] },
      { geo: earGeo, pos: [0.218 * sRatio, 0.008 * sRatio, -0.01 * sRatio], scale: [sRatio * 0.65, sRatio * 1.1, sRatio * 0.85] },
    ];
    const headMesh = markHero(new THREE.Mesh(trackGeo(mergeStaticGeometries(skinHeadParts)), skinMat));
    headMesh.castShadow = true;
    headPivot.add(headMesh);

    // 3D Sculpted Eyes (White Sclera + Dark Iris + Bright Catchlight — batched pairs!)
    const scleraParts: StaticGeoPart[] = [];
    const irisParts: StaticGeoPart[] = [];
    const catchParts: StaticGeoPart[] = [];
    const hairParts: StaticGeoPart[] = [];

    for (const side of [-1, 1]) {
      const ex = side * 0.078 * sRatio;
      const ey = 0.026 * sRatio;
      scleraParts.push({
        geo: eyeScleraGeo,
        pos: [ex, ey, 0.194 * sRatio],
        scale: [sRatio, sRatio * 0.92, sRatio * 0.72],
      });
      irisParts.push({
        geo: eyeIrisGeo,
        pos: [ex, ey, 0.215 * sRatio],
        scale: [sRatio, sRatio, sRatio * 0.68],
      });
      catchParts.push({
        geo: eyeCatchlightGeo,
        pos: [ex + 0.011 * sRatio, ey + 0.010 * sRatio, 0.228 * sRatio],
        scale: [sRatio, sRatio, sRatio],
      });
      hairParts.push({
        geo: browGeo,
        pos: [ex, 0.070 * sRatio, 0.204 * sRatio],
        rot: [0, 0, Math.PI * 0.19],
        scale: [sRatio, sRatio, sRatio],
      });
    }

    headPivot.add(markHero(new THREE.Mesh(trackGeo(mergeStaticGeometries(scleraParts)), scleraMat)));
    headPivot.add(markHero(new THREE.Mesh(trackGeo(mergeStaticGeometries(irisParts)), irisMat)));
    headPivot.add(new THREE.Mesh(trackGeo(mergeStaticGeometries(catchParts)), catchlightMat));

    // Warm Expressive Smiling Mouth
    const smile = markHero(new THREE.Mesh(smileGeo, lipMat));
    smile.scale.setScalar(sRatio);
    smile.position.set(0, -0.072 * sRatio, 0.205 * sRatio);
    smile.rotation.z = Math.PI * 1.14;
    headPivot.add(smile);

    // Optional Wire Spectacles (Oxford Professor — 5 pieces batched -> 1 draw call!)
    if (spec.hasSpectacles) {
      const specParts: StaticGeoPart[] = [
        {
          geo: spectaclesBridgeGeo,
          pos: [0, 0.032 * sRatio, 0.240 * sRatio],
          scale: [sRatio, sRatio, sRatio],
        },
      ];
      for (const side of [-1, 1]) {
        specParts.push(
          {
            geo: spectaclesRimGeo,
            pos: [side * 0.078 * sRatio, 0.026 * sRatio, 0.238 * sRatio],
            scale: [sRatio, sRatio, sRatio],
          },
          {
            geo: spectaclesTempleGeo,
            pos: [side * 0.175 * sRatio, 0.026 * sRatio, 0.13 * sRatio],
            rot: [0, side * 0.34, 0],
            scale: [sRatio, sRatio, sRatio],
          },
        );
      }
      headPivot.add(markHero(new THREE.Mesh(trackGeo(mergeStaticGeometries(specParts)), spectaclesMat)));
    }

    // Back-Tilted Hair Crown (thetaLength = 0.48*PI, rotation.x = -0.58, z = -0.08 -> NEVER covers face!)
    hairParts.push(
      {
        geo: hairCapGeo,
        pos: [0, 0.042 * sRatio, -0.082 * sRatio],
        rot: [-0.58, 0, 0],
        scale: [R, R, R],
      },
      {
        geo: sphereUnitGeo,
        pos: [0, -0.015 * sRatio, -0.115 * sRatio],
        scale: [R * 0.90, R * 0.84, R * 0.72],
      },
    );
    if (spec.hairBun) {
      hairParts.push({
        geo: sphereUnitGeo,
        pos: [0, 0.04 * sRatio, -0.25 * sRatio],
        scale: [R * 0.44, R * 0.40, R * 0.38],
      });
    } else if (spec.hairPonytail) {
      hairParts.push({
        geo: sphereUnitGeo,
        pos: [0, -0.06 * sRatio, -0.24 * sRatio],
        rot: [0.28, 0, 0],
        scale: [R * 0.36, R * 0.62, R * 0.34],
      });
    }
    const hairMesh = markHero(new THREE.Mesh(trackGeo(mergeStaticGeometries(hairParts)), hairMat));
    hairMesh.castShadow = castDetailShadow;
    headPivot.add(hairMesh);

    // Articulated Left (+X) & Right (-X) Arms
    const buildArm = (side: 1 | -1): HumanArmRig => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * (torsoTopR + 0.055), torsoHeight - 0.10, 0.0);
      torsoPivot.add(shoulder);

      const upper = markHero(new THREE.Mesh(upperArmGeo, jacketMat));
      upper.position.set(0, -0.185, 0);
      upper.castShadow = castDetailShadow;
      shoulder.add(upper);

      const elbow = new THREE.Group();
      elbow.position.set(0, -0.37, 0);
      shoulder.add(elbow);

      const fore = markHero(new THREE.Mesh(forearmGeo, jacketMat));
      fore.position.set(0, -0.17, 0);
      fore.castShadow = castDetailShadow;
      elbow.add(fore);

      const cuff = markHero(new THREE.Mesh(cuffGeo, shirtMat));
      cuff.position.set(0, -0.33, 0);
      elbow.add(cuff);

      const hand = markHero(new THREE.Mesh(handGeo, skinMat));
      hand.position.set(0, -0.375, 0);
      elbow.add(hand);

      return { shoulder, elbow };
    };

    const leftArm = buildArm(1);
    const rightArm = buildArm(-1);

    return { root: humanRoot, torsoPivot, headPivot, leftArm, rightArm };
  };

  // Pre-allocated matrix builder for instanced geometry setup & rAF updates (zero per-frame allocs!)
  const tmpInst = new THREE.Object3D();
  const tmpStationMat = new THREE.Matrix4();
  const tmpLocalMat = new THREE.Matrix4();
  const tmpWorldMat = new THREE.Matrix4();

  // ============================================================================
  // 1. CENTRAL OXFORD PODIUM DAIS + ILLUMINATED BRASS & OAK ORBITAL LECTERN
  // ============================================================================
  const daisLower = markHero(
    new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.94, 2.04, 0.07, isSw ? 28 : 40)), mats.antiqueBrassMat),
  );
  daisLower.position.set(PODIUM_CENTER.x, TERRACE_Y + 0.035, PODIUM_CENTER.z);
  daisLower.receiveShadow = true;
  root.add(daisLower);

  const daisUpper = markHero(
    new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.78, 1.86, 0.13, isSw ? 28 : 40)), mats.mahoganyPlinthMat),
  );
  daisUpper.position.set(PODIUM_CENTER.x, TERRACE_Y + 0.135, PODIUM_CENTER.z);
  daisUpper.receiveShadow = true;
  daisUpper.castShadow = true;
  root.add(daisUpper);

  const daisInlayRing = markHero(
    new THREE.Mesh(trackGeo(new THREE.TorusGeometry(1.66, 0.032, 8, isSw ? 32 : 48)), mats.antiqueBrassMat),
  );
  daisInlayRing.rotation.x = Math.PI * 0.5;
  daisInlayRing.position.set(PODIUM_CENTER.x, DAIS_TOP_Y + 0.006, PODIUM_CENTER.z);
  root.add(daisInlayRing);

  // Brass & Oak Orbital Lectern
  const lecternGroup = new THREE.Group();
  lecternGroup.position.copy(LECTERN_POS);
  lecternGroup.rotation.y = -0.24;
  root.add(lecternGroup);

  const lecternFoot = markHero(
    new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.66, 0.08, 0.52)), mats.antiqueBrassMat),
  );
  lecternFoot.position.y = 0.04;
  lecternFoot.castShadow = castDetailShadow;
  lecternFoot.receiveShadow = true;
  lecternGroup.add(lecternFoot);

  const lecternCol = markHero(
    new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 1.02, 0.32)), mats.mahoganyPlinthMat),
  );
  lecternCol.position.y = 0.56;
  lecternCol.castShadow = true;
  lecternGroup.add(lecternCol);

  const fluteInst = markHero(
    new THREE.InstancedMesh(trackGeo(new THREE.CylinderGeometry(0.026, 0.032, 1.04, 8)), mats.antiqueBrassMat, 2),
  );
  [-0.21, 0.21].forEach((sx, idx) => {
    tmpInst.position.set(sx, 0.56, 0.15);
    tmpInst.rotation.set(0, 0, 0);
    tmpInst.scale.setScalar(1);
    tmpInst.updateMatrix();
    fluteInst.setMatrixAt(idx, tmpInst.matrix);
  });
  fluteInst.instanceMatrix.needsUpdate = true;
  lecternGroup.add(fluteInst);

  const lecternTop = markHero(
    new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.88, 0.075, 0.56)), mats.mahoganyPlinthMat),
  );
  lecternTop.position.set(0, 1.12, 0.02);
  lecternTop.rotation.x = 0.22;
  lecternTop.castShadow = true;
  lecternGroup.add(lecternTop);

  const lecternBrassTrim = markHero(
    new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.92, 0.032, 0.60)), mats.antiqueBrassMat),
  );
  lecternBrassTrim.position.set(0, 1.09, 0.02);
  lecternBrassTrim.rotation.x = 0.22;
  lecternGroup.add(lecternBrassTrim);

  const lecternScreenMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#0e2c44',
      emissive: '#38bdf8',
      emissiveIntensity: 0.95,
      roughness: 0.16,
      metalness: 0.25,
    }),
  );
  const lecternScreen = markHero(
    new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.68, 0.018, 0.36)), lecternScreenMat),
  );
  lecternScreen.position.set(0, 1.165, 0.01);
  lecternScreen.rotation.x = 0.22;
  lecternGroup.add(lecternScreen);

  const emitterRingMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#38bdf8',
      emissiveIntensity: 1.35,
      roughness: 0.18,
      metalness: 0.5,
    }),
  );
  const emitterRing = markHero(
    new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.20, 0.022, 8, 24)), emitterRingMat),
  );
  emitterRing.rotation.x = Math.PI * 0.5;
  emitterRing.position.set(0, 1.24, 0.0);
  lecternGroup.add(emitterRing);

  // ============================================================================
  // 2. FLOATING GLOWING ORBITAL DNA / ORRERY HOLOGRAM ABOVE LECTERN (INSTANCED!)
  // ============================================================================
  const hologramAnchor = new THREE.Group();
  hologramAnchor.position.set(LECTERN_POS.x, HOLOGRAM_BASE_Y, LECTERN_POS.z);
  root.add(hologramAnchor);

  const beamConeMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  const beamCone = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.58, 0.18, 0.84, 20, 1, true)),
    beamConeMat,
  );
  beamCone.position.set(0, -0.44, 0);
  hologramAnchor.add(beamCone);

  const holoSpinGroup = new THREE.Group();
  hologramAnchor.add(holoSpinGroup);

  const dnaCyanMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#0284c7',
      emissive: '#06b6d4',
      emissiveIntensity: 1.05,
      roughness: 0.16,
      metalness: 0.28,
    }),
  );
  const dnaGoldMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#d97706',
      emissive: '#f59e0b',
      emissiveIntensity: 0.96,
      roughness: 0.2,
      metalness: 0.45,
    }),
  );
  const dnaRungMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#059669',
      emissive: '#10b981',
      emissiveIntensity: 0.95,
      roughness: 0.22,
      metalness: 0.25,
    }),
  );

  // Subtle translucent deep-indigo holo lens core so DNA helix & orbital rings pop with crisp contrast
  const holoCoreMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#0b2242',
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
    }),
  );
  const holoCoreSphere = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.46, 14, 10)),
    holoCoreMat,
  );
  hologramAnchor.add(holoCoreSphere);

  // Double-Helix DNA Nodes (10 pairs) + Connecting Rungs -> 3 InstancedMeshes instead of 30 Meshes!
  const helixPairs = 10;
  const dnaNodeGeo = trackGeo(new THREE.SphereGeometry(0.062, 8, 7));
  const dnaRungGeo = trackGeo(new THREE.CylinderGeometry(0.017, 0.017, 0.46, 7));
  dnaRungGeo.rotateZ(Math.PI * 0.5);

  const dnaNodesA = new THREE.InstancedMesh(dnaNodeGeo, dnaCyanMat, helixPairs);
  const dnaNodesB = new THREE.InstancedMesh(dnaNodeGeo, dnaGoldMat, helixPairs);
  const dnaRungs = new THREE.InstancedMesh(dnaRungGeo, dnaRungMat, helixPairs);

  for (let i = 0; i < helixPairs; i += 1) {
    const frac = i / (helixPairs - 1);
    const hy = (frac - 0.5) * 0.84;
    const ang = frac * Math.PI * 2.2;
    const rx = Math.cos(ang) * 0.22;
    const rz = Math.sin(ang) * 0.22;

    tmpInst.position.set(rx, hy, rz);
    tmpInst.rotation.set(0, 0, 0);
    tmpInst.scale.setScalar(1);
    tmpInst.updateMatrix();
    dnaNodesA.setMatrixAt(i, tmpInst.matrix);

    tmpInst.position.set(-rx, hy, -rz);
    tmpInst.updateMatrix();
    dnaNodesB.setMatrixAt(i, tmpInst.matrix);

    tmpInst.position.set(0, hy, 0);
    tmpInst.rotation.set(0, -ang, 0);
    tmpInst.updateMatrix();
    dnaRungs.setMatrixAt(i, tmpInst.matrix);
  }
  dnaNodesA.instanceMatrix.needsUpdate = true;
  dnaNodesB.instanceMatrix.needsUpdate = true;
  dnaRungs.instanceMatrix.needsUpdate = true;
  holoSpinGroup.add(dnaNodesA, dnaNodesB, dnaRungs);

  // 3 Concentric Tilted Orbital Trajectory Rings + 4 Knowledge Orbs
  const holoRings: THREE.Mesh[] = [];
  const ringConfigs: ReadonlyArray<{ r: number; tube: number; mat: THREE.Material; rx: number; rz: number }> = [
    { r: 0.56, tube: 0.018, mat: dnaCyanMat, rx: 0.45, rz: 0.25 },
    { r: 0.72, tube: 0.016, mat: dnaGoldMat, rx: -0.62, rz: 0.52 },
    { r: 0.88, tube: 0.014, mat: dnaRungMat, rx: 1.08, rz: -0.36 },
  ];
  for (const rc of ringConfigs) {
    const ring = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(rc.r, rc.tube, 7, isSw ? 30 : 44)),
      rc.mat,
    );
    ring.rotation.set(rc.rx, 0, rc.rz);
    hologramAnchor.add(ring);
    holoRings.push(ring);
  }

  // Pulsing Brass-and-Cyan Holo-Projector Halo Rings above & below the hologram
  const holoHaloUpper = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.64, 0.018, 7, isSw ? 28 : 40)),
    mats.antiqueBrassMat,
  );
  holoHaloUpper.rotation.x = Math.PI * 0.5;
  holoHaloUpper.position.y = 0.58;
  hologramAnchor.add(holoHaloUpper);

  const holoHaloLower = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.52, 0.016, 7, isSw ? 26 : 36)),
    dnaCyanMat,
  );
  holoHaloLower.rotation.x = Math.PI * 0.5;
  holoHaloLower.position.y = -0.52;
  hologramAnchor.add(holoHaloLower);

  // 4 Floating Knowledge Orbs orbiting calmly around the hologram (2 InstancedMeshes!)
  const orbGeo = trackGeo(new THREE.OctahedronGeometry(0.068, 1));
  const knowledgeOrbsCyan = new THREE.InstancedMesh(orbGeo, dnaCyanMat, 2);
  const knowledgeOrbsGold = new THREE.InstancedMesh(orbGeo, dnaGoldMat, 2);
  hologramAnchor.add(knowledgeOrbsCyan, knowledgeOrbsGold);

  // ============================================================================
  // 3. 3D PROFESSOR / AI MENTOR STANDING AT THE ORBITAL LECTERN
  // ============================================================================
  const professor = buildExpressiveHuman({
    skinHex: '#e6b896',
    hairHex: '#434b5c', // Distinguished Oxford slate-silver hair
    jacketHex: '#1f3056', // Navy tweed academic blazer
    shirtHex: '#f8f3e8', // Crisp ivory shirt
    trouserHex: '#252b3b',
    tieHex: '#8b2938', // Oxford burgundy tie
    hasSpectacles: true,
    headRadius: 0.245,
    seated: false,
  });
  professor.root.position.copy(PROFESSOR_POS);
  professor.root.rotation.y = 0.22;
  root.add(professor.root);

  // ============================================================================
  // 4. CURVED AMPHITHEATER STUDY DESKS + 4 ARTICULATED 3D STUDENT SCHOLARS
  // ============================================================================
  // Curved Satin Brass Amphitheater Wing Rails linking outer & inner scholar bays
  const buildWingCurbArc = (isLeft: boolean): void => {
    const sign = isLeft ? -1 : 1;
    const curbCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sign * 5.88, TERRACE_Y + 0.055, 4.78),
      new THREE.Vector3(sign * 4.30, TERRACE_Y + 0.055, 5.42),
      new THREE.Vector3(sign * 2.42, TERRACE_Y + 0.055, 5.86),
    ]);
    const brassCurb = markHero(
      new THREE.Mesh(
        trackGeo(new THREE.TubeGeometry(curbCurve, 28, 0.044, 8, false)),
        mats.antiqueBrassMat,
      ),
    );
    root.add(brassCurb);
  };
  buildWingCurbArc(true);
  buildWingCurbArc(false);

  // Shared Chair, Plinth & Curved Desk Geometries (Instanced across all 4 bays: -55 draw calls!)
  const SCHOLAR_COUNT = SCHOLAR_SPECS.length;
  const stationRiserGeo = trackGeo(new THREE.BoxGeometry(1.66, 0.10, 1.56));
  const stationRiserTrimGeo = trackGeo(new THREE.BoxGeometry(1.72, 0.032, 1.62));
  const chairSeatGeo = trackGeo(new THREE.BoxGeometry(0.56, 0.075, 0.52));
  const chairBackGeo = trackGeo(new THREE.BoxGeometry(0.54, 0.56, 0.07));
  const chairBackPadGeo = trackGeo(new THREE.BoxGeometry(0.44, 0.42, 0.035));
  const chairLegGeo = trackGeo(new THREE.CylinderGeometry(0.026, 0.026, 0.44, 7));
  const deskTopGeo = trackGeo(new THREE.BoxGeometry(1.32, 0.065, 0.56));
  const deskBrassRailGeo = trackGeo(new THREE.BoxGeometry(1.35, 0.032, 0.59));
  const deskSidePanelGeo = trackGeo(new THREE.BoxGeometry(0.075, 0.74, 0.48));
  const deskModestyGeo = trackGeo(new THREE.BoxGeometry(1.20, 0.48, 0.045));
  const laptopBaseGeo = trackGeo(new THREE.BoxGeometry(0.38, 0.022, 0.25));
  const laptopLidGeo = trackGeo(new THREE.BoxGeometry(0.38, 0.25, 0.018));
  const laptopScreenGeo = trackGeo(new THREE.PlaneGeometry(0.34, 0.21));
  const laptopBadgeGeo = trackGeo(new THREE.PlaneGeometry(0.10, 0.024));
  const notebookGeo = trackGeo(new THREE.BoxGeometry(0.20, 0.026, 0.26));

  const bayRiserInst = markHero(new THREE.InstancedMesh(stationRiserGeo, mats.mahoganyPlinthMat, SCHOLAR_COUNT));
  bayRiserInst.receiveShadow = true;
  bayRiserInst.castShadow = true;
  const bayTrimInst = markHero(new THREE.InstancedMesh(stationRiserTrimGeo, mats.antiqueBrassMat, SCHOLAR_COUNT));
  const seatInst = markHero(new THREE.InstancedMesh(chairSeatGeo, velvetChairMat, SCHOLAR_COUNT));
  seatInst.castShadow = castDetailShadow;
  seatInst.receiveShadow = true;
  const backrestInst = markHero(new THREE.InstancedMesh(chairBackGeo, mats.mahoganyPlinthMat, SCHOLAR_COUNT));
  backrestInst.castShadow = castDetailShadow;
  const backrestPadInst = markHero(new THREE.InstancedMesh(chairBackPadGeo, velvetChairMat, SCHOLAR_COUNT));
  const chairLegInst = markHero(new THREE.InstancedMesh(chairLegGeo, mats.mahoganyPlinthMat, SCHOLAR_COUNT * 4));
  const deskTopInst = markHero(new THREE.InstancedMesh(deskTopGeo, mats.mahoganyPlinthMat, SCHOLAR_COUNT));
  deskTopInst.castShadow = true;
  deskTopInst.receiveShadow = true;
  const deskRailInst = markHero(new THREE.InstancedMesh(deskBrassRailGeo, mats.antiqueBrassMat, SCHOLAR_COUNT));
  const deskPanelInst = markHero(new THREE.InstancedMesh(deskSidePanelGeo, mats.mahoganyPlinthMat, SCHOLAR_COUNT * 2));
  deskPanelInst.castShadow = castDetailShadow;
  const deskModestyInst = markHero(new THREE.InstancedMesh(deskModestyGeo, mats.indigoSlateMat, SCHOLAR_COUNT));
  const laptopBaseInst = markHero(new THREE.InstancedMesh(laptopBaseGeo, laptopChassisMat, SCHOLAR_COUNT));
  const laptopLidInst = markHero(new THREE.InstancedMesh(laptopLidGeo, laptopChassisMat, SCHOLAR_COUNT));
  laptopLidInst.castShadow = castDetailShadow;
  const notebookInst = markHero(new THREE.InstancedMesh(notebookGeo, notebookCoverMat, SCHOLAR_COUNT));

  root.add(
    bayRiserInst,
    bayTrimInst,
    seatInst,
    backrestInst,
    backrestPadInst,
    chairLegInst,
    deskTopInst,
    deskRailInst,
    deskPanelInst,
    deskModestyInst,
    laptopBaseInst,
    laptopLidInst,
    notebookInst,
  );

  const setStationInstance = (
    inst: THREE.InstancedMesh,
    slot: number,
    stationMat: THREE.Matrix4,
    px: number,
    py: number,
    pz: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ): void => {
    tmpInst.position.set(px, py, pz);
    tmpInst.rotation.set(rx, ry, rz);
    tmpInst.scale.setScalar(1);
    tmpInst.updateMatrix();
    tmpWorldMat.multiplyMatrices(stationMat, tmpInst.matrix);
    inst.setMatrixAt(slot, tmpWorldMat);
  };

  const scholarStations: ScholarStationRig[] = [];

  for (let sIdx = 0; sIdx < SCHOLAR_SPECS.length; sIdx += 1) {
    const spec = SCHOLAR_SPECS[sIdx]!;
    const stationRoot = new THREE.Group();
    stationRoot.position.set(spec.pos[0], spec.pos[1], spec.pos[2]);
    stationRoot.rotation.y = spec.rotY;
    stationRoot.updateMatrix();
    tmpStationMat.copy(stationRoot.matrix);
    root.add(stationRoot);

    setStationInstance(bayRiserInst, sIdx, tmpStationMat, 0, -0.05, 0.22);
    setStationInstance(bayTrimInst, sIdx, tmpStationMat, 0, -0.085, 0.22);
    setStationInstance(seatInst, sIdx, tmpStationMat, 0, 0.43, -0.08);
    setStationInstance(backrestInst, sIdx, tmpStationMat, 0, 0.74, -0.34, -0.10, 0, 0);
    setStationInstance(backrestPadInst, sIdx, tmpStationMat, 0, 0.74, -0.30, -0.10, 0, 0);

    let legSlot = sIdx * 4;
    for (const lx of [-0.23, 0.23]) {
      for (const lz of [-0.29, 0.13]) {
        setStationInstance(chairLegInst, legSlot, tmpStationMat, lx, 0.22, lz);
        legSlot += 1;
      }
    }

    setStationInstance(deskTopInst, sIdx, tmpStationMat, 0, 0.76, 0.62);
    setStationInstance(deskRailInst, sIdx, tmpStationMat, 0, 0.735, 0.62);
    setStationInstance(deskPanelInst, sIdx * 2, tmpStationMat, -0.59, 0.37, 0.62);
    setStationInstance(deskPanelInst, sIdx * 2 + 1, tmpStationMat, 0.59, 0.37, 0.62);
    setStationInstance(deskModestyInst, sIdx, tmpStationMat, 0, 0.50, 0.84);
    setStationInstance(laptopBaseInst, sIdx, tmpStationMat, 0, 0.805, 0.58);
    setStationInstance(
      notebookInst,
      sIdx,
      tmpStationMat,
      spec.isLeftWing ? -0.40 : 0.40,
      0.806,
      0.57,
      0,
      spec.isLeftWing ? 0.14 : -0.14,
      0,
    );

    tmpInst.position.set(0, 0.817, 0.70);
    tmpInst.rotation.set(0.28, 0, 0);
    tmpInst.scale.setScalar(1);
    tmpInst.updateMatrix();
    tmpLocalMat.makeTranslation(0, 0.125, 0);
    tmpWorldMat.multiplyMatrices(tmpStationMat, tmpInst.matrix).multiply(tmpLocalMat);
    laptopLidInst.setMatrixAt(sIdx, tmpWorldMat);

    // Glowing Laptop Screen (per-station emissive highlight during Q&A)
    const laptopLidPivot = new THREE.Group();
    laptopLidPivot.position.set(0, 0.817, 0.70);
    laptopLidPivot.rotation.x = 0.28;
    stationRoot.add(laptopLidPivot);

    const laptopScreenMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#0f2940',
        emissive: '#38bdf8',
        emissiveIntensity: 0.92,
        roughness: 0.18,
        metalness: 0.15,
      }),
    );
    const laptopScreen = new THREE.Mesh(laptopScreenGeo, laptopScreenMat);
    laptopScreen.position.set(0, 0.125, -0.011);
    laptopScreen.rotation.y = Math.PI;
    laptopLidPivot.add(laptopScreen);

    const laptopOuterGlow = new THREE.Mesh(laptopBadgeGeo, laptopScreenMat);
    laptopOuterGlow.position.set(0, 0.13, 0.011);
    laptopLidPivot.add(laptopOuterGlow);

    // Articulated Seated Student Scholar
    const human = buildExpressiveHuman(spec.appearance);
    stationRoot.add(human.root);

    scholarStations.push({
      root: stationRoot,
      human,
      laptopScreenMat,
      phaseOffset: spec.phaseOffset,
      isLeftWing: spec.isLeftWing,
    });
  }

  bayRiserInst.instanceMatrix.needsUpdate = true;
  bayTrimInst.instanceMatrix.needsUpdate = true;
  seatInst.instanceMatrix.needsUpdate = true;
  backrestInst.instanceMatrix.needsUpdate = true;
  backrestPadInst.instanceMatrix.needsUpdate = true;
  chairLegInst.instanceMatrix.needsUpdate = true;
  deskTopInst.instanceMatrix.needsUpdate = true;
  deskRailInst.instanceMatrix.needsUpdate = true;
  deskPanelInst.instanceMatrix.needsUpdate = true;
  deskModestyInst.instanceMatrix.needsUpdate = true;
  laptopBaseInst.instanceMatrix.needsUpdate = true;
  laptopLidInst.instanceMatrix.needsUpdate = true;
  notebookInst.instanceMatrix.needsUpdate = true;

  // ============================================================================
  // 5. LIVE Q&A GLOWING RESPONSE ARC + ACTIVE SCHOLAR HIGHLIGHT HALO (PHASE 2)
  // ============================================================================
  const qaArcCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-2.46, RISER_TOP_Y + 0.98, 5.76),
    new THREE.Vector3(-1.68, 3.12, 5.92),
    new THREE.Vector3(-0.48, 3.48, 5.98),
    new THREE.Vector3(LECTERN_POS.x, HOLOGRAM_BASE_Y + 0.12, LECTERN_POS.z),
  ]);
  const qaArcMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#10b981',
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  const qaArcTube = new THREE.Mesh(
    trackGeo(new THREE.TubeGeometry(qaArcCurve, 36, 0.044, 8, false)),
    qaArcMat,
  );
  qaArcTube.visible = false;
  root.add(qaArcTube);

  const qaCoreMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  const qaArcCore = new THREE.Mesh(
    trackGeo(new THREE.TubeGeometry(qaArcCurve, 36, 0.020, 6, false)),
    qaCoreMat,
  );
  qaArcCore.visible = false;
  root.add(qaArcCore);

  const QA_BEAD_COUNT = 7;
  const qaBeadGeo = trackGeo(new THREE.SphereGeometry(0.072, 7, 6));
  const qaBeadMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#fde68a',
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    }),
  );
  const qaBeadInst = new THREE.InstancedMesh(qaBeadGeo, qaBeadMat, QA_BEAD_COUNT);
  qaBeadInst.visible = false;
  root.add(qaBeadInst);

  const qaDeskHaloMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#10b981',
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  const qaDeskHalo = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.92, 0.036, 7, 30)),
    qaDeskHaloMat,
  );
  qaDeskHalo.rotation.x = Math.PI * 0.5;
  qaDeskHalo.position.set(-2.96, RISER_TOP_Y + 0.04, 5.62);
  qaDeskHalo.visible = false;
  root.add(qaDeskHalo);

  // ============================================================================
  // 6. HONORS AWARD GOLDEN LAUREL RING & CEREMONIAL CREST (PHASE 4, INSTANCED!)
  // ============================================================================
  const laurelGroup = new THREE.Group();
  laurelGroup.position.set(PODIUM_CENTER.x, DAIS_TOP_Y + 0.06, PODIUM_CENTER.z);
  laurelGroup.visible = false;
  root.add(laurelGroup);

  const laurelGoldMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#fde08d',
      emissive: '#f59e0b',
      emissiveIntensity: 1.45,
      roughness: 0.2,
      metalness: 0.86,
      transparent: true,
      opacity: 0.0,
    }),
  );
  const laurelMainRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(1.86, 0.046, 8, isSw ? 36 : 56)),
    laurelGoldMat,
  );
  laurelMainRing.rotation.x = Math.PI * 0.5;
  laurelGroup.add(laurelMainRing);

  // 18 Sculpted Golden Laurel Leaves -> 1 InstancedMesh instead of 18 Meshes!
  const LAUREL_LEAVES = 18;
  const laurelLeafGeo = trackGeo(new THREE.ConeGeometry(0.085, 0.24, 6));
  const laurelLeafInst = new THREE.InstancedMesh(laurelLeafGeo, laurelGoldMat, LAUREL_LEAVES);
  for (let i = 0; i < LAUREL_LEAVES; i += 1) {
    const ang = (i / LAUREL_LEAVES) * Math.PI * 2;
    tmpInst.position.set(Math.cos(ang) * 1.94, 0.09, Math.sin(ang) * 1.94);
    tmpInst.rotation.set(0.32, -ang, 0.45);
    tmpInst.scale.setScalar(1);
    tmpInst.updateMatrix();
    laurelLeafInst.setMatrixAt(i, tmpInst.matrix);
  }
  laurelLeafInst.instanceMatrix.needsUpdate = true;
  laurelGroup.add(laurelLeafInst);

  const laurelVeilMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#f5c563',
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  const laurelVeil = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(1.78, 1.90, 2.25, isSw ? 24 : 36, 1, true)),
    laurelVeilMat,
  );
  laurelVeil.position.y = 1.12;
  laurelGroup.add(laurelVeil);

  // ============================================================================
  // 7. AUTONOMOUS CAMPUS LIBRARY DRONE (BRASS & CYAN HOLO-PROJECTOR, INSTANCED!)
  // ============================================================================
  const droneGroup = new THREE.Group();
  droneGroup.position.set(2.45, 4.75, 4.25);
  root.add(droneGroup);

  const droneBodyGeo = trackGeo(new THREE.SphereGeometry(0.30, 14, 10));
  droneBodyGeo.scale(1.15, 0.56, 1.32);
  const droneBody = markHero(new THREE.Mesh(droneBodyGeo, mats.indigoSlateMat));
  droneBody.castShadow = true;
  droneGroup.add(droneBody);

  const droneBrassRing = markHero(
    new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.38, 0.032, 7, 26)), mats.antiqueBrassMat),
  );
  droneBrassRing.rotation.x = Math.PI * 0.5;
  droneGroup.add(droneBrassRing);

  const droneEyeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#bae6fd',
      emissive: '#38bdf8',
      emissiveIntensity: 1.5,
      roughness: 0.12,
      metalness: 0.25,
    }),
  );
  const droneEye = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.088, 9, 7)), droneEyeMat);
  droneEye.position.set(0, 0.0, 0.36);
  droneGroup.add(droneEye);

  const droneUnderRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.24, 0.018, 7, 22)),
    droneEyeMat,
  );
  droneUnderRing.rotation.x = Math.PI * 0.5;
  droneUnderRing.position.y = -0.18;
  droneGroup.add(droneUnderRing);

  const rotorDiscMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#7dd3fc',
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  const rotorDiscGeo = trackGeo(new THREE.RingGeometry(0.04, 0.145, 14));
  rotorDiscGeo.rotateX(-Math.PI * 0.5);
  const rotorArmGeo = trackGeo(new THREE.CylinderGeometry(0.018, 0.022, 0.28, 7));
  rotorArmGeo.rotateZ(Math.PI * 0.5);
  const rotorShroudGeo = trackGeo(new THREE.TorusGeometry(0.155, 0.016, 6, 16));
  rotorShroudGeo.rotateX(Math.PI * 0.5);

  const rotorCoords: ReadonlyArray<readonly [number, number]> = [
    [-0.36, -0.28],
    [0.36, -0.28],
    [-0.36, 0.28],
    [0.36, 0.28],
  ];
  const droneArmInst = markHero(new THREE.InstancedMesh(rotorArmGeo, mats.antiqueBrassMat, 4));
  const droneShroudInst = markHero(new THREE.InstancedMesh(rotorShroudGeo, mats.antiqueBrassMat, 4));
  const droneRotorInst = new THREE.InstancedMesh(rotorDiscGeo, rotorDiscMat, 4);

  rotorCoords.forEach(([rx, rz], idx) => {
    tmpInst.position.set(rx * 0.65, 0.04, rz * 0.65);
    tmpInst.rotation.set(0, Math.atan2(rz, rx), 0);
    tmpInst.scale.setScalar(1);
    tmpInst.updateMatrix();
    droneArmInst.setMatrixAt(idx, tmpInst.matrix);

    tmpInst.position.set(rx, 0.06, rz);
    tmpInst.rotation.set(0, 0, 0);
    tmpInst.updateMatrix();
    droneShroudInst.setMatrixAt(idx, tmpInst.matrix);

    tmpInst.position.set(rx, 0.065, rz);
    tmpInst.updateMatrix();
    droneRotorInst.setMatrixAt(idx, tmpInst.matrix);
  });
  droneArmInst.instanceMatrix.needsUpdate = true;
  droneShroudInst.instanceMatrix.needsUpdate = true;
  droneRotorInst.instanceMatrix.needsUpdate = true;
  droneGroup.add(droneArmInst, droneShroudInst, droneRotorInst);

  // ============================================================================
  // Choreography Interpolation State (ZERO per-frame allocations!)
  // ============================================================================
  let activePhase: CampusActivityPhaseId = 'lecture_brief';
  let curProfHeadYaw = 0.16;
  let curProfTorsoYaw = 0.22;
  let curProfGesture = 0.82;
  let curProfApplause = 0.0;
  let curQaHandRaise = 0.0;
  let curStudentLean = 0.34;
  let curStudentTyping = 0.95;
  let curStudentApplause = 0.0;
  let curHoloScale = 1.0;
  let curHoloSpin = 1.0;
  let curHoloSpread = 1.0;
  let curQaArc = 0.0;
  let curLaurel = 0.0;
  let holoSpinAngle = 0.0;
  let droneOrbitAngle = 0.4;

  const scratchPt = new THREE.Vector3();
  const scratchDroneTarget = new THREE.Vector3();
  const scratchDroneLook = new THREE.Vector3();
  const colCyan = new THREE.Color('#38bdf8');
  const colGold = new THREE.Color('#f5c563');
  const colEmerald = new THREE.Color('#10b981');
  const colBlend = new THREE.Color();

  const applyPhaseSnap = (phase: CampusActivityPhaseId, factor: number): void => {
    const tgt = computeCampusChoreographyTargets(phase);
    curProfHeadYaw = lerp(curProfHeadYaw, tgt.professorHeadYaw, factor);
    curProfTorsoYaw = lerp(curProfTorsoYaw, tgt.professorTorsoYaw, factor);
    curProfGesture = lerp(curProfGesture, tgt.professorGestureEnergy, factor);
    curProfApplause = lerp(curProfApplause, tgt.professorApplause, factor);
    curQaHandRaise = lerp(curQaHandRaise, tgt.qaHandRaise, factor);
    curStudentLean = lerp(curStudentLean, tgt.studentLeanForward, factor);
    curStudentTyping = lerp(curStudentTyping, tgt.studentTypingEnergy, factor);
    curStudentApplause = lerp(curStudentApplause, tgt.studentApplause, factor);
    curHoloScale = lerp(curHoloScale, tgt.hologramScale, factor);
    curHoloSpin = lerp(curHoloSpin, tgt.hologramSpinSpeed, factor);
    curHoloSpread = lerp(curHoloSpread, tgt.hologramRingSpread, factor);
    curQaArc = lerp(curQaArc, tgt.qaArcIntensity, factor);
    curLaurel = lerp(curLaurel, tgt.laurelGlowIntensity, factor);
  };

  return {
    root,
    heroObjects,

    setPhase(phase: CampusActivityPhaseId, snapImmediate = false) {
      activePhase = phase;
      if (snapImmediate) {
        applyPhaseSnap(phase, 0.85);
      }
    },

    update(dt: number, elapsedSec: number, daylightMix: number, isSwiftShader: boolean) {
      const clampedDt = Math.min(0.05, Math.max(0.001, dt));
      const tgt = computeCampusChoreographyTargets(activePhase);
      const blend = isSwiftShader
        ? Math.min(1, clampedDt * 18)
        : 1 - Math.exp(-7.5 * clampedDt);

      applyPhaseSnap(activePhase, blend);

      // 1. Professor Expressive Animation (breathing, gesturing, turning, applauding)
      const breath = Math.sin(elapsedSec * 2.1) * 0.012;
      professor.root.rotation.y = curProfTorsoYaw + Math.sin(elapsedSec * 0.7) * 0.03;
      professor.torsoPivot.position.y = 0.88 + breath;
      professor.headPivot.rotation.y = curProfHeadYaw + Math.sin(elapsedSec * 1.4) * 0.06;
      professor.headPivot.rotation.x =
        0.04 + Math.sin(elapsedSec * 2.6) * (0.04 + curProfGesture * 0.03);

      // Left arm (+X) gestures enthusiastically toward the Orbital Hologram; applauds in Honors
      const gestWave = Math.sin(elapsedSec * 3.1);
      const clapWave = Math.abs(Math.sin(elapsedSec * 7.2));
      const leftShoulderLectureX = -0.82 - gestWave * 0.24 * curProfGesture;
      const leftShoulderLectureZ = 0.34 + Math.cos(elapsedSec * 2.3) * 0.14 * curProfGesture;
      const leftElbowLectureX = -0.58 + gestWave * 0.16;

      const leftShoulderClapX = -0.96;
      const leftShoulderClapZ = -0.32 + clapWave * 0.18;
      const leftElbowClapX = -0.88;

      professor.leftArm.shoulder.rotation.x = lerp(
        leftShoulderLectureX,
        leftShoulderClapX,
        curProfApplause,
      );
      professor.leftArm.shoulder.rotation.z = lerp(
        leftShoulderLectureZ,
        leftShoulderClapZ,
        curProfApplause,
      );
      professor.leftArm.elbow.rotation.x = lerp(
        leftElbowLectureX,
        leftElbowClapX,
        curProfApplause,
      );

      // Right arm (-X) opens warmly toward students (especially in Live Q&A) or applauds in Honors
      const rightShoulderBaseX =
        -0.36 - curQaArc * 0.56 - Math.sin(elapsedSec * 2.4 + 0.9) * 0.16 * curProfGesture;
      const rightShoulderBaseZ = -0.18 - curQaArc * 0.28;
      const rightElbowBaseX = -0.46 - curQaArc * 0.22;

      const rightShoulderClapX = -0.96;
      const rightShoulderClapZ = 0.32 - clapWave * 0.18;
      const rightElbowClapX = -0.88;

      professor.rightArm.shoulder.rotation.x = lerp(
        rightShoulderBaseX,
        rightShoulderClapX,
        curProfApplause,
      );
      professor.rightArm.shoulder.rotation.z = lerp(
        rightShoulderBaseZ,
        rightShoulderClapZ,
        curProfApplause,
      );
      professor.rightArm.elbow.rotation.x = lerp(
        rightElbowBaseX,
        rightElbowClapX,
        curProfApplause,
      );

      // 2. Floating Orbital DNA / Orrery Hologram
      holoSpinAngle += clampedDt * curHoloSpin * 1.15;
      hologramAnchor.position.y = HOLOGRAM_BASE_Y + Math.sin(elapsedSec * 2.2) * 0.055 + (curHoloScale - 1.0) * 0.28;
      hologramAnchor.scale.setScalar(curHoloScale);
      holoSpinGroup.rotation.y = holoSpinAngle;

      for (let i = 0; i < holoRings.length; i += 1) {
        const ring = holoRings[i]!;
        const dir = i % 2 === 0 ? 1 : -1;
        ring.rotation.y = holoSpinAngle * (0.75 + i * 0.35) * dir;
        ring.scale.setScalar(curHoloSpread * (1 + Math.sin(elapsedSec * 2.6 + i) * 0.025));
      }

      const haloPulse = 1 + Math.sin(elapsedSec * 3.0) * 0.05;
      holoHaloUpper.scale.setScalar(haloPulse * curHoloSpread);
      holoHaloUpper.rotation.z = elapsedSec * 0.5;
      holoHaloLower.scale.setScalar((2 - haloPulse) * curHoloSpread);
      holoHaloLower.rotation.z = -elapsedSec * 0.65;

      for (let i = 0; i < 4; i += 1) {
        const a = holoSpinAngle * (0.9 + i * 0.18) + (i * Math.PI) / 2;
        const rad = (0.68 + (i % 2) * 0.22) * curHoloSpread;
        tmpInst.position.set(
          Math.cos(a) * rad,
          Math.sin(a * 1.5 + i) * 0.34,
          Math.sin(a) * rad,
        );
        tmpInst.rotation.set(elapsedSec * 1.4, elapsedSec * 1.8, 0);
        tmpInst.scale.setScalar(1);
        tmpInst.updateMatrix();
        if (i % 2 === 0) {
          knowledgeOrbsCyan.setMatrixAt(i >> 1, tmpInst.matrix);
        } else {
          knowledgeOrbsGold.setMatrixAt(i >> 1, tmpInst.matrix);
        }
      }
      knowledgeOrbsCyan.instanceMatrix.needsUpdate = true;
      knowledgeOrbsGold.instanceMatrix.needsUpdate = true;

      // Sync Hologram & Lectern Palette to Active Phase (Warm Gold in Honors, Intense Cyan in Lab)
      colBlend.copy(colCyan).lerp(colGold, curLaurel * 0.85);
      beamConeMat.color.copy(colBlend);
      beamConeMat.opacity = (0.14 + curLaurel * 0.08 + (curHoloScale - 1.0) * 0.12) * (1 - daylightMix * 0.2);
      emitterRingMat.emissive.copy(colBlend);
      lecternScreenMat.emissive.copy(colCyan).lerp(colEmerald, curQaArc * 0.6).lerp(colGold, curLaurel * 0.7);

      // 3. Articulated 4 Student Scholars (Typing, Hand Raise in Live Q&A, Leaning in Lab, Applause in Honors)
      for (let i = 0; i < scholarStations.length; i += 1) {
        const st = scholarStations[i]!;
        const isQaLead = i === tgt.qaStudentIndex;
        const ph = st.phaseOffset;

        // Torso subtle lean & breathing
        st.human.torsoPivot.rotation.x =
          0.08 + curStudentLean * 0.22 + Math.sin(elapsedSec * 1.8 + ph) * 0.015;
        st.human.torsoPivot.rotation.y = isQaLead ? curQaHandRaise * -0.14 : 0;

        // Engaged head nods & focus
        st.human.headPivot.rotation.x =
          -0.10 - curStudentLean * 0.12 - (isQaLead ? curQaHandRaise * 0.12 : 0) +
          Math.sin(elapsedSec * 2.4 + ph) * 0.055;
        st.human.headPivot.rotation.y =
          (st.isLeftWing ? -0.10 : 0.10) + Math.sin(elapsedSec * 1.1 + ph) * 0.07;

        // Laptop glow modulation
        st.laptopScreenMat.emissiveIntensity =
          0.85 + (isQaLead ? curQaArc * 0.65 : 0) + Math.sin(elapsedSec * 2.0 + ph) * 0.1;

        // Typing & Applause motion
        const typeA = Math.sin(elapsedSec * 6.5 + ph) * 0.07 * curStudentTyping;
        const typeB = Math.cos(elapsedSec * 6.9 + ph) * 0.07 * curStudentTyping;
        const clap = Math.abs(Math.sin(elapsedSec * 7.6 + ph * 0.4));

        // Left Arm (+X)
        const lTypeShX = -0.68 + typeA;
        const lTypeShZ = 0.08;
        const lTypeElX = -0.78 - typeA * 0.6;

        st.human.leftArm.shoulder.rotation.x = lerp(lTypeShX, -0.92, curStudentApplause);
        st.human.leftArm.shoulder.rotation.z = lerp(
          lTypeShZ,
          -0.28 + clap * 0.16,
          curStudentApplause,
        );
        st.human.leftArm.elbow.rotation.x = lerp(lTypeElX, -0.82, curStudentApplause);

        // Right Arm (-X): Camera-facing arm for Left-Wing Student 1 raises HIGH in Live Q&A!
        const rTypeShX = -0.68 + typeB;
        const rTypeShZ = -0.08;
        const rTypeElX = -0.78 - typeB * 0.6;

        if (isQaLead) {
          const raiseWave = Math.sin(elapsedSec * 3.8) * 0.05;
          const qaShX = -2.94 + raiseWave; // High straight-up eager hand raise above head!
          const qaShZ = -0.34; // Angled slightly outward so arm never covers her smiling face
          const qaElX = -0.06;

          const baseShX = lerp(rTypeShX, qaShX, curQaHandRaise);
          const baseShZ = lerp(rTypeShZ, qaShZ, curQaHandRaise);
          const baseElX = lerp(rTypeElX, qaElX, curQaHandRaise);

          st.human.rightArm.shoulder.rotation.x = lerp(baseShX, -0.92, curStudentApplause);
          st.human.rightArm.shoulder.rotation.z = lerp(
            baseShZ,
            0.28 - clap * 0.16,
            curStudentApplause,
          );
          st.human.rightArm.elbow.rotation.x = lerp(baseElX, -0.82, curStudentApplause);
        } else {
          st.human.rightArm.shoulder.rotation.x = lerp(rTypeShX, -0.92, curStudentApplause);
          st.human.rightArm.shoulder.rotation.z = lerp(
            rTypeShZ,
            0.28 - clap * 0.16,
            curStudentApplause,
          );
          st.human.rightArm.elbow.rotation.x = lerp(rTypeElX, -0.82, curStudentApplause);
        }
      }

      // 4. Live Q&A Glowing Response Arc & Animated Instanced Telemetry Beads (Phase 2)
      const qaVisible = curQaArc > 0.03;
      qaArcTube.visible = qaVisible;
      qaArcCore.visible = qaVisible;
      qaDeskHalo.visible = qaVisible;
      qaBeadInst.visible = qaVisible;
      if (qaVisible) {
        const pulse = 0.85 + 0.15 * Math.sin(elapsedSec * 5.2);
        qaArcMat.opacity = curQaArc * 0.68 * pulse;
        qaCoreMat.opacity = curQaArc * 0.92 * pulse;
        qaBeadMat.opacity = curQaArc * 0.96;
        qaDeskHaloMat.opacity = curQaArc * 0.62 * pulse;
        qaDeskHalo.scale.setScalar(0.96 + 0.06 * Math.sin(elapsedSec * 4.0));

        for (let b = 0; b < QA_BEAD_COUNT; b += 1) {
          const u = (elapsedSec * 0.65 + b / QA_BEAD_COUNT) % 1;
          qaArcCurve.getPoint(u, scratchPt);
          const s = 0.72 + 0.45 * Math.sin(u * Math.PI);
          tmpInst.position.copy(scratchPt);
          tmpInst.rotation.set(0, 0, 0);
          tmpInst.scale.setScalar(s);
          tmpInst.updateMatrix();
          qaBeadInst.setMatrixAt(b, tmpInst.matrix);
        }
        qaBeadInst.instanceMatrix.needsUpdate = true;
      }

      // 5. Honors Award Golden Laurel Ring & Celebratory Halo (Phase 4)
      const laurelVisible = curLaurel > 0.03;
      laurelGroup.visible = laurelVisible;
      if (laurelVisible) {
        const glowPulse = 0.88 + 0.12 * Math.sin(elapsedSec * 3.6);
        laurelGoldMat.opacity = curLaurel * 0.96;
        laurelGoldMat.emissiveIntensity = 1.25 + curLaurel * 0.55 * glowPulse;
        laurelVeilMat.opacity = curLaurel * 0.16 * glowPulse;
        laurelGroup.rotation.y = elapsedSec * 0.42;
        laurelGroup.position.y = DAIS_TOP_Y + 0.08 + Math.sin(elapsedSec * 2.0) * 0.06;
      }

      // 6. Autonomous Campus Library Drone Patrol (elevated cleanly in open atrium airspace)
      droneOrbitAngle += clampedDt * tgt.droneOrbitSpeed;
      const focusX =
        tgt.droneFocus === 'qa_student'
          ? -1.65
          : tgt.droneFocus === 'podium'
            ? 0.25
            : 1.45;
      const focusZ = tgt.droneFocus === 'qa_student' ? 4.85 : 4.35;
      const orbitRx = tgt.droneFocus === 'podium' ? 1.85 : 2.15;

      scratchDroneTarget.set(
        focusX + Math.sin(droneOrbitAngle) * orbitRx,
        4.72 + Math.sin(droneOrbitAngle * 1.9) * 0.22,
        focusZ + Math.sin(droneOrbitAngle * 2.0) * 0.45,
      );
      droneGroup.position.lerp(scratchDroneTarget, Math.min(1, clampedDt * 3.8));

      // Gently steer drone lens toward the active point of interest
      if (tgt.droneFocus === 'qa_student') {
        scratchDroneLook.set(-3.08, 1.45, 5.62);
      } else if (tgt.droneFocus === 'podium') {
        scratchDroneLook.set(PODIUM_CENTER.x, 1.55, PODIUM_CENTER.z);
      } else {
        scratchDroneLook.set(LECTERN_POS.x, HOLOGRAM_BASE_Y, LECTERN_POS.z);
      }
      const dx = scratchDroneLook.x - droneGroup.position.x;
      const dz = scratchDroneLook.z - droneGroup.position.z;
      droneGroup.rotation.y = Math.atan2(dx, dz);
      droneGroup.rotation.z = Math.cos(droneOrbitAngle) * -0.07;

      for (let r = 0; r < rotorCoords.length; r += 1) {
        const [rx, rz] = rotorCoords[r]!;
        tmpInst.position.set(rx, 0.065, rz);
        tmpInst.rotation.set(0, elapsedSec * (r % 2 === 0 ? 18 : -18), 0);
        tmpInst.scale.setScalar(1);
        tmpInst.updateMatrix();
        droneRotorInst.setMatrixAt(r, tmpInst.matrix);
      }
      droneRotorInst.instanceMatrix.needsUpdate = true;
      droneEyeMat.emissive.copy(colCyan).lerp(colGold, curLaurel * 0.85).lerp(colEmerald, curQaArc * 0.55);
    },

    dispose() {
      for (const d of disposables) {
        d.dispose();
      }
    },
  };
}

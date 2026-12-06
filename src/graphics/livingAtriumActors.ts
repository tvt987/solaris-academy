import * as THREE from 'three';
import {
  computeCampusChoreographyTargets,
  type CampusActivityPhaseId,
} from '../engines/campusActivityDirector';
import type { OxfordAtriumMaterials } from './oxfordAtriumPbrAndShaders';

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

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function createLivingAtriumActors(
  mats: OxfordAtriumMaterials,
): LivingAtriumActorsRig {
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

    // Legs & Grounded Footwear
    if (spec.seated) {
      for (const side of [-1, 1]) {
        const thigh = markHero(new THREE.Mesh(seatedThighGeo, trouserMat));
        thigh.rotation.x = Math.PI * 0.5;
        thigh.position.set(side * 0.13, 0.48, 0.14);
        thigh.castShadow = true;
        humanRoot.add(thigh);

        const shin = markHero(new THREE.Mesh(seatedShinGeo, trouserMat));
        shin.position.set(side * 0.13, 0.26, 0.34);
        shin.castShadow = true;
        humanRoot.add(shin);

        const shoe = markHero(new THREE.Mesh(seatedShoeGeo, shoeMat));
        shoe.position.set(side * 0.13, 0.04, 0.40);
        shoe.castShadow = true;
        humanRoot.add(shoe);
      }
    } else {
      for (const side of [-1, 1]) {
        const leg = markHero(new THREE.Mesh(standingLegGeo, trouserMat));
        leg.position.set(side * 0.135, 0.48, 0);
        leg.castShadow = true;
        humanRoot.add(leg);

        const shoe = markHero(new THREE.Mesh(standingShoeGeo, shoeMat));
        shoe.position.set(side * 0.135, 0.045, 0.055);
        shoe.castShadow = true;
        humanRoot.add(shoe);
      }
    }

    // Articulated Torso Pivot
    const torsoPivot = new THREE.Group();
    torsoPivot.position.set(0, spec.seated ? 0.50 : 0.88, spec.seated ? -0.06 : 0);
    humanRoot.add(torsoPivot);

    const torsoHeight = spec.seated ? 0.64 : 0.76;
    const torsoTopR = spec.seated ? 0.23 : 0.27;
    const torsoBotR = spec.seated ? 0.19 : 0.21;
    const torsoGeo = trackGeo(new THREE.CylinderGeometry(torsoTopR, torsoBotR, torsoHeight, 14));
    torsoGeo.scale(1.06, 1.0, 0.68);
    const torsoMesh = markHero(new THREE.Mesh(torsoGeo, jacketMat));
    torsoMesh.position.y = torsoHeight * 0.5;
    torsoMesh.castShadow = true;
    torsoPivot.add(torsoMesh);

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

      const lapelGeo = trackGeo(new THREE.BoxGeometry(0.075, 0.34, 0.032));
      for (const side of [-1, 1]) {
        const lapel = markHero(new THREE.Mesh(lapelGeo, jacketMat));
        lapel.position.set(side * 0.095, torsoHeight * 0.68, torsoTopR * 0.58);
        lapel.rotation.z = side * -0.24;
        torsoPivot.add(lapel);
      }

      const btnGeo = trackGeo(new THREE.SphereGeometry(0.017, 8, 6));
      for (const by of [0.22, 0.34]) {
        const btn = markHero(new THREE.Mesh(btnGeo, mats.antiqueBrassMat));
        btn.position.set(0.035, by, torsoTopR * 0.66);
        torsoPivot.add(btn);
      }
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

    const headMesh = markHero(new THREE.Mesh(sphereUnitGeo, skinMat));
    headMesh.scale.set(R * 0.96, R * 1.05, R * 0.98);
    headMesh.castShadow = true;
    headPivot.add(headMesh);

    const sRatio = R / 0.23;

    // 3D Sculpted Eyes (White Sclera + Dark Iris + Bright Catchlight)
    for (const side of [-1, 1]) {
      const ex = side * 0.078 * sRatio;
      const ey = 0.026 * sRatio;

      const sclera = markHero(new THREE.Mesh(eyeScleraGeo, scleraMat));
      sclera.scale.set(sRatio, sRatio * 0.92, sRatio * 0.72);
      sclera.position.set(ex, ey, 0.194 * sRatio);
      headPivot.add(sclera);

      const iris = markHero(new THREE.Mesh(eyeIrisGeo, irisMat));
      iris.scale.set(sRatio, sRatio, sRatio * 0.68);
      iris.position.set(ex, ey, 0.215 * sRatio);
      headPivot.add(iris);

      const catchlight = new THREE.Mesh(eyeCatchlightGeo, catchlightMat);
      catchlight.scale.setScalar(sRatio);
      catchlight.position.set(ex + 0.011 * sRatio, ey + 0.010 * sRatio, 0.228 * sRatio);
      headPivot.add(catchlight);

      // Arched Eyebrow cleanly above eye
      const brow = markHero(new THREE.Mesh(browGeo, hairMat));
      brow.scale.setScalar(sRatio);
      brow.position.set(ex, 0.070 * sRatio, 0.204 * sRatio);
      brow.rotation.z = Math.PI * 0.19;
      headPivot.add(brow);

      // Ear on side
      const ear = markHero(new THREE.Mesh(earGeo, skinMat));
      ear.scale.set(sRatio * 0.65, sRatio * 1.1, sRatio * 0.85);
      ear.position.set(side * 0.218 * sRatio, 0.008 * sRatio, -0.01 * sRatio);
      headPivot.add(ear);
    }

    // Sculpted Nose
    const nose = markHero(new THREE.Mesh(noseGeo, skinMat));
    nose.scale.set(sRatio * 0.85, sRatio * 1.15, sRatio * 1.05);
    nose.position.set(0, -0.016 * sRatio, 0.224 * sRatio);
    headPivot.add(nose);

    // Warm Expressive Smiling Mouth
    const smile = markHero(new THREE.Mesh(smileGeo, lipMat));
    smile.scale.setScalar(sRatio);
    smile.position.set(0, -0.072 * sRatio, 0.205 * sRatio);
    smile.rotation.z = Math.PI * 1.14;
    headPivot.add(smile);

    // Optional Wire Spectacles (Oxford Professor)
    if (spec.hasSpectacles) {
      for (const side of [-1, 1]) {
        const rim = markHero(new THREE.Mesh(spectaclesRimGeo, spectaclesMat));
        rim.scale.setScalar(sRatio);
        rim.position.set(side * 0.078 * sRatio, 0.026 * sRatio, 0.238 * sRatio);
        headPivot.add(rim);

        const temple = markHero(new THREE.Mesh(spectaclesTempleGeo, spectaclesMat));
        temple.scale.setScalar(sRatio);
        temple.position.set(side * 0.175 * sRatio, 0.026 * sRatio, 0.13 * sRatio);
        temple.rotation.y = side * 0.34;
        headPivot.add(temple);
      }
      const bridge = markHero(new THREE.Mesh(spectaclesBridgeGeo, spectaclesMat));
      bridge.scale.setScalar(sRatio);
      bridge.position.set(0, 0.032 * sRatio, 0.240 * sRatio);
      headPivot.add(bridge);
    }

    // Back-Tilted Hair Crown (thetaLength = 0.48*PI, rotation.x = -0.58, z = -0.08 -> NEVER covers face!)
    const hairCrown = markHero(new THREE.Mesh(hairCapGeo, hairMat));
    hairCrown.scale.setScalar(R);
    hairCrown.position.set(0, 0.042 * sRatio, -0.082 * sRatio);
    hairCrown.rotation.x = -0.58;
    hairCrown.castShadow = true;
    headPivot.add(hairCrown);

    // Rear Cranium Hair Volume (strictly behind z <= -0.05)
    const rearHair = markHero(new THREE.Mesh(sphereUnitGeo, hairMat));
    rearHair.scale.set(R * 0.90, R * 0.84, R * 0.72);
    rearHair.position.set(0, -0.015 * sRatio, -0.115 * sRatio);
    headPivot.add(rearHair);

    if (spec.hairBun) {
      const bun = markHero(new THREE.Mesh(sphereUnitGeo, hairMat));
      bun.scale.set(R * 0.44, R * 0.40, R * 0.38);
      bun.position.set(0, 0.04 * sRatio, -0.25 * sRatio);
      headPivot.add(bun);
    } else if (spec.hairPonytail) {
      const pony = markHero(new THREE.Mesh(sphereUnitGeo, hairMat));
      pony.scale.set(R * 0.36, R * 0.62, R * 0.34);
      pony.position.set(0, -0.06 * sRatio, -0.24 * sRatio);
      pony.rotation.x = 0.28;
      headPivot.add(pony);
    }

    // Articulated Left (+X) & Right (-X) Arms
    const buildArm = (side: 1 | -1): HumanArmRig => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * (torsoTopR + 0.055), torsoHeight - 0.10, 0.0);
      torsoPivot.add(shoulder);

      const upper = markHero(new THREE.Mesh(upperArmGeo, jacketMat));
      upper.position.set(0, -0.185, 0);
      upper.castShadow = true;
      shoulder.add(upper);

      const elbow = new THREE.Group();
      elbow.position.set(0, -0.37, 0);
      shoulder.add(elbow);

      const fore = markHero(new THREE.Mesh(forearmGeo, jacketMat));
      fore.position.set(0, -0.17, 0);
      fore.castShadow = true;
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

  // ============================================================================
  // 1. CENTRAL OXFORD PODIUM DAIS + ILLUMINATED BRASS & OAK ORBITAL LECTERN
  // ============================================================================
  const daisLower = markHero(
    new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.94, 2.04, 0.07, 40)), mats.antiqueBrassMat),
  );
  daisLower.position.set(PODIUM_CENTER.x, TERRACE_Y + 0.035, PODIUM_CENTER.z);
  daisLower.receiveShadow = true;
  root.add(daisLower);

  const daisUpper = markHero(
    new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.78, 1.86, 0.13, 40)), mats.mahoganyPlinthMat),
  );
  daisUpper.position.set(PODIUM_CENTER.x, TERRACE_Y + 0.135, PODIUM_CENTER.z);
  daisUpper.receiveShadow = true;
  daisUpper.castShadow = true;
  root.add(daisUpper);

  const daisInlayRing = markHero(
    new THREE.Mesh(trackGeo(new THREE.TorusGeometry(1.66, 0.032, 10, 48)), mats.antiqueBrassMat),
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
  lecternFoot.castShadow = true;
  lecternFoot.receiveShadow = true;
  lecternGroup.add(lecternFoot);

  const lecternCol = markHero(
    new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 1.02, 0.32)), mats.mahoganyPlinthMat),
  );
  lecternCol.position.y = 0.56;
  lecternCol.castShadow = true;
  lecternGroup.add(lecternCol);

  for (const sx of [-0.21, 0.21]) {
    const flute = markHero(
      new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.026, 0.032, 1.04, 10)), mats.antiqueBrassMat),
    );
    flute.position.set(sx, 0.56, 0.15);
    lecternGroup.add(flute);
  }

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
    new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.20, 0.022, 8, 28)), emitterRingMat),
  );
  emitterRing.rotation.x = Math.PI * 0.5;
  emitterRing.position.set(0, 1.24, 0.0);
  lecternGroup.add(emitterRing);

  // ============================================================================
  // 2. FLOATING GLOWING ORBITAL DNA / ORRERY HOLOGRAM ABOVE LECTERN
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
    trackGeo(new THREE.CylinderGeometry(0.58, 0.18, 0.84, 24, 1, true)),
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
    trackGeo(new THREE.SphereGeometry(0.46, 16, 12)),
    holoCoreMat,
  );
  hologramAnchor.add(holoCoreSphere);

  // Double-Helix DNA Nodes (10 pairs) + Connecting Rungs
  const helixPairs = 10;
  const dnaNodeGeo = trackGeo(new THREE.SphereGeometry(0.062, 10, 8));
  const dnaRungGeo = trackGeo(new THREE.CylinderGeometry(0.017, 0.017, 0.46, 8));
  dnaRungGeo.rotateZ(Math.PI * 0.5);

  for (let i = 0; i < helixPairs; i += 1) {
    const frac = i / (helixPairs - 1);
    const hy = (frac - 0.5) * 0.84;
    const ang = frac * Math.PI * 2.2;
    const rx = Math.cos(ang) * 0.22;
    const rz = Math.sin(ang) * 0.22;

    const nodeA = new THREE.Mesh(dnaNodeGeo, dnaCyanMat);
    nodeA.position.set(rx, hy, rz);
    holoSpinGroup.add(nodeA);

    const nodeB = new THREE.Mesh(dnaNodeGeo, dnaGoldMat);
    nodeB.position.set(-rx, hy, -rz);
    holoSpinGroup.add(nodeB);

    const rung = new THREE.Mesh(dnaRungGeo, dnaRungMat);
    rung.position.set(0, hy, 0);
    rung.rotation.y = -ang;
    holoSpinGroup.add(rung);
  }

  // 3 Concentric Tilted Orbital Trajectory Rings + 4 Knowledge Orbs
  const holoRings: THREE.Mesh[] = [];
  const ringConfigs: ReadonlyArray<{ r: number; tube: number; mat: THREE.Material; rx: number; rz: number }> = [
    { r: 0.56, tube: 0.018, mat: dnaCyanMat, rx: 0.45, rz: 0.25 },
    { r: 0.72, tube: 0.016, mat: dnaGoldMat, rx: -0.62, rz: 0.52 },
    { r: 0.88, tube: 0.014, mat: dnaRungMat, rx: 1.08, rz: -0.36 },
  ];
  for (const rc of ringConfigs) {
    const ring = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(rc.r, rc.tube, 8, 44)), rc.mat);
    ring.rotation.set(rc.rx, 0, rc.rz);
    hologramAnchor.add(ring);
    holoRings.push(ring);
  }

  // Pulsing Brass-and-Cyan Holo-Projector Halo Rings above & below the hologram
  const holoHaloUpper = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.64, 0.018, 8, 40)),
    mats.antiqueBrassMat,
  );
  holoHaloUpper.rotation.x = Math.PI * 0.5;
  holoHaloUpper.position.y = 0.58;
  hologramAnchor.add(holoHaloUpper);

  const holoHaloLower = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.52, 0.016, 8, 36)),
    dnaCyanMat,
  );
  holoHaloLower.rotation.x = Math.PI * 0.5;
  holoHaloLower.position.y = -0.52;
  hologramAnchor.add(holoHaloLower);

  // 4 Floating Knowledge Orbs orbiting calmly around the hologram
  const knowledgeOrbs: THREE.Mesh[] = [];
  const orbGeo = trackGeo(new THREE.OctahedronGeometry(0.068, 1));
  for (let i = 0; i < 4; i += 1) {
    const orb = new THREE.Mesh(orbGeo, i % 2 === 0 ? dnaCyanMat : dnaGoldMat);
    hologramAnchor.add(orb);
    knowledgeOrbs.push(orb);
  }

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

  // Shared Chair, Plinth & Curved Desk Geometries
  const stationRiserGeo = trackGeo(new THREE.BoxGeometry(1.66, 0.10, 1.56));
  const stationRiserTrimGeo = trackGeo(new THREE.BoxGeometry(1.72, 0.032, 1.62));
  const chairSeatGeo = trackGeo(new THREE.BoxGeometry(0.56, 0.075, 0.52));
  const chairBackGeo = trackGeo(new THREE.BoxGeometry(0.54, 0.56, 0.07));
  const chairLegGeo = trackGeo(new THREE.CylinderGeometry(0.026, 0.026, 0.44, 8));
  const deskTopGeo = trackGeo(new THREE.BoxGeometry(1.32, 0.065, 0.56));
  const deskBrassRailGeo = trackGeo(new THREE.BoxGeometry(1.35, 0.032, 0.59));
  const deskSidePanelGeo = trackGeo(new THREE.BoxGeometry(0.075, 0.74, 0.48));
  const deskModestyGeo = trackGeo(new THREE.BoxGeometry(1.20, 0.48, 0.045));
  const laptopBaseGeo = trackGeo(new THREE.BoxGeometry(0.38, 0.022, 0.25));
  const laptopLidGeo = trackGeo(new THREE.BoxGeometry(0.38, 0.25, 0.018));
  const laptopScreenGeo = trackGeo(new THREE.PlaneGeometry(0.34, 0.21));
  const laptopBadgeGeo = trackGeo(new THREE.PlaneGeometry(0.10, 0.024));
  const notebookGeo = trackGeo(new THREE.BoxGeometry(0.20, 0.026, 0.26));

  const scholarStations: ScholarStationRig[] = [];

  for (const spec of SCHOLAR_SPECS) {
    const stationRoot = new THREE.Group();
    stationRoot.position.set(spec.pos[0], spec.pos[1], spec.pos[2]);
    stationRoot.rotation.y = spec.rotY;
    root.add(stationRoot);

    // Individual Grounded Mahogany & Brass Amphitheater Bay Plinth (100% aligned to chair & desk)
    const bayRiser = markHero(new THREE.Mesh(stationRiserGeo, mats.mahoganyPlinthMat));
    bayRiser.position.set(0, -0.05, 0.22);
    bayRiser.receiveShadow = true;
    bayRiser.castShadow = true;
    stationRoot.add(bayRiser);

    const bayTrim = markHero(new THREE.Mesh(stationRiserTrimGeo, mats.antiqueBrassMat));
    bayTrim.position.set(0, -0.085, 0.22);
    stationRoot.add(bayTrim);

    // Sculpted Oxford Velvet & Mahogany Chair
    const seat = markHero(new THREE.Mesh(chairSeatGeo, velvetChairMat));
    seat.position.set(0, 0.43, -0.08);
    seat.castShadow = true;
    seat.receiveShadow = true;
    stationRoot.add(seat);

    const backrest = markHero(new THREE.Mesh(chairBackGeo, mats.mahoganyPlinthMat));
    backrest.position.set(0, 0.74, -0.34);
    backrest.rotation.x = -0.10;
    backrest.castShadow = true;
    stationRoot.add(backrest);

    const backrestPad = markHero(
      new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.44, 0.42, 0.035)), velvetChairMat),
    );
    backrestPad.position.set(0, 0.74, -0.30);
    backrestPad.rotation.x = -0.10;
    stationRoot.add(backrestPad);

    for (const lx of [-0.23, 0.23]) {
      for (const lz of [-0.29, 0.13]) {
        const leg = markHero(new THREE.Mesh(chairLegGeo, mats.mahoganyPlinthMat));
        leg.position.set(lx, 0.22, lz);
        stationRoot.add(leg);
      }
    }

    // Curved-Feel Oxford Study Desk
    const deskTop = markHero(new THREE.Mesh(deskTopGeo, mats.mahoganyPlinthMat));
    deskTop.position.set(0, 0.76, 0.62);
    deskTop.castShadow = true;
    deskTop.receiveShadow = true;
    stationRoot.add(deskTop);

    const deskRail = markHero(new THREE.Mesh(deskBrassRailGeo, mats.antiqueBrassMat));
    deskRail.position.set(0, 0.735, 0.62);
    stationRoot.add(deskRail);

    for (const sx of [-0.59, 0.59]) {
      const panel = markHero(new THREE.Mesh(deskSidePanelGeo, mats.mahoganyPlinthMat));
      panel.position.set(sx, 0.37, 0.62);
      panel.castShadow = true;
      stationRoot.add(panel);
    }

    const modesty = markHero(new THREE.Mesh(deskModestyGeo, mats.indigoSlateMat));
    modesty.position.set(0, 0.50, 0.84);
    stationRoot.add(modesty);

    // Glowing Laptop / Tablet on Desk
    const laptopGroup = new THREE.Group();
    laptopGroup.position.set(0, 0.805, 0.58);
    stationRoot.add(laptopGroup);

    const laptopBase = markHero(new THREE.Mesh(laptopBaseGeo, laptopChassisMat));
    laptopGroup.add(laptopBase);

    const laptopLidPivot = new THREE.Group();
    laptopLidPivot.position.set(0, 0.012, 0.12);
    laptopLidPivot.rotation.x = 0.28;
    laptopGroup.add(laptopLidPivot);

    const laptopLid = markHero(new THREE.Mesh(laptopLidGeo, laptopChassisMat));
    laptopLid.position.set(0, 0.125, 0);
    laptopLid.castShadow = true;
    laptopLidPivot.add(laptopLid);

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

    // Leather Notebook beside Laptop
    const notebook = markHero(new THREE.Mesh(notebookGeo, notebookCoverMat));
    notebook.position.set(spec.isLeftWing ? -0.40 : 0.40, 0.806, 0.57);
    notebook.rotation.y = spec.isLeftWing ? 0.14 : -0.14;
    stationRoot.add(notebook);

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

  const qaBeads: THREE.Mesh[] = [];
  const qaBeadGeo = trackGeo(new THREE.SphereGeometry(0.072, 8, 8));
  const qaBeadMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#fde68a',
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    }),
  );
  for (let i = 0; i < 7; i += 1) {
    const bead = new THREE.Mesh(qaBeadGeo, qaBeadMat);
    bead.visible = false;
    root.add(bead);
    qaBeads.push(bead);
  }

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
    trackGeo(new THREE.TorusGeometry(0.92, 0.036, 8, 36)),
    qaDeskHaloMat,
  );
  qaDeskHalo.rotation.x = Math.PI * 0.5;
  qaDeskHalo.position.set(-2.96, RISER_TOP_Y + 0.04, 5.62);
  qaDeskHalo.visible = false;
  root.add(qaDeskHalo);

  // ============================================================================
  // 6. HONORS AWARD GOLDEN LAUREL RING & CEREMONIAL CREST (PHASE 4)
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
    trackGeo(new THREE.TorusGeometry(1.86, 0.046, 10, 56)),
    laurelGoldMat,
  );
  laurelMainRing.rotation.x = Math.PI * 0.5;
  laurelGroup.add(laurelMainRing);

  // 18 Sculpted Golden Laurel Leaves framing the atrium podium
  const laurelLeafGeo = trackGeo(new THREE.ConeGeometry(0.085, 0.24, 6));
  for (let i = 0; i < 18; i += 1) {
    const ang = (i / 18) * Math.PI * 2;
    const leaf = new THREE.Mesh(laurelLeafGeo, laurelGoldMat);
    leaf.position.set(Math.cos(ang) * 1.94, 0.09, Math.sin(ang) * 1.94);
    leaf.rotation.set(0.32, -ang, 0.45);
    laurelGroup.add(leaf);
  }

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
    trackGeo(new THREE.CylinderGeometry(1.78, 1.90, 2.25, 36, 1, true)),
    laurelVeilMat,
  );
  laurelVeil.position.y = 1.12;
  laurelGroup.add(laurelVeil);

  // ============================================================================
  // 7. AUTONOMOUS CAMPUS LIBRARY DRONE (BRASS & CYAN HOLO-PROJECTOR)
  // ============================================================================
  const droneGroup = new THREE.Group();
  droneGroup.position.set(2.45, 4.75, 4.25);
  root.add(droneGroup);

  const droneBodyGeo = trackGeo(new THREE.SphereGeometry(0.30, 18, 12));
  droneBodyGeo.scale(1.15, 0.56, 1.32);
  const droneBody = markHero(new THREE.Mesh(droneBodyGeo, mats.indigoSlateMat));
  droneBody.castShadow = true;
  droneGroup.add(droneBody);

  const droneBrassRing = markHero(
    new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.38, 0.032, 8, 32)), mats.antiqueBrassMat),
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
  const droneEye = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.088, 10, 8)), droneEyeMat);
  droneEye.position.set(0, 0.0, 0.36);
  droneGroup.add(droneEye);

  const droneUnderRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.24, 0.018, 8, 28)),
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
  const rotorDiscGeo = trackGeo(new THREE.RingGeometry(0.04, 0.145, 16));
  rotorDiscGeo.rotateX(-Math.PI * 0.5);
  const rotorArmGeo = trackGeo(new THREE.CylinderGeometry(0.018, 0.022, 0.28, 8));
  rotorArmGeo.rotateZ(Math.PI * 0.5);

  const droneRotors: THREE.Mesh[] = [];
  const rotorCoords: ReadonlyArray<[number, number]> = [
    [-0.36, -0.28],
    [0.36, -0.28],
    [-0.36, 0.28],
    [0.36, 0.28],
  ];
  for (const [rx, rz] of rotorCoords) {
    const arm = markHero(new THREE.Mesh(rotorArmGeo, mats.antiqueBrassMat));
    arm.position.set(rx * 0.65, 0.04, rz * 0.65);
    arm.rotation.y = Math.atan2(rz, rx);
    droneGroup.add(arm);

    const shroud = markHero(
      new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.155, 0.016, 6, 18)), mats.antiqueBrassMat),
    );
    shroud.rotation.x = Math.PI * 0.5;
    shroud.position.set(rx, 0.06, rz);
    droneGroup.add(shroud);

    const rotor = new THREE.Mesh(rotorDiscGeo, rotorDiscMat);
    rotor.position.set(rx, 0.065, rz);
    droneGroup.add(rotor);
    droneRotors.push(rotor);
  }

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

      for (let i = 0; i < knowledgeOrbs.length; i += 1) {
        const orb = knowledgeOrbs[i]!;
        const a = holoSpinAngle * (0.9 + i * 0.18) + (i * Math.PI) / 2;
        const rad = (0.68 + (i % 2) * 0.22) * curHoloSpread;
        orb.position.set(
          Math.cos(a) * rad,
          Math.sin(a * 1.5 + i) * 0.34,
          Math.sin(a) * rad,
        );
        orb.rotation.set(elapsedSec * 1.4, elapsedSec * 1.8, 0);
      }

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

      // 4. Live Q&A Glowing Response Arc & Animated Telemetry Beads (Phase 2)
      const qaVisible = curQaArc > 0.03;
      qaArcTube.visible = qaVisible;
      qaArcCore.visible = qaVisible;
      qaDeskHalo.visible = qaVisible;
      if (qaVisible) {
        const pulse = 0.85 + 0.15 * Math.sin(elapsedSec * 5.2);
        qaArcMat.opacity = curQaArc * 0.68 * pulse;
        qaCoreMat.opacity = curQaArc * 0.92 * pulse;
        qaBeadMat.opacity = curQaArc * 0.96;
        qaDeskHaloMat.opacity = curQaArc * 0.62 * pulse;
        qaDeskHalo.scale.setScalar(0.96 + 0.06 * Math.sin(elapsedSec * 4.0));

        for (let b = 0; b < qaBeads.length; b += 1) {
          const bead = qaBeads[b]!;
          bead.visible = true;
          const u = (elapsedSec * 0.65 + b / qaBeads.length) % 1;
          qaArcCurve.getPoint(u, scratchPt);
          bead.position.copy(scratchPt);
          const s = 0.72 + 0.45 * Math.sin(u * Math.PI);
          bead.scale.setScalar(s);
        }
      } else {
        for (const bead of qaBeads) bead.visible = false;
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

      for (let r = 0; r < droneRotors.length; r += 1) {
        droneRotors[r]!.rotation.y = elapsedSec * (r % 2 === 0 ? 18 : -18);
      }
      droneEyeMat.emissive.copy(colCyan).lerp(colGold, curLaurel * 0.85).lerp(colEmerald, curQaArc * 0.55);
    },

    dispose() {
      for (const d of disposables) {
        d.dispose();
      }
    },
  };
}

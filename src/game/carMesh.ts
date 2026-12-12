import * as THREE from 'three';
import type { CarArchetype } from './types';

export interface CarRig {
  group: THREE.Group;
  bodyMesh: THREE.Mesh;
  wheelPivots: THREE.Group[]; // [FL, FR, RL, RR]
  wheelMeshes: THREE.Mesh[]; // spinning wheels
  brakeLights: THREE.Mesh[];
  nitroFlames: THREE.Mesh[];
  setColor: (hex: string) => void;
  dispose: () => void;
}

function createExtrudedChassisGeometry(archetype: CarArchetype): THREE.BufferGeometry {
  // Side profile in XY plane (X = Z forward/back length, Y = height), then extruded along X width & rotated
  const shape = new THREE.Shape();
  if (archetype === 'formula') {
    shape.moveTo(-2.15, 0.22);
    shape.lineTo(2.25, 0.22);
    shape.lineTo(2.15, 0.42);
    shape.lineTo(1.15, 0.56);
    shape.lineTo(0.25, 0.92);
    shape.lineTo(-0.95, 0.94);
    shape.lineTo(-1.85, 0.62);
    shape.lineTo(-2.15, 0.48);
  } else if (archetype === 'muscle') {
    shape.moveTo(-2.2, 0.28);
    shape.lineTo(2.22, 0.28);
    shape.lineTo(2.2, 0.72);
    shape.lineTo(0.85, 0.8);
    shape.lineTo(0.35, 1.24);
    shape.lineTo(-1.15, 1.24);
    shape.lineTo(-1.95, 0.86);
    shape.lineTo(-2.2, 0.76);
  } else if (archetype === 'hypercar') {
    shape.moveTo(-2.22, 0.22);
    shape.lineTo(2.28, 0.22);
    shape.lineTo(2.22, 0.48);
    shape.lineTo(0.95, 0.72);
    shape.lineTo(0.2, 1.06);
    shape.lineTo(-1.05, 1.06);
    shape.lineTo(-2.0, 0.7);
    shape.lineTo(-2.22, 0.52);
  } else {
    // coupe
    shape.moveTo(-2.18, 0.26);
    shape.lineTo(2.2, 0.26);
    shape.lineTo(2.14, 0.64);
    shape.lineTo(0.9, 0.78);
    shape.lineTo(0.25, 1.2);
    shape.lineTo(-1.05, 1.2);
    shape.lineTo(-1.92, 0.82);
    shape.lineTo(-2.18, 0.68);
  }
  shape.closePath();

  const width = archetype === 'formula' ? 1.28 : 1.78;
  const geo = new THREE.ExtrudeGeometry(shape, {
    steps: 1,
    depth: width,
    bevelEnabled: true,
    bevelThickness: 0.1,
    bevelSize: 0.08,
    bevelSegments: 2,
  });
  // Center extrusion along Z, then rotate so length is along +Z (front = +Z)
  geo.translate(0, 0, -width / 2);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

export function buildCarRig(
  archetype: CarArchetype,
  paintHex: string,
  contactShadowMap?: THREE.Texture
): CarRig {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(paintHex),
    metalness: 0.68,
    roughness: 0.24,
    clearcoat: 0.9,
    clearcoatRoughness: 0.12,
  });
  materials.push(bodyMat);

  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    metalness: 0.35,
    roughness: 0.72,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    metalness: 0.15,
    roughness: 0.1,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.82,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x16191f,
    metalness: 0.05,
    roughness: 0.88,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xdbeafe,
    metalness: 0.88,
    roughness: 0.22,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xe0f2fe,
    emissiveIntensity: 2.2,
    roughness: 0.2,
  });
  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xdc2626,
    emissiveIntensity: 1.4,
    roughness: 0.3,
  });
  const flameMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.9,
  });
  materials.push(carbonMat, glassMat, tireMat, rimMat, headlightMat, brakeLightMat, flameMat);

  // 1. Primary sculpted body
  const bodyGeo = createExtrudedChassisGeometry(archetype);
  geometries.push(bodyGeo);
  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  group.add(bodyMesh);

  // 2. Carbon lower chassis / side skirts
  const skirtGeo = new THREE.BoxGeometry(archetype === 'formula' ? 1.75 : 1.98, 0.16, 4.4);
  geometries.push(skirtGeo);
  const skirtMesh = new THREE.Mesh(skirtGeo, carbonMat);
  skirtMesh.position.set(0, 0.2, 0);
  skirtMesh.castShadow = true;
  group.add(skirtMesh);

  // 3. Tinted cockpit canopy / windshield
  const canopyGeo =
    archetype === 'formula'
      ? new THREE.BoxGeometry(0.75, 0.36, 1.35)
      : new THREE.BoxGeometry(1.48, 0.42, 1.85);
  geometries.push(canopyGeo);
  const canopyMesh = new THREE.Mesh(canopyGeo, glassMat);
  canopyMesh.position.set(
    0,
    archetype === 'formula' ? 0.82 : archetype === 'hypercar' ? 0.94 : 1.05,
    -0.2
  );
  group.add(canopyMesh);

  // 4. Front splitter / aero nose
  const splitterGeo = new THREE.BoxGeometry(
    archetype === 'formula' ? 2.15 : 1.96,
    0.1,
    0.65
  );
  geometries.push(splitterGeo);
  const splitterMesh = new THREE.Mesh(splitterGeo, carbonMat);
  splitterMesh.position.set(0, 0.2, 2.18);
  group.add(splitterMesh);

  // 5. Rear wing / spoiler (2 uprights + airfoil)
  const wingWidth = archetype === 'formula' ? 2.15 : 1.94;
  const wingGeo = new THREE.BoxGeometry(wingWidth, 0.09, 0.44);
  const strutGeo = new THREE.BoxGeometry(0.08, 0.36, 0.26);
  geometries.push(wingGeo, strutGeo);

  const wingY = archetype === 'muscle' ? 0.98 : 1.08;
  const wingMesh = new THREE.Mesh(wingGeo, carbonMat);
  wingMesh.position.set(0, wingY, -2.05);
  wingMesh.rotation.x = 0.12;
  wingMesh.castShadow = true;
  group.add(wingMesh);

  [-0.55, 0.55].forEach((sx) => {
    const strut = new THREE.Mesh(strutGeo, carbonMat);
    strut.position.set(sx, wingY - 0.18, -2.02);
    group.add(strut);
  });

  // 6. Headlights & Brake lights
  const lightGeo = new THREE.BoxGeometry(0.42, 0.14, 0.12);
  geometries.push(lightGeo);
  const brakeLights: THREE.Mesh[] = [];
  [-0.64, 0.64].forEach((lx) => {
    const hl = new THREE.Mesh(lightGeo, headlightMat);
    hl.position.set(lx, 0.52, 2.2);
    group.add(hl);

    const bl = new THREE.Mesh(lightGeo, brakeLightMat);
    bl.position.set(lx, 0.62, -2.22);
    group.add(bl);
    brakeLights.push(bl);
  });

  // 7. Twin exhaust pipes + nitro flames
  const pipeGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.28, 12);
  pipeGeo.rotateX(Math.PI / 2);
  const flameGeo = new THREE.ConeGeometry(0.14, 0.95, 10);
  flameGeo.rotateX(-Math.PI / 2);
  flameGeo.translate(0, 0, -0.48);
  geometries.push(pipeGeo, flameGeo);

  const nitroFlames: THREE.Mesh[] = [];
  [-0.42, 0.42].forEach((px) => {
    const pipe = new THREE.Mesh(pipeGeo, rimMat);
    pipe.position.set(px, 0.3, -2.24);
    group.add(pipe);

    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.set(px, 0.3, -2.35);
    flame.visible = false;
    group.add(flame);
    nitroFlames.push(flame);
  });

  // 8. Four composite wheels (tire + alloy rim) with steering pivots
  const wheelRadius = 0.38;
  const wheelWidth = archetype === 'formula' ? 0.36 : 0.3;
  const tireGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, wheelWidth, 20);
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.24, 0.24, wheelWidth + 0.03, 12);
  rimGeo.rotateZ(Math.PI / 2);
  geometries.push(tireGeo, rimGeo);

  const trackHalfX = archetype === 'formula' ? 1.02 : 0.96;
  const wheelPositions: Array<[number, number, number]> = [
    [-trackHalfX, wheelRadius, 1.38], // FL
    [trackHalfX, wheelRadius, 1.38], // FR
    [-trackHalfX, wheelRadius, -1.38], // RL
    [trackHalfX, wheelRadius, -1.38], // RR
  ];

  const wheelPivots: THREE.Group[] = [];
  const wheelMeshes: THREE.Mesh[] = [];

  for (const [wx, wy, wz] of wheelPositions) {
    const pivot = new THREE.Group();
    pivot.position.set(wx, wy, wz);

    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = true;
    const rim = new THREE.Mesh(rimGeo, rimMat);
    tire.add(rim);
    pivot.add(tire);
    group.add(pivot);

    wheelPivots.push(pivot);
    wheelMeshes.push(tire);
  }

  // 9. Contact shadow disc grounded at y=0.02
  if (contactShadowMap) {
    const shadGeo = new THREE.PlaneGeometry(3.2, 5.4);
    shadGeo.rotateX(-Math.PI / 2);
    const shadMat = new THREE.MeshBasicMaterial({
      map: contactShadowMap,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    });
    geometries.push(shadGeo);
    materials.push(shadMat);
    const shad = new THREE.Mesh(shadGeo, shadMat);
    shad.position.y = 0.03;
    group.add(shad);
  }

  return {
    group,
    bodyMesh,
    wheelPivots,
    wheelMeshes,
    brakeLights,
    nitroFlames,
    setColor: (hex: string) => {
      bodyMat.color.set(hex);
    },
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}

export function buildTrafficCarMesh(colorHex: string): THREE.Group {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(colorHex),
    roughness: 0.45,
    metalness: 0.35,
  });
  const cabinMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.2,
    metalness: 0.2,
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.9 });
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xef4444,
    emissiveIntensity: 1.5,
  });

  const lower = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.62, 4.2), bodyMat);
  lower.position.y = 0.52;
  lower.castShadow = true;
  group.add(lower);

  const upper = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.52, 2.2), cabinMat);
  upper.position.set(0, 1.06, -0.15);
  group.add(upper);

  const tail = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.14, 0.08), tailMat);
  tail.position.set(0, 0.6, -2.1);
  group.add(tail);

  const wheelGeo = new THREE.CylinderGeometry(0.35, 0.35, 0.26, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  [
    [-0.92, 0.35, 1.25],
    [0.92, 0.35, 1.25],
    [-0.92, 0.35, -1.25],
    [0.92, 0.35, -1.25],
  ].forEach(([x, y, z]) => {
    const w = new THREE.Mesh(wheelGeo, tireMat);
    w.position.set(x, y, z);
    group.add(w);
  });

  return group;
}

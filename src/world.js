// The clearing: ground, forest wall, the stone idol, and the glowing bananas.
// Everything here is geometry — no textures and no downloads.

import * as THREE from 'three';

export const CLEARING_RADIUS = 19;
export const NIGHT = 0x05070c;

// Where the five bananas lie. Hand-placed so each one is a different walk into
// the dark rather than a ring of identical pickups.
export const BANANA_SPOTS = [
  { x: 11.5, z: -7.5 },
  { x: -12.0, z: -6.5 },
  { x: 4.5, z: 13.5 },
  { x: -9.5, z: 11.5 },
  { x: 14.5, z: 5.5 }
];

function makeRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/// Darkness, and the fog that swallows everything past the trees.
export function applyNight(root) {
  root.background = new THREE.Color(NIGHT);
  root.fog = new THREE.FogExp2(NIGHT, 0.052);
}

export function buildTerrain(root) {
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(72, 48),
    new THREE.MeshStandardMaterial({ color: 0x18241c, roughness: 1, metalness: 0 })
  );
  ground.rotation.x = -Math.PI / 2;
  root.add(ground);

  // Patchy moss, so the beam has something to break up close to the player.
  const rng = makeRng(7331);
  const patchGeo = new THREE.CircleGeometry(1, 10);
  const patchMat = new THREE.MeshStandardMaterial({ color: 0x223026, roughness: 1 });
  const patches = new THREE.InstancedMesh(patchGeo, patchMat, 30);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 30; i++) {
    const angle = rng() * Math.PI * 2;
    const radius = 2 + rng() * 17;
    dummy.position.set(Math.cos(angle) * radius, 0.012 + i * 0.0004, Math.sin(angle) * radius);
    dummy.rotation.set(-Math.PI / 2, 0, rng() * Math.PI);
    dummy.scale.setScalar(1.2 + rng() * 2.6);
    dummy.updateMatrix();
    patches.setMatrixAt(i, dummy.matrix);
  }
  root.add(patches);

  // Scattered stones: they catch the beam and give the eye something to judge
  // distance and motion against in the dark.
  const rockGeo = new THREE.DodecahedronGeometry(1, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x2a2c31, roughness: 0.95 });
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, 46);
  for (let i = 0; i < 46; i++) {
    const angle = rng() * Math.PI * 2;
    const radius = 3.5 + rng() * 15;
    const size = 0.14 + rng() * 0.34;
    dummy.position.set(Math.cos(angle) * radius, size * 0.45, Math.sin(angle) * radius);
    dummy.rotation.set(rng() * 3, rng() * 3, rng() * 3);
    dummy.scale.setScalar(size);
    dummy.updateMatrix();
    rocks.setMatrixAt(i, dummy.matrix);
  }
  root.add(rocks);
}

/// The wall of trees that closes the clearing in. Two instanced meshes cover
/// the whole forest, so it costs two draw calls however thick it looks.
export function buildForest(root) {
  const rng = makeRng(20250);
  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.44, 10, 6, 1, true);
  const branchGeo = new THREE.CylinderGeometry(0.035, 0.14, 3.4, 5);
  branchGeo.translate(0, 1.7, 0);

  const bark = new THREE.MeshStandardMaterial({ color: 0x120f0d, roughness: 1 });

  const trees = 96;
  const branchesPerTree = 3;
  const trunks = new THREE.InstancedMesh(trunkGeo, bark, trees);
  const branches = new THREE.InstancedMesh(branchGeo, bark, trees * branchesPerTree);

  const tree = new THREE.Object3D();
  const branch = new THREE.Object3D();
  const matrix = new THREE.Matrix4();
  let branchIndex = 0;

  for (let i = 0; i < trees; i++) {
    const angle = (i / trees) * Math.PI * 2 + rng() * 0.14;
    const radius = 22 + rng() * 15;
    const scale = 0.85 + rng() * 0.7;

    tree.position.set(Math.cos(angle) * radius, 4.6 * scale, Math.sin(angle) * radius);
    tree.rotation.set((rng() - 0.5) * 0.12, rng() * Math.PI * 2, (rng() - 0.5) * 0.12);
    tree.scale.setScalar(scale);
    tree.updateMatrix();
    trunks.setMatrixAt(i, tree.matrix);

    // Branch transforms are composed onto the trunk so they follow its lean.
    for (let b = 0; b < branchesPerTree; b++) {
      const height = 4.6 + rng() * 4.2;
      branch.position.set(0, height, 0);
      branch.rotation.set(0, rng() * Math.PI * 2, 0.85 + rng() * 0.5);
      branch.scale.setScalar(0.7 + rng() * 0.6);
      branch.updateMatrix();
      matrix.multiplyMatrices(tree.matrix, branch.matrix);
      branches.setMatrixAt(branchIndex++, matrix);
    }
  }

  trunks.instanceMatrix.needsUpdate = true;
  branches.instanceMatrix.needsUpdate = true;
  root.add(trunks, branches);
}

/// Floating motes of pale light. Cheap depth cues: they drift, so the player's
/// eyes read motion even when nothing else in the frame is lit.
export function buildMotes(root) {
  const count = 130;
  const rng = makeRng(4242);
  const positions = new Float32Array(count * 3);
  const speeds = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    positions[i * 3] = (rng() - 0.5) * 46;
    positions[i * 3 + 1] = 0.3 + rng() * 5;
    positions[i * 3 + 2] = (rng() - 0.5) * 46;
    speeds[i] = 0.18 + rng() * 0.45;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));

  const material = new THREE.PointsMaterial({
    color: 0xb9ffd6,
    size: 0.07,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  root.add(points);

  points.userData.update = (dt) => {
    const data = geometry.attributes.position.array;
    for (let i = 0; i < count; i++) {
      const y = i * 3 + 1;
      data[y] += speeds[i] * dt * 0.35;
      data[i * 3] += Math.sin(data[y] * 1.4 + i) * dt * 0.16;
      if (data[y] > 5.8) data[y] = 0.3;
    }
    geometry.attributes.position.needsUpdate = true;
  };

  return points;
}

/// The stone monkey idol on its pedestal at the middle of the clearing.
export function makeIdol() {
  const group = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({ color: 0x2b302c, roughness: 0.95 });
  const darkStone = new THREE.MeshStandardMaterial({ color: 0x1b1e1c, roughness: 1 });

  const step = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 2.1, 0.4, 10), darkStone);
  step.position.y = 0.2;
  group.add(step);

  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.5, 0.5, 10), stone);
  pedestal.position.y = 0.65;
  group.add(pedestal);

  const body = new THREE.Mesh(new THREE.SphereGeometry(0.58, 12, 10), stone);
  body.position.set(0, 1.5, -0.05);
  body.scale.set(1, 1.25, 0.9);
  group.add(body);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.4, 12, 10), stone);
  head.position.set(0, 2.32, 0.08);
  group.add(head);

  const muzzle = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.3, 0.4), stone);
  muzzle.position.set(0, 2.16, 0.34);
  group.add(muzzle);

  const earGeo = new THREE.SphereGeometry(0.16, 8, 6);
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(earGeo, stone);
    ear.position.set(side * 0.42, 2.34, 0);
    group.add(ear);

    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 0.95, 7), stone);
    arm.position.set(side * 0.6, 1.45, 0.24);
    arm.rotation.set(0.7, 0, side * -0.35);
    group.add(arm);
  }

  const tail = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.09, 6, 12, Math.PI * 1.25), stone);
  tail.position.set(0, 1.4, -0.5);
  tail.rotation.set(0.3, Math.PI / 2, 0);
  group.add(tail);

  // Two amber eyes that are the only warm thing in the world until a banana
  // glows in the dark.
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffb02e, fog: false });
  const eyeGeo = new THREE.SphereGeometry(0.08, 8, 6);
  group.userData.eyes = [];
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(side * 0.15, 2.34, 0.38);
    group.add(eye);
    group.userData.eyes.push(eye);
  }

  return group;
}

/// One glowing banana pickup, floating at head height.
export function makeBanana() {
  const group = new THREE.Group();

  const fruitMat = new THREE.MeshStandardMaterial({
    color: 0xffd23f,
    emissive: 0xffb200,
    emissiveIntensity: 1.1,
    roughness: 0.45,
    metalness: 0
  });

  const fruit = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.085, 8, 14, Math.PI * 0.95), fruitMat);
  fruit.rotation.set(0, 0.4, Math.PI * 0.52);
  fruit.scale.set(1, 0.8, 1);
  group.add(fruit);

  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.045, 0.14, 6),
    new THREE.MeshStandardMaterial({ color: 0x6b5a1c, roughness: 0.8 })
  );
  stem.position.set(0.3, 0.28, 0);
  group.add(stem);

  // A soft halo so the banana reads as "come and get it" from across the dark.
  const halo = new THREE.Mesh(
    new THREE.SphereGeometry(0.62, 12, 10),
    new THREE.MeshBasicMaterial({
      color: 0xffc94d,
      transparent: true,
      opacity: 0.11,
      depthWrite: false,
      fog: false,
      blending: THREE.AdditiveBlending
    })
  );
  group.add(halo);

  // Each banana spins the shared geometry into its own angle.
  fruit.rotation.y = Math.random() * Math.PI * 2;

  return group;
}

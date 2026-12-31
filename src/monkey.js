// The thing in the trees. Built from primitives — a hunched dark body, long
// reaching arms and two lit eyes — and driven by the rule that makes it scary:
// it only moves when the flashlight is not on it.

import * as THREE from 'three';

export function createMonkeyFactory() {
  const geometry = {
    torso: new THREE.SphereGeometry(0.34, 12, 10),
    head: new THREE.SphereGeometry(0.24, 12, 10),
    muzzle: new THREE.SphereGeometry(0.15, 10, 8),
    ear: new THREE.SphereGeometry(0.11, 8, 6),
    eye: new THREE.SphereGeometry(0.055, 8, 6),
    limb: new THREE.CylinderGeometry(0.075, 0.1, 0.62, 6),
    hand: new THREE.BoxGeometry(0.17, 0.08, 0.24),
    tail: new THREE.TorusGeometry(0.34, 0.045, 5, 10, Math.PI * 1.2)
  };

  const fur = new THREE.MeshStandardMaterial({ color: 0x14151a, roughness: 1, metalness: 0 });
  const skin = new THREE.MeshStandardMaterial({ color: 0x50505a, roughness: 0.9 });

  function spawn() {
    const group = new THREE.Group();
    const body = new THREE.Group();
    group.add(body);

    const torso = new THREE.Mesh(geometry.torso, fur);
    torso.position.set(0, 0.82, 0);
    torso.scale.set(1, 1.15, 0.85);
    torso.rotation.x = 0.25;
    body.add(torso);

    const head = new THREE.Mesh(geometry.head, fur);
    head.position.set(0, 1.18, 0.3);
    head.scale.set(1, 0.95, 1.05);
    body.add(head);

    const muzzle = new THREE.Mesh(geometry.muzzle, skin);
    muzzle.position.set(0, 1.09, 0.47);
    muzzle.scale.set(1, 0.8, 0.75);
    body.add(muzzle);

    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(geometry.ear, fur);
      ear.position.set(side * 0.23, 1.22, 0.24);
      body.add(ear);

      // Arms reach forward and down — a crawler, not a walker.
      const arm = new THREE.Mesh(geometry.limb, fur);
      arm.position.set(side * 0.34, 0.8, 0.3);
      arm.rotation.set(2.0, 0, side * 0.2);
      body.add(arm);

      const hand = new THREE.Mesh(geometry.hand, fur);
      hand.position.set(side * 0.34, 0.62, 0.62);
      body.add(hand);

      const leg = new THREE.Mesh(geometry.limb, fur);
      leg.position.set(side * 0.19, 0.3, -0.05);
      leg.rotation.set(0.3, 0, side * 0.12);
      leg.scale.set(1, 0.85, 1);
      body.add(leg);
    }

    const tail = new THREE.Mesh(geometry.tail, fur);
    tail.position.set(0, 0.78, -0.34);
    tail.rotation.set(-0.5, Math.PI / 2, 0);
    body.add(tail);

    // The eyes carry their own material per monkey so a lit one can flare, and
    // they ignore the fog: they are what you see of it before the beam finds it.
    const eyeMaterial = new THREE.MeshBasicMaterial({ color: 0xffb431, fog: false });
    const eyes = [];
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(geometry.eye, eyeMaterial);
      eye.position.set(side * 0.09, 1.2, 0.52);
      body.add(eye);
      eyes.push(eye);
    }

    group.userData.eyes = eyes;
    group.userData.eyeMaterial = eyeMaterial;
    group.userData.body = body;
    return group;
  }

  return { spawn, geometry, materials: [fur, skin] };
}

/// One stalker. `state` is 'stalk' (creeping in), 'lit' (pinned by the beam) or
/// 'retreat' (driven back to the trees).
export class Monkey {
  constructor(factory, x, z) {
    this.group = factory.spawn();
    this.x = x;
    this.z = z;
    this.state = 'stalk';
    this.litTime = 0;
    this.retreatTime = 0;
    this.retreatSpeed = 3.6;
    this.cooldown = 0;
    this.bob = Math.random() * Math.PI * 2;
    this.speed = 1;
    this.hitFlash = 0;
    this.visible = true;
  }

  scare(speed = 3.6, time = 3) {
    this.state = 'retreat';
    this.retreatSpeed = speed;
    this.retreatTime = time;
    this.litTime = 0;
  }

  /// ctx: { x, z, beamX, beamZ, flash, range, cos }
  /// Returns 'hit' on the frame it reaches the player.
  update(dt, ctx) {
    const group = this.group;
    const dx = ctx.x - this.x;
    const dz = ctx.z - this.z;
    const dist = Math.hypot(dx, dz) || 0.001;
    const nx = dx / dist;
    const nz = dz / dist;

    // Is the beam on it? The torch sits at the player's eyes, so the test is a
    // cone from the player toward where they are looking.
    const toMeX = this.x - ctx.x;
    const toMeZ = this.z - ctx.z;
    const facing = (toMeX * ctx.beamX + toMeZ * ctx.beamZ) / dist;
    const lit = ctx.flash && dist < ctx.range && facing > ctx.cos;

    if (this.cooldown > 0) this.cooldown -= dt;
    if (this.hitFlash > 0) this.hitFlash -= dt;

    let event = null;

    if (this.state === 'retreat') {
      this.retreatTime -= dt;
      this.x -= nx * this.retreatSpeed * dt;
      this.z -= nz * this.retreatSpeed * dt;
      const r = Math.hypot(this.x, this.z);
      if (r > 27) {
        this.x *= 27 / r;
        this.z *= 27 / r;
      }
      if (this.retreatTime <= 0) {
        if (dist > 13) this.state = 'stalk';
        else this.retreatTime = 0.4;
      }
    } else if (lit) {
      // Caught in the light: it stops dead and edges back.
      this.state = 'lit';
      this.litTime += dt;
      this.x -= nx * 0.55 * dt;
      this.z -= nz * 0.55 * dt;
      if (this.litTime > 2.2) this.scare(3.6, 3);
    } else {
      this.state = 'stalk';
      this.litTime = 0;
      if (this.cooldown <= 0) {
        this.x += nx * this.speed * dt;
        this.z += nz * this.speed * dt;
        if (dist < 1.35) {
          event = 'hit';
          this.cooldown = 1.2;
          this.scare(4.4, 2.4);
        }
      }
    }

    // Pose: a low bobbing creep, or dead still with a shiver while lit.
    group.visible = dist < 40;
    const moving = this.state !== 'lit';
    this.bob += dt * (moving ? 8 + this.speed * 2 : 3);
    const bobY = this.state === 'lit' ? 0 : Math.abs(Math.sin(this.bob)) * 0.06;
    const shiver = this.state === 'lit' ? Math.sin(this.bob * 14) * 0.015 : 0;

    group.position.set(this.x + shiver, bobY, this.z);
    const facingX = this.state === 'retreat' ? -nx : nx;
    const facingZ = this.state === 'retreat' ? -nz : nz;
    group.rotation.y = Math.atan2(facingX, facingZ);
    group.rotation.z = Math.sin(this.bob * 0.5) * 0.05;

    // Eyes burn brighter when the beam is on them, and brighter still as they
    // get close — the only warning the player gets in the dark.
    const flare = this.state === 'lit' ? 1 : 0.55 + Math.max(0, 1 - dist / 9) * 0.45;
    group.userData.eyeMaterial.color.setRGB(1 * flare, 0.62 * flare, 0.16 * flare);

    return event;
  }
}

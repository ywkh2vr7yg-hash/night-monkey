// The game: a forest clearing at night, five glowing bananas, and the things
// that come out of the trees whenever the flashlight is not on them.

import * as THREE from 'three';
import { Scene } from '../scene.js';
import { addText, addButton, clearHUD } from '../hud.js';
import { GameInput, hasTouchScreen } from '../input.js';
import {
  CLEARING_RADIUS, NIGHT, BANANA_SPOTS,
  applyNight, buildTerrain, buildForest, buildMotes, makeIdol, makeBanana
} from '../world.js';
import { createMonkeyFactory, Monkey } from '../monkey.js';
import { sfx, startAudio, toggleMuted } from '../audio.js';
import { haptic } from '../haptics.js';

const EYE_HEIGHT = 1.62;
const PLAYER_SPEED = 3.4;
const TOTAL_BANANAS = BANANA_SPOTS.length;
const START_LIVES = 3;
const FLASH_RANGE = 17;
const FLASH_COS = Math.cos(THREE.MathUtils.degToRad(27));
const BURST_TIME = 0.45;
const BURST_COOLDOWN = 6;
const IDOL_RADIUS = 2.2;
const HEARTBEAT_FAST = 0.55;
const HEARTBEAT_SLOW = 1.75;
const BUTTON_CHROME = {
  backgroundColor: 'rgba(12, 20, 28, 0.45)',
  border: '1px solid rgba(200, 225, 255, 0.22)',
  backdropFilter: 'blur(4px)'
};

export class PlayScene extends Scene {
  create() {
    const renderer = this.game.renderer;
    const canvas = renderer.domElement;

    this.state = 'playing';
    this.paused = false;
    this.time = 0;
    this.px = 0;
    this.pz = 8;
    this.yaw = 0;
    this.pitch = 0;
    this.bobTime = 0;
    this.moving = false;
    this.shake = 0;
    this.hurt = 0;
    this.vignetteShown = -1;
    this.invuln = 0;
    this.burstTimer = 0;
    this.burstCooldown = 0;
    this.dawn = 0;
    this.endTimer = 0;
    this.heartTimer = 0;
    this.collected = 0;
    this.lives = START_LIVES;
    this.beamX = 0;
    this.beamZ = -1;
    this.xrWired = false;
    this.xrSession = null;
    this.overlay = null;

    applyNight(this.root);

    this.ambient = new THREE.AmbientLight(0x3a4a68, 0.9);
    this.root.add(this.ambient);

    this.moon = new THREE.DirectionalLight(0x8ea4d8, 1.4);
    this.moon.position.set(-6, 14, 7);
    this.root.add(this.moon);

    buildTerrain(this.root);
    buildForest(this.root);
    this.motes = buildMotes(this.root);

    this.idol = makeIdol();
    this.root.add(this.idol);

    this.bananas = BANANA_SPOTS.map((spot, index) => {
      const group = makeBanana();
      group.position.set(spot.x, 1.05, spot.z);
      this.root.add(group);
      return { group, x: spot.x, z: spot.z, taken: false, phase: index * 1.7 };
    });

    // The player rig carries the camera, so the same code drives a phone, a
    // laptop and a headset: flat views get yaw from the look controls, and in
    // VR the headset's own pose is applied on top of the rig.
    this.rig = new THREE.Group();
    this.root.add(this.rig);
    this.rig.add(this.game.camera);
    this.game.camera.position.set(0, EYE_HEIGHT, 0);
    this.game.camera.rotation.set(0, 0, 0);
    this.game.camera.fov = 72;
    this.game.camera.updateProjectionMatrix();

    this.flash = new THREE.SpotLight(0xfff0c8, 34, 28, THREE.MathUtils.degToRad(27), 0.5, 2);
    this.flashTarget = new THREE.Object3D();
    this.root.add(this.flash, this.flashTarget);
    this.flash.target = this.flashTarget;

    this.hurtLight = new THREE.PointLight(0xff2a2a, 0, 10);
    this.root.add(this.hurtLight);

    this.monkeyFactory = createMonkeyFactory();
    this.monkeys = [];
    this.spawnMonkey();
    this.spawnMonkey();

    this.monkeyCtx = { x: 0, z: 0, beamX: 0, beamZ: -1, flash: true, range: FLASH_RANGE, cos: FLASH_COS };
    this.tmpV = new THREE.Vector3();
    this.tmpD = new THREE.Vector3();
    this.tmpC = new THREE.Color();

    this.buildHud();

    startAudio();
    this.input = new GameInput({
      canvas,
      onAction: () => this.mainAction(),
      onPause: () => this.togglePause(),
      onToggleMute: () => this.toggleMute(),
      onRestart: () => {
        if (this.state !== 'playing') this.restart();
      }
    });
  }

  // ---------------------------------------------------------------- HUD ----

  buildHud() {
    const top = 'calc(env(safe-area-inset-top) + 16px)';
    const left = 'calc(env(safe-area-inset-left) + 26px)';
    const right = 'calc(env(safe-area-inset-right) + 22px)';

    this.readout = addText('', {
      top,
      left,
      whiteSpace: 'pre',
      fontSize: '14px',
      letterSpacing: '0.14em',
      lineHeight: '1.7',
      color: '#e6eef8',
      textShadow: '0 1px 8px rgba(0,0,0,0.95)',
      pointerEvents: 'none'
    });
    this.refreshReadout();

    this.pauseButton = addButton({
      icon: 'pause',
      label: 'Pause',
      style: { position: 'absolute', top: 'calc(env(safe-area-inset-top) + 12px)', right, ...BUTTON_CHROME },
      onPress: () => this.togglePause()
    });

    if (hasTouchScreen()) {
      this.flashButton = addButton({
        icon: 'zap',
        label: 'Flash burst',
        style: {
          position: 'absolute',
          right: 'calc(env(safe-area-inset-right) + 26px)',
          bottom: 'calc(env(safe-area-inset-bottom) + 44px)',
          width: '92px',
          height: '92px',
          backgroundColor: 'rgba(255, 190, 80, 0.16)',
          border: '1px solid rgba(255, 205, 120, 0.5)',
          backdropFilter: 'blur(4px)',
          transition: 'opacity 0.2s'
        },
        onPress: () => this.triggerBurst()
      });
    }

    this.vignette = document.createElement('div');
    this.vignette.className = 'nm-vignette';
    document.getElementById('hud').appendChild(this.vignette);

    // In a headset the DOM layer is invisible, so the same readout is also a
    // small panel floating in the world, redrawn only when it changes.
    this.statusCanvas = document.createElement('canvas');
    this.statusCanvas.width = 512;
    this.statusCanvas.height = 160;
    this.statusTex = new THREE.CanvasTexture(this.statusCanvas);
    this.statusPanel = new THREE.Mesh(
      new THREE.PlaneGeometry(0.92, 0.29),
      new THREE.MeshBasicMaterial({ map: this.statusTex, transparent: true, depthTest: false, depthWrite: false })
    );
    this.statusPanel.renderOrder = 998;
    this.statusPanel.visible = false;
    this.statusPanel.position.set(0, 1.45, -1.25);
    this.rig.add(this.statusPanel);
  }

  refreshReadout() {
    const text = `BANANAS ${this.collected}/${TOTAL_BANANAS}\nLIVES ${Math.max(0, this.lives)}`;
    if (this.readout && this.readout.textContent !== text) this.readout.textContent = text;

    if (!this.statusCanvas) return;
    const g = this.statusCanvas.getContext('2d');
    g.clearRect(0, 0, 512, 160);
    g.fillStyle = 'rgba(6, 10, 16, 0.55)';
    g.fillRect(0, 0, 512, 160);
    g.font = 'bold 56px system-ui, sans-serif';
    g.textAlign = 'left';
    g.fillStyle = '#ffd24a';
    g.fillText(`BANANAS ${this.collected}/${TOTAL_BANANAS}`, 24, 66);
    g.fillStyle = '#ff6b6b';
    g.fillText(`LIVES ${Math.max(0, this.lives)}`, 24, 136);
    this.statusTex.needsUpdate = true;
  }

  showOverlay({ title, subtitle, actions }) {
    this.removeOverlay();
    const panel = document.createElement('div');
    panel.className = 'nm-overlay';

    const heading = document.createElement('h1');
    heading.textContent = title;

    const line = document.createElement('p');
    line.textContent = subtitle;

    const row = document.createElement('div');
    row.className = 'nm-actions';

    for (const action of actions) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = action.ghost ? 'nm-cta ghost' : 'nm-cta';
      button.textContent = action.label;
      button.addEventListener('click', () => {
        startAudio();
        action.onPress();
      });
      row.appendChild(button);
    }

    panel.append(heading, line, row);
    document.getElementById('hud').appendChild(panel);
    this.overlay = panel;
  }

  removeOverlay() {
    this.overlay?.remove();
    this.overlay = null;
  }

  // -------------------------------------------------------------- state ----

  /// Space, Enter and a headset trigger all mean the same thing: the burst
  /// while playing, and "go again" on a card that is sitting on screen.
  mainAction() {
    if (this.paused) {
      this.togglePause();
      return;
    }
    if (this.state !== 'playing') {
      this.restart();
      return;
    }
    this.triggerBurst();
  }

  triggerBurst() {
    if (this.paused || this.state !== 'playing' || this.burstCooldown > 0) return;
    this.burstTimer = BURST_TIME;
    this.burstCooldown = BURST_COOLDOWN;
    sfx.burst();
    haptic('burst');
    if (this.flashButton) this.flashButton.style.opacity = '0.35';

    let scared = 0;
    for (const monkey of this.monkeys) {
      const dx = monkey.x - this.px;
      const dz = monkey.z - this.pz;
      const dist = Math.hypot(dx, dz) || 0.001;
      const facing = (dx * this.beamX + dz * this.beamZ) / dist;
      if (dist < 14 && facing > 0.15) {
        monkey.scare(4.8, 3.6);
        scared++;
      }
    }
    if (scared > 0) sfx.screech();
  }

  collect(banana) {
    banana.taken = true;
    banana.group.visible = false;
    this.collected++;
    sfx.pickup();
    haptic('pickup');
    this.refreshReadout();

    if (this.collected >= TOTAL_BANANAS) {
      this.endGame('won');
      return;
    }
    // Every banana makes the dark a little busier.
    const wanted = Math.min(6, 2 + this.collected);
    while (this.monkeys.length < wanted) this.spawnMonkey();
  }

  takeHit() {
    if (this.invuln > 0 || this.state !== 'playing') return;
    this.lives--;
    this.invuln = 2;
    this.shake = 1;
    this.hurt = 1;
    sfx.hit();
    haptic('impact');
    this.refreshReadout();
    if (this.lives <= 0) this.endGame('lost');
  }

  endGame(result) {
    if (this.state !== 'playing') return;
    this.state = result;
    this.endTimer = 0;

    if (result === 'won') {
      sfx.win();
      for (const monkey of this.monkeys) monkey.scare(5.5, 9);
      this.showOverlay({
        title: 'You escaped the night',
        subtitle: `All ${TOTAL_BANANAS} bananas, and the trees have gone quiet.`,
        actions: [{ label: 'Play again', onPress: () => this.restart() }]
      });
    } else {
      sfx.lose();
      haptic('death');
      this.showOverlay({
        title: 'The monkeys got you',
        subtitle: `You found ${this.collected} of ${TOTAL_BANANAS} bananas.`,
        actions: [{ label: 'Try again', onPress: () => this.restart() }]
      });
    }

    if (this.pauseButton) this.pauseButton.style.display = 'none';
    if (this.flashButton) this.flashButton.style.display = 'none';
  }

  togglePause() {
    if (this.state !== 'playing') return;
    this.paused = !this.paused;

    if (this.paused) {
      if (this.pauseButton) this.pauseButton.style.backgroundImage = 'var(--icon-play)';
      this.showOverlay({
        title: 'Paused',
        subtitle: 'Stand still. They are still out there.',
        actions: [
          { label: 'Resume', onPress: () => this.togglePause() },
          { label: 'Restart', ghost: true, onPress: () => this.restart() }
        ]
      });
    } else {
      if (this.pauseButton) this.pauseButton.style.backgroundImage = 'var(--icon-pause)';
      this.removeOverlay();
    }
  }

  toggleMute() {
    const muted = toggleMuted();
    if (this.readout) this.readout.style.opacity = muted ? '0.55' : '1';
  }

  restart() {
    this.game.start(PlayScene);
  }

  spawnMonkey() {
    // Spawn out beyond the trees, and as far from the player as the ring allows.
    let bestX = 22;
    let bestZ = 0;
    let bestDistance = -1;
    for (let attempt = 0; attempt < 8; attempt++) {
      const angle = Math.random() * Math.PI * 2;
      const radius = 21 + Math.random() * 3;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const distance = Math.hypot(x - this.px, z - this.pz);
      if (distance > bestDistance) {
        bestDistance = distance;
        bestX = x;
        bestZ = z;
      }
    }
    const monkey = new Monkey(this.monkeyFactory, bestX, bestZ);
    this.root.add(monkey.group);
    this.monkeys.push(monkey);
  }

  wireXR() {
    this.xrWired = true;
    const session = this.game.renderer.xr.getSession();
    if (!session) return;
    this.xrSession = session;
    this.onXRSelect = () => this.triggerBurst();
    session.addEventListener('selectstart', this.onXRSelect);
    if (this.statusPanel) this.statusPanel.visible = true;
  }

  // ------------------------------------------------------------- frame ----

  update(dt) {
    const renderer = this.game.renderer;
    const cam = this.game.camera;
    const presenting = renderer.xr.isPresenting;

    if (presenting && !this.xrWired) this.wireXR();
    this.time += dt;

    const look = this.input.look;
    const lookX = look.x;
    const lookY = look.y;
    look.x = 0;
    look.y = 0;

    if (this.paused && !presenting) {
      this.updateAtmosphere(dt);
      return;
    }

    if (presenting) this.input.pollXR(renderer);

    const playing = this.state === 'playing';

    // ---- look ----
    this.yaw -= lookX;
    this.pitch = THREE.MathUtils.clamp(this.pitch - lookY, -1.15, 1.15);
    this.yaw -= this.input.turn * 2.3 * dt;

    // ---- direction ----
    let fwdX, fwdZ, rightX, rightZ;
    if (presenting) {
      renderer.xr.getCamera().getWorldDirection(this.tmpD);
      fwdX = this.tmpD.x;
      fwdZ = this.tmpD.z;
      const flat = Math.hypot(fwdX, fwdZ) || 1;
      fwdX /= flat;
      fwdZ /= flat;
      rightX = -fwdZ;
      rightZ = fwdX;
    } else {
      fwdX = -Math.sin(this.yaw);
      fwdZ = -Math.cos(this.yaw);
      rightX = Math.cos(this.yaw);
      rightZ = -Math.sin(this.yaw);
    }
    this.beamX = fwdX;
    this.beamZ = fwdZ;

    // ---- move ----
    const forward = playing ? this.input.forward : 0;
    const strafe = playing ? this.input.strafe : 0;
    const magnitude = Math.hypot(forward, strafe);
    this.moving = magnitude > 0.05;

    if (this.moving) {
      const scale = (PLAYER_SPEED * dt) / Math.max(1, magnitude);
      this.px += (fwdX * forward + rightX * strafe) * scale;
      this.pz += (fwdZ * forward + rightZ * strafe) * scale;

      // The trees form a wall the player cannot walk through, and the idol is solid.
      const radius = Math.hypot(this.px, this.pz) || 0.001;
      if (radius > CLEARING_RADIUS) {
        this.px *= CLEARING_RADIUS / radius;
        this.pz *= CLEARING_RADIUS / radius;
      }
      const fromIdol = Math.hypot(this.px, this.pz) || 0.001;
      if (fromIdol < IDOL_RADIUS) {
        this.px *= IDOL_RADIUS / fromIdol;
        this.pz *= IDOL_RADIUS / fromIdol;
      }
      this.bobTime += dt * 9 * Math.min(1, magnitude);
    }

    // ---- pose the rig and camera ----
    this.rig.position.set(this.px, 0, this.pz);
    this.rig.rotation.y = this.yaw;

    this.shake = Math.max(0, this.shake - dt * 2.4);
    if (!presenting) {
      const bob = this.moving ? Math.sin(this.bobTime) * 0.035 : 0;
      const roll = Math.sin(this.time * 43) * 0.035 * this.shake;
      const kick = Math.sin(this.time * 37) * 0.025 * this.shake;
      cam.position.set(0, EYE_HEIGHT + bob, 0);
      cam.rotation.set(this.pitch + kick, 0, roll);
    }
    this.rig.updateMatrixWorld(true);

    // ---- the flashlight rides the eyes ----
    const view = presenting ? renderer.xr.getCamera() : cam;
    view.getWorldPosition(this.tmpV);
    view.getWorldDirection(this.tmpD);
    this.flash.position.copy(this.tmpV);
    this.flashTarget.position.copy(this.tmpV).addScaledVector(this.tmpD, 14);

    const burst = this.burstTimer > 0 ? 1 : 0;
    const flicker = 0.93 + Math.sin(this.time * 19) * 0.05 + Math.sin(this.time * 3.7) * 0.04;
    this.flash.intensity = 34 * flicker * (1 + burst * 1.8);
    this.flash.angle = THREE.MathUtils.degToRad(27) * (1 + burst * 0.45);

    // ---- timers ----
    this.invuln = Math.max(0, this.invuln - dt);
    this.burstTimer = Math.max(0, this.burstTimer - dt);
    if (this.burstCooldown > 0) {
      this.burstCooldown = Math.max(0, this.burstCooldown - dt);
      if (this.burstCooldown === 0 && this.flashButton) this.flashButton.style.opacity = '1';
    }

    this.hurt = Math.max(0, this.hurt - dt * 1.5);
    this.hurtLight.position.copy(this.tmpV);
    this.hurtLight.intensity = this.hurt * 24;

    const shown = Math.round(this.hurt * 12) / 12;
    if (shown !== this.vignetteShown) {
      this.vignetteShown = shown;
      this.vignette.style.opacity = String(shown);
    }

    // ---- bananas ----
    if (playing) {
      for (const banana of this.bananas) {
        if (banana.taken) continue;
        banana.phase += dt;
        banana.group.position.y = 1.05 + Math.sin(banana.phase * 1.8) * 0.12;
        banana.group.rotation.y += dt * 1.1;
        if (Math.hypot(banana.x - this.px, banana.z - this.pz) < 1.5) this.collect(banana);
      }
    }

    // ---- the monkeys ----
    const ctx = this.monkeyCtx;
    ctx.x = this.px;
    ctx.z = this.pz;
    ctx.beamX = this.beamX;
    ctx.beamZ = this.beamZ;

    let nearest = 99;
    for (const monkey of this.monkeys) {
      monkey.speed = 0.95 + this.collected * 0.22;
      const wasRetreating = monkey.state === 'retreat';
      const event = monkey.update(dt, ctx);
      // Hold a monkey in the beam long enough and it shrieks and bolts.
      if (!wasRetreating && monkey.state === 'retreat' && event !== 'hit') sfx.screech();
      if (monkey.state !== 'retreat') {
        const distance = Math.hypot(monkey.x - this.px, monkey.z - this.pz);
        if (distance < nearest) nearest = distance;
      }
      if (event === 'hit' && playing) this.takeHit();
    }

    // ---- the heart that gives them away ----
    if (playing) {
      this.heartTimer -= dt;
      if (this.heartTimer <= 0 && nearest < 16) {
        const danger = Math.max(0, Math.min(1, 1 - nearest / 14));
        this.heartTimer = HEARTBEAT_SLOW - (HEARTBEAT_SLOW - HEARTBEAT_FAST) * danger;
        sfx.heartbeat(danger);
      }
    }

    // In a headset there is no DOM card to press, so the round restarts itself.
    if (!playing) {
      this.endTimer += dt;
      if (presenting && this.endTimer > 4.5) this.restart();
    }

    if (this.statusPanel && presenting) {
      this.statusPanel.lookAt(this.tmpV);
    }

    this.updateAtmosphere(dt);
  }

  updateAtmosphere(dt) {
    if (this.motes?.userData.update) this.motes.userData.update(dt);

    if (this.idol) {
      const glow = 0.75 + Math.sin(this.time * 3) * 0.25;
      for (const eye of this.idol.userData.eyes) {
        eye.material.color.setRGB(glow, 0.67 * glow, 0.18 * glow);
      }
    }

    if (this.state === 'won' && this.dawn < 1) {
      // Dawn: the fog warms and lifts as the night lets go.
      this.dawn = Math.min(1, this.dawn + dt * 0.18);
      this.ambient.color.setHex(0x3a4a68).lerp(this.tmpC.setHex(0xffd0a8), this.dawn);
      this.ambient.intensity = 0.9 + this.dawn * 2.2;
      this.root.fog.color.setHex(NIGHT).lerp(this.tmpC.setHex(0xc07a4a), this.dawn * 0.8);
      this.root.fog.density = 0.052 - this.dawn * 0.03;
      this.root.background.copy(this.root.fog.color);
    }
  }

  resize(width, height) {
    const cam = this.game.camera;
    cam.fov = height > width ? 78 : 70;
    cam.updateProjectionMatrix();
  }

  dispose() {
    if (this.xrSession && this.onXRSelect) {
      this.xrSession.removeEventListener('selectstart', this.onXRSelect);
    }
    this.xrSession = null;
    this.input?.dispose();
    this.game.camera.removeFromParent();
    clearHUD();
  }
}

// The way in: the idol in the dark, the rules, and the two ways to start
// (on this screen, or in a headset).

import * as THREE from 'three';
import { Scene } from '../scene.js';
import { clearHUD } from '../hud.js';
import { startAudio } from '../audio.js';
import { applyNight, buildTerrain, buildForest, buildMotes, makeIdol } from '../world.js';
import { hasTouchScreen } from '../input.js';
import { xrSupported, enterVR } from '../xr.js';
import { PlayScene } from './PlayScene.js';

export class MenuScene extends Scene {
  create() {
    this.angle = 0;
    this.time = 0;
    this.disposed = false;
    this.touch = hasTouchScreen();

    applyNight(this.root);

    this.root.add(new THREE.AmbientLight(0x3a4a68, 0.8));
    const moon = new THREE.DirectionalLight(0x8ea4d8, 1.1);
    moon.position.set(-6, 14, 7);
    this.root.add(moon);

    buildTerrain(this.root);
    buildForest(this.root);
    this.motes = buildMotes(this.root);

    this.idol = makeIdol();
    this.root.add(this.idol);

    // A single cold torch beam raking across the idol from the side.
    const raker = new THREE.SpotLight(0xbfd6ff, 40, 26, 0.35, 0.7, 2);
    raker.position.set(6, 4.5, -6);
    raker.target.position.set(0, 1.6, 0);
    this.root.add(raker, raker.target);

    const cam = this.game.camera;
    cam.fov = 62;
    cam.updateProjectionMatrix();
    cam.position.set(0, 1.8, 9.5);
    cam.lookAt(0, 1.5, 0);

    this.buildOverlay();
    this.offerVR();

    this.onKey = (event) => {
      if (event.repeat) return;
      if (event.code === 'Space' || event.code === 'Enter') {
        event.preventDefault();
        this.startGame();
      }
    };
    window.addEventListener('keydown', this.onKey);
  }

  buildOverlay() {
    const panel = document.createElement('div');
    panel.className = 'nm-overlay';

    const heading = document.createElement('h1');
    heading.textContent = 'Night Monkey';

    const line = document.createElement('p');
    line.textContent =
      'Five glowing bananas are scattered through the clearing. Your flashlight pins the monkeys that stalk you — for as long as you keep it on them.';

    const hint = document.createElement('p');
    hint.className = 'nm-hint';
    hint.textContent = this.touch
      ? 'Stick to move · drag to look · tap the bolt to blast them back'
      : 'WASD to move · drag the mouse to look · Space to blast them back';

    const row = document.createElement('div');
    row.className = 'nm-actions';

    const start = document.createElement('button');
    start.type = 'button';
    start.className = 'nm-cta';
    start.textContent = this.touch ? 'Tap to enter the night' : 'Enter the night';
    start.addEventListener('click', () => this.startGame());
    row.appendChild(start);

    panel.append(heading, line, hint, row);
    document.getElementById('hud').appendChild(panel);
    this.panel = panel;
    this.actionsRow = row;
  }

  startGame() {
    startAudio();
    this.game.start(PlayScene);
  }

  startVR() {
    startAudio();
    this.game.start(PlayScene);
    enterVR(this.game.renderer);
  }

  update(dt) {
    this.time += dt;
    this.angle += dt * 0.06;

    const radius = 9.5;
    const cam = this.game.camera;
    cam.position.set(Math.sin(this.angle) * radius, 1.85 + Math.sin(this.time * 0.4) * 0.12, Math.cos(this.angle) * radius);
    cam.lookAt(0, 1.55, 0);

    this.motes?.userData.update(dt);

    const glow = 0.75 + Math.sin(this.time * 3) * 0.25;
    for (const eye of this.idol.userData.eyes) {
      eye.material.color.setRGB(glow, 0.67 * glow, 0.18 * glow);
    }
  }

  resize(width, height) {
    const cam = this.game.camera;
    cam.fov = height > width ? 70 : 62;
    cam.updateProjectionMatrix();
  }

  dispose() {
    this.disposed = true;
    window.removeEventListener('keydown', this.onKey);
    clearHUD();
  }

  /// The VR entry only appears when a headset is actually attached — on a
  /// phone the promise resolves false and nothing changes.
  offerVR() {
    xrSupported().then((supported) => {
      if (!supported || this.disposed || !this.actionsRow) return;

      const vr = document.createElement('button');
      vr.type = 'button';
      vr.className = 'nm-cta ghost';
      vr.textContent = 'Play in VR';
      vr.addEventListener('click', () => this.startVR());
      this.actionsRow.appendChild(vr);
    });
  }
}

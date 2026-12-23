/* Stillwater Torii v3.2.0 — Unified 2x Retina Shrine Pond Engine (Zero-Slop, 36-Slice Tangent Koi, Cached Glows) */
(() => {
  'use strict';

  const MOODS = {
    morning: {
      spriteMode: 'light',
      fallbackBg: '#7fbeb9',
      caustic: 'rgba(255, 250, 224, 0.24)',
      ripple: 'rgba(255, 253, 245, 0.62)',
      particleKind: 'petal',
      isDark: false,
    },
    moonlit: {
      spriteMode: 'dark',
      fallbackBg: '#0c1a2b',
      caustic: 'rgba(154, 212, 250, 0.14)',
      ripple: 'rgba(196, 226, 252, 0.44)',
      particleKind: 'snow',
      isDark: true,
    },
  };

  const KOI_SLICES = 36;

  function lerpAngle(a, b, t) {
    const d = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    return a + d * t;
  }

  function loadImg(url) {
    return new Promise(resolve => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => resolve(null);
      im.src = url;
    });
  }

  function makeShadowSprite(img) {
    if (!img) return null;
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = '#071520';
    g.fillRect(0, 0, c.width, c.height);
    return c;
  }

  // Pre-rendered radial glow stamp (avoids per-frame createRadialGradient GC allocations)
  function makeGlowStamp(innerRgba, midRgba, outerRgba, size = 96) {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g = c.getContext('2d');
    const r = size * 0.5;
    const grad = g.createRadialGradient(r, r, 1, r, r, r);
    grad.addColorStop(0, innerRgba);
    grad.addColorStop(0.35, midRgba);
    grad.addColorStop(1, outerRgba);
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
    return c;
  }

  class StillwaterPond {
    constructor(canvas, callbacks = {}) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d', { alpha: false });
      this.onFeed = callbacks.onFeed || (() => {});
      this.onPat = callbacks.onPat || (() => {});
      // orbMode: null (Side Pane), 'ring' (Desktop Koi Pool), 'maiden' (Desktop Maiden Medallion)
      this.orbMode = callbacks.orbMode || null;

      this.width = 340;
      this.height = 224;
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);

      this.moodKey = 'morning';
      this.agentState = 'idle';
      this.lanternLit = true;
      this.lanternBlend = 1.0;
      this.batteryGuard = true;
      this.externalPaused = false;
      this.unlocks = { goldenKoi: false, platinumKoi: false, fireflies: false };

      this.time = 0;
      this.lastTs = 0;
      this.lastDrawTs = 0;
      this.lastInteractTs = performance.now();
      this.inViewport = true;
      this.rafId = null;
      this.sleeping = false;
      this.lastPointerMove = 0;
      this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      // Continuous phase integrators (zero jumps on any action or state transition)
      this.footPhase = 0;
      this.curFootSpeed = 1.45;
      this.hairPhase = 0;
      this.curHairSpeed = 1.75;
      this.lastToeCycleN = -1;
      this.lastToeCycleF = -1;

      // Smooth eyelid state machine
      this.nextBlinkAt = 3.2;
      this.blinkStartAt = -10;
      this.blinkLevel = 0;
      this.patUntil = -10;
      this.hoveringMaiden = false;

      // Assets & reusable scratch buffers (zero per-frame heap allocations)
      this.spriteMeta = null;
      this.sprites = { light: {}, dark: {}, koi: {}, koiShadows: {} };
      this.assetsReady = false;
      this.koiScratch = document.createElement('canvas');
      this.koiScratch.width = 160;
      this.koiScratch.height = 104;
      this.koiScratchCtx = this.koiScratch.getContext('2d');
      this.spineBuf = new Float32Array(KOI_SLICES + 1);

      this.stamps = {
        lantern: makeGlowStamp('rgba(255, 224, 152, 0.72)', 'rgba(255, 186, 86, 0.24)', 'rgba(255, 186, 86, 0)', 128),
        firefly: makeGlowStamp('rgba(255, 248, 186, 0.95)', 'rgba(255, 228, 118, 0.30)', 'rgba(255, 228, 118, 0)', 48),
        patDark: makeGlowStamp('rgba(255, 228, 158, 0.42)', 'rgba(255, 214, 130, 0.14)', 'rgba(255, 214, 130, 0)', 96),
        patLight: makeGlowStamp('rgba(255, 232, 238, 0.46)', 'rgba(255, 222, 230, 0.16)', 'rgba(255, 222, 230, 0)', 96),
      };

      this.ripples = [];
      this.pellets = [];
      this.particles = [];
      this.sparkles = [];
      this.fireflies = [];
      this.koi = [];

      this._initWorld();
      this._bindEvents();
      this._loadAssets();
      this.resize();
      this.start();
    }

    setOrbMode(mode) {
      const next = mode === 'maiden' || mode === 'ring' ? mode : null;
      if (this.orbMode === next) return;
      this.orbMode = next;
      this._repositionKoiForMode();
      this.renderFrame();
    }

    setExternalPause(paused) {
      const next = Boolean(paused);
      if (this.externalPaused === next) return;
      this.externalPaused = next;
      this._syncSleep();
    }

    async _loadAssets() {
      const fetcher = window.sidecar?.fetch?.bind(window.sidecar) || window.fetch.bind(window);
      try {
        const res = await fetcher('/assets/pond/sprite-meta.json');
        if (res.ok) this.spriteMeta = await res.json();
      } catch {}

      const loadSet = async mode => {
        const tasks = [
          loadImg(`/assets/pond/scene-${mode}.webp`),
          mode === 'dark' ? loadImg('/assets/pond/scene-dark-unlit.webp') : Promise.resolve(null),
          loadImg(`/assets/pond/maiden-${mode}-blink.webp`),
          loadImg(`/assets/pond/maiden-${mode}-hair.webp`),
          loadImg(`/assets/pond/maiden-${mode}-foot-near.webp`),
          loadImg(`/assets/pond/maiden-${mode}-foot-far.webp`),
        ];
        const [scene, sceneUnlit, blink, hair, footNear, footFar] = await Promise.all(tasks);
        this.sprites[mode] = { scene, sceneUnlit, blink, hair, footNear, footFar };
      };

      const [, , kohaku, sanke, gold, platinum] = await Promise.all([
        loadSet('light'),
        loadSet('dark'),
        loadImg('/assets/pond/koi-kohaku.webp'),
        loadImg('/assets/pond/koi-sanke.webp'),
        loadImg('/assets/pond/koi-gold.webp'),
        loadImg('/assets/pond/koi-platinum.webp'),
      ]);
      this.sprites.koi = { kohaku, sanke, gold, platinum };
      this.sprites.koiShadows = {
        kohaku: makeShadowSprite(kohaku),
        sanke: makeShadowSprite(sanke),
        gold: makeShadowSprite(gold),
        platinum: makeShadowSprite(platinum),
      };
      this.assetsReady = true;
      this.renderFrame();
    }

    // Unified coordinate transform from 1024x646 scene space -> canvas CSS pixels
    _sceneRect() {
      const SW = this.spriteMeta?.sceneSize?.[0] || 1024;
      const SH = this.spriteMeta?.sceneSize?.[1] || 646;
      const W = this.width;
      const H = this.height;

      if (this.orbMode === 'maiden') {
        // Portrait medallion centered cleanly on Shrine Maiden + her water reflection
        const scale = (H * 1.92) / SH;
        const w = SW * scale;
        const h = SH * scale;
        return { x: W * 0.48 - w * 0.165, y: H * 0.48 - h * 0.31, w, h };
      }
      if (this.orbMode === 'ring') {
        // Crystal-clear open shallow-water pool with painted pebbles, moon, and Torii reflection
        const scale = (H * 1.68) / SH;
        const w = SW * scale;
        const h = SH * scale;
        return { x: W * 0.50 - w * 0.56, y: H * 0.50 - h * 0.42, w, h };
      }
      // Side Pane: smart top-anchored cover fit keeping 100% of Maiden (left) AND intact Stone Lantern (right, 6px margin even at 320px!)
      const scale = Math.max(W / SW, H / SH);
      const w = SW * scale;
      const h = SH * scale;
      return { x: (W - w) * 0.62, y: 0, w, h };
    }

    _isPointOnMaiden(nx, ny) {
      if (this.orbMode === 'ring') return false;
      const m = MOODS[this.moodKey];
      const hit = this.spriteMeta?.[m.spriteMode]?.maidenHit || { cx: 0.165, cy: 0.31, rx: 0.105, ry: 0.22 };
      const sr = this._sceneRect();
      const px = nx * this.width;
      const py = ny * this.height;
      const sx = (px - sr.x) / sr.w;
      const sy = (py - sr.y) / sr.h;
      const dx = (sx - hit.cx) / hit.rx;
      const dy = (sy - hit.cy) / hit.ry;
      return dx * dx + dy * dy <= 1.0;
    }

    _initWorld() {
      let seed = 4219;
      const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };

      this.particles = [];
      for (let i = 0; i < 12; i++) {
        this.particles.push({
          x: rand(),
          y: rand(),
          vx: 0.012 + rand() * 0.018,
          vy: 0.028 + rand() * 0.036,
          size: 2.1 + rand() * 1.6,
          rot: rand() * Math.PI * 2,
          vrot: (rand() - 0.5) * 1.2,
          phase: rand() * Math.PI * 2,
        });
      }

      // Delicate fireflies strictly over the right/center shallow water (never over Maiden's kimono!)
      this.fireflies = [];
      for (let i = 0; i < 5; i++) {
        this.fireflies.push({
          x: 0.46 + rand() * 0.44,
          y: 0.34 + rand() * 0.48,
          phase: rand() * Math.PI * 2,
          speed: 0.50 + rand() * 0.45,
        });
      }

      this.koi = [
        this._makeKoi('kohaku', 0.56, 0.58, 0.22, 0.94, true),
        this._makeKoi('sanke', 0.68, 0.48, -2.3, 0.80, true),
        this._makeKoi('gold', 0.72, 0.74, 2.75, 0.88, false),
        this._makeKoi('platinum', 0.50, 0.78, -0.45, 0.82, false),
      ];
      this._repositionKoiForMode();
    }

    _repositionKoiForMode() {
      if (this.orbMode === 'ring') {
        const pts = [
          [0.34, 0.42, 0.4],
          [0.66, 0.36, 2.4],
          [0.64, 0.66, -2.2],
          [0.36, 0.66, -0.5],
        ];
        this.koi.forEach((k, i) => {
          k.x = pts[i][0];
          k.y = pts[i][1];
          k.angle = k.targetAngle = pts[i][2];
        });
      } else if (this.orbMode === 'maiden') {
        const pts = [
          [0.54, 0.83, 0.15],
          [0.42, 0.87, -0.25],
          [0.64, 0.81, 2.9],
          [0.48, 0.89, 0.1],
        ];
        this.koi.forEach((k, i) => {
          k.x = pts[i][0];
          k.y = pts[i][1];
          k.angle = k.targetAngle = pts[i][2];
        });
      } else {
        const pts = [
          [0.56, 0.58, 0.22],
          [0.68, 0.48, -2.3],
          [0.72, 0.74, 2.75],
          [0.50, 0.78, -0.45],
        ];
        this.koi.forEach((k, i) => {
          k.x = pts[i][0];
          k.y = pts[i][1];
          k.angle = k.targetAngle = pts[i][2];
        });
      }
    }

    _makeKoi(id, x, y, angle, scale, alwaysVisible) {
      return {
        id, x, y, angle,
        targetAngle: angle,
        speed: 0.040,
        baseSpeed: 0.036 + Math.random() * 0.010,
        scale,
        alwaysVisible,
        swimPhase: Math.random() * Math.PI * 2,
        kickPhase: Math.random() * Math.PI * 2,
        wanderTimer: 1.8 + Math.random() * 2.6,
        turnVel: 0,
      };
    }

    _bindEvents() {
      const toNorm = e => {
        const rect = this.canvas.getBoundingClientRect();
        return {
          x: (e.clientX - rect.left) / Math.max(1, rect.width),
          y: (e.clientY - rect.top) / Math.max(1, rect.height),
        };
      };

      this.canvas.addEventListener('pointermove', e => {
        this.lastInteractTs = performance.now();
        const p = toNorm(e);
        this.hoveringMaiden = this._isPointOnMaiden(p.x, p.y);
        if (!this.orbMode) {
          this.canvas.style.cursor = this.hoveringMaiden ? 'grab' : 'pointer';
        }
        const now = this.lastInteractTs;
        if (now - this.lastPointerMove < 95) return;
        this.lastPointerMove = now;
        if (!this.hoveringMaiden) {
          this.spawnRipple(p.x, p.y, 0.11, 0.30);
        }
        this.wake();
      });

      this.canvas.addEventListener('pointerdown', e => {
        this.lastInteractTs = performance.now();
        const p = toNorm(e);
        if (this._isPointOnMaiden(p.x, p.y)) {
          this.triggerPat();
        } else {
          this.dropFood(p.x, p.y);
        }
      });

      window.addEventListener('resize', () => this.resize());
      document.addEventListener('visibilitychange', () => this._syncSleep());
      // Never pause on iframe blur! Only sleep when truly hidden or scrolled offscreen.
      if (typeof IntersectionObserver !== 'undefined') {
        this._visObserver = new IntersectionObserver(entries => {
          const ent = entries[entries.length - 1];
          this.inViewport = !ent || ent.isIntersecting;
          this._syncSleep();
        }, { threshold: 0.01 });
        this._visObserver.observe(this.canvas);
      }
    }

    resize() {
      const rect = this.canvas.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;
      this.width = Math.round(rect.width);
      this.height = Math.round(rect.height);
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.canvas.width = Math.round(this.width * this.dpr);
      this.canvas.height = Math.round(this.height * this.dpr);
      this.renderFrame();
    }

    setMood(moodKey) {
      if (!MOODS[moodKey] || this.moodKey === moodKey) return;
      this.moodKey = moodKey;
      this.renderFrame();
    }

    setAgentState(state) {
      if (this.agentState === state) return;
      this.agentState = state;
      if (state === 'thinking') {
        this.spawnRipple(0.56, 0.56, 0.24, 0.44);
      } else if (state === 'done') {
        this.spawnRipple(0.56, 0.56, 0.30, 0.58);
        this.spawnRipple(0.56, 0.56, 0.18, 0.40);
        for (let i = 0; i < 5; i++) {
          this.particles.push({
            x: 0.30 + Math.random() * 0.58,
            y: -0.04 - Math.random() * 0.10,
            vx: (Math.random() - 0.3) * 0.032,
            vy: 0.046 + Math.random() * 0.032,
            size: 2.2 + Math.random() * 1.6,
            rot: Math.random() * Math.PI * 2,
            vrot: (Math.random() - 0.5) * 2.0,
            phase: Math.random() * Math.PI * 2,
            ephemeral: true,
          });
        }
      } else if (state === 'error') {
        this.spawnRipple(0.56, 0.56, 0.28, 0.60, 'rgba(218, 92, 74, 0.62)');
      }
      this.wake();
    }

    setConfig({ lanternLit, batteryGuard, unlocks }) {
      let dirty = false;
      if (typeof lanternLit === 'boolean' && this.lanternLit !== lanternLit) {
        this.lanternLit = lanternLit;
        dirty = true;
      }
      if (typeof batteryGuard === 'boolean' && this.batteryGuard !== batteryGuard) {
        this.batteryGuard = batteryGuard;
        this._syncSleep();
      }
      if (unlocks) {
        const nextU = {
          goldenKoi: Boolean(unlocks.goldenKoi),
          platinumKoi: Boolean(unlocks.platinumKoi),
          fireflies: Boolean(unlocks.fireflies),
        };
        if (
          nextU.goldenKoi !== this.unlocks.goldenKoi ||
          nextU.platinumKoi !== this.unlocks.platinumKoi ||
          nextU.fireflies !== this.unlocks.fireflies
        ) {
          this.unlocks = nextU;
          dirty = true;
        }
      }
      if (dirty && this.sleeping) this.renderFrame();
    }

    spawnRipple(x, y, maxR = 0.18, alpha = 0.45, customColor = null) {
      if (this.ripples.length > 22) this.ripples.shift();
      this.ripples.push({ x, y, r: 0.008, maxR, alpha, color: customColor });
    }

    triggerPat() {
      this.lastInteractTs = performance.now();
      this.patUntil = this.time + 2.4;
      const m = MOODS[this.moodKey];
      const sr = this._sceneRect();
      const headX = (sr.x + sr.w * 0.165) / this.width;
      const headY = (sr.y + sr.h * 0.12) / this.height;
      for (let i = 0; i < 5; i++) {
        this.sparkles.push({
          x: headX + (Math.random() - 0.5) * 0.09,
          y: headY + (Math.random() - 0.5) * 0.05,
          vx: 0.008 + (Math.random() - 0.4) * 0.018,
          vy: -0.036 - Math.random() * 0.024,
          life: 1.0,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 2.6,
          size: 2.0 + Math.random() * 1.2,
          kind: m.isDark ? 'mote' : 'petal',
        });
      }
      const sm = this.spriteMeta?.[m.spriteMode];
      if (sm?.['foot-near']) {
        const tx = (sr.x + sm['foot-near'].toeRelX * sr.w) / this.width;
        const ty = (sr.y + sm['foot-near'].toeRelY * sr.h) / this.height;
        this.spawnRipple(tx, ty, 0.15, 0.50);
      }
      this.onPat();
      this.wake();
    }

    dropFood(x = 0.58 + (Math.random() - 0.5) * 0.22, y = 0.62 + (Math.random() - 0.5) * 0.18) {
      this.lastInteractTs = performance.now();
      let cx = x;
      let cy = y;
      if (this.orbMode === 'ring') {
        const dx = cx - 0.5;
        const dy = cy - 0.5;
        const dist = Math.hypot(dx, dy);
        if (dist > 0.36) {
          cx = 0.5 + (dx / dist) * 0.36;
          cy = 0.5 + (dy / dist) * 0.36;
        }
      } else if (this.orbMode === 'maiden') {
        cx = Math.max(0.28, Math.min(0.74, cx));
        cy = Math.max(0.74, Math.min(0.90, cy));
      } else {
        cx = Math.max(0.36, Math.min(0.88, cx));
        cy = Math.max(0.34, Math.min(0.88, cy));
      }
      this.pellets.push({ x: cx, y: cy, createdAt: this.time, eaten: false });
      if (this.pellets.length > 8) this.pellets.shift();
      this.spawnRipple(cx, cy, 0.17, 0.55);
      this.spawnRipple(cx, cy, 0.09, 0.36);
      this.onFeed();
      this.wake();
    }

    _syncSleep() {
      const shouldSleep =
        this.reducedMotion ||
        this.externalPaused ||
        document.hidden ||
        !this.inViewport;
      if (shouldSleep && !this.sleeping) {
        this.sleeping = true;
        if (this.rafId) {
          cancelAnimationFrame(this.rafId);
          this.rafId = null;
        }
        if (!this.externalPaused) this.renderFrame();
      } else if (!shouldSleep && this.sleeping) {
        this.sleeping = false;
        this.lastTs = performance.now();
        this.lastDrawTs = 0;
        this.start();
      }
    }

    wake() {
      if (this.reducedMotion || this.externalPaused) return;
      if (this.sleeping && !document.hidden && this.inViewport) {
        this.sleeping = false;
        this.lastTs = performance.now();
        this.lastDrawTs = 0;
        this.start();
      }
    }

    start() {
      if (this.rafId || this.reducedMotion || this.externalPaused) {
        if (!this.externalPaused) this.renderFrame();
        return;
      }
      const loop = ts => {
        if (this.sleeping) {
          this.rafId = null;
          return;
        }
        // Eco frame pacing: smooth 30 fps while idle, instant 60 fps on hover/pat/active agent
        const isIdleCalm = this.batteryGuard && !this.orbMode && this.agentState === 'idle' && (ts - this.lastInteractTs > 3000) && this.pellets.length === 0;
        if (isIdleCalm && this.lastDrawTs && (ts - this.lastDrawTs) < 32) {
          this.rafId = requestAnimationFrame(loop);
          return;
        }
        this.lastDrawTs = ts;
        if (!this.lastTs) this.lastTs = ts;
        const dt = Math.min(0.06, (ts - this.lastTs) / 1000);
        this.lastTs = ts;
        this._step(dt);
        this.renderFrame();
        this.rafId = requestAnimationFrame(loop);
      };
      this.rafId = requestAnimationFrame(loop);
    }

    _step(dt) {
      this.time += dt;
      const m = MOODS[this.moodKey];
      const activeBoost =
        this.agentState === 'coding' || this.agentState === 'running' ? 1.32
        : this.agentState === 'reading' ? 1.16
        : this.agentState === 'thinking' ? 0.86
        : 1.0;

      // Smooth cross-fade for Dark lantern ON/OFF transition
      const targetLantern = this.lanternLit ? 1.0 : 0.0;
      this.lanternBlend += (targetLantern - this.lanternBlend) * Math.min(1, dt * 6.5);

      // Continuous phase integrators for feet & hair
      const targetFootSpeed = this.time < this.patUntil ? 2.05 : 1.42;
      this.curFootSpeed += (targetFootSpeed - this.curFootSpeed) * Math.min(1, dt * 3.5);
      this.footPhase += dt * this.curFootSpeed;

      const targetHairSpeed = this.agentState === 'running' ? 2.35 : 1.70;
      this.curHairSpeed += (targetHairSpeed - this.curHairSpeed) * Math.min(1, dt * 3.0);
      this.hairPhase += dt * this.curHairSpeed;

      // Smooth eyelid curtain state machine
      const isPatting = this.time < this.patUntil;
      const isMeditating = this.agentState === 'thinking';
      let targetBlink = 0;
      if (isPatting || isMeditating) {
        targetBlink = 1.0;
        this.nextBlinkAt = Math.max(this.nextBlinkAt, this.time + 2.4);
      } else {
        if (this.time >= this.nextBlinkAt) {
          this.blinkStartAt = this.time;
          this.nextBlinkAt = this.time + 4.4 + Math.random() * 2.8;
        }
        const el = this.time - this.blinkStartAt;
        if (el >= 0 && el <= 0.28) {
          if (el < 0.08) targetBlink = el / 0.08;
          else if (el < 0.16) targetBlink = 1.0;
          else targetBlink = Math.max(0, 1 - (el - 0.16) / 0.12);
        }
      }
      const blinkRate = (isPatting || isMeditating) ? 10.0 : 28.0;
      this.blinkLevel += (targetBlink - this.blinkLevel) * Math.min(1, dt * blinkRate);

      // Emit delicate water ripples synced to toe sway peaks
      if (this.orbMode !== 'ring' && this.spriteMeta) {
        const sm = this.spriteMeta[m.spriteMode];
        const sr = this._sceneRect();
        if (sm?.['foot-near'] && sm?.['foot-far']) {
          const cycleN = Math.floor((this.footPhase + Math.PI * 0.5) / (Math.PI * 2));
          if (cycleN !== this.lastToeCycleN && Math.sin(this.footPhase) > 0.92) {
            this.lastToeCycleN = cycleN;
            this.spawnRipple((sr.x + sm['foot-near'].toeRelX * sr.w) / this.width, (sr.y + sm['foot-near'].toeRelY * sr.h) / this.height, 0.14, 0.36);
          }
          const cycleF = Math.floor((this.footPhase + Math.PI * 1.5) / (Math.PI * 2));
          if (cycleF !== this.lastToeCycleF && Math.sin(this.footPhase + Math.PI) > 0.92) {
            this.lastToeCycleF = cycleF;
            this.spawnRipple((sr.x + sm['foot-far'].toeRelX * sr.w) / this.width, (sr.y + sm['foot-far'].toeRelY * sr.h) / this.height, 0.12, 0.30);
          }
        }
      }

      if (this.agentState === 'thinking' && Math.random() < dt * 0.45) {
        this.spawnRipple(this.orbMode === 'ring' ? 0.50 : 0.56, 0.56, 0.24, 0.34);
      }

      for (let i = this.ripples.length - 1; i >= 0; i--) {
        const rp = this.ripples[i];
        rp.r += dt * 0.125;
        if (rp.r >= rp.maxR) this.ripples.splice(i, 1);
      }

      for (let i = this.sparkles.length - 1; i >= 0; i--) {
        const sp = this.sparkles[i];
        sp.x += (sp.vx + Math.sin(this.time * 3.0 + i) * 0.007) * dt;
        sp.y += sp.vy * dt;
        sp.rot += sp.vrot * dt;
        sp.life -= dt * 0.56;
        if (sp.life <= 0) this.sparkles.splice(i, 1);
      }

      for (let i = this.particles.length - 1; i >= 0; i--) {
        const pt = this.particles[i];
        pt.x += (pt.vx + Math.sin(this.time * 1.1 + pt.phase) * 0.010) * dt;
        pt.y += pt.vy * dt;
        pt.rot += pt.vrot * dt;
        if (pt.y > 1.08 || pt.x > 1.08) {
          if (pt.ephemeral) this.particles.splice(i, 1);
          else {
            pt.y = -0.05;
            pt.x = Math.random() * 0.95;
          }
        }
      }

      // Advance Nishikigoi inside natural open shallow-water boundaries
      for (let ki = 0; ki < this.koi.length; ki++) {
        const k = this.koi[ki];
        if (!this._isKoiVisible(k, ki)) continue;
        k.kickPhase += dt * (1.55 * activeBoost);
        const kickBurst = 0.5 + 0.5 * Math.cos(k.kickPhase);
        k.swimPhase += dt * (4.0 + 1.8 * kickBurst) * activeBoost;

        let targetPellet = null;
        let bestDist = Infinity;
        for (const pel of this.pellets) {
          if (pel.eaten) continue;
          const dist = Math.hypot(pel.x - k.x, pel.y - k.y);
          if (dist < bestDist) {
            bestDist = dist;
            targetPellet = pel;
          }
        }

        if (targetPellet) {
          k.targetAngle = Math.atan2(targetPellet.y - k.y, targetPellet.x - k.x);
          k.speed = k.baseSpeed * 1.72;
          if (bestDist < 0.045) {
            targetPellet.eaten = true;
            this.spawnRipple(targetPellet.x, targetPellet.y, 0.16, 0.52);
          }
        } else {
          k.wanderTimer -= dt;
          if (k.wanderTimer <= 0) {
            k.wanderTimer = 2.0 + Math.random() * 2.6;
            k.targetAngle = k.angle + (Math.random() - 0.5) * 1.15;
          }

          if (this.orbMode === 'ring') {
            if (Math.hypot(k.x - 0.5, k.y - 0.5) > 0.34) {
              k.targetAngle = Math.atan2(0.5 - k.y, 0.5 - k.x) + (Math.random() - 0.5) * 0.4;
            }
          } else if (this.orbMode === 'maiden') {
            if (k.y < 0.78 || k.y > 0.90 || Math.hypot(k.x - 0.5, k.y - 0.5) > 0.42) {
              k.targetAngle = Math.atan2(0.84 - k.y, 0.52 - k.x);
            }
          } else {
            // Keep koi strictly inside open shallow water (clear of steps on left & stone terrace on upper-right!)
            const inLeftSteps = k.x < 0.36 && k.y < 0.62;
            const inRightTerrace = k.x > 0.72 && k.y < 0.34;
            if (k.x < 0.30 || k.x > 0.88 || k.y < 0.24 || k.y > 0.88 || inLeftSteps || inRightTerrace) {
              k.targetAngle = Math.atan2(0.64 - k.y, 0.58 - k.x);
            }
          }
          k.speed = k.baseSpeed * (0.74 + 0.44 * kickBurst) * activeBoost;
        }

        const prevAngle = k.angle;
        k.angle = lerpAngle(k.angle, k.targetAngle, Math.min(1, dt * (targetPellet ? 3.4 : 1.55)));
        const rawTurn = ((k.angle - prevAngle + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        k.turnVel += (rawTurn - k.turnVel) * Math.min(1, dt * 8.0);
        k.x += Math.cos(k.angle) * k.speed * dt;
        k.y += Math.sin(k.angle) * k.speed * dt;
      }

      this.pellets = this.pellets.filter(p => !p.eaten && this.time - p.createdAt < 18);
    }

    _isKoiVisible(k, idx = 0) {
      if (this.orbMode === 'maiden' && idx >= 2) return false;
      if (k.alwaysVisible) return true;
      if (k.id === 'gold') return Boolean(this.unlocks.goldenKoi);
      if (k.id === 'platinum') return Boolean(this.unlocks.platinumKoi);
      return false;
    }

    // Silk-smooth 36-slice tangent-rotated Nishikigoi (zero sawtooth stair-steps!)
    _drawPainterlyKoi(g, k, W, H, m) {
      const img = this.sprites.koi[k.id];
      const shImg = this.sprites.koiShadows[k.id];
      if (!img) return;

      const px = k.x * W;
      const py = k.y * H;
      const orbScale = this.orbMode === 'maiden' ? 0.64 : this.orbMode === 'ring' ? 0.84 : 0.96;
      const drawW = 44 * k.scale * orbScale;
      const drawH = 22 * k.scale * orbScale;
      const kick = 0.52 + 0.48 * Math.cos(k.kickPhase);
      const turnBend = Math.max(-0.42, Math.min(0.42, k.turnVel * 11));

      // Precompute smooth spine curve ONCE for both shadow and body
      const sp = this.spineBuf;
      for (let i = 0; i <= KOI_SLICES; i++) {
        const t = i / KOI_SLICES;
        const tailFlex = Math.pow(1 - t, 1.75);
        sp[i] = Math.sin(k.swimPhase + (1 - t) * 4.0) * tailFlex * 3.1 * kick + turnBend * tailFlex * 4.4;
      }

      const sw = img.width / KOI_SLICES;
      const dw = drawW / KOI_SLICES;
      const sc = this.koiScratch;
      const sg = this.koiScratchCtx;
      const scW = 160;
      const scH = 104;
      const needW = Math.round(scW * this.dpr);
      const needH = Math.round(scH * this.dpr);
      if (sc.width !== needW || sc.height !== needH) {
        sc.width = needW;
        sc.height = needH;
      }
      const cx = scW * 0.5;
      const cy = scH * 0.5;
      const startX = cx - drawW * 0.5;

      const drawCurved = src => {
        sg.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        sg.clearRect(0, 0, scW, scH);
        sg.imageSmoothingEnabled = true;
        sg.imageSmoothingQuality = 'high';
        for (let i = 0; i < KOI_SLICES; i++) {
          const yMid = (sp[i] + sp[i + 1]) * 0.5;
          const slope = Math.atan2(sp[i + 1] - sp[i], dw);
          sg.save();
          sg.translate(startX + (i + 0.5) * dw, cy + yMid);
          sg.rotate(slope);
          sg.drawImage(src, i * sw, 0, sw + 0.8, src.height, -dw * 0.65, -drawH * 0.5, dw * 1.30, drawH);
          sg.restore();
        }
      };

      // 1. Soft submerged pebble shadow
      if (shImg) {
        drawCurved(shImg);
        g.save();
        g.translate(px + 2.8 * orbScale, py + 7.2 * orbScale);
        g.rotate(k.angle);
        g.globalAlpha = m.isDark ? 0.34 : 0.20;
        g.drawImage(sc, -cx, -cy, scW, scH);
        g.restore();
      }

      // 2. Crisp painterly body
      drawCurved(img);
      g.save();
      g.translate(px, py);
      g.rotate(k.angle);
      g.globalAlpha = m.isDark ? 0.90 : 0.95;
      g.drawImage(sc, -cx, -cy, scW, scH);
      g.restore();
    }

    // Renders animated feet, smooth 16-strip hair breeze, and eyelid blink directly onto the unified scene!
    _drawMaidenOverlays(g, sr, m) {
      const sp = this.sprites[m.spriteMode];
      const sm = this.spriteMeta?.[m.spriteMode];
      if (!sp || !sm) return;

      // 1. Continuously swaying far & near feet
      const drawFoot = (img, metaF, ang) => {
        if (!img || !metaF) return;
        const fx = sr.x + metaF.relX * sr.w;
        const fy = sr.y + metaF.relY * sr.h;
        const fw = metaF.relW * sr.w;
        const fh = metaF.relH * sr.h;
        const pivX = fx + metaF.pivotRelX * fw;
        const pivY = fy + metaF.pivotRelY * fh;
        g.save();
        g.translate(pivX, pivY);
        g.rotate(ang);
        g.drawImage(img, -metaF.pivotRelX * fw, -metaF.pivotRelY * fh, fw, fh);
        g.restore();
      };
      drawFoot(sp.footFar, sm['foot-far'], Math.sin(this.footPhase + Math.PI) * 0.068);
      drawFoot(sp.footNear, sm['foot-near'], Math.sin(this.footPhase) * 0.078);

      // 2. Silky 16-strip cubic-anchored coastal breeze hair (zero smear exposure, zero horizontal cuts)
      if (sp.hair && sm.hair) {
        const hx = sr.x + sm.hair.relX * sr.w;
        const hy = sr.y + sm.hair.relY * sr.h;
        const hw = sm.hair.relW * sr.w;
        const hh = sm.hair.relH * sr.h;
        const strips = 16;
        const sh = sp.hair.height / strips;
        const dh = hh / strips;
        const amp = this.agentState === 'running' ? 1.25 : 1.0;
        for (let i = 0; i < strips; i++) {
          const u = i / (strips - 1);
          const env = u * u * u;
          const dx = Math.sin(this.hairPhase - u * 2.4) * 1.35 * env * amp;
          const dy = Math.cos(this.hairPhase * 0.78 - u * 1.9) * 0.55 * env;
          g.drawImage(sp.hair, 0, i * sh, sp.hair.width, sh + 0.8, hx + dx, hy + i * dh + dy, hw, dh + 0.8);
        }
      }

      // 3. Smooth top-down eyelid blink
      if (this.blinkLevel > 0.02 && sp.blink && sm.blink) {
        const bx = sr.x + sm.blink.relX * sr.w;
        const by = sr.y + sm.blink.relY * sr.h;
        const bw = sm.blink.relW * sr.w;
        const bh = sm.blink.relH * sr.h;
        g.save();
        g.beginPath();
        g.rect(bx, by, bw, bh * Math.min(1, this.blinkLevel * 1.05));
        g.clip();
        g.drawImage(sp.blink, bx, by, bw, bh);
        g.restore();
      }

      // 4. Subtle cached serenity glow when petted
      if (this.time < this.patUntil) {
        const alpha = Math.min(1, (this.patUntil - this.time) * 0.75) * 0.55;
        const cx = sr.x + sr.w * 0.165;
        const cy = sr.y + sr.h * 0.17;
        const rad = sr.h * 0.18;
        g.save();
        g.globalAlpha = alpha;
        g.drawImage(m.isDark ? this.stamps.patDark : this.stamps.patLight, cx - rad, cy - rad, rad * 2, rad * 2);
        g.restore();
      }
    }

    renderFrame() {
      const g = this.ctx;
      const W = this.width;
      const H = this.height;
      const m = MOODS[this.moodKey];
      const sp = this.sprites[m.spriteMode];
      const sr = this._sceneRect();

      g.save();
      g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = 'high';

      // 1. Unified 2x Retina 5K-master shrine pool scene (zero sticker collisions, zero fake clip-art!)
      if (sp?.scene) {
        if (m.isDark && sp.sceneUnlit && this.lanternBlend < 0.995) {
          g.drawImage(sp.sceneUnlit, sr.x, sr.y, sr.w, sr.h);
          if (this.lanternBlend > 0.005) {
            g.save();
            g.globalAlpha = this.lanternBlend;
            g.drawImage(sp.scene, sr.x, sr.y, sr.w, sr.h);
            g.restore();
          }
        } else {
          g.drawImage(sp.scene, sr.x, sr.y, sr.w, sr.h);
        }
      } else {
        g.fillStyle = m.fallbackBg;
        g.fillRect(0, 0, W, H);
      }

      // 2. Subtle animated water shimmer wave over the open shallow pool
      g.save();
      g.strokeStyle = m.caustic;
      const shimmerBoost = (!m.isDark && this.lanternLit) ? 1.25 : 1.0;
      const xStart = this.orbMode === 'ring' ? 0 : W * 0.28;
      for (let i = 0; i < 3; i++) {
        g.lineWidth = 1.0;
        g.globalAlpha = (0.36 - i * 0.07) * shimmerBoost;
        const yBase = H * (0.36 + i * 0.20);
        g.beginPath();
        for (let x = xStart; x <= W; x += 22) {
          const wy = yBase
            + Math.sin(x * 0.028 + this.time * 0.85 + i * 1.9) * 5.5
            + Math.cos(x * 0.017 - this.time * 0.55 + i * 2.2) * 3.5;
          if (x === xStart) g.moveTo(x, wy);
          else g.lineTo(x, wy);
        }
        g.stroke();
      }
      g.restore();

      // 3. Silk-smooth 36-slice tangent-rotated Nishikigoi + pebble shadows
      for (let ki = 0; ki < this.koi.length; ki++) {
        const k = this.koi[ki];
        if (this._isKoiVisible(k, ki)) this._drawPainterlyKoi(g, k, W, H, m);
      }

      // 4. Floating koi food pellets
      for (const pel of this.pellets) {
        g.fillStyle = '#e7b874';
        g.beginPath();
        g.arc(pel.x * W, pel.y * H, 2.3, 0, Math.PI * 2);
        g.fill();
      }

      // 5. Delicate expanding dual-ring water ripples
      for (const rp of this.ripples) {
        const progress = rp.r / rp.maxR;
        const fade = (1 - progress) * (1 - progress) * rp.alpha;
        g.save();
        g.strokeStyle = rp.color || m.ripple;
        g.globalAlpha = fade;
        g.lineWidth = 1.2 * (1 - progress * 0.45);
        g.beginPath();
        g.ellipse(rp.x * W, rp.y * H, rp.r * W, rp.r * H * 0.62, 0, 0, Math.PI * 2);
        g.stroke();
        if (progress > 0.18) {
          g.globalAlpha = fade * 0.45;
          g.lineWidth = 0.8;
          g.beginPath();
          g.ellipse(rp.x * W, rp.y * H, rp.r * W * 0.72, rp.r * H * 0.62 * 0.72, 0, 0, Math.PI * 2);
          g.stroke();
        }
        g.restore();
      }

      // 6. Animated Maiden feet, silky hair breeze & blink
      if (this.orbMode !== 'ring') {
        this._drawMaidenOverlays(g, sr, m);
      }

      // 7. Authentic live lighting (cached stamp — zero per-frame gradient allocation!)
      if (!this.orbMode) {
        const stateBoost = this.agentState === 'thinking' ? 1.22 : this.agentState === 'coding' ? 1.12 : 1.0;
        if (m.isDark && this.lanternBlend > 0.02) {
          const lan = this.spriteMeta?.dark?.lantern;
          if (lan) {
            const flicker = 1 + 0.07 * Math.sin(this.time * 3.1) + 0.04 * Math.sin(this.time * 7.3 + 1.2);
            const lx = sr.x + lan.x * sr.w;
            const ly = sr.y + lan.y * sr.h;
            const rad = 34 * flicker * stateBoost;
            g.save();
            g.globalCompositeOperation = 'screen';
            g.globalAlpha = 0.72 * this.lanternBlend;
            g.drawImage(this.stamps.lantern, lx - rad, ly - rad, rad * 2, rad * 2);
            // Soft water reflection shimmer directly beneath the intact lantern
            const rRad = 26 * flicker;
            g.globalAlpha = 0.34 * this.lanternBlend;
            g.drawImage(this.stamps.lantern, lx - rRad * 0.85, sr.y + lan.reflY * sr.h - rRad * 0.55, rRad * 1.7, rRad * 1.1);
            g.restore();
          }
        } else if (!m.isDark && this.lanternLit) {
          const sway = Math.sin(this.time * 0.65) * 6;
          g.save();
          g.globalCompositeOperation = 'screen';
          for (let b = 0; b < 2; b++) {
            const bx = W * (0.64 + b * 0.20) + sway * (b === 0 ? 1 : -0.7);
            const sg = g.createLinearGradient(bx + 20, 0, bx - 40, H * 0.72);
            sg.addColorStop(0, `rgba(255, 245, 208, ${(0.20 * stateBoost).toFixed(3)})`);
            sg.addColorStop(0.55, `rgba(255, 240, 198, ${(0.07 * stateBoost).toFixed(3)})`);
            sg.addColorStop(1, 'rgba(255, 240, 198, 0)');
            g.fillStyle = sg;
            g.beginPath();
            g.moveTo(bx + 6, 0);
            g.lineTo(bx + 46, 0);
            g.lineTo(bx - 16, H * 0.74);
            g.lineTo(bx - 56, H * 0.74);
            g.closePath();
            g.fill();
          }
          g.restore();
        }
      }

      // 8. Drifting sakura petals (Light) or gentle snow (Dark)
      for (const pt of this.particles) {
        g.save();
        g.translate(pt.x * W, pt.y * H);
        g.rotate(pt.rot);
        if (m.particleKind === 'petal') {
          g.fillStyle = 'rgba(255, 226, 234, 0.82)';
          g.beginPath();
          g.ellipse(0, 0, pt.size, pt.size * 0.46, 0, 0, Math.PI * 2);
          g.fill();
        } else {
          g.fillStyle = 'rgba(225, 240, 255, 0.56)';
          g.beginPath();
          g.arc(0, 0, pt.size * 0.36, 0, Math.PI * 2);
          g.fill();
        }
        g.restore();
      }

      // 9. Delicate pat petals / golden motes
      for (const spk of this.sparkles) {
        g.save();
        g.translate(spk.x * W, spk.y * H);
        g.rotate(spk.rot);
        g.globalAlpha = Math.max(0, spk.life * 0.82);
        if (spk.kind === 'petal') {
          g.fillStyle = '#f8c8d2';
          g.beginPath();
          g.ellipse(0, 0, spk.size * 1.15, spk.size * 0.52, 0, 0, Math.PI * 2);
          g.fill();
        } else {
          const r = spk.size * 2.2;
          g.drawImage(this.stamps.firefly, -r, -r, r * 2, r * 2);
        }
        g.restore();
      }

      // 10. Crisp delicate pinpoint fireflies strictly over the open water (never fuzzy blobs on kimono!)
      if (m.isDark && this.unlocks.fireflies) {
        const count = this.orbMode ? 2 : this.fireflies.length;
        for (let i = 0; i < count; i++) {
          const ff = this.fireflies[i];
          const glow = 0.20 + 0.80 * (0.5 + 0.5 * Math.sin(this.time * ff.speed * 2.2 + ff.phase));
          const fx = (ff.x + Math.sin(this.time * 0.38 + ff.phase) * 0.03) * W;
          const fy = (ff.y + Math.cos(this.time * 0.46 + ff.phase) * 0.03) * H;
          const r = 4.2;
          g.save();
          g.globalAlpha = 0.72 * glow;
          g.drawImage(this.stamps.firefly, fx - r, fy - r, r * 2, r * 2);
          g.fillStyle = '#fff9d6';
          g.beginPath();
          g.arc(fx, fy, 1.0, 0, Math.PI * 2);
          g.fill();
          g.restore();
        }
      }

      g.restore();
    }
  }

  window.StillwaterPond = StillwaterPond;
})();

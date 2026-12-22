/* Stillwater Sanctuary v0.4.0 — Zero-Slop Painterly Shrine Maiden + Smooth Koi Pond Engine */
(() => {
  'use strict';

  const MOODS = {
    morning: {
      spriteMode: 'light',
      top: '#a9d7d1',
      mid: '#76bab9',
      deep: '#4c8e9a',
      pebbleHi: '#e2dcca',
      pebbleMid: '#b5beb7',
      pebbleLo: '#6c8789',
      caustic: 'rgba(255, 250, 218, 0.30)',
      ripple: 'rgba(255, 253, 244, 0.64)',
      torii: 'rgba(186, 76, 52, 0.30)',
      lanternCore: '#ffe4a8',
      lanternGlow: 'rgba(255, 216, 128, 0.34)',
      particleKind: 'petal',
      veil: null,
      isDark: false,
    },
    moonlit: {
      spriteMode: 'dark',
      top: '#172d46',
      mid: '#102136',
      deep: '#0a1524',
      pebbleHi: '#425b74',
      pebbleMid: '#263a4f',
      pebbleLo: '#132030',
      caustic: 'rgba(148, 206, 248, 0.19)',
      ripple: 'rgba(198, 228, 252, 0.46)',
      torii: 'rgba(176, 68, 48, 0.26)',
      lanternCore: '#ffcf78',
      lanternGlow: 'rgba(255, 184, 84, 0.46)',
      particleKind: 'snow',
      veil: null,
      isDark: true,
    },
    rain: {
      spriteMode: 'dark',
      top: '#203b48',
      mid: '#152d39',
      deep: '#0e1f29',
      pebbleHi: '#4b6874',
      pebbleMid: '#2d4652',
      pebbleLo: '#172831',
      caustic: 'rgba(176, 226, 236, 0.12)',
      ripple: 'rgba(220, 244, 250, 0.50)',
      torii: 'rgba(165, 68, 52, 0.22)',
      lanternCore: '#ffd68c',
      lanternGlow: 'rgba(255, 200, 112, 0.42)',
      particleKind: 'rain',
      veil: 'rgba(20, 46, 58, 0.18)',
      isDark: true,
    },
    autumn: {
      spriteMode: 'dark',
      top: '#2e3144',
      mid: '#212538',
      deep: '#151827',
      pebbleHi: '#625655',
      pebbleMid: '#403942',
      pebbleLo: '#24212d',
      caustic: 'rgba(255, 206, 148, 0.21)',
      ripple: 'rgba(255, 230, 192, 0.48)',
      torii: 'rgba(198, 72, 46, 0.32)',
      lanternCore: '#ffc46a',
      lanternGlow: 'rgba(255, 166, 72, 0.50)',
      particleKind: 'maple',
      veil: 'rgba(72, 34, 22, 0.13)',
      isDark: true,
    },
  };

  // Exact firebox center inside terrace-dark.webp (350x240): cx=69.2, cy=56.3
  const DARK_LANTERN_REL = { x: 0.1978, y: 0.2347 };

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
    g.fillStyle = '#091822';
    g.fillRect(0, 0, c.width, c.height);
    return c;
  }

  class StillwaterPond {
    constructor(canvas, callbacks = {}) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d', { alpha: false });
      this.onFeed = callbacks.onFeed || (() => {});
      this.onPat = callbacks.onPat || (() => {});
      // orbMode: null (Side Pane), 'ring' (Desktop Koi Ring), 'maiden' (Desktop Medallion)
      this.orbMode = callbacks.orbMode || null;

      this.width = 368;
      this.height = 258;
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);

      this.moodKey = 'morning';
      this.agentState = 'idle';
      this.lanternLit = true;
      this.showMaiden = true;
      this.batteryGuard = true;
      this.unlocks = { goldenKoi: false, platinumKoi: false, lotusBlossoms: 1, fireflies: false };

      this.time = 0;
      this.lastTs = 0;
      this.rafId = null;
      this.sleeping = false;
      this.lastPointerMove = 0;
      this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      // Continuous phase integrators (ZERO phase jump or teleport on any action!)
      this.footPhase = 0;
      this.curFootSpeed = 1.45;
      this.hairPhase = 0;
      this.curHairSpeed = 1.80;
      this.lastToeCycleN = -1;
      this.lastToeCycleF = -1;

      // Smooth eyelid state machine (ZERO double-blink or mid-pat snap-open!)
      this.nextBlinkAt = 3.0;
      this.blinkStartAt = -10;
      this.blinkLevel = 0;
      this.patUntil = -10;
      this.hoveringMaiden = false;

      // Assets & reusable offscreen buffer for stripe-free koi shadow/body compositing
      this.spriteMeta = null;
      this.sprites = { light: {}, dark: {}, koi: {}, koiShadows: {} };
      this.assetsReady = false;
      this.koiScratch = document.createElement('canvas');
      this.koiScratch.width = 140;
      this.koiScratch.height = 96;
      this.koiScratchCtx = this.koiScratch.getContext('2d');

      // Simulation entities
      this.ripples = [];
      this.pellets = [];
      this.particles = [];
      this.rainStreaks = [];
      this.sparkles = [];
      this.fireflies = [];
      this.pebbles = [];
      this.lotusPads = [];
      this.koi = [];
      this.bgCache = null;
      this.bgCacheKey = '';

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
      this.bgCacheKey = '';
      this._repositionKoiForMode();
      this.renderFrame();
    }

    async _loadAssets() {
      const fetcher = window.sidecar?.fetch?.bind(window.sidecar) || window.fetch.bind(window);
      try {
        const res = await fetcher('/assets/pond/sprite-meta.json');
        if (res.ok) this.spriteMeta = await res.json();
      } catch {}

      const loadSet = async (mode) => {
        const tasks = [
          loadImg(`/assets/pond/maiden-${mode}-base.webp`),
          loadImg(`/assets/pond/maiden-${mode}-blink.webp`),
          loadImg(`/assets/pond/maiden-${mode}-hair.webp`),
          loadImg(`/assets/pond/maiden-${mode}-foot-near.webp`),
          loadImg(`/assets/pond/maiden-${mode}-foot-far.webp`),
          loadImg(`/assets/pond/terrace-${mode}.webp`),
          mode === 'dark' ? loadImg('/assets/pond/terrace-dark-unlit.webp') : Promise.resolve(null),
        ];
        const [base, blink, hair, footNear, footFar, terrace, terraceUnlit] = await Promise.all(tasks);
        this.sprites[mode] = { base, blink, hair, footNear, footFar, terrace, terraceUnlit };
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
      this.bgCacheKey = '';
      this.renderFrame();
    }

    _maidenRect() {
      if (this.orbMode === 'maiden') {
        // Dedicated centered portrait medallion framing bleeding cleanly past top circular rim
        const h = this.height * 0.89;
        const w = h * (390 / 310);
        return { x: (this.width - w) * 0.56, y: -this.height * 0.01, w, h };
      }
      // Side Pane: seated cleanly in upper-left shoreline corner (exact 390:310 aspect ratio)
      const h = this.height * 0.81;
      const w = h * (390 / 310);
      return { x: -w * 0.04, y: 0, w, h };
    }

    _terraceRect() {
      // Compact upper-right terrace so it NEVER overlaps maiden's shoreline boulders
      const h = this.height * 0.49;
      const w = h * (350 / 240);
      return { x: this.width - w * 0.74, y: 0, w, h };
    }

    _isPointOnMaiden(nx, ny) {
      if (!this.showMaiden || this.orbMode === 'ring') return false;
      const r = this._maidenRect();
      const px = nx * this.width;
      const py = ny * this.height;
      const rx = (px - r.x) / r.w;
      const ry = (py - r.y) / r.h;
      const dx = (rx - 0.50) / 0.27;
      const dy = (ry - 0.44) / 0.35;
      return dx * dx + dy * dy <= 1.0;
    }

    _initWorld() {
      let seed = 4219;
      const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };
      this.pebbles = [];
      for (let i = 0; i < 46; i++) {
        this.pebbles.push({
          x: rand(),
          y: rand(),
          rx: 0.018 + rand() * 0.032,
          ry: 0.014 + rand() * 0.022,
          rot: rand() * Math.PI,
          tone: rand(),
          alpha: 0.22 + rand() * 0.28,
        });
      }

      // Subtle botanical lotus pads tucked neatly in bottom-right water corner (never over koi/feet!)
      this.lotusPads = [
        { x: 0.90, y: 0.58, r: 12.5, notch: 0.8, phase: 0.2 },
        { x: 0.95, y: 0.69, r: 10.5, notch: 2.3, phase: 1.7 },
        { x: 0.84, y: 0.66, r: 9.0, notch: 4.1, phase: 3.1 },
      ];

      this.particles = [];
      for (let i = 0; i < 12; i++) {
        this.particles.push({
          x: rand(),
          y: rand(),
          vx: 0.014 + rand() * 0.022,
          vy: 0.032 + rand() * 0.042,
          size: 2.3 + rand() * 2.1,
          rot: rand() * Math.PI * 2,
          vrot: (rand() - 0.5) * 1.4,
          phase: rand() * Math.PI * 2,
        });
      }

      this.rainStreaks = [];
      for (let i = 0; i < 24; i++) {
        this.rainStreaks.push({
          x: rand(),
          y: rand(),
          len: 0.055 + rand() * 0.065,
          speed: 0.85 + rand() * 0.55,
          alpha: 0.16 + rand() * 0.24,
        });
      }

      this.fireflies = [];
      for (let i = 0; i < 6; i++) {
        this.fireflies.push({
          x: 0.44 + rand() * 0.48,
          y: 0.18 + rand() * 0.64,
          phase: rand() * Math.PI * 2,
          speed: 0.55 + rand() * 0.55,
        });
      }

      this.koi = [
        this._makeKoi('kohaku', 0.62, 0.64, 0.25, 0.96, true),
        this._makeKoi('sanke', 0.72, 0.46, -2.1, 0.82, true),
        this._makeKoi('gold', 0.76, 0.79, 2.7, 0.90, false),
        this._makeKoi('platinum', 0.56, 0.84, -0.5, 0.84, false),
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
        // Keep koi gracefully in the lower water crescent beneath her reflection
        const pts = [
          [0.54, 0.84, 0.15],
          [0.40, 0.88, -0.25],
          [0.64, 0.82, 2.9],
          [0.48, 0.90, 0.1],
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
        speed: 0.044,
        baseSpeed: 0.040 + Math.random() * 0.011,
        scale,
        alwaysVisible,
        swimPhase: Math.random() * Math.PI * 2,
        kickPhase: Math.random() * Math.PI * 2,
        wanderTimer: 1.5 + Math.random() * 2.5,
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
        const p = toNorm(e);
        this.hoveringMaiden = this._isPointOnMaiden(p.x, p.y);
        if (!this.orbMode) {
          this.canvas.style.cursor = this.hoveringMaiden ? 'grab' : 'pointer';
        }
        const now = performance.now();
        if (now - this.lastPointerMove < 95) return;
        this.lastPointerMove = now;
        if (!this.hoveringMaiden) {
          this.spawnRipple(p.x, p.y, 0.13, 0.34);
        }
        this.wake();
      });

      this.canvas.addEventListener('pointerdown', e => {
        const p = toNorm(e);
        if (this._isPointOnMaiden(p.x, p.y)) {
          this.triggerPat(p.x, p.y);
        } else {
          this.dropFood(p.x, p.y);
        }
      });

      window.addEventListener('resize', () => this.resize());
      document.addEventListener('visibilitychange', () => this._syncSleep());
      window.addEventListener('blur', () => this._syncSleep());
      window.addEventListener('focus', () => this._syncSleep());
    }

    resize() {
      const rect = this.canvas.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;
      this.width = Math.round(rect.width);
      this.height = Math.round(rect.height);
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.canvas.width = Math.round(this.width * this.dpr);
      this.canvas.height = Math.round(this.height * this.dpr);
      this.bgCacheKey = '';
      this.renderFrame();
    }

    setMood(moodKey) {
      if (!MOODS[moodKey] || this.moodKey === moodKey) return;
      this.moodKey = moodKey;
      this.bgCacheKey = '';
      this.renderFrame();
    }

    setAgentState(state) {
      if (this.agentState === state) return;
      this.agentState = state;
      if (state === 'thinking') {
        this.spawnRipple(0.60, 0.58, 0.30, 0.50);
      } else if (state === 'done') {
        this.spawnRipple(0.58, 0.58, 0.36, 0.68);
        this.spawnRipple(0.58, 0.58, 0.22, 0.48);
        for (let i = 0; i < 6; i++) {
          this.particles.push({
            x: 0.28 + Math.random() * 0.62,
            y: -0.04 - Math.random() * 0.10,
            vx: (Math.random() - 0.3) * 0.036,
            vy: 0.050 + Math.random() * 0.038,
            size: 2.5 + Math.random() * 2.0,
            rot: Math.random() * Math.PI * 2,
            vrot: (Math.random() - 0.5) * 2.2,
            phase: Math.random() * Math.PI * 2,
            ephemeral: true,
          });
        }
      } else if (state === 'error') {
        this.spawnRipple(0.58, 0.58, 0.32, 0.68, 'rgba(218, 92, 74, 0.65)');
      }
      this.wake();
    }

    setConfig({ lanternLit, showMaiden, batteryGuard, unlocks }) {
      if (typeof lanternLit === 'boolean') this.lanternLit = lanternLit;
      if (typeof showMaiden === 'boolean') this.showMaiden = showMaiden;
      if (typeof batteryGuard === 'boolean') {
        this.batteryGuard = batteryGuard;
        this._syncSleep();
      }
      if (unlocks) this.unlocks = { ...this.unlocks, ...unlocks };
      this.renderFrame();
    }

    spawnRipple(x, y, maxR = 0.20, alpha = 0.5, customColor = null) {
      if (this.ripples.length > 28) this.ripples.shift();
      this.ripples.push({ x, y, r: 0.008, maxR, alpha, color: customColor });
    }

    triggerPat() {
      // Smoothly extend pat window without snapping eyes open if already patting!
      this.patUntil = this.time + 2.4;
      const m = MOODS[this.moodKey];
      const mr = this._maidenRect();
      // Spawn delicate tiny fluttering petals / golden motes rising softly above her (never dots stuck on her hair!)
      const headX = (mr.x + mr.w * 0.55) / this.width;
      const headY = (mr.y + mr.h * 0.14) / this.height;
      for (let i = 0; i < 5; i++) {
        this.sparkles.push({
          x: headX + (Math.random() - 0.35) * 0.14,
          y: headY + (Math.random() - 0.5) * 0.06,
          vx: 0.010 + (Math.random() - 0.4) * 0.024,
          vy: -0.042 - Math.random() * 0.028,
          life: 1.0,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 3.0,
          size: 2.2 + Math.random() * 1.4,
          kind: m.isDark ? 'mote' : 'petal',
        });
      }
      // Gentle happy ripple right at her toe-tip
      const sm = this.spriteMeta?.[m.spriteMode];
      const tx = sm ? (mr.x + sm['foot-near'].toeRelX * mr.w) / this.width : (mr.x + mr.w * 0.78) / this.width;
      const ty = sm ? (mr.y + sm['foot-near'].toeRelY * mr.h) / this.height : (mr.y + mr.h * 0.86) / this.height;
      this.spawnRipple(tx, ty, 0.18, 0.58);
      this.onPat();
      this.wake();
    }

    dropFood(x = 0.62 + (Math.random() - 0.5) * 0.20, y = 0.62 + (Math.random() - 0.5) * 0.20) {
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
        cx = Math.max(this.showMaiden ? 0.44 : 0.14, Math.min(0.88, cx));
        cy = Math.max(0.32, Math.min(0.88, cy));
      }
      this.pellets.push({ x: cx, y: cy, createdAt: this.time, eaten: false });
      if (this.pellets.length > 8) this.pellets.shift();
      this.spawnRipple(cx, cy, 0.20, 0.62);
      this.spawnRipple(cx, cy, 0.11, 0.42);
      this.onFeed();
      this.wake();
    }

    _syncSleep() {
      const shouldSleep =
        this.reducedMotion ||
        document.hidden ||
        (this.batteryGuard && !document.hasFocus());
      if (shouldSleep && !this.sleeping) {
        this.sleeping = true;
        if (this.rafId) {
          cancelAnimationFrame(this.rafId);
          this.rafId = null;
        }
        this.renderFrame();
      } else if (!shouldSleep && this.sleeping) {
        this.sleeping = false;
        this.lastTs = performance.now();
        this.start();
      }
    }

    wake() {
      if (this.reducedMotion) {
        this.renderFrame();
        return;
      }
      if (this.sleeping && !document.hidden) {
        this.sleeping = false;
        this.lastTs = performance.now();
        this.start();
      }
    }

    start() {
      if (this.rafId || this.reducedMotion) {
        this.renderFrame();
        return;
      }
      const loop = ts => {
        if (this.sleeping) {
          this.rafId = null;
          return;
        }
        if (!this.lastTs) this.lastTs = ts;
        const dt = Math.min(0.05, (ts - this.lastTs) / 1000);
        this.lastTs = ts;
        this._step(dt);
        this.renderFrame();
        this.rafId = requestAnimationFrame(loop);
      };
      this.rafId = requestAnimationFrame(loop);
    }

    _ensureBgCache() {
      const key = `${this.moodKey}:${this.orbMode || 'pane'}:${this.width}x${this.height}`;
      if (this.bgCacheKey === key && this.bgCache) return;
      const off = document.createElement('canvas');
      off.width = this.canvas.width;
      off.height = this.canvas.height;
      const g = off.getContext('2d');
      g.scale(this.dpr, this.dpr);

      const m = MOODS[this.moodKey];
      const W = this.width;
      const H = this.height;

      const grad = g.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, m.top);
      grad.addColorStop(0.55, m.mid);
      grad.addColorStop(1, m.deep);
      g.fillStyle = grad;
      g.fillRect(0, 0, W, H);

      // 3D shaded wet submerged river pebbles (soft radial shading, never flat polka dots!)
      for (const p of this.pebbles) {
        const rx = p.rx * W;
        const ry = p.ry * H;
        g.save();
        g.translate(p.x * W, p.y * H);
        g.rotate(p.rot);
        const pg = g.createRadialGradient(-rx * 0.28, -ry * 0.28, rx * 0.08, 0, 0, Math.max(rx, ry));
        pg.addColorStop(0, p.tone > 0.55 ? m.pebbleHi : m.pebbleMid);
        pg.addColorStop(0.62, m.pebbleMid);
        pg.addColorStop(1, m.pebbleLo);
        g.fillStyle = pg;
        g.globalAlpha = p.alpha;
        g.beginPath();
        g.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }

      // Soft crescent moon reflection in Moonlit mode (shifted cleanly for Side Pane & Ring Orb)
      if (this.moodKey === 'moonlit' && this.orbMode !== 'maiden') {
        g.save();
        const mx = this.orbMode === 'ring' ? W * 0.52 : W * 0.57;
        const my = this.orbMode === 'ring' ? H * 0.26 : H * 0.17;
        const mg = g.createRadialGradient(mx, my, 2, mx, my, 36);
        mg.addColorStop(0, 'rgba(235, 246, 255, 0.58)');
        mg.addColorStop(0.38, 'rgba(155, 206, 248, 0.18)');
        mg.addColorStop(1, 'rgba(155, 206, 248, 0)');
        g.fillStyle = mg;
        g.beginPath();
        g.arc(mx, my, 36, 0, Math.PI * 2);
        g.fill();

        g.fillStyle = 'rgba(242, 249, 255, 0.88)';
        g.beginPath();
        g.arc(mx, my, 8.2, -Math.PI * 0.58, Math.PI * 0.58, false);
        g.quadraticCurveTo(mx + 3.8, my, mx + Math.cos(-Math.PI * 0.58) * 8.2, my + Math.sin(-Math.PI * 0.58) * 8.2);
        g.closePath();
        g.fill();
        g.restore();
      }

      this.bgCache = off;
      this.bgCacheKey = key;
    }

    _step(dt) {
      this.time += dt;
      const m = MOODS[this.moodKey];
      const activeBoost =
        this.agentState === 'coding' || this.agentState === 'running' ? 1.38
        : this.agentState === 'reading' ? 1.20
        : this.agentState === 'thinking' ? 0.86
        : 1.0;

      // 1. Smoothly integrate foot & hair phases (ZERO discontinuity on any state/pat/weather change!)
      const targetFootSpeed = this.time < this.patUntil ? 2.15 : 1.45;
      this.curFootSpeed += (targetFootSpeed - this.curFootSpeed) * Math.min(1, dt * 3.5);
      this.footPhase += dt * this.curFootSpeed;

      const targetHairSpeed = (this.moodKey === 'rain' || this.agentState === 'running') ? 2.65 : 1.80;
      this.curHairSpeed += (targetHairSpeed - this.curHairSpeed) * Math.min(1, dt * 3.0);
      this.hairPhase += dt * this.curHairSpeed;

      // 2. Smooth eyelid curtain state machine (ZERO blink stutter on repeated pats or state change!)
      const isPatting = this.time < this.patUntil;
      const isMeditating = this.agentState === 'thinking';
      let targetBlink = 0;
      if (isPatting || isMeditating) {
        targetBlink = 1.0;
        // Keep next natural blink well after pat/meditation finishes so she doesn't immediately double-blink!
        this.nextBlinkAt = Math.max(this.nextBlinkAt, this.time + 2.4);
      } else {
        if (this.time >= this.nextBlinkAt) {
          this.blinkStartAt = this.time;
          this.nextBlinkAt = this.time + 4.2 + Math.random() * 2.8;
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

      // 3. Emit delicate water ripples synced to continuous foot phase peaks!
      if (this.showMaiden && this.orbMode !== 'ring' && this.spriteMeta) {
        const sm = this.spriteMeta[m.spriteMode];
        const mr = this._maidenRect();
        const cycleN = Math.floor((this.footPhase + Math.PI * 0.5) / (Math.PI * 2));
        if (cycleN !== this.lastToeCycleN && Math.sin(this.footPhase) > 0.92) {
          this.lastToeCycleN = cycleN;
          const tx = (mr.x + sm['foot-near'].toeRelX * mr.w) / this.width;
          const ty = (mr.y + sm['foot-near'].toeRelY * mr.h) / this.height;
          this.spawnRipple(tx, ty, 0.17, 0.42);
        }
        const cycleF = Math.floor((this.footPhase + Math.PI * 1.5) / (Math.PI * 2));
        if (cycleF !== this.lastToeCycleF && Math.sin(this.footPhase + Math.PI) > 0.92) {
          this.lastToeCycleF = cycleF;
          const tx = (mr.x + sm['foot-far'].toeRelX * mr.w) / this.width;
          const ty = (mr.y + sm['foot-far'].toeRelY * mr.h) / this.height;
          this.spawnRipple(tx, ty, 0.15, 0.36);
        }
      }

      if (this.agentState === 'thinking' && Math.random() < dt * 0.52) {
        this.spawnRipple(this.orbMode === 'ring' ? 0.50 : 0.60, 0.58, 0.30, 0.38);
      }
      if (m.particleKind === 'rain') {
        if (Math.random() < dt * 4.5) {
          const rx = this.orbMode === 'ring' ? 0.20 + Math.random() * 0.60 : 0.36 + Math.random() * 0.56;
          this.spawnRipple(rx, 0.22 + Math.random() * 0.66, 0.11 + Math.random() * 0.08, 0.42);
        }
        for (const r of this.rainStreaks) {
          r.x -= r.speed * 0.16 * dt;
          r.y += r.speed * dt;
          if (r.y > 1.12 || r.x < -0.1) {
            r.y = -0.08 - Math.random() * 0.18;
            r.x = Math.random() * 1.15;
          }
        }
      }

      for (let i = this.ripples.length - 1; i >= 0; i--) {
        const rp = this.ripples[i];
        rp.r += dt * 0.132;
        if (rp.r >= rp.maxR) this.ripples.splice(i, 1);
      }

      for (let i = this.sparkles.length - 1; i >= 0; i--) {
        const sp = this.sparkles[i];
        sp.x += (sp.vx + Math.sin(this.time * 3.0 + i) * 0.008) * dt;
        sp.y += sp.vy * dt;
        sp.rot += sp.vrot * dt;
        sp.life -= dt * 0.55;
        if (sp.life <= 0) this.sparkles.splice(i, 1);
      }

      for (let i = this.particles.length - 1; i >= 0; i--) {
        const pt = this.particles[i];
        pt.x += (pt.vx + Math.sin(this.time * 1.1 + pt.phase) * 0.012) * dt;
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

      // 4. Advance koi strictly inside valid open water bounds for the active mode!
      for (let ki = 0; ki < this.koi.length; ki++) {
        const k = this.koi[ki];
        if (!this._isKoiVisible(k, ki)) continue;
        k.kickPhase += dt * (1.65 * activeBoost);
        const kickBurst = 0.5 + 0.5 * Math.cos(k.kickPhase);
        k.swimPhase += dt * (4.2 + 2.0 * kickBurst) * activeBoost;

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
          k.speed = k.baseSpeed * 1.80;
          if (bestDist < 0.045) {
            targetPellet.eaten = true;
            this.spawnRipple(targetPellet.x, targetPellet.y, 0.18, 0.60);
          }
        } else {
          k.wanderTimer -= dt;
          if (k.wanderTimer <= 0) {
            k.wanderTimer = 1.9 + Math.random() * 2.5;
            k.targetAngle = k.angle + (Math.random() - 0.5) * 1.30;
          }

          if (this.orbMode === 'ring') {
            // Circular basin containment inside the Zen Koi Ring Orb
            const dx = k.x - 0.5;
            const dy = k.y - 0.5;
            if (Math.hypot(dx, dy) > 0.34) {
              k.targetAngle = Math.atan2(0.5 - k.y, 0.5 - k.x) + (Math.random() - 0.5) * 0.5;
            }
          } else if (this.orbMode === 'maiden') {
            // Lower water arc strictly below the maiden's steps & feet!
            const dx = k.x - 0.5;
            const dy = k.y - 0.5;
            if (k.y < 0.78 || k.y > 0.90 || Math.hypot(dx, dy) > 0.42) {
              k.targetAngle = Math.atan2(0.84 - k.y, 0.52 - k.x);
            }
          } else {
            // Side Pane open shallow water (strictly clear of steps, feet, and upper-right terrace!)
            const minX = this.showMaiden ? 0.54 : 0.14;
            const inRightTerrace = k.x > 0.66 && k.y < 0.48;
            const inLeftSteps = this.showMaiden && k.x < 0.62 && k.y < 0.74;
            if (k.x < minX || k.x > 0.87 || k.y < 0.32 || k.y > 0.88 || inRightTerrace || inLeftSteps) {
              k.targetAngle = Math.atan2(0.70 - k.y, 0.72 - k.x);
            }
          }
          k.speed = k.baseSpeed * (0.72 + 0.50 * kickBurst) * activeBoost;
        }

        const prevAngle = k.angle;
        k.angle = lerpAngle(k.angle, k.targetAngle, Math.min(1, dt * (targetPellet ? 3.8 : 1.75)));
        k.turnVel = ((k.angle - prevAngle + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        k.x += Math.cos(k.angle) * k.speed * dt;
        k.y += Math.sin(k.angle) * k.speed * dt;
      }

      this.pellets = this.pellets.filter(p => !p.eaten && this.time - p.createdAt < 18);
    }

    _isKoiVisible(k, idx = 0) {
      // In compact Maiden Medallion orb, keep at most 2 graceful koi so the lower water never looks crowded!
      if (this.orbMode === 'maiden' && idx >= 2) return false;
      if (k.alwaysVisible) return true;
      if (k.id === 'gold') return Boolean(this.unlocks.goldenKoi);
      if (k.id === 'platinum') return Boolean(this.unlocks.platinumKoi);
      return false;
    }

    // Stripe-free articulated 20-slice Nishikigoi + velvety single-alpha silhouette shadow!
    _drawPainterlyKoi(g, k, W, H, m) {
      const img = this.sprites.koi[k.id];
      const shImg = this.sprites.koiShadows[k.id];
      if (!img) return;

      const px = k.x * W;
      const py = k.y * H;
      const orbScale = this.orbMode === 'maiden' ? 0.66 : this.orbMode === 'ring' ? 0.86 : 1.0;
      const drawW = 45 * k.scale * orbScale;
      const drawH = 22.5 * k.scale * orbScale;
      const kick = 0.50 + 0.50 * Math.cos(k.kickPhase);
      const turnBend = Math.max(-0.55, Math.min(0.55, k.turnVel * 14));

      const slices = 20;
      const sw = img.width / slices;
      const dw = drawW / slices;
      const sc = this.koiScratch;
      const sg = this.koiScratchCtx;
      const scW = 140;
      const scH = 96;
      const needW = Math.round(scW * this.dpr);
      const needH = Math.round(scH * this.dpr);
      if (sc.width !== needW || sc.height !== needH) {
        sc.width = needW;
        sc.height = needH;
      }
      const cx = scW * 0.5;
      const cy = scH * 0.5;

      // 1. Render articulated shadow at FULL alpha=1 at 2x Retina onto scratch canvas -> zero overlap stripes!
      if (shImg) {
        sg.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        sg.clearRect(0, 0, scW, scH);
        for (let i = 0; i < slices; i++) {
          const tailFlex = Math.pow(1 - i / (slices - 1), 1.6);
          const yOff = Math.sin(k.swimPhase + (1 - i / slices) * 4.4) * tailFlex * 4.8 * kick + turnBend * tailFlex * 7.0;
          sg.drawImage(shImg, i * sw, 0, sw + 0.5, shImg.height, cx - drawW * 0.5 + i * dw, cy - drawH * 0.5 + yOff, dw + 0.55, drawH);
        }
        g.save();
        g.translate(px + 3.0 * orbScale, py + 7.5 * orbScale);
        g.rotate(k.angle);
        g.globalAlpha = m.isDark ? 0.30 : 0.20;
        g.drawImage(sc, -cx, -cy, scW, scH);
        g.restore();
      }

      // 2. Render articulated painterly body at FULL Retina 2x onto scratch -> razor-sharp single composite!
      sg.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      sg.clearRect(0, 0, scW, scH);
      for (let i = 0; i < slices; i++) {
        const tailFlex = Math.pow(1 - i / (slices - 1), 1.6);
        const yOff = Math.sin(k.swimPhase + (1 - i / slices) * 4.4) * tailFlex * 4.8 * kick + turnBend * tailFlex * 7.0;
        sg.drawImage(img, i * sw, 0, sw + 0.5, img.height, cx - drawW * 0.5 + i * dw, cy - drawH * 0.5 + yOff, dw + 0.55, drawH);
      }
      g.save();
      g.translate(px, py);
      g.rotate(k.angle);
      g.globalAlpha = m.isDark ? 0.90 : 0.96;
      g.drawImage(sc, -cx, -cy, scW, scH);
      g.restore();
    }

    // Renders the 5K Stillwater Torii Shrine Maiden with rock-steady steps, continuous hair/feet, & silky blink!
    _drawShrineMaiden(g, m) {
      const sp = this.sprites[m.spriteMode];
      const sm = this.spriteMeta?.[m.spriteMode];
      if (!sp?.base || !sm) return;

      const r = this._maidenRect();

      // 1. Continuously swaying far & near feet (ZERO phase teleport, locked to ankles!)
      const drawFoot = (img, metaF, ang) => {
        if (!img || !metaF) return;
        const fx = r.x + metaF.relX * r.w;
        const fy = r.y + metaF.relY * r.h;
        const fw = metaF.relW * r.w;
        const fh = metaF.relH * r.h;
        const pivX = fx + metaF.pivotRelX * fw;
        const pivY = fy + metaF.pivotRelY * fh;
        g.save();
        g.translate(pivX, pivY);
        g.rotate(ang);
        g.drawImage(img, -metaF.pivotRelX * fw, -metaF.pivotRelY * fh, fw, fh);
        g.restore();
      };

      const angFar = Math.sin(this.footPhase + Math.PI) * 0.080;
      const angNear = Math.sin(this.footPhase) * 0.090;
      drawFoot(sp.footFar, sm['foot-far'], angFar);
      drawFoot(sp.footNear, sm['foot-near'], angNear);

      // 2. Rock-steady stone steps + seated Shrine Maiden base (no floating stairs!)
      g.save();
      g.drawImage(sp.base, r.x, r.y, r.w, r.h);

      // 3. Continuous coastal-breeze flowing hair locks (ZERO phase jump on weather/state change!)
      if (sp.hair && sm.hair) {
        const hx = r.x + sm.hair.relX * r.w;
        const hy = r.y + sm.hair.relY * r.h;
        const hw = sm.hair.relW * r.w;
        const hh = sm.hair.relH * r.h;
        const strips = 8;
        const sh = sp.hair.height / strips;
        const dh = hh / strips;
        const amp = (this.moodKey === 'rain' || this.agentState === 'running') ? 1.35 : 1.0;
        for (let i = 0; i < strips; i++) {
          const u = i / (strips - 1);
          const env = u * u;
          const dx = Math.sin(this.hairPhase - u * 2.8) * 3.0 * env * amp;
          const dy = Math.cos(this.hairPhase * 0.78 - u * 2.2) * 1.1 * env;
          g.drawImage(sp.hair, 0, i * sh, sp.hair.width, sh + 0.6, hx + dx, hy + i * dh + dy, hw, dh + 0.6);
        }
      }

      // 4. Smooth top-down eyelid curtain blink (zero double-pupil ghost, zero mid-pat snap!)
      if (this.blinkLevel > 0.02 && sp.blink && sm.blink) {
        const bx = r.x + sm.blink.relX * r.w;
        const by = r.y + sm.blink.relY * r.h;
        const bw = sm.blink.relW * r.w;
        const bh = sm.blink.relH * r.h;
        g.save();
        g.beginPath();
        g.rect(bx, by, bw, bh * Math.min(1, this.blinkLevel * 1.06));
        g.clip();
        g.drawImage(sp.blink, bx, by, bw, bh);
        g.restore();
      }

      // 5. Soft warm serenity aura when petted
      if (this.time < this.patUntil) {
        const alpha = Math.min(1, (this.patUntil - this.time) * 0.75) * 0.20;
        const cx = r.x + r.w * 0.54;
        const cy = r.y + r.h * 0.24;
        const ag = g.createRadialGradient(cx, cy, 4, cx, cy, 44);
        ag.addColorStop(0, m.isDark ? `rgba(255, 224, 150, ${alpha})` : `rgba(255, 232, 236, ${alpha * 1.1})`);
        ag.addColorStop(1, 'rgba(255, 224, 180, 0)');
        g.fillStyle = ag;
        g.beginPath();
        g.arc(cx, cy, 44, 0, Math.PI * 2);
        g.fill();
      }
      g.restore();
    }

    // Painterly translucent botanical lotus pad with vein shading & underwater shadow (zero clipart!)
    _drawBotanicalLotus(g, pad, W, H, m, showBlossom) {
      const cx = pad.x * W + Math.sin(this.time * 0.85 + pad.phase) * 1.1;
      const cy = pad.y * H + Math.cos(this.time * 1.05 + pad.phase) * 1.3;
      g.save();
      g.translate(cx, cy);

      // Soft submerged drop shadow
      g.save();
      g.translate(2.5, 4.5);
      g.fillStyle = m.isDark ? 'rgba(4, 10, 18, 0.36)' : 'rgba(18, 52, 58, 0.20)';
      g.beginPath();
      g.moveTo(0, 0);
      g.arc(0, 0, pad.r * 1.04, pad.notch, pad.notch + Math.PI * 1.84);
      g.closePath();
      g.fill();
      g.restore();

      // Shaded organic leaf body
      const lg = g.createRadialGradient(-pad.r * 0.25, -pad.r * 0.25, 1, 0, 0, pad.r);
      if (m.isDark) {
        lg.addColorStop(0, '#365b53');
        lg.addColorStop(0.65, '#22403c');
        lg.addColorStop(1, '#182f2d');
      } else {
        lg.addColorStop(0, '#88b37b');
        lg.addColorStop(0.65, '#5f9066');
        lg.addColorStop(1, '#447255');
      }
      g.fillStyle = lg;
      g.beginPath();
      g.moveTo(0, 0);
      g.arc(0, 0, pad.r, pad.notch, pad.notch + Math.PI * 1.84);
      g.closePath();
      g.fill();

      // Delicate radial leaf veins
      g.strokeStyle = m.isDark ? 'rgba(130, 185, 170, 0.22)' : 'rgba(220, 240, 200, 0.30)';
      g.lineWidth = 0.7;
      for (let v = 0; v < 6; v++) {
        const a = pad.notch + 0.32 + v * 0.92;
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(Math.cos(a) * pad.r * 0.84, Math.sin(a) * pad.r * 0.84);
        g.stroke();
      }

      // Optional subtle blush-pink layered lotus bud (soft, painterly, never flat white daisy!)
      if (showBlossom) {
        for (let layer = 0; layer < 2; layer++) {
          const count = layer === 0 ? 7 : 5;
          const len = layer === 0 ? 4.4 : 2.9;
          const wid = layer === 0 ? 1.8 : 1.3;
          g.fillStyle = layer === 0
            ? (m.isDark ? 'rgba(228, 182, 198, 0.82)' : 'rgba(246, 206, 214, 0.90)')
            : (m.isDark ? 'rgba(248, 224, 232, 0.90)' : 'rgba(255, 240, 243, 0.94)');
          for (let pet = 0; pet < count; pet++) {
            g.save();
            g.rotate((pet * Math.PI * 2) / count + layer * 0.4 + this.time * 0.03);
            g.beginPath();
            g.ellipse(len * 0.75, 0, len, wid, 0, 0, Math.PI * 2);
            g.fill();
            g.restore();
          }
        }
        g.fillStyle = '#e8ba62';
        g.beginPath();
        g.arc(0, 0, 1.5, 0, Math.PI * 2);
        g.fill();
      }
      g.restore();
    }

    renderFrame() {
      this._ensureBgCache();
      const g = this.ctx;
      const W = this.width;
      const H = this.height;
      const m = MOODS[this.moodKey];

      g.save();
      g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

      // 1. Cached riverbed & moon
      g.drawImage(this.bgCache, 0, 0, W, H);

      // 2. Continuous silky liquid-warped Torii water reflection (zero scanline ridges!)
      if (this.orbMode !== 'maiden') {
        g.save();
        const xOff = this.orbMode === 'ring' ? -W * 0.14 : 0;
        const toriiGrad = g.createLinearGradient(0, 0, 0, H * 0.64);
        toriiGrad.addColorStop(0, m.torii);
        toriiGrad.addColorStop(0.62, m.torii);
        toriiGrad.addColorStop(1, 'rgba(180, 72, 50, 0)');
        g.strokeStyle = toriiGrad;
        g.lineCap = 'round';
        // Two smooth vertical pillars warped sinusoidally by the pool swell
        for (const [colX, colW, phaseMul] of [[0.57, 0.022, 1.0], [0.73, 0.020, 0.9]]) {
          g.lineWidth = W * colW;
          g.beginPath();
          for (let sy = 2; sy <= H * 0.64; sy += 4) {
            const waveDx = (Math.sin(sy * 0.13 + this.time * 1.6) * 2.4 + Math.cos(sy * 0.07 - this.time * 1.0) * 1.3) * phaseMul;
            const px = W * colX + xOff + waveDx;
            if (sy === 2) g.moveTo(px, sy);
            else g.lineTo(px, sy);
          }
          g.stroke();
        }
        // Two smooth crossbeams (kasagi & nuki) gently rippling horizontally
        for (const [barY, barL, barR, barH] of [[0.365, 0.49, 0.80, 0.030], [0.475, 0.51, 0.78, 0.022]]) {
          g.lineWidth = H * barH;
          g.beginPath();
          const y0 = H * barY;
          for (let i = 0; i <= 16; i++) {
            const u = i / 16;
            const px = W * (barL + (barR - barL) * u) + xOff + Math.sin(y0 * 0.13 + this.time * 1.6 + u * 2.2) * 2.6;
            const py = y0 + Math.sin(u * Math.PI * 2 + this.time * 1.4) * 1.2;
            if (i === 0) g.moveTo(px, py);
            else g.lineTo(px, py);
          }
          g.stroke();
        }
        g.restore();
      }

      // 3. Soft organic underwater caustic shimmer web
      g.save();
      g.strokeStyle = m.caustic;
      const sunBoost = (!m.isDark && this.lanternLit) ? 1.35 : 1.0;
      for (let i = 0; i < 5; i++) {
        g.lineWidth = 1.1 + (i % 2) * 0.5;
        g.globalAlpha = Math.min(0.8, (0.46 - i * 0.05) * sunBoost);
        const yBase = H * (0.16 + i * 0.16);
        g.beginPath();
        for (let x = 0; x <= W; x += 18) {
          const wy = yBase
            + Math.sin(x * 0.026 + this.time * 0.85 + i * 1.7) * 8.0
            + Math.cos(x * 0.016 - this.time * 0.55 + i * 2.1) * 5.0;
          if (x === 0) g.moveTo(x, wy);
          else g.lineTo(x, wy);
        }
        g.stroke();
      }
      g.restore();

      // 4. Real painterly stripe-free spine-bent Nishikigoi + velvety shadows
      for (let ki = 0; ki < this.koi.length; ki++) {
        const k = this.koi[ki];
        if (this._isKoiVisible(k, ki)) this._drawPainterlyKoi(g, k, W, H, m);
      }

      // 5. Floating food pellets
      for (const pel of this.pellets) {
        g.save();
        g.fillStyle = '#e7b874';
        g.beginPath();
        g.arc(pel.x * W, pel.y * H, 2.6, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }

      // 6. Interactive expanding water surface ripples
      for (const rp of this.ripples) {
        const progress = rp.r / rp.maxR;
        const fade = (1 - progress) * (1 - progress) * rp.alpha;
        g.save();
        g.strokeStyle = rp.color || m.ripple;
        g.globalAlpha = fade;
        g.lineWidth = 1.35 * (1 - progress * 0.45);
        g.beginPath();
        g.ellipse(rp.x * W, rp.y * H, rp.r * W, rp.r * H * 0.66, 0, 0, Math.PI * 2);
        g.stroke();
        g.restore();
      }

      // 7. Upper-right painterly stone terrace (Side Pane only — never crowds Desktop Orb!)
      const sp = this.sprites[m.spriteMode];
      const showTerrace = !this.orbMode && sp?.terrace;
      const tr = showTerrace ? this._terraceRect() : null;
      if (showTerrace) {
        const terraceImg = (m.isDark && !this.lanternLit && sp.terraceUnlit) ? sp.terraceUnlit : sp.terrace;
        g.drawImage(terraceImg, tr.x, tr.y, tr.w, tr.h);
      }

      // 8. Upper-left painterly Stillwater Torii Shrine Maiden + Stone Steps
      if (this.showMaiden && this.orbMode !== 'ring') {
        this._drawShrineMaiden(g, m);
      }

      // 9. Subtle weather atmosphere veil (painted BEFORE lantern glow so lantern illuminates rain!)
      if (m.veil) {
        g.fillStyle = m.veil;
        g.fillRect(0, 0, W, H);
      }

      // 10. Authentic Lighting ("เปิดแสง"):
      //     - Dark/Rain/Autumn: anchored pixel-exact to stone lantern firebox + smooth water shimmer!
      //     - Light (Morning): warm diagonal golden morning sunbeams (komorebi) when lit (NO fake lantern blob!)
      if (this.lanternLit && !this.orbMode) {
        const stateBoost = this.agentState === 'thinking' ? 1.28 : this.agentState === 'coding' ? 1.15 : 1.0;
        if (m.isDark && tr) {
          const flicker = 1 + 0.08 * Math.sin(this.time * 3.1) + 0.045 * Math.sin(this.time * 7.4 + 1.2);
          const lx = tr.x + tr.w * DARK_LANTERN_REL.x;
          const ly = tr.y + tr.h * DARK_LANTERN_REL.y;
          const rad = 42 * flicker * stateBoost;
          const lg = g.createRadialGradient(lx, ly, 2, lx, ly, rad);
          lg.addColorStop(0, m.lanternCore);
          lg.addColorStop(0.28, m.lanternGlow);
          lg.addColorStop(1, 'rgba(255, 190, 90, 0)');
          g.save();
          g.globalCompositeOperation = 'screen';
          g.fillStyle = lg;
          g.beginPath();
          g.arc(lx, ly, rad, 0, Math.PI * 2);
          g.fill();
          g.restore();

          // Soft smooth vertical water reflection bloom directly below the lantern (no blocky bars!)
          const rx = lx;
          const ry = tr.y + tr.h * 0.96;
          const rg = g.createRadialGradient(rx, ry, 2, rx, ry + 18, 34 * flicker);
          rg.addColorStop(0, 'rgba(255, 200, 108, 0.34)');
          rg.addColorStop(0.55, 'rgba(255, 174, 78, 0.12)');
          rg.addColorStop(1, 'rgba(255, 174, 78, 0)');
          g.save();
          g.scale(1, 0.72);
          g.fillStyle = rg;
          g.beginPath();
          g.arc(rx, (ry + 12) / 0.72, 34 * flicker, 0, Math.PI * 2);
          g.fill();
          g.restore();
        } else if (!m.isDark) {
          // Warm diagonal sunlit komorebi rays in Morning mode
          const sway = Math.sin(this.time * 0.7) * 8;
          g.save();
          g.globalCompositeOperation = 'screen';
          for (let b = 0; b < 2; b++) {
            const bx = W * (0.64 + b * 0.20) + sway * (b === 0 ? 1 : -0.7);
            const sg = g.createLinearGradient(bx + 24, 0, bx - 44, H * 0.72);
            sg.addColorStop(0, `rgba(255, 244, 204, ${(0.22 * stateBoost).toFixed(3)})`);
            sg.addColorStop(0.55, `rgba(255, 240, 194, ${(0.08 * stateBoost).toFixed(3)})`);
            sg.addColorStop(1, 'rgba(255, 240, 194, 0)');
            g.fillStyle = sg;
            g.beginPath();
            g.moveTo(bx + 8, 0);
            g.lineTo(bx + 54, 0);
            g.lineTo(bx - 16, H * 0.74);
            g.lineTo(bx - 64, H * 0.74);
            g.closePath();
            g.fill();
          }
          g.restore();
        }
      }

      // 11. Subtle botanical lotus pads in Side Pane only (never blocking Desktop Orb!)
      if (!this.orbMode) {
        const blossomCount = this.unlocks.lotusBlossoms || 1;
        this.lotusPads.forEach((pad, idx) => {
          this._drawBotanicalLotus(g, pad, W, H, m, idx < blossomCount && idx === 0);
        });
      }

      // 12. Real angled Tsuyu rain streaks OR drifting sakura petals / snow / autumn maple
      if (m.particleKind === 'rain') {
        g.save();
        g.strokeStyle = 'rgba(216, 238, 248, 0.55)';
        g.lineWidth = 1.0;
        g.lineCap = 'round';
        for (const r of this.rainStreaks) {
          g.globalAlpha = r.alpha;
          const x1 = r.x * W;
          const y1 = r.y * H;
          g.beginPath();
          g.moveTo(x1, y1);
          g.lineTo(x1 - r.len * W * 0.16, y1 + r.len * H);
          g.stroke();
        }
        g.restore();
      } else {
        for (const pt of this.particles) {
          g.save();
          g.translate(pt.x * W, pt.y * H);
          g.rotate(pt.rot);
          if (m.particleKind === 'petal') {
            g.fillStyle = 'rgba(255, 224, 232, 0.85)';
            g.beginPath();
            g.ellipse(0, 0, pt.size, pt.size * 0.48, 0, 0, Math.PI * 2);
            g.fill();
          } else if (m.particleKind === 'maple') {
            g.fillStyle = 'rgba(218, 92, 54, 0.84)';
            g.beginPath();
            g.ellipse(0, 0, pt.size * 1.15, pt.size * 0.58, 0, 0, Math.PI * 2);
            g.fill();
          } else {
            g.fillStyle = 'rgba(225, 240, 255, 0.72)';
            g.beginPath();
            g.arc(0, 0, pt.size * 0.42, 0, Math.PI * 2);
            g.fill();
          }
          g.restore();
        }
      }

      // 13. Delicate fluttering pat petals / golden motes
      for (const spk of this.sparkles) {
        g.save();
        g.translate(spk.x * W, spk.y * H);
        g.rotate(spk.rot);
        g.globalAlpha = Math.max(0, spk.life * 0.85);
        if (spk.kind === 'petal') {
          g.fillStyle = '#f8c8d2';
          g.beginPath();
          g.ellipse(0, 0, spk.size * 1.2, spk.size * 0.55, 0, 0, Math.PI * 2);
          g.fill();
        } else {
          const mg = g.createRadialGradient(0, 0, 0.3, 0, 0, spk.size * 2.0);
          mg.addColorStop(0, 'rgba(255, 242, 180, 0.95)');
          mg.addColorStop(1, 'rgba(255, 220, 120, 0)');
          g.fillStyle = mg;
          g.beginPath();
          g.arc(0, 0, spk.size * 2.0, 0, Math.PI * 2);
          g.fill();
        }
        g.restore();
      }

      // 14. Unlocked night fireflies (soft, never cluttering the maiden's face)
      if (m.isDark && this.unlocks.fireflies) {
        const count = this.orbMode ? 3 : this.fireflies.length;
        for (let i = 0; i < count; i++) {
          const ff = this.fireflies[i];
          const glow = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(this.time * ff.speed * 2.2 + ff.phase));
          const fx = (ff.x + Math.sin(this.time * 0.4 + ff.phase) * 0.04) * W;
          const fy = (ff.y + Math.cos(this.time * 0.5 + ff.phase) * 0.035) * H;
          const fg = g.createRadialGradient(fx, fy, 0.4, fx, fy, 6.5);
          fg.addColorStop(0, `rgba(255, 244, 152, ${0.78 * glow})`);
          fg.addColorStop(1, 'rgba(255, 234, 120, 0)');
          g.fillStyle = fg;
          g.beginPath();
          g.arc(fx, fy, 6.5, 0, Math.PI * 2);
          g.fill();
        }
      }

      g.restore();
    }
  }

  window.StillwaterPond = StillwaterPond;
})();

// =============================================================================
// ASM-STRIKE 3D :: Modular High-Detail Map Registry (104x104 Multi-Level Maps)
// =============================================================================
// Includes procedural PBR Albedo + Bump textures, Sky Domes, distant skylines,
// climbable multi-level stairs/platforms, and decorative 3D props.
// To add a new map, simply call registerMap({ ... }) at the bottom of this file.
// =============================================================================

window.ASM_MAPS = {};

function registerMap(mapDef) {
  window.ASM_MAPS[mapDef.id] = mapDef;
}

// -----------------------------------------------------------------------------
// Procedural PBR Texture & Bump Map Generators
// -----------------------------------------------------------------------------
window.MapTextures = {
  _cache: {},

  get(key, generatorFn, repeatX = 1, repeatY = 1) {
    const cacheKey = `${key}_${repeatX}_${repeatY}`;
    if (this._cache[cacheKey]) return this._cache[cacheKey];

    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    generatorFn(ctx, 512, 512);

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = 8;
    this._cache[cacheKey] = tex;
    return tex;
  },

  asphalt(rx = 18, ry = 18) {
    return this.get('asphalt', (ctx, w, h) => {
      ctx.fillStyle = '#2d3138';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 14000; i++) {
        const v = Math.random() > 0.5 ? 220 : 12;
        ctx.fillStyle = `rgba(${v},${v},${v},${Math.random() * 0.08})`;
        ctx.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 3, 2 + Math.random() * 3);
      }
      // Subtle road lane / yard markings
      ctx.strokeStyle = 'rgba(230, 185, 70, 0.14)';
      ctx.lineWidth = 6;
      ctx.strokeRect(4, 4, w - 8, h - 8);
      // Cracks
      ctx.strokeStyle = 'rgba(0,0,0,0.28)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(40, 100); ctx.lineTo(130, 150); ctx.lineTo(200, 130);
      ctx.moveTo(310, 390); ctx.lineTo(390, 340); ctx.lineTo(460, 380);
      ctx.stroke();
    }, rx, ry);
  },

  concrete(rx = 1, ry = 1, tint = '#5a5f66') {
    return this.get('concrete_' + tint, (ctx, w, h) => {
      ctx.fillStyle = tint;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 9000; i++) {
        const v = Math.random() > 0.5 ? 255 : 0;
        ctx.fillStyle = `rgba(${v},${v},${v},${Math.random() * 0.09})`;
        ctx.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 4, 2 + Math.random() * 4);
      }
      // Formwork tie holes & seams
      ctx.strokeStyle = 'rgba(0,0,0,0.32)';
      ctx.lineWidth = 3;
      ctx.strokeRect(2, 2, w - 4, h - 4);
      ctx.beginPath();
      ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2);
      ctx.moveTo(w / 2, 0); ctx.lineTo(w / 2, h);
      ctx.stroke();
      ctx.fillStyle = 'rgba(0,0,0,0.38)';
      [[64,64],[192,64],[320,64],[448,64],[64,320],[192,320],[320,320],[448,320]].forEach(([x,y]) => {
        ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill();
      });
    }, rx, ry);
  },

  noiseBump(rx = 2, ry = 2) {
    return this.get('noise_bump', (ctx, w, h) => {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 12000; i++) {
        const g = Math.floor(Math.random() * 255);
        ctx.fillStyle = `rgb(${g},${g},${g})`;
        ctx.fillRect(Math.random() * w, Math.random() * h, 3, 3);
      }
    }, rx, ry);
  },

  ribBump(rx = 1, ry = 1) {
    return this.get('rib_bump', (ctx, w, h) => {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 24) {
        ctx.fillStyle = '#303030'; ctx.fillRect(x, 0, 8, h);
        ctx.fillStyle = '#e0e0e0'; ctx.fillRect(x + 8, 0, 8, h);
      }
    }, rx, ry);
  },

  container(color = '#a83228', rx = 1, ry = 1) {
    return this.get('container_' + color, (ctx, w, h) => {
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 24) {
        ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.fillRect(x, 0, 8, h);
        ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(x + 8, 0, 6, h);
      }
      ctx.strokeStyle = 'rgba(18,18,18,0.65)';
      ctx.lineWidth = 16;
      ctx.strokeRect(8, 8, w - 16, h - 16);
      // Rust streaks
      for (let i = 0; i < 550; i++) {
        ctx.fillStyle = `rgba(60,28,12,${Math.random() * 0.16})`;
        ctx.fillRect(Math.random() * w, Math.random() * h, 4 + Math.random() * 18, 2 + Math.random() * 8);
      }
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.font = 'bold 28px monospace';
      ctx.fillText('ASM-CARGO 77', 36, 72);
    }, rx, ry);
  },

  crate(rx = 1, ry = 1) {
    return this.get('crate', (ctx, w, h) => {
      ctx.fillStyle = '#8a663f';
      ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 56) {
        ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.fillRect(0, y, w, 4);
      }
      ctx.strokeStyle = '#563c20';
      ctx.lineWidth = 30;
      ctx.strokeRect(15, 15, w - 30, h - 30);
      ctx.beginPath();
      ctx.moveTo(26, 26); ctx.lineTo(w - 26, h - 26);
      ctx.moveTo(w - 26, 26); ctx.lineTo(26, h - 26);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,220,120,0.5)';
      ctx.font = 'bold 30px monospace';
      ctx.fillText('AMMO x64', 160, 86);
    }, rx, ry);
  },

  cyberFloor(rx = 22, ry = 22) {
    return this.get('cyber_floor', (ctx, w, h) => {
      ctx.fillStyle = '#070a14';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(0, 240, 255, 0.34)';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, w - 4, h - 4);
      ctx.strokeStyle = 'rgba(0, 240, 255, 0.11)';
      ctx.lineWidth = 2;
      for (let i = 64; i < w; i += 64) {
        ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, h);
        ctx.moveTo(0, i); ctx.lineTo(w, i); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(255, 0, 150, 0.25)';
      ctx.fillRect(w / 2 - 12, h / 2 - 12, 24, 24);
    }, rx, ry);
  },

  cyberWall(accent = '#00f0ff', rx = 1, ry = 1) {
    return this.get('cyber_wall_' + accent, (ctx, w, h) => {
      ctx.fillStyle = '#0f1426';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#1e284a';
      ctx.lineWidth = 6;
      ctx.strokeRect(10, 10, w - 20, h - 20);
      ctx.strokeRect(36, 36, w - 72, h - 72);
      ctx.fillStyle = accent;
      ctx.fillRect(0, h * 0.16, w, 10);
      ctx.fillRect(0, h * 0.84, w, 10);
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.fillRect(0, h * 0.16 + 3, w, 4);
    }, rx, ry);
  },

  sandstone(rx = 1, ry = 1, base = '#c8a679') {
    return this.get('sandstone_' + base, (ctx, w, h) => {
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 8000; i++) {
        const v = Math.random() > 0.5 ? 255 : 65;
        ctx.fillStyle = `rgba(${v},${v * 0.85},${v * 0.6},${Math.random() * 0.11})`;
        ctx.fillRect(Math.random() * w, Math.random() * h, 4, 4);
      }
      ctx.strokeStyle = 'rgba(85, 58, 30, 0.3)';
      ctx.lineWidth = 3;
      for (let y = 0; y < h; y += 64) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
        const off = (y / 64) % 2 === 0 ? 0 : 64;
        for (let x = off; x < w; x += 128) {
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 64); ctx.stroke();
        }
      }
    }, rx, ry);
  },

  sandGround(rx = 22, ry = 22) {
    return this.get('sand_ground', (ctx, w, h) => {
      ctx.fillStyle = '#d3b27e';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 12000; i++) {
        ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,245,215,0.14)' : 'rgba(120,88,48,0.14)';
        ctx.fillRect(Math.random() * w, Math.random() * h, 6, 3);
      }
      // Wind ripples
      ctx.strokeStyle = 'rgba(145, 108, 60, 0.12)';
      ctx.lineWidth = 5;
      for (let y = 32; y < h; y += 64) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.bezierCurveTo(w * 0.33, y - 14, w * 0.66, y + 14, w, y);
        ctx.stroke();
      }
    }, rx, ry);
  },

  helipad() {
    return this.get('helipad', (ctx, w, h) => {
      ctx.fillStyle = '#272c34';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#f5c542';
      ctx.lineWidth = 22;
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, 210, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#f5c542';
      ctx.fillRect(160, 130, 42, 252);
      ctx.fillRect(310, 130, 42, 252);
      ctx.fillRect(160, 234, 192, 42);
    }, 1, 1);
  },

  skyDome(topColor, midColor, horizonColor, stars = false, sunPos = null) {
    const key = `sky_${topColor}_${midColor}_${horizonColor}_${stars}`;
    return this.get(key, (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0.0, topColor);
      grad.addColorStop(0.42, midColor);
      grad.addColorStop(0.54, horizonColor);
      grad.addColorStop(1.0, horizonColor);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      if (stars) {
        for (let i = 0; i < 420; i++) {
          const sx = Math.random() * w;
          const sy = Math.random() * h * 0.45;
          const sz = Math.random() > 0.85 ? 2 : 1;
          ctx.fillStyle = `rgba(255,255,255,${0.35 + Math.random() * 0.65})`;
          ctx.fillRect(sx, sy, sz, sz);
        }
      }
      if (sunPos) {
        const g = ctx.createRadialGradient(sunPos[0], sunPos[1], 6, sunPos[0], sunPos[1], 75);
        g.addColorStop(0, 'rgba(255,250,220,1)');
        g.addColorStop(0.3, 'rgba(255,220,145,0.65)');
        g.addColorStop(1, 'rgba(255,200,120,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      }
    }, 1, 1);
  }
};

// Helper to generate climbable stairs (series of low steps players can walk/sprint right up!)
function makeStairs(x, z, dirX, dirZ, width, totalH, steps, type) {
  const out = [];
  const stepH = totalH / steps;
  const stepD = 1.35;
  for (let i = 0; i < steps; i++) {
    const h = stepH * (i + 1);
    const dist = (i + 0.5) * stepD;
    if (dirX !== 0) {
      out.push({ x: x + dirX * dist, y: 0, z, w: stepD + 0.05, h, d: width, type });
    } else {
      out.push({ x, y: 0, z: z + dirZ * dist, w: width, h, d: stepD + 0.05, type });
    }
  }
  return out;
}

// =============================================================================
// MAP 1: PUERTO INDUSTRIAL (104x104 — Multi-level Shipping Yard at Dusk)
// =============================================================================
registerMap({
  id: 'bunker',
  name: 'Puerto Industrial',
  tag: 'INDUSTRIAL · 104m',
  description: 'Gran muelle de contenedores al atardecer con pasarelas elevadas, escaleras y torres de focos.',
  previewGradient: 'linear-gradient(135deg, #1b2738 0%, #9b4b2c 55%, #1d2229 100%)',
  arenaSize: 104,
  skyTexture: () => MapTextures.skyDome('#0e1726', '#2c3d59', '#c96f4b', true, [380, 195]),
  fogColor: 0x2a3140,
  fogNear: 24,
  fogFar: 118,
  hemiLight: { sky: 0x8fa8cc, ground: 0x3b312a, intensity: 0.75 },
  sunLight: { color: 0xffb97a, intensity: 1.45, pos: [42, 46, 26] },
  pointLights: [
    { color: 0xffaa55, intensity: 2.0, distance: 42, pos: [0, 14, 0] },
    { color: 0xff5a45, intensity: 1.5, distance: 34, pos: [-32, 10, -32] },
    { color: 0x45a3ff, intensity: 1.5, distance: 34, pos: [32, 10, 32] }
  ],
  skyline: { count: 22, color: 0x161c26, accent: 0xff9b42, minH: 18, maxH: 48 },
  floorMaterial: () => new THREE.MeshStandardMaterial({
    map: MapTextures.asphalt(20, 20),
    bumpMap: MapTextures.noiseBump(20, 20),
    bumpScale: 0.06,
    roughness: 0.86,
    metalness: 0.1
  }),
  wallMaterial: () => new THREE.MeshStandardMaterial({
    map: MapTextures.concrete(18, 2, '#555c66'),
    bumpMap: MapTextures.noiseBump(18, 2),
    bumpScale: 0.08,
    roughness: 0.88,
    metalness: 0.08
  }),
  spawns: {
    red:  [[-40, 1.8, -40], [-40, 1.8, -28], [-28, 1.8, -40], [-36, 1.8, -18]],
    blue: [[40, 1.8, 40],   [40, 1.8, 28],   [28, 1.8, 40],   [36, 1.8, 18]]
  },
  geometry: [
    // Central elevated cargo deck (height 3.6m) with climbable stairs on both sides!
    { x: 0, y: 0, z: 0, w: 12, h: 3.6, d: 12, type: 'concrete_dark' },
    ...makeStairs(0, -11.5, 0, 1, 4.2, 3.6, 5, 'concrete_dark'),
    ...makeStairs(0, 11.5,  0, -1, 4.2, 3.6, 5, 'concrete_dark'),
    // Waist-high tactical cover on central deck
    { x: -5.6, y: 3.6, z: 0, w: 0.6, h: 1.3, d: 7.5, type: 'concrete_dark' },
    { x: 5.6,  y: 3.6, z: 0, w: 0.6, h: 1.3, d: 7.5, type: 'concrete_dark' },

    // Shipping container alleys (Red & Blue lanes + stacked 2nd-story containers!)
    { x: -18, y: 0, z: -12, w: 4.6, h: 3.4, d: 12, type: 'container_red' },
    { x: -18, y: 3.4, z: -14, w: 4.6, h: 3.4, d: 8, type: 'container_yellow' },
    { x: 18,  y: 0, z: 12,  w: 4.6, h: 3.4, d: 12, type: 'container_blue' },
    { x: 18,  y: 3.4, z: 14, w: 4.6, h: 3.4, d: 8, type: 'container_green' },

    { x: 18,  y: 0, z: -22, w: 12, h: 3.4, d: 4.6, type: 'container_yellow' },
    { x: -18, y: 0, z: 22,  w: 12, h: 3.4, d: 4.6, type: 'container_green' },

    // Flank sniper containers + climbable stairs
    { x: -30, y: 0, z: 10, w: 5.2, h: 3.2, d: 12, type: 'container_blue' },
    ...makeStairs(-30, 2.0, 0, 1, 3.2, 3.2, 4, 'crate'),
    { x: 30,  y: 0, z: -10, w: 5.2, h: 3.2, d: 12, type: 'container_red' },
    ...makeStairs(30, -2.0, 0, -1, 3.2, 3.2, 4, 'crate'),

    // Mid-lane cover crates
    { x: -11, y: 0, z: 12, w: 2.6, h: 2.4, d: 2.6, type: 'crate' },
    { x: -8.5, y: 0, z: 12, w: 2.2, h: 1.3, d: 2.2, type: 'crate' },
    { x: 11,  y: 0, z: -12, w: 2.6, h: 2.4, d: 2.6, type: 'crate' },
    { x: 8.5, y: 0, z: -12, w: 2.2, h: 1.3, d: 2.2, type: 'crate' },

    // Spawn protection bunkers
    { x: -33, y: 0, z: -30, w: 10, h: 3.0, d: 1.6, type: 'concrete_dark' },
    { x: -24, y: 0, z: -38, w: 1.6, h: 3.0, d: 9, type: 'concrete_dark' },
    { x: 33,  y: 0, z: 30,  w: 10, h: 3.0, d: 1.6, type: 'concrete_dark' },
    { x: 24,  y: 0, z: 38,  w: 1.6, h: 3.0, d: 9, type: 'concrete_dark' },

    // Structural warehouse pillars
    { x: -26, y: 0, z: -20, w: 2.4, h: 11, d: 2.4, type: 'pillar' },
    { x: 26,  y: 0, z: 20,  w: 2.4, h: 11, d: 2.4, type: 'pillar' },
    { x: -26, y: 0, z: 26,  w: 2.4, h: 11, d: 2.4, type: 'pillar' },
    { x: 26,  y: 0, z: -26, w: 2.4, h: 11, d: 2.4, type: 'pillar' }
  ],
  props: [
    { kind: 'lamp', x: -16, z: -28 },
    { kind: 'lamp', x: 16,  z: 28 },
    { kind: 'lamp', x: -28, z: 16 },
    { kind: 'lamp', x: 28,  z: -16 },
    { kind: 'barrel', x: -8, z: -8, color: 0xc0392b },
    { kind: 'barrel', x: -9.2, z: -8.6, color: 0xc0392b },
    { kind: 'barrel', x: 8, z: 8, color: 0x2980b9 },
    { kind: 'barrel', x: 9.2, z: 8.6, color: 0x2980b9 },
    { kind: 'barrel', x: -24, z: 0, color: 0xd4881e },
    { kind: 'barrel', x: 24, z: 0, color: 0xd4881e }
  ],
  materialFor(type) {
    switch (type) {
      case 'container_red':
        return new THREE.MeshStandardMaterial({ map: MapTextures.container('#a83228'), bumpMap: MapTextures.ribBump(), bumpScale: 0.14, roughness: 0.58, metalness: 0.42 });
      case 'container_blue':
        return new THREE.MeshStandardMaterial({ map: MapTextures.container('#25538a'), bumpMap: MapTextures.ribBump(), bumpScale: 0.14, roughness: 0.58, metalness: 0.42 });
      case 'container_yellow':
        return new THREE.MeshStandardMaterial({ map: MapTextures.container('#b88626'), bumpMap: MapTextures.ribBump(), bumpScale: 0.14, roughness: 0.62, metalness: 0.35 });
      case 'container_green':
        return new THREE.MeshStandardMaterial({ map: MapTextures.container('#296646'), bumpMap: MapTextures.ribBump(), bumpScale: 0.14, roughness: 0.62, metalness: 0.35 });
      case 'crate':
        return new THREE.MeshStandardMaterial({ map: MapTextures.crate(), bumpMap: MapTextures.noiseBump(), bumpScale: 0.08, roughness: 0.85, metalness: 0.05 });
      case 'pillar':
        return new THREE.MeshStandardMaterial({ map: MapTextures.concrete(1, 3, '#6b727d'), bumpMap: MapTextures.noiseBump(1, 3), bumpScale: 0.08, roughness: 0.88, metalness: 0.08 });
      default:
        return new THREE.MeshStandardMaterial({ map: MapTextures.concrete(2, 1, '#464d56'), bumpMap: MapTextures.noiseBump(2, 1), bumpScale: 0.08, roughness: 0.85, metalness: 0.14 });
    }
  }
});

// =============================================================================
// MAP 2: NEO-TOKYO 2099 (104x104 — Cyberpunk Neon Megacity Arena)
// =============================================================================
registerMap({
  id: 'cyber',
  name: 'Neo-Tokyo 2099',
  tag: 'CYBERPUNK · 104m',
  description: 'Arena futurista rodeada de rascacielos de neón, puentes elevados y barreras holográficas.',
  previewGradient: 'linear-gradient(135deg, #060916 0%, #2b0f4f 50%, #00e5ff 100%)',
  arenaSize: 104,
  skyTexture: () => MapTextures.skyDome('#03040c', '#120b2e', '#36124d', true),
  fogColor: 0x0c0a1f,
  fogNear: 18,
  fogFar: 108,
  hemiLight: { sky: 0x6270d8, ground: 0x180929, intensity: 0.8 },
  sunLight: { color: 0x99ccff, intensity: 0.85, pos: [-26, 44, 20] },
  pointLights: [
    { color: 0x00f0ff, intensity: 2.4, distance: 40, pos: [0, 12, 0] },
    { color: 0xff0088, intensity: 2.0, distance: 38, pos: [-26, 9, -26] },
    { color: 0x00aaff, intensity: 2.0, distance: 38, pos: [26, 9, 26] },
    { color: 0xaa33ff, intensity: 1.8, distance: 36, pos: [-26, 9, 26] },
    { color: 0x00ffaa, intensity: 1.8, distance: 36, pos: [26, 9, -26] }
  ],
  skyline: { count: 32, color: 0x090d1f, accent: 0x00f0ff, accent2: 0xff0088, minH: 26, maxH: 72 },
  floorMaterial: () => new THREE.MeshStandardMaterial({
    map: MapTextures.cyberFloor(24, 24),
    bumpMap: MapTextures.noiseBump(12, 12),
    bumpScale: 0.03,
    roughness: 0.22,
    metalness: 0.72
  }),
  wallMaterial: () => new THREE.MeshStandardMaterial({
    map: MapTextures.cyberWall('#00f0ff', 14, 1),
    roughness: 0.3,
    metalness: 0.68
  }),
  spawns: {
    red:  [[-40, 1.8, -38], [-38, 1.8, -26], [-26, 1.8, -40], [-40, 1.8, -16]],
    blue: [[40, 1.8, 38],   [38, 1.8, 26],   [26, 1.8, 40],   [40, 1.8, 16]]
  },
  geometry: [
    // Central neon reactor platform (height 3.2m) + dual stairs
    { x: 0, y: 0, z: 0, w: 14, h: 3.2, d: 14, type: 'cyber_deck' },
    { x: 0, y: 3.2, z: 0, w: 3.0, h: 7.5, d: 3.0, type: 'neon_cyan' },
    ...makeStairs(-12.5, 0, 1, 0, 4.5, 3.2, 5, 'cyber_deck'),
    ...makeStairs(12.5,  0, -1, 0, 4.5, 3.2, 5, 'cyber_deck'),

    // Elevated flank skybridges
    { x: 0, y: 0, z: -26, w: 18, h: 2.6, d: 5, type: 'cyber_wall_m' },
    ...makeStairs(-14, -26, 1, 0, 3.5, 2.6, 4, 'cyber_deck'),
    { x: 0, y: 0, z: 26,  w: 18, h: 2.6, d: 5, type: 'cyber_wall_c' },
    ...makeStairs(14, 26, -1, 0, 3.5, 2.6, 4, 'cyber_deck'),

    // Monolith towers
    { x: -22, y: 0, z: -18, w: 4.0, h: 10, d: 4.0, type: 'neon_magenta' },
    { x: 22,  y: 0, z: 18,  w: 4.0, h: 10, d: 4.0, type: 'neon_cyan' },
    { x: -22, y: 0, z: 18,  w: 4.0, h: 10, d: 4.0, type: 'neon_purple' },
    { x: 22,  y: 0, z: -18, w: 4.0, h: 10, d: 4.0, type: 'neon_purple' },

    // Translucent holo-barriers
    { x: -22, y: 0, z: 0, w: 1.4, h: 2.4, d: 12, type: 'holo_magenta' },
    { x: 22,  y: 0, z: 0, w: 1.4, h: 2.4, d: 12, type: 'holo_cyan' },
    { x: -12, y: 0, z: -14, w: 6, h: 2.2, d: 1.2, type: 'holo_magenta' },
    { x: 12,  y: 0, z: 14,  w: 6, h: 2.2, d: 1.2, type: 'holo_cyan' },

    // Spawn shields
    { x: -33, y: 0, z: -30, w: 10, h: 3.0, d: 1.4, type: 'cyber_wall_m' },
    { x: 33,  y: 0, z: 30,  w: 10, h: 3.0, d: 1.4, type: 'cyber_wall_c' }
  ],
  props: [
    { kind: 'neon_ring', x: 0, y: 12.5, z: 0, color: 0x00f0ff },
    { kind: 'neon_ring', x: -22, y: 11.2, z: -18, color: 0xff0088 },
    { kind: 'neon_ring', x: 22, y: 11.2, z: 18, color: 0x00f0ff }
  ],
  materialFor(type) {
    switch (type) {
      case 'neon_cyan':
        return new THREE.MeshStandardMaterial({ map: MapTextures.cyberWall('#00f0ff'), emissive: 0x007799, emissiveIntensity: 0.75, roughness: 0.22, metalness: 0.75 });
      case 'neon_magenta':
        return new THREE.MeshStandardMaterial({ map: MapTextures.cyberWall('#ff0088'), emissive: 0x880044, emissiveIntensity: 0.75, roughness: 0.22, metalness: 0.75 });
      case 'neon_purple':
        return new THREE.MeshStandardMaterial({ map: MapTextures.cyberWall('#aa44ff'), emissive: 0x441188, emissiveIntensity: 0.65, roughness: 0.22, metalness: 0.75 });
      case 'holo_cyan':
        return new THREE.MeshStandardMaterial({ color: 0x00d9ff, emissive: 0x0088aa, emissiveIntensity: 0.8, transparent: true, opacity: 0.68, roughness: 0.1, metalness: 0.4 });
      case 'holo_magenta':
        return new THREE.MeshStandardMaterial({ color: 0xff2a88, emissive: 0x990044, emissiveIntensity: 0.8, transparent: true, opacity: 0.68, roughness: 0.1, metalness: 0.4 });
      case 'cyber_wall_m':
        return new THREE.MeshStandardMaterial({ map: MapTextures.cyberWall('#ff2a88'), roughness: 0.28, metalness: 0.68 });
      case 'cyber_wall_c':
        return new THREE.MeshStandardMaterial({ map: MapTextures.cyberWall('#00e5ff'), roughness: 0.28, metalness: 0.68 });
      default:
        return new THREE.MeshStandardMaterial({ map: MapTextures.cyberFloor(3, 3), roughness: 0.25, metalness: 0.75 });
    }
  }
});

// =============================================================================
// MAP 3: FUERTE AL-QASR (104x104 — Sunlit Desert Fortress with Sniper Towers)
// =============================================================================
registerMap({
  id: 'outpost',
  name: 'Fuerte Al-Qasr',
  tag: 'DESIERTO · 104m',
  description: 'Fortaleza árabe a plena luz solar con dos torres de vigilancia escalables, patio central y palmeras.',
  previewGradient: 'linear-gradient(135deg, #4b9ce2 0%, #e6be82 55%, #99693a 100%)',
  arenaSize: 104,
  skyTexture: () => MapTextures.skyDome('#2f78c4', '#7ab8eb', '#e8d3ad', false, [360, 145]),
  fogColor: 0xdfcca8,
  fogNear: 28,
  fogFar: 128,
  hemiLight: { sky: 0xcce8ff, ground: 0xb88b58, intensity: 0.9 },
  sunLight: { color: 0xfff2cc, intensity: 1.55, pos: [46, 56, 30] },
  pointLights: [],
  skyline: { count: 16, color: 0xb89668, accent: null, minH: 10, maxH: 22 },
  floorMaterial: () => new THREE.MeshStandardMaterial({
    map: MapTextures.sandGround(24, 24),
    bumpMap: MapTextures.noiseBump(24, 24),
    bumpScale: 0.08,
    roughness: 0.96,
    metalness: 0.02
  }),
  wallMaterial: () => new THREE.MeshStandardMaterial({
    map: MapTextures.sandstone(18, 2, '#c8a679'),
    bumpMap: MapTextures.noiseBump(18, 2),
    bumpScale: 0.12,
    roughness: 0.92,
    metalness: 0.02
  }),
  spawns: {
    red:  [[-40, 1.8, -40], [-40, 1.8, -26], [-26, 1.8, -40], [-36, 1.8, -16]],
    blue: [[40, 1.8, 40],   [40, 1.8, 26],   [26, 1.8, 40],   [36, 1.8, 16]]
  },
  geometry: [
    // Central courtyard fortress walls (4 entrances)
    { x: 0, y: 0, z: -11, w: 18, h: 4.5, d: 2.4, type: 'sandstone' },
    { x: 0, y: 0, z: 11,  w: 18, h: 4.5, d: 2.4, type: 'sandstone' },
    { x: -11, y: 0, z: 0, w: 2.4, h: 4.5, d: 11, type: 'sandstone' },
    { x: 11,  y: 0, z: 0, w: 2.4, h: 4.5, d: 11, type: 'sandstone' },
    // Central stone well / cover
    { x: 0, y: 0, z: 0, w: 3.4, h: 1.5, d: 3.4, type: 'sandstone_dark' },

    // Two climbable sniper watchtowers (North-West & South-East flanks!)
    { x: -28, y: 0, z: 16, w: 7, h: 4.2, d: 7, type: 'sandstone_dark' },
    { x: -28, y: 4.2, z: 12.8, w: 7, h: 1.2, d: 0.6, type: 'sandstone' },
    { x: -24.8, y: 4.2, z: 16, w: 0.6, h: 1.2, d: 7, type: 'sandstone' },
    ...makeStairs(-28, 25.5, 0, -1, 3.4, 4.2, 6, 'sandstone'),

    { x: 28, y: 0, z: -16, w: 7, h: 4.2, d: 7, type: 'sandstone_dark' },
    { x: 28, y: 4.2, z: -12.8, w: 7, h: 1.2, d: 0.6, type: 'sandstone' },
    { x: 24.8, y: 4.2, z: -16, w: 0.6, h: 1.2, d: 7, type: 'sandstone' },
    ...makeStairs(28, -25.5, 0, 1, 3.4, 4.2, 6, 'sandstone'),

    // Market alley buildings
    { x: -24, y: 0, z: -14, w: 8, h: 6.0, d: 10, type: 'sandstone' },
    { x: 24,  y: 0, z: 14,  w: 8, h: 6.0, d: 10, type: 'sandstone' },

    // Supply crates
    { x: -16, y: 0, z: 0, w: 2.8, h: 1.6, d: 2.8, type: 'crate' },
    { x: 16,  y: 0, z: 0, w: 2.8, h: 1.6, d: 2.8, type: 'crate' },
    { x: 0, y: 0, z: -24, w: 3.6, h: 2.2, d: 2.6, type: 'crate' },
    { x: 0, y: 0, z: 24,  w: 3.6, h: 2.2, d: 2.6, type: 'crate' },

    // Spawn walls
    { x: -33, y: 0, z: -31, w: 10, h: 3.2, d: 1.6, type: 'sandstone_dark' },
    { x: 33,  y: 0, z: 31,  w: 10, h: 3.2, d: 1.6, type: 'sandstone_dark' }
  ],
  props: [
    { kind: 'palm', x: -15, z: -26 },
    { kind: 'palm', x: 15,  z: 26 },
    { kind: 'palm', x: -36, z: 2 },
    { kind: 'palm', x: 36,  z: -2 },
    { kind: 'palm', x: 6,   z: -34 },
    { kind: 'palm', x: -6,  z: 34 },
    { kind: 'barrel', x: -14, z: 10, color: 0x8d5b34 },
    { kind: 'barrel', x: 14,  z: -10, color: 0x8d5b34 }
  ],
  materialFor(type) {
    switch (type) {
      case 'crate':
        return new THREE.MeshStandardMaterial({ map: MapTextures.crate(), bumpMap: MapTextures.noiseBump(), bumpScale: 0.08, roughness: 0.88, metalness: 0.04 });
      case 'sandstone_dark':
        return new THREE.MeshStandardMaterial({ map: MapTextures.sandstone(2, 2, '#ac8758'), bumpMap: MapTextures.noiseBump(2, 2), bumpScale: 0.12, roughness: 0.92, metalness: 0.02 });
      default:
        return new THREE.MeshStandardMaterial({ map: MapTextures.sandstone(2, 2, '#cca97a'), bumpMap: MapTextures.noiseBump(2, 2), bumpScale: 0.12, roughness: 0.92, metalness: 0.02 });
    }
  }
});

// =============================================================================
// MAP 4: AZOTEA HELIPUERTO (104x104 — Night Skyscraper Rooftop!)
// =============================================================================
registerMap({
  id: 'rooftop',
  name: 'Azotea Helipuerto',
  tag: 'NOCTURNO · 104m',
  description: 'Azotea de rascacielos de noche con helipuerto central iluminado, torres HVAC y vistas 360° a la ciudad.',
  previewGradient: 'linear-gradient(135deg, #090e1a 0%, #1c2e4a 55%, #f5c542 100%)',
  arenaSize: 104,
  skyTexture: () => MapTextures.skyDome('#040712', '#0d182e', '#1f2e47', true),
  fogColor: 0x0e1729,
  fogNear: 24,
  fogFar: 122,
  hemiLight: { sky: 0x6c8bbd, ground: 0x1a1e28, intensity: 0.78 },
  sunLight: { color: 0xc2d8ff, intensity: 1.0, pos: [-35, 50, -25] },
  pointLights: [
    { color: 0xffd166, intensity: 2.2, distance: 38, pos: [0, 10, 0] },
    { color: 0xff4757, intensity: 1.6, distance: 30, pos: [-34, 8, -34] },
    { color: 0x2e9bff, intensity: 1.6, distance: 30, pos: [34, 8, 34] }
  ],
  skyline: { count: 34, color: 0x0c1322, accent: 0xffd166, accent2: 0x4da6ff, minH: 20, maxH: 68 },
  floorMaterial: () => new THREE.MeshStandardMaterial({
    map: MapTextures.concrete(22, 22, '#343a44'),
    bumpMap: MapTextures.noiseBump(22, 22),
    bumpScale: 0.07,
    roughness: 0.78,
    metalness: 0.16
  }),
  wallMaterial: () => new THREE.MeshStandardMaterial({
    map: MapTextures.concrete(20, 1, '#444c58'),
    roughness: 0.82,
    metalness: 0.2
  }),
  lowPerimeterWall: true, // Parapet wall so you can see the glowing 360 city skyline!
  spawns: {
    red:  [[-40, 1.8, -40], [-40, 1.8, -28], [-28, 1.8, -40], [-36, 1.8, -18]],
    blue: [[40, 1.8, 40],   [40, 1.8, 28],   [28, 1.8, 40],   [36, 1.8, 18]]
  },
  geometry: [
    // Elevated Helipad in the center + 4 ramps/stairs
    { x: 0, y: 0, z: 0, w: 18, h: 1.8, d: 18, type: 'helipad' },
    ...makeStairs(0, -12.5, 0, 1, 5, 1.8, 3, 'hvac'),
    ...makeStairs(0, 12.5,  0, -1, 5, 1.8, 3, 'hvac'),

    // Rooftop mechanical rooms & HVAC chiller units
    { x: -24, y: 0, z: -12, w: 10, h: 4.5, d: 8, type: 'hvac' },
    { x: 24,  y: 0, z: 12,  w: 10, h: 4.5, d: 8, type: 'hvac' },
    { x: -22, y: 0, z: 22,  w: 8,  h: 3.2, d: 8, type: 'skylight' },
    { x: 22,  y: 0, z: -22, w: 8,  h: 3.2, d: 8, type: 'skylight' },

    // Stairwell access penthouses (climbable roofs!)
    { x: 0, y: 0, z: -30, w: 12, h: 3.8, d: 7, type: 'hvac' },
    ...makeStairs(-10, -30, 1, 0, 3.2, 3.8, 5, 'hvac'),
    { x: 0, y: 0, z: 30,  w: 12, h: 3.8, d: 7, type: 'hvac' },
    ...makeStairs(10, 30, -1, 0, 3.2, 3.8, 5, 'hvac'),

    // Tactical cover ducts & crates
    { x: -14, y: 0, z: 4,  w: 4.5, h: 2.0, d: 2.2, type: 'hvac' },
    { x: 14,  y: 0, z: -4, w: 4.5, h: 2.0, d: 2.2, type: 'hvac' },
    { x: -32, y: 0, z: -28, w: 9, h: 2.8, d: 1.6, type: 'hvac' },
    { x: 32,  y: 0, z: 28,  w: 9, h: 2.8, d: 1.6, type: 'hvac' }
  ],
  props: [
    { kind: 'lamp', x: -12, z: -12 },
    { kind: 'lamp', x: 12,  z: 12 },
    { kind: 'lamp', x: -12, z: 12 },
    { kind: 'lamp', x: 12,  z: -12 },
    { kind: 'barrel', x: -18, z: -22, color: 0xe67e22 },
    { kind: 'barrel', x: 18,  z: 22,  color: 0xe67e22 }
  ],
  materialFor(type) {
    switch (type) {
      case 'helipad':
        return new THREE.MeshStandardMaterial({ map: MapTextures.helipad(), bumpMap: MapTextures.noiseBump(), bumpScale: 0.05, roughness: 0.72, metalness: 0.22 });
      case 'skylight':
        return new THREE.MeshStandardMaterial({ color: 0x3a6b9e, emissive: 0x163254, emissiveIntensity: 0.55, roughness: 0.15, metalness: 0.75, transparent: true, opacity: 0.82 });
      default:
        return new THREE.MeshStandardMaterial({ map: MapTextures.concrete(2, 2, '#505966'), bumpMap: MapTextures.noiseBump(2, 2), bumpScale: 0.07, roughness: 0.65, metalness: 0.35 });
    }
  }
});

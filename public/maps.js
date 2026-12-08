// =============================================================================
// ASM-STRIKE :: Modular Map Registry
// =============================================================================
// To add a new map with a completely new theme, simply call registerMap({ ... })
// at the bottom of this file (or in a separate script loaded after maps.js).
// =============================================================================

window.ASM_MAPS = {};

function registerMap(mapDef) {
  window.ASM_MAPS[mapDef.id] = mapDef;
}

// -----------------------------------------------------------------------------
// Procedural PBR Texture Generators (Canvas -> Three.js CanvasTexture)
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

  concrete(rx = 1, ry = 1, tint = '#5a5f66') {
    return this.get('concrete_' + tint, (ctx, w, h) => {
      ctx.fillStyle = tint;
      ctx.fillRect(0, 0, w, h);
      // Grain & subtle stains
      for (let i = 0; i < 6500; i++) {
        const x = Math.random() * w;
        const y = Math.random() * h;
        const v = Math.random() > 0.5 ? 255 : 0;
        ctx.fillStyle = `rgba(${v},${v},${v},${Math.random() * 0.08})`;
        ctx.fillRect(x, y, 2 + Math.random() * 4, 2 + Math.random() * 4);
      }
      // Concrete slab seams
      ctx.strokeStyle = 'rgba(0,0,0,0.28)';
      ctx.lineWidth = 3;
      ctx.strokeRect(2, 2, w - 4, h - 4);
      ctx.beginPath();
      ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2);
      ctx.moveTo(w / 2, 0); ctx.lineTo(w / 2, h);
      ctx.stroke();
    }, rx, ry);
  },

  container(color = '#b93829', rx = 1, ry = 1) {
    return this.get('container_' + color, (ctx, w, h) => {
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, w, h);
      // Corrugated vertical ribs
      for (let x = 0; x < w; x += 24) {
        ctx.fillStyle = 'rgba(0,0,0,0.24)';
        ctx.fillRect(x, 0, 8, h);
        ctx.fillStyle = 'rgba(255,255,255,0.10)';
        ctx.fillRect(x + 8, 0, 6, h);
      }
      // Steel frame border
      ctx.strokeStyle = 'rgba(20,20,20,0.55)';
      ctx.lineWidth = 14;
      ctx.strokeRect(7, 7, w - 14, h - 14);
      // Weathering scuffs
      for (let i = 0; i < 400; i++) {
        ctx.fillStyle = `rgba(30,20,15,${Math.random() * 0.14})`;
        ctx.fillRect(Math.random() * w, Math.random() * h, 10 + Math.random() * 25, 2);
      }
    }, rx, ry);
  },

  crate(rx = 1, ry = 1) {
    return this.get('crate', (ctx, w, h) => {
      ctx.fillStyle = '#8d6a43';
      ctx.fillRect(0, 0, w, h);
      // Wood planks
      for (let y = 0; y < h; y += 64) {
        ctx.fillStyle = 'rgba(0,0,0,0.18)';
        ctx.fillRect(0, y, w, 4);
      }
      // Diagonal brace & border
      ctx.strokeStyle = '#5c4123';
      ctx.lineWidth = 28;
      ctx.strokeRect(14, 14, w - 28, h - 28);
      ctx.beginPath();
      ctx.moveTo(24, 24); ctx.lineTo(w - 24, h - 24);
      ctx.stroke();
      // Stencil detail
      ctx.fillStyle = 'rgba(255,220,120,0.45)';
      ctx.font = 'bold 34px monospace';
      ctx.fillText('ASM-7777', 58, 92);
    }, rx, ry);
  },

  cyberFloor(rx = 12, ry = 12) {
    return this.get('cyber_floor', (ctx, w, h) => {
      ctx.fillStyle = '#090b16';
      ctx.fillRect(0, 0, w, h);
      // Subtle tech tiles
      ctx.strokeStyle = 'rgba(0, 240, 255, 0.28)';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, w - 4, h - 4);
      ctx.strokeStyle = 'rgba(0, 240, 255, 0.10)';
      ctx.lineWidth = 2;
      for (let i = 64; i < w; i += 64) {
        ctx.beginPath();
        ctx.moveTo(i, 0); ctx.lineTo(i, h);
        ctx.moveTo(0, i); ctx.lineTo(w, i);
        ctx.stroke();
      }
      // Center node
      ctx.fillStyle = 'rgba(255, 0, 170, 0.25)';
      ctx.fillRect(w / 2 - 14, h / 2 - 14, 28, 28);
    }, rx, ry);
  },

  cyberWall(accent = '#00f0ff', rx = 1, ry = 1) {
    return this.get('cyber_wall_' + accent, (ctx, w, h) => {
      ctx.fillStyle = '#121629';
      ctx.fillRect(0, 0, w, h);
      // Dark metal panels
      ctx.strokeStyle = '#1f2847';
      ctx.lineWidth = 6;
      ctx.strokeRect(12, 12, w - 24, h - 24);
      ctx.strokeRect(40, 40, w - 80, h - 80);
      // Glowing accent strips
      ctx.fillStyle = accent;
      ctx.fillRect(0, h * 0.18, w, 10);
      ctx.fillRect(0, h * 0.82, w, 10);
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.fillRect(0, h * 0.18 + 3, w, 4);
    }, rx, ry);
  },

  sandstone(rx = 1, ry = 1, base = '#c8a679') {
    return this.get('sandstone_' + base, (ctx, w, h) => {
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 6000; i++) {
        const v = Math.random() > 0.5 ? 255 : 70;
        ctx.fillStyle = `rgba(${v},${v * 0.85},${v * 0.6},${Math.random() * 0.1})`;
        ctx.fillRect(Math.random() * w, Math.random() * h, 4, 4);
      }
      // Subtle block courses
      ctx.strokeStyle = 'rgba(90, 62, 34, 0.25)';
      ctx.lineWidth = 3;
      for (let y = 0; y < h; y += 64) {
        ctx.beginPath();
        ctx.moveTo(0, y); ctx.lineTo(w, y);
        ctx.stroke();
        const offset = (y / 64) % 2 === 0 ? 0 : 64;
        for (let x = offset; x < w; x += 128) {
          ctx.beginPath();
          ctx.moveTo(x, y); ctx.lineTo(x, y + 64);
          ctx.stroke();
        }
      }
    }, rx, ry);
  },

  sandGround(rx = 14, ry = 14) {
    return this.get('sand_ground', (ctx, w, h) => {
      ctx.fillStyle = '#d4b483';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 9000; i++) {
        ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,245,220,0.12)' : 'rgba(130,95,55,0.12)';
        ctx.fillRect(Math.random() * w, Math.random() * h, 5, 3);
      }
    }, rx, ry);
  }
};

// =============================================================================
// MAP 1: ALMACÉN TÁCTICO (Industrial / Counter-Strike Style)
// =============================================================================
registerMap({
  id: 'bunker',
  name: 'Almacén Táctico',
  tag: 'INDUSTRIAL',
  description: 'Contenedores metálicos, pilares de hormigón y pasarela central elevada.',
  previewGradient: 'linear-gradient(135deg, #2c343f 0%, #6b4c35 55%, #1d2229 100%)',
  arenaSize: 64,
  skyColor: 0x1c232d,
  fogColor: 0x1c232d,
  fogNear: 14,
  fogFar: 72,
  ambientLight: { color: 0x8ea4bd, intensity: 0.65 },
  sunLight: { color: 0xffe4be, intensity: 1.15, pos: [22, 36, 18] },
  pointLights: [
    { color: 0xffaa55, intensity: 1.4, distance: 32, pos: [0, 11, 0] },
    { color: 0xff6b4a, intensity: 1.1, distance: 26, pos: [-20, 8, -20] },
    { color: 0x4da6ff, intensity: 1.1, distance: 26, pos: [20, 8, 20] }
  ],
  floorMaterial: () => new THREE.MeshStandardMaterial({
    map: MapTextures.concrete(14, 14, '#4b5158'),
    roughness: 0.88,
    metalness: 0.08
  }),
  wallMaterial: () => new THREE.MeshStandardMaterial({
    map: MapTextures.concrete(12, 2, '#5c626b'),
    roughness: 0.85,
    metalness: 0.1
  }),
  spawns: {
    red:  [[-24, 1.8, -24], [-24, 1.8, -16], [-18, 1.8, -24], [-22, 1.8, -10]],
    blue: [[24, 1.8, 24],   [24, 1.8, 16],   [18, 1.8, 24],   [22, 1.8, 10]]
  },
  // Boxes: { x, y, z, w, h, d, type } (y is bottom of box!)
  geometry: [
    // Red & Blue shipping containers
    { x: -12, y: 0, z: -8,  w: 4.5, h: 3.4, d: 10, type: 'container_red' },
    { x: 12,  y: 0, z: 8,   w: 4.5, h: 3.4, d: 10, type: 'container_blue' },
    { x: 10,  y: 0, z: -15, w: 10,  h: 3.4, d: 4.5, type: 'container_yellow' },
    { x: -10, y: 0, z: 15,  w: 10,  h: 3.4, d: 4.5, type: 'container_green' },

    // Central tactical bridge / sniper platform + step-up crates
    { x: 0, y: 0, z: 0,   w: 7, h: 2.2, d: 7, type: 'concrete_dark' },
    { x: 0, y: 0, z: -4.5, w: 3, h: 1.1, d: 2, type: 'crate' },
    { x: 0, y: 0, z: 4.5,  w: 3, h: 1.1, d: 2, type: 'crate' },
    // Half-height cover walls on top of center platform
    { x: -3.2, y: 2.2, z: 0, w: 0.5, h: 1.1, d: 4.5, type: 'concrete_dark' },
    { x: 3.2,  y: 2.2, z: 0, w: 0.5, h: 1.1, d: 4.5, type: 'concrete_dark' },

    // Corner cover crates
    { x: -18, y: 0, z: 2,   w: 2.4, h: 2.2, d: 2.4, type: 'crate' },
    { x: -15.5, y: 0, z: 2, w: 2.0, h: 1.2, d: 2.0, type: 'crate' },
    { x: 18,  y: 0, z: -2,  w: 2.4, h: 2.2, d: 2.4, type: 'crate' },
    { x: 15.5, y: 0, z: -2, w: 2.0, h: 1.2, d: 2.0, type: 'crate' },

    // Spawn protection barriers
    { x: -20, y: 0, z: -18, w: 6, h: 2.6, d: 1.2, type: 'concrete_dark' },
    { x: 20,  y: 0, z: 18,  w: 6, h: 2.6, d: 1.2, type: 'concrete_dark' },

    // Structural concrete pillars
    { x: -16, y: 0, z: -20, w: 2.2, h: 9, d: 2.2, type: 'pillar' },
    { x: 16,  y: 0, z: 20,  w: 2.2, h: 9, d: 2.2, type: 'pillar' },
    { x: -20, y: 0, z: 16,  w: 2.2, h: 9, d: 2.2, type: 'pillar' },
    { x: 20,  y: 0, z: -16, w: 2.2, h: 9, d: 2.2, type: 'pillar' }
  ],
  materialFor(type) {
    switch (type) {
      case 'container_red':
        return new THREE.MeshStandardMaterial({ map: MapTextures.container('#a83228'), roughness: 0.62, metalness: 0.35 });
      case 'container_blue':
        return new THREE.MeshStandardMaterial({ map: MapTextures.container('#28558a'), roughness: 0.62, metalness: 0.35 });
      case 'container_yellow':
        return new THREE.MeshStandardMaterial({ map: MapTextures.container('#b58428'), roughness: 0.65, metalness: 0.3 });
      case 'container_green':
        return new THREE.MeshStandardMaterial({ map: MapTextures.container('#2e6b4a'), roughness: 0.65, metalness: 0.3 });
      case 'crate':
        return new THREE.MeshStandardMaterial({ map: MapTextures.crate(), roughness: 0.85, metalness: 0.05 });
      case 'pillar':
        return new THREE.MeshStandardMaterial({ map: MapTextures.concrete(1, 3, '#6b727d'), roughness: 0.9, metalness: 0.05 });
      default:
        return new THREE.MeshStandardMaterial({ map: MapTextures.concrete(2, 1, '#464d56'), roughness: 0.85, metalness: 0.12 });
    }
  }
});

// =============================================================================
// MAP 2: ARENA CYBERPUNK (Neon Sci-Fi)
// =============================================================================
registerMap({
  id: 'cyber',
  name: 'Arena Cyberpunk',
  tag: 'SCI-FI NEÓN',
  description: 'Suelo metálico reflectante, monolitos de neón cian/magenta y niebla futurista.',
  previewGradient: 'linear-gradient(135deg, #090c1a 0%, #1c1040 50%, #00d4ff 100%)',
  arenaSize: 64,
  skyColor: 0x070914,
  fogColor: 0x090b1a,
  fogNear: 12,
  fogFar: 66,
  ambientLight: { color: 0x5060a8, intensity: 0.65 },
  sunLight: { color: 0xaad4ff, intensity: 0.75, pos: [-18, 34, 14] },
  pointLights: [
    { color: 0x00f0ff, intensity: 2.0, distance: 30, pos: [0, 9, 0] },
    { color: 0xff0088, intensity: 1.8, distance: 28, pos: [-18, 7, -18] },
    { color: 0x00aaff, intensity: 1.8, distance: 28, pos: [18, 7, 18] },
    { color: 0x9933ff, intensity: 1.5, distance: 26, pos: [-18, 7, 18] },
    { color: 0x00ffaa, intensity: 1.5, distance: 26, pos: [18, 7, -18] }
  ],
  floorMaterial: () => new THREE.MeshStandardMaterial({
    map: MapTextures.cyberFloor(14, 14),
    roughness: 0.28,
    metalness: 0.65
  }),
  wallMaterial: () => new THREE.MeshStandardMaterial({
    map: MapTextures.cyberWall('#00f0ff', 10, 1),
    roughness: 0.35,
    metalness: 0.6
  }),
  spawns: {
    red:  [[-24, 1.8, -22], [-22, 1.8, -14], [-14, 1.8, -24], [-24, 1.8, -8]],
    blue: [[24, 1.8, 22],   [22, 1.8, 14],   [14, 1.8, 24],   [24, 1.8, 8]]
  },
  geometry: [
    // Central glowing reactor deck + step-ups
    { x: 0, y: 0, z: 0, w: 9, h: 1.8, d: 9, type: 'cyber_deck' },
    { x: 0, y: 1.8, z: 0, w: 2.2, h: 4.5, d: 2.2, type: 'neon_cyan' },
    { x: -5.5, y: 0, z: 0, w: 2, h: 0.9, d: 3.5, type: 'cyber_deck' },
    { x: 5.5,  y: 0, z: 0, w: 2, h: 0.9, d: 3.5, type: 'cyber_deck' },

    // Symmetrical neon monoliths
    { x: -13, y: 0, z: -12, w: 3.2, h: 6.5, d: 3.2, type: 'neon_magenta' },
    { x: 13,  y: 0, z: 12,  w: 3.2, h: 6.5, d: 3.2, type: 'neon_cyan' },
    { x: -13, y: 0, z: 12,  w: 3.2, h: 6.5, d: 3.2, type: 'neon_purple' },
    { x: 13,  y: 0, z: -12, w: 3.2, h: 6.5, d: 3.2, type: 'neon_purple' },

    // Low holographic cover barriers
    { x: -14, y: 0, z: 0, w: 1.2, h: 2.1, d: 9, type: 'holo_magenta' },
    { x: 14,  y: 0, z: 0, w: 1.2, h: 2.1, d: 9, type: 'holo_cyan' },
    { x: 0, y: 0, z: -16, w: 10, h: 2.2, d: 1.4, type: 'cyber_wall_m' },
    { x: 0, y: 0, z: 16,  w: 10, h: 2.2, d: 1.4, type: 'cyber_wall_c' },

    // Spawn shields
    { x: -20, y: 0, z: -19, w: 6.5, h: 2.5, d: 1.2, type: 'cyber_wall_m' },
    { x: 20,  y: 0, z: 19,  w: 6.5, h: 2.5, d: 1.2, type: 'cyber_wall_c' }
  ],
  materialFor(type) {
    switch (type) {
      case 'neon_cyan':
        return new THREE.MeshStandardMaterial({
          map: MapTextures.cyberWall('#00f0ff'),
          emissive: 0x007799,
          emissiveIntensity: 0.65,
          roughness: 0.25,
          metalness: 0.7
        });
      case 'neon_magenta':
        return new THREE.MeshStandardMaterial({
          map: MapTextures.cyberWall('#ff0088'),
          emissive: 0x880044,
          emissiveIntensity: 0.65,
          roughness: 0.25,
          metalness: 0.7
        });
      case 'neon_purple':
        return new THREE.MeshStandardMaterial({
          map: MapTextures.cyberWall('#aa44ff'),
          emissive: 0x441188,
          emissiveIntensity: 0.55,
          roughness: 0.25,
          metalness: 0.7
        });
      case 'holo_cyan':
        return new THREE.MeshStandardMaterial({
          color: 0x00d9ff,
          emissive: 0x0088aa,
          emissiveIntensity: 0.7,
          transparent: true,
          opacity: 0.72,
          roughness: 0.15,
          metalness: 0.4
        });
      case 'holo_magenta':
        return new THREE.MeshStandardMaterial({
          color: 0xff2a88,
          emissive: 0x990044,
          emissiveIntensity: 0.7,
          transparent: true,
          opacity: 0.72,
          roughness: 0.15,
          metalness: 0.4
        });
      case 'cyber_wall_m':
        return new THREE.MeshStandardMaterial({ map: MapTextures.cyberWall('#ff2a88'), roughness: 0.3, metalness: 0.65 });
      case 'cyber_wall_c':
        return new THREE.MeshStandardMaterial({ map: MapTextures.cyberWall('#00e5ff'), roughness: 0.3, metalness: 0.65 });
      default:
        return new THREE.MeshStandardMaterial({ map: MapTextures.cyberFloor(2, 2), roughness: 0.3, metalness: 0.7 });
    }
  }
});

// =============================================================================
// MAP 3: PUESTO DESIERTO (Sunlit Tactical Outpost — Dust-inspired!)
// =============================================================================
registerMap({
  id: 'outpost',
  name: 'Puesto Desierto',
  tag: 'LUZ SOLAR',
  description: 'Fortaleza de arenisca a plena luz del día con pasillos estrechos y cajas tácticas.',
  previewGradient: 'linear-gradient(135deg, #5da7db 0%, #e0b77b 55%, #8f6438 100%)',
  arenaSize: 64,
  skyColor: 0x7cb9e8,
  fogColor: 0xd8c39e,
  fogNear: 20,
  fogFar: 82,
  ambientLight: { color: 0xfff0d4, intensity: 0.85 },
  sunLight: { color: 0xfff3cc, intensity: 1.35, pos: [28, 42, 22] },
  pointLights: [],
  floorMaterial: () => new THREE.MeshStandardMaterial({
    map: MapTextures.sandGround(16, 16),
    roughness: 0.95,
    metalness: 0.02
  }),
  wallMaterial: () => new THREE.MeshStandardMaterial({
    map: MapTextures.sandstone(12, 2, '#c8a679'),
    roughness: 0.92,
    metalness: 0.02
  }),
  spawns: {
    red:  [[-24, 1.8, -24], [-24, 1.8, -14], [-15, 1.8, -24], [-22, 1.8, -6]],
    blue: [[24, 1.8, 24],   [24, 1.8, 14],   [15, 1.8, 24],   [22, 1.8, 6]]
  },
  geometry: [
    // Central sandstone archway / fort
    { x: 0, y: 0, z: -6, w: 12, h: 4.2, d: 2.2, type: 'sandstone' },
    { x: 0, y: 0, z: 6,  w: 12, h: 4.2, d: 2.2, type: 'sandstone' },
    { x: -5, y: 0, z: 0, w: 2.2, h: 4.2, d: 4.5, type: 'sandstone' },
    { x: 5,  y: 0, z: 0, w: 2.2, h: 4.2, d: 4.5, type: 'sandstone' },

    // Side buildings / cover walls
    { x: -16, y: 0, z: -8,  w: 5, h: 5.5, d: 8, type: 'sandstone_dark' },
    { x: 16,  y: 0, z: 8,   w: 5, h: 5.5, d: 8, type: 'sandstone_dark' },
    { x: -16, y: 0, z: 14,  w: 8, h: 3.5, d: 3, type: 'sandstone' },
    { x: 16,  y: 0, z: -14, w: 8, h: 3.5, d: 3, type: 'sandstone' },

    // Wooden supply crates (climbable!)
    { x: -9, y: 0, z: 0,  w: 2.4, h: 1.5, d: 2.4, type: 'crate' },
    { x: 9,  y: 0, z: 0,  w: 2.4, h: 1.5, d: 2.4, type: 'crate' },
    { x: 0,  y: 0, z: -15, w: 3.2, h: 2.0, d: 2.4, type: 'crate' },
    { x: 0,  y: 0, z: 15,  w: 3.2, h: 2.0, d: 2.4, type: 'crate' },

    // Spawn walls
    { x: -20, y: 0, z: -19, w: 6, h: 2.8, d: 1.4, type: 'sandstone_dark' },
    { x: 20,  y: 0, z: 19,  w: 6, h: 2.8, d: 1.4, type: 'sandstone_dark' }
  ],
  materialFor(type) {
    switch (type) {
      case 'crate':
        return new THREE.MeshStandardMaterial({ map: MapTextures.crate(), roughness: 0.88, metalness: 0.04 });
      case 'sandstone_dark':
        return new THREE.MeshStandardMaterial({ map: MapTextures.sandstone(2, 2, '#b08b5c'), roughness: 0.92, metalness: 0.02 });
      default:
        return new THREE.MeshStandardMaterial({ map: MapTextures.sandstone(2, 2, '#cca97a'), roughness: 0.92, metalness: 0.02 });
    }
  }
});

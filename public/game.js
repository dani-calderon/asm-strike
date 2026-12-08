// =============================================================================
// ASM-STRIKE 3D :: Three.js FPS Client + x86_64 Assembly Multiplayer Sync
// =============================================================================

(() => {
  // ---------------------------------------------------------------------------
  // Procedural Web Audio SFX (zero external audio files)
  // ---------------------------------------------------------------------------
  const SFX = {
    ctx: null,
    ensure() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) this.ctx = new AC();
      }
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    },
    shoot(volume = 0.22) {
      this.ensure();
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      // White noise burst
      const bufSize = this.ctx.sampleRate * 0.09;
      const buf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.25));
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = buf;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1100, now);
      filter.Q.value = 0.8;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

      noise.connect(filter).connect(gain).connect(this.ctx.destination);
      noise.start(now);

      // Low punch oscillator
      const osc = this.ctx.createOscillator();
      const oscGain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(150, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.07);
      oscGain.gain.setValueAtTime(volume * 0.9, now);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.connect(oscGain).connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.085);
    },
    hit(headshot = false) {
      this.ensure();
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = headshot ? 'sine' : 'square';
      osc.frequency.setValueAtTime(headshot ? 1480 : 880, now);
      osc.frequency.exponentialRampToValueAtTime(headshot ? 2100 : 420, now + 0.06);
      gain.gain.setValueAtTime(headshot ? 0.16 : 0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.075);
    },
    reload() {
      this.ensure();
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      [0, 0.25].forEach((offset, idx) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(idx === 0 ? 320 : 520, now + offset);
        gain.gain.setValueAtTime(0.08, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.08);
        osc.connect(gain).connect(this.ctx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + 0.09);
      });
    },
    hurt() {
      this.ensure();
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(120, now);
      osc.frequency.exponentialRampToValueAtTime(48, now + 0.14);
      gain.gain.setValueAtTime(0.24, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.16);
    }
  };

  // ---------------------------------------------------------------------------
  // DOM References
  // ---------------------------------------------------------------------------
  const canvas = document.getElementById('game-canvas');
  const lobbyEl = document.getElementById('lobby');
  const hudEl = document.getElementById('hud');
  const scoreboardEl = document.getElementById('scoreboard');
  const inputName = document.getElementById('input-name');
  const mapListEl = document.getElementById('map-list');
  const btnPlay = document.getElementById('btn-play');
  const damageVig = document.getElementById('damage-vignette');
  const respawnBanner = document.getElementById('respawn-banner');
  const respawnByEl = document.getElementById('respawn-by');
  const hitmarkerEl = document.getElementById('hitmarker');
  const killfeedEl = document.getElementById('killfeed');

  // ---------------------------------------------------------------------------
  // Game State
  // ---------------------------------------------------------------------------
  const state = {
    joined: false,
    locked: false,
    playerId: -1,
    name: 'Dani',
    team: 0, // 0 = Red, 1 = Blue
    mapId: 'bunker',
    botsPerTeam: 3,

    // Player physics
    pos: new THREE.Vector3(-22, 1.8, -22),
    vel: new THREE.Vector3(),
    yaw: 0,
    pitch: 0,
    onGround: false,
    hp: 100,
    alive: true,
    kills: 0,
    deaths: 0,

    // Weapon
    ammo: 30,
    maxAmmo: 30,
    reloading: false,
    reloadEnd: 0,
    firing: false,
    lastShot: 0,
    recoil: 0,
    bobTime: 0,

    // Match scores (server + local bots)
    serverRedScore: 0,
    serverBlueScore: 0,
    localRedBonus: 0,
    localBlueBonus: 0,
    pingMs: 0,
    serverReqs: 0,

    // Input
    keys: {}
  };

  // ---------------------------------------------------------------------------
  // Three.js Setup
  // ---------------------------------------------------------------------------
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(78, window.innerWidth / window.innerHeight, 0.1, 380);
  camera.rotation.order = 'YXZ';
  scene.add(camera);

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  // ---------------------------------------------------------------------------
  // First-Person 3D Tactical Carbine M4A1-ASM (with EOTech Sight, Bolt, Hands)
  // ---------------------------------------------------------------------------
  const weaponGroup = new THREE.Group();
  const gunAlloy   = new THREE.MeshStandardMaterial({ color: 0x2a303b, roughness: 0.32, metalness: 0.84 });
  const gunSteel   = new THREE.MeshStandardMaterial({ color: 0x161a21, roughness: 0.42, metalness: 0.78 });
  const gunPoly    = new THREE.MeshStandardMaterial({ color: 0x1c2026, roughness: 0.78, metalness: 0.15 });
  const gunTan     = new THREE.MeshStandardMaterial({ color: 0x5c5346, roughness: 0.72, metalness: 0.18 });
  const gloveMat   = new THREE.MeshStandardMaterial({ color: 0x191d22, roughness: 0.88, metalness: 0.08 });
  const sleeveMat  = new THREE.MeshStandardMaterial({ color: 0x2b3340, roughness: 0.85, metalness: 0.06 });
  const boltMat    = new THREE.MeshStandardMaterial({ color: 0x8b95a5, roughness: 0.25, metalness: 0.92 });
  const lensMat    = new THREE.MeshStandardMaterial({ color: 0x164a66, transparent: true, opacity: 0.26, roughness: 0.05, metalness: 0.9 });
  const reticleMat = new THREE.MeshBasicMaterial({ color: 0xff2e44 });
  const peqLedMat  = new THREE.MeshBasicMaterial({ color: 0x00ff88 });
  const brassMat   = new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.28, metalness: 0.9 });

  // Upper & lower receiver
  const upperRec = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.078, 0.34), gunAlloy);
  upperRec.position.set(0, 0.02, -0.10);
  weaponGroup.add(upperRec);

  const lowerRec = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.068, 0.28), gunPoly);
  lowerRec.position.set(0, -0.04, -0.11);
  weaponGroup.add(lowerRec);

  // Ejection port & animated bolt carrier
  const ejPort = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.026, 0.085), gunSteel);
  ejPort.position.set(0.036, 0.026, -0.11);
  weaponGroup.add(ejPort);

  const boltCarrier = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.022, 0.075), boltMat);
  boltCarrier.position.set(0.037, 0.026, -0.11);
  weaponGroup.add(boltCarrier);

  // Top Picatinny Rail notches
  const railBase = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.012, 0.56), gunSteel);
  railBase.position.set(0, 0.064, -0.22);
  weaponGroup.add(railBase);
  for (let i = 0; i < 14; i++) {
    const notch = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.006, 0.018), gunAlloy);
    notch.position.set(0, 0.071, 0.04 - i * 0.038);
    weaponGroup.add(notch);
  }

  // M-LOK Ventilated Handguard + Side Rail Panels
  const handguard = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.074, 0.30), gunSteel);
  handguard.position.set(0, 0.018, -0.41);
  weaponGroup.add(handguard);
  [-0.034, 0.034].forEach(sx => {
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.036, 0.22), gunTan);
    panel.position.set(sx, 0.018, -0.41);
    weaponGroup.add(panel);
  });

  // Angled Foregrip
  const foregrip = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.085, 0.045), gunPoly);
  foregrip.position.set(0, -0.055, -0.42);
  foregrip.rotation.x = 0.28;
  weaponGroup.add(foregrip);

  // Side PEQ-15 Tactical Laser Module
  const peqBox = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.028, 0.095), gunTan);
  peqBox.position.set(0.046, 0.038, -0.44);
  weaponGroup.add(peqBox);
  const peqLed = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.008, 0.008), peqLedMat);
  peqLed.position.set(0.068, 0.044, -0.42);
  weaponGroup.add(peqLed);

  // Heavy Fluted Barrel + Gas Block + Suppressor / Muzzle Brake
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.017, 0.28, 12), gunSteel);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.022, -0.62);
  weaponGroup.add(barrel);

  const muzzleBrake = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.10, 12), gunAlloy);
  muzzleBrake.rotation.x = Math.PI / 2;
  muzzleBrake.position.set(0, 0.022, -0.78);
  weaponGroup.add(muzzleBrake);

  // Front Iron Sight Post
  const frontSight = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.042, 0.022), gunSteel);
  frontSight.position.set(0, 0.082, -0.54);
  weaponGroup.add(frontSight);

  // Curved PMAG Magazine (animated during reload!)
  const magGroup = new THREE.Group();
  magGroup.position.set(0, -0.14, -0.20);
  const magTop = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.12, 0.082), gunTan);
  magTop.rotation.x = 0.12;
  magGroup.add(magTop);
  const magBot = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.11, 0.082), gunTan);
  magBot.position.set(0, -0.095, -0.022);
  magBot.rotation.x = 0.30;
  magGroup.add(magBot);
  weaponGroup.add(magGroup);

  // Ergonomic Pistol Grip & Stock
  const pistolGrip = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.14, 0.055), gunPoly);
  pistolGrip.position.set(0, -0.11, 0.02);
  pistolGrip.rotation.x = -0.34;
  weaponGroup.add(pistolGrip);

  const bufferTube = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.22, 10), gunSteel);
  bufferTube.rotation.x = Math.PI / 2;
  bufferTube.position.set(0, 0.015, 0.16);
  weaponGroup.add(bufferTube);

  // EOTech Holographic Red-Dot Sight (hollow window you actually aim through in ADS!)
  const sightBase = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.022, 0.11), gunSteel);
  sightBase.position.set(0, 0.082, -0.10);
  weaponGroup.add(sightBase);

  const hoodL = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.056, 0.075), gunAlloy);
  hoodL.position.set(-0.024, 0.118, -0.10);
  weaponGroup.add(hoodL);

  const hoodR = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.056, 0.075), gunAlloy);
  hoodR.position.set(0.024, 0.118, -0.10);
  weaponGroup.add(hoodR);

  const hoodTop = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.008, 0.075), gunAlloy);
  hoodTop.position.set(0, 0.148, -0.10);
  weaponGroup.add(hoodTop);

  const sightGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.042, 0.052), lensMat);
  sightGlass.position.set(0, 0.118, -0.10);
  weaponGroup.add(sightGlass);

  const holoDot = new THREE.Mesh(new THREE.CircleGeometry(0.0032, 10), reticleMat);
  holoDot.position.set(0, 0.118, -0.098);
  weaponGroup.add(holoDot);

  // First-Person Gloved Hands & Forearms
  const rightHand = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.09, 0.085), gloveMat);
  rightHand.position.set(0.01, -0.10, 0.03);
  rightHand.rotation.x = -0.3;
  weaponGroup.add(rightHand);

  const rightArm = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.056, 0.36, 10), sleeveMat);
  rightArm.position.set(0.11, -0.22, 0.22);
  rightArm.rotation.x = 1.05;
  rightArm.rotation.z = 0.35;
  weaponGroup.add(rightArm);

  const leftHand = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.075, 0.095), gloveMat);
  leftHand.position.set(-0.025, -0.048, -0.41);
  weaponGroup.add(leftHand);

  const leftArm = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.056, 0.48, 10), sleeveMat);
  leftArm.position.set(-0.18, -0.20, -0.20);
  leftArm.rotation.x = 1.18;
  leftArm.rotation.z = -0.58;
  weaponGroup.add(leftArm);

  // Multi-layered Star Muzzle Flash
  const muzzleFlash = new THREE.Group();
  muzzleFlash.position.set(0, 0.022, -0.86);
  const flashMat = new THREE.MeshBasicMaterial({ color: 0xffd97d, transparent: true, opacity: 0.92, side: THREE.DoubleSide });
  const flashCoreMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95 });
  for (let i = 0; i < 3; i++) {
    const fin = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.14), flashMat);
    fin.rotation.z = (i * Math.PI) / 3;
    muzzleFlash.add(fin);
  }
  const flashCore = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 6), flashCoreMat);
  muzzleFlash.add(flashCore);
  muzzleFlash.visible = false;
  weaponGroup.add(muzzleFlash);

  const muzzleLight = new THREE.PointLight(0xffb84d, 0, 10);
  muzzleLight.position.set(0, 0.04, -0.88);
  weaponGroup.add(muzzleLight);

  weaponGroup.position.set(0.24, -0.23, -0.36);
  camera.add(weaponGroup);

  // Ejected Brass Shell Casings
  const shells = [];
  function ejectShell() {
    const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.038, 6), brassMat);
    const portWorld = new THREE.Vector3();
    boltCarrier.getWorldPosition(portWorld);
    shell.position.copy(portWorld);

    const rightDir = new THREE.Vector3(Math.cos(state.yaw), 0.45 + Math.random() * 0.25, -Math.sin(state.yaw));
    const vel = rightDir.multiplyScalar(2.4 + Math.random() * 0.8);
    scene.add(shell);
    shells.push({ mesh: shell, vel, born: performance.now(), ttl: 950 });
  }

  function updateShells(dt, now) {
    for (let i = shells.length - 1; i >= 0; i--) {
      const s = shells[i];
      if (now - s.born >= s.ttl) {
        scene.remove(s.mesh);
        s.mesh.geometry.dispose();
        shells.splice(i, 1);
      } else {
        s.vel.y -= 11 * dt;
        s.mesh.position.addScaledVector(s.vel, dt);
        s.mesh.rotation.x += dt * 16;
        s.mesh.rotation.z += dt * 12;
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Dynamic Map Loader
  // ---------------------------------------------------------------------------
  const mapGroup = new THREE.Group();
  scene.add(mapGroup);
  let colliders = []; // { minX, maxX, minY, maxY, minZ, maxZ }
  let wallMeshes = [];
  let currentMapDef = null;

  function buildProp(p) {
    const g = new THREE.Group();
    if (p.kind === 'lamp') {
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14, 0.2, 10.5, 8),
        new THREE.MeshStandardMaterial({ color: 0x2d333d, roughness: 0.5, metalness: 0.7 })
      );
      pole.position.y = 5.25;
      pole.castShadow = true;
      g.add(pole);
      const head = new THREE.Mesh(
        new THREE.BoxGeometry(1.4, 0.35, 0.7),
        new THREE.MeshStandardMaterial({ color: 0xffefc2, emissive: 0xffd07a, emissiveIntensity: 1.5 })
      );
      head.position.set(0, 10.5, 0);
      g.add(head);
      g.position.set(p.x, 0, p.z);
    } else if (p.kind === 'barrel') {
      const drum = new THREE.Mesh(
        new THREE.CylinderGeometry(0.45, 0.45, 1.3, 14),
        new THREE.MeshStandardMaterial({ color: p.color || 0xc0392b, roughness: 0.48, metalness: 0.52 })
      );
      drum.position.y = 0.65;
      drum.castShadow = true;
      drum.receiveShadow = true;
      g.add(drum);
      g.position.set(p.x, 0, p.z);
      colliders.push({ minX: p.x - 0.5, maxX: p.x + 0.5, minY: 0, maxY: 1.3, minZ: p.z - 0.5, maxZ: p.z + 0.5 });
      wallMeshes.push(drum);
    } else if (p.kind === 'palm') {
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.38, 7.2, 8),
        new THREE.MeshStandardMaterial({ color: 0x7c5b3b, roughness: 0.92 })
      );
      trunk.position.y = 3.6;
      trunk.rotation.z = 0.06;
      trunk.castShadow = true;
      g.add(trunk);
      const leafMat = new THREE.MeshStandardMaterial({ color: 0x3b7a3e, roughness: 0.85, side: THREE.DoubleSide });
      for (let i = 0; i < 6; i++) {
        const frond = new THREE.Mesh(new THREE.ConeGeometry(0.85, 3.6, 5), leafMat);
        const ang = (i / 6) * Math.PI * 2;
        frond.position.set(Math.cos(ang) * 1.4, 7.1, Math.sin(ang) * 1.4);
        frond.rotation.z = -Math.cos(ang) * 1.15;
        frond.rotation.x = Math.sin(ang) * 1.15;
        frond.castShadow = true;
        g.add(frond);
      }
      g.position.set(p.x, 0, p.z);
      colliders.push({ minX: p.x - 0.4, maxX: p.x + 0.4, minY: 0, maxY: 7, minZ: p.z - 0.4, maxZ: p.z + 0.4 });
    } else if (p.kind === 'neon_ring') {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(2.6, 0.14, 10, 32),
        new THREE.MeshStandardMaterial({ color: p.color, emissive: p.color, emissiveIntensity: 1.4 })
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.set(p.x, p.y || 10, p.z);
      g.add(ring);
    }
    mapGroup.add(g);
  }

  function buildSkyline(cfg, arenaSize) {
    if (!cfg) return;
    const baseDist = arenaSize * 0.68;
    for (let i = 0; i < cfg.count; i++) {
      const ang = (i / cfg.count) * Math.PI * 2 + (i % 3) * 0.04;
      const dist = baseDist + 18 + (i % 4) * 14;
      const bw = 10 + ((i * 7) % 14);
      const bd = 10 + ((i * 11) % 14);
      const bh = cfg.minH + ((i * 17) % (cfg.maxH - cfg.minH));
      const bldg = new THREE.Mesh(
        new THREE.BoxGeometry(bw, bh, bd),
        new THREE.MeshStandardMaterial({ color: cfg.color, roughness: 0.7, metalness: 0.3 })
      );
      bldg.position.set(Math.cos(ang) * dist, bh / 2 - 4, Math.sin(ang) * dist);
      mapGroup.add(bldg);

      if (cfg.accent) {
        const stripColor = (cfg.accent2 && i % 2 === 1) ? cfg.accent2 : cfg.accent;
        const strip = new THREE.Mesh(
          new THREE.BoxGeometry(bw + 0.2, 0.7, bd + 0.2),
          new THREE.MeshBasicMaterial({ color: stripColor })
        );
        strip.position.set(bldg.position.x, bh - 6, bldg.position.z);
        mapGroup.add(strip);
      }
    }
  }

  function loadMap(mapId) {
    const def = window.ASM_MAPS[mapId] || window.ASM_MAPS.bunker;
    currentMapDef = def;
    state.mapId = def.id;

    // Clear previous map
    while (mapGroup.children.length > 0) {
      mapGroup.remove(mapGroup.children[0]);
    }
    colliders = [];
    wallMeshes = [];

    // Sky Dome & Fog
    if (def.skyTexture) {
      const skyGeo = new THREE.SphereGeometry(260, 28, 18);
      const skyMat = new THREE.MeshBasicMaterial({ map: def.skyTexture(), side: THREE.BackSide, fog: false });
      mapGroup.add(new THREE.Mesh(skyGeo, skyMat));
      scene.background = new THREE.Color(def.fogColor);
    } else {
      scene.background = new THREE.Color(def.skyColor || 0x101522);
    }
    scene.fog = new THREE.Fog(def.fogColor, def.fogNear, def.fogFar);

    // Hemisphere + Directional Sun + Point Lights
    if (def.hemiLight) {
      mapGroup.add(new THREE.HemisphereLight(def.hemiLight.sky, def.hemiLight.ground, def.hemiLight.intensity));
    } else if (def.ambientLight) {
      mapGroup.add(new THREE.AmbientLight(def.ambientLight.color, def.ambientLight.intensity));
    }

    const sun = new THREE.DirectionalLight(def.sunLight.color, def.sunLight.intensity);
    sun.position.set(...def.sunLight.pos);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 180;
    const d = def.arenaSize * 0.62;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0005;
    mapGroup.add(sun);

    (def.pointLights || []).forEach(pl => {
      const l = new THREE.PointLight(pl.color, pl.intensity, pl.distance);
      l.position.set(...pl.pos);
      mapGroup.add(l);
    });

    // Floor
    const s = def.arenaSize;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(s, s), def.floorMaterial());
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    mapGroup.add(floor);
    wallMeshes.push(floor);

    // Perimeter walls (low parapet for rooftop so city skyline is visible!)
    const wallH = def.lowPerimeterWall ? 2.1 : 10;
    const wallMat = def.wallMaterial();
    const perim = [
      { x: 0, z: -s / 2, w: s, d: 1.6 },
      { x: 0, z:  s / 2, w: s, d: 1.6 },
      { x: -s / 2, z: 0, w: 1.6, d: s },
      { x:  s / 2, z: 0, w: 1.6, d: s }
    ];
    perim.forEach(p => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(p.w, wallH, p.d), wallMat);
      m.position.set(p.x, wallH / 2, p.z);
      m.receiveShadow = true;
      mapGroup.add(m);
      wallMeshes.push(m);
      colliders.push({
        minX: p.x - p.w / 2, maxX: p.x + p.w / 2,
        minY: 0, maxY: 16, // Invisible boundary above parapet so players can't jump off rooftop
        minZ: p.z - p.d / 2, maxZ: p.z + p.d / 2
      });
    });

    // Map architecture blocks
    def.geometry.forEach(b => {
      const mat = def.materialFor(b.type);
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d), mat);
      mesh.position.set(b.x, b.y + b.h / 2, b.z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mapGroup.add(mesh);
      wallMeshes.push(mesh);
      colliders.push({
        minX: b.x - b.w / 2, maxX: b.x + b.w / 2,
        minY: b.y, maxY: b.y + b.h,
        minZ: b.z - b.d / 2, maxZ: b.z + b.d / 2
      });
    });

    // Decorative 3D props & 360 distant skyline
    (def.props || []).forEach(buildProp);
    buildSkyline(def.skyline, s);

    document.getElementById('hud-map-name').textContent = def.name.toUpperCase();
    document.getElementById('sb-map-label').textContent = def.name;

    document.querySelectorAll('.map-card').forEach(c => {
      c.classList.toggle('active', c.dataset.map === def.id);
    });
  }

  function getSpawnPoint(team) {
    const list = team === 0 ? currentMapDef.spawns.red : currentMapDef.spawns.blue;
    const pick = list[Math.floor(Math.random() * list.length)];
    return new THREE.Vector3(pick[0] + (Math.random() - 0.5) * 2, pick[1], pick[2] + (Math.random() - 0.5) * 2);
  }

  // ---------------------------------------------------------------------------
  // Soldier 3D Avatar Factory (for Remote Players & AI Bots)
  // ---------------------------------------------------------------------------
  function createSoldierMesh(team, name, entityRef) {
    const group = new THREE.Group();
    const teamColor = team === 0 ? 0xd93848 : 0x2584e8;
    const teamGlow  = team === 0 ? 0xff4757 : 0x00d9ff;

    const fatigueMat = new THREE.MeshStandardMaterial({ color: team === 0 ? 0x3b2c2e : 0x263242, roughness: 0.85, metalness: 0.08 });
    const armorMat   = new THREE.MeshStandardMaterial({ color: 0x1e242e, roughness: 0.52, metalness: 0.42 });
    const teamMat    = new THREE.MeshStandardMaterial({ color: teamColor, roughness: 0.42, metalness: 0.35 });
    const bootMat    = new THREE.MeshStandardMaterial({ color: 0x14171c, roughness: 0.72, metalness: 0.2 });
    const skinMat    = new THREE.MeshStandardMaterial({ color: 0x232730, roughness: 0.9, metalness: 0.05 }); // Tactical balaclava
    const visorMat   = new THREE.MeshStandardMaterial({ color: teamGlow, emissive: teamGlow, emissiveIntensity: 0.85, roughness: 0.15, metalness: 0.8 });
    const gunMat     = new THREE.MeshStandardMaterial({ color: 0x181c24, roughness: 0.4, metalness: 0.75 });

    const tagHit = (mesh, isHead = false) => {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData = { entity: entityRef, isHead };
      return mesh;
    };

    // --- Articulated Legs (pivoted at hip y = 0.86) ---
    function makeLeg(sideX) {
      const hip = new THREE.Group();
      hip.position.set(sideX, 0.86, 0);

      // Thigh
      const thigh = tagHit(new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.10, 0.42, 10), fatigueMat));
      thigh.position.set(0, -0.21, 0);
      hip.add(thigh);

      // Knee pad
      const knee = tagHit(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.16), armorMat));
      knee.position.set(0, -0.43, -0.04);
      hip.add(knee);

      // Shin
      const shin = tagHit(new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.085, 0.36, 10), fatigueMat));
      shin.position.set(0, -0.60, 0);
      hip.add(shin);

      // Tactical combat boot
      const boot = tagHit(new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.16, 0.30), bootMat));
      boot.position.set(0, -0.78, -0.05);
      hip.add(boot);

      return hip;
    }

    const leftLeg = makeLeg(-0.16);
    const rightLeg = makeLeg(0.16);
    group.add(leftLeg, rightLeg);

    // --- Pelvis & Utility Belt ---
    const pelvis = tagHit(new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.20, 0.28), fatigueMat));
    pelvis.position.set(0, 0.90, 0);
    group.add(pelvis);

    const belt = tagHit(new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.09, 0.32), armorMat));
    belt.position.set(0, 0.98, 0);
    group.add(belt);

    // Belt ammo pouches
    [-0.18, 0.18].forEach(px => {
      const pouch = tagHit(new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.13, 0.09), armorMat));
      pouch.position.set(px, 0.97, -0.18);
      group.add(pouch);
    });

    // --- Upper Torso & Armored Plate Carrier Vest ---
    const chest = tagHit(new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.21, 0.56, 12), fatigueMat));
    chest.scale.set(1.18, 1, 0.72);
    chest.position.set(0, 1.28, 0);
    group.add(chest);

    const vest = tagHit(new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.44, 0.34), armorMat));
    vest.position.set(0, 1.29, 0);
    group.add(vest);

    // Team-colored ballistic chest plate & back plate
    const frontPlate = tagHit(new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.30, 0.06), teamMat));
    frontPlate.position.set(0, 1.31, -0.17);
    group.add(frontPlate);

    // Tactical Backpack + Radio Antenna
    const pack = tagHit(new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.40, 0.18), armorMat));
    pack.position.set(0, 1.29, 0.24);
    group.add(pack);
    const packStripe = tagHit(new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.08, 0.03), teamMat));
    packStripe.position.set(0, 1.38, 0.34);
    group.add(packStripe);
    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.012, 0.45, 6), gunMat);
    antenna.position.set(-0.12, 1.65, 0.26);
    group.add(antenna);

    // --- Shoulders & Articulated Arms gripping Rifle ---
    const lShoulder = tagHit(new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), teamMat));
    lShoulder.position.set(-0.32, 1.44, 0);
    group.add(lShoulder);

    const rShoulder = tagHit(new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), teamMat));
    rShoulder.position.set(0.32, 1.44, 0);
    group.add(rShoulder);

    // Right arm (trigger arm)
    const rUpperArm = tagHit(new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.072, 0.34, 8), fatigueMat));
    rUpperArm.position.set(0.34, 1.28, -0.06);
    rUpperArm.rotation.x = 0.55;
    group.add(rUpperArm);

    const rForearm = tagHit(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.06, 0.32, 8), fatigueMat));
    rForearm.position.set(0.28, 1.18, -0.26);
    rForearm.rotation.x = 1.42;
    rForearm.rotation.z = 0.22;
    group.add(rForearm);

    // Left arm (supporting foregrip)
    const lUpperArm = tagHit(new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.072, 0.34, 8), fatigueMat));
    lUpperArm.position.set(-0.32, 1.28, -0.10);
    lUpperArm.rotation.x = 0.72;
    lUpperArm.rotation.z = -0.22;
    group.add(lUpperArm);

    const lForearm = tagHit(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.06, 0.36, 8), fatigueMat));
    lForearm.position.set(-0.10, 1.18, -0.34);
    lForearm.rotation.x = 1.48;
    lForearm.rotation.z = -0.68;
    group.add(lForearm);

    // --- Head, Balaclava, Combat Helmet, Ear-Pro & Glowing Tactical Goggles (HEADSHOT HITBOX) ---
    const neck = tagHit(new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.14, 10), skinMat), true);
    neck.position.set(0, 1.60, 0);
    group.add(neck);

    const head = tagHit(new THREE.Mesh(new THREE.SphereGeometry(0.18, 14, 12), skinMat), true);
    head.scale.set(0.95, 1.08, 1.02);
    head.position.set(0, 1.76, 0);
    group.add(head);

    // Rounded Tactical Combat Helmet
    const helmet = tagHit(new THREE.Mesh(new THREE.SphereGeometry(0.215, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), teamMat), true);
    helmet.position.set(0, 1.78, 0.01);
    group.add(helmet);

    // Helmet rim / NVG mount
    const nvgMount = tagHit(new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.07), armorMat), true);
    nvgMount.position.set(0, 1.88, -0.20);
    group.add(nvgMount);

    // Tactical Goggles / Visor
    const visor = tagHit(new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.09, 0.10), visorMat), true);
    visor.position.set(0, 1.78, -0.15);
    group.add(visor);

    // Comms Ear-Pro Headset
    [-0.19, 0.19].forEach(ex => {
      const ear = tagHit(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.05, 10), armorMat), true);
      ear.rotation.z = Math.PI / 2;
      ear.position.set(ex, 1.76, 0.01);
      group.add(ear);
    });

    // --- Detailed 3D Assault Rifle ---
    const rifle = new THREE.Group();
    rifle.position.set(0.18, 1.20, -0.34);
    const rBody = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.10, 0.46), gunMat);
    rifle.add(rBody);
    const rBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.36, 8), gunMat);
    rBarrel.rotation.x = Math.PI / 2;
    rBarrel.position.set(0, 0.015, -0.38);
    rifle.add(rBarrel);
    const rMag = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.18, 0.08), gunMat);
    rMag.position.set(0, -0.12, -0.05);
    rMag.rotation.x = 0.2;
    rifle.add(rMag);
    const rScope = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.16, 8), armorMat);
    rScope.rotation.x = Math.PI / 2;
    rScope.position.set(0, 0.08, 0.02);
    rifle.add(rScope);
    group.add(rifle);

    // --- Floating Nameplate + Live HP Bar ---
    const labelCanvas = document.createElement('canvas');
    labelCanvas.width = 256;
    labelCanvas.height = 72;
    const ctx = labelCanvas.getContext('2d');
    const spriteTex = new THREE.CanvasTexture(labelCanvas);

    function drawLabel(hpVal) {
      ctx.clearRect(0, 0, 256, 72);
      ctx.fillStyle = 'rgba(8, 12, 22, 0.78)';
      ctx.fillRect(14, 8, 228, 54);
      ctx.strokeStyle = team === 0 ? '#ff4757' : '#2e9bff';
      ctx.lineWidth = 3;
      ctx.strokeRect(14, 8, 228, 54);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 22px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(name, 128, 34);
      // HP bar background & fill
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillRect(28, 44, 200, 10);
      const pct = Math.max(0, Math.min(1, hpVal / 100));
      ctx.fillStyle = pct > 0.35 ? '#2ed573' : '#ff4757';
      ctx.fillRect(28, 44, Math.round(200 * pct), 10);
      spriteTex.needsUpdate = true;
    }
    drawLabel(100);

    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: spriteTex, depthTest: false }));
    sprite.position.set(0, 2.38, 0);
    sprite.scale.set(1.65, 0.46, 1);
    group.add(sprite);

    group.userData = { leftLeg, rightLeg, drawLabel, lastHp: 100 };
    return group;
  }

  // ---------------------------------------------------------------------------
  // Visual Effects (Bullet Tracers & Sparks)
  // ---------------------------------------------------------------------------
  const tracers = [];
  function spawnTracer(from, to, color = 0xffe082) {
    const geo = new THREE.BufferGeometry().setFromPoints([from, to]);
    const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9 });
    const line = new THREE.Line(geo, mat);
    scene.add(line);
    tracers.push({ line, born: performance.now(), ttl: 85 });
  }

  const sparks = [];
  function spawnImpactSpark(point, color = 0xffcf66) {
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 6, 6),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95 })
    );
    m.position.copy(point);
    scene.add(m);
    sparks.push({ mesh: m, born: performance.now(), ttl: 140 });
  }

  function updateTracers(now) {
    for (let i = tracers.length - 1; i >= 0; i--) {
      const t = tracers[i];
      const age = now - t.born;
      if (age >= t.ttl) {
        scene.remove(t.line);
        t.line.geometry.dispose();
        t.line.material.dispose();
        tracers.splice(i, 1);
      } else {
        t.line.material.opacity = 1 - age / t.ttl;
      }
    }
    for (let i = sparks.length - 1; i >= 0; i--) {
      const sp = sparks[i];
      const age = now - sp.born;
      if (age >= sp.ttl) {
        scene.remove(sp.mesh);
        sp.mesh.geometry.dispose();
        sp.mesh.material.dispose();
        sparks.splice(i, 1);
      } else {
        const s = 1 + (age / sp.ttl) * 1.4;
        sp.mesh.scale.set(s, s, s);
        sp.mesh.material.opacity = 1 - age / sp.ttl;
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Collision Helpers (with smooth 0.85m stair step-up!)
  // ---------------------------------------------------------------------------
  const PLAYER_RADIUS = 0.45;
  const PLAYER_EYE = 1.65;
  const STEP_HEIGHT = 0.85;

  function collidesXZ(x, yFeet, z) {
    const r = PLAYER_RADIUS;
    const headY = yFeet + 1.8;
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (headY <= c.minY + 0.05 || yFeet + STEP_HEIGHT >= c.maxY) continue;
      if (x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ) {
        return true;
      }
    }
    return false;
  }

  function getFloorHeightAt(x, yFeet, z) {
    let highest = 0;
    const r = PLAYER_RADIUS * 0.85;
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ) {
        if (c.maxY <= yFeet + STEP_HEIGHT && c.maxY > highest) {
          highest = c.maxY;
        }
      }
    }
    return highest;
  }

  // ---------------------------------------------------------------------------
  // AI Bots System (so solo play is an instant team firefight!)
  // ---------------------------------------------------------------------------
  let bots = [];
  const BOT_NAMES_RED  = ['Alpha-1', 'Viper', 'Kobra', 'Raptor', 'Phoenix'];
  const BOT_NAMES_BLUE = ['Bravo-1', 'Ghost', 'Falcon', 'Nova', 'Spectre'];

  function spawnBots() {
    bots.forEach(b => scene.remove(b.mesh));
    bots = [];
    if (state.botsPerTeam <= 0) return;

    for (let team = 0; team <= 1; team++) {
      for (let i = 0; i < state.botsPerTeam; i++) {
        const name = (team === 0 ? BOT_NAMES_RED : BOT_NAMES_BLUE)[i % 5];
        const bot = {
          isBot: true,
          id: `bot_${team}_${i}`,
          name,
          team,
          hp: 100,
          alive: true,
          kills: 0,
          deaths: 0,
          pos: getSpawnPoint(team),
          yaw: 0,
          dir: new THREE.Vector3(Math.random() - 0.5, 0, Math.random() - 0.5).normalize(),
          nextDecision: 0,
          lastShot: 0,
          respawnAt: 0,
          mesh: null
        };
        bot.pos.y = 0;
        bot.mesh = createSoldierMesh(team, name, bot);
        bot.mesh.position.copy(bot.pos);
        scene.add(bot.mesh);
        bots.push(bot);
      }
    }
  }

  const botRaycaster = new THREE.Raycaster();
  function hasLineOfSight(from, to) {
    const dir = new THREE.Vector3().subVectors(to, from);
    const dist = dir.length();
    if (dist < 0.1) return true;
    dir.divideScalar(dist);
    botRaycaster.set(from, dir);
    botRaycaster.far = dist;
    const hits = botRaycaster.intersectObjects(wallMeshes, false);
    return hits.length === 0;
  }

  function updateBots(dt, now) {
    for (const bot of bots) {
      if (!bot.alive) {
        if (now >= bot.respawnAt) {
          bot.alive = true;
          bot.hp = 100;
          if (bot.mesh.userData.drawLabel) bot.mesh.userData.drawLabel(100);
          const sp = getSpawnPoint(bot.team);
          bot.pos.set(sp.x, 0, sp.z);
          bot.mesh.visible = true;
        }
        continue;
      }

      // Find nearest enemy (player + opposite-team bots)
      let targetPos = null;
      let targetObj = null;
      let bestDist = 64;

      if (state.joined && state.alive && state.team !== bot.team) {
        const d = bot.pos.distanceTo(state.pos);
        if (d < bestDist) {
          bestDist = d;
          targetPos = new THREE.Vector3(state.pos.x, state.pos.y - 0.3, state.pos.z);
          targetObj = { isPlayer: true };
        }
      }

      for (const other of bots) {
        if (!other.alive || other.team === bot.team) continue;
        const d = bot.pos.distanceTo(other.pos);
        if (d < bestDist) {
          bestDist = d;
          targetPos = new THREE.Vector3(other.pos.x, other.pos.y + 1.2, other.pos.z);
          targetObj = other;
        }
      }

      const botEye = new THREE.Vector3(bot.pos.x, bot.pos.y + 1.5, bot.pos.z);
      const canSee = targetPos && hasLineOfSight(botEye, targetPos);

      if (canSee) {
        // Face target & strafe
        const dx = targetPos.x - bot.pos.x;
        const dz = targetPos.z - bot.pos.z;
        bot.yaw = Math.atan2(-dx, -dz);

        if (now > bot.nextDecision) {
          bot.nextDecision = now + 900 + Math.random() * 900;
          const strafe = new THREE.Vector3(-dz, 0, dx).normalize();
          if (Math.random() > 0.5) strafe.negate();
          bot.dir.copy(strafe);
        }

        // Fire periodically
        if (now - bot.lastShot > 650 + Math.random() * 450) {
          bot.lastShot = now;
          const spread = 0.08;
          const aim = targetPos.clone().add(new THREE.Vector3(
            (Math.random() - 0.5) * spread * bestDist,
            (Math.random() - 0.5) * spread * bestDist,
            (Math.random() - 0.5) * spread * bestDist
          ));
          spawnTracer(botEye, aim, bot.team === 0 ? 0xff6b7a : 0x5cc3ff);

          // Hit check with accuracy falloff
          const hitChance = Math.max(0.18, 0.52 - bestDist * 0.01);
          if (Math.random() < hitChance) {
            if (targetObj.isPlayer) {
              applyLocalPlayerDamage(14, bot.name, bot.team);
            } else if (targetObj.isBot) {
              damageBot(targetObj, 22, bot.name, bot.team, false, bot);
            }
          }
        }
      } else {
        // Patrol toward center / random direction
        if (now > bot.nextDecision) {
          bot.nextDecision = now + 1800 + Math.random() * 2000;
          const goal = new THREE.Vector3((Math.random() - 0.5) * 82, 0, (Math.random() - 0.5) * 82);
          bot.dir.subVectors(goal, bot.pos).setY(0).normalize();
        }
        bot.yaw = Math.atan2(-bot.dir.x, -bot.dir.z);
      }

      // Move bot with collision
      const speed = 4.6;
      const nx = bot.pos.x + bot.dir.x * speed * dt;
      const nz = bot.pos.z + bot.dir.z * speed * dt;
      if (!collidesXZ(nx, bot.pos.y, bot.pos.z)) {
        bot.pos.x = nx;
      } else {
        bot.dir.x = -bot.dir.x;
      }
      if (!collidesXZ(bot.pos.x, bot.pos.y, nz)) {
        bot.pos.z = nz;
      } else {
        bot.dir.z = -bot.dir.z;
      }

      bot.mesh.position.copy(bot.pos);
      bot.mesh.rotation.y = bot.yaw;
      const swing = Math.sin(now * 0.01) * 0.35;
      bot.mesh.userData.leftLeg.rotation.x = swing;
      bot.mesh.userData.rightLeg.rotation.x = -swing;
    }
  }

  function damageBot(bot, dmg, attackerName, attackerTeam, headshot, attackerBot = null) {
    if (!bot.alive) return;
    bot.hp = Math.max(0, bot.hp - dmg);
    if (bot.mesh.userData.drawLabel) bot.mesh.userData.drawLabel(bot.hp);
    if (bot.hp <= 0) {
      bot.alive = false;
      bot.hp = 0;
      bot.deaths++;
      bot.respawnAt = performance.now() + 3000;
      bot.mesh.visible = false;

      if (attackerBot) {
        attackerBot.kills++;
      } else {
        state.kills++;
      }
      if (attackerTeam === 0) state.localRedBonus++;
      else state.localBlueBonus++;

      addKillFeed(attackerName, attackerTeam, bot.name, bot.team, headshot);
      updateHUD();
    }
  }

  // ---------------------------------------------------------------------------
  // Remote Human Players (synced via x86_64 Assembly Server!)
  // ---------------------------------------------------------------------------
  const remotePlayers = new Map(); // id -> { id, team, name, hp, kills, deaths, mesh, targetPos, targetYaw }

  function syncRemotePlayers(parsedList) {
    const seen = new Set();
    for (const p of parsedList) {
      if (p.id === state.playerId) continue;
      seen.add(p.id);

      let rp = remotePlayers.get(p.id);
      if (!rp) {
        rp = {
          isRemote: true,
          id: p.id,
          team: p.team,
          name: p.name,
          hp: p.hp,
          kills: p.kills,
          deaths: p.deaths,
          targetPos: new THREE.Vector3(p.x, p.y - PLAYER_EYE, p.z),
          targetYaw: p.yaw,
          mesh: null
        };
        rp.mesh = createSoldierMesh(p.team, p.name, rp);
        rp.mesh.position.copy(rp.targetPos);
        scene.add(rp.mesh);
        remotePlayers.set(p.id, rp);
      } else {
        rp.hp = p.hp;
        rp.kills = p.kills;
        rp.deaths = p.deaths;
        rp.targetPos.set(p.x, Math.max(0, p.y - PLAYER_EYE), p.z);
        rp.targetYaw = p.yaw;
        rp.mesh.visible = p.alive === 1;
      }
    }

    // Remove disconnected players
    for (const [id, rp] of remotePlayers.entries()) {
      if (!seen.has(id)) {
        scene.remove(rp.mesh);
        remotePlayers.delete(id);
      }
    }
  }

  function interpolateRemotes(dt) {
    const alpha = Math.min(1, dt * 14);
    const now = performance.now();
    for (const rp of remotePlayers.values()) {
      const distMoved = rp.mesh.position.distanceTo(rp.targetPos);
      rp.mesh.position.lerp(rp.targetPos, alpha);
      rp.mesh.rotation.y = rp.targetYaw;
      if (rp.mesh.userData.drawLabel && rp.mesh.userData.lastHp !== rp.hp) {
        rp.mesh.userData.lastHp = rp.hp;
        rp.mesh.userData.drawLabel(rp.hp);
      }
      if (rp.mesh.userData.leftLeg) {
        const swing = distMoved > 0.03 ? Math.sin(now * 0.012) * 0.45 : 0;
        rp.mesh.userData.leftLeg.rotation.x += (swing - rp.mesh.userData.leftLeg.rotation.x) * 0.25;
        rp.mesh.userData.rightLeg.rotation.x += (-swing - rp.mesh.userData.rightLeg.rotation.x) * 0.25;
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Combat: Firing, Raycasting, Damage, Respawn
  // ---------------------------------------------------------------------------
  const shootRaycaster = new THREE.Raycaster();

  function fireWeapon(now) {
    if (!state.alive || state.reloading) return;
    if (now - state.lastShot < 115) return; // ~520 RPM
    if (state.ammo <= 0) {
      startReload(now);
      return;
    }

    state.lastShot = now;
    state.ammo--;
    state.recoil = state.aiming ? 0.048 : 0.075;
    SFX.shoot();
    ejectShell();

    muzzleFlash.visible = true;
    muzzleFlash.rotation.z = Math.random() * Math.PI * 2;
    muzzleLight.intensity = 5.2;
    setTimeout(() => {
      muzzleFlash.visible = false;
      muzzleLight.intensity = 0;
    }, 42);

    // Raycast from center of screen
    shootRaycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
    shootRaycaster.far = 120;

    // Collect enemy target meshes (traverse nested limbs/helmet!)
    const targetMeshes = [];
    for (const bot of bots) {
      if (bot.alive && bot.team !== state.team) {
        bot.mesh.traverse(ch => {
          if (ch.isMesh && ch.userData && ch.userData.entity) targetMeshes.push(ch);
        });
      }
    }
    for (const rp of remotePlayers.values()) {
      if (rp.mesh.visible && rp.team !== state.team) {
        rp.mesh.traverse(ch => {
          if (ch.isMesh && ch.userData && ch.userData.entity) targetMeshes.push(ch);
        });
      }
    }

    const wallHits = shootRaycaster.intersectObjects(wallMeshes, false);
    const enemyHits = shootRaycaster.intersectObjects(targetMeshes, false);

    const wallDist = wallHits.length > 0 ? wallHits[0].distance : 120;
    let endPoint = shootRaycaster.ray.origin.clone().addScaledVector(shootRaycaster.ray.direction, wallDist);

    if (enemyHits.length > 0 && enemyHits[0].distance < wallDist) {
      const hit = enemyHits[0];
      endPoint = hit.point;
      const { entity, isHead } = hit.object.userData;
      const dmg = isHead ? 68 : 34;

      showHitmarker(isHead);
      SFX.hit(isHead);
      spawnImpactSpark(endPoint, isHead ? 0xffd166 : 0xff4757);

      if (entity.isBot) {
        damageBot(entity, dmg, state.name, state.team, isHead);
      } else if (entity.isRemote) {
        // Send authoritative hit over persistent WebSocket to x86_64 Assembly Server!
        wsSend(`H|${entity.id}|${dmg}`);
      }
    }

    // Visual tracer from gun barrel
    const barrelWorld = new THREE.Vector3();
    muzzleFlash.getWorldPosition(barrelWorld);
    spawnTracer(barrelWorld, endPoint, 0xffe082);
    if (wallHits.length > 0 && !(enemyHits.length > 0 && enemyHits[0].distance < wallDist)) {
      spawnImpactSpark(endPoint, 0xffd266);
    }

    updateHUD();
    if (state.ammo === 0) startReload(now);
  }

  function startReload(now) {
    if (state.reloading || state.ammo === state.maxAmmo) return;
    state.reloading = true;
    state.reloadEnd = now + 1300;
    document.getElementById('reload-msg').classList.remove('hidden');
    SFX.reload();
  }

  function applyLocalPlayerDamage(dmg, attackerName, attackerTeam) {
    if (!state.alive) return;
    state.hp = Math.max(0, state.hp - dmg);
    SFX.hurt();
    damageVig.classList.add('flash');
    setTimeout(() => damageVig.classList.remove('flash'), 180);

    if (state.hp <= 0) {
      state.alive = false;
      state.deaths++;
      if (attackerTeam === 0) state.localRedBonus++;
      else state.localBlueBonus++;
      addKillFeed(attackerName, attackerTeam, state.name, state.team, false);

      respawnByEl.textContent = `Eliminado por ${attackerName} · Reapareciendo...`;
      respawnBanner.classList.remove('hidden');

      setTimeout(() => {
        respawnPlayer();
      }, 2400);
    }
    updateHUD();
  }

  function respawnPlayer() {
    const sp = getSpawnPoint(state.team);
    state.pos.copy(sp);
    state.vel.set(0, 0, 0);
    state.hp = 100;
    state.ammo = state.maxAmmo;
    state.reloading = false;
    state.alive = true;
    // Look toward arena center
    state.yaw = Math.atan2(-sp.x, -sp.z);
    state.pitch = 0;
    respawnBanner.classList.add('hidden');
    document.getElementById('reload-msg').classList.add('hidden');
    updateHUD();
  }

  // ---------------------------------------------------------------------------
  // HUD & Killfeed Helpers
  // ---------------------------------------------------------------------------
  let hitmarkerTimer = null;
  function showHitmarker(headshot) {
    hitmarkerEl.classList.add('active');
    hitmarkerEl.classList.toggle('headshot', headshot);
    clearTimeout(hitmarkerTimer);
    hitmarkerTimer = setTimeout(() => hitmarkerEl.classList.remove('active'), 120);
  }

  function addKillFeed(killer, kTeam, victim, vTeam, hs) {
    const el = document.createElement('div');
    el.className = 'kf-item';
    const kCls = kTeam === 0 ? 'kf-red' : 'kf-blue';
    const vCls = vTeam === 0 ? 'kf-red' : 'kf-blue';
    el.innerHTML = `<span class="${kCls}">${escapeHtml(killer)}</span> ▸ <span class="${vCls}">${escapeHtml(victim)}</span>${hs ? '<span class="kf-hs">HEADSHOT</span>' : ''}`;
    killfeedEl.prepend(el);
    while (killfeedEl.children.length > 5) killfeedEl.lastChild.remove();
    setTimeout(() => el.remove(), 5000);
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function updateHUD() {
    document.getElementById('hud-hp').textContent = state.hp;
    const bar = document.getElementById('hud-hp-bar');
    bar.style.width = `${state.hp}%`;
    bar.classList.toggle('low', state.hp <= 30);

    document.getElementById('hud-ammo').textContent = state.ammo;
    document.getElementById('score-red').textContent = state.serverRedScore + state.localRedBonus;
    document.getElementById('score-blue').textContent = state.serverBlueScore + state.localBlueBonus;

    const badge = document.getElementById('hud-team-badge');
    badge.textContent = state.team === 0 ? 'ROJO' : 'AZUL';
    badge.className = 'badge ' + (state.team === 0 ? 'red' : 'blue');
    document.getElementById('hud-player-name').textContent = state.name;

    document.getElementById('stat-reqs').textContent = state.serverReqs;
    document.getElementById('stat-ping').textContent = ws && ws.readyState === WebSocket.OPEN ? 'WS 20Hz' : 'OFFLINE';
    document.getElementById('stat-players').textContent = 1 + remotePlayers.size + bots.length;
  }

  function renderScoreboard() {
    const redRows = [];
    const blueRows = [];

    const all = [
      { name: state.name + ' (Tú)', team: state.team, kills: state.kills, deaths: state.deaths, me: true },
      ...Array.from(remotePlayers.values()).map(p => ({ name: p.name, team: p.team, kills: p.kills, deaths: p.deaths, me: false })),
      ...bots.map(b => ({ name: `${b.name} [BOT]`, team: b.team, kills: b.kills, deaths: b.deaths, me: false }))
    ];

    all.sort((a, b) => b.kills - a.kills);
    all.forEach(p => {
      const html = `<div class="sb-row ${p.me ? 'me' : ''}"><span>${escapeHtml(p.name)}</span><strong>${p.kills} / ${p.deaths}</strong></div>`;
      if (p.team === 0) redRows.push(html);
      else blueRows.push(html);
    });

    document.getElementById('sb-red-total').textContent = state.serverRedScore + state.localRedBonus;
    document.getElementById('sb-blue-total').textContent = state.serverBlueScore + state.localBlueBonus;
    document.getElementById('sb-red-list').innerHTML = redRows.join('');
    document.getElementById('sb-blue-list').innerHTML = blueRows.join('');
  }

  // ---------------------------------------------------------------------------
  // Persistent WebSocket Client (Zero HTTP Polling During Gameplay!)
  // ---------------------------------------------------------------------------
  let ws = null;
  let lastSentPos = '';

  function wsSend(msg) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(msg);
    }
  }

  function connectWebSocket() {
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    ws = new WebSocket(`${proto}//${location.host}/ws`);

    ws.onopen = () => {
      wsSend(`J|${state.team}|${state.name}`);
      wsSend(`M|${state.mapId}`);
      updateHUD();
    };

    ws.onmessage = (ev) => {
      const text = String(ev.data || '').trim();
      if (!text) return;

      const lines = text.split('\n');
      const parsedPlayers = [];
      let sawSnapshot = false;

      for (const line of lines) {
        const parts = line.split('|');
        const tag = parts[0];

        if (tag === 'ID') {
          state.playerId = Number(parts[1]);
          const srvMap = parts[2];
          if (srvMap && window.ASM_MAPS[srvMap] && srvMap !== state.mapId && !state.joined) {
            loadMap(srvMap);
          }
        } else if (tag === 'K') {
          // K|killerName|killerTeam|victimName|victimTeam
          addKillFeed(parts[1] || '?', Number(parts[2]) || 0, parts[3] || '?', Number(parts[4]) || 0, false);
        } else if (tag === 'META') {
          sawSnapshot = true;
          state.serverRedScore = Number(parts[1]) || 0;
          state.serverBlueScore = Number(parts[2]) || 0;
          state.serverReqs = Number(parts[3]) || 0;
          const srvMap = parts[5];
          if (srvMap && window.ASM_MAPS[srvMap] && srvMap !== state.mapId) {
            loadMap(srvMap);
            spawnBots();
            respawnPlayer();
          }
        } else if (tag === 'P') {
          const id = Number(parts[1]);
          const team = Number(parts[2]);
          const hp = Number(parts[3]);
          const kills = Number(parts[4]);
          const deaths = Number(parts[5]);
          const name = parts[6] || 'Soldier';
          const coords = (parts[7] || '0,2,0,0,0,1').split(',');

          if (id === state.playerId) {
            if (state.alive && hp < state.hp && hp > 0) {
              state.hp = hp;
              SFX.hurt();
              damageVig.classList.add('flash');
              setTimeout(() => damageVig.classList.remove('flash'), 180);
            }
            if (deaths > state.deaths) {
              state.deaths = deaths;
              respawnPlayer();
            }
            if (kills > state.kills) {
              state.kills = kills;
            }
          } else {
            parsedPlayers.push({
              id, team, hp, kills, deaths, name,
              x: Number(coords[0]) || 0,
              y: Number(coords[1]) || 2,
              z: Number(coords[2]) || 0,
              yaw: Number(coords[3]) || 0,
              pitch: Number(coords[4]) || 0,
              alive: Number(coords[5])
            });
          }
        }
      }

      if (sawSnapshot) {
        syncRemotePlayers(parsedPlayers);
        updateHUD();
      }
    };

    ws.onclose = () => {
      updateHUD();
      if (state.joined) {
        setTimeout(connectWebSocket, 1500);
      }
    };
  }

  // Send player position over the single open WebSocket at 20 Hz (only when changed!)
  setInterval(() => {
    if (!state.joined || !ws || ws.readyState !== WebSocket.OPEN) return;
    const msg = `S|${state.pos.x.toFixed(2)},${state.pos.y.toFixed(2)},${state.pos.z.toFixed(2)},${state.yaw.toFixed(2)},${state.pitch.toFixed(2)},${state.alive ? 1 : 0}`;
    if (msg !== lastSentPos) {
      lastSentPos = msg;
      ws.send(msg);
    }
  }, 50);

  // Lobby stats: gentle 5-second refresh ONLY while in lobby (never during match!)
  async function fetchLobbyStats() {
    if (state.joined) return;
    try {
      const res = await fetch('/api/stats');
      const txt = (await res.text()).trim();
      const [reqs, uptime, online, rScore, bScore] = txt.split('|');
      document.getElementById('lobby-reqs').textContent = reqs || '0';
      document.getElementById('lobby-uptime').textContent = `${uptime || 0}s`;
      document.getElementById('lobby-online').textContent = online || '0';
      state.serverReqs = Number(reqs) || 0;
      state.serverRedScore = Number(rScore) || 0;
      state.serverBlueScore = Number(bScore) || 0;
    } catch (_) {}
  }

  setInterval(fetchLobbyStats, 5000);

  // ---------------------------------------------------------------------------
  // Lobby UI Setup (dynamically reads window.ASM_MAPS!)
  // ---------------------------------------------------------------------------
  function buildMapSelector() {
    mapListEl.innerHTML = '';
    Object.values(window.ASM_MAPS).forEach(m => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `map-card ${m.id === state.mapId ? 'active' : ''}`;
      btn.dataset.map = m.id;
      btn.innerHTML = `
        <div class="map-thumb" style="background: ${m.previewGradient};"></div>
        <div class="map-info">
          <div class="map-title-row">
            <strong>${m.name}</strong>
            <span class="map-tag">${m.tag}</span>
          </div>
          <div class="map-desc">${m.description}</div>
        </div>
      `;
      btn.addEventListener('click', () => {
        loadMap(m.id);
        wsSend(`M|${m.id}`);
      });
      mapListEl.appendChild(btn);
    });
  }

  document.querySelectorAll('.team-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.team-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.team = Number(btn.dataset.team);
    });
  });

  document.querySelectorAll('.bot-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.bot-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.botsPerTeam = Number(btn.dataset.bots);
    });
  });

  btnPlay.addEventListener('click', () => {
    SFX.ensure();
    const rawName = (inputName.value || 'Soldier').trim().replace(/[|\r\n]/g, '').slice(0, 14) || 'Soldier';
    state.name = rawName;

    state.joined = true;
    if (ws && ws.readyState === WebSocket.OPEN) {
      wsSend(`J|${state.team}|${state.name}`);
      wsSend(`M|${state.mapId}`);
    } else {
      connectWebSocket();
    }

    loadMap(state.mapId);
    spawnBots();
    respawnPlayer();

    lobbyEl.classList.add('hidden');
    hudEl.classList.remove('hidden');
    canvas.requestPointerLock();
  });

  // ---------------------------------------------------------------------------
  // Pointer Lock & Keyboard / Mouse Controls
  // ---------------------------------------------------------------------------
  document.addEventListener('pointerlockchange', () => {
    state.locked = document.pointerLockElement === canvas;
    if (!state.locked && state.joined) {
      state.firing = false;
      lobbyEl.classList.remove('hidden');
      btnPlay.textContent = 'VOLVER AL COMBATE';
    } else if (state.locked) {
      lobbyEl.classList.add('hidden');
    }
  });

  document.addEventListener('contextmenu', e => e.preventDefault());

  document.addEventListener('mousemove', e => {
    if (!state.locked || !state.alive) return;
    const sens = state.aiming ? 0.0012 : 0.0022;
    state.yaw -= e.movementX * sens;
    state.pitch -= e.movementY * sens;
    state.pitch = Math.max(-Math.PI / 2 + 0.05, Math.min(Math.PI / 2 - 0.05, state.pitch));
  });

  document.addEventListener('mousedown', e => {
    if (!state.locked) return;
    if (e.button === 0) {
      state.firing = true;
      fireWeapon(performance.now());
    } else if (e.button === 2) {
      state.aiming = true;
    }
  });

  document.addEventListener('mouseup', e => {
    if (e.button === 0) state.firing = false;
    if (e.button === 2) state.aiming = false;
  });

  document.addEventListener('keydown', e => {
    state.keys[e.code] = true;
    if (e.code === 'KeyR' && state.locked) startReload(performance.now());
    if (e.code === 'Tab' && state.joined) {
      e.preventDefault();
      renderScoreboard();
      scoreboardEl.classList.remove('hidden');
    }
  });

  document.addEventListener('keyup', e => {
    state.keys[e.code] = false;
    if (e.code === 'Tab') {
      scoreboardEl.classList.add('hidden');
    }
  });

  // ---------------------------------------------------------------------------
  // Main 60 FPS Game Loop
  // ---------------------------------------------------------------------------
  let lastTime = performance.now();
  let lobbyOrbitAngle = 0;

  function tick(now) {
    requestAnimationFrame(tick);
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    if (!state.joined || !state.locked) {
      // Cinematic orbit camera over the 104x104 3D map while in lobby!
      lobbyOrbitAngle += dt * 0.14;
      camera.fov = 74;
      camera.updateProjectionMatrix();
      camera.position.set(
        Math.cos(lobbyOrbitAngle) * 38,
        22,
        Math.sin(lobbyOrbitAngle) * 38
      );
      camera.lookAt(0, 3, 0);
      weaponGroup.visible = false;
      renderer.render(scene, camera);
      return;
    }

    weaponGroup.visible = true;

    // Reload finish check
    if (state.reloading && now >= state.reloadEnd) {
      state.reloading = false;
      state.ammo = state.maxAmmo;
      document.getElementById('reload-msg').classList.add('hidden');
      updateHUD();
    }

    // Automatic firing
    if (state.firing) fireWeapon(now);

    // Player movement
    if (state.alive) {
      const forward = new THREE.Vector3(-Math.sin(state.yaw), 0, -Math.cos(state.yaw));
      const right   = new THREE.Vector3(Math.cos(state.yaw), 0, -Math.sin(state.yaw));
      const move = new THREE.Vector3();

      if (state.keys['KeyW']) move.add(forward);
      if (state.keys['KeyS']) move.sub(forward);
      if (state.keys['KeyD']) move.add(right);
      if (state.keys['KeyA']) move.sub(right);

      const sprinting = state.keys['ShiftLeft'] || state.keys['ShiftRight'];
      const speed = sprinting ? 10.5 : 7.2;

      if (move.lengthSq() > 0) {
        move.normalize().multiplyScalar(speed * dt);
        state.bobTime += dt * (sprinting ? 13 : 9);
      }

      const feetY = state.pos.y - PLAYER_EYE;
      if (!collidesXZ(state.pos.x + move.x, feetY, state.pos.z)) {
        state.pos.x += move.x;
      }
      if (!collidesXZ(state.pos.x, feetY, state.pos.z + move.z)) {
        state.pos.z += move.z;
      }

      // Gravity & Jumping
      if (state.keys['Space'] && state.onGround) {
        state.vel.y = 7.4;
        state.onGround = false;
      }
      state.vel.y -= 20 * dt;
      state.pos.y += state.vel.y * dt;

      const floorY = getFloorHeightAt(state.pos.x, state.pos.y - PLAYER_EYE, state.pos.z);
      if (state.pos.y - PLAYER_EYE <= floorY) {
        state.pos.y = floorY + PLAYER_EYE;
        state.vel.y = 0;
        state.onGround = true;
      } else {
        state.onGround = false;
      }
    }

    // Camera & ADS zoom + weapon animation
    const targetFov = state.aiming ? 52 : 78;
    if (Math.abs(camera.fov - targetFov) > 0.1) {
      camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 14);
      camera.updateProjectionMatrix();
    }

    camera.position.copy(state.pos);
    camera.rotation.y = state.yaw;
    camera.rotation.x = state.pitch + state.recoil * (state.aiming ? 0.25 : 0.45);

    state.recoil = Math.max(0, state.recoil - dt * 0.55);
    const bobScale = state.aiming ? 0.25 : 1.0;
    const bobX = Math.cos(state.bobTime) * 0.012 * bobScale;
    const bobY = Math.abs(Math.sin(state.bobTime)) * 0.014 * bobScale;
    const reloadTilt = state.reloading ? -0.45 : 0;

    const targetGunX = state.aiming ? 0.0 : 0.24;
    const targetGunY = state.aiming ? -0.118 : -0.23;
    const targetGunZ = state.aiming ? -0.24 : -0.36;

    weaponGroup.position.x += (targetGunX + bobX - weaponGroup.position.x) * Math.min(1, dt * 16);
    weaponGroup.position.y += (targetGunY - bobY + (state.reloading ? -0.05 : 0) - weaponGroup.position.y) * Math.min(1, dt * 16);
    weaponGroup.position.z += (targetGunZ + state.recoil - weaponGroup.position.z) * Math.min(1, dt * 16);
    weaponGroup.rotation.x = state.recoil * (state.aiming ? 0.8 : 1.4) + reloadTilt;

    // Animated bolt carrier kickback on each shot
    boltCarrier.position.z = -0.11 + state.recoil * 0.9;

    // Animated magazine drop & snap back during reload
    const targetMagY = state.reloading ? -0.34 : -0.14;
    magGroup.position.y += (targetMagY - magGroup.position.y) * Math.min(1, dt * 10);

    // Update bots, remote players, tracers & brass shells
    updateBots(dt, now);
    interpolateRemotes(dt);
    updateTracers(now);
    updateShells(dt, now);

    renderer.render(scene, camera);
  }

  // ---------------------------------------------------------------------------
  // Init
  // ---------------------------------------------------------------------------
  buildMapSelector();
  loadMap('bunker');
  fetchLobbyStats();
  requestAnimationFrame(tick);
})();

const canvas = document.getElementById("game");
    const ctx = canvas.getContext("2d");
    const W = 1280;
    const H = 720;
    const GROUND_Y = 592;
    const ZONE_WIDTH = 2200; // Every 2200px seamlessly advances to the next level!

    // -------------------------------------------------------------------------
    // Web Audio API
    // -------------------------------------------------------------------------
    let audioCtx = null;
    let chalkSlideBuffer = null;
    let chalkSlideLoading = false;
    let slideCooldown = 0;
    let musicMuted = false;
    let musicStep = 0;
    let musicTimer = 0;

    function initAudio() {
      if (!audioCtx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) audioCtx = new AC();
      }
      if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
      if (audioCtx && !chalkSlideBuffer && !chalkSlideLoading) {
        chalkSlideLoading = true;
        fetch("chalk_slide.mp3")
          .then(r => r.arrayBuffer())
          .then(buf => audioCtx.decodeAudioData(buf))
          .then(decoded => { chalkSlideBuffer = decoded; })
          .catch(() => {});
      }
    }

    function playChalkSlide(vol = 0.24) {
      if (!audioCtx || !chalkSlideBuffer || musicMuted) return;
      const src = audioCtx.createBufferSource();
      src.buffer = chalkSlideBuffer;
      src.playbackRate.value = 0.95 + Math.random() * 0.14;
      const g = audioCtx.createGain();
      g.gain.setValueAtTime(vol, audioCtx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.34);
      src.connect(g);
      g.connect(audioCtx.destination);
      const offset = Math.random() * Math.max(0, chalkSlideBuffer.duration - 0.4);
      src.start(0, offset, 0.35);
    }

    function playNote(freq, dur, type = "triangle", vol = 0.05, slideTo = null) {
      if (!audioCtx || musicMuted) return;
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + dur);
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + dur);
    }

    function playNoiseBurst(dur, vol, hpFreq) {
      if (!audioCtx) return;
      const now = audioCtx.currentTime;
      const len = Math.floor(audioCtx.sampleRate * dur);
      const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 1.3);
      const src = audioCtx.createBufferSource();
      src.buffer = buf;
      const hp = audioCtx.createBiquadFilter();
      hp.type = "bandpass";
      hp.frequency.value = hpFreq;
      hp.Q.value = 0.8;
      const g = audioCtx.createGain();
      g.gain.setValueAtTime(vol, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + dur);
      src.connect(hp);
      hp.connect(g);
      g.connect(audioCtx.destination);
      src.start(now);
    }

    function playSFX(kind) {
      if (!audioCtx) return;
      const now = audioCtx.currentTime;
      if (kind.startsWith("shoot_")) {
        const freqMap = { shoot_white: 540, shoot_yellow: 720, shoot_pink: 440, shoot_fire: 300, shoot_green: 880, shoot_purple: 220 };
        const osc = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        osc.type = kind === "shoot_green" ? "sawtooth" : "triangle";
        osc.frequency.setValueAtTime(freqMap[kind] || 520, now);
        osc.frequency.exponentialRampToValueAtTime(140, now + 0.1);
        g.gain.setValueAtTime(0.1, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
        osc.connect(g);
        g.connect(audioCtx.destination);
        osc.start(now);
        osc.stop(now + 0.1);
        playNoiseBurst(0.055, 0.06, 1700);
      } else if (kind === "jump") {
        playNote(240, 0.11, "sine", 0.09, 520);
      } else if (kind === "dash") {
        playNoiseBurst(0.18, 0.14, 700);
      } else if (kind === "pickup" || kind === "level_up") {
        playNote(523, 0.1, "triangle", 0.1);
        setTimeout(() => playNote(659, 0.12, "triangle", 0.1), 65);
        setTimeout(() => playNote(784, 0.18, "triangle", 0.11), 130);
      } else if (kind === "eraser_sweep") {
        playNoiseBurst(0.32, 0.12, 350);
      } else if (kind === "hit") {
        playNoiseBurst(0.14, 0.13, 240);
        playNote(140, 0.15, "square", 0.09, 55);
      }
    }

    const bassPattern = [110, 0, 110, 130.8, 146.8, 0, 164.8, 146.8, 110, 0, 110, 196, 164.8, 146.8, 130.8, 98];
    const leadPattern = [440, 0, 523.2, 587.3, 659.2, 0, 587.3, 523.2, 440, 523.2, 659.2, 0, 784, 659.2, 587.3, 523.2];
    function stepMusic(dt) {
      if (!audioCtx || musicMuted || state !== "playing") return;
      musicTimer += dt;
      const stepLen = activeBoss ? 0.135 : 0.165;
      if (musicTimer >= stepLen) {
        musicTimer -= stepLen;
        const idx = musicStep % 16;
        const b = bassPattern[idx];
        const l = leadPattern[idx];
        if (b) playNote(b, 0.11, "triangle", 0.04);
        if (l && (musicStep % 32 >= 16 || idx % 2 === 0)) {
          playNote(l * (activeBoss ? 1.122 : 1), 0.1, "sine", 0.028);
        }
        if (idx % 4 === 0) playNoiseBurst(0.03, 0.02, 2200);
        musicStep++;
      }
    }

    // -------------------------------------------------------------------------
    // Chalk Brush Stamps & Procedural Chalkboard
    // -------------------------------------------------------------------------
    function makeChalkBrush(rgb) {
      const c = document.createElement("canvas");
      c.width = 16;
      c.height = 16;
      const x = c.getContext("2d");
      for (let i = 0; i < 48; i++) {
        const px = 8 + (Math.random() - 0.5) * 11;
        const py = 8 + (Math.random() - 0.5) * 11;
        const r = 0.6 + Math.random() * 1.4;
        x.fillStyle = `rgba(${rgb},${0.22 + Math.random() * 0.55})`;
        x.beginPath();
        x.arc(px, py, r, 0, Math.PI * 2);
        x.fill();
      }
      return c;
    }

    const brushes = {
      white: makeChalkBrush("243,246,240"),
      soft: makeChalkBrush("210,220,212"),
      yellow: makeChalkBrush("255,228,94"),
      blue: makeChalkBrush("86,214,255"),
      pink: makeChalkBrush("255,94,168"),
      orange: makeChalkBrush("255,123,59"),
      red: makeChalkBrush("255,75,75"),
      green: makeChalkBrush("108,255,141"),
      purple: makeChalkBrush("199,125,255")
    };

    const bgCanvas = document.createElement("canvas");
    bgCanvas.width = W;
    bgCanvas.height = H;
    const bctx = bgCanvas.getContext("2d");

    (function buildChalkboard() {
      const grad = bctx.createRadialGradient(W * 0.5, H * 0.48, 90, W * 0.5, H * 0.5, W * 0.8);
      grad.addColorStop(0, "#1d3028");
      grad.addColorStop(0.55, "#15231d");
      grad.addColorStop(1, "#0d1713");
      bctx.fillStyle = grad;
      bctx.fillRect(0, 0, W, H);

      for (let s = 0; s < 7; s++) {
        const yBase = 110 + s * 75 + (Math.random() - 0.5) * 40;
        const amp = 45 + Math.random() * 70;
        for (let b = -18; b <= 18; b += 3) {
          bctx.save();
          bctx.strokeStyle = `rgba(225,235,228,${0.015 + Math.random() * 0.022})`;
          bctx.lineWidth = 2 + Math.random() * 2;
          bctx.beginPath();
          for (let x = 0; x <= W; x += 40) {
            const y = yBase + b + Math.sin(x * 0.0045 + s) * amp;
            if (x === 0) bctx.moveTo(x, y);
            else bctx.lineTo(x, y);
          }
          bctx.stroke();
          bctx.restore();
        }
      }

      const img = bctx.getImageData(0, 0, W, H);
      const d = img.data;
      for (let i = 0; i < d.length; i += 4) {
        const n = (Math.random() - 0.5) * 16;
        d[i] = Math.max(0, Math.min(255, d[i] + n));
        d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
        d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
      }
      bctx.putImageData(img, 0, 0);
    })();

    let boilTick = 0;
    function hash(n) {
      const x = Math.sin(n * 127.1 + boilTick * 311.7) * 43758.5453;
      return x - Math.floor(x);
    }

    function chalkStroke(x1, y1, x2, y2, brushKey = "white", thickness = 1, jitter = 1.4, seed = 1) {
      const br = brushes[brushKey] || brushes.white;
      const dist = Math.hypot(x2 - x1, y2 - y1);
      const step = Math.max(3, 5 * thickness);
      const count = Math.max(2, Math.ceil(dist / step));
      const sz = 11 * thickness;
      for (let i = 0; i <= count; i++) {
        const t = i / count;
        const jx = (hash(seed + i * 3.1) - 0.5) * jitter;
        const jy = (hash(seed + i * 7.3) - 0.5) * jitter;
        const px = x1 + (x2 - x1) * t + jx - sz * 0.5;
        const py = y1 + (y2 - y1) * t + jy - sz * 0.5;
        ctx.drawImage(br, px, py, sz, sz);
      }
    }

    function chalkCircle(cx, cy, r, brushKey = "white", thickness = 0.9, seed = 10) {
      const segs = Math.max(10, Math.floor(r * 0.65));
      for (let i = 0; i < segs; i++) {
        const a1 = (i / segs) * Math.PI * 2;
        const a2 = ((i + 1) / segs) * Math.PI * 2;
        const r1 = r + (hash(seed + i) - 0.5) * 1.8;
        const r2 = r + (hash(seed + i + 1) - 0.5) * 1.8;
        chalkStroke(
          cx + Math.cos(a1) * r1, cy + Math.sin(a1) * r1,
          cx + Math.cos(a2) * r2, cy + Math.sin(a2) * r2,
          brushKey, thickness, 0.8, seed + i
        );
      }
    }

    function chalkRect(x, y, w, h, brushKey = "white", thickness = 0.9, dashed = false, seed = 20) {
      if (!dashed) {
        chalkStroke(x, y, x + w, y, brushKey, thickness, 1.2, seed);
        chalkStroke(x + w, y, x + w, y + h, brushKey, thickness, 1.2, seed + 11);
        chalkStroke(x + w, y + h, x, y + h, brushKey, thickness, 1.2, seed + 22);
        chalkStroke(x, y + h, x, y, brushKey, thickness, 1.2, seed + 33);
      } else {
        ctx.save();
        ctx.strokeStyle = brushKey === "white" ? "rgba(245,248,242,0.85)" : "rgba(245,248,242,0.45)";
        ctx.lineWidth = 2.5;
        ctx.setLineDash([7, 5]);
        ctx.strokeRect(x, y, w, h);
        ctx.restore();
      }
    }

    function chalkFillHatch(x, y, w, h, brushKey = "soft", step = 8, seed = 50) {
      for (let yy = y + 4; yy < y + h - 2; yy += step) {
        chalkStroke(x + 4, yy, x + w - 4, yy + (hash(seed + yy) - 0.5) * 4, brushKey, 0.85, 1.5, seed + yy);
      }
    }

    function chalkText(text, x, y, size = 28, color = "#f3f6f0", align = "left", alpha = 0.95) {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      ctx.font = `bold ${size}px "Chalkboard SE", "Comic Sans MS", cursive`;
      ctx.textAlign = align;
      ctx.textBaseline = "middle";
      ctx.shadowColor = "rgba(255,255,255,0.28)";
      ctx.shadowBlur = 4;
      ctx.fillText(text, x, y);
      ctx.restore();
    }

    // -------------------------------------------------------------------------
    // 6 Chalk Guns
    // -------------------------------------------------------------------------
    const GUNS = [
      { id: "white", name: "Chalk Pistol", hex: "#f3f6f0", brush: "white", cd: 0.22 },
      { id: "yellow", name: "Lightning Bolt", hex: "#ffe45e", brush: "yellow", cd: 0.20 },
      { id: "pink", name: "Spread Shotgun", hex: "#ff5ea8", brush: "pink", cd: 0.36 },
      { id: "fire", name: "Fireball", hex: "#ff7b3b", brush: "orange", cd: 0.40 },
      { id: "green", name: "Laser Ruler", hex: "#6cff8d", brush: "green", cd: 0.30 },
      { id: "purple", name: "Void Cannon", hex: "#c77dff", brush: "purple", cd: 0.48 }
    ];

    const ZONE_THEMES = [
      "First Bell", "Boo Hall", "Fire Clouds", "Horned Quiz", "DEMON BOSS",
      "Chalk Storm", "Inferno Math", "Bat Alley", "Void Lab", "RUBOUT BOSS"
    ];
    const DOODLES = [
      // Math
      "a² + b² = c²",
      "x = (-b ± √(b²-4ac)) / 2a",
      "sin²θ + cos²θ = 1",
      "e^(iπ) + 1 = 0",
      "∫ xⁿ dx = xⁿ⁺¹/(n+1) + C",
      // Physics
      "E = mc²",
      "F = G(m₁m₂) / r²",
      "V = I · R",
      "KE = ½mv²",
      "λ = h / (mv)",
      "v = u + at",
      // Chemistry
      "PV = nRT",
      "pH = -log[H⁺]",
      "ΔG = ΔH - TΔS",
      "6CO₂ + 6H₂O → C₆H₁₂O₆ + 6O₂",
      "2H₂ + O₂ → 2H₂O"
    ];

    // Live Ad Cache (fetches from GitHub when online, works offline from cache)
    const AD_FEED_URL = "https://raw.githubusercontent.com/asitpurohit/chromegame/main/ads.json";
    const DEFAULT_ADS = [
      { brand: "metamotion.in", tagline: "MetaMotion — A Superintelligent (SI) Network for Students", url: "https://metamotion.in", color: "#56d6ff" }
    ];
    let cachedAds = JSON.parse(localStorage.getItem("rubout_ads") || "null") || DEFAULT_ADS;
    let activeAdIdx = 0;

    async function syncLiveAds() {
      if (typeof chrome !== "undefined" && chrome.storage?.local) {
        chrome.storage.local.get(["rubout_ads"], (res) => {
          if (Array.isArray(res?.rubout_ads) && res.rubout_ads.length > 0) {
            cachedAds = res.rubout_ads;
            localStorage.setItem("rubout_ads", JSON.stringify(cachedAds));
            refreshAdCard();
          }
        });
      }
      if (!AD_FEED_URL || !navigator.onLine) return;
      try {
        const res = await fetch(AD_FEED_URL, { cache: "no-store" });
        const data = await res.json();
        if (Array.isArray(data.ads) && data.ads.length > 0) {
          cachedAds = data.ads;
          localStorage.setItem("rubout_ads", JSON.stringify(cachedAds));
          if (typeof chrome !== "undefined" && chrome.storage?.local) {
            chrome.storage.local.set({ rubout_ads: cachedAds });
          }
          refreshAdCard();
        }
      } catch (_) {}
    }

    function refreshAdCard() {
      const ad = cachedAds[activeAdIdx % cachedAds.length];
      if (!ad) return;
      const tEl = document.getElementById("adTagline");
      const bEl = document.getElementById("adBrand");
      if (tEl) tEl.textContent = ad.tagline;
      if (bEl) bEl.textContent = `${ad.brand} ↗`;
    }

    // -------------------------------------------------------------------------
    // Continuous World State & Procedural Zone Streaming
    // -------------------------------------------------------------------------
    const keys = {};
    let state = "playing"; // "paused" | "playing" | "gameover"
    let camX = 0;
    let score = 0;
    let bestScore = Number(localStorage.getItem("rubout_best") || 0);
    let shake = 0;
    let time = 0;
    let gameOverTimer = 0;
    let generatedUpToX = 0;
    let zoneCount = 0;

    const player = {
      x: 160, y: GROUND_Y, vx: 0, vy: 0, facing: 1, onGround: true,
      jumps: 0, lives: 3, invuln: 0, runPhase: 0, shootFlash: 0,
      currentGun: 0,
      gunBoostTimer: 0,
      cooldownShoot: 0
    };

    const groundSegments = [];
    const platforms = [];
    const sceneryProps = [];
    const pickups = [];
    const enemies = [];
    const projectiles = [];
    const enemyProjectiles = [];
    const particles = [];
    const trailPoints = [];

    let activeBoss = null; // Roaming/arena boss spawned continuously every 5th level!

    function sr(seed) {
      const x = Math.sin(seed * 9301 + 49297) * 233280;
      return x - Math.floor(x);
    }

    function generateNextZone() {
      const z = zoneCount;
      const lvlNum = z + 1;
      const startX = generatedUpToX;
      const endX = startX + ZONE_WIDTH;
      const isBossZone = lvlNum % 5 === 0;

      // Background doodle for this zone
      sceneryProps.push({
        type: "doodle",
        x: startX + 420,
        text: DOODLES[z % DOODLES.length]
      });

      if (z === 0) {
        // Iconic Level 1 opening: kite, "run ->" sign, house, compass
        sceneryProps.push({ type: "kite", x: startX + 290 });
        sceneryProps.push({ type: "sign", x: startX + 420 });
        sceneryProps.push({ type: "house", x: startX + 1090 });
        sceneryProps.push({ type: "compass", x: startX + 1720 });
      } else {
        // Varied landmarks as you keep running!
        if (sr(z * 13) > 0.4) sceneryProps.push({ type: "house", x: startX + 680 });
        if (sr(z * 29) > 0.45) sceneryProps.push({ type: "compass", x: startX + 1460 });
        // Non-blocking native chalk ad on the background slate every 2nd zone
        if (z % 2 === 1 && cachedAds.length) {
          const ad = cachedAds[Math.floor(z / 2) % cachedAds.length];
          sceneryProps.push({ type: "chalk_ad", x: startX + 1050, brand: ad.brand, tagline: ad.tagline });
        }
      }

      if (isBossZone) {
        // Continuous Boss Arena stretch (no pit!)
        groundSegments.push({ x1: startX, x2: endX });
        platforms.push({ x: startX + 650, y: 465, w: 185 });
        platforms.push({ x: startX + 1020, y: 395, w: 185 });
        pickups.push({ x: startX + 480, y: GROUND_Y - 52, gunIdx: ((lvlNum - 1) % 5) + 1, taken: false });
        sceneryProps.push({ type: "boss_marker", x: startX + 1200, level: lvlNum });
      } else {
        // Continuous ground segments with gaps, platforms, demons & guns
        let cx = startX;
        let seg = 0;
        while (cx < endX - 280) {
          const segLen = 580 + Math.floor(sr(z * 31 + seg) * 320);
          const segEnd = Math.min(endX, cx + segLen);
          groundSegments.push({ x1: cx, x2: segEnd });

          if (seg > 0) {
            const py = 365 + Math.floor(sr(z * 19 + seg) * 120);
            platforms.push({ x: cx - 75, y: py, w: 175 });
            if (lvlNum >= 3 && sr(z * 17 + seg) > 0.45) {
              platforms.push({ x: cx + 210, y: py - 55, w: 165 });
            }
          }

          // Spawn demons scaled by continuous level
          if (cx > startX + 260 && segEnd - cx > 240) {
            const mid = (cx + segEnd) * 0.5;
            const r = sr(z * 53 + seg);
            let etype = "scribble";
            if (lvlNum === 1) etype = r < 0.5 ? "scribble" : "boo";
            else if (lvlNum === 2) etype = r < 0.45 ? "boo" : "fire_cloud";
            else if (r < 0.22) etype = "boo";
            else if (r < 0.44) etype = "fire_cloud";
            else if (r < 0.66) etype = "horned_demon";
            else if (r < 0.82) etype = "bat_imp";
            else etype = "triangle";

            const isFly = etype === "boo" || etype === "fire_cloud" || etype === "bat_imp";
            const ey = etype === "fire_cloud" ? 195 : (isFly ? 375 : GROUND_Y - 30);
            enemies.push({
              type: etype,
              x: mid,
              y: ey,
              baseY: ey,
              vx: (sr(seg + z) > 0.5 ? 1 : -1) * (90 + Math.min(140, z * 4)),
              minX: cx + 35,
              maxX: segEnd - 35,
              hp: Math.ceil(2 + z * 0.15),
              fireTimer: 1.0 + sr(z + seg) * 1.4,
              alive: true
            });
          }

          const gap = 140 + Math.min(60, z * 2);
          cx = segEnd + gap;
          seg++;
        }
        groundSegments.push({ x1: Math.max(startX, cx - 70), x2: endX });

        // Stronger gun boosters spawn further into harder zones!
        const maxTier = Math.min(5, 1 + Math.floor(z / 2));
        const minTier = Math.min(3, Math.floor(z / 4));
        const gunIdx = minTier + Math.floor(sr(z * 41) * (maxTier - minTier + 1));
        pickups.push({ x: startX + Math.floor(ZONE_WIDTH * 0.52), y: 390, gunIdx, taken: false });
      }

      generatedUpToX = endX;
      zoneCount++;
    }

    const menuOverlay = document.getElementById("menuOverlay");
    const menuSub = document.getElementById("menuSub");
    const primaryBtn = document.getElementById("primaryBtn");
    const pauseBtn = document.getElementById("pauseBtn");
    const adCard = document.getElementById("adCard");

    adCard.addEventListener("click", () => {
      const ad = cachedAds[activeAdIdx % cachedAds.length];
      if (!ad) return;
      if (navigator.onLine) {
        window.open(ad.url, "_blank", "noopener");
      } else {
        localStorage.setItem("rubout_saved_ad", JSON.stringify(ad));
        document.getElementById("adBrand").textContent = "Saved! Will open when online ✓";
      }
    });
    refreshAdCard();
    syncLiveAds();

    function updateMenuUI() {
      if (state === "paused") {
        menuOverlay.classList.remove("hidden");
        pauseBtn.style.display = "none";
        primaryBtn.textContent = "RESUME";
        menuSub.textContent = `Paused • Score ${score} • Best ${bestScore}`;
      } else {
        menuOverlay.classList.add("hidden");
        pauseBtn.style.display = "block";
      }
    }

    function togglePause() {
      if (state === "playing") {
        state = "paused";
        updateMenuUI();
      } else if (state === "paused") {
        state = "playing";
        updateMenuUI();
      }
    }

    primaryBtn.addEventListener("click", () => {
      initAudio();
      if (state === "start" || state === "paused") {
        state = "playing";
        updateMenuUI();
      }
    });

    pauseBtn.addEventListener("click", () => {
      initAudio();
      togglePause();
    });

    function resetGame(autoPlay = false) {
      state = autoPlay ? "playing" : "start";
      camX = 0;
      score = 0;
      shake = 0;
      generatedUpToX = 0;
      zoneCount = 0;
      activeBoss = null;

      Object.assign(player, {
        x: 160, y: GROUND_Y, vx: 0, vy: 0, facing: 1, onGround: true,
        jumps: 0, lives: 3, invuln: 0, shootFlash: 0,
        currentGun: 0, gunBoostTimer: 0, cooldownShoot: 0
      });

      groundSegments.length = 0;
      platforms.length = 0;
      sceneryProps.length = 0;
      pickups.length = 0;
      enemies.length = 0;
      projectiles.length = 0;
      enemyProjectiles.length = 0;
      particles.length = 0;
      trailPoints.length = 0;

      generateNextZone();
      generateNextZone();
      updateMenuUI();
    }

    function spawnParticles(x, y, color, count = 12, speed = 220, size = 3.5) {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = (0.3 + Math.random() * 0.9) * speed;
        particles.push({
          x, y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp - 40,
          life: 0.35 + Math.random() * 0.55,
          color,
          size: size * (0.6 + Math.random() * 0.9)
        });
      }
    }

    function shootChalk() {
      if (player.cooldownShoot > 0 || state !== "playing") return;
      const g = GUNS[player.currentGun];
      player.cooldownShoot = g.cd;
      player.shootFlash = 0.12;
      const sx = player.x + player.facing * 28;
      const sy = player.y - 36;

      if (g.id === "pink") {
        for (const vy of [-130, 0, 130]) {
          projectiles.push({ type: "pink", x: sx, y: sy, vx: player.facing * 680, vy, life: 0.75, dmg: 6, pierce: false });
        }
      } else if (g.id === "fire") {
        projectiles.push({ type: "fire", x: sx, y: sy, vx: player.facing * 560, vy: -140, gravity: 550, life: 1.4, dmg: 12, pierce: false });
      } else if (g.id === "green") {
        projectiles.push({ type: "green", x: sx, y: sy, vx: player.facing * 980, vy: 0, life: 0.9, dmg: 10, pierce: true });
      } else if (g.id === "purple") {
        projectiles.push({ type: "purple", x: sx, y: sy, vx: player.facing * 520, vy: 0, life: 1.4, dmg: 18, pierce: false });
      } else {
        projectiles.push({ type: g.id, x: sx, y: sy, vx: player.facing * 760, vy: 0, life: 1.0, dmg: g.id === "yellow" ? 7 : 4, pierce: false });
      }

      spawnParticles(sx, sy, g.hex, 5, 90, 2.5);
      playSFX("shoot_" + g.id);
    }

    function cycleGun(dir) {
      for (let step = 1; step <= GUNS.length; step++) {
        const idx = (player.currentGun + dir * step + GUNS.length) % GUNS.length;
        if (player.unlockedGuns[idx]) {
          player.currentGun = idx;
          break;
        }
      }
    }

    // -------------------------------------------------------------------------
    // Input
    // -------------------------------------------------------------------------
    canvas.addEventListener("mousedown", () => {
      initAudio();
      if (state === "start" || state === "paused") {
        state = "playing";
        updateMenuUI();
        return;
      }
      shootChalk();
    });

    window.addEventListener("keydown", e => {
      initAudio();
      const k = e.key.toLowerCase();
      if ([" ", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(k)) e.preventDefault();

      if (!keys[k]) {
        if (state === "start" || state === "paused") {
          state = "playing";
          updateMenuUI();
          keys[k] = true;
          return;
        }

        if ((k === " " || k === "w" || k === "arrowup") && state === "playing") {
          if (player.jumps < 2) {
            player.vy = player.jumps === 0 ? -640 : -560;
            player.onGround = false;
            player.jumps++;
            spawnParticles(player.x, player.y, "#eef2ea", 8, 120, 3);
            playSFX("jump");
          }
        }
        if (k === "m") musicMuted = !musicMuted;
        if (k === "p" || k === "escape") togglePause();
        if (k === "r" && state === "gameover") resetGame(true);
      }
      keys[k] = true;
    });

    window.addEventListener("keyup", e => {
      keys[e.key.toLowerCase()] = false;
    });

    // -------------------------------------------------------------------------
    // Update
    // -------------------------------------------------------------------------
    function hurtPlayer() {
      if (player.invuln > 0 || state === "gameover") return;
      player.lives--;
      player.invuln = 1.4;
      player.vy = -340;
      shake = 12;
      spawnParticles(player.x, player.y - 30, "#ff5e5e", 16, 240, 3.5);
      playSFX("hit");
      if (player.lives <= 0) {
        state = "gameover";
        gameOverTimer = 1.5;
      }
    }

    function update(dt) {
      time += dt;
      boilTick = Math.floor(time * 10);
      stepMusic(dt);
      if (shake > 0) shake = Math.max(0, shake - dt * 36);

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 320 * dt;
        p.life -= dt;
        if (p.life <= 0) particles.splice(i, 1);
      }

      if (state === "gameover") {
        gameOverTimer -= dt;
        if (gameOverTimer <= 0) resetGame(true);
        return;
      }
      if (state !== "playing") return;

      if (player.invuln > 0) player.invuln -= dt;
      if (player.shootFlash > 0) player.shootFlash -= dt;
      if (player.cooldownShoot > 0) player.cooldownShoot -= dt;
      if (slideCooldown > 0) slideCooldown -= dt;
      if (player.gunBoostTimer > 0) {
        player.gunBoostTimer -= dt;
        if (player.gunBoostTimer <= 0) {
          player.gunBoostTimer = 0;
          player.currentGun = 0; // Revert to default white chalk pistol
        }
      }

      let move = 0;
      if (keys["arrowleft"] || keys["a"]) move -= 1;
      if (keys["arrowright"] || keys["d"]) move += 1;
      player.vx = move * 340;
      if (move !== 0) {
        player.facing = move;
        player.runPhase += dt * 13;
        if (player.onGround) {
          if (Math.random() < 0.25) spawnParticles(player.x, player.y, "#dce5dd", 1, 50, 2);
          if (slideCooldown <= 0) {
            playChalkSlide(0.22);
            slideCooldown = 0.34;
          }
        }
      }
      player.vy += 1550 * dt;

      const prevY = player.y;
      player.x += player.vx * dt;
      player.y += player.vy * dt;

      // Record drawn chalk walk & jump path
      const lastPt = trailPoints[trailPoints.length - 1];
      if (!lastPt || Math.hypot(player.x - lastPt.x, player.y - lastPt.y) > 14) {
        trailPoints.push({ x: player.x, y: player.y - 2, onGround: player.onGround, life: 3.5 });
      }
      for (let i = trailPoints.length - 1; i >= 0; i--) {
        trailPoints[i].life -= dt;
        if (trailPoints[i].life <= 0) trailPoints.splice(i, 1);
      }

      // Keep player inside camera left edge or active boss arena
      const leftBound = activeBoss ? activeBoss.arenaX : Math.max(30, camX + 20);
      const rightBound = activeBoss ? activeBoss.arenaX + W - 40 : Infinity;
      player.x = Math.max(leftBound, Math.min(rightBound, player.x));

      player.onGround = false;
      for (const seg of groundSegments) {
        if (player.x >= seg.x1 - 10 && player.x <= seg.x2 + 10) {
          if (prevY <= GROUND_Y + 8 && player.y >= GROUND_Y && player.vy >= 0) {
            player.y = GROUND_Y;
            player.vy = 0;
            player.onGround = true;
            player.jumps = 0;
          }
        }
      }
      for (const plat of platforms) {
        if (player.x >= plat.x - 10 && player.x <= plat.x + plat.w + 10) {
          if (prevY <= plat.y + 8 && player.y >= plat.y && player.vy >= 0) {
            player.y = plat.y;
            player.vy = 0;
            player.onGround = true;
            player.jumps = 0;
          }
        }
      }

      // Hold W / Up / Space to jump continuously while moving or standing
      if (player.onGround && (keys[" "] || keys["w"] || keys["arrowup"])) {
        player.vy = -640;
        player.onGround = false;
        player.jumps = 1;
        spawnParticles(player.x, player.y, "#eef2ea", 6, 100, 2.5);
        playSFX("jump");
      }

      if (player.y > H + 80) {
        hurtPlayer();
        player.x = Math.max(leftBound + 40, player.x - 140);
        player.y = 320;
        player.vy = 0;
      }

      // Endless score & high-score tracking
      if (score > bestScore) {
        bestScore = score;
        localStorage.setItem("rubout_best", String(bestScore));
      }

      // Stream next zones ahead & prune far behind
      while (generatedUpToX < player.x + W * 1.8) {
        generateNextZone();
      }
      const pruneX = camX - 900;
      while (groundSegments.length && groundSegments[0].x2 < pruneX) groundSegments.shift();
      while (platforms.length && platforms[0].x + platforms[0].w < pruneX) platforms.shift();
      while (sceneryProps.length && sceneryProps[0].x < pruneX - 300) sceneryProps.shift();
      while (enemies.length && enemies[0].x < pruneX - 300) enemies.shift();
      while (pickups.length && pickups[0].x < pruneX - 300) pickups.shift();

      // Trigger continuous Boss when reaching a boss_marker
      for (const prop of sceneryProps) {
        if (prop.type === "boss_marker" && !prop.triggered && player.x >= prop.x - 150) {
          prop.triggered = true;
          const arenaX = prop.x - 220;
          activeBoss = {
            arenaX,
            type: prop.level % 10 === 0 ? "rubout" : "demon",
            x: arenaX + 980,
            y: 285,
            baseY: 285,
            hp: 65 + prop.level * 4,
            maxHp: 65 + prop.level * 4,
            timer: 0,
            phase: "idle",
            armReach: 0,
            jawOpen: 0,
            hitFlash: 0
          };
          playSFX("eraser_sweep");
        }
      }

      // Smooth Camera (never moves backwards, locks during activeBoss)
      if (activeBoss) {
        camX += (activeBoss.arenaX - camX) * Math.min(1, dt * 6);
      } else {
        const targetCam = Math.max(camX, player.x - W * 0.36);
        camX += (targetCam - camX) * Math.min(1, dt * 8);
      }

      // Gun Booster Pickups (15s temporary boost!)
      for (const pk of pickups) {
        if (!pk.taken && Math.hypot(player.x - pk.x, (player.y - 32) - pk.y) < 42) {
          pk.taken = true;
          player.currentGun = pk.gunIdx;
          player.gunBoostTimer = 15.0;
          score += 500;
          spawnParticles(pk.x, pk.y, GUNS[pk.gunIdx].hex, 24, 240, 4);
          playSFX("pickup");
        }
      }

      // Enemies & Demon Attacks
      for (const en of enemies) {
        if (!en.alive) continue;
        en.x += en.vx * dt;
        if (en.x < en.minX || en.x > en.maxX) en.vx *= -1;
        if (en.type === "boo" || en.type === "bat_imp") {
          en.y = en.baseY + Math.sin(time * (en.type === "bat_imp" ? 5 : 3.5)) * 32;
        }
        if (en.type === "fire_cloud") {
          en.y = en.baseY + Math.sin(time * 2.5) * 10;
          en.fireTimer -= dt;
          if (en.fireTimer <= 0 && Math.abs(en.x - player.x) < 640) {
            en.fireTimer = Math.max(0.7, 1.8 - zoneCount * 0.02);
            enemyProjectiles.push({ type: "ember", x: en.x, y: en.y + 24, vx: (Math.random() - 0.5) * 60, vy: 270 + Math.min(180, zoneCount * 4), life: 2.2 });
            spawnParticles(en.x, en.y + 22, "#ff7b3b", 5, 80, 3);
          }
        }
        if (en.type === "horned_demon") {
          en.fireTimer -= dt;
          if (en.fireTimer <= 0 && Math.abs(en.x - player.x) < 600) {
            en.fireTimer = Math.max(0.9, 2.1 - zoneCount * 0.02);
            const dir = player.x < en.x ? -1 : 1;
            enemyProjectiles.push({ type: "demon_bolt", x: en.x + dir * 20, y: en.y - 10, vx: dir * (310 + Math.min(180, zoneCount * 4)), vy: 0, life: 2.0 });
          }
        }

        if (Math.hypot(player.x - en.x, (player.y - 32) - en.y) < 36) {
          hurtPlayer();
        }
      }

      // Enemy Projectiles
      for (let i = enemyProjectiles.length - 1; i >= 0; i--) {
        const ep = enemyProjectiles[i];
        ep.x += ep.vx * dt;
        ep.y += ep.vy * dt;
        ep.life -= dt;
        if (ep.y >= GROUND_Y) {
          spawnParticles(ep.x, GROUND_Y, "#ff7b3b", 6, 110, 2.5);
          ep.life = 0;
        }
        if (Math.hypot(player.x - ep.x, (player.y - 32) - ep.y) < 26) {
          hurtPlayer();
          ep.life = 0;
        }
        if (ep.life <= 0) enemyProjectiles.splice(i, 1);
      }

      // Player Projectiles
      for (let i = projectiles.length - 1; i >= 0; i--) {
        const pr = projectiles[i];
        pr.x += pr.vx * dt;
        pr.y += pr.vy * dt;
        if (pr.gravity) pr.vy += pr.gravity * dt;
        pr.life -= dt;

        for (const en of enemies) {
          if (en.alive && Math.hypot(pr.x - en.x, pr.y - en.y) < 38) {
            en.hp -= pr.dmg;
            if (!pr.pierce) pr.life = 0;
            const pcol = GUNS.find(g => g.id === pr.type)?.hex || "#f3f6f0";
            spawnParticles(en.x, en.y, pcol, 10, 180, 3);
            if (en.hp <= 0) {
              en.alive = false;
              score += 300;
              spawnParticles(en.x, en.y, "#f3f6f0", 18, 220, 3.5);
            }
            playSFX("hit");
          }
        }

        if (activeBoss && Math.abs(pr.x - activeBoss.x) < 120 && Math.abs(pr.y - activeBoss.y) < 135) {
          activeBoss.hp = Math.max(0, activeBoss.hp - pr.dmg);
          activeBoss.hitFlash = 0.14;
          score += pr.dmg * 25;
          if (!pr.pierce) pr.life = 0;
          shake = 5;
          const pcol = GUNS.find(g => g.id === pr.type)?.hex || "#f3f6f0";
          spawnParticles(pr.x, pr.y, pcol, 14, 240, 4);
          playSFX("hit");

          if (activeBoss.hp <= 0) {
            score += 3000;
            shake = 22;
            for (const c of ["#ffe45e", "#56d6ff", "#ff5ea8", "#ff7b3b", "#6cff8d"]) {
              spawnParticles(activeBoss.x, activeBoss.y, c, 45, 520, 6);
            }
            activeBoss = null;
            playSFX("pickup");
          }
        }

        if (pr.life <= 0) projectiles.splice(i, 1);
      }

      // Active Boss AI
      if (activeBoss) {
        if (activeBoss.hitFlash > 0) activeBoss.hitFlash -= dt;
        activeBoss.timer += dt;
        activeBoss.y = activeBoss.baseY + Math.sin(time * 2.2) * 18;
        const baseX = activeBoss.arenaX + 980;

        if (activeBoss.phase === "idle") {
          activeBoss.armReach += (0 - activeBoss.armReach) * dt * 4;
          activeBoss.jawOpen += (0.15 - activeBoss.jawOpen) * dt * 4;
          if (activeBoss.timer > 1.7) {
            activeBoss.timer = 0;
            const r = Math.random();
            activeBoss.phase = r < 0.45 ? "sweep" : (r < 0.8 ? "chomp" : "fire_barrage");
            playSFX("eraser_sweep");
          }
        } else if (activeBoss.phase === "sweep") {
          const t = activeBoss.timer / 2.0;
          activeBoss.armReach = Math.sin(t * Math.PI) * 360;
          const handX = activeBoss.x - 130 - activeBoss.armReach;
          if (t > 0.22 && t < 0.85) {
            if (Math.random() < 0.45) spawnParticles(handX, GROUND_Y, "#dce5dd", 2, 120, 3);
            if (Math.abs(player.x - handX) < 58 && player.y > GROUND_Y - 58) hurtPlayer();
          }
          if (activeBoss.timer > 2.0) { activeBoss.timer = 0; activeBoss.phase = "idle"; }
        } else if (activeBoss.phase === "chomp") {
          const t = activeBoss.timer / 1.7;
          activeBoss.jawOpen = Math.sin(t * Math.PI * 3) * 0.55 + 0.35;
          activeBoss.x = baseX - Math.sin(t * Math.PI) * 280;
          if (Math.abs(player.x - activeBoss.x) < 120 && Math.abs((player.y - 32) - activeBoss.y) < 115) hurtPlayer();
          if (activeBoss.timer > 1.7) { activeBoss.x = baseX; activeBoss.timer = 0; activeBoss.phase = "idle"; }
        } else if (activeBoss.phase === "fire_barrage") {
          if (Math.floor(activeBoss.timer * 4) !== Math.floor((activeBoss.timer - dt) * 4)) {
            enemyProjectiles.push({ type: "demon_bolt", x: activeBoss.x - 90, y: activeBoss.y + (Math.random() - 0.5) * 100, vx: -360, vy: 40, life: 2.5 });
          }
          if (activeBoss.timer > 1.4) { activeBoss.timer = 0; activeBoss.phase = "idle"; }
        }
      }
    }

    // -------------------------------------------------------------------------
    // Render
    // -------------------------------------------------------------------------
    function drawScenery() {
      for (const prop of sceneryProps) {
        const sx = prop.x - camX;
        if (sx < -400 || sx > W + 400) continue;

        if (prop.type === "doodle") {
          chalkText(prop.text, sx, 165, 38, "#d8e3da", "left", 0.17);
        } else if (prop.type === "chalk_ad") {
          chalkRect(sx, 225, 330, 74, "soft", 0.65, true, 880);
          chalkText(prop.tagline, sx + 165, 252, 18, "#ffe45e", "center", 0.55);
          chalkText(`${prop.brand}  •  Esc to view`, sx + 165, 280, 13, "#56d6ff", "center", 0.5);
        } else if (prop.type === "sign") {
          chalkStroke(sx, GROUND_Y, sx, GROUND_Y - 56, "white", 0.9, 1.1, 5);
          chalkRect(sx - 30, GROUND_Y - 82, 68, 28, "white", 0.85, false, 6);
          chalkText("run →", sx + 4, GROUND_Y - 68, 18, "#f3f6f0", "center");
        } else if (prop.type === "milestone") {
          chalkStroke(sx, GROUND_Y, sx, GROUND_Y - 70, "yellow", 0.95, 1, prop.level);
          chalkText(`LV ${prop.level}`, sx, GROUND_Y - 92, 22, "#ffe45e", "center");
        } else if (prop.type === "kite") {
          chalkStroke(sx, 170, sx + 28, 210, "white", 0.8, 1, 12);
          chalkStroke(sx + 28, 210, sx, 260, "white", 0.8, 1, 13);
          chalkStroke(sx, 260, sx - 28, 210, "white", 0.8, 1, 14);
          chalkStroke(sx - 28, 210, sx, 170, "white", 0.8, 1, 15);
          chalkStroke(sx, 260, sx - 12, 330, "soft", 0.6, 2, 16);
        } else if (prop.type === "house") {
          chalkRect(sx, GROUND_Y - 74, 78, 74, "white", 0.85, false, 30);
          chalkStroke(sx - 10, GROUND_Y - 74, sx + 39, GROUND_Y - 118, "white", 0.9, 1, 31);
          chalkStroke(sx + 39, GROUND_Y - 118, sx + 88, GROUND_Y - 74, "white", 0.9, 1, 32);
          chalkFillHatch(sx + 8, GROUND_Y - 96, 62, 20, "soft", 6, 36);
          chalkRect(sx + 28, GROUND_Y - 38, 22, 38, "white", 0.75, false, 33);
        } else if (prop.type === "compass") {
          chalkCircle(sx, GROUND_Y - 190, 16, "white", 0.95, 40);
          chalkStroke(sx - 6, GROUND_Y - 175, sx - 58, GROUND_Y, "white", 1.1, 1.2, 41);
          chalkStroke(sx + 6, GROUND_Y - 175, sx + 58, GROUND_Y, "white", 1.1, 1.2, 42);
        }
      }

      for (const seg of groundSegments) {
        const x1 = seg.x1 - camX;
        const x2 = seg.x2 - camX;
        if (x2 < -40 || x1 > W + 40) continue;
        chalkStroke(x1, GROUND_Y, x2, GROUND_Y, "white", 1.35, 1.4, seg.x1);
        for (let hxPos = seg.x1; hxPos < seg.x2; hxPos += 24) {
          const sx = hxPos - camX;
          if (sx < -20 || sx > W + 20) continue;
          chalkStroke(sx, GROUND_Y + 4, sx - 12, GROUND_Y + 20, "soft", 0.65, 0.8, hxPos);
        }
      }

      for (const p of platforms) {
        const sx = p.x - camX;
        if (sx + p.w < -40 || sx > W + 40) continue;
        chalkStroke(sx, p.y, sx + p.w, p.y, "white", 1.25, 1.2, p.x);
        for (let hxPos = p.x + 12; hxPos < p.x + p.w - 8; hxPos += 24) {
          const hsx = hxPos - camX;
          chalkStroke(hsx, p.y + 4, hsx - 10, p.y + 16, "soft", 0.6, 0.7, hxPos);
        }
      }
    }

    function drawPlayer(px, py) {
      if (player.invuln > 0 && Math.floor(time * 16) % 2 === 0) return;
      const sx = px - camX;
      const col = "white";
      const stride = player.onGround ? Math.sin(player.runPhase) * (Math.abs(player.vx) > 10 ? 15 : 0) : 10;

      chalkCircle(sx, py - 54, 10, col, 0.95, 1);
      chalkStroke(sx - player.facing * 5, py - 60, sx - player.facing * 20, py - 66 + Math.sin(time * 10) * 3, col, 0.85, 1.2, 2);
      chalkRect(sx - player.facing * 12, py - 42, 8, 16, col, 0.7, false, 8);
      chalkStroke(sx, py - 44, sx, py - 20, col, 1.0, 0.9, 3);
      chalkStroke(sx, py - 20, sx + stride, py, col, 0.95, 0.9, 4);
      chalkStroke(sx, py - 20, sx - stride, py, col, 0.95, 0.9, 5);

      const handX = sx + player.facing * 19;
      const handY = py - 35;
      chalkStroke(sx, py - 38, handX, handY, col, 0.9, 0.9, 6);
      const gun = GUNS[player.currentGun];
      chalkStroke(handX, handY, handX + player.facing * 14, handY - 2, gun.brush, 1.4, 0.5, 9);
      if (player.shootFlash > 0) chalkCircle(handX + player.facing * 16, handY - 2, 7, gun.brush, 0.9, 10);
      chalkStroke(sx, py - 38, sx - player.facing * 11, py - 27 + stride * 0.4, col, 0.85, 0.9, 7);
    }

    function drawEnemies() {
      for (const en of enemies) {
        if (!en.alive) continue;
        const sx = en.x - camX;
        if (sx < -80 || sx > W + 80) continue;

        if (en.type === "scribble") {
          chalkCircle(sx, en.y, 24, "white", 0.85, 720);
          chalkCircle(sx + 4, en.y - 3, 16, "soft", 0.75, 721);
          chalkCircle(sx - 7, en.y - 4, 4, "white", 0.7, 722);
          chalkCircle(sx + 7, en.y - 4, 4, "white", 0.7, 723);
        } else if (en.type === "boo") {
          chalkCircle(sx, en.y, 26, "white", 0.9, 730);
          chalkText("boo", sx, en.y, 20, "#ffffff", "center");
        } else if (en.type === "triangle") {
          chalkStroke(sx, en.y - 30, sx - 28, en.y + 24, "white", 0.95, 1.3, 740);
          chalkStroke(sx - 28, en.y + 24, sx + 28, en.y + 24, "white", 0.95, 1.3, 741);
          chalkStroke(sx + 28, en.y + 24, sx, en.y - 30, "white", 0.95, 1.3, 742);
          chalkCircle(sx, en.y + 4, 8, "white", 0.8, 743);
        } else if (en.type === "fire_cloud") {
          chalkCircle(sx - 22, en.y, 22, "orange", 1.1, 750);
          chalkCircle(sx + 22, en.y, 22, "orange", 1.1, 751);
          chalkCircle(sx, en.y - 12, 26, "yellow", 1.1, 752);
          chalkCircle(sx - 8, en.y - 4, 4, "red", 1.0, 753);
          chalkCircle(sx + 8, en.y - 4, 4, "red", 1.0, 754);
        } else if (en.type === "horned_demon") {
          chalkCircle(sx, en.y, 24, "red", 1.05, 760);
          chalkStroke(sx - 14, en.y - 18, sx - 24, en.y - 38, "orange", 1.0, 0.9, 761);
          chalkStroke(sx + 14, en.y - 18, sx + 24, en.y - 38, "orange", 1.0, 0.9, 762);
          chalkCircle(sx - 8, en.y - 5, 4, "yellow", 0.9, 763);
          chalkCircle(sx + 8, en.y - 5, 4, "yellow", 0.9, 764);
          chalkStroke(sx - 10, en.y + 9, sx + 10, en.y + 9, "white", 0.9, 1.5, 765);
        } else if (en.type === "bat_imp") {
          const flap = Math.sin(time * 14) * 14;
          chalkCircle(sx, en.y, 16, "purple", 1.0, 770);
          chalkStroke(sx - 14, en.y, sx - 38, en.y - 12 + flap, "purple", 1.0, 1.1, 771);
          chalkStroke(sx + 14, en.y, sx + 38, en.y - 12 + flap, "purple", 1.0, 1.1, 772);
          chalkCircle(sx - 5, en.y - 3, 3, "yellow", 0.8, 773);
          chalkCircle(sx + 5, en.y - 3, 3, "yellow", 0.8, 774);
        }
      }
    }

    function drawBoss() {
      if (!activeBoss) return;
      const bx = activeBoss.x - camX;
      const by = activeBoss.y;
      const col = activeBoss.hitFlash > 0 ? "yellow" : (activeBoss.type === "demon" ? "red" : "white");

      const shoulderX = bx - 95;
      const shoulderY = by - 35;
      const handX = bx - 130 - activeBoss.armReach;
      const handY = activeBoss.phase === "sweep" ? GROUND_Y - 28 : by + 50;
      const elbowX = (shoulderX + handX) * 0.5 - 30;
      const elbowY = Math.min(shoulderY, handY) - 65;

      chalkStroke(shoulderX, shoulderY, elbowX, elbowY, "soft", 2.2, 2.0, 300);
      chalkStroke(elbowX, elbowY, handX, handY, "soft", 2.2, 2.0, 301);
      chalkRect(handX - 38, handY - 14, 76, 22, col, 1.0, false, 302);
      for (let i = -30; i <= 30; i += 9) chalkStroke(handX + i, handY + 8, handX + i - 3, handY + 28, "soft", 0.75, 1.6, 310 + i);

      chalkFillHatch(bx - 108, by - 120, 216, 40, "soft", 7, 318);
      chalkRect(bx - 108, by - 122, 216, 44, col, 1.15, false, 320);
      chalkFillHatch(bx - 100, by - 76, 200, 145, "soft", 9, 324);
      chalkStroke(bx - 105, by - 78, bx - 95, by + 72, col, 1.15, 1.8, 322);
      chalkStroke(bx + 105, by - 78, bx + 95, by + 72, col, 1.15, 1.8, 323);

      if (activeBoss.type === "demon") {
        chalkStroke(bx - 70, by - 122, bx - 98, by - 172, "orange", 1.5, 1.2, 325);
        chalkStroke(bx + 70, by - 122, bx + 98, by - 172, "orange", 1.5, 1.2, 326);
      }

      chalkCircle(bx - 36, by - 42, 22, col, 1.05, 330);
      chalkCircle(bx + 36, by - 42, 22, col, 1.05, 331);
      chalkStroke(bx - 62, by - 66, bx - 14, by - 54, col, 1.2, 1.0, 332);
      chalkStroke(bx + 62, by - 66, bx + 14, by - 54, col, 1.2, 1.0, 333);
      chalkCircle(bx - 38, by - 40, 6, col, 1.2, 334);
      chalkCircle(bx + 34, by - 40, 6, col, 1.2, 335);

      const jawDrop = activeBoss.jawOpen * 55;
      chalkStroke(bx - 82, by + 20, bx + 82, by + 20, col, 0.95, 1.4, 340);
      chalkStroke(bx - 82, by + 48 + jawDrop, bx + 82, by + 48 + jawDrop, col, 1.05, 1.4, 341);
      for (let tx = -72; tx <= 72; tx += 24) {
        chalkStroke(bx + tx, by + 20, bx + tx + 10, by + 34, col, 0.8, 0.9, 350 + tx);
        chalkStroke(bx + tx + 10, by + 34, bx + tx + 20, by + 20, col, 0.8, 0.9, 351 + tx);
        chalkStroke(bx + tx, by + 48 + jawDrop, bx + tx + 10, by + 34 + jawDrop, col, 0.8, 0.9, 360 + tx);
      }
    }

    function drawHUD() {
      chalkText("SCORE", 28, 30, 18, "#d4ddd5", "left");
      chalkText(String(score).padStart(6, "0"), 28, 56, 30, "#ffffff", "left");

      chalkText("LIVES", 176, 30, 18, "#d4ddd5", "left");
      for (let i = 0; i < 3; i++) {
        const lx = 188 + i * 28;
        const ly = 64;
        ctx.save();
        ctx.globalAlpha = i < player.lives ? 0.95 : 0.18;
        chalkCircle(lx, ly - 18, 5, "white", 0.65, 400 + i);
        chalkStroke(lx, ly - 13, lx, ly - 3, "white", 0.65, 0.5, 410 + i);
        chalkStroke(lx, ly - 3, lx - 5, ly + 6, "white", 0.65, 0.5, 420 + i);
        chalkStroke(lx, ly - 3, lx + 5, ly + 6, "white", 0.65, 0.5, 430 + i);
        chalkStroke(lx - 6, ly - 10, lx + 6, ly - 10, "white", 0.65, 0.5, 440 + i);
        ctx.restore();
      }

      chalkText(`HI ${String(bestScore).padStart(6, "0")}`, W * 0.5, 30, 22, "#ffe45e", "center");
      // Always-visible clean chalk sponsor line right under HI score
      const liveAd = cachedAds[activeAdIdx % cachedAds.length];
      if (liveAd) {
        chalkText(`${liveAd.tagline}  •  ${liveAd.brand}`, W * 0.5, 58, 15, "#8fd8ec", "center", 0.72);
      }

      // Top-Right: Active Gun & Temporary Booster Countdown
      const ag = GUNS[player.currentGun];
      chalkRect(W - 250, 22, 224, 48, player.gunBoostTimer > 0 ? ag.brush : "white", 1.1, true, 500);
      chalkStroke(W - 234, 54, W - 210, 38, ag.brush, 1.5, 0.7, 510);
      if (player.gunBoostTimer > 0) {
        chalkText(`${ag.name} • ${Math.ceil(player.gunBoostTimer)}s`, W - 120, 46, 16, ag.hex, "center");
      } else {
        chalkText(ag.name, W - 120, 46, 16, "#f3f6f0", "center");
      }

      if (activeBoss) {
        chalkText(activeBoss.type === "rubout" ? "RUBOUT" : "DEMON", 340, H - 46, 26, "#ffffff", "right");
        chalkRect(356, H - 62, 620, 30, "white", 1.0, false, 600);
        const fillW = Math.max(0, (activeBoss.hp / activeBoss.maxHp) * 608);
        ctx.save();
        ctx.fillStyle = activeBoss.type === "demon" ? "#ff5e5e" : "#e8eee7";
        ctx.globalAlpha = 0.85;
        ctx.fillRect(362, H - 56, fillW, 18);
        ctx.restore();
      }
    }

    function render() {
      ctx.save();
      if (shake > 0) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);

      ctx.drawImage(bgCanvas, 0, 0);
      drawScenery();

      for (const pk of pickups) {
        if (pk.taken) continue;
        const sx = pk.x - camX;
        if (sx < -60 || sx > W + 60) continue;
        const g = GUNS[pk.gunIdx];
        const bob = Math.sin(time * 4) * 6;
        chalkRect(sx - 20, pk.y - 20 + bob, 40, 40, "white", 1, true, 700);
        chalkStroke(sx - 10, pk.y + 8 + bob, sx + 10, pk.y - 8 + bob, g.brush, 1.5, 0.8, 701);
        chalkText(g.name, sx, pk.y - 34 + bob, 14, g.hex, "center");
      }

      drawEnemies();

      for (const ep of enemyProjectiles) {
        const sx = ep.x - camX;
        chalkCircle(sx, ep.y, 9, ep.type === "ember" ? "orange" : "red", 1.2, 780);
      }

      for (const pr of projectiles) {
        const sx = pr.x - camX;
        if (pr.type === "yellow") {
          chalkStroke(sx - 18, pr.y - 6, sx, pr.y + 6, "yellow", 1.3, 1.8, 760);
          chalkStroke(sx, pr.y + 6, sx + 18, pr.y - 5, "yellow", 1.3, 1.8, 761);
        } else if (pr.type === "green") {
          chalkStroke(sx - 28, pr.y, sx + 28, pr.y, "green", 1.5, 0.8, 765);
        } else if (pr.type === "purple") {
          chalkCircle(sx, pr.y, 16, "purple", 1.4, 768);
        } else {
          const br = GUNS.find(g => g.id === pr.type)?.brush || "white";
          chalkCircle(sx, pr.y, pr.type === "fire" ? 12 : 7, br, 1.2, 770);
        }
      }

      drawBoss();
      // Draw fading chalk walk & jump arc trail behind player
      for (let i = 1; i < trailPoints.length; i++) {
        const a = trailPoints[i - 1];
        const b = trailPoints[i];
        if (Math.hypot(b.x - a.x, b.y - a.y) > 70) continue;
        const alpha = Math.min(0.65, b.life / 3.5);
        ctx.save();
        ctx.globalAlpha = alpha;
        chalkStroke(a.x - camX, a.y, b.x - camX, b.y, b.onGround ? "soft" : "yellow", 0.75, 0.9, i);
        ctx.restore();
      }
      drawPlayer(player.x, player.y);

      if (state === "gameover") {
        chalkText("ERASED!", W * 0.5, 270, 74, "#ff5ea8", "center");
        chalkText(`Score ${score} • Best ${bestScore} • Restarting...`, W * 0.5, 340, 26, "#f3f6f0", "center");
      }

      for (const p of particles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x - camX, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      drawHUD();
      ctx.restore();
    }

    resetGame(true);
    let last = performance.now();
    function loop(now) {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      update(dt);
      render();
      requestAnimationFrame(loop);
    }
    requestAnimationFrame(loop);

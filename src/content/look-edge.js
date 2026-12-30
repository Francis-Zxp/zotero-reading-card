/* 边光：黑卡的下沿是一条地平线。这一句念到哪，光心就走到哪；声音大一点，光就升起来一点。
   光在一张小画布上算好再放大，省力；最亮的那条边按屏幕的像素另画。
   铺满侧栏时光只从最下面升起来，起落放慢，两侧一直是暗的 */
RCListen.LOOKS.edge = (() => {
  const TINT = { // 芯、内、中、外
    rest: [[255, 250, 237], [255, 173, 92], [240, 102, 71], [41, 168, 163]],
    hear: [[245, 252, 255], [102, 224, 242], [71, 158, 240], [240, 158, 92]],
    think: [[255, 252, 242], [117, 235, 209], [250, 158, 87], [46, 138, 179]],
    say: [[247, 255, 245], [107, 224, 184], [71, 173, 224], [31, 107, 163]],
    write: [[255, 250, 240], [255, 184, 107], [107, 194, 214], [46, 112, 158]],
    err: [[255, 219, 209], [235, 89, 71], [168, 51, 41], [82, 26, 26]],
    甲: [[255, 247, 232], [255, 173, 87], [240, 97, 66], [163, 66, 107]],
    乙: [[240, 252, 255], [97, 219, 240], [61, 143, 235], [31, 82, 173]],
  };
  const step = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
  // 各种时候：多亮、光心在哪
  const aim = (f) => ({
    play: [0.54 + 0.46 * f.level, f.who === "甲" ? -0.82 + 0.68 * f.at : f.who === "乙" ? 0.82 - 0.68 * f.at : -0.82 + 1.64 * f.at],
    pause: [0.24, f.who === "乙" ? 0.82 - 0.68 * f.at : -0.82 + (f.who ? 0.68 : 1.64) * f.at], load: [0.4, -0.82], hear: [0.7 + 0.4 * f.level, 0], think: [0.72, 0], say: [0.62 + 0.38 * f.level, -0.78 + 1.56 * f.at],
    write: [0.46, -0.8 + 1.6 * f.done], done: [0.14, 0.82], err: [0.5, 0],
  })[f.kind] || [0.1, -0.76];
  const make = (mini) => {
    const S = { level: 0, energy: 0.08, sun: -0.8, orb: 0, time: 0, bands: new Float32Array(16), tint: TINT.rest.map((c) => c.slice()) };
    let small, sg, image, W = 0, H = 0, shape = "", dist, mask;
    return (g, w, h, f, l) => {
      const full = !mini && f.full, Z = full ? Math.min(150, h * 0.22) : Math.min(h, 120), dt = f.dt / 1000, r = mini ? Math.min(h / 2, 16) : full ? 0 : 20, slow = full ? 0.2 : 1;
      const go = (a, b, rate) => (f.still ? b : a + (b - a) * (1 - Math.exp(-rate * dt)));
      const [energy, sun] = aim(f), orb = f.kind === "think" ? 1 : 0, level = f.level * f.gain, tint = TINT[f.kind === "play" || f.kind === "pause" ? f.who || "rest" : f.kind] || TINT.rest;
      S.level = go(S.level, level, (level > S.level ? 24 : 11) * slow);
      S.energy = go(S.energy, f.still ? Math.min(energy, 0.5) : energy, 11 * slow);
      S.sun = go(S.sun, sun, 14 * slow);
      S.orb = go(S.orb, orb, 9);
      for (let b = 0; b < 16; b++) { const v = f.bands[b] * f.gain; S.bands[b] = go(S.bands[b], v, (v > S.bands[b] ? 25 : 12) * slow); }
      let off = Math.abs(S.energy - energy) + Math.abs(S.sun - sun) + Math.abs(S.orb - orb) + S.level;
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { off += Math.abs(S.tint[i][j] - tint[i][j]) / 900; S.tint[i][j] = go(S.tint[i][j], tint[i][j], 7); }
      if (f.busy && !f.still) S.time += dt;
      if (!g) return;
      const t = S.time, E = S.energy, wander = Math.sin(t * 2.05) * 0.86;

      // 一列一列：这里离光心多远、这一段频率多响
      const cols = Math.max(24, Math.min(150, Math.ceil(w / 4))), rows = Math.max(10, Math.min(56, Math.ceil(Z / 2.6)));
      if (cols !== W || rows !== H || !small) {
        W = cols; H = rows;
        small ||= g.canvas.ownerDocument.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
        small.width = W; small.height = H;
        sg = small.getContext("2d");
        image = sg.createImageData(W, H);
        shape = "";
      }
      const key = [w, h, Z, full].join();
      if (shape !== key) { // 每一格离边多远：只算一次
        shape = key;
        dist = new Float32Array(W * H);
        mask = new Float32Array(W * H);
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
          const up = ((H - y - 0.5) / H) * Z, px = ((x + 0.5) / W) * w, side = Math.min(px, w - px), i = y * W + x;
          dist[i] = full ? up : up < r && side < r ? Math.max(0, r - Math.hypot(r - side, r - up)) : Math.min(up, side * 1.25);
          mask[i] = full ? step(1, 0.1, up / Z) : step(mini ? 1.05 : 0.92, 0, up / Z);
        }
      }
      const px = image.data, arcs = new Float32Array(W), hor = new Float32Array(W), rise = new Float32Array(W), far = new Float32Array(W);
      const thin = mini && h > 56 ? 0.64 : 1; // 字幕条折成两行：第二行离光近，光再低一点
      const base = mini ? 6 * thin : full ? 30 : 15, lift = mini ? 8 * thin : full ? 20 : 38, spread = mini ? 4 * thin : full ? 9 : 18, hearing = f.kind === "hear" ? 1.4 : 1;
      for (let x = 0; x < W; x++) {
        const nx = ((x + 0.5) / W) * 2 - 1, u = ((nx + 1) / 2) * 15, a = Math.min(14, u | 0), q = u - a, band = (S.bands[a] * (1 - q) + S.bands[a + 1] * q) * 0.75 + ((S.bands[Math.max(0, a - 1)] + S.bands[Math.min(15, a + 2)]) / 2) * 0.25;
        const dx = nx - S.sun, wide = mix(full ? 1.7 : 3.2, full ? 1.25 : 2.1, Math.min(1, S.level + E * 0.35)), wave = f.gain * (0.05 * Math.sin(nx * 4.2 + t * 1.45) + 0.03 * Math.cos(nx * 7.6 - t * 1.05));
        arcs[x] = Math.exp(-dx * dx * wide) * (0.78 + 0.44 * band + wave);
        const ball = Math.exp(-(((nx - wander) * w * 0.5) ** 2) / (Math.max(34, w * 0.13) ** 2));
        hor[x] = mix(Math.max(0, arcs[x] + 0.14 + 0.16 * band), ball * 1.1, S.orb);
        arcs[x] = mix(0.26 + 0.74 * arcs[x], ball * 1.28, S.orb);
        rise[x] = Math.max(5, mix(base + (lift * S.level + spread * band) * E * hearing, mini ? 13 : 24, S.orb));
        far[x] = step(0.12, 0.95, Math.abs(S.orb > 0.5 ? nx - wander : dx));
      }
      const [core, inner, mid, outer] = S.tint;
      for (let y = 0, i = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, i++, o += 4) {
        const bloom = Math.exp(-dist[i] / rise[x]) * mask[i] * hor[x], q = step(0.08, 0.65, dist[i] / rise[x]), k = bloom * (0.42 + 0.82 * E), hot = Math.min(1, bloom * (0.42 + 0.86 * E)) ** 2.35 * 0.4;
        const R = mix(inner[0], mix(mid[0], outer[0], far[x]), q) * k + core[0] * hot, G = mix(inner[1], mix(mid[1], outer[1], far[x]), q) * k + core[1] * hot, B = mix(inner[2], mix(mid[2], outer[2], far[x]), q) * k + core[2] * hot, top = Math.max(R, G, B, 1), a = Math.min(255, top);
        px[o] = (R / top) * 255; px[o + 1] = (G / top) * 255; px[o + 2] = (B / top) * 255; px[o + 3] = a;
      }
      sg.putImageData(image, 0, 0);

      // 最亮的那条边：沿着卡片的下沿，到圆角往上收
      const line = g.createLinearGradient(0, 0, w, 0), warm = [0, 1, 2].map((j) => Math.round(mix(inner[j], core[j], 0.62)));
      for (let s = 0; s <= 16; s++) line.addColorStop(s / 16, `rgba(${warm},${Math.min(1, arcs[Math.min(W - 1, Math.round((s / 16) * (W - 1)))] * (0.24 + 0.84 * E)).toFixed(3)})`);
      const edge = (off) => { g.beginPath(); if (!r) { g.moveTo(0, h - off); g.lineTo(w, h - off); return; } g.moveTo(off, h - r * 1.7); g.lineTo(off, h - r); g.arcTo(off, h - off, r, h - off, r - off); g.lineTo(w - r, h - off); g.arcTo(w - off, h - off, w - off, h - r, r - off); g.lineTo(w - off, h - r * 1.7); };
      g.strokeStyle = line;
      g.lineCap = "butt";
      g.globalAlpha = 0.3; g.lineWidth = 5; edge(2.5); g.stroke();
      g.globalAlpha = 1; g.lineWidth = mini ? 1.2 : 1.5; edge(0.75); g.stroke();
      if (r) { const fade = g.createLinearGradient(0, h - r * 1.7, 0, h - 1); fade.addColorStop(0, "rgba(0,0,0,0)"); fade.addColorStop(1, "#000"); g.globalCompositeOperation = "destination-in"; g.fillStyle = fade; g.fillRect(0, 0, w, h); }
      g.globalCompositeOperation = "lighter";
      g.imageSmoothingQuality = "high";
      g.drawImage(small, 0, h - Z, w, Z);
      return !f.still && off > 0.02;
    };
  };
  return { name: "边光", about: "光从卡片下沿升起来，跟着这一句从左走到右", dark: true, panel: () => ({ bg: make(false) }), bar: () => ({ bg: make(true) }) };
})();

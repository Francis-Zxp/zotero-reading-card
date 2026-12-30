/* 像素潮：一格一格的小方点。平时是一条细线，长短就是整篇，断开的地方是分节；念起来，声音从念到的地方起浪。
   从左到右由薄荷绿到鸢尾蓝，白色的那一格是念到哪了 */
RCListen.LOOKS.tide = (() => {
  const A = [88, 241, 210], B = [171, 160, 255], MIC = [56, 68, 68, 68, 68, 325, 325, 313, 130, 68, 56, 16, 124];
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), smooth = (x) => { x = clamp(x); return x * x * (3 - 2 * x); }, hash = (x, y) => { const v = Math.sin(x * 471.31 + y * 97.17) * 43758.5453; return v - Math.floor(v); }, lag = (a, b, ms, dt) => b + (a - b) * Math.exp(-dt / ms);
  const shade = (u) => `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * u))})`;
  const make = (mini) => {
    const band = new Float32Array(16), trail = new Float32Array(32), spray = [];
    let level = 0, energy = 0, state = "", began = 0, front = -1e9, splash = -1e9;
    return (g, w, h, f, l) => {
      const k = l.k, live = f.going, seek = f.kind === "think" || f.kind === "load" || f.kind === "write", on = live || seek, back = f.who === "乙", t0 = f.t;
      if (state !== f.kind) { if (f.kind === "play" && state !== "load") front = t0; state = f.kind; began = t0; if (!live) spray.length = 0; }
      const t = t0 - began, sec = t0 / 1000, jump = f.level - level;
      energy = f.still ? 0 : lag(energy, on ? 1 : 0, on ? 76 : 90, f.dt);
      level = f.still ? 0 : lag(level, live ? f.level * f.gain : 0, f.level > level ? 29 : 80, f.dt);
      for (let i = 0; i < 16; i++) { const v = live ? f.bands[i] * f.gain : 0; band[i] = lag(band[i], v, v > band[i] ? 32 : 86, f.dt); }
      const run = 1 - Math.exp(-f.dt / 24); // 一处声峰往前走，不是一整排一起跳
      for (let i = 31; i; i--) trail[i] += (trail[i - 1] - trail[i]) * run;
      trail[0] = level;
      if (!g) return;
      // 按屏幕的像素摆，格子边缘才是利的
      const px = (v) => Math.round(v * k) / k, dx = Math.max(3, Math.round((mini ? 3 : 3.4) * k)) / k, size = Math.max(2, Math.round((mini ? 1.8 : 2.05) * k)) / k, pad = mini ? 16 : 1, count = Math.floor((w - pad * 2 - size) / dx);
      if (count < 8) return false;
      const ox = px((w - count * dx - size) / 2), base = px(h - size - (mini ? 5 : 3)), rows = Math.floor((mini ? (h > 56 ? 10 : 13) : base) / dx), whole = f.whole, head = Math.round(whole * count), cuts = new Set(f.cuts.map((c) => Math.round(c * count))), intro = !mini && f.kind === "hear" && !f.still && t < 1080, reveal = intro ? smooth((t - 580) / 500) : 1, sweep = 0.5 - 0.41 * Math.cos(t * 0.0036), wave = (t0 - front) / 620, plain = !["hear", "think", "say"].includes(f.kind);
      let top = 0, topX = 0;
      for (let j = 0; j <= count; j++) {
        const u = j / count, x = ox + j * dx, v = back ? 1 - u : u, past = plain && u <= whole;
        const color = f.kind === "err" ? "#ff7a70" : f.who && plain ? shade(back ? 1 : 0) : f.kind === "write" ? (u <= f.done ? shade(u) : "#f5f5ff") : shade(u);
        if (!cuts.has(j) || !plain) {
          g.fillStyle = past || (f.kind === "write" && u <= f.done) || f.kind === "err" ? color : "#f5f5ff";
          g.globalAlpha = past || (f.kind === "write" && u <= f.done) ? 0.95 : plain ? 0.22 : 0.16;
          g.fillRect(x, base, size, size);
        }
        if (energy < 0.01 || !reveal) continue;
        const b = v * 15, a = Math.min(14, b | 0), loc = band[a] + (band[a + 1] - band[a]) * (b - a), q = v * 30, i = q | 0, swell = trail[i] + (trail[i + 1] - trail[i]) * (q - i), chop = 0.12 * Math.sin(12 * v - sec * 4.3) + 0.08 * Math.sin(27 * v - sec * 6.4);
        let amp = clamp((level - 0.045) * 2.25) * (0.12 + 0.29 * loc + 0.61 * swell + chop);
        if (seek) amp = 0.62 * Math.exp(-(((f.kind === "write" ? u - f.done : u - sweep) * 7) ** 2)) * f.gain;
        if (wave < 1 && f.rich) { const d = wave * 1.35 - v; amp = amp * smooth((d + 0.08) / 0.24) + (0.7 + 0.14 * loc) * Math.exp(-((d * (d < 0 ? 15 : 5)) ** 2)); } // 刚开口：一道浪从头推到尾
        const high = rows * energy * reveal * clamp(amp, 0, 0.94);
        if (high > top) { top = high; topX = x; }
        if (high < 0.22) continue;
        g.fillStyle = color;
        for (let y = 1; y < high + 1 && y <= rows; y++) {
          const seed = hash(j, y), z = y / high;
          if (seed > 1.14 - 0.88 * z * z) continue;
          const lit = 0.5 + 0.5 * Math.sin(sec * (4 + seed * 6) + j * 7 + y);
          g.globalAlpha = clamp(high + 1 - y) * clamp(0.94 - z * 0.58 + lit * z * 0.4 + (seed < 0.09 && z > 0.55 ? lit ** 4 : 0)) * (mini ? 0.8 : 1);
          g.fillRect(x, base - y * dx, size, size);
        }
      }
      // 一次重音只溅起一小簇，从浪尖出去，落回底边
      if (f.rich && live && !mini && reveal > 0.85 && top > 2 && f.level > 0.73 && jump > 0.24 && t0 - splash > 730) {
        splash = t0;
        for (let i = 0; i < 4; i++) { const s = hash(i, t0), y = Math.floor(top) * dx, up = Math.min(base - y, (1.3 + hash(i, topX) * 3.2) * dx); spray.push({ x: topX, y, g: (Math.sqrt(up) + Math.sqrt(y + up)) ** 2, run: (back ? -1 : 1) * (3 + s * 8) * dx, life: 400 + s * 155, t: t0 }); }
      }
      g.fillStyle = shade(back ? 1 : 0.5);
      for (let i = spray.length - 1; i >= 0; i--) {
        const s = spray[i], p = (t0 - s.t) / s.life, x = px(s.x + p * s.run), y = px(base - (1 - p) * (s.y + p * s.g));
        if (p >= 1 || p < 0 || !f.rich) { spray.splice(i, 1); continue; }
        if (x < 0 || x + size > w || y < 0) continue;
        g.globalAlpha = 0.9 * (1 - p * p);
        g.fillRect(x, y, size, size);
      }
      g.globalAlpha = 1;
      if (plain && f.kind !== "rest" && f.kind !== "write" && f.kind !== "err") { // 念到哪：一格高一点的白
        const x = ox + head * dx;
        g.clearRect(x - size * 0.8, base - size * 1.8, size * 2.6, size * 3.6);
        g.fillStyle = "#fff";
        g.fillRect(x, base - size * 1.5, size, size * 3);
      }
      if (f.over >= 0 && plain) { // 指着哪
        g.fillStyle = "#fff";
        g.globalAlpha = 0.62;
        g.fillRect(ox + Math.round(f.over * count) * dx, base - size * 0.9, size, size * 1.8);
        g.globalAlpha = 1;
      }
      if (intro) { // 轮到你说：点先聚成一支话筒，再散回水面
        const s = Math.min(2.6, (h - size) / 13);
        MIC.forEach((bits, y) => {
          for (let x = 0; x < 9; x++) if (bits & (1 << x)) {
            const p = hash(x, y), out = smooth((t - 590 - p * 80) / 410), v = smooth((t - p * 80) / 360) * (1 - out), to = clamp(0.5 + (p - 0.5) * 0.96);
            g.fillStyle = shade(to);
            g.globalAlpha = 1 - out * out;
            g.fillRect(px((w - size) / 2 + v * (x - 4) * s + (1 - v) * (to - 0.5) * (w - size)), px(v * ((h - size) / 2 + (y - 6) * s) + (1 - v) * (base - (1 + 6 * band[Math.floor(to * 15)]) * dx * out)), size, size);
          }
        });
      }
      g.globalAlpha = 1;
      return !f.still && (spray.length > 0 || energy > 0.012 || level > 0.01 || intro || wave < 1);
    };
  };
  return { name: "像素潮", about: "一排小方点是整篇，声音来了就起浪", dark: true, axis: "whole", inset: () => [3, 3], panel: () => ({ wave: make(false) }), bar: () => ({ bg: make(true) }) };
})();
/* 点阵数字：还剩几分几秒 */
RCListen.LOOKS.tide.digits = (() => {
  const F = [[14, 17, 19, 21, 25, 17, 14], [4, 12, 4, 4, 4, 4, 14], [14, 17, 1, 2, 4, 8, 31], [30, 1, 1, 14, 1, 1, 30], [2, 6, 10, 18, 31, 2, 2], [31, 16, 16, 30, 1, 1, 30], [6, 8, 16, 30, 17, 17, 14], [31, 1, 2, 4, 8, 8, 8], [14, 17, 17, 14, 17, 17, 14], [14, 17, 17, 15, 1, 2, 12]];
  return (doc, text) => { // 画成 svg：字号变了、屏幕倍数变了都不糊
    const NS = "http://www.w3.org/2000/svg", s = doc.createElementNS(NS, "svg"), p = doc.createElementNS(NS, "path");
    let x = 0, d = "";
    for (const c of text) {
      const rows = c === ":" ? [0, 1, 1, 0, 1, 1, 0] : F[+c];
      if (!rows) continue;
      const n = c === ":" ? 1 : 5;
      rows.forEach((bits, y) => { for (let j = 0; j < n; j++) if (bits & (1 << (n - 1 - j))) d += `M${x + j * 2} ${y * 2}h1.4v1.4h-1.4z`; });
      x += n * 2 + 2;
    }
    s.setAttribute("viewBox", `0 0 ${Math.max(1, x - 2)} 13.4`);
    s.setAttribute("class", "rl-dots");
    s.setAttribute("aria-hidden", "true");
    s.style.aspectRatio = Math.max(1, x - 2) + " / 13.4";
    p.setAttribute("d", d);
    p.setAttribute("fill", "currentColor");
    s.append(p);
    return s;
  };
})();

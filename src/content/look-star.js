/* 星盘：一圈就是整篇论文，十圈细点跟着声音往外荡。念过的亮着，橙色的那颗星是念到哪了。
   停下来外圈收拢，等你说话时散成一团星云，在想时卷成三条旋臂 */
RCListen.LOOKS.star = (() => {
  const RINGS = 10, PER = 112, TAU = Math.PI * 2, clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const make = () => {
    const rings = RINGS, per = PER, drive = Array.from({ length: rings }, () => new Float32Array(16)), pos = Array.from({ length: rings }, () => new Float32Array(16)), vel = Array.from({ length: rings }, () => new Float32Array(16)), P = [];
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let r = 0; r < rings; r++) for (let j = 0; j < per; j++) {
      const a = ((j / per) * TAU + r * 0.173 + (rnd() - 0.5) * 0.018) % TAU;
      P.push({ r, j, n: r / (rings - 1), a, size: 0.72 + rnd() * 0.56, deep: 0.35 + rnd() * 0.65, arm: P.length % 3, armR: 0.14 + 0.86 * rnd() ** 0.76, bend: (rnd() + rnd() - 1) * 0.075, cloudR: 0.14 + 0.84 * rnd() ** 0.68, cloudA: rnd() * TAU, phase: rnd() * TAU, x: 0, y: 0, o: 0, hot: 0, set: false });
    }
    let spin = 0, think = 0, pause = 0, hear = 0, muse = 0, state = "", born = -1e9, star = 0;
    return (g, w, h, f, l) => {
      const dt = Math.min(0.05, f.dt / 1000), big = w > 140, live = f.kind === "play" || f.kind === "say", go = f.still ? 1 : 1 - Math.exp(-dt * 6.2), k = l.k, whole = f.held && f.over >= 0 ? f.over : f.whole;
      if (state !== f.kind) { if (f.kind === "play" && (state === "rest" || state === "load") && f.rich) born = f.t; state = f.kind; }
      pause += ((f.kind === "pause" || f.kind === "done" ? 1 : 0) - pause) * go;
      hear += ((f.kind === "hear" ? 1 : 0) - hear) * go;
      muse += ((f.kind === "think" ? 1 : 0) - muse) * go;
      if (!f.still) { if (live) spin = (spin + dt * 0.13) % TAU; if (["think", "load", "write"].includes(f.kind)) think += dt * 0.95; }
      // 声音从里圈一圈一圈传出去，每圈是一根弹簧
      const n = Math.max(1, Math.round(dt / 0.012)), d1 = dt / n;
      let moving = 0;
      for (let s = 0; s < n; s++) for (let b = 0; b < 16; b++) {
        const v = live ? (f.bands[b] * 0.68 + f.level * 0.32) * f.gain : 0;
        drive[0][b] += (v - drive[0][b]) * Math.min(1, d1 * 34);
        for (let r = 1; r < rings; r++) drive[r][b] += (drive[r - 1][b] - drive[r][b]) * Math.min(1, d1 * 21 * (10 / rings));
        for (let r = 0; r < rings; r++) { vel[r][b] += ((drive[r][b] - pos[r][b]) * 175 - vel[r][b] * 13.5) * d1; pos[r][b] += vel[r][b] * d1; if (s === n - 1) moving = Math.max(moving, Math.abs(pos[r][b]), Math.abs(vel[r][b]) * 0.05); }
      }
      star += (whole - star) * (f.still || f.held ? 1 : 1 - Math.exp(-dt * 9));
      const cx = w / 2, cy = h / 2, half = Math.min(w, h) / 2, inR = half * (big ? 0.47 : 0.44), outR = half * 0.84, room = half - outR - 1, bt = (f.t - born) / 680, burst = bt >= 0 && bt < 1 ? 0.16 + 0.84 * (1 - (1 - bt) ** 3) + Math.sin(bt * Math.PI) * (1 - bt) * 0.22 : 1, grow = f.done * rings, dot = Math.max(0.94, half / 80), follow = f.still ? 1 : 1 - Math.exp(-dt * (hear > 0.5 ? 9 : muse > 0.5 ? 6.5 : 10));
      const cuts = f.cuts.length && f.kind !== "write" ? [0, ...f.cuts] : [], bins = new Map(); // 同一种颜色的点一起画
      const few = half < 34; // 设置里那张小图：一千多个点挤在一起是一片灰，隔一圈、隔一个画
      let off = moving;
      for (const p of P) {
        if (few && (p.r % 2 || p.j % 2)) continue;
        const a = p.a + spin, u = ((a / TAU) % 1 + 1) % 1, gap = cuts.some((c) => { const d = Math.abs(u - c); return Math.min(d, 1 - d) < 0.0085; });
        const q = u * 16, b = q | 0, z = q - b, push = clamp((pos[p.r][b % 16] * (1 - z) + pos[p.r][(b + 1) % 16] * z) * p.n ** 1.72 * room * 1.35, -3, room);
        let R = (inR + (outR - inR) * p.n), o, hot = 0;
        R = inR + (R - inR) * (1 - 0.34 * pause * p.n);
        if (f.kind === "err") o = u < 0.24 ? 0.88 : 0.16 * p.deep;
        else if (f.kind === "rest") o = gap ? 0 : 0.17 + p.deep * 0.16;
        else if (f.kind === "write") { const i = Math.floor(grow); if (p.r < i) { o = 0.7 + p.deep * 0.24; } else if (p.r === i) { o = 0.28 + 0.6 * (grow - i); hot = 0.75; R = inR + (R - inR) * (0.7 + 0.3 * (grow - i)); } else { o = 0.1; } }
        else if (f.kind === "load") { const d = Math.abs(u - ((think * 0.52) % 1)), m = Math.min(d, 1 - d); o = gap ? 0 : m < 0.16 ? 0.9 : 0.18 * p.deep; hot = m < 0.07 ? 1 - m / 0.07 : 0; }
        else {
          o = gap ? 0 : u <= star ? 0.62 + p.deep * 0.34 : 0.16 + p.deep * 0.12;
          const back = (star - u + 1) % 1, near = clamp(1 - Math.min(back / 0.055, Math.min(Math.abs(u - star), 1 - Math.abs(u - star)) / 0.02));
          hot = near * (0.55 + 0.45 * p.n);
          o = Math.min(1, o + near * 0.25);
        }
        let x = cx + Math.cos(a - Math.PI / 2) * (R * burst + push), y = cy + Math.sin(a - Math.PI / 2) * (R * burst + push);
        if (hear > 0.01) { const all = f.still ? 0.4 : f.level, v = f.still ? 0.4 : f.bands[(p.a / TAU * 16) | 0] || 0, r = outR * (0.44 + p.cloudR * 0.5) * (0.82 + all * 0.26 + v * 0.16), A = p.cloudA + (f.still ? 0 : Math.sin(f.t * 0.0014 + p.phase) * 0.32); x += (cx + Math.cos(A) * r - x) * hear; y += (cy + Math.sin(A) * r - y) * hear; o += (0.28 + all * 0.52 + v * 0.24 - o) * hear; hot += ((p.cloudR < 0.26 ? 0.55 : 0) - hot) * hear; }
        else if (muse > 0.01) { const A = p.arm * (TAU / 3) + p.armR * 2.85 + think * 0.72 + p.bend, r = outR * (0.44 + p.armR * 0.56); x += (cx + Math.cos(A) * r - x) * muse; y += (cy + Math.sin(A) * r - y) * muse; o += (0.24 + (1 - p.armR * 0.58) * 0.68 - o) * muse; hot += ((p.armR < 0.2 ? 0.85 : 0) - hot) * muse; }
        if (!p.set || f.still) { p.x = x; p.y = y; p.o = o; p.hot = hot; p.set = true; }
        else { off = Math.max(off, Math.abs(x - p.x) * 0.03, Math.abs(o - p.o) * 0.4); p.x += (x - p.x) * follow; p.y += (y - p.y) * follow; p.o += (o - p.o) * follow; p.hot += (hot - p.hot) * follow; }
        if (!g || p.o < 0.03) continue;
        const id = (f.kind === "err" && u < 0.24 ? 900 : Math.round(p.hot * 6) * 20) + Math.round(p.o * 16);
        let path = bins.get(id);
        if (!path) bins.set(id, (path = []));
        path.push(p);
      }
      if (!g) return;
      for (const [id, list] of bins) {
        const m = id >= 900 ? -1 : Math.floor(id / 20) / 6, o = Math.min(1, ((id >= 900 ? id - 900 : id % 20) / 16));
        g.fillStyle = m < 0 ? `rgba(255,95,86,${o})` : `rgba(${Math.round(244 + 11 * m)},${Math.round(242 - 104 * m)},${Math.round(238 - 177 * m)},${o})`;
        g.beginPath();
        for (const p of list) { // 一粒只有一两个像素大：对准屏幕的像素画成小方块，才亮。画成圆会摊到四个像素上，发灰
          const d = p.size * dot * k, n = d < 1.75 ? 1 : d < 2.7 ? 2 : 0;
          if (n) g.rect(Math.round(p.x * k - n / 2) / k, Math.round(p.y * k - n / 2) / k, n / k, n / k);
          else { const x = Math.round(p.x * k) / k, y = Math.round(p.y * k) / k; g.moveTo(x + d / 2 / k, y); g.arc(x, y, d / 2 / k, 0, TAU); }
        }
        g.fill();
      }
      // 橙色的星和一小段尾巴
      if (!["rest", "err", "write", "load"].includes(f.kind) && hear < 0.35 && muse < 0.35) {
        const at = star * TAU - Math.PI / 2, ring = Math.round((rings - 1) * 0.78), nn = ring / (rings - 1), R = Math.max(0, (inR + (outR - inR) * nn * (1 - 0.34 * pause * nn)) * burst + clamp(pos[ring][Math.max(0, Math.floor(star * 16)) % 16] * nn ** 1.72 * room * 1.35, -3, room)), x = cx + Math.cos(at) * R, y = cy + Math.sin(at) * R, r = big ? 11 : 6.5, steps = 12;
        g.lineCap = "round";
        g.lineWidth = big ? 2 : 1.5;
        for (let s = 0; s < steps; s++) { g.strokeStyle = `rgba(255,138,61,${((1 - (s + 1) / steps) * 0.62).toFixed(2)})`; g.beginPath(); g.arc(cx, cy, R, at - (0.34 * (s + 1)) / steps, at - (0.34 * s) / steps); g.stroke(); }
        const halo = g.createRadialGradient(x, y, 0, x, y, r);
        halo.addColorStop(0, "rgba(255,190,120,.95)");
        halo.addColorStop(0.35, "rgba(255,138,61,.55)");
        halo.addColorStop(1, "rgba(255,138,61,0)");
        g.fillStyle = halo;
        g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
        g.fillStyle = "#fff4e8";
        g.beginPath(); g.arc(x, y, big ? 2.2 : 1.6, 0, TAU); g.fill();
      }
      if (f.over >= 0 && !f.held && hear < 0.35 && muse < 0.35) { // 指着哪
        const A = f.over * TAU - Math.PI / 2, x = cx + Math.cos(A) * outR, y = cy + Math.sin(A) * outR;
        g.fillStyle = "rgba(255,255,255,.22)"; g.beginPath(); g.arc(x, y, big ? 5.4 : 4, 0, TAU); g.fill();
        g.fillStyle = "#fff"; g.beginPath(); g.arc(x, y, big ? 2 : 1.6, 0, TAU); g.fill();
      }
      return !f.still && (off > 0.012 || (bt >= 0 && bt < 1) || Math.abs(whole - star) > 0.0008);
    };
  };
  /* 字幕条里的小盘，四十个像素：细点看不清，换成一圈三十二根短针。念过的亮着，跟着声音往外伸，橙色的星走在针尖上 */
  const dial = () => {
    const N = 32, len = new Float32Array(N), lit = new Float32Array(N);
    let star = -1, turn = 0;
    return (g, w, h, f) => {
      const dt = f.dt / 1000, c = Math.min(w, h) / 2, r0 = c * 0.66, room = c * 0.27, live = f.going && f.kind !== "load", seek = ["load", "think"].includes(f.kind), whole = f.kind === "write" ? f.done : f.whole, ease = f.still ? 1 : 1 - Math.exp(-dt * 16);
      if (star < 0 || f.still) star = whole; else star += (whole - star) * (1 - Math.exp(-dt * 9));
      if (seek && !f.still) turn = (turn + dt * 0.62) % 1;
      const hear = f.kind === "hear", red = f.kind === "err", bins = [[], [], [], [], []];
      let off = Math.abs(whole - star) > 0.0008 ? 1 : 0;
      for (let i = 0; i < N; i++) {
        const u = i / N, b = 15 * (1 - Math.abs(2 * u - 1)), a = Math.min(14, b | 0), v = live ? (f.bands[a] + (f.bands[a + 1] - f.bands[a]) * (b - a)) * 0.72 + f.level * 0.28 : 0;
        const back = (turn - u + 1) % 1, to = seek ? Math.max(0, 1 - back / 0.36) : f.kind === "rest" ? 0 : f.kind === "done" || u <= star ? 1 : 0;
        off = Math.max(off, Math.abs(v * f.gain - len[i]), Math.abs(to - lit[i]) * 0.5);
        len[i] += (v * f.gain - len[i]) * (v > len[i] ? ease * 1.6 > 1 ? 1 : ease * 1.6 : ease * 0.7);
        lit[i] += (to - lit[i]) * ease;
        bins[Math.round(lit[i] * 4)].push(i);
      }
      g.lineCap = "round";
      g.lineWidth = c * 0.072;
      bins.forEach((list, k) => {
        if (!list.length) return;
        g.strokeStyle = red ? "rgba(255,95,86,.9)" : hear ? "rgb(255,138,61)" : `rgba(244,242,238,${0.24 + 0.17 * k})`;
        g.beginPath();
        for (const i of list) { const A = (i / N) * TAU - Math.PI / 2, x = Math.cos(A), y = Math.sin(A), r1 = r0 + 0.5 + room * Math.min(1, len[i]); g.moveTo(w / 2 + x * r0, h / 2 + y * r0); g.lineTo(w / 2 + x * r1, h / 2 + y * r1); }
        g.stroke();
      });
      if (!["rest", "err", "hear", "load", "think", "write"].includes(f.kind)) {
        const A = star * TAU - Math.PI / 2, i = Math.floor(star * N) % N, r = r0 + room * 0.5 * Math.min(1, len[i]), x = w / 2 + Math.cos(A) * r, y = h / 2 + Math.sin(A) * r;
        g.fillStyle = "rgba(255,138,61,.3)";
        g.beginPath(); g.arc(x, y, c * 0.23, 0, TAU); g.fill();
        g.fillStyle = "#ff8a3d";
        g.beginPath(); g.arc(x, y, c * 0.125, 0, TAU); g.fill();
      }
      return !f.still && off > 0.01;
    };
  };
  return { name: "星盘", about: "一圈是整篇，橙色的星是念到哪", dark: true, axis: "whole", disc: true, panel: () => ({ wave: make() }), bar: () => ({ disc: dial() }) };
})();

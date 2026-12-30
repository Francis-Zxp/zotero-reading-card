/* 落点：几条细细的山脊线，从左到右就是整篇，一节是一座山。念过的是墨色，没念的浅着。
   山不动，动的是光：念出一个字，点那里亮一下，光沿着山脊往两边走，走远了就淡。
   （1.9.5 试用版里，线的高低跟着声音跳，后面几条再跟着跳一遍，看着像在抖。）换一句，点就飞到论文上那一行 */
RCListen.LOOKS.land = (() => {
  const { PI, abs, ceil, cos, exp, floor, max, min, round, sin, sqrt } = Math; // 一帧要算上万次：在这里取一次，快好几倍
  const clamp = (x, a = 0, b = 1) => max(a, min(b, x)), smooth = (x) => { x = clamp(x); return x * x * (3 - 2 * x); }, rgb = (s) => (String(s).match(/[\d.]+/g) || [0, 0, 0]).slice(0, 3).map(Number);
  // 左右留一点给两头淡出：画的和拖的用同一把尺子。字幕条上从句子开头那里起，不从播放键底下穿过去
  const inset = (w, h, mini) => (mini ? [w > 240 ? 52 : 18, 18] : [12, 12]);
  // 地形：每一节一座山，长的高一些；抹圆了，谷底不出尖
  const terrain = (inner, N) => {
    const cuts = [0, ...inner, 1];
    let raw = new Float32Array(N + 1);
    for (let s = 0; s < cuts.length - 1; s++) {
      const a = cuts[s], long = cuts[s + 1] - a, high = (0.4 + 0.6 * min(1, sqrt(long * (cuts.length - 1)) * 0.74)) * (0.62 + 0.38 * sin(s * 2.1 + 0.7)), lean = 0.8 + 0.5 * (sin(s * 2.4 + 0.9) * 0.5 + 0.5), turns = 2 * PI * max(1, round(long * 7));
      for (let i = max(0, ceil(a * N)); i <= cuts[s + 1] * N; i++) { const v = clamp((i / N - a) / max(1e-6, long)) ** lean; raw[i] = high * sin(PI * v) * (0.9 + 0.1 * sin(v * turns + s * 1.7)); }
    }
    for (let k = 0, r = max(1, round(N * 0.017)); k < 3; k++) {
      const out = new Float32Array(N + 1);
      for (let i = 0; i <= N; i++) { let m = 0; for (let d = -r; d <= r; d++) m += raw[clamp(i + d, 0, N)]; out[i] = m / (2 * r + 1); }
      raw = out;
    }
    const top = max(1e-6, ...raw);
    return raw.map((v, i) => (v / top) ** 1.12 * smooth(i / N / 0.1) * smooth((1 - i / N) / 0.1));
  };
  const STEP = 16; // 声音每 16 毫秒记一格
  const tape = (n) => { const v = new Float32Array(n); let head = 0; return { v, put: (x) => { head = (head + n - 1) % n; v[head] = x; }, ago: (ms) => { const q = clamp(ms / STEP, 0, n - 2), a = q | 0; return v[(head + a) % n] * (1 - q + a) + v[(head + a + 1) % n] * (q - a); } }; };
  const make = (mini) => {
    const echo = tape(100), mic = tape(240), sheets = {}; // 念的记一秒半，你说的记近四秒
    let acc = 0, mine = 0, loud = 0, breath = 0, flat = 1, ears = 0, wrote = 0, spot = -1, field = null, key = "", shape = "", lines = [];
    return (g, w, h, f, l) => {
      const K = mini ? 2 : h > 60 ? 7 : 5, gap = mini ? 3.4 : h > 60 ? 5.6 : 4.3, ground = h - (mini ? 6 : 9), tall = max(0, mini ? (h > 56 ? 7.7 : 10) - gap : (h - 12 - gap * (K - 1)) / 0.92), [A, Z0] = inset(w, h, mini), Z = w - Z0, N = max(40, round((Z - A) / 2)), { ink, rest, hot } = l.ink, dt = f.dt, kind = f.kind;
      const id = [N, f.cuts.join()].join("|");
      if (key !== id) { key = id; field = terrain(f.cuts, N); }
      const live = kind === "play" || kind === "say", plain = !["hear", "think", "say"].includes(kind), x0 = A + (Z - A) * (plain ? (kind === "write" ? f.done : f.whole) : 0.5), seekX = f.over >= 0 && plain ? A + (Z - A) * f.over : -1, low = kind === "say" ? 0.42 : 1;
      // 换一种状态，样子都是慢慢过去的
      const first = spot < 0 || f.still, near = (ms) => (first ? 1 : 1 - exp(-dt / ms));
      if (first || abs(spot - x0) > w) spot = x0; else spot += (x0 - spot) * near(120);
      flat += (low - flat) * near(260);
      ears += ((kind === "hear" ? 1 : 0) - ears) * near(200);
      wrote += ((kind === "write" ? f.done : 1) - wrote) * near(kind === "write" ? 240 : 1);
      // 声音：起得快、落得慢。往两边走的光，就是早一点的声音
      const now = live ? f.level * f.gain : 0;
      loud += (now - loud) * (1 - exp(-dt / (now > loud ? 55 : 130)));
      breath += (now - breath) * (1 - exp(-dt / (now > breath ? 130 : 420)));
      const yours = kind === "hear" ? f.level : 0;
      mine += (yours - mine) * (1 - exp(-dt / (yours > mine ? 100 : 200)));
      for (acc += dt; acc >= STEP; acc -= STEP) { echo.put(loud); mic.put(mine); }
      if (!g) return;
      const far = (j) => j / max(1, K - 1);
      const wide = mini ? 34 : h > 60 ? 74 : 54, fast = mini ? 0.13 : 0.17, sweep = kind === "think" || kind === "load" ? 0.5 - (f.still ? 0 : 0.42 * cos(f.t / 760)) : -1; // 等着的时候：一道光慢慢来回。动效关了就停在中间
      // 山脊上这一处多亮：离点多远，看的就是多早以前的声音
      const lit = (x) => {
        if (sweep >= 0) return (f.gain ? 0.8 * f.gain : 0.3) * exp(-(((x / w - sweep) * 7) ** 2));
        const d = abs(x - spot);
        return min(1, echo.ago(d / fast) ** 2.1 * 1.7 * exp(-d / wide) + (live ? 0.26 * exp(-((d / (wide * 0.3)) ** 2)) : 0));
      };
      const yAt = (x, j) => {
        const u = (x - A) / (Z - A), b = far(j);
        let v = 0;
        if (u > 0 && u < 1) {
          const i = clamp(u + (mini ? 0 : 0.03 * b)) * N, a = floor(i), s = smooth(u / 0.1) * smooth((1 - u) / 0.1);
          v = (field[a] * (1 - i + a) + field[min(N, a + 1)] * (i - a)) * (0.8 - 0.3 * b) * smooth(u / 0.07) * smooth((1 - u) / 0.07);
          v += s * b * (0.17 * sin(u * 6.4 + b * 2.3) + 0.09 * sin(u * 14.5 - b * 3.1 + 1.3) + 0.03 * sin(u * 27 + b * 6)); // 越往后越有自己的样子：远山错开一点
          v *= flat * (wrote < 1 ? smooth((wrote - u) * 12) : 1);
        }
        // 听你说话：说的声音是一座座山，从右往左走过去
        if (ears > 0.01) v = v * (1 - ears) + ears * (f.still ? 0.3 + 0.16 * sin(x * 0.09 + j) : mic.ago((Z - x) / 0.14 + j * 80)) ** 0.9 * 0.86 * (1 - 0.3 * b) * smooth((Z - x) / 60);
        return ground - j * gap - clamp(v, -0.1, 0.92) * tall;
      };
      const ends = mini ? [A - 12, A + 6, w - 24, w - 6] : [0, 26, w - 26, w], fade = (x) => smooth((x - ends[0]) / (ends[1] - ends[0])) * smooth((ends[3] - x) / (ends[3] - ends[2])); // 从哪开始显、哪开始淡
      const hear = kind === "hear", all = plain ? kind !== "rest" : hear, turn = hear ? w + 99 : round(spot * 4) / 4, soft = mini ? 16 : 30, deep = rgb(hear ? hot : ink), pale = rgb(rest);
      // 念过的深、没念的浅，中间过渡一小段
      const tone = (x, dim) => { const p = all ? smooth((turn + soft * 0.4 - x) / soft + 0.5) : 0; return `rgba(${pale.map((v, i) => round(v + (deep[i] - v) * p))},${(dim * (0.95 - 0.03 * p) * fade(x)).toFixed(3)})`; };
      const seven = (a, z) => Array.from({ length: 7 }, (_, i) => a + ((z - a) * i) / 6), marks = [...new Set([0, w, ...seven(ends[0], ends[1]), ...seven(ends[2], ends[3]), ...Array.from({ length: 9 }, (_, i) => turn + soft * (i / 4 - 1))])].filter((x) => x >= 0 && x <= w).sort((a, b) => a - b);
      // 山不动，就只描一次、整张留着，形状或颜色变了才重描。每一帧只贴两张图、盖一道渐变（在 Zotero 里比一条条重描省九成）
      const { width: W, height: H, ownerDocument: doc } = g.canvas, K0 = [id, w, h, W, H, flat.toFixed(2), (wrote * w).toFixed(1), ears > 0.01 ? f.t : ""].join("|");
      if (shape !== K0) { shape = K0; lines = Array.from({ length: K }, (_, j) => Array.from({ length: ceil(w / 2) + 1 }, (_, i) => yAt(i * 2, j))); }
      const layer = (name, look, paint) => {
        const s = (sheets[name] ||= { cv: doc.createElementNS("http://www.w3.org/1999/xhtml", "canvas") }), now = shape + "|" + look;
        if (s.now !== now) {
          if (s.cv.width !== W) s.cv.width = W;
          if (s.cv.height !== H) s.cv.height = H;
          const p = s.cv.getContext("2d");
          p.setTransform(1, 0, 0, 1, 0, 0);
          p.clearRect(0, 0, W, H);
          p.setTransform(l.k, 0, 0, l.k, 0, 0);
          p.lineJoin = p.lineCap = "round";
          for (let j = K - 1; j >= 0; j--) {
            const draw = () => { p.beginPath(); lines[j].forEach((y, i) => (i ? p.lineTo(i * 2, y) : p.moveTo(0, y))); };
            // 前面的山挡住后面的
            p.globalCompositeOperation = "destination-out";
            draw(); p.lineTo(w + 2, h + 2); p.lineTo(0, h + 2); p.closePath();
            p.fillStyle = "#000"; p.fill();
            p.globalCompositeOperation = "source-over";
            paint(p, j, draw);
          }
          s.now = now;
        }
        return s.cv;
      }, put = (cv) => g.drawImage(cv, 0, 0, W / l.k, H / l.k); // 一个像素对一个像素
      const mid = sweep >= 0 ? sweep * w : spot, reach = sweep >= 0 ? w * 0.36 : wide * 3, from = max(0, mid - reach), to = min(w, mid + reach);
      if (to > from && (live || sweep >= 0 || breath > 0.01 || loud > 0.01)) {
        // 先贴整张亮着的山脊，再把光没照到的地方擦掉
        put(layer("亮", hot, (p, j, draw) => {
          if (!j && !mini) { p.strokeStyle = `rgba(${hot},.2)`; p.lineWidth = 6; draw(); p.stroke(); }
          p.strokeStyle = `rgba(${hot},${(1 - 0.4 * far(j)).toFixed(3)})`; p.lineWidth = j ? 1.3 : 1.9; draw(); p.stroke();
        }));
        const veil = g.createLinearGradient(from, 0, to, 0), whole = g.globalAlpha;
        for (let i = 0; i <= 64; i++) { const x = from + ((to - from) * i) / 64; veil.addColorStop(i / 64, `rgba(0,0,0,${i % 64 ? ((1 - lit(x) * fade(x)) ** 1.5).toFixed(3) : 1})`); }
        g.globalAlpha = 1;
        g.globalCompositeOperation = "destination-out";
        g.fillStyle = veil; g.fillRect(0, 0, w + 1, h + 1);
        g.globalAlpha = whole;
        g.globalCompositeOperation = "destination-over"; // 平常的山脊垫在光底下
      }
      put(layer("静", [ink, rest, hear && hot, all, turn].join("|"), (p, j, draw) => {
        const wash = p.createLinearGradient(0, 0, w, 0);
        for (const x of marks) wash.addColorStop(x / w, tone(x, 1 - 0.66 * far(j)));
        p.strokeStyle = wash; p.lineWidth = j ? 1 : 1.4; draw(); p.stroke();
      }));
      g.globalCompositeOperation = "source-over";
      if (seekX >= 0) { g.fillStyle = `rgba(${ink},.55)`; g.beginPath(); g.arc(seekX, yAt(seekX, 0), 2.6, 0, 7); g.fill(); }
      // 那一点。两头的地最低，底下也要放得下它和外面那圈光（ground）
      const ty = yAt(spot, 0);
      if (!["hear", "write", "rest"].includes(kind) && !(kind === "err" && f.blank)) {
        const r = (mini ? 2.7 : 3.7) + breath * (mini ? 0.4 : 0.6);
        g.fillStyle = `rgba(${hot},${(0.16 + 0.08 * breath).toFixed(3)})`;
        g.beginPath(); g.arc(spot, ty, max(0, min(r * 2.1 + breath * (mini ? 0.6 : 1.4), h - ty)), 0, 7); g.fill();
        g.fillStyle = `rgb(${hot})`;
        g.beginPath(); g.arc(spot, ty, r, 0, 7); g.fill();
        if (f.who === "乙") { g.globalCompositeOperation = "destination-out"; g.beginPath(); g.arc(spot, ty, r * 0.45, 0, 7); g.fill(); g.globalCompositeOperation = "source-over"; }
      }
      l.from = [spot, ty]; // 点从这里飞出去
      return !f.still && (breath > 0.01 || echo.v.some((v) => v > 0.02) || abs(spot - x0) > 0.3 || abs(flat - low) > 0.01 || (ears > 0.01 && ears < 0.99) || (kind === "write" && abs(wrote - f.done) > 0.002));
    };
  };
  return { name: "落点", about: "山脊线是整篇，声音是沿着它走的光；换一句，点就落到论文上那一行", dark: false, axis: "whole", inset, flight: true, panel: () => ({ wave: make(false) }), bar: () => ({ bg: make(true) }) };
})();

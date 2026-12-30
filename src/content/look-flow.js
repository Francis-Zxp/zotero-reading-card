/* 流光：一条玻璃一样的光带，绕着自己的中轴慢慢翻。亮边、折进去的光芯和掠过表面的高光分开算。
   画布是透明的，两头和上下都淡到没有，放在哪张卡上都和卡是一体的 */
RCListen.LOOKS.flow = (() => {
  const TONES = { rest: [55, 149, 255], say: [55, 201, 167], think: [140, 150, 255], write: [140, 150, 255], hear: [255, 144, 58], err: [255, 104, 92], 甲: [44, 188, 239], 乙: [184, 110, 245] };
  const mix = (a, b, t) => a + (b - a) * t, glow = (x) => 1 / (1 + x * x), smooth = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
  const make = (mini) => {
    const { sin, cos, min, max, abs, sqrt } = Math, bands = new Float32Array(16), sum = [];
    let image, time = 0, energy = 0, spread = 0, twist = 0, speaker = 0, tint = TONES.rest.slice(), first = true;
    return (g, w, h, f, l) => {
      const live = f.going, wait = ["think", "write", "load"].includes(f.kind), pair = !!f.who && (f.kind === "play" || f.kind === "pause"), who = f.who === "乙" ? 1 : 0;
      const ease = f.still || first ? 1 : 1 - Math.exp(-f.dt / 72), to = f.kind === "rest" || f.kind === "err" ? 0.3 : f.kind === "pause" || f.kind === "done" ? 0.62 : wait ? 0.86 : 1, fold = wait ? 1 : 0, level = live ? f.level * f.gain : 0, color = TONES[f.kind] || TONES.rest;
      first = false;
      spread = mix(spread, to, ease);
      twist = mix(twist, fold, ease);
      speaker = mix(speaker, who, ease);
      energy = f.still ? 0 : mix(energy, level, 1 - Math.exp(-f.dt / (level > energy ? 34 : 110)));
      if ((live || wait) && !f.still) time += f.dt * (wait ? 0.00135 : 0.0018 + 0.0023 * energy) * (h > 80 ? 0.6 : 1) * (0.4 + 0.6 * f.gain);
      let off = abs(spread - to) + abs(twist - fold) + abs(speaker - who) + energy;
      for (let j = 0; j < 3; j++) { off += abs(tint[j] - color[j]) / 400; tint[j] = mix(tint[j], color[j], ease); }
      for (let j = 0; j < 16; j++) bands[j] = mix(bands[j], live ? f.bands[j] * f.gain : 0, ease);
      if (!g) return;
      const W = g.canvas.width, H = g.canvas.height;
      if (!image || image.width !== W || image.height !== H) image = g.createImageData(W, H);
      const t = time, px = image.data, k = W / w, amp = spread * (live ? 0.58 + 0.53 * sqrt(energy) : 1), sweep = ((t * 0.21 + 0.52) % 1.42) - 0.21, focus = 0.5 + 0.18 * sin(t * 0.84), two = mini && h > 56, cy = mini ? h - (two ? 7.5 : 8) : h / 2, radius = mini ? (two ? 4.3 : 5.4) : h * 0.34, soft = (mini ? 0.5 : 0.6) + 0.25 / k + (h > 80 ? 0.24 : 0), fadeX = mini ? 40 : 30, fadeY = mini ? 5 : 0.13 * h, room = mini ? 0 : h / 2 - 0.6 * fadeY, knee = 0.7 * room; // 字幕条里：贴着下沿走，字在它上面；折成两行时收矮一点
      px.fill(0);
      // 双人时先铺远处的薄带。换人说话，两条的明暗和宽窄交接
      for (let layer = 0; layer < (pair ? 2 : 1); layer++) {
        const second = (speaker >= 0.5) === (layer === 1), strength = pair ? (second ? speaker : 1 - speaker) : 1, [r, gg, b] = pair ? TONES[second ? "乙" : "甲"] : tint, side = pair && second ? -1 : 1;
        // 横着走到 x：中线偏多少，半条有多宽。返回最远伸到哪
        let band, taper, normal, face, mid, half, fit = 1, far = 0;
        const bend = (x) => {
          const u = x * 15, j = min(14, u | 0), lens = glow((x - focus) * 8), phase = x * (12.6 + 6 * twist) - t + 0.65 * sin(6 * x + t * 0.58), turn = 8.7 * x - 0.73 * t + 0.43 * sin(phase * 0.8) + (side < 0 ? 1.1 : 0);
          band = mix(bands[j], bands[j + 1], smooth(u - j)); taper = sin(Math.PI * x); normal = cos(turn); face = 0.5 + 0.5 * sin(turn);
          const size = radius * amp * (0.3 + 0.7 * taper) * mix(1, 0.26 + lens, twist) * fit, flex = 0.64 * sin(phase - 0.55) * side + 0.22 * cos(19 * x + t * 0.81) + 0.24 * (band - 0.32) * strength;
          mid = size * flex * (0.78 + 0.46 * band); half = size * (0.52 + 0.23 * band) * normal * (0.27 + 0.73 * strength);
          return abs(mid) + abs(half);
        };
        // 声音大的时候整条一起收住，留在画布里：最低点、最高点都看得全
        if (room) for (let x = 0.01; x < 1; x += 0.02) far = max(far, bend(x));
        if (far > knee) fit = (knee + (room - knee) * (1 - Math.exp((knee - far) / (room - knee)))) / far;
        for (let i = 0; i < W; i++) {
          const x = (i + 0.5) / W, edge = smooth((min(x, 1 - x) * w - 2) / fadeX);
          if (edge <= 0.004) continue;
          bend(x);
          const thick = abs(half), spot = glow((x - sweep) * 17), power = edge * (0.42 + 0.58 * strength) * (0.56 + 0.44 * taper) * (0.8 + 0.24 * band + 0.17 * spot) * (0.5 + 0.5 * spread);
          const core = half * (0.53 + 0.41 * face), shine = 0.56 + 0.4 * face + 0.54 * spot, width = soft * (0.75 + 0.25 * strength + 0.22 * spot), reach = thick + 6 + width * 14, y0 = max(0, Math.floor((mid - reach + cy) * k)), y1 = min(H, Math.ceil((mid + reach + cy) * k));
          for (let y = y0, q = (y0 * W + i) * 4; y < y1; y++, q += W * 4) {
            const at = (y + 0.5) / k, d = at - cy - mid, cut = smooth(min(at, h - at) / fadeY) * smooth((reach - abs(d)) / 7); // 上下也淡出去，看不出画布的边
            if (cut <= 0) continue;
            const z = min(1, max(0, thick - abs(d) + 0.5)), v = (d * normal >= 0 ? 1 : -1) * min(1, abs(d) / (thick + 0.01)), refract = glow(6 * (v + 0.65 - 0.54 * face)), film = z * (0.12 + 0.36 * face + 0.3 * v * v + 0.2 * v + 0.29 * spot + 0.23 * refract), rim = glow((d + half) / soft) * (0.64 - 0.23 * face) * spread, line = glow((d - core) / width), haze = glow((d - core) / (width * 4.5)) * (0.08 + 0.18 * spread);
            const s = power * cut, light = s * (film + rim + haze + line * 0.63), white = s * (line * shine * 186 + rim * 66 + z * (spot * 52 + refract * 34)), under = layer ? 1 - min(1, (line + 0.85 * z) * s) : 0, a0 = px[q + 3] / 255;
            // 先按“黑底上有多亮”算，再换成透明度：叠在什么底上都不发灰。每个颜色各自到顶就停：蓝先满，红和绿接着涨，最亮的那根线才会烧成白的；不停的话整条都是一个蓝，看不出前后
            const R = min(255, px[q] * a0 * under + r * light + white), G = min(255, px[q + 1] * a0 * under + gg * light + white), B = min(255, px[q + 2] * a0 * under + b * light + white), top = max(R, G, B);
            if (top < 0.6) { if (layer) px[q + 3] = 0; continue; }
            px[q] = (R / top) * 255; px[q + 1] = (G / top) * 255; px[q + 2] = (B / top) * 255; px[q + 3] = top;
          }
        }
      }
      g.putImageData(image, 0, 0);
      return !f.still && off > 0.02;
    };
  };
  const res = (w, h, win) => Math.min(win.devicePixelRatio || 1, h > 80 ? 1.5 : 1.8);
  return { name: "流光", about: "一条玻璃光带托住正在念的字", dark: true, res, panel: () => ({ wave: make(false) }), bar: () => ({ bg: make(true) }) };
})();

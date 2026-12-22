/* 框架图版面：吃一份 spec，吐一张 1760 宽的 SVG（默认 16:9，内容多就变高）。
   骨架只有一种：上面一句结论；左边“怎么做”；右边一张对照表（列 = 条件，行 = 证据）；下面“怎么用 / 要留意”。
   颜色只表示条件；最该看的那一列铺一层很淡的底色，全图只有这一处。 */
(function (root) {
  "use strict";
  const A = root.AtlasCore, { F, INK, tone, rect, line, path, circle, group, arrow, measure, P } = A;
  const W = 1760, H = 990, M = 56;
  // 字号：大标题 44 / 段标题 23 / 条件名 21 / 主数字 25 / 正文 17 / 小字、出处、图中标注 15（A4 横排打印约 7 号字）
  const Z = { title: 44, h: 23, name: 21, num: 25, b: 17, s: 15, c: 15 };
  const HL = { orange: "#FFF5EE", teal: "#EEF8F6", ochre: "#FCF6EA", blue: "#F1F5FB", grey: "#F6F7F8", ink: "#F6F7F8" };
  const G2 = "#5C616B"; // 小字用的灰：在白底上 6:1

  /* ---------- 小图标（线性，24 格） ---------- */
  const IC = {
    room: (c) => rect(-11, -10, 22, 20, { r: 2, stroke: c, sw: 1.6 }) + rect(-7, -6, 7, 5.5, { stroke: c, sw: 1.4 }) + rect(1.5, 1, 6.5, 5.5, { stroke: c, sw: 1.4 }),
    look: (c) => path("M-11 0C-7 -7 7 -7 11 0C7 7 -7 7 -11 0Z", { stroke: c, sw: 1.6 }) + circle(0, 0, 3.4, { stroke: c, sw: 1.6 }),
    hand: (c) => group(path("M-6 14c-4-3-7-7-8-11c-.7-2.6 2.4-4 4.2-2l3.3 4V-10.5a2.4 2.4 0 0 1 4.8 0V-1V-12.5a2.4 2.4 0 0 1 4.8 0V-1V-10.6a2.4 2.4 0 0 1 4.6 0V-3a2.2 2.2 0 0 1 4.3 0V4c0 6-3 10-8 10z", { stroke: c, sw: 2.1 }), -0.6, 0, { scale: 0.76 }),
    body: (c) => circle(-3.5, -8.6, 3.2, { stroke: c, sw: 1.6 }) + path("M-3.5 -5V3M-8.5 -3.4H2L8 -6.6M-3.5 3L-7 11M-3.5 3L0 11", { stroke: c, sw: 1.8 }) + path("M8.6 -11V-1.6M7 -11h3.2M7 -1.6h3.2", { stroke: c, sw: 1.3 }),
    opt: (c) => path("M-10 -9V10H11", { stroke: c, sw: 1.6 }) + path("M-7.5 -7C-3 -6 -3 6 10 7", { stroke: c, sw: 1.9 }),
    form: (c) => rect(-8.5, -11, 17, 22, { r: 2.4, stroke: c, sw: 1.6 }) + path("M-4 -5H4M-4 0H4M-4 5H1", { stroke: c, sw: 1.5 }),
    group: (c) => rect(-11.5, -9.5, 23, 19, { r: 5, stroke: c, sw: 1.5, dash: "3.4 2.8" }) + rect(-7, -4, 6.4, 8, { r: 1, stroke: c, sw: 1.6 }) + circle(4.8, 0, 3.6, { stroke: c, sw: 1.6 }),
    people: (c) => circle(-5, -5, 3.2, { stroke: c, sw: 1.6 }) + circle(5, -5, 3.2, { stroke: c, sw: 1.6 }) + path("M-11 8C-11 2 1 2 1 8M1.6 3.6C5 1.8 11 3 11 8", { stroke: c, sw: 1.6 }),
    ruler: (c) => rect(-11, -4.5, 22, 9, { r: 1.6, stroke: c, sw: 1.6 }) + path("M-6.5 -4.5V-1M-2.2 -4.5V.6M2.2 -4.5V-1M6.5 -4.5V.6", { stroke: c, sw: 1.4 }),
    chart: (c) => path("M-10 -10V10H11", { stroke: c, sw: 1.6 }) + path("M-5 6V1M0 6V-4M5 6V-8", { stroke: c, sw: 3 }),
    talk: (c) => path("M-10 -8.5H10V5H-1L-6 10V5H-10Z", { stroke: c, sw: 1.6 }),
    ai: (c) => path("M0 -11L2.6 -2.6L11 0L2.6 2.6L0 11L-2.6 2.6L-11 0L-2.6 -2.6Z", { stroke: c, sw: 1.6 }),
    book: (c) => path("M0 -7C-3 -9.6 -8 -9.6 -11 -8V8C-8 6.4 -3 6.4 0 9C3 6.4 8 6.4 11 8V-8C8 -9.6 3 -9.6 0 -7V9", { stroke: c, sw: 1.6 }),
    light: (c) => circle(0, 0, 4.4, { stroke: c, sw: 1.6 }) + path("M0 -11V-8M0 8V11M-11 0H-8M8 0H11M-7.8 -7.8L-5.6 -5.6M5.6 5.6L7.8 7.8M-7.8 7.8L-5.6 5.6M5.6 -5.6L7.8 -7.8", { stroke: c, sw: 1.6 }),
    sound: (c) => path("M-10 -3.4H-6L-1 -8V8L-6 3.4H-10Z", { stroke: c, sw: 1.6 }) + path("M3 -4C5 -1.6 5 1.6 3 4M6.6 -7.4C10.6 -3 10.6 3 6.6 7.4", { stroke: c, sw: 1.6 }),
    camera: (c) => rect(-11, -6.5, 15, 13, { r: 2.4, stroke: c, sw: 1.6 }) + path("M4 -2L11 -6V6L4 2", { stroke: c, sw: 1.6 }),
    vr: (c) => rect(-11, -5.5, 22, 12, { r: 4, stroke: c, sw: 1.6 }) + path("M-3 6.5L0 3L3 6.5M-8 -5.5C-8 -11 8 -11 8 -5.5", { stroke: c, sw: 1.6 }),
    brain: (c) => path("M0 -9C-3 -12 -9 -9.6 -8.6 -5C-12 -3 -11.4 3 -8 4C-8 9 -2.4 11 0 8C2.4 11 8 9 8 4C11.4 3 12 -3 8.6 -5C9 -9.6 3 -12 0 -9V8", { stroke: c, sw: 1.6 }),
    data: (c) => `<ellipse cx="0" cy="-7" rx="9.5" ry="3.6" fill="none" stroke="${c}" stroke-width="1.6"/>` + path("M-9.5 -7V7C-9.5 12 9.5 12 9.5 7V-7M-9.5 0C-9.5 5 9.5 5 9.5 0", { stroke: c, sw: 1.6 }),
  };

  /* ---------- 侧面的人（剖面图用，米） ---------- */
  const SIDE = {
    sit(x, y0, m, c, o = {}) { // x = 臀部位置，y0 = 地面像素；朝左
      const X = (d) => x + d * m * (o.flip ? -1 : 1), Y = (h) => y0 - h * m, k = o.k || 1;
      return path(`M${F(X(0))} ${F(Y(0.5))}L${F(X(-0.02))} ${F(Y(0.92))}`, { stroke: c, sw: 0.2 * m * k }) + path(`M${F(X(0))} ${F(Y(0.5))}L${F(X(-0.42))} ${F(Y(0.5))}L${F(X(-0.44))} ${F(Y(0.07))}`, { stroke: c, sw: 0.125 * m * k }) +
        path(`M${F(X(-0.02))} ${F(Y(0.9))}L${F(X(-0.2))} ${F(Y(0.72))}L${F(X(-0.48))} ${F(Y(0.79))}`, { stroke: c, sw: 0.075 * m * k }) + circle(X(-0.05), Y(1.16), 0.108 * m, { fill: c });
    },
    stand(x, y0, m, c) {
      const X = (d) => x + d * m, Y = (h) => y0 - h * m;
      return path(`M${F(X(0))} ${F(Y(0.88))}L${F(X(0))} ${F(Y(1.32))}`, { stroke: c, sw: 0.21 * m }) + path(`M${F(X(-0.045))} ${F(Y(0.86))}V${F(Y(0.05))}M${F(X(0.055))} ${F(Y(0.86))}V${F(Y(0.05))}`, { stroke: c, sw: 0.095 * m }) + circle(X(0), Y(1.57), 0.11 * m, { fill: c });
    },
    chair(x, y0, m, c) { const X = (d) => x + d * m, Y = (h) => y0 - h * m; return path(`M${F(X(-0.24))} ${F(Y(0.4))}H${F(X(0.2))}L${F(X(0.25))} ${F(Y(0.9))}M${F(X(0))} ${F(Y(0.4))}V${F(Y(0.03))}M${F(X(-0.2))} ${F(Y(0.03))}H${F(X(0.2))}`, { stroke: c, sw: 1.4 }); },
    desk(x, y0, w, m, c) { return path(`M${F(x)} ${F(y0 - 0.72 * m)}H${F(x + w * m)}M${F(x + 0.06 * m)} ${F(y0 - 0.72 * m)}V${F(y0)}M${F(x + (w - 0.06) * m)} ${F(y0 - 0.72 * m)}V${F(y0)}`, { stroke: c, sw: 1.6 }); },
  };

  // 相关系数取两位：先化成千分位整数再四舍五入，避免 .205 变成 .20
  const dec2 = (q) => { const k = Math.floor((Math.round(Math.abs(q) * 1000) + 5) / 10); return (q < 0 && k ? "−" : "") + (k >= 100 ? (k / 100).toFixed(2) : "." + String(k).padStart(2, "0")); };

  const mark = (p, svg) => (p ? `<g data-p="${A.esc(p)}">${svg}</g>` : svg); // 图上每一处都记着它在 JSON 里的位置：点一下就能改、能查出处

  /* 画一张图。sp.clean = 1 是“放进论文 / PPT 的干净版”：去掉页码、脚注和给自己看的话。
     左栏不给 y 就自动排；内容多了画布会变高，不缩字。 */
  function render(sp) {
    const font = sp.lang === "kr" || sp.lang === "ko" ? A.FONT_KR : A.FONT, clean = !!sp.clean;
    A.keep(sp.names); // 组名在哪儿都不拆成两行
    const tx = (x, y, s, o = {}) => { const t = A.text(x, y, s, { font, size: Z.b, ...o }); if (o.p) t.svg = mark(o.p, t.svg); return t; };
    const ctx = { font, tx, Z, INK, G2, W, H, M, IC, SIDE, HL };
    let out = "";
    const put = (s) => { out += typeof s === "string" ? s : s.svg; };

    /* ===== 头：出处 → 一句结论 → 一句展开 ===== */
    if (sp.cite) put(tx(M, 42, sp.cite, { size: Z.c, fill: G2, p: "cite" }));
    let ts = sp.titleSize || Z.title; const tw = (z) => measure(A.plain(sp.title || ""), z, 700, font);
    while (ts > 30 && tw(ts) > W - M * 2) ts -= 1; // 结论长就把字收小，收到 30 还放不下才折行
    const tt = tx(M, 96, sp.title || "", { size: ts, weight: 700, ls: "-0.4", width: W - M * 2, lh: 1.24, p: "title" }); put(tt);
    let dy = (tt.n - 1) * ts * 1.24;
    if (sp.sub) { const u = tx(M, 130 + dy, sp.sub, { size: 19, fill: INK.ink2, width: W - M * 2, lh: 1.42, p: "sub" }); put(u); dy += (u.n - 1) * 19 * 1.42; } else dy -= 26;

    const top = 154 + dy, LX = M, LW = sp.leftW || 400, RX = M + LW + (sp.gutter || 72), RW = W - M - RX;
    const at = {}; // 每一段标题的位置，画流程线要用
    const head = (x, y, w, b, p) => {
      let s = b.kicker ? tx(x, y, b.kicker, { size: Z.s, weight: 700, fill: G2, p: p + ".kicker" }).svg : "", yy = y + (b.kicker ? 30 : 6);
      s += tx(x, yy, b.letter, { size: Z.h, weight: 700, fill: INK.ink3 }).svg; at[b.letter] = { top: y - 13, mid: yy - 8 };
      if (b.src && !clean) s += tx(x + w, b.kicker ? y : yy, b.src, { size: Z.c, fill: G2, anchor: "end", p: p + ".page" }).svg;
      const t = tx(x + 24, yy, b.title, { size: Z.h, weight: 700, width: w - 24 - (b.src && !clean && !b.kicker ? measure(b.src, Z.c, 400, font) + 16 : 0), lh: 1.32, p: p + ".title" }); s += t.svg; yy += (t.n - 1) * Z.h * 1.32;
      if (b.sub) { const u = tx(x + 24, yy + 26, b.sub, { size: Z.s, fill: G2, width: w - 24, lh: 1.5, p: p + ".sub" }); s += u.svg; yy += 26 + (u.n - 1) * Z.s * 1.5; }
      return { svg: s, y: yy };
    };

    /* ===== 右：对照表（一张或上下几张；列宽相同，眼睛不用重新找位置） ===== */
    let lastH = 0, air = 0; // lastH = 上一次画的行说明有多高（从第一行基线往下算）；air = 内容少时每行多给的空
    // 横轴的名字写在左边那一栏里，长了就折行，刻度跟最后一行对齐
    const axisName = (s, yy, wide, p) => { if (!s || s === " ") return { svg: "", dy: 0 }; const t = tx(RX, yy + 11, s, { size: Z.s, fill: G2, width: wide, lh: 1.3, p }); return { svg: t.svg, dy: (t.n - 1) * Z.s * 1.3 }; };
    const label = (r, yy, lw, p) => {
      let s = "", q = yy; if (r.kicker) { const t = tx(RX, q, r.kicker, { size: Z.s, fill: G2, width: lw - 14, lh: 1.42, p: p + ".kicker" }); s += t.svg; q += 25 + (t.n - 1) * Z.s * 1.42; }
      if (r.label) { const t = tx(RX, q, r.label, { size: Z.b, weight: 700, width: lw - 14, lh: 1.42, p: p + ".label" }); s += t.svg; q += t.h; }
      if (r.sub) { const t = tx(RX, q + 1, r.sub, { size: Z.s, fill: G2, width: lw - 14, lh: 1.5, p: p + ".sub" }); s += t.svg; q += t.h; } lastH = q - yy; return s;
    };
    const table = (R, yTop, tp) => {
      const h = head(RX, yTop, RW, R, tp); put(h);
      if (R.path) { const g = root.AtlasPath.draw(R.path, { x: RX, y: h.y + 26, w: RW, tx, lang: sp.lang, p: tp }); let y = h.y + 26 + g.h + 14; put(g.svg); if (R.note && !clean) { const nt = tx(RX, y + 14, R.note, { size: Z.s, fill: G2, width: RW, lh: 1.5, p: tp + ".note" }); put(nt); y += nt.h + 4; } return y; }
      const lw = R.labelW || 170, n = R.cols.length, cw = (RW - lw) / n, pad = 16, ty = h.y + 22, cx = (i) => RX + lw + i * cw + pad, iw = cw - pad * 2;
      let body = "", y = ty + 32, defN = 0;
      R.cols.forEach((c, i) => {
        if (c.name == null) return;
        const cp = c.p || `${tp}.cols.${i}`; let ns = c.size || Z.name; while (ns > 15 && measure(c.name, ns, 700, font) > iw) ns -= 1;
        const nm = tx(cx(i), y, c.name, { size: ns, weight: 700, fill: tone(c.tone).deep, p: cp + ".name", width: iw, lh: 1.3 });
        const room = iw - nm.w - 9; body += nm.svg + (c.full && measure(c.full, Z.s, 400, font) <= room ? tx(cx(i) + nm.w + 9, y, c.full, { size: Z.s, fill: G2, p: cp + ".full" }).svg : "");
        if (c.def) { const d = tx(cx(i), y + 25, c.def, { size: Z.b, fill: INK.ink2, width: iw, lh: 1.42, p: cp + ".def" }); body += d.svg; defN = Math.max(defN, d.n); }
      });
      y += (defN ? 25 + (defN - 1) * Z.b * 1.42 : 0) + 13;
      R.rows.forEach((r, ri) => {
        const p = r.rp || `${tp}.rows.${ri}`;
        if ((ri && r.rule !== 0) || r.rule) { body += line(RX, y, W - M, y, { stroke: r.strong ? INK.ink3 : INK.line, sw: 1 }); }
        const y0 = y + (r.padT == null ? 12 : r.padT) + (r.rule === 0 ? 0 : ri ? air : air * 0.3);
        if (r.k === "scene") {
          if (air) r.h = Math.min(200, (r.h0 = r.h0 || r.h) + air * 2.4);
          body += label(r, y0 + 18, lw, p);
          r.cells.forEach((d, i) => { const box = { x: cx(i), y: y0, w: iw, h: r.h, col: R.cols[i], i, all: r.cells, lang: sp.lang, sketch: r.sketch }; body += mark(`${p}.v.${i}`, typeof d === "function" ? d({ ...ctx, ...box }) : scene(r.scene, d, box, tx)); });
          let hh = r.h; if (r.caps) { let m = 0; r.caps.forEach((c, i) => { if (!c) return; const t = tx(cx(i), y0 + r.h + 25, c, { size: Z.b, weight: R.cols[i].hl ? 700 : 400, width: iw, lh: 1.42, p: `${p}.caps.${i}` }); body += t.svg; m = Math.max(m, t.n); }); if (m) hh += 33 + (m - 1) * Z.b * 1.42; }
          y = y0 + Math.max(hh, 18 + lastH) + (r.padB == null ? 12 : r.padB);
        }
        if (r.k === "bars") {
          const N = (q) => (typeof q === "number" ? q : parseFloat(String(q).replace("−", "-"))), one = r.series.length === 1 && !r.series[0];
          const bh = r.bh || (one ? 26 : 21), st = r.step || (one ? 40 : 40), sl = one ? 0 : r.seriesW || Math.min(120, Math.max(...r.series.map((q) => measure(q, Z.s, 400, font))) + 13), max = r.max || Math.max(...r.cells.flat().map(N).filter(Number.isFinite)), dw = r.diff && r.diff.some((q) => q && q.some(Boolean)) ? 50 : 0;
          const nw = Math.max(...r.cells.flat().map((q) => measure(r.fmt ? r.fmt(q) : String(q == null ? "" : q), Z.num, 700, font))), full = iw - sl - (r.numW || nw + dw + 14);
          body += label(r, y0 + 14, lw, p);
          if (r.scale) { // 量表分没有真正的 0：画成刻度上的点，不画横条、不算百分比
            const [mn, mx] = r.scale, tw = iw - sl - nw - 26, X = (i, v) => cx(i) + sl + 7 + (tw - 7) * Math.min(1, Math.max(0, (v - mn) / (mx - mn))), k = mx - mn, tk = Array.from({ length: k <= 10 ? Math.round(k) + 1 : 6 }, (_, j) => mn + (k * j) / (k <= 10 ? Math.round(k) : 5));
            r.cells.forEach((v, i) => { const t = tone(R.cols[i].tone); v.forEach((q, j) => {
              const cy = y0 + j * 34 + 9, val = N(q); if (!one) body += tx(cx(i), cy + 5.4, r.series[j], { size: Z.s, fill: G2, p: `${p}.series.${j}` }).svg;
              body += line(X(i, mn), cy, X(i, mx), cy, { stroke: "#D9DCE2", sw: 2 }); tk.forEach((z) => { body += line(X(i, z), cy - 3.5, X(i, z), cy + 3.5, { stroke: "#CDD1D8", sw: 1.2 }); });
              if (!Number.isFinite(val)) return; body += mark(`${p}.v.${i}.${j}`, circle(X(i, val), cy, 8, { fill: R.cols[i].tone === "grey" ? "#8E95A1" : t.c, stroke: "#fff", sw: 1.6 }) + tx(cx(i) + iw - 4, cy + 8.6, String(q), { size: Z.num, weight: 700, fill: t.deep, anchor: "end" }).svg);
            }); const by = y0 + (v.length - 1) * 34 + 31; [mn, mx].forEach((z) => { body += tx(X(i, z), by, String(z), { size: Z.s, fill: G2, anchor: "middle" }).svg; }); });
            y = y0 + Math.max((r.series.length - 1) * 34 + 36, lastH - 4) + (r.padB == null ? 10 : r.padB);
          } else {
          r.cells.forEach((v, i) => v.forEach((q, j) => {
            const c = R.cols[i], yy = y0 + j * st, val = N(q), bw = Number.isFinite(val) && max > 0 ? Math.max(1.5, (full * Math.abs(val)) / max) : 0, t = tone(c.tone);
            if (!one) body += tx(cx(i), yy + bh - 4.6 - (bh - 21) / 2, r.series[j], { size: Z.s, fill: G2, p: `${p}.series.${j}` }).svg;
            if (!Number.isFinite(val)) { body += tx(cx(i) + sl, yy + bh - 4, q == null || q === "" ? "—" : String(q), { size: Z.b, fill: G2, p: `${p}.v.${i}.${j}` }).svg; return; }
            const nt = tx(cx(i) + sl + bw + 8, yy + bh / 2 + 9.1, r.fmt ? r.fmt(q) : String(q), { size: Z.num, weight: 700, fill: t.deep });
            body += mark(`${p}.v.${i}.${j}`, rect(cx(i) + sl, yy, bw, bh, { r: 2, fill: c.tone === "grey" ? "#BFC4CC" : t.c }) + nt.svg);
            const d = r.diff && r.diff[i] && r.diff[i][j]; if (d) body += tx(cx(i) + sl + bw + 8 + nt.w + 8, yy + bh / 2 + 8.1, d, { size: Z.b, weight: 700, fill: t.deep }).svg;
          }));
          let fh = 0; (r.foots || []).forEach((q, i) => { if (!q) return; const t = tx(cx(i) + (r.footX || 0), y0 + r.series.length * st - (st - bh) + 23, q, { size: Z.s, fill: G2, width: iw, lh: 1.45, p: `${p}.foots.${i}` }); body += t.svg; fh = Math.max(fh, 12 + t.h); });
          y = y0 + Math.max(r.series.length * st - (st - bh) + fh, r.minH || 0, lastH - 4) + (r.padB == null ? 14 : r.padB);
          }
        }
        if (r.k === "coef") { // 系数：从中间的 0 往两边走
          const bh = 16, N = (q) => parseFloat(String(q).replace("−", "-")), CS = R.rows.filter((q) => q.k === "coef"), all = CS.flatMap((q) => q.cells.map(N)).filter(Number.isFinite), neg = all.some((q) => q < 0), pos = all.some((q) => q >= 0);
          const nw = Math.max(...CS.flatMap((q) => q.cells.map((z, i) => measure(String(z) + (q.sig && q.sig[i] ? " " + q.sig[i] : ""), 19, 700, font)))) + 10, mid = r.zero != null ? iw * r.zero : neg && pos ? iw / 2 : neg ? iw - 4 : 4, lim = r.lim || Math.max(...all.map(Math.abs), 1e-6), k = Math.max(8, Math.min(neg ? mid - nw : 1e9, pos ? iw - mid - nw : 1e9)) / lim;
          body += label(r, y0 + 14, lw, p);
          r.cells.forEach((q, i) => {
            const c = R.cols[i], v = N(q), t = tone(r.tone || c.tone), x0 = cx(i) + mid, sg = r.sig && r.sig[i], off = sg === "ns" || sg === "n.s."; body += line(x0, y0 - 7, x0, y0 + bh + 7, { stroke: "#C4C9D1", sw: 1.2 });
            if (!Number.isFinite(v)) { body += tx(x0 + 10, y0 + 14, "—", { size: Z.b, fill: G2 }).svg; return; }
            const w = Math.max(1.5, Math.abs(v) * k), s = String(q).replace("-", "−") + (sg && !off ? " " + sg : "");
            body += mark(`${p}.v.${i}`, rect(v < 0 ? x0 - w : x0, y0, w, bh, { r: 2, fill: off ? "#DADDE3" : (r.tone || c.tone) === "ink" ? "#7A808C" : t.c }) + tx(v < 0 ? x0 - w - 8 : x0 + w + 8, y0 + 14.4, s, { size: 19, weight: 700, fill: off ? G2 : t.deep, anchor: v < 0 ? "end" : "start" }).svg);
          });
          y = y0 + Math.max(bh, lastH - 6) + (r.padB == null ? 12 : r.padB);
        }
        if (r.k === "nums") {
          const st = r.step || 29; let ny = y0 + 12; r.lines.forEach((l, j) => {
            // 一格里分几个场景的：一行放得下就排一行，放不下就上下叠（四个的先试两两一行），不让前一个压到后一个
            const many = l.cells.filter(Array.isArray), most = Math.max(1, ...many.map((v) => v.length)), need = Math.max(0, ...many.flat().map((q) => measure(String(q == null ? "" : q), Z.b, 700, font)));
            let per = most; while (!r.subW && per > 1 && (most % per || need > iw / per - 10)) per--;
            const lp = l.p || `${p}.lines.${j}`, yy = ny, lt = tx(RX, yy, l.label, { size: Z.b, weight: 700, width: lw - 10, lh: 1.42, p: lp + ".label" }); body += lt.svg; let mn = lt.n, ex = 0;
            if (l.sub) { const u = tx(RX, yy + (lt.n - 1) * Z.b * 1.42 + 23, l.sub, { size: Z.s, fill: G2, width: lw - 10, lh: 1.45, p: lp + ".sub" }); body += u.svg; ex = 20 + (u.n - 1) * Z.s * 1.45; }
            l.cells.forEach((v, i) => { const c = R.cols[i], on = c.hl && !l.mute; if (Array.isArray(v)) { const sw = r.subW || iw / per; mn = Math.max(mn, Math.ceil(v.length / per)); v.forEach((q, k) => { if (q == null || q === "") return; body += tx(cx(i) + (k % per) * sw, yy + Math.floor(k / per) * Z.b * 1.42, q, { size: Z.b, weight: on ? 700 : 400, fill: on ? tone(c.tone).deep : INK.ink2, p: `${lp}.v.${i}.${k}` }).svg; }); } else if (v != null && v !== "") { const t = tx(cx(i), yy, v, { size: Z.b, weight: on ? 700 : 400, fill: on ? tone(c.tone).deep : INK.ink2, width: iw, lh: 1.42, p: `${lp}.v.${i}` }); body += t.svg; mn = Math.max(mn, t.n); } });
            ny += st + Math.max((mn - 1) * Z.b * 1.42, (lt.n - 1) * Z.b * 1.42 + ex) + (sp.auto && j < r.lines.length - 1 && (l.sub || lt.n > 1) ? 9 + air * 0.5 : 0);
            if (l.note) body += tx(cx(l.noteAt || 0) + (l.noteX || 0), yy, l.note, { size: Z.s, fill: G2 }).svg;
          });
          y = ny - 12 + (r.padB == null ? 0 : r.padB);
        }
        if (r.k === "text") {
          body += label(r, y0 + 16, lw, p); let mh = 0;
          r.cells.forEach((c, i) => { if (!c || (!c.t && !c.draw)) return; const ls = String(c.t || "").split("\n"); if (!c.draw && ls.some((q) => /^[✓✗]/.test(q))) {
            let yy = y0 + 18, sv = "", was = ""; const k = tone(R.cols[i].tone); ls.forEach((q) => { const m = /^([✓✗])\s*/.exec(q); if (m) was = m[1]; else if (was) yy -= 3; /* 没带记号的是接着上一句说的：同一种颜色，挨近些 */ const txx = q.slice(m ? m[0].length : 0), t = tx(cx(i) + 26, yy, txx, { size: Z.b, width: iw - 26, lh: 1.42, weight: R.cols[i].hl ? 700 : 400, fill: was === "✗" ? G2 : INK.ink }); const gx = cx(i) + 8, gy = yy - 6; sv += (m ? (m[1] === "✓" ? circle(gx, gy, 8.5, { fill: t && k.c === undefined ? INK.ink : R.cols[i].tone === "grey" ? "#7D838E" : k.c }) + path(`M${F(gx - 3.8)} ${F(gy + 0.2)}l2.8 2.9l5 -5.6`, { stroke: "#fff", sw: 1.9 }) : circle(gx, gy, 7.8, { fill: "#fff", stroke: "#A4A9B3", sw: 1.4 }) + path(`M${F(gx - 2.8)} ${F(gy - 2.8)}l5.6 5.6M${F(gx + 2.8)} ${F(gy - 2.8)}l-5.6 5.6`, { stroke: "#7D838E", sw: 1.7 })) : "") + t.svg; yy += t.h + 5; });
            body += mark(`${p}.v.${i}`, sv); mh = Math.max(mh, yy - y0 - 10); return; }
          const g = c.draw ? c.draw({ ...ctx, x: cx(i), y: y0, w: iw, h: r.gh || 0, col: R.cols[i] }) : ""; const t = tx(cx(i), y0 + (r.gh || 0) + 18, c.t || "", { size: Z.b, width: iw, lh: 1.48, weight: R.cols[i].hl ? 700 : 400, fill: R.cols[i].hl ? INK.ink : INK.ink2, p: `${p}.v.${i}` }); body += g + t.svg; mh = Math.max(mh, (r.gh || 0) + t.h); });
          y = y0 + Math.max(mh, r.minH || 0, lastH) + (r.padB == null ? 8 : r.padB);
        }
        if (r.k === "check") { // 有 / 没有 / 部分
          body += label(r, y0 + 14, lw, p);
          r.cells.forEach((v, i) => { const t = tone(R.cols[i].tone), x = cx(i) + 9, yy = y0 + 9; body += mark(`${p}.v.${i}`, v === true ? path(`M${F(x - 7)} ${F(yy)}l5 5.4l10 -11`, { stroke: t.deep, sw: 2.8 }) : v === false ? line(x - 7, yy, x + 7, yy, { stroke: "#B4BAC4", sw: 2.4 }) : tx(cx(i), y0 + 15, String(v == null ? "" : v), { size: Z.b, fill: INK.ink2, width: iw, lh: 1.42 }).svg); });
          y = y0 + Math.max(20, lastH - 6) + (r.padB == null ? 10 : r.padB);
        }
        if (r.k === "strip") { // 一排格子：深浅 = 大小；灰字 = 不显著；粗框 = 差不多一样强的一段
          const nc = r.x.length, w = iw / nc, ch = r.ch || 34; let yy = y0;
          if (r.axis != null) { const a = axisName(r.axis, yy, lw + pad - 10, p + ".axis"); body += a.svg; yy += a.dy; r.cells.forEach((v, i) => { if (v) r.x.forEach((q, j) => { body += tx(cx(i) + w * (j + 0.5), yy + 11, q, { size: Z.s, fill: G2, anchor: "middle" }).svg; }); }); yy += 19; }
          body += label(r, yy + (r.sub || r.kicker ? 15 : ch / 2 + 5.6), lw, p);
          r.cells.forEach((v, i) => {
            if (!v) return; const t = tone(r.tones ? r.tones[i] : r.tone), lim = r.lims ? r.lims[i] : r.lim, pk = (r.peaks || (r.peak ? [r.peak] : [])).filter((q) => q[0] === i).map((q) => q[1]), ns = (r.ns && r.ns[i]) || [];
            v.forEach((q, j) => { if (q == null || !Number.isFinite(+q)) { body += rect(cx(i) + w * j + 1, yy, w - 2, ch, { r: 3, fill: "#F3F4F6" }); return; } const a2 = Math.min(1, Math.abs(q) / lim); body += mark(`${p}.v.${i}.${j}`, rect(cx(i) + w * j + 1, yy, w - 2, ch, { r: 3, fill: t.c, opacity: 0.07 + 0.72 * Math.pow(a2, 1.7) }) + tx(cx(i) + w * (j + 0.5), yy + ch / 2 + 5.4, dec2(+q), { size: w < 34 ? 13.5 : 16, anchor: "middle", weight: pk.includes(j) ? 700 : 400, fill: ns.includes(j) ? "#858B96" : INK.ink }).svg); });
            (r.ranges || (r.range ? [r.range] : [])).forEach((g) => { if (g[0] === i) body += rect(cx(i) + w * g[1] - 1.5, yy - 2.5, w * (g[2] - g[1] + 1) + 3, ch + 5, { r: 5.5, stroke: INK.ink, sw: 2.2 }); });
          });
          let sh = 0; (r.says || []).forEach((q, i) => { if (!q) return; const soft = q.soft != null, t = tx(cx(i), yy + ch + 24, soft ? q.soft : q, { size: soft ? Z.s : Z.b, width: iw, weight: soft ? 400 : 700, lh: 1.42, fill: soft ? G2 : tone(r.tones ? r.tones[i] : r.tone).deep, p: `${p}.says.${i}` }); body += t.svg; sh = Math.max(sh, 32 + (t.n - 1) * Z.b * 1.42); });
          y = yy + Math.max(ch + sh, r.minH || 0, lastH - 2) + (r.padB == null ? 12 : r.padB);
        }
        if (r.k === "range") { // 一根轴：粗的一段 = 差不多一样强的范围，点 = 最强处，右边是数
          const { min, max, ticks, unit } = r.axis, nw = r.numW || 74, X = (i, v) => cx(i) + 6 + ((iw - nw - 12) * (v - min)) / (max - min); let yy = y0;
          if (r.head) { const a = axisName(r.head, yy, lw + pad - 10, p + ".axis.t"); body += a.svg; yy += a.dy; r.cells.forEach((v, i) => { if (v) ticks.forEach((q, j) => { body += tx(X(i, q), yy + 11, q + (j === ticks.length - 1 && unit ? " " + unit : ""), { size: Z.s, fill: G2, anchor: "middle" }).svg; }); }); yy += 20; }
          const cy = yy + 15; body += label(r, yy + 20.6, lw, p);
          r.cells.forEach((v, i) => {
            if (!v) return; const t = tone(r.tones ? r.tones[i] : R.cols[i].tone); body += line(X(i, min), cy, X(i, max), cy, { stroke: "#DDE0E5", sw: 2 }); ticks.forEach((q) => { body += line(X(i, q), cy - 4, X(i, q), cy + 4, { stroke: "#CDD1D8", sw: 1.2 }); });
            body += mark(`${p}.v.${i}`, line(X(i, v.from), cy, X(i, v.to), cy, { stroke: t.c, sw: 11 }) + (v.at == null ? "" : circle(X(i, v.at), cy, 5, { fill: "#fff", stroke: t.deep, sw: 2.6 })) + (v.val == null || v.val === "" ? "" : tx(cx(i) + iw, cy + 8.4, String(v.val), { size: Z.num, weight: 700, fill: t.deep, anchor: "end" }).svg));
          });
          y = yy + Math.max(30, lastH + 6) + (r.padB == null ? 10 : r.padB);
        }
        if (r.k === "zones") { // 对着上面的格子标一段一段的意思
          const nc = r.n, w = r.axis ? 0 : iw / nc, zx = (i, q) => (r.axis ? cx(i) + 6 + ((iw - (r.numW || 74) - 12) * (q - r.axis.min)) / (r.axis.max - r.axis.min) : cx(i) + w * q); body += label(r, y0 + 14, lw, p);
          r.cells.forEach((zs, i) => (zs || []).forEach(([p1, q, name, on, shift]) => { const x1 = zx(i, p1) + 2, x2 = zx(i, q) - 2, c = on ? (r.tones ? tone(r.tones[i]).c : INK.ink) : "#B4BAC4"; body += path(`M${F(x1)} ${F(y0)}V${F(y0 + 5)}H${F(x2)}V${F(y0)}`, { stroke: c, sw: on ? 2 : 1.3 }) + (shift == null ? tx((x1 + x2) / 2, y0 + 22, name, { size: Z.c, fill: on ? (r.tones ? tone(r.tones[i]).deep : INK.ink) : G2, weight: on ? 700 : 400, anchor: "middle" }) : tx(x1 + shift, y0 + 22, name, { size: Z.c, fill: on ? (r.tones ? tone(r.tones[i]).deep : INK.ink) : G2, weight: on ? 700 : 400 })).svg; }));
          y = y0 + (r.h || 28) + (r.padB == null ? 8 : r.padB);
        }
        if (r.rule !== 0 && r.k !== "zones") y += air * 0.8;
        if (r.k === "draw") { body += label(r, y0 + 16, lw, p) + r.draw({ ...ctx, cx, iw, cw, y: y0, RX, lw }); y = y0 + r.h; }
      });
      if (R.draw) body += R.draw({ ...ctx, cx, iw, cw, y0: ty, y, RX, lw });
      // 该看的那一列：从列头一直铺到底
      R.cols.forEach((c, i) => { if (c.hl) put(rect(RX + lw + i * cw, ty, cw, y - ty, { fill: HL[c.tone] || HL.grey })); });
      put(rect(RX, ty, RW, 2.2, { fill: INK.ink })); put(body); put(line(RX, y, W - M, y, { stroke: INK.ink, sw: 1.4 }));
      if (R.note && !clean) { const nt = tx(RX, y + 22, R.note, { size: Z.s, fill: G2, width: RW, lh: 1.5, p: tp + ".note" }); put(nt); y += nt.h + 4; }
      return y;
    };
    const rights = Array.isArray(sp.right) ? sp.right : sp.right ? [sp.right] : [];
    const allR = () => { let q = top + 26 - (sp.rightGap || 40); rights.forEach((R, i) => { q = table(R, q + (sp.rightGap || 40), R.tp || "tables." + i); }); return q; };

    /* ===== 左：怎么做 ===== */
    const block = (b, bi, y) => {
      if (b.k === "pic") { // 原文里的一张图：照原样放，写明是哪一张、第几页
        const x = LX + 24, wd = LW - 24, k = Math.min(wd / b.w, 340 / b.h, 1.6), iw = b.w * k, ih = b.h * k, t = tx(x, y, b.label, { size: Z.s, weight: 700, fill: G2, width: wd - 60, lh: 1.4, p: b.jp + ".label" }), y1 = y + (t.n - 1) * Z.s * 1.4 + 13;
        put(t); if (b.src && !clean) put(tx(LX + LW, y, b.src, { size: Z.c, fill: G2, anchor: "end", p: b.jp + ".page" }));
        put(mark(b.jp + ".pic", `<image x="${F(x)}" y="${F(y1)}" width="${F(iw)}" height="${F(ih)}" href="${b.data}" preserveAspectRatio="none"/>` + rect(x, y1, iw, ih, { r: 3, stroke: INK.line, sw: 1 })));
        return y1 + ih;
      }
      const p = b.jp || "how." + bi, h = head(LX, y, LW, b, p), y0 = h.y + (b.gap || 28); let end = h.y; put(h);
      if (b.k === "steps") {
        const st = b.stepH || 41, x = LX + 24 + 15, hs = b.steps.map((s) => tx(0, 0, s.t, { size: Z.b, weight: s.add ? 700 : 400, width: LW - 24 - 46, lh: 1.36 }).n);
        let yy = y0 + 4; const ys = hs.map((n) => { const v = yy; yy += st + (n - 1) * Z.b * 1.36; return v; });
        put(line(x, ys[0], x, ys[ys.length - 1], { stroke: "#C9CDD4", sw: 1.5 }));
        b.steps.forEach((s, i) => {
          put(circle(x, ys[i], 16.5, s.add ? { fill: INK.ink } : { fill: "#fff", stroke: "#C9CDD4", sw: 1.3 }));
          put(group((IC[s.icon] || IC.ai)(s.add ? "#fff" : "#5E646E"), x, ys[i], { scale: 0.86 }));
          const st1 = tx(x + 30, ys[i] + 5.6, s.t, { size: Z.b, weight: s.add ? 700 : 400, fill: s.add ? INK.ink : INK.ink2, width: LW - 24 - 46, lh: 1.36, p: `${p}.steps.${i}.t` }); put(st1);
          if (s.tail) put(tx(x + 30 + st1.w + 10, ys[i] + 5.6, s.tail, { size: Z.s, fill: G2 }));
        });
        end = ys[ys.length - 1] + 16.5 + (hs[hs.length - 1] - 1) * Z.b * 1.36; at[b.letter].end = ys[ys.length - 1] + 16.5; at[b.letter].x = x;
      }
      if (b.k === "dots") {
        const lw = b.labelW || Math.min(170, Math.max(...b.rows.map((r) => measure(r.t, 16.5, 400, font))) + 14), x0 = LX + 24 + lw, w = LW - 24 - lw - 6, X = (v) => x0 + (w * (v - b.min)) / (b.max - b.min), rh = b.rowH || 28, y1 = y0 + 26, gx = b.groups.map((g, j) => X(b.rows[0].v[j][0])), gw = b.groups.map((g) => measure(g.name, Z.s, 700, font));
        if (b.groups.length === 2 && Math.abs(gx[1] - gx[0]) < (gw[0] + gw[1]) / 2 + 14) { const m = (gx[0] + gx[1]) / 2, d = (gw[0] + gw[1]) / 4 + 7, s = gx[1] >= gx[0] ? 1 : -1; gx[0] = m - s * d; gx[1] = m + s * d; } // 两个名字挤在一起就往两边让
        b.groups.forEach((g, j) => put(tx(Math.min(LX + LW - gw[j] / 2, Math.max(x0 + gw[j] / 2 - 10, gx[j])), y0 + 2, g.name, { size: Z.s, weight: 700, fill: tone(g.tone).deep, anchor: "middle", p: g.p || `${p}.groups.${j}` })));
        const sp1 = (b.max - b.min) / 6 > 1 ? (b.max - b.min) / (b.max - b.min > 12 ? 5 : 6) : 1; for (let v = b.min; v <= b.max + 1e-6; v += sp1) put(line(X(v), y1 - 10, X(v), y1 + (b.rows.length - 1) * rh + 11, { stroke: INK.line2, sw: 1 }));
        b.rows.forEach((r, i) => {
          const yy = y1 + i * rh; put(tx(LX + 24, yy + 5.4, r.t, { size: 16.5, fill: INK.ink2, p: `${p}.rows.${i}.t` }));
          r.v.forEach((q, j) => { const [md, a, z] = q; if (!Number.isFinite(+md)) return; const t = tone(b.groups[j].tone); if (a != null && z != null) put(line(X(a), yy, X(z), yy, { stroke: j ? "#B9BEC8" : "#DDE0E5", sw: 7, cap: "butt" })); put(mark(`${p}.rows.${i}.v.${j}`, circle(X(md), yy, 6, { fill: t.c, stroke: "#fff", sw: 1.4 }))); });
        });
        const yb = y1 + b.rows.length * rh + 8; (b.ticks || [b.min, b.max]).forEach((v) => put(tx(X(v), yb, String(v), { size: Z.s, fill: G2, anchor: "middle" }))); end = yb;
        if (b.note && !clean) { const t = tx(LX + 24, yb + 27, b.note, { size: Z.s, fill: G2, width: LW - 24, lh: 1.55, p: p + ".note" }); put(t); end = yb + 27 + t.h - 18; }
        if (b.more) { put(line(LX + 24, end + 17, LX + LW, end + 17, { stroke: INK.line, sw: 1 })); const t = tx(LX + 24, end + 41, b.more, { size: Z.s, fill: INK.ink2, width: LW - 24, lh: 1.55, p: p + ".more" }); put(t); end += 41 + t.h - 18; }
      }
      if (b.k === "bars") { // 左栏的小横条
        const mw = Math.min(150, Math.max(...b.rows.map((r) => measure(r.t, 16, 400, font))) + 12), full = LW - 24 - mw - 74, max = b.max || Math.max(...b.rows.map((r) => Math.abs(parseFloat(r.v))).filter(Number.isFinite), 1e-6);
        b.rows.forEach((r, i) => { const yy = y0 + i * 30, t = tone(r.tone || "grey"), v = parseFloat(r.v), bw = Number.isFinite(v) ? Math.max(1.5, (full * Math.abs(v)) / max) : 0; put(tx(LX + 24, yy + 4, r.t, { size: 16, fill: INK.ink2, p: `${p}.rows.${i}.t` })); put(mark(`${p}.rows.${i}.v`, rect(LX + 24 + mw, yy - 9, bw, 16, { r: 2, fill: (r.tone || "grey") === "grey" ? "#BFC4CC" : t.c }) + tx(LX + 24 + mw + bw + 8, yy + 5.4, String(r.v), { size: 18, weight: 700, fill: t.deep }).svg)); });
        end = y0 + (b.rows.length - 1) * 30 + 10; if (b.note && !clean) { const t = tx(LX + 24, end + 24, b.note, { size: Z.s, fill: G2, width: LW - 24, lh: 1.55, p: p + ".note" }); put(t); end += 24 + t.h - 18; }
      }
      if (b.k === "draw") { put(b.draw({ ...ctx, x: LX + 24, y: y0, w: LW - 24 })); end = y0 + (b.h || 0); }
      if (b.k === "scene") { const hh = b.h || 150; put(mark(p + ".v", scene(b.scene, b.v, { x: LX + 24, y: y0 - 14, w: LW - 24, h: hh, col: { tone: "ink", hl: 1 }, i: 0, all: [b.v], lang: sp.lang, sketch: b.sketch }, tx))); end = y0 - 14 + hh; if (b.cap) { const t = tx(LX + 24, end + 24, b.cap, { size: Z.s, fill: G2, width: LW - 24, lh: 1.5, p: p + ".cap" }); put(t); end += 24 + t.h - 16; } }
      if (b.k === "list") {
        let yy = y0; b.items.forEach((it, i) => { const t = tx(LX + 40, yy + 4, it.t, { size: Z.b, width: LW - 40, fill: INK.ink2, lh: 1.5, p: `${p}.items.${i}.t` }); put(rect(LX + 24, yy - 10, 4, t.h - 6, { r: 2, fill: tone(it.tone || "grey").c })); put(t); yy += t.h + 10; end = yy - 10 - 14; });
      }
      return end;
    };
    const lefts = sp.left || []; let yl = top + 26, leftEnd = yl, y;
    if (sp.auto) {
      const keep = out, tall = lefts.reduce((a, b, i) => a + block(b, i, 0) + (i ? 50 : 0), top + 26), goal = Math.max(720, Math.min(tall, 1180)); let lo = 0, hi = 18;
      for (let k = 0; k < 6; k++) { air = k ? (lo + hi) / 2 : hi; out = keep; const b = allR(); if (!k && b <= goal) break; if (b > goal) hi = air; else lo = air; if (k === 5) air = lo; }
      out = keep;
    }
    y = allR();
    if (lefts.every((b) => !b.y)) { // 自动排：先量高，再把空当匀到各段之间
      const keep = out; const hs = lefts.map((b, i) => block(b, i, 0)); out = keep;
      const room = Math.max(y, sp.auto ? 660 : 880) - (top + 26), sum = hs.reduce((a, b) => a + b, 0), gapY = lefts.length > 1 ? Math.min(70, Math.max(46, (room - sum) / (lefts.length - 1))) : 0;
      lefts.forEach((b, i) => { leftEnd = block(b, i, yl); yl = leftEnd + gapY; });
    } else lefts.forEach((b, i) => { leftEnd = Math.max(leftEnd, block(b, i, b.y || top + 26)); });

    /* ===== 流程线：down = 从上一段的最后一步往下接；from → to = 从左栏接到右边的表 ===== */
    const FL = "#A9AFBA", tip = (x, y, dir) => path(dir === "r" ? `M${F(x)} ${F(y)}l-9 -4.6v9.2z` : `M${F(x)} ${F(y)}l-4.6 -9h9.2z`, { fill: FL });
    (sp.flow || []).forEach((f, fi) => {
      if (f.check) { const a = at[f.check], b = at[f.to]; if (!a || !b) return; const xs = LX + LW + 12, xm = xs + 22, end = f.meet && at[f.meet] ? at[f.meet].mid + 8 : b.mid; put(circle(xs, a.mid, 2.6, { fill: FL })); put(path(`M${F(xs + 5)} ${F(a.mid)}H${F(xm - 7)}Q${F(xm)} ${F(a.mid)} ${F(xm)} ${F(a.mid - 7)}V${F(end)}`, { stroke: FL, sw: 1.8, dash: "3 5" })); return; }
      if (f.down) { const a = at[f.down], b = at[f.to]; if (!a || !b || a.end == null || b.top - a.end < 26) return; put(line(a.x, a.end + 5, a.x, b.top - 12, { stroke: FL, sw: 1.8 })); put(tip(a.x, b.top - 5, "d")); if (f.t && measure(f.t, Z.s, 400, font) < LW - 60) put(tx(a.x + 30, (a.end + b.top) / 2 + 4, f.t, { size: Z.s, fill: G2, p: `flow.${fi}.t` })); return; }
      const fr = (f.from || []).filter((k) => at[k]); if (!fr.length || !at[f.to]) return;
      const xs = LX + LW + 12, xm = xs + 22, xe = RX - 12, ys = fr.map((k) => at[k].mid), y1 = at[f.to].mid, r = 7;
      ys.forEach((v) => { put(circle(xs, v, 2.6, { fill: FL })); put(Math.abs(v - y1) < 2 ? line(xs, v, xe - 8, v, { stroke: FL, sw: 1.8 }) : path(`M${F(xs)} ${F(v)}H${F(xm - r)}Q${F(xm)} ${F(v)} ${F(xm)} ${F(v + (v > y1 ? -r : r))}V${F(y1 + (v > y1 ? r : -r))}` + (ys.some((q) => Math.abs(q - y1) < 2) ? `V${F(y1)}` : `Q${F(xm)} ${F(y1)} ${F(xm + r)} ${F(y1)}H${F(xe - 8)}`), { stroke: FL, sw: 1.8 })); });
      put(tip(xe, y1, "r"));
    });

    /* ===== 脚：怎么用 / 要留意（两边一样重） ===== */
    const bottom = Math.max(y, leftEnd); let hh = bottom + 40;
    if (!clean && sp.foot) {
      const half = (W - M * 2) / 2, pr = [[M, sp.foot.useLabel, sp.foot.use, "use"], [M + half + 20, sp.foot.careLabel, sp.foot.care, "care"]].filter((q) => q[2]);
      const nn = Math.max(1, ...pr.map(([, k, v]) => tx(0, 0, v, { size: Z.b, width: half - 34 - measure(k, Z.b, 700, font), lh: 1.5 }).n)), fy = Math.max((sp.footY || (sp.auto ? 0 : 948)) - (nn > 1 ? 8 : 0), bottom + (sp.auto ? 50 : 38));
      pr.forEach(([x, k, v, p]) => { const kw = measure(k, Z.b, 700, font) + 14; put(tx(x, fy, k, { size: Z.b, weight: 700 })); put(tx(x + kw, fy, v, { size: Z.b, fill: INK.ink2, width: half - 20 - kw, lh: 1.5, p })); });
      hh = fy + (nn - 1) * Z.b * 1.5 + 34;
    }
    const HH = clean || sp.auto ? Math.max(sp.auto && !clean ? 740 : 0, Math.round(hh)) : Math.max(H, Math.round(hh));
    return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${HH}" viewBox="0 0 ${W} ${HH}">${rect(0, 0, W, HH, { fill: "#fff" })}${out}</svg>`, tableBottom: y, W, H: HH, slot: { x: LX + 24, y: leftEnd + 40, w: LW - 24, h: y - leftEnd - 40 } }; // slot：左栏下面空着的那一块，能放一张原文里的图
  }

  // 场景小图：由 AtlasScenes 画；没有这种场景就退回大图标 + 值
  // 论文没写尺寸的小图：画照画，数字不写上去
  const mute = (s) => s.replace(/<text\b[^>]*>(?:(?!<\/text>)[\s\S])*<\/text>/g, (t) => (/^[\s\u00a0\u2060≈~约]*[-−]?[\d.,×x*–]+\s*\S{0,6}(?:\s*·\s*[\d.,]+\s*\S{0,4})?\s*$/.test(t.replace(/<[^>]*>/g, "").replace(/&#?\w+;/g, " ")) ? "" : t));
  function scene(kind, v, o, tx) {
    const c = o.col, t = tone(c.tone), SC = root.AtlasScenes;
    if (SC && SC.kinds && SC.kinds[kind]) { try { const s = SC.draw(kind, v, { x: o.x, y: o.y, w: o.w, h: o.h, tone: t, hl: !!c.hl, tx, lang: o.lang, all: o.all, i: o.i }); if (s && !/NaN|undefined|Infinity/.test(s)) return o.sketch ? mute(s) : s; } catch (e) {} }
    const ic = IC[kind] || IC[v && v.icon] || IC.room, lab = v == null || typeof v === "object" ? "" : String(v);
    return rect(o.x, o.y, o.w, o.h, { r: 3, fill: c.hl ? "#fff" : "#F5F6F7" }) + group(ic(t.c), o.x + o.w / 2, o.y + o.h / 2 - (lab ? 14 : 0), { scale: Math.min(3, o.h / 48) }) + (lab ? tx(o.x + o.w / 2, o.y + o.h - 18, lab, { size: 17, weight: 700, fill: t.deep, anchor: "middle" }).svg : "");
  }

  root.AtlasFigure = { render, dec2, IC, SIDE, Z, HL };
})(typeof window !== "undefined" ? window : globalThis);

/* 框架图引擎：图元（文字、平面图、等轴测、图表、连线）。
   纯函数，只产出 SVG 字符串；浏览器、Node、Zotero 都能跑，不用外部库。
   坐标单位是画布像素；平面图里的家具和人用米，乘 m（每米多少像素）。 */
(function (root) {
  "use strict";

  const F = (n) => (Math.round(n * 100) / 100).toString();
  // XML 里不许出现的字符（论文里抠出来的控制符、半个表情符号）先去掉，否则整张图读不进来
  const BAD = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g;
  const esc = (s) => String(s == null ? "" : s).replace(BAD, "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  /* ---------- 主题 ---------- */
  const INK = {
    ink: "#15171C", ink2: "#4B4F58", ink3: "#868B95", ink4: "#B4B8C0",
    line: "#D9DCE1", line2: "#ECEEF1", paper: "#FFFFFF", wash: "#F6F7F8",
    red: "#D6342C",
  };
  // 色调：每个条件一种颜色，全图只表示这一个意思
  const TONES = {
    grey: { c: "#8A919C", soft: "#E9EBEE", deep: "#5E646E" },
    teal: { c: "#1F9A8F", soft: "#DDF1EF", deep: "#13736B" },
    orange: { c: "#E8651F", soft: "#FCE7DC", deep: "#B8480E" },
    ochre: { c: "#C98A2E", soft: "#F7EBD6", deep: "#8A560B" },
    blue: { c: "#4B7BBE", soft: "#E3EBF6", deep: "#2B5796" },
    ink: { c: "#15171C", soft: "#ECEDEF", deep: "#15171C" },
  };
  const tone = (t) => (typeof t === "object" && t ? t : TONES[t] || TONES.grey);

  const FONT = '"Arial","Helvetica Neue","Noto Sans SC","PingFang SC","Microsoft YaHei UI","Microsoft YaHei",sans-serif';
  const FONT_KR = '"Arial","Helvetica Neue","Noto Sans KR","Malgun Gothic",sans-serif';

  /* ---------- 量字宽：浏览器里用 canvas，别处按字形估 ---------- */
  let _ctx = null;
  function measure(text, size, weight, font) {
    if (root.document && root.document.createElement) {
      if (!_ctx) _ctx = root.document.createElementNS("http://www.w3.org/1999/xhtml", "canvas").getContext("2d");
      _ctx.font = `${weight || 400} ${size}px ${font || FONT}`;
      return _ctx.measureText(text).width;
    }
    let w = 0;
    for (const ch of String(text)) {
      const c = ch.codePointAt(0);
      if (c > 0x2e7f) w += 1;
      else if (/[A-Z@%&MW]/.test(ch)) w += 0.72;
      else if (/[ilj.,:;'|!()\[\] ]/.test(ch)) w += 0.3;
      else w += 0.54;
    }
    return w * size * (weight >= 600 ? 1.05 : 1);
  }

  // 折行：中文按字、西文按词；行首不放右标点，行尾不放左标点；用 \n 强制换行
  // 折行的最小单元：西文按词（m² 的上标、CO₂ 的下标算在词里）、韩文按词（空格处断）、中日文按字；后面紧跟的标点跟着走
  const NB = "\u2060"; // 占位：数字和单位之间，量宽和输出时都还原成空格
  const TOK = /[A-Za-z0-9À-ɏ가-힣ㄱ-ㅣ\u00b2\u00b3\u00b9\u2070-\u209c@#&§_./+\-–−×=≠<>≤≥%°'’"*·\u2060\u200b]+[,.:;!?)\]’”]*\s*|\s+|[^\s]/gu;
  const glue = (t) => String(t == null ? "" : t).replace(/(\d) (?=(?:m|cm|mm|m²|km|s|ms|Hz|kHz|dB|lx|K|kg|px|m\/s)(?![A-Za-z]))/g, "$1" + NB).replace(/([=<>≈]) (?=[−\-.\d])/g, "$1" + NB).replace(/(\b[prRNnFt]) (?=[=<>≈])/g, "$1" + NB);
  const unglue = (t) => t.replace(/\u2060/g, " ");
  const NO_START = "，。、；：！？）】》」』…,.;:!?)]}%‰℃/";
  const NO_END = "（【《「『([{‘“";
  const HAN = /[\u3040-\u30ff\u3400-\u9fff]/;
  // 中文按词断：词典里的词、图上的组名、“30 名”这样的数和量词都不拆。太长的（超过行宽六成）还是按字
  let KEEP = [];
  const seg = (() => { try { return new Intl.Segmenter("zh", { granularity: "word" }); } catch { return null; } })(); // 老版本没有就照旧按字
  const keep = (list) => { KEEP = (list || []).map((q) => String(q || "").trim()).filter((q) => q.length > 1 && q.length < 13); };
  function toks(s, fits) {
    const raw = s.match(TOK) || []; if (!HAN.test(s)) return raw;
    const hold = new Set(), stay = (i, q) => { if (fits(q)) for (let k = 1; k < q.length; k++) hold.add(i + k); };
    if (seg) for (const q of seg.segment(s)) if (q.segment.length > 1 && q.segment.length < 6 && HAN.test(q.segment)) stay(q.index, q.segment);
    for (const q of KEEP) for (let i = s.indexOf(q); i >= 0; i = s.indexOf(q, i + q.length)) stay(i, q);
    for (const m of s.matchAll(/\d[\d.,–~-]*%? ?(?=[\u3400-\u9fff])/g)) hold.add(m.index + m[0].length);
    const out = []; let i = 0; for (const q of raw) { if (out.length && hold.has(i)) out[out.length - 1] += q; else out.push(q); i += q.length; }
    return out;
  }
  // 两行的：能在标点后面断就在那儿断，两行差不多长读着最顺。
  // 末行只剩一两个字时，把整段收窄一点重排，让最后一行别太短；行数不变才用
  function pretty(fold, width, wide) {
    const a = fold(width);
    if (a.length === 2 && HAN.test(a[0])) {
      let best = null;
      for (let k = 1; k > 0.3; k -= 0.05) { const b = fold(width, width * k); if (b.length !== 2) break; if (!/[，。；：、？！…,;:?!]$/.test(plain(b[0]))) continue; const d = Math.abs(wide(b[0]) - wide(b[1])); if (!best || d < best.d) best = { b, d }; }
      if (best && best.d < width * 0.62) return best.b;
    }
    if (a.length < 2 || a.length > 6 || wide(a[a.length - 1]) >= width * 0.24) return a;
    for (let k = 0.95; k > 0.6; k -= 0.05) { const b = fold(width * k); if (b.length > a.length) break; if (wide(b[b.length - 1]) >= width * 0.3) return b; }
    return a;
  }
  function wrap(text, width, size, weight, font) {
    const wide = (q) => measure(q, size, weight, font);
    return String(text == null ? "" : text).split("\n").flatMap((q) => pretty((w, first) => fold(q, w, size, weight, font, first), width, wide));
  }
  function fold(text, width, size, weight, font, first) {
    const out = [];
    for (const para of glue(text).split("\n")) {
      let line = "";
      for (const t of toks(para, (q) => measure(unglue(q), size, weight, font) < width * 0.6)) {
        const next = line + t;
        if (line && measure(unglue(next.trimEnd()), size, weight, font) > (out.length ? width : first || width)) {
          if (NO_START.includes(t[0])) { line = next; continue; }
          let carry = t;
          while (line && NO_END.includes(line[line.length - 1])) { carry = line[line.length - 1] + carry; line = line.slice(0, -1); }
          out.push(line.trimEnd()); line = carry.trimStart();
        } else line = next;
      }
      out.push(line.trimEnd());
    }
    return out.map(unglue);
  }

  /* 富文本：**加粗**、{o:文字} 上色（o=orange t=teal y=ochre g=grey b=blue r=red） */
  const RICH = /\*\*(.+?)\*\*|\{([otgbry]):(.+?)\}/g;
  const TAGGED = /\*\*(.+?)\*\*|\{([A-Za-z]\w{0,11}):(.+?)\}/g;
  const RICH_T = { o: "orange", t: "teal", g: "grey", b: "blue", y: "ochre" };
  // 显著性星号和加粗记号长得一样：没有开着的加粗、后面又是标点或结尾（或前面是数字），就当星号
  const stars = (s) => { let open = false; return String(s == null ? "" : s).replace(/\*{2,3}/g, (b, i, all) => { const next = all[i + b.length] || "", shut = !next || /[）)\]，,。；;、\s]/.test(next) || /\d/.test(all[i - 1] || ""); if (b.length === 2 && open) { open = false; return b; } if (b.length === 2 && !shut) { open = true; return b; } return b.split("").join("\u200b"); }); };
  function spans(s) {
    const out = []; let i = 0, m; RICH.lastIndex = 0;
    while ((m = RICH.exec(s))) {
      if (m.index > i) out.push({ t: s.slice(i, m.index) });
      if (m[1] != null) out.push({ t: m[1], b: true });
      else out.push({ t: m[3], c: m[2] === "r" ? INK.red : tone(RICH_T[m[2]]).deep, b: true });
      i = m.index + m[0].length;
    }
    if (i < s.length) out.push({ t: s.slice(i) });
    return out;
  }
  const plain = (s) => stars(s).replace(TAGGED, (_, a, _b, c) => a || c);

  function text(x, y, s, o = {}) {
    const size = o.size || 13, weight = o.weight || 400, fill = o.fill || INK.ink, font = o.font || FONT;
    const lh = o.lh || 1.5, anchor = o.anchor || "start"; s = stars(s);
    const lines = o.width ? wrapRich(s, o.width, size, weight, font) : String(s).split("\n");
    const max = o.max && lines.length > o.max ? lines.slice(0, o.max) : lines;
    let out = `<text x="${F(x)}" y="${F(y)}" font-family='${font}' font-size="${F(size)}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}"${o.ls ? ` letter-spacing="${o.ls}"` : ""}${o.italic ? ' font-style="italic"' : ""}${o.opacity != null ? ` opacity="${o.opacity}"` : ""}>`;
    max.forEach((ln, i) => {
      const parts = spans(ln);
      out += `<tspan x="${F(x)}" dy="${i ? F(size * lh) : 0}">` +
        parts.map((p) => (p.b || p.c ? `<tspan${p.b ? ` font-weight="${Math.max(600, weight)}"` : ""}${p.c ? ` fill="${p.c}"` : ""}>${esc(p.t)}</tspan>` : esc(p.t))).join("") + `</tspan>`;
    });
    out += `</text>`;
    return { svg: out, h: max.length * size * lh, n: max.length, w: Math.max(0, ...max.map((l) => measure(plain(l), size, weight, font))) };
  }
  // 带富文本标记的折行：按去掉标记后的宽度量，标记留在原处
  function wrapRich(s, width, size, weight, font) {
    if (!/\*\*|\{[otgbry]:/.test(s)) return wrap(s, width, size, weight, font);
    const wide = (q) => measure(plain(q), size, weight, font);
    return String(s).split("\n").flatMap((q) => pretty((w, first) => foldRich(q, w, size, weight, font, first), width, wide));
  }
  function foldRich(s, width, size, weight, font, first) {
    const out = [];
    for (const para of glue(s).split("\n")) {
      // 把标记里的字拆成单元，换行时重新套上标记
      const units = [];
      for (const sp of spans(para)) {
        for (const t of toks(sp.t, (q) => measure(unglue(q), size, weight, font) < width * 0.6)) units.push({ t: unglue(t), b: sp.b, c: sp.c });
      }
      let line = [], w = 0;
      const flush = () => {
        while (line.length && /^\s+$/.test(line[line.length - 1].t)) line.pop();
        let str = "";
        for (const u of line) str += u.c ? `{${Object.keys(RICH_T).find((k) => tone(RICH_T[k]).deep === u.c) || "r"}:${u.t}}` : u.b ? `**${u.t}**` : u.t;
        out.push(str.replace(/\*\*\*\*/g, "")); line = []; w = 0;
      };
      for (const u of units) {
        const uw = measure(u.t, size, u.b ? Math.max(600, weight) : weight, font);
        if (line.length && w + measure(u.t.trimEnd(), size, weight, font) > (out.length ? width : first || width) && !NO_START.includes(u.t[0])) flush();
        if (!line.length && /^\s+$/.test(u.t)) continue;
        line.push(u); w += uw;
      }
      flush();
    }
    return out;
  }

  /* ---------- 基本图形 ---------- */
  const rect = (x, y, w, h, o = {}) => `<rect x="${F(x)}" y="${F(y)}" width="${F(w)}" height="${F(h)}"${o.r ? ` rx="${F(o.r)}"` : ""} fill="${o.fill || "none"}"${o.stroke ? ` stroke="${o.stroke}" stroke-width="${o.sw || 1}"` : ""}${o.dash ? ` stroke-dasharray="${o.dash}"` : ""}${o.opacity != null ? ` opacity="${o.opacity}"` : ""}/>`;
  const line = (x1, y1, x2, y2, o = {}) => `<line x1="${F(x1)}" y1="${F(y1)}" x2="${F(x2)}" y2="${F(y2)}" stroke="${o.stroke || INK.line}" stroke-width="${o.sw || 1}"${o.dash ? ` stroke-dasharray="${o.dash}"` : ""} stroke-linecap="${o.cap || "round"}"${o.opacity != null ? ` opacity="${o.opacity}"` : ""}/>`;
  const path = (d, o = {}) => `<path d="${d}" fill="${o.fill || "none"}"${o.stroke ? ` stroke="${o.stroke}" stroke-width="${o.sw || 1}" stroke-linejoin="round" stroke-linecap="round"` : ""}${o.dash ? ` stroke-dasharray="${o.dash}"` : ""}${o.opacity != null ? ` opacity="${o.opacity}"` : ""}/>`;
  const circle = (x, y, r, o = {}) => `<circle cx="${F(x)}" cy="${F(y)}" r="${F(r)}" fill="${o.fill || "none"}"${o.stroke ? ` stroke="${o.stroke}" stroke-width="${o.sw || 1}"` : ""}${o.opacity != null ? ` opacity="${o.opacity}"` : ""}/>`;
  const group = (inner, tx = 0, ty = 0, o = {}) => `<g transform="translate(${F(tx)} ${F(ty)})${o.rot ? ` rotate(${F(o.rot)})` : ""}${o.scale ? ` scale(${o.scale})` : ""}"${o.opacity != null ? ` opacity="${o.opacity}"` : ""}>${inner}</g>`;

  // 箭头：细线 + 实心小三角，尖端离终点 0
  function arrow(x1, y1, x2, y2, o = {}) {
    const c = o.stroke || INK.ink3, sw = o.sw || 1.4, hs = o.head || 7;
    const a = Math.atan2(y2 - y1, x2 - x1), bx = x2 - Math.cos(a) * hs, by = y2 - Math.sin(a) * hs;
    const p = (dx, dy) => `${F(x2 + Math.cos(a) * dx - Math.sin(a) * dy)} ${F(y2 + Math.sin(a) * dx + Math.cos(a) * dy)}`;
    return line(x1, y1, bx, by, { stroke: c, sw, dash: o.dash }) + `<path d="M${p(0, 0)}L${p(-hs, hs * 0.46)}L${p(-hs * 0.78, 0)}L${p(-hs, -hs * 0.46)}Z" fill="${c}"/>`;
  }
  // 肘形连线，转角圆弧
  function elbow(pts, o = {}) {
    const r = o.r || 8; let d = `M${F(pts[0][0])} ${F(pts[0][1])}`;
    for (let i = 1; i < pts.length - 1; i++) {
      const [px, py] = pts[i - 1], [x, y] = pts[i], [nx, ny] = pts[i + 1];
      const l1 = Math.hypot(x - px, y - py), l2 = Math.hypot(nx - x, ny - y), rr = Math.min(r, l1 / 2, l2 / 2);
      const ax = x - ((x - px) / l1) * rr, ay = y - ((y - py) / l1) * rr, bx = x + ((nx - x) / l2) * rr, by = y + ((ny - y) / l2) * rr;
      d += `L${F(ax)} ${F(ay)}Q${F(x)} ${F(y)} ${F(bx)} ${F(by)}`;
    }
    const n = pts.length, [ex, ey] = pts[n - 1], [sx, sy] = pts[n - 2];
    const a = Math.atan2(ey - sy, ex - sx), hs = o.head === 0 ? 0 : o.head || 7, c = o.stroke || INK.ink3;
    d += `L${F(ex - Math.cos(a) * hs * 0.8)} ${F(ey - Math.sin(a) * hs * 0.8)}`;
    return path(d, { stroke: c, sw: o.sw || 1.4, dash: o.dash }) + (hs ? arrow(ex - Math.cos(a) * (hs + 0.5), ey - Math.sin(a) * (hs + 0.5), ex, ey, { stroke: c, sw: o.sw || 1.4, head: hs }) : "");
  }

  /* ---------- 平面图图元（米 → 像素：m） ---------- */
  const P = {
    // 墙：建筑平面图的涂黑
    wall: (x1, y1, x2, y2, m, th = 0.12) => line(x1 * m, y1 * m, x2 * m, y2 * m, { stroke: "#3A3E46", sw: th * m, cap: "butt" }),
    floor: (x, y, w, h, m) => rect(x * m, y * m, w * m, h * m, { fill: "#FAFAFB" }),
    desk(x, y, w, d, m, o = {}) {
      return rect(x * m, y * m, w * m, d * m, { r: 0.03 * m, fill: "#FFFFFF", stroke: "#7D838E", sw: 1.2 }) +
        (o.laptop ? group(rect(-0.16 * m, -0.1 * m, 0.32 * m, 0.2 * m, { r: 2, fill: "#EEF0F2", stroke: "#A3A8B1", sw: 0.9 }) + line(-0.16 * m, 0, 0.16 * m, 0, { stroke: "#A3A8B1", sw: 0.8 }), (x + w * (o.lx || 0.5)) * m, (y + d * (o.ly || 0.42)) * m, { rot: o.lrot || 0 }) : "");
    },
    // 柜子：正面朝 rot 方向（默认朝 +y）；open = 抽屉拉开多少米；doors = 双开门角度 0..90
    cabinet(x, y, w, d, m, o = {}) {
      const c = o.stroke || "#7D838E"; let s = rect(x * m, y * m, w * m, d * m, { r: 1.5, fill: "#F2F3F5", stroke: c, sw: 1.2 });
      const fy = (y + d) * m;
      if (o.open) {
        const t = o.open * m, pad = 0.05 * m;
        s += rect(x * m + pad, fy, w * m - pad * 2, t, { fill: "#FFFFFF", stroke: c, sw: 1.2 }) +
          rect(x * m + pad * 2, fy + pad * 0.6, w * m - pad * 4, t - pad * 1.6, { stroke: "#C4C8CF", sw: 0.8 }) +
          line((x + w / 2) * m - 0.08 * m, fy + t, (x + w / 2) * m + 0.08 * m, fy + t, { stroke: c, sw: 2 });
      } else if (o.door == null && o.doors == null) s += line((x + 0.06) * m, fy, (x + w - 0.06) * m, fy, { stroke: c, sw: 1.8 });
      if (o.door != null) {
        const L = (o.doorLen || w * 0.75) * m, col = o.doorColor || c, sd = o.hinge === "r" ? -1 : 1, hx = (sd > 0 ? x + (o.doorAt || 0) : x + w - (o.doorAt || 0)) * m, a = (o.door * Math.PI) / 180;
        if (o.swing !== false) s += path(`M${F(hx + sd * L)} ${F(fy)}A${F(L)} ${F(L)} 0 0 ${sd > 0 ? 1 : 0} ${F(hx)} ${F(fy + L)}`, { stroke: "#B4BAC4", sw: 1, dash: "3 3" });
        s += line(hx, fy, hx + sd * Math.cos(a) * L, fy + Math.sin(a) * L, { stroke: col, sw: 3, cap: "butt" }) + circle(hx, fy, 2.4, { fill: col });
      }
      if (o.doors != null) {
        const hw = (w / 2) * m, a = (Math.max(1, o.doors) * Math.PI) / 180, col = o.doorColor || c;
        for (const sd of [-1, 1]) {
          const hx = sd < 0 ? x * m : (x + w) * m, dir = sd < 0 ? 1 : -1;
          const ex = hx + dir * Math.cos(a) * hw, ey = fy + Math.sin(a) * hw;
          // 完整 90° 的摆动轨迹（虚线）+ 实际能开到的位置（实线）
          s += path(`M${F(hx + dir * hw)} ${F(fy)}A${F(hw)} ${F(hw)} 0 0 ${sd < 0 ? 1 : 0} ${F(hx)} ${F(fy + hw)}`, { stroke: "#C2C7CF", sw: 0.9, dash: "3 3" }) +
            line(hx, fy, ex, ey, { stroke: col, sw: 2.6, cap: "butt" }) + circle(hx, fy, 2, { fill: col });
        }
      }
      return s;
    },
    // 办公椅：靠背在 rot 的反方向
    chair(cx, cy, m, o = {}) {
      const s = 0.5 * m, c = o.stroke || "#7D838E", f = o.fill || "#FFFFFF";
      const g = rect(-s / 2, -s / 2, s, s, { r: s * 0.24, fill: f, stroke: c, sw: 1.2 }) +
        path(`M${F(-s * 0.4)} ${F(s * 0.44)}Q0 ${F(s * 0.66)} ${F(s * 0.4)} ${F(s * 0.44)}`, { stroke: c, sw: 3 }) +
        rect(-s * 0.62, -s * 0.2, s * 0.12, s * 0.46, { r: s * 0.06, fill: f, stroke: c, sw: 1 }) +
        rect(s * 0.5, -s * 0.2, s * 0.12, s * 0.46, { r: s * 0.06, fill: f, stroke: c, sw: 1 });
      return group(g, cx * m, cy * m, { rot: o.rot || 0, opacity: o.opacity });
    },
    sofa(x, y, w, d, m) {
      const c = "#7D838E", a = 0.14 * m;
      return rect(x * m, y * m, w * m, d * m, { r: 0.08 * m, fill: "#FFFFFF", stroke: c, sw: 1.2 }) +
        rect(x * m, y * m, w * m, a, { r: 0.05 * m, fill: "#EEF0F2", stroke: c, sw: 1 }) +
        line((x + w / 2) * m, y * m + a, (x + w / 2) * m, (y + d) * m, { stroke: "#C4C8CF", sw: 0.9 });
    },
    // 人（俯视）：脚、肩、胳膊、头；rot 0 = 面朝 +y（朝下）。body = 身体宽，thick = 身体厚（米）
    person(cx, cy, m, o = {}) {
      const t = tone(o.tone || "ink"), pose = o.pose || "walk", bw = (o.body || 0.46) / 2, bt = (o.thick || 0.23) / 2, R = o.reach || 0.62;
      const pt = (...q) => q.map(([x, y]) => F(x * m) + " " + F(y * m)), limb = (q, h) => path("M" + pt(...q).join("L"), { stroke: t.c, sw: 0.078 * m }) + (h === false ? "" : circle(q[q.length - 1][0] * m, q[q.length - 1][1] * m, 0.043 * m, { fill: t.c }));
      let g = "";
      if (pose === "walk") g += `<ellipse cx="${F(-0.08 * m)}" cy="${F(0.15 * m)}" rx="${F(0.045 * m)}" ry="${F(0.1 * m)}" fill="${t.c}" opacity=".45"/><ellipse cx="${F(0.08 * m)}" cy="${F(-0.13 * m)}" rx="${F(0.045 * m)}" ry="${F(0.1 * m)}" fill="${t.c}" opacity=".45"/>`;
      const sh = bw - 0.035;
      if (pose === "reach") { const k = R > 0.78 ? 0 : 0.05, h = R > 0.78 ? 0.12 : 0.08, e = (q) => q * ((sh + h) / 2 + k); g += limb([[-sh, 0.02], [e(-1), R * 0.47], [-h, R]]) + limb([[sh, 0.02], [e(1), R * 0.47], [h, R]]); } // 伸到最远时胳膊是直的
      else if (pose === "sit") g += limb([[-sh, 0.02], [-sh - 0.02, 0.2], [-0.1, 0.34]]) + limb([[sh, 0.02], [sh + 0.02, 0.2], [0.1, 0.34]]);
      else if (pose === "side") g += limb([[sh, 0], [sh + (R - sh) * 0.5, 0.07], [R, 0]]) + limb([[-sh, 0], [-sh - 0.02, 0.12]], false);
      else if (pose === "walk") g += limb([[-sh, 0], [-sh, -0.13]], false) + limb([[sh, 0], [sh, 0.14]], false);
      g += `<ellipse cx="0" cy="0" rx="${F(bw * m)}" ry="${F(bt * m)}" fill="${t.c}"/>` + circle(0, 0.012 * m, 0.098 * m, { fill: t.deep, stroke: "#FFFFFF", sw: Math.max(1.4, 0.02 * m) });
      return group(g, cx * m, cy * m, { rot: o.rot || 0, opacity: o.opacity });
    },
    // 通道：半透明带 + 脚印
    passage(x1, y1, x2, y2, w, m, o = {}) {
      const t = tone(o.tone || "teal"), a = Math.atan2(y2 - y1, x2 - x1), L = Math.hypot(x2 - x1, y2 - y1), nx = -Math.sin(a), ny = Math.cos(a);
      const pt = (d, s) => `${F((x1 + Math.cos(a) * d + nx * s) * m)} ${F((y1 + Math.sin(a) * d + ny * s) * m)}`;
      let s = `<path d="M${pt(0, -w / 2)}L${pt(L, -w / 2)}L${pt(L, w / 2)}L${pt(0, w / 2)}Z" fill="${t.soft}" opacity="0.85"/>`;
      const step = 0.34;
      for (let i = 0, d = o.from || 0.2; d < L - 0.1; d += step, i++) {
        const side = i % 2 ? 0.09 : -0.09, px = (x1 + Math.cos(a) * d + nx * side) * m, py = (y1 + Math.sin(a) * d + ny * side) * m;
        s += `<ellipse cx="${F(px)}" cy="${F(py)}" rx="${F(0.085 * m)}" ry="${F(0.036 * m)}" transform="rotate(${F((a * 180) / Math.PI + (i % 2 ? 8 : -8))} ${F(px)} ${F(py)})" fill="${t.c}" opacity="0.5"/>`;
      }
      return s;
    },
    // 动作包络：从肩膀出发的扇形（伸手范围）
    envelope(cx, cy, r, a0, a1, m, o = {}) {
      const t = tone(o.tone || "orange"), A = (d) => [(cx + Math.cos((d * Math.PI) / 180) * r) * m, (cy + Math.sin((d * Math.PI) / 180) * r) * m];
      const [x0, y0] = A(a0), [x1, y1] = A(a1), big = Math.abs(a1 - a0) > 180 ? 1 : 0;
      return `<path d="M${F(cx * m)} ${F(cy * m)}L${F(x0)} ${F(y0)}A${F(r * m)} ${F(r * m)} 0 ${big} ${a1 > a0 ? 1 : 0} ${F(x1)} ${F(y1)}Z" fill="${t.soft}" opacity="0.9"/>` +
        `<path d="M${F(x0)} ${F(y0)}A${F(r * m)} ${F(r * m)} 0 ${big} ${a1 > a0 ? 1 : 0} ${F(x1)} ${F(y1)}" fill="none" stroke="${t.c}" stroke-width="1.1" stroke-dasharray="4 3"/>`;
    },
    // 尺寸线：建筑图的斜短杠端点
    dim(x1, y1, x2, y2, label, m, o = {}) {
      const c = o.color || INK.ink2, a = Math.atan2(y2 - y1, x2 - x1), k = 5;
      const tick = (x, y) => line(x * m - Math.cos(a + Math.PI / 4) * k, y * m - Math.sin(a + Math.PI / 4) * k, x * m + Math.cos(a + Math.PI / 4) * k, y * m + Math.sin(a + Math.PI / 4) * k, { stroke: c, sw: 1.4 });
      let s = line(x1 * m, y1 * m, x2 * m, y2 * m, { stroke: c, sw: 1 }) + tick(x1, y1) + tick(x2, y2);
      if (label) {
        const mx = ((x1 + x2) / 2) * m, my = ((y1 + y2) / 2) * m, off = o.off == null ? 9 : o.off;
        const nx = -Math.sin(a) * off, ny = Math.cos(a) * off;
        const vertical = Math.abs(Math.sin(a)) > 0.7;
        s += vertical && !o.flat
          ? `<g transform="translate(${F(mx + nx)} ${F(my + ny)}) rotate(-90)">${text(0, 0, label, { size: o.size || 11, fill: c, anchor: "middle", weight: 600 }).svg}</g>`
          : text(mx + nx, my + ny + (o.off < 0 ? -2 : 4), label, { size: o.size || 11, fill: c, anchor: o.anchor || "middle", weight: 600 }).svg;
      }
      return s;
    },
    clash(cx, cy, m, r = 0.16) {
      return circle(cx * m, cy * m, r * m, { fill: "#FDECEA", stroke: INK.red, sw: 1.3 }) +
        path(`M${F((cx - r * 0.42) * m)} ${F((cy - r * 0.42) * m)}L${F((cx + r * 0.42) * m)} ${F((cy + r * 0.42) * m)}M${F((cx + r * 0.42) * m)} ${F((cy - r * 0.42) * m)}L${F((cx - r * 0.42) * m)} ${F((cy + r * 0.42) * m)}`, { stroke: INK.red, sw: 1.8 });
    },
  };

  /* ---------- 等轴测图元（米） ---------- */
  function isoKit(m, ox, oy) {
    const p = (x, y, z) => [ox + (x - y) * m * 0.866, oy + (x + y) * m * 0.5 - z * m];
    const poly = (pts, o) => `<path d="M${pts.map((q) => F(q[0]) + " " + F(q[1])).join("L")}Z" fill="${o.fill}"${o.stroke ? ` stroke="${o.stroke}" stroke-width="${o.sw || 0.9}" stroke-linejoin="round"` : ""}${o.opacity != null ? ` opacity="${o.opacity}"` : ""}/>`;
    return {
      p,
      poly,
      box(x, y, z, w, d, h, o = {}) {
        const top = o.top || "#FFFFFF", left = o.left || "#E6E8EC", right = o.right || "#D3D7DD", st = o.stroke || "#8C929C", sw = o.sw || 0.9;
        const A = p(x, y, z + h), B = p(x + w, y, z + h), C = p(x + w, y + d, z + h), D = p(x, y + d, z + h);
        const C0 = p(x + w, y + d, z), D0 = p(x, y + d, z), B0 = p(x + w, y, z);
        return poly([D, C, C0, D0], { fill: left, stroke: st, sw }) + poly([B, C, C0, B0], { fill: right, stroke: st, sw }) + poly([A, B, C, D], { fill: top, stroke: st, sw });
      },
      floor(x, y, w, d, o = {}) { return poly([p(x, y, 0), p(x + w, y, 0), p(x + w, y + d, 0), p(x, y + d, 0)], { fill: o.fill || "#F7F8F9", stroke: o.stroke || "#C9CDD4", sw: 1 }); },
      grid(x, y, w, d, n = 1) {
        let s = "";
        for (let i = 0; i <= w; i += n) { const a = p(x + i, y, 0), b = p(x + i, y + d, 0); s += line(a[0], a[1], b[0], b[1], { stroke: "#E3E6EA", sw: 0.7 }); }
        for (let j = 0; j <= d; j += n) { const a = p(x, y + j, 0), b = p(x + w, y + j, 0); s += line(a[0], a[1], b[0], b[1], { stroke: "#E3E6EA", sw: 0.7 }); }
        return s;
      },
      wall(x1, y1, x2, y2, h, o = {}) { return poly([p(x1, y1, 0), p(x2, y2, 0), p(x2, y2, h), p(x1, y1, h)], { fill: o.fill || "#EEF0F3", stroke: o.stroke || "#C9CDD4", sw: 0.9, opacity: o.opacity }); },
      // 站着的人：头、躯干、两条腿，手臂可伸；底下一圈淡影
      person(x, y, o = {}) {
        const t = tone(o.tone || "orange"), h = o.h || 1.68, [bx, by] = p(x, y, 0), k = m, H = h * k;
        const Y = (f) => by - H * f, X = (d) => bx + d * k;
        let s = `<ellipse cx="${F(bx)}" cy="${F(by + 1)}" rx="${F(0.3 * k)}" ry="${F(0.15 * k)}" fill="${t.c}" opacity="0.16"/>`;
        // 腿
        s += `<path d="M${F(X(-0.1))} ${F(Y(0.5))}L${F(X(-0.075))} ${F(Y(0.02))}Q${F(X(-0.04))} ${F(Y(-0.01))} ${F(X(-0.015))} ${F(Y(0.02))}L${F(X(-0.005))} ${F(Y(0.44))}L${F(X(0.005))} ${F(Y(0.44))}L${F(X(0.02))} ${F(Y(0.02))}Q${F(X(0.05))} ${F(Y(-0.01))} ${F(X(0.08))} ${F(Y(0.02))}L${F(X(0.105))} ${F(Y(0.5))}Z" fill="${t.deep}"/>`;
        // 躯干：肩宽、收腰、圆肩
        s += `<path d="M${F(X(-0.19))} ${F(Y(0.79))}Q${F(X(-0.2))} ${F(Y(0.835))} ${F(X(-0.13))} ${F(Y(0.84))}L${F(X(0.13))} ${F(Y(0.84))}Q${F(X(0.2))} ${F(Y(0.835))} ${F(X(0.19))} ${F(Y(0.79))}L${F(X(0.115))} ${F(Y(0.47))}Q${F(X(0))} ${F(Y(0.445))} ${F(X(-0.115))} ${F(Y(0.47))}Z" fill="${t.c}"/>`;
        // 手臂：一只自然垂下，一只可伸
        const arm = (sd, ex, ez) => path(`M${F(X(sd * 0.165))} ${F(Y(0.79))}Q${F(X(sd * 0.19 + (ex - sd * 0.19) * 0.45))} ${F(Y(0.66 + ez * 0.3))} ${F(X(ex))} ${F(Y(0.5) - ez * k)}`, { stroke: t.c, sw: 0.075 * k });
        s += arm(-1, -0.2, 0) + arm(1, o.reach ? 0.19 + o.reach : 0.2, o.reachZ || 0);
        s += circle(X(0), Y(0.93), 0.085 * k, { fill: t.c }) + rect(X(-0.03), Y(0.875), 0.06 * k, 0.05 * k, { fill: t.c });
        return s;
      },
      camera(x, y, h = 1.5) {
        const a = p(x, y, 0), b = p(x, y, h);
        return line(a[0], a[1], b[0], b[1], { stroke: "#5B606A", sw: 1.4 }) + line(a[0], a[1], a[0] - 5, a[1] + 4, { stroke: "#5B606A", sw: 1.1 }) + line(a[0], a[1], a[0] + 5, a[1] + 4, { stroke: "#5B606A", sw: 1.1 }) +
          rect(b[0] - 5, b[1] - 4, 10, 7.5, { r: 2, fill: "#2B2E35" }) + circle(b[0], b[1] - 0.2, 2.1, { fill: "#9AD0F5" });
      },
    };
  }

  /* ---------- 可视域（isovist）：真的几何计算 ----------
     segs: [[x1,y1,x2,y2], …]（米，遮挡边）；返回多边形顶点（米），半径 R 截断 */
  function isovist(ox, oy, segs, R) {
    const ang = [];
    for (const [x1, y1, x2, y2] of segs) for (const [x, y] of [[x1, y1], [x2, y2]]) {
      const a = Math.atan2(y - oy, x - ox); ang.push(a - 1e-5, a, a + 1e-5);
    }
    for (let i = 0; i < 180; i++) ang.push(-Math.PI + (i * Math.PI) / 90);
    ang.sort((a, b) => a - b);
    const pts = [];
    for (const a of ang) {
      const dx = Math.cos(a), dy = Math.sin(a); let t = R;
      for (const [x1, y1, x2, y2] of segs) {
        const ex = x2 - x1, ey = y2 - y1, det = dx * ey - dy * ex;
        if (Math.abs(det) < 1e-12) continue;
        const u = ((x1 - ox) * ey - (y1 - oy) * ex) / det, v = ((x1 - ox) * dy - (y1 - oy) * dx) / det;
        if (u > 1e-6 && v >= -1e-9 && v <= 1 + 1e-9 && u < t) t = u;
      }
      pts.push([ox + dx * t, oy + dy * t]);
    }
    return pts;
  }
  const inPoly = (x, y, q) => { let r = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) { const [xi, yi] = q[i], [xj, yj] = q[j]; if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) r = !r; } return r; };
  const polyArea = (pts) => Math.abs(pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
  let _gid = 0;
  function drawIsovist(ox, oy, pts, R, m, o = {}) {
    const t = tone(o.tone || "blue"), id = "iv" + ++_gid;
    return `<defs><radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${F(ox * m)}" cy="${F(oy * m)}" r="${F(R * m)}"><stop offset="0" stop-color="${t.c}" stop-opacity="${o.o0 || 0.42}"/><stop offset="0.7" stop-color="${t.c}" stop-opacity="${o.o1 || 0.24}"/><stop offset="1" stop-color="${t.c}" stop-opacity="${o.o2 || 0.12}"/></radialGradient></defs>` +
      `<path d="M${pts.map(([x, y]) => F(x * m) + " " + F(y * m)).join("L")}Z" fill="url(#${id})" stroke="${t.c}" stroke-width="1.1" stroke-linejoin="round"/>`;
  }

  /* ---------- 图表 ---------- */
  const C = {
    // 一行横条：标签 · 条 · 数字（hl 的那条用强色和粗字）
    bars(x, y, w, rows, o = {}) {
      const max = o.max || Math.max(...rows.map((r) => r.v)) * 1.05, bh = o.bh || 9, gap = o.gap || 9, lw = o.lw || 26, vw = o.vw || 38, size = o.size || 11.5;
      let s = "";
      rows.forEach((r, i) => {
        const yy = y + i * (bh + gap), t = tone(r.tone), bw = ((w - lw - vw) * r.v) / max;
        s += text(x, yy + bh * 0.88, r.label || "", { size, fill: r.hl ? t.deep : INK.ink2, weight: r.hl ? 700 : 400 }).svg +
          rect(x + lw, yy, Math.max(1, bw), bh, { r: 2, fill: r.hl ? t.c : t.soft === TONES.grey.soft ? "#C9CDD4" : t.c, opacity: r.hl ? 1 : 0.92 }) +
          text(x + lw + bw + 6, yy + bh * 0.9, r.text || String(r.v), { size, weight: r.hl ? 700 : 400, fill: r.hl ? t.deep : INK.ink2 }).svg;
      });
      return { svg: s, h: rows.length * (bh + gap) - gap };
    },
    // 点 + 四分位区间
    dots(x, y, w, rows, o = {}) {
      const lo = o.min == null ? 1 : o.min, hi = o.max || 7, X = (v) => x + (o.lw || 60) + ((w - (o.lw || 60)) * (v - lo)) / (hi - lo), rh = o.rh || 17, size = o.size || 11;
      let s = "";
      for (let v = lo; v <= hi; v++) s += line(X(v), y - 4, X(v), y + rows.length * rh - 6, { stroke: INK.line2, sw: 1 });
      rows.forEach((r, i) => {
        const yy = y + i * rh + 3;
        s += text(x, yy + 3.5, r.label, { size, fill: INK.ink2 }).svg;
        for (const g of r.groups) {
          const t = tone(g.tone);
          if (g.q1 != null) s += line(X(g.q1), yy, X(g.q3), yy, { stroke: t.soft === TONES.grey.soft ? "#D7DADF" : t.soft, sw: 6 });
          s += circle(X(g.med), yy, 4.2, { fill: t.c });
        }
      });
      for (const v of o.ticks || [lo, hi]) s += text(X(v), y + rows.length * rh + 9, String(v), { size: 10.5, fill: INK.ink3, anchor: "middle" }).svg;
      return { svg: s, h: rows.length * rh + 14, X };
    },
    // 相关系数热图：rows × cols，正负两色，最大格子描边
    heat(x, y, o) {
      const cw = o.cw || 40, ch = o.ch || 26, posT = tone(o.pos || "teal"), negT = tone(o.neg || "orange"), lim = o.lim || 0.45, lw = o.lw || 66;
      let s = "";
      o.cols.forEach((c, j) => (s += text(x + lw + cw * j + cw / 2, y - 6, c, { size: 10.5, fill: INK.ink3, anchor: "middle" }).svg));
      o.rows.forEach((r, i) => {
        s += text(x, y + ch * i + ch * 0.64, r.label, { size: 11, fill: INK.ink2 }).svg;
        r.v.forEach((v, j) => {
          if (v == null) { s += rect(x + lw + cw * j + 1, y + ch * i + 1, cw - 2, ch - 2, { r: 3, fill: "#F6F7F8" }); return; }
          const a = Math.min(1, Math.abs(v) / lim), t = v >= 0 ? posT : negT, best = o.best && o.best[0] === i && o.best[1] === j;
          s += `<rect x="${F(x + lw + cw * j + 1)}" y="${F(y + ch * i + 1)}" width="${cw - 2}" height="${ch - 2}" rx="3" fill="${t.c}" fill-opacity="${F(0.08 + a * 0.72)}"/>` +
            text(x + lw + cw * j + cw / 2, y + ch * i + ch * 0.64, (v > 0 ? "" : "−") + Math.abs(v).toFixed(2).replace(/^0/, ""), { size: o.vs || 12, weight: best ? 700 : 400, fill: INK.ink, anchor: "middle" }).svg +
            (best ? rect(x + lw + cw * j - 1.5, y + ch * i - 1.5, cw + 3, ch + 3, { r: 5, stroke: INK.ink, sw: 1.8 }) : "");
        });
      });
      return { svg: s, h: o.rows.length * ch, w: lw + o.cols.length * cw };
    },
  };

  /* ---------- 版面零件 ---------- */
  // 阶段标题：字母 a/b/c + 小标签 + 主标题
  function stageHead(x, y, w, letter, kicker, title, o = {}) {
    let s = text(x, y, letter, { size: 15, weight: 700, fill: INK.ink }).svg +
      text(x + 20, y, kicker, { size: 12, weight: 600, fill: INK.ink3 }).svg +
      (o.right ? text(x + w, y, o.right, { size: 10.5, fill: INK.ink3, anchor: "end" }).svg : "");
    const t = text(x, y + 28, title, { size: o.size || 18, weight: 700, width: w, lh: 1.32 });
    return { svg: s + t.svg, h: 28 + t.h };
  }
  // 结论：粗一号、带一小段色条；全图每一步只有一句
  function takeaway(x, y, w, s, o = {}) {
    const t = tone(o.tone || "ink");
    const label = text(x, y, o.label || "结论", { size: 11, weight: 700, fill: t.deep });
    const b = text(x, y + 20, s, { size: o.size || 14, weight: 700, width: w, lh: 1.45, fill: INK.ink });
    return { svg: line(x, y - 15, x + 26, y - 15, { stroke: t.c, sw: 2.4 }) + label.svg + b.svg, h: 20 + b.h };
  }

  /* ---------- 整张图的头和脚（16:9 版式） ---------- */
  // 头：出处小字 → 结论当大标题 → 一句问题；右边是图例，也是定义
  function figHeader(o) {
    const { W, M, font } = o, tx = (x, y, s, k = {}) => text(x, y, s, { font, ...k });
    let s = tx(M, 40, o.cite, { size: 12, fill: INK.ink3 }).svg +
      tx(M, 88, o.answer, { size: o.answerSize || 38, weight: 700, ls: "-0.4" }).svg +
      tx(M, 118, o.question, { size: 15.5, fill: INK.ink2 }).svg;
    const n = o.legend.length, gap = 24, x0 = o.legendX || W - M - n * 200 - (n - 1) * gap, w = (W - M - x0 - (n - 1) * gap) / n;
    o.legend.forEach((g, i) => {
      const x = x0 + i * (w + gap);
      s += rect(x, 48, w, 3, { r: 1.5, fill: tone(g.tone).c }) + tx(x, 73, g.name, { size: 15, weight: 700, fill: tone(g.tone).deep }).svg +
        (g.full ? tx(x + measure(g.name, 15, 700, font) + 8, 73, g.full, { size: 11.5, fill: INK.ink3 }).svg : "") +
        tx(x, 93, g.def, { size: 12.5, fill: INK.ink2, width: w, lh: 1.5 }).svg;
    });
    return { svg: s, h: 138 };
  }
  // 脚：左边怎么用，右边要留意
  function figFooter(o) {
    const { W, M, y, font } = o, tx = (x, yy, s, k = {}) => text(x, yy, s, { font, ...k });
    const half = (W - M * 2) * (o.split || 0.5), lw = (k) => measure(k, 12.5, 700, font) + 12;
    let s = line(M, y, W - M, y, { stroke: INK.ink, sw: 1.4 });
    s += tx(M, y + 26, o.useLabel, { size: 12.5, weight: 700 }).svg + tx(M + lw(o.useLabel), y + 26, o.use, { size: 12.5, fill: INK.ink2, width: half - lw(o.useLabel) - 40, lh: 1.55 }).svg;
    s += tx(M + half, y + 26, o.careLabel, { size: 12.5, weight: 700, fill: INK.ink3 }).svg + tx(M + half + lw(o.careLabel), y + 26, o.care, { size: 12.5, fill: INK.ink3, width: half - lw(o.careLabel), lh: 1.55 }).svg;
    return { svg: s, h: 50 };
  }
  // 小节：字母 + 一行标题（标题就是结论）+ 小字说明
  function sectionHead(x, y, w, letter, title, o = {}) {
    const f = o.font || FONT;
    let s = (o.kicker ? text(x, y - 26, o.kicker, { size: 12, weight: 600, fill: o.kFill || INK.ink3, font: f }).svg : "") +
      text(x, y, letter, { size: o.size || 19, weight: 700, fill: INK.ink3, font: f }).svg;
    const t = text(x + 20, y, title, { size: o.size || 19, weight: 700, width: w - 20, lh: 1.32, font: f });
    if (o.right) s += text(x + w, y - (o.kicker ? 26 : 0), o.right, { size: 11, fill: INK.ink3, anchor: "end", font: f }).svg;
    let h = t.h;
    if (o.sub) { const b = text(x + 20, y + (t.n - 1) * (o.size || 19) * 1.32 + 23, o.sub, { size: 12.5, fill: INK.ink2, width: w - 20, lh: 1.5, font: f }); s += b.svg; h += b.h + 4; }
    return { svg: s + t.svg, h };
  }

  root.AtlasCore = { F, esc, INK, TONES, tone, FONT, FONT_KR, measure, keep, wrap, text, plain, rect, line, path, circle, group, arrow, elbow, P, isoKit, isovist, inPoly, polyArea, drawIsovist, C, stageHead, takeaway, figHeader, figFooter, sectionHead };
})(typeof window !== "undefined" ? window : globalThis);

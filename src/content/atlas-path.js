/* 变量关系图。先载入 atlas-core.js，版面坐标只在 draw 里产生。 */
(function (root) {
  "use strict";
  const A = root.AtlasCore, { INK, tone, rect, arrow, elbow, measure, plain } = A;
  const str = v => typeof v === "string" || Number.isFinite(v) ? String(v).trim() : "";
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(x, hi));
  const key = e => e.from + ">" + e.to;

  function parse(raw, { md = str, tone: colour = str } = {}) {
    if (!Array.isArray(raw?.nodes) || !Array.isArray(raw.edges)) return null;
    const nodes = [], ids = new Set(), edges = [];
    const label = s => plain(md(str(s))).trim();
    // i 始终是原 JSON 的下标，过滤坏数据后点图也能改到原处。
    for (const [i, n] of raw.nodes.entries()) {
      const id = str(n?.id), t = label(n?.t);
      if (!id || id.includes(">") || ids.has(id) || !t) continue;
      const of = str(n.of), c = of && colour(of);
      nodes.push({ i, id, t, sub: label(n.sub), tone: Object.hasOwn(A.TONES, c) ? c : "" });
      ids.add(id);
      if (nodes.length === 10) break;
    }
    const pairs = new Set();
    for (const [i, e] of raw.edges.entries()) {
      const from = str(e?.from), to = str(e?.to).replace(/\s*>\s*/g, ">");
      if (!ids.has(from) || from === to || (!ids.has(to) && !to.includes(">"))) continue;
      const sig = str(e.sig), v = str(e.v);
      const edge = { i, from, to, v: /\d/.test(v) ? v : "", sig: /^(?:\*{1,3}|ns)$/.test(sig) ? sig : "", best: e.best === true };
      if (ids.has(to)) pairs.add(key(edge));
      edges.push(edge);
    }
    // 调节项可以写在主效应之前，但它指向的线必须确实保留在图中。
    const kept = edges.filter(e => ids.has(e.to) || pairs.has(e.to)).slice(0, 16);
    const valid = kept.filter(e => ids.has(e.to) || kept.some(a => key(a) === e.to));
    if (!valid.length) return null;
    const best = valid.find(e => e.best);
    for (const e of valid) e.best = e === best;
    return { nodes, edges: valid, fit: label(raw.fit) };
  }

  function layers(nodes) {
    // 每次取入度为零的点。有环时从剩余入度最小的点继续，回边仍按原方向画。
    const todo = nodes.filter(n => !n.pure);
    while (todo.length) {
      const degree = n => n.parents.filter(a => todo.includes(a)).length;
      const a = todo.reduce((p, n) => degree(n) < degree(p) ? n : p);
      todo.splice(todo.indexOf(a), 1);
      for (const b of a.children) if (todo.includes(b)) b.rank = Math.max(b.rank, a.rank + 1);
    }
    const depth = Math.max(...nodes.map(n => n.rank));
    const cols = Array.from({ length: Math.min(4, depth) + 1 }, () => []);
    const isolated = [];
    for (const n of nodes) if (!n.pure) {
      if (!n.parents.length && !n.children.length) { isolated.push(n); continue; }
      if (depth > 4) n.rank = Math.round(n.rank * 4 / depth);
      cols[n.rank].push(n);
    }
    // 重心按相邻列中的相对位置算。往返扫描，保留同重心节点的输入顺序。
    const order = col => col.forEach((n, i) => { n.order = (i + 0.5) / col.length; });
    cols.forEach(order);
    for (let pass = 0; pass < 4; pass++) {
      const back = pass % 2;
      for (const col of back ? [...cols].reverse() : cols) {
        for (const n of col) {
          const near = back ? n.children : n.parents;
          n.bary = near.length ? near.reduce((s, a) => s + a.order, 0) / near.length : n.order;
        }
        col.sort((a, b) => a.bary - b.bary);
        order(col);
      }
    }
    // 没有任何连线的变量不参与层次计算，均分到较空的列尾。
    for (const n of isolated) {
      const col = cols.reduce((a, b) => a.length <= b.length ? a : b);
      n.rank = cols.indexOf(col);
      col.push(n);
    }
    return cols;
  }

  // 矩形都用中心点和宽高。线段按矩形的四条边裁剪，不能只检查折点。
  const overlap = (a, b, pad) => Math.abs(a.x - b.x) * 2 < a.w + b.w + 2 * pad &&
    Math.abs(a.y - b.y) * 2 < a.h + b.h + 2 * pad;
  function hits(a, b, r, pad) {
    let lo = 0, hi = 1;
    for (const k of ["x", "y"]) {
      const d = b[k] - a[k], c = r[k] - a[k], radius = (k === "x" ? r.w : r.h) / 2 + pad;
      if (!d) { if (Math.abs(c) > radius) return false; continue; }
      const u = (c - radius) / d, v = (c + radius) / d;
      lo = Math.max(lo, Math.min(u, v));
      hi = Math.min(hi, Math.max(u, v));
      if (lo > hi) return false;
    }
    return true;
  }
  const point = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  const crosses = (pts, r, pad) => pts.some((b, i) => i && hits(pts[i - 1], b, r, pad));

  function draw(g, { x = 0, y = 0, w = 1176, tx = A.text, lang = "zh", p = "" } = {}) {
    const font = lang === "kr" ? A.FONT_KR : A.FONT;
    const measured = new Map();
    function wide(s, size, weight) {
      const key = size + "/" + weight + "/" + s;
      if (!measured.has(key)) measured.set(key, measure(s.replace(/\u200b/g, ""), size, weight, font));
      return measured.get(key);
    }
    const nodes = g.nodes.map(n => ({ ...n, rank: 0, parents: [], children: [] }));
    const byId = new Map(nodes.map(n => [n.id, n]));
    const edges = g.edges.map(e => ({ ...e, a: byId.get(e.from), b: byId.get(e.to) }));
    const links = edges.filter(e => e.b), mods = edges.filter(e => !e.b);
    for (const e of links) {
      e.a.children.push(e.b);
      e.b.parents.push(e.a);
      e.mods = mods.filter(m => m.to === key(e));
    }
    for (const n of nodes) {
      n.mod = mods.some(e => e.a === n);
      n.pure = n.mod && !n.parents.length && !n.children.length;
      n.final = !n.children.length && !n.mod;
    }
    const cols = layers(nodes), count = cols.length;
    const end = cols.flat().filter(n => n.final && n.parents.length).pop() || cols.at(-1).find(n => n.parents.length);
    const maxW = Math.min(212, Math.floor((w - 16 - (count === 5 ? 74 : 102) * (count - 1)) / count));
    const palette = new Set(edges.some(e => e.best) ? ["orange"] : []);
    // 优先按词折行；遇到超长的单个词时找最接近中点的断字位置。
    function split(s, size, weight, limit) {
      if (!s) return [];
      if (!s.includes("\n") && wide(s, size, weight) <= limit) return [s];
      const lines = A.wrap(s, limit, size, weight, font);
      if (lines.length <= 2 && lines.every(t => wide(t, size, weight) <= limit) &&
          (lines.length === 1 || lines[1].length > 1 || lines[0].length < 3)) return lines;
      const chars = Array.from(s.replace(/\s+/g, " ")), half = wide(s, size, weight) / 2;
      let cut = 1, sum = 0, min = Infinity;
      for (let i = 1; i < chars.length; i++) {
        sum += wide(chars[i - 1], size, weight);
        const cost = Math.abs(sum - half) + (/[a-zA-Z]/.test(chars[i - 1]) && /[a-zA-Z]/.test(chars[i]) ? 18 : 0);
        if (cost < min - 0.01) { cut = i; min = cost; }
      }
      return [chars.slice(0, cut).join("").trim(), chars.slice(cut).join("").trim()];
    }
    for (const n of nodes) {
      const c = n.tone;
      if (c && c !== "grey" && c !== "ink" && palette.size < 2) palette.add(c);
      n.border = palette.has(c) || c === "grey" || c === "ink" ? tone(c).deep : INK.ink2;
      const cap = n.pure ? Math.min(w - 24, 192) : maxW;
      n.name = split(n.t, 17, 600, cap - 22);
      n.detail = split(n.sub, 15, 400, cap - 22);
      n.fit = n === end ? split(g.fit, 15, 400, cap - 10) : [];
      n.w = Math.min(cap, Math.ceil(Math.max(88, ...n.name.map(t => wide(t, 17, 600) + 28),
        ...n.detail.map(t => wide(t, 15, 400) + 24), ...n.fit.map(t => wide(t, 15, 400) + 10))));
      n.h = 46 + (n.name.length - 1) * 22 + n.detail.length * 20;
    }
    const widths = cols.map(col => Math.max(...col.map(n => n.w)));
    const total = widths.reduce((s, a) => s + a, 0);
    const gap = Math.min(count === 2 ? 280 : 224, (w - 16 - total) / (count - 1));
    let left = x + (w - total - gap * (count - 1)) / 2;
    const bridge = cols.every(col => col.length === 1) && links.some(e => e.a.rank === 0 && e.b.rank === count - 1);
    const boxes = [];
    cols.forEach((col, j) => {
      const stack = col.reduce((s, n) => s + n.h, 0);
      const ideal = col.some(n => n.mod) ? 90 : col.length === 2 ? 68 : 50;
      const space = clamp((352 - stack) / Math.max(1, col.length - 1), 24, ideal);
      const after = n => Math.max(space, 12 + 20 * n.fit.length);
      let top = -(stack + col.slice(0, -1).reduce((s, n) => s + after(n), 0)) / 2;
      if (bridge && j && j < count - 1) top -= 90;
      for (const n of col) {
        n.x = left + widths[j] / 2;
        n.y = top + n.h / 2;
        top += n.h;
        boxes.push(n);
        if (n.fit.length) boxes.push({ x: n.x, y: top + 6 + n.fit.length * 10, w: n.w, h: n.fit.length * 20 });
        top += after(n);
      }
      left += widths[j] + gap;
    });

    const bounds = (u, width) => clamp(u, x + width / 2 + 4, x + w - width / 2 - 4);
    const masks = [], routes = [];
    let low = Math.min(...boxes.map(b => b.y - b.h / 2)), high = Math.max(...boxes.map(b => b.y + b.h / 2));
    const mag = e => Math.abs(Number(e.v.replace(/[−–]/g, "-"))) || 0;
    const peak = Math.max(1e-9, ...edges.map(mag).filter(Number.isFinite));
    for (const e of edges) {
      const ns = e.sig === "ns", sig = e.sig && !ns;
      e.weight = sig ? 700 : 400;
      e.label = e.v ? e.v.replace(/[-–](?=[.\d])/g, "−") + (ns ? " n.s." : e.sig) : ns ? "n.s." : "";
      e.width = Math.min(180, Math.ceil(wide(e.label, 16, e.weight)) + 10);
      e.ink = ns ? INK.ink3 : e.best ? tone("orange").deep : INK.ink2;
      e.pen = { stroke: e.best ? tone("orange").c : ns ? INK.ink4 : sig ? INK.ink2 : INK.ink3,
        sw: A.F(e.best ? 4 : 1.4 + 2.6 * Math.min(1, mag(e) / peak)), head: 10, dash: ns ? "6 5" : "" };
    }

    // 同侧的连线按另一端的高度分开接入，双向边也各有一个端点。
    const ports = [];
    function port(n, other, side) {
      const q = { x: n.x + side * (n.w / 2 + 1), y: n.y, n, side, other };
      ports.push(q);
      return q;
    }
    for (const e of links) {
      const dir = Math.sign(e.b.x - e.a.x);
      const side = e.a.rank < count / 2 ? 1 : -1;
      e.start = port(e.a, e.b, dir || side);
      e.tip = port(e.b, e.a, -dir || side);
    }
    for (const q of ports) {
      const peers = ports.filter(r => r.n === q.n && r.side === q.side).sort((a, b) => a.other.y - b.other.y);
      const step = Math.min(13, (q.n.h - 20) / Math.max(1, peers.length - 1));
      q.y += step * (peers.indexOf(q) - (peers.length - 1) / 2);
    }
    for (const e of links) if (e.a.y === e.b.y && e.a.x !== e.b.x) {
      const yy = (e.start.y + e.tip.y) / 2;
      if (ports.every(q => q === e.start || q === e.tip ||
          (q.x !== e.start.x && q.x !== e.tip.x) || Math.abs(q.y - yy) > 7)) e.start.y = e.tip.y = yy;
    }

    // 调节箭头的落点也要留白。尽量取中点，跨多列时选最近的列间空隙。
    function contact(pts) {
      const a = pts[0], b = pts.at(-1);
      let best, score = Infinity;
      for (let i = 1; i < pts.length; i++) {
        const u = pts[i - 1], v = pts[i];
        if (Math.hypot(v.x - u.x, v.y - u.y) < 20) continue;
        for (const t of [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8]) {
          const q = point(u, v, t);
          const cost = Math.hypot(q.x - (a.x + b.x) / 2, q.y - (a.y + b.y) / 2) +
            (boxes.some(r => Math.abs(q.x - r.x) < r.w / 2 + 10) ? 500 : 0);
          if (cost < score) { score = cost; best = q; }
        }
      }
      return best || point(pts[1], pts[2], 0.5);
    }

    function place(e, pts, joint) {
      const label = { w: e.width, h: 22 };
      const mid = point(pts[0], pts.at(-1), 0.5);
      let best, score = Infinity;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i];
        if (i !== 3 && Math.hypot(a.x - b.x, a.y - b.y) < 26) continue;
        for (const t of [0.5, 0.45, 0.55, 0.4, 0.6, 0.3, 0.7, 0.25, 0.75, 0.2, 0.8, 0.15, 0.85]) {
          Object.assign(label, point(a, b, t));
          if (bounds(label.x, label.w) !== label.x || boxes.some(r => overlap(label, r, 3)) ||
              masks.some(r => overlap(label, r, 4)) || (joint && overlap(label, joint, 5)) ||
              overlap(label, { ...pts.at(-1), w: 24, h: 24 }, 2)) continue;
          let cost = Math.hypot(mid.x - label.x, mid.y - label.y);
          // 同一条线上有多个位置可用时，避开别的线及其箭头。
          if (routes.some(r => crosses(r.pts, label, 3)) ||
              links.some(r => r !== e && !r.pts && hits(r.start, r.tip, label, 3))) cost += 400;
          if (cost < score) { score = cost; best = { ...label }; }
          if (score < 0.1) return best;
        }
      }
      return best;
    }

    function route(e, start, tip, u, v) {
      const same = e.b && e.a.rank === e.b.rank;
      function tryPath(pts, outerLabel) {
        if (!outerLabel && boxes.some(b => b !== e.a && b !== e.b && crosses(pts, b, 7))) return false;
        const joint = e.mods?.length ? contact(pts) : null;
        if (joint) Object.assign(joint, { w: 20, h: 24 });
        const label = e.label && (outerLabel || place(e, pts, joint));
        if (e.label && !label) return false;
        e.pts = pts;
        e.joint = joint;
        e.mask = label;
        if (joint) masks.push(joint);
        if (label) masks.push(label);
        for (const q of label ? pts.concat(label) : pts) {
          low = Math.min(low, q.y - (q.h || 0) / 2);
          high = Math.max(high, q.y + (q.h || 0) / 2);
        }
        routes.push(e);
        return true;
      }
      if (!same && tryPath([start, tip])) return;
      const via = (xx, yy) => ({ x: xx, y: yy });
      if (same && tryPath([start, via(u, start.y), via(u, tip.y), tip])) return;

      // 折线的竖段走列间空隙。先试内侧的行间隙，最后才在外侧增加一行。
      const mid = (start.y + tip.y) / 2;
      if (Math.abs(u - v) < 8) u += (u > start.x ? 1 : -1) * 16;
      const lanes = [low - 38, high + 38, ...boxes.flatMap(b => [b.y - b.h / 2 - 24, b.y + b.h / 2 + 24])];
      lanes.sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid));
      for (const yy of lanes) {
        if (Math.abs(yy - start.y) < 15 || Math.abs(yy - tip.y) < 15) continue;
        const pts = [start, via(u, start.y), via(u, yy), via(v, yy)];
        if (v !== tip.x) pts.push(via(v, tip.y));
        if (tryPath(pts.concat(tip))) return;
      }

      // 多个调节项挤在同一条线上，连列间空隙也被占住时，从上方绕行。
      // 沿竖线自下而上逐个绕过挡路的框，回到原来的横坐标再继续。
      const roof = low - 56;
      function rise(q) {
        const pts = [q];
        const obstacles = boxes.filter(b => b.y < q.y && Math.abs(b.x - q.x) < b.w / 2 + 5);
        for (const b of obstacles.sort((a, b) => b.y - a.y)) {
          const side = b.x + (q.x < b.x ? -1 : 1) * (b.w / 2 + 5);
          const t = b.y - b.h / 2 - 5, bottom = b.y + b.h / 2 + 5;
          pts.push(via(q.x, bottom), via(side, bottom), via(side, t), via(q.x, t));
        }
        return pts.concat(via(q.x, roof));
      }
      const a = e.a;
      const lead = via(a.x + (Math.abs(a.x - v) < 10 ? 20 : 0), a.y - a.h / 2 - 1);
      const tail = e.b ? via(v, tip.y) : tip;
      const pts = [...rise(lead), ...rise(tail).reverse()];
      if (e.b) pts.push(tip);
      tryPath(pts, { x: bounds((lead.x + tail.x) / 2, e.width), y: roof, w: e.width, h: 22 });
    }
    function gutter(n, side, i) {
      return n.x + side * (widths[n.rank] / 2 + 15 + 5 * (i % 3));
    }
    for (const e of links) {
      const u = gutter(e.a, e.start.side, e.i), v = gutter(e.b, e.tip.side, e.i + 1);
      route(e, e.start, e.tip, u, v);
    }
    for (const e of mods.sort((a, b) => Number(a.a.pure) - Number(b.a.pure))) {
      const n = e.a, base = links.find(a => key(a) === e.to), tip = base.joint;
      if (n.pure && n.x == null) {
        n.x = bounds(tip.x, n.w);
        for (const side of [-1, 1]) {
          n.y = tip.y + side * (86 + n.h / 2);
          if (!boxes.concat(masks).some(b => overlap(n, b, 12)) && !routes.some(r => crosses(r.pts, n, 10))) break;
          n.y = low - 52 - n.h / 2;
        }
        boxes.push(n);
        low = Math.min(low, n.y - n.h / 2);
        high = Math.max(high, n.y + n.h / 2);
      }
      const side = Math.sign(tip.x - n.x) || 1, vertical = Math.abs(tip.x - n.x) < n.w / 2;
      const start = vertical ? { x: n.x, y: n.y + Math.sign(tip.y - n.y) * (n.h / 2 + 1) }
        : { x: n.x + side * (n.w / 2 + 1), y: n.y + Math.sign(tip.y - n.y) * 13 };
      route(e, start, tip, n.pure ? n.x + side * (n.w / 2 + 15) : gutter(n, side, e.i), tip.x);
    }

    const legend = edges.some(e => e.sig === "ns");
    const h = Math.max(180, Math.ceil(high - low + 36 + (legend ? 32 : 0)));
    const dy = y + (h - (legend ? 32 : 0) - high - low) / 2;
    const mark = (suffix, svg) => p ? '<g data-p="' + A.esc(p + "." + suffix) + '">' + svg + "</g>" : svg;
    function caption(cx, cy, s, size, weight, fill, limit) {
      const t = tx(cx, cy + dy + size * 0.35, s, { size, weight, fill, anchor: "middle", lh: 1.25 });
      // 极窄列的两行仍容不下超长单词时，保留全文和字号，只收紧这一行。
      return wide(s, size, weight) > limit ? t.svg.replace("<text ", '<text textLength="' + A.F(limit) + '" lengthAdjust="spacingAndGlyphs" ') : t.svg;
    }
    let svg = "";
    for (const e of routes) {
      const pts = e.pts.map(q => [q.x, q.y + dy]);
      svg += '<g data-edge="' + e.i + '">' + (pts.length === 2
        ? arrow(...pts[0], ...pts[1], e.pen) : elbow(pts, e.pen)) + "</g>";
    }
    for (const e of routes) if (e.mask) {
      const m = e.mask;
      svg += mark("edges." + e.i + ".v", rect(m.x - m.w / 2, m.y + dy - 11, m.w, 22, { fill: INK.paper }) +
        caption(m.x, m.y, e.label, 16, e.weight, e.ink, m.w - 8));
    }
    for (const n of nodes) {
      let s = rect(n.x - n.w / 2, n.y + dy - n.h / 2, n.w, n.h,
        { r: 8, fill: n.final ? "#F4F5F7" : INK.paper, stroke: n.border, sw: 1.4 });
      let yy = n.y - n.h / 2 + 23;
      for (const t of n.name) { s += caption(n.x, yy, t, 17, 600, n.border === INK.ink2 ? INK.ink : n.border, n.w - 16); yy += 22; }
      for (const t of n.detail) { s += caption(n.x, yy - 1, t, 15, 400, INK.ink3, n.w - 14); yy += 20; }
      svg += mark("nodes." + n.i + ".t", s);
      n.fit.forEach((t, i) => { svg += mark("fit", caption(n.x, n.y + n.h / 2 + 16 + i * 20, t, 15, 400, INK.ink3, n.w)); });
    }
    if (legend) {
      const s = lang === "en" ? "Dashed line = not significant" : lang === "kr" ? "점선 = 유의하지 않음" : "虚线 = 不显著";
      svg += caption(x + w / 2, y + h - dy - 18, s, 15, 400, INK.ink3, w - 8);
    }
    return { svg, h };
  }

  root.AtlasPath = { parse, draw };
})(typeof window !== "undefined" ? window : globalThis);

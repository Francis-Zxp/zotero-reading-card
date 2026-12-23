/* 极简灰。沿用框架图的原文、下标和改字路径，只在这里排版。 */
(function (root) {
  "use strict";
  if (!root.AtlasFrame && typeof require === "function") require("./atlas-frame.js");
  const { F, esc, rect, path, circle, measure } = root.AtlasCore;
  const grey = "#5B616E", ink = "#2B2F38", blue = "#2B57B8", paper = "#FFFFFF";
  const list = a => Array.isArray(a) ? a : [];
  const str = s => typeof s === "string" ? s.trim() : "";
  const center = (b, x, y, w, h) => Object.assign(b, { x: x - w / 2, y: y - h / 2, w, h });
  const overlap = (a, b, d = 0) => a.x + a.w + d > b.x && b.x + b.w + d > a.x &&
    a.y + a.h + d > b.y && b.y + b.h + d > a.y;
  const bandsOf = (a, count) => Array.from({ length: count }, (_, i) =>
    a.slice(Math.floor(i * a.length / count), Math.floor((i + 1) * a.length / count)));

  // 只沿真实相连的一段着色，旧图没标主干就保持全灰。
  function primary(raw, nodes, edges) {
    const ids = list(raw.key).map(String);
    const flags = edges.filter(e => raw.edges[e.i]?.key === true);
    const run = ids.length ? ids.slice(1).map((v, i) => edges.find(e => e.from === ids[i] && e.to === v)) : flags;
    const chain = new Set();
    let last;
    for (const e of run.slice(0, 4)) {
      if (!e || e.kind === "ns" || last && last !== e.from || chain.has(e.to)) break;
      e.key = true;
      chain.add(e.from).add(e.to);
      last = e.to;
    }
    // 旧稿若只指定一条边，排线时依然优先保留，不补造第三个蓝框。
    for (const n of nodes) if (chain.has(n.id)) {
      n.main = true;
      if (chain.size >= 3) n.key = true;
    }
  }

  // 按最长前向路径分层。遇到环只在排版时选一个起点，不删原关系。
  function ranks(nodes, edges, maxRows) {
    const links = edges.filter(e => e.kind !== "feedback" && e.kind !== "check");
    const todo = new Set(nodes);
    while (todo.size) {
      const incoming = n => links.filter(e => e.b === n && todo.has(e.a)).length;
      const n = [...todo].sort((a, b) => incoming(a) - incoming(b))[0];
      n.level = Math.max(0, ...links.filter(e => e.b === n && nodes.includes(e.a) && !todo.has(e.a)).map(e => e.a.level + 1));
      todo.delete(n);
    }
    // 短支路贴近汇入点，减少跨层线。
    for (const n of nodes) {
      const next = links.filter(e => e.a === n && nodes.includes(e.b) && e.b.level > n.level);
      if (!n.level && next.length) n.level = Math.min(...next.map(e => e.b.level - 1));
      if (n.role === "control" && !next.length) n.level = Math.max(...nodes.map(q => q.level));
    }
    const levels = [...new Set(nodes.map(n => n.level))].sort((a, b) => a - b);
    const rows = levels.map(k => nodes.filter(n => n.level === k)).flatMap(row => bandsOf(row, Math.ceil(row.length / 4)));
    // 老图有时把十几步全串成一条线。按阅读顺序折行，不压小卡片。
    return rows.length > maxRows ? bandsOf(rows.flat(), Math.max(Math.ceil(nodes.length / 4), Math.min(4, maxRows))) : rows;
  }

  function layers(nodes, edges, groups) {
    const active = groups.filter(g => nodes.some(n => n.group === g.id));
    const grouped = active.length >= 2 && active.length <= 4 && nodes.every(n => active.some(g => g.id === n.group));
    if (grouped) {
      const bands = active.map(g => ({ g, rows: ranks(nodes.filter(n => n.group === g.id), edges, 2) }));
      // 同一层里串联的两步折到并排两格，给后面的分支留空间。
      if (bands.flatMap(b => b.rows).length >= 5) for (const band of bands) {
        const row = band.rows.flat();
        if (band.rows.length === 2 && row.length === 2) band.rows = [row];
      }
      return bands;
    }
    let rows = ranks(nodes, edges, 8);
    if (!active.length && rows.length >= 5 && rows.every(row => row.length === 1)) {
      rows = bandsOf(rows.flat(), Math.ceil(rows.length / 2));
    }
    return rows.map(row => {
      const g = active.find(g => row.every(n => n.group === g.id) && nodes.every(n => n.group !== g.id || row.includes(n)));
      return { g, rows: [row] };
    });
  }

  // 同层先按邻居重心排序，再尝试相邻换位，优先消交叉，再让主干靠中。
  function order(rows, links) {
    rows.forEach((row, k) => row.forEach(n => { n.rank = k; }));
    const place = row => row.forEach((n, i) => { n.pos = i - (row.length - 1) / 2; });
    // 连续长链折行时保留相邻步骤，折回的一行反向读。
    const chain = row => row.length > 1 && row.slice(1).every((n, i) => links.some(e => e.a === row[i] && e.b === n));
    const fixed = new Set(rows.filter(chain));
    rows.forEach((row, i) => { if (fixed.has(row) && i % 2) row.reverse(); });
    rows.forEach(place);
    const adjacent = links.filter(e => Math.abs(e.a.rank - e.b.rank) === 1);
    for (const row of rows) {
      if (fixed.has(row)) continue;
      for (const n of row) {
        const peers = adjacent.filter(e => e.a === n || e.b === n).map(e => e.a === n ? e.b : e.a);
        n.mean = peers.reduce((s, p) => s + p.pos, 0) / (peers.length || 1);
      }
      row.sort((a, b) => a.mean - b.mean);
      place(row);
    }
    for (const row of [...rows, ...rows.slice().reverse()]) {
      if (fixed.has(row)) continue;
      const pairs = adjacent.filter(e => row.includes(e.a) || row.includes(e.b)).map(e => row.includes(e.a) ? [e.a, e.b] : [e.b, e.a]);
      function cost() {
        place(row);
        let value = 0;
        for (const [a, b] of pairs) {
          value += Math.abs(a.pos - b.pos);
          for (const [c, d] of pairs) if (b.rank === d.rank && a.pos < c.pos && b.pos > d.pos) value += 100;
        }
        for (const n of row) if (n.main) value += 6 * Math.abs(n.pos);
        return value;
      }
      let best = cost();
      for (let i = 1; i < row.length; i++) {
        [row[i - 1], row[i]] = [row[i], row[i - 1]];
        const score = cost();
        if (score < best) { best = score; i = 0; }
        else [row[i - 1], row[i]] = [row[i], row[i - 1]];
      }
      place(row);
    }
  }

  // 路径和检测用同一组控制点。每段贝塞尔分成 24 段，绕行时额外留白。
  function curve(a, b, horizontal, bend) {
    const mid = horizontal ? (a.x + b.x) / 2 : (a.y + b.y) / 2;
    const v = bend ?? mid;
    const c = horizontal ? { x: v, y: a.y } : { x: a.x, y: v };
    const d = horizontal ? { x: v, y: b.y } : { x: b.x, y: v };
    const xy = p => F(p.x) + " " + F(p.y);
    const pts = [a];
    for (let i = 1; i <= 24; i++) {
      const t = i / 24, s = 1 - t;
      const at = k => s ** 3 * a[k] + 3 * s * t * (s * c[k] + t * d[k]) + t ** 3 * b[k];
      pts.push({ x: at("x"), y: at("y") });
    }
    return { pts, d: "M" + xy(a) + "C" + xy(c) + " " + xy(d) + " " + xy(b) };
  }
  const segments = pts => pts.slice(1).map((b, i) => {
    const a = pts[i];
    return { a, b, x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
  });
  const side = ({ a, b }, p) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) > 0;
  function intersections(one, two) {
    let count = 0;
    for (const s of one) for (const t of two) {
      if (overlap(s, t, 0.01) && side(s, t.a) !== side(s, t.b) && side(t, s.a) !== side(t, s.b)) count++;
    }
    return count;
  }

  const portSide = (n, other) => Math.sign(other.rank - n.rank) || (n.rank ? -1 : 1);

  function connect(ctx, source, mods, lanes) {
    const links = source.map(e => ({ ...e }));
    const { horizontal, nodes, headers, point, gap, slots } = ctx;
    const edges = [], stops = [...nodes, ...headers];
    let crossings = 0;
    // 每一侧一起分端口，折返线也不能和直线共用一个箭头。
    for (const e of links) {
      e.start = portSide(e.a, e.b);
      e.end = portSide(e.b, e.a);
    }
    for (const n of nodes) for (const sign of [-1, 1]) {
      const ports = links.filter(e => !e.fold && (e.a === n && e.start === sign || e.b === n && e.end === sign));
      const other = e => e.a === n ? e.b : e.a;
      const uc = horizontal ? n.h : n.w, vc = horizontal ? n.w : n.h;
      const pitch = n.parent && !horizontal && ports.length === 2 ? 48 : ports.length > 4 || n.parent ? 16 : 24;
      ports.sort((a, b) => +!!b.key - +!!a.key);
      ports.length = Math.min(ports.length, Math.floor((uc - 20) / pitch) + 1);
      const destination = e => lanes?.get(e.i) ?? other(e).u;
      ports.sort((a, b) => destination(a) - destination(b));
      ports.forEach((e, i) => {
        const du = (i - (ports.length - 1) / 2) * pitch;
        const offset = n.storage && !horizontal ? 8 * (1 - Math.sqrt(1 - (du * 2 / uc) ** 2)) : 0;
        e[e.a === n ? "first" : "last"] = point(n.u + du, n.v + sign * (vc / 2 - offset));
      });
    }
    const depth = e => Math.abs(e.b.rank - e.a.rank);
    links.sort((a, b) => +!!b.key - +!!a.key || depth(a) - depth(b));
    for (const e of [...links, ...mods.map(e => ({ ...e }))]) {
      let best;
      function tryPath(route, extra = 0) {
        const spans = segments(route.pts);
        if (spans.some(s => s.x < 4 || s.y < 4 || s.x + s.w > ctx.w - 4 || s.y + s.h > ctx.h - 4 ||
            stops.some(n => n !== e.a && n !== e.b && !(n.children && (n.id === e.a.parent || n.id === e.b?.parent)) && overlap(n, s, 5)))) return;
        const count = edges.reduce((total, q) => total + intersections(spans, q.spans), 0);
        const cost = count * 1000 + extra;
        if (!best || cost < best.cost) best = { ...route, spans, count, cost };
      }
      if (e.fold) {
        const { a, b } = e;
        const side = Math.sign(b.u - a.u);
        e.first = point(a.u + side * (horizontal ? a.h : a.w) / 2, a.v);
        e.last = point(b.u - side * (horizontal ? b.h : b.w) / 2, b.v);
        e.start = side;
        e.end = -side;
        tryPath(curve(e.first, e.last, !horizontal));
      } else if (e.kind === "moderate") {
        const target = edges.find(t => t.id === e.to);
        if (!target) continue;
        const a = e.a;
        for (const t of [0.5, 0.35, 0.65, 0.25, 0.75]) {
          const end = target.pts[Math.round((target.pts.length - 1) * t)];
          const du = (horizontal ? end.y : end.x) - a.u;
          const uc = horizontal ? a.h : a.w;
          if (Math.abs(du) < uc / 2 + 8) continue;
          const start = point(a.u + Math.sign(du) * uc / 2, a.v);
          tryPath(curve(start, end, !horizontal), Math.abs(0.5 - t));
        }
      } else {
        const { first, last } = e;
        if (!first || !last) continue;
        const bend = depth(e) ? null : e.a.v + e.start * (e.a.depth / 2 + Math.min(38, gap * 0.56));
        tryPath(curve(first, last, horizontal, bend));
        // 跨层先试空隙，再从图的两翼绕行。
        if (depth(e) > 1 && (!best || best.count)) {
          for (const u of slots) {
            const slot = point(u, e.a.v + e.start * (e.a.depth / 2 + gap * 0.82));
            const end = point(u, e.b.v + e.end * (e.b.depth / 2 + gap * 0.82));
            const lane = segments([slot, end])[0];
            if (edges.some(q => q.slot === u && q.spans.some(s => overlap(s, lane, 1)))) continue;
            const head = curve(first, slot, horizontal), tail = curve(end, last, horizontal);
            const pts = head.pts.concat(tail.pts);
            tryPath({ pts, d: head.d + "L" + tail.d.slice(1), slot: u },
              1 + (2 * Math.abs(e.a.u - u) + Math.abs(e.b.u - u)) / 10);
          }
        }
      }
      if (!best || !e.key && best.count > 4) continue;
      crossings += best.count;
      Object.assign(e, best);
      edges.push(e);
    }
    // 绕行后线的顺序可能反过来，按实际通道重排端口，再取交叉少的。
    if (!lanes && crossings && edges.some(e => e.slot != null)) {
      const bySlot = new Map(edges.map(e => [e.i, e.slot]));
      const retry = connect(ctx, source, mods, bySlot);
      if (retry.edges.length >= edges.length && retry.crossings < crossings) return retry;
    }
    return { edges, crossings };
  }

  // 同一对格子之间，同方向的几条并成一条，假设编号写在一起。系数、正负号不同的各画各的。
  function join(links, mods) {
    const drawn = [], fact = e => e.sign || e.v;
    const style = e => ["ns", "indirect", "feedback"].includes(e.kind) ? e.kind : "line";
    for (const e of links) {
      const twin = drawn.find(q => q.from === e.from && q.to === e.to && style(q) === style(e) && !(fact(q) && fact(e)));
      const names = twin && [twin, e].flatMap(q => q.names || [q.label]).filter((t, i, a) => t && a.indexOf(t) === i);
      if (!twin || names.length > 1 && (fact(twin) || fact(e) || names.join("、").length > 12)) { drawn.push(e); continue; }
      twin.also = [...twin.also || [], e];
      (twin.paths ||= [twin.p]).push(e.p);
      twin.names = names;
      if (names.length < 2) for (const key of ["label", "sign", "v"]) if (!twin[key] && e[key]) { twin[key] = e[key]; twin.words = e.p; }
      if (twin.kind === "association" && e.kind !== "both") twin.kind = e.kind;
      for (const m of mods) if (m.to === e.id) m.to = twin.id;
    }
    return drawn;
  }

  function label(e) {
    if (e.names?.length > 1) return [{ t: e.names.join("、") + (e.kind === "ns" ? " n.s." : ""), p: "" }];
    if (e.kind === "ns") {
      const hypothesis = e.label.match(/H\d+[a-z]?/i)?.[0] || (e.label.length <= 6 && !/不显著|n\.s\./i.test(e.label) ? e.label : "");
      return [{ t: [hypothesis, "n.s."].filter(Boolean).join(" "), p: hypothesis ? (e.words || e.p) + ".label" : "" }];
    }
    const parts = [];
    let remaining = 6;
    for (const key of ["label", "sign", "v"]) {
      const t = e[key];
      if (!t || key === "sign" && /正相关|负相关/.test(e.label) || Array.from(t).length > remaining) continue;
      const part = { t, p: (e.words || e.p) + "." + key };
      if (key === "label") parts.unshift(part);
      else parts.push(part);
      remaining -= Array.from(t).length;
    }
    return parts;
  }

  function render(raw = {}, options = {}) {
    raw ||= {};
    const warn = [], details = [], detailPaths = [], texts = [], areas = [], headers = [];
    const { nodes, edges: all, groups, items } = root.AtlasFrame.read(raw, warn, true);
    const byId = new Map(nodes.map(n => [n.id, n]));
    const parts = all.filter(e => e.kind === "part");
    const mods = all.filter(e => e.kind === "moderate");
    const links = join(all.filter(e => e.kind !== "moderate" && e.kind !== "part"), mods);
    for (const e of parts) {
      const parent = byId.get(e.from), child = byId.get(e.to);
      (parent.children ||= []).push(child);
      child.parent = parent.id;
    }
    for (const e of [...links, ...mods]) {
      e.a = byId.get(e.from);
      if (e.kind !== "moderate") e.b = byId.get(e.to);
      // 长系数留在讲解里，图上保留同一条假设的正负号。
      if (e.v && e.v.length + e.label.length > 6 && !e.sign) e.sign = str(raw.edges[e.i].sign);
    }
    primary(raw, nodes, links);
    const top = nodes.filter(n => !n.parent);
    const outer = n => byId.get(n.parent) || n;
    const graph = links.map(e => ({ ...e, a: outer(e.a), b: outer(e.b) })).filter(e => e.a !== e.b);
    const floating = top.filter(n => mods.some(e => e.a === n) && !graph.some(e => e.a === n || e.b === n));
    const bands = layers(top.filter(n => !floating.includes(n)), graph, groups);
    const rows = bands.flatMap(b => b.rows);
    order(rows, graph);
    for (const n of nodes) if (n.parent) n.rank = outer(n).rank;
    for (const e of links) {
      const row = rows[e.a.rank];
      if (row.length === 2 && row.includes(e.a) && row.includes(e.b) &&
          !links.some(q => q !== e && (q.a === e.b && q.b === e.a || q.a === e.a && q.b === e.b))) e.fold = true;
    }
    const lang = options.lang || raw.lang || "zh";
    const font = '"Inter",' + (/^(kr|ko)$/.test(lang) ? root.AtlasCore.FONT_KR : root.AtlasCore.FONT);
    const width = (t, size, weight = 400) => measure(t, size, weight, font) +
      (root.document ? 0 : (t.match(/[wmWM@%]/g) || []).length * size * 0.3);
    const detail = (p, t) => { details.push(t); detailPaths.push(p); };
    function short(t, max, size = 16, weight = 400) {
      if (width(t, size, weight) <= max) return t;
      let out = "";
      for (const ch of t) {
        if (width(out + ch + "…", size, weight) > max) break;
        out += ch;
      }
      return out.trimEnd() + "…";
    }
    // 竖着分层时，层名放在左边 110 px 里，长的折成两行。
    function bandName(t) {
      const rows = root.AtlasCore.wrap(t, 110, 16, 400, font);
      return rows.slice(0, 2).map((q, i) => short(i && rows.length > 2 ? rows.slice(1).join("") : q, 110));
    }
    const span = a => a.reduce((s, q) => s + q.w + 16, -16);
    for (const n of nodes) {
      n.storage = !n.children && !n.parent && (n.shape === "storage" || /数据库|存储库|资料库|数据仓库|\bdatabase\b/i.test(n.t));
      n.shape = n.storage ? "storage" : "rect";
      n.micro = "";
      const name = n.t.replace(/\s+/g, " ");
      const badge = n.variable ? width(n.variable, 16, 600) + 10 : 0;
      const small = [n.sub, ...n.bullets].map((t, i) => ({
        t, p: n.p + (i ? ".bullets." + (i - 1) : ".sub"), w: width(t, 16)
      })).filter(q => q.t);
      const max = n.parent ? 212 : rows[n.rank]?.length <= 2 ? 304 : 232;
      n.info = n.parent ? [] : span(small) <= max ? small : small.filter(q => q.w <= max).slice(0, 1);
      if (!n.parent && !n.info.length && n.sub.includes(" · ")) {
        const bits = n.sub.split(" · ");
        while (bits.length > 1 && width(bits.join(" · "), 16) > max) bits.pop();
        const t = bits.join(" · "), w = width(t, 16);
        if (w <= max) n.info.push({ t, w, p: n.p + ".sub" });
      }
      n.infoWidth = span(n.info);
      n.w = Math.max(160, Math.ceil(Math.min(max, Math.max(width(name, 20, 600) + badge, n.infoWidth)) / 4) * 4 + 28);
      const capacity = n.w - 28 - badge;
      const wrap = root.AtlasCore.wrap(name, capacity, 20, 600, font);
      n.lines = wrap.slice(0, 2).map((t, i) => short(t + (i === 1 && wrap.length > 2 ? "…" : ""), capacity, 20, 600));
      const variable = str(raw.nodes[n.i].variable);
      n.tip = [variable, n.t, ...small.map(q => q.t)].filter(Boolean).join(" · ");
      if (variable !== n.variable || small.some((q, i) => n.info[i]?.t !== q.t) || n.lines.some(t => t.endsWith("…"))) detail(n.p, n.tip);
      const ports = Math.max(...[-1, 1].map(sign => links.filter(e => {
        const other = e.a === n ? e.b : e.b === n ? e.a : null;
        return other && !e.fold && portSide(n, other) === sign;
      }).length));
      n.h = (n.parent ? 44 : 48) + 26 * (n.lines.length - 1 + !!n.info.length) + (n.storage ? 12 : 0);
      n.portHeight = 24 + (ports - 1) * (ports > 4 || n.parent ? 16 : 24);
    }
    for (const e of all) if (e.detail) detail(e.p, e.detail);
    // 两个方向都按同一块可用画布量。只给选中的方向排线。
    const viewport = options.viewport || { width: 950, height: 560 };
    const side = arrange(true), down = arrange(false);
    const plan = side.scale > down.scale || side.scale === down.scale && (rows.length >= 5 || /概念框架|作用机制/.test(raw.type)) ? side : down;
    const { horizontal, w, h, point, gap, slots, start, end } = plan;
    for (const [n, box] of plan.boxes) Object.assign(n, box);
    function arrange(horizontal) {
      const point = (u, v) => horizontal ? { x: v, y: u } : { x: u, y: v };
      const boxes = new Map(), slots = new Set();
      const named = bands.some(b => b.g?.t);
      const labelled = links.some(e => !e.fold && (e.label || e.kind === "ns" || e.sign || e.v));
      const dense = nodes.some(n => n.portHeight > 74);
      const gap = horizontal ? (labelled ? 122 : 58) : (parts.length ? 108 : dense && labelled ? 84 : labelled ? 72 : 42);
      const gutter = horizontal ? 30 : 48;
      for (const n of nodes) {
        const h = horizontal ? Math.max(n.h, n.portHeight) : n.h;
        boxes.set(n, { w: n.w, h });
      }
      for (const n of top) if (n.children) {
        const b = boxes.get(n), children = n.children.map(q => boxes.get(q));
        b.head = n.h;
        const cw = Math.max(...children.map(c => c.w)), ch = Math.max(...children.map(c => c.h));
        b.w = horizontal ? Math.max(b.w, cw + 20) : (cw + 48) * children.length - 28;
        b.h = b.head + (horizontal ? (ch + 14) * children.length : ch + 12);
        for (const c of children) Object.assign(c, { w: horizontal ? b.w - 20 : cw, h: ch });
      }
      const layouts = rows.map(row => {
        const boxesInRow = row.map(n => boxes.get(n));
        const maxH = Math.max(...boxesInRow.map(b => b.h));
        for (const b of boxesInRow) if (!b.head && !row.some(n => n.children)) b.h = maxH;
        const depth = horizontal ? Math.max(...boxesInRow.map(b => b.w)) : maxH;
        const fold = links.find(e => e.fold && row.includes(e.a));
        const spacing = fold && label(fold).length ? (horizontal ? 60 : 136) : gutter;
        const span = boxesInRow.reduce((s, b) => s + (horizontal ? b.h : b.w) + spacing, -spacing);
        return { depth, span, spacing };
      });
      const widest = Math.max(160, ...layouts.map(r => r.span));
      const margin = named ? (horizontal ? 40 : 36 + Math.ceil(Math.max(...bands.flatMap(b => bandName(b.g?.t || "").map(t => width(t, 16)))))) : 0;
      const step = gutter + Math.max(0, ...floating.map(n => horizontal ? boxes.get(n).h : n.w));
      const before = Math.ceil(floating.length / 2) * step, after = Math.floor(floating.length / 2) * step;
      const start = 32 + margin + before, end = start + widest;
      const across = end + 32 + (named ? 16 : 0) + after;
      const along = (named ? 92 : 64) + Math.max(0, rows.length - 1) * gap +
        layouts.reduce((s, r) => s + r.depth, 0);
      const { x: w, y: h } = point(across, along);
      function position(n, u, v, depth, index) {
        const b = boxes.get(n), { x, y } = point(u, v);
        center(b, x, y, b.w, b.h);
        const rank = (n.rank || 0) + 1;
        Object.assign(b, { u, v, depth, row: horizontal ? index : rank, col: horizontal ? rank : index });
      }
      let v = 32 + (named ? 14 : 0);
      for (const [i, row] of rows.entries()) {
        const { span, depth, spacing } = layouts[i];
        let u = start + (widest - span) / 2;
        for (const [j, n] of row.entries()) {
          const b = boxes.get(n), size = horizontal ? b.h : b.w;
          position(n, u + size / 2, v + depth / 2, depth, j + 1);
          if (b.head) n.children.forEach((c, k) => {
            const q = boxes.get(c);
            const x = horizontal ? b.v : b.x + 10 + q.w / 2 + k * (q.w + 48);
            const y = b.y + b.head + q.h / 2 + (horizontal ? k * (q.h + 14) : 0);
            position(c, horizontal ? y : x, horizontal ? x : y, depth, k + 1);
          });
          u += size + spacing;
          if (j < row.length - 1) slots.add(u - spacing / 2);
        }
        v += depth + gap;
      }
      for (const [i, n] of floating.entries()) {
        const target = links.find(e => e.id === mods.find(q => q.a === n).to);
        const inset = 32 + (step - gutter) / 2 + Math.floor(i / 2) * step;
        position(n, i % 2 ? across - inset : inset, (boxes.get(target.a).v + boxes.get(target.b).v) / 2, 0, 1);
      }
      for (const d of [16, 44, 76, 106]) for (const x of [start - d, end + d, start + d, end - d]) {
        if (x >= 14 && x <= across - 14) slots.add(x);
      }
      return { horizontal, w, h, boxes, slots, point, gap, start: start - margin, end, scale: Math.min(viewport.width / w, viewport.height / h) };
    }

    let body = "";
    const mark = (key, value) => options.clean ? "" : ' data-' + key + '="' + value + '"';
    function text(x, y, t, size, color, p, weight = 400) {
      const box = center({ p, t, size }, x, y, width(t, size, weight), size);
      texts.push(box);
      const tag = `<text x="${F(x)}" y="${F(y + size * 0.35)}" text-anchor="middle" font-size="${size}" font-weight="${weight}" fill="${color}">${esc(t)}</text>`;
      return p && !options.clean ? `<g data-p="${p}">${tag}</g>` : tag;
    }
    const unbound = groups.filter(g => g.t && !bands.some(b => b.g === g));
    if (unbound.length) detail(unbound.map(g => g.p).join(" "), "原图分组 · " + unbound.map(g => g.t).join(" · "));
    for (const { g, rows: part } of bands) {
      if (!g?.t) continue;
      const row = part.flat();
      const min = Math.min(...row.map(n => n.v - n.depth / 2)) - 14;
      const max = Math.max(...row.map(n => n.v + n.depth / 2)) + 14;
      const area = horizontal ? { x: min, y: start, w: max - min, h: end - start + 16 } :
        { x: start, y: min, w: end - start + 16, h: max - min };
      const title = horizontal ? [short(g.t, area.w - 32)] : bandName(g.t);
      const header = { x: area.x + 16, y: area.y + 10, w: Math.max(...title.map(t => width(t, 16))), h: title.length * 22 - 6 };
      headers.push(header);
      areas.push({ ...area, header, ids: row.map(n => n.id) });
      body += "<g" + mark("zone", g.i) + ">" +
        rect(area.x, area.y, area.w, area.h, { fill: "#F4F5F9", stroke: "#D9DDE8", dash: "4 4" }) +
        title.map((t, i) => text(header.x + width(t, 16) / 2, header.y + 8 + i * 22, t, 16, grey, g.p + ".t")).join("") + "</g>";
      if (title.some(t => t.endsWith("…"))) detail(g.p, g.t);
    }
    for (const n of top) if (n.children) {
      body += "<g" + mark("node", n.i) + ">" + rect(n.x, n.y, n.w, n.h,
        { stroke: n.key ? blue : ink, sw: 1, fill: n.key ? "#E6ECFA" : paper, r: 4 }) + "</g>";
    }
    const { edges, crossings } = connect({ nodes, headers, point, gap, slots, horizontal, w, h }, links, mods);
    const masks = [];
    for (const e of edges) {
      const color = e.kind === "ns" ? "#A6ADBA" : e.key && e.a.key ? blue : "#4A4F5B";
      const dash = ["feedback", "indirect", "ns", "moderate"].includes(e.kind) ? "5 4" : "";
      const tip = items.find(it => it.path === e.p).text;
      body += `<g${mark("edge", e.i)}${mark("edges", [e, ...e.also || []].map(q => q.i).join(" "))}><title>${esc(tip)}</title>` + path(e.d, { stroke: color, sw: 1.5, dash });
      const arrow = (p, dir) => {
        const q = e.fold ? point(dir * 10, 0) : point(0, dir * 10), r = e.fold ? point(0, 4) : point(4, 0);
        const corner = k => F(p.x + q.x + k * r.x) + " " + F(p.y + q.y + k * r.y);
        return path(`M${F(p.x)} ${F(p.y)}L${corner(-1)}L${corner(1)}Z`, { fill: color });
      };
      if (e.kind === "moderate") body += circle(e.pts.at(-1).x, e.pts.at(-1).y, 4, { fill: color });
      else if (!["association", "check"].includes(e.kind)) body += arrow(e.last, e.end);
      if (e.kind === "both") body += arrow(e.first, e.start);
      body += "</g>";
    }
    for (const e of edges) {
      const parts = label(e);
      if (parts.length) {
        const len = parts.reduce((s, q) => s + width(q.t, 16) + 8, -8);
        const last = e.pts.at(-1);
        const samples = [0.5, 0.42, 0.58, 0.33, 0.67, 0.25, 0.75, 0.2, 0.8].map(f => e.pts[Math.round(f * (e.pts.length - 1))]);
        if (e.slot != null) {
          const half = e.pts.length / 2, a = e.pts[half - 1], b = e.pts[half];
          samples.unshift({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
        }
        for (const { x, y } of samples) {
          const m = center({}, x, y, len + 12, 26);
          if (m.x < 2 || m.y < 2 || m.x + m.w > w - 2 || m.y + m.h > h - 2 ||
              [...nodes, ...headers, ...masks].some(b => overlap(m, b, 5)) ||
              overlap(m, { x: last.x, y: last.y, w: 0, h: 0 }, 12) ||
              edges.some(q => q !== e && q.spans.some(s => overlap(m, s, 3)))) continue;
          masks.push(m);
          e.mask = m;
          body += rect(m.x, m.y, m.w, m.h, { fill: paper });
          for (const z of areas) { // 落在分区里的那一块，垫分区的底色
            const x1 = Math.max(m.x, z.x + 1), y1 = Math.max(m.y, z.y + 1), x2 = Math.min(m.x + m.w, z.x + z.w - 1), y2 = Math.min(m.y + m.h, z.y + z.h - 1);
            if (x2 > x1 && y2 > y1) body += rect(x1, y1, x2 - x1, y2 - y1, { fill: "#F4F5F9" });
          }
          let left = m.x + 6;
          for (const part of parts) {
            const size = width(part.t, 16);
            body += text(left + size / 2, y, part.t, 16, e.kind === "ns" ? "#747C8B" : e.key && e.a.key ? blue : grey, part.p);
            left += size + 8;
          }
          break;
        }
      }
      const sign = /正相关|负相关/.test(e.label) ? "" : e.sign;
      if ([e.label, sign, e.v].some(s => s && (!e.mask || !parts.some(q => q.t === s || q.t === s + " n.s.")))) detail(e.p, items.find(it => it.path === e.p).text);
    }
    for (const e of edges) {
      delete e.spans;
      delete e.a;
      delete e.b;
    }
    const joined = links.flatMap(e => e.also || []);
    for (const e of joined) detail(e.p, "并进同一条线 · " + items.find(it => it.path === e.p).text);
    const missed = all.filter(e => e.kind !== "part" && !joined.includes(e) && !edges.some(q => q.i === e.i));
    for (const e of missed) {
      warn.push(e.p + ".route");
      detail(e.p, "图中省去的连线 · " + items.find(it => it.path === e.p).text);
    }
    for (const n of nodes) {
      const { x, y, w, h } = n, cx = x + w / 2;
      const style = { stroke: n.key ? blue : n.parent ? "#BBC2D0" : ink, sw: n.parent ? 1 : 1.5, fill: n.key ? "#E6ECFA" : paper, r: 4 };
      body += "<g" + (n.children ? "" : mark("node", n.i)) + "><title>" + esc(n.tip) + "</title>";
      if (!n.children) body += n.storage ?
        path(`M${x} ${y+8}a${w/2} 8 0 0 1 ${w} 0v${h-16}a${w/2} 8 0 0 1 -${w} 0Z M${x} ${y+8}a${w/2} 8 0 0 0 ${w} 0`, style) :
        rect(x, y, w, h, style);
      let cy = y + (n.head || h) / 2 + (n.storage ? 4 : 0) - 13 * (n.lines.length - 1 + !!n.info.length);
      for (const [i, line] of n.lines.entries()) {
        const badge = !i && n.variable ? width(n.variable, 16, 600) + 10 : 0;
        if (badge) body += text(cx - width(line, 20, 600) / 2 - 5, cy, n.variable, 16, n.key ? blue : grey, n.p + ".variable", 600);
        body += text(cx + badge / 2, cy, line, 20, n.key ? blue : "#1B1E25", n.p + ".t", 600);
        cy += 26;
      }
      let left = cx - n.infoWidth / 2;
      for (const [i, part] of n.info.entries()) {
        if (i) body += circle(left - 8, cy, 1.5, { fill: n.key ? blue : grey });
        body += text(left + part.w / 2, cy, part.t, 16, n.key ? blue : grey, part.p);
        left += part.w + 16;
      }
      body += "</g>";
    }
    let H = h;
    if (options.caption && str(raw.title)) {
      const prefix = lang === "en" ? "Fig. 1. " : /^(kr|ko)$/.test(lang) ? "그림 1　" : "图 1　";
      for (const line of root.AtlasCore.wrap(prefix + raw.title, w - 96, 16, 400, font)) {
        body += text(w / 2, H, short(line, w - 64), 16, ink, "title");
        H += 28;
      }
    }
    const mm = (options.width || raw.width) === 90 ? 90 : 180;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${mm}mm" height="${F(mm * H / w)}mm" viewBox="0 0 ${w} ${H}" font-family='${font}'><title>${esc(raw.title)}</title>${rect(0, 0, w, H, { fill: paper })}${body}</svg>`;
    const omitted = missed.length;
    const res = { svg, w, h: H, W: w, H, nodes, edges, parts, items, warn, headers, areas, texts, omitted, joined: joined.length, crossings,
      zones: bands.filter(b => b.g).map(b => b.g.p), layout: horizontal ? "horizontal" : "vertical",
      stems: [], cut: [], score: crossings * 26 + omitted * 40, why: str(raw.reason) || str(raw.why),
      lessons: [], lessonPaths: [], details, detailPaths };
    const locate = p => root.AtlasFrame.locate(raw, res, p);
    const anchors = [...nodes, ...all, ...groups];
    for (const [i, lesson] of list(raw.lessons).entries()) {
      if (!str(lesson)) continue;
      res.lessons.push(lesson);
      const paths = list(raw.anchors?.[i]).map(id => anchors.find(q => q.id === id)?.p);
      res.lessonPaths.push(locate(paths) || locate(raw.lessonPaths?.[i]) ||
        locate(anchors.filter(q => q.t && lesson.includes(q.t)).map(q => q.p)));
    }
    res.warnPaths = warn.map(locate);
    res.detailPaths = detailPaths.map(locate);
    return res;
  }

  root.AtlasPlain = { render };
  if (typeof module !== "undefined") module.exports = root.AtlasPlain;
})(typeof window !== "undefined" ? window : globalThis);

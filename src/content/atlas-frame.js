/* 研究框架图。先载入 atlas-core.js，Node 也可直接 require 本文件。
   尺寸用半磅。节点、线、文字保留原 JSON 下标，校对与改字共用一份路径。 */
(function (root) {
  "use strict";
  if (!root.AtlasCore && typeof require === "function") require("./atlas-core.js");
  const A = root.AtlasCore, { F, esc, rect, line, path, group, circle } = A;
  const ink = "#20282C", grey = "#48545A", paper = "#FFFFFF";
  // 各套均按材料、主过程、产出排列。分区只表示归属，用同一中性底。
  const palettes = {
    jade: [["#4E5D66", paper], ["#2F5E5B", "#B8D4CF"], ["#766344", "#EDE6D5"]],
    lake: [["#52606D", paper], ["#345B73", "#B8CEDE"], ["#5E6B47", "#E6EBD9"]],
    clay: [["#575B5E", paper], ["#6B5B45", "#D3C7B4"], ["#3E626B", "#E1ECEE"]],
  };
  // 只画几何或量表的读法。散点是趋势示意，不编码具体观测值。
  function miniature(kind, c, shade) {
    const pen = { stroke: c, sw: 1.5 };
    if (kind.startsWith("scale")) {
      const n = +kind.at(-1);
      return line(-40, 0, 40, 0, pen) + Array.from({ length: n }, (_, i) =>
        circle(-40 + 80 * i / (n - 1), 0, 4.3, { ...pen, fill: paper })).join("");
    }
    if (kind === "aisle") {
      // 眼点到走道采样点。穿过隔断的部分只保留虚线，区分可见与遮挡。
      let s = path("M-44 -10H44M-18 20H18V10H-18Z", pen);
      for (let i = -2; i <= 2; i++) {
        const x = 19 * i;
        s += line(0, 15, x * 0.5, 0, pen) +
          line(x * 0.5, 0, x, -15, { ...pen, dash: i > 0 ? "3 3" : "" }) +
          circle(x, -15, 3.2, { ...pen, fill: i > 0 ? paper : c });
      }
      return s + circle(0, 15, 3.5, { fill: ink }) + line(5, 0, 26, 0, { stroke: ink, sw: 3.8 });
    }
    if (kind === "isovist" || kind === "sector120") {
      // 同一平面、同一眼点。右上隔墙遮去一角，定向视域再裁到正前方 ±60°。
      const sector = kind === "sector120";
      return path((sector ? "M0 0L10.39 -18" : "M-39 -18") + "H12V-6L36 -18H39V18H" +
        (sector ? "10.39Z" : "-39Z"), { fill: shade, ...pen }) +
        path("M-39 18V-18H39V18H-39M12 -18V-6", { ...pen, sw: 2.6 }) +
        path("M12 -6L0 0L39 18M0 0H39" + (sector ? "" : "M-39 -18L0 0L-39 18M0 0V-18"), { ...pen, sw: 1 }) +
        circle(0, 0, 3, { fill: ink });
    }
    if (kind === "section")
      return path("M-43 19H43M-37 5H-13V19M-23 5V-3M-30 19V11H-41V-3", pen) +
        rect(-4, -12, 4, 31, { fill: c }) + circle(-32, -4, 2.8, { fill: c }) +
        line(-30, -4, -4, -8, pen) + line(0, -8.6, 37, -15, { ...pen, dash: "4 3" }) + circle(37, -15, 3, { fill: c });
    return path("M-39 -18V18H41M-34 11L37 -14", pen) +
      [[-28, 4], [-19, 11], [-4, -6], [5, 3], [17, -8], [26, -15], [33, -7]].map(([x, y]) => circle(x, y, 2.6, { fill: c })).join("");
  }
  const words = {
    zh: ["直接路径", "相关", "间接路径", "双向", "反馈", "调节", "阶段", "不显著", "控制变量", "较弱", "较强"],
    kr: ["직접 경로", "상관", "간접 경로", "양방향", "피드백", "조절", "단계", "유의하지 않음", "통제 변수", "약함", "강함"],
    en: ["Direct", "Association", "Indirect", "Reciprocal", "Feedback", "Moderation", "Stage", "Not significant", "Controls", "Weaker", "Stronger"],
  };
  const kinds = ["direct", "association", "indirect", "both", "feedback", "moderate", "stage", "ns"];
  const str = v => typeof v === "string" || Number.isFinite(v) ? String(v).trim() : "";
  const list = a => Array.isArray(a) ? a : [];
  const one = (a, v) => a.includes(v) ? v : a[0];
  const integer = (v, max) => Math.max(1, Math.min(max, parseInt(str(v), 10) || 1));
  const right = b => b.x + b.w, bottom = b => b.y + b.h;
  const cx = b => b.x + b.w / 2, cy = b => b.y + b.h / 2;
  const overlap = (a, b, d = 0) => right(a) + d > b.x && right(b) + d > a.x && bottom(a) + d > b.y && bottom(b) + d > a.y;
  const box = (a, b) => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) });
  const at = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  const segments = pts => pts.slice(1).map((b, i) => box(pts[i], b));
  const sum = arr => arr.reduce((s, v) => s + v, 0);

  function read(raw, warn, plain = false) {
    const nodes = [], edges = [], groups = [], items = [];
    function each(k, max, fn) {
      const src = list(raw[k]), seen = new Set();
      if (src.length > max) warn.push(k + " > " + max);
      src.slice(0, max).forEach((v, i) => {
        const p = k + "." + i;
        if (!v || typeof v !== "object" || Array.isArray(v)) { warn.push(p); return; }
        let id = str(v.id);
        if (!id || seen.has(id)) {
          warn.push(p + ".id");
          id = "_" + p;
          while (seen.has(id)) id += "_";
        }
        seen.add(id);
        fn(v, { i, p, id, t: str(v.t), role: str(v.role) });
      });
    }
    each("groups", 16, (v, g) => {
      const legacy = { dash: "system", row: "stream", column: "stage" };
      const kind = one(["wash", "context", "compare", "stream", "stage", "system"], v.kind || legacy[v.style]);
      groups.push({ ...g, parent: str(v.parent), kind });
    });
    each("nodes", 32, (v, n) => {
      if (!n.t) { warn.push(n.p + ".t"); n.t = n.id; }
      nodes.push({ ...n, sub: str(v.sub), bullets: list(v.bullets).map(str),
        micro: v.shape === "decision" ? "" : one(["", "scale5", "scale7", "section", "aisle", "isovist", "sector120", "scatter"], v.micro),
        variable: v.shape !== "decision" && /^[XYMW][0-9₀-₉]{0,2}$/.test(str(v.variable)) ? str(v.variable) : "", group: str(v.group),
        shape: plain && v.shape === "storage" ? "storage" : one(["rect", "process", "concept", "decision"], v.shape),
        row: integer(v.row, 32), col: integer(v.col, 4), rowSpan: integer(v.rowSpan, 6), colSpan: integer(v.colSpan, 4) });
    });
    const ids = new Map(nodes.map(n => [n.id, n]));
    const parents = new Set(), members = new Set();
    each("edges", 48, (v, e) => {
      let from = str(v.from), to = str(v.to), kind = plain && v.kind === "part" ? "part" : one(kinds, v.kind);
      if (!ids.has(from) || (kind !== "moderate" && (!ids.has(to) || from === to))) { warn.push(e.p); return; }
      if (v.kind && kind !== v.kind) { warn.push(e.p + ".kind"); return; }
      const a = ids.get(from), b = ids.get(to);
      if (!plain && (kind === "stage" || kind === "direct") && a.row < b.row && a.group !== b.group && a.col > b.col + b.colSpan &&
          groups.some(g => g.kind === "stream" && (g.id === a.group || g.id === b.group))) warn.push(e.p + ".backtrack");
      // 早期稿把子维度指回总构念。只认小字明确写出归属、没有检验标注的线。
      if (plain && kind === "direct" && !str(v.label) && !str(v.sign) && !str(v.v) &&
          [b.t + "组成维度", b.t + "的子维度"].includes(a.sub)) {
        kind = "part";
        [from, to] = [to, from];
      }
      if (kind === "part") {
        if (members.has(from) || members.has(to) || parents.has(to)) { warn.push(e.p + ".kind"); return; }
        parents.add(from);
        members.add(to);
      }
      const sign = /[+−-]\s*(?:\d|\.)/.test(str(v.v)) ? "" : str(v.sign);
      const edge = { ...e, from, to, kind, label: str(v.label), sign, v: str(v.v),
        strength: one(["", "weak", "strong"], v.strength) };
      // 有的旧图把某一组的系数标在入模或输出步骤上。保留原标注，不把它当成流程线的数。
      if (plain && b && (edge.v || /(?:(?:β|系数)\s*=?|\bb\s*=)\s*[+−-]?[\d.]|^[+−-]?\d*\.\d+$/i.test(edge.label))) {
        const steps = kind === "stage" || kind === "part" || [a, b].some(n => n.shape === "process" || /回归|拟合|建模|结论|\b(regression|conclusions?)\b/i.test(n.t));
        const flow = ["研究流程", "系统架构"].includes(raw.type);
        const variables = /^[XMW]/.test(a.variable) && /^[MY]/.test(b.variable);
        if (steps || flow && !variables) {
          const mark = [edge.label, edge.sign, edge.v].filter(Boolean).join(" ");
          edge.detail = a.t + "与" + b.t + "之间的系数归属不明，请核实原标注“" + mark + "”。";
          edge.label = edge.sign = edge.v = "";
        }
      }
      edges.push(edge);
    });
    const kept = edges.filter(e => {
      if (e.kind !== "moderate" || edges.some(q => q.kind !== "moderate" && q.kind !== "part" && q.id === e.to)) return true;
      // 控制项连到检查步骤时，保留归属关系，不能臆造一条被调节的路径。
      if (ids.has(e.to) && e.to !== e.from && ids.get(e.from).role === "control") {
        e.kind = "check"; return true;
      }
      warn.push(e.p + ".to"); return false;
    });
    for (const q of nodes.concat(kept)) {
      const src = q.kind ? raw.edges[q.i] : raw.nodes[q.i];
      const page = (Array.isArray(src.page) ? src.page : [src.page]).map(v => str(v).replace(/^(?:pp?\.?|第)\s*/i, "").replace(/页$/, "")).join(", ");
      const quote = str(src.quote);
      if (!page || !quote) warn.push(q.p + ".source");
      const words = (q.kind ? [q.label, q.sign, q.v] : [q.variable, q.t, q.sub, ...q.bullets]).filter(Boolean).join(" ");
      const context = !q.kind && nodes.some(n => n !== q && n.t === q.t) ? groups.find(g => g.id === q.group)?.t : "";
      const symbol = q.kind === "part" ? "包含" : q.kind === "association" || q.kind === "check" ? "—" : q.kind === "both" ? "↔" : "→";
      const target = q.kind === "moderate" && kept.find(e => e.id === q.to);
      const to = target ? [ids.get(target.from).t, "→", ids.get(target.to).t].join(" ") : ids.get(q.to)?.t;
      const text = q.kind ? [ids.get(q.from).t, symbol, to, words, q.kind === "ns" ? "n.s." : ""].filter(Boolean).join(" ") : [context, q.variable, q.t].filter(Boolean).join(" ");
      const soft = words.match(/(?<![\w.])[−-]?(?:\d*\.\d+|\d{2,})/g) || [];
      items.push({ path: q.p, page, quote, text, nums: q.v && /\d/.test(q.v) ? [q.v] : [], soft, words });
      Object.assign(q, { page, quote });
    }
    return { nodes, edges: kept, groups, items };
  }

  // 缩写只用于图面。原词、摘句、下标留在 items，悬停能逐项读到合并前的文本。
  const clean = s => s.replace(/…+|\.{3,}/g, "").trim();
  const phase = s => clean(s).replace(/^第[一二三四五六七八九十\d]+阶段[：:\s]*/, "") || clean(s);
  function range(labels) {
    const a = [...new Set(labels.flatMap(s => s.match(/\bH\d+[a-z]?(?:\s*[–-]\s*H\d+[a-z]?)?\b/gi) || []))]
      .sort((x, y) => parseInt(x.slice(1)) - parseInt(y.slice(1)) || x.localeCompare(y));
    if (a.some(s => /[–-]/.test(s))) return a.join("、");
    if (a.length < 2) return a.join("");
    const first = a[0], consecutive = a.every((s, i) => s === "H" + (+first.slice(1) + i)) ||
      a.every((s, i) => s === first.slice(0, -1) + String.fromCharCode(first.charCodeAt(first.length - 1) + i));
    return consecutive ? first + "–" + a.at(-1) : a.join("、");
  }

  // 只收没有独立来路的子维度。每条支路都须有同一总构念通向同一终点的主假设。
  // 保留 read 已建立的逐项证据，主假设的符号、系数不受子检验影响。
  function foldDimensions({ nodes, edges }) {
    const code = new Map();
    for (const e of edges) {
      const ids = e.label.match(/\bH\d+[a-z]?\b/gi);
      if (ids?.length === 1 && ["direct", "ns", "association"].includes(e.kind)) code.set(e, ids[0]);
    }
    const removed = new Set();
    for (const n of nodes) {
      if (n.role === "control" || n.shape === "decision" || n.dimensions || edges.some(e => e.to === n.id)) continue;
      const links = edges.filter(e => e.from === n.id);
      let parent;
      const bases = [];
      if (links.length) {
        for (const e of links) {
          const h = code.get(e);
          if (!h || !/[a-z]$/i.test(h) || edges.some(q => q.kind === "moderate" && q.to === e.id)) break;
          const main = edges.filter(q => q.to === e.to && q.from !== n.id && code.get(q) === h.slice(0, -1));
          if (main.length !== 1 || parent && main[0].from !== parent.id) break;
          parent = nodes.find(b => b.id === main[0].from);
          bases.push(main[0]);
        }
        if (bases.length !== links.length) continue;
      } else {
        // 无编号且未连线时，只有直接点名所属量表才可收纳。
        const names = [n.t, n.sub, ...n.bullets];
        const main = nodes.filter(q => q !== n && names.some(t => t.includes(q.t + "的子维度") || t.includes(q.t + "子维度")));
        if (main.length === 1) parent = main[0];
      }
      if (!parent || parent.role === "control" || parent.shape === "decision" || removed.has(parent)) continue;
      const marks = links.map(e => {
        const sign = e.kind === "ns" ? "n.s." : e.sign === "-" ? "−" : e.sign || e.v;
        return [code.get(e), sign].filter(Boolean).join(" ");
      });
      (parent.dimensions ||= []).push({ ...n, links, detail: [n.t, ...marks].join("　") });
      (parent.paths ||= [parent.p]).push(n.p);
      links.forEach((e, i) => (bases[i].parts ||= []).push(e));
      removed.add(n);
      for (const e of links) removed.add(e);
    }
    if (removed.size) for (const a of [nodes, edges]) a.splice(0, a.length, ...a.filter(q => !removed.has(q)));
  }

  function combine(ctx) {
    const { nodes, edges, items, wide, detailSize, flow } = ctx;
    // 「阶段」和「直接路径」画出来几乎一样，一张图里只用一种。
    for (const e of edges) if (e.kind === "direct" || e.kind === "stage") e.kind = flow;
    const names = new Map(nodes.map(n => [n.id, n.t]));
    const lines = new Map(), aliases = new Map();
    for (const e of edges) {
      const family = ["direct", "stage", "ns"].includes(e.kind) ? "path" : e.kind;
      const key = JSON.stringify([e.from, e.to, family]);
      if (!lines.has(key)) lines.set(key, []);
      lines.get(key).push(e);
    }
    ctx.edges = [];
    for (const run of lines.values()) {
      const e = run[0];
      ctx.edges.push(e);
      const all = run.flatMap(q => [q, ...list(q.parts)]);
      e.paths = all.map(q => q.p);
      e.tip = all.map(q => items.find(it => it.path === q.p).text).join("\n");
      for (const q of all) aliases.set(q.id, e.id);
      if (run.length > 1) {
        // 合流表示同一路模型输入，不能把其中一项的系数或显著性套到整束。
        const relation = run.find(q => !q.v && q.label && wide(q.label, detailSize) < 80);
        const shortName = relation?.label;
        e.labelPath = run.find(q => q.label)?.p;
        e.label = range(run.map(q => q.label)) || (run.every(q => q.label === e.label) ? e.label : "");
        if (run.some(q => q.kind !== e.kind)) e.kind = flow;
        const sameSign = q => !q.sign && !q.v || (q.sign || (/^[−-]/.test(q.v) ? "-" : "+")).replace("−", "-") === e.sign.replace("−", "-");
        if (e.kind === "association" && run.every(sameSign)) {
          if (shortName) { e.label = shortName; e.labelPath = relation.p; }
          if (e.label) e.sign = "";
        } else e.sign = "";
        e.v = e.strength = "";
      } else {
        const ends = [names.get(e.from), names.get(e.to)].filter(Boolean);
        let label = phase(e.label);
        if (e.kind === "check") label = "";
        if (wide(label, detailSize) > 85 || label.length > 5 && /[\u3400-\u9fff]/.test(label)) {
          const h = range([label]);
          label = label.split(/[：:]/).at(-1);
          for (const name of ends) label = label.replace(name, "");
          label = h || label.replace(/^(?:得到|作为|进入|输入|汇入|用作)|(?:得到|作为|进入|输入|汇入|用作)$/g, "").trim();
          if (wide(label, detailSize) > 85 || label.length < 2 || /^(?:与|及|和|的)|[与及和的]$/.test(label) || ends.some(s => s.includes(label))) label = "";
        }
        if (ends.includes(label) || (e.label !== label || e.kind === "ns") && ends.some(s => s.includes(label)) ||
            nodes.some(n => n.id === e.to && n.bullets.includes(label))) label = "";
        e.label = label;
      }
    }
    for (const e of ctx.edges) if (e.kind === "moderate") e.to = aliases.get(e.to);
  }

  // 取完整短语。长的术语解释优先保留术语，不能单独读的数字或否定句不拆。
  function brief(s, fits) {
    const t = phase(s);
    const parts = t.split(/[：:]/);
    if (parts.length === 2 && !/[β=%]|[−-]\d|不|未|无/.test(t)) {
      const [key, value] = parts.map(v => v.trim());
      if (/^[a-z][a-z ]+$/i.test(key) && !/\s[A-Z]$/.test(key) && fits(key)) return key;
      if (!fits(t) && fits(value) && !/^\d/.test(value)) return value;
    }
    if (fits(t)) return t;
    const sample = t.match(/[(（]([nN]\s*=\s*\d+)[)）]/);
    if (sample && fits(sample[1])) return sample[1];
    const short = t.replace(/\s*[(（][^()（）]*[)）]\s*$/, "");
    if (!/[(（]/.test(short) && fits(short) && !/不|未|无|not\b/i.test(t.slice(short.length))) return short;
    if (!/不|未|无|没有|not\b|β/i.test(t)) {
      const first = t.split(/[。；;]/)[0].trim();
      if (fits(first) && !/[：:]$/.test(first)) return first;
    }
    return "";
  }

  // 无副行的裸流程只摘括号里的实例、方法缩写或明确的计量短语，不推导研究结论。
  function examples(n, lang) {
    const out = [];
    if (n.role === "output") {
      const method = n.quote.match(/(?:rendered|exported|saved) (?:in|as|using) ([A-Z][\w.-]*)/);
      if (method) out.push(method[1]);
    }
    for (const m of n.quote.matchAll(/[(（]([^（）()]{3,80})[）)]/g)) {
      if (/^(?:fig|table|图|表|p\s*[=<])/i.test(m[1])) continue;
      const parts = m[1].replace(/^e\.g\.,?\s*/i, "").split(/[,，、]/).map(s => s.trim());
      if (parts.length >= 2 && parts.every(s => /^[\p{L} -]{2,35}$/u.test(s))) out.push(...parts);
    }
    if (!out.length) out.push(...(n.quote.match(/\b[A-Z]{2,7}\b|\b\d+\s+(?:[\w-]+\s+)?(?:steps|iterations|trials|passes|participants)\b/g) || []));
    if (!out.length) out.push(...(n.quote.match(/(?:Fig(?:ure)?\.?|Table|图|表)\s*\d+[A-Za-z]?/g) || []));
    if (!out.length && /^\d+$/.test(n.page)) out.push(lang === "zh" ? "见第 " + n.page + " 页" : "p. " + n.page);
    return [...new Set(out)].filter(s => s && !n.t.includes(s)).slice(0, 2);
  }

  const band = n => n.role === "control";
  const branch = e => ["stage", "direct", "ns"].includes(e.kind);

  function labelRows(e) {
    if (!e.label || e.sign || e.v || e.kind === "ns") return;
    if (/^H\d+[a-z]?(?:、H\d+[a-z]?)+$/i.test(e.label)) {
      const ids = e.label.split("、"), half = Math.ceil(ids.length / 2);
      return [ids.slice(0, half).join("、"), ids.slice(half).join("、")];
    }
    return (e.label.match(/^([\u3400-\u9fff]{2}[与和的]?)([\u3400-\u9fff]{2})$/) ||
      e.label.match(/^(\d+°)([\u3400-\u9fff]{2,4})$/))?.slice(1);
  }

  // 先为每条支路单独量字，竖干和共用箭头不承担符号、系数或显著性。
  function branchWidth(e, { wide, detailSize }, split = false) {
    const rows = split && labelRows(e);
    if (rows) return Math.max(...rows.map(t => wide(t, detailSize, 500))) + 8;
    const parts = [e.label, e.sign === "-" ? "−" : e.sign, e.v, e.kind === "ns" ? "n.s." : ""].filter(Boolean);
    if (!parts.length) return 0;
    const widths = parts.map(t => wide(t, detailSize, 500));
    return sum(widths) + 5 * (widths.length - 1) + (e.sign ? 16 : 8);
  }

  // 有区名但没写归属时，只在行列可对应时恢复。连续两阶段常按行给，平行来源常按列给。
  function bind(main, groups) {
    if (!groups.length || main.some(n => n.group)) return;
    for (const key of ["row", "col"]) {
      const values = [...new Set(main.map(n => n[key]))].sort((a, b) => a - b);
      if (values.length !== groups.length) continue;
      for (const n of main) n.group = groups[values.indexOf(n[key])].id;
      return;
    }
    const cols = [...new Set(main.map(n => n.col))].sort((a, b) => a - b);
    if (groups.length === cols.length + 1 && main.some(n => n.col === cols.at(-1) && n.originalRole === "output")) {
      for (const n of main) n.group = groups[cols.indexOf(n.col) + (n.col === cols.at(-1) && n.originalRole === "output" ? 1 : 0)].id;
    }
  }

  // 两路并行比较各有多个终点时，主链放中间，各自的结果沿外侧排成一列。
  function outcomeColumns(main, edges) {
    const links = edges.filter(branch);
    const sides = main.map(n => ({ n, ends: main.filter(b => b.role === "output" &&
      links.some(e => e.from === n.id && e.to === b.id) && links.filter(e => e.to === b.id).length === 1) }))
      .filter(s => s.ends.length >= 3).sort((a,b) => a.ends.length - b.ends.length);
    if (sides.length !== 2) return;
    const path = main.filter(n => !sides.some(s => s.n === n || s.ends.includes(n)));
    if (!path.length || path.length > 4) return;
    const chain = [], pending = new Map(path.map(n => [n.id,n]));
    while (pending.size) {
      const next = [...pending.values()].filter(n => !links.some(e => e.to === n.id && pending.has(e.from)));
      if (next.length !== 1) return;
      chain.push(next[0]); pending.delete(next[0].id);
    }
    if (!sides.every(s => links.some(e => e.from === chain.at(-1).id && e.to === s.n.id))) return;
    const height = Math.max(3, sides[1].ends.length);
    const place = (n, col, row, colSpan = 1) => Object.assign(n, { col, row, colSpan, rowSpan: 1 });
    chain.forEach((n, i) => place(n, 2+i%2, 1+Math.floor(i/2), i%2 === 0 && i === chain.length-1 ? 2 : 1));
    sides.forEach(({ n, ends }, i) => {
      place(n, i+2, Math.max(1+Math.ceil(chain.length/2), Math.ceil(height/2)));
      ends.forEach((b,j) => place(b, i ? 4 : 1, height-ends.length+1+j));
    });
    return true;
  }

  // 关系决定先后，提交的行列只打破同层平局。相关线只借用书写顺序，不改变端点或箭头。
  function layers(main, edges, layout) {
    const fold = layout === "folded";
    const nodes = new Map(main.map(n => [n.id, n]));
    const links = edges.filter(e => nodes.has(e.from) && nodes.has(e.to) &&
      !["feedback", "moderate", "check"].includes(e.kind));
    const pending = new Set(main.filter(n => !n.detached)), levels = [];
    while (pending.size) {
      const level = [...pending].filter(n => !links.some(e => e.to === n.id && pending.has(nodes.get(e.from))));
      if (!level.length) level.push(pending.values().next().value); // 环仍走原边，只在排序时解开
      level.sort((a, b) => a.row - b.row || a.col - b.col);
      for (const n of level) pending.delete(n);
      levels.push(level);
    }
    const pos = new Map();
    const update = row => row.forEach((n, i) => pos.set(n.id, (i + 0.5) / row.length));
    levels.forEach(update);
    for (let sweep = 0; sweep < 6; sweep++) {
      const [here, there] = sweep % 2 ? ["from", "to"] : ["to", "from"];
      for (const row of sweep % 2 ? levels.slice().reverse() : levels) {
        const barycenter = new Map(row.map(n => {
          const adj = links.filter(e => e[here] === n.id).map(e => pos.get(e[there]));
          return [n, adj.length ? sum(adj) / adj.length : pos.get(n.id)];
        }));
        row.sort((a,b) => barycenter.get(a) - barycenter.get(b));
        update(row);
      }
    }
    if (fold && main.length > 2) {
      const order = levels.flat(), cols = Math.min(5, Math.ceil(order.length / 2));
      order.forEach((n, i) => Object.assign(n, { col: Math.floor(i / cols) % 2 ? cols - i % cols : 1 + i % cols,
        row: 1 + Math.floor(i / cols), rowSpan: 1, colSpan: 1 }));
      return;
    }
    // 长链的左读候选保留从左到右的拓扑顺序，相邻层在同一列从上往下接续。
    if (levels.length > 5) {
      const columns = Array.from({ length: Math.min(5, Math.ceil(levels.length/2)) }, () => []);
      levels.forEach((row, i) => columns[Math.floor(i * columns.length / levels.length)].push(...row));
      levels.splice(0, levels.length, ...columns);
    }
    const height = Math.max(1, ...levels.map(a => a.length));
    levels.forEach((row, j) => row.forEach((n, i) => {
      const first = Math.floor(i * height / row.length);
      Object.assign(n, { col: j + 1, row: first + 1, rowSpan: Math.floor((i + 1) * height / row.length) - first, colSpan: 1 });
    }));
    // 一路只连一格、另一路分三支时，分别对准自己的下游范围。
    for (let j = levels.length - 2; j >= 0; j--) {
      const ranges = levels[j].map(n => {
        const to = links.filter(e => e.from === n.id).map(e => nodes.get(e.to)).filter(m => m.col === j + 2);
        return [Math.min(...to.map(b => b.row)), Math.max(...to.map(b => b.row + b.rowSpan))];
      });
      if (ranges.every(([a,b], i) => a < b && (!i || a >= ranges[i - 1][1])))
        levels[j].forEach((n, i) => Object.assign(n, { row: ranges[i][0], rowSpan: ranges[i][1] - ranges[i][0] }));
    }
    // 长流程末尾是两个单步时，把建模和交付物在同一列纵排，留宽给上游指标。
    if (layout === "stack" && levels.length >= 4 && levels.slice(-2).every(a => a.length === 1)) {
      const a = levels.at(-2)[0], b = levels.at(-1)[0];
      a.row = 1; a.rowSpan = Math.max(1, Math.floor(height / 2));
      b.col = a.col; b.row = a.rowSpan + 1; b.rowSpan = Math.max(1, height - a.rowSpan);
    }
  }

  // 已有分区优先。只把与邻居相连、归属唯一的空格补进来。
  function zonesFor(ctx, main) {
    const { groups, nodes, edges } = ctx;
    const ids = new Set(groups.map(g => g.id));
    if (!ids.size) return;
    const assigned = main.filter(b => ids.has(b.group));
    const between = (n, a, b) => a.group === b.group && (
      a.row === n.row && b.row === n.row && (a.col - n.col) * (b.col - n.col) < 0 ||
      a.col === n.col && b.col === n.col && (a.row - n.row) * (b.row - n.row) < 0);
    for (const n of main.filter(n => !n.group)) {
      const near = assigned.filter(b => (b.row === n.row || b.col === n.col) &&
        edges.some(e => e.from === b.id && e.to === n.id || e.from === n.id && e.to === b.id));
      const matches = new Set(near.filter(b => main.length === 2 || assigned.some(c => between(n,b,c))).map(b => b.group));
      if (matches.size === 1) n.group = [...matches][0];
    }
    const partial = !groups.some(g => g.parent) && assigned.length && main.filter(n => !ids.has(n.group)).length > main.length * 0.3;
    ctx.groups = groups.filter(g => {
      const members = nodes.filter(n => n.group === g.id);
      if (groups.some(b => b.parent === g.id)) return true;
      if (members.length === 1 && (members[0].t === g.t || band(members[0]) && members[0].t.endsWith(g.t))) return false;
      return !partial || g.kind === "context" && members.length && members.every(n => n.row === 1) &&
        main.every(n => members.some(m => m.col <= n.col && m.col + m.colSpan >= n.col + n.colSpan));
    });
    for (const n of nodes) if (ids.has(n.group) && !ctx.groups.some(g => g.id === n.group)) n.hiddenGroup = n.group;
  }

  function distinguish(nodes, items, lang) {
    for (const name of new Set(nodes.map(n => n.t))) {
      const peers = nodes.filter(n => n.t === name);
      if (peers.length < 2) continue;
      const tags = peers.map(n => {
        const terms = [n.sub, ...n.bullets].filter(t => t && !peers.some(b => b !== n && [b.sub, ...b.bullets].includes(t)));
        const what = terms.map(t => t.match(/^(?:.*?)(高度?|线长|距离|角度|时长|频率|浓度|温度|速度)\s*[\d：:]/)?.[1]);
        if (what.includes("高")) return "高度";
        const siblings = nodes.filter(q => n.group && q.group === n.group && q !== n && q.shape === "concept");
        return what.find(Boolean) || (siblings.length === 1 && siblings[0].t !== name && siblings[0].t) || terms.find(t => t.length <= 8) ||
          (lang === "zh" && ({ isovist: "全周", sector120: "分方向", section: "剖面", scale5: "五点", scale7: "七点" })[n.micro]);
      });
      if (!tags.every(Boolean) || new Set(tags).size !== peers.length) continue;
      for (const [i, n] of peers.entries()) {
        n.t += " · " + tags[i];
        const it = items.find(x => x.path === n.p);
        it.text = [n.variable, n.t].filter(Boolean).join(" ");
      }
    }
  }

  // 在小网格上交换位置。按实际边长、穿过中间格、跨区回退、分区内混入外人计分。
  // 包含空格一起优化，既能放开汇入点，也能消掉孤零零的空行。
  function arrange(main, edges, cols) {
    const count = main.length, rows = Math.ceil(count / cols), slots = rows * cols;
    const chain = [main.find(n => !edges.some(e => e.to === n.id))];
    while (chain.at(-1) && chain.length < count) {
      const next = edges.find(e => e.from === chain.at(-1).id);
      chain.push(main.find(n => n.id === next?.to));
    }
    if (edges.length === count - 1 && chain.at(-1) && new Set(chain).size === count) {
      chain.forEach((n, i) => Object.assign(n, { col: Math.floor(i / cols) % 2 ? cols - i % cols : 1 + i % cols,
        row: 1 + Math.floor(i / cols), rowSpan: 1, colSpan: 1 }));
      return;
    }
    const xs = Array.from({ length: slots }, (_, i) => i % cols);
    const ys = xs.map((_, i) => Math.floor(i / cols));
    const index = new Map(main.map((n, i) => [n.id, i]));
    const arcs = edges.map(e => [index.get(e.from), index.get(e.to)]).filter(a => a.every(Number.isInteger));
    const byGroup = new Map();
    for (const [i, n] of main.entries()) if (n.group) {
      if (!byGroup.has(n.group)) byGroup.set(n.group, []);
      byGroup.get(n.group).push(i);
    }
    const sets = [...byGroup.values()].filter(g => g.length > 1);
    const origin = main.findIndex(n => edges.some(e => e.from === n.id) && !edges.some(e => e.to === n.id));
    function score(pos) {
      let cost = 0;
      if (origin >= 0) cost += 42 * xs[pos[origin]] + 26 * ys[pos[origin]];
      for (const [a, b] of arcs) {
        const u = pos[a], v = pos[b], dx = xs[v] - xs[u], dy = ys[v] - ys[u];
        cost += (Math.abs(dx) + Math.abs(dy)) * 6 + (dx && dy ? 11 : 0);
        cost += dx < 0 ? 18 : dx === 0 ? (dy < 0 ? 5 : 3) : 0;
        if (Math.max(Math.abs(dx), Math.abs(dy)) > 1) cost += dx && dy ? 16 : 34;
        if (dx < 0 && main[a].group !== main[b].group) cost += 15;
      }
      for (const g of sets) {
        let l = cols, r = 0, t = rows, b = 0;
        for (const i of g) {
          const x = xs[pos[i]], y = ys[pos[i]];
          l = Math.min(x, l); r = Math.max(x, r); t = Math.min(y, t); b = Math.max(y, b);
        }
        cost += 26 * ((r - l + 1) * (b - t + 1) - g.length);
        for (let i = 0; i < count; i++) {
          const x = xs[pos[i]], y = ys[pos[i]];
          if (l <= x && x <= r && t <= y && y <= b && main[i].group !== main[g[0]].group) cost += 90;
        }
      }
      return cost;
    }
    let best = Infinity, chosen;
    // 固定序列，重画和导出得到同一结果。最多 16 格，搜索量与文本长度无关。
    let seed = 17;
    const random = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
    for (let start = 0; start < (sets.length ? 6 : 2); start++) {
      const pos = xs.map((x, i) => start === 0 ? i : start === 1 ?
        (ys[i] % 2 ? (ys[i] + 1) * cols - x - 1 : i) : i % rows * cols + Math.floor(i / rows));
      let value = score(pos);
      for (let k = 0; k < 1600; k++) {
        if (value < best) { chosen = pos.slice(); best = value; }
        const i = Math.floor(random() * count), j = Math.floor(random() * slots);
        if (i === j) continue;
        [pos[i], pos[j]] = [pos[j], pos[i]];
        const next = score(pos);
        if (next <= value || random() < Math.exp((value - next) / (27 * (1 - k / 1600)))) value = next;
        else [pos[i], pos[j]] = [pos[j], pos[i]];
      }
    }
    main.forEach((n, i) => Object.assign(n, { col: xs[chosen[i]] + 1, row: ys[chosen[i]] + 1, rowSpan: 1, colSpan: 1 }));
    // 未占的边格留给相邻分区。左侧给同行资料，右侧给多路汇入的终点。
    for (const n of main) {
      if (n.col === 2 && !main.some(b => b.col === 1 && (b.row === n.row ||
          b.group !== n.group && main.some(q => q.group === n.group && q.row === b.row)))) {
        n.col = 1; n.colSpan = 2;
      }
      if (n.col === cols && edges.filter(e => e.to === n.id).length >= 2)
        while (n.row + n.rowSpan <= rows && !main.some(b => b.col === cols && b.row === n.row + n.rowSpan)) n.rowSpan++;
    }
  }

  function prepare(ctx) {
    const { nodes, groups, narrow, wide } = ctx;
    foldDimensions(ctx);
    distinguish(nodes, ctx.items, ctx.lang);
    combine(ctx);
    const edges = ctx.edges;
    const flow = edges.filter(e => !["feedback", "association", "both", "moderate", "check"].includes(e.kind));
    for (const n of nodes) {
      const incoming = flow.some(e => e.to === n.id), outgoing = flow.some(e => e.from === n.id);
      n.tip = [n.t, n.sub, ...n.bullets].filter(Boolean).join("\n");
      // 扇形小图固定为 120°。卡片明确写了别的视角时，只保留原文角度。
      if (n.micro === "sector120" && /(?:视域|视角|视野|前方|后方|field of view|시야각)\s*[:：]?\s*\d+\s*°/i.test(n.tip) &&
          !/\b120\s*°/.test(n.tip)) n.micro = "";
      n.originalRole = n.role;
      if (incoming && outgoing || !band(n) && (incoming || outgoing)) {
        const paired = edges.some(e => (e.kind === "association" || e.kind === "both") && (e.from === n.id || e.to === n.id));
        n.role = paired && !(n.role === "output" && incoming && !outgoing) ? "core" : !incoming ? "input" : !outgoing ? "output" : "core";
      }
    }
    const main = nodes.filter(n => !band(n));
    for (const n of main) if (n.role === "output" && !edges.some(e => e.from === n.id || e.to === n.id)) n.detached = true;
    const orphan = groups.length && !main.some(n => n.group);
    // 多个终点穿插在方法之间时，不能仅凭行数吻合恢复一个混杂的分区。
    if (main.filter(n => n.role === "output").length < 4) bind(main, groups);
    const deep = main.some(n => n.row > 3) || new Set(main.map(n => n.col)).size === 1;
    const misplaced = main.some((n, i) => main.slice(0, i).some(q => n.col === q.col && n.row === q.row)) ||
      flow.some(e => {
        const a = main.find(n => n.id === e.from), b = main.find(n => n.id === e.to);
        return a && b && a.col > b.col + b.colSpan && a.row < b.row;
      });
    const overflow = main.some(n => n.bullets.length > 5 || wide(n.sub, 15) > 360 ||
      n.bullets.some(t => wide(t, 15) > 245));
    const bare = main.length >= 5 && main.every(n => !n.bullets.length && !n.sub);
    const linked = flow.length >= main.length / 2;
    const auto = !narrow && linked && main.length >= 5 && main.length <= 16 &&
      !groups.some(g => g.parent) && !edges.some(e => ["feedback", "moderate"].includes(e.kind)) &&
      (orphan || deep || overflow || bare || misplaced || edges.some(e => e.paths.length > 1));
    ctx.compact = !!(auto || overflow || ctx.tight || nodes.some(n => n.bullets.length > 5));
    if (ctx.layout === "flanks") {
      outcomeColumns(main, edges);
      ctx.auto = ctx.compact = true;
    } else if (ctx.layout === "compact" && auto) {
      const shortGroups = groups.length === 3 && main.length <= 9 && groups.every(g => main.filter(n => n.group === g.id).length <= 3);
      const cols = main.length < 7 || shortGroups ? 3 : 4;
      arrange(main, edges, cols);
      ctx.auto = true;
    } else if (["layered", "folded", "stack"].includes(ctx.layout)) {
      layers(main, edges, ctx.layout);
      ctx.auto = true;
    } else if (ctx.layout === "centered") {
      const levels = [...new Set(main.map(n => n.col))].sort((a,b) => a - b);
      const columns = levels.map(c => main.filter(n => n.col === c).sort((a,b) => a.row - b.row));
      const max = Math.max(...columns.map(a => a.length));
      columns.forEach((a,j) => a.forEach((n,i) => Object.assign(n, { col: j+1, row: i+1, colSpan: 1, rowSpan: a.length === 1 ? max : 1 })));
      ctx.auto = true;
    }
    ctx.tryCompact = auto;
    if (!narrow && ctx.layout === "model" && main.length > 10)
      ctx.tryFlanks = outcomeColumns(main.map(n => ({ ...n })), edges);
    if (ctx.layout === "stack" && !ctx.tight && nodes.length <= 10 && main.every(n => n.col < 5)) ctx.compact = false;
    zonesFor(ctx, main);
    for (const n of nodes) {
      if (bare) n.examples = examples(n, ctx.lang);
      if (ctx.compact) {
        n.t = phase(n.t) || n.t;
        if (ctx.tight && !n.micro.startsWith("scale") || n.micro === "scatter" && !/示意|illustrat|예시/i.test(n.tip)) n.micro = "";
      }
      if (ctx.compact && n.bullets.length > 2 && n.bullets.every(t => /^H\d/i.test(t))) {
        n.hypotheses = range(n.bullets);
      }
      n.bullets = n.bullets.slice(0, ctx.compact ? 3 : 5);
    }
    for (const g of groups) {
      g.tip = g.t;
      if (ctx.compact) g.t = phase(g.t);
    }
  }

  // 先排占格，重叠时整块向下挪。跨栏改成单栏时，同一排按从左到右折行。
  function cells(nodes, max, warn) {
    const placed = [];
    const main = nodes.filter(n => !band(n)).sort((a, b) => a.row - b.row || a.col - b.col);
    const active = main.every(n => n.detached) ? main : main.filter(n => !n.detached);
    for (const [axis, span] of [["row", "rowSpan"], ["col", "colSpan"]]) {
      const used = [...new Set(active.flatMap(n => Array.from({ length: n[span] }, (_, i) => n[axis] + i)))].sort((a, b) => a - b);
      for (const n of active) n[axis] = used.indexOf(n[axis]) + 1;
    }
    for (const n of active) {
      n.colSpan = Math.min(n.colSpan, max);
      n.col = Math.min((n.col - 1) % max + 1, max - n.colSpan + 1);
      const b = { x: n.col, y: n.row, w: n.colSpan, h: n.rowSpan };
      while (placed.some(a => overlap(a, b))) b.y++;
      if (n.row !== b.y) warn.push(n.p + ".row");
      n.row = b.y;
      placed.push(b);
    }
    const count = Math.max(1, ...placed.map(b => right(b) - 1));
    // 没有证据连线的结论仍在读图终点。优先利用最末列已经留出的跨行空间。
    if (active.length < main.length) {
      let tail = active.filter(n => n.col+n.colSpan-1 === count).sort((a,b) => b.row-a.row)[0];
      for (const n of main.filter(n => n.detached)) {
        if (tail.rowSpan > 1) tail.rowSpan--;
        Object.assign(n, { col: count, row: tail.row+tail.rowSpan, colSpan: 1, rowSpan: 1 });
        tail = n;
      }
    }
    let rows = Math.max(0, ...main.map(n => n.row+n.rowSpan-1));
    const controls = nodes.filter(band);
    if (controls.length) rows++;
    for (const n of controls) Object.assign(n, { col: 1, row: rows, rowSpan: 1, colSpan: count });
    return { count, rows };
  }

  // 从成员求边界，先处理内层。宁可退回独立节点，也不把别的组误收进来。
  function regions(nodes, groups, warn) {
    const out = [];
    for (const n of nodes) {
      let id = n.hiddenGroup || band(n) && nodes.some(q => !band(q) && q.group === n.group) ? "" : n.group;
      n.parents = [];
      while (id) {
        const g = groups.find(g => g.id === id);
        if (!g || n.parents.includes(g) || n.parents.length >= 3) { warn.push(n.p + ".group"); break; }
        n.parents.push(g);
        id = g.parent;
      }
    }
    for (const g of groups) {
      const members = nodes.filter(n => n.parents.includes(g));
      if (!members.length) continue;
      g.row = Math.min(...members.map(n => n.row));
      g.depth = Math.max(...members.map(n => n.parents.indexOf(g)));
      g.members = members;
      out.push(g);
    }
    return out.sort((a, b) => b.depth - a.depth);
  }

  // 测列宽和换行用同一个最小单元，保留原文中的空格、千分位和单位。
  const unit = String.raw`(?:°[CF]?|℃|[%‰]|(?:m\/s|km\/h|[μµkcm]?m[²³]?|ms|s|min|h|k?Hz|dBA?|lx|kg|K)(?![a-zA-Z])|毫米|厘米|米|秒|分钟|小时)`;
  const scalar = String.raw`[+−-]?(?:\d+(?:,\d{3})*(?:\.\d+)?|\.\d+)(?:[eE][+−-]?\d+)?(?:[ \t]*${unit})?`;
  const quantity = new RegExp(String.raw`((?:(?:[α-ωΑ-Ω]|\b[A-Za-z])²?[ \t]*[=≈<>≤≥][ \t]*)?${scalar}(?:[ \t]*[~～–—至-][ \t]*${scalar})?)`, "gu");

  function grid(ctx, top) {
    const { nodes, edges, groups, w, margin, warn, wide, wrap, narrow, titleSize, detailSize, content } = ctx;
    // 双栏稿改排单栏时，将短而宽的矩阵转成纵读，保留跨格与归属。
    const main = nodes.filter(n => !band(n));
    const turn = narrow && main.some(n => n.col + n.colSpan > 3) && main.every(n => n.row + n.rowSpan <= 4);
    ctx.turn = turn;
    if (turn) for (const n of main) {
      [n.row, n.col] = [n.col, n.row];
      [n.rowSpan, n.colSpan] = [n.colSpan, n.rowSpan];
    }
    const { count, rows } = cells(nodes, narrow ? (turn ? 3 : 2) : ctx.auto ? 5 : 4, warn);
    const controls = nodes.filter(band);
    let sets = regions(nodes, groups, warn);
    if (ctx.auto && !sets.some(g => g.parent)) {
      const broken = sets.filter(g => {
        const ns = g.members;
        const x = Math.min(...ns.map(n => n.col)), y = g.row;
        const r = Math.max(...ns.map(n => n.col + n.colSpan)), b = Math.max(...ns.map(n => n.row + n.rowSpan));
        return nodes.some(n => !ns.includes(n) && n.col < r && n.col+n.colSpan > x && n.row < b && n.row+n.rowSpan > y);
      });
      if (sum(broken.map(g => g.members.length)) > main.length * 0.3) {
        ctx.omitted = sets.length;
        sets = [];
      }
    }
    const head = narrow || ctx.tight ? 34 : 38, pad = ctx.tight ? 10 : 13, ledge = 9;
    // 纵向流程的反馈线从侧面绕回，给白底标签留出纸边。
    const returnLabel = Math.max(0, ...edges.filter(e => e.kind === "feedback").map(e => {
      const a = nodes.find(n => n.id === e.from), b = nodes.find(n => n.id === e.to);
      if (a.row < b.row + b.rowSpan && b.row < a.row + a.rowSpan) return 0;
      return wide(e.label + e.sign + e.v, detailSize, 500);
    }));
    const inset = margin + (sets.length ? pad + Math.max(...sets.map(g => g.depth)) * ledge : 0) +
      (returnLabel ? Math.min(narrow && count === 3 ? 18 : 46, returnLabel * 0.65 + 8) : 0);
    const available = w - 2 * inset;
    const need = edges.map(e => {
      const a = nodes.find(n => n.id === e.from), b = nodes.find(n => n.id === e.to);
      if (e.kind === "moderate") return 132;
      if (e.kind === "feedback") return 0;
      const extra = e.sign ? 61 : a.rowSpan !== b.rowSpan ? 22 : 42;
      return a.row === b.row ? wide(e.label + e.sign + e.v, detailSize, 500) + extra : 0;
    });
    const branching = edges.some(e => (e.label || e.sign || e.v || e.kind === "ns") &&
      edges.some(q => q !== e && (q.from === e.from || q.to === e.to)));
    const maxGap = ctx.auto && count >= 3 ? (branching && ctx.layout === "stack" ? 108 : 85) : 136;
    let gap = narrow && count === 3 ? 54 : count === 5 ? 63 : Math.min(Math.max(count === 2 ? 112 : count === 3 ? 96 : 64, ...need), maxGap, (available - count * 137) / Math.max(1, count - 1));
    if (ctx.layout === "stack" && branching && count === 4 && !narrow) gap = Math.max(gap, 96);
    if (count === 4 && !narrow && !sets.length && edges.every(e => !e.label && !e.sign && !e.v && e.kind !== "ns")) gap = 50;
    if (ctx.layout === "flanks") gap = Math.max(gap, 76);
    if (!narrow && count <= 3 && branching) {
      for (const e of edges) if (branch(e) && edges.some(q => q !== e && branch(q) && (q.from === e.from || q.to === e.to))) {
        const label = branchWidth(e, ctx);
        if (label + 33 > gap) gap = Math.max(gap, Math.min(162, (label > 120 ? branchWidth(e, ctx, true) : label) + 49));
      }
    }
    const slot = (available - gap * (count - 1)) / count;
    const weights = Array(count).fill(slot * 0.74), minimum = Array(count).fill(0);
    for (const n of nodes) {
      if (n.colSpan > 1) continue;
      const need = Math.max(wide(n.t + n.variable, titleSize, 600), wide(n.sub, detailSize), ...n.bullets.map(s => wide(s, detailSize) + 13));
      weights[n.col - 1] = Math.max(weights[n.col - 1], Math.min(slot * 1.26, need + (n.shape === "decision" ? 70 : 32)));
      if ((n.t.match(/[\u3400-\u9fff]/g) || []).length > 12) {
        const half = Math.ceil(n.t.length / 2) * titleSize * 1.05 + (n.shape === "concept" ? 38 : 22);
        if (half <= slot * 1.4) minimum[n.col - 1] = Math.max(minimum[n.col - 1], half);
      }
      for (const [i, s] of [n.t, n.sub, ...n.bullets].entries()) {
        for (const q of s.slice(0, 600).match(quantity) || []) {
          const width = wide(q, i ? detailSize : titleSize, i ? 400 : 600) + (i >= 2 ? 14 : 0);
          const required = n.shape === "decision" ? (width + 5) / 0.55 : width + (n.shape === "concept" ? 38 : 22);
          if (required + 1 <= available - (110 + 54) * (count - 1)) minimum[n.col - 1] = Math.max(minimum[n.col - 1], required + 1);
        }
      }
    }
    const widths = weights.map(a => slot * (0.6 + 0.4 * a * count / sum(weights)));
    // 先向有余量的列按比例借宽，每列至少留 110。仍不够再缩列间距，最少留 54 给连线。
    const room = widths.map((w, i) => Math.max(0, w - Math.max(110, minimum[i])));
    const spare = sum(room), missing = sum(widths.map((w, i) => Math.max(0, minimum[i] - w)));
    if (missing > 0 && missing <= spare + Math.max(0, gap - 54) * (count - 1)) {
      if (missing > spare) gap -= (missing - spare) / (count - 1);
      const share = spare > missing ? missing / spare : 1;
      widths.forEach((w, i) => { widths[i] = Math.max(w, minimum[i]) - room[i] * share; });
    }
    const space = (arr, start, n) => sum(arr.slice(start - 1, start - 1 + n));
    const heights = Array(rows).fill(narrow ? 49 : 58), above = Array(rows).fill(0), below = Array(rows).fill(0);
    const lineGap = narrow && edges.some(e => e.kind === "moderate") ? 76 :
      ctx.tight ? 33 : ctx.auto ? 41 : edges.some(e => e.kind === "ns") ? 76 : 48;
    for (const g of sets) {
      const end = Math.max(...g.members.map(n => n.row + n.rowSpan - 1));
      // 同一行的平行分区共用一行题头
      const stack = g.members.map(n => n.parents.filter(p => p.row === g.row).length);
      g.arrivals = g.members.filter(n => n.row === g.row && edges.some(e =>
        e.to === n.id && nodes.some(a => a.id === e.from && a.row < g.row)));
      g.clearance = g.arrivals.length || ctx.auto && g.row > 1 && g.members.some(n => edges.some(e =>
        e.from === n.id && nodes.some(b => b.id === e.to && b.row < g.row))) ? 23 : 9;
      above[g.row - 1] = Math.max(above[g.row - 1], head * Math.max(...stack) + g.clearance);
      below[end - 1] = Math.max(below[end - 1], pad + g.depth * ledge);
    }
    // 控制带独立分栏，不沿用主图列宽。两项检查对应同一格时让分隔处落在它下方。
    let center = w / 2;
    for (const n of [...main, ...controls]) {
      n.x = inset + sum(widths.slice(0, n.col - 1)) + (n.col - 1) * gap;
      n.w = space(widths, n.col, n.colSpan) + gap * (n.colSpan - 1);
      if (band(n) && controls.length > 1) {
        const padding = Math.min(22, available / (controls.length * 5));
        if (controls.length === 2 && n === controls[0]) {
          const targets = controls.map(q => edges.find(e => e.from === q.id && e.kind === "check")?.to);
          const shared = targets[0] === targets[1] && main.find(q => q.id === targets[0]);
          if (shared) center = Math.max(w * 0.39, Math.min(w * 0.61, cx(shared)));
        }
        const half = Math.min(center, w - center) - inset;
        n.w = (2 * half + padding) / controls.length - padding;
        n.x = center - half + controls.indexOf(n) * (n.w + padding);
      } else if (n.colSpan > 1 && (n.shape === "decision" || (!n.group && edges.some(e => e.kind === "moderate" && e.from === n.id)))) {
        const limit = Math.min(n.w, n.shape === "decision" ? 220 : Math.max(230, wide(n.sub, detailSize) + 40));
        n.x += (n.w - limit) / 2;
        n.w = limit;
      }
      content(n);
      const need = Math.ceil((n.h - (n.rowSpan - 1) * lineGap) / n.rowSpan);
      for (let j = n.row - 1; j < n.row - 1 + n.rowSpan; j++) heights[j] = Math.max(heights[j], need);
    }
    const y = [];
    let cursor = top;
    for (let j = 0; j < rows; j++) {
      if (j) {
        const nearBand = nodes.some(n => n.row === j + 1 && band(n)) ||
          sets.some(g => g.kind === "context" && g.members.every(n => n.row + n.rowSpan <= j + 1));
        const channel = nodes.some(n => n.row <= j && n.row + n.rowSpan > j + 1);
        cursor += (nearBand && !channel && !narrow ? 29 : lineGap) + ctx.extraGap;
      }
      cursor += above[j];
      y.push(cursor);
      cursor += heights[j] + below[j];
    }
    for (const n of nodes) {
      const end = n.row + n.rowSpan - 2;
      const span = y[end] + heights[end] - y[n.row - 1];
      // 行高只决定中轴位置，短节点保留自身高度。
      n.y = y[n.row - 1] + (band(n) && controls.length > 1 ? 0 : (span - n.h) / 2);
      if (ctx.layout === "centered" && n.rowSpan > 1) {
        // 首尾两行高度不同，中心取两端口的中点。
        const mid = (y[n.row-1] + heights[n.row-1]/2 + y[end] + heights[end]/2) / 2;
        n.y = Math.min(y[end]+heights[end]-n.h, Math.max(y[n.row-1], mid-n.h/2));
      }
    }
    for (const g of sets) {
      const d = pad + g.depth * ledge, ns = g.members;
      g.x = Math.min(...ns.map(n => n.x)) - d;
      g.w = Math.max(...ns.map(right)) + d - g.x;
      const levels = Math.max(...ns.map(n => n.parents.slice(0, n.parents.indexOf(g) + 1).filter(p => p.row === g.row).length));
      g.y = y[g.row - 1] - head * levels - g.clearance;
      const end = Math.max(...ns.map(n => n.row + n.rowSpan - 2));
      g.h = y[end] + heights[end] + d - g.y;
      if (!g.depth && !g.parent && ns.every(n => n.rowSpan > 1)) {
        g.y = Math.min(...ns.map(n => n.y)) - head - g.clearance;
        g.h = Math.max(...ns.map(bottom)) + d - g.y;
      }
      if (nodes.some(n => !ns.includes(n) && overlap(g, n)) ||
          ctx.sets.some(a => overlap(a, g) && !a.members.some(n => ns.includes(n)))) {
        warn.push(g.p + ".overlap"); continue;
      }
      ctx.sets.push(g);
      if (g.t) {
        const size = ctx.zoneSize;
        const room = g.w - 2 * d;
        const name = ctx.auto && g.arrivals.length ? g.t.split(/[：:]/).at(-1) : g.t;
        g.name = wrap(name, room, size, 700, 1, g.p + ".t")[0] ||
          g.t.split(/[与及、：:]/).find(s => s && wide(s, size, 700) <= room) || String(g.i + 1);
        const b = { x: g.x + d, y: g.y + 6, w: wide(g.name, size, 700), h: size + 5 };
        // 把区名放到来线之间，避免每条线都绕标题。
        const xs = g.arrivals.map(cx).sort((a, b) => a - b);
        const positions = [b.x, cx(g) - b.w / 2, right(g) - d - b.w,
          ...xs.slice(1).map((x, i) => (x + xs[i] - b.w) / 2)];
        b.x = positions.find(x => g.arrivals.every(n => cx(n) < x - 10 || cx(n) > x + b.w + 10)) ?? b.x;
        ctx.headers.push(b);
        g.header = b;
      }
    }
    return cursor;
  }


  // 端口在节点实际轮廓上，外侧直线延伸到网格。先按另一个端点排序，同侧平均分。
  function ports({ nodes, edges, turn, w, roof, floor, auto, headers }) {
    const byId = new Map(nodes.map(n => [n.id, n]));
    const all = [];
    function attach(n, side, other, loop) {
      const p = { n, side, loop, other };
      all.push(p);
      return p;
    }
    for (const e of edges) {
      const a = byId.get(e.from);
      if (e.kind === "moderate") {
        const target = edges.find(q => q.id === e.to && q.kind !== "moderate");
        const b = byId.get(target.from), c = byId.get(target.to);
        const mid = { x: (cx(b) + cx(c)) / 2, y: (cy(b) + cy(c)) / 2, w: 0, h: 0 };
        const above = mid.y < a.y || mid.y > bottom(a);
        e.start = attach(a, above ? cy(a) < mid.y ? "b" : "t" : cx(a) < mid.x ? "r" : "l", mid);
        continue;
      }
      const b = byId.get(e.to), across = (right(a) < b.x || right(b) < a.x) &&
        (turn || (a.row < b.row + b.rowSpan && b.row < a.row + a.rowSpan) ||
          ((auto || a.group && a.group === b.group || a.row > b.row && b.col > a.col) && Math.abs(a.col - b.col) === 1));
      const dir = across ? (a.x < b.x ? "rl" : "lr") : (a.y < b.y ? "bt" : "tb");
      const outer = auto && across && a.rowSpan === 1 && a.col + a.colSpan < b.col && a.row + a.rowSpan === b.row + b.rowSpan &&
        nodes.some(n => n.col > a.col && n.col < b.col && n.row === a.row && edges.some(q => q.from === n.id && q.to === b.id));
      const sides = band(a) ? "tb" : band(b) ? "bt" : e.kind === "feedback" ? (across ? "bb" : "rr") : outer ? "bb" : dir;
      e.start = attach(a, sides[0], b, outer || e.kind === "feedback");
      e.end = attach(b, sides[1], a, outer || e.kind === "feedback");
    }
    // 菱形按一组分配端口。同侧两条支路分别向上、下让位，优先占齐四尖。
    for (const n of nodes.filter(n => n.shape === "decision")) {
      const ends = all.filter(p => p.n === n);
      for (let i = 0; i < ends.length; i += 4) {
        const part = ends.slice(i, i + 4);
        let best = Infinity, assignment;
        function choose(rest, sides, cost) {
          if (cost >= best) return;
          const p = part[sides.length];
          if (!p) { best = cost; assignment = sides; return; }
          for (const s of rest) {
            const dx = cx(p.other) - cx(n), dy = cy(p.other) - cy(n);
            const reach = { l: -dx, r: dx, t: -dy, b: dy }[s] / Math.max(1, Math.hypot(dx, dy));
            choose(rest.replace(s, ""), sides + s, cost + 1 - reach + (s === p.side ? 0 : 0.3));
          }
        }
        choose("lrtb", "", 0);
        part.forEach((p, j) => { p.side = assignment[j]; });
      }
    }
    for (const p of all) {
      const { n, side } = p;
      const horizontal = side === "l" || side === "r", sign = side === "l" || side === "t" ? -1 : 1;
      const pos = horizontal ? cy : cx;
      const peers = all.filter(q => q.n === n && q.side === side).sort((a, b) => {
        const delta = pos(a.other) - pos(b.other);
        if (!horizontal || Math.abs(delta) > 1) return delta;
        return Math.sign(cy(n) - cy(a.other)) * (Math.abs(cx(n) - cx(a.other)) - Math.abs(cx(n) - cx(b.other)));
      });
      const len = horizontal ? n.h : n.w, span = horizontal ? n.w : n.h;
      const offset = (peers.indexOf(p) - (peers.length - 1) / 2) * Math.min(horizontal ? 52 : 78, len / peers.length);
      let cut = 0;
      if (n.shape === "decision") cut = Math.abs(offset) * span / len;
      if (n.shape === "concept") {
        const r = radius(n), d = Math.max(0, Math.abs(offset) - len / 2 + r);
        cut = r - Math.sqrt(Math.max(0, r * r - d * d));
      }
      const pt = distance => horizontal ? { x: cx(n) + sign * distance, y: cy(n) + offset } : { x: cx(n) + offset, y: cy(n) + sign * distance };
      p.pt = pt(span / 2 - cut + 1);
      p.out = pt(span / 2 + (p.loop ? 24 : 14));
      // 宽卡下方并排的分支各对准下游中轴。
      if (!horizontal && n.colSpan > 1 && n.shape !== "decision" && n.shape !== "concept" &&
          peers.every(q => cx(q.other) > n.x + 16 && cx(q.other) < right(n) - 16 &&
            (q === p || Math.abs(cx(q.other)-cx(p.other)) > 16)))
        p.pt.x = p.out.x = cx(p.other);
      p.out.x = Math.max(8, Math.min(w - 8, p.out.x));
      p.out.y = Math.max(roof, Math.min(floor, p.out.y));
      p.axis = horizontal ? 0 : 1;
    }
    for (const { start: a, end: b } of edges) {
      if (!b || !band(a.n) || !a.axis || !b.axis || a.n.shape === "decision") continue;
      if (b.pt.x > a.n.x + 12 && b.pt.x < right(a.n) - 12 &&
          all.every(p => p === a || p.n !== a.n || !p.axis || Math.abs(p.pt.x - b.pt.x) > 10))
        a.pt.x = a.out.x = b.pt.x;
    }
    // 同列的短直连先在两框共同宽度内找一条不穿区名的竖线，避免为躲几个字绕一圈。
    if (auto) for (const { start: a, end: b } of edges) {
      if (!b || !a.axis || !b.axis || a.pt.x !== b.pt.x || !["rect", "process"].includes(a.n.shape) ||
          !["rect", "process"].includes(b.n.shape) || a.n.col !== b.n.col) continue;
      const lo = Math.max(a.n.x, b.n.x) + 13, hi = Math.min(right(a.n), right(b.n)) - 13;
      const clear = x => headers.every(h => !overlap(h, box({ ...a.pt, x }, { ...b.pt, x }), 11));
      if (lo >= hi || clear(a.pt.x)) continue;
      const x = [hi, lo].find(x => clear(x) && all.every(p => p === a || p === b || ![a.n, b.n].includes(p.n) ||
        !p.axis || Math.abs(p.pt.x - x) > 10));
      if (x != null) a.pt.x = a.out.x = b.pt.x = b.out.x = x;
    }
  }

  // 障碍外缘与行列中线构成稀疏网格。状态保留进入方向，比较路径长度、折弯、交叉与共线长度。
  function search(start, end, ctx, used) {
    const { nodes, headers, w, roof, floor } = ctx, obs = nodes.concat(headers);
    const a = start.out, b = end.out;
    if ([a, b].some(p => p.x < 4 || p.x > w - 4 || p.y < roof || p.y > floor)) return;
    const unique = v => [...new Set(v)].sort((a, b) => a - b);
    const offset = ctx.layout === "centered" ? 22 : 10;
    const xs = unique([12, w - 12, a.x, b.x, (a.x + b.x) / 2, ...obs.flatMap(n => [n.x - offset, right(n) + offset])]).filter(x => x >= 4 && x <= w - 4);
    const ys = unique([roof, floor, a.y, b.y, (a.y + b.y) / 2, ...obs.flatMap(n => [n.y - 10, bottom(n) + 10]),
      ...ctx.sets.flatMap(n => [n.y - 26, bottom(n) + 26])]).filter(v => v >= roof && v <= floor);
    const nx = xs.length, cells = nx * ys.length;
    const index = q => ys.indexOf(q.y) * nx + xs.indexOf(q.x);
    const point = k => ({ x: xs[k % nx], y: ys[Math.floor(k / nx)] });
    const first = index(a), last = index(b);
    const cost = new Float64Array(cells * 2).fill(Infinity), prev = new Int32Array(cells * 2).fill(-1), open = [];
    function push(i, dir, price, parent) {
      const key = i * 2 + dir;
      if (price >= cost[key]) return;
      cost[key] = price; prev[key] = parent;
      const q = point(i), rank = price + Math.abs(q.x - b.x) + Math.abs(q.y - b.y);
      let lo = 0, hi = open.length;
      while (lo < hi) {
        const m = (lo + hi) >> 1;
        if (open[m].rank < rank) hi = m; else lo = m + 1;
      }
      open.splice(lo, 0, { key, rank, price });
    }
    push(first, start.axis, 0, -1);
    while (open.length) {
      const { key, price } = open.pop();
      if (price !== cost[key]) continue;
      const i = key >> 1, d = key % 2, p = point(i);
      if (i === last) {
        const pts = [end.pt];
        for (let k = key; k >= 0; k = prev[k]) pts.push(point(k >> 1));
        return simplify(pts.concat(start.pt).reverse());
      }
      for (const step of [-1, 1, -nx, nx]) {
        const j = i + step, dir = Math.abs(step) === 1 ? 0 : 1;
        if (j < 0 || j >= cells || (!dir && Math.floor(i / nx) !== Math.floor(j / nx))) continue;
        const q = point(j), seg = box(p, q);
        let next = price + seg.w + seg.h + (dir === d ? 0 : 29) + (j === last && dir !== end.axis ? 29 : 0);
        if (next >= cost[2 * j + dir] || obs.some(r => overlap(seg, r, 7))) continue;
        for (const u of used) {
          if (dir ? !u.w : !u.h) {
            if (overlap(seg, u, 8)) next += 4 * (seg.w + seg.h);
          } else if (overlap(seg, u, 0.1)) next += 75;
        }
        push(j, dir, next, key);
      }
    }
  }

  function simplify(pts) {
    const out = [];
    for (const p of pts) {
      const a = out.at(-2), b = out.at(-1);
      if (b && b.x === p.x && b.y === p.y) continue;
      if (a && ((a.x === b.x && b.x === p.x) || (a.y === b.y && b.y === p.y))) out.pop();
      out.push(p);
    }
    return out;
  }

  function routes(ctx) {
    const { edges, nodes, headers, warn } = ctx;
    ports(ctx);
    const used = [], reserved = [], dots = [];
    // 公共干线、竖向分叉、各支线分开记录。汇入时箭头只画在公共干线上。
    ctx.stems = [];
    // 两项分析都通向同样的两个结果。只有四条无标注的普通路径齐全，才能画成一个共用接点。
    // 四条水平臂各自关联两个原始下标，左右分别接到竖线两侧。
    for (const a of nodes) {
      const pair = edges.filter(e => !e.pts && e.from === a.id && e.start.side === "r");
      if (pair.length !== 2 || pair.some(e => e.end?.side !== "l")) continue;
      const targets = pair.map(e => e.end.n);
      const other = edges.filter(e => !pair.includes(e) && targets.includes(e.end?.n) && e.end.side === "l");
      if (other.length !== 2 || other[0].from !== other[1].from || other[0].to === other[1].to) continue;
      const b = other[0].start.n, all = pair.concat(other);
      if (all.some(e => e.pts || e.start.side !== "r" || e.kind !== ctx.flow || e.label || e.v || e.sign || e.strength ||
          e.start.n.shape === "decision" || e.end.n.shape === "decision" || e.start.n.col+1 !== e.end.n.col) ||
          edges.some(e => !all.includes(e) && (e.start.n === b && e.start.side === "r" ||
            e.kind === "moderate" && all.some(q => q.id === e.to)))) continue;
      const x = (Math.max(right(a), right(b)) + Math.min(...targets.map(t => t.x))) / 2;
      const ys = [a,b,...targets].map(cy);
      const rail = [{ x, y: Math.min(...ys) }, { x, y: Math.max(...ys) }];
      const arms = all.map(e => {
        const into = (e.start.n === a) === (e.end.n === targets[0]);
        const y = cy(into ? e.start.n : e.end.n), half = pen(e).sw / 2;
        const pts = into ? [{ x: right(e.start.n)+1, y }, { x: x-half, y }] : [{ x: x+half, y }, { x: e.end.n.x-1, y }];
        const paths = all.filter(q => into ? q.from === e.from : q.to === e.to).flatMap(q => q.paths);
        return { pts, noHead: into, sharedPaths: paths };
      });
      const spans = [rail,...arms.map(a => a.pts)].flatMap(segments);
      if (spans.some(s => nodes.some(n => overlap(s,n)) || headers.some(h => overlap(s,h,9)) || used.some(u => overlap(s,u,6)))) continue;
      ctx.stems.push({ kind: ctx.flow, paths: all.flatMap(e => e.paths), pts: rail, noHead: true });
      all.forEach((e,i) => Object.assign(e, arms[i]));
      used.push(...spans);
    }
    for (const end of ["end", "start"]) {
      const fans = new Map();
      for (const e of edges) {
        if (e.pts || !e.end || !branch(e) || !["rl","lr"].includes(e.start.side + e.end.side) ||
            (e.start.side === "r" ? e.start.n.col + e.start.n.colSpan !== e.end.n.col :
              e.end.n.col + e.end.n.colSpan !== e.start.n.col) ||
            [e.start, e.end].some(p => p.n.shape === "decision") ||
            edges.some(q => q.kind === "moderate" && q.to === e.id)) continue;
        const key = e[end].n.i + e[end].side;
        if (!fans.has(key)) fans.set(key, []);
        fans.get(key).push(e);
      }
      for (const fan of fans.values()) {
        const hub = fan[0][end].n, into = end === "end", side = into ? "start" : "end";
        const peers = fan.map(e => e[side].n);
        if (peers.length < 2 || edges.some(e => !fan.includes(e) &&
          [e.start, e.end].some(p => p && (p.n === hub && p.side === fan[0][end].side ||
            peers.includes(p.n) && p.side === fan[0][side].side)))) continue;
        const ys = peers.map(cy), low = Math.min(...ys), high = Math.max(...ys);
        if (cy(hub) < low || cy(hub) > high || high === low) continue;
        const left = fan[0][end].side === "l", dir = left ? -1 : 1;
        const base = { x: left ? hub.x - 1 : right(hub) + 1, y: cy(hub) };
        const limit = left ? Math.max(...peers.map(right)) : Math.min(...peers.map(n => n.x));
        const space = Math.abs(limit - base.x);
        const required = Math.max(...fan.map(e => {
          const width = branchWidth(e, ctx, true);
          if (!width) return 0;
          return width + (into || labelRows(e) ? 18 : 23);
        }));
        if (required && required + 13 > space) continue;
        const x = limit - dir * Math.max(space / 2, required);
        const joint = { x, y: base.y };
        const branches = peers.map(n => {
          const p = { x: left ? right(n) + 1 : n.x - 1, y: cy(n) }, j = { x, y: p.y };
          return into ? [p,j] : [j,p];
        });
        const rail = [{ x, y: low }, { x, y: high }], stem = into ? [joint, base] : [base, joint];
        const spans = [rail, stem, ...branches].flatMap(segments);
        if (spans.some(s => used.some(u => overlap(s, u, 6)) || headers.some(h => overlap(s, h, 9)) ||
            nodes.some(n => overlap(s, n)))) continue;
        const shared = { kind: ctx.flow, paths: fan.flatMap(e => e.paths),
          from: into ? "" : hub.id, to: into ? hub.id : "" };
        ctx.stems.push({ ...shared, pts: rail, noHead: true }, { ...shared, pts: stem, noHead: !into });
        fan.forEach((e, i) => { e.pts = branches[i]; e.noHead = into; e.hub = hub.p; });
        used.push(...spans);
      }
    }
    // 先排短而带字的线，再排长线。给短线中间预留文字宽度，长线无路可走时再撤掉预留。
    const order = e => !e.end ? Infinity : (e.label || e.v || e.sign || e.kind === "ns" ? 0 : 1e6)
      + Math.hypot(e.start.out.x - e.end.out.x, e.start.out.y - e.end.out.y);
    for (const e of [...edges].sort((a, b) => order(a) - order(b))) {
      if (e.pts) { delete e.start; delete e.end; continue; }
      if (!e.end) {
        // 调节落在主线的直段上，留出箭头、转角和主线标签的位置。
        const base = edges.find(q => q.kind !== "moderate" && q.id === e.to);
        let best = Infinity;
        for (const [i, b] of (base.pts || []).entries()) if (i) {
          const a = base.pts[i - 1], dx = b.x - a.x, dy = b.y - a.y;
          const len = Math.hypot(dx, dy), src = e.start.out;
          for (const t of [0.5, 0.72, 0.28, 0.6, 0.4]) {
            const pt = at(a, b, t), axis = dx ? 1 : 0;
            if (dots.some(p => Math.hypot(p.x - pt.x, p.y - pt.y) < 10)) continue;
            const off = axis ? src.y - pt.y : src.x - pt.x;
            const out = { ...pt };
            out[axis ? "y" : "x"] += off < 0 ? -10 : 10;
            if (out.x < 4 || out.x > ctx.w - 4 || out.y < ctx.roof || out.y > ctx.floor) continue;
            if (nodes.concat(headers).some(n => overlap(n, box(pt, out), 7))) continue;
            const reach = Math.hypot(pt.x - e.start.pt.x, pt.y - e.start.pt.y);
            const score = Math.hypot(pt.x - src.x, pt.y - src.y) + (len * Math.min(t, 1 - t) < 12 ? 500 : 0)
              + (reach < (e.label || e.sign || e.v ? 58 : 22) ? 200 : 0)
              + Math.abs(t - 0.5) * 120 + (axis === e.start.axis ? 0 : 25);
            if (score < best) { best = score; e.end = { pt, axis, out }; }
          }
        }
      }
      if (e.end && e.kind === "moderate" && e.start.axis === e.end.axis && e.start.n.shape === "rect" &&
          edges.every(q => q === e || (q.from !== e.from && q.to !== e.from))) {
        const k = e.start.axis ? "x" : "y", n = e.start.n, q = e.end.out[k];
        if (q > n[k] + 12 && q < n[k] + (k === "x" ? n.w : n.h) - 12) e.start.pt[k] = e.start.out[k] = q;
      }
      if (e.end && reserved.length && e.kind !== "moderate")
        e.pts = search(e.start, e.end, { ...ctx, headers: headers.concat(reserved) }, used);
      if (e.end && !e.pts) e.pts = search(e.start, e.end, ctx, used);
      delete e.start; delete e.end;
      if (!e.pts) { warn.push(e.p + ".route"); continue; }
      if (e.kind === "moderate") dots.push(e.pts.at(-1));
      const spans = segments(e.pts);
      used.push(...spans);
      if (spans.length === 1 && (e.label || e.v || e.sign || e.kind === "ns")) {
        const s = spans[0];
        reserved.push({ x: cx(s) - 17, y: cy(s) - 11, w: 34, h: 22 });
      }
    }
    ctx.edges = edges.filter(e => e.pts);
    // 同一控制项指向上下两条平行关系时，共用一条检查线。每个实心点只代表自己的目标。
    for (const n of nodes.filter(band)) {
      const taps = ctx.edges.filter(e => e.from === n.id && e.kind === "moderate");
      if (taps.length < 2 || taps.some(e => e.sign || e.v || e.label && !n.t.includes(e.label))) continue;
      const lines = taps.map(t => ctx.edges.find(e => e.id === t.to)?.pts);
      if (lines.some(a => a?.length !== 2 || a[0].y !== a[1].y)) continue;
      const l = Math.max(n.x, ...lines.map(a => Math.min(a[0].x, a[1].x)));
      const r = Math.min(right(n), ...lines.map(a => Math.max(a[0].x, a[1].x)));
      if (r - l < 60) continue;
      const x = r - 17, ys = lines.map(a => a[0].y);
      const wire = { x, y: Math.min(...ys), w: 0, h: n.y - Math.min(...ys) };
      if (wire.h <= 0 || nodes.concat(headers).some(b => b !== n && overlap(wire, b, 8))) continue;
      for (const [i, t] of taps.entries()) {
        const y = ys[i], start = Math.min(n.y, ...ys.filter(v => v > y));
        t.pts = [{ x, y: start - (start === n.y ? 1 : 4) }, { x, y }];
        t.label = "";
        t.check = true;
      }
    }
  }

  function ring(ctx, top) {
    const { nodes, edges, narrow, w, content } = ctx;
    const r = narrow ? 154 : 213, angle = i => -Math.PI / 2 + i * 2 * Math.PI / 3;
    nodes.forEach((n, i) => { n.w = narrow ? (i ? 181 : 150) : 224; content(n); });
    const cy0 = top + r + nodes[0].h / 2;
    const point = t => ({ x: w / 2 + r * Math.cos(t), y: cy0 + r * Math.sin(t) });
    nodes.forEach((n, i) => {
      const p = point(angle(i));
      n.x = p.x - n.w / 2; n.y = p.y - n.h / 2;
    });
    if (nodes.slice(1).some(n => n.y < bottom(nodes[0]) + 35 || bottom(n) > cy0 + r - 15)) return null;
    function exit(i, dir) {
      const n = nodes[i];
      let lo = 0, hi = 1;
      for (let j = 0; j < 15; j++) {
        const t = (lo + hi) / 2, p = point(angle(i) + dir * t);
        const x = Math.abs(p.x - cx(n)), y = Math.abs(p.y - cy(n)), rad = radius(n);
        const inside = n.shape === "concept" ? Math.hypot(Math.max(0, x - n.w / 2 + rad), Math.max(0, y - n.h / 2 + rad)) < rad
          : n.shape === "decision" ? x / n.w + y / n.h < 0.5 : x < n.w / 2 && y < n.h / 2;
        if (inside) lo = t; else hi = t;
      }
      return hi + 1 / r;
    }
    for (const e of edges) {
      const i = nodes.findIndex(n => n.id === e.from), j = nodes.findIndex(n => n.id === e.to);
      const dir = j === (i + 1) % 3 ? 1 : -1, a = exit(i, dir), b = 2 * Math.PI / 3 - exit(j, -dir);
      e.pts = Array.from({ length: 33 }, (_, k) => point(angle(i) + dir * (a + (b - a) * k / 32)));
      e.arc = { r, sweep: dir > 0 ? 1 : 0 };
    }
    return cy0 + r + 14;
  }


  function labelEdges(ctx) {
    const { edges, nodes, headers, wide, detailSize, w, roof, floor } = ctx;
    const occupied = nodes.concat(headers);
    // 主线的白底也要让开调节圆点的外缘，否则圆点会被切成半圆。
    for (const e of edges) if (e.kind === "moderate") {
      const p = e.pts.at(-1);
      occupied.push({ x: p.x - 4, y: p.y - 4, w: 8, h: 8 });
    }
    const strokes = [...edges, ...(ctx.stems || [])].map(e => segments(e.pts));
    for (const [i, e] of edges.entries()) {
      const pieces = [];
      const shortRun = e.pts.length === 2 && e.pts[0].y === e.pts[1].y ? Math.abs(e.pts[0].x - e.pts[1].x) - 24 : Infinity;
      if (ctx.compact && !e.hub && e.label && e.v && wide(e.label + e.v, detailSize) > shortRun) {
        e.label = range([e.label]) || e.label;
        e.sign = e.v = "";
      }
      for (const k of ["label", "sign", "v", "ns"]) {
        const t = k === "ns" ? (e.kind === "ns" ? "n.s." : "") : e[k];
        if (!t) continue;
        const value = k === "label" && labelRows(e) ? t :
          ctx.wrap(k === "sign" && t === "-" ? "−" : t, e.kind === "feedback" ? 240 : 115, detailSize, 500, 1, e.p + "." + k)[0];
        if (value) pieces.push({ t: value, w: wide(value, detailSize, 500), p: k === "ns" ? "" : (e.labelPath || e.p) + "." + k });
      }
      if (!pieces.length) { if (e.v || e.label || e.sign) e.hiddenLabel = true; continue; }
      const pad = e.sign ? 8 : 4;
      let width = sum(pieces.map(r => r.w)) + 5 * (pieces.length - 1) + 2 * pad, height = detailSize + 6;
      const len = e.pts.slice(1).map((p, j) => Math.hypot(p.x - e.pts[j].x, p.y - e.pts[j].y));
      // 窄栏短横线可把一个汉语标签等分成两行。编号、符号和系数不拆。
      const pair = labelRows(e);
      if (pair && len.length === 1 && e.pts[0].y === e.pts[1].y && len[0] < width + 20) {
        pieces[0].rows = pair;
        width = Math.max(...pieces[0].rows.map(t => wide(t, detailSize, 500))) + 2 * pad;
        height += 1.22 * detailSize;
      }
      let best = Infinity, dist = 0;
      for (const [j, d] of len.entries()) {
        const a = e.pts[j], b = e.pts[j + 1];
        for (const t of e.arc ? [0.5] : [0.5, 0.45, 0.4, 0.6, 0.3, 0.7, 0.25, 0.75, 0.2, 0.8, 0.1, 0.9]) {
          const p = at(a, b, t);
          const vertical = a.x === b.x;
          const score = Math.abs(dist + t * d - sum(len) / 2) + (e.arc || Math.min(t, 1 - t) * d > (vertical ? height : width) / 2 + 3 ? 0 : 100);
          // 密线时让白底稍偏向空白侧，仍与本线相接。
          for (const shift of [0, 0.2, -0.2, 0.44, -0.44, 0.77, -0.77]) {
            const price = score + Math.abs(shift) * 120;
            if (price >= best) break;
            const x = p.x - width / 2 + (vertical ? width * shift : 0);
            const y = p.y - height / 2 + (vertical ? 0 : height * shift);
            const m = { x, y, w: width, h: height };
            if (x < 3 || right(m) > w - 3 || y < roof - 13 || bottom(m) > floor + 13 ||
                occupied.some(r => overlap(r, m, 2)) ||
                overlap(m, { ...e.pts[0], w: 0, h: 0 }, e.kind === "both" ? 9 : 4) ||
                overlap(m, { ...e.pts.at(-1), w: 0, h: 0 }, e.noHead || e.kind === "association" ? 4 : 10) ||
                strokes.some((segs, k) => i !== k && segs.some(s => overlap(m, s, 2)))) continue;
            best = price; e.mask = m;
          }
        }
        dist += d;
      }
      e.pieces = pieces;
      if (e.mask) occupied.push(e.mask);
      else e.hiddenLabel = true;
    }
  }

  function pen(e) {
    return { sw: e.strength === "strong" ? 3 : e.strength === "weak" ? 1.15 : e.kind === "stage" ? 2.2 : 1.75,
      stroke: e.kind === "ns" ? "#737B80" : "#36434A", dash: ["indirect", "feedback"].includes(e.kind) ? "7 5" : "" };
  }
  function stroke(e) {
    const { pts, kind, arc } = e, style = pen(e), first = pts[0], last = pts.at(-1);
    const head = e.noHead || ["association", "moderate", "check"].includes(kind) ? 0 : kind === "stage" ? 9 : 8;
    let s;
    if (arc) {
      const p = pts.at(-2), t = Math.atan2(last.y - p.y, last.x - p.x);
      const tail = at(last, p, head / Math.hypot(p.x - last.x, p.y - last.y));
      s = path(`M${F(first.x)} ${F(first.y)}A${arc.r} ${arc.r} 0 0 ${arc.sweep} ${F(last.x - Math.cos(t) * head * 0.8)} ${F(last.y - Math.sin(t) * head * 0.8)}`, style);
      if (head) s += A.arrow(tail.x, tail.y, last.x, last.y, { ...style, head });
    } else s = A.elbow(pts.map(p => [p.x, p.y]), { ...style, r: kind === "feedback" ? 11 : 5, head });
    if (kind === "moderate") s += circle(last.x, last.y, 4, { fill: style.stroke });
    if (kind === "both") {
      const p = at(first, pts[1], head / Math.hypot(pts[1].x - first.x, pts[1].y - first.y));
      s += A.arrow(p.x, p.y, first.x, first.y, { ...style, head });
    }
    return s;
  }

  // 只返回图上确实存在的路径。连线或分区排不下时，改标两端或成员。
  function locate(raw, res, value) {
    const out = new Set();
    for (const token of [value].flat().map(str).join(" ").split(/[\s,，、]+/)) {
      const p = token.replace(/\.long$/, "");
      if (p === "title" || p === "sub") out.add(p);
      if (p === "layout.ring") for (const n of res.nodes) out.add(n.p);
      if (/^lessons\.\d+$/.test(p)) {
        const i = p.split(".")[1], text = str(raw.lessons?.[i]);
        if (text) {
          const at = list(raw.lessons).slice(0, +i).filter(t => str(t)).length;
          for (const part of res.lessonPaths[at]?.split(" ") || []) if (part) out.add(part);
        }
      }
      const m = /^(nodes|edges|groups)\.(\d+)(?:\.(\w+(?:\.\d+)?))?$/.exec(p);
      if (!m) continue;
      const [, k, i, key] = m, base = k + "." + i, item = raw[k]?.[i];
      if (!item) continue;
      const parent = res.nodes.find(n => n.dimensions?.some(d => d.p === base || d.links.some(e => e.p === base)));
      if (parent) { out.add(parent.p); continue; }
      if (k === "nodes") {
        const n = res.nodes.find(n => n.p === base);
        if (!n) continue;
        const detail = key === "micro" ? n.micro : (key === "variable" || key?.startsWith("bullets.")) && res.texts.some(t => t.p === p);
        out.add(detail ? p : base);
      } else if (k === "edges") {
        const part = res.parts?.find(e => e.p === base);
        if (part) {
          for (const n of res.nodes) if (n.id === part.to) out.add(n.p);
          continue;
        }
        // 几条假设合成一条线时，每一条都指到那条线。
        const drawn = res.edges.find(e => e.p === base || e.paths?.includes(base));
        if (drawn) out.add(drawn.p);
        else {
          for (const n of res.nodes) if (n.id === item.from || n.id === item.to) out.add(n.p);
          if (item.kind === "moderate") for (const e of res.edges) if (e.id === item.to) out.add(e.p);
        }
      } else if (res.zones.includes(base)) {
        out.add(key === "t" && res.texts.some(t => t.p === p) ? p : base);
      } else for (const n of res.nodes) if (n.group === item.id || n.dimensions?.some(d => d.group === item.id)) out.add(n.p);
    }
    return [...out].join(" ");
  }

  const radius = n => Math.min(26, n.w / 2, n.h / 2);
  function draw(raw, options, layout, fit = {}) {
    if (layout === "flanks") fit.tight = true;
    raw = raw || {};
    const warn = [], texts = [], headers = [], sets = [];
    const mm = (options.width || raw.width) === 90 ? 90 : 180;
    const w = mm * 144 / 25.4, narrow = mm === 90, margin = narrow ? 21 : 29;
    const lang = one(["zh", "kr", "en", "ko"], options.lang || raw.lang).replace("ko", "kr");
    const font = lang === "kr" ? A.FONT_KR : A.FONT, dictionary = words[lang];
    const palette = palettes[one(Object.keys(palettes), options.palette || raw.palette)];
    const tone = role => role === "control" ? ["#596065", "#F4F4F4"] : palette[role === "core" ? 1 : role === "output" ? 2 : 0];
    const small = narrow || fit.tight;
    const zoneSize = small ? 18 : 21, titleSize = small ? 16 : 18, detailSize = small ? 13.5 : 15;
    const wide = (s, size, bold = 400) => A.measure(s, size, bold, font) + size * 0.29 * (s.match(/[WMwm…]/g) || []).length;
    function wrap(s, width, size, weight, max, p) {
      if (s.length > 600) return [];
      const lines = [];
      const rows = A.wrap(s, width, size, weight, font);
      const closing = /^[・·、，。；：！？）】》」』,.;:!?)\]]/;
      const title = /^nodes\.\d+\.t$/.test(p) && /[\u3400-\u9fff]/.test(s);
      // 通用折行可能拆开数量，或把右标点悬在边界外。改用同一套字宽和完整的数量重排。
      const reflow = rows.some(t => closing.test(t) || wide(t, size, weight) > width) ||
        rows.length > 1 && (s.match(quantity) || []).join("|") !== rows.flatMap(t => t.match(quantity) || []).join("|");
      if (!reflow && (!title || rows.length === 1)) return rows.length <= max ? rows : [];
      for (const t of s.split("\n")) {
        if (wide(t, size, weight) <= width) { lines.push(t); continue; }
        const units = [];
        for (const [i, run] of t.split(quantity).entries()) {
          if (i % 2 && wide(run, size, weight) > width) return [];
          const tokens = i % 2 ? [run] : run.match(/[A-Za-z가-힣]+|./gu) || [];
          for (const word of tokens) for (const ch of wide(word, size, weight) > width ? word : [word]) {
            if (units.length && (closing.test(ch) || /[（(【《「『]$/.test(units.at(-1)))) units[units.length - 1] += ch;
            else units.push(ch);
          }
        }
        // 格名优先在括注前、连接词后折行，再选分词边界。避免把一两个字单留一行。
        if (max >= 2 && !s.includes("\n") && wide(t, size, weight) <= 2 * width + size) {
          let best, cost = Infinity;
          for (let i = 1; i < units.length; i++) {
            const a = units.slice(0, i).join("").trim(), b = units.slice(i).join("").trim();
            if (a.length < 3 || b.length < 3) continue;
            const x = wide(a, size, weight), y = wide(b, size, weight);
            if (x > width || y > width) continue;
            const rank = /^[（(]/.test(b) ? 0 : /[与和的・·、，,]$/.test(a) ? 1 : a === rows[0] ? 2 : 3;
            const d = rank * width + Math.abs(x - y);
            if (d < cost) { best = [a, b]; cost = d; }
          }
          if (best) return best;
        }
        // 特窄的构念卡必须排三行以上时，收窄排字宽度重新分词，字号不变。
        if (!reflow) {
          if (rows.length > 2 && rows.length <= max && rows.some(q => q.length < 3) && /^[\u3400-\u9fff]+$/.test(s)) {
            for (const ratio of [0.9, 0.8, 0.7]) {
              const balanced = A.wrap(s, width * ratio, size, weight, font);
              if (balanced.length === rows.length && balanced.every(q => q.length >= 3)) return balanced;
            }
          }
          return rows.length <= max ? rows : [];
        }
        let part = "";
        for (const unit of units) {
          if (part && wide(part + unit, size, weight) > width) { lines.push(part.trim()); part = ""; }
          if (wide(unit, size, weight) > width) return [];
          if (part || unit.trim()) part += unit;
        }
        if (part.trim()) lines.push(part.trim());
      }
      if (lines.length > max) return [];
      return lines.length ? lines : [""];
    }
    function text(x, y, t, size, weight, fill, p = "", anchor = "middle") {
      const width = wide(t, size, weight);
      texts.push({ x: anchor === "start" ? x : x - width / 2, y: y - size / 2, w: width, h: size, p, t, size });
      const s = `<text x="${F(x)}" y="${F(y + size * 0.35)}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}">${esc(t)}</text>`;
      return p ? `<g data-p="${p}">${s}</g>` : s;
    }

    function content(n) {
      const maxW = n.shape === "decision" ? n.w * 0.55 - 5 : n.w - (n.shape === "concept" ? 38 : 22);
      n.lines = [];
      n.badge = n.variable ? wide(n.variable, detailSize, 700) + 18 : 0;
      n.stacked = n.badge && wide(n.t, titleSize, 600) + n.badge > maxW &&
        !(ctx.tight && maxW - n.badge > 78);
      const beside = n.stacked ? 0 : n.badge;
      n.card = false;
      n.microH = n.micro ? n.micro.startsWith("scale") ? 23 : 51 : 0;
      function add(s, key, size, weight, max, bullet = false) {
        if (!s) return;
        const p = key ? n.p + "." + key : "", title = key === "t";
        const width = maxW - (title ? beside : bullet ? 14 : 0);
        const compact = ctx.compact && !title && key;
        if (compact) {
          const used = n.lines.filter(l => !l.title).length;
          const budget = layout === "flanks" ? 4 : ctx.tight && n.w < 165 && n.rowSpan === 1 ? 1 : ctx.tight || n.micro ? 2 : 3;
          max = Math.min(max, budget - used);
          if (max <= 0) return;
          s = brief(s, v => wide(v, size, weight) <= width * Math.min(max, layout === "flanks" ? 3 : 1.92));
        }
        const rows = wrap(clean(s), width, size, weight, max, p);
        if (title && !rows.some(Boolean)) rows.push((lang === "zh" ? "项目 " : lang === "kr" ? "항목 " : "Item ") + (n.i + 1));
        rows.filter(Boolean).forEach((t, i) => {
          if (bullet && n.shape !== "decision") n.card = true;
          n.lines.push({ t, size, weight, p, title, bullet, dot: bullet && !i, h: size * (ctx.tight ? 1.27 : 1.38) });
        });
      }
      // 审稿补注偶尔重复格名末尾的同一短语，悬停和改字仍读原稿。
      add(n.t.replace(/([\u3400-\u9fff]{2,12})（\1）$/, "$1"), "t", titleSize, 600, 4);
      add(n.sub, "sub", detailSize, 400, 3);
      const start = n.lines.length;
      if (n.hypotheses) add(n.hypotheses, "", detailSize, 400, 2, true);
      else {
        const pair = ctx.compact && n.bullets.length === 2 && (
          n.bullets.every(t => /(?:^|\s)[A-Z](?:[：:\s]|[\u3400-\u9fff])/.test(t)) ||
          n.bullets.every(t => /\b(?:cm|mm|m|kg|ms)\b|β/.test(t)));
        n.bullets.forEach((s, i) => add(s, "bullets." + i, detailSize, 400, narrow ? 4 : n.role === "output" ? 5 : 3, true));
        if (pair && n.lines.slice(start).filter(l => l.dot).length < 2) {
          n.lines.length = start;
          n.card = false;
        }
      }
      const names = list(n.dimensions).map(d => wide(d.t, detailSize));
      for (const d of n.dimensions || []) {
        const count = n.lines.length;
        // 窄卡先在两项假设之间换行，不把正负号留在下一行。
        const parts = d.detail.split("　"), rows = [parts.shift()];
        const pad = Math.round((Math.max(...names) - wide(d.t, detailSize)) / detailSize);
        if (pad > 0 && wide(d.detail, detailSize) + pad * detailSize <= maxW - 14) rows[0] += "　".repeat(pad);
        for (const mark of parts) {
          const joined = rows.at(-1) + "　" + mark;
          if (wide(joined, detailSize) <= maxW - 14) rows[rows.length - 1] = joined;
          else rows.push(mark);
        }
        add(rows.join("\n"), "", detailSize, 400, 4, true);
        d.hidden = n.lines.length === count;
        const tip = [d.detail, d.sub, ...d.bullets].filter(Boolean).join("\n");
        if (!n.tip.includes(tip)) n.tip += "\n" + tip;
      }
      for (const s of n.examples || []) add(s, "", detailSize, 400, 3, true);
      n.block = sum(n.lines.map(l => l.h)) + n.microH + (n.card ? 13 : 0) + (n.stacked ? 25 : 0);
      n.h = n.shape === "decision" ? (n.block + 10) * 2.25 : Math.max(48, n.block + (ctx.tight ? 16 : 20) + ctx.extraPad);
    }
    const ctx = { ...read(raw, warn), layout, w, margin, narrow, zoneSize, titleSize, detailSize, wide, wrap, content, warn, headers, sets,
      lang, flow: /流程|架构/.test(str(raw.type)) ? "stage" : "direct", tight: fit.tight, extraPad: fit.extraPad || 0, extraGap: fit.extraGap || 0 };
    prepare(ctx);
    const { nodes, items } = ctx;
    let body = "", y = 1;
    ctx.roof = y + 13;
    const canRing = raw.layout === "ring" && nodes.length === 3 && !ctx.edges.some(e => e.kind === "moderate") &&
      !nodes.some(n => n.group || n.role === "control");
    const arcEnd = canRing && ring(ctx, y + 16);
    if (arcEnd) ctx.floor = arcEnd;
    else {
      if (raw.layout === "ring") warn.push("layout.ring");
      ctx.floor = grid(ctx, y + 28) + 25;
      routes(ctx);
    }
    const { edges } = ctx;
    labelEdges(ctx);
    for (const g of sets) {
      const dash = g.kind === "system", context = g.kind === "context" && g.w > w * 0.85;
      body += `<g data-zone="${g.i}">` + rect(g.x, g.y, g.w, g.h, { fill: dash && g.parent ? paper : "#F3F5F4",
        stroke: dash ? "#859098" : "", sw: 1.15, dash: dash ? "6 4" : "" }) + "</g>";
      if (!g.header) continue;
      const b = g.header;
      if (context)
        body += rect(b.x - 7, b.y - 2, b.w + 14, b.h + 4, { fill: "#44545A" });
      if (!context) body += line(b.x, bottom(b) + 4, right(b), bottom(b) + 4, { stroke: "#9BA8AA", sw: 1.2 });
      body += `<g><title>${esc(clean(g.tip))}</title>${text(b.x, cy(b), g.name, zoneSize, 700, context ? paper : ink, g.p + ".t", "start")}</g>`;
    }
    for (const e of ctx.stems || []) body += `<g data-edges="${e.paths.map(p => p.slice(6)).join(" ")}">${stroke(e)}</g>`;
    for (const e of edges) {
      const ids = (e.sharedPaths || e.paths).map(p => p.slice(6)).join(" ");
      body += `<g data-edge="${e.i}" data-edges="${ids}"><title>${esc(clean(e.tip))}</title>${stroke(e)}</g>`;
    }
    for (const e of edges) if (e.mask) {
      const m = e.mask;
      body += `<g><title>${esc(clean(e.tip))}</title>` + rect(m.x, m.y, m.w, m.h, { fill: paper });
      let x = m.x + (e.sign ? 8 : 4);
      for (const part of e.pieces) {
        if (part.rows) part.rows.forEach((t, i) => {
          body += text(cx(m), cy(m) + (i - 0.5) * 1.22 * detailSize, t, detailSize, 500, ink, part.p);
        });
        else body += text(x + part.w / 2, cy(m), part.t, detailSize, part.p.endsWith(".sign") ? 700 : 500, ink, part.p);
        x += part.w + 5;
      }
      body += "</g>";
    }
    for (const n of nodes) {
      const [c, wash] = tone(n.role), fill = n.role === "core" || n.role === "output" || n.role === "control" ? wash : paper;
      const style = { stroke: c, sw: n.role === "control" ? 1.05 : 1.4, fill };
      const x = cx(n), y = cy(n);
      let s = n.shape === "decision" ? path(`M${F(n.x)} ${F(y)}L${F(x)} ${F(n.y)}L${F(right(n))} ${F(y)}L${F(x)} ${F(bottom(n))}Z`, style)
        : rect(n.x, n.y, n.w, n.h, { ...style, r: n.shape === "concept" ? radius(n) : n.shape === "process" ? 6 : 0 });
      let ty = y - n.block / 2;
      const textW = l => wide(l.t, l.size, l.weight);
      const titleW = Math.max(...n.lines.filter(l => l.title).map(textW));
      const bodyW = Math.max(0, ...n.lines.filter(l => l.bullet).map(textW));
      const left = n.shape === "concept" || n.shape === "decision" || (n.colSpan > 1 || n.w > 320) && bodyW < n.w * 0.6 ?
        x - bodyW / 2 + 6 : n.x + 25;
      if (n.badge) {
        const bx = x - (n.stacked ? n.badge - 6 : titleW + n.badge) / 2, by = ty + n.lines[0].h / 2;
        s += rect(bx, by - detailSize * 0.71, n.badge - 6, detailSize * 1.42, { fill: c, r: 2 });
        s += text(bx + (n.badge - 6) / 2, by, n.variable, detailSize, 700, paper, n.p + ".variable");
        if (n.stacked) ty += 25;
      }
      for (const [i, l] of n.lines.entries()) {
        if (l.dot) s += circle(left - 9, ty + l.h / 2, 2, { fill: c });
        s += text(l.bullet ? left : x + (l.title && !n.stacked ? n.badge / 2 : 0), ty + l.h / 2, l.t, l.size, l.weight,
          l.title ? ink : "#303E44", l.p, l.bullet ? "start" : "middle");
        ty += l.h;
        if (l.title && !n.lines[i + 1]?.title) {
          if (n.card) {
            const inset = n.shape === "concept" ? radius(n) / 2 : 10;
            s += line(n.x + inset, ty + 5, right(n) - inset, ty + 5, { stroke: c, opacity: 0.6 });
            ty += 13;
          }
          if (n.micro) {
            s += `<g data-p="${n.p}.micro">` + group(miniature(n.micro, c, n.role === "input" ? "#D6E0E0" : paper), x, ty + n.microH / 2) + "</g>";
            ty += n.microH;
          }
        }
      }
      body += `<g data-node="${n.i}">${s}<title>${esc(clean(n.tip))}</title></g>`;
      delete n.parents;
    }
    y = Math.max(ctx.floor - 4, ...edges.flatMap(e => [...e.pts.map(p => p.y), e.mask ? bottom(e.mask) : 0])) + 12;
    const legend = [];
    for (const e of edges) if (!legend.some(q => q.kind === e.kind && q.strength === e.strength)) legend.push(e);
    if (legend.length > 1) {
      let x = margin;
      y += 14;
      for (const e of legend) {
        const name = (e.kind === "check" || e.check ? { zh: "检查项", kr: "점검 항목", en: "Check" }[lang] : dictionary[kinds.indexOf(e.kind)]) +
          (e.strength ? " · " + dictionary[e.strength === "weak" ? 9 : 10] : "");
        const len = 45 + wide(name, detailSize) + 22;
        if (x + len - 22 > w - margin) { x = margin; y += 26; }
        if (e.kind === "moderate") {
          body += line(x, y + 5, x + 34, y + 5, pen({ kind: "direct" }));
          body += stroke({ kind: e.kind, strength: e.strength, pts: [{ x: x + 17, y: y - 10 }, { x: x + 17, y: y + 5 }] });
        } else body += stroke({ kind: e.kind, strength: e.strength, pts: [{ x, y }, { x: x + 34, y }] });
        body += text(x + 45, y, name, detailSize, 400, grey, "", "start");
        x += len;
      }
      y += 13;
    }
    if (options.caption && str(raw.title)) {
      const prefix = { zh: "图 1", kr: "그림 1", en: "Fig. 1." }[lang];
      const left = margin + wide(prefix, detailSize, 700) + 14;
      y += detailSize;
      body += text(margin, y, prefix, detailSize, 700, ink, "", "start");
      for (const t of wrap(clean(str(raw.title)), w - margin - left, detailSize, 400, 4, "title")) {
        body += text(left, y, t, detailSize, 400, ink, "title", "start");
        y += detailSize * 1.35;
      }
    }
    const h = Math.ceil(y + 10);
    // 只重排一次，保持真实印刷字号。宽图增加行间通道和内边距，密图优先压缩条目。
    if (!narrow && !fit.done && nodes.length >= 4 && nodes.length <= 16 && !options.caption) {
      if (w / h < 1.30 && !fit.tight && (ctx.compact || nodes.length <= 10))
        return draw(raw, options, layout, { tight: true });
      if (w / h > 2.20) {
        const rows = Math.max(...nodes.map(n => n.row + n.rowSpan - 1));
        const delta = w / 2.1 - h, extraPad = Math.min(24, delta / (rows + 2));
        if (rows > 1) return draw(raw, options, layout, { ...fit, done: true, extraPad, extraGap: (delta - rows * extraPad) / (rows - 1) });
      }
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${mm}mm" height="${F(h * 25.4 / 144)}mm" viewBox="0 0 ${F(w)} ${h}" font-family='${font}'><title>${esc(clean(str(raw.title)))}</title>${rect(0, 0, w, h, { fill: paper })}${body}</svg>`;
    const areas = sets.map(({ x, y, w, h, header, members }) => ({ x, y, w, h, header, ids: members.map(n => n.id) }));
    const res = { svg, w, h, items, warn, nodes, edges, headers, texts, zones: sets.map(g => g.p),
      layout, areas, stems: ctx.stems || [], tryCompact: ctx.tryCompact, tryFlanks: ctx.tryFlanks, omitted: ctx.omitted || 0,
      why: str(raw.reason) || str(raw.why), lessons: [], lessonPaths: [] };
    const byId = new Map([...nodes, ...edges, ...ctx.groups].map(q => [q.id, q.p]));
    list(raw.groups).forEach((g,i) => {
      if (g?.id && !byId.has(g.id)) byId.set(g.id, "groups." + i);
    });
    for (const n of nodes) for (const d of n.dimensions || []) byId.set(d.id, d.p);
    list(raw.edges).forEach((edge, i) => {
      const id = str(edge?.id);
      if (id && !byId.has(id)) byId.set(id, "edges." + i);
    });
    for (const [i, t] of list(raw.lessons).entries()) {
      if (!str(t)) continue;
      const anchors = list(raw.anchors?.[i]).map(id => byId.get(str(id)));
      let p = locate(raw, res, anchors) || locate(raw, res, raw.lessonPaths?.[i]);
      // 旧稿可能只有讲解原文。只认原样提到的名称，不凭形状或关键词推测。
      if (!p && !raw.anchors) p = [...nodes, ...edges].filter(q => (q.label || q.t) && str(t).includes(q.label || q.t)).map(q => q.p).join(" ");
      res.lessons.push(str(t));
      res.lessonPaths.push(p);
      if (res.lessons.length === 5) break;
    }
    res.warnPaths = warn.map(p => locate(raw, res, p));
    // 整条没画上的条目。图上不截半句，漏了哪一格要说出来。
    const drawn = new Set(texts.map(t => t.p));
    res.cut = nodes.filter(n => n.dimensions?.some(d => d.hidden) ||
      !n.hypotheses && list(raw.nodes?.[n.i]?.bullets).some((t, i) => str(t) && !drawn.has(n.p + ".bullets." + i))).map(n => n.p);
    return res;
  }
  // 按走完线的图面计量。长度用 viewBox 的半磅单位；只统计正交线在矩形内的那一段。
  function coverage(s, r, pad = 0) {
    if (!overlap(s, r, pad)) return 0;
    return Math.max(0, s.w ? Math.min(right(s), right(r)+pad) - Math.max(s.x, r.x-pad) :
      Math.min(bottom(s), bottom(r)+pad) - Math.max(s.y, r.y-pad));
  }

  function score(res) {
    const { w, h, nodes, edges, areas = [], stems = [], warn = [] } = res;
    const runs = [];
    let crossings = 0, bends = 0, reverse = 0, through = 0, near = 0, foreign = 0, titles = 0, length = 0, split = 0;
    const byId = new Map(nodes.map(n => [n.id,n]));
    for (const e of [...edges, ...stems]) {
      if (e.arc) continue;
      const a = byId.get(e.from), b = byId.get(e.to);
      const spans = segments(e.pts);
      bends += Math.max(0, spans.length - 1);
      if (a && b && !["feedback", "association", "both", "check"].includes(e.kind)) {
        // 同一排连续向左读的折行，代价小于跨区逆行。
        if (cx(b) < cx(a) - 1 && b.col + (b.colSpan || 1) <= a.col) reverse += e.hub || a.row === b.row && a.col === b.col+1 ? 0.25 : 1;
        if (bottom(b) < a.y && e.pts.at(-1).y < e.pts.at(-2).y) reverse += 1;
      }
      for (const s of spans) {
        if (!s.w && !s.h) continue;
        length += s.w+s.h;
        for (const u of runs) if (!!s.w !== !!u.w && overlap(s, u, -0.2)) crossings++;
        for (const n of nodes) if (n !== a && n !== b) {
          const inside = coverage(s, n);
          through += inside;
          near += coverage(s, n, 11) - inside;
        }
        for (const g of areas) {
          if (!g.ids.includes(e.from) && !g.ids.includes(e.to)) foreign += coverage(s, g);
          if (g.header) titles += coverage(s, { ...g, h: bottom(g.header) + 5 - g.y });
        }
      }
      runs.push(...spans);
    }
    let imbalance = 0;
    for (const n of nodes) {
      for (const [end, other] of [["from","to"],["to","from"]]) {
        const marked = edges.filter(e => e[end] === n.id && branch(e) && (e.label || e.sign || e.v || e.kind === "ns"));
        // 同一组的标注一部分沿干线水平排、一部分又从上下单独接入，会打断逐行对照。
        if (marked.some(e => e.hub && e.hub === n.p)) imbalance += 60 * marked.filter(e => !e.hub).length;
        // 完全交叉的两组共用一个接点，不要求四个格子都在对面两格的中间。
        const fan = edges.filter(e => e[end] === n.id && !e.sharedPaths && !e.label && ["direct", "stage"].includes(e.kind)).map(e => byId.get(e[other])).filter(Boolean);
        if (fan.length < 2 || n.shape === "decision") continue;
        const rows = fan.map(cy);
        if (fan.length >= 3 || fan.every(b => b.col === fan[0].col)) {
          imbalance += Math.abs(cy(n) - (Math.min(...rows)+Math.max(...rows))/2);
          if (!fan.every(b => b.col === fan[0].col)) imbalance += 100;
        }
      }
      if (!n.group) continue;
      const peers = nodes.filter(q => q !== n && q.group === n.group);
      if (peers.length && !peers.some(b =>
        Math.max(0, b.col-n.col-n.colSpan, n.col-b.col-b.colSpan) +
        Math.max(0, b.row-n.row-n.rowSpan, n.row-b.row-b.rowSpan) === 0)) split++;
    }
    const aspect = w/h, fill = sum(nodes.map(n => n.w*n.h))/(w*h);
    const deviation = Math.max(0, 1.4-aspect, aspect-2.2);
    const lost = warn.filter(s => s.endsWith(".route")).length;
    const collisions = warn.filter(s => s.endsWith(".overlap")).length;
    const missing = edges.filter(e => e.hiddenLabel).length + (res.cut?.length || 0);
    const shifted = warn.filter(s => s.endsWith(".row")).length, omitted = res.omitted || 0;
    const cost = lost*10000 + through*100 + collisions*75 + omitted*8 + crossings*26 + bends*2.5 + shifted*45 +
      reverse*9 + split*18 + imbalance*0.1 + titles*0.18 + foreign*0.06 + near*0.12 + length*0.009 +
      deviation*110 + Math.max(0, 0.53-fill)*66 + missing*20;
    const round = x => Math.round(x*100)/100;
    return { total: round(cost), crossings, bends, reverse, through: round(through), near: round(near),
      titles: round(titles), foreign: round(foreign), length: round(length), aspect: round(aspect),
      fill: round(fill), split, imbalance: round(imbalance), lost, collisions, missing, shifted, omitted };
  }

  function render(raw, options = {}) {
    const model = draw(raw, options, "model");
    const choices = ["model", "layered", "folded"];
    if (model.tryCompact) choices.push("compact");
    if (model.tryFlanks) choices.push("flanks");
    if (model.nodes.length >= 6 && model.nodes.some(n => model.edges.filter(e => e.to === n.id).length > 1)) choices.push("stack");
    if (model.nodes.some(n => n.dimensions || model.edges.filter(e => branch(e) && (e.to === n.id || e.from === n.id) &&
      (e.label || e.sign || e.v || e.kind === "ns")).length >= 2)) choices.push("centered");
    const candidates = [];
    let best;
    for (const layout of choices) {
      const res = layout === "model" ? model : draw(raw, options, layout);
      const metrics = score(res);
      candidates.push({ layout, ...metrics });
      res.score = metrics.total;
      if (!best || res.score < best.score) best = res;
    }
    best.candidates = candidates;
    return best;
  }
  root.AtlasFrame = { render, locate, score, read };
  if (typeof module !== "undefined") module.exports = root.AtlasFrame;
})(typeof window !== "undefined" ? window : globalThis);

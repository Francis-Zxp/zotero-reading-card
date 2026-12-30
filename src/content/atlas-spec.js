/* 框架图：AI 给的 JSON → 能画的 spec；顺手列出“图上每一处的出处”，拿去和原文核对。
   JSON 的写法见 atlas.js 里的提示词。这里只收拾、不猜：认不出来的就丢掉，数字保持论文里的写法。 */
(function (root) {
  "use strict";
  const A = root.AtlasCore, IC = () => (root.AtlasFigure ? root.AtlasFigure.IC : {});
  const arr = (v) => (Array.isArray(v) ? v : v == null ? [] : [v]);
  // 去掉网页标签（<b>、</b>、<br/>），留着“p < 0.01，r > 0.77”里的大于小于号
  const str = (v, n) => { let s = v == null || typeof v === "object" ? "" : String(v); s = s.replace(/<\/?[a-z][^<>]*>/gi, "").replace(/\r/g, "").replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").trim(); return n && s.length > n ? s.slice(0, n) : s; };
  // 照抄来的写法都认：1,200、−0.5、1e-2、1.2 × 10⁻³、10^-3、10⁻³、10−3（范围只会从小到大写）。“5 × 100”没有指数的记号，还是 5；单独的“10²”“10–30”“−10–3”可能是脚注号、范围，照旧取第一个数
  const num = (v) => {
    if (typeof v === "number") return Number.isFinite(v) ? v : NaN;
    const e = (_, a, b, c) => "e" + (a || b || c.normalize("NFKC").replace("−", "-"));
    const s = String(v ?? "").replace(/,(?=\d{3})/g, "").replace(/[−‐-―﹣－]/g, "-")
      .replace(/\s*[×xX*·]\s*10\s*(?:\^\s*\{?\s*([+-]?\d+)|(-\d+)|([⁺⁻]?[⁰¹²³⁴-⁹]+))/g, e)
      .replace(/(?<![\d.])10\s*(?:\^\s*\{?\s*([+-]?\d+)|(?<!-\s*10\s*)(-[1-9](?!\d|\.\d|[eE][+-]?\d))|(⁻[⁰¹²³⁴-⁹]+))/g, (...m) => "1" + e(...m));
    const m = /[+-]?\s*(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(s);
    return m ? Number(m[0].replace(/\s/g, "")) : NaN;
  };
  const nice = (v) => (typeof v === "number" ? String(v) : str(v)).replace(/-(?=[\d.])/g, "−");
  const pageOf = (v) => { const s = arr(v).map((q) => str(q).replace(/^(?:p{1,2}\.?|第)\s*/i, "").replace(/\s*页$/, "").replace(/-/g, "–")).filter(Boolean); return s.join(", "); };
  const PG = (v) => { const s = pageOf(v); return s ? "p." + s : ""; };
  const span = (list) => { const n = list.map((q) => parseInt(pageOf(q), 10)).filter(Number.isFinite); if (!n.length) return ""; const a = Math.min(...n), b = Math.max(...n.concat(list.map((q) => parseInt(pageOf(q).split("–").pop(), 10)).filter(Number.isFinite))); return a === b ? "p." + a : `p.${a}–${b}`; };
  // 中文和字母、数字之间空一格（只管显示，不改 JSON）
  const pangu = (s) => s.replace(/([\u4e00-\u9fff])(?=[A-Za-z0-9])/g, "$1 ").replace(/([A-Za-z0-9][%°]?)(?=[\u4e00-\u9fff])/g, "$1 ");
  const LET = { orange: "o", teal: "t", ochre: "y", grey: "g", blue: "b", ink: "" };
  const W = {
    zh: { sketch: "示意，论文没写具体尺寸", pic: "原文里的图", use: "怎么用", care: "要留意", vs: (n) => pangu(`百分比：和${n}比`), axis: "" },
    kr: { sketch: "예시 그림 (논문에 치수 없음)", pic: "원문 그림", use: "활용", care: "주의", vs: (n) => `%: ${n} 대비`, axis: "" },
    en: { sketch: "Schematic: sizes not given", pic: "From the paper", use: "Use it", care: "Caution", vs: (n) => `%: vs ${n}`, axis: "" },
  };

  // 每个条件一种颜色：对照组灰，最该看的橙，其余青、蓝；“关系”类的两个结果用青、赭（期刊里常见的一对，避开蓝配橙）
  function tones(gs, kind) {
    const rel = kind === "关系", pool = rel ? ["teal", "ochre", "blue", "grey"] : ["teal", "blue", "ink", "teal", "blue"]; let k = 0;
    const best = gs.findIndex((g) => g.best);
    return gs.map((g, i) => (rel ? pool[i % 4] : g.base ? "grey" : i === best || (best < 0 && !gs.some((q) => q.base) && i === gs.length - 1) || (best < 0 && gs.length === 2 && !g.base) ? "orange" : pool[k++ % pool.length]));
  }

  function from(raw, o = {}) {
    const lang = o.lang === "ko" ? "kr" : o.lang || "zh", w = W[lang] || W.zh, kind = str(raw.type || raw.kind) || "对照", items = [], warn = [], T0 = lang === "zh" ? (v) => pangu(str(v)) : (v) => str(v);
    const gs = arr(raw.groups).slice(0, 5).map((g, at) => [g, at]).filter(([g]) => g && typeof g === "object").map(([g, at], i) => ({ id: str(g.id) || "ABCDE"[i], name: T0(g.name) || "ABCDE"[i], full: T0(g.full), def: T0(g.def), base: !!g.base, best: !!g.best, p: "groups." + at }));
    const tn = tones(gs, kind); gs.forEach((g, i) => (g.tone = tn[i]));
    const G = (id) => gs.find((g) => g.id === str(id) || g.name === T0(id));
    // {A:文字} → 引擎的颜色标记
    const md = (s) => T0(s).replace(/(^|[\s（(，。：:=、])-(?=\.?\d)/g, "$1−").replace(/\{([^{}:]{1,24}):([^{}]*)\}/g, (_, id, t) => { const g = G(id), c = g ? LET[g.tone] : ""; return c ? `{${c}:${t}}` : t; }).replace(/[{}]/g, (c, i, all) => (/\{[otgby]:[^{}]*\}/.test(all) ? c : ""));
    const hue = (t, only) => { if (!t || /\{[otgby]:/.test(t)) return t; const list = (only ? [only] : [...gs]).filter((g) => g && LET[g.tone] && g.tone !== "grey" && g.name.length > 1).sort((x, y) => y.name.length - x.name.length); let out = t; const put = []; list.forEach((g) => { const at = out.indexOf(g.name); if (at < 0) return; out = out.slice(0, at) + "\u0001" + put.length + "\u0002" + out.slice(at + g.name.length); put.push(`{${LET[g.tone]}:${g.name}}`); }); return out.replace(/\u0001(\d+)\u0002/g, (_, i) => put[+i]); };
    // 说明里写到的数，连正负号；一位数的只收“8 人、3 间”这样带单位的，“分 3 步”不算
    const UNIT = /^\s?(?:人|名|位|间|間|篇|所|명|participants?\b|people\b|students?\b|rooms?\b|offices?\b)/i;
    const said = (...t) => {
      const words = t.flat(3).map((q) => str(q)).join(" "), s = root.AtlasAsk?.clean(words) ?? words, out = [];
      for (const m of s.matchAll(/\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d*\.\d+|\d+/g)) if (m[0].length > 1 || UNIT.test(s.slice(m.index + 1))) out.push((/(?:^|[^\d\p{L}%.])[-−–]$/u.test(s.slice(0, m.index)) ? "−" : "") + m[0]);
      out.words = s;
      return out;
    };
    // nums：这一行自己的数，要在写的那一页找得到；soft：标题、说明里顺带写到的数，论文里有就行
    const note = (path, b, text, nums, soft) => {
      const q = str(b.quote), pg = pageOf(b.page), values = (nums || []).filter((n) => /[\d０-９]/.test(String(n))).map(nice);
      if (q || pg || values.length || soft?.length) items.push({ path, page: pg, quote: q, text: A.plain(md(text)), nums: values, soft: [...(soft || [])], words: soft?.words || "" });
    };
    const L = "abcdefghijk"; let li = 0;

    // 标题、副标题、最下面两句里也会写数：论文里一页都没有的，照样请你看一眼
    for (const [k, name] of [["title", "标题"], ["sub", "副标题"], ["use", "怎么用"], ["care", "要留意"]]) note(k, {}, name, [], said(raw[k]));

    // 单个数也写成一列，点图改字时路径才对得上
    arr(raw.tables).forEach((T) => arr(T && T.rows).forEach((r) => { if (r && r.k === "bars" && Array.isArray(r.v)) r.v = r.v.map((q) => (Array.isArray(q) ? q : [q])); }));
    const flip = (T) => { const one = arr(T.rows).filter((r) => r && r.k === "bars" && arr(r.v).length && arr(r.v).every((q) => arr(q).length === 1)); return one.some((r) => r.v.flat().some((q) => num(q) < 0)) ? new Set(one) : new Set(); };
    const star = (q) => { const m = /^\s*([-−–+]?[\d.,]+)\s*(\*{1,3}|n\.?s\.?)?\s*$/i.exec(str(q)); return m ? [m[1], m[2] || ""] : [str(q), ""]; };
    const left = [];
    arr(raw.how).slice(0, 4).forEach((b, bi) => {
      if (!b || typeof b !== "object") return;
      const base = { letter: L[li], kicker: str(b.kicker), title: md(b.title), sub: md(b.note), src: PG(b.page), jp: "how." + bi }, p = "how." + bi;
      if (b.k === "steps") {
        const st = arr(b.steps).map((s) => (typeof s === "string" ? { t: s } : s)).filter((s) => s && str(s.t)).slice(0, 7); if (!st.length) return;
        left.push({ ...base, k: "steps", steps: st.map((s) => ({ t: md(s.t), icon: IC()[s.icon] ? s.icon : "ai", add: !!(s.new || s.add) })), stepH: st.length > 5 ? 38 : 41 });
      } else if (b.k === "scores") {
        const nm = arr(b.groups).slice(0, 2), sc = arr(b.scale), rows = arr(b.rows).filter((r) => r && str(r.t)).slice(0, 7);
        const all = rows.flatMap((r) => arr(r.v).map(num)).filter(Number.isFinite); if (!rows.length || !all.length || !nm.length) return;
        const min = Number.isFinite(num(sc[0])) ? num(sc[0]) : Math.min(0, ...all), max = Number.isFinite(num(sc[1])) ? num(sc[1]) : Math.max(...all);
        const mid = Number.isInteger((max - min) / 3) ? [min, min + (max - min) / 3, min + ((max - min) * 2) / 3, max] : Number.isInteger((max - min) / 2) ? [min, (min + max) / 2, max] : [min, max];
        left.push({ ...base, k: "dots", min, max, ticks: mid, groups: nm.map((n, j) => { const g = G(n); return { name: g ? g.name : str(n), p: g ? g.p + ".name" : "", tone: g ? (g.tone === "grey" ? "grey" : g.tone) : j ? "ink" : "grey" }; }), rows: rows.map((r) => ({ t: str(r.t), v: nm.map((_, j) => { const rg = arr(arr(r.range)[j]).map(num); return [num(arr(r.v)[j]), Number.isFinite(rg[0]) ? rg[0] : null, Number.isFinite(rg[1]) ? rg[1] : null]; }) })), note: md(b.foot), more: md(b.more) });
      } else if (b.k === "bars") {
        const rows = arr(b.rows).filter((r) => r && str(r.t)).slice(0, 7); if (!rows.length) return;
        left.push({ ...base, k: "bars", rows: rows.map((r) => ({ t: str(r.t), v: nice(r.v), tone: G(r.of) ? G(r.of).tone : r.best ? "orange" : "grey" })), note: md(b.foot) });
      } else if (b.k === "list") {
        const it = arr(b.items).map((s) => (typeof s === "string" ? { t: s } : s)).filter((s) => s && str(s.t)).slice(0, 5); if (!it.length) return;
        left.push({ ...base, k: "list", items: it.map((s) => ({ t: md(s.t), tone: G(s.of) ? G(s.of).tone : "grey" })) });
      } else if (b.k === "scene") left.push({ ...base, k: "scene", scene: str(b.scene), v: b.v, cap: [md(b.cap), b.sketch && w.sketch].filter(Boolean).join(lang === "zh" ? "。" : ". "), sketch: !!b.sketch });
      else if (base.title) left.push({ ...base, k: "none" });
      else return;
      note(p, b, base.title, b.k === "scores" ? arr(b.rows).flatMap((r) => arr(r.v)) : b.k === "bars" ? arr(b.rows).map((r) => r.v) : [], said(b.title, b.note, b.more)); li++;
    });

    // 你放进来的原文图：只认插件自己截下来的图片数据，不认网址
    arr(raw.pics).slice(0, 2).forEach((q, i) => {
      if (!q || !/^data:image\/(?:png|jpeg);base64,[\w+/=]+$/.test(q.src) || !(q.w > 0 && q.h > 0)) return;
      left.push({ k: "pic", letter: "", jp: "pics." + i, label: T0(q.label) || w.pic, src: PG(q.page), data: q.src, w: +q.w, h: +q.h });
    });

    const right = [];
    arr(raw.tables).slice(0, 3).forEach((T, ti) => {
      if (!T || typeof T !== "object") return;
      if ((T.k === "path" || arr(T.edges).length) && root.AtlasPath) { // 变量关系图：不是表，自己排
        const pg = root.AtlasPath.parse(T, { md, tone: (id) => { const g = G(id); return g && g.tone !== "grey" ? g.tone : ""; } }); if (!pg) return;
        right.push({ letter: L[li], kicker: T0(T.kicker), title: md(T.title), sub: md(T.note), src: PG(T.page), path: pg, note: md(T.sig), tp: "tables." + ti });
        note("tables." + ti, T, T.title, arr(T.edges).map((q) => (q ? q.v : "")), said(T.title, T.note, T.sig, T.fit)); li++; return;
      }
      const tp = "tables." + ti, cols = (arr(T.cols).length ? arr(T.cols) : gs.map((g) => g.id)).slice(0, 4).map((c) => { const g = typeof c === "object" && c ? null : G(c); if (g) return { name: g.name, full: right.length ? "" : g.full, def: right.length ? "" : g.def, tone: g.tone, hl: g.best && kind !== "关系" ? 1 : 0, p: g.p, g }; const q = typeof c === "object" ? c : { name: c }; return { name: str(q.name), full: str(q.full), def: str(q.def), tone: "ink", hl: q.best ? 1 : 0 }; });
      if (!cols.length) return;
      const n = cols.length, bi = cols.findIndex((c) => c.g && c.g.base), hi = cols.findIndex((c) => c.hl), rows = [], pages = [T.page];
      const all = arr(T.rows).filter((r) => r && typeof r === "object");
      const two = flip(T), lims = (k) => Math.max(1e-6, ...all.filter((r) => r.k === k || (k === "coef" && two.has(r))).flatMap((r) => arr(r.v).flat()).map((q) => Math.abs(num(q))).filter(Number.isFinite));
      all.slice(0, 9).forEach((r) => {
        const ri = arr(T.rows).indexOf(r), p = `${tp}.rows.${ri}`, com = { kicker: str(r.kicker), label: md(r.label), sub: md(r.note), src0: ri }, v = arr(r.v); let row = null;
        if (r.k === "scene") row = { ...com, sub: r.sketch ? w.sketch : com.sub, sketch: !!r.sketch, k: "scene", scene: str(r.scene), cells: cols.map((_, i) => (v[i] === undefined ? null : v[i])), caps: arr(r.caps).length ? cols.map((_, i) => md(arr(r.caps)[i])) : null, h: n === 2 ? 190 : n === 4 ? 140 : 160, padT: 6 };
        else if (r.k === "bars" && !two.has(r)) {
          const cells = cols.map((_, i) => arr(v[i])), se = arr(r.series).map((q) => str(q)), ns = Math.min(4, Math.max(1, ...cells.map((q) => q.length)));
          if (!cells.flat().map(num).some(Number.isFinite)) return;
          const c2 = cells.map((q) => Array.from({ length: ns }, (_, j) => (q[j] == null ? "" : nice(q[j])))), series = Array.from({ length: ns }, (_, j) => se[j] || "");
          let diff = null; if (bi >= 0 && hi >= 0 && bi !== hi && r.diff !== false) { diff = cols.map(() => null); diff[hi] = series.map((_, j) => { const a = num(c2[bi][j]), b = num(c2[hi][j]); if (!(a > 0) || !(b >= 0)) return ""; const d = Math.round((b / a - 1) * 100); return d ? (d > 0 ? "+" : "−") + Math.abs(d) + "%" : ""; }); }
          row = { ...com, k: "bars", cells: c2, series, diff }; const sc = arr(r.scale).map(num), like = sc.length === 2 && sc[1] > sc[0]; if (like) { row.scale = sc; row.diff = null; } else if (diff && diff[hi].some(Boolean)) { row.foots = cols.map((_, i) => (i === hi ? w.vs(cols[bi].name) : null)); if (series.some(Boolean)) row.footX = Math.min(120, Math.max(...series.map((q) => A.measure(q, 15, 400)))) + 13; }
        } else if (r.k === "nums") {
          const se = arr(r.series).map((q) => T0(q)), cells = cols.map((_, i) => (v[i] == null ? "" : Array.isArray(v[i]) ? v[i].slice(0, 3).map((q, j) => (q == null || q === "" ? "" : (se[j] ? se[j] + " " : "") + nice(q))) : nice(v[i]))); if (!cells.some((q) => (Array.isArray(q) ? q.some(Boolean) : q))) return;
          const last = rows[rows.length - 1], ln = { label: com.label, sub: com.sub, cells, p, mute: !!r.mute };
          if (last && last.k === "nums") last.lines.push(ln); else row = { k: "nums", lines: [ln], padT: 14, padB: 4 };
        } else if (r.k === "corr") {
          const x = arr(r.x).map((q) => str(q)); if (!x.length || x.length > 10) return;
          const cells = cols.map((_, i) => (arr(v[i]).length ? x.map((_, j) => { const q = num(arr(v[i])[j]); return Number.isFinite(q) ? q : null; }) : null)); if (!cells.some(Boolean)) return;
          // 最强的一格，和它旁边差不多一样强的一段（≥95%）。各列是同一个结果就只框全行最强；各列是不同结果就每列各框一段
          const of = G(r.of), best = (list) => { let pk = null, m = 0; list.forEach((i) => (cells[i] || []).forEach((z, j) => { if (z != null && Math.abs(z) > m) { m = Math.abs(z); pk = [i, j]; } })); if (!pk) return null; const q = cells[pk[0]]; let a = pk[1], b = pk[1]; while (a > 0 && q[a - 1] != null && Math.abs(q[a - 1]) >= m * 0.95) a--; while (b < q.length - 1 && q[b + 1] != null && Math.abs(q[b + 1]) >= m * 0.95) b++; return { pk, rg: [pk[0], a, b] }; };
          const bs = (of ? [best(cols.map((_, i) => i))] : cols.map((_, i) => best([i]))).filter(Boolean); row = { ...com, k: "strip", axis: rows.some((q) => q.k === "strip" && q.x.join() === x.join()) ? null : str(r.axis) || " ", x, cells, lim: lims("corr") * 1.06, tone: of ? of.tone : "teal", tones: of ? null : cols.map((c) => (c.tone === "ink" || c.tone === "grey" ? "teal" : c.tone)), peaks: bs.map((q) => q.pk), ranges: x.length > 2 ? bs.map((q) => q.rg) : [], ns: Object.fromEntries(arr(r.ns).map((q, i) => [i, arr(q).map((z) => num(z) - (r.ns1 ? 1 : 0))]).filter((q) => q[1].length)), says: arr(r.says).length ? cols.map((_, i) => md(arr(r.says)[i])) : null, padT: 9, padB: 6 };
          if (of) row.label = hue(row.label || of.name, of);
        } else if (r.k === "range") {
          const ax = r.axis && typeof r.axis === "object" ? r.axis : {}, vs = cols.map((_, i) => { const q = v[i]; if (!q || typeof q !== "object") return null; const a = num(q.from), b = num(q.to), m = num(q.at); return Number.isFinite(a) && Number.isFinite(b) ? { from: Math.min(a, b), to: Math.max(a, b), at: Number.isFinite(m) ? m : null, val: nice(q.val) } : null; }); if (!vs.some(Boolean)) return;
          const lo = Number.isFinite(num(ax.min)) ? num(ax.min) : Math.min(...vs.filter(Boolean).map((q) => q.from)), hi = Number.isFinite(num(ax.max)) ? num(ax.max) : Math.max(...vs.filter(Boolean).map((q) => q.to)); if (!(hi > lo)) return;
          const tk = arr(ax.ticks).map(num).filter((q) => q >= lo && q <= hi), first = !rows.some((q) => q.k === "range"); vs.forEach((q) => { if (q) { q.from = Math.max(lo, q.from); q.to = Math.min(hi, q.to); if (q.at != null) q.at = Math.min(hi, Math.max(lo, q.at)); } });
          row = { ...com, k: "range", cells: vs, axis: { min: lo, max: hi, unit: str(ax.unit), ticks: tk.length > 1 ? tk : [lo, hi] }, head: first ? str(ax.t) || " " : "", tones: cols.map((c) => (c.tone === "ink" || c.tone === "grey" ? "teal" : c.tone)), padT: 9, padB: 6 };
        } else if (r.k === "coef" || two.has(r)) {
          const sp = cols.map((_, i) => star(arr(v[i])[0])), cells = sp.map((q) => nice(q[0])); if (!cells.map(num).some(Number.isFinite)) return;
          row = { ...com, k: "coef", cells, at: cols.map((_, i) => (Array.isArray(v[i]) ? ".0" : "")), sig: cols.map((_, i) => str(arr(r.sig)[i]) || sp[i][1]), lim: lims("coef") }; const of = G(r.of); if (of && !cols.some((c) => c.g)) { row.tone = of.tone; row.label = hue(row.label || of.name, of); }
        } else if (r.k === "check") {
          const cells = cols.map((_, i) => (typeof v[i] === "boolean" ? v[i] : /^(true|yes|有|是|✓)$/i.test(str(v[i])) ? true : /^(false|no|无|没有|否|✕|×|-|—)$/i.test(str(v[i])) ? false : md(v[i])));
          if (n > 1 && all.length > 1 && cells.every((q) => q === cells[0])) return; // 每列都一样，说不出差别，不占地方
          row = { ...com, k: "check", cells };
        }
        else { const cells = cols.map((_, i) => (str(v[i]) ? { t: md(v[i]) } : null)); if (!cells.some(Boolean)) return; row = { ...com, k: "text", cells, padB: 6 }; }
        if (row) { row.rp = p; rows.push(row); } pages.push(r.page);
        note(p, r, [str(r.kicker), str(r.label)].filter(Boolean).join(" · "), r.k === "scene" || r.k === "check" || r.k === "text" ? [] : r.k === "range" ? v.map((q) => (q ? q.val : "")) : v.flat(3), said(r.label, r.note, r.caps, r.k === "text" ? r.v : []));
      });
      if (!rows.length) return;
      const src = PG(T.page) || span(pages.filter((q) => q != null && q !== ""));
      right.push({ letter: L[li], kicker: T0(T.kicker), title: md(T.title), sub: md(T.note), src, cols, rows, note: md(T.sig), labelW: n >= 4 ? 168 : 192, tp }); note(tp, T, T.title, [], said(T.title, T.note, T.sig)); li++;
    });

    // 流程线：“关系”类是两份数据合到一起；其余是一段接一段
    const flow = [];
    if (right.length && left.length) {
      if (kind === "关系" && left.length > 1) flow.push({ from: left.filter((b) => b.k !== "bars").slice(0, 2).map((b) => b.letter), to: right[0].letter });
      else { for (let i = 0; i + 1 < left.length; i++) if (left[i].k === "steps") flow.push({ down: left[i].letter, to: left[i + 1].letter, t: str(arr(raw.how)[i] && arr(raw.how)[i].out) }); flow.push({ from: [left[left.length - 1].letter], to: right[0].letter }); }
    }
    const spec = { lang, names: gs.map((g) => g.name), auto: 1, clean: !!o.clean, cite: str(raw.cite), title: hue(md(raw.title)), sub: md(raw.sub), left, right, flow, foot: { useLabel: w.use, use: md(raw.use), careLabel: w.care, care: md(raw.care) } };
    if (!spec.title) warn.push("title"); if (!right.length) warn.push("tables");
    return { spec, items, warn, ask: arr(raw.ask).filter((q) => q && str(q.q)).slice(0, 4).map((q) => ({ q: str(q.q), a: str(q.a), page: pageOf(q.page) })), reuse: arr(raw.reuse).filter((q) => q && str(q.what)).slice(0, 6).map((q) => ({ k: str(q.k), what: str(q.what), how: str(q.how), page: pageOf(q.page) })) };
  }

  // 图上的位置（data-p）→ JSON 里的位置：版面里的“小字说明”在 JSON 里叫 note / foot / sig
  const json = (p) => p.replace(/^flow\.(\d+)\.t$/, "how.$1.out").replace(/^(how\.\d+)\.note$/, "$1.foot").replace(/^(tables\.\d+)\.note$/, "$1.sig").replace(/^(tables\.\d+\.rows\.\d+)\.sub$/, "$1.note").replace(/^((?:how|tables)\.\d+)\.sub$/, "$1.note");
  // 一处文字属于哪一条证据：往上找到最近的行 / 段
  const owner = (p, items) => { let q = json(p); while (q) { if (items.some((i) => i.path === q)) return q; const k = q.lastIndexOf("."); if (k < 0) return ""; q = q.slice(0, k); } return ""; };
  const get = (o, path) => path.split(".").reduce((a, k) => (a == null ? a : a[k]), o);
  // 给一个条件改名：别处按名字提到它的也跟着换，不然就对不上了
  const rename = (o, path, v) => { const old = str(get(o, path)); for (const [list, k] of [[o.how, "groups"], [o.tables, "cols"]]) for (const b of arr(list)) if (b && Array.isArray(b[k])) b[k] = b[k].map((q) => (typeof q === "string" && str(q) === old ? v : q)); };
  // 图上写的是哪种文字：看标题和副标题
  const langOf = (raw) => { const s = str(raw && raw.title) + str(raw && raw.sub); return /[\uac00-\ud7a3]/.test(s) ? "kr" : /[\u4e00-\u9fff]/.test(s) ? "zh" : /[a-z]{2}/i.test(s) ? "en" : ""; };
  const set = (o, path, v) => { if (/^groups\.\d+\.name$/.test(path)) rename(o, path, v); const ks = path.split("."), z = ks.pop(), t = ks.reduce((a, k) => (a[k] == null ? (a[k] = {}) : a[k]), o); t[z] = v; return o; };

  root.AtlasSpec = { from, get, set, json, owner, num, nice, pageOf, str, langOf };
})(typeof window !== "undefined" ? window : globalThis);

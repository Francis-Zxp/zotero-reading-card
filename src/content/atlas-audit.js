/* 框架图 · 第二遍：每个数是谁的。
   第一遍读论文时，数字常常抄得对、放错了列：把 A 办公室的结果写到 B 办公室下面，或者把“场景 × 条件”的行列写反。
   “这个数在不在原文”查不出这种错，所以画完再问一次，只问归属。论文全文还放在最前面，支持前缀缓存的服务这一遍很便宜。
   改数只收“同样几个数换位置”；改字只收标题和说明。其余的不动，列出来请人看。纯函数，不碰 Zotero。 */
(function (root) {
  "use strict";
  const arr = (v) => (Array.isArray(v) ? v : v == null ? [] : [v]);
  const str = (v) => (v == null || typeof v === "object" ? "" : String(v).trim());

  /* ---------- 行列写反了：能从形状看出来的，直接转过来 ---------- */
  // 三个条件、两个场景，v 该是 3 组、每组 2 个；写成 2 组、每组 3 个的就是反了。两边一样多的看不出来，留给第二遍
  function turn(raw) {
    const n0 = arr(raw && raw.groups).length;
    let k = 0;
    arr(raw && raw.tables).forEach((T) => {
      const n = arr(T && T.cols).length || n0;
      arr(T && T.rows).forEach((r) => {
        if (!r || !/^(?:bars|nums|corr)$/.test(r.k) || !Array.isArray(r.v)) return;
        const m = r.k === "corr" ? arr(r.x).length : arr(r.series).length;
        if (m < 2 || m === n || r.v.length !== m || !r.v.every((q) => Array.isArray(q) && q.length === n)) return;
        r.v = Array.from({ length: n }, (_, i) => r.v.map((q) => q[i]));
        k++;
      });
    });
    return k;
  }

  /* ---------- 小图里的尺寸：论文没写过的，画成不带数字的示意 ---------- */
  const LEN = { distance: "m", partition: "mm", ceiling: "m", room: "m" };
  function loose(raw, pages) {
    let k = 0;
    if (!arr(pages).length) return k;
    const see = (r, list) => {
      if (!r || r.k !== "scene") return;
      const own = arr(r.mine).map(str), all = list.map((q) => (q && typeof q === "object" ? str(q.value) : str(typeof q === "number" ? String(q) : q))).filter((q) => /\d/.test(q) && !/^#/.test(q) && !own.includes(q));
      const off = all.some((q) => { const area = /m\s?[²2]|平方米|㎡/.test(q); return !root.AtlasAsk.found(pages, area ? q.replace(/m\s?[²2]|㎡/g, "") : q, area ? "" : LEN[r.scene]); }); // 面积不按长度换算
      if (off && !r.sketch) k++;
      if (off) r.sketch = true;
      else delete r.sketch;
    };
    arr(raw && raw.how).forEach((b) => b && see(b, [b.v]));
    arr(raw && raw.tables).forEach((T) => arr(T && T.rows).forEach((r) => r && see(r, arr(r.v))));
    return k;
  }

  /* ---------- 第一问：这些数各是谁的 ----------
     不给它看现在放在哪一列：看着放错的表，它会跟着错。只给一堆数，让它从论文里说出主人，放到哪一列由程序来。 */
  const KIND = /^(?:bars|coef|nums|range|corr)$/;
  const rowsOf = (raw) => arr(raw && raw.tables).flatMap((T, t) => arr(T && T.rows).map((r, i) => ({ T, r, path: `tables.${t}.rows.${i}` })))
    .filter(({ T, r }) => r && KIND.test(r.k) && Array.isArray(r.v) && r.v.length > 1 && named(raw, T).length === r.v.length);
  // 这张表的每一列是哪个条件；列不是条件的（自己写了 name 的）不问
  const named = (raw, T) => {
    const gs = arr(raw && raw.groups), cols = arr(T && T.cols).length ? arr(T.cols) : gs.map((g) => g && g.id);
    const out = cols.map((c) => gs.find((g) => g && typeof c !== "object" && (str(g.id) === str(c) || str(g.name) === str(c))));
    return out.every(Boolean) ? out : [];
  };
  const show = (q) => (q && typeof q === "object" && !Array.isArray(q) ? str(q.val) || `${str(q.from)}–${str(q.to)}` : str(typeof q === "number" ? String(q) : q));
  const key = (q) => show(q).replace(/[−–]/g, "-").replace(/\s+/g, "").replace(/(?:\*+|n\.?s\.?)$/i, "").replace(/^(-?)\./, "$10.").replace(/^[-—]+$/, ""); // 画成“—”的就是没有
  function askWho(raw, head) {
    const list = rowsOf(raw).map(({ r, path }) => {
      const all = [...new Set(r.v.flatMap((q) => arr(q)).map(show).filter(Boolean))].sort(), se = arr(r.series).map(str).filter(Boolean);
      return { path, 量的是: [str(r.label), str(r.note)].filter(Boolean).join("，"), ...(se.length > 1 ? { 每组依次写: se } : r.k === "corr" ? { 每组依次写: arr(r.x).map(str) } : {}), 论文页码: str(arr(r.page).join(", ")), 这几个数: all };
    });
    if (!list.length) return "";
    const gs = arr(raw.groups).map((g) => ({ id: str(g.id), 是什么: [str(g.name), str(g.full), str(g.def)].filter(Boolean).join("，") }));
    return `${head}【要认的几组】\n${JSON.stringify(gs)}\n\n【要认的数】数字已经打乱，不代表顺序\n${JSON.stringify(list)}

照论文回答两件事，只看论文，不要猜：
1. 上面每一组，在论文里到底叫什么（如 Office A、HO、Group 2）？抄一句能证明的原文。
2. 每一行的那几个数，在论文里各是谁的？by 的键只写组名，照第 1 问里的叫法；那张表里换了叫法（如 Ours），论文写明了是哪一组，也写第 1 问的叫法。有“每组依次写”的，不要按场景分开，每组按那个顺序写一串，如 {"HO":["第一个场景的数","第二个场景的数"]}。论文里找不到主人的，那一行写 null。

只输出一份 JSON：
{"who":[{"id":"${gs[0] ? gs[0].id : "g1"}","quote":"论文原文一句","paper":"论文里的叫法"}],"rows":[{"path":"tables.0.rows.0","by":{"Office A":["7.55"],"Office B":["2.85"]}}]}`;
  }
  const slim = (s) => str(s).toLowerCase().replace(/[(（][^)）]*[)）]/g, "").replace(/[^\p{L}\p{N}]+/gu, "");
  // 同一组的几种叫法：Passage-Only (PO)、passage-only、PO
  const alias = (s) => {
    const w = str(s).replace(/[(（][^)）]*[)）]/g, " ").match(/[\p{L}\p{N}]+/gu) || [];
    return new Set([slim(s), ...[...str(s).matchAll(/[(（]([^)）]+)[)）]/g)].map((m) => slim(m[1])), w.length > 1 ? w.map((x) => x[0]).join("").toLowerCase() : ""].filter((x) => x.length > 1));
  };
  /* 收回来。只收“同样几个数换位置”；数对不上的一行不动，记下来请人看。
     known：确实问出了主人的几行，只有它们能拿去查标题；没问出来的写进 unsure，如实告诉人 */
  function place(raw, ans) {
    const S = root.AtlasSpec, fixes = [], doubts = [], who = {}, seen = new Set(), known = [];
    for (const w of arr(ans && ans.who)) {
      const id = str(w && w.id), paper = str(w && w.paper).slice(0, 60);
      if (id && paper && !seen.has(slim(paper))) {
        who[id] = { paper, quote: str(w.quote), page: S.pageOf(w.page) };
        seen.add(slim(paper));
      }
    }
    const said = new Map(arr(ans && ans.rows).filter((q) => q && q.by && typeof q.by === "object").map((q) => [str(q.path), q.by]));
    for (const { T, r, path } of rowsOf(raw)) {
      const by = said.get(path), gs = named(raw, T);
      if (!by || !gs.every((g) => who[str(g.id)])) continue;
      const names = Object.keys(by), its = gs.map((g) => alias(who[str(g.id)].paper)), at = gs.map((g, i) => {
        const w = slim(who[str(g.id)].paper), mine = [...its[i]].filter((a) => !its.some((o, j) => j !== i && o.has(a))), same = names.filter((n) => mine.some((a) => alias(n).has(a)));
        return names.find((n) => slim(n) === w) || (same.length === 1 && same[0]) || names.filter((n) => slim(n).length > 1 && (w.includes(slim(n)) || slim(n).includes(w))).sort((a, b) => b.length - a.length)[0];
      });
      if (at.some((n) => !n) || new Set(at).size < at.length) continue;
      const want = at.map((n) => (arr(by[n]).length ? arr(by[n]) : [""]).map(key)), was = r.v.map((q) => arr(q).map(key));
      if (want.every((q, i) => q.join("|") === was[i].join("|"))) {
        known.push(path);
        continue;
      }
      const line = names.map((n) => `${n} = ${arr(by[n]).map(show).join("、")}`);
      const left = was.flat(), pool = r.v.flatMap((q) => arr(q)), next = want.map((q) => q.map((k) => {
        const i = left.indexOf(k);
        if (i < 0) return undefined;
        left[i] = null;
        return pool[i];
      }));
      // 数一样多、一个不差，形状也一样，才换
      const ok = next.every((q, i) => q.length === was[i].length && q.every((x) => x !== undefined)) && left.every((k) => !k);
      const to = was.length === new Set(was.map((q) => q.join("|"))).size ? want.map((q) => was.findIndex((p) => p.join("|") === q.join("|"))) : [];
      const whole = to.length === gs.length && !to.includes(-1) && new Set(to).size === to.length; // 整列整列地换
      const tied = ["sig", "ns", "says"].filter((k) => Array.isArray(r[k]) && r[k].length); // 按列写的显著性和说明，要跟着数走；不是整列换的，分不出该跟谁
      if (!ok || (tied.length && !whole)) {
        if (want.flat().some(Boolean)) doubts.push({ path, label: str(r.label), said: line });
        continue;
      }
      const v = r.v.map((q, i) => (Array.isArray(q) ? next[i] : next[i][0]));
      fixes.push({ path, label: str(r.label), cols: gs.map((g) => str(g.name)), from: r.v, to: v, said: line });
      r.v = v;
      for (const k of tied) r[k] = to.map((i) => r[k][i] ?? (k === "ns" ? [] : ""));
      known.push(path);
    }
    const unsure = rowsOf(raw).filter(({ path }) => !known.includes(path) && !doubts.some((d) => d.path === path)).map(({ r }) => str(r.label));
    return { fixes, doubts, who, known, unsure };
  }

  /* ---------- 第二问：话和数对不对得上（不用再读论文，很短） ---------- */
  const TEXT = /^(?:title|sub|use|care|tables\.\d+\.(?:title|note|sig)|tables\.\d+\.rows\.\d+\.note|groups\.\d+\.def)$/;
  function lines(raw) {
    const out = [], add = (path, v) => typeof v === "string" && v.trim() && out.push([path, v]);
    ["title", "sub", "use", "care"].forEach((k) => add(k, raw[k]));
    arr(raw.tables).forEach((T, t) => T && ["title", "note", "sig"].forEach((k) => add(`tables.${t}.${k}`, T[k])));
    arr(raw.ask).forEach((q, i) => q && str(q.q) && add(`ask.${i}`, `${str(q.q)} ${str(q.a)}`));
    return out;
  }
  function askSay(raw, known) {
    const name = (g) => str(g.name);
    const list = rowsOf(raw).filter(({ path }) => !known || known.includes(path)).map(({ T, r }) => `${[str(r.label), str(r.note)].filter(Boolean).join("，")}：` + named(raw, T).map((g, i) => {
      const se = r.k === "corr" ? arr(r.x) : arr(r.series), sig = str(arr(r.sig)[i]);
      return `${name(g)} ${arr(r.v[i]).map((q, j) => (str(se[j]) ? str(se[j]) + " " : "") + show(q)).join("，")}${sig ? `（${/^n\.?s/i.test(sig) ? "不显著" : "显著 " + sig}）` : ""}`;
    }).join("；"));
    if (!list.length) return "";
    return `【数】以这些为准，都已经和论文对过
${list.join("\n")}

【话】
${lines(raw).map(([p, v]) => `${p}：${v}`).join("\n")}

【代号】${arr(raw.groups).map((g) => `${str(g.id)} = ${name(g)}`).join("；")}。话里 {代号:文字} 的写法只是给文字上色。

这些话是在数放错列的时候写的，很可能说反了。一句一句查：凡是说“谁多谁少、谁更明显、谁轻一些、哪一组显著”的，都到【数】里找出相关的那一行，把数抄下来比一比，再下结论。
“更明显、影响更大”看系数的绝对值：甲 −0.3、乙 −0.9，更明显的是乙。没有比较的话、【数】里找不到相关那一行的话，不用查，ok 写 true。
只有和数字正好相反的才算错；说得不全、换了说法的不算错。错了的给出改好的整句：把说反的组名（连同代号）换对，别的字不动。
只输出一份 JSON，标点用半角：
{"check":[{"path":"title","话里说更明显的是":"甲","抄下来的数":"甲 −0.3，乙 −0.9","数字上是":"乙","ok":false}],"text":[{"path":"title","to":"改好的整句"}]}
没有错的，text 写 []。ask 开头的只在 check 里说对不对，不用改。`;
  }
  // 改的地方提到了某一组的名字才收：顺手润色的、改数字的都不要
  function about(raw, a, b) {
    let i = 0, x = a.length, y = b.length;
    while (i < x && i < y && a[i] === b[i]) i++;
    while (x > i && y > i && a[x - 1] === b[y - 1]) x--, y--;
    const cut = a.slice(Math.max(0, i - 1), x + 1) + "\n" + b.slice(Math.max(0, i - 1), y + 1);
    return arr(raw.groups).some((g) => [g.name, g.full].map(str).filter(Boolean).some((n) => {
      const w = /[a-z]{2}/i.test(n) ? n.split(/\s+/).filter((q) => q.length > 1) : Array.from({ length: Math.max(1, n.length - 1) }, (_, k) => n.slice(k, k + 2));
      return w.some((q) => cut.toLowerCase().includes(q.toLowerCase()));
    }));
  }
  function say(raw, ans) {
    const S = root.AtlasSpec, fixes = [];
    const bad = new Set(arr(ans && ans.check).filter((q) => q && q.ok === false).map((q) => str(q.path)));
    for (const q of arr(ans && ans.text)) {
      const path = str(q && q.path), to = str(q && q.to).replace(new RegExp("^" + path.replace(/\./g, "\\.") + "\\s*[:：]\\s*"), ""), was = TEXT.test(path) ? S.get(raw, path) : null;
      if (typeof was !== "string" || !to || to === was || !bad.has(path) || Math.abs(to.length - was.length) > Math.max(12, was.length * 0.4) || !about(raw, was, to)) continue;
      fixes.push({ path, from: was, to });
      S.set(raw, path, to);
    }
    // 追问的前提就说反了，答的也跟着错：整条不要
    const off = arr(raw.ask).filter((q, i) => bad.has("ask." + i));
    if (off.length && off.length < raw.ask.length) {
      off.forEach((q) => fixes.push({ path: "ask", from: str(q.q), to: "" }));
      raw.ask = raw.ask.filter((q) => !off.includes(q));
    }
    return { fixes };
  }

  root.AtlasAudit = { turn, loose, askWho, place, askSay, say };
})(typeof window !== "undefined" ? window : globalThis);

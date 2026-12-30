/* 把中文一句一句对回原文。
   旧稿每段只记了开头几个英文词；页面上又可能盖着一层译文。两样都靠这里：稿子一个字不改，只补上每句说的是原文哪一句。
   中文是顺着原文写的，所以从头到尾挑一条总分最高的路（不是一句一句单独挑最像的）。先在本机对，马上能亮；接好文字模型的，再请它按编号对一遍。 */
Object.assign(RCListen, {
  /* ---- 认得出的记号：数字、人名、缩写 ---- */
  COUNT: { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, hundred: 100, first: 1, second: 2, third: 3, fourth: 4, fifth: 5, firstly: 1, secondly: 2, thirdly: 3, both: 2, double: 2, doubled: 2, twice: 2, twofold: 2, pair: 2, half: 0.5 },
  // “四万二千七百六十四”“二零零零”“二十六点六” → 数
  zhNum(t) {
    const D = "零一二三四五六七八九", at = (c) => (c === "〇" ? 0 : c === "两" ? 2 : D.indexOf(c)), [a, b] = t.split("点"), tail = b ? "." + [...b].map(at).join("") : "";
    if (![...a].some((c) => "十百千万亿".includes(c))) return +([...a].map(at).join("") + tail);
    let all = 0, part = 0, n = 0;
    for (const c of a) {
      const d = at(c), u = { 十: 10, 百: 100, 千: 1000 }[c], big = { 万: 1e4, 亿: 1e8 }[c];
      if (d >= 0) n = d;
      else if (u) { part += (n || 1) * u; n = 0; } else if (big) { all = (all + part + n) * big; part = n = 0; }
    }
    return +(all + part + n + tail);
  },
  // 一句话 → { 数 → 分量 }。一位的数到处都有，只算一点点
  figures(t, zh) {
    const out = new Map(), put = (n, w) => { if (Number.isFinite(n)) out.set(n, Math.max(out.get(n) || 0, w)); }, size = (s) => (s.length > 3 ? 3 : s.length > 1 ? 2 : 0.6);
    for (const m of t.matchAll(/\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d*\.\d+|\d+/g)) { const s = m[0].replace(/,/g, ""); put(+s, size(s.replace(".", ""))); }
    if (zh) for (const m of t.matchAll(/[零〇一二三四五六七八九十百千万亿两]+(?:点[零〇一二三四五六七八九]+)?/g)) { const s = m[0]; if (/^[一千万亿百]$/.test(s) || (/^十$/.test(s) && /[分足]/.test(t[m.index + 1] || ""))) continue; put(this.zhNum(s), s === "两" || s.length === 1 ? 0.5 : size(s)); }
    else for (const m of t.toLowerCase().matchAll(/[a-z]+/g)) if (Object.hasOwn(this.COUNT, m[0])) put(this.COUNT[m[0]], 0.5);
    return out;
  },
  // “表 5”“图三”↔ Table 5、Fig. 3。图题和表自己（own）比正文里提到一句的分量重
  charts(t, zh) {
    const out = new Map(), D = "零一二三四五六七八九十";
    if (zh) for (const m of t.matchAll(/([图表])\s*(\d{1,2}|[一二三四五六七八九十])/g)) out.set((m[1] === "图" ? "f" : "t") + (D.indexOf(m[2]) > 0 ? D.indexOf(m[2]) : m[2]), 6);
    else for (const m of t.normalize("NFKC").matchAll(/(?:\b(fig(?:ure|s)?)\.?|[図圖图]|그림|\btables?\.?|(?<![代发發発图圖図])表|(?<![가-힣])표)\s*(\d{1,2})(?!\d)/gi)) { const k = (/^(?:f|[図圖图]|그림)/i.test(m[0]) ? "f" : "t") + +m[2]; if (!out.has(k)) out.set(k, m.index < 3 ? 6 : 1.2); }
    return out;
  },
  latin: (t) => new Set((t.normalize("NFKC").match(/[A-Za-z][A-Za-z\d]*(?:[-’'][A-Za-z\d]+)*/g) || []).map((x) => x.toLowerCase()).filter((x) => x.length > 1)),
  // 两字一组，标点和字母不算
  pairs(t) {
    const out = new Set();
    for (const m of t.replace(/〔[^〕]*〕/g, "").matchAll(/[\u4e00-\u9fff]+/g)) for (let k = 0; k + 1 < m[0].length; k++) out.add(m[0].slice(k, k + 2));
    return out;
  },

  /* ---- 一句中文和一句原文有多像 ---- 点回答里的页码（cite.js）也用它 */
  zhSigns(s) { const t = s.replace(/〔[^〕]*〕/g, ""); return { fig: this.charts(t, true), num: this.figures(t, true), abc: this.latin(t), two: this.pairs(t), t }; },
  // to：这一句的译文，有就更准。原文本来就是中文的，字面直接能比
  enSigns(t, to = "", words = null) { return { fig: this.charts(t), num: this.figures(t), abc: this.latin(t), two: this.pairs((to || "") + (/[\u4e00-\u9fff]/.test(t) ? " " + t : "")), say: words ? words(t) : [] }; },
  // 越少见的记号越说明问题；all：少见不少见，跟哪些句子比（只看一页的时候跟全文比）。回 (第几句中文, 第几句原文) => 几分
  likeness(A, B, all = B) {
    const count = (list, key) => { const c = new Map(); for (const x of list) for (const k of x[key].keys()) c.set(k, (c.get(k) || 0) + 1); return (k) => Math.log((list.length + 1) / ((c.get(k) || 0) + 0.5)); };
    const rare = count(all, "abc"), odd = count(all, "num"), dA = count(A, "two"), dB = count(all, "two"), big = Math.log(all.length + 1), idf = (k) => Math.max(0.1, (dA(k) + dB(k)) / 2), mass = ({ two }) => { let s = 0; for (const k of two) s += idf(k) ** 2; return Math.sqrt(s) || 1; }, ma = A.map(mass), mb = B.map(mass), has = (a, r) => (r.length === 2 ? a.two.has(r) : a.t.includes(r));
    return (i, j) => {
      const a = A[i], b = B[j];
      let s = 0;
      for (const k of a.fig.keys()) if (b.fig.has(k)) s += b.fig.get(k);
      for (const k of a.abc) if (b.abc.has(k)) s += Math.min(3, rare(k));
      for (const [k, w] of a.num) if (b.num.has(k)) s += w * Math.min(1, odd(k) / big); else if (w > 1) s -= 0.5;
      if (b.two.size) { let c = 0; for (const k of a.two) if (b.two.has(k)) c += idf(k) ** 2; s += (9 * c) / (ma[i] * mb[j]); }
      for (const [w, list] of b.say) if (list.some((r) => has(a, r))) s += w;
      return s;
    };
  },

  /* ---- 一串中文句子对一串原文。zh、en 都是字符串数组。
     to[j]：原文第 j 句的译文，有就更准。box(i) → [a, b]：第 i 句大概在原文第 a 到第 b 句之间（不含 b）。head：每段第一句从哪一句起。words(en)：查小词典。loose(j)：图、表排在哪里不一定，不按顺序罚。
     回 [{ j, p, by, side, s, more }]：对到第几句、有几成把握、差一句以内有几成把握、最可能的邻句、字面有多像、还说到的另外几句 ---- */
  match(zh, en, o) { for (const g = this.matching(zh, en, o); ; ) { const r = g.next(); if (r.done) return r.value; } },
  // 同一件事，十毫秒一小段地做，界面不卡。still() 回 false 就不做了
  async matchSlow(zh, en, o, still = () => true) {
    let t = Date.now();
    for (const g = this.matching(zh, en, o); ; ) {
      const r = g.next();
      if (r.done) return r.value;
      if (Date.now() - t > 10) { await Zotero.Promise.delay(0); if (!still()) return null; t = Date.now(); }
    }
  },
  *matching(zh, en, { to = [], box = () => [0, en.length], head = new Map(), words = null, loose = () => false } = {}) {
    const m = zh.length, n = en.length, OUT = 8;
    if (!m || !n) return zh.map(() => ({ j: -1, p: 0, by: 0, more: [] }));
    const A = zh.map((t) => this.zhSigns(t)), B = [];
    for (const [j, t] of en.entries()) { B.push(this.enSigns(t, to[j], words)); if (j % 16 === 15) yield; }
    const like = this.likeness(A, B);
    // 每句只看它那一段附近的原文
    const span = zh.map((_, i) => { const [a, b] = box(i); return [Math.max(0, Math.min(n - 1, a - OUT)), Math.min(n, Math.max(1, b + OUT)), a, b]; });
    const L = [];
    for (let i = 0; i < m; i++) { const [a, z] = span[i], row = new Float64Array(z - a); for (let j = a; j < z; j++) row[j - a] = like(i, j); L.push(row); if (i % 4 === 3) yield; }
    // 从上一句走到这一句：留在原处、往下一句最自然；跳过几句要罚，往回退罚得更重
    const go = (d) => (d === 0 ? -0.7 : d === 1 ? -0.3 : d > 0 ? -0.5 - 0.75 * Math.min(d - 1, 8) - 0.15 * Math.max(0, d - 9) : -2.2 - 1.1 * -d), lse = (list) => { let x = -Infinity, s = 0; for (const v of list) if (v > x) x = v; if (x === -Infinity) return x; for (const v of list) s += Math.exp(v - x); return x + Math.log(s); };
    const free = en.map((_, j) => loose(j)), hop = (d, j, k) => (free[j] !== free[k] && Math.abs(d) > 1 ? Math.max(go(d), -1.8) : go(d));
    const walk = function* (extra) {
      const S = L.map((row, i) => { const [a, , lo, hi] = span[i]; return row.map((x, k) => { const j = a + k, far = j < lo ? lo - j : j >= hi ? j - hi + 1 : 0; return x + (extra ? extra(i, j) : 0) - (free[j] ? Math.min(2, far * 0.4) : far * 1.6) + (head.get(i) === j ? 2.5 : 0); }); });
      const F = [S[0].map((x, k) => x - 0.25 * Math.min(12, Math.max(0, span[0][0] + k - span[0][2])))], V = [F[0].slice()], back = [null];
      for (let i = 1; i < m; i++) {
        const [a, z] = span[i], [a0, z0] = span[i - 1], f = new Float64Array(z - a), v = new Float64Array(z - a), b = new Int32Array(z - a), P = F[i - 1], Q = V[i - 1], buf = new Array(z0 - a0);
        for (let j = a; j < z; j++) {
          let best = -Infinity, at = a0;
          for (let k = a0; k < z0; k++) { const g = hop(j - k, j, k), x = Q[k - a0] + g; buf[k - a0] = P[k - a0] + g; if (x > best) { best = x; at = k; } }
          f[j - a] = lse(buf) + S[i][j - a]; v[j - a] = best + S[i][j - a]; b[j - a] = at;
        }
        F.push(f); V.push(v); back.push(b);
        if (i % 16 === 15) yield;
      }
      const all = lse(F[m - 1]), out = new Array(m);
      let G = new Float64Array(F[m - 1].length), j = span[m - 1][0] + V[m - 1].reduce((x, y, k, l) => (y > l[x] ? k : x), 0);
      for (let i = m - 1; i >= 0; i--) {
        const [a, z] = span[i], sure = (k) => (k >= a && k < z ? Math.exp(F[i][k - a] + G[k - a] - all) : 0);
        out[i] = { j, p: Math.min(1, sure(j)), by: Math.min(1, sure(j - 1) + sure(j) + sure(j + 1)), s: L[i][j - a], more: [], side: sure(j - 1) > sure(j + 1) ? j - 1 : j + 1 };
        if (!i) break;
        const [a0, z0] = span[i - 1], g = new Float64Array(z0 - a0), buf = new Array(z - a);
        for (let k = a0; k < z0; k++) { for (let q = a; q < z; q++) buf[q - a] = hop(q - k, q, k) + S[i][q - a] + G[q - a]; g[k - a0] = lse(buf); }
        G = g;
        j = back[i][j - a];
        if (i % 16 === 0) yield;
      }
      return out;
    };
    let out = yield* walk();
    // 第一遍有把握的那些，教会它这篇论文自己的说法（workspace 在这里叫“工位”），再走一遍
    const know = out.map((x, i) => [x, i]).filter(([x]) => x.p > 0.8);
    if (know.length > 11) {
      const W = en.map((t) => new Set(t.toLowerCase().match(/[a-z]{4,}/g)?.map((x) => x.replace(/(?:ies|ied)$/, "y").replace(/(?:ing|ed|es|s)$/, "")))), pair = new Map(), cw = new Map(), cg = new Map(), up = (M, k) => M.set(k, (M.get(k) || 0) + 1);
      for (const [x, i] of know) { for (const w of W[x.j]) up(cw, w); for (const g of A[i].two) { up(cg, g); for (const w of W[x.j]) up(pair, w + g); } }
      const N = know.length, tie = new Map();
      for (const [k, c] of pair) { const w = k.slice(0, -2), g = k.slice(-2), a = cw.get(w), b = cg.get(g), d = (2 * c) / (a + b); if (c > 1 && d > 0.45) (tie.get(w) || tie.set(w, []).get(w)).push([g, d * Math.log((N + 1) / Math.min(a, b))]); }
      yield;
      out = yield* walk((i, j) => { let s = 0; for (const w of W[j]) { let x = 0; for (const [g, v] of tie.get(w) || []) if (v > x && A[i].two.has(g)) x = v; s += x; } return Math.min(5, 0.7 * s); });
    }
    // 旁边没人认领的那一句，和它也像：一起亮
    const taken = new Set(out.map((x) => x.j)), at = (i, j) => (j >= span[i][0] && j < span[i][1] ? L[i][j - span[i][0]] : -9);
    out.forEach((x, i) => { for (const d of [1, -1]) { const k = x.j + d; if (k >= 0 && k < n && !taken.has(k)) { const s = at(i, k); if (s > 2 && s > 0.55 * x.s) { x.more.push(k); taken.add(k); } } } });
    return out;
  },

  /* ---- 小词典（content/lexicon.txt，取自 ECDICT，MIT，全文在 licenses.txt）：六千来个常用词，各有几个中文说法。只用来判断像不像，不给人看 ---- */
  lexicon(text) {
    return new Map(text.split("\n").map((l) => { const [w, ...zh] = l.split(" "); return [w, zh]; }));
  },
  // 查不到就把词尾去掉再查：studies → study，occupants → occupant
  ENDS: [[/ies$/, "y"], [/ied$/, "y"], [/(?:es|ed|ing|s)$/, ""], [/(?:ed|ing|er|est)$/, "e"], [/([a-z])\1(?:ed|ing|er)$/, "$1"], [/ally$/, "al"], [/ly$/, ""], [/ily$/, "y"], [/ness$/, ""], [/ation$/, "e"], [/ion$/, ""], [/ion$/, "e"], [/ment$/, ""], [/ity$/, ""], [/ity$/, "e"], [/ility$/, "le"], [/ability$/, "able"], [/our$/, "or"], [/isation$/, "ization"], [/ise$/, "ize"], [/ised$/, "ize"]],
  stem(D, w) {
    if (D.has(w)) return w;
    for (const [re, to] of this.ENDS) if (re.test(w)) { const r = w.replace(re, to); if (D.has(r)) return r; }
    return "";
  },
  // 这几句原文里的词，各值几分、中文怎么说：越少见的词越值钱，长句子里的每个词都便宜一点
  wordsOf(D, en) {
    const per = en.map((t) => new Set((t.toLowerCase().match(/[a-z]{3,}/g) || []).map((x) => this.stem(D, x)).filter(Boolean))), df = new Map(), by = new Map();
    for (const s of per) for (const w of s) df.set(w, (df.get(w) || 0) + 1);
    en.forEach((t, j) => { const all = [...per[j]].map((w) => [Math.log((en.length + 1) / (df.get(w) + 0.5)), D.get(w)]), sum = all.reduce((n, x) => n + x[0], 0) || 1; by.set(t, all.map(([w, zh]) => [w * (8 / (sum + 14)), zh])); });
    return (t) => by.get(t) || [];
  },

  // 旧稿每段记着开头几个英文词：它们落在哪一句。units 里连小标题一起给，回的是编了号的那些里排第几。
  // 话说到一半换了页，那几个词会隔着脚注断成两截：整串找不到，就拿头一截、尾一截去找
  starts(paras, units) {
    const N = (t) => String(t || "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, ""), at = [], no = [];
    let all = "", n = 0;
    for (const u of units) { at.push(all.length); all += N(u.text); no.push(n); if (u.id) n++; }
    const unit = (x) => at.findLastIndex((v) => v <= x), page = (k) => units[k].segs?.[0]?.p ?? units[k].i;
    let last = 0;
    return paras.map((p) => {
      const w = N(p.lead);
      let best = -1, far = Infinity;
      for (const q of [w, w.slice(0, 16), w.slice(-16), w.slice(-11)]) {
        if (best >= 0 || q.length < 6) break;
        for (let x = all.indexOf(q); x >= 0; x = all.indexOf(q, x + 1)) {
          const a = unit(x), b = unit(x + q.length - 1), k = b > a && at[b] - x < q.length / 2 ? b : a, d = Math.abs(page(k) - p.i) * 40 + Math.abs(k - last) / 10;
          if (d < far) { far = d; best = k; }
        }
      }
      if (best < 0 || far > 120) return -1; // 隔了三页以上的，多半是别处同样的几个词
      last = best;
      return Math.min(no[best], n - 1);
    });
  },
  // 讲解稿是顺着原文写的：各段的开头只该往后走。留下最长的那一串，其余的当没找到
  rising(s) {
    const best = [];
    let top = -1;
    s.forEach((v, k) => {
      if (v < 0) return;
      best[k] = { n: 1, from: -1 };
      for (let j = 0; j < k; j++) if (s[j] >= 0 && s[j] <= v && best[j].n >= best[k].n) best[k] = { n: best[j].n + 1, from: j };
      if (top < 0 || best[k].n > best[top].n) top = k;
    });
    const keep = new Set();
    for (let k = top; k >= 0; k = best[k].from) keep.add(k);
    return s.map((v, k) => (keep.has(k) ? v : -1));
  },
  // 每段大概占原文的哪几句：从自己的开头，到后面第一段更靠后的开头。两个人聊天会先说后面的，不要求往后走
  windows(paras, units, talk) {
    const found = this.starts(paras, units), s = talk ? found : this.rising(found), list = units.filter((u) => u.id), all = list.length, page = (u) => u.segs?.[0]?.p ?? u.i;
    if (s.every((a) => a < 0)) return paras.map((p) => { // 双人导读只记了第几页
      const a = list.findIndex((u) => page(u) >= p.i), b = list.findIndex((u) => page(u) > p.i), from = a < 0 ? all - 1 : a;
      return { a: from, b: Math.max(from + 1, b < 0 ? all : b), sure: false };
    });
    let from = 0;
    return s.map((a, k) => {
      if (a >= 0) from = a;
      const b = s.slice(k + 1).find((x) => x > from);
      return { a: from, b: b ?? all, sure: a >= 0 };
    });
  },

  /* ---- 一段原文和它的译文：两边都断成句子，一句一句配上。机器翻译九成五的段落句数一样；不一样的（两句并成一句、句号认错了）也用上面那条路。
     pieces：这一段里的几句原文；text：译文。回每句原文对着译文的哪几截 [[起, 止], …] ---- */
  parts(text) {
    let a = 0;
    return this.ends(text).map((b) => { const from = a + /^\s*/.exec(text.slice(a, b))[0].length; a = b; return [from, b]; }).filter(([x, y]) => /[\p{L}\p{N}]/u.test(text.slice(x, y)));
  },
  weave(pieces, text, words) {
    const say = this.parts(text), out = pieces.map(() => []);
    if (!say.length || !pieces.length) return out;
    if (say.length === pieces.length) return say.map((x) => [x]);
    if (pieces.length === 1) return [[[say[0][0], say.at(-1)[1]]]];
    if (say.length === 1) return pieces.map(() => say);
    // 句数不一样：两边都按长短摊开，再看数字、人名
    const zh = say.map(([a, b]) => text.slice(a, b)), all = pieces.reduce((n, x) => n + x.length, 0), len = zh.reduce((n, x) => n + x.length, 0), at = [];
    let sum = 0;
    for (const x of pieces) { at.push(sum / all); sum += x.length; }
    let done = 0;
    const boxes = zh.map((x) => { const f = done / len; done += x.length; let k = at.findLastIndex((v) => v <= f + 0.02); k = Math.max(0, k); return [Math.max(0, k - 1), Math.min(pieces.length, k + 2)]; });
    this.match(zh, pieces, { words, box: (i) => boxes[i], head: new Map([[0, 0], [zh.length - 1, pieces.length - 1]]) }).forEach((x, i) => { for (const j of [x.j, ...x.more]) out[j].push(say[i]); });
    // 没人对着的那句原文，多半并进了旁边那句
    out.forEach((x, j) => { if (!x.length) out[j] = out[j - 1]?.length ? [out[j - 1].at(-1)] : (out.slice(j).find((y) => y.length) || []).slice(0, 1); });
    return out.map((x) => x.sort((a, b) => a[0] - b[0]));
  },
  /* 译文插件是照着坏字译的，译文里丢了的、认错的符号，照改好的原文补上：“M 5 23.07”“3608 视野”；等号印成 ¼ 的，译成了“1/4”；“（□0.5）”译成“（0.5）”，−0.5 分就念成了 0.5 分。
     没译完时它附在后面的一句提示，不是译文。回 [译文, 译完了没有] */
  retold(b, text, fix) {
    const all = (fix ? fix(b.translated) : b.translated).trimEnd();
    let s = all.replace(/\s*(?:>\s*)?(?:回答已达到 ?max_tokens ?上限|(?:The )?answer was cut off at the max-tokens limit)[^\n]*/g, "").trimEnd();
    const whole = s === all;
    if (fix && text !== b.original) {
      const quarter = /(?<![\d/⁄])1\s?[/⁄]\s?4(?!\d)|¼|quarter/i;
      if (b.original.includes("¼") && !quarter.test(text)) s = s.replace(/\s?(?:¼|(?<![\d/⁄.])1\s?[/⁄]\s?4(?![\d/⁄]|\.\d)|(?<![\d/⁄.])1[/⁄]4(?=0?\.\d))\s?/g, " = ");
      s = s.replace(/(\.?\d[\d.,]*)\s?e\s?(?=(\.?\d[\d.,]*\d|\d))/g, (m, x, y) => (text.includes(x + "–" + y) ? x + "–" : m));
      s = this.resign(s, text).replace(/(?<=\d°)\s?[个处](?=\p{L})/gu, ""); // “3608 个等视域”
    }
    return [s, whole];
  },
  // 两边的数按先后一个个对，对上了的，译文里的正负号照原文
  resign(zh, en) {
    const list = (s) => [...s.matchAll(/(?<![\d.,])(?:\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?|\.\d+)/g)].map((m) => {
      const x = /([+＋−±×x–-])\s?$/.exec(s.slice(Math.max(0, m.index - 3), m.index)), was = x ? s.slice(0, m.index - x[0].length) : "";
      const on = !!x && (/(?:^|[^\p{L}\p{N}%％°)）\]】.\s]|[\u4e00-\u9fff])\s*$/u.test(was) || (x[0].length === 1 && /[\p{L}.]\s+$/u.test(was)));
      return { v: parseFloat(m[0].replace(/,/g, "")), sign: on ? x[1].replace(/[–-]/, "−").replace("＋", "+").replace("×", "x") : "", at: on ? was.length : m.index, to: m.index };
    });
    const A = list(zh), B = list(en), T = Array.from({ length: A.length + 1 }, () => new Uint16Array(B.length + 1));
    if (!B.some((y) => y.sign)) return zh;
    for (let i = A.length - 1; i >= 0; i--) for (let j = B.length - 1; j >= 0; j--) T[i][j] = A[i].v === B[j].v ? T[i + 1][j + 1] + 1 : Math.max(T[i + 1][j], T[i][j + 1]);
    let out = "", at = 0;
    for (let i = 0, j = 0; i < A.length && j < B.length; ) {
      if (A[i].v !== B[j].v) { if (T[i + 1][j] >= T[i][j + 1]) i++; else j++; continue; }
      const x = A[i++], want = B[j++].sign, was = zh.slice(0, x.at), put = want === "−" ? (x.sign === "−" || /[降减负低少][了到至为]?\s*$/.test(was) ? "" : "−") : want === "+" ? (/[±x]/.test(x.sign) ? "+" : "") : want === "±" && !x.sign && /\d\s*$/.test(was) ? "± " : "";
      if (put) { out += zh.slice(at, x.at) + put; at = x.to; }
    }
    return out + zh.slice(at);
  },
  // 没译完的那一块：前几句一句对一句，断在半截的那句不要
  soFar(pieces, text) {
    const had = this.parts(text), n = had.length - (/[。！？；.!?;][”’"'」』）)\]]*$/.test(text) ? 0 : 1);
    return pieces.map((_, i) => (i < n ? [had[i]] : []));
  },
  // 译文插件（Zotero Prism）存在电脑上的整篇译文 → 每句原文的译文。pages：[[第几页, [{ original, translated }…]]…]；fix：这一篇换坏字的办法。
  // 回的单子上还有一份 from：每句译文是哪一页、哪一块、从第几个字起的，两句是不是合着译的，看它就知道
  paired(units, pages, fix) {
    const bare = (s) => s.replace(/(?:\s*[\[(]\d{1,3}(?:\s?[,，–-]\s?\d{1,3})*[\])]|(?<=[^\d\s][.!?。]|[!?。])\d{1,3}(?:[,–-]\d{1,3})*)\s*$/, ""); // 句末的文献编号，两边取字的办法不一样，有时一边有、一边没有。“0.75”的 75 不算
    // 只剩字母和数字时，“15%”和“1.5%”是一样的：数字单独比。回 1：两边的数字对得上（有一边多出几个也行）
    const figures = (s) => (bare(s).normalize("NFKC").replace(/(\d)\s?\.\s?(?=\d)/g, "$1.").match(/\d+(?:[.,]\d+)*\s?%?/g) || []).map((x) => x.replace(/\s/g, "")).join("|"), agree = (a, b) => a === b || `|${a}|`.includes(`|${b}|`) || `|${b}|`.includes(`|${a}|`);
    const to = units.map(() => ""), from = units.map(() => []), counts = units.map((u) => figures(u.text)), all = units.map((u) => this.forms(bare(u.text))), signs = units.map((u) => this.signsOf(u.text)), full = units.map((u, k) => (bare(u.text) === u.text ? all[k] : this.forms(u.text)));
    const open = [], reach = new Map(); // open：到了一块的末尾还没说完的那几句；reach：那几句已经配到第几个字
    for (const [p, blocks] of pages) {
      const near = units.map((u, k) => k).filter((k) => units[k].segs ? units[k].segs.some((s) => s.p === p) : units[k].src?.some((s) => s.p === p) || units[k].i === p);
      (blocks || []).forEach((b, no) => {
        if (!b?.original || !b.translated || b.translated === b.original) return;
        const text = fix ? fix(b.original) : b.original, pieces = this.parts(text).map(([x, y]) => text.slice(x, y)), [told, whole] = this.retold(b, text, fix), say = whole ? this.weave(pieces, told) : this.soFar(pieces, told);
        pieces.forEach((t, n) => {
          const W = this.forms(bare(t)), X = bare(t) === t ? W : this.forms(t), g = this.signsOf(t), c = figures(t), like = (f) => (k) => all[k].some((x, i) => f(x, W[i]));
          // 几句都像：正负号相反的最靠后，再挑数字对得上的，再挑连末尾的编号都一样的（“式 (1)”“式 (2)”），再挑还没配过的，再挑符号一个不少的，再挑连字也一个不差的
          const pick = (on) => { let best, top = -1; for (const k of near) if (on(k)) { const fit = this.signFit(signs[k], g), r = (fit ? 32 : 0) + (agree(counts[k], c) ? 16 : 0) + (full[k].some((x, i) => x === X[i]) ? 8 : 0) + (to[k] ? 0 : 4) + (fit > 1 ? 2 : 0) + (all[k][0].includes(W[0]) || W[0].includes(all[k][0]) ? 1 : 0); if (r > top) [best, top] = [k, r]; } return best; };
          // 很短的（“It differs.”）要整句一样才算，不然小标题“The effects”会配到开头几个字相同的正文里去。短的半句要在那一句的头上或末尾：表注里的“workspace.”不算正文
          // 下一块开头剩下的几个字（“20%.”“= 0.89).”）：是上一块没说完的那句的末尾
          const own = !say[n].some(([x]) => say[n + 1]?.some(([y]) => x === y)), over = /[.!?。！？]["”’')）\]]*\s*$/.test(t), again = !n && pieces.length === 1 && W[0] && W[0].length < 24 && !(over && open.some((j) => all[j].some((x, i) => W[i] && x.endsWith(W[i]) && reach.get(j)?.[i] === x.length - W[i].length))) && blocks.slice(no + 1, no + 3).some((z) => { const f = z?.original && z.translated ? this.forms(z.original)[0] : ""; return f.length > W[0].length && f.startsWith(W[0]); }); // 单独一块的“Figure 1”，下一块又从“Figure 1, …”说起
          const end = !n && own && !again && W[0] && W[0].length < 24 ? open.find((j) => all[j].some((x, i) => W[i] && ((x.endsWith(W[i]) && /[.!?。！？]["”’')）\]]*\s*$/.test(t)) || x.startsWith(W[i], reach.get(j)?.[i] ?? 1e9)))) : undefined;
          const k = end ?? (W[2].length < 9 ? (W[0].length > 8 && W[1].length > 4 ? pick(like((x, y) => x === y)) : undefined)
            : pick(like((x, y) => (W[0].length < 24 ? x.startsWith(y) || x.endsWith(y) : x.includes(y)))) ?? pick((k) => all[k][2].length > 11 && like((x, y) => y.includes(x))(k)) ?? pick((k) => W[0].length > 23 && [1, 2, 3].some((i) => all[k][i].includes(W[i].slice(0, 40)) || all[k][i].includes(W[i].slice(-40)))));
          if (open.includes(k) && all[k].some((x, i) => W[i] && x.endsWith(W[i]))) open.splice(open.indexOf(k), 1); // 说完了
          if (k !== undefined) reach.set(k, all[k].map((x, i) => { const at = W[i] ? x.indexOf(W[i], reach.get(k)?.[i] ?? 0) : -1; return at < 0 ? 1e9 : at + W[i].length; }));
          if (k !== undefined && n === pieces.length - 1 && !/[.!?。！？]["”’')）\]]*\s*$/.test(t)) { open.unshift(k); open.length = Math.min(open.length, 3); }
          if (k !== undefined) for (const [x, y] of say[n]) { const at = [p, no, x].join(); if (!from[k].includes(at)) { from[k].push(at); to[k] += told.slice(x, y).trim(); } }
        });
      });
    }
    return Object.assign(to, { from });
  },
});

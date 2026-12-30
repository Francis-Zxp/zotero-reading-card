/* 论文上盖着一层译文时，光落在看得见的那句中文上。
   翻译插件（Zotero Prism）不改 PDF，它在每一页上面铺一层字，一段一块，把英文盖住。照英文的位置画光，看上去就全是错的。
   英文的位置照旧先算好：它压在哪几块译文下面 → 是那一段的第几句 → 那一句中文在屏幕上的框。
   标进 PDF 时用的还是英文的位置。 */
Object.assign(RCListen, {
  // 认得的译文层。layer 直接挂在每页的 div 里；on：现在是不是正显示着
  VEILS: [{ layer: ":scope > .prism-tr-layer", on: (l) => l.dataset.original !== "1", block: ".prism-tr-block" }],
  pageOf(B, p) {
    const d = !B.flow && B.viewer?._pages?.[p]?.div;
    return d ? Components.utils.unwaiveXrays(d) : null;
  },
  // 这一页上正显示着的译文：{ page, blocks: [{ el, l, t, r, b }] }，坐标是占这一页的几成
  veilOf(B, p) {
    const page = this.pageOf(B, p);
    for (const V of page ? this.VEILS : []) {
      const layer = page.querySelector(V.layer);
      if (!layer || !V.on(layer)) continue;
      const o = page.getBoundingClientRect(), blocks = [...layer.querySelectorAll(V.block)].map((el) => { const r = el.getBoundingClientRect(); return { el, l: (r.left - o.left) / o.width, t: (r.top - o.top) / o.height, r: (r.right - o.left) / o.width, b: (r.bottom - o.top) / o.height }; }).filter((x) => x.r > x.l && x.b > x.t);
      if (blocks.length && o.width) return { layer, page: o, blocks };
    }
    return null;
  },
  // 现在每页是什么样子：译文层换过、开了、关了，或者还是那一层、里面的字重新排过，就和上次的不一样
  veilKey(B, groups) {
    const no = (l) => (this._veils ||= new WeakMap()).get(l) || (this._veils.set(l, (this._veilN = (this._veilN || 0) + 1)), this._veilN);
    return groups.map((g) => {
      const v = this.veilOf(B, g.p);
      if (!v) return 0;
      let h = 0;
      for (const { el, l, t, r, b } of v.blocks) for (const x of [l * 2000, t * 2000, r * 2000, b * 2000, el.textContent.length, (parseFloat(B.win.getComputedStyle(el).fontSize) / v.page.width) * 50000]) h = (Math.imul(h, 31) + Math.round(x)) | 0;
      return no(v.layer) + "." + h;
    }).join();
  },
  // PDF 里的一个点，在这一页的几成处
  spotAt(B, p) {
    const v = B.viewer._pages[p].viewport, [a, b, c, d, e, f] = Array.from(v.transform, Number), W = Number(v.width), H = Number(v.height);
    return (x, y) => [(a * x + c * y + e) / W, (b * x + d * y + f) / H];
  },
  /* 一块译文下面压着的英文：{ text, ci: 每个字符是 PDF 里的第几个字 }。
     按行收（和编号时一样），行末断开的词接起来 */
  under(B, p, box) {
    const P = B.text.page(p), at = this.spotAt(B, p), rows = [], pad = 0.004;
    for (const r of this.rows(P)) {
      const keep = [];
      let y0 = null, last = false;
      r.ci.forEach((k, n) => {
        if (k < 0) return void (last && keep.push(n)); // 空格跟着前一个字
        const c = P.chars[k], [x, y] = at((c.x0 + c.x1) / 2, (c.y0 + c.y1) / 2);
        last = x > box.l - pad && x < box.r + pad && y > box.t - pad && y < box.b + pad;
        if (last) { keep.push(n); y0 ??= y; }
      });
      if (y0 !== null) rows.push({ y: y0, text: keep.map((n) => r.text[n]).join(""), ci: keep.map((n) => r.ci[n]) });
    }
    rows.sort((a, b) => a.y - b.y);
    let text = "";
    const ci = [];
    for (const r of rows) {
      if (/\p{L}-$/u.test(text) && /^\p{Ll}/u.test(r.text)) { text = text.slice(0, -1); ci.pop(); } else if (text && !text.endsWith(" ")) { text += " "; ci.push(-1); }
      text += r.text;
      ci.push(...r.ci);
    }
    return { text, ci };
  },
  // 这一块里的字，和它们各在哪个节点的第几个
  letters(B, el) {
    const doc = B.win.document, w = doc.createTreeWalker(el, 4), at = [];
    let text = "";
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (n.parentElement?.closest(".prism-tr-note")) continue; // 译者的小注，不是这一句的话
      for (let k = 0; k < n.data.length; k++) at.push([n, k]);
      text += n.data;
    }
    return { text, at };
  },
  // 一句原文（places 算好的一组）→ 换到译文上的几组。这一页没有译文、这句没被盖住：回 null，照原来的画
  async veiled(B, g) {
    const V = this.veilOf(B, g.p);
    if (!V || g.turned) return null;
    // 一句话跨两栏时是两组，每组只管自己框里的字：不然同一处会画两遍
    const P = B.text.page(g.p), to = this.spotAt(B, g.p), letter = (k) => /[\p{L}\p{N}]/u.test(P.chars[k]?.c || ""), mid = (k) => { const c = P.chars[k], x = (c.x0 + c.x1) / 2, y = (c.y0 + c.y1) / 2; return g.rects.some((r) => { const h = (r[3] - r[1]) * 0.3; return x > r[0] - h && x < r[2] + h && y > r[1] - h && y < r[3] + h; }); }, mine = g.ci.filter((k) => letter(k) && mid(k)), on = new Set(mine);
    const own = new Map(), over = (k, q) => { const c = P.chars[k], [x, y] = to((c.x0 + c.x1) / 2, (c.y0 + c.y1) / 2); return x > q.l - 0.002 && x < q.r + 0.002 && y > q.t - 0.002 && y < q.b + 0.002; };
    let all = 0, hid = 0;
    for (const k of mine) {
      const b = V.blocks.find((q) => over(k, q));
      all++;
      if (b) { hid++; own.set(b, (own.get(b) || 0) + 1); }
    }
    if (!all || hid < all * 0.3) return null;
    const D = await Promise.race([this.words(), Zotero.Promise.delay(400).then(() => null)]), out = [];
    for (const [b, n] of [...own].sort((x, y) => x[0].t - y[0].t)) {
      // 只蹭到一点边的不算；整块都是这句话的尾巴（译文把最后几个字另放一块）就算
      if (n < all * 0.12 && n < P.chars.reduce((s, _, k) => s + (letter(k) && over(k, b)), 0) * 0.6) continue;
      const lines = this.sayOf(B, g, b, on, letter, V.page, D);
      if (!lines.length) continue;
      const l = Math.min(...lines.map((r) => r.l)), t = Math.min(...lines.map((r) => r.t));
      out.push({ p: g.p, ci: g.ci, rects: g.rects, lines, edge: b.l, veil: true, box: { l, t, w: Math.max(...lines.map((r) => r.l + r.w)) - l, h: Math.max(...lines.map((r) => r.t + r.h)) - t }, long: lines.reduce((s, r) => s + r.w * V.page.width, 0) });
    }
    return out.length ? out : null;
  },
  // 这一块译文里，说的是亮着的那句英文的那几截，一行一个框
  sayOf(B, g, b, on, letter, page, D) {
    const memo = (this._said ||= new WeakMap()), now = this.letters(B, b.el);
    let m = memo.get(b.el);
    if (m?.text !== now.text) {
      const en = this.under(B, g.p, b), cut = this.parts(en.text), pieces = cut.map(([x, y]) => en.text.slice(x, y));
      m = { text: now.text, cut: cut.map(([x, y]) => en.ci.slice(x, y)), say: this.weave(pieces, now.text, D && this.wordsOf(D, pieces)) };
      memo.set(b.el, m);
    }
    // 亮着的字占了那一句的三成以上，或者那一句占了亮着的大半：就是它
    const lit = m.cut.map((ci) => { const all = ci.filter((k) => k >= 0 && letter(k)); return [all.filter((k) => on.has(k)).length, all.length]; }), most = Math.max(0, ...lit.map((x) => x[0]));
    const sum = (n) => lit.reduce((s, x) => s + x[n], 0), all = sum(0) >= sum(1) * 0.85; // 整块都是它（图注、短段）：整块都亮，不再分句
    const hit = all ? [] : m.say.filter((_, k) => lit[k][0] && (lit[k][0] >= lit[k][1] * 0.3 || lit[k][0] === most)).flat(), doc = B.win.document, rects = [];
    for (const [x, y] of hit.length ? hit : [[0, now.text.length]]) {
      if (!now.at[x] || !now.at[y - 1]) continue;
      const r = doc.createRange();
      r.setStart(...now.at[x]);
      r.setEnd(now.at[y - 1][0], now.at[y - 1][1] + 1);
      rects.push(...r.getClientRects());
    }
    const lines = [];
    for (const r of rects.filter((r) => r.width > 1 && r.height > 1).sort((x, y) => x.top - y.top || x.left - y.left)) {
      const q = lines.at(-1), both = q ? Math.min(q.b, r.bottom) - Math.max(q.t, r.top) : 0; // 叠着大半的是同一行：上标、小字号也算
      if (q && both > Math.min(q.b - q.t, r.height) / 2) Object.assign(q, { l: Math.min(q.l, r.left), r: Math.max(q.r, r.right), t: Math.min(q.t, r.top), b: Math.max(q.b, r.bottom) });
      else lines.push({ l: r.left, r: r.right, t: r.top, b: r.bottom });
    }
    for (let k = 1; k < lines.length; k++) { const p = lines[k - 1], q = lines[k], over = (p.b - q.t) / 2; if (over > 0) { p.b -= over; q.t += over; } } // 上下两行不叠
    return lines.map((r) => ({ l: (r.l - page.left) / page.width, t: (r.t - page.top) / page.height, w: (r.r - r.l) / page.width, h: (r.b - r.t) / page.height }));
  },
  async unveil(B, groups) {
    const out = [];
    for (const g of groups) out.push(...((!B.flow && (await this.veiled(B, g))) || [g]));
    return Object.assign(out, { rough: groups.rough });
  },
  // 译文层会在缩放、翻页、开关译文时拆了重搭：正亮着的这一句跟着重画，不闪、不重播
  watchVeil(B) {
    if (B.flow) return;
    const root = B.win.document.querySelector(".pdfViewer") || B.view, m = new B.win.MutationObserver(() => { B.veilT ||= B.win.setTimeout(() => { B.veilT = 0; this.reveil(B); }, 60); });
    m.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["data-original", "style"] });
    B.off.push(() => { m.disconnect(); B.win.clearTimeout(B.veilT || 0); });
  },
  // 译文层挪了、换了字、重新折了行：重画。没动就什么也不做
  reveil(B) {
    if (this.beam === B && B.cite) this.repoint(B).catch((e) => Zotero.logError(e));
    if (this.beam !== B || !B.now || !B.base || this.veilKey(B, B.base) === B.veil) return;
    this.relay(B).catch((e) => Zotero.logError(e));
  },
  async relay(B) {
    const base = B.base, key = B.key, groups = await this.unveil(B, base);
    if (this.beam !== B || B.base !== base || B.key !== key || !groups.length) return;
    const f = B.part ? B.part[0] + (B.part[1] - B.part[0]) * (this.player?.said?.() || 0) : 0;
    B.veil = this.veilKey(B, base);
    for (const n of B.now.nodes) n.remove();
    for (const q of B.past.splice(0)) q.u.remove(); // 听过的那些竖线是照另一层的位置画的
    B.now = null;
    this.lay(B, key, groups, true);
    B.tied = undefined;
    this.step(B, f, true);
    this.lit();
  },
});

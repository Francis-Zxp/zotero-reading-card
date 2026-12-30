/* 看原文的三样：锁定页面、放大、专注。播放台和字幕条上各有一套按钮，按哪一套都一样。
   锁定：页面跟着声音走。自己翻开了，手停下来一会儿，念下一句时回到正在念的地方。不锁：页面一动不动，光照样亮。
   放大：正在念的这一栏占满屏幕，换栏、换页也跟着；再按一下，回到原来的大小。
   专注：两边的栏收起来，别处暗下去（listen-light.js 里的 deep）。 */
Object.assign(RCView.ICONS, {
  lock: ["M4.5 7h7a1 1 0 0 1 1 1v4.5a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1zM5.25 7V5a2.75 2.75 0 0 1 5.5 0v2"],
  unlock: ["M4.5 7h7a1 1 0 0 1 1 1v4.5a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1zM5.25 7V5a2.75 2.75 0 0 1 5.3-1"],
  zoom: ["M7 12A5 5 0 1 0 7 2a5 5 0 0 0 0 10zM10.8 10.8L14 14M7 5v4M5 7h4"],
});
Object.assign(RCListen, {
  VIEW: { lock: ["lock", "锁定页面", "页面跟着声音走；翻开了，过一会儿自己回来"], zoom: ["zoom", "放大", "正在念的这一栏占满屏幕，再按一下还原"], deep: ["focus", "专注", "两边的栏收起来，只剩论文、光和浮窗"] },
  LATE: 5000, // 手停下来多久，念下一句时页面自己回去
  followOn: () => String(ReadingCard.pref("listen.follow", "")) !== "0",
  lock(on = !this.followOn()) {
    ReadingCard.setPref("listen.follow", on ? "" : "0");
    const B = this.beam;
    if (B?.at) { if (on) this.home(B); else B.free = true; }
    this.lit();
    this.viewed();
    this.toast(on ? "锁定了：页面跟着声音走。" : "不锁了：页面不动，你自己翻。");
  },

  /* ---- 放大 ---- */
  zooms: new WeakMap(), // 阅读器 → { was 原来的大小, now 放到的大小 }
  viewerOf(r) { try { return ReadingCard.airRaw(r._internalReader._primaryView._iframeWindow).PDFViewerApplication.pdfViewer || null; } catch (e) { return null; } },
  // 自己又缩放过，就不算放大着
  zoomed(r) { const z = r && this.zooms.get(r), v = z && this.viewerOf(r); return !!v && Math.abs(Number(v.currentScale) - z.now) < 0.005; },
  // 这一栏从哪到哪，占这一页的几成：和它左右对得上、字一样大的那些行，取常见的左边和右边
  columnOf(B, g) {
    if (g.col) return g.col;
    const P = B.text.page(g.p), box = { l: g.box.l, w: g.box.w };
    if (!P || g.table || g.turned || !g.rects?.length) return (g.col = box);
    const x0 = Math.min(...g.rects.map((r) => r[0])), x1 = Math.max(...g.rects.map((r) => r[2])), y0 = Math.min(...g.rects.map((r) => r[1])), y1 = Math.max(...g.rects.map((r) => r[3]));
    const rows = this.rows(P).filter((r) => !r.zone && !r.odd && Math.min(r.x1, x1) - Math.max(r.x0, x0) > 0.5 * Math.min(r.x1 - r.x0, x1 - x0)), own = rows.find((r) => r.base > y0 - 2 && r.base < y1 + 2), like = rows.filter((r) => own && Math.abs(r.fh - own.fh) < 0.08 * own.fh), list = like.length > 3 ? like : rows;
    if (!list.length) return (g.col = box);
    const at = (k, q) => { const v = list.map((r) => r[k]).sort((a, b) => a - b); return v[Math.min(v.length - 1, Math.floor(v.length * q))]; }, to = this.spotAt(B, g.p), l = to(Math.min(x0, at("x0", 0.2)), 0)[0], r = to(Math.max(x1, at("x1", 0.8)), 0)[0];
    return (g.col = { l, w: r - l, fh: own?.fh || at("fh", 0.5) });
  },
  // 放到多大：这一栏左右各留一点边，一行字最高 34 像素
  roomy(B, g) {
    const c = this.columnOf(B, g), s = this.sheet(B, g.p), W = B.view.clientWidth, cur = Number(B.viewer.currentScale), most = c.fh ? 34 / ((c.fh * 96) / 72) : 4;
    return Math.max(0.3, Math.min((cur * (W - 2 * Math.max(26, W * 0.045))) / (c.w * s.w || 1), Math.max(most, 1.2), 5));
  },
  // 换大小：先一步到位，再从原来的大小长过去，看得出是放大了，没有换页
  resize(B, set) {
    for (const r of B.growing || []) r.cancel(); // 连着按两下：上一趟没走完，先停在终点再量
    B.growing = null;
    const was = Number(B.viewer.currentScale), box = B.win.document.querySelector(".pdfViewer");
    B.own = Date.now() + 900;
    set();
    const now = Number(B.viewer.currentScale), k = was / now;
    if (Math.abs(k - 1) < 0.01) return;
    for (const [p, s] of B.sheets) this.fit(B, p, s);
    if (B.at) { this.focus(B, B.at, true); const free = B.free; B.free = false; this.glide(B, true); if (free && this.followOn()) B.free = free; }
    const g = B.proof?.g || B.at, b = g && this.boxOf(B, g);
    if (B.motion !== "rich" || !b || !box) return;
    const x = (b.x0 + b.x1) / 2, y = (b.y0 + b.y1) / 2, at = (n) => (n === B.root ? `${x}px ${y}px` : `${x - n.offsetLeft}px ${y - n.offsetTop}px`);
    const runs = [box, B.root].map((n) => n.animate([{ transform: `scale(${k})`, transformOrigin: at(n) }, { transform: "none", transformOrigin: at(n) }], { duration: 420, easing: "cubic-bezier(.16, 1, .3, 1)" }));
    B.growing = runs;
    B.win.setTimeout(() => { if (B.growing !== runs) return; B.growing = null; for (const r of runs) r.cancel(); this.refit(B); }, 440);
  },
  async zoom(att) {
    const r = this.desk(att), z = r && this.zooms.get(r), B = await this.lamp(att);
    if (!B || B.flow) return;
    if (this.zoomed(r)) {
      this.zooms.delete(r);
      this.resize(B, () => { B.viewer.currentScaleValue = z.was; });
    } else {
      const g = B.at || (await this.midway(B)), was = String(B.viewer.currentScaleValue), to = g && this.roomy(B, g);
      if (!g || to < Number(B.viewer.currentScale) * 1.03) this.toast("这一栏已经占满了。");
      else this.resize(B, () => { B.viewer.currentScale = to; this.zooms.set(r, { was, now: Number(B.viewer.currentScale) }); });
    }
    if (!this.player && this.beam === B && !B.proof) this.dim();
    this.viewed();
  },
  // 还没开始念：就放大眼前这一页正中间的那一栏
  async midway(B) {
    const p = Math.max(0, Number(B.viewer.currentPageNumber) - 1), P = await B.text.ensure(p), v = B.view, d = B.viewer._pages[p].div.getBoundingClientRect(), o = v.getBoundingClientRect(), y = (o.top + o.height / 2 - d.top) / d.height, to = this.spotAt(B, p);
    const rows = P ? this.rows(P).filter((r) => !r.zone && !r.odd && r.text.length > 20) : [], near = rows.map((r) => ({ r, d: Math.abs(to(r.x0, r.base)[1] - y) })).sort((a, b) => a.d - b.d)[0]?.r;
    if (!near) return null;
    const [l, t] = to(near.x0, near.base + near.fh), [r, b] = to(near.x1, near.base);
    return { p, rects: [[near.x0, near.base, near.x1, near.base + near.fh]], box: { l, t, w: r - l, h: b - t } };
  },
  // 放大着，换到更宽或窄得多的一栏（摘要、整页宽的图题）：大小跟着换一次
  widen(B, g) {
    if (!g || B.flow || !this.zoomed(B.r)) return;
    const c = this.columnOf(B, g), s = this.sheet(B, g.p), W = B.view.clientWidth, px = c.w * s.w, to = this.roomy(B, g), cur = Number(B.viewer.currentScale);
    if (px < W - 16 && (px > W * 0.55 || to < cur * 1.15)) return;
    this.resize(B, () => { B.viewer.currentScale = to; this.zooms.get(B.r).now = Number(B.viewer.currentScale); });
  },

  /* ---- 三个按钮 ---- */
  // 专注要有声音在念：没在念就从停下的那一句开始
  async immerse(att, item, kind, d) {
    if (this._deep) return this.deep(false);
    const P = this.player;
    if (P?.d.att !== att || ["done", "err"].includes(P.state)) await Promise.race([this.play(item, kind, undefined, d?.noteID ? null : d, att), Zotero.Promise.delay(1500)]); // 念完了的，光和字幕已经收了：重新念
    else if (this.beam?.att !== att) await Promise.race([this.follow(P), Zotero.Promise.delay(1500)]); // 停着的时候关过这份 PDF 又打开：光先亮回来
    for (let n = 0; n < 40 && !(this.beam?.root && this.player); n++) await Zotero.Promise.delay(50);
    if (!this.gone && this.beam?.att === att && this.player?.d.att === att) this.deep(true);
  },
  viewRow(body, E) {
    const S = body._rl, { item, kind, d } = S, doc = body.ownerDocument, act = { lock: () => this.lock(), zoom: () => this.zoom(d.att), deep: () => this.immerse(d.att, item, kind, d) };
    S.viewB = Object.entries(this.VIEW).map(([k, [icon, text, title]]) => { const b = RCView.btn(doc, { kind: "ghost", cls: "rl-v", icon, text, title, onclick: () => Promise.resolve(act[k]()).catch((e) => Zotero.logError(e)) }); b.dataset.k = k; return b; });
    return (S.view = E("div", { class: "rl-view", role: "group", "aria-label": "看原文", hidden: true }, ...S.viewB));
  },
  // 按下去没有，一处改了两处都换
  viewed() {
    const B = this.beam, on = (k, r) => (k === "lock" ? this.followOn() : k === "zoom" ? this.zoomed(r) : !!this._deep), press = (b, k, r) => { const v = String(on(k, r)); if (b.getAttribute("aria-pressed") !== v) b.setAttribute("aria-pressed", v); };
    for (const b of this.bodies) {
      const S = b._rl, r = S?.d?.att && S.view ? this.desk(S.d.att) : null;
      if (!S?.view) continue;
      S.view.hidden = !r || this.how() === "none";
      for (const x of S.viewB) { press(x, x.dataset.k, r); if (x.dataset.k === "zoom") x.disabled = !!r?._internalReader?._primarySDTView; }
    }
    if (B?.viewB) for (const [k, b] of Object.entries(B.viewB)) { press(b, k, B.r); if (k === "zoom") b.hidden = B.flow; }
  },
});

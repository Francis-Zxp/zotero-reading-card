/* 念到哪一句，原文就亮哪一句。
   光画在 PDF 上面单独的一层，不改文件，也不动 Zotero 的标注。要真的留下来，点“标下这句”，或者在设置里选“边听边标”。
   一束光里有四样：扫进来的底色说“在这儿”，往前流的深色说“念到这儿”，左边的竖线滑到下一句，别处稍稍暗下去。
   位置从稿子里存的编号来（listen-source.js）。旧稿没有编号，只亮得到这一段的开头。 */
Object.assign(RCView.ICONS, {
  marker: ["M9.6 2.9l3.5 3.5-5.3 5.3H4.6V8.2zM2.75 13.75h10.5"],
  spot: ["M8 10.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM8 1.75v1.5M8 12.75v1.5M1.75 8h1.5M12.75 8h1.5M3.6 3.6l1 1M11.4 11.4l1 1M12.4 3.6l-1 1M4.6 11.4l-1 1"],
});
Object.assign(RCListen, {
  beam: null, // 正亮着的那个阅读器
  MARK: "听读", // 真标下来的那些，带这个标签
  INK: "#f19837", // 橙色：黄绿蓝红在提问卡里各有意思
  // 原文里怎么亮：show 只显示，real 边听边标进 PDF，none 不亮
  how() {
    const v = this.pref("light");
    return ["real", "none"].includes(v) ? v : "show";
  },
  motion(win) {
    const v = ReadingCard.pref("motion", "rich"), m = ["subtle", "off"].includes(v) ? v : "rich";
    return m === "rich" && win.matchMedia("(prefers-reduced-motion: reduce)").matches ? "subtle" : m;
  },
  // 聚光没选过：动效开到“丰富”才开
  spotOn: (B) => { const v = ReadingCard.pref("listen.spot", ""); return v === "" ? B.motion === "rich" : v !== false && v !== "0"; },

  /* ---- 找到这份 PDF 开着的阅读器，在上面搭一层 ---- */
  // 几个窗口里都摆着这一篇：用人正在用的那个窗口里的
  desk(att) {
    const all = (Zotero.Reader._readers || []).filter((r) => r.itemID === att && r._internalReader?._primaryView?._iframeWindow), up = all.filter((r) => !r.tabID || r._window?.Zotero_Tabs?.selectedID === r.tabID), win = up[1] && Zotero.getMainWindow();
    return up.find((r) => r._window === win) || up[0] || all[0] || null;
  },
  // 翻到这份 PDF。它开在别的窗口里：叫那个窗口到前面，不在这边再开一份
  bring(att, at) {
    const r = this.desk(att), win = r?._window && Zotero.getMainWindow();
    if (!win || r._window === win || Zotero.Reader._readers.some((x) => x.itemID === att && x._window === win && !x._isTabClosed)) return Zotero.Reader.open(att, at);
    ReadingCard.showReader(r);
    return at && r.navigate(at);
  },
  // 阅读模式把 PDF 重排成一栏文字，盖在原来那一面上
  face: (r) => r?._internalReader?._primarySDTView || r?._internalReader?._primaryView,
  // force：点了回答里的页码。“原文里不亮”管的是听读，这时照样搭
  lamp(att, force) {
    if (this.gone) return Promise.resolve(null);
    // 阅读器里拿出来的窗口是“放开”的：传给它的选项它读不到。换回隔着一层的那种，capture、attributes 这些才算数
    const r = this.desk(att), side = this.face(r), win = side?._iframeWindow && Components.utils.unwaiveXrays(side._iframeWindow);
    if (this.beam && (this.beam.win !== win || this.beam.att !== att)) this.dim();
    if (!win || (this.how() === "none" && !force)) { if (!this.beam?.cite) this.dim(); return Promise.resolve(null); }
    if (this.beam) return this.beam.ready;
    const B = (this.beam = { r, att, win, side, flow: side === r._internalReader._primarySDTView, off: [], sheets: new Map(), ix: new Map(), geo: new Map(), past: [], hand: 0, own: 0 });
    B.ready = (async () => {
      await side.initializedPromise;
      if (this.beam !== B || win.closed) return null;
      const w = ReadingCard.airRaw(win), app = w.PDFViewerApplication;
      if (!B.flow && !app?.pdfViewer) return null; // 网页、电子书：没有页
      const text = await ReadingCard.airDoc(Zotero.Items.get(att), [], true);
      if (!text || this.beam !== B) return null;
      if (this.face(r) !== side) { this.beam = null; return this.lamp(att, force); } // 读的时候换了一面：搭到新的那一面上
      Object.assign(B, { w, app, viewer: app?.pdfViewer, text, view: B.flow ? win.document.scrollingElement : win.document.getElementById("viewerContainer"), motion: this.motion(win) });
      this.build(B);
      return B;
    })().catch((e) => { Zotero.logError(e); return null; }).then((x) => { if (!x && this.beam === B) this.dim(); return x; }); // 搭到一半也要摘干净
    return B.ready;
  },
  node(B, name, cls, ...kids) {
    const n = B.win.document.createElement(name);
    if (cls) n.className = cls;
    n.append(...kids.filter((x) => x !== null && x !== undefined));
    return n;
  },
  build(B) {
    const { win, view } = B, doc = win.document, E = (...a) => this.node(B, ...a), on = (t, k, f, o) => { t.addEventListener(k, f, o); B.off.push(() => t.removeEventListener(k, f, o)); };
    for (const x of doc.querySelectorAll(".rcl, .rcl-bar, .rcl-back, .rcl-css")) x.remove(); // 上一版插件留下的
    const css = (B.css = E("style", "rcl-css"));
    css.textContent = this.LIGHT_CSS + this.BAR_CSS;
    doc.head.append(css);
    B.root = E("div", "rcl", (B.hole = E("i", "rcl-hole")));
    B.root.setAttribute("aria-hidden", "true");
    view.append(B.root); // 阅读模式里挂在 html 上：body 里的东西会跟着字号一起放大
    B.shape = this.shapeOf(B);
    this.tint(B);
    this.barFor(B);
    B.off.push(() => B.asking?.());
    // 手一碰就把页面让出来；只要念的那句还看得见，就接着跟
    const hand = () => { B.hand = Date.now(); B.own = Math.min(B.own, B.hand); if (B.raf) { win.cancelAnimationFrame(B.raf); B.raf = 0; } };
    const sys = { capture: true, passive: true, mozSystemGroup: true };
    for (const k of ["wheel", "touchmove"]) on(view, k, hand, sys);
    // 手停在字幕条上滚轮：翻的是底下的论文，步子和论文上一样大（一行 21 像素）。一格接一格滚，从上一格要去的地方往下算
    let goal = 0, last = 0; // 两格之间页面自己走过（换了句、缩放了），就从现在的地方算起
    const pass = (e) => {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      const k = e.deltaMode === 1 ? 21 : e.deltaMode ? view.clientHeight * 0.9 : 1, now = Date.now(), [x, y] = e.shiftKey ? [e.deltaY, 0] : [e.deltaX, e.deltaY], from = now < last + 240 && B.own <= last ? goal : view.scrollTop;
      hand();
      goal = Math.max(0, Math.min(from + y * k, view.scrollHeight - view.clientHeight));
      last = now;
      view.scrollTo({ top: goal, left: view.scrollLeft + x * k, behavior: e.deltaMode && B.motion !== "off" ? "smooth" : "instant" });
    };
    if (!B.flow) for (const n of [B.bar, B.back]) on(n, "wheel", pass, { passive: true });
    const tall = new win.ResizeObserver(() => { if (this.beam === B) this.nudge(B); }); // 字幕条变高变矮：“回到”跟着让；挡住了念着的那句，它就出来
    tall.observe(B.bar);
    B.off.push(() => tall.disconnect());
    const own = { capture: true, passive: true }; // 指针事件不进系统组，挂在那里一次也收不到
    on(view, "pointerdown", () => { hand(); B.down = true; }, own);
    on(win, "pointerup", () => { if (!B.down) return; B.down = false; const s = ReadingCard.airRaw(B.side)._selectionRanges?.[0]; B.hold = s && !s.collapsed ? Date.now() + 15000 : 0; }, own);
    // 拖到阅读器外面才松开，这里收不到：不然它一直以为还按着，页面再也不跟
    for (const k of ["pointercancel", "blur"]) on(win, k, (e) => { if (k !== "blur" || !e.target?.nodeType) B.down = false; }, own); // 里面哪个框失去焦点不算，整个窗口才算
    on(win, "pointermove", (e) => { if (!e.buttons) B.down = false; }, own);
    this.watchVeil(B);
    on(win, "keydown", (e) => this.deepKey(e), true);
    on(win, "keydown", (e) => { if (/^(?:Arrow|Page|Home|End| )/.test(e.key)) hand(); }, sys);
    let queued = 0;
    on(B.flow ? doc : view, "scroll", () => {
      if (B.raf || queued) return; // 自己在滚
      if (B.flow && B.shape !== this.shapeOf(B)) return this.refit(B); // 字号变了带出来的滚动，不算自己翻的
      queued = win.requestAnimationFrame(() => { queued = 0; this.scrolled(B); });
    }, { passive: true });
    // 手停下来一会儿，字幕条上的按钮就收起来，只留字
    let idle = 0;
    const wake = () => { B.stir = Date.now(); B.bar.classList.remove("idle"); win.clearTimeout(idle); idle = win.setTimeout(() => B.bar.classList.toggle("idle", this.player?.state === "playing" && !B.bar.matches(":hover, :focus-within")), 2600); };
    on(win, "pointermove", wake, { passive: true });
    wake();
    B.off.push(() => win.clearTimeout(idle));
    // 缩放、旋转、分栏改宽：每页的框重新对齐
    const fit = Components.utils.exportFunction(() => win.requestAnimationFrame(() => this.refit(B)), B.w);
    if (!B.flow) for (const k of ["scalechanging", "rotationchanging", "pagesloaded", "pagerendered"]) { B.app.eventBus.on(k, fit); B.off.push(() => B.app.eventBus.off(k, fit)); }
    const size = new win.ResizeObserver(() => this.refit(B));
    size.observe(B.flow ? doc.body : view);
    B.off.push(() => size.disconnect());
    const nest = win.frameElement?.parentNode, swap = () => this.rehang(B).catch((e) => Zotero.logError(e));
    if (nest) { const m = new nest.ownerDocument.defaultView.MutationObserver(() => { if (this.beam === B && this.face(B.r) !== B.side) swap(); }); m.observe(nest, { childList: true }); B.off.push(() => m.disconnect()); }
    on(win, "unload", () => { if (this.beam !== B) return; this.dim(); if (this._deep) Zotero.Promise.delay(200).then(() => this.lit()).catch((e) => Zotero.logError(e)); Zotero.Promise.delay(80).then(() => { if (Zotero.Reader._readers?.includes(B.r)) swap(); }).catch((e) => Zotero.logError(e)); }); // 标签页关掉的不管
    const tone = new win.MutationObserver(() => this.tint(B));
    tone.observe(doc.documentElement, { attributes: true });
    B.off.push(() => tone.disconnect());
    // 换了强调色、动效档位，系统里开了“减少动态效果”
    const seen = { observe: () => { if (this.beam === B) { B.motion = this.motion(win); if (B.motion !== "rich") B.flock?.stop(); this.tint(B); this.lit(); } } };
    on(this.calm(win), "change", seen.observe);
    for (const k of ["motion", "accent", "face", "listen.spot", "listen.caption", "listen.follow"]) { const name = "extensions.zotero.readingcard." + k; Services.prefs.addObserver(name, seen); B.off.push(() => Services.prefs.removeObserver(name, seen)); }
  },
  // 阅读模式开了、关了，PDF 重新载入了：光搬到看得见的那一面。那一面刚摆上、里面还没加载好：等它好了再搬，停着的时候没有下一句来补。
  // 等的时候又换了一面，就跟到最后那一面。人已经翻到别处去看的：换了一面也不拉回来
  async rehang(B) {
    const turn = (this._hang = (this._hang || 0) + 1), was = this.joined, on = () => turn === this._hang && !this.gone && this.how() !== "none" && this.player?.d.att === B.att && (!this.beam || this.beam.att === B.att) && !!Zotero.Reader._readers?.includes(B.r);
    if (this.beam === B) this.dim();
    for (let n = 0, ready = null; n < 900 && on(); n++) {
      const s = this.face(B.r);
      if (s?._iframeWindow) {
        await Promise.race([Promise.resolve(s.initializedPromise).then(() => { ready = s; }, () => {}), Zotero.Promise.delay(100)]);
        if (ready === s && this.face(B.r) === s && on()) {
          const it = this.lamp(B.att);
          if (this.beam) { if (this.joined === was) this.beam.free ||= B.free; else this.beam.once = true; } // 等的时候自己按了播放、换了句：照这一下，带过去
          const b = await it;
          if (b && this.face(b.r) === b.side) return on() ? this.shine(this.player) : undefined;
        }
      }
      await Zotero.Promise.delay(n < 100 ? 60 : 1000); // 很长的论文要摆好一会儿：先勤着看，后来一秒看一次
    }
  },
  // 量正文，不量 scrollHeight：画光的那一层会把页面撑着，字缩小了它也不变
  shapeOf(B) {
    if (!B.flow) return String(B.viewer.pagesRotation || 0);
    const r = B.win.document.body.getBoundingClientRect();
    return Math.round(r.width) + "×" + Math.round(r.height);
  },
  paper(B) {
    if (!B.flow) { const m = /^#([\da-f]{6})/i.exec(String(B.w.theme?.background || B.viewer.pageColors?.background || "")); return m ? parseInt(m[1], 16) : 0xffffff; }
    for (const el of [B.win.document.body, B.win.document.documentElement]) { const m = B.win.getComputedStyle(el).backgroundColor.match(/[\d.]+/g)?.map(Number); if (m && m[3] !== 0) return (m[0] << 16) + (m[1] << 8) + m[2]; }
    return 0xffffff;
  },
  // 纸是深是浅，看 PDF 的底色；字幕条：阅读器是深色、或者纸是黑的，都用深的，夜里不晃眼
  tint(B) {
    const doc = B.win.document, n = this.paper(B);
    const dark = 0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255) < 118, night = doc.documentElement.getAttribute("data-color-scheme") === "dark" || (!doc.documentElement.hasAttribute("data-color-scheme") && B.win.matchMedia("(prefers-color-scheme: dark)").matches);
    const key = [dark, night, RCTheme.get(), ReadingCard.pref("face", ""), B.motion].join();
    if (B.tone === key) return;
    B.tone = key;
    const v = RCTheme.compute(RCTheme.get()), hex = RCTheme.hex(RCTheme.get()), a = parseInt((hex === "#3F3F46" ? "#C98A2B" : hex).slice(1), 16); // 石墨灰的光照在黑字上看不清，换成琥珀
    for (const el of [B.root, B.bar, B.back].filter(Boolean)) {
      el.style.setProperty("--a", `${a >> 16} ${(a >> 8) & 255} ${a & 255}`);
      const deep = el === B.root ? dark : dark || night;
      el.style.setProperty("--accent", (deep ? v.dark : v.light).accent);
      el.classList.toggle("dark", deep);
      el.dataset.motion = B.motion;
      RCTheme.dress(el, { ...RCTheme.dressed(), look: "zotero", zoom: 100 });
    }
    B.stage?.tone();
  },
  refit(B) {
    if (this.beam !== B || !B.root || B.growing) return; // 正在放大：页面还在变，量出来的不作数，停稳了再量
    this.tint(B); // 换了纸色，每页会重画一遍
    if (B.bar && !B.bar.hidden) this.fitBar(B); // 阅读器窄了、宽了：字幕条跟着重新折行
    const now = this.shapeOf(B);
    if (B.shape !== now) { // 页面转了方向，或者重排的文字换了大小、行距，每一行都变了：重新量
      Object.assign(B, { shape: now, own: Date.now() });
      if (B.cite) this.unpoint(B);
      if (B.proof) this.unprove(B);
      if (!B.now) return;
      for (const s of B.sheets.values()) s.el.remove();
      Object.assign(B, { past: [], key: "", now: null, at: null, edgeOn: null });
      B.sheets.clear();
      B.geo.clear();
      if (this.player) this.shine(this.player, true);
      return;
    }
    if (B.flow) return this.nudge(B);
    this.reveil(B);
    let moved = false;
    for (const [p, s] of B.sheets) { const was = [s.x, s.y, s.w].map(Math.round).join(); this.fit(B, p, s); moved ||= was !== [s.x, s.y, s.w].map(Math.round).join(); }
    const g = B.cite?.g || B.proof?.g || B.at;
    if (!moved || !g) return this.nudge(B); // 只是变矮了：念着的那句也许看不见了
    B.own = Date.now(); // 缩放带出来的滚动，不算自己翻的
    this.focus(B, g, true);
    if (B.raf) { const to = B.aim.g || g; if (to === B.at) B.once = true; this.glide(B, false, to); } // 正滑着，侧栏开了、收了：页面变窄变宽，要去的地方也变了，重新瞄一次
    else if (!B.free && !B.away && !this.seen(B)) this.glide(B, true);
    this.viewed(); // 自己缩放过，“放大”就不算按着了
  },
  fit(B, p, s) {
    const d = B.flow ? null : B.viewer._pages?.[p]?.div;
    if (B.flow) Object.assign(s, { x: 0, y: 0, w: B.view.scrollWidth, h: B.view.scrollHeight });
    else if (!d) return;
    else { const c = B.view.getBoundingClientRect(), r = d.getBoundingClientRect(); Object.assign(s, { x: r.left - c.left + B.view.scrollLeft - B.view.clientLeft, y: r.top - c.top + B.view.scrollTop - B.view.clientTop, w: r.width, h: r.height }); }
    Object.assign(s.el.style, { left: s.x + "px", top: s.y + "px", width: s.w + "px", height: s.h + "px" });
  },
  sheet(B, p) {
    let s = B.sheets.get(p);
    if (!s) {
      s = { el: this.node(B, "div", "rcl-p", this.node(B, "u", "rcl-edge")), x: 0, y: 0, w: 0, h: 0 };
      s.edge = s.el.firstChild;
      B.sheets.set(p, s);
      B.root.append(s.el);
    }
    this.fit(B, p, s);
    return s;
  },

  // 编号只数字母和数字。句末的句号、行末的“&”和连字符、开头的引号也是这一句的
  grow(P, ci) {
    const on = new Set(ci), out = [], open = /[(\[（【“‘«]/, ends = new Map();
    for (const k of ci) { const l = P.chars[k].line, e = ends.get(l); if (e) e[1] = k; else ends.set(l, [k, k]); }
    const list = [...ends.values()], free = (n, l) => n >= 0 && P.chars[n]?.line === l && !on.has(n) && !/[\p{L}\p{N}]/u.test(P.chars[n].c), blank = (n) => !/\S/.test(P.chars[n]?.c || "");
    list.forEach(([a, b], k) => {
      const l = P.chars[a].line;
      let from = a, to = b;
      if (k) while (free(from - 1, l)) from--; // 不是第一行：一直到行首
      else while (free(from - 1, l) && (open.test(P.chars[from - 1].c) || (/["']/.test(P.chars[from - 1].c) && blank(from - 2)))) from--;
      if (k < list.length - 1) while (free(to + 1, l)) to++; // 不是最后一行：一直到行尾
      else while (free(to + 1, l) && !blank(to + 1) && !open.test(P.chars[to + 1].c)) to++;
      while (blank(from)) from++;
      while (blank(to)) to--;
      for (let n = from; n <= to; n++) if (on.has(n) || (P.chars[n].line === l && !/[\p{L}\p{N}]/u.test(P.chars[n].c))) out.push(n);
    });
    return out;
  },
  /* ---- 每个字母的准位置 ----
     提问卡自己读 PDF 时，有的字体拿不到每个字母多宽，只能把一截文字平均分。句子从行中间开始、结束的地方就会差几个字母。
     阅读器里有每个字母真正的框：按字母对上，左右两头换成它的。对不上的照旧 */
  glyphs(B, p, ms) {
    const got = (B.glyph ||= new Map());
    if (!got.has(p)) got.set(p, (async () => {
      const v = B.r._internalReader._primaryView, pg = (await v._ensureBasicPageData?.(p)) || v._pdfPages?.[p];
      const list = pg && Array.from(ReadingCard.airRaw(pg).chars || [], (c) => ({ c: String(c.c), x0: Number(c.rect[0]), y0: Number(c.rect[1]), x1: Number(c.rect[2]), y1: Number(c.rect[3]) }));
      return list?.length ? list : null;
    })().catch((e) => { Zotero.logError(e); return null; }).then((x) => { if (!x) got.delete(p); return x; }));
    return Promise.race([got.get(p), Zotero.Promise.delay(ms).then(() => undefined)]); // undefined：还没读完
  },
  sharpen(P, ci, rects, Z) {
    const N = (t) => RCAir.norm(t), list = ci.map((k) => P.chars[k]).filter((c) => c?.c.trim() && c.x1 > c.x0);
    let n = 0;
    return rects.map((r) => {
      let own = "";
      while (n < list.length && list[n].x0 > r[0] - 0.01 && list[n].x1 < r[2] + 0.01 && list[n].y0 > r[1] - 0.01 && list[n].y1 < r[3] + 0.01) own += list[n++].c;
      const word = N(own), h = r[3] - r[1], row = Z.filter((c) => { const y = (c.y0 + c.y1) / 2; return c.c.trim() && y > r[1] && y < r[3]; }), at = [];
      if (word.length < 2) return r;
      let text = "";
      row.forEach((c, k) => { for (const u of N(c.c).split("")) { text += u; at.push(k); } });
      // 同样的字在这一行里不止一处：挑离得最近的
      const find = (w, x, end) => {
        let best = null;
        for (let a = text.indexOf(w); a >= 0; a = text.indexOf(w, a + 1)) { const k = at[end ? a + w.length - 1 : a], d = Math.abs((end ? row[k].x1 : row[k].x0) - x); if (!best || d < best.d) best = { k, d }; }
        return best && best.d < Math.min(60, 6 * w.length) ? best.k : -1;
      };
      let a = find(word, r[0], false), b = find(word, r[2], true);
      if (a < 0 || b < 0) { a = find(word.slice(0, 8), r[0], false); b = find(word.slice(-8), r[2], true); } // 中间有个别字认得不一样：两头各自对
      if (a < 0 || b < a) return r;
      // 开头的括号、结尾的句号也是这一句的
      const mark = (t) => t.length && !N(t), by = (i, j) => row[i] && row[j] && Math.abs(row[j].x0 - row[i].x1) < 0.6 * h;
      for (let k = [...own].findIndex((c) => !mark(c)); k > 0 && mark(row[a - 1]?.c || "") && by(a - 1, a); k--) a--;
      for (let k = [...own].reverse().findIndex((c) => !mark(c)); k > 0 && mark(row[b + 1]?.c || "") && by(b, b + 1); k--) b++;
      return [row[a].x0, r[1], row[b].x1, r[3]];
    });
  },
  // 这一行最左边在哪：竖线贴着一栏的左边走，句子从行中间开始也一样
  margin(P, k, r, Z) {
    const C = P.chars, h = C[k].y1 - C[k].y0, on = (i, j) => C[j]?.line === C[k].line && C[i].x0 <= C[j].x0 && C[j].x0 - C[i].x1 < 3 * h;
    let a = k, z = k;
    while (a > 0 && C[a - 1].line === C[k].line && on(a - 1, a)) a--;
    while (z < C.length - 1 && on(z, z + 1)) z++;
    const q = C[z + 1], down = q ? C[k].y0 - q.y0 : 0;
    let x = C[a].x0;
    if (q && down > 0.8 * h && down < 2.4 * h && q.x0 < x && x - q.x0 < 5 * h) x = q.x0; // 首行缩进：看下一行
    // 带重音符号的词会把一行拆成几截：左边紧挨着还有字，就接着往左退
    for (let c, n = 0; Z && n < 200 && (c = Z.find((c) => c.x0 < x - 0.5 && c.x1 > x - 0.9 * h && (c.y0 + c.y1) / 2 > r[1] && (c.y0 + c.y1) / 2 < r[3])); n++) x = c.x0;
    return x;
  },
  /* ---- 一句的位置：编号 → PDF 里的字 → 一行一个框。[{ p, rects, ci, left, table }]，坐标是 PDF 里的 ----
     ms：字母的准位置最多等多久。没等到的先用估的，rough 记着，下次再算 */
  async places(B, src, ms = 600) {
    const T = B.text, index = (p) => { const P = T.page(p); return P ? B.ix.get(p) || B.ix.set(p, RCAir.index([P], false)).get(p) : null; }, out = [];
    for (const x of src) {
      await T.ensure(Math.min(x.p, T.n - 1));
      let f = this.findSpot(x, index, T.n);
      if (!f) { for (let d = -3; d < 4; d++) if (x.p + d >= 0 && x.p + d < T.n) await T.ensure(x.p + d); f = this.findSpot(x, index, T.n); }
      if (!f) continue;
      const P = T.page(f.p), ci = this.grow(P, index(f.p).map.slice(f.a, f.a + f.n).map((m) => m[1]));
      let rects = RCAir.rectsFor(P, ci);
      if (!rects.length) continue;
      if (x.t) { // 一张表：整张一个框
        const b = rects.reduce((m, r) => [Math.min(m[0], r[0]), Math.min(m[1], r[1]), Math.max(m[2], r[2]), Math.max(m[3], r[3])]);
        out.push({ p: f.p, rects: [b], ci, table: true });
        continue;
      }
      const Z = await this.glyphs(B, f.p, ms), rough = rects;
      if (Z) rects = this.sharpen(P, ci, rects, Z);
      else if (Z === undefined) out.rough = true;
      const heads = rough.map((r) => this.margin(P, ci.find((k) => P.chars[k].x0 > r[0] - 0.01 && P.chars[k].x0 < r[2] && P.chars[k].y0 > r[1] - 0.01 && P.chars[k].y1 < r[3] + 0.01) ?? ci[0], r, Z));
      // 换栏就另起一组
      for (const [n, r] of rects.entries()) {
        const g = out.at(-1), last = g?.rects.at(-1), h = r[3] - r[1];
        if (g && g.p === f.p && !g.table && r[1] < last[3] - 0.2 * h && (Math.abs(r[1] - last[1]) < 0.7 * h || (((r[0] < g.x1 && r[2] > g.x0) || r[0] <= last[0]) && last[1] - r[3] < 2.2 * h))) { // 行尾起头、下一行行首接着的，也是同一栏
          g.rects.push(r);
          if (g.own !== ci) { g.ci = [...g.ci, ...ci]; g.own = ci; }
        } else out.push({ p: f.p, rects: [r], ci, own: ci, left: Infinity });
        const k = out.at(-1);
        k.left = Math.min(k.left, heads[n], r[0]);
        k.x0 = Math.min(...k.rects.map((q) => q[0]));
        k.x1 = Math.max(...k.rects.map((q) => q[2]));
      }
    }
    return out;
  },
  // 上面那些框，画到屏幕上在哪里：占这一页的百分之几，缩放时不用重算
  async spotsOn(B, src) {
    const key = this.code(src);
    if (B.geo.has(key)) return B.geo.get(key);
    const got = await this.places(B, src);
    if (this.beam !== B) return [];
    const out = this.laid(B, got);
    if (!out.rough && out.length) B.geo.set(key, out); // 这回没找着的不记：可能是页面还没读完
    return out;
  },
  // PDF 里的几组框 → 占这一页的几成
  laid(B, out) {
    if (B.flow) return Object.assign(this.reflowed(B, out), { rough: out.rough });
    for (const g of out) {
      const v = B.viewer._pages[g.p].viewport, [a, b, c, d, e, f] = Array.from(v.transform, Number), W = Number(v.width), H = Number(v.height);
      g.turned = Math.abs(a) < Math.abs(b); // 横放的页：字是竖着走的，上下留的那一点边也跟着横过来
      const to = ([x0, y0, x1, y1], up = 0) => { const q = [[x0, y0], [x1, y1]].map(([x, y]) => [(a * x + c * y + e) / W, (b * x + d * y + f) / H]), l = Math.min(q[0][0], q[1][0]), t = Math.min(q[0][1], q[1][1]), w = Math.abs(q[0][0] - q[1][0]), h = Math.abs(q[0][1] - q[1][1]); return g.turned ? { l: l - w * up, t, w: w * (1 + 2 * up), h } : { l, t: t - h * up, w, h: h * (1 + 2 * up) }; };
      g.lines = g.rects.map((r) => to(r, g.table ? 0 : 0.1));
      if (!g.turned) for (let k = 1; k < g.lines.length; k++) { const p = g.lines[k - 1], q = g.lines[k], over = (p.t + p.h - q.t) / 2; if (over > 0 && over < q.h / 3) { p.h -= over; q.t += over; q.h -= over; } } // 上下两行挨着，不叠：叠着的那一条颜色会深一道
      if (!g.table && !g.turned && Number.isFinite(g.left)) g.edge = to([g.left, g.rects[0][1], g.left, g.rects[0][3]]).l;
      const l = Math.min(...g.lines.map((r) => r.l)), t = Math.min(...g.lines.map((r) => r.t));
      g.box = { l, t, w: Math.max(...g.lines.map((r) => r.l + r.w)) - l, h: Math.max(...g.lines.map((r) => r.t + r.h)) - t };
      g.long = g.table ? 1 : g.lines.reduce((n, r) => n + (g.turned ? r.h * H : r.w * W), 0);
    }
    return out;
  },
  // 那边是碰到一点就算进去，所以往里收一点
  slim: ([x0, y0, x1, y1]) => [x0 + 0.4, y0 + (y1 - y0) * 0.2, x1 - 0.4, y1 - (y1 - y0) * 0.2],
  // 阅读模式：PDF 里的位置换成重排后的那几行字。换算是 Zotero 自己的，表和图在那里是一张截图，整张框起来
  reflowed(B, list) {
    const { win, view } = B, W = view.scrollWidth, H = view.scrollHeight, out = [];
    for (const g of list) {
      let range = null;
      try { range = B.side.toDisplayedRange(Components.utils.cloneInto({ pageIndex: g.p, rects: g.rects.map(this.slim) }, B.r._iframeWindow)); } catch (e) { Zotero.logError(e); }
      if (!range) continue;
      range = Components.utils.unwaiveXrays(range);
      let rects = Array.from(range.getClientRects()).filter((r) => r.width > 1 && r.height > 1), table = g.table;
      if (!rects.length || table) {
        const on = Array.from(win.document.querySelectorAll("#sdt-content > [data-ref-path]")).filter((n) => range.intersectsNode(n) && n.getClientRects().length).slice(0, 6).map((n) => n.getBoundingClientRect());
        if (!on.length) continue;
        const l = Math.min(...on.map((r) => r.left)), t = Math.min(...on.map((r) => r.top)), r = Math.max(...on.map((x) => x.right)), b = Math.max(...on.map((x) => x.bottom));
        rects = [{ left: l, top: t, right: r, bottom: b }];
        table = true;
      }
      const lines = [];
      for (const r of rects) {
        const y = lines.at(-1), mid = (r.top + r.bottom) / 2;
        if (y && mid > y.t && mid < y.b) Object.assign(y, { l: Math.min(y.l, r.left), r: Math.max(y.r, r.right), t: Math.min(y.t, r.top), b: Math.max(y.b, r.bottom) });
        else lines.push({ l: r.left, r: r.right, t: r.top, b: r.bottom });
      }
      const at = lines.map((r) => ({ l: (r.l + win.scrollX) / W, t: (r.t + win.scrollY) / H, w: (r.r - r.l) / W, h: (r.b - r.t) / H })), last = out.at(-1);
      const n = range.startContainer, host = !table && (n.nodeType === 1 ? n : n.parentElement)?.closest("#sdt-content > [data-ref-path]"), edge = host ? Math.min(at[0].l, (host.getBoundingClientRect().left + (parseFloat(win.getComputedStyle(host).paddingLeft) || 0) + win.scrollX) / W) : undefined;
      // 换栏、换页断开的一句，重排以后又连上了：并成一组
      if (last && !table && !last.table && at[0].t - (last.box.t + last.box.h) < 0.9 * at[0].h) last.lines.push(...at);
      else out.push({ p: 0, lines: at, table, edge });
      const k = out.at(-1), l = Math.min(...k.lines.map((r) => r.l)), t = Math.min(...k.lines.map((r) => r.t));
      k.box = { l, t, w: Math.max(...k.lines.map((r) => r.l + r.w)) - l, h: Math.max(...k.lines.map((r) => r.t + r.h)) - t };
      k.long = k.table ? 1 : k.lines.reduce((n, r) => n + r.w * W, 0);
    }
    return out;
  },
  // 旧稿没有编号：这一段开头那几个英文词在哪里
  async leadSpot(B, p) {
    if (!p.lead) return null;
    const key = p.i + "|" + p.lead;
    if (!(B.leads ||= new Map()).has(key)) {
      let hit = null;
      for (const d of [0, 1, -1]) {
        const P = p.i + d >= 0 && p.i + d < B.text.n ? await B.text.ensure(p.i + d) : null;
        if (!P) continue;
        const ix = B.ix.get(p.i + d) || B.ix.set(p.i + d, RCAir.index([P], false)).get(p.i + d), t = RCAir.index([{ ...P, chars: [...p.lead].map((c) => ({ c, x0: 0, x1: 1, y0: 0, y1: 1, line: 0 })), lines: [{}] }], false).s, a = t.length > 5 ? ix.s.indexOf(t) : -1;
        if (a >= 0) { hit = [{ p: p.i + d, a, n: t.length, h: this.print(ix.s, a, t.length) }]; break; }
      }
      B.leads.set(key, hit);
    }
    return B.leads.get(key);
  },

  /* ---- 亮这一句。先动光和页面，人看到了，声音再开口 ---- */
  // 连着几句中文说的是同一句原文：各占一段，光接着往前走
  share(P, src) {
    const key = this.code(src), same = (k) => { const s = P.list[k]?.src; return !!s && this.code(s) === key; }, size = (k) => this.sayLength(this.spoken(P.list[k].s, P.d.gloss)) + 1;
    let a = P.i, b = P.i, all = 0, before = 0;
    while (same(a - 1)) a--;
    while (same(b + 1)) b++;
    for (let k = a; k <= b; k++) { const n = size(k); all += n; if (k < P.i) before += n; }
    return [before / all, (before + size(P.i)) / all];
  },
  // redraw：还是这一句，只是页面转了、字换了大小，重画一遍
  async shine(P, redraw) {
    const turn = (this._ray = (this._ray || 0) + 1), B = await this.lamp(P.d.att), ok = () => this.player === P && this.beam === B && this._ray === turn;
    if (!B || !ok()) return;
    // 旧稿没记每句的出处，或者有几句改过：边听边补，补好就亮。没补成的过几秒再试；请模型核对，念着的时候才问，每次播放只问一回
    if (!P.filled || this.thin(P.d) || this.edited(P.d)) { const ask = this.runs(P); if (this.fill(P.item, P.kind, P.d, { ask }) && ask) P.filled = true; }
    this.caption(B, P);
    if (B.once?.i >= 0 && B.once.i !== P.i) B.once = false;
    if (!redraw && B.free && this.followOn() && !B.down && !B.proof && Date.now() > (B.hold || 0) && Date.now() - Math.max(B.hand, B.stir || 0) > this.LATE) B.free = false;
    // 第一次对原文要一两秒：先翻到那一页、亮这一节的开头，对好了 adopt 会再叫一次，自己接上
    const F = this.fills.get(P.d.noteID);
    if (F && !P.list[P.i].src?.length) { await Promise.race([F.local, Zotero.Promise.delay(300)]); if (!ok()) return; }
    const x = P.list[P.i], near = this.srcOf(P, P.i), own = !!near?.length, src = own ? near : P.d.paras.some((p) => p.src?.some((q) => q)) ? null : await this.leadSpot(B, x.p);
    if (!ok()) return;
    const key = src && this.code(src), same = !!src && B.key === key, base = src && !same ? await this.spotsOn(B, src) : [], groups = base.length ? await this.unveil(B, base) : [];
    if (!ok()) return;
    B.tied = undefined;
    B.adrift = !same && !groups.length;
    B.root.classList.toggle("adrift", B.adrift);
    if (B.adrift) { // 原文里没有这句话，或者找不到：光淡下去，不装作还在念那里。字幕照样往前走
      if (B.part) B.part = [B.part[1], B.part[1]];
      const took = B.once;
      B.once = !!took && F?.stage === "local" && { i: P.i }; // “带过去一次”只管这一句，不留给后面的。还在本机找出处的，先记着是哪一句，找到了用
      this.turnTo(B, x, took);
      return this.lit();
    }
    if (!same) { this.lay(B, key, groups); Object.assign(B, { base, veil: this.veilKey(B, base) }); }
    Object.assign(B, { para: x.p, leaf: this.leafOf(P.d, x.p, x.n).i });
    B.part = x.src?.length ? this.share(P, src) : own ? [0, 1] : [0, 0];
    B.root.classList.toggle("lead", !own); // 只知道这一段从哪里开始：只亮开头，不往前流
    B.root.classList.toggle("rough", !!src[0].r);
    this.step(B, B.part[0], true);
    if (same) B.arrive = this.glide(B); // 还是这句原文，但刚才自己翻走了：回来
    this.widen(B, B.at);
    this.lit();
    if (this.how() === "real" && x.src?.length) this.jot(P, true);
    else if (x.src?.length && !this.jotted(P, x)) this.recall(B, P, x).catch((e) => Zotero.logError(e));
    return B.arrive;
  },
  // 亮不了的一句，念的已经是别的页了：至少把页翻过去。took：自己点着换到这一句的，不跟着翻页也带过去一次
  turnTo(B, x, took) {
    const to = this.leafOf(this.player.d, x.p, x.n).i;
    if (B.flow || B.free || B.down || (!took && !this.followOn()) || Date.now() < (B.hold || 0) || ((!took || took.i >= 0) && x.p === B.para && to === B.leaf)) return;
    Object.assign(B, { para: x.p, leaf: to });
    if (to === (B.at?.p ?? -1)) {
      if (!took) return;
      const once = B.once; // 就在上一处光那一页：回到那里
      B.once = true;
      this.glide(B);
      return void (B.once = once);
    }
    B.own = Date.now() + 1200; // 自己翻的，不算用户翻走了
    Promise.resolve(B.r.navigate({ pageIndex: to })).catch(() => {});
  },
  lay(B, key, groups, still) {
    const { win } = B, rich = B.motion === "rich", old = B.now, dust = rich && !still && !!this.look().flight, were = dust ? (old?.lines || []).map((l) => l.b.parentNode) : [];
    // 上一句淡下去，左边留一道浅浅的竖线：听过的
    if (old) {
      for (const n of old.nodes) { n.classList.add("gone"); win.setTimeout(() => n.remove(), 520); }
      for (const g of old.groups) this.trace(B, g);
    }
    const nodes = [], lines = [], all = groups.reduce((n, g) => n + g.long, 0);
    let sum = 0, order = 0;
    for (const g of groups) {
      const s = this.sheet(B, g.p), box = this.node(B, "div", "rcl-g" + (g.table ? " table" : "") + (g.turned ? " turned" : "") + (still ? " set" : ""));
      g.from = sum / all;
      for (const r of g.lines) {
        const i = this.node(B, "i", "rcl-l", this.node(B, "q"), this.node(B, "b"));
        Object.assign(i.style, { left: r.l * 100 + "%", top: r.t * 100 + "%", width: r.w * 100 + "%", height: r.h * 100 + "%" });
        if (rich) i.firstChild.style.animationDelay = Math.min(90 + order * 55, 420) + "ms";
        const long = g.table ? 1 : g.turned ? r.h * s.h : r.w * s.w, w = g.table ? 1 : (r.w * g.long) / g.lines.reduce((n, q) => n + q.w, 0);
        lines.push({ b: i.lastChild, a: sum / all, z: (sum + (g.turned ? g.long / g.lines.length : w)) / all, long, table: g.table });
        sum += g.turned ? g.long / g.lines.length : w;
        order++;
        box.append(i);
      }
      g.to = sum / all;
      s.el.append(box);
      nodes.push(box);
    }
    Object.assign(B, { key, now: { groups, nodes, lines }, at: null });
    if (dust && !groups.some((g) => g.table || g.turned)) this.launch(B, lines.map((l) => l.b.parentNode), were);
    const next = groups.at(-1).p + 1; // 下一页的字先读着
    if (!B.flow && next < B.text.n) this.glyphs(B, next, 1);
  },
  // 听过的在左边留一道细线。挨着的几句连成一条，不一截一截地叠
  trace(B, g) {
    const s = this.sheet(B, g.p), at = { l: g.edge ?? g.box.l, t: g.box.t, b: g.box.t + g.box.h }, gap = 4 / (s.h || 800);
    const x = !g.turned && !g.table && B.past.find((q) => q.p === g.p && !q.alone && Math.abs(q.l - at.l) < 0.004 && at.t < q.b + gap && at.b > q.t - gap);
    if (x) Object.assign(x, { t: Math.min(x.t, at.t), b: Math.max(x.b, at.b) });
    else {
      if (B.past.some((q) => q.p === g.p && q.alone && q.l === at.l && q.t === at.t)) return;
      B.past.push({ p: g.p, ...at, alone: g.turned || g.table, u: this.node(B, "u", "rcl-edge past") });
      s.el.append(B.past.at(-1).u);
      if (B.past.length > 80) B.past.shift().u.remove();
    }
    const q = x || B.past.at(-1);
    this.edgeAt(q.u, { ...g, box: { ...g.box, t: q.t, h: q.b - q.t } });
  },
  edgeAt(u, g) {
    Object.assign(u.style, g.turned ? { left: g.box.l * 100 + "%", top: `calc(${(g.box.t + g.box.h) * 100}% + ${g.table ? 9 : 5}px)`, width: g.box.w * 100 + "%", height: "" } : { left: `calc(${(g.edge ?? g.box.l) * 100}% - ${g.table ? 13 : 10}px)`, top: g.box.t * 100 + "%", height: g.box.h * 100 + "%", width: "" });
  },
  // 念到这一句的几成：换栏、换页时，光圈、竖线和页面跟过去
  step(B, f, fresh) {
    const g = B.now?.groups.findLast((x) => x.from <= f + 0.002) || B.now?.groups[0];
    if (!g || (g === B.at && !fresh)) return;
    const moved = g !== B.at;
    B.at = g;
    this.focus(B, g, false);
    if (moved) { if (!fresh) this.widen(B, g); B.arrive = this.glide(B); }
  },
  focus(B, g, still) {
    if (B.cite && g !== B.cite.g) return; // 正看着一处出处：念着的那句往前走，光圈先不跟
    const s = this.sheet(B, g.p), near = B.edgeOn === g.p;
    for (const [p, x] of B.sheets) if (p !== g.p) x.edge.classList.remove("on");
    s.edge.classList.toggle("jump", !near || still); // 换了一页：竖线从上往下画出来，不从别处滑过来
    this.edgeAt(s.edge, g);
    if (!near && !still) { s.edge.classList.remove("on"); void s.edge.offsetWidth; }
    s.edge.classList.add("on");
    B.edgeOn = g.p;
    const [px, py] = g.table ? [12, 10] : [9, 6]; // 表格的框就画在这圈白边上，见下面的 .table
    B.hole.classList.toggle("jump", still || !B.holed || Math.abs(B.holed - (s.y + g.box.t * s.h)) > B.view.clientHeight * 1.2);
    B.holed = s.y + g.box.t * s.h;
    Object.assign(B.hole.style, { left: s.x + g.box.l * s.w - px + "px", top: s.y + g.box.t * s.h - py + "px", width: g.box.w * s.w + 2 * px + "px", height: g.box.h * s.h + 2 * py + "px" });
  },

  /* ---- 页面跟着走 ---- */
  boxOf(B, g = B.at) {
    const s = g && B.sheets.get(g.p);
    return s ? { x0: s.x + g.box.l * s.w, x1: s.x + (g.box.l + g.box.w) * s.w, y0: s.y + g.box.t * s.h, y1: s.y + (g.box.t + g.box.h) * s.h } : null;
  },
  viewH: (B) => Math.max(80, B.view.clientHeight - (B.bar?.hidden ? 0 : (B.bar?.offsetHeight || 0) + 30)), // 字幕条挡住的不算
  seen(B) {
    const b = this.boxOf(B), v = B.view;
    return !!b && b.y1 > v.scrollTop + 8 && b.y0 < v.scrollTop + this.viewH(B) - 8 && b.x1 > v.scrollLeft + 8 && b.x0 < v.scrollLeft + v.clientWidth - 8;
  },
  // 已经在舒服的位置就不动。要动就动到上面三成处；太远的先到附近，只滑最后半屏
  glide(B, still, g = B.at) {
    const v = B.view, b = this.boxOf(B, g), { win } = B, held = g === B.at && !B.once && !this.followOn();
    B.aim = { top: v.scrollTop, left: v.scrollLeft };
    if (held) B.free = !this.seen(B);
    if (!b || !v.clientHeight || held || (B.free && g === B.at) || B.down || Date.now() < (B.hold || 0)) return this.nudge(B), Promise.resolve();
    if (g === B.at) B.once = false;
    win.cancelAnimationFrame(B.raf || 0); // 上一趟还没滑完就停在这里：新的一句也许不用动，别再被它带走
    B.raf = 0;
    const turn = (B.turn = (B.turn || 0) + 1), H = this.viewH(B), tall = b.y1 - b.y0, y = b.y0 - v.scrollTop, x = b.x0 - v.scrollLeft, wide = b.x1 - b.x0;
    let top = v.scrollTop, left = v.scrollLeft;
    if (y < H * 0.1 || y + tall > H * 0.78) top = b.y0 - (tall > H * 0.6 ? H * 0.08 : H * 0.28);
    if (x < 12 || x + wide > v.clientWidth - 12) left = wide > v.clientWidth - 40 ? b.x0 - 24 : b.x0 - (v.clientWidth - wide) / 2;
    top = Math.max(0, Math.min(top, v.scrollHeight - v.clientHeight));
    left = Math.max(0, Math.min(left, v.scrollWidth - v.clientWidth));
    const dy = top - v.scrollTop, dx = left - v.scrollLeft;
    if (Math.abs(dy) < 2 && Math.abs(dx) < 2) return this.nudge(B), Promise.resolve();
    B.aim = { top, left, g };
    B.own = Date.now();
    const go = (a, c) => { v.scrollTop = a; v.scrollLeft = c; B.put = [v.scrollTop, v.scrollLeft]; B.own = Date.now(); };
    if (still || B.motion !== "rich" || win.document.hidden) { go(top, left); return this.nudge(B), Promise.resolve(); }
    let y0 = v.scrollTop;
    const x0 = v.scrollLeft, ms = 520;
    if (Math.abs(dy) > v.clientHeight * 1.1) { y0 = top - Math.sign(dy) * v.clientHeight * 0.5; go(y0, x0); }
    return new Promise((done) => {
      const t0 = win.performance.now(), hand = B.hand, tick = (now) => {
        const t = Math.min(1, Math.max(0, now - t0) / ms), e = 1 - (1 - t) ** 4;
        if (B.turn !== turn) return done(); // 又有新的一趟了
        if (B.hand !== hand || this.beam !== B) { B.raf = 0; return done(); }
        go(y0 + (top - y0) * e, x0 + dx * e);
        if (t < 1) return void (B.raf = win.requestAnimationFrame(tick));
        B.raf = 0;
        this.nudge(B);
        done();
      };
      B.raf = win.requestAnimationFrame(tick);
      this.nudge(B);
      win.setTimeout(() => { if (B.raf && this.beam === B && B.turn === turn) { win.cancelAnimationFrame(B.raf); B.raf = 0; if (B.hand === hand) go(top, left); this.nudge(B); } done(); }, ms + 260); // 标签页在后台时动画不走，时间到了直接到位
    });
  },
  // 带人去别处看：先把现在的地方记进阅读器的历史，工具栏的“后退”就能回来
  trip(B, g) {
    const mark = (k) => { try { B.side[k]?.(); } catch (e) { Zotero.logError(e); } };
    mark("beginNavigation");
    const there = this.glide(B, false, g);
    there.then(() => mark("endNavigation"));
    return there;
  },
  // 页面动了，是不是用户翻的。还在自己放的那个位置，就不是：电脑忙的时候，这个消息会晚到。滑到一半手碰过、又挪了地方，马上就算
  scrolled(B) {
    const v = B.view, still = B.put && Math.abs(v.scrollTop - B.put[0]) <= 2 && Math.abs(v.scrollLeft - B.put[1]) <= 2;
    if (still && (B.away || !B.free)) return;
    if (B.hand >= B.own || Date.now() - B.own > 260) this.loose(B);
    else this.nudge(B);
  },
  // 自己翻开了：念的那句看不见就放手，看得见就接着跟
  loose(B) {
    B.away = null;
    if (B.at) B.free = !this.seen(B); // 光还没落下（刚换了一面、刚换了字号）：人在不在别处，照原来的算
    this.nudge(B);
  },
  nudge(B) {
    if (!B.back) return;
    const off = !!B.at && !B.raf && !!this.player && !this.seen(B);
    if (off) {
      const b = this.boxOf(B), v = B.view; // 箭头指着那句话在的那一边
      if (b) B.back.dataset.to = b.y1 <= v.scrollTop + 8 ? "up" : b.y0 >= v.scrollTop + this.viewH(B) - 8 ? "down" : b.x1 <= v.scrollLeft + 8 ? "left" : "right";
      this.lift(B);
    }
    B.back.classList.toggle("show", off);
    const dim = this.spotOn(B) && (!!B.proof || (this.player?.state !== "paused" && !!this.player && !B.free && !!B.at && !B.adrift));
    B.root.classList.toggle("dimmed", dim);
    this._deep?.dusk(dim);
  },
  // 画上底色，不跟着声音走。回画出来的那几块
  cast(B, groups, cls) {
    return groups.map((g) => {
      const box = this.node(B, "div", `rcl-g ${cls}${g.table ? " table" : ""}${g.turned ? " turned" : ""}`);
      for (const r of g.lines) { const i = this.node(B, "i", "rcl-l", this.node(B, "q")); Object.assign(i.style, { left: r.l * 100 + "%", top: r.t * 100 + "%", width: r.w * 100 + "%", height: r.h * 100 + "%" }); box.append(i); }
      this.sheet(B, g.p).el.append(box);
      return box;
    });
  },
  /* ---- 停下来问：回答依据的那一句先亮，页面过去，再开口。接着念时自己回来 ---- */
  async prove(att, src, still, from) {
    const B = src ? await this.lamp(att) : this.beam?.att === att ? this.beam : null, groups = src && B ? await this.unveil(B, await this.spotsOn(B, src)) : [];
    if (!B?.root || this.beam !== B || !still()) return;
    this.unpoint(B, !!groups.length);
    this.unprove(B, !!groups.length);
    if (!groups.length) return;
    B.proof = { g: groups[0], nodes: this.cast(B, groups, "proof") };
    if (this.player) this.markable(B, this.player);
    B.away = B.at && this.player ? { i: this.player.i } : null;
    B.hold = 0;
    B.root.classList.add("asked");
    this.focus(B, groups[0], false);
    B.arrive = this.trip(B, groups[0]);
    const start = from?.getClientRects().length && !this._deep ? from : B.bar.hidden ? null : B.say;
    if (start) this.fly(start, groups[0]);
    return B.arrive;
  },
  // 依据淡下去，光圈和竖线回到停下的那一句。more：马上换下一处，光圈先不动
  unprove(B = this.beam, more) {
    if (!B?.proof) return;
    const { nodes } = B.proof;
    B.proof = null;
    if (this.player) this.markable(B, this.player);
    for (const n of nodes) n.classList.add("gone");
    B.win.setTimeout(() => nodes.forEach((n) => n.remove()), 520);
    B.root.classList.remove("asked"); // 马上换下一处的也要撤：留着，后来的光都只剩三成亮
    if (more) return;
    if (B.at) this.focus(B, B.at, true);
    this.nudge(B);
    this.fold(B, 480);
  },
  // 没在念、已经念完了：看完就收
  fold(B, ms) {
    const idle = () => !this.player || this.player.d.att !== B.att || this.player.state === "done" || this.how() === "none";
    if (idle()) B.win.setTimeout(() => { if (this.beam === B && !B.proof && !B.cite && idle()) this.dim(); }, ms);
  },
  /* ---- 点了回答里的页码（cite.js）：那几句原文亮给你看 ----
     spots：[{ src }]，头一个最要紧，页面停在它那里；frame：{ p, rect }，一块图。先翻过去，光一行行扫过来，闪两下，静静停几秒再淡掉。
     正念着的照样念，看的时候不把人拉走，“回到”还在。回 true：亮出来了 */
  async point(att, { spots = [], frame = null, rough = false, from = null, ms = 9000, still = () => true } = {}) {
    const turn = (this._point = (this._point || 0) + 1), B = await this.lamp(att, true), on = () => turn === this._point && this.beam === B && still();
    const quit = () => { if (B && this.beam === B && turn === this._point) this.fold(B, 0); return false; }; // 没亮成：为它搭的那一层也收走
    if (!B?.root || !on()) return quit();
    const box = frame ? this.laid(B, [{ p: frame.p, rects: [frame.rect], ci: [], table: true }]) : [], base = [];
    for (const x of spots) { base.push(...(x.src?.length ? await this.spotsOn(B, x.src) : [])); if (!on()) return quit(); }
    const groups = [...box, ...(await this.unveil(B, base))];
    if (!on() || !groups.length) return quit();
    this.unpoint(B, true);
    if (B.proof) this.unprove(B, true);
    const C = (B.cite = { box, base, cls: "cite" + (rough ? " dimly" : ""), t0: Date.now() });
    this.beacon(B, C, groups);
    for (const n of C.nodes) n.classList.add("hold"); // 页面停稳了才开始扫、开始闪，不然人还没看到就过去了
    Object.assign(B, { free: !!B.at, hold: 0, hand: Date.now() });
    B.root.classList.remove("citing");
    this.focus(B, C.g, false);
    B.arrive = this.trip(B, C.g);
    if (from?.isConnected) this.fly(from, C.g, true);
    await B.arrive;
    if (this.beam !== B || B.cite !== C) return true; // 翻的时候又点了别处，或者论文关了
    C.t0 = Date.now();
    for (const n of C.nodes) n.classList.remove("hold");
    B.root.classList.add("citing");
    C.timer = B.win.setTimeout(() => { if (B.cite === C) this.unpoint(B); }, ms);
    return true;
  },
  beacon(B, C, groups, still) {
    C.nodes?.forEach((n) => n.remove());
    C.veil = this.veilKey(B, C.base);
    C.nodes = this.cast(B, groups, C.cls + (still ? " set" : ""));
    let order = 0;
    if (!still && B.motion === "rich") for (const n of C.nodes) for (const i of n.children) i.firstChild.style.animationDelay = Math.min(240 + order++ * 60, 720) + "ms";
    // 挨着的几截一起看：图框和图题，一句话分成的几行
    const box = { ...groups[0].box };
    if (!B.flow) for (const { p, box: b } of groups.slice(1)) {
      const l = Math.min(box.l, b.l), t = Math.min(box.t, b.t), r = Math.max(box.l + box.w, b.l + b.w), z = Math.max(box.t + box.h, b.t + b.h);
      if (p === groups[0].p && r - l < box.w + b.w && z - t < box.h + b.h + (C.box.length ? 0.08 : 0.025)) Object.assign(box, { l, t, w: r - l, h: z - t });
    }
    C.g = { ...groups[0], box };
  },
  unpoint(B = this.beam, more) {
    const C = B?.cite;
    if (!C) return;
    B.cite = null;
    B.win.clearTimeout(C.timer);
    for (const n of C.nodes) n.classList.add("gone");
    B.win.setTimeout(() => C.nodes.forEach((n) => n.remove()), 620);
    B.root.classList.remove("citing");
    if (more) return;
    this.refocus(B);
    this.nudge(B);
    this.fold(B, 560);
  },
  // 光圈和竖线回到正念的那一句；没在念，竖线收掉
  refocus(B) { if (B.at) this.focus(B, B.at, true); else for (const s of B.sheets.values()) s.edge.classList.remove("on"); },
  // 翻过去以后译文才铺上来，或者这时开了、关了译文：那几句跟着换地方。刚亮的重新闪一遍，不然人还没看到就过去了
  async repoint(B) {
    const C = B.cite;
    if (!C?.base.length || this.veilKey(B, C.base) === C.veil) return;
    const groups = [...C.box, ...(await this.unveil(B, C.base))];
    if (this.beam !== B || B.cite !== C || !groups.length) return;
    this.beacon(B, C, groups, Date.now() - C.t0 > 2400);
    this.focus(B, C.g, true);
    if (Date.now() - C.t0 < 2400 && B.hand <= C.t0 + 40) this.glide(B, false, C.g);
  },
  // 只看一眼这一段在原文的哪里：整段亮一下。正念着别处，就给一个“回到”。mine：点的就是正念的这一句，它自己亮不了，看完接着跟
  async peek(d, p, mine) {
    const B = await this.lamp(d.att), src = [];
    if (B?.cite) { this.unpoint(B, true); this.refocus(B); }
    for (const x of p.src || []) for (const q of x || []) if (!src.some((y) => y.p === q.p && y.a === q.a)) src.push(q);
    if (B) B.once = !!mine && this.fills.get(d.noteID)?.stage === "local" && !!this.player && { i: this.player.i }; // “带过去一次”到这儿就用掉了，不留给下一句。正念的这句还在找出处的，找到了用
    const groups = B ? await this.unveil(B, await this.spotsOn(B, src.length ? src.slice(0, 40) : (await this.leadSpot(B, p)) || [])) : [];
    if (!groups.length || this.beam !== B) return void this.desk(d.att)?.navigate({ pageIndex: p.i });
    const nodes = this.cast(B, groups, "peek");
    Object.assign(B, { free: !mine && !!B.at, hold: 0, hand: mine ? B.hand : Date.now() }); // 刚过来看：先别带走
    this.trip(B, groups.find((g) => g.p === p.i) || groups[0]);
    B.win.setTimeout(() => nodes.forEach((n) => n.classList.add("gone")), 2200);
    B.win.setTimeout(() => { nodes.forEach((n) => n.remove()); if (this.beam === B && !this.player) this.dim(); }, 2800);
  },
  // 点了稿子里的一句：一道光从那句中文飞到原文，看得出是哪一句对哪一句。只在动效“丰富”时有
  // arc：就要这道弧光，不换成一群点
  fly(from, g = this.beam?.at, arc = false) {
    if (!arc && this.look().flight && this.beam) return void this.scatter(from, g);
    const B = this.beam, b = g && B.motion === "rich" && this.boxOf(B, g), frame = B?.r._iframe, inner = B?.win.frameElement, win = frame?.ownerDocument.defaultView, near = from?.ownerDocument === B?.win.document;
    if (!b || !frame || !inner || (!near && from?.ownerDocument.defaultView !== win)) return;
    const o = frame.getBoundingClientRect(), q = inner.getBoundingClientRect(), at = from.getBoundingClientRect(), a = near ? new win.DOMRect(at.left + o.left + q.left, at.top + o.top + q.top, at.width, at.height) : at, v = B.view, to = B.aim || { top: v.scrollTop, left: v.scrollLeft };
    if (!a.width || !o.width) return; // 有一边没在屏幕上
    const dx = o.left + q.left - to.left, dy = o.top + q.top - to.top, y1 = Math.min(o.bottom - 20, Math.max(o.top + q.top, (b.y0 + b.y1) / 2 + dy)), y0 = a.top + a.height / 2;
    const side = a.left >= o.right - 40, x0 = side ? a.left : a.left + a.width / 2, x1 = Math.min(o.right - 8, side ? b.x1 + dx + 4 : (b.x0 + b.x1) / 2 + dx), k = (x0 - x1) * 0.5;
    const doc = win.document, NS = "http://www.w3.org/2000/svg", svg = doc.createElementNS(NS, "svg"), d = side ? `M${x0} ${y0}C${x0 - k} ${y0} ${x1 + k} ${y1} ${x1} ${y1}` : `M${x0} ${y0}Q${x0} ${y1} ${x1} ${y1}`;
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("style", "position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483000;pointer-events:none;overflow:visible;fill:none;stroke-linecap:round");
    const ink = `rgb(${B.root.style.getPropertyValue("--a")})`;
    const runs = [[9, 0.16, 0.3], [2.5, 0.95, 0.2]].map(([w, alpha, tail]) => {
      const p = doc.createElementNS(NS, "path");
      for (const [n, x] of Object.entries({ d, pathLength: 1, stroke: ink, "stroke-width": w, "stroke-opacity": alpha, "stroke-dasharray": `${tail} 3`, "stroke-dashoffset": tail })) p.setAttribute(n, x);
      svg.append(p);
      return p.animate([{ strokeDashoffset: tail }, { strokeDashoffset: -1 }], { duration: 560, easing: "cubic-bezier(.45,.05,.25,1)", fill: "both" });
    });
    (doc.body || doc.documentElement).append(svg);
    win.setTimeout(() => { runs.forEach((x) => x.cancel()); svg.remove(); }, 620);
  },
  // 落点这一套：同一道光换成一群点。正念的这一句换句时已经飞过一趟，不再飞
  scatter(from, g) {
    const B = this.beam, n = B.proof?.g === g ? B.proof.nodes[0] : null, r = from?.getBoundingClientRect(), O = this.paneOf(B);
    if (!n || !r?.width || !O || B.motion !== "rich" || g.table || g.turned) return;
    const near = from.ownerDocument === B.win.document;
    this.launch(B, [...n.children], [], [r.left + Math.min(r.width / 2, 120) + (near ? O.x : 0), r.top + r.height / 2 + (near ? O.y : 0)]);
  },
  // 回到正在念的地方
  home(B = this.beam) {
    if (!B?.at) return;
    Object.assign(B, { free: false, hold: 0, once: true });
    this.glide(B);
  },

  /* ---- 声音走到哪，深色就流到哪 ---- */
  // 播放状态变了就来一次
  lit() {
    const P = this.player, B = this.beam, D = this._deep;
    if (D && (!P || P.state === "done" || P.d.att !== D.att || D.win.closed || (D.r.tabID && D.win.Zotero_Tabs?.selectedID !== D.r.tabID))) return this.deep(false); // 不念了，或者去看别的标签页了：栏开回来
    this.viewed();
    this.ripples();
    if (!B?.root) return;
    if (!P || P.state === "done" || P.d.att !== B.att) { // 没在念。回答还没说完的话，依据先留着
      if (!B.cite && (!B.proof || ![...this.talks.values()].some((t) => t.ac))) return this.dim();
      this.showBar(B, false);
      return;
    }
    if (this.how() === "none") return; // 只为看一眼出处搭的：念的事不归它管
    const going = P.state === "playing" || P.state === "loading";
    if (going && B.asking) this.askHere(false);
    if (going && B.proof) this.unprove(B);
    if (going && B.away) { const back = B.away.i === P.i; B.away = null; if (back) this.home(B); }
    B.bar.dataset.s = going ? "going" : P.state;
    this.nameKey(B.playB, going ? "暂停" : "接着念");
    this.showBar(B, this.capShown(B, P));
    this.place1(B, P);
    B.root.classList.toggle("still", !going);
    B.spotB.setAttribute("aria-pressed", String(this.spotOn(B)));
    for (const n of [B.root, B.bar]) n.classList.toggle("deep", !!this._deep);
    this.nameKey(B.deepB, this._deep ? "退出专注" : "专注");
    this.nameKey(B.sideB, this._deep ? "退出专注" : B.r._window.ZoteroContextPane?.collapsed ? "打开侧栏" : "回到听读");
    B.sideB.hidden = !this._deep && !B.r.tabID;
    this.nudge(B);
    this.flow(B, P);
  },
  flow(B, P) {
    const a = P.audio;
    if (B.tied !== a || !a) {
      for (const x of B.runs || []) x.cancel();
      B.runs = [];
      B.untie?.();
      B.untie = null;
      B.tied = a || null;
      B.win.clearInterval(B.ticker || 0);
      B.ticker = 0;
      if (a) {
        const same = () => this.beam === B && B.tied === a && P.audio === a, on = { timeupdate: () => { if (same()) this.along(B, P.said()); } };
        for (const t of ["loadedmetadata", "playing", "pause", "ratechange", "seeked"]) on[t] = () => { if (same()) this.flow(B, P); };
        for (const t in on) a.addEventListener(t, on[t]);
        B.untie = () => { for (const t in on) a.removeEventListener(t, on[t]); };
      } else if (P.say && P.state === "playing") { // 系统自带的声音没有时长，按字数估
        const long = ((this.sayLength(this.spoken(P.list[P.i].s, P.d.gloss)) / this.pace) * 1000) / P.rate, t0 = Date.now() - (P.guess?.() || 0) * long;
        this.arm(B, long, Date.now() - t0);
        B.ticker = B.win.setInterval(() => this.beam === B && this.along(B, Math.min(1, (Date.now() - t0) / long)), 250);
      }
    }
    const long = a && P.audio === a ? P.long() : 0;
    if (!long) return;
    if (!B.runs.length) this.arm(B, long, P.said() * long);
    for (const x of B.runs) { x.currentTime = P.said() * long; x.playbackRate = a.playbackRate; if (a.paused) x.pause(); else x.play(); }
  },
  along(B, t) {
    if (B.part) this.step(B, B.part[0] + (B.part[1] - B.part[0]) * t);
  },
  arm(B, ms, now) {
    if (B.motion === "off") return;
    const [f, t] = B.part || [1, 1], clip = (v) => Math.min(1, Math.max(0, v)), run = (el, x0, x1, p0, p1, make) => {
      const frames = [[0, x0], [p0, x0], [p1, x1], [1, x1]].map(([offset, x]) => ({ offset: clip(offset), ...make(x) })), k = el.animate(frames, { duration: Math.max(1, ms), fill: "both", easing: "linear" });
      k.currentTime = now;
      B.runs.push(k);
    };
    for (const l of B.now?.lines || []) {
      const at = (v) => clip((v - l.a) / (l.z - l.a || 1)), when = (v) => clip((v - f) / (t - f || 1)), x0 = at(f), x1 = at(t);
      run(l.b, x0, x1, when(l.a), Math.max(when(l.a), when(l.z)), (x) => ({ transform: l.table ? `scaleX(${x})` : `translateX(${(x - 1) * 100}%)` }));
    }
  },
  dim() {
    if (this._deep && (this.gone || this.how() === "none")) this.deep(false);
    const B = this.beam;
    if (!B) return;
    this.beam = null;
    if (this.player) this.leave(this.player.itemID);
    for (const f of [...B.off, () => B.untie?.()]) try { f(); } catch (e) {} // 阅读器可能已经关了
    try {
      B.win.clearInterval(B.ticker || 0);
      B.win.cancelAnimationFrame(B.raf || 0);
      B.stage?.stop();
      B.flock?.stop();
      for (const n of [B.root, B.bar, B.back]) if (n) { n.classList.add("bye"); n.classList.remove("dimmed", "show"); }
      const clear = () => { for (const n of [B.root, B.bar, B.back, B.css]) n?.remove(); };
      if (this.gone) clear(); else B.win.setTimeout(clear, 460);
    } catch (e) {}
  },

  /* ---- 专注：两边的栏收起来，只剩论文、光和字幕。空格停和念，左右键换句，回车提问，Esc 出来 ---- */
  deep(on = !this._deep) {
    const B = this.beam, D = this._deep;
    if (!on) {
      if (!D) return;
      this._deep = null;
      for (const f of D.off) try { f(); } catch (e) {}
      // 本来开着的才开回去。论文已经关了，就改 Zotero 记着的，下次打开照旧
      try { if (D.pane) D.win.ZoteroContextPane.collapsed = false; } catch (e) {}
      if (D.side) {
        try { D.r.toggleSidebar(true); } catch (e) {}
        try { D.win.Zotero_Tabs.updateSidebarState("reader", { open: true }); Zotero.Reader._sidebarOpen = true; } catch (e) {}
      }
      return this.lit();
    }
    if (D || !B?.root || !this.player) return;
    this._capOff = 0; // 专注的时候按钮都在字幕条上
    const r = B.r, win = r._window, pane = win.ZoteroContextPane, keys = (e) => this.deepKey(e), off = [];
    for (const t of [win, r._iframeWindow]) { const w = Components.utils.unwaiveXrays(t); w.addEventListener("keydown", keys, true); off.push(() => w.removeEventListener("keydown", keys, true)); }
    // 论文暗下去的时候，上面那条工具栏一起暗；鼠标移上去再亮
    const doc = Components.utils.unwaiveXrays(r._iframeWindow).document, css = doc.createElement("style"), top = doc.documentElement;
    css.className = "rcl-css";
    css.textContent = this.DUSK_CSS;
    doc.head.append(css);
    off.push(() => { top.classList.remove("rcl-dusk"); top.style.removeProperty("--rcl-veil"); top.style.removeProperty("--rcl-t"); css.remove(); });
    const dusk = (dim) => { top.style.setProperty("--rcl-veil", this.beam?.root.classList.contains("dark") ? "rgb(0 0 0 / .58)" : "rgb(22 20 18 / .3)"); top.style.setProperty("--rcl-t", this.beam?.motion === "off" ? "0ms" : "420ms"); top.classList.toggle("rcl-dusk", dim); };
    // 换到别的标签、关掉这篇、关掉窗口：都算出来了
    const id = Zotero.Notifier.registerObserver({ notify: () => this.lit() }, ["tab"], "readingcard-listen"), bye = () => this.deep(false);
    win.addEventListener("unload", bye);
    off.push(() => Zotero.Notifier.unregisterObserver(id), () => win.removeEventListener("unload", bye));
    this._deep = { r, win, att: B.att, off, dusk, pane: !!r.tabID && !!pane && !pane.collapsed, side: !!r._internalReader?._state?.sidebarOpen };
    if (this._deep.pane) pane.collapsed = true;
    if (this._deep.side) r.toggleSidebar(false);
    this.home(B);
    this.lit();
    this.toast("动一下鼠标，按钮就出来　空格：停 / 念　回车：提问　Esc：退出");
  },
  deepKey(e) {
    const P = this.player, n = Components.utils.unwaiveXrays(e.composedTarget || e.target);
    if (!this._deep || !P || e.ctrlKey || e.metaKey || e.altKey || n?.closest?.("input, textarea, select, [contenteditable]") || (/^(?: |Enter)$/.test(e.key) && n?.closest?.("button, a"))) return;
    const B = this.beam, go = (k) => () => { this.rejoin(); this.jump(Math.max(0, Math.min(P.list.length - 1, P.i + k))); };
    const act = { Escape: () => (B?.asking ? this.askHere(false, true) : this.unhear() || this.deep(false)), " ": () => { if (!this.runs(P)) { this.rejoin(); this.home(); } this.toggle(P.item, P.kind); }, ArrowLeft: go(-1), ArrowRight: go(1), Enter: B?.bar && !B.bar.hidden && (() => (B.asking ? B.askQ.focus() : this.askHere())) }[e.key];
    if (!act) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!e.repeat) act();
  },
  /* ---- 真的标进 PDF ---- */
  // 标完没人动过。Zotero 新建时两个时间一样；这回开着 Zotero 标的，还比一比颜色、批注、字和位置，刚标完就改的也认得出
  untouched(a) {
    const was = this._fresh?.get(a.libraryID + "/" + a.key);
    return !(Zotero.Date.sqlToDate(a.dateModified, true) - Zotero.Date.sqlToDate(a.dateAdded, true)) && (was === undefined ? !a.annotationColor || a.annotationColor.toLowerCase() === this.INK.toLowerCase() : was === this.inkPrint(a));
  },
  inkPrint: (a) => JSON.stringify([a.annotationColor, a.annotationComment || "", a.annotationText, a.annotationPosition]),
  inks: (att) => { const a = Zotero.Items.get(att); return a?.isFileAttachment?.() ? a.getAnnotations().filter((x) => x.annotationType === "highlight" && x.hasTag(RCListen.MARK)) : []; },
  // 有一回可能是估的位置，左右容得下几个字母的差别
  near(a, b) {
    const same = (x, y) => x.length === y.length && x.every((r, i) => r.every((v, k) => Math.abs(v - y[i][k]) < (k % 2 ? 3 : 15)));
    return a.pageIndex === b.pageIndex && same(a.rects, b.rects) && same(a.nextPageRects || [], b.nextPageRects || []);
  },
  // 这一句已经标了没有
  jotted(P, x) {
    const key = x.src && this.code(x.src), at = (this._inked ||= new Map()).get(P.d.att + "|" + key);
    const a = at && Zotero.Items.getByLibraryAndKey(P.item.libraryID, at);
    return a && !a.deleted ? a : null;
  },
  // 这几处在标注里怎么写：一页，或者连着的两页
  posOf(groups) {
    const [p, q] = [...new Set(groups.map((g) => g.p))], of = (n) => groups.filter((g) => g.p === n).flatMap((g) => g.rects), two = q === p + 1;
    return { pages: two ? [p, q] : [p], position: { pageIndex: p, rects: of(p), ...(two ? { nextPageRects: of(q) } : {}) } };
  },
  inkAt(att, position) {
    return this.inks(att).find((a) => this.near(JSON.parse(a.annotationPosition), position));
  },
  // Zotero 重开以后，上回标过的按位置认回来
  async recall(B, P, x) {
    if (!this.inks(P.d.att).length) return;
    const groups = (await this.places(B, x.src, 6000)).filter((g) => !g.table), was = groups.length && this.inkAt(P.d.att, this.posOf(groups).position);
    if (!was) return;
    (this._inked ||= new Map()).set(P.d.att + "|" + this.code(x.src), was.key);
    if (this.beam === B && this.player === P && P.list[P.i] === x) B.markB.setAttribute("aria-pressed", "true");
  },
  // 点一下标上，再点一下收掉；连着点几下，照最后一下办。always：边听边标，只标不收
  jot(P, always) {
    const x = P.list[P.i], B = this.beam, turn = this._swept?.get(P.d.att);
    if (!x.src?.length) return Promise.resolve();
    if (x.src[0].r) { if (!always) this.toast("这句只对到大概的位置，不往 PDF 里标。"); return Promise.resolve(); }
    const key = P.d.att + "|" + this.code(x.src), plan = (this._plan ||= new Map()), was = plan.get(key), mine = { want: !!always || !(was ? was.want : this.jotted(P, x)) };
    if (always && was) return Promise.resolve();
    plan.set(key, mine);
    return (this._ink = (this._ink || Promise.resolve()).then(() => this.ink(P, x, always, B, turn, mine)).catch((e) => { Zotero.logError(e); if (!always) this.toast("没标上：" + this.plain(e)); }).then(() => { if (plan.get(key) === mine) plan.delete(key); }));
  },
  // B、turn：点的时候是哪个窗口、一共收过几回。正好念完了，光撤了，点过的照标；后来点了“收掉这些标注”，还排着队的就不标
  async ink(P, x, always, B = this.beam, turn = this._swept?.get(P.d.att), mine) {
    const key = P.d.att + "|" + this.code(x.src), no = () => this.gone || this._swept?.get(P.d.att) !== turn || (!!mine && this._plan?.get(key) !== mine);
    if (no()) return;
    const att = Zotero.Items.get(P.d.att), had = this.jotted(P, x), off = () => no() || this.player !== P || B?.att !== P.d.att || (this.beam && this.beam.att !== P.d.att) || B.r?._isTabClosed === true;
    if (!had && this.beam?.att === P.d.att) await (B = this.beam).ready; // 高亮关过又开、换过窗口：用现在这一个
    if (!had && off()) return; // 排队等标的工夫，可能已经换了论文。收掉不用看论文在不在眼前
    if (!att || att.deleted || Zotero.Libraries.get(att.libraryID)?.editable === false) throw new Error("这份 PDF 现在不能标注。");
    if (!!had === (always || (mine ? mine.want : !had))) { // 已经是要的样子
      if (always) return;
    } else if (had) {
      if (!this.untouched(had)) return this.toast("这条标注你改过，留着没动。");
      await had.eraseTx();
      this._inked.delete(key);
      this._fresh?.delete(had.libraryID + "/" + had.key);
    } else if (B?.text) {
      const groups = (await this.places(B, x.src, 6000)).filter((g) => !g.table);
      if (off()) return;
      if (!groups.length) { if (!always) this.toast("表格不标，光只圈出来。"); return; }
      const { pages, position } = this.posOf(groups), [p] = pages, was = this.inkAt(P.d.att, position); // 上回听的时候标过
      if (was) (this._inked ||= new Map()).set(key, was.key);
      else {
        const T = B.text.page(p), raw = pages.map((k) => this.textOf(B.text.page(k), groups.filter((g) => g.p === k).flatMap((g) => g.ci))).join(" "), label = B.text.pm.zot(p) || String(p + 1);
        const n = T.chars.slice(0, Math.max(0, groups[0].ci[0])).filter((c) => c.c.trim()).length, top = Math.max(0, Math.floor(T.view[3] - position.rects[0][3])), pad = (v, k) => String(Math.min(v, 10 ** k - 1)).padStart(k, "0");
        // 说的是同一句原文的几句中文，一起写在批注里
        const say = P.list.filter((y) => y.k === x.k && y.src && this.code(y.src) === this.code(x.src)).map((y) => y.s.replace(/〔[^〕]*〕/g, "")).join("");
        // 老排版的等号、减号、破折号取出来是别的字：标注里写的是给人看的字，照整篇的用法换回来。位置还是 PDF 里那几个字
        const K = /[¼½þðÞ\x00-\x1f\x8a]|\sZ\s|\d\s?e\s?[\d.−+-]|\se\s/.test(raw) ? await Promise.race([this.bookOf(P.d.att), Zotero.Promise.delay(6000)]).catch(() => null) : null, text = K?.units?.fix?.(raw) ?? raw;
        if (no() || att.deleted) return; // 标在哪、写什么都定了：念完了、换了论文也照写
        const a = await Zotero.Annotations.saveFromJSON(att, { key: Zotero.DataObjectUtilities.generateKey(), type: "highlight", color: this.INK, text, comment: say, pageLabel: label, sortIndex: `${pad(p, 5)}|${pad(n, 6)}|${pad(top, 5)}`, position, tags: [{ name: this.MARK }] });
        (this._inked ||= new Map()).set(key, a.key);
        if (a?.key) (this._fresh ||= new Map()).set(a.libraryID + "/" + a.key, this.inkPrint(a));
      }
    }
    if (B && this.beam === B && this.player) B.markB.setAttribute("aria-pressed", String(!!this.jotted(this.player, this.player.list[this.player.i])));
    this.emit(P.itemID);
  },
  textOf(P, ci) {
    const want = new Set(ci);
    let out = "";
    for (const r of this.rows(P)) {
      let a = -1, b = -1;
      r.ci.forEach((c, k) => { if (want.has(c)) { if (a < 0) a = k; b = k; } });
      if (a < 0) continue;
      const t = r.text.slice(a, b + 1).trim();
      out = /\p{L}-$/u.test(out) && /^\p{Ll}/u.test(t) ? out.slice(0, -1) + t : out + (out ? " " : "") + t;
    }
    return out;
  },
  // 收掉听读时标的：自己改过颜色、写过批注的留着
  async sweepInk(att) {
    (this._swept ||= new Map()).set(att, (this._swept.get(att) || 0) + 1); // 排着队还没写的：不写了
    for (const k of [...(this._plan || new Map()).keys()]) if (k.startsWith(att + "|")) this._plan.delete(k);
    await Promise.race([this._ink, Zotero.Promise.delay(400)]); // 正在写的那一条，等它写完一起收
    const all = this.inks(att), mine = all.filter((a) => this.untouched(a));
    if (mine.length) await Zotero.Items.erase(mine.map((a) => a.id));
    for (const a of mine) this._fresh?.delete(a.libraryID + "/" + a.key);
    for (const k of [...(this._inked || new Map()).keys()]) if (k.startsWith(att + "|")) this._inked.delete(k);
    if (this.beam?.att === att) this.beam.markB.setAttribute("aria-pressed", "false");
    return { gone: mine.length, left: all.length - mine.length };
  },
  /* ---- 选中原文里的一句：从这里听 ---- */
  onPick({ reader, doc, params, append }) {
    const item = ReadingCard.target(reader?._item), pos = params?.annotation?.position;
    if (!item?.isRegularItem?.() || !pos?.rects?.length) return;
    // 正念着的那份排第一，再是旁边正看着的
    const P = this.player, here = (d) => (d?.att === reader.itemID ? d : null), shown = [...this.bodies].find((b) => here(b._rl?.d) && this.onShow(b))?._rl.d;
    const ready = (P && !["done", "err"].includes(P.state) && here(P.d)) || shown || here(P?.d);
    const b = doc.createElement("button"), ico = RCView.icon(doc, "phones"), t = doc.createElement("span");
    for (const k of ["width", "height"]) ico.setAttribute(k, "15");
    t.textContent = "从这里听";
    b.append(ico, t);
    b.className = "rcl-from";
    b.setAttribute("style", "display:flex;align-items:center;justify-content:center;gap:6px;width:100%;min-height:30px;margin-top:6px;padding:0 12px;border:0;border-radius:6px;font:inherit;font-size:12px;font-weight:600;color:inherit;background:rgba(128,128,128,.16);cursor:pointer");
    b.addEventListener("click", async () => {
      if (this.gone) return;
      b.disabled = true;
      // 找的这一会儿，用户自己按了播放、暂停、换了句：听他后来的。把论文关了：不找了，再找会把它又打开
      const mine = this.touch(), late = () => mine !== this.touched || !(Zotero.Reader._readers || []).some((r) => r === reader && r._isTabClosed !== true);
      try {
        let d = ready, i = -1;
        for (const k of ["full", "talk", "trans"]) if (!d && this.notes(item, k).length) d = here(await this.load(item, k, null, k === "trans" ? reader.itemID : undefined)); // 照另一份 PDF 写的不算
        d ||= await this.readAlong(item, "orig", await this.readPaper(item, null, Zotero.Items.get(reader.itemID))); // 一份稿子都没有：照着原文念
        // 念的就是找过的这一份：找的时候笔记被改了、换了一份，照新的再找一遍
        for (let k = 0; k < 4; k++) {
          if (late()) return;
          if (d.noteID && (this.thin(d) || this.edited(d))) await this.fill(item, d.kind, d)?.local; // 旧稿先对一遍，不然只找得到这一页的头一句
          if (late()) return;
          i = await this.sentenceAt(d, reader.itemID, pos);
          const now = d.noteID ? here(await this.load(item, d.kind, null, d.att)) : d;
          if (late()) return;
          if (!now) { t.textContent = "这份稿子刚被删掉了"; return; }
          if (now === d || this.sameText(now, d)) break;
          d = now;
        }
        if (i < 0) { t.textContent = "稿子里没有讲到这里"; return; }
        this.unpick(reader);
        if (this.beam) Object.assign(this.beam, { free: false, hold: 0 });
        // 旁边那一栏还是张空卡（没有稿子）：换到正念的这一种，暂停键才找得到
        for (const x of this.bodies) if (x._rl?.item.id === item.id && !x._rl.d && x._rl.kind !== d.kind) { x._rl.kind = d.kind; this.paint(x, true); }
        await this.play(item, d.kind, i, d);
      } catch (e) { Zotero.logError(e); t.textContent = "没找到，换一句试试"; } finally { b.disabled = false; }
    });
    append(b);
  },
  sameText: (a, b) => a.noteID === b.noteID && a.paras.length === b.paras.length && a.paras.every((p, k) => p.who === b.paras[k].who && p.s.join("\n") === b.paras[k].s.join("\n")),
  // 蓝色的选区和弹出来的菜单收掉，别挡着光
  unpick(reader) {
    const I = reader._internalReader;
    for (const k of ["_primaryView", "_secondaryView", "_primarySDTView", "_secondarySDTView"]) try {
      const v = I[k];
      if (v?._setSelectionRanges) { v._setSelectionRanges(); v._render(); } else v?._iframeWindow.getSelection().removeAllRanges();
    } catch (e) { Zotero.logError(e); }
  },
  // 选中的地方，稿子里是哪一句：盖住得最多的那句；一句都没盖住，就从它后面最近的一句念
  async sentenceAt(d, att, pos) {
    const doc = await ReadingCard.airDoc(Zotero.Items.get(att), [], true), P = doc && (await doc.ensure(pos.pageIndex));
    if (!P) return -1;
    const ix = RCAir.index([P], false), hit = (c) => pos.rects.some((r) => (c.x0 + c.x1) / 2 >= r[0] && (c.x0 + c.x1) / 2 <= r[2] && (c.y0 + c.y1) / 2 >= r[1] - 1 && (c.y0 + c.y1) / 2 <= r[3] + 1);
    let a = -1, b = -1;
    ix.map.forEach(([, ci], k) => { if (hit(P.chars[ci])) { if (a < 0) a = k; b = k; } });
    const list = this.flat(d), index = (p) => (p === pos.pageIndex ? ix : null);
    let best = -1, most = 0, next = -1, near = Infinity;
    if (a >= 0) list.forEach((x, k) => {
      for (const s of x.src || []) {
        if (s.p !== pos.pageIndex) continue;
        const f = this.findSpot(s, index, doc.n) || s, n = Math.min(b, f.a + f.n - 1) - Math.max(a, f.a) + 1;
        if (n > most) { most = n; best = k; }
        if (f.a > b && f.a - b < near) { near = f.a - b; next = k; }
      }
    });
    if (best >= 0) return best;
    if (next >= 0) return next;
    return list.findIndex((x) => this.leafOf(d, x.p, x.n).i === pos.pageIndex);
  },

  DUSK_CSS: `
.toolbar::after { content: ""; position: absolute; inset: 0; background: var(--rcl-veil); opacity: 0; pointer-events: none; transition: opacity var(--rcl-t); }
.rcl-dusk .toolbar:not(:hover, :focus-within)::after { opacity: 1; }`,

  LIGHT_CSS: `
.rcl { position: absolute; left: 0; top: 0; width: 0; height: 0; z-index: 9; pointer-events: none; }
html > .rcl { z-index: 2147483000; }
.rcl-p { position: absolute; mix-blend-mode: multiply; }
.rcl.dark .rcl-p { mix-blend-mode: screen; }
.rcl-l { position: absolute; overflow: hidden; border-radius: 3px; }
.rcl-l > q, .rcl-l > b { position: absolute; inset: 0 auto 0 0; display: block; quotes: none; }
/* 底色：从左扫到右，前头带一点亮，扫完只剩淡淡一层 */
.rcl-l > q { width: calc(100% + 72px); background: linear-gradient(90deg, rgb(var(--a) / .15) calc(100% - 72px), rgb(var(--a) / .62)); }
/* 念到这儿：前沿是软的 */
.rcl-l > b { width: calc(100% + 16px); background: linear-gradient(90deg, rgb(var(--a) / .27) calc(100% - 16px), rgb(var(--a) / 0)); transform: translateX(-100%); }
.rcl.dark .rcl-l > q { background: linear-gradient(90deg, rgb(var(--a) / .2) calc(100% - 72px), rgb(var(--a) / .7)); }
.rcl.dark .rcl-l > b { background: linear-gradient(90deg, rgb(var(--a) / .34) calc(100% - 16px), rgb(var(--a) / 0)); }
.rcl[data-motion="rich"] .rcl-l > q { animation: rcl-in 460ms cubic-bezier(.16, 1, .3, 1) both; }
.rcl[data-motion="subtle"] .rcl-g { animation: rcl-show 160ms both; }
.rcl-g { transition: opacity 480ms cubic-bezier(.32, .72, 0, 1); }
.rcl[data-motion="off"] .rcl-g { transition: none; }
.rcl-g.gone { opacity: 0; }
.rcl[data-motion] .rcl-g.set, .rcl[data-motion] .rcl-g.set q { animation: none; }
/* 这句话原文里没有：光淡下去等下一句。只对到大概位置的：淡一点，竖线断开 */
.rcl.adrift .rcl-g:not(.proof, .peek, .cite) { opacity: .3; }
.rcl.adrift .rcl-edge.on { opacity: .25; }
.rcl.rough .rcl-g:not(.proof, .peek, .cite) .rcl-l { opacity: .62; }
.rcl.rough .rcl-edge.on { background: repeating-linear-gradient(rgb(var(--a)) 0 5px, transparent 5px 9px); }
.rcl-g.peek q { filter: saturate(1.25); }
/* 回答的依据：整句亮着，停下的那一句先退到后面 */
.rcl-g.proof:not(.table, .turned) q { background: linear-gradient(90deg, rgb(var(--a) / .34) calc(100% - 72px), rgb(var(--a) / .7)); }
.rcl.asked .rcl-g:not(.proof, .peek) { opacity: .3; }
.rcl.asked .rcl-edge.on { opacity: 1; }
/* 点了回答里的页码：光一行行扫过来，整句闪两下，再静静停着。四周只在头两秒暗一下 */
.rcl-g.cite:not(.table, .turned) .rcl-l > q { background: linear-gradient(90deg, rgb(var(--a) / .42) calc(100% - 72px), rgb(var(--a) / .85)); }
.rcl.dark .rcl-g.cite:not(.table, .turned) .rcl-l > q { background: linear-gradient(90deg, rgb(var(--a) / .46) calc(100% - 72px), rgb(var(--a) / .9)); }
.rcl-g.cite.dimly:not(.table, .turned) .rcl-l > q { background: linear-gradient(90deg, rgb(var(--a) / .2) calc(100% - 72px), rgb(var(--a) / .5)); }
.rcl[data-motion="rich"] .rcl-g.cite { animation: rcl-beat 1500ms cubic-bezier(.45, 0, .55, 1) 860ms; }
.rcl[data-motion] .rcl-g.cite.gone { animation: none; }
.rcl[data-motion] .rcl-g.cite.hold, .rcl[data-motion] .rcl-g.cite.hold * { animation-play-state: paused; }
.rcl.citing .rcl-g:not(.cite) { opacity: .3; }
.rcl.citing .rcl-edge.on { opacity: 1; background: rgb(var(--a)); }
.rcl[data-motion="rich"].citing .rcl-hole { animation: rcl-hush 2600ms cubic-bezier(.45, 0, .55, 1); }
/* 表格：整张描一圈边 */
.table > .rcl-l { box-sizing: content-box; margin: -10px 0 0 -12px; padding: 0 24px 20px 0; border-radius: 8px; box-shadow: inset 0 0 0 1.5px rgb(var(--a) / .5); }
.table > .rcl-l > q { width: 100%; background: rgb(var(--a) / .07); }
.table > .rcl-l > b { inset: auto 0 0; width: 100%; height: 3px; background: rgb(var(--a) / .8); transform: scaleX(0); transform-origin: 0 50%; }
.cite.table > .rcl-l { box-shadow: inset 0 0 0 2.5px rgb(var(--a) / .85); }
.turned > .rcl-l > q, .turned > .rcl-l > b { width: 100%; background: rgb(var(--a) / .16); }
/* 左边的竖线：滑到下一句，听过的留一道浅的 */
.rcl-edge { position: absolute; width: 3px; min-height: 3px; border-radius: 3px; background: rgb(var(--a)); opacity: 0; transform-origin: 50% 0; }
.rcl-edge.on { opacity: 1; }
.rcl-edge.past { width: 2px; opacity: .24; }
.rcl[data-motion="rich"] .rcl-edge.on:not(.jump) { transition: left 420ms cubic-bezier(.32, .72, 0, 1), top 420ms cubic-bezier(.32, .72, 0, 1), height 420ms cubic-bezier(.32, .72, 0, 1), opacity 240ms; }
.rcl[data-motion="rich"] .rcl-edge.on.jump { animation: rcl-draw 420ms cubic-bezier(.16, 1, .3, 1) both; }
.rcl.still .rcl-edge.on { opacity: .55; }
/* 聚光：别处暗一点，光圈跟着这一句走 */
.rcl-hole { position: absolute; border-radius: 8px; box-shadow: 0 0 0 5000px rgb(22 20 18 / .115); opacity: 0; transition: opacity 420ms; }
.rcl.dark .rcl-hole { box-shadow: 0 0 0 5000px rgb(0 0 0 / .4); }
.rcl.dimmed .rcl-hole { opacity: 1; }
/* 专注：再盖一层，两层合起来是 .3（深色 .58），慢慢暗下去 */
.rcl-hole::after { content: ""; position: absolute; inset: 0; border-radius: inherit; box-shadow: 0 0 0 5000px rgb(22 20 18 / .21); opacity: 0; transition: opacity 420ms; }
.rcl.dark .rcl-hole::after { box-shadow: 0 0 0 5000px rgb(0 0 0 / .3); }
.rcl.deep .rcl-hole::after { opacity: 1; }
.rcl[data-motion="off"] .rcl-hole, .rcl[data-motion="off"] .rcl-hole::after { transition: none; }
.rcl[data-motion="rich"] .rcl-hole:not(.jump) { transition: opacity 420ms, left 420ms cubic-bezier(.32, .72, 0, 1), top 420ms cubic-bezier(.32, .72, 0, 1), width 420ms cubic-bezier(.32, .72, 0, 1), height 420ms cubic-bezier(.32, .72, 0, 1); }
.rcl.bye, .rcl-bar.bye, .rcl-back.bye { opacity: 0; transition: opacity 420ms; }
/* 动效关着：来和去都是一下子 */
.rcl[data-motion="off"].bye, .rcl-bar[data-motion="off"].bye, .rcl-back[data-motion="off"], .rcl-back[data-motion="off"]:is(.bye, .show) { transition: none; }
@keyframes rcl-in { from { transform: translateX(-100%); } }
@keyframes rcl-draw { from { transform: scaleY(0); } }
@keyframes rcl-show { from { opacity: 0; } }
@keyframes rcl-beat { 0%, 44%, 100% { opacity: 1; } 22%, 68% { opacity: .22; } }
@keyframes rcl-hush { 0%, 100% { opacity: 0; } 18%, 62% { opacity: 1; } }

`,
});

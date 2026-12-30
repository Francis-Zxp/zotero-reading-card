/* 听读的脸面：六套样子共用的底子。
   声音怎么变成画面（tones、beat），画布怎么只在有动静时才画（easel），屏幕上的字怎么跟着声音亮（wording、lyric）。
   每一套样子自己在 look-*.js 里，只管怎么画；怎么排在 looks.css 里。换样子不停声音 */
Object.assign(RCListen, {
  /* 名字 → { name, about, dark 卡片自己是深色的, axis: "whole" 横着是整篇、点哪从哪一句念, disc 是个圆盘,
     panel() 和 bar()：播放台、字幕条各要几支画笔：bg 铺在卡片底下，wave 单独一块，line 画在字底下，disc 圆盘 }，由 look-*.js 填 */
  LOOKS: {},
  ORDER: ["edge", "flow", "tide", "land", "ink", "star"],
  lookKey() {
    const k = this.pref("look");
    return this.LOOKS[k] ? k : this.ORDER.find((x) => this.LOOKS[x]) || "";
  },
  look() { return this.LOOKS[this.lookKey()] || {}; },
  setLook(k) {
    if (!this.LOOKS[k] || k === this.lookKey()) return;
    ReadingCard.setPref("listen.look", k);
    this.beam?.flock?.stop(); // 上一套的点还在飞：收掉
    for (const b of this.bodies) if (b._rl) this.dress(b, true);
    this.barOn();
    if (this.beam?.bar) this.dressBar(this.beam);
  },

  /* ---- 给播放台换上现在这一套 ----
     样子只有两处不同：looks.css 里按 data-rl 排，这里按画笔挂画布。稿子、按钮、念到哪都不动。
     live：正开着换，高矮慢慢过去 */
  dress(body, live) {
    const S = body._rl;
    if (!S?.face || this.gone) return;
    const k = this.lookKey(), L = this.LOOKS[k] || {}, root = S.root, put = () => { root.dataset.rl = k; root.toggleAttribute("data-dark", !!L.dark); this.skin(S); };
    S.stage?.stop();
    S.stage = null;
    if (live && root.dataset.rl !== k) { RCMotion.resize(S.face, put); RCMotion.wipe(S.main); this.lineTop(S); } else put();
    const demo = S.demoAs, wide = this.wide(S), id = demo?.id || S.item.id, wave = demo?.wave || S.waveBox, verse = () => demo?.verse || (wide ? this.lineSung(S) : S.verse), pens = L.panel?.() || {};
    const layers = [
      pens.bg && { host: S.bg, paint: pens.bg },
      pens.wave && wave && { host: wave, paint: pens.wave },
      pens.line && (demo ? demo.line : wide ? S.glide : S.started && S.lineIn) && { host: demo ? demo.line : wide ? S.glide : S.lineIn, paint: pens.line, spots: verse, shift: wide && !demo ? () => (S.goal ?? 0) - (S.gy ?? S.goal ?? 0) : null },
    ].filter(Boolean);
    for (const l of layers) if (L.res) l.res = (w, h) => L.res(w, h, root.ownerDocument.defaultView);
    const X = (S.stage = this.easel(id, S.face, layers, {
      motion: () => root.getAttribute("data-rc-motion") || "rich",
      each: (f) => (demo ? demo.each?.(f) : this.sing(S, f)),
      spot: () => (demo || !S.d ? null : { d: S.d, kind: S.kind, i: S.i || 0 }),
      work: () => { const T = !demo && !S.d && this.task(S.item, S.kind); return T?.ac ? T : null; },
      bad: () => S.root.dataset.v === "err",
      full: () => S.full,
    }));
    if (pens.wave && wave && (demo || S.d)) this.slider(wave, id, X, L.axis !== "whole" ? { mine: demo ? null : () => this.hears(S) } : demo ? { ...demo.whole, inset: L.inset, disc: L.disc } : { jump: (f, i = this.whichAt(this.chart(S.d, S.kind), f)) => S.jump(i), at: () => this.whole(S), name: (f) => this.placeName(S, this.whichAt(this.chart(S.d, S.kind), f)), inset: L.inset, disc: L.disc });
    else if (wave) for (const a of ["role", "tabindex", "aria-label", "aria-valuemin", "aria-valuemax", "aria-valuenow", "aria-valuetext"]) wave.removeAttribute(a);
  },
  // 深色的几套占满时，整栏都是它自己的颜色。自己挑的背景直接写在元素上，样式表盖不住，在这里让开。again：背景刚换过
  skin({ root, full }, again) {
    const own = !!full && root.hasAttribute("data-dark");
    if (own ? root._own && !again : !root._own) return;
    root._own = own;
    RCTheme.dress(root, own ? { ...RCTheme.dressed(), look: "zotero" } : undefined);
  },
  // 样式表比界面晚到一步（装上新版的头一刻）：高矮、颜色重新量一遍
  styled(doc) { for (const b of this.bodies) if (b._rl && b.ownerDocument === doc) { this.lineTop(b._rl); b._rl.stage?.tone(); } },
  // 稿子摆在眼前（占满，或者打开了“看稿子”）：正在念的那句就在稿子里亮，上面不再重复一遍
  wide: (S) => !!S.d && (!!S.full || !!ReadingCard.pref("listen.script", false)),
  lineSung: (S) => (S.sung?.line === S.lines?.[S.i] ? S.sung : null), // 手按着稿子时，换上字的还是上一句：它就停在念完的样子，不照着新的一句再亮一遍
  whole(S) { const c = this.chart(S.d, S.kind), i = Math.min(c.n - 1, S.i || 0); return { now: i + 1, max: c.n, text: `第 ${i + 1} 句，共 ${c.n} 句，${this.placeName(S, i)}` }; },
  pageOn(S, i) { const p = S.paraOf[i]; return p ? this.leafOf(S.d, p, i - S.paraOf.indexOf(p)).page : ""; },
  placeName(S, i) { const h = S.heads.findLast((x) => x.at <= i); return `${h?.head || ""} · 第 ${this.pageOn(S, i)} 页`; },

  /* ---- 每一帧：字亮到哪，长句子往上让一行 ---- */
  // 一句字亮到哪。回 true：往前走了一个字
  carry(V, f, X) {
    const at = f.idle || f.kind === "rest" || f.kind === "done" ? 2 : f.at;
    if (!V || !!V.talk !== ["hear", "think", "say"].includes(f.kind) || (f.hold && at < 2)) return false; // 两句之间：新的一句已经摆上了，还没开口，先不亮
    const peaks = f.peaks || (f.going ? null : V.peaks); // 系统声音开口了才清掉上一份录音的停顿
    if ((peaks && !V.timed) || (V.peaks && V.peaks !== peaks)) { V.time(peaks); X?.fresh(); } // 译文配原声只标 timed，不拿停顿对字
    return V.run(at);
  },
  sing(S, f) {
    if (!this.wide(S)) {
      const on = this.carry(S.verse, f, S.stage);
      if (S.verse && (on || S.lineIn?._top == null)) this.roll(S, S.verse);
    } else if (!S.sung && S.lines?.[S.i] && !S.list.matches(":active")) this.setSung(S); // 念到的时候正选着它的字，没换上：不选了，马上补
    if (this.lineSung(S)) this.carry(S.sung, f, S.stage); else S.sung?.run(2);
    if (S.root.dataset.s !== f.kind) S.root.dataset.s = f.kind;
    S.part = f.part;
    if (S.leftN && f.t - (S.leftN.t || 0) > 240) { S.leftN.t = f.t; this.countdown(S, f.kind); }
  },
  // 一句话只露两行：念到第二行，就整个往上让一行，下一行先看得见
  roll(S, V) {
    const u = V.list[Math.max(0, Math.min(V.list.length - 1, V.i))], box = S.lineIn;
    if (!u || !box?.isConnected || !S.line.clientHeight) return;
    const lh = (S.rowH ||= parseFloat(box.ownerDocument.defaultView.getComputedStyle(box).lineHeight) || 28), rows = Math.round(box.scrollHeight / lh), show = S.show || Math.max(1, Math.round(S.line.clientHeight / lh)), top = V.i >= V.list.length || V.i < 0 ? 0 : Math.max(0, Math.min(rows - show, Math.round((u.el.offsetTop - (box.firstElementChild?.offsetTop || 0)) / lh)));
    if (box._top === top) return;
    box._top = top;
    box._lid = top ? (top + 0.5) * lh : 0; // 滚上去的几行，底下的声音也不画
    box.style.transform = top ? `translateY(${-top * lh}px)` : "";
    box.style.setProperty?.("--up", top); // 字幕条的字纹：第三行的字头要裁掉，裁的地方跟着一起滚
  },
  // 宽窄、字号变了：折行也变了，念到的那一行重新带到眼前。停着的时候没有下一帧，当场量
  reroll(S) {
    if (!S.lineIn) return;
    this.lineTop(S);
    if (S.verse) this.roll(S, S.verse);
    S.stage?.fresh();
    S.stage?.wake();
  },
  // 还剩几分几秒。S.part：这一句念了几成
  countdown(S, kind = "") {
    const c = this.chart(S.d, S.kind), i = Math.min(c.n - 1, S.i || 0), sec = Math.max(0, Math.round((c.all - c.sum[i] - (S.part || 0) * c.size[i]) / this.pace / (Number(this.pref("rate")) || 1))), t = kind === "done" ? "0:00" : `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
    RCView.txt(S.leftN, t);
    if (S.root.dataset.rl !== "tide" || S.digits.text === t) return;
    S.digits.text = t;
    S.digits.replaceChildren(this.LOOKS.tide.digits(S.root.ownerDocument, t));
    S.digits.setAttribute("aria-label", t);
  },
  // 换样子以后重新量一行多高。停着也一样：下一帧再把念到的那一行带上来
  lineTop(S) { S.rowH = 0; if (S.lineIn) { S.lineIn._top = null; S.lineIn._lid = 0; S.lineIn.style.transform = ""; } },

  /* ---- 挑样子 ----
     六张小图是用那套画笔真画出来的，指上去会动。选了马上换，声音不停 */
  // Zotero 设置页里的那一块：样子、飞点快慢、论文上的浮窗
  faceForm(doc) { return [...this.lookForm(doc), ...this.barForm(doc)]; },
  // 论文上的浮窗：两种都写着正在念的那句，都能打字问、说话问
  BARKINDS: { "": ["细条", "一行字，最省地方"], card: ["卡片", "换句、画面、提问都在面上"] },
  barKind() { return this.pref("bar") === "card" ? "card" : ""; },
  setBar(k) {
    if (k === this.barKind()) return;
    ReadingCard.setPref("listen.bar", k);
    if (this.beam?.bar) this.dressBar(this.beam);
    this.barOn();
  },
  barOn() {
    for (const doc of this.setDocs()) {
      this.lookOn(doc);
      for (const b of doc.querySelectorAll(".rl-barkind")) b.setAttribute("aria-checked", String(b.dataset.k === this.barKind()));
      for (const s of doc.querySelectorAll(".rl-caps")) s.closest(".rl-f").paint();
    }
    if (typeof RCPane !== "undefined") for (const v of RCPane.views) if (!v.dead && v.s?.rFace) RCSet.paintRows(v); // 总览那一行也跟着改
  },
  // 开着设置的那几扇窗口：主窗口、阅读器自己的窗口、Zotero 设置
  setDocs() { return new Set([...[...this.bodies].map((b) => b.ownerDocument), ...(typeof RCPane === "undefined" ? [] : [...RCPane.views].filter((v) => !v.dead).map((v) => v.doc))]); },
  barForm(doc) {
    const E = (...a) => RCView.el(doc, ...a), box = E("div", { class: "rl-bars", role: "radiogroup", "aria-label": "浮窗的样子" }, ...Object.entries(this.BARKINDS).map(([k, [name, about]]) => E("button", { type: "button", class: "rl-barkind", role: "radio", "data-k": k, "aria-checked": String(k === this.barKind()), onclick: () => this.setBar(k) }, this.barPic(doc, k), E("span", {}, E("b", { text: name }), E("small", { text: about })))));
    return [E("h4", { text: "论文上的浮窗" }), box, this.capsRow(doc)];
  },
  // 小图：一页论文，下面浮着那一条。颜色跟着现在这一套
  barPic(doc, k) {
    const NS = "http://www.w3.org/2000/svg", s = doc.createElementNS(NS, "svg"), add = (n, o) => { const e = doc.createElementNS(NS, n); for (const [a, v] of Object.entries(o)) e.setAttribute(a, v); s.append(e); }, card = k === "card";
    s.setAttribute("viewBox", "0 0 160 64");
    s.setAttribute("class", "rl-barpic");
    s.setAttribute("aria-hidden", "true");
    for (const [y, w] of [[8, 56], [15, 60], [22, 48], [29, 58], [36, 60], [43, 40], [50, 60], [57, 52]]) for (const x of [14, 86]) add("rect", { class: "p", x, y, width: w, height: 2, rx: 1 });
    const h = card ? 31 : 16, y = 58 - h, x = card ? 28 : 20, w = 160 - 2 * x;
    add("rect", { class: "c", x, y, width: w, height: h, rx: card ? 9 : 8 });
    if (card) {
      add("rect", { class: "t", x: 48, y: y + 7, width: 64, height: 2.6, rx: 1.3 });
      add("circle", { class: "k", cx: x + 21, cy: y + 20.5, r: 5 });
      for (const cx of [x + 10, x + 32]) add("circle", { class: "d", cx, cy: y + 20.5, r: 1.5 });
      add("path", { class: "a", d: `M${x + 40} ${y + 20.5}c5 -6 9 5 14 0s8 -4 12 1` });
      add("circle", { class: "d", cx: x + 73, cy: y + 20.5, r: 1.8 });
      add("rect", { class: "b", x: x + 79, y: y + 16.5, width: 18, height: 8, rx: 4 });
    } else {
      add("circle", { class: "k", cx: x + 8.5, cy: y + 8, r: 5 });
      add("rect", { class: "t", x: x + 19, y: y + 6.7, width: 66, height: 2.6, rx: 1.3 });
      for (const cx of [x + 95, x + 103, x + 111]) add("circle", { class: "d", cx, cy: y + 8, r: 1.6 });
      add("path", { class: "a", d: `M${x + 22} ${y + 13.6}c10 -2 18 1.6 28 0s20 -1.4 30 0` });
    }
    return s;
  },
  CAPS: { "": ["收起侧栏时", "右边看不到正在念的那句，才在原文下面出来"], all: ["一直有", "这一栏开着也显示"], 0: ["不要", ""] },
  // 1.9.5 试用版的开关存的是 1 和 0。那时的“开着”就是现在的“收起侧栏时”，所以“一直有”另用一个记号
  capNow() { const v = String(this.pref("caption") ?? ""); return v === "all" ? "all" : v === "0" || v === "false" ? "0" : ""; },
  capWay() { return this.CAPS[this.capNow()]; },
  capsRow(doc) {
    const E = (...a) => RCView.el(doc, ...a), seg = E("div", { class: "rc-seg2 rl-caps", role: "radiogroup", "aria-label": "浮窗什么时候出来" }, ...["", "all", "0"].map((k) => E("button", { type: "button", class: "rc-seg2-b", role: "radio", "data-k": k, text: this.CAPS[k][0], title: this.CAPS[k][1] || null, onclick: () => { ReadingCard.setPref("listen.caption", k); this._capOff = 0; this.barOn(); this.lit(); } }))), row = this.formRow(doc, "什么时候出来", seg);
    row.paint = () => { const cap = this.capNow(); for (const b of seg.querySelectorAll(".rc-seg2-b")) { const on = b.dataset.k === cap; RCView.attr(b, "aria-checked", String(on)); if (on) RCMotion.segment(seg, b); } };
    row.paint();
    return row;
  },
  lookForm(doc) {
    const E = (...a) => RCView.el(doc, ...a), box = E("div", { class: "rl-looks", role: "radiogroup", "aria-label": "样子" });
    for (const k of this.ORDER) {
      const L = this.LOOKS[k];
      if (!L) continue;
      const face = E("span", { class: "rl-look-f", "aria-hidden": "true", "data-look": k, "data-dark": L.dark ? "" : null }), b = E("button", { type: "button", class: "rl-look", role: "radio", "data-k": k, title: L.about, onclick: () => this.setLook(k) }, face, E("span", { text: L.name }));
      box.append(b);
      const win = doc.defaultView, draw = () => { try { if (!this.gone) this.lookPic(face, b, k); } catch (e) { Zotero.logError(e); } };
      win.setTimeout(() => {
        if (!face.isConnected) return;
        if (face.clientWidth) return draw();
        // 设置停在别的页，这一页还藏着，量不出大小：等它露出来再画
        const eye = new win.ResizeObserver(() => { if (face.isConnected && !face.clientWidth) return; eye.disconnect(); if (face.isConnected) draw(); });
        eye.observe(face);
      }, 60);
    }
    const now = E("output", {}), dust = E("input", { type: "range", class: "rl-vol", min: "70", max: "160", step: "5", "aria-label": "飞点的快慢", oninput: () => { ReadingCard.setPref("listen.dust", String(Number(dust.value) / 100)); now.textContent = dust.value + "%"; for (const d of this.setDocs().add(doc)) for (const r of d.querySelectorAll(".rl-dust-row")) if (r !== row) r._put?.(); } });
    const row = this.formRow(doc, "飞点快慢", E("div", { class: "rl-dust" }, dust, now));
    row._put = () => { dust.value = String(Math.round(this.dust() * 100)); now.textContent = dust.value + "%"; };
    row._put();
    row.classList.add("rl-dust-row");
    row.title = "换一句时，点从播放台飞到论文上有多快";
    const out = [box, row];
    this.lookOn(doc, out);
    return out;
  },
  dust() { const v = Number(this.pref("dust")); return v >= 0.5 && v <= 2 ? v : 1; },
  // 系统开了“减少动态效果”没有：开了，画面就停住
  calm: (win) => win.matchMedia?.("(prefers-reduced-motion: reduce)") || {},
  lookOn(doc, list = [doc]) {
    const k = this.lookKey(), find = (q) => list.flatMap((n) => [...(n.matches?.(q) ? [n] : []), ...n.querySelectorAll(q)]);
    for (const b of find(".rl-look")) b.setAttribute("aria-checked", String(b.dataset.k === k));
    for (const r of find(".rl-dust-row")) { r.hidden = !this.LOOKS[k]?.flight; r._put?.(); }
  },
  // 一张小图：假装有人在说话，画到像的时候停住
  lookPic(face, key, k) {
    const doc = face.ownerDocument, win = doc.defaultView, L = this.LOOKS[k], pens = L.disc ? { disc: L.panel().wave } : L.bar(), host = doc.createElementNS("http://www.w3.org/1999/xhtml", "i"), cv = doc.createElementNS("http://www.w3.org/1999/xhtml", "canvas"), g = cv.getContext("2d"), pen = pens.disc || pens.bg || pens.line;
    cv.className = "rl-cv";
    cv.style.cssText = "position:absolute;inset:0;width:100%;height:100%";
    face.replaceChildren(host);
    let V = null;
    if (pens.line) { V = this.lyric(doc, "念到哪个字"); face.append(V.el); }
    host.append(cv);
    let w = host.clientWidth, h = host.clientHeight;
    let dpr = Math.min(3, win.devicePixelRatio || 1), k1 = L.res ? Math.max(1.5, L.res(w, h, win)) : dpr;
    if (!w || !h) return;
    cv.width = Math.round(w * k1);
    cv.height = Math.round(h * k1);
    const f = { t: 1000, dt: 16, bands: new Float32Array(16), cuts: [0.2, 0.46, 0.78], peaks: Float32Array.from({ length: 120 }, (_, i) => 0.25 + 0.75 * Math.abs(Math.sin(i * 0.31) * Math.sin(i * 0.083 + 1))), kind: "play", who: "", going: true, busy: true, rich: true, still: false, gain: 1, over: -1, drag: -1, long: 4200, done: 0, whole: 0.4, at: 0.3 }, l = { k: k1, ink: this.inkOf(win, cv), words: () => (l.at ||= this.wordBoxes(V, face)) };
    const paint = (dt, warm) => {
      f.t += dt;
      f.dt = dt;
      f.at = 0.42 + 0.3 * Math.sin(f.t / 1900);
      f.level = Math.min(1, 0.3 + 0.75 * Math.abs(Math.sin(f.t / 173) * Math.sin(f.t / 611 + 1)));
      this.guessBands(f, f.t);
      V?.run(f.at);
      if (warm) return pen(null, w, h, f, l); // 摆好以前的那些帧没人看：只往前走，不画
      g.setTransform(k1, 0, 0, k1, 0, 0);
      g.globalAlpha = 1;
      g.globalCompositeOperation = "source-over";
      g.clearRect(0, 0, w, h);
      pen(g, w, h, f, l);
    };
    const settle = () => { for (let i = 0; i < 46; i++) paint(28, i < 45); };
    settle();
    // 小图的宽度带小数，照整数画会被缩放一次，细点就虚了：量出它占屏幕多少个像素，照着再画一遍
    let wait = 0;
    const size = L.res || win.devicePixelRatio > 3 ? null : new win.ResizeObserver((list) => {
      const now = Math.min(3, win.devicePixelRatio || 1), b = this.dots(list[list.length - 1], host, now);
      win.clearTimeout(wait);
      if (!cv.isConnected || this.gone) return size.disconnect();
      if (!b || (b[0] === cv.width && b[1] === cv.height)) return;
      wait = win.setTimeout(() => { if (this.gone || !cv.isConnected) return; l.k = k1 = dpr = now; cv.width = b[0]; cv.height = b[1]; w = cv.width / dpr; h = cv.height / dpr; l.at = null; settle(); }, 60);
    });
    size?.observe(cv, { box: "device-pixel-content-box" });
    let raf = 0, last = 0, seen = true;
    const calm = this.calm(win), live = () => seen && cv.isConnected && !calm.matches && key.matches(":hover, :focus-visible") && face.closest(".rc")?.getAttribute("data-rc-motion") !== "off";
    const go = (t) => { raf = 0; if (!live()) return; paint(Math.min(50, last ? t - last : 16)); last = t; raf = win.requestAnimationFrame(go); };
    const start = () => { if (raf || !live()) return; last = 0; raf = win.requestAnimationFrame(go); };
    new win.IntersectionObserver((list) => { seen = list.at(-1).isIntersecting; start(); }).observe(face); // 滚走了就停，滚回来接着动
    key.addEventListener("pointerenter", start);
    key.addEventListener("focus", start);
  },

  /* ---- 从真的声音里量 ---- */
  // 每秒五十格，和 loudness 的格子对齐；每格十六段，从低到高，0–255。九十赫兹到七千六，人说话都在里面
  async tones(d, R, from, to) {
    const N = 512, F = (this._fft ||= this.fft(N)), skip = Math.max(1, Math.round(R / 22050)), hz = R / skip / N, n = Math.max(1, Math.round((to - from) * 50)), v = new Float32Array(n * 16);
    const edge = Array.from({ length: 17 }, (_, b) => (90 * (7600 / 90) ** (b / 16)) / hz), lo = edge.map((x) => Math.max(1, Math.floor(x))), hi = edge.map((x, b) => Math.max(lo[b] + 1, Math.min(N / 2, Math.ceil(edge[b + 1] || x))));
    let top = 1e-4;
    for (let j = Math.floor(from * R), z = Math.min(d.length, Math.ceil(to * R)); j < z; j += 7) top = Math.max(top, Math.abs(d[j]));
    const re = new Float32Array(N), im = new Float32Array(N), loud = 10 / top;
    const take = (k, out) => {
      const mid = Math.floor((from + (k + 0.5) / 50) * R) - (N / 2) * skip;
      for (let j = 0; j < N; j++) { const a = mid + j * skip; out[j] = a >= 0 && a + 1 < d.length ? (d[a] + d[a + (skip > 1 ? 1 : 0)]) * 0.5 * F.win[j] * loud : 0; }
    };
    // 两格一起变换：一格放实部，一格放虚部，出来再拆开
    for (let k = 0; k < n; k += 2) {
      if (k && k % 100 === 0) await Zotero.Promise.delay(0); // 两秒算一段，中间让一让，不卡住正在动的画面
      take(k, re);
      if (k + 1 < n) take(k + 1, im); else im.fill(0);
      F.run(re, im);
      for (let b = 0; b < 16; b++) {
        let x = 0, y = 0;
        for (let q = lo[b]; q < hi[b]; q++) { const r = re[q], i = im[q], R2 = re[N - q], I2 = im[N - q]; x += (r + R2) ** 2 + (i - I2) ** 2; y += (i + I2) ** 2 + (R2 - r) ** 2; }
        const m = 4 * (hi[b] - lo[b]);
        v[k * 16 + b] = Math.log1p(Math.sqrt(x / m));
        if (k + 1 < n) v[(k + 1) * 16 + b] = Math.log1p(Math.sqrt(y / m));
      }
    }
    const all = Float32Array.from(v).sort(), most = all[Math.floor(all.length * 0.995)] || 1;
    return Uint8Array.from(v, (x) => Math.min(255, (x / most) * 255));
  },
  fft(N) {
    const cos = new Float32Array(N / 2), sin = new Float32Array(N / 2), win = new Float32Array(N), rev = new Uint16Array(N), bits = Math.log2(N);
    for (let i = 0; i < N / 2; i++) { cos[i] = Math.cos((2 * Math.PI * i) / N); sin[i] = -Math.sin((2 * Math.PI * i) / N); }
    for (let i = 0; i < N; i++) { win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N); for (let b = 0; b < bits; b++) if (i & (1 << b)) rev[i] |= 1 << (bits - 1 - b); }
    const run = (re, im) => {
      for (let i = 0; i < N; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
      for (let half = 1; half < N; half *= 2) for (let i = 0, step = N / 2 / half; i < N; i += half * 2) for (let k = 0; k < half; k++) {
        const a = i + k, b = a + half, c = cos[k * step], s = sin[k * step], x = re[b] * c - im[b] * s, y = re[b] * s + im[b] * c;
        re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
      }
    };
    return { win, run };
  },

  /* ---- 稿子的尺子：一句多长、分几节。播放台、字幕条、画面都用这一份 ---- */
  chart(d, kind) {
    const M = (this._charts ||= new WeakMap()), had = M.get(d);
    if (had) return had;
    const size = d.paras.flatMap((p) => p.s.map((s) => this.sayLength(this.spoken(s, d.gloss)) + 1)), heads = [], sum = [0], who = [];
    let n = 0;
    for (const p of d.paras) {
      if (p.head || !heads.length) heads.push({ head: p.head || (kind === "talk" ? "双人导读" : "开头"), at: n, n: 0 });
      heads.at(-1).n += p.s.length;
      n += p.s.length;
      for (let k = p.s.length; k--;) who.push(p.who || "");
    }
    for (const x of size) sum.push(sum.at(-1) + x);
    const all = sum.at(-1) || 1, c = { n, size, sum, all, heads, who, cuts: heads.slice(1).map((h) => sum[h.at] / all) };
    M.set(d, c);
    return c;
  },
  // 整篇的几成是第几句
  whichAt(c, f) {
    const to = Math.max(0, Math.min(0.9999, f)) * c.all;
    let a = 0, z = c.n - 1;
    while (a < z) { const m = (a + z + 1) >> 1; if (c.sum[m] <= to) a = m; else z = m - 1; }
    return a;
  },

  /* ---- 这一刻是什么样：六套样子都只看它 ----
     kind  play 念着  pause 停着  load 等声音  hear 听你说  think 在想  say 念回答  write 写稿  rest 还没开始  done 念完  err 出错
     level 多响，bands 十六段，at 正响着的这一段的几成，part 停在稿子这一句的几成，whole 整篇的几成（cuts 是分节的地方），
     who 双人时谁在说，turn 刚换了一句，over 指着的地方，held 正按着拖 */
  beat(id, X, t, dt) {
    const f = (X.f ||= { bands: new Float32Array(16), cuts: [] }), Q = this.sounding(id), own = !id?.sound, T = own ? this.talks.get(id) : null, at = X.spot?.(), talk = T?.ac ? T.stage : "";
    const P = own && this.player?.itemID === id && (!at || (this.player.kind === at.kind && this.samePDF(at.d, this.player.d))) ? this.player : null, W = X.work?.();
    const kind = !own ? (Q.going ? "play" : "pause") : talk ? (talk === "hear" || talk === "say" ? talk : "think") : W ? "write" : P ? { playing: "play", paused: "pause", loading: P.breath ? "play" : "load", err: "err", done: "done" }[P.state] || "rest" : X.bad?.() ? "err" : at?.i ? "pause" : "rest";
    const quiet = own && !P && !talk; // 念着的是这一篇的另一种听法：这一张台子不跟着动
    f.t = t;
    f.dt = dt;
    f.turn = false;
    f.idle = quiet;
    f.blank = own && !at?.d; // 还没有稿子
    f.hold = !!Q.hold;
    if (quiet) { f.at = X.at = 0; X.key = undefined; }
    else if (Q.hold) { X.at = X.key === undefined ? 0 : 1; } // 两句之间：上一句停在念完的样子
    else {
      if (Q.key !== X.key) { X.key = Q.key; X.at = Q.at || 0; f.turn = true; }
      // 浏览器报的时间一跳一跳的，自己接着走，慢慢往它靠
      if (Q.at !== undefined) { const guess = X.at + (Q.going && Q.long < 1e9 ? (dt * (Q.rate || 1)) / (Q.long || 1) : 0); X.at = Q.going && Math.abs(Q.at - guess) < 0.05 ? guess + (Q.at - guess) * 0.14 : Q.at; }
    }
    f.going = !quiet && (!!Q.going || !!Q.live);
    f.drag = X.drag ?? -1;
    f.over = X.over ?? -1;
    f.held = !!X.held;
    f.at = f.drag >= 0 ? f.drag : Math.max(0, Math.min(1, X.at));
    f.long = Q.long < 1e9 ? Q.long || 0 : 0;
    f.peaks = quiet ? null : Q.peaks || (Q.hold ? f.peaks : null);
    f.kind = kind;
    f.who = "";
    f.done = W ? (W.total ? W.done / W.total : 0) : 0;
    // 两句之间稿子已经换到下一句，还没开口：算它的开头。停下来问的时候，停在哪就是哪
    f.part = !P || f.hold ? 0 : !talk ? f.at : P.audio && P.said ? P.said() : P.guess ? P.guess() : 0;
    if (at?.d) {
      const c = this.chart(at.d, at.kind), i = Math.max(0, Math.min(c.n - 1, at.i || 0));
      f.whole = kind === "done" ? 1 : (c.sum[i] + f.part * c.size[i]) / c.all;
      f.cuts = c.cuts;
      if (!talk) f.who = c.who[i];
    } else { f.whole = Q.whole || 0; f.cuts = Q.cuts || []; } // 示例自己说念到整篇的几成
    // 声音本身
    const k = f.peaks ? Math.min(f.peaks.length - 1, Math.floor(f.at * f.peaks.length)) : -1;
    if (Q.live) { f.level = Math.min(1, Q.live.at(-1) || 0); this.guessBands(f, t); }
    else if (!f.going || Q.hold) { f.level = 0; f.bands.fill(0); }
    else if (k >= 0) { f.level = f.peaks[k]; if (Q.tones?.length >= (k + 1) * 16) for (let b = 0; b < 16; b++) f.bands[b] = Q.tones[k * 16 + b] / 255; else this.guessBands(f, t); }
    else { f.level = 0.3 + 0.34 * Math.abs(Math.sin(t / 173) * Math.sin(t / 911 + 1)); this.guessBands(f, t); } // 系统自带的声音量不出高低：照说话的快慢起伏
    f.busy = f.going || ["load", "hear", "think", "write"].includes(kind) || (kind === "play" && !!Q.hold);
    return f;
  },
  // 只知道多响：照人声的样子分给十六段
  guessBands(f, t) {
    for (let b = 0; b < 16; b++) f.bands[b] = f.level * (0.95 - Math.abs(b - 4.5) * 0.052) * (0.45 + 0.55 * Math.abs(Math.sin(t * 0.0031 * (1 + b * 0.13) + b * 1.9)));
  },

  /* ---- 画布 ----
     几张画布共用一个循环。画布铺满它的 host，像素不参与排版；有动静才出帧，停下、滚出去时一帧不画。
     box 是整张卡：它滚出去了就停。layers: [{ host, paint, res }]，paint(g, w, h, f, l) 回 true 表示还没停稳；each(f) 是每一帧顺手要做的事 */
  easel(id, box, layers, { motion = () => "rich", each, spot, work, bad, full } = {}) {
    const doc = box.ownerDocument, win = doc.defaultView, X = { at: 0, t: 0, raf: 0, spot, work, bad, layers }, calm = this.calm(win);
    // 论文那边的窗口和插件隔着一层，像素要先在自己这边画好，再整张贴过去
    const pad = doc.nodePrincipal && !doc.nodePrincipal.isSystemPrincipal && Zotero.getMainWindow()?.document;
    for (const l of layers) {
      if (!l.paint) continue;
      const cv = (l.cv = doc.createElementNS("http://www.w3.org/1999/xhtml", "canvas"));
      l.out = pad ? cv.getContext("2d") : null;
      l.g = pad ? pad.createElementNS("http://www.w3.org/1999/xhtml", "canvas").getContext("2d") : cv.getContext("2d");
      cv.className = "rl-cv";
      cv.setAttribute("aria-hidden", "true");
      // host 自己在样式表里有位置。别在这里替它写：装上新版的头一刻样式还没到，写死了，光那一层就再也铺不开
      Object.assign(cv.style, { position: "absolute", inset: "0", width: "100%", height: "100%", pointerEvents: "none" }); // 样式表没到，也不把盒子撑开
      l.host.prepend(cv);
    }
    const show = layers.filter((l) => l.paint), frame = (now) => {
      X.raf = 0;
      X.slow = false;
      if (X.stopped || X.out || X.nap) return;
      // 120、240 赫兹的屏：不用每次都画，每秒六十张已经很顺。全画的话主线程忙不过来，翻页也跟着涩
      const gap = now - X.last;
      X.last = now;
      if (now - X.seen + gap < 17) return void (X.raf = win.requestAnimationFrame(frame));
      X.seen = now;
      const t = win.performance.now(), dt = X.t ? Math.min(64, Math.max(1, t - X.t)) : 16, mode = motion(), f = this.beat(id, X, t, dt);
      X.t = t;
      f.rich = mode === "rich";
      f.still = mode === "off" || !!calm.matches;
      f.gain = f.still ? 0 : f.rich ? 1 : 0.55;
      f.full = !!full?.();
      let more = f.busy || f.drag >= 0;
      for (const l of show) {
        // l.px：这张画布正好占屏幕多少个像素。宽度带小数时（1.5 倍屏很常见）照整数画会被缩放一次，细点就虚了
        const dpr = win.devicePixelRatio || 1, px = !l.res && dpr <= 2.5 && l.px, w = px ? px[0] / dpr : l.host.clientWidth, h = px ? px[1] / dpr : l.host.clientHeight, k = l.res ? l.res(w, h) : Math.min(dpr, 2.5);
        if (!(w > 7 && w < 4096 && h > 7 && h < 4096) || !l.host.isConnected) continue; // 压扁、收起的那一瞬间只剩几个像素：不画
        const cw = Math.max(1, Math.round(w * k)), ch = Math.max(1, Math.round(h * k));
        for (const c of l.out ? [l.cv, l.g.canvas] : [l.cv]) { if (c.width !== cw) c.width = cw; if (c.height !== ch) c.height = ch; }
        l.ink ||= this.inkOf(win, l.cv);
        l.g.setTransform(k, 0, 0, k, 0, 0);
        const off = Math.abs(l.shift?.() || 0); // 白卡还在往新的一句滑：画在字底下的先不出来，免得从字上划过去
        l.g.globalAlpha = Math.max(0, 1 - off / 4);
        if (off > 0.1) more = true;
        l.g.globalCompositeOperation = "source-over";
        l.g.clearRect(0, 0, w, h);
        l.k = k;
        try { if (l.paint(l.g, w, h, f, l)) more = true; } catch (e) { l.paint = () => false; Zotero.logError(e); } // 画不出来：安静地空着，别的照用
        if (l.out) { l.out.clearRect(0, 0, cw, ch); l.out.drawImage(l.g.canvas, 0, 0); }
      }
      if (each?.(f)) more = true;
      X.told?.(f);
      if (more) X.raf = win.requestAnimationFrame(f.still ? () => { X.raf = win.setTimeout(frame, 90); X.slow = true; } : frame); // 关了动效：只有念到的字还在走，慢慢看一眼就行
    };
    X.rest = (on) => { X.nap = on; X.wake(); }; // 藏起来了：不画
    X.wake = () => { if (X.stopped || X.raf || X.nap) return; X.t = 0; X.raf = win.requestAnimationFrame(frame); };
    X.fresh = () => { for (const l of layers) l.at = null; }; // 字的位置、快慢变了：画在字底下的重新量
    X.move = (from, to) => { for (const l of show) if (l.host === from) { l.host = to; l.px = null; to.prepend(l.cv); size.unobserve(l.cv); size.observe(l.cv, { box: "device-pixel-content-box" }); } X.fresh(); X.wake(); }; // 画在这句字底下的：换了一句，跟着搬过去
    X.tone = () => { for (const l of layers) l.ink = null; X.fresh(); X.wake(); };
    for (const l of layers) if (l.spots) l.words = () => { const V = l.spots(); if (l.at && l.of === V) return l.at; l.of = V; return (l.at = V ? this.wordBoxes(V, l.host, l.shift?.() || 0) : []); };
    const size = new win.ResizeObserver((list) => {
      for (const e of list) for (const l of show) if (l.cv === e.target) { l.px = this.dots(e, l.host, win.devicePixelRatio); }
      X.tone();
    }), seen = new win.IntersectionObserver((list) => { X.out = !list[list.length - 1].isIntersecting; if (!X.out) X.wake(); });
    for (const l of show) size.observe(l.cv, { box: "device-pixel-content-box" });
    seen.observe(box);
    X.stop = () => {
      if (X.stopped) return;
      X.stopped = true;
      size.disconnect();
      seen.disconnect();
      X.free?.();
      if (X.slow) win.clearTimeout(X.raf); else win.cancelAnimationFrame(X.raf);
      for (const l of show) l.cv.remove();
    };
    X.wake();
    return X;
  },
  // 这张画布正好占屏幕多少个像素。报的数和算出来的差太多（有的环境报得不对），就不用它
  dots(e, host, dpr) {
    const b = e.devicePixelContentBoxSize?.[0], w = b?.inlineSize, h = b?.blockSize;
    return w > 0 && h > 0 && Math.abs(w - host.clientWidth * dpr) < 1.6 * dpr && Math.abs(h - host.clientHeight * dpr) < 1.6 * dpr ? [w, h] : null;
  },
  // 画布上写着的几种颜色（looks.css 里 .rl-cv 的四条边），换了主题重新量
  inkOf(win, cv) {
    const s = win.getComputedStyle(cv), rgb = (c) => { const m = (c.match(/[\d.]+/g) || [0, 0, 0]).map(Number); return /^color\(srgb/.test(c) ? m.slice(0, 3).map((v) => Math.round(v * 255)) : m.slice(0, 3); };
    return { ink: rgb(s.color), rest: rgb(s.borderTopColor), hot: rgb(s.borderBottomColor), alt: rgb(s.borderLeftColor) };
  },
  // 每个字在画布上的位置：左边、多宽、字底下那条线多高。折成两行的一个词，两段都算。shift：host 还要往下滑多远才停
  wordBoxes(V, host, shift = 0) {
    const o = host.getBoundingClientRect(), out = [], k = o.width / host.offsetWidth || 1, rows = [...V.el.getClientRects()], one = rows[0];
    if (!one) return out;
    // 新的一句正往上浮、字幕条正放大着出来：按停下来以后的位置算
    let y0 = 0;
    if (host.contains(V.el)) for (let n = V.el; n && n !== host; n = n.offsetParent) y0 += n.offsetTop;
    const off = host.contains(V.el) ? (one.top - o.top) / k - y0 : 0, dy = Math.abs(off) > 0.75 ? off : 0;
    // 两行挨得紧：画在两行正中，收矮一点，哪一行也不碰
    const lh = parseFloat(host.ownerDocument.defaultView.getComputedStyle(V.el).lineHeight) || 99, free = lh - one.height / k, tight = rows.length > 1 && free < 8;
    out.of = V;
    out.low = tight ? 0.62 : 1;
    out.rows = new Set(); // 每一行字底下那条线，连只写着、不念的小注也算
    for (const u of V.list) {
      const r = [...u.el.getClientRects()], all = r.reduce((n, x) => n + x.width, 0) || 1, small = !!u.el.closest("small"), y = (x) => (x.bottom - o.top) / k - dy - shift + (tight ? free / 2 + (small ? 1.3 : 0.3) : small ? 4 : 5);
      for (const x of r) if (x.width > 1) out.rows.add(y(x));
      if (small && !(u.w > 0.01)) continue; // 名词的解释只是写着，不念，底下也就没有声音
      let a = u.a;
      for (const x of r) { const z = a + ((u.z - u.a) * x.width) / all; if (x.width > 1) out.push({ x: (x.left - o.left) / k, w: x.width / k, y: y(x), a, z, small }); a = z; }
    }
    return out;
  },
  /* 一条能拖的东西。平时横着是这一句：点哪从哪接着念，左右键退两秒、进两秒。
     给了 jump 就是整篇：点哪、拖到哪，从那一句念起，左右键上一句、下一句；指着的时候说一声是哪一节、第几页。
     mine：响着的是不是这一张台子上的 */
  slider(el, id, X, { jump, at, name, inset, disc, mine } = {}) {
    const doc = el.ownerDocument, tag = jump && RCView.el(doc, "span", { class: "rl-peek", "aria-hidden": "true" });
    el.setAttribute("role", "slider");
    el.setAttribute("tabindex", "0");
    el.setAttribute("aria-label", jump ? "整篇念到哪，点一下从那里念" : "这一句念到哪，点一下从那里接着念");
    el.setAttribute("aria-valuemin", jump ? "1" : "0");
    el.setAttribute("aria-valuemax", jump ? String(at().max) : "100");
    const report = (part) => { const n = at?.(); el.setAttribute("aria-valuenow", String(n ? n.now : Math.round(part * 100))); if (n) el.setAttribute("aria-valuetext", n.text); else el.removeAttribute("aria-valuetext"); };
    report(0);
    if (tag) el.append(tag);
    const where = (e) => {
      const r = el.getBoundingClientRect();
      if (!r.width) return -1;
      if (disc) { const x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2; return Math.hypot(x, y) > Math.min(r.width, r.height) * 0.54 ? -1 : (Math.atan2(x, -y) / (Math.PI * 2) + 1) % 1; }
      const [a, z] = inset?.(r.width, r.height) || [0, 0];
      return Math.max(0, Math.min(1, (e.clientX - r.left - a) / Math.max(1, r.width - a - z)));
    }, can = () => { if (jump) return true; const s = this.sounding(id); return mine?.() !== false && !!(s.a || s.loose); };
    const peek = (f) => { if (!tag) return; tag.toggleAttribute("data-on", f >= 0); if (f < 0) return; if (disc) tag.toggleAttribute("data-up", f > 0.25 && f < 0.75); RCView.txt(tag, name(f)); const w = el.clientWidth, h = tag.offsetWidth / 2, x = disc ? w / 2 : (inset?.(w, el.clientHeight)[0] || 0) + f * (w - (inset?.(w, el.clientHeight).reduce((m, v) => m + v, 0) || 0)); tag.style.left = (disc ? x : Math.max(h, Math.min(w - h, x))) + "px"; };
    const letGo = () => { X.drag = X.over = -1; X.held = false; peek(-1); }, drop = () => { letGo(); X.wake(); };
    const on = {
      pointerdown: (e) => { if (e.button || e.target.closest("button") || !can()) return; const f = where(e); if (f < 0) return; e.preventDefault(); el.setPointerCapture?.(e.pointerId); X.held = true; X.over = f; if (!jump) { X.drag = f; X.grip = this.sounding(id).key; } X.wake(); },
      pointermove: (e) => { const f = e.target.closest?.("button") || !can() ? -1 : where(e); X.over = f < 0 && X.held ? X.over : f; if (X.held && !jump) X.drag = X.over; peek(X.over); X.wake(); },
      pointerup: () => { if (!X.held) return; const f = X.over, on = !!jump || this.sounding(id).key === X.grip; drop(); if (f < 0 || !on) return; X.toldAt = 0; if (jump) jump(f); else { X.at = f; this.seek(id, f); } },
      pointercancel: drop,
      pointerleave: () => { if (!X.held) drop(); },
      keydown: (e) => {
        if (e.ctrlKey || e.metaKey || e.altKey || e.target !== el) return;
        const d = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, Home: -1e9, End: 1e9 }[e.key], S = this.sounding(id);
        const long = S.loose || S.long;
        if (!d || (!jump && (!can() || !(long > 0) || Math.abs(d) > 1))) return;
        e.preventDefault();
        e.stopPropagation();
        if (jump) { const n = at(), c = Math.max(0, Math.min(n.max - 1, n.now - 1 + d)); jump(null, c); } else this.seek(id, S.at + (d * 2000) / long);
        X.toldAt = 0;
        X.wake();
      },
    };
    for (const [t, f] of Object.entries(on)) el.addEventListener(t, f);
    X.free = () => { for (const [t, f] of Object.entries(on)) el.removeEventListener(t, f); tag?.remove(); };
    X.told = (f) => {
      if (X.held && !jump && this.sounding(id).key !== X.grip) letGo();
      if (X.toldAt && f.kind !== "pause" && f.t - X.toldAt < 900 && f.kind === X.toldKind) return; // 念着的时候隔一会儿报一次；自己拖了、停了、停着点了别的字，马上报
      X.toldAt = f.t;
      X.toldKind = f.kind;
      report(f.at);
    };
    return X;
  },

  /* ---- 跟着声音亮的字 ---- */
  // 屏幕上的一句：正文，和拿到句尾的小注。〔noise｜噪声〕这样的记号从正文里拿出来，和念的顺序一样
  wording(d, s) {
    const parts = [];
    let last = 0, late = false, note = "";
    for (const m of s.matchAll(/〔([^〕]*)〕/g)) {
      const t = m[1], { en, say } = this.termOf(t), zh = d.gloss?.[t] || "", name = en.length < 28 ? en.replace(/ /g, "\u00a0") : en;
      note += (parts.length ? "；" : "") + [[zh, name].filter(Boolean).join(" "), say].filter(Boolean).join("：");
      parts.push({ text: s.slice(last, m.index), wait: zh ? 0 : say.length + 3, end: note.length }); // 没有中文名的，念的时候当场解释：字先等着
      late ||= !!zh; // 有中文名的，解释放到整句后面才念
      last = m.index + m[0].length;
    }
    parts.push({ text: s.slice(last), wait: 0 });
    return { main: parts.map((p) => p.text).join(""), parts, note, late };
  },
  // 拆成一个一个的字：中文一字一个，外文一词一个，标点跟着前一个。w 念它多久，gap 后面停多久
  glyphsOf(text) {
    const zi = "\\p{Script=Han}|\\p{Script=Hiragana}|\\p{Script=Katakana}", abc = `(?:(?!${zi})[\\p{L}\\p{M}])`, out = [];
    const word = (this._word ||= new RegExp(`((?=${zi}).)|(${abc}+(?:['’.-](?:${abc}|\\p{N})+)*|\\p{N}+(?:[.,:]\\p{N}+)*%?)|(\\s+)|(.)`, "gsu"));
    for (const [t, zh, en, gap] of text.matchAll(word)) {
      const last = out.at(-1);
      if (zh) out.push({ t, w: 1, gap: 0 });
      else if (en) out.push({ t, w: /^\p{N}/u.test(t) ? t.replace(/\D/g, "").length * 1.25 + (/%/.test(t) ? 2 : 0) : /\p{Script=Hangul}/u.test(t) ? t.length * 0.95 : 0.5 + t.length * 0.27, gap: 0 });
      else if (last && (gap || !/[（(“‘《「\[]/.test(t))) { last.t += t; last.gap += gap ? 0 : /[。！？!?.]/.test(t) ? 1.9 : /[；：;:—]/.test(t) ? 1.5 : /[，、,]/.test(t) ? 1.1 : 0; }
      else out.push({ t, w: 0.05, gap: 0, open: true });
    }
    // 前引号、前括号跟着后面那个字
    for (let i = out.length - 2; i >= 0; i--) if (out[i].open) { out[i + 1].t = out[i].t + out[i + 1].t; out.splice(i, 1); }
    return out;
  },
  // 每个字从几成到几成。先按字数分，再拿声音里真的停顿去对标点，一段一段校准
  pacing(list, peaks) {
    let sum = 0;
    for (const u of list) { u.a = sum; sum += u.w; u.z = sum; sum += u.gap + (u.wait || 0); }
    const end = Math.max(1e-6, list.length ? list.at(-1).z + (list.at(-1).wait || 0) : 1);
    for (const u of list) { u.a = Math.min(1, u.a / end); u.z = Math.min(1, u.z / end); }
    const n = peaks?.length || 0, still = [];
    if (n > 40) for (let i = 4, from = -1; i < n - 4; i++) { if (peaks[i] < 0.13) { if (from < 0) from = i; } else { if (from >= 0 && i - from >= 5) still.push([from / n, i / n]); from = -1; } }
    if (!still.length) return list;
    const pin = [[0, 0, 0]];
    let k = 0;
    for (let i = 0; i < list.length - 1; i++) {
      if (!list[i].gap) continue;
      const [e0, , g0] = pin.at(-1), want = g0 + ((list[i].z - e0) * (1 - g0)) / Math.max(1e-6, 1 - e0);
      let best = -1, off = 0.09;
      for (let j = k; j < still.length; j++) { const m = Math.abs((still[j][0] + still[j][1]) / 2 - want); if (m < off) { off = m; best = j; } }
      if (best < 0) continue;
      k = best + 1;
      pin.push([list[i + 1].a, still[best][0], still[best][1], list[i].z]);
    }
    if (pin.length < 2) return list;
    let p = 0;
    const map = (x, q, r) => { const [e0, , g0] = q, e1 = r ? r[3] : 1, g1 = r ? r[1] : 1; return g0 + ((x - e0) * (g1 - g0)) / Math.max(1e-6, e1 - e0); };
    for (const u of list) {
      while (pin[p + 1] && u.a >= pin[p + 1][0] - 1e-9) p++;
      const [a, z] = [map(u.a, pin[p], pin[p + 1]), map(u.z, pin[p], pin[p + 1])];
      u.a = a;
      u.z = z;
    }
    return list;
  },
  // 哪几个字不许拆在两行：最后一行至少三个字；words 时一个词也不拆开。回的是：这个字和前一个连着吗
  bonds(us, words) {
    const seg = (this._seg ??= typeof Intl !== "undefined" && Intl.Segmenter ? new Intl.Segmenter("zh", { granularity: "word" }) : 0), cut = new Set();
    if (seg) for (const x of seg.segment(us.map((u) => u.t).join(""))) cut.add(x.index);
    let at = 0, n = 1, long = us.at(-1)?.t.length || 0;
    const word = us.map((u, i) => { const on = !!seg && i > 0 && !cut.has(at); at += u.t.length; return on; }), tie = words ? word.slice() : word.map(() => false);
    for (let i = us.length - 1; i > 0 && (n < 3 || word[i]) && long < 10 && long + us[i - 1].t.length < 18; i--) { tie[i] = true; n++; long += us[i - 1].t.length; } // 前面是个很长的外文词就算了：连成一整块，窄的字幕条放不下
    return tie;
  },
  // 稿子里平常的一句：只把句尾几个字连起来。和念到时换上的那一份折在同一个地方，换的时候字不挪
  tail(doc, text) {
    const us = this.glyphsOf(text), tie = this.bonds(us), i = tie.indexOf(true);
    if (i < 1) return [text];
    const at = us.slice(0, i - 1).reduce((n, u) => n + u.t.length, 0);
    return [text.slice(0, at), RCView.el(doc, "span", { class: "rl-nb", text: text.slice(at) })];
  },
  /* 一句会跟着亮的字。W 是 wording 的结果，或者一段普通的话。run(几成) 亮到哪；没变就什么也不碰。words：一个词不拆在两行 */
  lyric(doc, W, peaks, words = true) {
    const E = (...a) => RCView.el(doc, ...a), box = E("span", { class: "rl-ly" }), list = [];
    const put = (host, us) => {
      const tie = this.bonds(us, words);
      let to = host;
      us.forEach((u, i) => {
        u.el = E("span", { class: "rl-c", text: u.t });
        u.el._u = u;
        if (!tie[i]) { to = host; if (tie[i + 1]) host.append((to = E("span", { class: "rl-nb" }))); }
        to.append(u.el);
        list.push(u);
      });
    };
    if (typeof W === "string") W = { parts: [{ text: W }], note: "" };
    const notes = this.glyphsOf(W.note);
    let at = 0, n = 0;
    for (const p of W.parts) {
      const us = this.glyphsOf(p.text);
      if (p.wait && us.length) us.at(-1).wait = p.wait;
      put(box, us);
      for (; at < p.end; n++) { at += notes[n].t.length; if (p.wait) notes[n].from = list.at(-1) || { z: 0 }; } // 半句里就解释过的：记着它跟在哪个字后面，点它从那儿念
    }
    if (W.note) {
      if (list.length) { box.append(E("span", { class: "rl-gap", text: "\u2002" })); list.at(-1).gap = Math.max(list.at(-1).gap, 1.6); }
      const note = E("small", { class: "rl-c-note" + (W.note.length < 26 ? " whole" : "") + (W.late ? " said" : "") }); // said：这段解释也念出来
      put(note, notes);
      box.append(note);
      if (!W.late) for (const u of notes) u.w = 0.001; // 解释已经在半句里念过了，后面的小注只是写着
    }
    const L = { el: box, list, at: -2, i: -1 };
    L.time = (peaks) => { this.pacing(list, peaks); L.peaks = peaks; L.timed = !!peaks; };
    L.run = (at) => {
      let i = -1;
      if (at >= 1) i = list.length;
      else if (at >= 0) { let a = 0, z = list.length - 1; while (a <= z) { const m = (a + z) >> 1; if (list[m].a <= at) { i = m; a = m + 1; } else z = m - 1; } }
      if (i === L.i) return false;
      const from = Math.max(0, Math.min(i, L.i)), to = Math.min(list.length - 1, Math.max(i, L.i));
      for (let k = from; k <= to; k++) { const c = list[k].el.classList; c.toggle("on", k <= i); c.toggle("now", k === i); }
      L.i = i;
      return true;
    };
    L.time(peaks);
    return L;
  },
  // 按下到松开没挪过三个像素：是点，不是拖
  press(el) { el.addEventListener("pointerdown", (e) => { this.finger = [e.clientX, e.clientY]; }, { passive: true }); return el; },
  steady(e) { return !!this.finger && Math.hypot(e.clientX - this.finger[0], e.clientY - this.finger[1]) <= 3; },
  // 点了哪个字：从它那里接着念
  hitWord(e, id) {
    const c = e.target.closest?.(".rl-c") || (this.steady(e) ? e.target.ownerDocument.elementFromPoint?.(e.clientX, e.clientY)?.closest?.(".rl-c") : null), u = c?._u, S = this.sounding(id); // 手抖了一下，按下和松开跨在两个字中间：点到的算外面那层，就照松手的地方找
    if (!u || !(S.loose || (S.a && S.long))) return false;
    const all = S.loose ? [...c.closest(".rl-ly").querySelectorAll(".rl-c")] : [], k = all.indexOf(c);
    this.seek(id, (u.from ? u.from.z : u.a) + 0.001, all.slice(k, k + 8).map((x) => x._u.t).join(""));
    return true;
  },
});

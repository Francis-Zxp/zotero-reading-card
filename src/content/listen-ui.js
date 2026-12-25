/* 听读一栏的样子：上面是播放台，下面是跟着念的稿子。颜色、字体、动效和提问卡共用一套，换了主题一起变。 */
Object.assign(RCView.ICONS, {
  lineBack: ["M11.75 4v8L6 8zM4.25 4v8"], // 名字别和提问卡的重：prev、next 是批注条上的两个箭头
  lineOn: ["M4.25 4v8L10 8zM11.75 4v8"],
  mic: ["M8 1.8a2.2 2.2 0 0 0-2.2 2.2v4a2.2 2.2 0 0 0 4.4 0V4A2.2 2.2 0 0 0 8 1.8zM3.5 7.7a4.5 4.5 0 0 0 9 0M8 12.2v2"],
  waves: ["M1.75 5.75c1.55-1.6 2.6-1.6 4.15 0s2.6 1.6 4.15 0 2.6-1.6 4.2 0M1.75 10.25c1.55-1.6 2.6-1.6 4.15 0s2.6 1.6 4.15 0 2.6-1.6 4.2 0"],
  phones: ["M2.75 10.5V8a5.25 5.25 0 0 1 10.5 0v2.5M2.75 9.25h1.5a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1h-.5a1 1 0 0 1-1-1zM13.25 9.25h-1.5a1 1 0 0 0-1 1v2a1 1 0 0 0 1 1h.5a1 1 0 0 0 1-1z"],
});
Object.assign(RCListen, {
  bodies: new Set(),
  // 这一篇有变化：它的几处界面重画；别的论文的界面只改“正在念另一篇”那一条
  emit(itemID) {
    for (const b of this.bodies) if (b.isConnected) b._rl.item.id === itemID ? this.paint(b) : this.markOther(b);
  },
  register(id) {
    this.gone = false;
    this.sectionID = Zotero.ItemPaneManager.registerSection({
      paneID: "reading-card-listen",
      pluginID: id,
      header: { l10nID: "readingcard-listen-header", icon: "chrome://readingcard/content/icons/listen-16.svg" },
      sidenav: { l10nID: "readingcard-listen-sidenav", icon: "chrome://readingcard/content/icons/listen-20.svg" },
      // 单独一份 PDF 挂不了笔记，稿子没处存
      onItemChange: ({ item, body, setEnabled }) => {
        const on = !!ReadingCard.target(item)?.isRegularItem(), S = body?._rl;
        setEnabled(on);
        if (S && (S.away = !on)) this.leave(S.item.id);
        return true;
      },
      onRender: ({ body, item }) => {
        const target = ReadingCard.target(item);
        if (!target?.isRegularItem()) return;
        if (body._rl?.item.id === target.id) return this.paint(body); // 稿子可能在别处改过、删过
        this.mount(body, target);
      },
      onToggle: ({ body }) => { if (body._rl) body.ownerDocument.defaultView.setTimeout(() => this.bodies.has(body) && this.paint(body), 300); },
      onDestroy: ({ body }) => this.unmount(body),
    });
  },
  unregister() {
    this.gone = true;
    this.close();
    this.quiet();
    this.bridge?.kill().catch(() => {});
    this.back("");
    for (const T of [...this.tasks.values(), ...this.talks.values()]) T.ac?.abort();
    if (this.sectionID) Zotero.ItemPaneManager.unregisterSection(this.sectionID);
    for (const b of [...this.bodies]) this.unmount(b);
  },
  // 外壳只搭一次：头一行、设置、正在念另一篇、内容。换论文时只换里面的
  mount(body, item) {
    const doc = body.ownerDocument, win = doc.defaultView, E = (...a) => RCView.el(doc, ...a);
    const root = body._rl?.root || E("div", { class: "rc rc-listen", lang: "zh-CN" });
    if (!body._rl) {
      body.replaceChildren(root);
      RCTheme.attach(root, null, true);
      RCMotion.attach(root);
      root._tips = RCView.bindTips({ doc, timers: new Set() }, root); // 只绑一次，换论文时提示框留着
      // 底色铺到侧栏两边：Zotero 留了多少边距就往外伸多少
      const side = root.closest(".zotero-view-item, item-details") && win.getComputedStyle(root.closest(".zotero-view-item") || root.parentNode).paddingLeft;
      if (side) root.style.setProperty("--bleed", side);
    }
    this.quiet();
    const was = body._rl?.item.id, S = (body._rl = { root, item, kind: "full", open: false });
    if (was) this.leave(was);
    const tab = (k, text) => E("button", { type: "button", class: "rc-seg2-b rl-tab", role: "tab", "data-k": k, text, onclick: () => { if (S.kind === k) return; S.kind = k; S.free = false; this.paint(body, true); } });
    S.tabs = E("div", { class: "rc-seg2 rl-tabs", role: "tablist", "aria-label": "听哪一种" }, tab("full", "全文"), tab("talk", "双人导读"));
    S.gear = RCView.btn(doc, { cls: "rc-iconbtn", kind: "ghost", icon: "tune", text: "设置", title: "声音和设置", onclick: () => this.openSet(body) });
    S.gear.setAttribute("aria-expanded", "false");
    S.setIn = E("div", { class: "rl-set-in" });
    S.set = E("div", { class: "rl-fold rl-set" }, S.setIn);
    // 正在填的时候不重画，免得打到一半的字没了；填完离开再补
    S.setIn.addEventListener("focusout", () => win.setTimeout(() => { if (S.stale && S.open && body._rl === S && !this.typing(S)) this.fillSet(body); }, 0));
    S.otherT = E("span", { class: "rl-other-t" });
    S.otherB = RCView.btn(doc, { kind: "ghost", text: "暂停", onclick: () => { const P = this.player; if (P) this.toggle(P.item, P.kind); } });
    S.other = E("div", { class: "rl-other", role: "status", hidden: true }, RCView.icon(doc, "phones"), S.otherT, S.otherB);
    S.main = E("div", { class: "rl-main" });
    root.replaceChildren(E("div", { class: "rl-head" }, S.tabs, S.gear), S.set, S.other, S.main, root._tips);
    this.bodies.add(body);
    // 收着的一栏展开、切回这个标签页时，补上错过的变化
    body._rlSeen?.disconnect();
    body._rlSeen = new win.IntersectionObserver((list) => { if (list.at(-1).isIntersecting && body._rl === S && S.ids) { S.at = undefined; this.paint(body); } });
    body._rlSeen.observe(root);
    this.paint(body, true);
  },
  unmount(body) {
    this.bodies.delete(body);
    body._rlSeen?.disconnect();
    const S = body._rl;
    if (!S) return;
    S.size?.disconnect();
    RCTheme.detach(S.root);
    RCMotion.detach(S.root);
    body._rl = null;
    body.replaceChildren();
    this.leave(S.item.id);
  },
  typing: (S) => { const x = S.root.ownerDocument.activeElement; return !!x && S.setIn.contains(x) && x.matches("input, textarea"); },
  // 稿子在 Zotero 里被删了、改了：念着的停下，开着的界面跟着变。论文自己进了回收站：正在写的、答的、念的都停，不再花钱
  onNote(id, it) {
    const P = this.player, gone = !it || it.deleted;
    if (gone) {
      for (const T of [this.tasks.get(id + ":full"), this.tasks.get(id + ":talk"), this.talks.get(id)]) T?.ac?.abort();
      if (P?.itemID === id) this.close();
    }
    if (P?.d.noteID === id) { if (gone) this.close(); else this.retell(P).catch((e) => Zotero.logError(e)); }
    if (it?.parentItemID && it.hasTag(this.TAG)) return this.emit(it.parentItemID);
    if (!it) for (const b of this.bodies) if (b._rl?.d?.noteID === id) this.paint(b); // 彻底删掉的，已经问不到它属于哪一篇
  },
  async paint(body, fresh) {
    const S = body._rl;
    if (!S) return;
    this.bodies.add(body);
    const item = S.item, has = { full: this.notes(item, "full").length, talk: this.notes(item, "talk").length }, tabs = !!(has.full || has.talk);
    if (!tabs && S.kind === "talk" && !this.task(item, "talk")?.ac) S.kind = "full"; // 两样都没有了，回到第一步
    const turn = (S.turn = (S.turn || 0) + 1), doc = body.ownerDocument, E = (...a) => RCView.el(doc, ...a), T = this.task(item, S.kind);
    // 稿子没换时只改高亮和按钮，长稿子不重画
    const ids = this.notes(item, S.kind).map((n) => n.id + ":" + n.dateModified).join() + S.kind + tabs + (T?.ac ? "写" : T?.err || "");
    if (!fresh && S.ids === ids) return this.mark(body);
    const d = await this.load(item, S.kind);
    if (S.turn !== turn || body._rl !== S) return; // 等的时候换了一篇
    const first = !S.ids, head = S.tabs.parentNode, had = !!head.offsetHeight, will = tabs || !!d || S.open;
    if (!first && had && !will) RCMotion.fold(head);
    S.size?.disconnect();
    Object.assign(S, { ids, d, at: undefined, work: null, lines: null, chat: null, size: null });
    S.tabs.hidden = !tabs;
    S.gear.hidden = !d && !S.open;
    for (const b of S.tabs.querySelectorAll(".rl-tab")) { const on = b.dataset.k === S.kind; b.setAttribute("aria-selected", String(on)); if (on && tabs) RCMotion.segment(S.tabs, b); }
    const parts = [];
    if (T?.ac) parts.push(this.workCard(body, E));
    else if (T?.err) parts.push(E("p", { class: "rl-err", role: "alert", text: T.err }));
    if (d) parts.push(this.deck(body, E), this.chatBox(body, E), this.script(body, E));
    else if (!T?.ac) parts.push(this.blank(body, E));
    const swap = () => S.main.replaceChildren(...parts);
    if (first) swap();
    else {
      RCMotion.resize(S.main, swap); // 高矮慢慢过去，下面的提问卡跟着走，不跳
      RCMotion.wipe(S.main);
      if (!had && will) RCMotion.unfold(head);
    }
    if (S.open) { if (this.typing(S)) S.stale = true; else this.fillSet(body); }
    this.mark(body);
  },

  /* ---- 还没有稿子、正在写 ---- */
  blank(body, E) {
    const S = body._rl, doc = body.ownerDocument, talk = S.kind === "talk";
    return E("div", { class: "rl-card rl-blank" }, RCView.icon(doc, "phones"),
      E("p", {}, ...(talk ? ["把全文稿改成一问一答，", "六到十分钟，初读前先听。"] : ["把这篇论文改写成能听懂的中文，", "再一句一句念给你听。"]).map((text) => E("span", { class: "rc-phrase", text }))),
      E("div", { class: "rl-acts" }, RCView.btn(doc, { kind: "primary", text: talk ? "生成双人导读" : "生成听读稿", onclick: () => (talk ? this.makeTalk(S.item) : this.make(S.item, body)) }),
        S.open ? null : RCView.btn(doc, { kind: "ghost", text: "先选声音", onclick: () => this.openSet(body, true) })));
  },
  workCard(body, E) {
    const S = body._rl;
    S.work = { say: E("span", { class: "rl-work-t" }), bar: E("b", {}), skip: E("p", { class: "rl-note" }) };
    return E("div", { class: "rl-card rl-work", role: "status" }, E("div", { class: "rl-work-h" }, S.work.say, RCView.btn(body.ownerDocument, { kind: "ghost", text: "停止", onclick: () => this.stop(S.item.id, S.kind) })), E("i", { class: "rl-bar" }, S.work.bar), S.kind === "full" ? S.work.skip : null);
  },

  /* ---- 播放台 ---- */
  deck(body, E) {
    const S = body._rl, { item, d, kind } = S, doc = body.ownerDocument, B = (icon, text, onclick, cls = "") => RCView.btn(doc, { kind: "ghost", cls: "rc-iconbtn " + cls, icon, text, onclick });
    // 每句念出来多长：算还剩几分钟
    const size = d.paras.flatMap((p) => p.s.map((s) => this.spoken(s, d.gloss).length + 1));
    S.rest = size.slice();
    for (let i = size.length - 2; i >= 0; i--) S.rest[i] += S.rest[i + 1];
    S.heads = [];
    let n = 0;
    for (const p of d.paras) {
      if (p.head || !S.heads.length) S.heads.push({ head: p.head || (kind === "talk" ? "双人导读" : "开头"), at: n, n: 0 });
      S.heads.at(-1).n += p.s.length;
      n += p.s.length;
    }
    const now = () => (this.player?.itemID === item.id && this.player.kind === kind ? this.player : null);
    const jump = (i) => { S.free = false; i = Math.max(0, Math.min(n - 1, i)); return now() && now().state !== "err" ? this.jump(i) : this.play(item, kind, i); }, step = (k) => () => jump((now()?.i ?? this.pos(item, kind)) + k);
    S.jump = jump;
    S.where = E("button", { type: "button", class: "rl-where", title: "看原文的这一页", onclick: () => { const p = S.paraOf[S.i]; if (p) this.go(d, p); } }, E("span", { class: "rl-eq", "aria-hidden": "true" }, E("i"), E("i"), E("i")), (S.whereT = E("span", { class: "rl-where-t" })), (S.whereP = E("span", { class: "rl-where-p" })));
    S.left = E("span", { class: "rl-left" });
    S.rail = E("div", { class: "rl-rail", role: "slider", tabindex: "0", "aria-label": "念到哪一句", "aria-valuemin": "1", "aria-valuemax": String(n) }, ...S.heads.map((h) => E("i", { style: "flex-grow:" + h.n, title: S.heads.length > 1 ? h.head : null }, E("b"))));
    S.rail.classList.toggle("many", S.heads.length > 24);
    S.rail.addEventListener("click", (e) => {
      const all = [...S.rail.children], k = Math.max(0, all.findIndex((x) => e.clientX <= x.getBoundingClientRect().right + 2)), r = all[k].getBoundingClientRect(), h = S.heads[k];
      jump(h.at + Math.min(h.n - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * h.n))));
    });
    S.rail.addEventListener("keydown", (e) => {
      const k = S.heads.findLastIndex((h) => h.at <= S.i), to = { ArrowLeft: S.i - 1, ArrowRight: S.i + 1, PageUp: S.heads[S.i > S.heads[k].at ? k : Math.max(0, k - 1)].at, PageDown: S.heads[k + 1]?.at ?? n - 1, Home: 0, End: n - 1 }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      jump(to);
    });
    S.rate = E("select", { class: "rl-rate", "aria-label": "语速", onchange: () => { this.setRate(Number(S.rate.value)); this.mark(body); } }, ...this.RATES.map((r) => E("option", { value: String(r), text: r + "×" })));
    S.rate.value = String(Number(this.pref("rate")) || 1);
    // 圆环是这一句念到哪；在合成时转圈
    const svg = doc.createElementNS("http://www.w3.org/2000/svg", "svg"), arc = (cls) => { const c = doc.createElementNS("http://www.w3.org/2000/svg", "circle"); for (const [k, v] of Object.entries({ class: cls, cx: 26, cy: 26, r: 24.5, pathLength: 100 })) c.setAttribute(k, v); svg.append(c); return c; };
    svg.setAttribute("viewBox", "0 0 52 52");
    svg.setAttribute("class", "rl-ring");
    svg.setAttribute("aria-hidden", "true");
    arc("rl-ring-0");
    S.arc = arc("rl-ring-1");
    S.play = E("button", { type: "button", class: "rl-play", onclick: () => { S.free = false; this.toggle(item, kind); } }, svg, RCView.icon(doc, "play", "rl-i-play"), RCView.icon(doc, "pause", "rl-i-pause"));
    S.backB = B("waves", "背景声", () => S.backB.setAttribute("aria-expanded", String(S.backRow.toggleAttribute("data-open"))), "rl-backb");
    S.backB.setAttribute("aria-expanded", "false");
    S.note = E("p", { class: "rl-note", role: "status" });
    return E("div", { class: "rl-card rl-deck" },
      E("div", { class: "rl-now" }, S.where, S.left), S.rail,
      E("div", { class: "rl-keys" }, S.rate, B("lineBack", "上一句", step(-1)), S.play, B("lineOn", "下一句", step(1)), S.backB),
      S.note, this.backRow(body, E), this.askBar(body, E), (S.talkNote = E("p", { class: "rl-note", role: "status" }))); // 没听到、出错：说在按钮旁边
  },
  // 这一句的进度交给动画走，不用一直算
  sweep(S, a) {
    if (S.tied !== a) {
      S.tied = a;
      S.spin?.cancel();
      S.spin = null;
      if (a) for (const t of ["loadedmetadata", "playing", "pause", "ratechange", "seeked"]) a.addEventListener(t, () => S.tied === a && this.sweep(S, a));
    }
    if (!a || !(a.duration > 0) || a.duration === Infinity || S.root.getAttribute("data-rc-motion") === "off") return;
    S.spin ||= S.arc.animate([{ strokeDashoffset: 100 }, { strokeDashoffset: 0 }], { duration: a.duration * 1000, fill: "both" });
    S.spin.currentTime = a.currentTime * 1000;
    S.spin.playbackRate = a.playbackRate;
    if (a.paused) S.spin.pause(); else S.spin.play();
  },
  mins(sec) {
    return sec < 60 ? "还剩不到 1 分钟" : `还剩 ${Math.round(sec / 60)} 分钟`;
  },

  /* ---- 稿子。白卡跟着念到的那一句滑过去；自己往下翻时不抢，点一下再跟上 ---- */
  script(body, E) {
    const S = body._rl, { item, d, kind } = S, win = body.ownerDocument.defaultView;
    S.lines = [];
    S.paraOf = [];
    S.glide = E("i", { class: "rl-glide", "aria-hidden": "true" });
    S.text = E("div", { class: "rl-text" }, S.glide);
    for (const p of d.paras) {
      if (p.head) S.text.append(E("h4", { text: p.head }));
      const box = E("div", { class: "rl-p" + (p.who ? " who" : "") }, E("div", { class: "rl-side-l" }, p.who ? E("b", { class: "rl-who" + (p.who === "乙" ? " two" : ""), text: p.who }) : null, E("button", { type: "button", class: "rl-page", text: "p." + p.page, title: "看原文第 " + p.page + " 页", onclick: () => this.go(d, p) }))), col = E("div", { class: "rl-col" });
      for (const s of p.s) {
        const i = S.lines.length, x = E("p", { class: "rl-s", role: "button", tabindex: "-1", text: s });
        const hit = () => { if (!win.getSelection().isCollapsed) return; this.go(d, p); S.jump(i); }; // 拖着选字时不跳
        x.addEventListener("click", hit);
        x.addEventListener("keydown", (e) => {
          const to = { ArrowDown: S.lines[i + 1], ArrowUp: S.lines[i - 1] }[e.key];
          if (to) { e.preventDefault(); to.focus(); } else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); hit(); }
        });
        S.lines.push(x);
        S.paraOf.push(p);
        col.append(x);
      }
      box.append(col);
      S.text.append(box);
    }
    if (d.skip) S.text.append(E("p", { class: "rl-note rl-skip", text: `参考文献（${d.skip}）没有念。` }));
    S.list = E("div", { class: "rl-list" }, S.text);
    S.near = RCView.btn(body.ownerDocument, { cls: "rl-near", icon: "down", text: "回到正在念的这句", hidden: true, onclick: () => { S.free = false; S.at = undefined; this.mark(body, true); } });
    const hand = () => { S.hand = Date.now(); };
    for (const t of ["wheel", "touchmove", "keydown", "pointerdown"]) S.list.addEventListener(t, hand, { passive: true });
    S.list.addEventListener("scroll", () => {
      if (Date.now() - (S.hand || 0) < 1200) S.free = !this.inSight(S);
      this.markNear(S);
    }, { passive: true });
    S.size = new win.ResizeObserver(() => this.place(S, false));
    S.size.observe(S.text);
    return E("div", { class: "rl-script" }, S.list, S.near);
  },
  inSight(S) {
    const x = S.lines?.[S.i], l = S.list;
    return !!x && x.offsetTop + x.offsetHeight > l.scrollTop + 12 && x.offsetTop < l.scrollTop + l.clientHeight - 12;
  },
  markNear(S) {
    const off = S.free && S.on && !this.inSight(S);
    if (off) S.near.toggleAttribute("data-up", S.lines[S.i].offsetTop < S.list.scrollTop);
    S.near.hidden = !off;
  },
  // 白卡和稿子用同一条曲线一起走：看上去白卡停在原处，字从它下面流过去
  place(S, move) {
    const x = S.lines?.[S.i], l = S.list, win = S.root.ownerDocument.defaultView;
    if (!x || !l.clientHeight) return;
    win.cancelAnimationFrame(S.raf);
    const y = x.offsetTop, h = x.offsetHeight, follow = !S.free && (S.on || S.i > 0), to = Math.max(0, Math.min(l.scrollHeight - l.clientHeight, y - l.clientHeight * 0.3));
    const set = (a, b) => { S.gy = a; S.gh = b; S.glide.style.transform = `translateY(${a}px)`; S.glide.style.height = b + "px"; };
    if (!move || S.gy === undefined || S.root.getAttribute("data-rc-motion") !== "rich") { set(y, h); if (follow) l.scrollTop = to; return; }
    let y0 = S.gy, s0 = l.scrollTop;
    const h0 = S.gh, far = to - s0, hand = S.hand, t0 = win.performance.now();
    if (follow && Math.abs(far) > l.clientHeight) { const k = far - Math.sign(far) * l.clientHeight * 0.5; s0 += k; y0 += k; } // 跳得远：直接到附近，只走最后半屏
    const tick = (now) => {
      const t = Math.min(1, Math.max(0, now - t0) / 420), e = 1 - (1 - t) ** 4;
      set(y0 + (y - y0) * e, h0 + (h - h0) * e);
      if (follow && S.hand === hand) l.scrollTop = s0 + (to - s0) * e; // 手一碰滚轮就不再带着滚
      if (t < 1) S.raf = win.requestAnimationFrame(tick);
    };
    tick(t0);
  },
  mark(body, smooth) {
    const S = body._rl, T = this.task(S.item, S.kind), P = this.player?.itemID === S.item.id && this.player.kind === S.kind ? this.player : null;
    this.markOther(body);
    if (S.work && T?.ac) {
      S.work.say.textContent = T.stage + (T.stage === "写稿" ? ` ${T.done} / ${T.total}` : "…");
      S.work.bar.style.transform = `scaleX(${T.total ? T.done / T.total : 0})`;
      RCView.txt(S.work.skip, T.skip ? `参考文献（${T.skip}）不念。` : T.skip === "" ? "没认出参考文献从哪里开始，写稿时由模型跳过。" : "参考文献不念。");
    }
    if (!S.lines?.length) return;
    this.markTalk(body);
    const n = S.lines.length, i = Math.min(P ? P.i : this.pos(S.item, S.kind), n - 1), state = P?.state || "idle", start = !!P && !S.on, was = S.i;
    S.i = i;
    S.on = !!P;
    if (was !== undefined && was !== i) { S.lines[was]?.classList.remove("on"); S.lines[was]?.removeAttribute("aria-current"); S.lines[was]?.setAttribute("tabindex", "-1"); }
    S.lines[i].classList.add("on");
    S.lines[i].setAttribute("aria-current", "true");
    S.lines[i].setAttribute("tabindex", "0");
    // 播放键
    const word = state === "playing" ? "暂停" : state === "loading" ? "准备中" : !P && i ? "接着听" : "播放";
    if (S.play.dataset.s !== state || S.play.getAttribute("aria-label") !== word) { S.play.dataset.s = state; S.play.setAttribute("aria-label", word); }
    this.sweep(S, P?.audio || null);
    S.root.classList.toggle("playing", state === "playing");
    // 在念哪一节、还剩多久
    const k = S.heads.findLastIndex((h) => h.at <= i), h = S.heads[k], p = S.paraOf[i];
    RCView.txt(S.whereT, h.head);
    RCView.txt(S.whereP, `· 第 ${p.page} 页`); // 小节名太长时只截小节名
    RCView.txt(S.left, state === "done" ? "念完了" : this.mins(S.rest[i] / this.pace / (Number(this.pref("rate")) || 1)));
    [...S.rail.children].forEach((x, j) => { x.classList.toggle("now", j === k); x.firstChild.style.transform = `scaleX(${j < k ? 1 : j > k ? 0 : (i - h.at + 1) / h.n})`; });
    S.rail.setAttribute("aria-valuenow", String(i + 1));
    S.rail.setAttribute("aria-valuetext", `第 ${i + 1} 句，共 ${n} 句，${h.head}`);
    RCView.txt(S.note, P?.note || S.tip || "");
    // 带到眼前。这一栏还收着（高度是 0）就先不记，展开时再滚
    if (!S.list.clientHeight) return;
    if (S.at === i && !start) return void this.markNear(S);
    const move = S.at !== undefined || smooth;
    this.place(S, move);
    S.at = i;
    this.markNear(S);
  },
  // 声音还在念另一篇：说一声，能就地暂停
  markOther(body) {
    const S = body._rl, P = this.player, on = !!P && P.itemID !== S.item.id && P.state !== "done";
    if (on) {
      const going = P.state === "playing" || P.state === "loading";
      RCView.txt(S.otherT, (going ? "正在念：" : "停在：") + P.item.getDisplayTitle());
      RCView.txt(S.otherB._label, going ? "暂停" : "接着念");
    }
    if (S.other.hidden === on) { S.other.hidden = !on; if (on) RCMotion.wipe(S.other); }
  },

  /* ---- 背景声 ---- */
  backRow(body, E) {
    const S = body._rl, win = body.ownerDocument.defaultView;
    const vol = E("input", { type: "range", class: "rl-vol", min: "0", max: "100", step: "1", "aria-label": "背景声的音量", oninput: () => { ReadingCard.setPref("listen.backvol", Number(vol.value)); this.backing?.set(); } });
    const pick = async (k) => {
      S.tip = "";
      try {
        if (k === "file") {
          const f = await this.pick(win, "选一段音乐或环境声", "modeOpen", ["声音文件", "*.mp3; *.m4a; *.ogg; *.opus; *.flac; *.wav"]);
          if (!f) return;
          ReadingCard.setPref("listen.backfile", f);
        }
        await this.back(k);
      } catch (e) { S.tip = e.message; }
      for (const b of this.bodies) if (b._rl?.lines) { b._rl.paintBack(); this.mark(b); }
    };
    const chips = Object.entries(this.SOUNDS).map(([k, t]) => E("button", { type: "button", class: "rl-chip", role: "radio", "data-k": k, text: t, onclick: () => pick(k) }));
    S.paintBack = () => {
      const B = this.backing;
      for (const c of chips) { const on = c.dataset.k === (B?.kind || ""); c.setAttribute("aria-checked", String(on)); if (c.dataset.k === "file") c.textContent = on ? B.name : this.SOUNDS.file; }
      vol.hidden = !B;
      vol.value = String(this.backVol());
      S.backB.classList.toggle("live", !!B);
    };
    S.backRow = E("div", { class: "rl-fold" }, E("div", {}, E("div", { class: "rl-back" }, E("div", { class: "rl-chips", role: "radiogroup", "aria-label": "背景声" }, ...chips), vol)));
    S.paintBack();
    return S.backRow;
  },

  /* ---- 边听边问 ---- */
  askBar(body, E) {
    const S = body._rl, doc = body.ownerDocument;
    const box = (S.box = E("input", { class: "rl-q", type: "text", placeholder: "没听懂就问，回答会念出来", "aria-label": "边听边问" }));
    const send = () => { const q = box.value; if (this.talk(S.item).ac) return this.talk(S.item).ac.abort(); box.value = ""; this.markAsk(S); this.askText(body, q); };
    box.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); send(); } });
    box.addEventListener("input", () => this.markAsk(S));
    S.mic = E("button", { type: "button", class: "rl-ic rl-mic", title: "说话问，说完停一下就行", "aria-label": "说话问", onclick: () => this.askVoice(body) }, RCView.icon(doc, "mic"));
    S.go = E("button", { type: "button", class: "rl-ic rl-go", onclick: send }, RCView.icon(doc, "up", "rl-i-up"), RCView.icon(doc, "stop", "rl-i-stop"));
    return E("div", { class: "rl-askbar" }, box, S.mic, S.go);
  },
  // 有字可发时，发送键才变实
  markAsk(S) {
    S.go.classList.toggle("ready", !!S.box.value.trim() || !!this.talk(S.item).ac);
  },
  chatBox(body, E) {
    const S = body._rl;
    S.chat = E("div", { class: "rl-chat", role: "log", "aria-live": "polite" });
    S.shown = S.wait = "";
    return E("div", { class: "rl-ask" }, S.chat);
  },
  markTalk(body) {
    const S = body._rl, T = this.talk(S.item), E = (...a) => RCView.el(body.ownerDocument, ...a);
    if (!S.chat) return;
    const busy = !!T.ac, hear = T.stage === "hear";
    S.box.placeholder = hear || T.stage === "write" ? this.STAGES[T.stage] : "没听懂就问，回答会念出来";
    S.box.disabled = busy;
    S.mic.classList.toggle("on", hear);
    S.mic.hidden = busy && !hear;
    S.go.dataset.k = busy ? "stop" : "send";
    S.go.setAttribute("aria-label", busy ? "停止" : "发送");
    this.markAsk(S);
    if (S.talkNote.textContent !== (T.note || "")) {
      if (!T.note) RCMotion.fold(S.talkNote);
      RCView.txt(S.talkNote, T.note || "");
      if (T.note) RCMotion.unfold(S.talkNote);
    }
    // 问答：内容变了才重画，念到哪一句只换记号
    const key = T.list.map((x) => x.at + ":" + x.s.length).join(), wait = busy && ["read", "look", "think"].includes(T.stage) ? this.STAGES[T.stage] : "";
    const fresh = S.shown !== "" || busy, draw = () => {
      for (const n of S.chat.children) if (n !== S.chat.lastElementChild || !wait) n.removeAttribute("data-wait");
      if (wait) S.chat.lastElementChild?.setAttribute("data-wait", wait);
    }, redraw = () => {
      S.shown = key;
      const list = T.list.slice(-20), have = new Map([...S.chat.children].map((n) => [n._at, n]));
      S.chat.replaceChildren(...list.map((x) => {
        const n = have.get(x.at) || Object.assign(E("div", { class: "rl-qa" }, E("p", { class: "rl-me", text: x.q }), E("p", { class: "rl-ai" })), { _at: x.at, _n: 0 }), ai = n.lastChild;
        for (; n._n < x.s.length; n._n++) { const w = this.sayLine(E, x.s[n._n], S, T); ai.append(w); if (fresh) RCMotion.animate(w, [{ opacity: 0 }, { opacity: 1 }], 240); }
        if (fresh && !have.has(x.at)) RCMotion.wipe(n);
        return n;
      }));
      draw();
      S.chat.scrollTop = S.chat.scrollHeight;
    };
    // 问答长出一行，下面的稿子跟着让开，不跳
    const box = S.chat.parentNode;
    if (S.shown === key && S.wait === wait) draw();
    else if (box.offsetHeight) RCMotion.resize(box, S.shown === key ? draw : redraw, 240);
    else { redraw(); if (fresh && box.offsetHeight) RCMotion.unfold(box); }
    S.wait = wait;
    const last = S.chat.lastElementChild, words = last ? [...last.querySelectorAll(".rl-w")] : [];
    for (const w of S.chat.querySelectorAll(".rl-w.on")) w.classList.remove("on");
    if (T.stage === "say") words[T.saying]?.classList.add("on");
  },
  // 回答里的“第 7 页”能点
  sayLine(E, s, S, T) {
    const w = E("span", { class: "rl-w" });
    for (const [i, t] of s.split(/(第\s*[\dA-Za-z]+\s*页)/).entries()) {
      const page = i % 2 && t.replace(/^第\s*|\s*页$/g, ""), at = page && T.pages?.get(page);
      w.append(at === undefined || at === "" || (at === 0 && !page) ? t : this.pageLink(E, t, () => this.go({ att: T.att?.id }, { i: at })));
    }
    return w;
  },

  pageLink(E, text, go) {
    const a = E("span", { class: "rl-pg", role: "link", tabindex: "0", text, onclick: go });
    a.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
    return a;
  },

  /* ---- 设置：这里只放声音和这份稿子，写稿、麦克风那些在 Zotero 的设置页 ---- */
  openSet(body, on = !body._rl.open) {
    const S = body._rl;
    S.open = on;
    S.gear.hidden = false;
    S.gear.setAttribute("aria-expanded", String(on));
    if (on) this.fillSet(body); else this.quiet();
    S.set.toggleAttribute("data-open", on);
    if (!on) body.ownerDocument.defaultView.setTimeout(() => { if (!S.open) S.setIn.replaceChildren(); }, 460); // 收完再清，收起来的格子不留着让 Tab 键走进去
    if (!S.d) this.paint(body, true);
  },
  fillSet(body) {
    body._rl.stale = false;
    const S = body._rl, doc = body.ownerDocument, E = (...a) => RCView.el(doc, ...a), G = (text, onclick, title) => RCView.btn(doc, { cls: "rl-small", text, title, onclick });
    const say = (S.say ||= this.sayer(E("p", { class: "rl-say", role: "status" })));
    const form = E("div", { class: "rl-form" }), draw = () => form.replaceChildren(...this.voiceForm(doc, { S, say, redraw: () => this.morph(form, draw) }), say.el), kids = [form];
    draw();
    if (S.d) kids.push(E("h4", { text: "录好的声音" }), ...this.tapeForm(body, E, G),
      E("h4", { text: "这份稿子" }), E("div", { class: "rl-acts" }, G("重新生成", () => (S.kind === "full" ? this.make(S.item, body) : this.makeTalk(S.item)), "用设置里的模型整篇重写，旧稿进回收站"), G("删除", () => this.remove(S.item, S.kind).catch((e) => say(e?.message || String(e), "err")), "进回收站，还能找回")));
    kids.push(E("div", { class: "rl-acts" }, RCView.btn(doc, { kind: "ghost", icon: "out", text: "写稿模型、麦克风和朗读桥", onclick: () => RCPane.open("listen") })));
    S.setIn.replaceChildren(...kids);
  },
  // 换了一块内容：高度慢慢过去，下面的东西不跳；光标还在原来那一格
  morph(el, change) {
    const all = () => [...el.querySelectorAll("button, input, select")], was = el.ownerDocument.activeElement, n = all().indexOf(was), focusVisible = n >= 0 && was.matches(":focus-visible"), moved = RCMotion.resize(el, change);
    if (n >= 0) all()[n]?.focus({ preventScroll: true, focusVisible });
    if (!moved) return;
    for (const n of el.children) if (!n.matches(".rl-picks")) RCMotion.animate(n, [{ opacity: 0 }, { opacity: 1 }], 240);
  },
  // 一行结果：好、不好、正在做
  sayer: (el) => Object.assign((text, kind = "") => { el.textContent = text; el.dataset.k = kind; }, { el }),
  // 录好的声音：交给会朗读的工具或真人录，放回文件夹就能听
  tapeForm(body, E, G) {
    const S = body._rl, win = body.ownerDocument.defaultView, line = E("p", { class: "rl-about" }), row = E("div", { class: "rl-acts" }), tell = this.sayer(E("p", { class: "rl-say", role: "status" }));
    let swap = null;
    const run = (f) => async () => { try { tell(""); swap = null; await f(); } catch (e) { tell(e.message, "err"); } paint(); };
    const link = (dir, yes) => async () => { const v = await this.linkFolder(S.item, S.kind, dir, yes); if (v.other) { tell("这些录音念的是另一版稿子。"); swap = dir; } };
    const out = async () => {
      const dir = await this.pick(win, "念稿和录音放在哪个文件夹", "modeGetFolder");
      if (!dir) return;
      const n = await this.exportScript(S.item, S.kind, dir), wide = Math.max(3, String(n).length);
      Zotero.Utilities.Internal.copyTextToClipboard(this.brief(dir, n, wide));
      tell(`写好了 ${n} 句，录音说明也复制好了。粘贴给会朗读的 AI（比如 Muse 桌面版），它按编号录好，这里就能听。`, "ok");
    };
    const paint = async () => {
      const v = await this.voices(S.item, S.kind, S.d);
      line.textContent = v ? `已接上 ${v.map.size} / ${v.total} 句${v.map.size < v.total ? "，没录的用上面选的声音念" : ""}。` : "也可以交给别的工具或真人录，录好放回文件夹，这里就放录音。";
      row.replaceChildren(...[G("导出念稿…", run(out)), G("选录音文件夹…", run(async () => { const dir = await this.pick(win, "选放录音的文件夹", "modeGetFolder"); if (dir) await link(dir)(); })),
        v && G("不用录音", run(async () => this.setFolder(S.item, S.kind, ""))), swap && G("换成录音的那一版", run(link(swap, true)), "现在的稿子进回收站")].filter(Boolean));
    };
    paint();
    return [line, row, tell.el];
  },
  // Zotero 设置页里的其余几样：写稿、朗读桥、麦克风、存在本机的声音
  moreForm(doc, say) {
    const E = (...a) => RCView.el(doc, ...a), G = (text, onclick, title) => RCView.btn(doc, { cls: "rl-small", text, title, onclick }), C = RCAI.cfg(), box = {}, win = doc.defaultView;
    const hint = (v) => (!this.pref("model") && String(v || "").trim() ? "沿用文字模型的 " + v : "空着就不发送");
    const row = (label, ...main) => E("div", { class: "rl-f" }, E("span", { class: "rl-fl", text: label }), E("div", { class: "rl-fi" }, ...main));
    const field = (k, label, ph, big) => {
      const n = (box[k] = E(big ? "textarea" : "input", { class: "rc-input rl-in" + (big ? " big" : ""), placeholder: ph, rows: big ? "6" : null, spellcheck: "false", "aria-label": label }));
      n.value = this.pref(k);
      n.addEventListener("change", () => { ReadingCard.setPref("listen." + k, n.value.trim()); say("存好了。", "ok"); if (k === "model") for (const [x, v] of [["temp", C.temp], ["extra", C.extraText]]) box[x].placeholder = hint(v); });
      return row(label, n);
    };
    const run = (f) => async () => { try { say(""); await f(); } catch (e) { say(e.message, "err"); } };
    // 麦克风由朗读桥代录，有哪些也问它
    const mic = E("select", { class: "rl-in", "aria-label": "麦克风", onchange: () => { ReadingCard.setPref("listen.mic", mic.value); say("存好了。", "ok"); } }, E("option", { value: this.pref("mic"), text: this.pref("mic") || "自动" }));
    const mics = run(async () => {
      const j = await RCAI.fn("fetch")(this.earBase() + "/audio/mics", { credentials: "omit", headers: { "X-Reading-Card": "1" } }).then((r) => r.json()).catch(() => { throw new Error("朗读桥没开着，打开以后才能选麦克风。"); });
      mic.replaceChildren(E("option", { value: "", text: "自动：" + (j.auto || "没找到麦克风") }), ...(j.list || []).map((n) => E("option", { value: n, text: n })));
      mic.value = (j.list || []).includes(this.pref("mic")) ? this.pref("mic") : "";
    });
    const about = E("p", { class: "rl-about" }), off = G("不自动打开", () => { ReadingCard.setPref("listen.bridge", ""); tell(); });
    const tell = () => { const dir = this.pref("bridge"); off.hidden = !dir; about.textContent = dir ? "免费的声音和听你说话都靠它。要用时自动打开，Zotero 退出时跟着关。" : "免费的声音和听你说话都靠它。选好它的文件夹，以后自动打开。"; };
    tell();
    const home = G("选文件夹…", run(async () => {
      const dir = await this.pick(win, "选朗读桥的文件夹，里面有 bridge.py", "modeGetFolder");
      if (!dir) return;
      if (!(await IOUtils.exists(PathUtils.join(dir, "bridge.py")))) throw new Error("这个文件夹里没有朗读桥（bridge.py）。");
      ReadingCard.setPref("listen.bridge", dir);
      tell();
      say("正在打开朗读桥…", "run");
      await this.bridge?.kill().catch(() => {}); // 换了文件夹：原来那个先关掉，不然还会接着用它
      await this._wake;
      this.bridge = null;
      if (!(await this.wake(this.ENGINES.bridge.base))) throw new Error("没能打开。双击文件夹里的“启动朗读桥.bat”，看它写了什么。");
      await mics();
      say("朗读桥打开了。", "ok");
    }));
    const size = E("p", { class: "rl-about" }), wipe = G("清空", run(async () => { await IOUtils.remove(this.shelf(), { recursive: true, ignoreAbsent: true }); await weigh(); say("清空了。再听时重新合成。", "ok"); }));
    const weigh = async () => { const { all, size: n } = await this.kept(); wipe.hidden = !all.length; size.textContent = all.length ? `念过的 ${all.length} 句存在本机，占 ${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)} MB。满 800 MB 时，先删很久没听的。` : "花钱念的句子会存在本机，再听不花钱。现在还没有。"; };
    weigh();
    return [E("h4", { text: "写稿" }), field("model", "模型", "空着就用文字模型：" + (C.model || "还没设")), field("temp", "温度", hint(C.temp)), field("extra", "附加参数", hint(C.extraText)), field("prompt", "提示词", this.PROMPT, true),
      E("h4", { text: "朗读桥和麦克风" }), about, E("div", { class: "rl-acts" }, home, off), row("麦克风", mic, RCView.btn(doc, { kind: "ghost", cls: "rl-side", text: "刷新", onclick: mics })), field("ear", "听写模型", "whisper-1"),
      E("h4", { text: "存在本机的声音" }), size, E("div", { class: "rl-acts" }, wipe)];
  },
});

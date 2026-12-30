/* 听读一栏：一张卡。平时只摆一句话、一处动效、播放、听法和话筒；上一句、语速指上去才出来，别的收在“⋯”里。
   六套样子共用这一份（怎么画在 look-*.js，怎么排在 looks.css），换样子不停声音。 */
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
    this.lit();
  },
  register(id) {
    this.gone = false;
    this.sectionID = Zotero.ItemPaneManager.registerSection({
      paneID: "reading-card-listen",
      pluginID: id,
      header: { l10nID: "readingcard-listen-header", icon: "chrome://readingcard/content/icons/listen-16.svg" },
      sidenav: { l10nID: "readingcard-listen-sidenav", icon: "chrome://readingcard/content/icons/listen-20.svg" },
      // 占满侧栏、设置放在这一栏自己的标题行里：卡上只留听的东西
      sectionButtons: [
        { type: "rl-fullb", icon: "chrome://readingcard/content/icons/full-16.svg", l10nID: "readingcard-listen-full", onClick: ({ body }) => this.headKey(body, () => this.setFull(true)) },
        { type: "rl-setb", icon: "chrome://readingcard/content/icons/tune-16.svg", l10nID: "readingcard-listen-set", onClick: ({ body }) => this.headKey(body, (shut) => this.openSet(body, shut || !body._rl.open)) },
      ],
      // 单独一份 PDF 挂不了笔记，稿子没处存
      onItemChange: ({ item, body, setEnabled, setSectionButtonStatus }) => {
        const target = ReadingCard.target(item), on = !!target?.isRegularItem(), S = body?._rl;
        setEnabled(on);
        if (body) this.chosen(body, item, on && target !== item && item.isPDFAttachment?.() && !ReadingCard.isAtlas?.(item));
        try { setSectionButtonStatus?.("rl-fullb", { hidden: !body?.closest(this.PANES) }); } catch (e) {} // 文库那一栏没有“占满”
        if (S && (S.away = !on || target.id !== S.item.id)) { S.auto = S.ids = null; this.leave(S.item.id); }
        S?.fit?.();
        return true;
      },
      onRender: ({ body, item }) => {
        const target = ReadingCard.target(item);
        if (!target?.isRegularItem()) return;
        if (body._rl?.item.id === target.id) { body._rl.fit?.(); return this.paint(body); } // 稿子可能在别处改过、删过
        this.mount(body, target);
        // 问清楚哪份 PDF 还在：挑的要是换了一份，重画
        ReadingCard.askStray?.(target).then(() => { const S = body._rl; if (S && !S.away && S.item.id === target.id && S.ids && (this.readPDF(target, body)?.id || 0) !== S.file) this.paint(body); });
      },
      onToggle: ({ body }) => { if (body._rl) body.ownerDocument.defaultView.setTimeout(() => {
        if (!this.bodies.has(body)) return;
        this.leave(body._rl.item.id);
        this.paint(body);
      }, 300); },
      onDestroy: ({ body }) => this.unmount(body),
    });
    this._pick = (e) => { try { this.onPick(e); } catch (x) { Zotero.logError(x); } };
    Zotero.Reader.registerEventListener("renderTextSelectionPopup", this._pick, id);
  },
  unregister() {
    this.gone = true;
    this.close();
    this.dim();
    this.quiet();
    this.asleep();
    if (this._pick) Zotero.Reader.unregisterEventListener("renderTextSelectionPopup", this._pick);
    this.bridge?.kill().catch(() => {});
    for (const ac of this.requests) ac.abort();
    this.packUp.clear();
    for (const k of Object.keys(this.PACKS)) { this.packs[k]?.stop?.(); this.rest1(k); }
    this.back("");
    for (const T of [...this.tasks.values(), ...this.talks.values()]) T.ac?.abort();
    for (const id of [...this.fills.keys()]) this.unfill(id);
    this.asks.clear();
    for (const b of [...this.bodies]) this.unmount(b);
    if (this.sectionID) Zotero.ItemPaneManager.unregisterSection(this.sectionID);
  },
  // 文库里点的就是某一份 PDF：念的、写的都照它。上回问的时候文件不在（盘没插）的，再问一次，在就换过来
  chosen(body, item, pdf) {
    const lost = pdf && ReadingCard.strayed?.(item);
    body.rcSel = item;
    body.rcItem = pdf && !lost ? item : null;
    if (lost) item.fileExists().then((ok) => {
      if (!ok || body.rcSel !== item || this.gone) return;
      body.rcItem = item;
      if (body._rl) this.paint(body);
    }).catch((e) => Zotero.logError(e));
  },
  PANES: "#zotero-context-pane, #zotero-context-pane-inner",
  // 标题行上的按钮。这一栏收着：先展开
  headKey(body, go) {
    const box = body.closest("collapsible-section"), shut = !!box && !box.open;
    if (!body._rl) return;
    if (shut) box.open = true;
    go(shut);
  },
  // 占满右栏和看原文的“专注”各管各的。和提问卡共用这一栏，一次只能铺开一个。away：点的是别的一栏，Zotero 自己会滚过去
  setFull(on, away) {
    if (on && ReadingCard._focus) ReadingCard.setFocus(false);
    ReadingCard.setPref("listen.full", on);
    for (const b of this.bodies) b._rl?.fit?.(away);
  },
  fullButton(body, S) {
    const host = body.closest("item-details"), section = body.closest("collapsible-section"), sc = body.closest(".zotero-view-item");
    if (!host || !section || !sc || !host.closest(this.PANES)) return null;
    const doc = body.ownerDocument, win = doc.defaultView, nav = doc.getElementById("zotero-context-pane-sidenav");
    const active = () => host.hasAttribute("rl-full");
    const btn = RCView.btn(doc, { cls: "rc-iconbtn rl-full", kind: "ghost", icon: "focus", text: "占满侧栏", onclick: () => this.setFull(!active()) });
    S.fit = (away) => {
      if (body._rl !== S || this.gone) return;
      btn.hidden = !!S.tabs?.hidden;
      const on = ReadingCard.pref("listen.full", false) && !ReadingCard._focus && !S.away && !btn.hidden && section.open && S.root.isConnected && sc.clientHeight > 0;
      const was = active();
      host.toggleAttribute("rl-full", on);
      if (on) {
        if (!was) sc.scrollTop = 0;
        S.root.style.setProperty("--rl-room", sc.clientHeight + "px");
        S.root.toggleAttribute("data-low", sc.clientHeight < 380); // 侧栏在底下的时候
      } else S.root.style.removeProperty("--rl-room");
      if (S.full !== on) { // 占满了换一种排法：稿子铺开，画的东西重新量
        S.full = on;
        S.root.toggleAttribute("data-full", on);
        if (!on && S.box?.value.trim()) S.root.setAttribute("data-type", "");
        this.cover(S);
        this.repose(body);
      }
      btn.setAttribute("aria-pressed", String(!!on));
      const title = on ? "收回侧栏" : "占满侧栏";
      RCView.txt(btn._label, title);
      btn.setAttribute("title", title);
      btn.setAttribute("aria-label", title);
      RCView.setIcon(btn, on ? "unfocus" : "focus");
      // 收回来：藏着的那些栏又摆出来了，不能把这一栏顶到底下去。别的标签页不管：切过去时 Zotero 自己会从头摆起
      if (was && !on && !away && section.open && !S.away && !ReadingCard._focus && sc.clientHeight > 0 && this.onShow(body)) this.perch(body, S, sc, [host, nav]);
      if (S.chat && sc.clientHeight > 0 && !S.shut && !this.chatUp(S)) this.chatLow(S); // 停在最新一句回答的：藏了一会儿再露出来、拖宽拖窄，还停在最新一句
    };
    const change = new win.MutationObserver(() => {
      if (ReadingCard._focus && ReadingCard.pref("listen.full", false)) this.setFull(false);
      else S.fit();
    });
    change.observe(doc.documentElement, { attributes: true, attributeFilter: ["rc-focus"] });
    change.observe(section, { attributes: true, attributeFilter: ["open"] });
    const size = new win.ResizeObserver(() => S.fit());
    size.observe(sc);
    const leave = (e) => {
      if (!active()) return;
      if (e.type === "keydown") {
        if (e.key !== "Escape" || e.isComposing || e.target.openInParentProcess || this._deep || this.hearing(S.item?.id) || (this.beam?.asking && !S.root.contains(e.target)) || !this.onShow(body)) return; // 下拉单正开着：这一下只收下拉单。正听着你说话：先不问了。光标在字幕条的格子里：先收那一格
        e.preventDefault();
        e.stopPropagation();
        if (S.open) { this.openSet(body, false); S.gear.focus({ preventScroll: true }); return; } // 先收设置，再按一次才收回侧栏
      } else {
        if (nav.container !== host) return;
        const pane = e.type === "command" ? e.target.classList?.contains("zotero-menuitem-pin") && nav._contextMenuTarget : !e.button && e.target.closest?.(".btn[data-pane]")?.dataset.pane;
        if (!pane || typeof pane !== "string" || pane.endsWith("-reading-card-listen")) return;
        return void this.setFull(false, true);
      }
      this.setFull(false);
    };
    for (const t of ["click", "command"]) nav?.addEventListener(t, leave, true);
    win.addEventListener("keydown", leave, true);
    S.unhook = () => {
      S.perched?.();
      change.disconnect();
      size.disconnect();
      for (const t of ["click", "command"]) nav?.removeEventListener(t, leave, true);
      win.removeEventListener("keydown", leave, true);
      host.removeAttribute("rl-full");
      S.root.style.removeProperty("--rl-room");
    };
    return btn;
  },
  // 收回侧栏：这一栏滚到眼前，再看住几秒。打开论文就占满着的，别的栏（别的插件的也在内）这时才头一回画出来，变高变矮，会把它挤走。手碰了右边这一栏、别人滚走了，就不管了
  perch(body, S, sc, near) {
    const pane = body.closest("item-pane-custom-section"), win = body.ownerDocument.defaultView, hands = ["wheel", "touchmove", "pointerdown", "keydown"], ears = [];
    S.perched?.();
    if (!pane) return;
    let at = 0, above = 0, timer = 0;
    const high = () => pane.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop; // 它上面一共多高
    const go = () => { pane.scrollIntoView({ block: "start" }); at = sc.scrollTop; above = high(); };
    const on = (el, t, fn) => { el?.addEventListener(t, fn, { capture: true, passive: true }); ears.push(() => el?.removeEventListener(t, fn, true)); };
    const stop = () => {
      if (S.perched === stop) S.perched = null;
      eye.disconnect();
      kids.disconnect();
      win.clearTimeout(timer);
      for (const off of ears) off();
    };
    const eye = new win.ResizeObserver(() => { if (S.full || body._rl !== S) stop(); else if (sc.clientHeight) go(); });
    const watch = () => { eye.disconnect(); for (const x of pane.parentNode?.children || []) if (x === pane) break; else eye.observe(x); }; // 只看它上面的
    const kids = new win.MutationObserver(watch); // 新添的栏、整个换掉的栏，也看上
    S.perched = stop;
    go();
    watch();
    kids.observe(pane.parentNode, { childList: true });
    for (const el of near) for (const t of hands) on(el, t, stop);
    on(sc, "scroll", () => { if (sc.clientHeight && Math.abs(high() - above) <= 2 && Math.abs(sc.scrollTop - Math.min(at, sc.scrollHeight - sc.clientHeight)) > 2) stop(); }); // 上面的高矮没变、位置却变了：是别人滚的。高矮变了，Firefox 自己也会挪一下，不算
    timer = win.setTimeout(stop, 8000);
  },
  // 外壳只搭一次：正在念另一篇、那张卡（听哪一种、内容）、设置。换论文时只换里面的
  mount(body, item) {
    if (this.gone) return;
    const doc = body.ownerDocument, win = doc.defaultView, E = (...a) => RCView.el(doc, ...a);
    const root = body._rl?.root || E("div", { class: "rc rc-listen", lang: "zh-CN" });
    if (!body._rl) {
      body.replaceChildren(root);
      body._rlClose = () => this.unmount(body);
      win.addEventListener?.("unload", body._rlClose, { once: true });
      const look = () => { const S = body._rl; if (!S) return; this.skin(S, true); this.reroll(S); S.stage?.tone(); }, night = win.matchMedia?.("(prefers-color-scheme: dark)");
      RCTheme.attach(root, look, true); // 换了背景、字号：画的东西跟着换颜色，折行重新量
      night?.addEventListener("change", look); // Zotero 换了深浅色，停着的画也要换
      const back = () => { const S = body._rl; if (!S?.open || S.away) return; S.sync?.(); S.inkN?.(); this.lookOn(doc, [body]); }; // 从 Zotero 设置页回来：在那边换过的，这边开着的设置跟着换
      win.addEventListener?.("activate", back);
      body._rlNight = () => { night?.removeEventListener("change", look); win.removeEventListener?.("activate", back); };
      RCMotion.attach(root);
      root._tips = RCView.bindTips({ doc, timers: new Set() }, root); // 只绑一次，换论文时提示框留着
      // 底色铺到侧栏两边：Zotero 留了多少边距就往外伸多少
      const side = root.closest(".zotero-view-item, item-details") && win.getComputedStyle(root.closest(".zotero-view-item") || root.parentNode).paddingLeft;
      if (side) root.style.setProperty("--bleed", side);
    }
    const was = body._rl?.item.id;
    if (was) { body._rl.unhook?.(); this.modes(body, false); this.stopView(body._rl, true); }
    const S = (body._rl = { root, body, item, kind: "full", open: false });
    if (was) this.leave(was);
    const tab = (k, text) => E("button", { type: "button", class: "rc-seg2-b rl-tab", role: "tab", "data-k": k, text, onclick: () => this.pickKind(body, k) });
    S.tabs = E("div", { class: "rc-seg2 rl-tabs", role: "tablist", "aria-label": "听哪一种" }, tab("full", "讲解"), tab("talk", "双人"), tab("trans", "译文"), tab("orig", "原文"));
    S.tabs.addEventListener("keydown", (e) => {
      const all = [...S.tabs.querySelectorAll(".rl-tab")], to = all[all.indexOf(e.target) + ({ ArrowLeft: -1, ArrowRight: 1 }[e.key] || 0)];
      if (to && to !== e.target) { e.preventDefault(); to.focus(); }
    });
    S.gear = RCView.btn(doc, { cls: "rc-iconbtn rl-gear", kind: "ghost", icon: "tune", text: "设置", title: "声音、样子和设置", onclick: () => this.openSet(body) });
    S.gear.setAttribute("aria-expanded", "false");
    S.setIn = E("div", { class: "rl-set-in" });
    S.set = E("div", { class: "rl-fold rl-set", tabindex: "-1" }, S.setIn); // Tab 键直接走到里面的按钮，不停在这一块上
    // 正在填的时候不重画，免得打到一半的字没了；填完离开再补
    S.setIn.addEventListener("focusout", () => this.afterPress(S.setIn, () => { if (S.stale && S.open && body._rl === S && !this.typing(S)) this.fillSet(body); }));
    for (const t of ["click", "change", "input"]) { S.setIn.addEventListener(t, (e) => S.sync?.("before", e), true); S.setIn.addEventListener(t, (e) => S.sync?.("after", e)); }
    S.otherT = E("span", { class: "rl-other-t" });
    S.otherB = RCView.btn(doc, { kind: "ghost", text: "暂停", onclick: () => { const P = this.player; if (P) this.toggle(P.item, P.kind); } });
    S.other = E("div", { class: "rl-other", role: "status", hidden: true }, RCView.icon(doc, "phones"), S.otherT, S.otherB);
    S.main = E("div", { class: "rl-main" });
    S.bg = E("div", { class: "rl-bg", "aria-hidden": "true" });
    S.head = E("div", { class: "rl-head" }, S.tabs, E("div", { class: "rl-ends" }, this.fullButton(body, S), S.gear));
    S.face = E("div", { class: "rl-face rl-card" }, S.bg, S.head, S.main);
    S.face.addEventListener("click", (e) => { if (S.full && S.open && !S.head.contains(e.target)) this.openSet(body, false); }); // 占满时设置只盖住上半截：点一下暗着的稿子就收
    root.replaceChildren(S.other, S.face, S.set, root._tips);
    this.bodies.add(body);
    this.dress(body);
    S.fit?.();
    // 收着的一栏展开、切回这个标签页时，补上错过的变化
    body._rlSeen?.disconnect();
    body._rlSeen = new win.IntersectionObserver((list) => {
      if (body._rl !== S) return;
      const e = list.at(-1), was = S.inView, there = e.isIntersecting;
      S.inView = there && (e.intersectionRatio > 0.4 || e.intersectionRect.height > 150); // 露个边不算：看不见在念什么，论文上的字幕条就该出来
      if (there && !S.there && S.ids) { S.at = undefined; this.paint(body); }
      S.there = there;
      if (!there) this.leave(S.item.id);
      if (S.inView !== was && this.player?.itemID === S.item.id) this.lit();
    }, { threshold: [0, 0.2, 0.4, 0.6] });
    body._rlSeen.observe(S.face);
    this.paint(body, true);
  },
  // 换一种听法。正念着的不停，只是看不见它在念哪句了：论文上的字幕条出来接着写
  pickKind(body, k) {
    const S = body._rl;
    this.modes(body, false);
    if (S.kind === k) return;
    Object.assign(S, { auto: null, kind: k, free: false });
    this.paint(body, true);
    if (this.player?.itemID === S.item.id) this.lit();
  },
  /* 听哪一种：平时是一颗药丸，点开就地展开成四个，盖住这一行，别处一动不动 */
  modes(body, on = !body._rl.root.hasAttribute("data-modes")) {
    const S = body._rl, doc = body.ownerDocument;
    if (!S.mode?.isConnected) on = false;
    if (on === S.root.hasAttribute("data-modes")) return;
    if (on) {
      const f = S.face.getBoundingClientRect(), r = S.mode.getBoundingClientRect();
      for (const [k, v] of Object.entries({ x: r.left - f.left, y: r.top - f.top + r.height / 2, w: r.width, h: r.height })) S.head.style.setProperty("--m" + k, v + "px");
    }
    S.root.toggleAttribute("data-modes", on);
    S.mode?.setAttribute("aria-expanded", String(on));
    S.modeOff?.();
    S.modeOff = null;
    if (!on) return;
    S.tabs.querySelector('[aria-selected="true"]')?.focus({ preventScroll: true });
    const out = (e) => {
      if (e.type === "keydown" ? e.key !== "Escape" : S.head.contains(e.target) || S.mode?.contains(e.target)) return;
      if (e.type === "keydown") { e.preventDefault(); e.stopPropagation(); S.mode?.focus(); }
      this.modes(body, false);
    };
    for (const t of ["pointerdown", "keydown"]) doc.addEventListener(t, out, true);
    S.modeOff = () => { for (const t of ["pointerdown", "keydown"]) doc.removeEventListener(t, out, true); };
  },
  // 占满时设置盖在稿子上面：盖住的按钮，Tab 键也别走进去
  cover(S) {
    const on = !!S.full && S.open;
    if (!S.main || !!S.main.inert === on) return;
    if (on && S.main.contains(S.root.ownerDocument.activeElement)) S.gear.focus({ preventScroll: true });
    S.main.inert = on;
    if (this.player?.itemID === S.item.id) this.lit(); // 看不见正在念的那句了：论文上的字幕条出来接着写，顺便看看换的样子
  },
  // “⋯”：平时用不着的收在这里
  drawer(body, on = !body._rl.tray?.hasAttribute("data-open")) {
    const S = body._rl;
    if (!S.tray) return;
    RCMotion.resize(S.face, () => S.tray.toggleAttribute("data-open", on), 280);
    S.more.setAttribute("aria-expanded", String(on));
  },
  // 打字问的那一格：占满时一直在，平时点了键盘才出来
  typeOpen(S, on) {
    if (S.root.hasAttribute("data-type") !== on) RCMotion.resize(S.face, () => S.root.toggleAttribute("data-type", on), 240);
    if (on) S.box?.focus({ preventScroll: true });
  },
  // 换了排法（占满、看稿子）：字搬个地方亮，稿子重新滚到念着的那句
  repose(body) {
    const S = body._rl;
    if (!S?.lines) return this.dress(body);
    S.free = false;
    S.at = undefined;
    S.chatWide = undefined;
    this.mark(body);
    this.lineTop(S);
    this.dress(body);
  },
  stopView(S, leave) {
    if (this._tryOwner === S || (leave && S.say && this._tryOwner === S.say)) this.quiet();
    for (const x of [S.size, S.boxSize, S.lineSize, S.chatSize]) x?.disconnect();
    S.lineSize = S.lineW = null;
    S.stage?.stop();
    if (S.raf) S.root.ownerDocument.defaultView.cancelAnimationFrame(S.raf);
    S.size = S.stage = S.raf = S.waveBox = S.mode = S.tray = S.leftN = S.digits = S.line = S.lineIn = S.verse = S.sung = S.glide = null;
    S.lineID = undefined;
    S.root.classList.remove("playing");
  },
  unmount(body) {
    this.bodies.delete(body);
    body._rlSeen?.disconnect();
    const S = body._rl;
    if (!S) return;
    body.ownerDocument.defaultView?.removeEventListener?.("unload", body._rlClose);
    delete body._rlClose;
    body._rlNight?.();
    S.unhook?.();
    this.modes(body, false);
    this.stopView(S, true);
    RCTheme.detach(S.root);
    RCMotion.detach(S.root);
    body._rl = null;
    body.replaceChildren();
    this.leave(S.item.id);
    if (!this.gone && this.player?.itemID === S.item.id) this.lit(); // 这一栏没了：论文上的字幕条出来接手
  },
  typing: (S) => { const x = S.root.ownerDocument.activeElement; return !!x && S.setIn.contains(x) && x.matches("input, textarea, select"); }, // 下拉单正开着也算：一重画它就关了
  // 稿子在 Zotero 里被删了、改了：念着的停下，开着的界面跟着变。论文自己进了回收站：正在写的、答的、念的都停，不再花钱
  onNote(id, it) {
    const P = this.player, gone = !it || it.deleted;
    if (gone) {
      for (const T of [this.tasks.get(id + ":full"), this.tasks.get(id + ":talk"), this.tasks.get(id + ":trans"), this.talks.get(id)]) T?.ac?.abort();
      if (P?.itemID === id) this.close();
      for (const [k, job] of this.fills) if (job.itemID === id) this.unfill(k);
    }
    if (gone) this.unfill(id);
    if (P?.d.noteID && P.d.noteID === id) { if (gone) this.close(); else this.retell(P).catch((e) => Zotero.logError(e)); }
    else if (P?.kind === "orig" && it?.parentItemID === P.itemID && it.hasTag(this.TAG) && it.getNote().includes(`<h1>${this.title("trans")}</h1>`)) this.recap(P).catch((e) => Zotero.logError(e));
    if (it?.parentItemID && it.hasTag(this.TAG)) return this.emit(it.parentItemID);
    if (id && !it) for (const b of this.bodies) if (b._rl?.d?.noteID === id) this.paint(b); // 彻底删掉的，已经问不到它属于哪一篇
  },
  async paint(body, fresh) {
    const S = body._rl;
    if (!S || S.away || this.gone) return;
    this.bodies.add(body);
    const item = S.item, att = this.readPDF(item, body), tabs = !!att || ["full", "talk", "trans"].some((k) => this.notes(item, k).length);
    const { kind } = S, doc = body.ownerDocument, E = (...a) => RCView.el(doc, ...a), T = this.task(item, kind), notes = this.notes(item, kind === "orig" ? "trans" : kind, att?.id);
    S.file = att?.id || 0;
    // 稿子没换时只改高亮和按钮，长稿子不重画
    const ids = notes.map((n) => n.id + ":" + n.dateModified).join() + kind + tabs + (att?.id || 0) + (T?.ac ? "写" : this.woe(S)) + (notes.length || kind === "orig" ? "" : RCAI.ready());
    if (S.open) { S.modelStatus?.(); S.sync?.(); }
    // 眼前这份已经画着，前面叫的却是另一份（来回点得快）：那一趟作废，这一份重画
    if (!fresh && S.ids === ids && (S.want ?? ids) === ids) return this.mark(body);
    S.want = ids;
    this.markOther(body); // 论文要读一会儿：先把“正在念”和暂停摆出来
    const turn = (S.turn = (S.turn || 0) + 1), first = !S.ids;
    S.tabs.hidden = !tabs;
    S.fit?.();
    for (const b of S.tabs.querySelectorAll(".rl-tab")) { const on = b.dataset.k === kind; b.setAttribute("aria-selected", String(on)); if (on && tabs) RCMotion.segment(S.tabs, b); }
    const direct = kind === "orig" || (kind === "trans" && !(notes.length && this.forPDF(notes[0], att?.id)));
    if (direct && !T?.ac && !this.books.has(att?.id)) {
      this.stopView(S);
      Object.assign(S, { ids, d: null, lines: null, chat: null, work: null });
      S.root.dataset.v = "wait";
      S.main.replaceChildren(E("div", { class: "rl-blank" }, (S.waveBox = E("div", { class: "rl-wave" })), E("p", { class: "rl-note", role: "status", text: "正在读论文里的字…" })));
      this.dress(body);
      if (S.open) this.refill(body);
    }
    let d = null, paper, err;
    try {
      if (!direct || !T?.ac) d = await this.load(item, kind, body);
      if (!d && !T?.ac && kind === "trans") paper = await this.readPaper(item, body);
    } catch (e) { err = this.plain(e); }
    if (S.turn !== turn || body._rl !== S || S.away || this.gone) return; // 等的时候换了一篇或点了别的标签
    if ((this.readPDF(item, body)?.id || 0) !== S.file) return this.paint(body, true); // 等的时候才问清楚：挑的那份文件不在了，换成还在的那份
    this.modes(body, false);
    this.stopView(S);
    Object.assign(S, { ids, d, i: undefined, part: 0, at: undefined, work: null, lines: null, chat: null, tip: "", demoAs: null }); // i 也忘掉：新的稿子可能短得多
    S.gear.hidden = false;
    const parts = [];
    if (T?.ac) parts.push(this.workCard(body, E, !!d));
    else if (err || this.woe(S)) parts.push(E("p", { class: "rl-err", role: "alert", text: err || this.woe(S) }), ...(err ? [] : this.agree(body, E)));
    if (d) parts.push(this.deck(body, E));
    else if (err) parts.push(RCView.btn(doc, { kind: "ghost", text: "再试一次", onclick: () => this.paint(body, true) }));
    else if (!tabs && !T?.ac) parts.push(E("p", { class: "rl-note", text: "这篇没有 PDF，或者文件不在这台电脑上。" }));
    else if (!T?.ac) parts.push(this.blank(body, E, paper));
    const swap = () => {
      S.root.dataset.v = d ? (S.started ? "deck" : "ready") : T?.ac ? "write" : err || this.woe(S) ? "err" : tabs ? "none" : "nopdf";
      S.main.replaceChildren(...parts);
    };
    if (first) swap();
    else {
      RCMotion.resize(S.face, swap); // 高矮慢慢过去，下面的提问卡跟着走，不跳
      RCMotion.wipe(S.main);
    }
    if (d) for (const x of [S.text, S.list]) S.size.observe(x);
    if (S.open) { if (!fresh && S.noteBox && S.drawn === this.drawnFor(S)) this.noteForm(body); else this.refill(body); }
    this.mark(body);
    this.dress(body);
    // 旧稿没记每句的出处，或者有几句改过。原文开着就先在本机对好，按播放时马上能亮
    if (d && (this.thin(d) || this.edited(d)) && this.how() !== "none" && this.desk(d.att)) doc.defaultView.setTimeout(() => { if (body._rl === S && S.d === d) this.fill(item, S.kind, d); }, 300);
  },

  // 译文各跟各的 PDF：正在译的、没译好的是这一篇的另一份
  elsewhere(S) { const T = this.task(S.item, S.kind); return S.kind === "trans" && !!T?.att && !!S.file && T.att !== S.file; },
  // 上一次没写成的原因，只在说的那份 PDF 旁边摆着。问“要不要换一份 PDF 写”的，旧稿已经删了就不用再问
  woe(S) { const T = this.task(S.item, S.kind), old = T?.ask && Zotero.Items.get(T.ask.old); return (T?.ask ? T.ask.to !== S.file || !old || old.deleted : this.elsewhere(S)) ? "" : T?.err || ""; },
  openAsk(S) { return (this.woe(S) && this.task(S.item, S.kind).ask) || null; },
  // 问完了由人来定：点了这个按钮，才照眼前这一份写
  agree(body, E) {
    const S = body._rl, { item, kind } = S, ask = this.openAsk(S), trans = kind === "trans";
    const B = (text, title, go) => RCView.btn(body.ownerDocument, { cls: "rl-small", text, title, onclick: () => { if (this.openAsk(S) !== ask) return; S.tell = S.open; this.settle(S); return go(); } });
    return ask ? [E("div", { class: "rl-acts" }, B(trans ? "翻译这一份" : "照这一份重写", trans ? "照眼前这份 PDF 译一份新的" : "照眼前这份 PDF 整篇重写，旧稿进回收站", () => (trans ? this.makeTrans(item, body, undefined, ask) : this.make(item, body, undefined, ask))), B("不用了", trans ? "旧译文留着，不翻译这一份" : "旧稿留着，不重写", () => { this.task(item, kind).err = ""; this.emit(item.id); }))] : [];
  },

  /* ---- 还没有稿子、正在写 ---- */
  startBox(body, E, paper) {
    const S = body._rl, { item, kind, d } = S, doc = body.ownerDocument, trans = kind === "trans", talk = kind === "talk";
    const text = d ? { full: "开始听讲解", talk: "开始听双人", trans: "朗读译文", orig: "朗读原文" }[kind] : trans ? "翻译并朗读" : talk ? "生成双人导读" : "生成讲解稿";
    const go = () => {
      if (body._rl !== S || S.kind !== kind || S.away) return;
      if (d) return S.jump(0);
      if (!RCAI.ready()) return RCPane.open("key");
      if (trans) return this.translatePlay(body).catch((e) => Zotero.logError(e));
      return talk ? this.makeTalk(item) : this.make(item, body);
    };
    let hint = "";
    if (kind === "orig") hint = "直接念，不用文字模型。";
    else if (trans && d) {
      const k = this.engine(), fee = ["free", "bridge"].includes(k) ? "当前声音免费。" : k === "own" ? "朗读是否收费看你接的服务。" : "新合成的声音可能收费，录好的免费。";
      hint = (d.noteID ? "用笔记里存好的译文" : "用 Prism 译好的中文") + "，不用再付翻译费。" + fee;
    }
    else if (!d && !RCAI.ready()) hint = "先接好文字模型。没接也能听原文。";
    else if (trans) {
      const all = paper.list.map((u) => u.text).join(" "), en = this.english(all.slice(0, 4000)), n = en ? all.split(/\s+/).length : all.length;
      hint = `约 ${n.toLocaleString("zh-CN")} 个${en ? "英文词" : "字"}，用你接好的文字模型翻译，可能收费。`;
    } else if (!d && talk && !this.notes(item, "full").length) hint = "先在“讲解”里生成讲解稿。";
    return E("div", { class: "rl-start" }, RCView.btn(doc, { kind: "primary", text, onclick: go }), hint ? E("small", { class: "rl-note", text: hint }) : null);
  },
  // 只有点了“翻译并朗读”的这一栏能接着念。换过听法、去听了别的，译文照存。
  async translatePlay(body) {
    const S = body._rl, win = body.ownerDocument.defaultView, tab = win.Zotero_Tabs?.selectedID, hand = this.touched, sample = this._try, mine = (S.auto = {});
    const t = await this.makeTrans(S.item, body);
    if (!t?.saved || t.saved.deleted || this.gone || S.auto !== mine || S.away || body._rl !== S || !body.isConnected || !this.onShow(body) || win.Zotero_Tabs?.selectedID !== tab) return;
    if (S.kind !== "trans" || hand !== this.touched || ["playing", "loading"].includes(this.player?.state) || sample !== this._try || this._tryOwner || this._sample || [...this.talks.values()].some((x) => x.ac)) return;
    const d = this.read(t.saved);
    if (d.paras.length && d.att === this.readPDF(S.item, body)?.id) return this.play(S.item, "trans", 0, d);
  },
  blank(body, E, paper) {
    const S = body._rl, doc = body.ownerDocument, trans = S.kind === "trans";
    return E("div", { class: "rl-blank" }, (S.waveBox = E("div", { class: "rl-wave" })), this.startBox(body, E, paper),
      E("p", {}, ...(trans ? "把原文一句一句翻成中文，再念给你听。" : S.kind === "talk" ? "把讲解稿改成一问一答，六到十分钟，初读前先听。" : "把这篇论文改写成能听懂的中文，再一句一句念给你听。").split(/(?<=，)/).map((text) => E("span", { class: "rl-cl", text }))), // 先在逗号后面折行
      E("div", { class: "rl-acts" }, trans ? null : this.demoBtn(S, doc),
        RCAI.ready() ? null : RCView.btn(doc, { kind: "ghost", text: "接文字模型", onclick: () => RCPane.open("key") }),
        S.open ? null : RCView.btn(doc, { kind: "ghost", text: "先选声音", onclick: () => this.openSet(body, true, "voice") })));
  },
  // 正在写：画的东西跟着写好的份数长。重写旧稿的时候旧稿还在下面听着，这里只留一行
  workCard(body, E, small) {
    const S = body._rl;
    S.work = { say: E("span", { class: "rl-work-t" }), bar: E("b", {}), skip: E("p", { class: "rl-note" }) };
    return E("div", { class: "rl-work", role: "status" }, small ? null : (S.waveBox = E("div", { class: "rl-wave" })), E("div", { class: "rl-work-h" }, S.work.say, RCView.btn(body.ownerDocument, { kind: "ghost", text: "停止", onclick: () => this.stop(S.item.id, S.kind) })), E("i", { class: "rl-bar" }, S.work.bar), S.kind === "full" ? S.work.skip : null);
  },

  /* ---- 播放台 ---- */
  railJump(rail, heads, jump) {
    rail.classList.toggle("many", heads.length > 24);
    rail.style.setProperty("--sections", heads.length);
    rail.addEventListener("click", (e) => {
      const all = [...rail.children], x = e.clientX;
      let k = all.indexOf(e.target.closest("i"));
      // 点在缝里：按相邻两节之间的中点分。
      if (k < 0) k = all.findIndex((el, i) => !all[i + 1] || x * 2 <= el.getBoundingClientRect().right + all[i + 1].getBoundingClientRect().left);
      const r = all[k].getBoundingClientRect(), h = heads[k];
      jump(h.at + Math.min(h.n - 1, Math.max(0, Math.floor(((x - r.left) / r.width) * h.n))));
    });
  },
  deck(body, E) {
    const S = body._rl, { item, d, kind } = S, doc = body.ownerDocument, C = this.chart(d, kind), n = C.n, B = (icon, text, onclick, cls = "", title) => RCView.btn(doc, { kind: "ghost", cls: "rc-iconbtn " + cls, icon, text, title, onclick });
    S.heads = C.heads;
    S.sents = d.paras.flatMap((p) => p.s);
    S.paraOf = d.paras.flatMap((p) => p.s.map(() => p));
    const now = () => this.onAir(S);
    const ready = d.noteID ? null : d;
    const jump = (i) => { this.rejoin(); i = Math.max(0, Math.min(n - 1, i)); return now() && now().state !== "err" ? this.jump(i) : this.play(item, kind, i, ready, d.att); }, step = (k) => () => jump((now()?.i ?? this.pos(item, kind, d)) + k);
    S.jump = jump;
    // 正在念的这句。点哪个字，从哪个字接着念
    S.line = this.press(E("div", { class: "rl-line", onclick: (e) => { if (this.hears(S)) this.hitWord(e, item.id); } })); // 台上的字选不了，不用管别处正选着什么
    S.lineSize = new doc.defaultView.ResizeObserver(() => { const w = S.line?.clientWidth && S.line.clientWidth + "|" + doc.defaultView.getComputedStyle(S.line).fontSize; if (w && w !== S.lineW) { S.lineW = w; this.reroll(S); } });
    S.lineSize.observe(S.line);
    S.waveBox = E("div", { class: "rl-wave" });
    const see = { type: "button", title: "看原文的这一页", onclick: () => { const p = S.paraOf[S.i]; if (p) this.go(d, p, false, S.i - S.paraOf.indexOf(p)); } };
    S.where = E("button", { ...see, class: "rl-where" }, (S.whereT = E("span", { class: "rl-where-t" })), (S.whereP = E("span", { class: "rl-where-p" })));
    S.left = E("span", { class: "rl-left" }, (S.leftW = E("span", { class: "rl-left-w" })), (S.leftT = E("span", { class: "rl-left-t" })), (S.leftN = E("span", { class: "rl-left-n" })), (S.digits = E("span", { class: "rl-digits", role: "img" })));
    S.rail = E("div", { class: "rl-rail", role: "slider", tabindex: "0", "aria-label": "念到哪一句", "aria-valuemin": "1", "aria-valuemax": String(n) }, ...S.heads.map((h) => E("i", { style: "flex-grow:" + h.n, title: S.heads.length > 1 ? h.head : null }, E("b"))));
    this.railJump(S.rail, S.heads, jump);
    S.rail.addEventListener("keydown", (e) => {
      const k = S.heads.findLastIndex((h) => h.at <= S.i), to = { ArrowLeft: S.i - 1, ArrowRight: S.i + 1, PageUp: S.heads[S.i > S.heads[k].at ? k : Math.max(0, k - 1)].at, PageDown: S.heads[k + 1]?.at ?? n - 1, Home: 0, End: n - 1 }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      jump(to);
    });
    // 语速两处都能换：指上去那一排里，和“⋯”里
    const rate = () => { const x = E("select", { class: "rl-rate", "aria-label": "语速", title: "语速", onchange: () => { this.setRate(Number(x.value)); S.paintRate(); this.mark(body); } }, ...this.RATES.map((r) => E("option", { value: String(r), text: r + "×" }))); return x; };
    S.rate = rate();
    S.rate2 = rate();
    S.paintRate = () => { for (const x of [S.rate, S.rate2]) x.value = String(Number(this.pref("rate")) || 1); };
    S.paintRate();
    // 外面那一圈：整篇念了几成；等声音的时候转起来
    const svg = doc.createElementNS("http://www.w3.org/2000/svg", "svg"), arc = (cls) => { const c = doc.createElementNS("http://www.w3.org/2000/svg", "circle"); for (const [k, v] of Object.entries({ class: cls, cx: 26, cy: 26, r: 24.5, pathLength: 100 })) c.setAttribute(k, v); svg.append(c); return c; };
    svg.setAttribute("viewBox", "0 0 52 52");
    svg.setAttribute("class", "rl-ring");
    svg.setAttribute("aria-hidden", "true");
    arc("rl-ring-0");
    S.ring = arc("rl-ring-1");
    S.play = E("button", { type: "button", class: "rl-play", onclick: () => { if (!this.runs(now())) { this.rejoin(); if (this.player?.state !== "playing") this.home(); } this.toggle(item, kind, ready, d); } }, svg, RCView.icon(doc, "play", "rl-i-play"), RCView.icon(doc, "pause", "rl-i-pause"));
    S.mode = E("button", { type: "button", class: "rl-mode", "aria-haspopup": "true", "aria-expanded": "false", title: "换一种听法", onclick: () => this.modes(body) }, E("span", { text: S.tabs.querySelector(`[data-k="${kind}"]`).textContent }), RCView.icon(doc, "chevron"));
    S.typeB = B("chat", "打字问", () => this.typeOpen(S, !S.root.hasAttribute("data-type")), "rl-kb");
    S.more = B("more", "更多", () => this.drawer(body), "rl-more", "语速、看稿子、锁定和放大、背景声");
    S.more.setAttribute("aria-expanded", "false");
    S.mic = E("button", { type: "button", class: "rl-ic rl-mic", title: "说话问", "aria-label": "说话问", onclick: () => this.askVoice(body) }, RCView.icon(doc, "mic", "rl-i-mic"), RCView.icon(doc, "stop", "rl-i-stop"));
    const info = E("div", { class: "rl-info" }, E("div", { class: "rl-meta" }, S.where, S.left), E("div", { class: "rl-tools" }, B("lineBack", "上一句", step(-1), "rl-prev"), B("lineOn", "下一句", step(1), "rl-next"), S.rate, S.typeB));
    // 收在“⋯”里的
    S.scriptB = E("button", { type: "button", class: "rl-chip", role: "switch", text: "看稿子", title: "整篇稿子摆在下面，念到哪亮到哪，点哪句听哪句", onclick: () => { const on = !ReadingCard.pref("listen.script", false); ReadingCard.setPref("listen.script", on); for (const b of this.bodies) if (b._rl?.lines) RCMotion.resize(b._rl.face, () => this.repose(b), 320); } });
    const row = E("div", { class: "rl-tray-r" }, S.scriptB, RCView.btn(doc, { kind: "ghost", cls: "rl-t", icon: "chat", text: "打字问", onclick: () => this.typeOpen(S, true) }), E("label", { class: "rl-rate2" }, E("span", { text: "语速" }), S.rate2));
    const top = E("div", { class: "rl-tray-h" }, E("p", { class: "rl-tray-m" }, (S.trayM = E("button", { ...see, class: "rl-tray-w" })), (S.trayL = E("span", { class: "rl-tray-l" }))), E("div", { class: "rl-tray-step" }, B("lineBack", "上一句", step(-1)), B("lineOn", "下一句", step(1))), RCView.btn(doc, { kind: "ghost", cls: "rl-t rl-t-set", icon: "tune", text: "声音和样子", onclick: () => this.openSet(body, true) }));
    S.tray = E("div", { class: "rl-fold rl-tray" }, (S.trayIn = E("div", { class: "rl-tray-in" }, top, E("div", { class: "rl-tray-g" }, row, this.viewRow(body, E)), this.backRow(body, E))));
    S.note = E("p", { class: "rl-note", role: "status" });
    S.openB = RCView.btn(doc, { kind: "ghost", cls: "rl-openb", icon: "out", text: "打开原文，念到哪亮到哪", hidden: true, onclick: () => { const p = S.paraOf[S.i]; return this.go(d, p, !!now(), S.i - S.paraOf.indexOf(p)).catch((e) => Zotero.logError(e)); } });
    const notes = (S.notes = E("div", { class: "rl-notes" }, S.openB, this.tapeRow(body, E), S.note, (S.packB = E("div", { class: "rl-packin", hidden: true })), (S.talkNote = E("p", { class: "rl-note", role: "status" })), (S.wireB = RCView.btn(doc, { kind: "ghost", cls: "rl-openb rl-wire", icon: "chat", text: "接文字模型", hidden: true, onclick: () => RCPane.open("key") })))); // 没听到、出错：说在按钮下面
    const on1 = [S.line, S.waveBox, S.play, S.mode, info, S.more, S.mic, S.rail], rest = [S.tray, notes, this.chatBox(body, E), this.askBar(body, E), this.script(body, E)], deck = E("div", { class: "rl-deck" });
    let start = null;
    S.started = undefined;
    S.controls = (on, refresh) => {
      if (S.kind !== kind || (S.started === on && !(refresh && !on && kind === "trans"))) return;
      const first = S.started === undefined, swap = () => {
        S.started = on;
        if (!on) start = this.startBox(body, E);
        deck.replaceChildren(...(on ? on1 : [S.waveBox, start, S.more, S.mic]), ...rest);
        deck.toggleAttribute("data-on", on);
        if (first) return;
        S.root.dataset.v = on ? "deck" : "ready";
        S.lineID = undefined;
      };
      if (first) return swap();
      RCMotion.resize(S.face, swap);
      RCMotion.wipe(S.main);
      this.setLine(S);
      this.dress(body);
    };
    S.asked = !!this.talk(item).ac;
    S.controls(!!now() || this.pos(item, kind, d) > 0 || S.asked);
    return deck;
  },
  /* 现在这一行该写什么：正在念的那句；在听你说、在想的时候说一声；念回答的时候是回答的那句 */
  lineOf(S) {
    const T = this.talk(S.item), q = T.list.at(-1), i = S.i;
    if (!T.ac) return { id: S.kind + i, W: this.wording(S.d, S.sents[i]), who: S.paraOf[i].who, en: this.english(S.sents[i]) };
    if (T.stage === "say" && q?.s[T.saying]) return { id: `a${q.at}.${T.saying}`, W: q.s[T.saying], talk: true };
    return { id: T.stage + (q?.at || ""), hint: this.STAGES[T.stage] || "在想…", ask: ["read", "look", "think", "say"].includes(T.stage) ? q?.q : "", talk: true };
  },
  setLine(S) {
    if (!S.started) return;
    const x = this.lineOf(S);
    if (S.lineID === x.id) return;
    const doc = S.root.ownerDocument, E = (...a) => RCView.el(doc, ...a), first = S.lineID === undefined, was = S.lineIn;
    S.lineID = x.id;
    const V = (S.verse = x.W ? this.lyric(doc, x.W) : null);
    if (V) V.talk = !!x.talk;
    S.lineIn = E("div", { class: "rl-line-in" + (x.hint ? " hint" : ""), role: x.hint ? "status" : null }, E("p", { lang: x.en ? "en" : null }, x.who ? E("b", { class: "rl-who" + (x.who === "乙" ? " two" : ""), text: x.who }) : null, x.ask ? E("small", { class: "rl-line-q", text: x.ask }) : null, V ? V.el : E("span", { text: x.hint })));
    S.line.append(S.lineIn);
    // 旧的一句往上淡出，新的一句跟着上来
    const rich = !first && S.root.getAttribute("data-rc-motion") === "rich" && S.line.clientHeight;
    for (const o of [...S.line.children]) if (o !== S.lineIn && !(rich && o === was)) o.remove();
    if (rich && was) {
      was.setAttribute("aria-hidden", "true");
      const y = was._top ? -was._top * (S.rowH || 0) : 0, a = was.animate([{ opacity: 1, transform: `translateY(${y}px)` }, { opacity: 0, transform: `translateY(${y - 10}px)` }], { duration: 130, easing: "ease-in", fill: "forwards" });
      a.onfinish = a.oncancel = () => was.remove();
      S.lineIn.animate([{ opacity: 0, transform: "translateY(12px)" }, { opacity: 1, transform: "none" }], { duration: 360, delay: 110, easing: "cubic-bezier(.16, 1, .3, 1)", fill: "backwards" });
    }
    S.stage?.move(was, S.lineIn);
  },
  mins: (sec) => (sec < 60 ? "不到 1 分钟" : `${Math.round(sec / 60)} 分钟`),

  /* ---- 稿子。白卡跟着念到的那一句滑过去；自己往下翻时不抢，点一下再跟上 ---- */
  script(body, E) {
    const S = body._rl, { item, d } = S, win = body.ownerDocument.defaultView;
    S.lines = [];
    S.sung = S.lit = null;
    S.kept = new Set();
    S.glide = E("i", { class: "rl-glide", "aria-hidden": "true" });
    S.text = E("div", { class: "rl-text" }, S.glide);
    for (const p of d.paras) {
      if (p.head) S.text.append(E("h4", { text: p.head }));
      const box = E("div", { class: "rl-p" + (p.who ? " who" : "") }, E("div", { class: "rl-side-l" }, p.who ? E("b", { class: "rl-who" + (p.who === "乙" ? " two" : ""), text: p.who }) : null, E("button", { type: "button", class: "rl-page", text: "p." + p.page, title: "看原文第 " + p.page + " 页", onclick: () => this.go(d, p) }))), col = E("div", { class: "rl-col" });
      const from = S.lines.length;
      for (const s of p.s) {
        const i = S.lines.length, x = E("p", { class: "rl-s", role: "button", tabindex: "-1", lang: this.english(s) ? "en" : null });
        x._put = () => { const W = this.wording(d, s); x.replaceChildren(...this.tail(body.ownerDocument, W.main)); if (W.note) x.append(E("span", { class: "rl-gap", text: "\u2002" }), E("small", { class: "rl-c-note" + (W.note.length < 26 ? " whole" : ""), text: W.note })); };
        x._put();
        const hit = async (e) => {
          const pick = win.getSelection();
          if (e && !pick.isCollapsed) { // 拖着选字、双击选词、按着 Shift 或 Ctrl 接着选时不跳。手抖挪了一两个像素不算拖
            if (e.detail !== 1 || e.shiftKey || e.ctrlKey || !this.steady(e)) return;
            pick.removeAllRanges();
          }
          if (e?.target && this.onAir(S)?.i === i && !this.talk(item).ac) { // 正在念的这句：从点的那个字接着念
            const late = S.i === i && !S.sung; // 刚才选着字，没换成一个字一个字的：先换上，照声音的停顿对准，才认得出点的是哪个
            if (late) this.setSung(S);
            if (late && this.player?.peaks) S.sung?.time(this.player.peaks);
            if (this.hitWord(e, item.id)) return;
          }
          const near = !e && this.desk(d.att), there = this.go(d, p, true, i - from).catch((e) => Zotero.logError(e));
          const mark = (S.keyed = near ? {} : null), typing = () => this.beam?.bar?.contains(this.beam.bar.ownerDocument.activeElement); // 光标在论文上的字幕条里
          // 用键盘挑的：Zotero 把光标带进论文了，放回来，上下键接着能用。这一会儿里自己点到别处去打字了、又挑了另一句，就不动
          if (near) there.then(() => win.setTimeout(() => { if (S.keyed === mark && x.ownerDocument.activeElement === near._iframe && !typing() && this.onShow(body)) x.focus({ preventScroll: true }); }, 0));
          S.jump(i);
          const P = this.player, ready = () => this.player?.i === i && this.beam?.key === this.code(this.player.list[i].src || []);
          for (let k = 0; k < 40 && (P !== this.player || P?.i === i) && !ready(); k++) await Zotero.Promise.delay(16);
          if (ready()) this.fly(x);
        };
        x.addEventListener("click", hit);
        x.addEventListener("keydown", (e) => {
          const to = { ArrowDown: S.lines[i + 1], ArrowUp: S.lines[i - 1] }[e.key];
          if (to) { e.preventDefault(); to.focus(); } else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); hit(); }
        });
        S.lines.push(x);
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
    this.press(S.list);
    S.list.addEventListener("scroll", () => {
      if ((S.free || !(Math.abs(S.list.scrollTop - S.put) <= 2)) && (S.list.matches(":active") || Date.now() - (S.hand || 0) < 1200)) S.free = !this.inSight(S); // 停的地方不是我们自己滚到的：是人翻的，按着拖选字拖过去的也算。已经翻走了，就都是人翻的：正好翻回原处，接着跟
      this.markNear(S);
    }, { passive: true });
    S.size = new win.ResizeObserver((all) => { // 稿子折行变了：重新摆。只是这一栏变高变矮了（回答展开了、换了样子、侧栏拖矮了）：念着的那句露不全才重新摆
      const was = S.high, high = (S.high = S.list.clientHeight), pick = was && high ? win.getSelection?.() : null, picked = !!pick && !pick.isCollapsed && S.list.contains(pick.anchorNode); // 正选着稿子里的字，准备复制：也不动。整栏收起来再打开的不算
      if (all?.length && all.every((e) => e.target === S.list) && (picked || this.entire(S))) {
        if (picked || S.free) { S.free = !this.inSight(S); this.markNear(S); } // 念着的那句被挤没了，“回到”出来；又看得见了，收掉
        return;
      }
      this.place(S, false);
      S.stage?.fresh();
    });
    return E("div", { class: "rl-script" }, S.list, S.near);
  },
  // 稿子里正在念的那句换成一个字一个字的，念过了换回来
  setSung(S) {
    const on = this.wide(S), x = S.lines[S.i], pick = S.root.ownerDocument.defaultView.getSelection?.(), chosen = (l) => !!pick && !pick.isCollapsed && pick.containsNode(l, true); // 正选着这一句的字，准备复制：换掉就选不中了
    if (S.sung && (S.sung.line !== x || !on)) { S.sung.run(2); S.kept.add(S.sung.line); S.sung = null; }
    for (const l of S.kept) if (!chosen(l)) { l._put(); S.kept.delete(l); } // 等不选了再换回来
    if (on && !S.sung && !chosen(x)) {
      S.sung = this.lyric(S.root.ownerDocument, this.wording(S.d, S.sents[S.i]), null, false);
      S.sung.line = x;
      x.replaceChildren(S.sung.el);
      S.stage?.fresh();
    }
  },
  // 手正按着稿子（点一句、拖着选字）：这时滚动、换掉那一句里的字、把哪一句变高，按下和松开就落不到同一句上。里面先都不动，松手再补一次 mark
  held(S) {
    if (!S.list.matches(":active")) return false;
    if (!S.late) {
      const { list } = S;
      S.late = true;
      this.afterPress(list, () => { S.late = false; if (S.body._rl === S && S.list === list && S.at !== S.i) this.mark(S.body); }); // 点中了一句、已经带过去了的，不用补
    }
    return true;
  },
  inSight(S) {
    const x = S.lines?.[S.i], l = S.list;
    return !!x && x.offsetTop + x.offsetHeight > l.scrollTop + 12 && x.offsetTop < l.scrollTop + l.clientHeight - 12;
  },
  // 念着的那句整句都看得清：不在两头淡掉的那一截里
  entire(S) {
    const x = S.lines?.[S.i], l = S.list, H = l.clientHeight;
    if (!x) return true;
    const up = x.offsetTop - l.scrollTop, spare = H - x.offsetHeight;
    return up > Math.min(H * 0.14, 34, spare / 2) - 2 && spare - up > Math.min(H * 0.18, 44, spare / 2) - 2;
  },
  runs: (P) => P?.state === "playing" || P?.state === "loading", // 念着，或者两句之间歇口气：这时候按那颗键是暂停
  // 自己按了播放、换了句（侧栏、字幕条、键盘都算）：翻走了的论文和稿子都回来，接着跟。按暂停的不动；回答完了自己接着念的也不动
  joined: 0,
  rejoin() {
    this.joined++;
    if (this.beam) Object.assign(this.beam, { free: false, hold: 0, once: true });
    for (const b of this.bodies) { const S = b._rl; if (S?.free && this.onAir(S)) Object.assign(S, { free: false, at: -1 }); }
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
    const y = (S.goal = x.offsetTop), h = x.offsetHeight, follow = !S.free && (S.on || S.i > 0) && !l.matches(":active"), H = l.clientHeight, spare = H - h, rise = Math.max(0, Math.min(H * 0.3, spare - Math.min(H * 0.18, 44, spare / 2))), to = Math.max(0, Math.min(l.scrollHeight - l.clientHeight, y - rise)); // 停在上面三成的地方；句子长、栏又矮，就往上提，让整句露出来
    const set = (a, b) => { S.gy = a; S.gh = b; S.glide.style.transform = `translateY(${a}px)`; S.glide.style.height = b + "px"; };
    const put = (v) => { l.scrollTop = v; S.put = l.scrollTop; }; // 记下自己滚到了哪：停在这儿的不算人翻的
    if (!move || S.gy === undefined || S.root.getAttribute("data-rc-motion") !== "rich") { set(y, h); if (follow) put(to); return; }
    let y0 = S.gy, s0 = l.scrollTop;
    const h0 = S.gh, far = to - s0, hand = S.hand, t0 = win.performance.now();
    if (follow && Math.abs(far) > l.clientHeight) { const k = far - Math.sign(far) * l.clientHeight * 0.5; s0 += k; y0 += k; } // 跳得远：直接到附近，只走最后半屏
    const tick = (now) => {
      if (follow && this.held(S)) return void (S.at = -1); // 滚到一半按下去了：停在手底下，松开再走完
      const t = Math.min(1, Math.max(0, now - t0) / 420), e = 1 - (1 - t) ** 4;
      set(y0 + (y - y0) * e, h0 + (h - h0) * e);
      if (follow && S.hand === hand && !S.free) put(s0 + (to - s0) * e); // 手一碰滚轮就不再带着滚
      if (t < 1) S.raf = win.requestAnimationFrame(tick);
    };
    tick(t0);
  },
  mark(body, smooth) {
    if (!body._rl || body._rl.away || this.gone) return;
    const S = body._rl, T = this.task(S.item, S.kind), P = this.onAir(S);
    this.markOther(body);
    if (S.work && T?.ac) {
      S.work.say.textContent = (this.elsewhere(S) ? "另一份 PDF " : "") + T.stage + (T.stage === "写稿" || T.stage === "翻译" ? ` ${T.done} / ${T.total}` : "…");
      S.work.bar.style.transform = `scaleX(${T.total ? T.done / T.total : 0})`;
      RCView.txt(S.work.skip, T.skip ? `参考文献（${T.skip}）不念。` : T.skip === "" ? "没认出参考文献从哪里开始，写稿时由模型跳过。" : "参考文献不念。");
    }
    if (S.open) S.inkN?.(); // 稿子没了也要数：数出来是 0，那一行就收起来
    if (!S.lines?.length) return;
    this.markTalk(body);
    const n = S.lines.length, i = Math.min(P ? P.i : this.pos(S.item, S.kind, S.d), n - 1), state = P?.state === "loading" && P.breath ? "playing" : P?.state || "idle", start = !!P && !S.on, was = S.i, held = this.held(S);
    S.i = i;
    S.on = !!P;
    if (start) S.free = false; // 刚开始念这一份：稿子翻走了的，回来跟着
    if (was !== i) S.part = 0;
    if (!held && S.lit !== S.lines[i]) {
      for (const [x, on] of [[S.lit, false], [S.lines[i], true]]) if (x) { x.classList.toggle("on", on); RCView.attr(x, "aria-current", on ? "true" : null); x.setAttribute("tabindex", on ? "0" : "-1"); }
      S.lit = S.lines[i];
    }
    // 播放键
    S.controls(!!P || i > 0 || S.asked);
    S.root.toggleAttribute("data-script", this.wide(S) && !S.full);
    RCView.attr(S.scriptB, "aria-checked", String(this.wide(S)));
    if (!held) this.setSung(S);
    this.setLine(S);
    const word = state === "playing" ? "暂停" : state === "loading" ? "准备中" : state === "paused" || (!P && i) ? "接着听" : "播放";
    if (S.play.dataset.s !== state || S.play.getAttribute("aria-label") !== word) { S.play.dataset.s = state; S.play.setAttribute("aria-label", word); }
    S.stage?.wake();
    S.root.classList.toggle("playing", state === "playing");
    // 在念哪一节、还剩多久
    const C = this.chart(S.d, S.kind), k = S.heads.findLastIndex((h) => h.at <= i), h = S.heads[k], page = this.pageOn(S, i), done = state === "done";
    RCView.txt(S.whereT, h.head);
    RCView.txt(S.whereP, `· 第 ${page} 页`); // 小节名太长时只截小节名
    S.left.toggleAttribute("data-done", done);
    RCView.txt(S.leftT, done ? "念完了" : this.mins((C.all - C.sum[i]) / this.pace / (Number(this.pref("rate")) || 1)));
    RCView.txt(S.trayM, `${h.head} · 第 ${page} 页`);
    RCView.txt(S.leftW, /^\d/.test(S.leftT.textContent) ? "还剩 " : "还剩"); // “还剩 2 分钟”“还剩不到 1 分钟”
    RCView.txt(S.trayL, done ? "" : ` · ${S.leftW.textContent}${S.leftT.textContent}`);
    this.countdown(S, state);
    S.ring.style.strokeDasharray = state === "loading" ? "" : `${((done ? 1 : C.sum[i] / C.all) * 100).toFixed(2)} 100`;
    [...S.rail.children].forEach((x, j) => { x.classList.toggle("now", j === k); x.firstChild.style.transform = `scaleX(${j < k ? 1 : j > k ? 0 : (i - h.at + 1) / h.n})`; });
    S.rail.setAttribute("aria-valuenow", String(i + 1));
    S.rail.setAttribute("aria-valuetext", `第 ${i + 1} 句，共 ${n} 句，${h.head}`);
    this.markTape(S);
    S.openB.hidden = !S.d.att || this.how() === "none" || !!this.desk(S.d.att);
    this.viewed();
    RCView.txt(S.note, P?.note || S.tip || (S.d.noteID && S.file && S.d.att && S.d.att !== S.file ? (this.openAsk(S) ? "" /* 上面正问着，不再说一遍 */ : S.kind === "trans" ? "这份译文照着这一篇的另一份 PDF 译的。" : "这份稿子照着这一篇的另一份 PDF 写的。") : S.kind !== "trans" ? this.fillNote(S) : !S.d.noteID && S.started ? "用的是 Prism 译好的。" : this.fillNote(S)));
    this.offerPack?.(S, P);
    // 带到眼前。这一栏还收着（高度是 0）就先不记，展开时再滚
    if (!S.list.clientHeight) return;
    if (held) { if (start) S.at = -1; return; }
    if (S.at === i && !start) return void this.markNear(S);
    const move = S.at !== undefined || smooth;
    this.place(S, move);
    S.at = i;
    this.markNear(S);
  },
  // 声音还在念另一篇，或者这一篇的另一种听法：说一声，能就地暂停
  markOther(body) {
    const S = body._rl, P = this.player, mine = P?.itemID === S.item.id, on = !!P && !this.onAir(S) && P.state !== "done";
    if (on) {
      const going = P.state === "playing" || P.state === "loading", file = Zotero.Items.get(P.d.att)?.getDisplayTitle?.() || ""; // Zotero 给附件起的名字常常就叫“PDF”，说了等于没说
      RCView.txt(S.otherT, (going ? "正在念：" : "停在：") + (!mine ? P.item.getDisplayTitle() : P.kind !== S.kind ? S.tabs.querySelector(`[data-k="${P.kind}"]`).textContent : /^(?:full text|全文)?\s*(?:pdf)?$/i.test(file.trim()) ? "这一篇的另一份 PDF" : file));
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
      } catch (e) { S.tip = this.plain(e); }
      for (const b of this.bodies) if (b._rl?.lines) { b._rl.paintBack(); this.mark(b); }
    };
    const chips = Object.entries(this.SOUNDS).map(([k, t]) => E("button", { type: "button", class: "rl-chip", role: "radio", "data-k": k, text: t, onclick: () => pick(k) }));
    S.paintBack = () => {
      const B = this.backing;
      for (const c of chips) { const on = c.dataset.k === (B?.kind || ""); c.setAttribute("aria-checked", String(on)); if (c.dataset.k === "file") c.textContent = on ? B.name : this.SOUNDS.file; }
      vol.hidden = !B;
      vol.value = String(this.backVol());
      S.more.classList.toggle("live", !!B); // 开着的时候，“⋯”上有一个小点
    };
    S.backRow = E("div", { class: "rl-back" }, E("span", { class: "rl-back-t", text: "背景声" }), E("div", { class: "rl-chips", role: "radiogroup", "aria-label": "背景声" }, ...chips), vol);
    S.paintBack();
    return S.backRow;
  },

  /* ---- 边听边问 ---- */
  draftText(...texts) {
    const all = [...new Set(texts.map((t) => t?.trim()).filter(Boolean))];
    return all.filter((t) => !all.some((x) => x !== t && x.includes(t))).join(" ");
  },
  // 没发出去的字，关 Zotero、换版本之前交出去。同一篇摆着两处、各打了一半的，接在一起，不丢
  stow() {
    const by = new Map(), add = (id, t) => { if (t.trim()) by.set(id, [...(by.get(id) || []), t]); };
    for (const b of this.bodies) if (b._rl?.box) add(b._rl.item.id, b._rl.box.value);
    for (const [id, t] of this.drafts) add(id, t);
    return [...by].map(([id, all]) => [id, this.draftText(...all)]);
  },
  askBar(body, E) {
    const S = body._rl, doc = body.ownerDocument;
    const box = (S.box = E("input", { class: "rl-q", type: "text", placeholder: "没听懂就问，回答会念出来", "aria-label": "边听边问" }));
    S.boxSize = new doc.defaultView.ResizeObserver(() => this.askHint(S));
    S.boxSize.observe(box);
    const send = () => { const q = box.value; if (this.talk(S.item).ac) return this.talk(S.item).ac.abort(); if (!q.trim() || this.unwired(S.item, q)) return; box.value = ""; keep(); S.log = S.typed = true; if (!S.full) this.typeOpen(S, false); this.askText(body, q); }; // 打字问的多半也想读一读：回答摊开
    box.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.isComposing) return;
      if (e.key === "Enter") { e.preventDefault(); send(); }
      if (e.key === "Escape" && !S.full) { e.preventDefault(); this.typeOpen(S, false); S.mic.focus({ preventScroll: true }); }
    });
    const keep = () => { if (box.value.trim()) this.drafts.set(S.item.id, box.value); else this.drafts.delete(S.item.id); this.markAsk(S); };
    box.addEventListener("input", keep);
    S.go = E("button", { type: "button", class: "rl-ic rl-go", onclick: send }, RCView.icon(doc, "up", "rl-i-up"), RCView.icon(doc, "stop", "rl-i-stop"));
    this.typedBack(S);
    return (S.askbar = E("div", { class: "rl-askbar" }, box, S.go));
  },
  typedBack(S) {
    S.box.value ||= this.drafts.get(S.item.id) || "";
    if (S.box.value.trim() && !S.full) S.root.setAttribute("data-type", ""); // 有没发的字：格子露着，不然看着像丢了
    this.markAsk(S);
  },
  // 格子里的提示：放不下就用短的
  askHint(S) {
    const T = this.talk(S.item), w = S.box.clientWidth, narrow = w > 0 && w < 12.6 * parseFloat(S.root.ownerDocument.defaultView.getComputedStyle(S.box).fontSize), say = ["hear", "write"].includes(T.stage) ? this.STAGES[T.stage] : narrow ? "没听懂就问" : "没听懂就问，回答会念出来";
    if (S.box.placeholder !== say) S.box.placeholder = say;
  },
  // 有字可发时，发送键才变实
  markAsk(S) {
    S.go.classList.toggle("ready", !!S.box.value.trim() || !!this.talk(S.item).ac);
  },
  chatBox(body, E) {
    const S = body._rl;
    S.chat = E("div", { class: "rl-chat", role: "log", "aria-live": "polite" });
    S.chatB = E("button", { type: "button", class: "rl-chat-b", onclick: () => RCMotion.resize(S.chat.parentNode, () => this.shutChat(S, !S.shut), 240) }, (S.chatT = E("span")), RCView.icon(body.ownerDocument, "chevron"));
    S.shown = S.wait = "";
    S.apart = false;
    for (const t of ["wheel", "touchmove", "keydown", "pointerdown", "focusin"]) S.chat.addEventListener(t, () => { S.chatHand = Date.now(); }, { passive: true });
    S.chat.addEventListener("scroll", () => this.chatUp(S), { passive: true });
    S.chatSize = new (body.ownerDocument.defaultView.ResizeObserver)(() => { if (S.chat.clientHeight && !S.shut && !this.chatUp(S)) this.chatLow(S); }); // 让出地方变矮了、又变高了：停在最新一句的，还停在最新一句
    S.chatSize.observe(S.chat);
    const box = E("div", { class: "rl-ask" }, S.chatB, S.chat);
    this.shutChat(S);
    return box;
  },
  // 人翻上去看前面的了没有。和稿子一样，手碰过才算：栏变窄、字变大时，浏览器自己也会挪一下。翻了、滚动的消息还没到，这时来问也得算得对
  chatUp(S) {
    const c = S.chat, moved = !(Math.abs(c.scrollTop - S.low) <= 2);
    if (!c.clientHeight) return S.apart; // 侧栏收着、在别的标签页：量不出来，原来怎样还怎样
    if (S.apart || (moved && (c.matches(":active") || Date.now() - (S.chatHand || 0) < 1200))) S.apart = c.scrollHeight - c.scrollTop - c.clientHeight > 12;
    if (moved && !S.apart) S.low = c.scrollTop; // 又翻回最底下了，或者是浏览器挪的：从这里算起
    return S.apart;
  },
  chatLow(S) {
    S.apart = false;
    if (!S.chat.clientHeight) return; // 侧栏收着：滚不动，也量不出来。等它露出来（S.fit）
    S.chat.scrollTop = S.chat.scrollHeight;
    S.low = S.chat.scrollTop;
  },
  // 问过的：占满、看稿子时摊开；平时收成一行，点开再看。手动开合过的，到下一次提问为止都听手动的
  shutChat(S, on) {
    const list = this.talk(S.item).list, was = S.shut;
    if (on !== undefined) S.log = !on;
    S.shut = !(S.log ?? this.wide(S));
    S.chat.parentNode.toggleAttribute("data-shut", S.shut);
    RCView.txt(S.chatT, S.shut ? (list.length > 1 ? `问过 ${Math.min(20, list.length)} 句 · ` : "问：") + (list.at(-1)?.q || "") : "收起");
    S.chatB.setAttribute("aria-expanded", String(!S.shut));
    if (!S.shut && (was !== false || !this.chatUp(S))) this.chatLow(S); // 刚摊开：从最新的看起。占满收回来变矮了，本来在最底下的还在最底下
  },
  markTalk(body) {
    const S = body._rl, T = this.talk(S.item), E = (...a) => RCView.el(body.ownerDocument, ...a);
    if (!S.chat) return;
    const busy = !!T.ac, hear = T.stage === "hear";
    if (T.note === this.WIRE && RCAI.ready()) T.note = ""; // 接好了：那句提示收掉
    S.wireB.hidden = T.note !== this.WIRE;
    this.askHint(S);
    S.box.disabled = busy;
    S.mic.classList.toggle("on", hear);
    S.mic.dataset.k = hear ? "hear" : busy ? "stop" : "ask"; // 同一颗按钮：问、说完了、不问了
    const say = hear ? "说完了" : busy ? "停止回答" : "说话问";
    if (S.mic.getAttribute("aria-label") !== say) { S.mic.setAttribute("aria-label", say); S.mic.dataset.tip = say; }
    S.go.dataset.k = busy ? "stop" : "send";
    S.go.setAttribute("aria-label", busy ? "停止" : "发送");
    this.markAsk(S);
    if (busy && !S.asked) { S.asked = true; S.controls?.(true); } // 还没开始听就先问：换成有字的那一排，“在想…”和回答才有地方写。答完也不换回去，免得一跳一跳
    if (S.i !== undefined && S.sents) this.setLine(S); // 在听、在想、念回答：最上面那一行跟着换
    if (S.talkNote.textContent !== (T.note || "")) {
      if (!T.note) RCMotion.fold(S.talkNote);
      RCView.txt(S.talkNote, T.note || "");
      if (T.note) RCMotion.unfold(S.talkNote);
    }
    if (S.chatWide !== this.wide(S)) { S.chatWide = this.wide(S); this.shutChat(S); }
    // 问答：内容变了才重画，念到哪一句只换记号
    const key = T.list.map((x) => x.at + ":" + x.s.length + (x.src ? "+" : "")).join(), wait = busy && ["read", "look", "think"].includes(T.stage) ? this.STAGES[T.stage] : "";
    const fresh = S.shown !== "" || busy, draw = () => {
      for (const n of S.chat.children) if (n !== S.chat.lastElementChild || !wait) n.removeAttribute("data-wait");
      if (wait) S.chat.lastElementChild?.setAttribute("data-wait", wait);
    }, redraw = () => {
      S.shown = key;
      const c = S.chat, end = !this.chatUp(S) || S.lastAsk !== T.list.at(-1)?.at; // 刚问的、停在最底下的，跟着往下走；翻上去看前面的，不拉回来
      if (S.lastAsk !== T.list.at(-1)?.at) { S.lastAsk = T.list.at(-1)?.at; if (!S.typed) S.log = undefined; S.typed = false; }
      this.shutChat(S);
      const list = T.list.slice(-20), have = new Map([...c.children].map((n) => [n._at, n]));
      for (const [at, n] of have) if (!list.some((x) => x.at === at)) n.remove();
      list.forEach((x, i) => {
        const n = have.get(x.at) || Object.assign(E("div", { class: "rl-qa" }, E("p", { class: "rl-me", text: x.q }), E("p", { class: "rl-ai" })), { _at: x.at, _n: 0 }), ai = n.children[1];
        for (; n._n < x.s.length; n._n++) { const w = this.sayLine(E, x.s[n._n], S, T, x); ai.append(w); if (fresh) RCMotion.animate(w, [{ opacity: 0 }, { opacity: 1 }], 240); }
        if (x.src && !n._src) { n._src = this.pageLink(E, "原文 p." + x.page, () => this.go({ att: x.att || T.att?.id }, { i: x.p, src: [x.src] })); n._src.title = "翻到写着这个答案的那句"; n._src.classList.add("rl-proof"); n.append(n._src); }
        if (c.children[i] !== n) c.insertBefore(n, c.children[i] || null); // 原来就有的不挪：一挪，里面选中的字就没了
        if (fresh && !have.has(x.at)) RCMotion.wipe(n);
      });
      draw();
      if (end) this.chatLow(S);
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
  // 回答里的“第 7 页”能点。依据就在那一页的，点了顺便再亮一次
  sayLine(E, s, S, T, x) {
    const w = E("span", { class: "rl-w" });
    for (const [i, t] of s.split(/(第\s*[\dA-Za-z]+\s*页)/).entries()) {
      const page = i % 2 && t.replace(/^第\s*|\s*页$/g, ""), at = page && (x?.pages || T.pages)?.get(page);
      w.append(at === undefined || at === "" || (at === 0 && !page) ? t : this.pageLink(E, t, () => this.go({ att: x?.att || T.att?.id }, { i: at, ...(x?.src && x.p === at ? { src: [x.src] } : {}) })));
    }
    return w;
  },

  pageLink(E, text, go) {
    const a = E("span", { class: "rl-pg", role: "link", tabindex: "0", text, onclick: go });
    a.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
    return a;
  },

  /* ---- 设置：和播放台连成一张面，分五页。文字模型沿用设置页的测试和保存 ---- */
  PAGES: { look: "样子", voice: "声音", ear: "听写", paper: "标亮", note: "稿子" },
  openSet(body, on = !body._rl.open, page) {
    const S = body._rl, win = body.ownerDocument.defaultView;
    S.open = on;
    S.tell = false;
    S.gear.hidden = false;
    S.gear.setAttribute("aria-expanded", String(on));
    if (page) this._page = page;
    if (on) this.fillSet(body); else if (S.say && this._tryOwner === S.say) this.quiet();
    S.set.toggleAttribute("data-open", on);
    if (on) S.root.setAttribute("data-set", ""); // 卡的下边和设置的上边接起来
    this.cover(S);
    if (!on) win.setTimeout(() => { if (S.open) return; S.setIn.replaceChildren(); S.root.removeAttribute("data-set"); }, 460); // 收完再清，收起来的格子不留着让 Tab 键走进去
    else if (!S.full) win.setTimeout(() => { if (S.open && !S.full && body._rl === S) S.set.scrollIntoView?.({ block: "nearest", behavior: this.motion(win) === "rich" ? "smooth" : "auto" }); }, 340); // 长在下面看不见的地方：露全
    if (!S.d) this.paint(body, true);
  },
  // 翻到哪一页。五页一直都摆着，只露出一页：别处换了什么，藏着的几页也跟着换，翻过去就是对的
  leaf(body, k) {
    const S = body._rl, tab = S.setTabs.querySelector(`[data-k="${k}"]`), show = () => { for (const p of S.pages) p.hidden = p.dataset.page !== k; }, now = S.pages.find((p) => p.dataset.page === k);
    this._page = k;
    for (const b of S.setTabs.querySelectorAll(".rc-seg2-b")) { b.setAttribute("aria-selected", String(b === tab)); b.tabIndex = b === tab ? 0 : -1; }
    RCMotion.segment(S.setTabs, tab);
    if (!now.hidden) return;
    RCMotion.resize(S.pageBox, show, 280);
    RCMotion.wipe(now);
    S.set.scrollTop = 0;
  },
  // 声音、听写两块各照着什么摆的
  voiceMark() { const T = this.tts(); return [T.k, T.base, T.model, T.a, T.b, T.say, T.k === "bridge" ? this.pref("bridge") : ""].join("\n"); },
  earMark() { return [this.engine(), this.tts().ear, ...["ears", "mic", "bridge"].map((k) => this.pref(k))].join("\n"); },
  fillSet(body) {
    body._rl.stale = false;
    const S = body._rl, doc = body.ownerDocument, E = (...a) => RCView.el(doc, ...a), G = (text, onclick, title) => RCView.btn(doc, { cls: "rl-small", text, title, onclick });
    const say = (S.say ||= this.sayer(E("p", { class: "rl-say", role: "status" }))), tell = (S.sayEar ||= this.sayer(E("p", { class: "rl-say", role: "status" })));
    const form = E("div", { class: "rl-form" }), ear = E("div", { class: "rl-form" });
    // 变了哪一块才重摆哪一块
    const now = { voice: () => this.voiceMark(), ear: () => this.earMark() }, has = {}, off = () => has.voice !== now.voice() || has.ear !== now.ear();
    let by, was; // 画的时候用的是哪一家；点之前存着的
    const redraw = () => (ear.matches(":active") ? this.afterPress(ear, redraw) : this.morph(form, draw)); // 改完地址直接去按听写那边：等松手
    const draw = () => {
      by = this.engine();
      if (say.by !== by) say(""); // 上一家没接通的话，不留给刚换的这家
      form.replaceChildren(...this.voiceForm(doc, { S, say, redraw }));
      has.voice = now.voice();
      hear();
    }, hear = () => {
      const on = doc.activeElement;
      if (has.ear === now.ear()) return;
      if (ear.contains(on) && on.matches("input, textarea, select")) return void (S.stale = true); // 听写那边正填着、下拉单正开着：离开再补
      ear.replaceChildren(...this.earForm(doc, tell, by));
      has.ear = now.ear();
    };
    draw();
    // 在设置页或者别的标签页里换了声音、听写：照新的重摆。就在这里点的，那一块的格子自己已经变了：点之前对得上，就把这一下改的记上。连带换了一家的不算（关掉朗读桥，声音回到离线）
    S.sync = (when, e) => {
      if (when === "before") return void (was = { voice: now.voice(), ear: now.ear() });
      if (when === "after" && was && by === this.engine()) for (const [k, el] of [["voice", form], ["ear", ear]]) if (el.contains(e.target) && has[k] === was[k]) has[k] = now[k]();
      if (off()) this.afterPress(S.setIn, () => { if (S.open && body._rl === S && form.isConnected && off()) { if (this.typing(S)) S.stale = true; else if (has.voice !== now.voice()) redraw(); else this.morph(ear, hear); } });
    };
    const model = E("p", { class: "rl-about" }), edit = G("接文字模型", () => RCPane.open("key"));
    let checked;
    S.modelStatus = () => {
      const c = RCAI.cfg(), name = this.pref("model") || c.model, ready = RCAI.ready(), id = [RCAI.rev(), c.base, name, ready].join("|");
      if (checked === id) return; // 每念一句都会来，连接没变就不再读密码库
      checked = id;
      const show = (ok, text) => {
        if (checked !== id) return;
        RCView.txt(model, `写稿、翻译和回答都用${name ? " " + name : "文字模型"}，${text}。`);
        RCView.txt(edit._label, ok ? "改连接设置" : "接文字模型");
      };
      if (!ready) return show(false, "还没接好");
      show(false, "正在检查密钥");
      RCAI.key(c.base).then((k) => show(!!k, k ? "已接好" : "还没填密钥"), () => show(false, "没能读到密钥"));
    };
    S.modelStatus();
    const T = (text) => E("h4", { text }), tape = !!S.d && this.hasTape(S.kind), bars = this.barForm(doc);
    const parts = {
      look: [...this.lookForm(doc), ...bars, E("p", { class: "rl-foot" }, E("span", { text: "背景、强调色、字体、字号和动效，跟提问卡用同一套。" }), RCView.btn(doc, { kind: "ghost", cls: "rl-side", text: "去外观里换", onclick: () => RCPane.open("look") }))],
      voice: [form, ...(tape ? [T("录好的声音"), ...this.tapeForm(body, E, G)] : [])],
      ear: [E("p", { class: "rl-about", text: "按话筒问的时候，说的话交给谁变成字。" }), ear, tell.el],
      paper: this.lightForm(body, E, G),
      note: [T("文字模型"), model, E("div", { class: "rl-acts" }, edit, RCView.btn(doc, { kind: "ghost", cls: "rl-side", text: "写稿的提示词", onclick: () => RCPane.open("listen") })), (S.noteHead = T("这份稿子")), (S.noteBox = E("div", { class: "rl-form" }))],
    };
    const ink = S.inkN;
    S.inkN = () => { ink?.(); if (S.open) bars.at(-1).paint(); }; // 浮窗什么时候出来：在别处换了，这边也跟着换
    if (!this.PAGES[this._page]) this._page = "look";
    S.pages = Object.entries(this.PAGES).map(([k, name]) => E("div", { class: "rl-leaf", role: "tabpanel", "data-page": k, "aria-label": name, hidden: k !== this._page }, ...parts[k]));
    S.setTabs = E("div", { class: "rc-seg2 rl-leaves", role: "tablist", "aria-label": "听读设置" }, ...Object.entries(this.PAGES).map(([k, text]) => E("button", { type: "button", class: "rc-seg2-b", role: "tab", "data-k": k, text, onclick: () => this.leaf(body, k) })));
    S.setTabs.addEventListener("keydown", (e) => {
      const all = [...S.setTabs.querySelectorAll(".rc-seg2-b")], to = all[all.indexOf(e.target) + ({ ArrowLeft: -1, ArrowRight: 1 }[e.key] || 0)];
      if (to && to !== e.target) { e.preventDefault(); this.leaf(body, to.dataset.k); to.focus({ preventScroll: true }); }
    });
    const shut = RCView.btn(doc, { kind: "ghost", cls: "rc-iconbtn rl-set-x", icon: "close", text: "收起设置", onclick: () => { this.openSet(body, false); (!S.full && S.more?.isConnected ? S.more : S.gear).focus({ preventScroll: true }); } });
    this.noteForm(body);
    S.drawn = this.drawnFor(S);
    S.setIn.replaceChildren(E("div", { class: "rl-set-h" }, E("h3", { text: "听读设置" }), shut), S.setTabs, (S.pageBox = E("div", { class: "rl-pages" }, ...S.pages)));
    this.leaf(body, this._page);
  },
  // 设置整个重画。正填着、下拉单正开着：先只画“这份稿子”那一小块，离开格子再补
  refill(body) {
    const S = body._rl;
    if (!this.typing(S)) return this.fillSet(body);
    S.stale = true;
    this.noteForm(body);
    S.inkN?.();
  },
  // 设置里别的几块照着什么摆的：这些没变，就只重画“这份稿子”那一小块，上面的不闪、不跳
  drawnFor(S) { return [S.item.id, S.kind, S.d?.noteID, S.d?.att, S.d?.noteID && Zotero.Items.get(S.d.noteID)?.dateModified].join(); },
  // 设置最下面的“这份稿子”。占满时设置盖着稿子，窄的时候稿子在上面老远：按了有什么结果，在按钮下面也说一声。没有稿子、也没在写，就藏起来
  noteForm(body) {
    const S = body._rl;
    if (!S.noteBox) return;
    const doc = body.ownerDocument, E = (...a) => RCView.el(doc, ...a), { kind, item } = S, trans = kind === "trans", id = S.d?.noteID || 0, extra = trans && !!id && S.file && S.d.att && S.d.att !== S.file, busy = !!this.task(item, kind)?.ac; // id 现在就记下：点的时候 S.d 可能正在重新读。正在写头一份、正在译另一份时还没有稿子，id 是 0
    const G = (text, onclick, title, disabled) => Object.assign(RCView.btn(doc, { cls: "rl-small", text, title, onclick }), { disabled: !!disabled }), why = !busy ? this.woe(S) : this.elsewhere(S) ? "正在翻译的是这一篇的另一份 PDF。" : `${trans ? "译" : "写"}好了自动换上${id ? `，旧${trans ? "译文" : "稿"}还能听` : ""}。`;
    const ask = this.openAsk(S), redo = () => { if (this.openAsk(S)) return; S.tell = true; this.settle(S); return trans ? this.makeTrans(item, body) : kind === "full" ? this.make(item, body) : this.makeTalk(item); }; // 正问着：只认问的那句话下面的按钮
    const acts = [busy ? G(trans ? "正在翻译" : id ? "正在重写" : "正在写", null, null, true) : id && !(extra && ask) ? G(extra ? "翻译这一份" : trans ? "重新翻译" : "重新生成", redo, extra ? "照眼前这份 PDF 译一份新的，摆着的这份旧译文不动" : trans ? "重新翻译全文，旧译文进回收站" : "用设置里的模型整篇重写，旧稿进回收站", !!ask) : null, id ? G("删掉", () => this.remove(item, kind, trans ? id : 0).catch((e) => S.say(e?.message || String(e), "err")), "进回收站，还能找回") : null, busy ? G("停止", () => this.stop(item.id, kind)) : null].filter(Boolean);
    const long = id && !busy ? this.chart(S.d, kind) : null, kids = acts.length ? [...(long ? [E("p", { class: "rl-about", text: `${S.tabs.querySelector(`[data-k="${kind}"]`).textContent} · ${long.heads.length > 1 ? long.heads.length + " 节，共 " : ""}${long.n} 句` })] : []), E("div", { class: "rl-acts" }, ...acts)] : [];
    if (why) kids.push(E("p", { class: "rl-say", role: "status", "data-k": busy ? "" : "err", text: why }), ...(busy ? [] : this.agree(body, E))); // 问要不要翻译这一份时，上面不再摆一个同名的
    S.noteHead.hidden = S.noteBox.hidden = !kids.length;
    S.noteBox.replaceChildren(...kids);
    if (S.tell && !busy) { S.tell = false; if (why) doc.defaultView.setTimeout(() => { const n = kids.at(-1); if (S.open && n.isConnected) n.scrollIntoView?.({ block: "nearest" }); }, 0); } // 在这里按的：问的话、下面的按钮要露全
  },
  // 一离开格子就要重画 el。是按着里面的按钮离开的：等手松开、那一下点到了再画，不然按钮先被换掉，白点一下
  afterPress(el, draw) {
    const win = el.ownerDocument.defaultView, go = () => (el.matches(":active") ? win.setTimeout(go, 50) : draw());
    win.setTimeout(go, 0); // 等点中的那一格拿到光标
  },
  // 点一下，那里就换成了别的：双击的第二下不算
  settle(S) {
    for (const el of [S.main, S.setIn]) { el.style.pointerEvents = "none"; el.ownerDocument.defaultView.setTimeout(() => { el.style.pointerEvents = ""; }, 400); }
  },
  // 换了一块内容：高度慢慢过去，下面的东西不跳；光标还在原来那一格
  morph(el, change) {
    const all = () => [...el.querySelectorAll("button, input, select")], was = el.ownerDocument.activeElement, n = all().indexOf(was), row = n >= 0 && was.matches(".rl-pick") && was.dataset.k, focusVisible = n >= 0 && was.matches(":focus-visible"), moved = RCMotion.resize(el, change);
    if (n >= 0) (row ? el.querySelector(`.rl-pick[data-k="${row}"]`) : all()[n])?.focus({ preventScroll: true, focusVisible }); // 换了一家：上面那几家展开的格子收了，按第几个数会数错
    if (!moved) return;
    for (const n of el.querySelectorAll(".rl-prov-in")) RCMotion.animate(n, [{ opacity: 0 }, { opacity: 1 }], 240);
  },
  // 一行结果：好、不好、正在做
  sayer(el) {
    const say = (text, kind = "") => { el.textContent = text; el.dataset.k = kind; say.by = this.engine(); }; // by：说这句话的时候用的是哪一家
    return Object.assign(say, { el });
  },
  // 念到哪，原文怎么亮：只显示、真的标进 PDF、不亮
  lightForm(body, E, G) {
    const S = body._rl, inks = () => (S.d?.att ? this.inks(S.d.att).length : 0), tell = this.sayer(E("p", { class: "rl-say", role: "status" })), about = E("p", { class: "rl-about" }), WAYS = { show: ["只显示", "光只画在屏幕上，不写进 PDF。想留哪句，点浮窗上的“标下这句”。"], real: ["边听边标", "听到哪标到哪：PDF 里多一条橙色标注，批注写着正在念的那句。"], none: ["不亮", "只跟着翻页，论文上的浮窗也不出来。"] };
    const seg = E("div", { class: "rc-seg2 rl-ways", role: "radiogroup", "aria-label": "原文怎么亮" }, ...Object.entries(WAYS).map(([k, [text]]) => E("button", { type: "button", class: "rc-seg2-b", role: "radio", "data-k": k, text, onclick: () => { ReadingCard.setPref("listen.light", k === "show" ? "" : k); if (k === "none") this.dim(); else if (this.player) this.shine(this.player).catch((e) => Zotero.logError(e)); paint(); this.mark(body); } })));
    const flip = (k, text, about, on) => this.flipRow(body.ownerDocument, text, about, on, (v) => { ReadingCard.setPref("listen." + k, v ? "1" : "0"); paint(); });
    const flips = [flip("spot", "聚光", "正在念的地方亮着，别处稍稍暗一点", () => this.spotOn({ motion: this.motion(body.ownerDocument.defaultView) })), flip("check", "模型核对", "拿不准在原文哪里的句子，请文字模型认一次", () => this.pref("check") !== "0")]; // 点回答里的页码也用它：听哪一种、亮不亮，都看得到
    const count = E("p", { class: "rl-about" }), clear = G("收掉这些标注", async () => { const at = S.d?.att; if (!at) return; const r = await this.sweepInk(at); tell(`收掉了 ${r.gone} 处。${r.left ? `你改过的 ${r.left} 处留着没动。` : ""}`, "ok"); paint(); for (const b of this.bodies) b._rl?.inkN?.(); }, "只收听读时标的；你改过颜色、写过批注的留着");
    const paint = () => {
      const k = this.how(), n = inks();
      for (const b of seg.querySelectorAll(".rc-seg2-b")) { const on = b.dataset.k === k; RCView.attr(b, "aria-checked", String(on)); if (on) RCMotion.segment(seg, b); }
      for (const c of flips) c.paint();
      RCView.txt(about, WAYS[k][1]);
      flips[0].hidden = k === "none";
      RCView.txt(count, n ? `听读时标下了 ${n} 处。` : "");
      count.hidden = clear.hidden = !n;
    }, row = E("div", { class: "rl-flips" }, ...flips);
    paint();
    S.inkN = () => { if (S.open) paint(); }; // 边听边标时，处数跟着涨；稿子换成照另一份 PDF 写的、在别处换了亮法，也跟着换。每次照存着的画，不记上回画的是什么
    return [seg, about, row, E("div", { class: "rl-acts" }, count, clear), tell.el];
  },
  // 录好的声音：交给会朗读的工具或真人录，放回文件夹就能听
  tapeForm(body, E, G) {
    const S = body._rl, { item, kind, d } = S, win = body.ownerDocument.defaultView, line = E("p", { class: "rl-about" }), row = E("div", { class: "rl-acts" }), tell = this.sayer(E("p", { class: "rl-say", role: "status" }));
    let swap = null;
    const run = (f) => async () => { try { tell(""); swap = null; await f(); } catch (e) { tell(this.plain(e), "err"); } paint(); };
    const link = (dir, yes) => async () => { const v = await this.linkFolder(item, kind, dir, yes); if (v.other) { tell("这些录音念的是另一版稿子。"); swap = dir; } };
    const out = async () => {
      const dir = await this.pick(win, "念稿和录音放在哪个文件夹", "modeGetFolder");
      if (!dir) return;
      const { n, text } = await this.exportScript(item, kind, dir);
      Zotero.Utilities.Internal.copyTextToClipboard(text);
      tell(`写好了 ${n} 句，录音说明也复制好了。粘贴给会朗读的 AI（比如 Muse 桌面版），它按编号录好，这里就能听。`, "ok");
    };
    const paint = async () => {
      const v = await this.voices(item, kind, d).catch((e) => { tell(this.plain(e), "err"); return null; });
      line.textContent = v ? `已接上 ${v.map.size} / ${v.total} 句${v.map.size < v.total ? "，没录的用上面选的声音念" : ""}。` : "也可以交给别的工具或真人录，录好放回文件夹，这里就放录音。";
      row.replaceChildren(...[G("导出念稿…", run(out)), G("选录音文件夹…", run(async () => { const dir = await this.pick(win, "选放录音的文件夹", "modeGetFolder"); if (dir) await link(dir)(); })),
        v && G("不用录音", run(async () => this.setFolder(item, kind, ""))), swap && G("换成录音的那一版", run(link(swap, true)), "现在的稿子进回收站")].filter(Boolean));
    };
    paint();
    if (!this.museID()) return [line, row, tell.el];
    // 全自动：开关在这里，Muse 那边要用户自己设一次
    const flip = this.flipRow(body.ownerDocument, "写好稿子就自动交给 Muse", " ", () => this.selfTape(), run(async () => { const on = !this.selfTape(); await this.handing(on); if (on) await this.handOver(item, kind); show(); this.mark(body); }));
    const how = flip.querySelector("small"), first = G("第一次：复制要说的话", run(async () => { ReadingCard.setPref("listen.handroot", this.tapeRoot()); Zotero.Utilities.Internal.copyTextToClipboard(this.standing()); tell((await this.openMuse().catch(() => false)) ? "复制好了。在 Muse 里粘贴、回车。它问能不能动那个文件夹时，选“一直允许”。" : "复制好了。打开 Muse，粘贴、回车。它问能不能动那个文件夹时，选“一直允许”。", "ok"); }), "请 Muse 建一个定时任务，以后自己来录。只用做一次");
    const show = () => { const on = this.selfTape(); flip.paint(); how.textContent = on ? "每写好一篇，念稿自动放进“听读录音”，Muse 的定时任务看到就录，录好就能换成它的声音。一篇大约用掉一周免费额度的 4%。" : "开了以后，每写好一篇就把念稿放进“听读录音”，等 Muse 自己来录。"; first.hidden = !on; };
    show();
    return [line, row, flip, E("div", { class: "rl-acts" }, first), tell.el];
  },
  // Zotero 设置页里的其余几样：写稿、听写、存在本机的声音
  moreForm(doc, say) {
    const E = (...a) => RCView.el(doc, ...a), C = RCAI.cfg(), box = {};
    const hint = (v) => (!this.pref("model") && String(v || "").trim() ? "沿用文字模型的 " + v : "空着就不发送");
    const field = (k, label, ph, big) => this.prefField(doc, say, k, label, ph, { big, box, after: () => { mark.hidden = plain(); if (k === "model") for (const [x, v] of [["temp", C.temp], ["extra", C.extraText]]) box[x].placeholder = hint(v); } });
    // 平时不用动的几样收着；动过的，旁边写着
    const plain = () => !["prompt", "temp", "extra"].some((k) => this.pref(k)), mark = E("span", { class: "rc-s-adv-m", text: "已自定义", hidden: plain() });
    const rest = E("div", { class: "rl-fold" }, E("div", { class: "rl-form" }, field("prompt", "提示词", this.PROMPT, true), field("temp", "温度", hint(C.temp)), field("extra", "附加参数", hint(C.extraText))));
    const more = E("button", { type: "button", class: "rc-s-adv-b", "aria-expanded": "false", onclick: () => more.setAttribute("aria-expanded", String(rest.toggleAttribute("data-open"))) }, RCView.icon(doc, "chevron", "rc-s-chev"), E("span", { text: "更多设置" }), mark);
    const size = E("p", { class: "rl-about" }), wipe = RCView.btn(doc, { cls: "rl-small", text: "清空", onclick: async () => {
      try { say(""); await IOUtils.remove(this.shelf(), { recursive: true, ignoreAbsent: true }); await weigh(); say("清空了。再听时重新合成。", "ok"); } catch (e) { say(this.plain(e), "err"); }
    } });
    const weigh = async () => { const { all, size: n } = await this.kept(); wipe.hidden = !all.length; size.textContent = all.length ? `念过的 ${all.length} 句存在本机，占 ${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)} MB。满 800 MB 时，先删很久没听的。` : "花钱念的句子会存在本机，再听不花钱。现在还没有。"; };
    weigh();
    return [E("h4", { text: "写稿" }), field("model", "模型", "空着就用文字模型：" + (C.model || "还没设")), more, rest,
      E("h4", { text: "说话提问" }), ...this.earForm(doc, say),
      E("h4", { text: "存在本机的声音" }), size, E("div", { class: "rl-acts" }, wipe)];
  },
  // 一行：名字和一个存进设置里的格子
  prefField(doc, say, k, label, ph, { big, box = {}, after } = {}) {
    const n = (box[k] = RCView.el(doc, big ? "textarea" : "input", { class: "rc-input rl-in" + (big ? " big" : ""), placeholder: ph, rows: big ? "6" : null, spellcheck: "false", "aria-label": label }));
    n.value = this.pref(k);
    n.addEventListener("change", () => {
      ReadingCard.setPref("listen." + k, n.value.trim());
      if (k === "model") for (const b of this.bodies) b._rl?.modelStatus?.();
      say("存好了。", "ok");
      after?.();
    });
    return this.formRow(doc, label, n);
  },
  formRow(doc, label, ...main) {
    const E = (...a) => RCView.el(doc, ...a);
    return E("div", { class: "rl-f" }, E("span", { class: "rl-fl", text: label }), E("div", { class: "rl-fi" }, ...main));
  },
  // 一行一个开关：左边名字和一句说明，开关在最右边。整行都能点
  flipRow(doc, text, about, on, set) {
    const E = (...a) => RCView.el(doc, ...a), b = E("button", { type: "button", class: "rl-flip", role: "switch", onclick: () => { set(!on()); b.paint(); } }, E("span", { class: "rl-flip-t" }, E("b", { text }), about ? E("small", { text: about }) : null), E("i", { class: "rl-knob", "aria-hidden": "true" }));
    b.paint = () => RCView.attr(b, "aria-checked", String(!!on()));
    b.paint();
    return b;
  },
  /* 一家一行：圆点、名字，右边一句灰字。选中的那一行抬起来，它要填的格子就在下面展开。rest：平时收着的几家 */
  provs(doc, label, list, now, choose, inside, { was = now, rest = [], S = {} } = {}) {
    const E = (...a) => RCView.el(doc, ...a), rows = new Map(), line = ([k, name, note]) => {
      const on = k === now, row = E("div", { class: "rl-prov", "data-on": on ? "" : null }, on ? E("i", { class: "rl-pick-on", "aria-hidden": "true" }) : null, E("button", { type: "button", class: "rl-pick", role: "radio", "data-k": k, "aria-checked": String(on), onclick: () => choose(k) }, E("span", {}, E("b", { text: name }), E("small", { text: note }))), on && inside.length ? E("div", { class: "rl-form rl-prov-in" }, ...inside) : null);
      rows.set(k, row);
      return row;
    };
    const top = list.filter((x) => !rest.includes(x[0]) || x[0] === now), low = list.filter((x) => !top.includes(x)), box = E("div", { class: "rl-pickset", role: "radiogroup", "aria-label": label }, ...top.map(line));
    if (low.length) {
      const fold = E("div", { class: "rl-fold", "data-open": S.wide ? "" : null }, E("div", { class: "rl-provs" }, ...low.map(line)));
      const more = E("button", { type: "button", class: "rl-rest", "aria-expanded": String(!!S.wide), onclick: () => { S.wide = !S.wide; fold.toggleAttribute("data-open", S.wide); more.setAttribute("aria-expanded", String(S.wide)); } }, E("span", { text: `还有 ${low.length} 家` }), E("small", { text: low.map((x) => x[1]).join("、") }), RCView.icon(doc, "chevron"));
      box.append(more, fold);
    }
    // 底色从上一行滑到这一行
    if (was !== now && rows.has(was) && rows.has(now)) doc.defaultView.requestAnimationFrame(() => {
      const from = rows.get(was).getBoundingClientRect(), slab = rows.get(now).querySelector(".rl-pick-on");
      if (from.height) RCMotion.flip(slab, from, 320, RCMotion.standard);
    });
    return box;
  },
  // 朗读桥装在哪：选了微软、或者让它听写，才用得上
  bridgeForm(doc, say, after) {
    const G = (text, onclick) => RCView.btn(doc, { cls: "rl-small", text, onclick }), about = RCView.el(doc, "p", { class: "rl-about" }), off = G("不自动打开", () => { ReadingCard.setPref("listen.bridge", ""); tell(); after?.(); });
    const tell = () => { const dir = this.pref("bridge"); off.hidden = !dir; about.textContent = dir ? "朗读桥要用时自动打开，Zotero 退出时跟着关。" : "朗读桥是另装的一个小程序。选好它的文件夹（里面有 bridge.py），以后自动打开。"; };
    tell();
    const home = G("选朗读桥的文件夹…", async () => {
      try {
        say("");
        const dir = await this.pick(doc.defaultView, "选朗读桥的文件夹，里面有 bridge.py", "modeGetFolder");
        if (!dir) return;
        if (!(await IOUtils.exists(PathUtils.join(dir, "bridge.py")))) throw new Error("这个文件夹里没有朗读桥（bridge.py）。");
        ReadingCard.setPref("listen.bridge", dir);
        tell();
        after?.();
        say("正在打开朗读桥…", "run");
        await this.bridge?.kill().catch(() => {}); // 换了文件夹：原来那个先关掉，不然还会接着用它
        await this._wake;
        this.bridge = null;
        if (!(await this.wake(this.ENGINES.bridge.base))) throw new Error(Zotero.isWin ? "没能打开。双击文件夹里的“启动朗读桥.bat”，看它写了什么。" : "没能打开。在终端里运行文件夹里的 bridge.py，看它写了什么。");
        say("朗读桥打开了。", "ok");
      } catch (e) { say(this.plain(e), "err"); }
    });
    return [about, RCView.el(doc, "div", { class: "rl-acts" }, home, off)];
  },
  // 听写交给朗读桥：用哪个麦克风，也问它
  micForm(doc, say) {
    const E = (...a) => RCView.el(doc, ...a), mic = E("select", { class: "rl-in", "aria-label": "麦克风", onchange: () => { ReadingCard.setPref("listen.mic", mic.value); say("存好了。", "ok"); } }, E("option", { value: this.pref("mic"), text: this.pref("mic") || "自动" }));
    const look = async () => {
      say("");
      const j = await RCAI.fn("fetch")(this.earBase() + "/audio/mics", { credentials: "omit", headers: { "X-Reading-Card": "1" } }).then((r) => r.json()).catch(() => null);
      if (!j) return say("朗读桥没开着，打开以后才能选麦克风。", "err");
      mic.replaceChildren(E("option", { value: "", text: "自动：" + (j.auto || "没找到麦克风") }), ...(j.list || []).map((n) => E("option", { value: n, text: n })));
      mic.value = (j.list || []).includes(this.pref("mic")) ? this.pref("mic") : "";
    };
    return [this.formRow(doc, "麦克风", mic, RCView.btn(doc, { kind: "ghost", cls: "rl-side", text: "刷新", onclick: look })), this.prefField(doc, say, "ear", "听写模型", "whisper-1")];
  },
});

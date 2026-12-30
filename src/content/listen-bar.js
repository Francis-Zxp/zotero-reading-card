/* 浮窗：旁边那一栏不在眼前的时候，浮在论文下沿。两种（data-form）：
   细条  一行：播放键、正在念的这句、打字问、说话问、回侧栏。一行字四十八高，两行六十六，再长就往上让一行
   卡片  两行：上面是这句话，下面是换句、播放、这套样子的画面、打字问、“提问”、回侧栏。八十八高
   别的键在上面那一小排里，指上去才出来。六套样子只换颜色和画的东西 */
Object.assign(RCView.ICONS, {
  pane: ["M3.25 2.75h9.5a1.5 1.5 0 0 1 1.5 1.5v7.5a1.5 1.5 0 0 1-1.5 1.5h-9.5a1.5 1.5 0 0 1-1.5-1.5v-7.5a1.5 1.5 0 0 1 1.5-1.5zM10.25 2.75v10.5"],
});
Object.assign(RCListen, {
  BARS: [360, 420, 480, 540, 600], // 几档宽窄
  CARDS: [440, 480, 520, 560, 600],
  // 旁边那一栏看不见了才出来。选了“一直有”就一直在；点过“收起字幕”，这一篇先不出来
  capShown(B, P = this.player) {
    const v = this.capNow();
    if (!P || v === "0" || (this._capOff && this._capOff === P.d.att)) return false;
    return v === "all" || !this.inView(P, B.r._window.document);
  },
  // 正在念的这一份，播放台是不是就在眼前。旁边摆着的是另一种听法，看不到念着哪句，不算
  inView(P, doc) { return [...this.bodies].some((b) => this.shows(b, P, doc)); },
  // 占满时打开了设置，稿子被盖住，也算看不见
  shows(b, P, doc) { const S = b._rl; return !!S && !!this.onAir(S, P) && b.ownerDocument === doc && !S.away && S.inView !== false && !S.main?.inert && this.onShow(b); },

  barFor(B) {
    const doc = B.win.document, E = (...a) => this.node(B, ...a), P = () => this.player;
    const key = (icon, label, fn, cls = "") => { const b = E("button", cls, RCView.icon(doc, icon)); b.type = "button"; this.nameKey(b, label); b.addEventListener("click", (e) => { if (e.detail) b.blur(); fn(); }); return b; }; // 鼠标点完不留着焦点：不然按空格又点它一次
    const go = (k) => () => { const p = P(); if (p) { this.rejoin(); this.jump(Math.max(0, Math.min(p.list.length - 1, p.i + k))); } }, sep = () => E("i", "rcl-sep");
    B.playB = key("play", "暂停", () => { const p = P(); if (p) { if (!this.runs(p)) { this.rejoin(); this.home(B); } this.toggle(p.item, p.kind); } }, "rcl-play");
    B.playB.append(RCView.icon(doc, "pause", "rcl-i-pause"));
    B.playB.prepend((B.disc = E("i", "rcl-disc")));
    B.say = E("div", "rcl-say");
    B.say.setAttribute("aria-live", "off");
    B.say.append((B.line = E("div", "rcl-line")));
    B.askQ = E("input", "rcl-q");
    B.askQ.type = "text";
    B.askQ.setAttribute("aria-label", "停下来问一句");
    B.sendB = key("up", "发出去", () => this.askSend(), "rcl-send");
    B.sendB.disabled = true;
    B.askQ.addEventListener("input", () => this.typedIn(B));
    const step = (icon, label, k) => key(icon, label, go(k), "rcl-step");
    B.strip = E("div", "rcl-strip");
    B.micB = key("mic", "说话问", () => { const p = P(); if (p) { this.askHere(false); this.askVoice(this.seat(B, p), true).catch((e) => Zotero.logError(e)); } }, "rcl-mic");
    B.micB.append((B.micT = E("span", "rcl-mic-t", "提问")));
    B.sideB = key("pane", "打开侧栏", () => this.toPane(B), "rcl-side");
    B.sideB.append(RCView.icon(doc, "unfocus", "rcl-i-out"));
    // 正打着字、正在听你说：这一颗就是“不问了”
    B.askB = key("chat", "打字问", () => { if (B.asking) this.askHere(false, true); else if (!this.unhear()) this.askHere(); }, "rcl-chat");
    B.askB.append(RCView.icon(doc, "close", "rcl-i-x"));
    B.markB = key("marker", "标下这句", () => { const p = P(); if (p) this.jot(p); });
    B.spotB = key("spot", "聚光", () => { ReadingCard.setPref("listen.spot", this.spotOn(B) ? "0" : "1"); });
    const act = { lock: () => this.lock(), zoom: () => this.zoom(B.att), deep: () => this.deep() };
    B.viewB = Object.fromEntries(Object.entries(this.VIEW).map(([k, [icon, text]]) => [k, key(icon, text, () => Promise.resolve(act[k]()).catch((e) => Zotero.logError(e)))]));
    B.deepB = B.viewB.deep;
    B.where = E("span", "rcl-where");
    const close = key("close", "收起浮窗", () => { this._capOff = P()?.d.att; this.lit(); this.toast("这一篇先不出浮窗了。一直不要，在听读的设置里关。"); });
    B.tools = E("div", "rcl-tools", B.where, step("lineBack", "上一句", -1), step("lineOn", "下一句", 1), E("i", "rcl-sep rcl-step"), B.markB, B.spotB, sep(), B.viewB.lock, B.viewB.zoom, B.deepB, sep(), close);
    B.card = E("div", "rcl-card", (B.bg = E("i", "rcl-bg")), step("lineBack", "上一句", -1), B.playB, step("lineOn", "下一句", 1), B.say, B.strip, E("div", "rcl-ask", B.askQ, B.sendB), E("div", "rcl-ends", B.askB, B.micB, B.sideB));
    B.bar = E("div", "rcl-bar", B.tools, B.card);
    B.bar.setAttribute("role", "group");
    B.bar.setAttribute("aria-label", "听读");
    B.bar.lang = "zh-CN";
    B.bar.hidden = true; // 只看一眼、没在念的时候不出来
    B.back = key("up", "回到正在念的地方", () => this.home(B), "rcl-back"); // 不在条里：条收着时也要能回来
    delete B.back.dataset.tip;
    B.back.append("回到正在念的地方");
    B.tone = "";
    for (const n of [B.bar, B.back]) for (const k of ["pointerdown", "mousedown", "wheel", "dblclick", "contextmenu"]) n.addEventListener(k, (e) => { if (k !== "wheel" || !e.ctrlKey) e.stopPropagation(); }); // Ctrl + 滚轮：交给阅读器去缩放
    B.tools.addEventListener("mouseleave", () => B.win.setTimeout(() => { if (this.beam === B && !B.bar.hidden) this.fitBar(B); }, 0)); // 手从那排小键上拿开了：高矮重新摆
    B.back.addEventListener("mouseleave", () => B.win.setTimeout(() => { if (this.beam === B) this.lift(B); }, 0));
    (B.flow ? B.view : doc.body).append(B.bar, B.back);
    this.tint(B);
    this.dressBar(B);
    this.viewed();
  },
  nameKey(b, label) { if (b.dataset.tip === label) return; b.dataset.tip = label; b.setAttribute("aria-label", label); },
  // 换上现在这一套：颜色在下面的样式里按 data-rl 换，画布按画笔挂。声音、字、按钮都不动
  dressBar(B) {
    const E = (...a) => this.node(B, ...a), k = this.lookKey(), L = this.LOOKS[k] || {}, card = this.barKind() === "card", pens = L.bar?.() || {}, wave = card && L.panel?.().wave, id = Zotero.Items.get(B.att)?.parentItemID || 0;
    B.stage?.stop();
    for (const n of [B.bar, B.back]) { n.dataset.rl = k; n.toggleAttribute("data-dark", !!L.dark); }
    B.bar.dataset.form = card ? "card" : "slim";
    B.playB.classList.toggle("round", !!pens.disc);
    // 细条：画在整条底下。卡片：有自己那块地方的（流光、像素潮、落点）画在中间，星盘画成左边的大盘，边光、字纹照细条的画法
    const strip = !!wave && !L.disc, layers = [strip ? { host: B.strip, paint: wave } : pens.bg && { host: B.bg, paint: pens.bg }, pens.disc && { host: B.disc, paint: wave || pens.disc }, pens.line && { host: B.line, paint: pens.line, spots: () => B.verse }];
    B.strip.replaceChildren((B.spot = E("span", "rcl-spot"))); // 星盘的画面在左边：中间写念到哪一节
    B.rail = null;
    B.stage = this.easel(id, B.card, layers.filter(Boolean).map((l) => (L.res ? { ...l, res: (w, h) => L.res(w, h, B.win) } : l)), {
      motion: () => B.motion,
      each: (f) => this.singBar(B, f),
      spot: () => { const P = this.player; return P?.itemID === id ? { d: P.d, kind: P.kind, i: P.i } : null; },
    });
    if (strip) this.slider(B.strip, id, B.stage, L.axis === "whole" ? { ...this.barAxis(B), inset: L.inset } : {});
    else for (const a of ["role", "tabindex", "aria-label", "aria-valuemin", "aria-valuemax", "aria-valuenow", "aria-valuetext"]) B.strip.removeAttribute(a);
    B.railed = card && !wave; // 章节条在 barRun 里做：搭的时候也许还没开始念，后来也会换稿子
    if (this.player?.itemID === id) this.barRun(B, this.player);
    B.stage.rest(B.bar.hidden);
    B.keys = B.rowH = 0; // 左右的键换了宽窄：重新量
    this.fitBar(B);
  },
  // 卡片上那块画面横着是整篇：点哪从哪一句念
  barAxis(B) {
    const P = () => this.player, C = () => this.chart(P().d, P().kind), head = (i) => C().heads.findLast((x) => x.at <= i)?.head || "";
    return {
      jump: (f, i) => { if (!P()) return; i ??= this.whichAt(C(), f); this.rejoin(); this.jump(i); },
      at: () => { if (!P()) return { now: 1, max: 1, text: "" }; const n = C().n, i = Math.min(n - 1, P().i || 0); return { now: i + 1, max: n, text: `第 ${i + 1} 句，共 ${n} 句，${head(i)}` }; },
      name: (f) => { if (!P()) return ""; const i = this.whichAt(C(), f); return `${head(i)} · 第 ${i + 1} 句`; },
    };
  },
  // 画面不写整篇走到哪的两套（边光、字纹）：给一条分节的细线，点哪从哪一句念
  barRail(B) {
    const P = this.player;
    B.rail?.remove();
    B.rail = null;
    if (!P) return;
    const c = this.chart(P.d, P.kind), rail = (B.rail = this.node(B, "div", "rcl-rail"));
    rail._of = P.d;
    for (const h of c.heads) { const i = this.node(B, "i", "", this.node(B, "b", "")); i.style.flexGrow = h.n; if (c.heads.length > 1) i.title = h.head; rail.append(i); }
    rail.addEventListener("click", (e) => {
      if (!this.player) return;
      const all = [...rail.children], at = all.findIndex((x) => e.clientX <= x.getBoundingClientRect().right + 2), k = at < 0 ? all.length - 1 : at, r = all[k].getBoundingClientRect(), h = c.heads[k];
      this.rejoin();
      this.jump(h.at + Math.min(h.n - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * h.n))));
    });
    B.strip.append(rail);
  },
  barRun(B, P) {
    if (B.railed && B.rail?._of !== P.d) this.barRail(B);
    if (!B.rail && B.bar.dataset.form !== "card") return;
    const { heads } = this.chart(P.d, P.kind);
    RCView.txt(B.spot, heads.length > 1 ? heads.findLast((h) => h.at <= P.i)?.head || "" : "");
    if (!B.rail) return;
    [...B.rail.children].forEach((x, k) => { const h = heads[k]; if (h) x.firstChild.style.transform = `scaleX(${Math.max(0, Math.min(1, (P.i + 1 - h.at) / h.n)).toFixed(3)})`; });
  },
  rowOf: (B) => (B.bar.dataset.rl === "ink" ? 24 : 22), // 一行字多高：和样式里的 --row 一样
  singBar(B, f) {
    const on = this.carry(B.verse, f, B.stage);
    if (B.verse && (on || B.line._top == null)) this.roll({ line: B.say, lineIn: B.line, rowH: this.rowOf(B), show: B.rows }, B.verse);
  },

  /* ---- 什么时候在、多宽 ---- */
  showBar(B, on) {
    if (B.bar.hidden === !on) return;
    if (!on) this.askHere(false);
    B.bar.hidden = !on;
    B.stage?.rest(!on);
    if (!on) return;
    this.fitBar(B);
    // 刚出来的几秒，上面那一排也亮着：看得见有哪些键
    B.bar.classList.add("fresh");
    B.win.clearTimeout(B.freshT || 0);
    B.freshT = B.win.setTimeout(() => B.bar.classList.remove("fresh"), 3400);
  },
  /* 几档里装得下这句话的最小一档，最宽一档也装不下就折成两行。
     变宽马上变；只窄一档的，连着两句都用不着才变；手在上面时不动，免得按钮从手底下跑掉。
     高矮也是：手在那排小键上，一下一下点“下一句”，它就停在原来的高度，装不下的一行一行往上走 */
  fitBar(B) {
    const { bar, say, line } = B;
    if (!line?.firstChild || B.asking) return; // 打着字：那行字藏着，量不出来，关上再量
    const most = Math.max(220, (B.flow ? B.win.innerWidth : B.view.clientWidth) - 32), S = line.style;
    if (!B.keys) { const r = B.card.getBoundingClientRect(), s = say.getBoundingClientRect(); if (!s.width || s.width >= r.width) return; B.keys = Math.round(r.width - s.width); } // 阅读器窄得放不下：先不量，宽了再来
    Object.assign(S, { width: "max-content", whiteSpace: "nowrap" });
    const long = Math.ceil(line.offsetWidth) + 2;
    const SIZES = bar.dataset.form === "card" ? this.CARDS : this.BARS;
    let w = Math.min(most, SIZES.find((x) => long <= x - B.keys) || SIZES.at(-1));
    if (bar.matches(":hover, :focus-within") && B.wide) w = Math.min(most, B.wide);
    else { const want = w, was = Math.min(most, B.want || 0), far = SIZES.indexOf(was) - SIZES.indexOf(want); w = far === 1 ? was : want; B.want = want; }
    B.wide = w;
    Object.assign(S, { width: w - B.keys + "px", whiteSpace: "" });
    const rows = (B.rows = (B.tools.matches(":hover") && B.rows) || Math.max(1, Math.min(2, Math.round(line.lastElementChild.offsetHeight / this.rowOf(B)))));
    bar.style.setProperty("--w", w + "px");
    bar.style.setProperty("--wa", Math.max(480, w) + "px"); // 打字的时候至少这么宽，只宽不窄：窄了，旁边的话筒会跑到手底下
    bar.style.setProperty("--rows", rows);
    bar.classList.toggle("two", rows > 1);
    bar.classList.toggle("tight", w < 400);
    bar.classList.toggle("tiny", w < 310);
    // 停着的时候换了宽窄：折行变了，念到的那几个字重新带到眼前
    const id = [w, rows, bar.dataset.rl, bar.dataset.form].join();
    B.stage?.fresh();
    if (B.fitted !== id) { B.fitted = id; line._top = null; B.stage?.wake(); }
  },
  // “回到”摆在字幕条上头。手正在它上面：不动，免得从手底下跑掉
  lift(B) { if (!B.back.matches(":hover")) B.back.style.bottom = (B.bar.hidden ? 20 : B.bar.offsetHeight + 30) + "px"; },
  // 念的是第几页，这一句对得准不准
  place1(B, P) {
    this.markable(B, P);
    const x = P.list[P.i], src = !B.adrift && this.srcOf(P, P.i), wide = src?.[0]?.r && src.some((y) => y.p !== src[0].p), page = B.at && !B.flow && !B.adrift && !wide ? this.labelOf(P.d, x.p, B.at.p, B) : this.leafOf(P.d, x.p, x.n).page; // 光走到哪页写哪页，写法和侧栏一样。只对到大概、前后几处还跨着页的，写侧栏那一页
    const busy = !x.src?.length && this.fills.get(P.d.noteID)?.stage === "local";
    RCView.txt(B.where, [page ? `第 ${page} 页` : "", busy ? "正在对原文…" : B.adrift && P.kind !== "talk" ? "没对上原文" : src?.[0]?.r ? "大概在这几句" : ""].filter(Boolean).join(" · "));
  },
  facing: (B) => !!B && !B.r._window.closed && (!B.r.tabID || B.r._window.Zotero_Tabs?.selectedID === B.r.tabID),
  // 回到旁边那一栏：在专注里就退出来；栏收着就打开；栏开着、听读滚到看不见的地方了，就滚回来
  async toPane(B) {
    if (this._deep) return this.deep(false);
    const win = B.r._window, pane = win.ZoteroContextPane, id = Zotero.Items.get(B.att)?.parentItemID;
    if (!B.r.tabID || !pane) return;
    let grew = pane.collapsed || ReadingCard._focus;
    if (pane.collapsed) pane.collapsed = false;
    if (ReadingCard._focus) ReadingCard.setFocus(false); // 提问卡铺满了这一栏：让它收回去
    const unfold = (box, seen) => { if (box && !box.open && this.onShow(seen)) grew = box.open = true; };
    for (let n = 0; n < 24; n++) {
      for (const s of win.document.querySelectorAll?.('#zotero-context-pane item-pane-custom-section[data-pane$="-reading-card-listen"]') || []) unfold(s.querySelector("collapsible-section"), s); // 从来没展开过的，里面还没装
      const all = [...this.bodies].filter((x) => x._rl?.item.id === id && x.ownerDocument === win.document);
      for (const x of all) { const box = x.closest("collapsible-section"); unfold(box, box); } // 这一节折着，或者正在折起来
      const b = all.find((x) => this.onShow(x));
      if (b) {
        if (b._rl.full && b._rl.open) this.openSet(b, false); // 占满时设置盖着稿子：收起来
        if (this.player?.itemID === id) this.pickKind(b, this.player.kind); // 摆着的是另一种听法：换成正在念的这一种
        const roll = () => b.closest("item-pane-custom-section")?.scrollIntoView({ block: "nearest", behavior: B.motion === "rich" ? "smooth" : "auto" });
        roll();
        if (grew) { await Zotero.Promise.delay(360); roll(); } // 刚展开的还在往下长：长好了再滚一次，底下不切掉
        break;
      }
      await Zotero.Promise.delay(50);
    }
  },

  /* ---- 在字幕条上问：不用离开论文，专注里也行。back：不问了，刚才在念就接着念；打了一半的字也不要了 ---- */
  drafts: new Map(), // 哪份 PDF → 打了一半还没发的字。换一种听法，字幕条会重新搭，字不能跟着没
  askHere(on = true, back) {
    const B = this.beam, P = this.player, doc = B?.bar?.ownerDocument, at = doc?.activeElement;
    if (!B?.bar || on === !!B.asking) return;
    if (!on) {
      B.asking();
      B.bar.classList.remove("asking", "typed");
      this.nameKey(B.askB, "打字问");
      B.sendB.disabled = true;
      if (back) { B.askQ.value = ""; this.drafts.delete(B.att); }
      // 光标交回去：用键盘打开的回到原来那个键，别的回到论文。留在旁边的话筒键上，下一个回车就把话筒打开了
      if (B.bar.contains(at) && (back || at === B.askQ || at === B.sendB)) { if (back) B.came?.focus(); if (doc.activeElement === at) at.blur(); }
      this.fitBar(B);
      if (back && B.going && P) this.resume(P.item, P.kind);
      return;
    }
    if (!P || B.bar.hidden) return; // 字幕条收着：没地方打字
    this.hushTalk(); // 上一问还没答完：不听了，先问这一句
    B.came = B.bar.contains(at) && at.matches(":focus-visible") ? at : null;
    B.going = this.busy(P);
    this.hold();
    // Zotero 在论文页里也听键盘：退格会删选中的标注，空格会翻页。在主窗口那一层先拦下来，打的字只归这个框
    const win = B.r._window, kinds = ["keydown", "keypress", "keyup", "pointerdown", "pointerup", "mousedown", "mouseup", "click", "dblclick", "copy", "cut", "paste"], guard = (e) => {
      const n = Components.utils.unwaiveXrays(e.composedTarget || e.target);
      if (n !== B.askQ) { // 光标跑到别处去了（点了原文、按了 Tab）：Esc 一样关得掉
        if (e.type === "keydown" && e.key === "Escape" && [B.win.document, B.r._iframeWindow.document].some((d) => Components.utils.unwaiveXrays(d) === n?.ownerDocument)) { e.preventDefault(); e.stopImmediatePropagation(); this.askHere(false, true); }
        return;
      }
      e.stopImmediatePropagation();
      if (e.type !== "keydown" || e.isComposing || e.keyCode === 229) return; // 输入法还在选字
      const act = { Enter: () => this.askSend(), Escape: () => this.askHere(false, true) }[e.key];
      if (act) { e.preventDefault(); act(); }
    };
    for (const k of kinds) win.addEventListener(k, guard, true);
    B.asking = () => { for (const k of kinds) win.removeEventListener(k, guard, true); B.asking = null; };
    B.askQ.placeholder = B.bar.dataset.form === "card" ? "这句话里，哪里没听明白？按回车发出去" : "没听懂就问，按回车";
    this.nameKey(B.askB, "不问了");
    B.bar.classList.add("asking");
    B.askQ.value ||= this.drafts.get(B.att) || "";
    this.typedIn(B);
    B.askQ.focus();
    B.askQ.select(); // 上回没发出去的还在：接着用，或者直接打新的
  },
  typedIn(B) { const v = B.askQ.value, on = !!v.trim(); B.bar.classList.toggle("typed", on); B.sendB.disabled = !on; if (on) this.drafts.set(B.att, v); else this.drafts.delete(B.att); }, // 没打字时看不见“发出去”，Tab 键也走不到
  askSend() {
    const B = this.beam, P = this.player, q = B?.askQ.value.trim();
    if (!q || !P || this.unwired(P.item, q, true)) return;
    this.askHere(false);
    B.askQ.value = "";
    this.drafts.delete(B.att);
    this.askText(this.seat(B, P), q, true).catch((e) => Zotero.logError(e));
  },
  // 问的是哪一篇、在哪个窗口：旁边那一栏在就用它，没有就给个替身
  seat: (B, P) => [...RCListen.bodies].find((b) => b.isConnected && b._rl?.item.id === P.itemID && b.ownerDocument === B.r._window.document && (RCListen.readPDF(P.item, b)?.id || B.att) === B.att) || { rcItem: Zotero.Items.get(B.att), ownerDocument: B.r._window.document, _rl: { item: P.item, kind: P.kind } },
  // 停下来问的时候，条上写的是回答；答完写回停下的那一句
  tell(item) {
    const B = this.beam, P = this.player, T = this.talk(item), here = P?.itemID === item.id && P.d.att === B?.att, on = !!T.ac && !T.ac.signal.aborted && here;
    if (!B?.bar) return;
    B.bar.classList.toggle("hearing", on && T.stage === "hear");
    B.bar.classList.toggle("saying", on && T.stage === "say");
    if (here) { const hear = on && T.stage === "hear"; this.nameKey(B.micB, hear ? "说完了" : "说话问"); RCView.txt(B.micT, hear ? "说完了" : "提问"); if (!B.asking) this.nameKey(B.askB, hear ? "不问了" : "打字问"); }
    if (!on) {
      if (B.telling !== item.id) return;
      B.telling = 0;
      if (here) this.caption(B, P);
      if (here && T.note) this.toast(T.note);
      return;
    }
    this.askHere(false);
    // 在读、在想的时候把问的话写出来：说话问的，看得见它听成了什么
    const say = T.stage === "say", q = ["read", "look", "think"].includes(T.stage) && T.list.at(-1)?.q, text = say ? T.list.at(-1)?.s[T.saying] : this.STAGES[T.stage]?.replace(/…$/, q ? "：" + q : "…");
    if (!text) return;
    B.telling = item.id;
    this.markable(B, P);
    this.swap(B, (say ? "答|" : "等|") + text, text, say ? { who: "答", cls: "ans", talk: true } : { line: "wait", still: true });
  },

  /* ---- 条上的那行字 ---- */
  // 旧的淡掉，新的升上来。换得再快也只剩一行
  swap(B, id, W, { who, cls = "", talk = false, line = "", trans, still } = {}) {
    if (B.said === id) return false;
    B.said = id;
    const doc = B.win.document, was = B.line, V = this.lyric(doc, W);
    V.talk = talk;
    if (trans) { V.timed = true; V.el.classList.add("rcl-trans"); } // 字是译文，声音是原文：停顿对不上，照字数走
    V.el.classList.add("rcl-word");
    B.word = V.el;
    B.verse = still ? null : V;
    B.line = this.node(B, "div", "rcl-line" + (line ? " " + line : ""), this.node(B, "div", "rcl-text", who ? this.node(B, "b", "rcl-who" + (cls ? " " + cls : ""), who) : null, V.el));
    for (const old of [...B.say.children]) { old.classList.add("gone"); old.setAttribute("aria-hidden", "true"); B.win.setTimeout(() => old.remove(), B.motion === "rich" ? 220 : 0); }
    B.say.append(B.line);
    this.fitBar(B);
    B.stage?.move(was, B.line);
    return true;
  },
  // 听的是原文：原文就亮在论文上，条上写它的中文
  caption(B, P) {
    if (B.telling) return; // 正写着回答
    const x = P.list[P.i], to = x.p.to?.[x.n], id = P.i + "|" + x.s + (to ? "|" + to : "");
    this.swap(B, id, to || this.wording(P.d, x.s), { who: x.p.who, cls: x.p.who === "乙" ? "two" : "", trans: !!to });
    this.barRun(B, P);
    this.markable(B, P);
  },
  // “标下这句”：没对上原文的标不了，在后台对上了马上就能按。条上写着回答、论文上亮着依据的时候也先不能按：标的会是停下的那一句，和眼前的对不上
  markable(B, P) {
    const x = P.list[P.i];
    B.markB.disabled = !x?.src?.length || !!B.telling || !!B.proof;
    B.markB.setAttribute("aria-pressed", String(!!x && !!this.jotted(P, x)));
  },
  // 说一句话：在条的上面冒出来，过一会儿自己收掉。条收着也看得见
  toast(text) {
    const B = this.beam;
    if (!B?.bar) return;
    B.tip?.remove();
    const t = (B.tip = this.node(B, "div", "rcl-tip", text));
    t.setAttribute("role", "status");
    B.bar.append(t);
    B.win.setTimeout(() => t.classList.add("gone"), 3400);
    B.win.setTimeout(() => t.remove(), 3700);
  },

  BAR_CSS: `
.rcl-bar, .rcl-back { --ink: #1b1c20; --ink-2: #474b54; --ink-3: #82868f; --rest: #c9cbd1; --card: #fff; --hot: var(--accent); --now: var(--accent); --line: rgb(20 22 28 / .1); --fill: rgb(20 22 28 / .07); --shade: 0 1px 2px rgb(20 22 28 / .08), 0 10px 28px -10px rgb(20 22 28 / .3);
  --out: cubic-bezier(.16, 1, .3, 1); --move: cubic-bezier(.32, .72, 0, 1);
  font: 600 15px/22px var(--rc-face-ui, "Segoe UI Variable Text", "Segoe UI", -apple-system, "Noto Sans SC", "PingFang SC", "Microsoft YaHei UI", sans-serif); font-style: normal; letter-spacing: normal; word-spacing: normal; text-indent: 0; text-transform: none; white-space: normal; direction: ltr; }
.rcl-bar.dark, .rcl-back.dark { --ink: #f1f1f3; --ink-2: #cdd0d6; --ink-3: #969ba6; --rest: #5d616a; --card: #2b2c30; --line: rgb(255 255 255 / .13); --fill: rgb(255 255 255 / .11); --shade: 0 10px 28px -10px rgb(0 0 0 / .6); }
/* 自己是深色的四套：不管论文是黑是白都一样 */
:is(.rcl-bar, .rcl-back)[data-dark] { --ink: #f5f3ef; --ink-2: #c6c4bf; --ink-3: #94928d; --rest: #4a4a4e; --line: rgb(255 255 255 / .1); --fill: rgb(255 255 255 / .13); --shade: 0 1px 2px rgb(12 14 22 / .2), 0 14px 32px -12px rgb(12 14 22 / .6); }
:is(.rcl-bar, .rcl-back)[data-rl="edge"] { --card: #0b0b0d; --ink: #f8f3ec; --ink-3: #a9a39a; --hot: #ff9a55; --now: #ffc38f; }
:is(.rcl-bar, .rcl-back)[data-rl="flow"] { --card: #0d0e12; --ink: #f2f4f8; --ink-2: #bcc2cd; --ink-3: #8a909c; --hot: #5aa8ff; --now: #9fceff; }
:is(.rcl-bar, .rcl-back)[data-rl="tide"] { --card: #121318; --ink: #f3f4fa; --ink-2: #bfc1cc; --ink-3: #8d909e; --hot: #58f1d2; --now: #58f1d2; }
:is(.rcl-bar, .rcl-back)[data-rl="star"] { --card: #141417; --ink: #f4f2ee; --hot: #ff8a3d; --now: #ffb68a; }

.rcl-bar[data-rl="edge"].hearing { --hot: #7fe3f5; }
.rcl-bar[data-rl="flow"].hearing { --hot: #ff9a4d; }
.rcl-bar[data-rl="edge"].saying { --hot: #7de8c4; --now: #a5f3d9; }
.rcl-bar[data-rl="flow"].saying { --hot: #4fd8b8; --now: #8debd3; }
.rcl-bar { position: fixed; left: 50%; bottom: 20px; z-index: 60; width: min(var(--w, 480px), calc(100% - 32px)); transform: translateX(-50%); color: var(--ink); text-align: start; user-select: none; }
html > :is(.rcl-bar, .rcl-back) { z-index: 2147483001; }
.rcl-bar[data-motion="rich"] { transition: width 420ms var(--move); }
.rcl-bar[hidden] { display: block; visibility: hidden; pointer-events: none; }
.rcl-card { position: relative; isolation: isolate; display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; column-gap: 12px; box-sizing: border-box; min-height: 48px; padding: 8px; border-radius: 24px; background: var(--card); box-shadow: 0 0 0 1px var(--line), var(--shade); }
.rcl-bg { position: absolute; inset: 0; z-index: -1; display: block; overflow: clip; border-radius: inherit; pointer-events: none; }
.rcl-bar .rl-cv { border: 0 solid; color: var(--ink); border-top-color: var(--rest); border-bottom-color: var(--hot); border-left-color: var(--ink-3); }

.rcl-bar button { appearance: none; position: relative; display: grid; flex: none; place-items: center; box-sizing: border-box; width: 32px; height: 32px; margin: 0; padding: 0; border: 0; border-radius: 50%; background: none; color: var(--ink-2); font: inherit; cursor: pointer; transition: opacity 240ms, background-color 120ms, color 120ms; }
.rcl-bar button:hover { background: var(--fill); color: var(--ink); }
.rcl-card > .rcl-play::before, .rcl-ends > button::before { content: ""; position: absolute; inset: -8px 0; } /* 一行变两行，这几个键会挪几个像素：上下多认一点，手停着接着点也点得着 */
:is(.rcl-bar button, .rcl-back):focus-visible { outline: 2px solid var(--hot); outline-offset: 1px; }
.rcl-bar button:disabled { opacity: .35; cursor: default; }
.rcl-bar button[aria-pressed="true"] { color: var(--hot); }
.rcl-bar button[hidden] { display: none; }
.rcl-bar svg { grid-area: 1 / 1; width: 16px; height: 16px; }
.rcl-bar .rcl-play { background: var(--ink); color: var(--card); }
.rcl-bar .rcl-play:hover { background: color-mix(in srgb, var(--ink) 86%, var(--card)); color: var(--card); }
.rcl-play > svg { position: relative; transition: opacity 120ms, transform 240ms var(--out); }
.rcl-play > svg:not(.rcl-i-pause) { translate: 1px; }
.rcl-bar[data-s="going"] .rcl-play > svg:not(.rcl-i-pause), .rcl-bar:not([data-s="going"]) .rcl-play > .rcl-i-pause { opacity: 0; transform: scale(.6); }
.rcl-disc { position: absolute; inset: 0; display: none; }
/* 星盘：盘就是播放键 */
.rcl-bar .rcl-play.round, .rcl-bar .rcl-play.round:hover { width: 40px; height: 40px; margin: -4px -2px -4px -4px; background: none; color: var(--ink); }
.rcl-play.round > .rcl-disc { display: block; }
.rcl-play.round > svg { width: 13px; height: 13px; }
.rcl-side > .rcl-i-out { opacity: 0; }
.rcl-bar.deep .rcl-side > svg:first-child { opacity: 0; }
.rcl-bar.deep .rcl-side > .rcl-i-out { opacity: 1; }
.rcl-ends { display: flex; margin-left: -4px; }
.rcl-chat > .rcl-i-x { opacity: 0; }
.rcl-bar:is(.asking, .hearing) .rcl-chat > svg:first-child { opacity: 0; }
.rcl-bar:is(.asking, .hearing) .rcl-chat > .rcl-i-x { opacity: 1; }
.rcl-mic-t, .rcl-card > .rcl-step, .rcl-strip { display: none; }
/* 话筒：在听的时候变实，外圈跟着你的声音 */
.rcl-bar.hearing .rcl-mic { background: var(--hot); color: var(--card); box-shadow: 0 0 0 calc(var(--l, 0) * 6px) color-mix(in srgb, var(--hot) 28%, transparent); }

.rcl-say { position: relative; height: calc(var(--rows, 1) * var(--row, 22px)); overflow: clip; overflow-clip-margin: 10px; clip-path: inset(0 -6px -1px); } /* 上一行、下一行都不露头 */
.rcl-bar[data-motion="rich"] .rcl-say { transition: height 320ms var(--move); }
.rcl-line { position: absolute; left: 0; top: 0; max-width: 100vw; line-height: var(--row, 22px); }
.rcl-bar.two .rcl-text { text-wrap: pretty; }
.rcl-bar[data-motion="rich"] .rcl-line { transition: transform .5s var(--move); }
.rcl-bar[data-motion="rich"] .rcl-text { animation: rcl-up 360ms 90ms var(--out) both; }
.rcl-bar[data-motion="rich"] .rcl-line.gone { opacity: 0; transition: opacity 110ms; }
.rcl-line .rl-c { color: var(--ink-3); }
.rl-nb { white-space: nowrap; }
.rcl-bar:not([data-motion="off"]) .rl-c { transition: color .2s; }
.rcl-line .rl-c.on { color: var(--ink); }
.rcl-line .rl-c.now { color: var(--now); }
.rcl-line small { font-size: 12.5px; font-weight: 400; }
.rcl-line small.whole { white-space: nowrap; }
.rcl-line.wait .rl-c { color: var(--ink-2); font-weight: 400; }
.rcl-bar[data-motion="rich"] .rcl-line.wait > .rcl-text { animation: rcl-up 360ms var(--out) both, rcl-breathe .9s 380ms ease-in-out infinite alternate; }
@keyframes rcl-breathe { to { opacity: .5; } }
.rcl-who { display: inline-grid; place-items: center; width: 18px; height: 18px; margin-right: 7px; border-radius: 50%; background: var(--fill); color: var(--ink-2); font-size: 11px; font-weight: 600; line-height: 1; vertical-align: 1.5px; }
.rcl-who.two { background: var(--ink-2); color: var(--card); }
.rcl-who.ans { background: var(--hot); color: var(--card); }
/* 流光：光带走在字底下，字和键一起往上让一点 */
.rcl-bar:is([data-rl="flow"], [data-rl="tide"], [data-rl="land"], [data-rl="edge"]) .rcl-card { min-height: 50px; padding: 7px 8px 11px; }
.rcl-bar:is([data-rl="flow"], [data-rl="tide"]).two .rcl-card { padding-bottom: 14px; } /* 两行时，浪尖不碰第二行字 */
.rcl-bar[data-rl="land"].two .rcl-card { padding-bottom: 13px; }
.rcl-bar[data-rl="flow"] .rcl-text { text-align: center; text-wrap: balance; }
/* 字纹：声音长在字底下，下面多露一点，行也松一点 */
.rcl-bar[data-rl="ink"] { --row: 24px; }
.rcl-bar[data-rl="ink"] .rcl-card { padding: 6px 8px 10px; }
.rcl-bar[data-rl="ink"] .rcl-say { clip-path: inset(0 -6px -10px); }
.rcl-bar[data-rl="ink"].two .rcl-say { clip-path: inset(0 -6px -4.5px); }
.rcl-bar[data-rl="ink"].two .rcl-text, .rcl-bar[data-rl="ink"] .rcl-line.gone > .rcl-text { clip-path: inset(calc(var(--up, 0) * var(--row) - 1px) -6px calc(100% - (var(--up, 0) + 2) * var(--row))); } /* 第二行底下露出来的只有声音，第三行的字头不露；换成一行的短句时，正在淡掉的长句也照样裁着 */
.rcl-bar[data-rl="ink"][data-motion="rich"].two .rcl-text { transition: clip-path .5s var(--move); }
.rcl-bar[data-rl="ink"] .rcl-line { padding-bottom: 10px; }

/* 打字问：格子占住字的地方 */
.rcl-ask { display: none; align-items: center; gap: 2px; min-width: 0; }
.rcl-bar[data-form="slim"].asking { --w: var(--wa, 480px) !important; }
.rcl-bar.asking .rcl-ask { display: flex; }
.rcl-bar[data-form="slim"].asking .rcl-say, .rcl-bar.asking .rcl-side { display: none; }
.rcl-bar[data-motion="rich"].asking .rcl-ask { animation: rcl-up 320ms var(--out) both; }
.rcl-q { flex: 1; min-width: 0; height: 30px; margin: 0; padding: 0; border: 0; outline: 0; background: none; box-shadow: none; color: var(--ink); font: inherit; font-weight: 400; caret-color: var(--hot); user-select: text; }
.rcl-q::placeholder { color: var(--ink-3); opacity: 1; }
.rcl-bar .rcl-send { opacity: 0; pointer-events: none; }
.rcl-bar.typed .rcl-send { opacity: 1; pointer-events: auto; background: var(--ink); color: var(--card); }

/* ---- 卡片：上面一行字，下面一排键，中间是这套样子的画面 ---- */
.rcl-bar[data-form="card"] .rcl-card { grid-template: "say say say say say" auto "prev play next strip ends" 36px / auto auto auto minmax(0, 1fr) auto; gap: 7px 4px; min-height: 0; padding: 13px 12px 9px; border-radius: 22px; }
.rcl-bar[data-form="card"] .rcl-say { grid-area: say; margin-inline: 8px; }
.rcl-bar[data-form="card"] .rcl-text { text-align: center; text-wrap: balance; }
.rcl-bar[data-form="card"] .rcl-card > .rcl-step { display: grid; grid-area: prev; }
.rcl-bar[data-form="card"] .rcl-card > .rcl-play { grid-area: play; width: 36px; height: 36px; }
.rcl-bar[data-form="card"] .rcl-card > .rcl-play ~ .rcl-step { grid-area: next; }
.rcl-bar[data-form="card"] .rcl-tools > .rcl-step { display: none; }
.rcl-bar[data-form="card"] .rcl-ends { grid-area: ends; align-items: center; gap: 2px; margin: 0; }
.rcl-bar[data-form="card"] .rcl-strip { position: relative; display: block; grid-area: strip; align-self: stretch; margin-inline: 8px; border-radius: 8px; outline: 0; cursor: pointer; touch-action: none; }
.rcl-bar[data-form="card"] .rcl-strip:focus-visible { outline: 2px solid var(--hot); outline-offset: 1px; }
.rcl-bar[data-form="card"].tight .rcl-strip { visibility: hidden; }
.rcl-bar[data-form="card"].tiny :is(.rcl-card > .rcl-step, .rcl-mic-t) { display: none; }
.rcl-bar[data-form="card"].tiny .rcl-mic { width: 32px; padding: 0; }
.rcl-bar[data-form="card"] .rcl-mic { display: flex; justify-content: center; gap: 5px; width: auto; margin-inline: 2px; padding: 0 13px 0 10px; border-radius: 999px; background: var(--fill); color: var(--ink); font-size: 13px; line-height: 20px; }
.rcl-bar[data-form="card"] .rcl-mic:not(:hover) { color: var(--ink); }
.rcl-bar[data-form="card"] .rcl-mic:hover { background: color-mix(in srgb, var(--ink) 17%, transparent); }
.rcl-bar[data-form="card"].hearing .rcl-mic { background: var(--hot); color: var(--card); }
.rcl-bar[data-form="card"] .rcl-mic-t { display: block; white-space: nowrap; }
.rcl-bar[data-form="card"]:not(.asking) .rcl-mic::after { display: none; } /* 字已经写在上面了 */
.rcl-strip > .rl-peek { position: absolute; bottom: calc(100% + 5px); left: 0; z-index: 3; padding: 2px 8px; border-radius: 7px; background: var(--ink); color: var(--card); font-size: 12px; font-weight: 400; line-height: 18px; white-space: nowrap; transform: translateX(-50%); opacity: 0; pointer-events: none; }
.rcl-strip > .rl-peek[data-on] { opacity: 1; }
.rcl-spot { display: none; }
.rcl-bar[data-rl="star"] .rcl-strip { cursor: default; }
.rcl-bar[data-rl="star"] .rcl-spot { position: absolute; inset: 0; display: block; overflow: hidden; color: var(--ink-3); font-size: 12.5px; font-weight: 400; line-height: 34px; text-align: center; text-overflow: ellipsis; white-space: nowrap; }
.rcl-rail { position: absolute; inset: 0; display: flex; align-items: center; gap: 3px; }
.rcl-rail > i { position: relative; flex: 1 1 0; min-width: 2px; height: 100%; }
.rcl-rail > i::before, .rcl-rail > i > b { content: ""; position: absolute; inset: calc(50% - 1.5px) 0; border-radius: 2px; background: var(--ink); }
.rcl-rail > i::before { opacity: .2; }
.rcl-rail > i > b { transform-origin: 0 50%; transform: scaleX(0); opacity: .8; }
.rcl-bar[data-motion="rich"] .rcl-rail > i > b { transition: transform 420ms var(--out); }
/* 打字问：下面那一排换成一格，上面那句话还在，看着它问 */
.rcl-bar[data-form="card"].asking .rcl-card > :is(.rcl-step, .rcl-play, .rcl-strip), .rcl-bar[data-form="card"].asking .rcl-mic-t { display: none; }
.rcl-bar[data-form="card"] .rcl-ask { grid-area: 2 / 1 / 3 / 5; height: 36px; box-sizing: border-box; margin-right: 4px; padding: 0 3px 0 14px; border-radius: 999px; background: var(--fill); box-shadow: inset 0 0 0 1px var(--line); }
.rcl-bar[data-form="card"].asking .rcl-mic { width: 32px; padding: 0; background: none; color: var(--ink-2); }
/* 星盘的卡片：盘在左边占两行，字靠左 */
.rcl-bar[data-form="card"][data-rl="star"] .rcl-card { grid-template: "play say say say say" auto "play prev next strip ends" 34px / 66px auto auto minmax(0, 1fr) auto; column-gap: 2px; padding: 11px 12px 8px 10px; }
.rcl-bar[data-form="card"][data-rl="star"] .rcl-say { margin-inline: 12px 6px; }
.rcl-bar[data-form="card"][data-rl="star"] .rcl-text { text-align: start; text-wrap: pretty; }
.rcl-bar[data-form="card"][data-rl="star"] .rcl-card > .rcl-play:is(.round, .round:hover) { align-self: center; width: 66px; height: 66px; margin: 0; }
.rcl-bar[data-form="card"][data-rl="star"] .rcl-play.round > svg { width: 16px; height: 16px; }
.rcl-bar[data-form="card"][data-rl="star"] .rcl-card > .rcl-step { margin-left: 4px; }
.rcl-bar[data-form="card"][data-rl="star"] .rcl-card > .rcl-play ~ .rcl-step { margin-left: 0; }
.rcl-bar[data-form="card"][data-rl="star"].asking .rcl-card > .rcl-play { display: grid; }
.rcl-bar[data-form="card"][data-rl="star"] .rcl-ask { grid-area: 2 / 2 / 3 / 5; margin-left: 8px; }
/* 边光：光贴着下沿，键往上让一点。字纹：字底下长声音，两行离远一点 */
.rcl-bar[data-form="card"][data-rl="edge"] .rcl-card { padding-bottom: 12px; }
.rcl-bar[data-form="card"][data-rl="ink"] .rcl-card { row-gap: 12px; padding: 12px 12px 9px; }

/* 上面那一小排：手到了、刚出来的几秒、键盘走到了才有 */
.rcl-tools { position: absolute; left: 50%; bottom: calc(100% + 8px); display: flex; align-items: center; height: 34px; padding: 0 3px; border-radius: 17px; background: var(--card); box-shadow: 0 0 0 1px var(--line), var(--shade); transform: translate(-50%, 6px); opacity: 0; visibility: hidden; transition: opacity 160ms 160ms, transform 240ms 160ms var(--out), visibility 0s 340ms; }
.rcl-tools::after { content: ""; position: absolute; inset: 100% -40px auto; height: 9px; }
.rcl-bar:not([hidden], .asking):is(:hover, :focus-within, .fresh) .rcl-tools { opacity: 1; visibility: visible; transform: translate(-50%, 0); transition: opacity 160ms, transform 320ms var(--out); }
.rcl-bar[data-motion="off"] .rcl-tools { transition: none !important; }
.rcl-tools > button { width: 30px; height: 30px; }
.rcl-sep { width: 1px; height: 14px; margin: 0 3px; background: var(--line); }
.rcl-where { padding: 0 6px 0 10px; color: var(--ink-3); font-size: 12px; font-weight: 400; line-height: 16px; white-space: nowrap; font-variant-numeric: tabular-nums; }
@media (max-width: 430px) { .rcl-where { display: none; } .rcl-sep { margin: 0 1px; } }
@media (max-width: 310px) { .rcl-tools > button { width: 26px; } .rcl-sep { display: none; } }
/* 指着哪个键，写它叫什么 */
.rcl-bar button[data-tip]:is(:hover, :focus-visible)::after { content: attr(data-tip); position: absolute; left: 50%; bottom: calc(100% + 7px); z-index: 2; padding: 2px 8px; border-radius: 7px; background: var(--ink); color: var(--card); font-size: 12px; font-weight: 400; line-height: 18px; white-space: nowrap; transform: translateX(-50%); pointer-events: none; }
.rcl-card button[data-tip]:is(:hover, :focus-visible)::after { bottom: auto; top: calc(100% + 11px); padding: 0 6px; border-radius: 6px; font-size: 11px; line-height: 16px; } /* 条上的键：写在下面，不挡上面那一排 */

.rcl-back { appearance: none; position: fixed; left: 50%; bottom: 20px; z-index: 60; display: flex; align-items: center; gap: 6px; height: 32px; margin: 0; padding: 0 14px 0 10px; border: 0; border-radius: 999px; background: var(--card); color: var(--ink); font-size: 13px; line-height: 20px; white-space: nowrap; cursor: pointer; user-select: none; box-shadow: 0 0 0 1px var(--line), var(--shade); opacity: 0; visibility: hidden; transform: translate(-50%, 6px); transition: opacity 160ms, transform 160ms, translate 240ms var(--out) var(--late, 320ms), visibility 0s 160ms; }
.rcl-back:hover { background: color-mix(in srgb, var(--card) 92%, var(--ink)); }
.rcl-back > svg { width: 16px; height: 16px; }
.rcl-back[data-to="down"] > svg { rotate: 180deg; }
.rcl-back[data-to="left"] > svg { rotate: -90deg; }
.rcl-back[data-to="right"] > svg { rotate: 90deg; }
.rcl-back.show { opacity: 1; visibility: visible; transform: translate(-50%, 0); transition: opacity 200ms, transform 320ms var(--out), translate 240ms var(--out) var(--late, 320ms); }
/* 那排小键出来了就让高一点，收了再等一会儿落回来。手在它上面：停在原处（往哪挪都等九千多秒），不从手底下跑掉 */
.rcl-bar:not([hidden], .asking):is(:hover, :focus-within, .fresh) + .rcl-back { translate: 0 -42px; --late: 0s; }
.rcl-back:hover { translate: 0 -42.1px !important; transition: opacity 200ms, transform 320ms var(--out), translate 0s 9999s !important; }
.rcl-back[data-motion="off"]:hover { transition: translate 0s 9999s !important; }

/* 手停下来一会儿：右边的键淡下去，只留字。专注里全隐掉 */
.rcl-bar.idle:not(:hover, :focus-within, .hearing) .rcl-ends { opacity: .55; }
.rcl-bar.deep.idle:not(:hover, :focus-within, .hearing) .rcl-ends { opacity: 0; }
.rcl-ends { transition: opacity 240ms; }
/* 一出来就升上来。进出专注再升一次：两个名字，换了才会重来 */
.rcl-bar[data-motion="rich"]:not([hidden]) .rcl-card { animation: rcl-rise 480ms var(--out) backwards; }
.rcl-bar[data-motion="rich"]:not([hidden]).deep .rcl-card { animation: rcl-lift 520ms var(--out) backwards; }
.rcl-bar[data-motion="subtle"]:not([hidden]) .rcl-card { animation: rcl-show 160ms backwards; }
.rcl-bar[hidden] .rcl-card { opacity: 0; }
.rcl-bar[hidden][data-motion="rich"] .rcl-card { transform: translateY(12px); transition: opacity 160ms, transform 200ms ease-in; visibility: hidden; transition-behavior: allow-discrete; }
@keyframes rcl-rise { from { opacity: 0; transform: translateY(18px) scale(.97); } }
@keyframes rcl-lift { from { opacity: 0; transform: translateY(18px) scale(.97); } }
@keyframes rcl-up { from { opacity: 0; transform: translateY(7px); } }
.rcl-tip { position: absolute; left: 50%; bottom: calc(100% + 10px); z-index: 3; width: max-content; max-width: calc(100vw - 48px); margin: 0; padding: 5px 13px; border-radius: 999px; background: var(--ink); color: var(--card); font-size: 12.5px; font-weight: 400; line-height: 20px; transform: translateX(-50%); visibility: visible; transition: opacity 240ms; }
.rcl-tip.gone { opacity: 0; }
.rcl-bar:not([hidden], .asking):is(:hover, :focus-within, .fresh) > .rcl-tip { bottom: calc(100% + 52px); }`,
});

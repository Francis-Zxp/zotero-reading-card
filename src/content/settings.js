"use strict";
/* ================= 设置页（Zotero 设置 → 读论文提问卡），1.5.2 重新设计 =================
   设计见 开发\设计\设置页\定稿.md（Codex、Gemini 各自的方案 + 调研合起来的结论）。
   - 五节并列：AI 与模型、卡片、外观、更新、关于。每节是 #rc-prefs-body（.main-section）下面的一个子元素：
     Zotero 设置的搜索会一节一节地找、一节一节地藏；Zotero 自己插的页面名 h1 也在 #rc-prefs-body 里，画的时候不能冲掉。
   - “AI 与模型”上面三行总览：文字模型、看图模型、核对数字（MinerU），每行写它做什么、现在用什么、能不能用；点一行，在三行下面展开它的编辑区。
   - 已经配好的页面是安静的：没有实心主按钮；只有编辑区里有没保存的改动时，才出现一个。
   - 打开页面不发任何网络请求（设置窗口里鼠标停在左栏、在搜索框打字时，这一页就会被加载）。
   - 已保存的配置和正在编辑的草稿分开：新设置没通过测试，总览照旧写原来的。 */
var RCSet = {
  GITHUB: "https://github.com/Francis-Zxp/zotero-reading-card",
  MINERU: "https://mineru.net/apiManage/docs",

  /* ---------- 小零件 ---------- */
  E(view, ...a) {
    return RCView.el(view.doc, ...a);
  },
  icon(view, k, cls) {
    return RCView.icon(view.doc, k, cls);
  },
  // 状态：一个 16 px 图标 + 一段短字。kind：ok（中性勾）| off（空心圆）| run（橙色圆弧在转）| warn（琥珀三角）| err（红色感叹）| edit（改了没保存）
  st(view, el, kind, text) {
    const sig = kind + "|" + text;
    if (el._sig === sig) return;
    el._sig = sig;
    el.dataset.st = kind;
    const k = { ok: "check", off: "ring", run: "arc", warn: "warn", err: "alert", edit: "dot" }[kind] || "ring";
    el.replaceChildren(this.icon(view, k, "rc-s-sti"), this.E(view, "span", { class: "rc-s-stt", text }));
  },
  host(base) {
    return RCAI.host(base);
  },
  // 服务地址的规范形（补 /v1、去掉结尾的 /…，和发请求、存密钥用的一样）：比地址变没变都用它
  norm(base) {
    return (RCAI.url(base, "chat") || "").replace(/\/chat\/completions$/, "");
  },
  // 测试进行中：这一块的输入框只读、按钮（除了正在转的那个）点不了，迟到的结果才不会盖掉你后来的操作
  lock(view, els, on) {
    for (const el of els) {
      if (!el) continue;
      if (/^(input|textarea)$/i.test(el.tagName)) el.readOnly = !!on;
      else el.disabled = !!on;
    }
  },
  // 一节：标题（带搜索用的同义词）+ 内容
  sec(view, cls, title, syn, ...kids) {
    return this.E(view, "section", { class: "rc-s-sec " + cls }, this.E(view, "h2", { class: "rc-s-h", text: title, "data-search-strings-raw": syn }), ...kids);
  },
  // 设置行：左边标题 + 说明，右边控件；click 给了就整行可点
  row(view, { cls = "", title, desc, right, click }) {
    const E = (...a) => this.E(view, ...a);
    const t = E("span", { class: "rc-s-rt", text: title });
    const d = E("span", { class: "rc-s-rd", text: desc || "", hidden: !desc });
    const r = E(click ? "button" : "div", { class: "rc-s-row " + cls + (click ? " click" : ""), type: click ? "button" : null }, E("span", { class: "rc-s-rl" }, t, d), right || null);
    if (click) r.addEventListener("click", click);
    r._t = t;
    r._d = d;
    return r;
  },
  // 开关：中性深色；整个开关是 role=switch 的按钮
  toggle(view, label, on, set) {
    const b = this.E(view, "button", { type: "button", class: "rc-s-switch", role: "switch", "aria-label": label });
    b.append(this.E(view, "span", { class: "rc-s-knob" }));
    b._set = (v) => b.setAttribute("aria-checked", String(!!v));
    b._set(on);
    b.addEventListener("click", () => {
      const v = b.getAttribute("aria-checked") !== "true";
      b._set(v);
      set(v);
    });
    return b;
  },
  // 表单的一格：标签在左（窄的时候在上），输入框和旁边的按钮，下面一行提示或错误
  field(view, label, input, side, hint, ...after) {
    const E = (...a) => this.E(view, ...a);
    const id = "rc-s-f-" + (view._fid = (view._fid || 0) + 1);
    input.id = id;
    const err = E("div", { class: "rc-s-ferr", role: "alert", hidden: true, id: id + "-e" });
    const h = E("div", { class: "rc-s-fh", text: hint || "", hidden: !hint });
    const f = E("div", { class: "rc-s-f" }, E("label", { class: "rc-s-fl", for: id, text: label }), E("div", { class: "rc-s-fc" }, E("div", { class: "rc-s-fi" }, input._box || input, side || null), h, err, ...after));
    input._err = err;
    input._hint = h;
    input._f = f;
    return f;
  },
  input(view, cls, attrs) {
    return this.E(view, "input", { class: "rc-input rc-s-in " + cls, spellcheck: "false", autocomplete: "off", ...attrs });
  },
  ferr(input, msg) {
    if (!input || !input._err) return;
    RCView.txt(input._err, msg || "");
    RCView.hide(input._err, !msg);
    RCView.attr(input, "aria-invalid", msg ? "true" : null);
    RCView.attr(input, "aria-describedby", msg ? input._err.id : null);
  },
  // 编辑区里按钮上方的结果：ok | err | run | info；lines 是一行或两行；ai 是 AI 真写的那几个字（墨水蓝）
  res(view, box, kind, lines, extra) {
    if (!box) return;
    box.className = "rc-s-res" + (kind ? " " + kind : "");
    if (!lines || !lines.length) {
      box.replaceChildren();
      RCView.hide(box, true);
      return;
    }
    const E = (...a) => this.E(view, ...a);
    const k = { ok: "check", err: "alert", run: "arc", warn: "warn" }[kind];
    box.replaceChildren(
      k ? this.icon(view, k, "rc-s-resi") : E("span", { class: "rc-s-resi none" }),
      E("div", { class: "rc-s-rest" }, ...lines.map((l, i) => (typeof l === "string" ? E("div", { class: i ? "rc-s-res2" : "rc-s-res1", text: l }) : l)), extra || null)
    );
    RCView.hide(box, false);
  },
  // 原位确认：把按钮行换成一句话 + 取消 / 确认
  confirm(view, bar, text, yes, fn, busy) {
    const E = (...a) => this.E(view, ...a);
    const prev = view.doc.activeElement;
    const keep = [...bar.childNodes];
    const esc = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        back(true);
      }
    };
    const back = (refocus) => {
      bar.removeEventListener("keydown", esc);
      bar._cancel = null;
      bar.replaceChildren(...keep);
      if (refocus && prev && prev.isConnected && !prev.disabled) prev.focus();
    };
    bar._cancel = () => back(false);
    const no = RCView.btn(view.doc, { kind: "ghost", cls: "rc-s-no", text: "取消", onclick: () => back(true) });
    const ok = RCView.btn(view.doc, { cls: "rc-s-yes-danger", text: yes, onclick: async () => {
      back(false);
      if (busy && busy()) return; // 正在测试：不做（测完再说）
      await fn();
    } });
    bar.replaceChildren(E("span", { class: "rc-s-cft", text }), E("span", { class: "rc-grow" }), no, ok);
    bar.addEventListener("keydown", esc);
    no.focus(); // 光标先在“取消”：连按 Enter 不会误删
  },

  /* ---------- 整页 ---------- */
  // 关掉设置窗口以后，已经排进队的保存仍会做完，换版本也要等它。
  _saving: 0,
  async commit(fn) {
    this._saving++;
    try {
      return await RCAI.commit(fn);
    } finally {
      this._saving--;
    }
  },
  busy() {
    if (this._saving) return "正在保存设置";
    if (typeof RCPane === "undefined") return "";
    for (const view of RCPane.views) {
      const s = view.s;
      if (view.dead || !s) continue;
      const host = view.doc.getElementById("rc-prefs-body");
      if (!host?.isConnected) continue;
      if (Object.values(s.run).some(Boolean) || s.pick?.btn.disabled || s.vPick?.btn.disabled) return "正在测试或保存设置";
      if (this.dirtyText(view) || (s.vModel && this.dirtyVision(view)) || s.mToken?.fresh() ||
          (s.tpEd && !s.tpEd.hidden && s.tpIn.value.trim() !== ReadingCard.topic())) return "设置页有未保存的内容";
      const a = view.doc.activeElement;
      if (a && host.contains(a) && /^(input|textarea)$/.test(a.localName)) return "正在填写设置";
    }
    return "";
  },
  build(view, host) {
    const E = (...a) => this.E(view, ...a);
    view.s = { open: null, run: {}, seq: { text: 0, vision: 0 }, tok: false, keyText: undefined, keyV: undefined, keyL: undefined, loaded: false }; // undefined：还没读到
    host.classList.add("main-section");
    // 只换我们自己的几节，Zotero 插的 h1 留着
    for (const n of [...host.children]) if (n.tagName && n.tagName.toLowerCase() !== "h1") n.remove();
    host.append(...[this.secAI(view), this.secListen(view), this.secAppearance(view), this.secCard(view), this.secUpdate(view), this.secAbout(view)].filter(Boolean));
    RCView.bindTips(view, host);
    const refresh = () => this.paintAppearance(view);
    RCTheme.attach(host, refresh);
    RCTheme.attach(view.s.show, refresh, true);
    RCMotion.attach(host, refresh);
    for (const el of host.querySelectorAll(".rc-live, .rc-s-st, .rc-s-res")) RCMotion.watch(el);
    RCMotion.watch(view.s.show.querySelector(".rc-s-preview-a i"));
    RCMotion.watchOrb(host, view.s.orbPreview, view.s.orbPreview.firstElementChild);
    const h1 = host.querySelector(":scope > h1");
    if (h1 && !h1.querySelector(".rc-s-logo")) {
      h1.classList.add("rc-s-h1");
      h1.prepend(this.E(view, "img", { class: "rc-s-logo", src: "chrome://readingcard/content/icons/rc-mark.svg", alt: "" }));
    }
    const win = view.doc.defaultView;
    // 别处改了（卡片菜单换了交给 AI 的方式、研究题目……）：回到这个窗口时重画
    // 连接在卡片里换过了：这一页没有改到一半的字，就跟着换成新的
    // 声音、听写在侧栏里换过了：展开着的那一块也照新的摆
    const heard = () => (view.s.rVoice ? { voice: RCListen.voiceMark(), script: RCListen.earMark() } : {});
    let was = heard();
    const onBlur = () => (was = heard()), onFocus = (e) => {
      if (view.dead) return;
      if (view.s.base && view.s.rev !== RCAI.trev() && view.s.form === this.formKey(view)) this.fillText(view), this.fillVision(view);
      if (e) { // 真的是回到这个窗口。这一页里正填着时叫的刷新，不动那一块
        const k = view.s.open;
        if (was[k] !== heard()[k]) this.fillListen(view, k);
        onBlur();
      }
      this.paint(view, true);
    };
    view.s.refresh = onFocus;
    win.addEventListener("focus", onFocus);
    win.addEventListener("blur", onBlur);
    win.addEventListener("unload", () => (win.removeEventListener("focus", onFocus), win.removeEventListener("blur", onBlur)), { once: true });
    if (RCAI.cfg().ok) ReadingCard.setPref("ai.ever", true); // 1.5.1 升级上来、已经连着的：也算“连上过”
    this.fillText(view);
    this.fillVision(view);
    this.paint(view, true);
    // 第一次用（文字模型从来没连上过）：默认展开文字模型。只在这一页就是正在看的那一页、没在搜索时把光标放进去（悬停预加载、搜索时不抢焦点）
    const doc = view.doc;
    const sf = doc.getElementById("prefs-search");
    const nav = doc.getElementById("prefs-navigation");
    const here = !nav || !nav.value || nav.value === (RCPane.paneID || RCPane.ID);
    if (!RCAI.cfg().ok) this.openEd(view, "text", here && !(sf && sf.value.trim()));
    // Zotero 设置的搜索：搜到的字在收着的编辑区里时，先展开（Zotero 只搜看得见的字）；清空搜索时恢复原样
    if (sf) {
      const onSearch = () => !view.dead && this.onSearch(view, sf.value.trim());
      sf.addEventListener("command", onSearch);
      sf.addEventListener("input", onSearch);
      win.addEventListener("unload", () => (sf.removeEventListener("command", onSearch), sf.removeEventListener("input", onSearch)), { once: true });
      if (sf.value.trim()) onSearch();
    }
  },
  onSearch(view, term) {
    const s = view.s;
    const has = (el) => !!el && ((el.dataset?.words || "") + el.textContent).toLowerCase().includes(term.toLowerCase()); // 听读那两块展开时才画，先按 data-words 找
    if (!term) {
      const k = s._beforeSearch;
      if (!k) return;
      s._beforeSearch = null;
      this.openEd(view, k.open, false);
      this.adv(view, k.adv);
      this.openTarget(view, k.tg);
      return;
    }
    if (!s._beforeSearch) s._beforeSearch = { open: s.open, adv: !s.adv.hidden, tg: !s.tgList.hidden };
    const role = has(s.edText) ? "text" : has(s.edVision) ? "vision" : has(s.edTable) ? "table" : has(s.edVoice) ? "voice" : has(s.edFace) ? "face" : has(s.edScript) ? "script" : null;
    if (role === "text" && has(s.adv)) this.adv(view, true); // 先摊开里面的，外面一次长到位
    if (role && s.open !== role) this.openEd(view, role, false);
    if (has(s.tgList)) this.openTarget(view, true);
  },
  // 重画总览和各行（refresh：再读一次密码库里有没有密钥、令牌）
  async paint(view, refresh) {
    if (view.dead) return;
    if (refresh) {
      const pseq = (view.s.pseq = (view.s.pseq || 0) + 1);
      const c = RCAI.cfg();
      const vb = RCFig.vbase ? RCFig.vbase() : "";
      const voice = view.s.rVoice ? Promise.all([RCListen.usable().catch(() => false), RCListen.earKind().catch(() => "sys")]) : null; // 朗读桥没开时要等两秒才知道，下面几行不等它
      const [a, b, t] = await Promise.allSettled([c.base ? RCAI.key(c.base) : "", vb ? RCAI.key(vb, "v") : "", typeof RCMinerU !== "undefined" ? RCMinerU.token() : ""]);
      if (view.dead || pseq !== view.s.pseq) return; // 后面又刷新过：这次的结果过期了
      // 存着的放进格子里，显示成圆点。正在填新的、地址已经改成别的，就不动
      const show = (input, r, here) => { if (r.status === "fulfilled" && here && !input.fresh() && input._kept !== (r.value || "")) input.keep(r.value); };
      show(view.s.key, a, this.norm(view.s.base.value) === this.norm(c.base));
      show(view.s.vKey, b, !vb || this.norm(view.s.vBase.value) === this.norm(vb)); // 没有“另一个服务”了，它的密钥也删了：不再显示
      show(view.s.mToken, t, true);
      view.s.keyText = a.status === "fulfilled" ? !!a.value : null;
      view.s.keyV = b.status === "fulfilled" ? !!b.value : null;
      voice?.then(([on, ear]) => {
        if (view.dead || pseq !== view.s.pseq) return;
        Object.assign(view.s, { keyL: !!on, ear });
        this.paintRows(view);
      });
      view.s.tokErr = t.status !== "fulfilled";
      if (!view.s.tokErr) view.s.tok = !!t.value;
      view.s.loaded = true;
      this.paintTable(view);
      if (view.s.vShared) this.paintVisionMode(view);
    }
    this.paintRows(view);
    if (view.s.vAuto) {
      const on = ReadingCard.pref("fig.autoRead", false);
      view.s.vAuto._set(on);
      view.s.vAuto.disabled = !on && !RCFig.ready();
      const host = RCAI.host(RCFig.snap().base);
      RCView.txt(view.s.vAutoRow._d, RCFig.ready()
        ? `开启后，框选的图片会直接发给 ${host || RCFig.vmodel()}，按用量收费。换服务后会重新确认。`
        : "先连上看图模型，再开启自动读图。");
    }
    this.paintCard(view);
    this.paintUpdate(view);
  },

  /* ---------- 第一节：AI 与模型 ---------- */
  // 一行：做什么、现在用什么、能不能用。点一下在下面展开它的编辑区
  mrow(view, role, name, does) {
    const E = (...a) => this.E(view, ...a);
    const b = E("button", { type: "button", class: "rc-s-mrow", "data-role": role, "aria-expanded": "false" });
    b._v1 = E("span", { class: "rc-s-mv1" });
    b._v2 = E("span", { class: "rc-s-mv2" });
    b._st = E("span", { class: "rc-s-st" });
    b._act = E("span", { class: "rc-s-act" }, (b._actT = E("span")), this.icon(view, "chevron", "rc-s-chev"));
    b.append(
      E("span", { class: "rc-s-mrole" }, E("span", { class: "rc-s-mname", text: name }), E("span", { class: "rc-s-mdo", text: does })),
      E("span", { class: "rc-s-mval" }, b._v1, b._v2),
      b._st,
      b._act
    );
    b.addEventListener("click", () => this.openEd(view, view.s.open === role ? null : role, true));
    return b;
  },
  secAI(view) {
    const E = (...a) => this.E(view, ...a);
    const s = view.s;
    s.rText = this.mrow(view, "text", "文字模型", "核对、导读、追问");
    s.rVision = this.mrow(view, "vision", "看图模型", "读图、译图里的字");
    s.rTable = this.mrow(view, "table", "核对数字", "可选");
    s.edText = this.edText(view);
    s.edVision = this.edVision(view);
    s.edTable = this.edTable(view);
    s.group = E("div", { class: "rc-s-group rc-s-models" }, s.rText, s.edText, s.rVision, s.edVision, s.rTable, s.edTable);
    return this.sec(view, "rc-s-aisec", "AI 与模型", "API,密钥,key,接口,中转站,OpenAI,服务地址,模型,文字模型,看图模型,图表,翻译,翻译成,目标语言,语言,language,温度,最长回复,附加参数,更多设置,思考,关掉思考,另一个服务,带入,Translate,MinerU,令牌,token,表格,核对数字", s.group);
  },
  slide: (el, h) => RCView.slide({ motion: RCMotion }, el, h),
  // 展开哪一个编辑区（同一时间只展开一个）；focus：要不要把光标放进第一格
  openEd(view, role, focus) {
    const s = view.s;
    s.open = role;
    let grow = null;
    for (const x of [s.key, s.vKey, s.mToken]) x.shut(); // 收起来的时候眼睛闭上
    if (typeof RCListen !== "undefined") RCListen.quiet(); // 换到别的一块，试听就停
    for (const [r, row, ed] of [["text", s.rText, s.edText], ["vision", s.rVision, s.edVision], ["table", s.rTable, s.edTable], ["voice", s.rVoice, s.edVoice], ["face", s.rFace, s.edFace], ["script", s.rScript, s.edScript]]) {
      if (!row) continue;
      const on = r === role;
      row.setAttribute("aria-expanded", String(on));
      row.classList.toggle("on", on);
      if (!on) this.slide(ed, true);
      else if (ed.hidden) grow = ed;
      RCView.hide(ed, !on);
    }
    this.paintRows(view);
    if (role === "vision") this.paintVisionMode(view);
    const ours = ["voice", "face", "script"].includes(role);
    if (ours) this.fillListen(view, role);
    if (grow) RCMotion.unfold(grow);
    if (ours) return;
    if (focus && role) {
      const el = { text: s.base.value ? (s.key.value ? s.model : s.key) : s.base, vision: s.vModel, table: s.mToken }[role];
      view.doc.defaultView.setTimeout(() => !view.dead && el && el.focus(), 60);
    }
  },
  // 总览三行
  paintRows(view) {
    const s = view.s;
    if (!s.rText) return;
    const c = RCAI.cfg();
    // 文字模型
    const tr = s.run.text;
    const dirtyT = this.dirtyText(view);
    RCView.txt(s.rText._v1, c.ok || c.model ? c.model || "—" : "添加你的 AI 服务");
    RCView.txt(s.rText._v2, c.base ? this.host(c.base) : "OpenAI 兼容接口，中转站或官方的都行");
    if (tr) this.st(view, s.rText._st, "run", "测试中");
    else if (c.ok && s.keyText === false) this.st(view, s.rText._st, "warn", "需要密钥");
    else if (c.ok && s.loaded && s.keyText === null) this.st(view, s.rText._st, "warn", "读不到密钥");
    else if (c.ok) this.st(view, s.rText._st, "ok", "已连接");
    else if (s.failText) this.st(view, s.rText._st, "err", "连接失败");
    else if (dirtyT) this.st(view, s.rText._st, "edit", "未保存");
    else this.st(view, s.rText._st, "off", "未连接");
    RCView.txt(s.rText._actT, s.open === "text" ? "收起" : c.ok ? "修改" : "设置");
    s.rText._v1.classList.toggle("none", !(c.ok || c.model));
    // 看图模型
    const vm = RCFig.vmodel();
    const vb = RCFig.vbase();
    RCView.txt(s.rVision._v1, vm || "选一个能看图的模型");
    RCView.txt(s.rVision._v2, (vb ? this.host(vb) : "同一个服务") + " · 译成" + RCFig.langInfo().ui);
    if (s.run.vision) this.st(view, s.rVision._st, "run", "测试中");
    else if (!vm) this.st(view, s.rVision._st, "off", "未设置");
    else if (vb && (s.keyV === false || ReadingCard.pref("ai.vok", false) !== true)) this.st(view, s.rVision._st, "warn", "需要密钥");
    else if (vb && s.loaded && s.keyV === null) this.st(view, s.rVision._st, "warn", "读不到密钥");
    else if (!vb && (!RCAI.ready() || s.keyText === false || (s.loaded && s.keyText === null))) this.st(view, s.rVision._st, "warn", "等文字模型");
    else if (ReadingCard.pref("ai.vstale", false) === true) this.st(view, s.rVision._st, "warn", "待重测");
    else this.st(view, s.rVision._st, "ok", "能看图");
    RCView.txt(s.rVision._actT, s.open === "vision" ? "收起" : vm ? "修改" : "设置");
    s.rVision._v1.classList.toggle("none", !vm);
    // 表格核对
    RCView.txt(s.rTable._v1, "MinerU");
    RCView.txt(s.rTable._v2, "表格上点“核对数字”才用");
    if (s.tokErr) this.st(view, s.rTable._st, "warn", "读不到令牌");
    else if (!s.tok) this.st(view, s.rTable._st, "off", "未设置");
    else if (s.rVision._st.dataset.st !== "ok") this.st(view, s.rTable._st, "warn", "等看图模型");
    else this.st(view, s.rTable._st, "ok", "能核对");
    RCView.txt(s.rTable._actT, s.open === "table" ? "收起" : s.tok ? "修改" : "设置");
    s.rTable._v1.classList.toggle("none", !s.tok);
    if (!s.rVoice) return;
    // 听读
    const T = RCListen.tts(), G = RCListen.ENGINES[T.k], own = RCListen.pref("model") || c.model;
    RCView.txt(s.rVoice._v1, [G.name, (G.VOICES[T.a] || RCListen.mine()[T.a])?.[0]].filter(Boolean).join(" · "));
    RCView.txt(s.rVoice._v2, { bridge: "免费，经本机的朗读桥", free: "免费，装在这台电脑上" }[T.k] || this.host(T.base));
    if (s.keyL === undefined) this.st(view, s.rVoice._st, "run", "检查中");
    else if (!s.keyL) this.st(view, s.rVoice._st, "warn", G.page ? "需要密钥" : T.k === "free" ? "还没下载" : "先选朗读桥");
    else this.st(view, s.rVoice._st, "ok", "能念");
    RCView.txt(s.rVoice._actT, s.open === "voice" ? "收起" : "修改");
    RCView.txt(s.rFace._v1, RCListen.LOOKS[RCListen.lookKey()]?.name || "");
    RCView.txt(s.rFace._v2, `浮窗：${RCListen.BARKINDS[RCListen.barKind()][0]}，${RCListen.capWay()[0]}`);
    RCView.txt(s.rFace._actT, s.open === "face" ? "收起" : "修改");
    RCView.txt(s.rScript._v1, own || "用文字模型");
    RCView.txt(s.rScript._v2, { free: "离线听写", bridge: "朗读桥听写", sys: "电脑自带的语音输入" }[s.ear] || (RCListen.ENGINES[s.ear] ? RCListen.ENGINES[s.ear].name + "听写" : ""));
    if (RCAI.ready()) this.st(view, s.rScript._st, "ok", "能写稿");
    else this.st(view, s.rScript._st, "warn", "等文字模型");
    RCView.txt(s.rScript._actT, s.open === "script" ? "收起" : "修改");
    s.rScript._v1.classList.toggle("none", !own);
  },

  /* ---- 听读：声音，写稿和麦克风。格子和条目栏里的“听读”是同一套（listen-voice.js、listen-ui.js） ---- */
  secListen(view) {
    if (typeof RCListen === "undefined") return null;
    const E = (...a) => this.E(view, ...a), s = view.s, ed = (role, words) => E("div", { class: "rc-s-ed", "data-for": role, "data-words": words, hidden: true });
    s.rVoice = this.mrow(view, "voice", "声音", "念稿子、念回答");
    s.edVoice = ed("voice", "声音,音色,语音,朗读,朗读桥,真人,试听,主讲,语气,MOSS,DeepSeek,海星,暗潮,Qwen,OpenRouter,阿里,百炼,豆包,火山,谷歌,Gemini,离线,微软,Emma,Brian,晓晓,云希,");
    s.rScript = this.mrow(view, "script", "写稿和说话提问", "模型、提示词、听写");
    s.edScript = ed("script", "写稿,听读稿,提示词,麦克风,听写,朗读桥,存在本机的声音,清空,");
    return this.sec(view, "rc-s-listensec", "听读", "听读,声音,音色,语音,朗读,播客,双人导读,试听,MOSS,DeepSeek,海星,暗潮,Qwen,OpenRouter,阿里,豆包,谷歌,离线,微软,写稿,提示词,麦克风,听写,朗读桥,密钥", E("div", { class: "rc-s-group rc-s-models" }, s.rVoice, s.edVoice, s.rScript, s.edScript));
  },
  // 听读的样子也归外观管：背景、字体、强调色、动效两边共用，播放台穿哪一套、浮窗用哪一种在这里另挑
  faceGroup(view) {
    if (typeof RCListen === "undefined") return null;
    const E = (...a) => this.E(view, ...a), s = view.s;
    s.rFace = this.mrow(view, "face", "听读的样子", "播放台、论文上的浮窗");
    s.edFace = E("div", { class: "rc-s-ed", "data-for": "face", "data-words": "听读的样子,主题,皮肤,边光,流光,像素潮,落点,字纹,星盘,浮窗,细条,卡片,字幕条,飞点,粒子,快慢,", hidden: true });
    return E("div", { class: "rc-s-group rc-s-models" }, s.rFace, s.edFace);
  },
  fillListen(view, role) {
    const s = view.s, voice = role === "voice", ed = voice ? s.edVoice : role === "face" ? s.edFace : s.edScript, line = (ed._say ||= RCListen.sayer(this.E(view, "p", { class: "rl-say", role: "status" })));
    const say = Object.assign((text, kind) => { line(text, kind); if (!view.dead && kind !== "run") this.paint(view, true); }, { el: line.el });
    Object.defineProperty(say, "by", { get: () => line.by });
    line("");
    ed.replaceChildren(...(voice ? RCListen.voiceForm(view.doc, { S: (ed._S ||= {}), say, redraw: () => { const said = [line.el.textContent, line.el.dataset.k], { by } = line; RCListen.morph(ed, () => { this.fillListen(view, role); if (by === RCListen.engine()) line(...said); }); this.paint(view, true); } /* 正在合成、哪里没接通：重画以后还留着；是上一家的话就不留 */ }) : role === "face" ? RCListen.faceForm(view.doc) : RCListen.moreForm(view.doc, say)), line.el);
  },

  /* ---- 文字模型的编辑区 ---- */
  edText(view) {
    const E = (...a) => this.E(view, ...a);
    const B = (o) => RCView.btn(view.doc, o);
    const s = view.s;
    s.base = this.input(view, "rc-s-base", { type: "url", placeholder: "https://api.example.com/v1" });
    s.key = this.input(view, "rc-s-key", { type: "password", placeholder: "粘贴服务给你的密钥" });
    s.model = this.input(view, "rc-s-model", { type: "text", placeholder: "例如 deepseek-v4.1-flash", role: "combobox", "aria-autocomplete": "list", "aria-expanded": "false" });
    s.temp = this.input(view, "rc-s-temp", { type: "text", inputmode: "decimal", placeholder: "留空，不发" });
    s.max = this.input(view, "rc-s-max", { type: "text", inputmode: "numeric", placeholder: "8192" });
    s.extra = E("textarea", { class: "rc-input rc-s-in rc-s-extra", rows: 3, spellcheck: "false", placeholder: '例如 {"thinking":{"type":"disabled"}}' });
    RCView.secret(view.doc, s.key);
    s.pick = this.picker(view, s.model, "text");
    s.from = B({ kind: "ghost", cls: "rc-s-from", icon: "import", text: "从 Translate for Zotero 带入", hidden: true, title: "带入它的自定义接口：地址、模型和附加参数（密钥要你自己填一次）", onclick: () => this.fromTranslate(view) });
    s.advBtn = E("button", { type: "button", class: "rc-s-adv-b", "aria-expanded": "false" }, this.icon(view, "chevron", "rc-s-chev"), E("span", { text: "更多设置" }), (s.advMark = E("span", { class: "rc-s-adv-m", text: "已自定义", hidden: true })));
    s.adv = E(
      "div",
      { class: "rc-s-adv", hidden: true },
      this.field(view, "温度", s.temp, null, "留空就不发这个参数。"),
      this.field(view, "最长回复", s.max, null, "一次最多写多少 token，默认 8192。"),
      this.field(view, "附加参数", s.extra, null, "JSON，合进每次文字请求，例如关掉思考。改不了模型名和消息。")
    );
    s.advBtn.addEventListener("click", () => this.adv(view, s.adv.hidden));
    s.tRes = E("div", { class: "rc-s-res", role: "status", "aria-live": "polite", hidden: true });
    s.tOff = B({ kind: "ghost", cls: "rc-s-off", text: "断开", hidden: true, onclick: () => {
        s._discAt = s._shownBase || this.norm(RCAI.cfg().base);
        s._discRev = RCAI.trev();
        if (this.norm(RCAI.cfg().base) !== s._discAt) return this.movedElsewhere(view);
        this.confirm(view, s.tBar, ReadingCard.aiTarget() === "api" ? "断开后会删掉这个服务的密钥，交给 AI 换回复制给网页 AI。" : "断开后会删掉这个服务的密钥。", "断开", () => this.disconnect(view), () => s.run.text || s.run.disc);
      } });
    s.tYes = B({ kind: "primary", cls: "rc-s-yes", text: "测试并保存", shortcut: "Enter", onclick: () => this.testText(view) });
    s.tBar = E("div", { class: "rc-s-bar" }, s.tOff, E("span", { class: "rc-grow" }), s.tYes);
    for (const x of [s.base, s.key, s.model, s.temp, s.max, s.extra]) {
      x.addEventListener("input", () => {
        this.ferr(x, "");
        s.failText = false;
        this.draftNote(view);
        this.paintTextBtn(view);
        this.paintRows(view);
      });
      if (x !== s.extra)
        x.addEventListener("keydown", (e) => {
          if (e.key === "Enter" && !e.isComposing && !(x === s.model && s.pick.open())) {
            e.preventDefault();
            this.testText(view);
          }
        });
    }
    // 换了服务地址：刚填的密钥清掉（不能把 A 的密钥发给 B），上一个服务的模型列表作废
    s.base.addEventListener("input", () => this.baseChanged(view));
    s.key.addEventListener("input", () => s.pick.reset());
    this.early(s.key, s.base);
    const ed = E(
      "div",
      { class: "rc-s-ed", "data-for": "text", hidden: true },
      E("div", { class: "rc-s-edh", hidden: true }, (s.fromSay = E("span", { class: "rc-s-fh", text: "在 Translate for Zotero 里填过自定义接口：" })), s.from),
      this.field(view, "服务地址", s.base, null, ""),
      this.field(view, "密钥", s.key),
      this.field(view, "文字模型", s.model, s.pick.btn),
      s.pick.box,
      s.advBtn,
      s.adv,
      E("div", { class: "rc-s-note" }, E("div", { text: "密钥存在 Zotero 的密码库里，不写进设置文件。" }), (s.recipient = E("div", { class: "rc-s-recipient" }))),
      s.tRes,
      s.tBar
    );
    return ed;
  },
  adv(view, open) {
    const s = view.s;
    this.slide(s.adv, !open);
    s.advBtn.setAttribute("aria-expanded", String(!!open));
    s.advBtn.classList.toggle("open", !!open);
  },
  // 服务地址变了（规范形不一样了）：清掉刚填的密钥，按新地址说密钥存没存
  textRecipient(s) {
    const host = this.host(s.base.value);
    RCView.txt(s.recipient, host ? `连接后，论文正文和你的卡会发给 ${host}。` : "填好服务地址后，这里会显示谁会收到论文和卡片。");
  },
  baseChanged(view) {
    const s = view.s;
    this.textRecipient(s);
    const n = this.norm(s.base.value);
    if (n === s._baseN) return;
    s._baseN = n;
    s.pick.reset();
    if (!s.key._early) this.recall(view, s.key, s.base);
  },
  // 地址还空着就先贴了密钥：填地址的这一回留着它。地址填好、离开那一格以后，再改地址就照旧收走
  early(key, base) {
    key.addEventListener("input", () => { if (!this.norm(base.value)) key._early = !!key.value.trim(); });
    base.addEventListener("change", () => { if (this.norm(base.value)) key._early = false; });
  },
  // 换了服务地址：格子里那把先拿走（不能把 A 的密钥发给 B）。新地址以前存过，就把它自己的放回来
  recall(view, input, at, slot) {
    const n = this.norm(at.value);
    input.keep("");
    if (n) RCAI.key(at.value, slot).then((k) => { if (!view.dead && k && this.norm(at.value) === n && !input.value) input.keep(k); }, () => {});
  },
  // 已经连上、又改了东西：按钮上方写一句（测通过才换上，现在还在用原来的）
  draftNote(view) {
    const s = view.s;
    if (s.run.text) return;
    const c = RCAI.cfg();
    if (c.ok && this.dirtyText(view)) this.res(view, s.tRes, "info", [`有改动还没测试。测试通过才换上，现在还在用 ${c.model}。`]);
    else this.res(view, s.tRes, "", []);
  },
  fillText(view) {
    const s = view.s;
    const c = RCAI.cfg();
    s._baseN = this.norm(c.base);
    s._shownBase = s._baseN; // 这一页展示的服务（断开时核对的就是它）
    for (const x of [s.base, s.key, s.model, s.temp, s.max, s.extra]) this.ferr(x, ""); // 旧的错误提示不留
    s.base.value = c.base;
    this.textRecipient(s);
    s.model.value = c.model;
    s.temp.value = c.temp;
    s.max.value = c.base && c.max !== 8192 ? String(c.max) : "";
    s.extra.value = c.extraText;
    s.key.keep(""); // 存着的由 paint 读回来
    s.key._early = false;
    s.rev = RCAI.trev();
    s.form = this.formKey(view);
    RCView.hide(s.base._hint, !!c.base);
    RCView.txt(s.base._hint, "OpenAI 兼容接口。只填域名会补上 /v1。");
    const custom = !!(c.temp || c.extraText || (c.base && c.max !== 8192));
    RCView.hide(s.advMark, !custom);
    this.adv(view, false);
    RCView.hide(s.from, !!c.base || !RCAI.fromTranslate());
    RCView.hide(s.from.parentNode, s.from.hidden);
    RCView.hide(s.tOff, !c.ok);
    this.paintTextBtn(view);
  },
  readText(view) {
    const s = view.s;
    const extraText = s.extra.value.trim();
    let extra = {};
    try {
      extra = extraText ? JSON.parse(extraText) : {};
      if (!extra || typeof extra !== "object" || Array.isArray(extra)) extra = null;
    } catch (e) {
      extra = null;
    }
    const m = s.max.value.trim();
    return { base: s.base.value.trim(), model: s.model.value.trim(), temp: s.temp.value.trim(), max: m ? Number(m) : 8192, maxText: m, extraText, extra };
  },
  formKey: (view) => JSON.stringify(["base", "model", "temp", "max", "extra"].map((k) => view.s[k].value).concat(view.s.key.fresh())),
  dirtyText(view) {
    const s = view.s;
    if (!s.base) return false;
    const c = RCAI.cfg();
    const d = this.readText(view);
    return !!(s.key.fresh() || d.base !== c.base || d.model !== c.model || d.temp !== c.temp || d.extraText !== c.extraText || (d.maxText ? d.max : 8192) !== c.max);
  },
  paintTextBtn(view) {
    const s = view.s;
    const c = RCAI.cfg();
    const dirty = this.dirtyText(view) || !c.ok;
    s.tYes.classList.toggle("rc-primary", dirty);
    RCView.txt(s.tYes._label, s.run.text ? "测试中…" : dirty ? "测试并保存" : "重新测试");
  },
  fromTranslate(view) {
    const s = view.s;
    const t = RCAI.fromTranslate();
    if (!t) return;
    s.base.value = t.base;
    s.model.value = t.model;
    if (t.extra) {
      s.extra.value = t.extra;
      this.adv(view, true);
    }
    RCView.hide(s.from, true);
    RCView.hide(s.from.parentNode, true);
    this.baseChanged(view);
    s.key._early = false; // 先贴的密钥跟着这个地址；以后再换地址，照旧拿走
    this.res(view, s.tRes, "info", [t.extra ? "带入了地址、模型和附加参数。密钥要你自己填一次。" : "带入了地址和模型。密钥要你自己填一次。"]);
    this.paintTextBtn(view);
    this.paintRows(view);
    s.key.focus();
  },
  // 错误挂在哪一格：密钥、地址、模型、温度、附加参数；别的（网络、服务忙、超时……）放在按钮上方
  errField(view, kind) {
    const s = view.s;
    return { auth: s.key, nokey: s.key, addr: s.base, path: s.base, model: s.model, ctx: s.model, temp: s.temp, extra: s.extra }[kind] || null;
  },
  textSaved(first) {
    // 断开过又接上，恢复原来的方式。断开期间自己换过的，就按自己选的。
    if (first) {
      const before = String(ReadingCard.pref("ai.tgBefore", "") || "");
      if (before) ReadingCard.setAITarget(before);
      else if (ReadingCard.pref("ai.ever", false) !== true) ReadingCard.setAITarget("api");
      ReadingCard.setPref("ai.tgBefore", "");
    }
    ReadingCard.setPref("ai.ever", true);
    ReadingCard.eachView((v) => RCChat.paintConnBtn(v));
  },
  async testText(view) {
    const s = view.s;
    if (s.run.text || s.run.disc) return;
    if (s.tBar._cancel) s.tBar._cancel();
    const d = this.readText(view);
    for (const x of [s.base, s.key, s.model, s.temp, s.max, s.extra]) this.ferr(x, "");
    const was = RCAI.cfg();
    const rev = RCAI.trev();
    const fail = (input, msg) => {
      if (input) {
        if (input === s.temp || input === s.max || input === s.extra) this.adv(view, true);
        this.ferr(input, msg);
        if (s.run.text) s._focusT = input; // 测试中：解锁以后再放光标
        else input.focus();
        this.res(view, s.tRes, "", []);
      } else this.res(view, s.tRes, "err", [msg].concat(was.ok ? [`新设置没通过测试，仍在用 ${was.model}。`] : []));
    };
    if (!RCAI.url(d.base, "chat")) return fail(s.base, "填上服务地址，例如 https://api.example.com/v1。");
    if (!d.model) return fail(s.model, "填上模型名，或者点“选择模型”。");
    if (d.temp && !(isFinite(Number(d.temp)) && Number(d.temp) >= 0 && Number(d.temp) <= 2)) return fail(s.temp, "温度填一个 0 到 2 之间的数，例如 0.3；或者留空。");
    if (d.maxText && !(Number.isSafeInteger(d.max) && d.max >= 256)) return fail(s.max, "填一个不小于 256 的整数。");
    if (d.extraText && !d.extra) return fail(s.extra, "附加参数不是合法的 JSON，看看引号和括号。");
    if (d.extra && d.temp && "temperature" in d.extra) return fail(s.extra, "附加参数里也写了 temperature，和上面的“温度”重复了，留一处就好。");
    if (d.extra && d.maxText && "max_tokens" in d.extra) return fail(s.extra, "附加参数里也写了 max_tokens，和上面的“最长回复”重复了，留一处就好。");
    const seq = ++s.seq.text;
    const live = () => !view.dead && seq === s.seq.text;
    const locks = [s.base, s.key, s.model, s.temp, s.max, s.extra, s.tOff, s.from, s.pick.btn];
    s.run.text = true;
    this.paintTextBtn(view);
    this.paintRows(view);
    s.tYes.disabled = true;
    s.pick.reset(); // 还在路上的模型列表作废（先作废再锁：作废会把按钮放开）
    this.lock(view, locks, true);
    this.res(view, s.tRes, "run", ["正在发一句很短的话试试…"]);
    s.edText.classList.add("run");
    try {
      s.key._early = false; // 要发给这一家了，就是它的
      // 没填新的，就用这个地址自己存着的那把
      const key = s.key.fresh() || (await RCAI.key(d.base).catch(() => ""));
      if (!live()) return;
      if (RCAI.trev() !== rev) return this.res(view, s.tRes, "err", ["连接刚在别处改过，请重新测试。"]);
      if (!key) return fail(s.key, this.norm(d.base) === this.norm(was.base) ? "填上这个服务的密钥。" : "换了服务地址，要填这个服务的密钥。");
      const c = { base: d.base, model: d.model, temp: d.temp, max: d.max, extraText: d.extraText, extra: d.extra || {}, ok: false };
      const r = await RCAI.test(c, key);
      if (!live()) return; // 测试时点了断开、或者关了窗口：作废，不提交
      // 从这里开始是提交（排在设置的提交队里）：密钥和设置一起存好，这时关了窗口也做完（只是不再更新界面）
      const saved = await this.commit(async () => {
        if (seq !== s.seq.text) return "gone";
        if (RCAI.trev() !== rev) return "moved"; // 别处断开或重连过，旧测试不能覆盖新连接
        try {
          await RCAI.setKey(d.base, key);
        } catch (e) {
          return "key";
        }
        RCAI.save({ ...c, ok: true });
        return "ok";
      });
      if (saved === "ok") s._shownBase = this.norm(d.base);
      if (saved === "gone") return;
      if (saved === "moved") return view.dead || this.res(view, s.tRes, "err", ["连接刚在别处改过，请重新测试。"]);
      if (saved === "key") return view.dead || fail(s.key, "测试通过了，但密钥没能存进密码库。再试一次。");
      const first = !was.ok;
      this.textSaved(first);
      if (view.dead) return;
      s.failText = false;
      this.paint(view, true); // 在路上的那次刷新作废，重新读一遍
      s.key.keep(key);
      s.key.shut();
      s.keyText = true;
      RCView.hide(s.tOff, false);
      RCView.hide(s.base._hint, true);
      const sec = (r.ms / 1000).toFixed(1);
      const reply = this.E(view, "div", { class: "rc-s-res1" }, `连上了 · ${sec} 秒 · 回复“`, this.E(view, "span", { class: "rc-s-ai", text: r.text || "（空）" }), "”");
      const lines = [reply];
      let more = null;
      if (r.thinks) {
        lines.push("这个模型会先思考，核对会慢一些。");
        if (r.off) more = RCView.btn(view.doc, { kind: "ghost", cls: "rc-s-thinkoff", text: "关掉思考", onclick: () => this.thinkOff(view, r.off) });
      } else lines.push(first && ReadingCard.aiTarget() === "api" ? "已保存。交给 AI 换成了卡里直接问。" : "已保存。");
      this.res(view, s.tRes, "ok", lines, more);
      RCView.hide(s.advMark, !(d.temp || d.extraText || d.maxText));
      this.fillVisionShared(view);
      this.paint(view); // 卡片那一节（交给 AI 的方式）也跟着变
    } catch (e) {
      if (!live()) return;
      if (!was.ok) s.failText = true;
      fail(this.errField(view, e.rcKind), e.message || String(e));
    } finally {
      if (!view.dead && seq === s.seq.text) {
        s.run.text = false;
        s.tYes.disabled = false;
        this.lock(view, locks, false);
        s.edText.classList.remove("run");
        this.paintTextBtn(view);
        this.paintRows(view);
        if (s._focusT) {
          s._focusT.focus();
          s._focusT = null;
        }
      }
    }
  },
  fillVisionShared(view) {
    if (view.s.vShared) this.paintVisionMode(view);
  },
  thinkOff(view, text) {
    const s = view.s;
    s.extra.value = text;
    this.adv(view, true);
    this.testText(view);
  },
  // 别处（另一个设置窗口）换过连接：重新填一遍这一页，说一句，不断开
  movedElsewhere(view) {
    const s = view.s;
    this.fillText(view);
    this.paint(view, true);
    this.res(view, s.tRes, "warn", ["连接设置刚在别处换过（现在是 " + (RCAI.cfg().base ? this.host(RCAI.cfg().base) : "没连接") + "），没有断开。看一眼再决定。"]);
  },
  async disconnect(view) {
    const s = view.s;
    if (s.run.text || s.run.disc) return;
    s.run.disc = true;
    s.seq.text++; // 还在路上的测试作废
    s.pick.reset();
    s.vPick.reset(); // 共用服务时，看图的模型列表用的也是这个密钥
    const locks = [s.base, s.key, s.model, s.temp, s.max, s.extra, s.tYes, s.tOff, s.pick.btn];
    this.lock(view, locks, true);
    const at = s._discAt || this.norm(RCAI.cfg().base); // 你点“断开”时页面上的那个服务
    const rev = s._discRev ?? RCAI.trev();
    s._discAt = "";
    s._discRev = null;
    let before = "web";
    try {
      // 排在设置的提交队里：别的窗口排着的保存先做完，再断开（断开就是最后的状态）
      const err = await this.commit(async () => {
        const c = RCAI.cfg();
        if (this.norm(c.base) !== at || RCAI.trev() !== rev) return "moved"; // 同一地址也可能已经重新连接
        try {
          await RCAI.setKey(c.base, "");
        } catch (e) {
          return e.message || String(e);
        }
        // 记下你原来选的方式（断开以后 aiTarget() 会自己退回网页 AI），重新接上时恢复；断开期间你自己换了方式，就按你换的
        before = String(ReadingCard.pref("aiTarget", "web") || "web");
        ReadingCard.setPref("ai.ever", true);
        ReadingCard.setPref("ai.ok", false);
        if (typeof RCListen !== "undefined") RCListen.textChanged();
        RCAI.rememberModel("model", "");
        if (before === "api") ReadingCard.setAITarget("web");
        ReadingCard.setPref("ai.tgBefore", before);
        ReadingCard.eachView((v) => RCChat.paintConnBtn(v));
        return "";
      });
      if (err === "moved") return view.dead || this.movedElsewhere(view);
      if (err) return view.dead || this.res(view, s.tRes, "err", ["密钥没删掉：" + err + "。还算连着，再试一次。"]);
    } finally {
      s.run.disc = false;
      if (!view.dead) {
        this.lock(view, locks, false);
        s.vPick.btn.disabled = !!(s.run.vision || s.run.vclear);
      }
    }
    if (view.dead) return;
    this.paint(view, true); // 在路上的那次刷新作废，重新读一遍
    s.failText = false;
    s.keyText = false;
    s.key.keep("");
    RCView.hide(s.tOff, true);
    this.res(view, s.tRes, "info", [before === "api" ? "已断开：密钥删掉了，交给 AI 换回复制给网页 AI。" : "已断开：密钥删掉了。"]);
    this.paint(view);
    this.paintTextBtn(view);
  },

  /* ---- 选择模型：输入框 + 紧挨着的按钮，点了在下面展开列表（输入几个字筛选；上下键、Enter、Esc） ---- */
  picker(view, input, role) {
    const E = (...a) => this.E(view, ...a);
    const p = { list: null, act: -1, seq: 0, base: "" };
    p.btn = RCView.btn(view.doc, { cls: "rc-iconbtn rc-s-pick", icon: "list", text: "选择模型" });
    p.box = E("div", { class: "rc-s-list", role: "listbox", hidden: true, id: "rc-s-list-" + role });
    p.say = E("div", { class: "rc-s-lsay" });
    input.setAttribute("aria-controls", p.box.id);
    p.open = () => !p.box.hidden;
    // 作废：清掉列表；还在路上的那次请求回来也不用（seq 对不上）
    p.reset = () => {
      p.seq++;
      p.list = null;
      p.close();
      p.btn.disabled = busy();
    };
    p.close = () => {
      RCView.hide(p.box, true);
      input.setAttribute("aria-expanded", "false");
      RCView.attr(input, "aria-activedescendant", null);
      p.act = -1;
      RCView.txt(p.btn._label, "选择模型");
    };
    p.paint = () => {
      const q = input.value.trim().toLowerCase();
      const all = p.list || [];
      // 刚打开、框里是现在用的模型时，列全部（不用先删掉原来的名字）
      const hit = p.fresh ? all : all.filter((m) => m.toLowerCase().includes(q));
      p.hit = hit.slice(0, 200);
      if (p.act >= p.hit.length) p.act = p.hit.length - 1;
      const cur = input.value.trim();
      RCView.txt(p.say, all.length ? (hit.length ? `共 ${all.length} 个模型${q && !p.fresh ? `，找到 ${hit.length} 个` : "，输入名字可以筛选"}。` : "没找到这个名字，可以直接填完整的模型名。") : "这个服务没给模型列表，直接填模型名。");
      p.box.replaceChildren(
        p.say,
        ...p.hit.map((m, i) => {
          const o = E("div", { class: "rc-s-opt" + (m === cur ? " cur" : "") + (i === p.act ? " act" : ""), role: "option", id: `rc-s-o-${role}-${i}`, "aria-selected": String(m === cur) }, this.icon(view, "check", "rc-s-opti"), E("span", { text: m }));
          o.addEventListener("mousedown", (e) => e.preventDefault()); // 不让输入框失去焦点
          o.addEventListener("click", () => p.choose(m));
          return o;
        })
      );
      RCView.attr(input, "aria-activedescendant", p.act >= 0 ? `rc-s-o-${role}-${p.act}` : null);
      const a = p.box.querySelector(".act");
      if (a) a.scrollIntoView({ block: "nearest" });
    };
    p.choose = (m) => {
      if (busy()) return;
      input.value = m;
      input.dispatchEvent(new view.doc.defaultView.Event("input", { bubbles: true }));
      p.close();
      input.focus();
    };
    const busy = () => (role === "text" ? view.s.run.text || view.s.run.disc : view.s.run.vision || view.s.run.vclear || (view.s.run.disc && view.s.vmode !== "sep"));
    p.show = async () => {
      if (busy()) return;
      const seq = ++p.seq;
      const src = await (role === "text" ? this.srcText(view) : this.srcVision(view));
      if (view.dead || seq !== p.seq || busy()) return;
      if (src.err) {
        if (src.at) {
          this.ferr(src.at, src.err);
          src.at.focus();
        } else this.res(view, role === "text" ? view.s.tRes : view.s.vRes, "err", [src.err]);
        return;
      }
      // 列表是哪个服务的：服务换了（比如共用时文字模型换了服务），重新问
      if (p.list && p.base !== this.norm(src.base)) p.list = null;
      if (p.list) {
        p.fresh = true;
        p.act = -1;
        RCView.hide(p.box, false);
        input.setAttribute("aria-expanded", "true");
        RCView.txt(p.btn._label, "收起列表");
        input.focus();
        return p.paint();
      }
      RCView.txt(p.btn._label, "正在获取…");
      p.btn.disabled = true;
      let list;
      try {
        list = await RCAI.models({ base: src.base }, src.key);
      } catch (e) {
        if (view.dead || seq !== p.seq) return;
        RCView.txt(p.btn._label, "选择模型");
        p.btn.disabled = false;
        // 错误挂在该改的那一格：密钥不对挂密钥，地址不对挂地址；服务没有模型列表（404）不算错，提示直接填
        const s = view.s;
        const keyEl = role === "text" ? s.key : s.vmode === "sep" ? s.vKey : null;
        const baseEl = role === "text" ? s.base : s.vmode === "sep" ? s.vBase : null;
        if (e.rcKind === "path" && e.status === 404) return this.ferr(input, "这个服务没给模型列表，直接填模型名。");
        const at = { auth: keyEl, nokey: keyEl, addr: baseEl, path: baseEl }[e.rcKind];
        if (at) {
          this.ferr(at, e.message || String(e));
          return at.focus();
        }
        return this.res(view, role === "text" ? s.tRes : s.vRes, "err", ["没拿到模型列表：" + (e.message || e), "也可以直接填模型名。"]);
      }
      if (view.dead || seq !== p.seq || busy()) return;
      p.list = list;
      p.base = this.norm(src.base);
      if ((role === "text" || view.s.vmode !== "sep") && p.base === this.norm(RCAI.cfg().base) && typeof RCAtlas !== "undefined") {
        RCAtlas.seedModels(src.base, list);
        this.paintCard(view);
      }
      p.btn.disabled = false;
      return p.show();
    };
    p.btn.addEventListener("click", () => (p.open() ? p.close() : p.show()));
    input.addEventListener("input", () => {
      if (!p.open()) return;
      p.fresh = false;
      p.act = -1;
      p.paint();
    });
    input.addEventListener("keydown", (e) => {
      if (e.isComposing) return; // 输入法正在打字：上下键、Enter 都是输入法的
      if (!p.open()) {
        if (e.key === "ArrowDown" && p.list) {
          e.preventDefault();
          p.show();
        }
        return;
      }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const n = (p.hit || []).length;
        if (!n) return;
        p.act = e.key === "ArrowDown" ? (p.act + 1) % n : p.act < 0 ? n - 1 : (p.act - 1 + n) % n;
        p.paint();
      } else if (e.key === "Enter" && p.act >= 0 && p.hit[p.act]) {
        e.preventDefault();
        e.stopImmediatePropagation(); // 选模型的 Enter 不顺手去测试
        p.choose(p.hit[p.act]);
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        p.close();
      }
    });
    return p;
  },
  // 问模型列表用哪个服务、哪个密钥（没填好就说哪一格）
  srcText(view) {
    const s = view.s;
    const base = s.base.value.trim();
    if (!RCAI.url(base, "models")) return { err: "先填服务地址，再选模型。", at: s.base };
    const key = s.key.fresh(), moved = this.norm(base) !== this.norm(RCAI.cfg().base);
    if (key) { s.key._early = false; return { base, key }; } // 发给过这一家，就是它的了
    return RCAI.key(base).then((k) => (k ? { base, key: k } : { err: moved ? "换了服务地址，先填这个服务的密钥，才能看到模型列表。" : "先填密钥，才能看到模型列表。", at: s.key }));
  },
  async srcVision(view) {
    const s = view.s;
    if (s.vmode === "sep") {
      const base = s.vBase.value.trim();
      if (!RCAI.url(base, "models")) return { err: "先填服务地址，再选模型。", at: s.vBase };
      const own = s.vKey.fresh(), key = own || (await RCAI.key(base, "v").catch(() => ""));
      if (own) s.vKey._early = false;
      return key ? { base, key } : { err: "先填密钥，才能看到模型列表。", at: s.vKey };
    }
    const c = RCAI.cfg();
    if (!c.ok) return { err: "文字模型还没连接：先连接它，或者选“使用另一个服务”。" };
    const tv = RCAI.trev();
    const key = await RCAI.key(c.base).catch(() => "");
    if (RCAI.trev() !== tv || !RCAI.cfg().ok || this.norm(RCAI.cfg().base) !== this.norm(c.base)) return { err: "文字模型的连接刚换过，再点一次“选择模型”。" };
    if (!key) return { err: "读不到文字模型的密钥：先在文字模型那里重新填一次。" };
    return { base: c.base, key };
  },

  /* ---- 看图模型的编辑区 ---- */
  edVision(view) {
    const E = (...a) => this.E(view, ...a);
    const B = (o) => RCView.btn(view.doc, o);
    const s = view.s;
    s.vModel = this.input(view, "rc-s-vmodel", { type: "text", placeholder: "例如 gemini-4-carbon", role: "combobox", "aria-autocomplete": "list", "aria-expanded": "false" });
    s.vBase = this.input(view, "rc-s-vbase", { type: "url", placeholder: "https://api.example.com/v1" });
    s.vKey = this.input(view, "rc-s-vkey", { type: "password", placeholder: "粘贴服务给你的密钥" });
    RCView.secret(view.doc, s.vKey);
    s.vPick = this.picker(view, s.vModel, "vision");
    s.segShared = E("button", { type: "button", class: "rc-seg2-b rc-s-seg-a", role: "radio", text: "与文字模型共用" });
    s.segSep = E("button", { type: "button", class: "rc-seg2-b rc-s-seg-b", role: "radio", text: "使用另一个服务" });
    s.segShared.addEventListener("click", () => this.setVMode(view, "shared"));
    s.segSep.addEventListener("click", () => this.setVMode(view, "sep"));
    s.vShared = E("div", { class: "rc-s-fh rc-s-vshared" });
    s.vSep = E("div", { class: "rc-s-vsep", hidden: true }, this.field(view, "服务地址", s.vBase), this.field(view, "密钥", s.vKey));
    s.vRes = E("div", { class: "rc-s-res", role: "status", "aria-live": "polite", hidden: true });
    s.vOff = B({ kind: "ghost", cls: "rc-s-voff", text: "不用看图模型", hidden: true, onclick: () => this.confirm(view, s.vBar, "清掉看图模型的设置：读图表就用不了了。", "清掉", () => this.clearVision(view), () => s.run.vision) });
    s.vYes = B({ kind: "primary", cls: "rc-s-vyes", icon: "image", text: "测试看图并保存", shortcut: "Enter", onclick: () => this.testVision(view) });
    s.vBar = E("div", { class: "rc-s-bar" }, s.vOff, E("span", { class: "rc-grow" }), s.vYes);
    for (const x of [s.vModel, s.vBase, s.vKey]) {
      x.addEventListener("input", () => {
        this.ferr(x, "");
        this.paintVisionBtn(view);
      });
      x.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.isComposing && !(x === s.vModel && s.vPick.open())) {
          e.preventDefault();
          this.testVision(view);
        }
      });
    }
    // 另一个服务换了地址：刚填的密钥清掉，新地址存过就放回来
    s.vBase.addEventListener("input", () => {
      this.paintVisionMode(view);
      const n = this.norm(s.vBase.value);
      if (n === s._vBaseN) return;
      s._vBaseN = n;
      s.vPick.reset();
      if (!s.vKey._early) this.recall(view, s.vKey, s.vBase, "v");
    });
    this.early(s.vKey, s.vBase);
    s.vKey.addEventListener("input", () => s.vPick.reset());
    for (const x of [s.vModel, s.vBase, s.vKey]) x.addEventListener("input", () => this.vDraftNote(view));
    // 1.6：翻译成哪种语言：一排可以点的语言，最后一个“其他…”自己写
    s.vLangs = E("div", { class: "rc-s-langs", role: "radiogroup", "aria-label": "翻译成" });
    for (const [code, ui] of [...RCFig.LANGS.map((x) => [x[0], x[1]]), ["*", "其他…"]]) {
      const b = E("button", { type: "button", class: "rc-s-lang", role: "radio", text: ui, "data-lang": code });
      b._code = code;
      b.addEventListener("click", () => this.setLang(view, code));
      s.vLangs.append(b);
    }
    s.vLangIn = this.input(view, "rc-s-vlang", { type: "text", placeholder: "写语言的名字，例如 Italiano、Tiếng Việt", maxlength: "40", hidden: true, "aria-label": "其他语言" });
    s.vLangIn.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.isComposing) {
        e.preventDefault();
        this.saveLangIn(view);
      }
    });
    s.vLangIn.addEventListener("change", () => this.saveLangIn(view));
    s.vAuto = this.toggle(view, "自动读图", ReadingCard.pref("fig.autoRead", false), (v) => RCFig.setAuto(v));
    s.vAutoRow = this.row(view, { cls: "rc-s-autofig", title: "自动读图", desc: "框选后自动发送给看图模型。", right: s.vAuto });
    s.vPDF = this.toggle(view, "在 PDF 上也显示译文", ReadingCard.pref("fig.showOnPDF", true), (v) => RCFig.setPDF(v));
    s.vNotice = E("div", { class: "rc-s-note" });
    return E(
      "div",
      { class: "rc-s-ed", "data-for": "vision", hidden: true },
      E("div", { class: "rc-s-note top" }, E("div", { text: "看图模型读出图表里的字，翻译以后盖在原图上。" }), E("div", { text: "论文全文的翻译在你用的翻译插件里设置。" })),
      this.field(view, "使用的服务", E("div", { class: "rc-seg2 rc-s-seg", role: "radiogroup", "aria-label": "看图用哪个服务" }, s.segShared, s.segSep), null, "", s.vShared),
      s.vSep,
      this.field(view, "看图模型", s.vModel, s.vPick.btn),
      s.vPick.box,
      this.field(view, "翻译成", s.vLangs, null, "读图表时，图里、表里的字都翻成这种语言。点了就换，不用测试。", s.vLangIn),
      s.vAutoRow,
      this.row(view, { title: "在 PDF 上也显示译文", desc: "读图后在原图位置显示，按住卡片里的图看原文。不会改动文件或添加标注。", right: s.vPDF }),
      s.vNotice,
      s.vRes,
      s.vBar
    );
  },
  fillVision(view) {
    const s = view.s;
    const vb = RCFig.vbase();
    s._vBaseN = this.norm(vb);
    s.vModel.value = RCFig.vmodel();
    s.vBase.value = vb;
    s.vKey.keep("");
    s.vKey._early = false;
    s.vmode = vb ? "sep" : "shared";
    RCView.hide(s.vOff, !RCFig.vmodel());
    this.paintLang(view);
    this.paintVisionMode(view);
  },
  // 1.6：翻译成哪种语言。点了就存（不用测试）；“其他…”自己写一种，按 Enter 或离开输入框时存，空着就回到原来选的
  setLang(view, code) {
    const s = view.s;
    if (code === "*") {
      s._langOther = true;
      this.paintLang(view);
      s.vLangIn.focus();
      return;
    }
    s._langOther = false;
    RCFig.setLang(code);
    this.paintLang(view);
    this.paintRows(view);
  },
  saveLangIn(view) {
    const s = view.s;
    const v = s.vLangIn.value.trim();
    if (v) RCFig.setLang(v);
    s._langOther = false;
    this.paintLang(view);
    this.paintRows(view);
  },
  paintLang(view) {
    const s = view.s;
    if (!s.vLangs) return;
    const cur = RCFig.lang();
    const known = RCFig.LANGS.some((x) => x[0] === cur);
    const other = !known || !!s._langOther;
    for (const b of s.vLangs.children) {
      const on = b._code === "*" ? other : !other && b._code === cur;
      b.setAttribute("aria-checked", String(on));
      b.setAttribute("aria-pressed", String(on));
    }
    RCView.hide(s.vLangIn, !other);
    if (!known && view.doc.activeElement !== s.vLangIn) s.vLangIn.value = cur;
    else if (known && !s._langOther) s.vLangIn.value = "";
  },
  setVMode(view, m) {
    if (view.s.run.vision) return;
    view.s.vmode = m;
    view.s.vPick.reset();
    this.paintVisionMode(view);
    this.vDraftNote(view);
    if (m === "sep") view.s.vBase.focus();
  },
  vDraftNote(view) {
    const s = view.s;
    if (s.run.vision) return;
    if (RCFig.vmodel() && this.dirtyVision(view)) this.res(view, s.vRes, "info", [`有改动还没测试。测试通过才换上，现在还在用 ${RCFig.vmodel()}。`]);
    else this.res(view, s.vRes, "", []);
  },
  paintVisionMode(view) {
    const s = view.s;
    const sep = s.vmode === "sep";
    s.segShared.setAttribute("aria-pressed", String(!sep));
    s.segSep.setAttribute("aria-pressed", String(sep));
    s.segShared.setAttribute("aria-checked", String(!sep));
    s.segSep.setAttribute("aria-checked", String(sep));
    RCMotion.segment(s.segShared.parentNode, sep ? s.segSep : s.segShared);
    RCView.hide(s.vSep, !sep);
    const c = RCAI.cfg();
    let keyGone = c.ok && s.keyText === false;
    const keyUnread = c.ok && s.loaded && s.keyText === null;
    const host = RCAI.host(sep ? s.vBase.value : c.base);
    RCView.txt(s.vNotice, host ? `测试只发一张示例小图给 ${host}。读图时才发你框的那一块。` : "填好地址后会显示接收图片的服务器。");
    RCView.txt(s.vShared, sep ? (host ? `看图用 ${host} 和这里填的密钥。` : "填入看图服务的地址和密钥。") : !c.ok ? "先连接文字模型，或者选“使用另一个服务”。" : keyGone ? `用 ${host}，但它的密钥不在了。先在文字模型那里重新填一次。` : keyUnread ? `用 ${host}，但这会儿读不到它的密钥（密码库出错），关掉设置再打开试试。` : `用 ${host}，密钥已保存。`);
    keyGone = keyGone || keyUnread;
    s.vShared.classList.toggle("warn", !sep && (!c.ok || keyGone));
    this.paintVisionBtn(view);
  },
  dirtyVision(view) {
    const s = view.s;
    const sep = s.vmode === "sep";
    return !!(s.vModel.value.trim() !== RCFig.vmodel() || (sep ? this.norm(s.vBase.value) : "") !== this.norm(RCFig.vbase()) || (sep && s.vKey.fresh()));
  },
  paintVisionBtn(view) {
    const s = view.s;
    const dirty = this.dirtyVision(view) || !RCFig.vmodel() || ReadingCard.pref("ai.vstale", false) === true;
    s.vYes.classList.toggle("rc-primary", dirty);
    RCView.txt(s.vYes._label, s.run.vision ? "测试中…" : dirty ? "测试看图并保存" : "重新测试");
    this.paintRows(view);
  },
  async testVision(view) {
    const s = view.s;
    if (s.run.vision || s.run.vclear) return;
    if (s.vBar._cancel) s.vBar._cancel();
    for (const x of [s.vModel, s.vBase, s.vKey]) this.ferr(x, "");
    const model = s.vModel.value.trim();
    const sep = s.vmode === "sep";
    const fail = (input, msg) => {
      if (input) {
        this.ferr(input, msg);
        if (s.run.vision) s._focusV = input;
        else input.focus();
        this.res(view, s.vRes, "", []);
      } else this.res(view, s.vRes, "err", [msg].concat(RCFig.vmodel() && RCFig.vmodel() !== model ? [`新设置没通过测试，仍在用 ${RCFig.vmodel()}。`] : []));
    };
    let base = "";
    let key;
    if (sep) {
      base = s.vBase.value.trim();
      if (!RCAI.url(base, "chat")) return fail(s.vBase, "填上服务地址，例如 https://api.example.com/v1。");
    } else if (!RCAI.ready()) return fail(null, "文字模型还没连接：先连接它，或者选“使用另一个服务”。");
    if (!model) return fail(s.vModel, "填上能看图的模型名，或者点“选择模型”。");
    const seq = ++s.seq.vision;
    const live = () => !view.dead && seq === s.seq.vision;
    const locks = [s.vModel, s.vBase, s.vKey, s.vOff, s.vPick.btn, s.segShared, s.segSep];
    const trev0 = RCAI.trev(); // 共用时测的是这一版文字模型的连接：提交时它变了，这次测试不算
    s.run.vision = true;
    s.vYes.disabled = true;
    s.vPick.reset();
    this.lock(view, locks, true);
    s.edVision.classList.add("run");
    this.paintVisionBtn(view);
    this.res(view, s.vRes, "run", [`正在发一张示例小图给 ${RCAI.host(base || RCAI.cfg().base)}…`]);
    try {
      if (sep) {
        s.vKey._early = false;
        key = s.vKey.fresh() || (await RCAI.key(base, "v").catch(() => ""));
        if (!live()) return;
        if (!key) return fail(s.vKey, "填上这个服务的密钥。");
      }
      const t0 = Date.now();
      const r = await RCFig.see(RCFig.testImage(view.doc), RCFig.PROMPT_READ, { model, max: 2048, base, ...(sep ? { key } : {}) });
      if (!live()) return;
      const raw = RCFig.json(r.text);
      if (!raw) throw Object.assign(new Error("模型回的结果读不出来（不是 JSON）。换一个能看图的模型。"), { rcKind: "fig-json" });
      const got = RCFig.norm(raw, 480, 240);
      const texts = got.labels.map((x) => x.text).join(" ");
      if (!/reading/i.test(texts) && !/noise/i.test(texts)) throw Object.assign(new Error("没读出示例图里的字：它可能看不了图。换一个能看图的模型。"), { rcKind: "fig-see" });
      // 从这里开始是提交（排在设置的提交队里，和文字模型的保存不交错）：关了窗口也做完
      let oldLeft = false;
      const saved = await this.commit(async () => {
        if (seq !== s.seq.vision) return "gone";
        if (!sep && RCAI.trev() !== trev0) return "moved"; // 共用：测的那一版文字连接已经换了
        if (sep)
          try {
            await RCAI.setKey(base, key, "v");
          } catch (e) {
            return "key";
          }
        const oldV = RCFig.vbase();
        const moved = this.norm(oldV) !== this.norm(sep ? base : "");
        if (moved) RCFig.resetAuto();
        if (moved || ReadingCard.pref("ai.vstale", false)) RCAI.rememberModel("vmodel", "");
        RCAI.rememberModel("vmodel", model);
        ReadingCard.setPref("ai.vmodel", model);
        ReadingCard.setPref("ai.vbase", sep ? base : "");
        ReadingCard.setPref("ai.vok", !!sep);
        RCAI.bump(); // 看图的设置变了：正在跑的读图任务停下
        ReadingCard.setPref("ai.vstale", false);
        // 原来那个“另一个服务”的密钥用不着了：新设置存好以后再删。按密码库认的那条比（结尾多个 / 也是同一条）
        const oldWho = oldV ? RCAI.who(oldV, "v") : "";
        if (oldWho && oldWho !== (sep ? RCAI.who(base, "v") : ""))
          try {
            await RCAI.setKey(oldV, "", "v", true);
          } catch (e) {
            Zotero.logError(e);
            oldLeft = true;
          }
        return "ok";
      });
      if (saved === "gone") return;
      if (saved === "moved") return view.dead || fail(null, "测试的时候文字模型的服务或密钥变了，再测一次。");
      if (saved === "key") return view.dead || fail(s.vKey, "测试通过了，但密钥没能存进密码库。再试一次。");
      ReadingCard.eachView(v => RCChat.paintConnBtn(v));
      if (view.dead) return;
      s.keyV = !!sep;
      this.paint(view, true); // 在路上的那次刷新作废，重新读一遍
      if (sep) {
        s.vKey.keep(key);
        s.vKey.shut();
      }
      const vert = got.labels.some((x) => /noise/i.test(x.text) && (x.angle === 90 || x.angle === -90));
      this.res(view, s.vRes, "ok", [`看图通过 · ${((Date.now() - t0) / 1000).toFixed(1)} 秒`, `读出 ${got.labels.length} 段字${vert ? "，竖着的字也认出来了" : ""}。已保存。`].concat(oldLeft ? ["原来那个服务的密钥没删掉，可以在 Zotero 的密码管理里删。"] : []));
      RCView.hide(s.vOff, false);
    } catch (e) {
      if (!live()) return;
      const at = { auth: sep ? s.vKey : null, nokey: sep ? s.vKey : null, addr: sep ? s.vBase : null, path: sep ? s.vBase : null, model: s.vModel, "fig-see": s.vModel, "fig-json": s.vModel }[e.rcKind];
      fail(at || null, e.message || String(e));
    } finally {
      if (!view.dead && seq === s.seq.vision) {
        s.run.vision = false;
        s.vYes.disabled = false;
        this.lock(view, locks, false);
        s.vPick.btn.disabled = !!(s.run.disc && s.vmode !== "sep"); // 文字模型还在断开（共用时）：看图的模型列表先不放开
        s.edVision.classList.remove("run");
        this.paintVisionBtn(view);
        this.paint(view);
        if (s._focusV) {
          s._focusV.focus();
          s._focusV = null;
        }
      }
    }
  },
  async clearVision(view) {
    const s = view.s;
    if (s.run.vision || s.run.vclear) return;
    s.run.vclear = true;
    s.seq.vision++;
    const locks = [s.vModel, s.vBase, s.vKey, s.vYes, s.vOff, s.vPick.btn, s.segShared, s.segSep];
    s.vPick.reset();
    this.lock(view, locks, true);
    let err = "";
    try {
      err = await this.commit(async () => {
        const vb = RCFig.vbase();
        if (vb)
          try {
            await RCAI.setKey(vb, "", "v");
          } catch (e) {
            return e.message || String(e);
          }
        RCFig.resetAuto();
        RCAI.rememberModel("vmodel", "");
        for (const k of ["ai.vmodel", "ai.vbase", "ai.vok", "ai.vstale"]) ReadingCard.setPref(k, k === "ai.vmodel" || k === "ai.vbase" ? "" : false);
        RCAI.bump();
        ReadingCard.eachView(v => RCChat.paintConnBtn(v));
        return "";
      });
    } finally {
      s.run.vclear = false;
      if (!view.dead) {
        this.lock(view, locks, false);
        s.vPick.btn.disabled = !!(s.run.disc && s.vmode !== "sep");
      }
    }
    if (view.dead) return;
    if (err) return this.res(view, s.vRes, "err", ["另一个服务的密钥没删掉：" + err + "。设置没动，再试一次。"]);
    this.paint(view, true); // 在路上的那次刷新作废，重新读一遍
    s.keyV = false;
    this.fillVision(view);
    this.res(view, s.vRes, "info", ["看图模型的设置清掉了。"]);
    this.paint(view);
  },

  /* ---- 表格核对（MinerU）的编辑区 ---- */
  edTable(view) {
    const E = (...a) => this.E(view, ...a);
    const B = (o) => RCView.btn(view.doc, o);
    const s = view.s;
    s.mToken = this.input(view, "rc-s-mtoken", { type: "password", placeholder: "粘贴 MinerU 的令牌" });
    RCView.secret(view.doc, s.mToken, "令牌");
    s.mRes = E("div", { class: "rc-s-res", role: "status", "aria-live": "polite", hidden: true });
    s.mOff = B({ kind: "ghost", cls: "rc-s-moff", text: "删掉令牌", hidden: true, onclick: () => this.confirm(view, s.mBar, "删掉以后，表格上的“核对数字”就用不了了。", "删掉", () => this.saveToken(view, "")) });
    s.mYes = B({ kind: "primary", cls: "rc-s-myes", text: "保存令牌", shortcut: "Enter", disabled: true, onclick: () => this.saveToken(view, s.mToken.fresh()) });
    s.mBar = E("div", { class: "rc-s-bar" }, s.mOff, E("span", { class: "rc-grow" }), s.mYes);
    s.mToken.addEventListener("input", () => (s.mYes.disabled = !s.mToken.fresh()));
    s.mToken.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.isComposing && s.mToken.fresh()) {
        e.preventDefault();
        this.saveToken(view, s.mToken.fresh());
      }
    });
    const link = E("button", { type: "button", class: "rc-s-link", title: this.MINERU }, E("span", { text: "到 MinerU 的“API 管理”申请令牌" }), this.icon(view, "out", "rc-s-linki"));
    link.addEventListener("click", () => Zotero.launchURL(this.MINERU));
    return E(
      "div",
      { class: "rc-s-ed", "data-for": "table", hidden: true },
      E("div", { class: "rc-s-note top" }, E("div", { text: "读表格以后，表格上面有一个“用 MinerU 核对数字”：点了，MinerU 免费再读一遍表里的数，和看图模型读的逐个对照；对不上的，再请看图模型对着原图复核。" }), E("div", { text: "文字格不比：看图模型读字、翻译本来就更准。不点就不用 MinerU。" })),
      E("div", { class: "rc-s-warn" }, this.icon(view, "up", "rc-s-warni"), E("span", { text: "点“核对数字”时，那张表格的图片会上传到 mineru.net。" })),
      this.field(view, "MinerU 令牌", s.mToken, null, "", link, E("div", { class: "rc-s-fh", text: "免费申请，每天的额度以 MinerU 页面为准。令牌存在 Zotero 的密码库里。" })),
      s.mRes,
      s.mBar
    );
  },
  // 存了令牌才有“删掉令牌”（重开设置页时也这样）
  paintTable(view) {
    const s = view.s;
    if (!s.mToken) return;
    RCView.hide(s.mOff, !s.tok);
  },
  async saveToken(view, t) {
    const s = view.s;
    if (typeof RCMinerU === "undefined") return this.res(view, s.mRes, "err", ["MinerU 的部分没读进来。"]);
    if (s.run.table) return;
    s.run.table = true;
    this.lock(view, [s.mToken, s.mOff, s.mYes], true);
    try {
      await this.commit(() => RCMinerU.setToken(t));
    } catch (e) {
      return this.res(view, s.mRes, "err", [(t ? "没存成：" : "没删掉：") + (e.message || e)]);
    } finally {
      s.run.table = false;
      this.lock(view, [s.mToken, s.mOff], false);
      s.mYes.disabled = !s.mToken.fresh();
    }
    s.tok = !!t;
    s.tokErr = false;
    this.paint(view, true); // 在路上的那次刷新作废，重新读一遍
    RCAI.bump();
    s.mToken.keep(t);
    s.mToken.shut();
    s.mYes.disabled = true;
    this.paintTable(view);
    this.res(view, s.mRes, t ? "ok" : "info", [t ? (RCFig.ready() ? "令牌存好了。读表格以后，点表格上的“用 MinerU 核对数字”就会用它。" : "令牌存好了。设好看图模型以后就能核对。") : "令牌删掉了。表格只由看图模型读一遍。"]);
    this.paintRows(view);
  },

  /* ---------- 第二节：卡片 ---------- */
  secCard(view) {
    const E = (...a) => this.E(view, ...a);
    const s = view.s;
    s.tgVal = E("span", { class: "rc-s-rv" });
    s.tgRow = this.row(view, { cls: "rc-s-target", title: "交给 AI 的方式", desc: " ", right: E("span", { class: "rc-s-rr" }, s.tgVal, this.icon(view, "chevron", "rc-s-chev")), click: () => this.openTarget(view, s.tgList.hidden) });
    s.tgRow.setAttribute("aria-expanded", "false");
    const opt = (t, name, desc) => {
      const d = E("span", { class: "rc-s-rd", text: desc });
      const b = E("button", { type: "button", class: "rc-s-radio", role: "radio", "data-t": t }, E("span", { class: "rc-s-rdot" }), E("span", { class: "rc-s-rl" }, E("span", { class: "rc-s-rt", text: name }), d));
      b._d = d;
      b.addEventListener("click", () => {
        if (b.disabled) return;
        ReadingCard.setAITarget(t);
        this.openTarget(view, false);
        this.paintCard(view);
      });
      return b;
    };
    s.tgApi = opt("api", "卡里直接问", "把论文正文和你的卡发给文字模型的服务，回答写在卡里。");
    s.tgWeb = opt("web", "复制给网页 AI", "复制到剪贴板，不带这台电脑上的文件路径。");
    s.tgAgent = opt("agent", "复制给本机 agent", "多带 PDF 的路径和 Zotero 条目，写明只读。");
    s.tgList = E("div", { class: "rc-s-radios", role: "radiogroup", "aria-label": "交给 AI 的方式", hidden: true }, s.tgApi, s.tgWeb, s.tgAgent);
    s.tgList.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp" && e.key !== "Escape") return;
      e.preventDefault();
      if (e.key === "Escape") {
        this.openTarget(view, false);
        return s.tgRow.focus();
      }
      const all = [s.tgApi, s.tgWeb, s.tgAgent].filter((b) => !b.disabled);
      const i = all.indexOf(view.doc.activeElement);
      const n = all[(i + (e.key === "ArrowDown" ? 1 : all.length - 1)) % all.length];
      if (n) n.focus();
    });
    // 研究题目
    s.tpVal = E("span", { class: "rc-s-rv rc-s-topicv" });
    s.tpRow = this.row(view, { cls: "rc-s-topic", title: "我的研究题目", desc: "“连到我的题目”和画论文图时用", right: E("span", { class: "rc-s-rr" }, s.tpVal, this.icon(view, "chevron", "rc-s-chev")), click: () => this.openTopic(view, s.tpEd.hidden) });
    s.tpRow.setAttribute("aria-expanded", "false");
    s.tpIn = this.input(view, "rc-s-topicin", { type: "text", placeholder: "一句话，例如：背景噪声怎样影响长时间阅读" });
    s.tpEd = E(
      "div",
      { class: "rc-s-sub", hidden: true },
      s.tpIn,
      E("div", { class: "rc-s-fh", text: "保存在这台电脑上，不写进笔记。用“连到我的题目”和画论文图时，会一起发给 AI。" }),
      E(
        "div",
        { class: "rc-s-bar" },
        RCView.btn(view.doc, { kind: "ghost", cls: "rc-s-tpclear", text: "清空", onclick: () => ((s.tpIn.value = ""), (s.tpYes.disabled = !ReadingCard.topic()), s.tpIn.focus()) }),
        E("span", { class: "rc-grow" }),
        RCView.btn(view.doc, { kind: "ghost", cls: "rc-s-tpno", text: "取消", shortcut: "Escape", onclick: () => this.openTopic(view, false) }),
        (s.tpYes = RCView.btn(view.doc, { kind: "primary", cls: "rc-s-tpyes", text: "保存", shortcut: "Enter", disabled: true, onclick: () => this.saveTopic(view) }))
      )
    );
    s.tpIn.addEventListener("input", () => (s.tpYes.disabled = s.tpIn.value.trim() === ReadingCard.topic()));
    s.tpIn.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.isComposing) {
        e.preventDefault();
        this.saveTopic(view);
      } else if (e.key === "Escape") {
        e.preventDefault();
        this.openTopic(view, false);
      }
    });
    const kinds = E("div", { class: "rc-seg2", role: "radiogroup", "aria-label": "默认先画哪一种", onkeydown: (e) => {
      if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
      e.preventDefault();
      const next = [...kinds.querySelectorAll(".rc-seg2-b")].find((b) => b !== e.target);
      next.focus();
      next.click();
    } });
    for (const [kind, text] of [["overview", "结果总览图"], ["frame", "研究框架图"]])
      kinds.append(E("button", { type: "button", class: "rc-seg2-b", role: "radio", "data-kind": kind, text, onclick: () => {
        ReadingCard.setPref("atlas.kind", kind);
        this.paintCard(view);
      } }));
    s.atlasKinds = kinds;
    const atlasRow = this.row(view, { cls: "rc-s-atlas", title: "默认先画哪一种", desc: "每篇第一次打开论文图时用", right: kinds });
    const artTitle = "画插图用哪个模型";
    s.artModel = E("select", { class: "rc-s-rv", "aria-label": artTitle, onchange: () => {
      const v = s.artModel.value;
      ReadingCard.setPref("atlas.artModel", v);
      ReadingCard.setPref("atlas.artModelBase", v && RCAI.ready() ? this.norm(RCAI.cfg().base) : "");
    } });
    s.artPick = RCView.btn(view.doc, { cls: "rc-iconbtn rc-s-pick", icon: "list", text: "获取模型列表", title: "获取模型列表", onclick: () => this.fetchArtModels(view) });
    s.artRow = this.row(view, { title: artTitle, right: E("span", { class: "rc-s-rr" }, s.artModel, s.artPick),
      desc: "插图要强一点的模型，比如 Claude Sonnet、Claude Opus、GPT 的大模型。名字里带 flash、mini、lite 的更适合极简灰。" });
    const artRow = s.artRow;
    // 画图参考
    s.gdDot = E("i", { class: "rc-live", "data-live": "off" });
    s.gdVal = E("span", { class: "rc-s-rv" });
    s.gdRow = this.row(view, { cls: "rc-s-guide", title: "画图参考", desc: "画论文图时，照这份技能的方法挑重点", right: E("span", { class: "rc-s-rr" }, s.gdDot, s.gdVal, this.icon(view, "chevron", "rc-s-chev")), click: () => this.openGuide(view, s.gdList.hidden) });
    s.gdRow.setAttribute("aria-expanded", "false");
    s.gdList = E("div", { class: "rc-s-radios rc-s-guides", role: "radiogroup", "aria-label": "画图参考", hidden: true });
    // AI 终稿
    s.aiSw = this.toggle(view, "显示 AI 终稿", ReadingCard._showAI !== false, (v) => ReadingCard.setShowAI(v));
    s.aiRow = this.row(view, { cls: "rc-s-showai", title: "显示 AI 终稿", desc: "在每一问下面显示 AI 写的蓝色终稿。关上只是藏起来，内容都在。", right: s.aiSw });
    return this.sec(view, "rc-s-card", "卡片", "交给 AI,复制,网页 AI,agent,研究题目,题目,终稿,蓝字,论文图,结果总览图,研究框架图,插图,画图参考,技能,skill,SkillHub", E("div", { class: "rc-s-group" }, s.tgRow, s.tgList, s.tpRow, s.tpEd, atlasRow, artRow, s.gdRow, s.gdList, s.aiRow));
  },
  openTarget(view, on) {
    const s = view.s;
    this.slide(s.tgList, !on);
    s.tgRow.setAttribute("aria-expanded", String(!!on));
    s.tgRow.classList.toggle("open", !!on);
  },
  /* 画图参考。打开时才去技能库里找；选了哪份就记住它的文件夹，画图前现读，技能更新了自动跟上 */
  async openGuide(view, on) {
    const s = view.s, E = (...a) => this.E(view, ...a);
    RCView.hide(s.gdList, !on);
    s.gdRow.setAttribute("aria-expanded", String(!!on));
    s.gdRow.classList.toggle("open", !!on);
    if (!on || typeof RCGuide === "undefined") return;
    const now = RCGuide.path();
    const opt = (path, name, desc) => {
      const b = E("button", { type: "button", class: "rc-s-radio", role: "radio", "aria-checked": String(path === now) }, E("span", { class: "rc-s-rdot" }), E("span", { class: "rc-s-rl" }, E("span", { class: "rc-s-rt", text: name }), E("span", { class: "rc-s-rd rc-s-gdd", text: desc || "", hidden: !desc })));
      b.classList.toggle("on", path === now);
      b.addEventListener("click", () => {
        RCGuide.use(path);
        this.openGuide(view, false);
        this.paintGuide(view);
        s.gdRow.focus();
      });
      return b;
    };
    const more = E("button", { type: "button", class: "rc-s-link rc-s-gdpick", text: "选一个技能文件夹…" });
    more.addEventListener("click", async () => {
      const dir = await RCGuide.choose(view.doc.defaultView).catch((e) => (Zotero.logError(e), ""));
      if (!dir || view.dead) return;
      if (!(await RCGuide.file(dir).catch(() => ""))) return RCView.txt(s.gdRow._d, "这个文件夹里没有 SKILL.md，没有换");
      RCGuide.use(dir);
      this.openGuide(view, false);
      this.paintGuide(view);
    });
    const none = opt("", "不用", "只按插件自己的画法");
    s.gdList.replaceChildren(none, more);
    const run = (s.gdSeq = (s.gdSeq || 0) + 1);
    const list = await RCGuide.found().catch((e) => (Zotero.logError(e), []));
    if (view.dead || run !== s.gdSeq || s.gdList.hidden) return;
    const mine = now && !list.some((x) => x.path === now) ? [{ path: now, name: (RCGuide._seen && RCGuide._seen.name) || PathUtils.filename(now), desc: now }] : [];
    s.gdList.replaceChildren(none, ...[...mine, ...list].map((x) => opt(x.path, x.name, x.desc)), more);
    if (list.length) more.before(E("span", { class: "rc-s-fh", text: "上面这些是在 AI SkillHub 的技能库里找到的。只读说明文字，不运行里面的脚本；画图时多发几千字给文字模型。" }));
  },
  async paintGuide(view) {
    const s = view.s;
    if (!s.gdRow || typeof RCGuide === "undefined") return;
    const run = (s.gdPaint = (s.gdPaint || 0) + 1);
    const g = await RCGuide.read();
    if (view.dead || run !== s.gdPaint) return;
    s.gdDot.dataset.live = !g ? "off" : g.ok ? "on" : "bad";
    RCView.txt(s.gdVal, g ? g.name : "不用");
    s.gdVal.classList.toggle("none", !g);
    RCView.attr(s.gdRow._d, "title", g?.ok && g.files ? "只读这几份：" + g.files.join("、") : null);
    RCView.txt(s.gdRow._d, !g ? "画论文图时，照一份技能的方法挑重点" : g.ok ? `读得到，${RCGuide.when(g.at)}。画图前现读，技能更新了自动跟上` : g.thin ? "这份技能里没有讲构图的内容。点开重新选或选“不用”" : "找不到这份技能的文件了。点开重新选或选“不用”");
  },
  openTopic(view, on) {
    const s = view.s;
    this.slide(s.tpEd, !on);
    s.tpRow.setAttribute("aria-expanded", String(!!on));
    s.tpRow.classList.toggle("open", !!on);
    if (on) {
      s.tpIn.value = ReadingCard.topic();
      s.tpYes.disabled = true; // 改了才亮
      view.doc.defaultView.setTimeout(() => !view.dead && s.tpIn.focus(), 60);
    }
  },
  saveTopic(view) {
    ReadingCard.setTopic(view.s.tpIn.value.trim());
    this.openTopic(view, false);
    this.paintCard(view);
  },
  async fetchArtModels(view) {
    const s = view.s;
    if (s.run.art || typeof RCAtlas === "undefined") return;
    s.run.art = true;
    s.artPick.disabled = true;
    RCView.txt(s.artRow._d, "正在获取模型列表…");
    try {
      const r = await RCAtlas.fetchModels(true);
      if (view.dead) return;
      s.run.art = false; // 先放下“正在获取”，重画时说明文字才换得回来
      this.paintCard(view);
      if (!r.ok) RCView.txt(s.artRow._d, r.error);
    } finally {
      s.run.art = false;
      if (!view.dead) s.artPick.disabled = false;
    }
  },
  paintCard(view) {
    const s = view.s;
    if (!s?.tgRow) return;
    const t = ReadingCard.aiTarget();
    const ready = RCAI.ready() && s.keyText !== false && !(s.loaded && s.keyText === null);
    const none = t !== "api" && !ReadingCard.aiCopies(); // 从没选过：卡上的黑按钮写的是“连接 AI”，这里也别说已经选了复制
    RCView.txt(s.tgVal, none ? "还没选" : { api: "卡里直接问", web: "复制给网页 AI", agent: "复制给本机 agent" }[t] || "复制给网页 AI");
    RCView.txt(s.tgRow._d, none ? (ready ? "点开选一种" : "连上文字模型就在卡里直接问，也可以选复制") : t === "api" ? `用 ${RCAI.cfg().model}，回答写在卡里` : t === "agent" ? "复制的内容带 PDF 路径" : "复制的内容不带文件路径");
    RCView.hide(s.tgRow._d, false);
    for (const [b, k] of [[s.tgApi, "api"], [s.tgWeb, "web"], [s.tgAgent, "agent"]]) {
      b.setAttribute("aria-checked", String(!none && t === k));
      b.classList.toggle("on", !none && t === k);
    }
    s.tgApi.disabled = !ready;
    RCView.txt(s.tgApi._d, ready ? `把论文正文和你的卡发给 ${this.host(RCAI.cfg().base)}，回答写在卡里。` : "先在上面连接文字模型。");
    const tp = ReadingCard.topic();
    RCView.txt(s.tpVal, tp || "未填写");
    s.tpVal.classList.toggle("none", !tp);
    RCView.attr(s.tpVal, "title", tp || null);
    const kind = ReadingCard.pref("atlas.kind", "overview");
    const base = RCAI.ready() ? this.norm(RCAI.cfg().base) : "";
    const cached = typeof RCAtlas !== "undefined" ? RCAtlas.cachedModels(base) : null;
    const art = typeof RCAtlas !== "undefined" ? RCAtlas.rawModel(true) : String(ReadingCard.pref("atlas.artModel", "") || "");
    const choices = RCAI.modelChoices("model");
    const opt = (value, text) => this.E(view, "option", { value, text });
    const follow = opt("", "跟随文字模型");
    if (typeof AtlasModel !== "undefined") {
      const org = AtlasModel.organize({ models: cached, known: choices, current: art, art: true, limit: Infinity });
      const nodes = [follow];
      for (const g of org.groups) {
        const opts = g.items.map((it) => opt(it.id, it.hint ? `${it.id}（${it.hint}）` : it.id));
        if (org.groups.length > 1) nodes.push(this.E(view, "optgroup", { label: g.name }, ...opts));
        else nodes.push(...opts);
      }
      s.artModel.replaceChildren(...nodes);
    } else {
      const models = [...new Set([art, ...choices].filter(Boolean))];
      s.artModel.replaceChildren(follow, ...models.map((v) => opt(v, v)));
    }
    s.artModel.value = art;
    if (s.artPick) RCView.hide(s.artPick, !RCAI.ready());
    if (s.artRow && !s.run?.art) RCView.txt(s.artRow._d, "插图要强一点的模型，比如 Claude Sonnet、Claude Opus、GPT 的大模型。名字里带 flash、mini、lite 的更适合极简灰。");
    for (const b of s.atlasKinds.querySelectorAll(".rc-seg2-b")) {
      b.setAttribute("aria-checked", String(b.dataset.kind === kind));
      b.tabIndex = b.dataset.kind === kind ? 0 : -1;
      if (b.dataset.kind === kind) RCMotion.segment(s.atlasKinds, b);
    }
    s.aiSw._set(ReadingCard._showAI !== false);
    this.paintGuide(view);
  },

  /* ---------- 第三节：外观 ---------- */
  secAppearance(view) {
    const E = (...a) => this.E(view, ...a);
    const s = view.s;
    const group = (cls, label, buttons) => E("div", {
      class: cls, role: "radiogroup", "aria-label": label,
      onkeydown: (e) => {
        const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
        if (!d) return;
        e.preventDefault();
        const b = buttons[(buttons.indexOf(e.target) + d + buttons.length) % buttons.length];
        b.focus();
        b.click();
      },
    }, ...buttons);
    const names = { sun: "日光橙", cobalt: "钴蓝", teal: "青绿", berry: "莓粉", graphite: "石墨" };
    s.accentName = E("span", { class: "rc-s-rd" });
    s.swatches = Object.entries(names).map(([id, name]) => {
      const b = E("button", {
        type: "button", class: "rc-s-swatch", role: "radio", "data-accent": id, "aria-label": name, title: name,
        onclick: () => {
          this.customColor(view, false);
          RCTheme.set(id);
        },
      }, E("span", {}, this.icon(view, "check")));
      b.style.setProperty("--rc-s-chip", RCTheme.presets[id]);
      return b;
    });
    s.custom = E("button", {
      type: "button", class: "rc-s-custom", "aria-controls": "rc-s-custom-ed",
      onclick: () => this.customColor(view, s.customEd.hidden),
    }, "自定义", this.icon(view, "chevron", "rc-s-chev"));
    s.hue = E("input", {
      type: "range", class: "rc-s-hue", min: "0", max: "360", step: "1", "aria-label": "色相",
      oninput: () => RCTheme.set(RCTheme.fromHue(Number(s.hue.value))),
    });
    const restore = () => {
      this.ferr(s.hex, "");
      s.hex.value = RCTheme.hex(RCTheme.get());
    };
    s.hex = this.input(view, "rc-s-hex", {
      type: "text", "aria-label": "十六进制颜色", placeholder: "#EA6A1F",
      oninput: () => {
        const m = s.hex.value.trim().match(/^#?([0-9a-f]{6})$/i);
        this.ferr(s.hex, m ? "" : "输入 6 位颜色代码，例如 #EA6A1F。");
        if (m) RCTheme.set("#" + m[1].toUpperCase());
      },
      onblur: restore,
      onkeydown: (e) => {
        if (e.isComposing || (e.key !== "Enter" && e.key !== "Escape")) return;
        e.preventDefault();
        if (e.key === "Escape" || !s.hex.hasAttribute("aria-invalid")) s.hex.blur();
      },
    });
    s.hex._err = E("div", { class: "rc-s-ferr", id: "rc-s-hex-error", role: "alert", hidden: true });
    const reset = RCView.btn(view.doc, { kind: "ghost", cls: "rc-s-reset", text: "恢复默认", onclick: () => {
      RCTheme.set("sun");
      restore();
      this.customColor(view, false);
      s.custom.focus();
    } });
    s.customEd = E("div", { class: "rc-s-custom-ed", id: "rc-s-custom-ed", hidden: !!RCTheme.presets[RCTheme.get()] },
      E("div", { class: "rc-s-color-inputs" }, s.hue, s.hex, reset), s.hex._err);
    s.colorNote = E("div", { class: "rc-s-fh rc-s-color-note", role: "status", hidden: true });
    const picker = E("div", { class: "rc-s-colors" },
      E("div", { class: "rc-s-color-title" }, E("span", { class: "rc-s-rt", text: "强调色" }), s.accentName),
      E("div", { class: "rc-s-palette" }, group("rc-s-chips", "强调色预设", s.swatches), s.custom),
      s.customEd, s.colorNote);
    // 一小张真的卡：换背景、字体、大小、强调色、小球，都先在这里看见
    s.orbPreview = E("span", { class: "rc-s-preview-ball", "data-state": "idle" }, RCView.orb(view.doc));
    s.show = E("div", { class: "rc rc-s-show", "aria-hidden": "true" },
      E("div", { class: "rc-s-preview-rail" }, E("i"), E("i"), E("i"), E("i")),
      E("div", { class: "rc-s-show-done" }, this.icon(view, "check", "rc-s-show-ok"), E("b", { text: "研究问的是什么？" }), E("span", { text: "噪声怎样影响读得多快" })),
      E("div", { class: "rc-s-preview-stage" },
        E("b", { class: "rc-s-preview-no", text: RCData.num("q3") }),
        E("div", { class: "rc-s-preview-q", text: "在哪里、谁、多少人？" }),
        E("div", { class: "rc-s-preview-a" }, "一间模拟咖啡馆，40 名大学生", E("i"))),
      E("div", { class: "rc-s-show-dock" }, s.orbPreview, E("span", { text: "问这篇论文" })));
    /* 背景 */
    s.lookNote = E("span", { class: "rc-s-rd" });
    s.lookTiles = E("div", { class: "rc-look-tiles", role: "radiogroup", "aria-label": "背景" });
    const papers = { "#DCE6EA": "雾蓝", "#CFE8D2": "豆沙绿", "#F7E1D6": "浅桃", "#E4E2DC": "石灰", "#22302B": "墨绿", "#15242F": "深海" };
    s.papers = Object.entries(papers).map(([c, name]) => {
      const b = E("button", { type: "button", class: "rc-s-swatch", role: "radio", "data-paper": c, "aria-label": name, title: name, onclick: () => RCTheme.setLook("custom", c) }, E("span"));
      b.style.setProperty("--rc-s-chip", c);
      return b;
    });
    const mix = (e) => RCTheme.setLook("custom", e.target.value);
    s.paper = E("input", { type: "color", "aria-label": "别的颜色", oninput: mix, onchange: mix });
    s.lookEd = E("div", { class: "rc-s-lookc", hidden: true }, group("rc-s-chips", "自选颜色", s.papers),
      E("label", { class: "rc-s-well" }, s.paper, E("span", { class: "rc-s-well-c", "aria-hidden": "true" }), E("span", { text: "别的颜色" })));
    /* 字体：常用的几种，和这台电脑上装着的任何一种 */
    s.faceNote = E("span", { class: "rc-s-rd" });
    s.faceTiles = E("div", { class: "rc-look-faces", role: "radiogroup", "aria-label": "字体" });
    s.faceIn = this.input(view, "rc-s-facein", { type: "text", placeholder: "输入名字找，例如 Noto、等线", role: "combobox", "aria-label": "找一种字体", "aria-controls": "rc-s-fonts", "aria-expanded": "true" });
    s.faceList = E("div", { class: "rc-s-list", role: "listbox", id: "rc-s-fonts" });
    s.faceEd = E("div", { class: "rc-s-faceed", hidden: true }, s.faceIn, s.faceList);
    this.fontPicker(view);
    s.sizer = E("div", { class: "rc-s-sizer" });
    const block = (cls, title, note, ...kids) => E("div", { class: "rc-s-block " + cls }, E("div", { class: "rc-s-bh" }, E("span", { class: "rc-s-rt", text: title }), note), ...kids);
    const orbNames = { flow: "默认", auto: "跟着强调色", custom: "自己选颜色" };
    s.orbs = Object.entries(orbNames).map(([id, name]) =>
      E("button", { class: "rc-s-orb", type: "button", role: "radio", "data-orb": id, text: name,
        onclick: () => ReadingCard.setPref("orb.color", id) }));
    s.orbPair = ["first", "last"].map((k, i) => {
      const pick = (e) => ReadingCard.setPref("orb." + k, e.target.value.toUpperCase());
      return E("input", { type: "color", "aria-label": i ? "小球的第二种颜色" : "小球的第一种颜色", oninput: pick, onchange: pick });
    });
    const [first, last] = s.orbPair.map(input => E("label", { class: "rc-s-swatch" }, input, E("span", { "aria-hidden": "true" })));
    s.orbCustom = E("div", { class: "rc-s-orb-pair" }, first, E("span", { class: "rc-s-orb-blend", "aria-hidden": "true" }), last);
    s.orbFollow = this.toggle(view, "眼睛跟着鼠标", true, (on) => ReadingCard.setPref("orb.follow", on));
    s.motions = Object.entries({ rich: "丰富", subtle: "克制", off: "关闭" }).map(([id, name]) =>
      E("button", { class: "rc-seg2-b", type: "button", role: "radio", "data-motion": id, text: name, onclick: () => RCMotion.set(id) }));
    s.motionRow = this.row(view, { title: "动效", desc: " ", cls: "rc-s-motion-row", right: group("rc-seg2 rc-s-seg rc-s-motion", "动效", s.motions) });
    const sec = this.sec(view, "rc-s-appearance", "外观", "背景,主题,纸,杏仁,米白,羊皮纸,雾绿,护眼绿,绿色,夜灯,玻璃,毛玻璃,自选颜色,字体,字号,大小,思源,宋体,楷体,文楷,强调色,自定义,颜色,色相,十六进制,动效,动画,减少动态效果,AI 小球,流光,自己选颜色,眼睛跟着鼠标,听读的样子,皮肤,边光,像素潮,落点,字纹,星盘,浮窗,细条,卡片,字幕条,飞点",
      E("div", { class: "rc-s-group" }, s.show,
        block("rc-s-lookb", "背景", s.lookNote, s.lookTiles, s.lookEd),
        block("rc-s-faceb", "字体", s.faceNote, s.faceTiles, s.faceEd),
        this.row(view, { cls: "rc-s-sizerow", title: "大小", right: s.sizer })),
      E("div", { class: "rc-s-group" }, picker,
        this.row(view, { cls: "rc-s-orb-row", title: "AI 小球",
          right: E("div", { class: "rc-s-color-inputs" }, group("rc-s-chips", "AI 小球", s.orbs), s.orbCustom) }),
        this.row(view, { cls: "rc-s-orb-follow", title: "眼睛跟着鼠标", right: s.orbFollow }),
        s.motionRow),
      this.faceGroup(view));
    sec.firstElementChild.append(E("small", { text: "提问卡和听读一起换，改完就生效" }));
    s.sec3 = sec;
    return sec;
  },
  // 这台电脑上装着的字体：每个名字用它自己的字写出来
  fontPicker(view) {
    const E = (...a) => this.E(view, ...a), s = view.s;
    let at = -1, hit = [];
    const choose = (name) => {
      RCTheme.setFace("font:" + name);
      paint();
    };
    const paint = () => {
      const q = s.faceIn.value.trim().toLowerCase(), all = RCTheme.installed(), o = RCTheme.dressed(), now = o.face.startsWith("font:") ? o.face.slice(5) : "";
      hit = all.filter((n) => n.toLowerCase().includes(q)).slice(0, 300);
      if (at >= hit.length) at = hit.length - 1;
      s.faceList.replaceChildren(
        E("div", { class: "rc-s-lsay", text: !all.length ? "没读到字体列表。直接输入名字，按 Enter。" : hit.length ? `装着 ${all.length} 种${q ? `，找到 ${hit.length} 种` : ""}` : "没有这个名字的字体。" }),
        ...hit.map((n, i) => {
          const b = E("div", { class: "rc-s-opt" + (n === now ? " cur" : "") + (i === at ? " act" : ""), role: "option", id: "rc-s-font-" + i, "aria-selected": String(n === now), onmousedown: (e) => e.preventDefault(), onclick: () => choose(n) },
            this.icon(view, "check", "rc-s-opti"), E("span", { text: n }), E("span", { class: "rc-s-fontsay", text: "读论文 Aa" }));
          b.lastChild.style.fontFamily = JSON.stringify(n);
          return b;
        }));
      RCView.attr(s.faceIn, "aria-activedescendant", at >= 0 ? "rc-s-font-" + at : null);
      const el = s.faceList.querySelector(".act");
      if (el) el.scrollIntoView({ block: "nearest" });
    };
    s.openFonts = (on) => {
      RCView.hide(s.faceEd, !on);
      if (on) {
        s.faceIn.value = "";
        at = -1;
        paint();
        s.faceList.querySelector(".cur")?.scrollIntoView({ block: "nearest" });
        s.faceIn.focus();
      }
      this.paintAppearance(view);
    };
    s.faceIn.addEventListener("input", () => ((at = -1), paint()));
    s.faceIn.addEventListener("keydown", (e) => {
      if (e.isComposing || !["ArrowDown", "ArrowUp", "Enter", "Escape"].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") {
        s.openFonts(false);
        return s.faceTiles.querySelector(".rc-s-morefont")?.focus();
      }
      if (e.key === "Enter") {
        const name = hit[Math.max(at, 0)] || (RCTheme.installed().length ? "" : s.faceIn.value.trim());
        return name && choose(name);
      }
      if (hit.length) at = e.key === "ArrowDown" ? (at + 1) % hit.length : (at <= 0 ? hit.length : at) - 1;
      paint();
    });
  },
  // 背景、字体、大小：重画格子，焦点留在原来那一格
  paintLook(view) {
    const s = view.s, { doc } = view, o = RCTheme.dressed(), E = (...a) => this.E(view, ...a);
    RCView.attr(s.sec3.parentNode, "data-rc-glass", o.look === "glass");
    const keep = doc.activeElement, sel = !keep || !s.sec3?.contains(keep) ? "" : keep.dataset.look ? `[data-look="${keep.dataset.look}"]` : keep.dataset.face ? `[data-face="${keep.dataset.face}"]` : keep.classList.contains("rc-s-morefont") ? ".rc-s-morefont" : "";
    s.lookTiles.replaceChildren(...RCView.lookTiles(doc, o, (id) => RCTheme.setLook(id, id === "custom" ? o.color : "")));
    RCView.txt(s.lookNote, { zotero: "和旁边的论文同一个底色，深浅跟着 Zotero", almond: "Anthropic 品牌用的米白，卡片是纯白", parchment: "旧纸的颜色，比以前淡了一半", sage: "和一项阅读实验里用的浅绿一样（Li 等，2025）", night: "一直是深的，晚上读用", glass: "浅灰或深灰的底，浮在上面的按钮和坞是液态玻璃", custom: "只借这个颜色的色相，字的清楚程度自动调好" }[o.look]);
    RCView.hide(s.lookEd, o.look !== "custom");
    for (const b of s.papers) {
      RCView.attr(b, "aria-checked", String(b.dataset.paper === o.color));
      b.tabIndex = b.dataset.paper === o.color || (b === s.papers[0] && !s.papers.some((x) => x.dataset.paper === o.color)) ? 0 : -1;
    }
    if (s.paper.value.toUpperCase() !== o.color) s.paper.value = o.color.toLowerCase();
    s.lookEd.style.setProperty("--rc-s-chip", o.color);
    const own = o.face.startsWith("font:") ? o.face.slice(5) : "", open = !s.faceEd.hidden;
    const more = E("button", { type: "button", class: "rc-look-face rc-s-morefont", "aria-expanded": String(open), "aria-checked": own ? "true" : null, onclick: () => s.openFonts(s.faceEd.hidden) }, E("span", { text: own || "别的字体…" }));
    if (own) more.style.fontFamily = JSON.stringify(own);
    s.faceTiles.replaceChildren(...RCView.faceTiles(doc, o, (id) => RCTheme.setFace(id)), more);
    RCView.txt(s.faceNote, "卡片、菜单、按钮都换；论文原文一直用衬线，好和你写的分开");
    s.sizer.replaceChildren(...RCView.sizer(doc, o, (q) => s.sizer.querySelector(q)?.focus()));
    if (sel) s.sec3.querySelector(sel)?.focus({ preventScroll: true });
  },
  customColor(view, open) {
    this.slide(view.s.customEd, !open);
    RCView.attr(view.s.custom, "aria-expanded", String(open));
  },
  paintAppearance(view) {
    const s = view.s;
    if (view.dead || !s.motionRow) return;
    this.paintLook(view);
    const pref = RCTheme.get(), hex = RCTheme.hex(pref), motion = RCMotion.get();
    const custom = !RCTheme.presets[pref];
    const selected = (b, on, tabbable = on) => {
      RCView.attr(b, "aria-checked", String(on));
      b.tabIndex = tabbable ? 0 : -1;
    };
    for (const b of s.swatches) selected(b, b.dataset.accent === pref, custom ? b === s.swatches[0] : b.dataset.accent === pref);
    RCView.txt(s.accentName, custom ? hex : s.swatches.find((b) => b.dataset.accent === pref).getAttribute("aria-label"));
    const orb = RCTheme.orbOptions();
    for (const b of s.orbs) selected(b, b.dataset.orb === orb.choice);
    // 两个颜色格排在同一行的右边：它们淡入，左边那排滑过去让开
    const side = s.orbs[0].parentNode, own = orb.choice === "custom";
    if (s.orbCustom.hidden === own) {
      const at = side.getBoundingClientRect?.();
      RCView.hide(s.orbCustom, !own);
      if (at?.width) RCMotion.flip(side, at, 320, RCMotion.standard);
      if (own) RCMotion.animate(s.orbCustom, [{ opacity: 0 }, { opacity: 1 }], 240);
    }
    s.orbPair.forEach((input, i) => {
      if (input.value.toUpperCase() !== orb.pair[i]) input.value = orb.pair[i];
      s.orbCustom.style.setProperty(i ? "--rc-s-last" : "--rc-s-first", orb.pair[i]);
    });
    s.orbFollow._set(orb.follow);
    RCView.attr(s.custom, "aria-pressed", String(custom));
    RCView.attr(s.custom, "aria-expanded", String(!s.customEd.hidden));
    if (view.doc.activeElement !== s.hex) s.hex.value = hex;
    if (view.doc.activeElement !== s.hue) s.hue.value = RCTheme.hue(hex);
    const note = custom ? RCTheme.warning(hex) : "";
    RCView.txt(s.colorNote, note);
    RCView.hide(s.colorNote, !note);
    for (const b of s.motions) {
      selected(b, b.dataset.motion === motion);
      RCView.attr(b, "aria-pressed", String(b.dataset.motion === motion));
      if (b.dataset.motion === motion) RCMotion.segment(b.parentNode, b);
    }
    const reduced = view.doc.defaultView.matchMedia("(prefers-reduced-motion: reduce)").matches;
    RCView.txt(s.motionRow._d, reduced && motion !== "off" ? "系统已开启减少动态效果，只保留淡入淡出。" :
      { rich: "小球的颜色缓缓流动，眼睛偶尔眨一眨。", subtle: "眼睛不动，保留轻微的淡入淡出。", off: "内容直接显示，不播放动画。" }[motion]);
  },

  /* ---------- 第四节：更新 ---------- */
  secUpdate(view) {
    const E = (...a) => this.E(view, ...a);
    const s = view.s;
    s.uBtn = RCView.btn(view.doc, { cls: "rc-s-ubtn", text: "检查更新", onclick: () => this.updAct(view, s.uBtn._act || "check") });
    s.uVer = this.row(view, { cls: "rc-s-uver", title: "版本", desc: " ", right: s.uBtn });
    s.uAuto = this.toggle(view, "自动更新", true, (v) => this.updAct(view, v ? "auto-on" : "auto-off"));
    s.uAutoRow = this.row(view, { cls: "rc-s-uauto", title: "自动更新", desc: "停下计时、存好内容以后，自动换上新版。", right: s.uAuto });
    s.uBackV = E("span", { class: "rc-s-rv" });
    s.uBack = this.row(view, { cls: "rc-s-uback", title: "退回上一版", desc: " ", right: E("span", { class: "rc-s-rr" }, s.uBackV, this.icon(view, "chevron", "rc-s-chev")), click: () => this.backAsk(view) });
    s.uBackBar = E("div", { class: "rc-s-sub rc-s-bar", hidden: true });
    return this.sec(view, "rc-s-upd", "更新", "版本,自动更新,检查更新,新版,退回,上一版", E("div", { class: "rc-s-group" }, s.uVer, s.uAutoRow, s.uBack, s.uBackBar));
  },
  paintUpdate(view) {
    const s = view.s;
    if (!s.uVer) return;
    let u = {};
    try {
      u = ReadingCard.updateInfo({ quiet: true }) || {};
    } catch (e) {}
    if (!s._backLocal && ReadingCard.refreshBack) {
      s._backLocal = true;
      ReadingCard.refreshBack(false); // 只看本机的备份，不联网；找到了会让设置页重画
    }
    const st = u.status || "off";
    const latest = (u.latest && u.latest.version) || "";
    RCView.txt(s.uVer._t, `版本 ${u.current || "—"}`);
    s.uVer._t.classList.add("rc-s-sel");
    const missing = !u.remote ? "这次没查成：找不到发布文件夹。" : u.net === "missing" ? "这次没查成：更新地址上找不到新版信息。" : "这次没查成：连不上更新地址，过一会儿再查。";
    const say =
      {
        off: "这一份不自动更新。",
        idle: "",
        checking: "正在检查更新…",
        none: u.why ? missing : "已是最新。",
        ready: latest ? `新版本 ${latest} 已就绪` + (u.why ? ` · ${u.why}` : "。") : "新版本已就绪。",
        installing: "正在换新版…",
        skipped: (u.why || "这一版退回过，跳过") + "。",
        "needs-zotero": (u.why || "新版本需要更高版本的 Zotero") + "。",
      }[st] || (u.why ? "没做成：" + u.why : "");
    const last = Number(ReadingCard.pref("update.lastCheck", 0)) || 0;
    let when = "";
    if (last && st !== "checking" && st !== "off") {
      const d = new Date(last * 1000);
      const now = new Date();
      const hm = `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
      when = d.toDateString() === now.toDateString() ? `上次检查：今天 ${hm}` : `上次检查：${d.getMonth() + 1} 月 ${d.getDate()} 日 ${hm}`;
    }
    RCView.txt(s.uVer._d, [say, when].filter(Boolean).join(" ") || "还没检查过。");
    s.uVer._d.classList.toggle("warn", st === "none" && !!u.why);
    s.uVer.classList.toggle("run", st === "checking" || st === "installing");
    const ready = st === "ready" && !!latest;
    s.uBtn._act = ready ? "now" : "check";
    RCView.txt(s.uBtn._label, ready ? "现在更新" : st === "checking" ? "检查中…" : "检查更新");
    s.uBtn.classList.toggle("rc-primary", ready);
    s.uBtn.disabled = st === "checking" || st === "installing";
    RCView.hide(s.uBtn, st === "off");
    s.uAuto._set(!!u.auto);
    RCView.txt(s.uAutoRow._d, !u.auto ? "关着：有新版时提醒你，由你决定什么时候换。" : st === "none" && u.why ? "更新地址恢复以后，停下计时、存好内容时自动换上新版。" : "停下计时、存好内容以后，自动换上新版。");
    RCView.hide(s.uAutoRow, st === "off");
    RCView.hide(s.uBack, st === "off");
    RCView.txt(s.uBackV, u.back || "");
    RCView.txt(s.uBack._d, u.back ? "用换版本前存的那一份退回去，之后跳过现在这一版。" : "还没有可以退回的版本。");
    s.uBack.disabled = !u.back || st === "installing";
  },
  async updAct(view, a) {
    const s = view.s;
    if (a === "check") {
      RCView.txt(s.uVer._d, "正在检查更新…");
      s.uBtn.disabled = true;
    } else if (a === "now") RCView.txt(s.uVer._d, "正在换新版…");
    let r = null;
    try {
      r = await ReadingCard.updateDo(a);
    } catch (e) {
      RCView.txt(s.uVer._d, "没做成：" + (e && e.message ? e.message : e));
      return;
    }
    if (view.dead) return;
    this.paintUpdate(view);
    if (r && r.blocked) RCView.txt(s.uVer._d, `没换：还有没保存的内容（${r.blocked}），先保存或取消，再更新。`);
  },
  backAsk(view) {
    const s = view.s;
    let u = {};
    try {
      u = ReadingCard.updateInfo({ quiet: true }) || {};
    } catch (e) {}
    if (!u.back) return;
    const E = (...a) => this.E(view, ...a);
    s.uBackBar.replaceChildren(
      E("span", { class: "rc-s-cft", text: `退回到 ${u.back}？现有卡片的内容都在。` }),
      E("span", { class: "rc-grow" }),
      RCView.btn(view.doc, { kind: "ghost", cls: "rc-s-no", text: "取消", onclick: () => RCView.hide(s.uBackBar, true) }),
      RCView.btn(view.doc, { cls: "rc-s-yes-danger", text: `退回 ${u.back}`, onclick: async () => {
        RCView.hide(s.uBackBar, true);
        await this.updAct(view, "rollback");
      } })
    );
    RCView.hide(s.uBackBar, false);
  },

  /* ---------- 第五节：关于 ---------- */
  secAbout(view) {
    const E = (...a) => this.E(view, ...a);
    const link = (cls, icon, title, desc, fn) => this.row(view, { cls: "rc-s-about " + cls, title, desc, right: E("span", { class: "rc-s-rr" }, this.icon(view, icon, icon === "chevron" ? "rc-s-chev" : "rc-s-chev2")), click: fn });
    const dir = ReadingCard.backupDir ? ReadingCard.backupDir() : "";
    let bak = null;

    const sec = this.sec(
      view,
      "rc-s-about-sec",
      "关于",
      "使用说明,帮助,GitHub,源代码,备份,数据",
      E(
        "div",
        { class: "rc-s-group" },
        link("rc-s-help", "chevron", "使用说明", "怎么接 AI、怎么读图表、每个按钮做什么。", () => ReadingCard.openHelp(null)),
        link("rc-s-gh", "out", "GitHub", "Francis-Zxp/zotero-reading-card · MIT 许可，免费", () => Zotero.launchURL(this.GITHUB)),
        (bak = link("rc-s-bak", "folder", "本机备份", dir || "Zotero 数据文件夹里的 reading-card", async () => {
          try {
            if (dir && Zotero.File.pathToFile(dir).exists()) Zotero.launchFile(dir);
            else RCView.txt(bak._d, "第一次保存卡片以后，才会有这个文件夹。");
          } catch (e) {
            Zotero.logError(e);
          }
        }))
      )
    );
    if (bak && dir) RCView.attr(bak._d, "title", dir);
    return sec;
  },

  /* ---------- 从别处打开到某一格（卡上的“改连接设置”等） ---------- */
  focus(view, f) {
    const s = view.s;
    if (!f) return;
    if (f === "look") return void view.doc.defaultView.setTimeout(() => !view.dead && s.sec3?.scrollIntoView({ block: "start", behavior: "smooth" }), 150);
    const role = { key: "text", base: "text", model: "text", extra: "text", temp: "text", vmodel: "vision", mtoken: "table", voice: "voice", face: "face", listen: "script" }[f] || "text";
    if (f === "extra" || f === "temp") this.adv(view, true);
    if (f === "guide") this.openGuide(view, true);
    else this.openEd(view, role, false);
    const ours = { voice: s.rVoice, face: s.rFace, script: s.rScript }[role];
    if (ours) return void view.doc.defaultView.setTimeout(() => !view.dead && ours.scrollIntoView({ block: "start", behavior: "smooth" }), 150);
    const el = { key: !s.base || this.norm(s.base.value) ? s.key : s.base, base: s.base, model: s.model, extra: s.extra, temp: s.temp, vmodel: s.vModel, mtoken: s.mToken, guide: s.gdRow }[f] || s.model; // 地址还空着：先填地址
    view.doc.defaultView.setTimeout(() => {
      if (view.dead) return;
      el.focus();
      if (el.select) el.select();
      try {
        el.scrollIntoView({ block: "center" });
      } catch (e) {}
    }, 150);
  },
};

// 设置页用到的几个图标（16 px 线条，和 readingcard.js 里的一套）
Object.assign(RCView.ICONS, {
  ring: ["M8 2.75a5.25 5.25 0 1 0 0 10.5 5.25 5.25 0 1 0 0-10.5z"],
  arc: ["M8 2.75a5.25 5.25 0 0 1 5.25 5.25"],
  warn: ["M8 2.6l5.6 9.8H2.4zM8 6.6v2.6M8 11h.01"],
  alert: ["M8 2.75a5.25 5.25 0 1 0 0 10.5 5.25 5.25 0 1 0 0-10.5zM8 5.2v3.3M8 10.8h.01"],
  dot: ["M8 5.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 1 0 0-5z", 1],
  out: ["M6.5 3.5h-3v9h9v-3M9.5 2.5h4v4M13.5 2.5l-6 6"],
});

/* 框架图大页面的界面。只管画和点；读论文、问模型、存进条目都交给 host（插件里是 RCAtlas，设计预览里是假的）。
   host：state() 现在的样子；on(fn) 变了就叫；其余都是动作：draw / revise / stop / set / undo / accept / openPDF / save / exportAs / open /
   library / ideas / copyIdeas / setModel / settings / dismiss。 */
(function (root) {
  "use strict";
  const XH = "http://www.w3.org/1999/xhtml";
  const esc = (s) => root.AtlasCore.esc(s);
  const I = (d) => `<svg class="i" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" aria-hidden="true">${d}</svg>`;
  const ic = {
    ok: I('<path d="M3.4 8.4l3 3 6.2-6.6"/>'), eye: I('<path d="M8 4.2v4.6M8 11.6v.01"/>'), down: I('<path d="M4.5 6.4L8 9.9l3.5-3.5"/>'), x: I('<path d="M4.4 4.4l7.2 7.2M11.6 4.4l-7.2 7.2"/>'),
    out: I('<path d="M8 10.2V2.8M5 5.6l3-2.8 3 2.8M3.2 9.6v2.6a1 1 0 0 0 1 1h7.6a1 1 0 0 0 1-1V9.6"/>'),
    up: I('<path d="M8 12.6V3.6M4.4 7.2L8 3.6l3.6 3.6" stroke-width="1.75"/>'), stop: I('<rect x="4.6" y="4.6" width="6.8" height="6.8" rx="1.4" fill="currentColor" stroke="none"/>'),
    pen: I('<path d="M3.4 12.6l.6-2.8 6.3-6.3a1.2 1.2 0 0 1 1.7 0l.5.5a1.2 1.2 0 0 1 0 1.7L6.2 12z"/>'), turn: I('<path d="M4.2 6.2A4.4 4.4 0 0 1 12.4 8a4.4 4.4 0 0 1-8.2 2.2M4 3.4v3h3"/>'),
    find: I('<circle cx="7.1" cy="7.1" r="3.9"/><path d="M10.1 10.1l2.9 2.9"/>'), page: I('<path d="M9.4 2.8H4.6a1 1 0 0 0-1 1v8.4a1 1 0 0 0 1 1h6.8a1 1 0 0 0 1-1V5.8zM9.2 3v3h3"/>'),
  };
  const orb = (s, n) => `<span class="rc-orb" data-s="${s || "idle"}" style="font-size:${n || 28}px"><i class="rc-orb-aura"></i><i class="rc-orb-body"></i><i class="rc-eyes"><b></b><b></b></i></span>`;
  const LANG = [["zh", "中文"], ["kr", "한국어"], ["en", "English"]];
  const KIND = { 对照: "实验对照", 关系: "相关", 系统: "系统", 归纳: "归纳" };
  const EXPORT = [["png", "图片", "PNG · 5280 像素宽"], ["clean", "干净版图片", "去掉页码和批注，放进 PPT"], ["svg", "矢量图", "SVG · 能在 PPT 里拆开"], ["copy", "复制图片", "直接粘贴"], ["note", "导师会问 + 出处", "存成笔记"]];
  const kindOf = (t) => KIND[t] || KIND.对照;
  const px = (n) => n.toFixed(2);

  /* Zotero 的页面有系统权限：在那里写 innerHTML 会被清洗，按钮和输入框会丢。所以一律当 XHTML 解析好再搬进来。
     文字都先过 esc；真写坏了只是这一块空着，不会执行任何东西 */
  function put(n, html) {
    const doc = n.ownerDocument, d = new doc.defaultView.DOMParser().parseFromString(`<div xmlns="${XH}">${html}</div>`, "application/xhtml+xml");
    if (d.getElementsByTagName("parsererror").length) {
      doc.defaultView.console?.error("框架图：这一块没解析成", html.slice(0, 200));
      return n.replaceChildren();
    }
    n.replaceChildren(...[...doc.importNode(d.documentElement, true).childNodes]);
  }

  // 没画之前的骨架：和成图同一个位置，画的时候一块一块换成真内容
  function ghost() {
    const r = (x, y, w, h, k) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${k || 5}"/>`;
    let s = r(56, 30, 420, 12) + r(56, 62, 760, 38, 8) + r(56, 116, 620, 14);
    for (const y of [180, 512]) {
      s += r(56, y, 92, 12) + r(80, y + 20, 300, 20, 6);
      for (let i = 0; i < 5; i++) s += r(80, y + 64 + i * 41, 32, 32, 16) + r(126, y + 73 + i * 41, 150 + ((i * 53) % 110), 14);
    }
    s += r(528, 168, 120, 12) + r(552, 188, 520, 20, 6) + `<rect x="528" y="258" width="1176" height="2"/>`;
    for (let c = 0; c < 3; c++) {
      const x = 720 + c * 333;
      s += r(x, 276, 96, 18) + r(x, 304, 220, 13) + r(x, 334, 301, 160, 4) + r(x, 556, 190 - c * 36, 20, 3) + r(x, 596, 150 - c * 30, 20, 3) + r(x, 690, 200, 14) + r(x, 770, 240, 14) + r(x, 794, 170, 14);
    }
    for (const y of [350, 560, 690, 772]) s += r(528, y, 130, 15);
    return `<svg class="at-ghost" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1760 900">${s}</svg>`;
  }

  function mount(el, host) {
    const doc = el.ownerDocument, win = doc.defaultView, S = root.AtlasSpec, F = root.AtlasFigure;
    let view = "fig", lang = "", pick = "", editing = null, open = false, res = null, size = null, shown = new Set(), menu = "", filt = "全部", word = "", dead = false, tick = 0;
    el.classList.add("at");
    put(el, `<div class="at-bar"><div class="who"></div><div class="at-seg" role="tablist"><span class="slab"></span><button data-v="fig" role="tab">这张图</button><button data-v="lib" role="tab">图库<small></small></button><button data-v="use" role="tab">可以拿来用的<small></small></button></div><div class="acts"></div></div>
<div class="at-main"><div class="at-stage"><div class="at-sheet"></div></div><div class="at-lib" hidden="hidden"></div><div class="at-note" role="status" hidden="hidden"></div><div class="at-dock"></div></div><div class="at-side"></div>`);
    const $ = (q, a) => (a || el).querySelector(q), $$ = (q, a) => [...(a || el).querySelectorAll(q)];
    const sheet = $(".at-sheet"), stage = $(".at-stage"), side = $(".at-side"), dock = $(".at-dock"), lib = $(".at-lib"), acts = $(".acts"), noteBar = $(".at-note");
    const st = () => host.state();
    const dusk = win.matchMedia("(prefers-color-scheme: dark)"), less = win.matchMedia("(prefers-reduced-motion: reduce)");
    const calm = () => el.classList.contains("still") || less.matches;
    const anim = (n, k, o) => (n && n.animate && !calm() ? n.animate(k, o) : null);
    const make = (cls, html) => {
      const n = doc.createElementNS(XH, "div");
      n.className = cls;
      if (html) put(n, html);
      return n;
    };

    /* ---------- 上面一条 ---------- */
    function bar() {
      const s = st(), it = s.item || {}, f = s.fig;
      put($(".who"), view === "fig" ? `<b>${esc(it.who)}</b><span>${esc(it.title)}</span>` : `<b>${view === "lib" ? "读过的论文，一篇一张" : "从读过的论文里攒下来的做法"}</b>`);
      for (const b of $$(".at-seg [data-v]")) {
        b.classList.toggle("on", b.dataset.v === view);
        b.setAttribute("aria-selected", String(b.dataset.v === view));
      }
      const n = s.count || {};
      $('[data-v="lib"] small').textContent = n.figs || "";
      $('[data-v="use"] small').textContent = n.ideas || "";
      const on = $(".at-seg .on"), sl = $(".at-seg .slab"), x = on.offsetLeft, w = on.offsetWidth, ox = +sl.dataset.x, ow = +sl.dataset.w;
      sl.style.width = w + "px";
      sl.style.transform = `translateX(${x}px)`;
      sl.dataset.x = x;
      sl.dataset.w = w;
      if (ow && (ox !== x || ow !== w)) anim(sl, [{ transform: `translateX(${ox}px) scaleX(${px(ow / w)})` }, { transform: `translateX(${x}px)` }], { duration: 380, easing: "cubic-bezier(.3,0,.1,1)" });
      const save = s.editable === false ? "" : s.saving ? `<button class="b solid" disabled="disabled">正在存…</button>` : !f || !f.saved ? `<button class="b solid" data-do="save">存进 Zotero</button>` : f.stale ? `<button class="b solid" data-do="save">更新附件</button>` : `<span class="at-saved">${ic.ok}已存进条目</span>`;
      put(acts, view !== "fig" || !f || s.busy ? "" : `${s.canUndo ? `<button class="b text" data-do="undo">${ic.turn}撤销</button>` : ""}<button class="b text" data-do="out" aria-expanded="${menu === "out"}">${ic.out}导出</button>${save}`);
      popup(s);
    }

    /* 两个小菜单：导出、选模型 */
    function popup(s) {
      $(".at-menu")?.remove();
      if (view !== "fig" || !menu) return;
      let m;
      if (menu === "out" && s.fig && !s.busy) m = make("at-menu", EXPORT.filter(([k]) => k !== "note" || s.editable !== false).map(([k, a, b]) => `<button data-x="${k}"><span>${a}</span><small>${b}</small></button>`).join(""));
      if (menu === "model" && !s.busy) {
        const list = s.models || [];
        m = make("at-menu" + (s.fig ? " up" : " start"), list.map((k) => `<button data-m="${esc(k)}" class="${k === s.model ? "cur" : ""}"><span>${esc(k)}</span>${k === s.model ? ic.ok : "<small></small>"}</button>`).join("") +
          `<hr/>${s.fig ? `<button data-do="redraw"><span>整张重画</span><small>1 次请求</small></button>` : ""}<button data-do="settings"><span>添加别的模型…</span><small></small></button>`);
      }
      if (!m) return;
      const b = menu === "model" && !s.fig && $(".at-start .mdl");
      if (b) {
        const a = b.getBoundingClientRect(), o = el.getBoundingClientRect();
        m.style.left = px(a.left - o.left - 10) + "px";
        m.style.top = px(a.bottom - o.top + 6) + "px";
        el.append(m);
      } else (menu === "model" ? $(".at-main") : el).append(m);
      if (menu === "model" && s.fig) m.style.transform = "translateX(-50%)";
      const base = menu === "model" && s.fig ? "translateX(-50%) " : "";
      anim(m, [{ opacity: 0, transform: base + "scale(.97) translateY(4px)" }, { opacity: 1, transform: base || "none" }], { duration: 180, easing: "cubic-bezier(.05,.7,.1,1)" });
    }
    const shut = () => {
      if (!menu) return false;
      menu = "";
      bar();
      return true;
    };

    /* ---------- 图纸 ---------- */
    function fit() {
      const w = Math.max(320, Math.min(1760, stage.clientWidth - (stage.clientWidth < 1000 ? 40 : 64))), h = size ? size.H / size.W : 900 / 1760, room = Math.max(300, stage.clientHeight - 140);
      return Math.round(Math.max(Math.min(w, room / h), Math.min(w, 760)));
    }
    function paper() {
      const s = st(), fresh = s.busy && s.busy.fresh, raw = s.busy && s.busy.raw ? s.busy.raw : s.fig && !fresh ? s.fig.raw : null;
      // 正在图上改字：别处来的刷新（刚画完、另一个窗口存了一次）先不动图纸，改完再画，打到一半的字不丢
      if (editing && s.fig && !s.busy && editing.of === (s.item || {}).key) return void (editing.late = true);
      closeEdit(false);
      res = null;
      let svg = "";
      if (raw)
        try {
          res = S.from(raw, { lang: fresh ? s.busy.lang || lang : (s.fig && s.fig.lang) || lang });
          if (res.spec.title) {
            const o = F.render(res.spec);
            svg = o.svg;
            size = o;
          } else res = null;
        } catch (e) {
          res = null;
          win.console?.error(e);
        }
      if (!svg) size = null;
      sheet.style.width = fit() + "px";
      put(sheet, (svg || ghost()) + `<div class="at-hot"></div>` + (raw || s.busy ? "" : start(s)));
      // 新长出来的部分一处一处浮上来；已经有的不动
      if (svg) {
        const now = new Set(), add = [];
        for (const g of $$("svg [data-p]", sheet)) {
          const p = g.getAttribute("data-p");
          now.add(p);
          if (!shown.has(p)) add.push(g);
        }
        if (shown.size || s.busy || s.justDrawn) add.forEach((g, i) => anim(g, [{ opacity: 0 }, { opacity: 1 }], { duration: 420, delay: Math.min(900, i * 14), easing: "ease-out", fill: "backwards" }));
        shown = now;
      } else shown = new Set();
      if (pick) mark(pick, true);
    }
    function start(s) {
      const it = s.item || {}, off = s.can === false;
      const facts = [it.pages ? `全文 ${it.pages} 页` : "全文", it.answers ? `你写的 ${it.answers} 个答案` : "", it.doubts ? `${it.doubts} 处没懂` : ""].filter(Boolean).join(" · ");
      const go = off ? `<button class="b solid big" data-do="settings">去设置里连一个模型</button>` : `<div class="at-seg" data-lang="1"><span class="slab"></span>${LANG.map(([k, n]) => `<button data-l="${k}" class="${k === lang ? "on" : ""}">${n}</button>`).join("")}</div><button class="b solid big" data-do="draw"${it.pdf ? "" : ' disabled="disabled"'}>${s.err ? "再画一次" : "开始画"}</button>`;
      return `<div class="at-start">${orb(s.err ? "error" : off ? "off" : "idle", 52)}<h2>${s.err ? "这次没画成" : "把这篇论文画成一张图"}</h2><p class="${s.err ? "bad" : ""}">${esc(s.err || (it.pdf ? `读${facts}，数字和页码都会拿去和原文对` : "这篇还没有 PDF，加进来才读得到全文"))}</p>
<div class="row">${go}</div><small>${off ? "连好以后再回来，论文只发给你自己选的那个服务" : `向 <button class="mdl" data-do="model">${esc(s.model || "模型")}${ic.down}</button> 提 1 次请求`}</small></div>`;
    }
    const slabLang = () => {
      const g = $("[data-lang]"), on = g && $(".on", g);
      if (!on) return;
      const sl = $(".slab", g);
      sl.style.width = on.offsetWidth + "px";
      sl.style.transform = `translateX(${on.offsetLeft}px)`;
    };

    /* 图上一处：亮起来、看原文、改字 */
    const node = (p) => $$("svg [data-p]", sheet).find((g) => g.getAttribute("data-p") === p);
    const own = (p) => (p && res && S.owner(p, res.items)) || p || "";
    // 选中的是一整行时，框住这一行里的所有东西
    function boxOf(p) {
      const g = p && node(p);
      if (g || !p) return g ? { r: g.getBoundingClientRect(), row: false } : null;
      const r = $$("svg [data-p]", sheet).filter((q) => S.owner(q.getAttribute("data-p"), res ? res.items : []) === p).map((q) => q.getBoundingClientRect());
      if (!r.length) return null;
      const L = Math.min(...r.map((q) => q.left)), T = Math.min(...r.map((q) => q.top)), R = Math.max(...r.map((q) => q.right)), B = Math.max(...r.map((q) => q.bottom));
      return { r: { left: L, top: T, width: R - L, height: B - T }, row: true };
    }
    function mark(p, picked) {
      const hot = $(".at-hot", sheet);
      if (!hot) return;
      if (picked) $(".at-tip", stage)?.remove();
      const g = boxOf(p);
      hot.classList.toggle("on", !!g);
      hot.classList.toggle("pick", !!picked && !!g);
      if (!g) return;
      const a = g.r, b = sheet.getBoundingClientRect(), [padX, padY] = g.row ? [8, 8] : [5, 1]; // 单独一行字自带上下的空，再往外就压到下一行
      hot.style.transform = `translate(${px(a.left - b.left - padX)}px,${px(a.top - b.top - padY)}px)`;
      hot.style.width = px(a.width + padX * 2) + "px";
      hot.style.height = px(a.height + padY * 2) + "px";
      if (!picked) return;
      const o = own(p), it = res.items.find((i) => i.path === o), pg = it && it.page, c = stage.getBoundingClientRect();
      const html = `${pg ? `<button class="b text" data-do="pdf" data-p="${esc(o)}">${ic.page}看原文 p.${esc(pg)}</button>` : ""}${g.row ? "" : `<button class="b text" data-do="edit" data-p="${esc(p)}">${ic.pen}改字</button>`}`;
      if (!html) return;
      const t = make("at-tip", html);
      stage.append(t);
      const x = Math.max(8, Math.min(c.width - t.offsetWidth - 8, a.left - c.left + stage.scrollLeft)), above = a.top - c.top > 56;
      t.style.transform = `translate(${px(x)}px,${px(a.top - c.top + stage.scrollTop + (above ? -50 : a.height + 10))}px)`;
      anim(t, [{ opacity: 0 }, { opacity: 1 }], { duration: 140 });
    }
    function choose(p) {
      pick = p;
      $(".at-tip", stage)?.remove();
      mark(p, true);
      const y = side.scrollTop;
      panel();
      side.scrollTop = y;
      const n = p && $$(".at-chk", side).find((q) => q.dataset.p === own(p));
      if (n) {
        n.classList.add("on");
        n.scrollIntoView({ block: "nearest", behavior: calm() ? "auto" : "smooth" });
      }
    }
    function edit(p) {
      const s = st(), g = node(p), key = S.json(p), v = s.fig && S.get(s.fig.raw, key);
      if (!g || s.busy || v == null || typeof v === "object") return;
      closeEdit(false);
      const a = g.getBoundingClientRect(), b = sheet.getBoundingClientRect(), t = doc.createElementNS(XH, "textarea"), tx = $("text", g) || g, fs = (parseFloat(tx.getAttribute("font-size")) || 16) * (sheet.clientWidth / 1760);
      t.className = "at-edit";
      t.value = String(v);
      t.style.cssText = `left:${px(Math.max(4, a.left - b.left - 6))}px;top:${px(a.top - b.top - 5)}px;width:${px(Math.min(b.width - (a.left - b.left) - 4, Math.max(180, a.width + 40)))}px;font-size:${px(Math.max(13, fs))}px;font-weight:${tx.getAttribute("font-weight") || 400}`;
      editing = { t, key, v: String(v), of: (s.item || {}).key };
      $(".at-tip", stage)?.remove();
      $(".at-hot", sheet).classList.remove("on");
      sheet.append(t);
      const grow = () => {
        t.style.height = "auto";
        t.style.height = t.scrollHeight + "px";
      };
      t.addEventListener("input", grow);
      grow();
      t.focus();
      t.select();
      t.addEventListener("keydown", (e) => {
        e.stopPropagation();
        if (e.isComposing) return;
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          closeEdit(true);
        } else if (e.key === "Escape") {
          e.preventDefault();
          closeEdit(false);
        }
      });
      t.addEventListener("blur", () => closeEdit(true));
    }
    function closeEdit(keep) {
      if (!editing) return;
      const { t, key, v, late } = editing, n = t.value.trim();
      editing = null;
      t.remove();
      // 标题、名字、节点清空了，那一块会整个不见：当成没改
      if (!keep || n === v || (!n && /(?:^|\.)(?:title|name|t)$/.test(key))) return void (late && paint());
      pick = "";
      host.set(key, n);
    }

    /* ---------- 右边 ---------- */
    const pageBtn = (p) => (p ? `<button class="pg" data-do="page" data-n="${esc(p)}">p.${esc(p)}</button>` : "");
    function panel() {
      const s = st(), f = s.fig;
      if (view !== "fig") return;
      // 等的时候：走到哪一步了。走过的打勾，正在走的亮着
      if (s.busy) {
        const at = s.busy.at || 0, L = s.steps || [];
        if (side.dataset.at === String(at) && $(".at-step", side)) return;
        side.dataset.at = at;
        return put(side, `<section><h3>${s.busy.fresh ? "正在画" : "正在改"}</h3>${L.map((t, i) => `<div class="at-step${i < at ? " done" : i === at ? " now" : ""}"><span class="m">${i < at ? ic.ok : ""}</span>${esc(t)}</div>`).join("")}</section><p class="at-none">可以先去看别的，关掉这一页也会接着画。</p>`);
      }
      delete side.dataset.at;
      if (!f || !res)
        return put(side, `<section><h3>画出来是什么样</h3><p class="at-none">上面一句结论。左边是怎么做的，右边把几个条件放在一起比，最该看的那一列有底色。数字后面的小字是页码。</p></section><section><h3>还会给你</h3><p class="at-none">导师看了可能会问什么，和这篇里能搬到你自己实验里的做法。</p></section>`);
      const ck = f.checks || {}, look = (i) => (ck[i.path] || {}).s === "look", list = res.items.filter((i) => i.nums.length || i.quote || i.page || look(i) || (ck[i.path] || {}).say), bad = list.filter(look), good = list.filter((i) => !look(i));
      const row = (i) => {
        const c = ck[i.path] || { s: "none" }, warn = c.s === "look", state = warn ? "look" : c.s === "ok" ? "ok" : "none";
        const more = warn
          ? `<span class="x">${esc(c.why || "没在原文里找到")}</span><span class="do"><button class="b text" data-do="pdf" data-p="${esc(i.path)}">${ic.find}去原文找</button><button class="b text" data-do="accept" data-p="${esc(i.path)}">我看过，没错</button></span>`
          : c.say ? `<span class="x">${esc(c.say)}</span>`
          : c.moved ? `<span class="x">原来写的是 p.${esc(c.moved)}，已改成找到的那一页</span>`
          : i.quote && own(pick) === i.path ? `<span class="q">${esc(i.quote)}</span>` : "";
        return `<div class="at-chk" role="button" tabindex="0" data-p="${esc(i.path)}"><span class="m ${state}">${warn ? ic.eye : state === "ok" ? ic.ok : ""}</span><span class="t">${esc(i.text || "这一处")}</span>${i.page ? `<span class="pg">p.${esc(c.page || i.page)}</span>` : "<span></span>"}${more}</div>`;
      };
      const tok = (i) => i.nums.join(" ").normalize("NFKC").match(/\d+(?:,\d{3})+(?:\.\d+)?|\d*\.\d+|\d+/g) || [], off = (i) => { const c = ck[i.path] || {}; return [...(c.miss || []), ...(c.odd || [])]; };
      const nums = list.reduce((a, i) => a + tok(i).length, 0), miss = list.reduce((a, i) => a + tok(i).filter((n) => off(i).includes(n)).length, 0), all = open || !bad.length;
      put(side, `<section><h3>和原文对过了<small>${nums ? `${nums - miss} / ${nums} 个数字` : ""}</small></h3>${bad.map(row).join("")}${good.length ? `${bad.length ? `<button class="at-fold${all ? " open" : ""}" data-do="fold">另外 ${good.length} 处${good.some((i) => (ck[i.path] || {}).say) ? "没问题" : "都找到了"}${ic.down}</button>` : ""}${all ? good.map(row).join("") : ""}` : ""}</section>` +
        (res.ask.length ? `<section><h3>导师会问</h3>${res.ask.map((q) => `<div class="at-ask"><b>${esc(q.q)}</b><p>${esc(q.a)} ${pageBtn(q.page)}</p></div>`).join("")}</section>` : "") +
        (res.reuse.length ? `<section><h3>可以拿来用</h3>${res.reuse.map((q) => `<div class="at-idea"><span class="k">${esc(q.k)}${pageBtn(q.page)}</span><b>${esc(q.what)}</b><p>${esc(q.how)}</p></div>`).join("")}</section>` : ""));
    }

    /* ---------- 坞 ---------- */
    function dockbar() {
      const s = st(), b = s.busy;
      const say = view === "fig" && s.note ? String(s.note) : "";
      if (noteBar.dataset.t !== say) {
        noteBar.dataset.t = say;
        noteBar.hidden = !say;
        if (say) {
          put(noteBar, `<span>${esc(say)}</span><button class="b text" data-do="dismiss" title="知道了">${ic.x}</button>`);
          anim(noteBar, [{ opacity: 0, transform: "translateX(-50%) translateY(8px)" }, { opacity: 1, transform: "translateX(-50%)" }], { duration: 240, easing: "cubic-bezier(.05,.7,.1,1)" });
        }
      }
      dock.hidden = view !== "fig" || (!s.fig && !b);
      if (dock.hidden) return clock(null);
      dock.classList.toggle("busy", !!b);
      const mode = b ? "busy" : "ask";
      if (dock.dataset.mode !== mode) {
        dock.dataset.mode = mode;
        put(dock, b
          ? `<span class="ob">${orb(b.s)}</span><span class="say" role="status"></span><span class="sec"></span><button class="b soft go" data-do="stop" title="停下">${ic.stop}</button>`
          : `<span class="ob">${orb("idle")}</span><input type="text" placeholder="想怎么改？比如：换成韩文、去掉用时那一行"/><button class="b text mdl" data-do="model" title="换一个模型画"><span></span>${ic.down}</button><button class="b soft go" data-do="revise" title="改（1 次请求）">${ic.up}</button>`);
      }
      const ball = $(".rc-orb", dock);
      if (b) {
        const t = $(".say", dock);
        if (t.textContent !== b.text) {
          const next = t.dataset.at !== String(b.at); // 换了一步才淡入；同一步里只是页数、行数在变，直接换字
          t.dataset.at = b.at;
          t.textContent = b.text || "";
          if (next) anim(t, [{ opacity: 0.3, transform: "translateY(4px)" }, { opacity: 1, transform: "none" }], { duration: 220 });
        }
        ball.dataset.s = b.s || "read";
      } else {
        ball.dataset.s = s.justDrawn ? "done" : "idle";
        $(".mdl span", dock).textContent = s.model || "";
      }
      clock(b);
    }
    // 等的时候数秒：看得出还活着
    function clock(b) {
      win.clearInterval(tick);
      tick = 0;
      if (!b || !b.since) return;
      const go = () => {
        const n = $(".sec", dock);
        if (n) n.textContent = Math.max(0, Math.round((Date.now() - b.since) / 1000)) + " 秒";
      };
      go();
      tick = win.setInterval(go, 1000);
    }

    /* ---------- 图库、点子 ---------- */
    // 图库里的小图：滚到跟前才画，画成一张图片，几十张也不卡
    const thumbs = new Map();
    let seer = null;
    function lazy(figs) {
      seer?.disconnect();
      seer = new win.IntersectionObserver((list) => {
        for (const e of list) {
          if (!e.isIntersecting) continue;
          seer.unobserve(e.target);
          const f = figs.find((q) => q.key === e.target.dataset.k), id = f && f.key + ":" + f.at;
          if (!f) continue;
          try {
            if (!thumbs.has(id)) thumbs.set(id, "data:image/svg+xml;charset=utf-8," + encodeURIComponent(F.render(S.from(JSON.parse(JSON.stringify(f.raw)), { lang: f.lang, clean: true }).spec).svg));
            const im = doc.createElementNS(XH, "img");
            im.alt = "";
            im.src = thumbs.get(id);
            e.target.replaceChildren(im);
            im.decode?.().then(() => anim(im, [{ opacity: 0 }, { opacity: 1 }], { duration: 260 }), () => {});
          } catch (x) {
            win.console?.error(x);
          }
        }
      }, { root: lib, rootMargin: "300px" });
      for (const n of $$(".th[data-k]", lib)) seer.observe(n);
    }
    const blank = (t) => `<div class="at-blank">${orb("idle", 44)}<p>${t}</p></div>`;
    const has = (...t) => !word || t.join(" ").toLowerCase().includes(word.toLowerCase());
    async function shelf() {
      const s = st(), v = view;
      if (v === "fig") return;
      if (v === "lib") {
        const L = (await host.library()) || { figs: [], todo: [] };
        if (dead || view !== v) return;
        const kinds = ["全部", ...new Set(L.figs.map((f) => kindOf(f.type)))], hit = L.figs.filter((f) => (filt === "全部" || kindOf(f.type) === filt) && has(f.who, f.title, f.line));
        put(lib, `<div class="in">${L.figs.length
          ? `<div class="at-find"><label>${ic.find}<input type="text" placeholder="找论文、找结论" value="${esc(word)}"/></label><span class="sp"></span>${kinds.length > 2 ? kinds.map((k) => `<button class="at-chip${k === filt ? " on" : ""}" data-k="${esc(k)}">${esc(k)}</button>`).join("") : ""}</div>
<div class="at-grid">${hit.map((f) => `<button class="at-card" data-key="${esc(f.key)}"><span class="th"${f.raw ? ` data-k="${esc(f.key)}"` : ""}>${f.raw ? "" : f.svg || ""}</span><b>${esc(f.line)}</b><small><span>${esc(f.who)}</span>${s.item && f.key === s.item.key ? '<span class="now">正在读</span>' : ""}</small></button>`).join("")}</div>${hit.length ? "" : `<p class="at-none">没有找到。换个词试试。</p>`}`
          : blank("还没有画过。读完一篇就画一张，慢慢攒成自己的图库。")}${L.todo && L.todo.length ? `<div class="at-todo"><h3>读过还没画的</h3>${L.todo.map((t) => `<div class="r"><span><b>${esc(t.who)}</b>${esc(t.title)}</span><button class="b soft" data-key="${esc(t.key)}">去画</button></div>`).join("")}</div>` : ""}</div>`);
        lazy(hit);
      } else {
        const U = (await host.ideas()) || [];
        if (dead || view !== v) return;
        const hit = U.filter((u) => has(u.what, u.how, u.who)), ks = [...new Set(hit.map((u) => u.k || "其他"))];
        put(lib, `<div class="in at-use">${U.length
          ? `<div class="at-find"><label>${ic.find}<input type="text" placeholder="找一种做法，比如：距离" value="${esc(word)}"/></label><span class="sp"></span><button class="b text" data-do="copyuse">复制成清单</button></div>${ks.map((k) => `<h3>${esc(k)}</h3>${hit.filter((u) => (u.k || "其他") === k).map((u) => `<div class="r"><b>${esc(u.what)}</b><p>${esc(u.how)}</p><button data-key="${esc(u.key)}">${esc(u.who)}${u.page ? " · p." + esc(u.page) : ""}</button></div>`).join("")}`).join("")}${hit.length ? "" : `<p class="at-none">没有找到。换个词试试。</p>`}`
          : blank("画出来的每张图都会挑出几条能搬走的做法，攒在这里。")}</div>`);
      }
      if (!lib.dataset.seen) $$(".at-card, .at-use .r, .at-todo .r", lib).slice(0, 14).forEach((n, i) => anim(n, [{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], { duration: 360, delay: i * 30, easing: "cubic-bezier(.05,.7,.1,1)", fill: "backwards" }));
      lib.dataset.seen = "1";
    }
    function go(v) {
      if (v === view) return;
      view = v;
      menu = word = "";
      filt = "全部";
      lib.dataset.seen = "";
      el.classList.toggle("wide", v !== "fig");
      lib.hidden = v === "fig";
      stage.hidden = v !== "fig";
      paint();
      if (v === "fig") anim(stage, [{ opacity: 0 }, { opacity: 1 }], { duration: 200 });
    }

    let was = "";
    function paint() {
      if (dead) return;
      const s = st(), key = (s.item || {}).key || "";
      if (key !== was) {
        // 换了一篇：上一篇选中的、展开的都不带过来
        was = key;
        pick = menu = "";
        open = false;
        shown = new Set();
        lang = "";
      }
      if (s.fig && s.fig.lang && !(s.busy && s.busy.fresh)) lang = s.fig.lang;
      if (!lang) lang = LANG.some(([k]) => k === s.lang) ? s.lang : "zh";
      el.classList.toggle("dark", s.dark === undefined ? dusk.matches : !!s.dark);
      el.classList.toggle("still", !!s.still);
      ["1", "2", "3", "4", "5"].forEach((n, i) => (s.orb && s.orb[i] ? el.style.setProperty("--orb-" + n, s.orb[i]) : el.style.removeProperty("--orb-" + n)));
      if (s.busy) menu = "";
      bar();
      if (view === "fig") {
        paper();
        panel();
        slabLang();
      } else shelf();
      dockbar();
    }

    /* ---------- 导出要用的成图 ---------- */
    function svgOf({ clean } = {}) {
      const f = st().fig, r = S.from(JSON.parse(JSON.stringify(f.raw)), { lang: f.lang, clean: !!clean });
      return F.render(r.spec);
    }
    async function pngOf({ clean, scale = 3 } = {}) {
      const o = svgOf({ clean }), im = new win.Image();
      im.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(o.svg);
      await im.decode();
      const c = doc.createElementNS(XH, "canvas");
      c.width = Math.round(o.W * scale);
      c.height = Math.round(o.H * scale);
      const g = c.getContext("2d");
      g.fillStyle = "#fff";
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(im, 0, 0, c.width, c.height);
      const b = await new Promise((r) => c.toBlob(r, "image/png"));
      if (!b) throw new Error("图太大，这台电脑画不出来");
      return new Uint8Array(await b.arrayBuffer());
    }

    /* ---------- 点 ---------- */
    const act = {
      draw: () => host.draw({ lang }), redraw: () => (shut(), host.draw({ lang })), stop: () => host.stop(), save: () => host.save(), accept: (b) => host.accept(b.dataset.p), copyuse: () => host.copyIdeas(word),
      settings: () => (shut(), host.settings()), dismiss: () => host.dismiss(), page: (b) => host.openPDF(b.dataset.n), edit: (b) => edit(b.dataset.p),
      undo: () => {
        pick = "";
        host.undo();
      },
      out: () => {
        menu = menu === "out" ? "" : "out";
        bar();
      },
      model: () => {
        menu = menu === "model" ? "" : "model";
        bar();
      },
      fold: () => {
        open = !open;
        panel();
      },
      revise: () => {
        const i = $("input", dock), v = i.value.trim();
        if (!v) return i.focus();
        i.value = "";
        host.revise(v);
      },
      pdf: (b) => {
        const it = res && res.items.find((i) => i.path === b.dataset.p);
        if (it) host.openPDF((((st().fig || {}).checks || {})[it.path] || {}).page || it.page, it.quote, it.nums);
      },
    };
    const onClick = (e) => {
      const t = e.target, hit = (q) => {
        const n = t.closest(q);
        return n && el.contains(n) ? n : null;
      };
      const b = hit("[data-do]");
      if (b) return act[b.dataset.do](b);
      const x = hit("[data-x]");
      if (x) return shut(), host.exportAs(x.dataset.x);
      const m = hit("[data-m]");
      if (m) return shut(), host.setModel(m.dataset.m);
      shut();
      const v = hit("[data-v]");
      if (v) return go(v.dataset.v);
      const l = hit("[data-l]");
      if (l) {
        lang = l.dataset.l;
        for (const q of $$("[data-l]")) q.classList.toggle("on", q === l);
        return slabLang();
      }
      const k = hit("[data-key]");
      if (k) {
        host.open(k.dataset.key);
        return go("fig");
      }
      const c = hit(".at-chip");
      if (c) {
        filt = c.dataset.k;
        return shelf();
      }
      const r = hit(".at-chk");
      if (r) return choose(r.dataset.p);
      if (hit(".at-sheet") && res && !st().busy) {
        const g = t.closest("[data-p]");
        return choose(g ? g.getAttribute("data-p") : "");
      }
      if (pick && hit(".at-stage")) choose("");
    };
    const onOver = (e) => {
      if (pick || editing || !res || st().busy) return;
      const g = e.target.closest && e.target.closest(".at-sheet [data-p]");
      mark(g ? g.getAttribute("data-p") : "");
    };
    const onLeave = () => {
      if (!pick) mark("");
    };
    const onDbl = (e) => {
      const g = e.target.closest(".at-sheet [data-p]");
      if (g && res && !st().busy) edit(g.getAttribute("data-p"));
    };
    const onKey = (e) => {
      if (e.isComposing) return;
      const t = e.target;
      if (e.key === "Escape") {
        if (!shut() && pick) choose("");
      } else if ((e.key === "Enter" || e.key === " ") && t.matches?.(".at-chk")) {
        e.preventDefault();
        choose(t.dataset.p);
      } else if (e.key === "Enter" && t.closest?.(".at-dock input")) act.revise();
    };
    // 在这一页里打的字、按的删除键不传给 Zotero 主窗口（那边会当成快捷键，删掉选中的条目）；Ctrl+W、Ctrl+Tab 这些照常
    const hush = (e) => {
      const typing = /^(input|textarea)$/i.test(e.target.localName || ""), mod = e.ctrlKey || e.metaKey || e.altKey;
      if (!mod || (typing && /^[acvxyz]$/i.test(e.key))) e.stopPropagation();
    };
    const onInput = (e) => {
      if (e.target.closest(".at-dock")) {
        const v = !!e.target.value.trim(), g = $(".go", dock);
        g.classList.toggle("solid", v);
        g.classList.toggle("soft", !v);
      }
      if (e.target.closest(".at-find")) {
        word = e.target.value;
        const p = e.target.selectionStart;
        shelf().then(() => {
          const n = $(".at-find input", lib);
          if (!n) return;
          n.focus();
          n.setSelectionRange(p, p);
        });
      }
    };
    let rt = 0;
    const onSize = () => {
      win.clearTimeout(rt);
      rt = win.setTimeout(() => {
        if (dead || view !== "fig") return;
        sheet.style.width = fit() + "px";
        if (pick) mark(pick, true);
        bar();
        slabLang();
      }, 60);
    };
    // 眼睛跟着鼠标看（和侧栏的小球一样，能在设置里关）
    let look = 0;
    const onLook = (e) => {
      if (look) return;
      look = win.requestAnimationFrame(() => {
        look = 0;
        const s = st();
        for (const o of $$(".rc-orb")) {
          if (s.follow === false || calm() || !/^(idle|done)$/.test(o.dataset.s)) {
            o.style.removeProperty("--look-x");
            o.style.removeProperty("--look-y");
            continue;
          }
          const r = o.getBoundingClientRect(), dx = e.clientX - r.left - r.width / 2, dy = e.clientY - r.top - r.height / 2, d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / 160) * 0.12;
          o.style.setProperty("--look-x", px((dx / d) * k) + "em");
          o.style.setProperty("--look-y", px((dy / d) * k) + "em");
        }
      });
    };
    const on = [[el, "click", onClick], [sheet, "mousemove", onOver], [sheet, "mouseleave", onLeave], [sheet, "dblclick", onDbl], [el, "keydown", onKey], [el, "input", onInput], [el, "mousemove", onLook], [win, "resize", onSize], [win, "keydown", hush], [win, "keypress", hush], [win, "keyup", hush], [dusk, "change", paint]];
    for (const [t, k, f] of on) t.addEventListener(k, f);
    const off = host.on(paint);
    paint();
    return {
      paint, go, choose, edit, png: pngOf, svg: (o) => svgOf(o).svg,
      destroy() {
        dead = true;
        if (off) off();
        win.clearInterval(tick);
        win.clearTimeout(rt);
        seer?.disconnect();
        for (const [t, k, f] of on) t.removeEventListener(k, f);
        el.replaceChildren();
      },
    };
  }
  root.AtlasPage = { mount, orb, ghost };
})(typeof window !== "undefined" ? window : globalThis);

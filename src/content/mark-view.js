/* 回答下面的 PDF 标注清单和页码小窗。 */
var RCMarkView = {
  // 追问还在出字时，保留前一轮展开的原句和键盘焦点。
  paintMarks(view, th, m, el, summary, past) {
    const E = (...a) => RCView.el(view.doc, ...a);
    if (!el._marks) {
      el._marks = E("div", { class: "rc-mark-result", role: "status" });
      el.append(el._marks);
    }
    const box = el._marks;
    const compact = !!(past && m.drawn?.drawn && !m.undone && !m.drawErr);
    const canWrite = !!(m.locate && !m.noWrite && m.locationPlan && !past && th.turns?.at(-1)?.marks === m);
    const countText = m.drawn && (m.drawn.drawn ? RCChat.markCount(m) : "只记进了索引");
    const busy = !!(th.drawing || th.marking || th.status === "run");
    if (box._write && box._write.disabled !== busy) box._write.disabled = busy;
    if (box._undo && box._undo.disabled !== !!th.drawing) box._undo.disabled = !!th.drawing;
    const sig = JSON.stringify([m.pending, !!m.proposal, m.locate, canWrite, m.undone, m.kept, m.drawErr, m.drawn?.target, countText, summary, compact,
      m.items?.map(x => x.moved || x.gone || x.already && x.color)]);
    if (box._sig === sig) return;
    const was = box._sig;
    box._sig = sig;
    box._undo = box._write = null;
    box.classList.remove("folded");
    box.replaceChildren();
    const line = (cls, ...kids) => box.append(E("div", { class: "rc-mark-line" + (cls ? " " + cls : "") }, ...kids));
    if (m.pending) return line("", m.pending === "commit" ? "在标进 PDF" : "在 PDF 里找原文");
    const { hits, misses } = RCChat.markResults(m);
    let group = null;
    for (const { x, at: origin, target } of hits) {
      if (m.undone && !x.already) continue;
      const go = () => RCChat.go(th, { position: x.position }, view);
      const dot = E("span", { class: "rc-mark-dot", "aria-hidden": "true" });
      dot.style.backgroundColor = x.color;
      const already = x.already ? E("small", { text: x.edited ? "早就标着，你改过，保留原色" : "早就标着" }) : null;
      const note = x.note && x.note !== "追问标注" ? E("span", { class: "rc-mark-note", text: x.note }) : null;
      if (x.kind && !x.table && !x.row && !x.col && !x.cellPreview) {
        group = null;
        const row = E("button", { type: "button", class: "rc-mark-item", "aria-expanded": "false", title: "展开原句并跳到 PDF",
          onclick: () => {
            const open = row.getAttribute("aria-expanded") === "true";
            row.setAttribute("aria-expanded", String(!open));
            row.setAttribute("title", open ? "展开原句并跳到 PDF" : "收起原句并跳到 PDF");
            go();
          } },
          E("span", { class: "rc-mark-head" }, dot, x.kind, already,
            E("span", { class: "rc-mark-at" },
              E("span", { class: "rc-mark-jump", "aria-hidden": "true" }, "跳过去", RCView.icon(view.doc, "arrow")),
              E("small", { text: origin }))),
          E("span", { class: "rc-mark-quote", text: x.text || x.quote }), note);
        box.append(row);
        continue;
      }
      // 同一列放在一起。整格的字都保留，只强调要标的数。
      const v = x.cellPreview || {}, col = v.col || x.col || "", key = origin + "|" + col;
      if (group?._key !== key) {
        group = E("div", { class: "rc-mt" + (m.proposal ? " wait" : "") }, E("div", { class: "rc-mt-h" }, E("span", { text: origin }), col ? E("span", { text: col + " 列" }) : null));
        group._key = key;
        box.append(group);
      }
      const row = v.row || x.row, word = target || v.text || x.text || x.quote || "";
      const cell = E("b", {}, E("i", { text: v.before || "" }), E("mark", { text: word }), E("i", { text: v.after || "" }));
      const say = [origin, row, col, word].filter(Boolean).join("，");
      const one = Array.from((v.before || "") + word + (v.after || "")).length <= 18;
      const status = x.already ? "早就标着" : m.locate ? "原文位置" : m.proposal ? "要标这里" : "已经标上";
      const button = E("button", { type: "button", class: "rc-mt-r" + (row ? "" : " long") + (one ? " one" : ""), title: "在论文里看", "aria-label": say + "，" + status + "，点一下去看原文", onclick: go },
        row ? E("span", {}, row, E("small", { text: " 行" })) : null, cell);
      if (x.kind) button.setAttribute("aria-description", [x.kind, note?.textContent].filter(Boolean).join("，"));
      group.append(x.kind || already ? E("label", { class: "rc-mark-cell" }, button,
        E("span", { class: "rc-mark-head" }, dot, x.kind, already, note)) : button);
    }
    if (misses.length) {
      const details = E("div", { class: "rc-mark-misses", hidden: true });
      const toggle = RCView.btn(view.doc, { kind: "ghost", cls: "rc-mark-toggle", icon: "chevron",
        text: "还有 " + misses.length + (m.locate ? " 处没找到" : " 处没标上"),
        onclick: () => {
          details.hidden = !details.hidden;
          toggle.setAttribute("aria-expanded", String(!details.hidden));
        } });
      toggle.setAttribute("aria-expanded", "false");
      for (const { x, message } of misses) {
        const at = x.page && th.pages.filter(p => p.label === String(x.page)).length === 1;
        details.append(E("div", { class: "rc-mark-line rc-mark-miss" }, E("span", { class: "rc-mark-reason", text: message }),
          x.page ? at ? E("button", { type: "button", class: "rc-pgl", text: "p." + x.page, title: "看第 " + x.page + " 页最像的那句", onclick: (e) => (typeof RCCite === "undefined" ? RCChat.goPage(view, String(x.page), th) : RCCite.open(view, th, e.currentTarget, String(x.page), [{ t: String(x.exact || x.quote || x.text || ""), w: 1 }, { t: String(x.note || ""), w: 0.5 }])) }) : E("small", { text: "p." + x.page }) : null));
      }
      box.append(toggle, details);
    }
    if (m.background) line("", "在后台打开了 PDF 核对。");
    if (m.undone) line("", m.moved ? "已在后面的对话里换色" : "已撤销" + (m.kept ? "，你改过的 " + m.kept + " 处留着" : ""));
    else if (m.drawn && (m.drawn.drawn || !hits.length)) {
      const count = compact ? RCChat.pastButton(view, box, countText) : E("span", { text: countText });
      count.classList.add("rc-mark-count");
      line("done", RCView.icon(view.doc, "check"), count,
        (box._undo = RCView.btn(view.doc, { kind: "ghost", cls: "rc-mark-undo", text: "撤销", title: "只撤销这次标注", disabled: !!th.drawing, onclick: () => RCChat.undraw(view, m, th) })));
      if (compact) box.prepend(box.lastChild);
    } else if (m.proposal) line("", E("span", { class: "rc-mark-count", text: "点一行，先看它在原文哪里" }));
    if (m.drawErr) line("", m.drawErr);
    else if (summary && !m.locate && !m.drawn && !m.proposal && !m.undone && !hits.length && !misses.length)
      line("", m.items?.some(x => x.gone) ? "原来的标注已不在这里" : "没有往 PDF 里标东西。");
    if (canWrite && hits.length) {
      box._write = RCView.btn(view.doc, { kind: "primary", cls: "rc-mark-write", text: "标进 PDF", disabled: busy,
        onclick: () => RCChat.writeLocations(th, m) });
      box.append(box._write);
    }
    // 刚标完、刚撤销：结果那一行在下面看不见的话，往上推到看得见
    if (!past && was && (m.drawn || m.undone || (!m.proposal && hits.length))) RCView.later(view, () => {
      const sc = view.chatSc, under = box.getBoundingClientRect().bottom + 32 - sc.getBoundingClientRect().bottom;
      if (sc.clientHeight && box.offsetHeight && under > 0) sc.scrollTop += under;
    }, 0);
  },

  // 流式回答里的页码可以先跳转。等回答结束，再依次配上这轮核实过的原句。
  bindPages(view, th, md, cites) {
    if (md._boundCites === (cites || null)) return;
    md._boundCites = cites || null;
    const counts = new Map();
    for (const link of md.querySelectorAll(".rc-pgl[data-page]")) {
      const page = link.dataset.page, index = counts.get(page) || 0;
      counts.set(page, index + 1);
      const at = (cites || []).filter(c => c.page === page);
      link._cite = at[index];
      const c = link._cite;
      link.setAttribute("aria-description", c?.quote ? [c.quote, c.note].filter(Boolean).join(" ") : "看第 " + page + " 页的原句");
      if (!link.hasAttribute("aria-haspopup")) this.bindPage(view, th, link, page);
    }
    if (counts.size && typeof RCCite !== "undefined") RCCite.warm(view, th);
  },
  bindPage(view, th, link, page) {
    const E = (...a) => RCView.el(view.doc, ...a);
    let pop, timer;
    const stay = () => RCView.cancel(view, timer);
    const close = () => {
      stay();
      pop?.remove();
      pop = null;
      link.setAttribute("aria-expanded", "false");
    };
    // 从页码移到小窗时留一点时间，Tab 也能进到“跳过去”。
    const leave = () => {
      stay();
      timer = RCView.later(view, () => {
        const focus = view.doc.activeElement;
        if (focus !== link && !pop?.contains(focus)) close();
      }, 160);
    };
    const key = e => {
      if (pop && e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        link.focus({ preventScroll: true });
        close();
      } else if (e.key === "Enter" && e.target === link) close();
    };
    // 正文里讲这张图的几句：一句一行，点哪句去哪句。有译文的先给看译文
    const rows = (r) => r.list.map((one) => {
      const u = r.K.list[one.j], b = E("button", { type: "button", class: "rc-cite-i", title: u.text, onclick: () => {
        for (const x of b.parentNode.querySelectorAll("[aria-current]")) x.removeAttribute("aria-current");
        b.setAttribute("aria-current", "true");
        RCCite.step(view, th, r, one, b).catch((e) => Zotero.logError(e));
      } }, E("small", { text: "p." + u.page }), E("span", { text: one.text }));
      return b;
    });
    const show = () => {
      stay();
      if (pop) return;
      view.chatSc.querySelector(".rc-mark-pop")?._close();
      const c = link._cite;
      const jump = RCView.btn(view.doc, { kind: "ghost", text: c?.quote ? "跳过去" : "跳到第 " + page + " 页", onclick: () => { close(); link.click(); } });
      const mine = pop = E("span", { class: "rc-mark-pop", role: "dialog", "aria-label": "第 " + page + " 页",
        onpointerenter: stay, onpointerleave: leave, onfocusin: stay, onfocusout: leave, onkeydown: key },
        c?.quote ? E("span", { class: "rc-mark-pop-body" }, E("span", { class: "rc-mark-quote", text: c.quote }),
          c.note ? E("span", { class: "rc-mark-note", text: c.note }) : null) : null, jump);
      pop._close = close;
      link.after(pop);
      link.setAttribute("aria-expanded", "true");
      place();
      // 模型没给原句：在本机找，找到了先给看一眼。论文没打开、也没读过的不为这个去开
      const att = (th.att || th.plan?.att)?.id;
      if (!c?.quote && att && typeof RCCite !== "undefined" && typeof RCListen !== "undefined" && (RCListen.books.has(att) || RCListen.desk(att))) RCCite.find(th, link, page).then((r) => {
        if (pop !== mine || !r) return;
        const list = !!r.frame && r.list.length > 0, quote = !r.frame && r.js.length && !r.page ? r.K.list[r.js[0]] : null;
        if (!list && !quote) return;
        pop.classList.toggle("rc-cite", list);
        pop.prepend(E("span", { class: "rc-mark-pop-body" }, ...(list ? [E("small", { class: "rc-cite-h", text: `正文里讲${r.name ? r.name + " " : "这张图"}的 ${r.list.length} 处` }), ...rows(r)] :
          [r.rough ? E("small", { class: "rc-cite-h", text: "这一页上最像的一句" }) : null, E("span", { class: "rc-mark-quote", text: quote.table ? quote.text.split("\n")[0] : quote.text }), r.K.to[r.js[0]] ? E("span", { class: "rc-mark-note", text: r.K.to[r.js[0]] }) : null])));
        RCView.txt(jump._label || jump, list ? "看图" : "跳过去");
        place();
      }).catch((e) => Zotero.logError(e));
    };
    const place = () => {
      const sc = view.chatSc.getBoundingClientRect(), a = link.getBoundingClientRect();
      // 窗口坐标换成定位容器内的坐标。只补容器自己滚过的距离。
      const parent = pop.offsetParent || view.chatSc, r = parent.getBoundingClientRect();
      const top = r.top + (parent.clientTop || 0) - parent.scrollTop;
      const left = r.left + (parent.clientLeft || 0) - (parent.scrollLeft || 0);
      const width = view.chatSc.clientWidth || sc.width;
      const gap = 8 * RCView.unit(view), above = a.top - sc.top, below = sc.bottom - a.bottom;
      pop.style.maxWidth = Math.max(0, width - 2 * gap) + "px";
      pop.style.maxHeight = Math.max(0, Math.max(above, below) - 2 * gap) + "px";
      const up = pop.offsetHeight + 2 * gap > below && above > below;
      pop.style.top = Math.round((up ? a.top - gap - pop.offsetHeight : a.bottom + gap) - top) + "px";
      pop.style.left = Math.round(sc.left + Math.max(gap, Math.min(a.left - sc.left, width - pop.offsetWidth - gap)) - left) + "px";
    };
    for (const k of ["title", "data-tip"]) link.removeAttribute(k); // 有小窗了，不再叠一条提示
    link.setAttribute("aria-haspopup", "dialog");
    link.setAttribute("aria-expanded", "false");
    link.addEventListener("pointerenter", e => { if (e.pointerType !== "touch") show(); });
    link.addEventListener("pointerleave", leave);
    link.addEventListener("focus", show);
    link.addEventListener("blur", leave);
    link.addEventListener("keydown", key);
    link.addEventListener("click", () => { if (pop?.classList.contains("rc-cite")) stay(); else close(); }); // 列着几处的留着：一处处点过去看
  },
};

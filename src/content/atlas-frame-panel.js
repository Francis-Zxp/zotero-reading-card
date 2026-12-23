/* 研究框架图右栏。关系和节点的引文沿用论文图的核对、改正和跳页。 */
(function (root) {
  "use strict";
  const esc = s => root.AtlasCore.esc(s);
  const list = a => Array.isArray(a) ? a : [];
  const str = s => typeof s === "string" ? s.trim() : "";
  const why = {
    概念框架: "用连线说明变量之间的关系，区分假设和已观察到的关联。",
    作用机制: "沿路径逐步读，看到起点和结果之间发生了什么。",
    研究流程: "沿步骤追踪资料从哪里来，经过哪些处理，最后得到什么。",
    系统架构: "按模块看输入、输出和彼此传递的信息。"
  };
  const terms = {
    direct: "直接路径", association: "无方向关联", indirect: "间接路径", both: "双向关系",
    feedback: "反馈", moderate: "调节", stage: "阶段衔接", ns: "不显著", part: "组成维度",
    weak: "细线", strong: "粗线", rect: "矩形", process: "过程框", concept: "胶囊形", decision: "菱形", storage: "圆柱"
  };
  const layout = {
    row: "位置重叠，已向下挪开。", group: "这个节点的分区不完整，请确认它属于哪一组。",
    backtrack: "这条线从右往左跨过了来源分区，请确认资料流向。",
    overlap: "分区会盖住其他内容，已省去外框。", ring: "这组节点不适合排成环形，已改用网格。",
    long: "文字过长，图上只显示了一部分。", label: "线上放不下的标注移到了图下。",
    route: "找不到避开其他内容的路线，这条线没画出来。", id: "编号缺失或重复，已临时补号。",
    t: "节点没有名称，暂用编号显示。", kind: "关系类型无法识别，这条线没画出来。", to: "没找到调节的对象，这条线没画出来。"
  };

  const micros = {
    isovist: "全周平面视域", sector120: "前方 120° 视域", section: "视线遮挡剖面", aisle: "走道采样点可见性",
    scale5: "五点量表", scale7: "七点量表", scatter: "散点与斜率示意"
  };
  const zones = { context: "情境横带", stage: "阶段竖带", stream: "来源横带", compare: "左右对比", system: "系统边界" };
  const roles = { input: "材料或中间数据", core: "核心机制或处理", output: "产出", control: "控制项" };

  function html(res, f, opts, review) {
    const { raw } = f, a = f.audit || {}, type = str(raw.type);
    const art = raw.look === "art";
    const reason = res.why || (art ? "还没有读图讲解，请对照原文。" : "没有提供选型理由。" + (Object.hasOwn(why, type) ? why[type] : ""));
    const paths = value => art ? str(value) : root.AtlasFrame.locate(raw, res, value);
    const caption = p => res.items.find(i => i.path === p || p.startsWith(i.path + "."))?.text || "";
    const ends = e => res.nodes.filter(q => q.id === e?.from || q.id === e?.to).map(q => q.p);
    const focus = (p, body) => p ? `<button data-do="focus" data-p="${esc(p)}" data-tip="在图上看">${body}</button>` : `<span>${body}</span>`;
    const note = (p, tag, text, page) => {
      const link = page && !f.orphan ? `<button class="pg" data-do="page" data-n="${esc(page)}">看原文 p.${esc(page)}</button>` : "";
      return `<div class="at-idea">${focus(p, `<span class="k">${esc(tag)}</span>${esc(text)}`)}${link}</div>`;
    };
    const name = id => res.nodes.find(n => n.id === id)?.t || res.edges.find(e => e.id === id)?.label || id;
    const edge = e => [name(e.from), e.kind === "part" ? "包含" : e.kind === "association" ? "—" : e.kind === "both" ? "↔" : "→", name(e.to)].join(" ");
    function change(x, proposed, i) {
      const [k, n, key] = str(x.path).split("."), removed = k === "edges" && !key && x.to === null, added = k === "edges" && !key && x.from === null && x.to;
      const p = (!(added && proposed) && paths(x.target)) || paths(added ? proposed ? ends(x.to) : x.path : removed && !proposed ? ends(x.from) : x.path);
      if (added) return `<div class="at-idea">${focus(p, `<span class="k">${proposed ? "请判断，建议补一条线" : "补了一条线"}</span><b>${esc(edge(x.to))}</b>${esc(x.reason)}`)}</div>`;
      const label = k === "lessons" ? "画法" : k === "title" ? "标题" : k === "sub" ? "副标题" : removed ? "关系" : caption(p) || raw[k]?.[n]?.t;
      const value = v => {
        if (v == null || v === "") return "未标注";
        const names = key === "micro" ? micros : key === "role" ? roles : k === "groups" && key === "kind" ? zones :
          ["shape", "kind", "strength"].includes(key) ? terms : null;
        if (names && Object.hasOwn(names, v)) return names[v];
        if (key === "from" || key === "to") return name(v);
        return key === "page" ? "p." + v : key === "quote" && str(v).length > 60 ? str(v).slice(0, 60) + "…" : v;
      };
      const from = removed && x.from ? edge(x.from) : value(x.from);
      const to = removed ? "去掉这条线" : x.to !== "" ? value(x.to) : key === "micro" ? "去掉小图" : "去掉标注";
      // 图上的字可以一键采用。采用过、又没再改的，写明已采用。
      const word = proposed && /^(?:title|sub|nodes\.\d+\.(?:t|sub|bullets\.\d+))$/.test(x.path) && typeof x.to === "string";
      const now = word && String(x.path.split(".").reduce((v, q) => v?.[q], raw) ?? ""), done = word && now === x.to;
      const tag = [done ? "已采用" : proposed ? "请判断，建议这样改" : "已改", label].filter(Boolean).join(" · ");
      const take = word && !done && now === String(x.from ?? "") ? `<button class="b soft" data-do="take" data-n="${i}">采用</button>` : "";
      return `<div class="at-idea">${focus(p, `<span class="k">${esc(tag)}</span><b>${esc(from)} → ${esc(to)}</b>${esc(x.reason)}`)}${take}</div>`;
    }
    // 摘句和页码的校正只报个数，出处那一栏已经是改好的。
    const cited = x => /\.(?:page|quote)$/.test(str(x?.path)), proof = list(a.fixes).filter(cited).length;
    let issues = "";
    if (art) {
      const fixes = list(a.fixes).filter(Boolean);
      if (fixes.length) issues += `<p class="at-count">改了 ${fixes.length} 处。${esc([...new Set(fixes.map(f => str(f.reason)))].join("、"))}</p>`;
      for (const x of list(a.suggestions)) if (x) issues += note("", "建议修改", x.from + " → " + x.to);
    } else issues = list(a.fixes).filter(x => !cited(x)).map(x => change(x, false)).join("") + list(a.suggestions).map((x, i) => change(x, true, i)).join("");
    if (art && a.fail) issues += `<p class="at-count">${root.AtlasDraw.reviewFailed}</p>`;
    const warnings = list(a.warn), extra = warnings.length - 3;
    warnings.slice(0, art && !opts.more ? 3 : warnings.length).forEach((w, i) => { issues += note(paths(a.warnPaths?.[i]), "请你判断", w); });
    if (art && extra > 0) issues += `<button class="at-fold" data-do="second" aria-expanded="${!!opts.more}">${opts.more ? "收起其余疑问" : "另外 " + extra + " 条疑问，展开看"}</button>`;
    if (!art && a.fail) issues += `<p class="at-count">审稿没完成，${esc(a.fail)}</p>`;
    const rest = [proof && `${proof} 处摘句和页码对准了原文。`, Number.isSafeInteger(a.skipped) && a.skipped > 0 && `${a.skipped} 处改动没采用，位置或写法和图对不上。想再查就点「再核对一次」。`].filter(Boolean).join("");
    if (!issues) issues = `<p class="at-count">${f.audit ? "这次没有提出修改。" : "还没有审稿。"}</p>`;
    if (rest) issues += `<p class="at-count">${esc(rest)}</p>`;
    for (const [i, w] of res.warn.entries()) {
      const code = w.split(".").at(-1);
      if (code === "source") continue;
      const p = res.warnPaths[i];
      const text = Object.hasOwn(layout, code) ? layout[code] : "有内容没能画出来，请在导出前检查。";
      issues += note(p, ["排版提示", caption(p)].filter(Boolean).join(" · "), text);
    }

    // 引擎给每种排法打分，越低越清楚。看得清的图在 130 以内，过了 180 就是线缠在一起了。
    if (res.score > 180) issues += `<div class="at-idea"><span><span class="k">排版提示 · 整张图</span>这张图关系太多，线缠在一起了。可以让 AI 只留主要的几条，会再请 AI 三次。</span><button class="b soft" data-do="thin">写好要求，等我发送</button></div>`;
    for (const p of list(res.cut)) issues += note(p, "排版提示 · " + caption(p), "这一格字太多，图上只放了一部分。鼠标停在格子上能看全。");

    let evidence = "";
    const items = [...res.items].sort((a, b) => Number(b.path.startsWith("edges.")) - Number(a.path.startsWith("edges.")));
    for (const it of items) {
      const kind = res.edges.find(e => e.p === it.path)?.kind;
      const [hit, ...extra] = list(a.evidence).filter(q => q?.path === it.path);
      const info = str(hit?.weak) || (kind === "association" ? "这条线没有箭头，只表示相关，不能据此推断因果。" : kind === "ns" ? "关系未达到显著水平，不能断定效应为零。" : "");
      const missing = !root.AtlasAsk.isQuote(root.AtlasAsk.clean(it.quote)) ? "缺少可核对的原句，请核实。" : !(it.page || f.checks?.[it.path]?.page) ? "缺少页码，请核实。" : "";
      const alt = str(hit?.quote) && (hit.quote !== it.quote || String(hit.page) !== it.page) ? "候选原句“" + hit.quote + "”待核实。" : "";
      if (art || missing || info || alt) evidence += note(paths(hit?.target) || paths(it.path), it.text,
        [art && it.quote, missing, info, alt].filter(Boolean).join(" "), alt ? hit.page : art && (f.checks?.[it.path]?.page || it.page));
      for (const q of extra) if (q.weak) evidence += note(paths(q.target) || paths(it.path), it.text, q.weak);
    }
    // 引文逐字对上，也可能不足以支持箭头方向。核对标题只总结数字和引文。
    evidence += review(items, { ...f, audit: null }, opts);
    const lessons = res.lessons.map((t, i) => {
      const on = list(f.lessons).includes(t);
      return `<div class="at-idea">${focus(res.lessonPaths[i], esc(t))}<button class="b soft" data-do="lesson" data-n="${i}" aria-pressed="${on}" data-tip="${on ? "从做法里移除" : "收进做法"}">${on ? "已收进做法" : "收进做法"}</button></div>`;
    }).join("");
    const details = list(res.details).map((t, i) => note(res.detailPaths[i], "", t)).join("");
    return `<section class="at-second"><h3>${art ? "这张图怎么读" : "画的是哪一种"}</h3><b>${esc(type)}</b><p class="at-count">${esc(reason)}</p></section>` +
      (details ? `<section><h3>图上没写全的内容</h3>${details}</section>` : "") +
      `<section class="at-second"><h3>${art ? "排版和图意核对" : "审稿人挑的"}</h3>${issues}</section>` +
      `<section><h3>${art ? "每一站的出处" : "每条关系的出处"}</h3>${evidence}</section>` +
      `<section><h3>这张图教你什么</h3>${lessons || "这张图还没有画法讲解。"}</section>`;
  }

  root.AtlasFramePanel = { html, micros, zones };
})(typeof window !== "undefined" ? window : globalThis);

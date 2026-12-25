/* 论文图大页面的界面。只管画和点；读论文、问模型、存进条目都交给 host（插件里是 RCAtlas，设计预览里是假的）。
   host：state() 现在的样子；on(fn) 变了就叫；其余都是动作：draw / revise / stop / set / undo / accept / openPDF / save / exportAs / open /
   library / ideas / copyIdeas / setModel / settings / dismiss。 */
(function (root) {
  "use strict";
  const XH = "http://www.w3.org/1999/xhtml";
  const esc = (s) => root.AtlasCore.esc(s);
  // 没填作者的论文，“作者 年份”那里顶替的就是题名，只写一遍
  const heading = (o, row) => String(o.title).startsWith(o.who) ? `<span><b>${esc(o.title)}</b></span>` : row ? `<span><b>${esc(o.who)}</b>${esc(o.title)}</span>` : `<b>${esc(o.who)}</b><span>${esc(o.title)}</span>`;
  const I = (d) => `<svg class="i" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" aria-hidden="true">${d}</svg>`;
  const ic = {
    ok: I('<path d="M3.4 8.4l3 3 6.2-6.6"/>'), eye: I('<path d="M8 4.2v4.6M8 11.6v.01"/>'), down: I('<path d="M4.5 6.4L8 9.9l3.5-3.5"/>'), x: I('<path d="M4.4 4.4l7.2 7.2M11.6 4.4l-7.2 7.2"/>'),
    out: I('<path d="M8 10.2V2.8M5 5.6l3-2.8 3 2.8M3.2 9.6v2.6a1 1 0 0 0 1 1h7.6a1 1 0 0 0 1-1V9.6"/>'),
    up: I('<path d="M8 12.6V3.6M4.4 7.2L8 3.6l3.6 3.6" stroke-width="1.75"/>'), stop: I('<rect x="4.6" y="4.6" width="6.8" height="6.8" rx="1.4" fill="currentColor" stroke="none"/>'),
    pen: I('<path d="M3.4 12.6l.6-2.8 6.3-6.3a1.2 1.2 0 0 1 1.7 0l.5.5a1.2 1.2 0 0 1 0 1.7L6.2 12z"/>'), turn: I('<path d="M4.2 6.2A4.4 4.4 0 0 1 12.4 8a4.4 4.4 0 0 1-8.2 2.2M4 3.4v3h3"/>'),
    plus: I('<path d="M8 3.4v9.2M3.4 8h9.2"/>'),
    wide: I('<path d="M2.6 3.6v8.8M13.4 3.6v8.8M5 8h6M6.6 6.2L4.8 8l1.8 1.8M9.4 6.2L11.2 8l-1.8 1.8"/>'), whole: I('<path d="M3 5.6V3.8a.8.8 0 0 1 .8-.8h1.8M10.4 3h1.8a.8.8 0 0 1 .8.8v1.8M13 10.4v1.8a.8.8 0 0 1-.8.8h-1.8M5.6 13H3.8a.8.8 0 0 1-.8-.8v-1.8"/>'),
    find: I('<circle cx="7.1" cy="7.1" r="3.9"/><path d="M10.1 10.1l2.9 2.9"/>'), page: I('<path d="M9.4 2.8H4.6a1 1 0 0 0-1 1v8.4a1 1 0 0 0 1 1h6.8a1 1 0 0 0 1-1V5.8zM9.2 3v3h3"/>'),
  };
  const orb = (s, n) => `<span class="rc-orb" data-s="${s || "idle"}" style="font-size:${n || 28}px"><i class="rc-orb-aura"></i><i class="rc-orb-body"></i><i class="rc-eyes"><b></b><b></b></i></span>`;
  const LANG = [["zh", "中文"], ["kr", "한국어"], ["en", "English"]];
  const NAMES = { overview: "结果总览图", frame: "研究框架图" };
  const LOOKS = [["plain", "极简灰"], ["art", "插图"]];
  const options = (list, value) => list.map(([k, label]) => `<option value="${esc(k)}"${value === k ? ' selected="selected"' : ""}>${esc(label)}</option>`).join("");
  const types = (first, value) => options([["", first], ...root.AtlasFrameFlow.types.map(t => [t, t])], value);
  const before = s => s.kind === "frame" ? s.steps.join(" → ") : "点一次就行。它会自己做三步：" + s.steps.join(" → ") + "（共 3 次请求）";
  const caution = (art, model) => art && /flash|mini|lite/i.test(model) ? '<p class="at-caution">这个模型更适合极简灰。选插图也可以，画完请多看一眼箭头和数字。</p>' : "";
  const count = art => `<small class="at-cost">${art ? "插图" : "极简灰"} · 通常 3 次请求</small>`;
  const KIND = { 对照: "实验对照", 关系: "相关", 系统: "系统", 归纳: "归纳" };
  const EXPORT = [["png", "图片", "PNG · 5280 像素宽"], ["clean", "干净版图片", "去掉页码和批注，放进 PPT"], ["svg", "矢量图", "SVG · 能在 PPT 里拆开"], ["copy", "复制图片", "直接粘贴"], ["note", "导师会问 + 出处", "存成笔记"]];
  const kindOf = (t) => KIND[t] || KIND.对照;
  const px = (n) => n.toFixed(2);

  /* Zotero 的页面有系统权限：在那里写 innerHTML 会被清洗，按钮和输入框会丢。所以一律当 XHTML 解析好再搬进来。
     文字都先过 esc；真写坏了只是这一块空着，不会执行任何东西 */
  function put(n, html) {
    const doc = n.ownerDocument, d = new doc.defaultView.DOMParser().parseFromString(`<div xmlns="${XH}">${html}</div>`, "application/xhtml+xml");
    if (d.getElementsByTagName("parsererror").length) {
      doc.defaultView.console?.error("论文图：这一块没解析成", html.slice(0, 200));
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

  // 小样用同一个虚构实验，让人一眼看出两种画法的区别。
  function looks(current) {
    const text = (x, y, t) => `<text x="${x}" y="${y}" font-size="12" text-anchor="middle">${t}</text>`;
    const cell = (x, y, t, key) => `<g fill="${key ? "#2B57B8" : "#2B2F38"}"><rect x="${x - 42}" y="${y - 16}" width="84" height="24" rx="3" stroke="currentColor" color="${key ? "#2B57B8" : "#2B2F38"}" fill="${key ? "#E6ECFA" : "#fff"}"/>${text(x, y, t)}</g>`;
    const plain = [4, 88].map(y => `<rect x="6" y="${y}" width="252" height="44" fill="#F4F5F9" stroke="#D9DDE8" stroke-dasharray="4 3"/>`).join("") +
      '<path d="M72 38 C72 64 120 62 120 92 M192 38 C192 64 144 62 144 92" fill="none" stroke="#4A4F5B"/><path d="M117 90h6l-3 6z M141 90h6l-3 6z" fill="#4A4F5B"/>' +
      cell(72, 30, "暖光阅读") + cell(192, 30, "冷光阅读") + cell(132, 113, "比较用时", true);
    const lane = (y, color, bg, name, length) => `<g transform="translate(0,${y})" fill="${color}">
      <rect x="6" width="252" height="60" fill="${bg}"/>${text(29, 34, name)}
      <path d="M55 44h20m-10 0V26l12-12 6 6M74 26l14-12 6 12z" stroke-width="2" stroke="${color}" fill="none"/>
      <path d="M75 30h19l8 11H71z" opacity=".18"/><path d="M76 44h22M108 30h15" stroke="currentColor"/>
      <path d="M122 27l5 3-5 3z"/><circle cx="151" cy="30" r="15" fill="#fff" stroke="${color}" stroke-width="2"/>
      <path d="M151 19v11l7 4M147 11h8M179 15v30" stroke="${color}" stroke-width="2" fill="none"/>
      <rect x="179" y="25" width="${length}" height="10"/></g>`;
    const art = lane(5, "#2F6DB5", "#EAF1FA", "暖光", 44) + lane(71, "#1E8E72", "#E9F6F1", "冷光", 66);
    const card = ([k, name]) => `<button data-do="look" data-look="${k}" aria-pressed="${k === current}">
      <svg class="at-sample" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 264 136" aria-label="虚构的${name}小样" role="img">${k === "art" ? art : plain}</svg>
      <b>${name}</b><small>${k === "art" ? "画出方法和对象，适合强模型。" : "本机排好步骤和关系，适合所有模型。"}</small></button>`;
    return `<div class="at-looks">${LOOKS.map(card).join("")}</div>`;
  }
  function sample() {
    const text = (x, y, t) => `<text x="${x}" y="${y}" fill="#304b54" font-size="14" text-anchor="middle">${t}</text>`;
    const body = text(220, 22, "矮绿植组走神次数较少") + text(65, 53, "坐下写字") + text(65, 81, "记录走神") + text(177, 53, "无绿植") + text(177, 81, "矮绿植") + '<path d="M120 38v52" stroke="#9eacb2"/><rect x="216" y="40" width="148" height="16" fill="#9aadb6"/><rect x="216" y="68" width="66" height="16" fill="#508b80"/>' + text(392, 53, "9 次") + text(310, 81, "4 次");
    return `<svg class="at-sample" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 440 102" role="img" aria-label="虚构结果总览图小样">${body}</svg>`;
  }

  const pageBtn = (p) => (p ? `<button class="pg" data-do="page" data-n="${esc(p)}">p.${esc(p)}</button>` : "");

  // 换上去的数要像原来那个：小数位一样多、大小差不多，或者只是少写、舍掉了一位。1.1 和“40 人”多半说的是两回事
  function akin(a, b) {
    const [m, n] = [a, b].map((s) => s.replace(/,/g, "")), [[x, p = ""], [y, q = ""]] = [m.split("."), n.split(".")], d = Math.min(p.length, q.length);
    return Math.abs(x.length - y.length) < 2 && (p.length === q.length || Number(m).toFixed(d) === Number(n).toFixed(d));
  }

  // 只改能唯一对应的数。引文和数一起改时，共用一次撤销。
  function correction(raw, it, c) {
    if (!c.source || c.clipped || c.wait) return null;
    const K = root.AtlasAsk, p = it.path, value = root.AtlasSpec.get(raw, p);
    const quote = c.noq && it.quote && c.source !== it.quote;
    const off = [...(c.miss || []), ...(c.odd || [])];
    if (off.length === 1 && value && typeof value === "object") {
      const row = JSON.parse(JSON.stringify(value)), cells = [];
      const collect = (o, k) => {
        const v = o[k];
        if (Array.isArray(v)) return v.forEach((_, i) => collect(v, i));
        if (v && typeof v === "object") return collect(v, "val");
        const m = /^(\s*)[+−–-]?\s*([\d.,]+)(\s*[%‰*]*)$/.exec(String(v));
        if (m && m[2] === off[0] && (!c.signs || c.signs.includes(K.id(K.nums(v)[0])))) cells.push({ o, k, m });
      };
      if (Array.isArray(row.edges || row.rows)) (row.edges || row.rows).forEach((r) => r && collect(r, "v"));
      else collect(row, "v");
      const others = it.nums.flatMap(K.nums), quoted = !c.noq || K.nums(it.quote).some((q) => q.s === off[0]);
      const source = K.nums(c.source).filter((n) => c.odd?.length ? n.s === off[0] : quoted && !others.some((q) => q.v === n.v) && akin(off[0], n.s));
      if (cells.length === 1 && source.length === 1 && source[0].neg !== "?") {
        const { o, k, m } = cells[0], n = source[0];
        const unit = (s) => s.trim().match(/^[%‰]/)?.[0] || "";
        if (c.odd?.length || unit(m[3]) === unit(c.source.slice(n.at + n.s.length))) {
          o[k] = m[1] + K.id(n) + m[3];
          if (quote) row.quote = c.source;
          return [p, row];
        }
      }
    }
    return quote ? [p + ".quote", c.source] : null;
  }

  function marked(text, changes) {
    let at = 0, html = "";
    for (const w of changes) {
      html += esc(text.slice(at, w.at)) + `<strong>${esc(text.slice(w.at, w.end))}</strong>`;
      at = w.end;
    }
    return html + esc(text.slice(at));
  }
  function detail(f, it, c) {
    const K = root.AtlasAsk, page = c.sourcePage || c.page || it.page, link = f.orphan ? "" : pageBtn(page);
    if (c.s === "ok") return `<p class="q">${esc(c.quote || it.quote || it.nums.join("、"))} ${link}</p>` +
      (c.own && c.say ? `<p class="x">${esc(c.say)}</p>` : "") + (c.moved ? `<p class="x">原来写的是 p.${esc(c.moved)}，已改成找到的那一页</p>` : "");
    const q = K.clean(it.quote), s = c.source || "", off = [...(c.miss || []), ...(c.odd || [])];
    const [x, y] = K.compare(q, s), wrong = (w) => !w.same;
    const nums = [...it.nums, ...it.soft].filter((v) => K.nums(v).some((n) => off.includes(n.s) && (!c.signs || c.miss?.includes(n.s) || c.signs.includes(K.id(n)))));
    const shown = nums.length ? `<strong>${esc([...new Set(nums)].join("、"))}</strong>` : "";
    const left = [shown, c.noq || !shown ? marked(q, s ? x.filter(wrong) : []) : ""].filter(Boolean).join("<br/>");
    const right = c.noq ? y.filter(wrong) : y.filter((w) => /\d/.test(w.key) && (c.miss?.length || off.includes(w.key.replace(/^[+-]/, ""))));
    const can = correction(f.raw, it, c), p = esc(it.path);
    let hint = "";
    if (c.clipped) hint = "。这里只显示了原句的一部分。";
    else if (can && off.length && can[0].endsWith(".quote")) hint = "。这里只改引文，数字请在图上改。";
    else if (!can && s) hint = "。请对照原文，在图上双击改字。";
    return `<p class="x">${esc(c.why)}${hint}</p><div class="at-pair">` +
      `<div><small>图上写的</small><p class="q">${left || esc(it.text)}</p></div>` +
      `<div><small>原文那句 ${link}</small><p class="q">${s ? marked(s, right) : "没找到对应的原句"}</p></div></div>` +
      `<div class="do"><button class="b text" data-do="correct" data-p="${p}"${can ? "" : ' disabled="disabled"'}>改成原文的</button>` +
      `<button class="b text" data-do="accept" data-p="${p}">没问题，留着</button></div>`;
  }
  function review(items, f, { active, open, dark, pick } = {}) {
    if (f.reading) return "<section><h3>正在读正文，核对数字和引文…</h3></section>";
    const K = root.AtlasAsk, ck = f.checks || {}, bad = [], good = [], yours = [];
    let nums = 0, missing = 0, quotes = 0, exact = 0, kept = 0, pending = 0, partial = false, empty = f.orphan || f.noText;
    for (const it of items) {
      const c = ck[it.path], quote = K.isQuote(K.clean(it.quote)), values = it.nums.flatMap(K.nums);
      const ids = new Set(values.map(K.id));
      values.push(...it.soft.flatMap(K.nums).filter((n) => !ids.has(K.id(n))));
      if (!values.length && !quote && c?.s !== "look") continue;
      if (c?.noText) { empty = true; continue; }
      if (!c || c.wait || (c.s === "none" && !it.soft.length)) { pending++; continue; }
      partial ||= !!c.partial;
      nums += values.length;
      missing += values.filter((n) => c.miss?.includes(n.s) || (c.signs ? c.signs.includes(K.id(n)) : c.odd?.includes(n.s))).length;
      if (quote) { quotes++; if (!c.noq && !c.seen?.quote) exact++; }
      if (c.s === "look") bad.push(it);
      else if (c.own) { kept++; yours.push(it); }
      else if (c.s === "ok") good.push(it);
    }
    const numeric = (i) => { const c = ck[i.path]; return !!(c.numeric || c.miss?.length || c.odd?.length); };
    bad.sort((a, b) => Number(numeric(b)) - Number(numeric(a)));
    const checked = nums || quotes || bad.length || good.length, facts = [];
    if (empty) facts.push(checked ? "以下是上次的核对结果" : f.orphan ? "原来的 PDF 已删除" : "没有读到这份 PDF 的文字");
    if (partial) facts.push("只读到了部分正文");
    if (pending && !empty) facts.push(`还有 ${pending} 处没核对`);
    if (nums) facts.push(missing ? `${nums} 个数字，${nums - missing} 个对上了` : `${nums} 个数字${nums > 1 ? "都" : ""}在原文里`);
    if (quotes) facts.push(`${quotes} 条引文，${exact} 条一字不差`);
    if (kept) facts.push(`${kept} 处已保留`);
    const twice = f.audit && !f.audit.fail && !f.audit.none && !f.audit.suggestions?.length && !f.audit.unsure?.length && !f.audit.warn?.length; // 第二遍（数放对列没有、话有没有说反）没做过，就只说第一遍查到的
    let title = kept ? "核对完了" : twice ? "都对上了" : "数字和引文都对上了";
    if (empty) title = "没有正文可核对";
    else if (bad.length) title = `${bad.length} 处要看一眼`;
    else if (!checked) title = pending ? "还没和原文核对" : "没有可核对的数字或引文";
    else if (pending || partial) title = "只核对了一部分";
    const current = active ?? bad[0]?.path;
    const row = (i) => {
      const c = ck[i.path], warn = c.s === "look", expanded = current === i.path;
      const kind = c.doubt ? "和论文对不上" : numeric(i) ? "数字对不上" : c.source || c.why?.includes("几个字不一样") ? "引文措辞" : "没找到引文";
      const label = [warn && kind, i.text || i.quote || i.nums.join("、")].filter(Boolean).join(" · ");
      return `<div class="at-chk${pick === i.path ? " on" : ""}" data-p="${esc(i.path)}">` +
        `<button class="at-toggle" data-do="detail" data-p="${esc(i.path)}" aria-expanded="${expanded}"><span class="m ${c.s}">${warn ? ic.eye : ic.ok}</span><span class="t">${esc(label)}</span>${ic.down}</button>` +
        (expanded ? `<div class="at-detail">${detail(f, i, c)}</div>` : "") + "</div>";
    };
    return `<section class="rc at-review" data-rc-tone="${dark ? "dark" : "light"}"><h3>${title}</h3><p class="at-count">${facts.join(" · ")}</p>${bad.map(row).join("")}` +
      (good.length || kept ? `<button class="at-fold" data-do="fold" aria-expanded="${!!open}">${[good.length && `对上的 ${good.length} 条`, kept && `你定的 ${kept} 条`].filter(Boolean).join(" · ")}${ic.down}</button>${open ? [...yours, ...good].map(row).join("") : ""}` : "") + "</section>";
  }

  function status(f, frame = false) {
    const a = f.audit, ok = a && !a.fail && !a.none, art = frame && f.raw.look === "art";
    const calls = art && !root.AtlasDraw.retryLayout(a) ? 1 : 2;
    return `<div class="at-status"><b>${ok ? ic.ok + (frame ? "已核对" : "三步都做完了") : a?.fail ? "核对没完成" : "还需核对"}</b>${f.orphan || f.noText ? "" : `<button class="b soft at-again" data-do="audit" data-tip="${art ? "重新核对，图不变" : "只重做后两步，图不变"}">再核对一次<small>${calls} 次请求</small></button>`}</div>`;
  }

  function second(f, open) {
    const a = f.audit, S = root.AtlasSpec;
    if (!a || a.none) return "";
    const fixes = a.suggestions || a.fixes, n = fixes.length;
    const names = (f.raw.groups || []).filter((g) => g && a.who?.[g.id] && S.str(g.name) !== a.who[g.id].paper).map((g) => `<div><dt>${esc(S.str(g.name))}</dt><dd>${esc(a.who[g.id].paper)} ${pageBtn(a.who[g.id].page)}</dd></div>`).join("");
    const TX = { title: "大标题", sub: "副标题", use: "怎么用", care: "要留意", ask: "导师会问" };
    const cell = (v) => (Array.isArray(v) ? v : [v]).map((q) => (q && typeof q === "object" ? S.str(q.val) || S.str(q.from) + "–" + S.str(q.to) : S.str(typeof q === "number" ? String(q) : q))).join("、");
    const plain = (s) => String(s).replace(/\{[^{}:]{1,24}:([^{}]*)\}/g, "$1");
    const item = (x) => {
      const row = Array.isArray(x.to), t = row ? x.label : TX[x.path] || "表 " + (+x.path.split(".")[1] + 1) + " 的说明";
      const say = (v) => (row ? v.map((q, i) => `${x.cols[i]} ${cell(q)}`).join("，") : plain(v));
      return `<li><b>${esc(t)}</b><span class="was">${esc(say(x.from))}</span><span>${esc(say(x.to) || "前提说反了，去掉这一问")}</span></li>`;
    };
    const rows = fixes.filter((x) => Array.isArray(x.to)).length, said = n - rows;
    const lost = a.unsure || [], unsure = lost.length ? `<p class="at-count">${lost.length} 行没在论文里问出各是谁的数，请自己对一眼：${esc(lost.join("、"))}</p>` : "";
    const line = a.suggestions ? `建议改动 ${n} 处，图未改` : [rows && `${rows} 行数放错了列，已换回`, said && `${said} 句话说反了，已改`].filter(Boolean).join("；");
    return `<section class="at-second"><h3>数字归属和表述</h3>${a.fail ? `<p>上次没查成，${esc(a.fail)}</p>` : ""}` +
      (n ? `<button class="at-fold" data-do="second" aria-expanded="${!!open}"><span>${line}</span>${ic.down}</button>${open ? `<ul>${fixes.map(item).join("")}</ul>` : ""}` : a.fail ? "" : `<p class="at-count">${a.doubts.length ? `${a.doubts.length} 行和论文对不上，列在上面了` : lost.length || a.warn?.length ? "以下内容请再对一眼原文" : a.noRows ? "没有可比的数列，已核对图中文字" : "数都在对的列里，话也没有说反"}</p>`) + unsure +
      (a.warn || []).map(w => `<p class="at-count">${esc(w)}</p>`).join("") +
      (names ? `<dl><p>图上的名字，论文里叫</p>${names}</dl>` : "") + `</section>`;
  }

  function mount(el, host) {
    const doc = el.ownerDocument, win = doc.defaultView, S = root.AtlasSpec, F = root.AtlasFigure;
    let view = "fig", lang = "", pick = "", editing = null, open = false, res = null, size = null, shown = new Set(), menu = "", filt = "全部", word = "", dead = false, tick = 0;
    let active, more = false, preview = null, type = "", frameFilter = "", mdl = null, mdlSeq = 0;
    const cards = new Map();
    const minis = new Map();
    el.classList.add("at");
    put(el, `<div class="at-bar"><div class="who"></div><div class="at-seg" role="tablist"><span class="slab"></span><button data-v="overview" role="tab" aria-label="结果总览图">结果总览<span>图</span></button><button data-v="frame" role="tab" aria-label="研究框架图">研究框架<span>图</span></button><button data-v="lib" role="tab">图库<small></small></button><button data-v="use" role="tab" aria-label="可以拿来用的"><span>可以拿来用的</span><span class="short">做法</span><small></small></button></div><div class="acts"></div></div>
<div class="at-main"><div class="at-stage"><div class="at-sheet"></div></div><button class="b at-wide" data-do="wide" hidden="hidden"></button><div class="at-lib" hidden="hidden"></div><div class="at-note" role="status" hidden="hidden"></div><div class="at-dock"></div></div><div class="at-side"></div>`);
    const $ = (q, a) => (a || el).querySelector(q), $$ = (q, a) => [...(a || el).querySelectorAll(q)];
    const sheet = $(".at-sheet"), stage = $(".at-stage"), side = $(".at-side"), dock = $(".at-dock"), lib = $(".at-lib"), acts = $(".acts"), noteBar = $(".at-note");
    const st = () => {
      const s = host.state();
      if (!preview) return s;
      if (s.previous !== preview.key || s.busy || preview.item !== s.item.key || preview.kind !== s.kind) {
        preview = null;
        return s;
      }
      return { ...s, fig: preview.fig };
    };
    const isArt = s => s.kind === "frame" && (s.fig ? s.fig.raw.look : s.look) === "art";
    const modelFor = (s, art = isArt(s)) => art ? s.artModel : s.model;
    const dusk = win.matchMedia("(prefers-color-scheme: dark)"), less = win.matchMedia("(prefers-reduced-motion: reduce)");
    const calm = () => el.classList.contains("still") || less.matches;
    // 和卡片同一对曲线：出现、离开用 OUT，整块的移动用 MOVE。“克制”档只留淡入淡出
    const OUT = "cubic-bezier(.16,1,.3,1)", MOVE = "cubic-bezier(.32,.72,0,1)";
    const anim = (n, k, o) => {
      if (!n?.animate || calm() || doc.hidden) return null;
      if (el.classList.contains("calm")) {
        if (k[0].opacity === undefined) return null;
        k = k.map(({ opacity }) => ({ opacity }));
      }
      return n.animate(k, o);
    };
    // 菜单离开：原件立刻拆掉，留一个点不到的影子淡出
    const gone = (n) => {
      if (!n) return;
      if (n.isConnected && n.offsetWidth && n.animate && !calm() && !doc.hidden) {
        const g = n.cloneNode(true), was = n.querySelectorAll("select"), base = win.getComputedStyle(n).transform, at = !base || base === "none" ? "" : base + " ";
        for (const x of [g, ...g.querySelectorAll("*")]) for (const { name } of [...x.attributes]) if (/^(?:id$|name$|data-)/.test(name)) x.removeAttribute(name); // 影子不带记号，别处找不到它
        g.querySelectorAll("select").forEach((x, i) => { x.value = was[i].value; });
        g.inert = true;
        g.setAttribute("aria-hidden", "true");
        g.className = n.className.replace("at-menu", "at-menu at-gone");
        n.after(g);
        g.scrollTop = n.scrollTop;
        const a = anim(g, [{ opacity: 1, transform: at || "none" }, { opacity: 0, transform: at + "scale(.985)" }], { duration: 160, easing: OUT, fill: "forwards" });
        if (a) a.onfinish = a.oncancel = () => g.remove();
        else g.remove();
      }
      n.remove();
    };
    const make = (cls, html) => {
      const n = doc.createElementNS(XH, "div");
      n.className = cls;
      if (html) put(n, html);
      return n;
    };

    /* ---------- 上面一条 ---------- */
    function bar() {
      const s = st(), it = s.item || {}, f = s.fig;
      put($(".who"), view === "fig" ? heading(it) : `<b>${view === "lib" ? "读过的论文，一篇一格" : "从读过的论文里攒下来的做法"}</b>`);
      for (const b of $$(".at-seg [data-v]")) {
        const on = b.dataset.v === (view === "fig" ? s.kind : view);
        b.classList.toggle("on", on);
        b.classList.toggle("drawn", !!s.has?.[b.dataset.v]);
        b.setAttribute("aria-selected", String(on));
      }
      const n = s.count || {};
      $('[data-v="lib"] small').textContent = n.figs || "";
      $('[data-v="use"] small').textContent = n.ideas || "";
      const on = $(".at-seg .on"), sl = $(".at-seg .slab"), x = on.offsetLeft, w = on.offsetWidth, ox = +sl.dataset.x, ow = +sl.dataset.w;
      sl.style.width = w + "px";
      sl.style.transform = `translateX(${x}px)`;
      sl.dataset.x = x;
      sl.dataset.w = w;
      if (ow && (ox !== x || ow !== w)) anim(sl, [{ transform: `translateX(${ox}px) scaleX(${px(ow / w)})` }, { transform: `translateX(${x}px)` }], { duration: 320, easing: MOVE });
      const save = s.editable === false ? "" : s.saving ? `<button class="b solid" disabled="disabled">正在存…</button>` : !f || !f.saved ? `<button class="b solid" data-do="save">存进 Zotero</button>` : f.stale ? `<button class="b solid" data-do="save">更新附件</button>` : `<span class="at-saved">${ic.ok}已存进条目</span>`;
      const convert = s.kind === "frame" && f && !f.raw.look ? '<button class="b soft" data-do="plain" data-tip="沿用原图数据，不发请求">换成极简灰</button>' : "";
      const at = acts.contains(doc.activeElement) && doc.activeElement.dataset.do; // 整排重画：光标还停在原来那个按钮上，Esc 才接着管用
      put(acts, view !== "fig" || !f || s.busy || preview ? "" : `${convert}${s.canUndo ? `<button class="b text" data-do="undo">${ic.turn}撤销</button>` : ""}<button class="b text" data-do="out" aria-expanded="${menu === "out"}">${ic.out}导出</button>${save}`);
      if (at) $(`[data-do="${at}"]`, acts)?.focus({ preventScroll: true });
      popup(s);
    }

    /* 两个小菜单：导出、选模型 */
    function placeModelMenu(m, s) {
      if (s.fig) return void (m.style.transform = "translateX(-50%)");
      const b = $(".at-start .mdl");
      if (!b) return;
      const a = b.getBoundingClientRect(), o = el.getBoundingClientRect();
      m.style.left = px(Math.max(8, Math.min(a.left - o.left - 10, o.width - m.offsetWidth - 8))) + "px";
      const h = m.offsetHeight, below = a.bottom - o.top + 6, above = a.top - o.top - h - 6; // 下面放不下就开在上面，不盖住按钮
      m.style.top = px(below + h + 8 <= o.height || above < 8 ? Math.max(8, Math.min(below, o.height - h - 8)) : above) + "px";
    }
    function syncActiveOption(m) {
      const box = $(".at-mdl-body", m), input = $(".at-mdl-find input", m);
      if (!box || !mdl) return;
      const opts = $$("[data-m]", box);
      opts.forEach((o, i) => o.classList.toggle("act", i === mdl.act));
      const cur = opts[mdl.act];
      if (input) {
        if (cur) input.setAttribute("aria-activedescendant", cur.id);
        else input.removeAttribute("aria-activedescendant");
      }
      cur?.scrollIntoView({ block: "nearest" });
    }
    function paintModelMenu(m, s, fromSearch = false) {
      if (!mdl) return;
      const box = $(".at-mdl-body", m), foot = $(".at-mdl-foot span", m);
      const manualNow = $(".at-mdl-manual input", m)?.value;
      if (manualNow !== undefined) mdl.manual = manualNow;
      const textModel = s.textModel ?? s.models?.[0] ?? s.model ?? "";
      if (foot) foot.textContent = `只改画图用的，问答和核对还用 ${textModel || "当前文字模型"}`;
      const art = mdl.art, current = modelFor(s, art), q = mdl.query.trim().toLowerCase(), hits = [];
      const followPinned = s.rawModel !== undefined ? !s.rawModel : current === textModel;
      let html = "";
      if (mdl.fetching) html += `<p class="at-mdl-say">${mdl.list?.length || s.models?.length ? "正在获取更多模型…" : "正在获取模型列表…"}</p>`;
      if (mdl.error) {
        html += `<p class="at-mdl-err">${esc(mdl.error)}</p><div class="at-mdl-manual"><input type="text" placeholder="直接填模型名，按回车确定" value="${esc(mdl.manual || "")}" autocomplete="off" spellcheck="false"/><button class="b soft" data-do="applyModel">使用</button></div>`;
      }
      const followText = `跟文字模型一样（现在是 ${textModel || "未设置"}）`;
      if (!art && (!q || followText.toLowerCase().includes(q) || "跟随文字模型".includes(q))) {
        const id = `at-mo-${hits.length}`;
        hits.push("");
        html += `<button data-m="" id="${id}" role="option" aria-selected="${followPinned}" class="at-mdl-opt${followPinned ? " cur" : ""}"><span>${esc(followText)}</span><span class="at-mdl-meta">${followPinned ? ic.ok : ""}</span></button>`;
      }
      const M = root.AtlasModel;
      const org = M ? M.organize({ models: mdl.list, known: [current, ...(s.models || [])], current, art, query: mdl.query, expanded: mdl.expanded })
        : { groups: [{ name: "", visible: [...new Set([current, ...(s.models || [])].filter(Boolean))].filter((k) => !q || k.toLowerCase().includes(q)).map((id) => ({ id, hint: "" })), more: 0 }] };
      for (const g of org.groups) {
        if (g.name) html += `<div class="at-mdl-grp">${esc(g.name)}</div>`;
        for (const it of g.visible) {
          const id = `at-mo-${hits.length}`, checked = art ? it.id === current : (s.rawModel !== undefined ? !!s.rawModel && it.id === current : it.id === current);
          hits.push(it.id);
          html += `<button data-m="${esc(it.id)}" id="${id}" role="option" aria-selected="${checked}" class="at-mdl-opt${checked ? " cur" : ""}"><span>${esc(it.id)}</span><span class="at-mdl-meta">${it.hint ? `<small>${esc(it.hint)}</small>` : ""}${checked ? ic.ok : ""}</span></button>`;
        }
        if (g.more > 0) html += `<button class="at-mdl-more" data-more="${esc(g.name)}">还有 ${g.more} 个</button>`;
      }
      if (!hits.length && !mdl.fetching && !mdl.error) html += '<p class="at-mdl-empty">没有找到这个名字的模型</p>';
      mdl.hits = hits;
      if (fromSearch) mdl.act = q && hits.length ? 0 : -1;
      else if (mdl.act >= hits.length) mdl.act = hits.length - 1;
      // 一样的内容不重画：正在填的名字、输入法和滚动位置都不动
      const sig = html.replace(/(<div class="at-mdl-manual"><input[^>]*? value=")[^"]*/, "$1");
      // 搜的时候面板保持原来那么高：列表变短，搜索框也不在手底下挪位置
      if (!q) m.style.minHeight = m._tall = "";
      else if (!m._tall) m.style.minHeight = m._tall = m.offsetHeight + "px";
      if (m._sig !== sig) { m._sig = sig; put(box, html); }
      syncActiveOption(m);
      if (!s.fig) placeModelMenu(m, s);
    }
    function popup(s) {
      if (menu === "pics" && view === "fig" && $(".at-pics:not(.at-gone)", el)) return; // 正在挑图：后台有更新、整页重画，小窗留着
      if (menu === "model" && s.can === false) { menu = ""; mdl = null; } // 在设置里断开了
      if (menu === "model" && view === "fig" && !s.busy) {
        const cur = $(".at-menu.at-model:not(.at-gone)", el), art = isArt(s), svc = s.base || "";
        // 后台刷新时不毁掉已打开的搜索框和滚动位置
        if (cur && mdl && mdl.art === art && mdl.base === svc && !(mdl.error && mdl.rev !== s.rev)) { // 密钥改好了就重新取
          if (!mdl.list && s.cachedModels?.length) mdl.list = s.cachedModels;
          return paintModelMenu(cur, s);
        }
      }
      const checked = menu === "out" && $('.at-menu:not(.at-gone) [data-field="caption"]')?.checked, old = $(".at-menu:not(.at-gone)");
      if (menu) old?.remove(); // 开着的重画，或者换成另一个
      else gone(old);
      if (view !== "fig" || !menu) return;
      let m;
      if (menu === "redraw" && !s.busy) return controls(s);
      const outputs = s.kind === "frame" ? EXPORT.filter(([k]) => k !== "clean").map(([k, a, b]) => k === "note" ? [k, "画法 + 出处", b] : k === "png" ? [k, a, "PNG · 高清图片"] : [k, a, b]) : EXPORT;
      if (menu === "out" && s.fig && !s.busy) {
        const caption = s.kind === "frame" ? `<label class="at-with-caption"><input type="checkbox" data-field="caption"/>${isArt(s) && res?.hasTitle ? "带副题和说明" : "带图题"}<small>排在图下方</small></label><hr/>` : "";
        m = make("at-menu", caption + outputs.filter(([k]) => k !== "note" || s.editable !== false).map(([k, a, b]) => `<button data-x="${k}"><span>${a}</span><small>${b}</small></button>`).join(""));
        if (caption && checked) $("input", m).checked = true;
      }
      if (menu === "model" && !s.busy) {
        const seq = ++mdlSeq, art = isArt(s);
        mdl = { seq, art, base: s.base || "", rev: s.rev, query: "", act: -1, expanded: new Set(), list: s.cachedModels || null, fetching: false, error: "", manual: "", hits: [] };
        m = make("at-menu at-model" + (s.fig ? " up" : " start"),
          `<div class="at-mdl-head"><label class="at-mdl-find">${ic.find}<input type="text" placeholder="搜索模型" autocomplete="off" spellcheck="false" role="combobox" aria-autocomplete="list" aria-expanded="true"/></label></div>` +
          '<div class="at-mdl-body" role="listbox"></div>' +
          '<div class="at-mdl-foot"><span></span><button class="at-mdl-conn" data-do="settings">连接设置</button></div>');
        m.addEventListener("input", (e) => {
          if (e.target.closest(".at-mdl-find") && mdl) {
            mdl.query = e.target.value;
            paintModelMenu(m, st(), true);
          } else if (e.target.closest(".at-mdl-manual") && mdl) mdl.manual = e.target.value;
        });
        m.addEventListener("keydown", (e) => {
          if (e.isComposing || e.keyCode === 229 || !mdl) return;
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            return shut(true);
          }
          if (e.target.closest(".at-mdl-find input")) {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              const n = mdl.hits.length;
              if (!n) return;
              mdl.act = e.key === "ArrowDown" ? (mdl.act + 1) % n : mdl.act <= 0 ? n - 1 : mdl.act - 1;
              syncActiveOption(m);
            } else if (e.key === "Enter" && mdl.act >= 0 && mdl.act < mdl.hits.length) {
              e.preventDefault();
              e.stopPropagation();
              const val = mdl.hits[mdl.act], kind = mdl.art;
              shut(true);
              host.setModel(val, kind);
            }
          } else if (e.target.closest(".at-mdl-manual input") && e.key === "Enter") {
            e.preventDefault();
            e.stopPropagation();
            act.applyModel();
          }
        });
      }
      if (!m) return;
      (menu === "model" && !s.fig ? el : menu === "model" ? $(".at-main") : el).append(m);
      if (menu === "model") {
        paintModelMenu(m, s);
        placeModelMenu(m, s);
        $(".at-mdl-find input", m)?.focus({ preventScroll: true });
        if (!mdl.list && host.models) {
          const seq = mdl.seq;
          mdl.fetching = true;
          paintModelMenu(m, s);
          host.models().then((r) => {
            if (dead || menu !== "model" || !m.isConnected || !mdl || mdl.seq !== seq) return;
            mdl.fetching = false;
            if (r?.ok) { mdl.list = r.list; mdl.error = ""; mdl.base = r.base || mdl.base; }
            else mdl.error = r?.error || "没拿到模型列表，可以直接填模型名。";
            paintModelMenu(m, st());
          });
        }
      }
      const base = menu === "model" && s.fig ? "translateX(-50%) " : "", up = !!base;
      if (!old) anim(m, [{ opacity: 0, transform: base + `translateY(${up ? 4 : -4}px) scale(.97)` }, { opacity: 1, transform: base || "none" }], { duration: 200, easing: OUT });
    }
    const shut = (refocus = false) => {
      if (!menu) return false;
      const was = menu;
      if (menu === "pics") gone($(".at-pics:not(.at-gone)", el));
      menu = "";
      mdl = null;
      bar();
      if (refocus && was === "model") ($(".at-start .mdl") || $(".at-dock .mdl"))?.focus({ preventScroll: true });
      return true;
    };

    function controls(s) {
      const drawOptions = list => options([["", "插件自带"], ...list.map(g => [g.path, "本机技能 · " + g.name]), ["choose", "本机技能 · 选择文件夹…"]], s.guide);
      const initial = s.guide ? [{ path: s.guide, name: s.guide.split(/[\\/]/).pop() }] : [];
      const frame = s.kind === "frame", art = frame && s.look === "art";
      const form = make("at-menu at-options", `${frame ? `<label>画法<select data-field="look">${options(LOOKS, s.look)}</select></label>` : ""}
        <label>${frame ? "画图参考" : "画法"}<select data-field="guide">${drawOptions(initial)}</select></label>
        <div class="at-guide"></div>
        ${frame ? `<label>哪一种<select data-field="type">${types("让 AI 选", type)}</select></label>` : ""}
        <label>图上文字<select data-field="lang">${options(LANG, lang)}</select></label>
        <label>模型<select data-field="model">${options([...new Set([modelFor(s, art), ...(s.cachedModels || []), ...(s.models || [])].filter(Boolean))].map(m => [m, m]), modelFor(s, art))}</select></label>
        ${caution(art, s.artModel)}<p>${before(s)}</p><div class="row">${frame ? count(art) : ""}<button class="b text" data-do="close">关闭</button>
        ${s.can ? `<button class="b solid" data-do="draw"${!s.fig && !s.item.pdf ? ' disabled="disabled"' : ""}>${s.fig ? "重画" : "开始画"}</button>` : '<button class="b solid" data-do="settings">去连接模型</button>'}</div>`);
      $(".at-main").append(form);
      const field = $('[data-field="guide"]', form), hint = $(".at-guide", form);
      const link = '<button data-do="guideSettings">去设置里改</button>';
      const report = async () => {
        if (s.guide) {
          put(hint, "正在读技能…");
          const g = await host.guideStatus();
          if (!g || !form.isConnected || g.path !== st().guide) return;
          put(hint, `<i class="${g.ok ? "ok" : "bad"}"></i>${esc(g.name)} · ${g.ok ? "读得到" : g.thin ? "没有可用的构图说明" : "读不到，请检查 SKILL.md 和文件权限"}${link}`);
        }
      };
      report();
      host.guides().then(list => {
        if (!form.isConnected) return;
        put(field, drawOptions(list));
        if (!s.guide) put(hint, list.length ? "可选择本机技能，画图前会读取最新的构图说明。" : "用 AI SkillHub 安装画图技能，或选择含 SKILL.md 的文件夹。也可前往" + link + "。");
      });
    }

    /* ---------- 图纸 ---------- */
    let wide = false; // 适合宽度：铺满左右，上下滚着看
    function viewport() {
      const width = Math.max(320, Math.min(1760, stage.clientWidth - (stage.clientWidth < 1000 ? 40 : 64)));
      const height = Math.max(300, stage.clientHeight - 140 - (st().kind === "frame" ? 78 : 0));
      return { width, height };
    }
    function fit() {
      const { width: w, height: room } = viewport(), h = size ? size.H / size.W : 900 / 1760;
      const min = size?.plain ? Math.ceil(size.W * 11 / 16) : 760;
      const all = Math.round(Math.min(w, Math.max(room / h, min))), b = $(".at-wide");
      const off = !size || view !== "fig" || w < all * 1.08; // 两样差不多大，就不摆这个键
      if (b.hidden !== off) b.hidden = off;
      if (!off && b.dataset.on !== String(wide)) {
        b.dataset.on = String(wide);
        put(b, (wide ? ic.whole : ic.wide) + (wide ? "看整页" : "适合宽度"));
      }
      const s = !size && st();
      if (s && !s.busy && (!s.fig || isArt(s))) return Math.min(w, 720);
      return wide && !off ? w : all;
    }
    function render(kind, raw, lang, { clean, palette, caption, prefix } = {}) {
      if (kind === "frame") {
        const r = root.AtlasFrameFlow.render(raw, { lang, palette, caption, clean, prefix, viewport: viewport() });
        return { res: r, svg: r.svg, W: r.w, H: r.h, plain: raw.look === "plain" };
      }
      const r = S.from(raw, { lang, clean });
      return r.spec.title ? { res: r, ...F.render(r.spec) } : null;
    }
    function paper() {
      const s = st(), fresh = s.busy && s.busy.fresh, raw = s.busy && s.busy.raw ? s.busy.raw : s.fig && !fresh ? s.fig.raw : null;
      // 正在图上改字：别处来的刷新（刚画完、另一个窗口存了一次）先不动图纸，改完再画，打到一半的字不丢
      if (editing && s.fig && !s.busy && editing.of === s.fig.raw) return void (editing.late = true);
      closeEdit(false);
      res = null;
      let svg = "";
      if (raw)
        try {
          size = render(s.kind, raw, fresh ? s.busy.lang || lang : s.fig?.lang || lang, { palette: fresh ? undefined : s.fig?.palette, prefix: "sheet-" });
          res = size?.res;
          svg = size?.svg;
        } catch (e) {
          res = null;
          win.console?.error(e);
        }
      if (!svg) size = null;
      sheet.style.width = fit() + "px";
      if (!svg && !s.busy && s.fig && isArt(s)) {
        shown = new Set();
        return put(sheet, '<div class="at-start"><h2>这张插图无法显示</h2><p>图稿不完整或未通过安全检查。可以撤销或重新画。</p></div>');
      }
      const extra = svg && !s.busy && !preview ? s.kind === "overview" ? slot(s) : captionEditor(raw) : "";
      put(sheet, !raw && !s.busy ? start(s) : (svg || ghost()) + `<div class="at-hot"></div>` + extra);
      // 新长出来的部分一处一处浮上来；已经有的不动
      if (svg && s.kind === "frame" && raw.look === "art") {
        // 最后一个字是本机加的「示意，非实测」，不参加流式计数。
        const parts = $$("svg path, svg rect, svg ellipse, svg circle, svg polyline, svg polygon, svg line, svg text, svg use", sheet).slice(0, -1);
        if (s.busy?.s === "write" || s.busy?.at === 2) for (const n of parts.slice(shown.size)) anim(n, [{ opacity: 0 }, {}], { duration: 180 });
        shown = new Set(parts);
      } else if (svg) {
        const now = new Set(), add = [];
        for (const g of $$("svg [data-p]", sheet)) {
          const p = g.getAttribute("data-p");
          now.add(p);
          if (!shown.has(p)) add.push(g);
        }
        if (shown.size || s.busy || s.justDrawn) add.forEach((g, i) => anim(g, [{ opacity: 0 }, { opacity: 1 }], { duration: 420, delay: Math.min(900, i * 14), easing: "ease-out", fill: "backwards" }));
        shown = now;
      } else shown = new Set();
      if (pick && svg) mark(pick, true);
    }
    function captionEditor(raw) {
      const line = (p, label) => `<button data-do="captionEdit" data-p="${p}" data-tip="修改${label}"><small>${label}</small>${esc(raw[p] || "点击添加")}${ic.pen}</button>`;
      if (raw.look === "art" && res.hasTitle) return `<div class="at-caption">${line("sub", "副题")}<p><small>说明</small>${esc(root.AtlasDraw.note)}</p></div>`;
      return `<div class="at-caption">${line("title", "图题")}${line("sub", "副题")}</div>`;
    }
    // 左栏下面空着的那一块：能放一张你在 PDF 上框过的图。只在这一页上看得见，导出的图里没有这个框
    function slot(s) {
      const b = size.slot, n = (s.fig.raw.pics || []).length;
      if (!host.boxes || !b || n > 1 || b.h < (n ? 260 : 130)) return "";
      const pc = (v, all) => ((v / all) * 100).toFixed(2) + "%";
      return `<button class="at-slot" data-do="pics" aria-haspopup="true" style="left:${pc(b.x, size.W)};top:${pc(b.y, size.H)};width:${pc(b.w, size.W)};height:${pc(Math.min(b.h - 20, 190), size.H)}">${ic.plus}<span>放一张原文里的图</span></button>`;
    }
    // 挑图：你在 PDF 上框过的，一张张小图
    function gallery(at, anchor) {
      const list = host.boxes(), a = anchor.getBoundingClientRect(), o = el.getBoundingClientRect();
      menu = "pics";
      $(".at-menu", el)?.remove();
      const m = make("at-menu at-pics", (list.length
        ? `<p>你在 PDF 上框过的</p><div class="g">${list.map((b) => `<button data-pic="${esc(b.key)}"><i></i><span>${esc(b.label || "框的图")}</span><small>p.${esc(b.page)}</small></button>`).join("")}</div>`
        : `<p>还没有框过图</p><p class="x">在 PDF 里用“选择区域”框住一张图，再回来点这里。</p>`) + `<hr/><button data-do="tobox"><span>去 PDF 里框一张</span>${ic.page}</button>`);
      m.dataset.at = at;
      el.append(m);
      const w = m.offsetWidth, h = m.offsetHeight;
      m.style.left = px(Math.max(12, Math.min(o.width - w - 12, a.left - o.left))) + "px";
      m.style.top = px(Math.max(60, Math.min(o.height - h - 12, a.top - o.top + Math.min(a.height, 40) + 8))) + "px";
      anim(m, [{ opacity: 0, transform: "translateY(-4px) scale(.97)" }, { opacity: 1, transform: "none" }], { duration: 200, easing: OUT });
      (async () => {
        for (const n of $$("[data-pic]", m)) {
          const k = n.dataset.pic;
          try {
            if (!minis.has(k)) minis.set(k, await host.thumb(k));
          } catch (e) {
            minis.set(k, "");
          }
          if (!m.isConnected) return;
          const i = $("i", n), src = minis.get(k);
          if (src) i.style.backgroundImage = `url("${src}")`;
          else i.classList.add("no");
        }
      })();
    }
    function start(s) {
      if (s.readError) return `<div class="at-start"><p class="bad">${esc(s.readError)}</p><button class="b solid" data-do="retry">重新读取</button></div>`;
      const it = s.item || {}, off = s.can === false;
      const facts = [it.pages ? `全文 ${it.pages} 页` : "全文", it.answers ? `你写的 ${it.answers} 个答案` : "", it.doubts ? `${it.doubts} 处没懂` : ""].filter(Boolean).join(" · ");
      const go = off ? `<button class="b solid big" data-do="settings">去设置里连一个模型</button>` : `<div class="at-seg" data-lang="1"><span class="slab"></span>${LANG.map(([k, n]) => `<button data-l="${k}" class="${k === lang ? "on" : ""}">${n}</button>`).join("")}</div><button class="b solid big" data-do="draw"${it.pdf ? "" : ' disabled="disabled"'}>${s.err ? "再画一次" : "开始画"}</button>`;
      const frame = s.kind === "frame";
      return `<div class="at-start">${orb(s.err ? "error" : off ? "off" : "idle", 36)}
        <h2>${s.err ? "这次没画成" : NAMES[s.kind]}</h2>
        ${frame ? looks(s.look) : `<p>这篇做了什么、得到什么数。给自己看，帮你记住。</p>${sample()}`}<small>虚构小样</small>
        <p class="${s.err ? "bad" : ""}">${esc(s.err || (it.pdf ? facts : "这篇还没有 PDF，加进来才读得到全文"))}</p>
        ${caution(isArt(s), s.artModel)}
        <div class="row">${go}${frame && !off ? count(isArt(s)) : ""}</div><small>${off ? "连好以后再回来，论文只发给你自己选的那个服务" : `<button class="mdl" data-do="model">${esc(modelFor(s) || "模型")}${ic.down}</button> · <button class="mdl" data-do="redraw">画法${frame ? "和类型" : ""}${ic.down}</button>`}</small>
        <small>${before(s)}</small></div>`;
    }
    const slabLang = () => {
      const g = $("[data-lang]"), on = g && $(".on", g);
      if (!on) return;
      const sl = $(".slab", g);
      sl.style.width = on.offsetWidth + "px";
      sl.style.transform = `translateX(${on.offsetLeft}px)`;
    };

    /* 图上一处：亮起来、看原文、改字 */
    const node = (p) => $$("[data-p]", sheet).find((g) => g.getAttribute("data-p") === p);
    const own = (p) => (p && res && S.owner(p, res.items)) || p || "";
    // 选中的是一整行时，框住这一行里的所有东西
    function boxOf(p) {
      const part = /^(nodes|notes|edges|groups)\.(\d+)$/.exec(p);
      if (part) {
        const attr = { nodes: "node", notes: "node", edges: "edge", groups: "zone" }[part[1]];
        const group = $(`[data-${attr}="${part[2]}"]`, sheet);
        if (group) return { r: group.getBoundingClientRect(), row: true };
      }
      const fields = $$("[data-p]", sheet), exact = fields.filter(q => q.getAttribute("data-p") === p);
      const r = (exact.length ? exact : fields.filter(q => S.owner(q.getAttribute("data-p"), res ? res.items : []) === p)).map(q => q.getBoundingClientRect());
      if (!r.length) return null;
      if (r.length === 1) return { r: r[0], row: !exact.length };
      const L = Math.min(...r.map((q) => q.left)), T = Math.min(...r.map((q) => q.top)), R = Math.max(...r.map((q) => q.right)), B = Math.max(...r.map((q) => q.bottom));
      return { r: { left: L, top: T, width: R - L, height: B - T }, row: !exact.length };
    }
    function mark(p, picked) {
      const hot = $(".at-hot", sheet);
      if (!hot) return;
      if (picked) $(".at-tip", stage)?.remove();
      for (const prev of $$(".at-hot.extra", sheet)) prev.remove();
      const boxes = p ? p.split(" ").map(boxOf).filter(Boolean) : [];
      const g = boxes[0];
      hot.classList.toggle("on", !!g);
      hot.classList.toggle("pick", !!picked && !!g);
      if (!g) return;
      const b = sheet.getBoundingClientRect();
      // 一条画法可以讲到两端，各自框住，避免把中间无关的内容也圈进去。
      boxes.forEach(({ r, row }, i) => {
        const h = i ? make("at-hot extra on pick") : hot, [padX, padY] = row ? [8, 8] : [5, 1];
        h.style.transform = `translate(${px(r.left - b.left - padX)}px,${px(r.top - b.top - padY)}px)`;
        h.style.width = px(r.width + padX * 2) + "px";
        h.style.height = px(r.height + padY * 2) + "px";
        if (i) sheet.append(h);
      });
      if (!picked || boxes.length > 1) return;
      const a = g.r;
      const o = own(p), it = res.items.find((i) => i.path === o), pg = it && it.page, c = stage.getBoundingClientRect(), pic = /^pics\.(\d)/.exec(p);
      const micro = /^nodes\.\d+\.micro$/.test(p), zone = /^(groups\.\d+)(?:\.t)?$/.exec(p);
      let html = pic ? `<button class="b text" data-do="page" data-n="${esc(st().fig.raw.pics[pic[1]].page)}" data-from="${esc(st().fig.raw.pics[pic[1]].att || "")}">${ic.page}看原文</button><button class="b text" data-do="pics" data-at="${pic[1]}">${ic.turn}换一张</button><button class="b text" data-do="unpic" data-at="${pic[1]}">${ic.x}去掉</button>` : `${pg ? `<button class="b text" data-do="pdf" data-p="${esc(o)}">${ic.page}看原文 p.${esc(pg)}</button>` : ""}${g.row || micro ? "" : `<button class="b text" data-do="edit" data-p="${esc(p)}">${ic.pen}改字</button>`}`;
      if ((micro || zone) && !st().fig.raw.look) {
        const key = micro ? p : zone[1] + ".kind", value = S.get(st().fig.raw, key);
        const list = Object.entries(micro ? root.AtlasFramePanel.micros : root.AtlasFramePanel.zones);
        if (micro) list.unshift(["", "去掉小图"]);
        else if (!value) list.unshift(["", "沿用原分区"]);
        html += `<select data-field="shape" data-path="${key}" aria-label="${micro ? "小图" : "分区类型"}">${options(list, value || "")}</select>`;
      }
      if (!html) return;
      const t = make("at-tip", html);
      stage.append(t);
      const x = Math.max(8, Math.min(c.width - t.offsetWidth - 8, a.left - c.left + stage.scrollLeft)), above = a.top - c.top > 56;
      t.style.transform = `translate(${px(x)}px,${px(a.top - c.top + stage.scrollTop + (above ? -50 : a.height + 10))}px)`;
      anim(t, [{ opacity: 0 }, { opacity: 1 }], { duration: 120, easing: OUT });
    }
    function choose(p, collapse = false) {
      pick = p;
      $(".at-tip", stage)?.remove();
      mark(p, true);
      const y = side.scrollTop, key = own(p);
      active = collapse ? "" : key || undefined;
      if (key && st().fig?.checks?.[key]?.s === "ok") open = true;
      panel();
      side.scrollTop = y;
      const n = p && $$(".at-chk", side).find((q) => q.dataset.p === own(p));
      if (n) {
        n.classList.add("on");
        n.scrollIntoView({ block: "nearest", behavior: calm() ? "auto" : "smooth" });
      }
    }
    function edit(p) {
      const s = st(), g = node(p), key = S.json(p), value = s.fig && (isArt(s) ? root.AtlasDraw : S).get(s.fig.raw, key);
      const v = key === "sub" && s.kind === "frame" ? value || "" : value;
      if (!g || s.busy || preview || v == null || typeof v === "object" || p.endsWith(".micro")) return;
      closeEdit(false);
      const a = g.getBoundingClientRect(), b = sheet.getBoundingClientRect(), t = doc.createElementNS(XH, "textarea"), tx = $("text", g) || g, fs = (parseFloat(tx.getAttribute("font-size")) || 16) * (sheet.clientWidth / size.W);
      t.className = "at-edit";
      t.value = String(v);
      t.style.cssText = `left:${px(Math.max(4, a.left - b.left - 6))}px;top:${px(a.top - b.top - 5)}px;width:${px(Math.min(b.width - (a.left - b.left) - 4, Math.max(180, a.width + 40)))}px;font-size:${px(Math.max(13, fs))}px;font-weight:${tx.getAttribute("font-weight") || 400}`;
      editing = { t, key, v: String(v), of: s.fig.raw };
      $(".at-tip", stage)?.remove();
      mark("");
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
      t.addEventListener("blur", () => { if (editing?.t === t) closeEdit(true); });
    }
    function closeEdit(keep) {
      if (!editing) return;
      const { t, key, v, late } = editing, n = t.value.trim();
      if (keep && key.endsWith(".variable") && !root.AtlasFrameAsk.valid("nodes", "variable", n)) {
        if (doc.activeElement === t) {
          t.setCustomValidity("请输入 X、Y、M 或 W，可跟一至两位数字，例如 X₁。");
          t.reportValidity();
          return;
        }
        keep = false;
      }
      editing = null;
      t.remove();
      // 标题、名字、节点清空了，那一块会整个不见：当成没改
      if (!keep || n === v || (!n && /(?:^|\.)(?:title|name|t|bullets\.\d+)$/.test(key))) return void (late && paint());
      pick = "";
      host.set(key, n);
    }

    /* ---------- 右边 ---------- */
    function panel() {
      const s = st(), f = s.fig;
      if (view !== "fig") return;
      if (preview) return put(side, `<section><h3>上一版</h3><p>${esc(f.raw.title)}</p><p class="at-none">正在预览，当前图仍保留着。</p></section>`);
      // 等的时候：走到哪一步了。走过的打勾，正在走的亮着
      if (s.busy) {
        const at = s.busy.at || 0, L = s.steps || [];
        if (side.dataset.at === String(at) && $(".at-step", side)) return;
        side.dataset.at = at;
        return put(side, `<section><h3>${s.busy.audit ? "正在核对" : s.busy.fresh ? "正在画" : "正在改"}</h3>${L.map((t, i) => `<div class="at-step${i < at ? " done" : i === at ? " now" : ""}"><span class="m">${i < at ? ic.ok : ""}</span>${esc(t)}</div>`).join("")}</section><p class="at-none">可以先去看别的，关掉这一页也会接着画。</p>`);
      }
      delete side.dataset.at;
      if (f && !res && isArt(s)) return put(side, '<section><h3>无法核对插图</h3><p class="at-none">这份图稿没有载入。</p></section>');
      if (!f && s.item?.pdf === false) return put(side, '<section><h3>没有正文可核对</h3><p class="at-none">给这篇论文加上 PDF，就能读正文、画图和核对。</p></section>');
      if ((!f || !res) && s.kind === "frame") return put(side, '<section><h3>选画法</h3><p class="at-none">两张小样讲的是同一个虚构实验。点“画法和类型”还可以指定概念框架、作用机制、研究流程或系统架构。</p></section><section><h3>画完以后</h3><p class="at-none">双击图上的字可以改。点出处回到原文。两种画法各需 3 次请求，模型拒收图片或限制回复长度时会重试。</p></section>');
      if (!f || !res)
        return put(side, `<section><h3>画出来是什么样</h3><p class="at-none">上面一句结论。左边是怎么做的，右边把几个条件放在一起比，最该看的那一列有底色。数字后面的小字是页码。</p></section><section><h3>还会给你</h3><p class="at-none">导师看了可能会问什么，和这篇里能搬到你自己实验里的做法。</p></section>`);
      if (active && f.checks?.[active]?.s !== "look" && !open) active = undefined;
      const opts = { active, open, dark: el.classList.contains("dark"), pick: own(pick) };
      if (s.kind === "frame") return put(side, status(f, true) + root.AtlasFramePanel.html(res, f, { ...opts, more }, review));
      put(side, status(f) + review(res.items, f, opts) + second(f, more) +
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
          put(noteBar, `<span>${esc(say)}</span><button class="b text" data-do="dismiss" aria-label="知道了" data-tip="知道了">${ic.x}</button>`);
          anim(noteBar, [{ opacity: 0, transform: "translateX(-50%) translateY(8px)" }, { opacity: 1, transform: "translateX(-50%)" }], { duration: 240, easing: OUT });
        }
      }
      dock.hidden = view !== "fig" || (!s.fig && !b);
      if (dock.hidden) return clock(null);
      dock.classList.toggle("busy", !!b);
      if (preview) {
        dock.dataset.mode = "previous";
        put(dock, '<span class="say">正在看上一版</span><button class="b text" data-do="current">回到当前图</button><button class="b solid" data-do="restore">用回上一版</button>');
        return clock(null);
      }
      const frame = s.kind === "frame", mode = b ? "busy" : [s.item.key, s.kind, s.fig?.raw.look, !!s.previous].join("|");
      if (dock.dataset.mode !== mode) {
        dock.dataset.mode = mode;
        put(dock, b
          ? `<span class="ob">${orb(b.s)}</span><span class="say" role="status"></span><span class="sec"></span><button class="b soft go" data-do="stop" aria-label="停下" data-tip="停下">${ic.stop}</button>`
          : `<span class="ob">${orb("idle")}</span><input type="text" placeholder="${isArt(s) ? "想怎么改？比如：两组对调" : frame ? "想怎么改？比如：中介放中间" : "想怎么改？比如：换成韩文、去掉用时那一行"}"/>${s.previous ? '<button class="b text" data-do="previous">看上一版</button>' : ""}<button class="b soft" data-do="redraw">${frame ? "换画法或重画" : "重画"}</button><button class="b text mdl" data-do="model" data-tip="换一个模型画"><span></span>${ic.down}</button><button class="b soft go" data-do="revise" aria-label="改图" aria-keyshortcuts="Enter" data-tip="${isArt(s) ? "小改 1 次，整张重画 3 次" : frame ? "改图并核对（3 次请求）" : "改（1 次请求，动了数会再核对两次）"}">${ic.up}</button>`);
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
        $(".mdl span", dock).textContent = modelFor(s) || "";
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
          const f = figs.find((q) => q.key === e.target.dataset.k), id = f && [f.key, f.kind, f.at, f.palette].join(":");
          if (!f) continue;
          try {
            if (!thumbs.has(id)) thumbs.set(id, "data:image/svg+xml;charset=utf-8," + encodeURIComponent(render(f.kind, JSON.parse(JSON.stringify(f.raw)), f.lang, { clean: true, palette: f.palette }).svg));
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
        const kinds = ["全部", ...new Set(L.figs.filter(f => f.overview).map(f => kindOf(f.overview.type)))];
        const hit = [];
        for (const paper of L.figs) {
          if (frameFilter && paper.frame?.type !== frameFilter) continue;
          if (filt !== "全部" && (!paper.overview || kindOf(paper.overview.type) !== filt)) continue;
          if (!has(paper.who, paper.title, paper.overview?.line, paper.frame?.line)) continue;
          const both = paper.frame && paper.overview, preferred = frameFilter ? "frame" : filt !== "全部" ? "overview" : paper.kind;
          const kind = both ? cards.get(paper.key) || preferred || "overview" : paper.frame ? "frame" : "overview";
          hit.push({ ...paper, ...paper[kind], both, kind });
        }
        const card = (f) => {
          const key = esc(f.key);
          const toggle = (kind) => `<button data-card="${key}" data-kind="${kind}" aria-pressed="${kind === f.kind}">${NAMES[kind]}</button>`;
          return `<div class="at-tile"><button class="at-card" data-key="${key}" data-kind="${f.kind}"><span class="th" data-k="${key}"></span><b>${esc(f.line)}</b><small><span>${esc(f.who)}</span>${f.kind === "frame" ? esc(f.type) : kindOf(f.type)}${s.item?.key === f.key ? '<span class="now">正在读</span>' : ""}</small></button>
            ${f.both ? `<div class="at-switch">${toggle("overview")}${toggle("frame")}</div>` : ""}</div>`;
        };
        put(lib, `<div class="in">${L.figs.length
          ? `<div class="at-find"><label>${ic.find}<input type="text" placeholder="找论文、找结论" value="${esc(word)}"/></label><span class="sp"></span>${kinds.length > 2 ? kinds.map((k) => `<button class="at-chip${k === filt ? " on" : ""}" data-k="${esc(k)}">${esc(k)}</button>`).join("") : ""}
            <select data-field="frameFilter" aria-label="哪一种研究框架图">${types("所有研究框架类型", frameFilter)}</select></div>
            <div class="at-grid">${hit.map(card).join("")}</div>${hit.length ? "" : '<p class="at-none">没有找到。换个词或类型试试。</p>'}`
          : blank("还没有画过。读完一篇就画一张，慢慢攒成自己的图库。")}${!frameFilter && L.todo?.length ? `<div class="at-todo"><h3>读过还没画的</h3>${L.todo.map((t) => `<div class="r">${heading(t, true)}<button class="b soft" data-key="${esc(t.key)}">去画</button></div>`).join("")}</div>` : ""}</div>`);
        lazy(hit);
      } else {
        const U = (await host.ideas()) || [];
        if (dead || view !== v) return;
        const hit = U.filter((u) => has(u.what, u.how, u.who)), ks = [...new Set(hit.map((u) => u.k || "其他"))];
        const idea = (u) => {
          const dest = `data-key="${esc(u.key)}" data-kind="${u.kind}"`;
          if (u.kind === "frame") return `<div class="r"><button class="at-lesson-link" ${dest}><b>${esc(u.what)}</b><span>${esc(u.who)}</span></button></div>`;
          return `<div class="r"><b>${esc(u.what)}</b><p>${esc(u.how)}</p><button ${dest}>${esc(u.who)}${u.page ? " · p." + esc(u.page) : ""}</button></div>`;
        };
        put(lib, `<div class="in at-use">${U.length
          ? `<div class="at-find"><label>${ic.find}<input type="text" placeholder="找一种做法，比如：距离" value="${esc(word)}"/></label><span class="sp"></span><button class="b text" data-do="copyuse">复制成清单</button></div>${ks.map((k) => `<h3>${esc(k)}</h3>${hit.filter((u) => (u.k || "其他") === k).map(idea).join("")}`).join("")}${hit.length ? "" : `<p class="at-none">没有找到。换个词试试。</p>`}`
          : blank("画出来的每张图都会挑出几条能搬走的做法，攒在这里。")}</div>`);
      }
      if (!lib.dataset.seen) $$(".at-card, .at-use .r, .at-todo .r", lib).slice(0, 14).forEach((n, i) => anim(n, [{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], { duration: 420, delay: i * 30, easing: OUT, fill: "backwards" }));
      lib.dataset.seen = "1";
    }
    function go(v) {
      if (v === "overview" || v === "frame") {
        if (v !== st().kind) host.kind(v);
        v = "fig";
      }
      if (v === view) return;
      preview = null;
      view = v;
      menu = word = "";
      filt = "全部";
      frameFilter = "";
      lib.dataset.seen = "";
      el.classList.toggle("wide", v !== "fig");
      lib.hidden = v === "fig";
      stage.hidden = v !== "fig";
      paint();
      if (v === "fig") anim(stage, [{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: OUT });
    }

    let was = "";
    function paint() {
      if (dead) return;
      const s = st(), key = s.item.key + ":" + s.kind;
      if (key !== was) {
        // 换了一篇：上一篇选中的、展开的都不带过来
        was = key;
        pick = menu = type = "";
        side.scrollTop = stage.scrollTop = 0;
        $(".at-tip", stage)?.remove();
        open = more = false;
        active = undefined;
        shown = new Set();
        minis.clear();
        lang = "";
      }
      if (menu !== "redraw" && s.fig && s.fig.lang && !(s.busy && s.busy.fresh)) lang = s.fig.lang;
      if (!lang) lang = LANG.some(([k]) => k === s.lang) ? s.lang : "zh";
      el.classList.toggle("dark", s.dark === undefined ? dusk.matches : !!s.dark);
      el.classList.toggle("still", !!s.still);
      el.classList.toggle("calm", !!s.calm);
      ["1", "2", "3", "4", "5"].forEach((n, i) => (s.orb && s.orb[i] ? el.style.setProperty("--orb-" + n, s.orb[i]) : el.style.removeProperty("--orb-" + n)));
      if (s.busy) { pick = menu = ""; mdl = null; open = more = false; active = undefined; side.scrollTop = 0; $(".at-tip", stage)?.remove(); }
      bar();
      if (view === "fig") {
        paper();
        panel();
        slabLang();
      } else shelf();
      dockbar();
    }

    /* ---------- 导出要用的成图 ---------- */
    function svgOf({ clean, caption } = {}) {
      const s = st(), f = s.fig;
      return render(s.kind, JSON.parse(JSON.stringify(f.raw)), f.lang, { clean: !!clean || isArt(s), palette: f.palette, caption });
    }
    async function pngOf({ clean, caption, scale = 3 } = {}) {
      const o = svgOf({ clean, caption }), im = new win.Image();
      const ratio = isArt(st()) ? Math.min(scale, 8192 / Math.max(o.W, o.H), Math.sqrt(24000000 / (o.W * o.H))) : scale;
      im.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(o.svg);
      await im.decode();
      const c = doc.createElementNS(XH, "canvas");
      c.width = Math.max(1, Math.round(o.W * ratio));
      c.height = Math.max(1, Math.round(o.H * ratio));
      const g = c.getContext("2d");
      g.fillStyle = "#fff";
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(im, 0, 0, c.width, c.height);
      const b = await new Promise((r) => c.toBlob(r, "image/png"));
      if (!b) throw new Error("图太大，这台电脑画不出来");
      return new Uint8Array(await b.arrayBuffer());
    }

    /* ---------- 点 ---------- */
    async function resolve(b, correct) {
      const p = b.dataset.p, f = st().fig, c = f?.checks?.[p];
      if (c?.s !== "look") return;
      const change = correct && correction(f.raw, res.items.find((i) => i.path === p), c);
      active = undefined;
      pick = "";
      if (change) await host.set(...change);
      else if (!correct) await host.accept(p);
      if (!dead && st().fig?.raw === f.raw) $(".at-toggle, .at-fold", side)?.focus();
    }
    const act = {
      look: b => host.setLook(b.dataset.look),
      plain: () => { pick = ""; host.plain(); },
      draw: () => {
        shut();
        host.draw({ lang, type, look: st().look });
      },
      redraw: () => { menu = menu === "redraw" ? "" : "redraw"; bar(); },
      captionEdit: (b) => edit(b.dataset.p),
      close: shut,
      retry: () => host.kind(),
      guideSettings: () => (shut(), host.guideSettings()),
      stop: () => host.stop(), save: () => host.save(), copyuse: () => host.copyIdeas(word),
      previous: () => {
        const s = st(), f = JSON.parse(s.previous);
        preview = { item: s.item.key, kind: s.kind, key: s.previous, fig: { ...f, raw: f.data } };
        pick = "";
        $(".at-tip", stage)?.remove();
        paint();
      },
      current: () => { preview = null; paint(); },
      restore: () => { preview = null; host.restore(); },
      focus: (b) => {
        pick = b.dataset.p;
        mark(pick, true);
        $(".at-hot.on", sheet)?.scrollIntoView({ block: "nearest", inline: "nearest" });
      },
      lesson: (b) => host.lesson(res.lessons[+b.dataset.n]),
      thin: () => {
        const box = $("input", dock);
        if (!box) return;
        box.value = "只留最主要的 6 条关系，测量参数和分档写进格子的条目里";
        box.focus();
      },
      take: (b) => { const x = st().fig.audit?.suggestions?.[+b.dataset.n]; if (x) host.set(x.path, x.to); },
      detail: (b) => {
        choose(b.dataset.p, b.getAttribute("aria-expanded") === "true");
        $$(".at-toggle", side).find((n) => n.dataset.p === b.dataset.p)?.focus();
      },
      accept: (b) => resolve(b, false),
      correct: (b) => resolve(b, true),
      applyModel: () => {
        const input = $(".at-mdl-manual input", el), val = input?.value.trim();
        if (!val) return input?.focus();
        const kind = mdl ? mdl.art : isArt(st());
        shut(true);
        host.setModel(val, kind);
      },
      settings: () => (shut(), host.settings()), dismiss: () => host.dismiss(), page: (b) => host.openPDF(b.dataset.n, "", null, b.dataset.from), edit: (b) => edit(b.dataset.p),
      undo: () => {
        pick = "";
        host.undo();
      },
      audit: () => host.audit(),
      // 换大小时，画面中间那一处还在中间
      wide: () => {
        const y = (stage.scrollTop + stage.clientHeight / 2) / Math.max(1, stage.scrollHeight), from = sheet.offsetWidth;
        wide = !wide;
        const to = fit();
        sheet.style.width = to + "px";
        stage.scrollTop = wide ? 0 : y * stage.scrollHeight - stage.clientHeight / 2;
        anim(sheet, [{ transform: `scale(${px(from / to)})` }, { transform: "none" }], { duration: 320, easing: MOVE });
        if (pick) mark(pick, true);
      },
      second: () => {
        more = !more;
        panel();
        $(".at-second .at-fold", side)?.focus();
      },
      pics: (b) => (menu === "pics" ? shut() : gallery(b.dataset.at || "-1", b)),
      unpic: (b) => {
        choose("");
        host.dropPic(+b.dataset.at);
      },
      tobox: () => (shut(), host.toBox()),
      out: () => {
        menu = menu === "out" ? "" : "out";
        bar();
      },
      model: () => {
        if (menu === "model") return shut(true);
        menu = "model";
        mdl = null;
        bar();
      },
      fold: () => {
        open = !open;
        panel();
        $(".at-fold", side)?.focus();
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
      if (x) {
        const caption = !!$('[data-field="caption"]')?.checked;
        shut();
        return host.exportAs(x.dataset.x, caption);
      }
      const pc = hit("[data-pic]");
      if (pc) {
        const at = +pc.closest(".at-pics").dataset.at;
        shut();
        pick = "";
        $(".at-tip", stage)?.remove();
        return host.addPic(pc.dataset.pic, at);
      }
      const moreBtn = hit("[data-more]");
      if (moreBtn && mdl) {
        mdl.expanded.add(moreBtn.dataset.more);
        const box = $(".at-menu.at-model", el);
        if (box) {
          paintModelMenu(box, st());
          $(".at-mdl-find input", box)?.focus({ preventScroll: true });
        }
        return;
      }
      const m = hit("[data-m]");
      if (m) {
        const kind = mdl ? mdl.art : isArt(st());
        shut();
        return host.setModel(m.dataset.m, kind);
      }
      if (hit(".at-options, .at-model, .at-with-caption, .at-tip select")) return;
      shut();
      const v = hit("[data-v]");
      if (v) return go(v.dataset.v);
      const l = hit("[data-l]");
      if (l) {
        lang = l.dataset.l;
        for (const q of $$("[data-l]")) q.classList.toggle("on", q === l);
        return slabLang();
      }
      const card = hit("[data-card]");
      if (card) {
        cards.set(card.dataset.card, card.dataset.kind);
        return shelf();
      }
      const k = hit("[data-key]");
      if (k) return host.open(k.dataset.key, k.dataset.kind).then(() => go("fig"));
      const c = hit(".at-chip");
      if (c) {
        frameFilter = "";
        cards.clear();
        filt = c.dataset.k;
        return shelf();
      }
      if (hit(".at-sheet") && res && !preview && !st().busy) {
        const g = t.closest("[data-p], [data-node], [data-edge], [data-zone]");
        if (isArt(st()) && g?.dataset.node != null) {
          const path = "notes." + g.dataset.node;
          choose(path);
          if (!st().fig.orphan) act.pdf({ dataset: { p: path } });
          return;
        }
        return choose(!g ? "" : g.dataset.p || (g.dataset.zone != null ? "groups." + g.dataset.zone : g.dataset.node != null ? "nodes." + g.dataset.node : "edges." + g.dataset.edge));
      }
      if (pick && hit(".at-stage")) choose("");
    };
    const onOver = (e) => {
      if (pick || editing || preview || !res || st().busy) return;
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
      if (e.isComposing || e.keyCode === 229) return;
      const t = e.target;
      if (e.key === "Escape") {
        if (preview) act.current();
        else if (!shut(true) && pick) choose("");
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
      if (e.target.closest(".at-find input")) {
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
    const onChange = async (e) => {
      const { dataset, value } = e.target;
      if (dataset.field === "shape") {
        choose("");
        return host.set(dataset.path, value);
      }
      if (dataset.field === "frameFilter") {
        cards.clear();
        frameFilter = value;
        filt = "全部";
        return shelf();
      }
      if (dataset.field === "look") host.setLook(value);
      if (dataset.field === "model") host.setModel(value, st().kind === "frame" && st().look === "art");
      if (dataset.field === "type") type = value;
      if (dataset.field === "lang") {
        lang = value;
        for (const q of $$("[data-l]")) q.classList.toggle("on", q.dataset.l === lang);
        slabLang();
      }
      if (dataset.field === "guide") {
        const path = value === "choose" ? await host.chooseGuide() : value;
        if (value !== "choose" || path) host.setGuide(path);
        bar();
      }
    };
    let rt = 0;
    const onSize = () => {
      win.clearTimeout(rt);
      rt = win.setTimeout(() => {
        if (dead) return;
        if (view !== "fig") return bar();
        if (size?.plain && !editing) {
          paper();
          panel();
        } else sheet.style.width = fit() + "px";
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
    const on = [[el, "click", onClick], [sheet, "mousemove", onOver], [sheet, "mouseleave", onLeave], [sheet, "dblclick", onDbl], [el, "keydown", onKey], [el, "input", onInput], [el, "change", onChange], [el, "mousemove", onLook], [win, "resize", onSize], [win, "keydown", hush], [win, "keypress", hush], [win, "keyup", hush], [dusk, "change", paint]];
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

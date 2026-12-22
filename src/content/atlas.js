/* 读论文提问卡 1.7：框架图（Zotero 这一边）。
   一篇论文读成一张图：读全文 → 问一次模型 → 拿数字和原句去和原文对 → 画在单独的大标签页里 → 存成这篇的附件。
   画图、排版、提示词、界面都在 atlas-*.js（不碰 Zotero，能在 node 和普通网页里测）；这里只管 Zotero 的事：
   标签页、读 PDF、请求、存盘、附件、导出、图库。
   数据：数据文件夹\reading-card\框架图\{文库}_{条目}.json。存进条目的 PNG 里也带着同一份数据，换台电脑能接着改。 */
var RCAtlas = {
  TYPE: "rcatlas",
  SCHEMA: "rc-atlas/1",
  TAG: "框架图",
  PURE: ["atlas-core.js", "atlas-figure.js", "atlas-scenes.js", "atlas-path.js", "atlas-spec.js", "atlas-ask.js"],
  MAX: 12000, // 一张图的数据约 4000–6000 token，先思考的模型还要多一些
  tasks: new Map(), // itemID → 这篇的图
  pages: new Map(), // 主窗口 → 大标签页
  root: "",
  version: "",
  seq: 0,
  files: null, // 图库的内存索引：文件名 → 存盘的那份

  register({ rootURI, version }) {
    this.root = rootURI + "content/";
    this.version = version || "";
    // 在设置里连好、换了模型或小球的颜色：开着的页面自己跟上
    let t = 0;
    const paint = () => {
      t = 0;
      for (const P of this.pages.values()) this.ping(P);
    };
    this._prefs = ["ai.", "orb.", "motion"].map((k) => "extensions.zotero.readingcard." + k);
    this._obs = { observe: () => { if (!t && this.pages.size) t = RC_TIMER.setTimeout(paint, 60); } };
    for (const k of this._prefs) Services.prefs.addObserver(k, this._obs);
  },
  // 纯函数的几个文件第一次用到才读
  need() {
    if (this._need) return;
    for (const f of this.PURE) Services.scriptloader.loadSubScriptWithOptions(this.root + f, { allowUnsafeURL: true });
    this._need = true;
  },

  /* ================= 一篇的图 ================= */
  task(item) {
    let T = this.tasks.get(item.id);
    if (!T) {
      T = { id: item.id, lib: item.libraryID, key: item.key, fig: null, busy: null, err: "", note: "", undo: [], just: false, text: null, facts: {}, run: null };
      this.tasks.set(item.id, T);
      T.ready = this.read(T, item).catch((e) => Zotero.logError(e));
    }
    return T;
  },
  dir() {
    return PathUtils.join(ReadingCard.backupDir(), "框架图");
  },
  file(T) {
    return PathUtils.join(this.dir(), `${T.lib}_${T.key}.json`);
  },
  valid(o) {
    return !!(o && o.schema === this.SCHEMA && o.data && typeof o.data === "object");
  },
  async read(T, item) {
    const path = this.file(T);
    let o = null;
    try {
      if (await IOUtils.exists(path)) o = JSON.parse(await IOUtils.readUTF8(path));
    } catch (e) {
      Zotero.logError(e);
    }
    if (!this.valid(o)) o = await this.fromAttachment(item); // 别的电脑上画的：从附件里取回来
    if (this.valid(o) && !T.fig) T.fig = this.figOf(o, o.att);
    this.facts(T, item);
    this.emit(T);
    await this.pull(T, item);
  },
  figOf(o, att) {
    return { data: o.data, lang: o.lang || "zh", model: o.model || "", at: o.at || 0, ver: o.ver || 0, checks: o.checks || {}, src: o.src || "", att: att || null };
  },
  /* 另一台电脑改过、更新了附件，同步到这边：这边没有没存的改动，就换成附件里那一版（点“撤销”能退回来）。
     两边都改过，先留着这边的；存的时候附件和上次存的不一样，会另存一份，两版都在 */
  async pull(T, item) {
    const f = T.fig, a = this.attached(T);
    const same = () => T.fig === f && !T.busy && !T.saving && f.att.rev === this.rev(T);
    if (!a || !f.att.sum || !f.att.rev || !same()) return;
    try {
      const path = await a.getFilePathAsync();
      const bytes = path && (await IOUtils.read(path)), sum = bytes && this.sum(bytes);
      if (!bytes || sum === f.att.sum || !same()) return;
      const s = this.pngGet(bytes, "rc-atlas"), o = s && JSON.parse(s);
      if (!this.valid(o)) return;
      const next = this.figOf(o, { ...f.att, sum, rev: this.revOf(o) });
      if (next.att.rev === f.att.rev) return; // 图的内容没变，只是有人用别的软件动过那张图片：存的时候会另存一份，不盖掉它
      T.undo = [...T.undo, this.snap(T)].slice(-20);
      T.fig = next;
      T.note = "已换成另一台电脑上改过的那一版。想要原来的，点“撤销”。";
      this.emit(T);
      await this.store(T, item);
    } catch (e) {
      Zotero.logError(e);
    }
  },
  // 开始页上那一行：几页、你写了几个答案、几处没懂
  async facts(T, item) {
    const f = { pdf: false, pages: 0, answers: 0, doubts: 0 };
    try {
      const att = ReadingCard.fileFor(item, this.src(T));
      f.pdf = ReadingCard.kindOf(att) === "PDF";
      if (f.pdf) {
        const p = await Zotero.Fulltext.getPages(att.id);
        f.pages = (p && (p.total || p.indexedPages)) || 0;
      }
    } catch (e) {}
    try {
      const card = await ReadingCard.load(item);
      f.answers = this.answers(card.data).length;
      f.doubts = RCData.openDoubts(card.data).length;
    } catch (e) {}
    T.facts = f;
    this.emit(T);
  },
  answers(d) {
    return RC_PASSES.flatMap((p) => p.fields).filter((k) => d.f[k] && !RCData.isNA(d, k) && String(d.f[k].mine || "").trim());
  },
  // 读的人自己写的话：图里优先用这些说法；没懂的地方要讲明白
  cardText(d) {
    const L = this.answers(d).map((k) => `${RC_FIELDS[k].title} ${ReadingCard.cutKeep(d.f[k].mine, 400)}`);
    const q = RCData.openDoubts(d).map((x) => String(x.text || x.src || "").trim()).filter(Boolean).slice(0, 6);
    if (q.length) L.push("没懂的地方（图上能讲明白的就讲明白，讲不了的放进 ask）：" + q.map((s) => ReadingCard.cutKeep(s, 160)).join("；"));
    return L.join("\n");
  },
  // 一篇有好几份 PDF 时读哪一份。画好的图认它自己读过的那份；重新画，就读点进来那一栏旁边正在看的那份
  src(T, fresh) {
    const own = !fresh && T.fig?.src && Zotero.Items.getByLibraryAndKey(T.lib, T.fig.src);
    if (own && !own.deleted) return { rcItem: own, rcOwn: true }; // 后来挪到别的条目下面了，也还是它
    const a = T.src && Zotero.Items.get(T.src);
    return a && !a.deleted ? { rcItem: a } : null;
  },
  // 这张图读的那份 PDF 已经删掉了：页码是它的，不能拿去别的 PDF 上翻
  orphan(T) {
    const a = T.fig?.src && Zotero.Items.getByLibraryAndKey(T.lib, T.fig.src);
    return !!T.fig?.src && (!a || a.deleted);
  },
  who(item) {
    return ReadingCard.cite(item) || item.getField("title").slice(0, 24);
  },
  model() {
    const list = RCAI.modelChoices("model"), mine = String(ReadingCard.pref("atlas.model", "") || "");
    return list.includes(mine) ? mine : list[0] || "";
  },
  editable(item) {
    return !!item && item.isRegularItem() && Zotero.Libraries.get(item.libraryID)?.editable !== false;
  },

  emit(T) {
    for (const P of this.pages.values()) if (P.id === T.id) this.ping(P);
  },
  ping(P) {
    for (const f of [...P.subs])
      try {
        f();
      } catch (e) {
        Zotero.logError(e);
      }
  },
  running() {
    for (const T of this.tasks.values()) if (T.busy) return T;
    return null;
  },
  // 自动更新要不要等：正在画、或者标签页开着（换版本会关掉它）
  busyWhy() {
    if (this.running()) return "正在画框架图";
    return [...this.pages.values()].some((P) => !P.dead) ? "框架图页面开着" : "";
  },

  /* ---------- 画、改 ---------- */
  async draw(item, { lang = "zh" } = {}) {
    return this.go(item, { lang, fresh: true });
  },
  async revise(item, ask) {
    const T = this.task(item);
    if (T.fig && String(ask || "").trim()) return this.go(item, { ask: String(ask).trim(), lang: T.fig.lang });
  },
  async go(item, o) {
    const T = this.task(item);
    await T.ready;
    if (T.busy) return;
    const other = this.running();
    const refuse = (s) => {
      if (T.fig) T.note = s;
      else T.err = s;
      this.emit(T);
    };
    if (other) return refuse("另一篇正在画。等它画完，或者先停下它。");
    if (!RCAI.ready()) return refuse("还没连上模型。先在设置里测试并保存一个。");
    if (o.ask && this.orphan(T)) return refuse("这张图读的那份 PDF 已经删掉了，没法照着它改。可以重新画一张，或者点图上的字自己改。");
    this.need();
    const AC = RCAI.ctor("AbortController");
    const run = (T.run = { n: ++this.seq, ac: new AC() });
    const stopped = () => T.run !== run || run.ac.signal.aborted;
    const step = (b) => {
      if (stopped()) return;
      T.busy = { since: Date.now(), lang: o.lang, ...(T.busy || {}), ...b };
      this.emit(T);
    };
    const c = RCAI.cfg(), rev = RCAI.trev(), base = RCAI.norm(c.base), model = this.model();
    // 中途换了服务就停下：这篇论文只发给开始时那个服务
    const guard = () => {
      const n = RCAI.cfg();
      return !n.ok || !n.model || RCAI.trev() !== rev || RCAI.norm(n.base) !== base ? "文字模型的连接已更换。请再画一次。" : "";
    };
    T.err = T.note = "";
    T.just = false;
    step({ s: "read", at: 0, text: "读全文…", fresh: !!o.fresh, raw: o.fresh ? null : T.fig.data });
    let raw = null, lang = o.lang;
    try {
      // 读全文要几秒，这中间换了服务就停下，哪边都不发
      const paper = await this.paper(item, T, () => stopped() || !!guard(), step, o.fresh).catch((e) => {
        if (stopped() || !guard()) throw e;
      });
      if (stopped()) throw RCAI.err("stop");
      const moved = guard();
      if (moved) throw Object.assign(new Error(moved), { rcKind: "text-conn" });
      step({ s: "think", at: 1, text: o.ask ? `照“${o.ask.length > 24 ? o.ask.slice(0, 24) + "…" : o.ask}”改…` : "想清楚哪一句最重要…" });
      const card = o.ask ? "" : this.cardText((await ReadingCard.load(item)).data);
      const messages = AtlasAsk.build({ paper, cite: ReadingCard.citeLine(item), lang, kinds: AtlasScenes.kinds, topic: ReadingCard.topic().trim(), card, ask: o.ask, now: o.ask ? T.fig.data : null });
      const r = await this.request(messages, { model, run, guard, cap: c.max, on: (text) => {
        const half = AtlasAsk.partial(text);
        if (!half || !half.title) return;
        const [at, say] = this.where(half);
        step(o.fresh ? { s: "write", at, text: say, raw: half } : { at });
      } });
      if (stopped()) throw RCAI.err("stop");
      raw = AtlasAsk.parse(r.text) || AtlasAsk.partial(r.text);
      const out = raw && AtlasSpec.from(raw, { lang });
      if (!out || out.warn.length) throw new Error(r.finish === "length" ? "模型写到一半就到上限了。在设置里把“最长回复”调大，再画一次。" : "模型没有按要求的格式回答。再画一次通常就好，或者换一个模型。");
      const cut = r.finish === "length" ? "模型写到上限停了，图可能少了一截。在设置里把“最长回复”调大，再画一次。" : "";
      if (o.ask) lang = AtlasSpec.langOf(raw) || lang; // “换成韩文”：看改完的标题是哪种文字，图例和固定的字跟着它
      const total = out.items.reduce((a, i) => a + i.nums.length, 0);
      step({ s: "read", at: 5, text: total ? `拿 ${total} 个数字去和原文对…` : "和原文对一遍…", raw });
      await this.pause(o.fresh ? 380 : 0); // 让“在核对”这一步看得见
      if (stopped()) throw RCAI.err("stop");
      const was = o.ask && T.fig ? this.snap(T) : null;
      const checks = this.check(raw, out.items, T.text, lang);
      if (was) {
        this.keepOwn(T, out.items, checks);
        T.undo = [...T.undo, was].slice(-20);
      } else T.undo = [];
      T.fig = { data: raw, lang, model, at: Date.now(), ver: AtlasAsk.VER, checks, src: Zotero.Items.get(T.text.att)?.key || "", att: (T.fig && T.fig.att) || null };
      this.catchUp(T);
      T.note = cut;
      T.busy = null;
      T.run = null;
      T.just = true;
      this.emit(T);
      ReadingCard.setPref("atlas.lang", lang);
      await this.store(T, item);
      RC_TIMER.setTimeout(() => {
        T.just = false;
        this.emit(T);
      }, 2400);
      return true;
    } catch (e) {
      if (T.run !== run) return; // 已经停下、或者换成了新的一次
      T.busy = null;
      T.run = null;
      if (!e || e.rcKind !== "stop") {
        const say = (e && e.message) || String(e);
        if (!e || !e.rcKind) Zotero.logError(e);
        if (T.fig) T.note = "这次没改成：" + say;
        else T.err = say;
      }
      this.emit(T);
      return false;
    }
  },
  stop(T) {
    const run = T.run;
    T.run = null;
    T.busy = null;
    run?.ac.abort();
    this.emit(T);
  },
  pause(ms) {
    return ms ? new Promise((r) => RC_TIMER.setTimeout(r, ms)) : Promise.resolve();
  },
  // 全文只读一次，留在内存里给“再改一版”和改字以后核对用（只留最近三篇）
  async paper(item, T, stopped, step, fresh) {
    const src = this.src(T, fresh);
    if (!T.text || !T.text.full || (src && src.rcItem.id !== T.text.att)) {
      let said = 0;
      const p = await RCAI.paper(item, src, stopped, (i, n) => {
        if (Date.now() - said < 200 && i < n) return;
        said = Date.now();
        step({ text: `读全文，${i} / ${n} 页…` });
      });
      if (p.err) throw Object.assign(new Error(p.err), { rcKind: "paper" });
      const pages = [];
      const re = /【PDF 第 (\d+) 页｜页码 ([^】]*)】\n/g;
      let m, last = null;
      while ((m = re.exec(p.text))) {
        if (last) last.text = p.text.slice(last.from, m.index);
        last = { i: +m[1] - 1, label: m[2], from: re.lastIndex, text: "" };
        pages.push(last);
      }
      if (last) last.text = p.text.slice(last.from);
      T.text = { full: p.text, pages, att: p.att.id, n: p.n, cut: p.cut };
      T.facts.pages = p.n;
      const old = [...this.tasks.values()].filter((x) => x !== T && x.text && !x.busy);
      for (const x of old.slice(0, Math.max(0, old.length - 2))) x.text = null;
    }
    step({ text: `读全文，${T.text.pages.length} 页…` });
    return T.text.full;
  },
  /* 问一次。边收边画：最多 0.35 秒画一回。有的服务不认这么长的上限，退回设置里那个数再问（没算过钱的那种错） */
  async request(messages, { model, run, guard, cap, on }) {
    let buf = "", last = 0, timer = 0;
    const show = () => {
      timer = 0;
      last = Date.now();
      try {
        on(buf);
      } catch (e) {
        Zotero.logError(e);
      }
    };
    const ask = (max) => RCAI.chat(messages, {
      model, modelField: "model", signal: run.ac.signal, guard, guardKind: "text-conn", max,
      on: (e) => {
        if (e.type !== "text") return;
        buf += e.text;
        if (!timer) timer = RC_TIMER.setTimeout(show, Math.max(0, 350 - (Date.now() - last)));
      },
    });
    try {
      const max = Math.max(cap, this.MAX);
      try {
        return await ask(max);
      } catch (e) {
        if (max > cap && e && e.status === 400 && !buf) return await ask(cap);
        throw e;
      }
    } finally {
      if (timer) RC_TIMER.clearTimeout(timer);
    }
  },
  // 画到哪了：照已经收到的内容说，不编进度
  STEPS: ["读全文", "想清楚哪一句最重要", "画怎么做的", "画对照表", "写怎么用、要留意什么", "拿数字去和原文对"],
  where(d) {
    if (d.use || d.care || d.ask) return [4, "写怎么用、要留意什么…"];
    const t = Array.isArray(d.tables) ? d.tables.length : 0;
    if (t) {
      const n = (d.tables[t - 1].rows || []).length;
      return [3, `画对照表${t > 1 ? `（第 ${t} 张）` : ""}${n ? `，第 ${n} 行` : ""}…`];
    }
    if (Array.isArray(d.how) && d.how.length) return [2, "画怎么做的…"];
    return [1, "写下一句话的结论…"];
  },
  /* 和原文对。页码差一两页的，以找到的那页为准，图上的页码一起改 */
  check(raw, items, text, lang) {
    const got = AtlasAsk.check(items, (text && text.pages) || []);
    for (const [p, c] of Object.entries(got)) if (c.moved && c.page) AtlasSpec.set(raw, p + ".page", c.page);
    return got;
  },

  // 让 AI 改了一版：你看过说没错的、你自己写上去的，那一行的数、引文、页码没变就还算数，不再提醒一遍。几行的数一样，先认名字；名字分不清的，又不是每行都看过，或者多出来一行，就重新请你看
  keepOwn(T, items, checks) {
    const mark = (i) => JSON.stringify([i.page, i.quote, i.nums, i.soft, /\./.test(i.path) ? "" : i.path]), group = (list) => list.reduce((m, i) => m.set(mark(i), [...(m.get(mark(i)) || []), i]), new Map());
    const now = group(items);
    for (const [k, old] of group(AtlasSpec.from(JSON.parse(JSON.stringify(T.fig.data)), { lang: T.fig.lang }).items)) {
      const list = now.get(k) || [], was = old.map((i) => T.fig.checks[i.path]), mine = (c) => c?.own || c?.mine?.length;
      const all = was.every(mine) && list.length <= old.length, only = (rows, s) => rows.filter((x) => x.text === s).length === 1;
      list.forEach((i, n) => {
        const c = only(old, i.text) && only(list, i.text) ? was[old.findIndex((x) => x.text === i.text)] : all ? was[n] : null;
        if (checks[i.path]?.s === "look" && mine(c)) checks[i.path] = c;
      });
    }
  },

  /* ---------- 自己动手改 ---------- */
  snap(T) {
    return JSON.stringify({ data: T.fig.data, checks: T.fig.checks, lang: T.fig.lang, src: T.fig.src });
  },
  async set(item, path, value) {
    const T = this.task(item);
    if (!T.fig || T.busy) return;
    this.need();
    T.undo = [...T.undo, this.snap(T)].slice(-20);
    const all = (data) => AtlasSpec.from(data, { lang: T.fig.lang }).items;
    const had = all(JSON.parse(JSON.stringify(T.fig.data))), was = AtlasSpec.get(T.fig.data, AtlasSpec.json(path));
    AtlasSpec.set(T.fig.data, path, value);
    const items = all(T.fig.data), own = AtlasSpec.owner(path, items), one = (list) => list.find((i) => i.path === own);
    if (own) this.put(T, own, this.rejudge(T, one(items), one(had), T.fig.checks[own], value, was));
    this.catchUp(T);
    T.note = "";
    this.emit(T);
    await this.store(T, item);
    // 重开以后全文不在手边：后台读一遍，补着对。这会儿你又改了、撤销了也没关系，对的是眼前这张图
    if (!own || !T.fig?.checks[own]?.wait || this.orphan(T)) return;
    try {
      await (T.reading ||= this.paper(item, T, () => false, () => {}).finally(() => (T.reading = null)));
    } catch (e) {
      return; // 读不到：还是“还没和原文对”
    }
    if (T.busy || !this.catchUp(T)) return;
    this.emit(T);
    await this.store(T, item);
  },
  // 读不到全文时改过的那几条（wait），全文一到手边就补着对
  catchUp(T) {
    const wait = T.fig && this.atHand(T) ? Object.entries(T.fig.checks).filter(([, c]) => c.wait) : [];
    if (!wait.length) return false;
    const items = AtlasSpec.from(JSON.parse(JSON.stringify(T.fig.data)), { lang: T.fig.lang }).items;
    for (const [path, c] of wait) {
      const now = items.find((i) => i.path === path);
      if (now) this.put(T, path, this.grade(T, now, c.mine || [], c.seen));
    }
    return true;
  },
  // 记下这一条对得怎么样。找到的是别的一页，图上的页码也跟着换，笔记里的链接才指得对
  put(T, path, c) {
    T.fig.checks[path] = c;
    if (c?.moved && c.page) AtlasSpec.set(T.fig.data, path + ".page", c.page);
  },
  // 内存里那份全文，是不是这张图读的那份 PDF
  atHand(T) {
    return !!T.text && (!T.fig.src || Zotero.Items.get(T.text.att)?.key === T.fig.src);
  },
  /* 你改了一处以后，这一条还算不算和原文对上。数字、引文、页码都没动：原来怎样还怎样，换个名字不会让查无此数的数变成真的。
     你新写上去的数听你的（mine），你看过说没错的也还算数（seen），剩下没对上的照样请你看一眼 */
  rejudge(T, now, had, was, value, old) {
    const mark = (i) => JSON.stringify(i ? [i.page, i.quote, i.nums, i.soft] : 0);
    if (was && mark(now) === mark(had)) return was;
    const ids = (s) => AtlasAsk.nums(s).map(AtlasAsk.id), bare = (n) => n.replace(/^−/, ""), uniq = (a) => [...new Set(a)];
    // 这一条别处本来就有的数不算你新写的：90 和 77 都查不到，你把 90 改成 77，原来那个 77 还是要请你看
    const before = new Set([...ids(old), ...(had ? [...had.nums, ...had.soft].flatMap(ids) : []).filter((n) => !was?.mine?.includes(n) && !was?.seen?.nums?.includes(n))]), here = [...now.nums, ...now.soft].flatMap(ids), mine = uniq([...(was?.mine || []), ...ids(value).filter((n) => !before.has(n))]).filter((n) => here.includes(n));
    const seen = was?.seen && { ...was.seen, nums: was.seen.nums.filter((n) => here.includes(n)), quote: was.seen.quote && now.quote === had?.quote };
    if (this.atHand(T)) return this.grade(T, now, mine, seen);
    // 全文不在手边：没动过的数照上一次的结果，先记着没对过
    const pass = this.passed(mine, seen), here2 = (a) => (a || []).filter((n) => here.some((h) => bare(h) === n)), still = (a) => (a || []).filter((n) => here.some((h) => bare(h) === n && !pass.nums.has(h)));
    const miss = still(was?.miss), odd = still(was?.odd), noq = was?.noq && now.quote === had?.quote && !pass.quote;
    const same = miss.length === (was?.miss || []).length && odd.length === (was?.odd || []).length && !!noq === !!was?.noq;
    const why = [miss.length && miss.join("、") + " 在论文的文字里没找到", noq && "引的这句话和原文对不上", odd.length && odd.join("、") + " 的正负号和原文对不上"].filter(Boolean).join("；");
    const left = why && was?.s === "look" ? { ...was, miss, odd, noq: noq ? 1 : 0, why: same && !was.mine?.length ? was.why : why } : { s: "ok" };
    const all = { miss: uniq([...here2(was?.miss), ...mine.map(bare)]), odd: here2(was?.odd), n: uniq(now.nums.flatMap(ids).map(bare)).length };
    return { ...this.verdict(all, left, mine, seen, "还没和原文对"), wait: 1 };
  },
  passed(mine, seen) {
    return { nums: new Set([...mine, ...(seen?.nums || [])]), quote: seen?.quote };
  },
  // 全文在手边：这一条从头对一遍，再扣掉你自己写的、你看过说没错的
  grade(T, now, mine, seen) {
    const all = AtlasAsk.check([now], T.text.pages)[now.path];
    return all.s !== "look" ? all : this.verdict(all, AtlasAsk.check([now], T.text.pages, this.passed(mine, seen))[now.path], mine, seen, "没和原文对上");
  },
  // all：全部算；left：只算剩下没人认过的
  verdict(all, left, mine, seen, how) {
    const bare = (n) => n.replace(/^−/, ""), off = [...(all.miss || []), ...(all.odd || [])];
    const own = mine.filter((n) => off.includes(bare(n))), yours = own.length ? own.slice(0, 4).join("、") + " 是你自己写的" : "";
    const c = { ...left, n: all.n, miss: all.miss || [], ...(all.odd?.length ? { odd: all.odd } : {}), mine, ...(seen ? { seen } : {}) }; // 右栏“几个数对上了”按全部的算
    if (left.s === "look") return { ...c, why: [left.why, yours].filter(Boolean).join("；") };
    return { ...c, s: "ok", own: 1, say: [yours && yours + "，" + how, seen && (seen.nums.length || seen.quote) && seen.say].filter(Boolean).join("；") };
  },
  async undo(item) {
    const T = this.task(item);
    const s = !T.busy && T.undo.pop();
    if (!s) return;
    Object.assign(T.fig, JSON.parse(s));
    this.catchUp(T);
    this.emit(T);
    await this.store(T, item);
  },
  async accept(item, path) {
    const T = this.task(item);
    if (!T.fig) return;
    const c = T.fig.checks[path] || {};
    T.undo = [...T.undo, this.snap(T)].slice(-20); // 点错了能撤销
    const item0 = AtlasSpec.from(JSON.parse(JSON.stringify(T.fig.data)), { lang: T.fig.lang }).items.find((i) => i.path === path), say = (c.why || "没和原文对上") + "；你看过，算对";
    const nums = [...(item0?.nums || []), ...(item0?.soft || [])].flatMap((s) => AtlasAsk.nums(s)).filter((q) => (c.miss || []).includes(q.s) || (c.odd || []).includes(q.s)).map(AtlasAsk.id);
    T.fig.checks[path] = { ...c, s: "ok", own: 1, say, seen: { nums: [...new Set(nums)], quote: !!c.noq, say } };
    this.emit(T);
    await this.store(T, item);
  },
  async store(T, item) {
    const f = T.fig;
    const o = { schema: this.SCHEMA, lib: T.lib, key: T.key, who: this.who(item), title: item.getField("title"), lang: f.lang, model: f.model, at: f.at, ver: f.ver, data: f.data, checks: f.checks, src: f.src, att: f.att };
    const go = async () => {
      try {
        await IOUtils.makeDirectory(this.dir(), { createAncestors: true, ignoreExisting: true });
        await IOUtils.writeUTF8(this.file(T), JSON.stringify(o), { tmpPath: this.file(T) + ".tmp" });
        if (this.files) this.files.set(`${T.lib}_${T.key}.json`, JSON.parse(JSON.stringify(o)));
        await this.recount();
        for (const P of this.pages.values()) if (P.id !== T.id || !T.busy) this.ping(P);
      } catch (e) {
        Zotero.logError(e);
        T.note = "图没存进这台电脑的数据文件夹：" + (e.message || e);
        this.emit(T);
      }
    };
    return (this._q = (this._q || Promise.resolve()).then(go));
  },

  /* ================= 存进条目 ================= */
  rev(T) {
    return this.revOf(T.fig);
  },
  revOf(f) {
    const mine = Object.entries(f.checks || {}).filter(([, c]) => c.own || c.mine?.length).map(([p, c]) => [p, c.say || c.why]); // 你看过说没错的、你自己写的：存进条目的那份里也写着，变了就要更新
    return RCAir.hash(JSON.stringify([f.data, f.lang, ...(mine.length ? [mine] : [])]));
  },
  // 附件还在不在：你在 Zotero 里删了它，这里就当没存过
  attached(T) {
    const a = T.fig && T.fig.att;
    if (!a) return null;
    try {
      const it = Zotero.Items.getByLibraryAndKey(T.lib, a.key);
      return it && !it.deleted ? it : null;
    } catch (e) {
      return null;
    }
  },
  async save(P) {
    const item = Zotero.Items.get(P.id), T = this.task(item);
    if (!T.fig || T.busy || T.saving || !this.editable(item)) return;
    T.saving = true;
    this.emit(T);
    try {
      // 存的是点下去那一刻的图：图片、里面带的数据、版本号都用这一份。存的时候你又改了、撤销了，按钮会接着写“更新附件”
      const now = this.snap(T), f = JSON.parse(now), rev = this.rev(T);
      const line = AtlasCore.plain(AtlasSpec.from(JSON.parse(now).data, { lang: f.lang }).spec.title); // from 会整理传进去的数据，给它另一份
      const meta = { schema: this.SCHEMA, model: T.fig.model, at: T.fig.at, ver: T.fig.ver, ...f };
      const png = await P.view.png({ scale: 3 });
      const bytes = this.pngPut(png, "rc-atlas", JSON.stringify(meta));
      const sum = this.sum(bytes), title = "框架图｜" + line;
      let att = this.attached(T);
      const path = att && (await att.getFilePathAsync());
      const same = path && T.fig.att.sum === this.sum(await IOUtils.read(path)); // 你用别的软件改过那张图，就不盖掉它，另存一份
      if (att && path && same) {
        await IOUtils.write(path, bytes, { tmpPath: path + ".tmp" });
        att.setField("title", title);
        att.attachmentSyncState = "to_upload";
        await att.saveTx({ skipSelect: true });
      } else {
        const tmp = PathUtils.join(PathUtils.tempDir, Zotero.File.getValidFileName(`${this.who(item)} 框架图.png`));
        await IOUtils.write(tmp, bytes);
        att = await Zotero.Attachments.importFromFile({ file: tmp, parentItemID: item.id, title, contentType: "image/png", saveOptions: { skipSelect: true } });
        await IOUtils.remove(tmp, { ignoreAbsent: true });
        att.addTag(this.TAG);
        await att.saveTx({ skipSelect: true });
      }
      T.fig.att = { ...T.fig.att, key: att.key, sum, rev }; // 留着 note：那条子笔记下次还写进同一条
      T.note = "";
      await this.store(T, item);
    } catch (e) {
      Zotero.logError(e);
      T.note = "没存进条目：" + ((e && e.message) || e);
    }
    T.saving = false;
    this.emit(T);
  },
  sum(bytes) {
    let a = 0x811c9dc5, b = 0;
    for (let i = 0; i < bytes.length; i++) {
      a = Math.imul(a ^ bytes[i], 0x01000193) >>> 0;
      b = (b + a) >>> 0;
    }
    return bytes.length.toString(36) + "-" + a.toString(36) + "-" + b.toString(36);
  },
  // PNG 里带一段文字（iTXt）：别的软件看着就是一张普通图片
  crc(b, from, to) {
    if (!this._crc) this._crc = Uint32Array.from({ length: 256 }, (_, n) => {
      for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
      return n >>> 0;
    });
    let c = 0xffffffff;
    for (let i = from; i < to; i++) c = this._crc[(c ^ b[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  },
  pngPut(png, key, text) {
    const TE = RCAI.ctor("TextEncoder"), enc = new TE(), head = enc.encode(key + "\0\0\0\0\0"), body = enc.encode(text), n = head.length + body.length, chunk = new Uint8Array(n + 12), v = new DataView(chunk.buffer);
    v.setUint32(0, n);
    chunk.set(enc.encode("iTXt"), 4);
    chunk.set(head, 8);
    chunk.set(body, 8 + head.length);
    v.setUint32(n + 8, this.crc(chunk, 4, n + 8));
    const out = new Uint8Array(png.length + chunk.length), at = png.length - 12; // 最后 12 个字节是 IEND
    out.set(png.subarray(0, at), 0);
    out.set(chunk, at);
    out.set(png.subarray(at), at + chunk.length);
    return out;
  },
  pngGet(b, key) {
    const TD = RCAI.ctor("TextDecoder"), dec = new TD("utf-8"), v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    for (let i = 8; i + 12 <= b.length; ) {
      const n = v.getUint32(i), type = String.fromCharCode(b[i + 4], b[i + 5], b[i + 6], b[i + 7]);
      if (type === "iTXt") {
        const s = b.subarray(i + 8, i + 8 + n), z = s.indexOf(0);
        if (dec.decode(s.subarray(0, z)) === key) return dec.decode(s.subarray(z + 5));
      }
      i += n + 12;
    }
    return "";
  },
  async fromAttachment(item) {
    if (!item.isRegularItem()) return null;
    try {
      for (const id of await ReadingCard.children(item, "attachments")) {
        const a = Zotero.Items.get(id);
        if (!a || a.deleted || !a.hasTag(this.TAG) || a.attachmentContentType !== "image/png") continue;
        const path = await a.getFilePathAsync();
        if (!path) continue;
        const bytes = await IOUtils.read(path), s = this.pngGet(bytes, "rc-atlas"), o = s && JSON.parse(s);
        if (!this.valid(o)) continue;
        o.att = { key: a.key, sum: this.sum(bytes), rev: this.revOf(o) };
        return o;
      }
    } catch (e) {
      Zotero.logError(e);
    }
    return null;
  },

  /* ================= 导出 ================= */
  async exportAs(P, kind) {
    const item = Zotero.Items.get(P.id), T = this.task(item);
    if (!T.fig) return;
    try {
      if (kind === "copy") {
        await this.copyImage(await P.view.png({ scale: 2, clean: true }));
        T.note = "图片复制好了，到 PPT 或 Word 里粘贴。";
      } else if (kind === "note") {
        if (!this.editable(item)) return;
        const kept = await this.saveNote(item, T);
        T.note = kept ? "上次那条笔记你改过，留着没动，另存了一条新的。" : "存成这篇的笔记了：导师会问的、能拿来用的、每个数字在哪一页。";
      } else {
        const svg = kind === "svg", clean = kind === "clean";
        const path = await this.pick(P.win, Zotero.File.getValidFileName(`${this.who(item)} 框架图${clean ? "_干净版" : ""}.${svg ? "svg" : "png"}`), svg ? ["SVG 矢量图", "*.svg"] : ["PNG 图片", "*.png"]);
        if (!path) return;
        if (svg) await IOUtils.writeUTF8(path, P.view.svg({}));
        else await IOUtils.write(path, await P.view.png({ scale: 3, clean }));
        T.note = "存好了：" + PathUtils.filename(path);
      }
    } catch (e) {
      Zotero.logError(e);
      T.note = "没导出来：" + ((e && e.message) || e);
    }
    this.emit(T);
  },
  async pick(win, name, [label, ext]) {
    const { FilePicker } = ChromeUtils.importESModule("chrome://zotero/content/modules/filePicker.mjs");
    const fp = new FilePicker();
    fp.init(win, "把框架图存到", fp.modeSave);
    fp.appendFilter(label, ext);
    fp.defaultString = name;
    const r = await fp.show();
    return r === fp.returnOK || r === fp.returnReplace ? String(fp.file) : "";
  },
  copyImage(bytes) {
    const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    const img = Cc["@mozilla.org/image/tools;1"].getService(Ci.imgITools).decodeImageFromArrayBuffer(buf, "image/png");
    const t = Cc["@mozilla.org/widget/transferable;1"].createInstance(Ci.nsITransferable);
    t.init(null);
    t.addDataFlavor("application/x-moz-nativeimage");
    t.setTransferData("application/x-moz-nativeimage", img);
    Services.clipboard.setData(t, null, Services.clipboard.kGlobalClipboard);
  },
  async saveNote(item, T) {
    this.need();
    // 页码要变成能点的链接，得知道印的页码是 PDF 的第几页：这次没读过这份全文就读一遍（不问模型）
    let read = null;
    const orphan = this.orphan(T);
    try {
      if (!orphan) await this.paper(item, T, () => false, () => {});
      read = orphan ? null : T.text;
      if (this.catchUp(T)) await this.store(T, item).then(() => this.emit(T));
    } catch (e) {
      Zotero.logError(e); // 读不到就只写页码，不给链接
    }
    const r = AtlasSpec.from(JSON.parse(JSON.stringify(T.fig.data)), { lang: T.fig.lang }), esc = (s) => ReadingCard.esc(s), att = read && Zotero.Items.get(read.att), pages = (read && read.pages) || [];
    const link = (page) => {
      if (!page) return "";
      const first = String(page).split(/[–\-,，]/)[0].trim(), p = pages.find((x) => x.label === first), n = p ? p.i + 1 : 0;
      const url = att && n ? `zotero://open-pdf/${item.libraryID === Zotero.Libraries.userLibraryID ? "library" : "groups/" + Zotero.Groups.getGroupIDFromLibraryID(item.libraryID)}/items/${att.key}?page=${n}` : "";
      return url ? ` <a href="${url}">p.${esc(page)}</a>` : ` p.${esc(page)}`;
    };
    const bad = (i) => { // 和原文没对上的那几处，笔记里照实写
      const c = (T.fig.checks || {})[i.path];
      return c && c.s === "look" ? c.why || "原文里没找到" : "";
    }, own = (i) => (T.fig.checks || {})[i.path]?.say || ""; // 你自己写的、看过说没错的
    const H = [`<h1>框架图｜${esc(AtlasCore.plain(r.spec.title))}</h1>`, `<p>${esc(AtlasCore.plain(r.spec.sub))}</p>`];
    if (r.ask.length) H.push("<h2>导师会问</h2>", ...r.ask.map((q) => `<p><strong>${esc(q.q)}</strong><br>${esc(q.a)}${link(q.page)}</p>`));
    if (r.reuse.length) H.push("<h2>可以拿来用</h2>", "<ul>" + r.reuse.map((q) => `<li>${esc(q.k)}：${esc(q.what)}。${esc(q.how)}${link(q.page)}</li>`).join("") + "</ul>");
    const ev = r.items.filter((i) => i.nums.length || i.quote || bad(i) || own(i));
    if (ev.length) H.push("<h2>每一处的出处</h2>", "<ul>" + ev.map((i) => `<li>${esc(i.text || "这一处")}${i.nums.length ? "：" + esc(i.nums.join("、")) : ""}${link(i.page || (T.fig.checks || {})[i.path]?.page)}${i.quote ? `<br>“${esc(i.quote)}”` : ""}${bad(i) ? `<br><em>没对上：${esc(bad(i))}</em>` : own(i) ? `<br><em>${esc(own(i))}</em>` : ""}</li>`).join("") + "</ul>");
    const no = r.items.filter(bad).length, my = r.items.filter(own).length;
    H.push(`<p>${T.fig.model ? "由 " + esc(T.fig.model) + " 读出，" : ""}图上的数字和原文对过${no ? `，有 ${no} 处没对上，用之前自己看一眼原文` : ""}${my ? `${no ? "；" : "，"}有 ${my} 处是你自己定的` : ""}${no ? "" : my ? "，其余都对得上" : "，都对得上"}。标题、说明里顺带写到的数，只查了论文里有没有；“导师会问”“可以拿来用”里的没有查。${orphan ? "读的那份 PDF 已经删掉了，所以页码没有做成链接。" : ""}</p>`);
    let note = T.fig.att && T.fig.att.note && Zotero.Items.getByLibraryAndKey(T.lib, T.fig.att.note);
    // 你在那条笔记里添过、改过：留着，另存一条
    const kept = !!note && !note.deleted && !!T.fig.att.noteSum && this.noteSum(note.getNote()) !== T.fig.att.noteSum;
    if (!note || note.deleted || kept) {
      note = new Zotero.Item("note");
      note.libraryID = item.libraryID;
      note.parentID = item.id;
      note.addTag(this.TAG);
    }
    note.setNote(H.join("\n"));
    await note.saveTx({ skipSelect: true });
    T.fig.att = { ...(T.fig.att || {}), note: note.key, noteSum: this.noteSum(note.getNote()) };
    await this.store(T, item);
    return kept;
  },
  // 一条笔记的内容有没有动过：比文字（字和字之间有没有空格也算），再比加粗、高亮、图片这些有几处，链接各指到哪里。
  // Zotero 打开笔记时自己补的外壳、换行、标签旁边的空白和链接的别的属性不算
  noteSum(html) {
    const h = String(html || ""), to = [...h.matchAll(/<a\b[^>]*?\bhref="([^"]*)"/g)].map((m) => m[1].replace(/&amp;/g, "&"));
    return RCAir.hash([h.replace(/<[^>]+>/g, "\u0001").replace(/(?:&nbsp;|\s)+/g, " ").replace(/ ?\u0001[ \u0001]*/g, "").trim(), (h.match(/<(?:strong|b|em|i|u|s|span|mark|img|blockquote|pre|code|table)\b/g) || []).length, ...to].join("|"));
  },

  /* ================= 看原文 ================= */
  async openPDF(P, page, quote, nums) {
    const item = Zotero.Items.get(P.id), T = this.task(item);
    if (this.orphan(T)) {
      T.note = "这张图读的那份 PDF 已经删掉了，翻不到原文那一页。";
      return this.emit(T);
    }
    try {
      const pdf = await ReadingCard.pdfFor(item, this.src(T));
      if (!pdf) return;
      const att = pdf.att;
      const r = await ReadingCard.readerFor(att.id, P.win);
      if (!r) return;
      const doc = await ReadingCard.airDoc(att, [], true);
      if (!doc) return;
      const want = String(page || "").split(/[,，]/)[0].split(/[–\-]/)[0].trim();
      const list = RCAir.pages(doc.pm, want).list;
      let to = list.length ? { pageIndex: list[0] } : null;
      if (quote) {
        for (const p of list) for (const q of [p - 1, p, p + 1]) if (q >= 0 && q < doc.n) await doc.ensure(q);
        const hit = RCAir.locate(doc, { quote, page: want });
        if (hit.ok) to = { position: { pageIndex: hit.page, rects: hit.rects, ...(hit.nextRects ? { nextPageRects: hit.nextRects } : {}) } };
      }
      if (to) await r.navigate(to);
    } catch (e) {
      Zotero.logError(e);
    }
  },

  /* ================= 图库 ================= */
  async all() {
    if (!this.files) {
      const m = new Map();
      try {
        if (await IOUtils.exists(this.dir()))
          for (const p of await IOUtils.getChildren(this.dir())) {
            if (!/\.json$/i.test(p)) continue;
            try {
              const o = JSON.parse(await IOUtils.readUTF8(p));
              if (this.valid(o)) m.set(PathUtils.filename(p), o);
            } catch (e) {
              Zotero.logError(e);
            }
          }
      } catch (e) {
        Zotero.logError(e);
      }
      this.files = m;
    }
    // 条目删了的不列；同一篇只有一张
    return [...this.files.values()].filter((o) => this.itemOf(o)).sort((a, b) => b.at - a.at);
  },
  itemOf(o) {
    try {
      const it = Zotero.Items.getByLibraryAndKey(Number(o.lib), o.key);
      return it && !it.deleted ? it : null;
    } catch (e) {
      return null;
    }
  },
  keyOf(o) {
    return o.lib + "_" + o.key;
  },
  async library() {
    this.need();
    const figs = (await this.all()).map((o) => {
      const it = this.itemOf(o);
      let line = "";
      try {
        line = AtlasCore.plain(AtlasSpec.from({ title: o.data.title, groups: o.data.groups, type: o.data.type }, { lang: o.lang }).spec.title);
      } catch (e) {}
      return { key: this.keyOf(o), who: this.who(it), title: it.getField("title"), type: o.data.type || "对照", line: line || it.getField("title"), raw: o.data, lang: o.lang, at: o.at };
    });
    const have = new Set(figs.map((f) => f.key));
    // 写过提问卡、还没画的：最近动过的在前
    let todo = [];
    try {
      for (const p of await IOUtils.getChildren(ReadingCard.backupDir())) {
        const m = /^(\d+)_([A-Z0-9]{8})\.json$/.exec(PathUtils.filename(p));
        if (!m || have.has(m[1] + "_" + m[2])) continue;
        const it = this.itemOf({ lib: m[1], key: m[2] });
        if (!it || !it.isRegularItem()) continue;
        todo.push({ key: m[1] + "_" + m[2], who: this.who(it), title: it.getField("title"), at: (await IOUtils.stat(p)).lastModified });
      }
      todo = todo.sort((a, b) => b.at - a.at).slice(0, 30);
    } catch (e) {
      Zotero.logError(e);
    }
    return { figs, todo };
  },
  async ideas() {
    this.need();
    return (await this.all()).flatMap((o) => (Array.isArray(o.data.reuse) ? o.data.reuse : []).filter((r) => r && r.what).map((r) => ({ k: AtlasSpec.str(r.k), what: AtlasSpec.str(r.what), how: AtlasSpec.str(r.how), page: AtlasSpec.pageOf(r.page), who: this.who(this.itemOf(o)), key: this.keyOf(o) })));
  },
  async copyIdeas(word) {
    const w = String(word || "").toLowerCase(), list = (await this.ideas()).filter((u) => !w || (u.what + u.how + u.who).toLowerCase().includes(w));
    const ks = [...new Set(list.map((u) => u.k || "其他"))];
    Zotero.Utilities.Internal.copyTextToClipboard(ks.map((k) => `【${k}】\n` + list.filter((u) => (u.k || "其他") === k).map((u) => `- ${u.what}。${u.how}（${u.who}${u.page ? "，p." + u.page : ""}）`).join("\n")).join("\n\n"));
    return list.length;
  },
  async recount() {
    const a = await this.all();
    this.count = { figs: a.length, ideas: a.reduce((n, o) => n + (Array.isArray(o.data.reuse) ? o.data.reuse.filter((r) => r && r.what).length : 0), 0) };
  },

  /* ================= 大标签页 ================= */
  /* 每个主窗口一页。换一篇就在同一页里换内容 */
  async open(item, o = {}) {
    item = ReadingCard.target(item);
    if (!item) return null;
    const win = o.win || Zotero.getMainWindow();
    const T = this.task(item);
    const from = o.body && ReadingCard.fileFor(item, o.body);
    if (from && from.id !== T.src) {
      T.src = from.id;
      this.facts(T, item);
    }
    let P = this.pages.get(win);
    if (P && !P.dead) {
      this.show(P, item);
      win.Zotero_Tabs.select(P.tab);
    } else P = this.create(win, item);
    P.src = from ? from.id : 0;
    await Promise.all([P.ready, T.ready]);
    this.pull(T, item);
    if (o.view && P.view) P.view.go(o.view);
    if (o.draw && !T.fig && !T.busy && RCAI.ready()) this.draw(item, { lang: String(ReadingCard.pref("atlas.lang", "zh")) });
    return P;
  },
  show(P, item) {
    if (P.id === item.id) return;
    P.id = item.id;
    P.src = 0;
    const T = this.task(item);
    const { tab } = P.win.Zotero_Tabs._getTab(P.tab);
    if (tab && tab.data) tab.data.itemID = item.id;
    P.win.Zotero_Tabs.rename(P.tab, this.tabTitle(item));
    this.facts(T, item);
    this.ping(P);
  },
  tabTitle(item) {
    return "框架图 · " + this.who(item);
  },
  create(win, item) {
    this.hookTabs(win);
    const P = { win, id: item.id, subs: [], dead: false, view: null, tab: "" };
    this.pages.set(win, P);
    const { id, container } = win.Zotero_Tabs.add({ type: this.TYPE, title: this.tabTitle(item), data: { itemID: item.id, icon: "journalArticle" }, select: true, onClose: () => this.closed(P) });
    P.tab = id;
    this.side(win, true);
    const br = win.document.createXULElement("browser");
    br.setAttribute("flex", "1");
    br.setAttribute("style", "flex:1;width:100%;height:100%;border:0");
    br.setAttribute("src", "chrome://readingcard/content/atlas.xhtml");
    P.ready = new Promise((done) => {
      let once = false;
      const boot = async () => {
        const d = br.contentDocument;
        if (once || P.dead || !d || d.readyState !== "complete" || !/readingcard\/content\/atlas\.xhtml/.test(d.documentURI)) return;
        once = true;
        try {
          await this.boot(P, br.contentWindow);
        } catch (e) {
          Zotero.logError(e);
        }
        done();
      };
      br.addEventListener("load", boot, true);
      let n = 0;
      const poll = () => {
        if (once || P.dead) return done();
        boot();
        if (!once && ++n < 100) RC_TIMER.setTimeout(poll, 60);
        else if (!once) done();
      };
      RC_TIMER.setTimeout(poll, 60);
    });
    container.append(br);
    P.br = br;
    return P;
  },
  // 样式和脚本由这边放进去：地址带版本号，自动更新以后不会用到缓存里的旧文件
  async boot(P, w) {
    const doc = w.document, v = this.version ? "?v=" + encodeURIComponent(this.version) : "";
    await Promise.all(["orb.css", "atlas.css"].map((f) => new Promise((r) => {
      const l = doc.createElementNS(RC_HTML_NS, "link");
      l.rel = "stylesheet";
      l.href = "chrome://readingcard/content/" + f + v;
      l.addEventListener("load", r, { once: true });
      l.addEventListener("error", r, { once: true });
      doc.head.append(l);
    })));
    for (const f of [...this.PURE, "atlas-page.js"]) Services.scriptloader.loadSubScriptWithOptions(this.root + f, { target: w, ignoreCache: true, allowUnsafeURL: true });
    await this.recount();
    if (P.dead) return;
    P.w = w;
    P.view = w.AtlasPage.mount(doc.getElementById("app"), this.host(P));
    const app = doc.getElementById("app");
    RCTheme.attach(app, () => this.ping(P));
    w.addEventListener("unload", () => RCTheme.detach(app), { once: true });
  },
  host(P) {
    const item = () => Zotero.Items.get(P.id), T = () => this.task(item());
    return {
      state: () => this.state(P),
      on: (f) => {
        P.subs.push(f);
        return () => P.subs.splice(P.subs.indexOf(f) >>> 0, 1);
      },
      draw: (o) => {
        if (P.src) T().src = P.src; // 同一篇开在两个窗口、各看一份 PDF：在哪个窗口点的，就读哪一份
        return this.draw(item(), o || {});
      },
      revise: (s) => this.revise(item(), s),
      stop: () => this.stop(T()),
      set: (p, v) => this.set(item(), p, v),
      undo: () => this.undo(item()),
      accept: (p) => this.accept(item(), p),
      openPDF: (page, quote, nums) => this.openPDF(P, page, quote, nums),
      save: () => this.save(P),
      exportAs: (k) => this.exportAs(P, k),
      open: (key) => {
        const [lib, k] = String(key).split("_"), it = this.itemOf({ lib, key: k });
        if (it) this.show(P, it);
      },
      library: () => this.library(),
      ideas: () => this.ideas(),
      copyIdeas: (w) => this.copyIdeas(w),
      setModel: (m) => {
        ReadingCard.setPref("atlas.model", m);
        this.ping(P);
      },
      settings: () => RCPane.open("model"),
      dismiss: () => {
        const t = T();
        t.note = "";
        this.ping(P);
      },
    };
  },
  state(P) {
    const item = Zotero.Items.get(P.id);
    if (!item) return { item: {}, fig: null, busy: null, err: "", can: false, count: this.count || {} };
    const T = this.task(item), f = T.fig, att = this.attached(T), orb = RCTheme.orbOptions();
    return {
      item: { key: T.lib + "_" + T.key, who: this.who(item), title: item.getField("title"), ...T.facts },
      fig: f ? { raw: f.data, lang: f.lang, checks: f.checks, saved: !!att, stale: !!att && f.att.rev !== this.rev(T), model: f.model } : null,
      lang: String(ReadingCard.pref("atlas.lang", "zh")),
      busy: T.busy, steps: this.STEPS, err: T.err, note: T.note, saving: !!T.saving, justDrawn: T.just, canUndo: !!T.undo.length && !T.busy,
      can: RCAI.ready(), model: this.model(), models: RCAI.modelChoices("model"), editable: this.editable(item), count: this.count || {},
      still: typeof RCMotion !== "undefined" && RCMotion.get() === "off", orb: RCTheme.blob(orb), follow: orb.follow,
    };
  },
  closed(P) {
    P.dead = true;
    if (this.pages.get(P.win) === P) this.pages.delete(P.win);
    try {
      P.view?.destroy();
    } catch (e) {}
    P.subs.length = 0;
    this.side(P.win, false);
  },
  close(P) {
    if (P.dead) return;
    try {
      const Z = P.win.Zotero_Tabs;
      if (Z._tabs?.length === 1) Z.addLibraryTab?.(); // Zotero 11：窗口里最后一个标签页关掉，窗口也跟着关，先补一个资料库
      Z.close(P.tab);
    } catch (e) {
      Zotero.logError(e);
      this.closed(P);
    }
  },
  // 右边那一栏（条目信息）在这一页用不上：选中这一页时收起来，离开就还原。只加一个记号，收放由样式表管
  side(win, on) {
    win.document.documentElement.toggleAttribute("rc-atlas", !!on);
  },
  onTabSelect(ids) {
    for (const [win, P] of this.pages) if (!P.dead) this.side(win, win.Zotero_Tabs.selectedID === P.tab);
  },
  /* Zotero 重启时会按 session.json 恢复标签页，遇到不认识的种类会让后面的标签页都丢掉：存的时候不写我们这一种。
     “重新打开关闭的标签页”认得它 */
  hookTabs(win) {
    const Z = win.Zotero_Tabs;
    if (Z._rcAtlas) return;
    const get = Z.getState, mine = function (...a) {
      return get.apply(this, a).filter((t) => t.type !== RCAtlas.TYPE);
    };
    Z.getState = mine;
    const hooks = {
      undoClose: async (tab) => {
        const it = Zotero.Items.get(tab.data.itemID);
        if (it && !it.deleted) await this.open(it, { win });
        return !!it;
      },
      refocus: async (tab) => this.pages.get(win)?.w?.focus(),
      focusFirst: async (tab) => this.pages.get(win)?.w?.focus(),
      getTitle: async (tab) => {
        const it = Zotero.Items.get(tab.data.itemID);
        return it ? this.tabTitle(it) : "框架图";
      },
    };
    if (Z.tabHooks) for (const [k, f] of Object.entries(hooks)) if (Z.tabHooks[k]) Z.tabHooks[k][this.TYPE] = f;
    Z._rcAtlas = () => {
      if (Z.getState === mine) Z.getState = get;
      if (Z.tabHooks) for (const k of Object.keys(hooks)) if (Z.tabHooks[k]) delete Z.tabHooks[k][this.TYPE];
      if (Array.isArray(Z._history)) Z._history = Z._history.map((h) => h.filter((t) => t.type !== this.TYPE)).filter((h) => h.length);
      delete Z._rcAtlas;
    };
  },
  removeFromWindow(win) {
    const P = this.pages.get(win);
    if (P) this.close(P);
    win.Zotero_Tabs?._rcAtlas?.();
    this.side(win, false);
  },
  // 条目删了：关掉它的页，停下它的请求
  onItems(event, ids) {
    if (event !== "delete" && event !== "trash") return;
    for (const id of ids) {
      const T = this.tasks.get(id);
      if (T) {
        if (T.busy) this.stop(T);
        this.tasks.delete(id);
        for (const P of [...this.pages.values()]) if (P.id === id) this.close(P);
      } else for (const x of this.tasks.values()) if (x.fig && x.fig.att) this.emit(x); // 可能是附件被删了：按钮变回“存进 Zotero”
    }
  },
  shutdown() {
    for (const k of this._prefs || []) Services.prefs.removeObserver(k, this._obs);
    this._prefs = [];
    for (const T of this.tasks.values()) if (T.busy) this.stop(T);
    for (const win of Zotero.getMainWindows()) this.removeFromWindow(win);
    this.tasks.clear();
    this.pages.clear();
  },
};

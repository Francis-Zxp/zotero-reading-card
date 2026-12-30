/* 读论文提问卡：论文图（Zotero 这一边）。
   画图、排版、提示词、界面都在 atlas-*.js（不碰 Zotero，能在 node 和普通网页里测）；这里只管 Zotero 的事：
   标签页、读 PDF、请求、存盘、附件、导出、图库。
   数据：数据文件夹\reading-card\框架图\{文库}_{条目}.json。存进条目的 PNG 里也带着同一份数据，换台电脑能接着改。 */
var RCAtlas = {
  TYPE: "rcatlas",
  SCHEMA: "rc-atlas/1",
  TAG: "框架图",
  NAMES: { overview: "结果总览图", frame: "研究框架图" },
  PURE: ["atlas-core.js", "atlas-figure.js", "atlas-scenes.js", "atlas-path.js", "atlas-spec.js", "atlas-ask.js", "atlas-audit.js", "atlas-model.js"],
  MAX: 12000, // 一张图的数据约 4000–6000 token，先思考的模型还要多一些
  tasks: new Map(), // itemID → 这篇的图
  pages: new Map(), // 主窗口 → 大标签页
  root: "",
  seq: 0,
  files: null, // 图库的内存索引：文件名 → 存盘的那份

  register({ rootURI }) {
    this.root = rootURI + "content/";
    // 在设置里连好、换了模型或小球的颜色：开着的页面自己跟上
    let t = 0;
    const paint = () => {
      t = 0;
      for (const P of this.pages.values()) this.ping(P);
    };
    this._prefs = ["ai.", "orb.", "motion", "atlas.guide", "atlas.model", "atlas.artModel", "atlas.look"].map((k) => "extensions.zotero.readingcard." + k);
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
      // 两种图各有自己的任务对象。换页时进行中的请求、保存和撤销仍指向原来那张。
      const make = (kind) => ({ kind, id: item.id, lib: item.libraryID, key: item.key, fig: null, busy: null, err: "", note: "", undo: [], just: false, text: null, facts: {}, run: null, lessons: [] });
      T = make(ReadingCard.pref("atlas.kind", "overview") === "frame" ? "frame" : "overview");
      T.peer = make(T.kind === "frame" ? "overview" : "frame");
      T.peer.peer = T;
      this.tasks.set(item.id, T);
      T.peer.ready = T.ready = this.read(T, item).catch((e) => Zotero.logError(e));
    }
    return T;
  },
  async select(item, kind) {
    const T = this.task(item);
    if (T.readError) {
      T.readError = "";
      T.peer.ready = T.ready = this.read(T, item);
    }
    if (!T.loaded) await T.ready;
    if (!T.loaded) return T;
    const now = this.task(item);
    if (!kind && !now.chosen && !now.fig && !now.peer.fig) kind = ReadingCard.pref("atlas.kind", "overview");
    if (kind !== now.peer.kind) {
      if (kind === now.kind && !now.chosen) await this.store(now, item);
      return now;
    }
    const next = now.peer;
    this.tasks.set(item.id, next);
    next.src = now.src;
    this.emit(next);
    await this.store(next, item);
    this.pull(next, item).then(() => this.refreshChecks(next, item)).catch((e) => Zotero.logError(e));
    return next;
  },
  dir() {
    return PathUtils.join(ReadingCard.backupDir(), "框架图");
  },
  file(T) {
    return PathUtils.join(this.dir(), `${T.lib}_${T.key}.json`);
  },
  valid(o) {
    return !!(o && o.schema === this.SCHEMA && (o.data || o.raw) && typeof (o.data || o.raw) === "object");
  },
  record(o) {
    if (!o || (o.schema && o.schema !== this.SCHEMA)) return null;
    if (!o.data && o.raw) o.data = o.raw;
    if (!o.schema && o.raw) o.schema = this.SCHEMA;
    return this.valid(o) || o.frame?.data || o.lastKind ? o : null;
  },
  async read(T, item) {
    const path = this.file(T);
    let o = null;
    try {
      if (await IOUtils.exists(path)) {
        o = this.record(JSON.parse(await IOUtils.readUTF8(path)));
        if (!o) throw new Error("无法识别这份论文图记录");
      }
    } catch (e) {
      Zotero.logError(e);
      T.readError = "没能读出本机的论文图，原文件已保留。";
      this.emit(T);
      return;
    }
    let overview = o?.data && o, frame = o?.frame;
    const sync = await this.fromAttachment(item, !overview?.att?.key, !frame?.att?.key).catch(e => {
      Zotero.logError(e);
      return {};
    });
    if (overview && sync.overview) overview.att = { ...overview.att, ...sync.overview.att };
    if (frame && sync.frame) frame.att = { ...frame.att, ...sync.frame.att };
    overview ||= sync.overview;
    frame ||= sync.frame;
    const last = o?.lastKind || (overview ? "overview" : frame ? "frame" : T.kind);
    if (last === T.peer.kind) [T.kind, T.peer.kind] = [T.peer.kind, T.kind];
    for (const t of [T, T.peer]) {
      const f = t.kind === "frame" ? frame : overview;
      if (f?.data) {
        t.fig = this.figOf(f, f.att);
        if (f.previous?.data) t.undo.push({ redraw: f.previous });
        if (Array.isArray(f.lessons)) t.lessons = f.lessons;
      }
      t.chosen = !!(o?.lastKind || overview || frame);
      t.loaded = true;
    }
    this.facts(T, item);
    this.emit(T);
    if (sync.overview || sync.frame) await this.store(T, item);
    await this.pull(T, item);
  },
  figOf(o, att) {
    return { data: o.data, palette: o.palette, lang: o.lang || "zh", model: o.model || "", at: o.at || 0, ver: o.ver || 0, checks: o.checks || {}, audit: o.audit || null, src: o.src || "", att: att || null };
  },
  /* 另一台电脑改过、更新了附件，同步到这边：这边没有没存的改动，就换成附件里那一版（点“撤销”能退回来）。
     两边都改过，先留着这边的；存的时候附件和上次存的不一样，会另存一份，两版都在 */
  async pull(T, item) {
    const f = T.fig, a = this.attached(T);
    const same = () => T.fig === f && !T.busy && !T.saving && !this.stale(T);
    if (!a || !f.att.sum || !f.att.rev || !same()) return;
    try {
      const path = await a.getFilePathAsync();
      const bytes = path && (await IOUtils.read(path)), sum = bytes && this.sum(bytes);
      if (!bytes || sum === f.att.sum || !same()) return;
      const s = this.pngGet(bytes, "rc-atlas"), o = s && this.record(JSON.parse(s));
      if (!this.valid(o) || (o.kind || "overview") !== T.kind) return;
      const next = this.figOf(o, { ...f.att, sum, rev: this.revOf(o), src: o.src || "" });
      if (next.att.rev === f.att.rev && next.src === f.src) return; // 图的内容没变，只是有人用别的软件动过那张图片：存的时候会另存一份，不盖掉它
      this.remember(T);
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
    T.facts = T.peer.facts = f;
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
  rawModel(art = false) {
    if (!RCAI.ready()) return "";
    const mine = String(ReadingCard.pref(art ? "atlas.artModel" : "atlas.model", "") || "").trim();
    const sb = String(ReadingCard.pref(art ? "atlas.artModelBase" : "atlas.modelBase", "") || "").trim();
    if (!mine) return "";
    // 换了服务地址后旧选择作废
    return sb && sb !== RCAI.norm(RCAI.cfg().base) ? "" : mine;
  },
  model(art = false) {
    if (!RCAI.ready()) return "";
    this.need();
    const c = RCAI.cfg();
    return AtlasModel.resolve({
      ready: true,
      textModel: c.model,
      base: RCAI.norm(c.base),
      savedModel: ReadingCard.pref(art ? "atlas.artModel" : "atlas.model", ""),
      savedBase: ReadingCard.pref(art ? "atlas.artModelBase" : "atlas.modelBase", ""),
    });
  },
  modelCache() {
    this.need();
    return (this._modelCache ||= AtlasModel.createCache({
      fetch: async (base) => {
        const rev = RCAI.trev();
        const key = await RCAI.key(base).catch(() => "");
        if (!key) throw RCAI.err("nokey");
        const list = await RCAI.models({ base }, key);
        if (RCAI.trev() !== rev) throw Object.assign(new Error("连接设置刚换过，请再试一次。"), { rcKind: "conn" });
        return list;
      },
    }));
  },
  cachedModels(base = RCAI.ready() ? RCAI.norm(RCAI.cfg().base) : "") {
    return (base && this._modelCache?.peek(base, RCAI.trev())?.list) || null; // 没拉过就不为这一下去读那几个文件
  },
  seedModels(base, list) {
    const n = RCAI.norm(base);
    if (n && Array.isArray(list)) this.modelCache().seed(n, list, RCAI.trev());
  },
  async fetchModels(force = false) {
    if (!RCAI.ready()) return { ok: false, error: "还没连上模型，可以直接填模型名。", base: "" };
    const base = RCAI.norm(RCAI.cfg().base), rev = RCAI.trev();
    const r = await this.modelCache().get(base, { force, rev });
    if (r.ok && typeof RCPane !== "undefined") {
      const v = RCPane.live();
      if (v && typeof RCSet !== "undefined") RCSet.paintCard(v);
    }
    return { ...r, base };
  },
  look() {
    return ReadingCard.pref("atlas.look", "") === "art" ? "art" : "plain";
  },
  editable(item) {
    return !!item && item.isRegularItem() && Zotero.Libraries.get(item.libraryID)?.editable !== false;
  },

  emit(T) {
    for (const P of this.pages.values()) if (P.id === T.id) this.ping(P);
    for (const v of ReadingCard._views?.get(T.id) || []) if (!v.dead && v.atlasBtn) RCView.paintAtlas(v);
  },
  /* 提问卡上的入口要知道的：画过没有、什么时候画的、图在哪个附件里。第一次问时还在读，读完再叫一声 then */
  glance(itemID, then) {
    const item = Zotero.Items.get(itemID);
    if (!item) return null;
    const known = this.tasks.has(item.id), active = this.task(item), T = active.fig || !active.peer.fig ? active : active.peer, f = T.fig, a = this.attached(T);
    if (!known && then) T.ready?.then(then);
    const title = typeof f?.data?.title === "string" ? f.data.title.replace(/\*\*|__|[`{}]|\[\[|\]\]/g, "").trim() : "";
    return { kind: T.kind, has: !!f, busy: !!(T.busy || T.peer.busy), at: f?.at || 0, title, att: a, sig: [T.kind, !!f, f?.at, title, a?.key, f?.att?.rev].join("|") };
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
    for (const T of this.tasks.values()) if (T.busy || T.peer.busy) return T.busy ? T : T.peer;
    return null;
  },
  // 自动更新要不要等：正在画、或者标签页开着（换版本会关掉它）
  busyWhy() {
    if (this.running()) return "正在画论文图";
    return [...this.pages.values()].some((P) => !P.dead) ? "论文图页面开着" : "";
  },

  /* ---------- 画、改 ---------- */
  async draw(item, { lang = "zh", type = "", look = this.look() } = {}) {
    return this.go(item, { lang, type, look, fresh: true });
  },
  async revise(item, ask) {
    const T = this.task(item);
    if (T.fig && String(ask || "").trim()) return this.go(item, { ask: String(ask).trim(), lang: T.fig.lang });
  },
  async go(item, o) {
    const T = this.task(item);
    await T.ready;
    if (!T.loaded || T.busy || (!o.fresh && !T.fig)) return;
    const frame = T.kind === "frame", again = !!o.audit;
    const art = frame && (o.fresh ? o.look : T.fig.data.look) === "art";
    const other = this.running();
    const refuse = (s) => {
      if (T.fig) T.note = s;
      else T.err = s;
      this.emit(T);
    };
    if (other) return refuse(other === T.peer ? this.NAMES[other.kind] + "正在画，可以切过去停下。" : "另一篇正在画。等它画完，或者先停下它。");
    if (!RCAI.ready()) return refuse("还没连上模型。先在设置里测试并保存一个。");
    if (again && this.orphan(T)) return refuse("这张图读的那份 PDF 已经删掉了，没法再查。");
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
    const c = RCAI.cfg(), guard = RCAI.textGuard(c.base, "文字模型的连接已更换。请再画一次。"), model = this.model(art);
    T.err = T.note = "";
    T.just = false;
    step({ s: "read", at: !frame && again ? 1 : 0, audit: again, text: "读全文…", fresh: !!o.fresh, raw: o.fresh ? null : T.fig.data });
    let raw = null, lang = o.lang;
    try {
      // 读全文要几秒，这中间换了服务就停下，哪边都不发
      const paper = await this.paper(item, T, () => stopped() || !!guard(), step, o.fresh, art, RCAI.sees()).catch((e) => {
        if (stopped() || !guard()) throw e;
      });
      const source = T.text, opts = { model, run, guard, cap: c.max };
      const checkStop = () => {
        if (stopped()) throw RCAI.err("stop");
        const moved = guard();
        if (moved) throw Object.assign(new Error(moved), { rcKind: "text-conn" });
      };
      checkStop();
      let cut = "", input, audit;
      if (!again) {
        step({ s: "think", at: frame ? 1 : 0, text: o.ask ? `照“${o.ask.length > 24 ? o.ask.slice(0, 24) + "…" : o.ask}”改…` : frame ? "起稿…" : "想清楚哪一句最重要…" });
        const card = o.ask ? "" : this.cardText((await ReadingCard.load(item)).data);
        const guide = o.ask || typeof RCGuide === "undefined" ? null : await RCGuide.read();
        checkStop();
        if (guide && !guide.ok) throw Object.assign(new Error(guide.thin ? "本机技能里没有可用的构图说明，请换一份画法。" : "读不到本机技能，请重新选择文件夹或改用插件自带。"), { rcKind: "guide" });
        input = { guide: guide ? RCGuide.prompt(guide) : "", paper, cite: ReadingCard.citeLine(item), lang, kinds: AtlasScenes.kinds, topic: ReadingCard.topic().trim(), card, ask: o.ask, now: o.ask ? { ...T.fig.data, pics: undefined } : null };
      }
      if (art) {
        const now = o.fresh ? null : JSON.parse(JSON.stringify(T.fig.data));
        ({ raw, audit } = await AtlasDraw.run({ ...input, paper, lang, now, type: o.type, again: again && (T.fig.audit || {}),
          request: (messages, { max, on } = {}) => this.request(messages, { ...opts, art, max, on }),
          inspect: (svg, png) => this.inspect(svg, paper, png), logError: e => Zotero.logError(e), step, checkStop }));
        if (o.ask) lang = raw.lang || lang;
      } else if (again) raw = JSON.parse(JSON.stringify(T.fig.data));
      else {
        const messages = frame ? AtlasFrameFlow.build({ ...input, type: o.type }) : AtlasAsk.build(input);
        const r = await this.request(messages, { ...opts, on: (text) => {
          if (!o.fresh) return;
          const half = AtlasAsk.partial(text);
          if (!half?.title || (frame && !half.nodes?.length)) return;
          if (frame) half.look = "plain";
          step({ s: "write", text: frame ? "画变量和箭头…" : this.where(half), raw: half });
        } });
        checkStop();
        raw = AtlasAsk.parse(r.text) || (!frame && AtlasAsk.partial(r.text));
        if (raw) {
          delete raw.pics;
          if (frame) raw.look = "plain";
          if (!frame && T.fig?.data.pics) raw.pics = T.fig.data.pics.map((p) => (p.att ? p : { ...p, att: T.fig.src }));
        }
        if (raw && !frame) {
          AtlasAudit.turn(raw);
          AtlasAudit.loose(raw, source.pages);
        }
        const out = raw && this.render(T, raw, lang);
        if (!out || (frame ? !raw.title || !out.nodes.length || !Array.isArray(raw.edges) || raw.edges.some(e => !e) || out.lessons.length < 3 || !AtlasFrameFlow.types.includes(raw.type) : out.warn.length))
          throw new Error(r.finish === "length" ? "模型写到一半就到上限了。在设置里把“最长回复”调大，再画一次。" : "模型没有按要求的格式回答。再画一次通常就好，或者换一个模型。");
        if (frame && o.type && o.type !== raw.type) throw new Error("模型没有按所选的“" + o.type + "”画，请重试。");
        if (r.finish === "length") cut = "模型写到上限停了，图可能少了一截。在设置里把“最长回复”调大，再画一次。";
        if (o.ask) lang = (frame ? raw.lang : AtlasSpec.langOf(raw)) || lang;
      }
      const fresh = frame || again || o.fresh || this.moved(T.fig.data, raw);
      const progress = (at, text) => step({ s: "think", at: frame ? Math.min(3, at + 1) : at, text, raw: again ? T.fig.data : raw });
      if (!art) audit = !fresh ? T.fig.audit : await this.second(raw, { ...opts, paper, lang, frame, again: again && (T.fig.audit || {}), checkStop, step: progress });
      checkStop();
      if (again && audit.fail) throw new Error(audit.fail);
      if (fresh && !audit.fail) {
        progress(3, "正在核对数字和引文…");
        await this.pause(o.fresh ? 380 : 0);
        checkStop();
      }
      // 复查的修改仅供参考，连页码和摘句也只在副本里核对。
      if (again) raw = JSON.parse(JSON.stringify(T.fig.data));
      const items = this.render(T, raw, lang).items, checks = this.check(raw, items, source, lang);
      this.doubt(checks, audit);
      if (again || o.ask) this.keepOwn(T, items, checks);
      if (again) Object.assign(T.fig, { checks, audit, ver: AtlasAsk.VER });
      else {
        if (T.fig) this.remember(T, o.fresh || art && AtlasDraw.count(o.ask) === 3);
        T.fig = { data: raw, lang, model, at: Date.now(), ver: AtlasAsk.VER, checks, audit, src: Zotero.Items.get(source.att)?.key || "", att: T.fig?.att || null };
      }
      this.catchUp(T);
      T.note = cut;
      T.busy = null;
      T.run = null;
      T.just = true;
      this.emit(T);
      if (!again) ReadingCard.setPref("atlas.lang", lang);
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
        let say = (e && e.message) || String(e);
        if (art || !e?.rcKind) Zotero.logError(e);
        if (art && !/[\u4e00-\u9fff]/.test(say)) say = "插图没画成，请再试一次。";
        if (art && again) T.note = AtlasDraw.reviewFailed;
        else if (T.fig) T.note = (again ? "这次没查成：" : "这次没改成：") + say;
        else T.err = say;
      }
      this.emit(T);
      return false;
    }
  },
  // 这次改图有没有动到表里的数、或者动到哪一列是谁
  moved(a, b) {
    const mark = (d) => JSON.stringify([(d.groups || []).map((g) => g && g.id), (d.tables || []).map((t) => [t && t.cols, ((t && t.rows) || []).map((r) => r && r.k !== "scene" && r.k !== "text" && r.k !== "check" && r.v)])]);
    return mark(a) !== mark(b);
  },
  /* 初画可改图，复查只在副本里提出建议。没有可比数列时也查文字中的数及结论。 */
  async second(raw, { paper, lang, frame, again, checkStop, step, ...opts }) {
    const head = `【论文全文】\n${paper}\n\n【全文结束】\n\n`, out = { at: Date.now(), fixes: [], doubts: [], who: {} };
    const ask = async (content) => {
      checkStop();
      const r = await this.request([{ role: "system", content: AtlasAsk.SYS }, { role: "user", content }], { ...opts, on: () => {} });
      checkStop();
      const a = AtlasAsk.parse(r.text);
      if (!a) throw new Error("核对的回答读不出来");
      return a;
    };
    try {
      if (frame) return { ...out, ...await AtlasFrameFlow.check(raw, { paper, lang, ask, step, again }) };
      step(1, "查每个数是谁的…");
      const draft = () => JSON.stringify({ ...raw, pics: undefined });
      const q = AtlasAudit.askWho(raw, head);
      const who = await ask(q || head + "【要认的数】\n" + draft() + '\n核对图中文字中的数及其对象。只交 {"who":[],"rows":[],"warn":["有疑问的数、对象和原因"]}。没有疑问给空数组。');
      if (!Array.isArray(who.rows) || !Array.isArray(who.who)) throw new Error("没有读到数字归属的核对结果");
      const a = AtlasAudit.place(raw, who);
      Object.assign(out, a);
      for (const g of raw.groups || []) if (g && a.who[g.id]) g.paper = a.who[g.id].paper;
      step(2, "查话有没有说反…");
      const said = await ask(AtlasAudit.askSay(raw, a.known) || head + "【话】\n" + draft() + '\n结合原文核对结论方向，指出有据的矛盾。只交 {"check":[{"path":"title","ok":false}],"text":[{"path":"title","to":"改好的整句"}],"warn":["不能确定的地方"]}。没有问题给空数组。');
      if (!Array.isArray(said.check) || !Array.isArray(said.text)) throw new Error("没有读到表述的核对结果");
      const fixes = [...a.fixes, ...AtlasAudit.say(raw, said).fixes];
      out.warn = [who.warn, said.warn].flatMap(w => Array.isArray(w) ? w.filter(v => typeof v === "string") : []);
      out.noRows = !q;
      out.fixes = again ? again.fixes || [] : fixes;
      if (again) out.suggestions = fixes;
      return out;
    } catch (e) {
      if (opts.run.ac.signal.aborted || e?.rcKind === "stop" || e?.rcKind === "text-conn") throw e;
      Zotero.logError(e);
      return { ...out, fail: String(e?.message || e).slice(0, 120) };
    }
  },
  // 核对时说法对不上、又没法自动换的，请你看一眼
  doubt(checks, audit) {
    for (const d of (audit && audit.doubts) || []) {
      const c = checks[d.path];
      if (c && !c.own) checks[d.path] = { ...c, s: "look", doubt: 1, why: [c.s === "look" && c.why, "论文里是 " + d.said.join("；")].filter(Boolean).join("；") };
    }
  },
  // 已经画好的图，单独再查一遍
  async audit(item) {
    const T = this.task(item);
    if (T.fig) return this.go(item, { audit: true, lang: T.fig.lang });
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
  async paper(item, T, stopped, step, fresh, art = T.kind === "frame" && T.fig?.data.look === "art", see = false) {
    const src = this.src(T, fresh), read = T.latestRead = ++this.seq;
    if (!T.text?.full || (see && T.text.unreadImages) || (art && T.text.cut) || (src && src.rcItem.id !== T.text.att)) {
      let said = 0;
      // 插图要看全文，不能复用截短过的旧稿。其余任务仍按原来的上限读取。
      const reader = art ? Object.assign(Object.create(RCAI), { MAX_PAPER: Infinity }) : RCAI;
      const p = await reader.paper(item, src, stopped, (i, n) => {
        if (Date.now() - said < 200 && i < n) return;
        said = Date.now();
        step({ text: `读全文，${i} / ${n} 页…` });
      }, see);
      if (p.err) throw Object.assign(new Error(p.err), { rcKind: "paper" });
      const pages = [];
      const source = p.source ?? p.text;
      const re = /【PDF 第 (\d+) 页｜页码 ([^】]*)】\n/g;
      let m, last = null;
      while ((m = re.exec(source))) {
        if (last) last.text = source.slice(last.from, m.index);
        last = { i: +m[1] - 1, label: m[2], from: re.lastIndex, text: "" };
        pages.push(last);
      }
      if (last) last.text = source.slice(last.from);
      if (stopped()) throw RCAI.err("stop");
      // 读旧图的后台任务可能晚于重画完成，不能把新 PDF 的缓存换回去。
      if (read !== T.latestRead) return p.text;
      T.text = { full: p.text, pages, att: p.att.id, n: p.n, cut: p.cut, unreadImages: !see && !!p.images };
      T.facts.pages = p.n;
      const old = [...this.tasks.values()].flatMap(t => [t, t.peer]).filter((x) => x !== T && x.text && !x.busy);
      for (const x of old.slice(0, Math.max(0, old.length - 2))) x.text = null;
    }
    T.noText = false;
    step({ text: `读全文，${T.text.pages.length} 页…` });
    return T.text.full;
  },
  /* 问一次。边收边画：最多 0.35 秒画一回。有的服务不认这么长的上限，退回设置里那个数再问（没算过钱的那种错） */
  async request(messages, { model, run, guard, cap, on, art, max: limit }) {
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
    // 只在这次插图请求里留住服务报的上限。共用的错误提示会省掉这个数。
    const ai = art ? Object.create(RCAI) : RCAI;
    if (art) ai.err = (kind, status, detail, n) => Object.assign(RCAI.err(kind, status, detail, n), { detail });
    const ask = (max) => ai.chat(messages, {
      model, modelField: "model", signal: run.ac.signal, guard, guardKind: "text-conn", max, first: 240000, idle: 180000,
      extra: art ? { max_tokens: max } : undefined,
      on: (e) => {
        if (!on || e.type !== "text") return;
        buf += e.text;
        if (!timer) timer = RC_TIMER.setTimeout(show, Math.max(0, (art ? 190 : 350) - (Date.now() - last)));
      },
    });
    try {
      if (art) {
        if (limit) run.artCap = Math.min(cap, limit);
        return await ask(limit || run.artCap || cap);
      }
      const max = run.short ? cap : Math.max(cap, this.MAX);
      try {
        return await ask(max);
      } catch (e) {
        if (max > cap && e && e.status === 400 && !buf) {
          run.short = true; // 这个服务不认这么长的上限：同一张图后面几问直接用设置里那个数，不再各撞一次
          return await ask(cap);
        }
        throw e;
      }
    } finally {
      if (timer) RC_TIMER.clearTimeout(timer);
    }
  },
  // 即使读者关掉了图页，也能在主窗口里按原尺寸量字。只挂载洗过的副本。
  async inspect(source, paper, png) {
    const win = Zotero.getMainWindow(), doc = win.document, svg = AtlasDrawSVG.sanitize(source);
    if (!svg) throw new Error("插图不完整，没法检查。");
    const d = new win.DOMParser().parseFromString(svg, "image/svg+xml");
    const node = doc.importNode(d.documentElement, true);
    const box = node.viewBox.baseVal, height = Math.round(1600 * box.height / box.width);
    node.style.cssText = `position:fixed;left:-20000px;top:0;width:${box.width}px;height:${box.height}px;visibility:hidden;pointer-events:none`;
    doc.documentElement.append(node);
    let issues;
    try {
      issues = AtlasDrawSVG.measure(node, paper);
    } finally {
      node.remove();
    }
    if (!png || height < 1 || height > 6400) return { issues };
    try {
      const image = new win.Image();
      image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
      await image.decode();
      const canvas = doc.createElementNS(RC_HTML_NS, "canvas");
      canvas.width = 1600;
      canvas.height = height;
      const g = canvas.getContext("2d");
      g.fillStyle = "#fff";
      g.fillRect(0, 0, 1600, height);
      g.drawImage(image, 0, 0, 1600, height);
      return { issues, png: canvas.toDataURL("image/png") };
    } catch (e) {
      Zotero.logError(e);
      return { issues }; // 图像解码失败也能按清单改
    }
  },
  // 画到哪了：照已经收到的内容说，不编进度
  STEPS: { overview: ["画图", "查每个数是谁的", "查话有没有说反"], frame: ["读全文", "起稿", "自己看一眼再改", "核对"] },
  where(d) {
    if (d.use || d.care || d.ask) return "写怎么用、要留意什么…";
    const t = Array.isArray(d.tables) ? d.tables.length : 0;
    if (t) {
      const n = (d.tables[t - 1].rows || []).length;
      return `画对照表${t > 1 ? `（第 ${t} 张）` : ""}${n ? `，第 ${n} 行` : ""}…`;
    }
    if (Array.isArray(d.how) && d.how.length) return "画怎么做的…";
    return "写下一句话的结论…";
  },
  // 找到的页不一样、引文里的“5”其实是“=”：图上存的跟着改
  fit(raw, path, c) {
    if (c?.moved && c.page) AtlasSpec.set(raw, path + ".page", c.page);
    if (c?.quote) AtlasSpec.set(raw, path + ".quote", c.quote);
  },
  /* 和原文对。页码差一两页的，以找到的那页为准，图上的页码一起改 */
  check(raw, items, text, lang) {
    const got = AtlasAsk.check(items, text?.pages || []);
    if (text?.cut || text?.pages?.length < text?.n) for (const c of Object.values(got)) c.partial = 1;
    for (const [p, c] of Object.entries(got)) this.fit(raw, p, c);
    return got;
  },

  // 旧图只存了结论，打开大窗口时再从原 PDF 找一次出处。
  async refreshChecks(T, item) {
    await T.ready;
    const f = T.fig;
    if (!f?.src || T.busy || T.reading || this.orphan(T)) return;
    this.need();
    const old = f.ver < AtlasAsk.VER;
    if (!old && !Object.values(f.checks).some((c) => c.wait || c.noText)) return;
    try {
      T.reading = this.paper(item, T, () => false, () => {});
      this.emit(T);
      await T.reading;
    } catch (e) {
      T.noText = true;
      return;
    } finally {
      T.reading = null;
      this.emit(T);
    }
    if (T.fig !== f || T.busy || !this.atHand(T)) return;
    for (const i of this.render(T, JSON.parse(JSON.stringify(f.data))).items) {
      const c = f.checks[i.path];
      if (!c?.wait && !c?.noText && (c?.own || !old)) continue;
      f.checks[i.path] = this.grade(T, i, c?.mine || [], c?.seen);
    }
    f.ver = AtlasAsk.VER;
    this.emit(T);
    await this.store(T, item);
  },

  // 让 AI 改了一版：你看过说没错的、你自己写上去的，那一行的数、引文、页码没变就还算数，不再提醒一遍。几行的数一样，先认名字；名字分不清的，又不是每行都看过，或者多出来一行，就重新请你看
  keepOwn(T, items, checks) {
    const mark = (i) => JSON.stringify([i.page, i.quote, i.nums, i.soft, /\./.test(i.path) ? "" : i.path]), group = (list) => list.reduce((m, i) => m.set(mark(i), [...(m.get(mark(i)) || []), i]), new Map());
    const now = group(items);
    for (const [k, old] of group(this.render(T, JSON.parse(JSON.stringify(T.fig.data))).items)) {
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
    const { att, ...f } = T.fig;
    // 只复制会被改写的数组和对象，截图这样的长字符串各版共用。
    const copy = v => Array.isArray(v) ? v.map(copy) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, copy(x)])) : v;
    return copy(f);
  },
  // 上一版复用撤销记录。普通改字超过上限时，仍留着最近一次重画前的稿子。
  remember(T, redraw) {
    const old = this.snap(T);
    T.undo.push(redraw ? { redraw: old } : old);
    if (T.undo.length > 20) T.undo.splice(T.undo.findLastIndex(x => x.redraw) === 0 ? 1 : 0, 1);
  },
  previous(T) {
    return T.undo.findLast((x) => x.redraw)?.redraw;
  },
  render(T, data, lang = T.fig.lang) {
    return T.kind === "frame" ? AtlasFrameFlow.render(data, { lang }) : AtlasSpec.from(data, { lang });
  },
  // 旧图已经有节点和关系，换画法不用再读论文。
  async plain(item) {
    const T = this.task(item);
    if (T.kind !== "frame" || !T.fig || T.busy || T.fig.data.look || !Array.isArray(T.fig.data.nodes)) return;
    this.remember(T, true);
    T.fig.data.look = "plain";
    delete T.fig.palette;
    T.fig.at = Date.now();
    ReadingCard.setPref("atlas.look", "plain");
    this.emit(T);
    await this.store(T, item);
  },
  async set(item, path, value) {
    const T = this.task(item);
    if (!T.fig || T.busy) return;
    this.need();
    this.remember(T);
    const all = (data) => this.render(T, data).items;
    const fields = T.kind === "frame" && T.fig.data.look === "art" ? AtlasDraw : AtlasSpec;
    const had = all(JSON.parse(JSON.stringify(T.fig.data))), was = fields.get(T.fig.data, AtlasSpec.json(path));
    fields.set(T.fig.data, path, value);
    if (fields !== AtlasSpec && path.includes("words.") && T.fig.audit) T.fig.audit.none = true;
    T.fig.at = Date.now();
    const items = all(T.fig.data), own = AtlasSpec.owner(path, items), one = (list) => list.find((i) => i.path === own);
    if (own) this.put(T, own, this.rejudge(T, one(items), one(had), T.fig.checks[own], path.endsWith(".quote") ? "" : value, was));
    this.catchUp(T);
    T.note = "";
    this.emit(T);
    await this.store(T, item);
    // 重开以后全文不在手边：后台读一遍，补着对。这会儿你又改了、撤销了也没关系，对的是眼前这张图
    if (!own || !T.fig?.checks[own]?.wait || this.orphan(T)) return;
    try {
      await (T.reading ||= this.paper(item, T, () => false, () => {}).finally(() => (T.reading = null)));
    } catch (e) {
      T.noText = true;
      this.emit(T);
      return;
    }
    if (T.busy || !this.catchUp(T)) return;
    this.emit(T);
    await this.store(T, item);
  },
  /* ---------- 放一张原文里的图：你在 PDF 里用“选择区域”框过的，Zotero 已经存成了图片 ---------- */
  boxes(T) {
    try {
      const att = Zotero.Items.getByLibraryAndKey(T.lib, T.fig.src) || (T.text && Zotero.Items.get(T.text.att));
      const list = att && !att.deleted ? att.getAnnotations().filter((a) => a.annotationType === "image" && !a.deleted) : [];
      return list.sort((a, b) => (a.annotationSortIndex < b.annotationSortIndex ? -1 : 1)).map((ann) => ({ ann, key: ann.key, page: String(ann.annotationPageLabel || ""), label: this.boxName(ann) }));
    } catch (e) {
      Zotero.logError(e);
      return [];
    }
  },
  // “图 6”：先看标注上写的，再看读图时认出来的图题，都没有就只写第几页
  boxName(ann) {
    const get = (s) => /(?:fig(?:ure)?s?\.?|图)\s*(\d+[a-z]?)/i.exec(String(s || "")), tab = (s) => /(?:table|tab\.|表)\s*(\d+[a-z]?)/i.exec(String(s || ""));
    const F = typeof RCChat !== "undefined" ? RCChat.thread(ann.parentItem?.parentItemID)?.fig : null;
    for (const s of [ann.annotationComment, F && F.src?.ann?.key === ann.key && F.res?.caption?.text]) {
      const f = get(s), t = !f && tab(s);
      if (f || t) return (f ? "图 " : "表 ") + (f || t)[1];
    }
    return "";
  },
  async boxThumb(ann) {
    const { data, w, h } = await RCFig.capture({ ann });
    return Math.max(w, h) > 420 ? RCFig.shrink(data, ...(await this.sizeOf(data)), 420) : data;
  },
  sizeOf(data) {
    return new Promise((ok, no) => {
      const im = new (RCAI.win().Image)();
      im.onload = () => ok([im.naturalWidth, im.naturalHeight]);
      im.onerror = () => no(new Error("图片读不出来。"));
      im.src = data;
    });
  },
  PIC: 1200, // 图上只有三百多宽，1200 够印刷
  async addPic(item, key, at = -1) {
    const T = this.task(item), box = T.kind === "overview" && T.fig && !T.busy && this.boxes(T).find((b) => b.key === key);
    if (!box) return;
    try {
      let { data } = await RCFig.capture({ ann: box.ann }), [w, h] = await this.sizeOf(data);
      if (Math.max(w, h) > this.PIC) {
        data = await RCFig.shrink(data, w, h, this.PIC);
        [w, h] = await this.sizeOf(data);
      }
      // 裁图的这一两秒里，图可能被别的窗口存过一次、换成了新的一份：照样放进现在这一份，不悄悄丢掉
      if (!T.fig || T.busy) throw new Error("正在改这张图，等它画完再放一次。");
      const pics = (T.fig.data.pics || []).slice(), pic = { key, att: box.ann.parentItem?.key || T.fig.src, page: box.page, label: box.label ? "原文 " + box.label : "", src: data, w, h };
      if (at >= 0 && at < pics.length) pics[at] = pic;
      else pics.push(pic);
      return this.setPics(T, item, pics.slice(-2));
    } catch (e) {
      Zotero.logError(e);
      T.note = "这张图没放进来：" + ((e && e.message) || e);
      this.emit(T);
    }
  },
  dropPic(item, at) {
    const T = this.task(item);
    if (T.fig && !T.busy && (T.fig.data.pics || [])[at]) return this.setPics(T, item, T.fig.data.pics.filter((_, i) => i !== at));
  },
  async setPics(T, item, pics) {
    this.remember(T);
    T.fig.data = { ...T.fig.data, pics: pics.length ? pics : undefined };
    T.fig.at = Date.now();
    T.note = "";
    this.emit(T);
    await this.store(T, item);
  },
  // 读不到全文时改过的那几条（wait），全文一到手边就补着对
  catchUp(T) {
    const wait = T.fig && this.atHand(T) ? Object.entries(T.fig.checks).filter(([, c]) => c.wait) : [];
    if (!wait.length) return false;
    const items = this.render(T, JSON.parse(JSON.stringify(T.fig.data))).items;
    for (const [path, c] of wait) {
      const now = items.find((i) => i.path === path);
      if (now) this.put(T, path, this.grade(T, now, c.mine || [], c.seen));
    }
    return true;
  },
  // 记下这一条对得怎么样。找到的是别的一页，图上的页码也跟着换，笔记里的链接才指得对
  put(T, path, c) {
    T.fig.checks[path] = c;
    this.fit(T.fig.data, path, c);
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
    const c = all.s !== "look" ? all : this.verdict(all, AtlasAsk.check([now], T.text.pages, this.passed(mine, seen))[now.path], mine, seen, "没和原文对上");
    if (T.text.cut || T.text.pages.length < T.text.n) c.partial = 1;
    return c;
  },
  // all：全部算；left：只算剩下没人认过的
  verdict(all, left, mine, seen, how) {
    const bare = (n) => n.replace(/^−/, ""), off = [...(all.miss || []), ...(all.odd || [])];
    const own = mine.filter((n) => off.includes(bare(n))), yours = own.length ? own.slice(0, 4).join("、") + " 是你自己写的" : "";
    const c = { ...left, n: all.n, miss: all.miss || [], ...(all.odd?.length ? { odd: all.odd } : {}), mine, ...(seen ? { seen } : {}) }; // 右栏“几个数对上了”按全部的算
    if (left.s === "look") return { ...c, why: [left.why, yours].filter(Boolean).join("；") };
    return { ...c, s: "ok", own: 1, say: [yours && yours + "，" + how, seen && (seen.nums.length || seen.quote) && seen.say].filter(Boolean).join("；") };
  },
  async undo(item, previous = false) {
    const T = this.task(item);
    if (T.busy || !T.fig) return;
    const i = previous ? T.undo.findLastIndex((x) => x.redraw) : T.undo.length - 1;
    if (i < 0) return;
    const s = T.undo.splice(i)[0];
    T.fig = { ...(s.redraw || s), att: T.fig.att };
    T.note = "";
    this.catchUp(T);
    this.emit(T);
    await this.store(T, item);
  },
  async lesson(item, text) {
    const T = this.task(item);
    if (T.kind !== "frame" || !T.fig || T.busy || !this.render(T, T.fig.data).lessons.includes(text)) return;
    T.lessons = T.lessons.includes(text) ? T.lessons.filter((t) => t !== text) : [...T.lessons, text];
    this.emit(T);
    await this.store(T, item);
  },
  async accept(item, path) {
    const T = this.task(item);
    if (!T.fig || T.busy) return;
    this.need();
    const c = T.fig.checks[path] || {};
    this.remember(T); // 点错了能撤销
    const item0 = this.render(T, JSON.parse(JSON.stringify(T.fig.data))).items.find((i) => i.path === path), say = (c.why || "没和原文对上") + "；你看过，算对";
    const nums = [...(item0?.nums || []), ...(item0?.soft || [])].flatMap((s) => AtlasAsk.nums(s)).filter((q) => (c.miss || []).includes(q.s) || (c.odd || []).includes(q.s)).map(AtlasAsk.id);
    T.fig.checks[path] = { ...c, s: "ok", own: 1, say, seen: { nums: [...new Set(nums)], quote: !!c.noq, say } };
    this.emit(T);
    await this.store(T, item);
  },
  async store(T, item) {
    // 1.8 仍按顶层 data 读结果总览图；仅画了研究框架图时旧版会忽略这条记录。
    const overview = T.kind === "overview" ? T : T.peer, frame = overview.peer;
    T.chosen = T.peer.chosen = true;
    const pack = (t) => {
      if (!t.fig) return undefined;
      return { ...t.fig, previous: this.previous(t), lessons: t.lessons.length ? t.lessons : undefined };
    };
    const o = { schema: this.SCHEMA, lib: T.lib, key: T.key, who: this.who(item), title: item.getField("title"),
      ...pack(overview), frame: pack(frame), lastKind: this.tasks.get(T.id)?.kind || T.kind };
    const json = JSON.stringify(o);
    const go = async () => {
      try {
        await IOUtils.makeDirectory(this.dir(), { createAncestors: true, ignoreExisting: true });
        await IOUtils.writeUTF8(this.file(T), json, { tmpPath: this.file(T) + ".tmp" });
        if (this.files) this.files.set(`${T.lib}_${T.key}.json`, JSON.parse(json));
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
  stale(T) {
    const { att, src } = T.fig;
    return att.rev !== this.rev(T) || (att.src != null && att.src !== (src || ""));
  },
  revOf(f) {
    const mine = Object.entries(f.checks || {}).filter(([, c]) => c.own || c.mine?.length).map(([p, c]) => [p, c.say || c.why]); // 你看过说没错的、你自己写的：存进条目的那份里也写着，变了就要更新
    return RCAir.hash(JSON.stringify([f.data, f.lang, ...(f.palette ? [f.palette] : []), ...(mine.length ? [mine] : [])]));
  },
  // 附件还在不在：你在 Zotero 里删了它，这里就当没存过
  attached(T) {
    const a = T.fig && T.fig.att;
    if (!a) return null;
    try {
      const it = Zotero.Items.getByLibraryAndKey(T.lib, a.key);
      return it && !it.deleted && it.parentItemID === T.id ? it : null; // 你把它挪到别的论文下面了：那边的不再动，这边另存一份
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
      const f = this.snap(T), rev = this.rev(T);
      const name = this.NAMES[T.kind], line = AtlasCore.plain(T.kind === "frame" ? f.data.title : AtlasSpec.from(JSON.parse(JSON.stringify(f.data)), { lang: f.lang }).spec.title); // from 会整理传进去的数据，给它另一份
      const meta = { schema: this.SCHEMA, kind: T.kind, ...f };
      const png = await P.view.png({ scale: 3 });
      const bytes = this.pngPut(png, "rc-atlas", JSON.stringify(meta));
      const sum = this.sum(bytes), title = name + "｜" + line;
      let att = this.attached(T);
      const path = att && (await att.getFilePathAsync());
      const same = path && T.fig.att.sum === this.sum(await IOUtils.read(path)); // 你用别的软件改过那张图，就不盖掉它，另存一份
      if (att && path && same) {
        await IOUtils.write(path, bytes, { tmpPath: path + ".tmp" });
        att.setField("title", title);
        if (!att.hasTag(name)) att.addTag(name);
        att.attachmentSyncState = "to_upload";
        await att.saveTx({ skipSelect: true });
      } else {
        const dir = PathUtils.join(PathUtils.tempDir, `rc-atlas-${Date.now()}-${++this.seq}`);
        await IOUtils.makeDirectory(dir, { ignoreExisting: false });
        try {
          const tmp = PathUtils.join(dir, Zotero.File.getValidFileName(`${this.who(item)} ${name}.png`));
          await IOUtils.write(tmp, bytes);
          att = await Zotero.Attachments.importFromFile({ file: tmp, parentItemID: item.id, title, contentType: "image/png", saveOptions: { skipSelect: true } });
        } finally {
          await IOUtils.remove(dir, { recursive: true, ignoreAbsent: true }).catch(e => Zotero.logError(e));
        }
        att.addTag(name);
        await att.saveTx({ skipSelect: true });
      }
      T.fig.att = { ...T.fig.att, key: att.key, sum, rev, src: f.src || "" }; // 留着 note：那条子笔记下次还写进同一条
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
  async fromAttachment(item, overview, frame) {
    const found = {};
    if ((!overview && !frame) || !item.isRegularItem()) return found;
    for (const id of await ReadingCard.children(item, "attachments")) {
      try {
        const a = Zotero.Items.get(id);
        if (!a || a.deleted || a.attachmentContentType !== "image/png") continue;
        const kind = a.hasTag(this.NAMES.frame) ? "frame" : "overview";
        if (found[kind] || (kind === "frame" ? !frame : !overview || !(a.hasTag(this.TAG) || a.hasTag(this.NAMES.overview)))) continue;
        const path = await a.getFilePathAsync();
        if (!path) continue;
        const bytes = await IOUtils.read(path), s = this.pngGet(bytes, "rc-atlas"), o = s && this.record(JSON.parse(s));
        if (!this.valid(o) || (o.kind || "overview") !== kind) continue;
        o.att = { key: a.key, sum: this.sum(bytes), rev: this.revOf(o), src: o.src || "" };
        found[kind] = o;
      } catch (e) {
        Zotero.logError(e);
      }
    }
    return found;
  },

  /* ================= 导出 ================= */
  async exportAs(P, kind, caption = false) {
    const item = Zotero.Items.get(P.id), T = this.task(item);
    if (!T.fig) return;
    try {
      if (kind === "copy") {
        await this.copyImage(await P.view.png({ scale: 2, clean: true, caption }));
        T.note = "图片复制好了，到 PPT 或 Word 里粘贴。";
      } else if (kind === "note") {
        if (!this.editable(item)) return;
        const kept = await this.saveNote(item, T);
        T.note = kept ? "上次那条笔记你改过，留着没动，另存了一条新的。" : T.kind === "frame" ? "画法和出处已存成笔记。" : "存成这篇的笔记了：导师会问的、能拿来用的、每个数字在哪一页。";
      } else {
        const svg = kind === "svg", clean = kind === "clean";
        const path = await this.pick(P.win, Zotero.File.getValidFileName(`${this.who(item)} ${this.NAMES[T.kind]}${clean ? "_干净版" : ""}.${svg ? "svg" : "png"}`), svg ? ["SVG 矢量图", "*.svg"] : ["PNG 图片", "*.png"]);
        if (!path) return;
        if (svg) await IOUtils.writeUTF8(path, P.view.svg({ caption }));
        else await IOUtils.write(path, await P.view.png({ scale: 3, clean, caption }));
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
    fp.init(win, "把论文图存到", fp.modeSave);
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
    const data = JSON.parse(JSON.stringify(T.fig.data)), r = this.render(T, data), header = r.spec || data, esc = (s) => ReadingCard.esc(s), att = read && Zotero.Items.get(read.att), pages = (read && read.pages) || [];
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
    const H = [`<h1>${this.NAMES[T.kind]}｜${esc(AtlasCore.plain(header.title))}</h1>`, `<p>${esc(AtlasCore.plain(header.sub))}</p>`];
    if (T.kind === "frame" && data.look === "art") H.push(`<p>${esc(r.why)}</p><p>${esc(AtlasDraw.note)}</p>`);
    if (r.details?.length) H.push("<h2>图上没写全的内容</h2>", ...r.details.map(t => `<p>${esc(t)}</p>`));
    if (r.lessons?.length) H.push("<h2>这张图教你什么</h2>", ...r.lessons.map((t) => `<p>${esc(t)}</p>`));
    if (r.ask?.length) H.push("<h2>导师会问</h2>", ...r.ask.map((q) => `<p><strong>${esc(q.q)}</strong><br>${esc(q.a)}${link(q.page)}</p>`));
    if (r.reuse?.length) H.push("<h2>可以拿来用</h2>", "<ul>" + r.reuse.map((q) => `<li>${esc(q.k)}：${esc(q.what)}。${esc(q.how)}${link(q.page)}</li>`).join("") + "</ul>");
    const ev = r.items.filter((i) => i.nums.length || i.quote || bad(i) || own(i));
    if (ev.length) H.push("<h2>每一处的出处</h2>", "<ul>" + ev.map((i) => `<li>${esc(i.text || "这一处")}${i.nums.length ? "：" + esc(i.nums.join("、")) : ""}${link(i.page || (T.fig.checks || {})[i.path]?.page)}${i.quote ? `<br>“${esc(i.quote)}”` : ""}${bad(i) ? `<br><em>没对上：${esc(bad(i))}</em>` : own(i) ? `<br><em>${esc(own(i))}</em>` : ""}</li>`).join("") + "</ul>");
    if (T.kind === "frame") H.push(`<p>摘句只能核对文字。箭头的方向和证据强弱请对照原文判断。</p>`);
    else {
      const { empty, checked, pending, partial, bad, good, kept } = AtlasAsk.review(r.items, T.fig.checks), no = bad.length, blank = !pages.length || T.noText || empty;
      let result = "图上的数字和原文对过";
      if (blank) result = "没有正文可核对";
      else if (!checked) result = pending ? "还没和原文核对" : "没有可核对的数字或引文";
      else {
        if (pending || partial) result = "只核对了一部分";
        if (no) result += `，有 ${no} 处没对上，用之前自己看一眼原文`;
        if (kept) result += `${no ? "；" : "，"}有 ${kept} 处是你自己定的`;
        if (!no && !pending && !partial && (!kept || good.length)) result += kept ? "，其余都对得上" : "，都对得上";
      }
      H.push(`<p>${T.fig.model ? "由 " + esc(T.fig.model) + " 读出，" : ""}${result}。${blank || !checked ? "" : "标题、说明里顺带写到的数，只查了论文里有没有；"}“导师会问”“可以拿来用”里的没有查。${orphan ? "读的那份 PDF 已经删掉了，所以页码没有做成链接。" : ""}</p>`);
    }
    let note = T.fig.att && T.fig.att.note && Zotero.Items.getByLibraryAndKey(T.lib, T.fig.att.note);
    // 你在那条笔记里添过、改过：留着，另存一条
    const kept = !!note && !note.deleted && !!T.fig.att.noteSum && this.noteSum(note.getNote()) !== T.fig.att.noteSum;
    if (!note || note.deleted || kept || note.parentItemID !== item.id) {
      note = new Zotero.Item("note");
      note.libraryID = item.libraryID;
      note.parentID = item.id;
      note.addTag(this.NAMES[T.kind]);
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
  async openPDF(P, page, quote, nums, from) {
    const item = Zotero.Items.get(P.id), T = this.task(item), other = from && from !== T.fig?.src && Zotero.Items.getByLibraryAndKey(T.lib, from);
    if (other ? other.deleted : this.orphan(T)) {
      T.note = "这张图读的那份 PDF 已经删掉了，翻不到原文那一页。";
      return this.emit(T);
    }
    try {
      const pdf = await ReadingCard.pdfFor(item, other ? { rcItem: other, rcOwn: true } : this.src(T));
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
              const o = this.record(JSON.parse(await IOUtils.readUTF8(p)));
              if (o) m.set(PathUtils.filename(p), o);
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
    const time = o => Math.max(o.at || 0, o.frame?.at || 0);
    return [...this.files.values()].filter((o) => (o.data || o.frame?.data) && this.itemOf(o)).sort((a, b) => time(b) - time(a));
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
      const figure = (f) => f?.data && { raw: f.data, lang: f.lang, palette: f.palette, type: f.data.type, line: AtlasCore.plain(AtlasSpec.str(f.data.title)) || it.getField("title"), at: f.at };
      return { key: this.keyOf(o), who: this.who(it), title: it.getField("title"), overview: figure(o), frame: figure(o.frame), kind: o.lastKind };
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
    return (await this.all()).flatMap((o) => {
      const src = { who: this.who(this.itemOf(o)), key: this.keyOf(o) };
      const reuse = (Array.isArray(o.data?.reuse) ? o.data.reuse : []).filter((r) => r && r.what).map((r) => ({ ...src, kind: "overview", k: AtlasSpec.str(r.k), what: AtlasSpec.str(r.what), how: AtlasSpec.str(r.how), page: AtlasSpec.pageOf(r.page) }));
      const lessons = Array.isArray(o.frame?.lessons) ? o.frame.lessons : [];
      return reuse.concat(lessons.map(what => ({ ...src, kind: "frame", k: "画法", what, how: "" })));
    });
  },
  async copyIdeas(word) {
    const w = String(word || "").toLowerCase(), list = (await this.ideas()).filter((u) => !w || (u.what + u.how + u.who).toLowerCase().includes(w));
    const ks = [...new Set(list.map((u) => u.k || "其他"))];
    Zotero.Utilities.Internal.copyTextToClipboard(ks.map((k) => `【${k}】\n` + list.filter((u) => (u.k || "其他") === k).map((u) => `- ${u.what}${u.how ? "。" + u.how : ""}（${u.who}${u.page ? "，p." + u.page : ""}）`).join("\n")).join("\n\n"));
    return list.length;
  },
  async recount() {
    const a = await this.all();
    this.count = { figs: a.length, ideas: a.reduce((n, o) => n + (o.frame?.lessons?.length || 0) + (Array.isArray(o.data?.reuse) ? o.data.reuse.filter((r) => r && r.what).length : 0), 0) };
  },

  /* ================= 大标签页 ================= */
  /* 每个主窗口一页。换一篇就在同一页里换内容 */
  async open(item, o = {}) {
    item = ReadingCard.target(item);
    if (!item) return null;
    const win = o.win || Zotero.getMainWindow();
    const T = await this.select(item, o.kind);
    const from = o.body && ReadingCard.fileFor(item, o.body);
    if (from) T.src = from.id;
    this.facts(T, item); // 卡片页早就读过一次了，那以后你又写了几个答案，重新数
    let P = this.pages.get(win);
    if (P && !P.dead) {
      this.leave(win, P);
      this.show(P, item);
      win.Zotero_Tabs.select(P.tab);
    } else P = this.create(win, item);
    P.src = from ? from.id : 0;
    await Promise.all([P.ready, T.ready]);
    this.pull(T, item).then(() => this.refreshChecks(T, item)).catch((e) => Zotero.logError(e));
    if (P.view && P.id === item.id) P.view.go(o.view || "fig");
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
    this.refreshChecks(T, item).catch((e) => Zotero.logError(e));
    this.ping(P);
  },
  tabTitle(item) {
    return "论文图 · " + this.who(item);
  },
  create(win, item) {
    this.hookTabs(win);
    const P = { win, id: item.id, subs: [], dead: false, view: null, tab: "" };
    this.leave(win, P);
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
  // 样式按这次启动的地址读，脚本也跳过旧缓存。
  async boot(P, w) {
    const doc = w.document;
    if (!(await RCStyles.add(doc, ["base", "orb", "atlas"])) || P.dead) return;
    for (const f of [...this.PURE, "atlas-page.js"]) Services.scriptloader.loadSubScriptWithOptions(this.root + f, { target: w, ignoreCache: true, allowUnsafeURL: true });
    await this.recount();
    if (P.dead) return;
    P.w = w;
    P.view = w.AtlasPage.mount(doc.getElementById("app"), this.host(P));
    const app = doc.getElementById("app");
    RCView.bindTips({ doc, timers: new Set() }, app);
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
      kind: (kind) => this.select(item(), kind),
      draw: (o) => {
        if (P.src) T().src = P.src; // 同一篇开在两个窗口、各看一份 PDF：在哪个窗口点的，就读哪一份
        return this.draw(item(), o || {});
      },
      revise: (s) => this.revise(item(), s),
      stop: () => this.stop(T()),
      set: (p, v) => this.set(item(), p, v),
      plain: () => this.plain(item()),
      setLook: (look) => {
        ReadingCard.setPref("atlas.look", look === "art" ? "art" : "plain");
        this.ping(P);
      },
      undo: () => this.undo(item()),
      restore: () => this.undo(item(), true),
      lesson: (text) => this.lesson(item(), text),
      audit: () => this.audit(item()),
      // 你在 PDF 上框过的图：先给名字和页码，缩略图一张一张来
      boxes: () => this.boxes(T()).map(({ key, page, label }) => ({ key, page, label })),
      thumb: async (key) => {
        const b = this.boxes(T()).find((x) => x.key === key);
        return b ? this.boxThumb(b.ann) : "";
      },
      addPic: (key, at) => this.addPic(item(), key, at),
      dropPic: (at) => this.dropPic(item(), at),
      toBox: () => this.openPDF(P),
      accept: (p) => this.accept(item(), p),
      openPDF: (page, quote, nums, from) => this.openPDF(P, page, quote, nums, from),
      save: () => this.save(P),
      exportAs: (k, caption) => this.exportAs(P, k, caption),
      open: async (key, kind) => {
        const [lib, k] = String(key).split("_"), it = this.itemOf({ lib, key: k });
        if (it) {
          await this.select(it, kind);
          this.show(P, it);
        }
      },
      library: () => this.library(),
      ideas: () => this.ideas(),
      copyIdeas: (w) => this.copyIdeas(w),
      models: (force) => this.fetchModels(force),
      setModel: (m, art) => {
        const v = String(m || "").trim(), base = v && RCAI.ready() ? RCAI.norm(RCAI.cfg().base) : "";
        ReadingCard.setPref(art ? "atlas.artModel" : "atlas.model", v);
        ReadingCard.setPref(art ? "atlas.artModelBase" : "atlas.modelBase", base);
        this.ping(P);
      },
      settings: () => RCPane.open("model"),
      guideSettings: () => RCPane.open("guide"),
      guides: async () => {
        if (typeof RCGuide === "undefined") return [];
        const list = await RCGuide.found().catch(() => []), paths = new Set([RCGuide.path(), ReadingCard.pref("atlas.local", "")]);
        for (const path of paths) if (path && !list.some(g => g.path === path)) list.unshift({ path, name: PathUtils.filename(path) });
        return list;
      },
      chooseGuide: () => RCGuide.choose(P.win),
      setGuide: (path) => {
        const local = path || RCGuide.path();
        if (local) ReadingCard.setPref("atlas.local", local);
        RCGuide.use(path);
      },
      guideStatus: async () => {
        const g = await RCGuide.read();
        return g && { ok: g.ok, name: g.name, thin: g.thin, path: g.path };
      },
      dismiss: () => {
        const t = T();
        t.note = "";
        this.ping(P);
      },
    };
  },
  state(P) {
    const item = Zotero.Items.get(P.id);
    if (!item) return { item: {}, kind: "overview", steps: this.STEPS.overview, fig: null, busy: null, err: "", can: false, models: [], count: this.count || {} };
    const T = this.task(item), f = T.fig, att = this.attached(T), orb = RCTheme.orbOptions();
    return {
      item: { key: T.lib + "_" + T.key, who: this.who(item), title: item.getField("title"), ...T.facts },
      readError: T.readError, kind: T.kind, has: { [T.kind]: !!f, [T.peer.kind]: !!T.peer.fig }, previous: this.previous(T),
      guide: typeof RCGuide === "undefined" ? "" : RCGuide.path(),
      fig: f ? { raw: f.data, palette: f.palette, lessons: T.lessons, lang: f.lang, checks: f.checks, audit: f.audit || null, orphan: this.orphan(T), noText: T.noText, reading: !!T.reading, saved: !!att, stale: !!att && this.stale(T), model: f.model } : null,
      lang: String(ReadingCard.pref("atlas.lang", "zh")),
      look: this.look(), artModel: this.model(true),
      busy: T.busy, steps: this.STEPS[T.kind], err: T.err, note: T.note, saving: !!T.saving, justDrawn: T.just, canUndo: !!T.undo.length && !T.busy,
      can: RCAI.ready(), textModel: RCAI.ready() ? RCAI.cfg().model : "", rawModel: this.rawModel(),
      base: RCAI.ready() ? RCAI.norm(RCAI.cfg().base) : "", cachedModels: this.cachedModels(), rev: RCAI.trev(),
      model: this.model(), models: RCAI.modelChoices("model"), editable: this.editable(item), count: this.count || {},
      still: typeof RCMotion !== "undefined" && RCMotion.get() === "off", calm: typeof RCMotion !== "undefined" && RCMotion.get() === "subtle", orb: RCTheme.blob(orb), follow: orb.follow,
    };
  },
  closed(P) {
    P.dead = true;
    if (this.pages.get(P.win) === P) this.pages.delete(P.win);
    if (P.from) RC_TIMER.setTimeout(() => !P.win.closed && P.win.Zotero_Tabs.selectedID === P.from && this.back(P.win, P), 0);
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
    const root = win.document.documentElement, P = this.pages.get(win);
    if (on && P && !root.hasAttribute("rc-atlas")) this.leave(win, P, P.from);
    root.toggleAttribute("rc-atlas", !!on);
  },
  onTabSelect(ids) {
    for (const [win, P] of this.pages) {
      if (P.dead || !P.tab) continue; // 刚建、还没拿到自己的编号
      const now = win.Zotero_Tabs.selectedID;
      this.side(win, now === P.tab);
      if (now === P.tab) continue;
      P.from = now;
      this.back(win, P);
    }
  },
  /* 1.9：从论文去框架图页，再回来，右边要停在原来的地方。那一栏收起来时滚动位置会归零，Zotero 回来时也会自己重画；
     装了 Zotero One 这类插件，它还会在切标签页时把自己的翻译栏翻到前面。所以走以前记下来，回来后守一小会儿，你一动就放手 */
  spot(win, tab) {
    const box = win.document.querySelector(`#zotero-context-pane item-details[data-tab-id="${tab}"]`);
    const area = box && (box._paneParent || box.querySelector(".zotero-view-item"));
    return area ? { box, area, ctx: win.ZoteroContextPane?.context || null } : null;
  },
  leave(win, P, tab = win.Zotero_Tabs.selectedID) {
    if (tab === P.tab) return;
    P.from = tab;
    const s = this.spot(win, tab);
    if (!s || !s.area.clientHeight) return; // 已经收起来了：量不到，沿用上一次记的
    const spots = (win._rcAtlasSpots = win._rcAtlasSpots || new Map());
    spots.set(tab, { top: s.area.scrollTop, mode: s.ctx?.mode || "" });
  },
  back(win, P) {
    const tab = P.from, kept = win._rcAtlasSpots?.get(tab);
    if (!kept) return;
    win._rcAtlasSpots.delete(tab);
    const doc = win.document, pane = doc.getElementById("zotero-context-pane"), nav = doc.getElementById("zotero-context-pane-sidenav");
    const ev = ["wheel", "pointerdown", "keydown"];
    let live = true;
    const drop = () => {
      live = false;
      for (const n of [pane, nav]) for (const e of ev) n?.removeEventListener(e, drop, true);
    };
    for (const n of [pane, nav]) for (const e of ev) n?.addEventListener(e, drop, { capture: true, passive: true });
    const put = () => {
      if (!live || P.win.closed || win.Zotero_Tabs.selectedID !== tab) return;
      const s = this.spot(win, tab);
      if (!s) return;
      if (kept.mode && s.ctx && s.ctx.mode !== kept.mode) s.ctx.mode = kept.mode;
      if (Math.abs(s.area.scrollTop - kept.top) > 1) s.area.scrollTo({ top: kept.top, behavior: "instant" });
    };
    for (const ms of [0, 40, 120, 300, 600, 1000, 1600]) RC_TIMER.setTimeout(put, ms);
    RC_TIMER.setTimeout(drop, 1700);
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
        return it ? this.tabTitle(it) : "论文图";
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
        if (T.peer.busy) this.stop(T.peer);
        this.tasks.delete(id);
        for (const P of [...this.pages.values()]) if (P.id === id) this.close(P);
      } else for (const x of this.tasks.values()) if (x.fig?.att || x.peer.fig?.att) this.emit(x); // 可能是附件被删了：按钮变回“存进 Zotero”
    }
  },
  shutdown() {
    for (const k of this._prefs || []) Services.prefs.removeObserver(k, this._obs);
    this._prefs = [];
    for (const T of this.tasks.values()) for (const t of [T, T.peer]) if (t.busy) this.stop(t);
    for (const win of Zotero.getMainWindows()) this.removeFromWindow(win);
    this.tasks.clear();
    this.pages.clear();
  },
};

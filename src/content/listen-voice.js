/* 听读用谁的声音。
   主声音在云端，要一把密钥。它一时不通先重试，还不行就由免费的声音念这一句，再不行用系统自带的。
   念过的句子存在这台电脑上：再听不花钱、不等待，断网也能听。 */
Object.assign(RCListen, {
  // VOICES：id → [名字, 听起来怎样, 官方试听录音]。yuan：念一万字大约几元
  ENGINES: {
    moss: {
      name: "MOSS", tag: "MOSS", note: "盲听第一，约 3 毛一篇", about: "普通话真人盲听投票的第一名（2026 年 12 月）。",
      base: "https://api.moss.cn/v1", model: "moss-tts-2.0-pro-preview", page: "https://platform.moss.cn/app/api-keys", yuan: 0.2,
      since: "https://api.mosi.cn/v1", // 2026 年 12 月换域名以前的地址。录音还按它起名，念过的不用再念一遍
      a: "bb12d80b-4c08-4ccb-8e71-2862544a446e", b: "dd09cb3e-54a4-4b9b-8d9c-cecdc7632b06",
      VOICES: {
        "bb12d80b-4c08-4ccb-8e71-2862544a446e": ["清越", "女，干净、不急"],
        "4425082d-d1f4-58f6-881b-47dd3a1c3018": ["子琪", "女，轻声讲述"],
        "94aa4989-c7e9-5007-ae42-ab401823e6c9": ["周周", "女，低一点"],
        "c49d6c69-427a-4722-90c5-6969b10df4f4": ["砚书", "女，沉静"],
        "de3eeafa-f1ad-4df0-b191-aa7818c77416": ["南岑", "女，温和"],
        "0f0eec7b-640f-43e5-92cc-78bd4f9b0196": ["初闻", "女，清新"],
        "d684a8d6-0df9-4111-b569-8f47533e31ff": ["安诺", "女，成熟"],
        "dd09cb3e-54a4-4b9b-8d9c-cecdc7632b06": ["闻野", "男，像聊天"],
        "8af020b2-01c2-5d95-8b6e-74bc973ab536": ["阿树", "男，低沉"],
        "3bb8489c-f53c-4cb4-8e97-9b6cf391c011": ["深屿", "男，舒缓"],
        "7bad25f1-d68c-4dbf-91c8-3586f9133e3d": ["恪行", "男，稳重"],
      },
    },
    router: {
      name: "Qwen", tag: "OpenRouter", note: "盲听第三，约 6 毛一篇", about: "同一个投票的第三名，在 OpenRouter 上买。同一把密钥还能换成豆包、ElevenLabs 的声音。",
      base: "https://openrouter.ai/api/v1", model: "qwen/qwen-audio-3.1-tts-flash", page: "https://openrouter.ai/settings/keys", yuan: 0.38,
      say: "像坐在朋友旁边慢慢讲一篇论文，自然、温和、有停顿，不要播音腔。",
      a: "yeqinghe_v3.1", b: "xunanchuan_v3.1",
      VOICES: {
        "yeqinghe_v3.1": ["叶清禾", "女，亲切、温柔", "common/audios/6a4b3c2d1e0f9c0c"],
        "wenhuaizhi_v3.1": ["闻怀之", "女，稳重", "common/audios/6a4b3c2d1e0f9c08"],
        "anruorou_v3.1": ["安若柔", "女，带气声", "common/audios/6a4b3c2d1e0f9c09"],
        "xuyanchu_v3.1": ["许言初", "女，沉稳", "common/audios/6a4b3c2d1e0f9c00"],
        "xieshurou_v3.1": ["谢舒柔", "女，柔和", "common/audios/6a4b3c2d1e0f9cf5"],
        "baianran_v3.1": ["白安然", "女，低沉、带气声", "common/audios/6a4b3c2d1e0f9c01"],
        "longyuan_v3.1": ["龙媛", "女，温暖", "common/audios/6a4b3c2d1e0f9c3f"],
        "xunanchuan_v3.1": ["许南川", "男，讲故事", "zh/audios/6a4b3c2d1e0f927e"],
        "anmingyuan_v3.1": ["安明远", "男，清亮", "common/audios/6a4b3c2d1e0f9cf1"],
        "longsanshu_v3.1": ["龙三叔", "男，沉稳", "common/audios/6a4b3c2d1e0f9c3d"],
      },
    },
    bridge: {
      name: "微软", tag: "朗读桥", note: "免费，要朗读桥", about: "不花钱，没有前两家像真人。由本机的朗读桥转接，没有朗读桥就用系统自带的声音。",
      base: "http://127.0.0.1:8766/v1", model: "edge-tts", a: "en-US-EmmaMultilingualNeural", b: "en-US-BrianMultilingualNeural",
      VOICES: {
        "en-US-EmmaMultilingualNeural": ["Emma", "女，从容"], "en-US-AvaMultilingualNeural": ["Ava", "女，像聊天"],
        "zh-CN-XiaoxiaoNeural": ["晓晓", "女，清楚"], "zh-CN-XiaoyiNeural": ["晓伊", "女，活泼"],
        "en-US-BrianMultilingualNeural": ["Brian", "男，像聊天"], "zh-CN-YunxiNeural": ["云希", "男，年轻"],
        "zh-CN-YunjianNeural": ["云健", "男，沉稳"], "zh-CN-YunyangNeural": ["云扬", "男，播音"],
      },
    },
    own: { name: "其他", tag: "朗读服务", note: "自己填地址", about: "填任何带 OpenAI 格式 /audio/speech 接口的服务。", VOICES: {} },
  },
  engine() {
    const k = this.pref("engine"), own = this.pref("base");
    if (this.ENGINES[k]) return k;
    return own && RCAI.norm(own) !== RCAI.norm(this.ENGINES.bridge.base) && this.port(own) !== "8766" ? "own" : "bridge"; // 旧设置里存着的就是朗读桥
  },
  // 用哪一家、哪两个声音。各家分开记，换来换去不用重选
  tts(k = this.engine()) {
    const G = this.ENGINES[k], F = this.ENGINES.bridge, mine = (x) => this.pref(k === "bridge" ? x : x + "." + k), ear = this.pref("ear") || "whisper-1";
    if (k === "own") return { k, base: this.pref("base"), model: this.pref("tts") || F.model, a: mine("a") || this.pref("a") || F.a, b: mine("b") || this.pref("b") || F.b, say: this.pref("say"), ear };
    const model = mine("model") || G.model; // 换了别的模型，就只发用户自己写的语气：不是每个模型都收
    return { k, base: G.base, model, a: mine("a") || G.a, b: mine("b") || G.b, say: G.say ? mine("say") || (model === G.model ? G.say : "") : "", ear };
  },
  called: (id, V) => (V[id]?.[1] ? `${V[id][0]}（${V[id][1]}）` : V[id]?.[0] || id),
  lead: (s) => s + (/\w$/.test(s) ? " " : ""), // 英文名字后面空一格

  // 现在能不能念：要密钥的有没有密钥，免费的有没有朗读桥
  async usable(T = this.tts()) {
    if (T.k === "own") return !!T.base;
    if (T.k !== "bridge") return !!(await this.keyOf(T));
    return !!this.pref("bridge") || RCAI.fn("fetch")(T.base.replace(/v1$/, ""), { credentials: "omit" }).then((r) => this.ours(r), () => false);
  },

  /* ---- 要一句 ---- */
  down: {}, // 哪一家先别去要：{ why, until }
  miss: {},
  again(k) {
    for (const x of k ? [k] : Object.keys(this.ENGINES)) { delete this.down[x]; this.miss[x] = 0; }
  },
  // o：first 排到最前面；still() 回 false 就不用合成了
  async speech(input, who = "a", o = {}) {
    const T = this.tts();
    try { return await this.voice(T, input, who, o); } catch (e) {
      if (["bridge", "own"].includes(T.k) || e.skip) throw e; // 自己填的服务，多半是不想让稿子出这台电脑：不转给别家
      const blob = await this.voice(this.tts("bridge"), input, who, o).catch(() => { throw e; });
      blob.rcWhy = e.message + "，先用免费的声音念。";
      return blob;
    }
  },
  flying: new Map(), // 正在合成的：同一句再要时等同一份，不付两次钱
  async voice(T, input, who, o = {}) {
    const file = this.fileOf(T, input, who);
    if (file && this.flying.has(file)) return this.flying.get(file).catch((e) => { if (e.skip) return this.voice(T, input, who, o); throw e; });
    if (!file) return this.voice1(T, input, who, file, o);
    const job = this.voice1(T, input, who, file, o);
    this.flying.set(file, job);
    try { return await job; } finally { this.flying.delete(file); }
  },
  async voice1(T, input, who, file, o) {
    const old = file && (await IOUtils.read(file).catch(() => null)), off = this.down[T.k];
    if (old?.length > 200) {
      IOUtils.setModificationTime(file).catch(() => {}); // 满了先删久没听的
      return new (RCAI.ctor("Blob"))([old], { type: "audio/mpeg" });
    }
    if (off?.until > Date.now()) throw new Error(off.why);
    for (let n = 0; ; n++) {
      try {
        const blob = await this.queue(T.k, () => this.ask1(T, input, who), o);
        this.again(T.k);
        if (file) await this.store(file, blob);
        return blob;
      } catch (e) {
        if (e.skip) throw e;
        if (e.wait && n < 2) { await Zotero.Promise.delay(e.wait * (n + 1)); continue; }
        const why = this.lead(this.ENGINES[T.k].tag) + e.message;
        // 密钥不对、没余额：再要也没用，等改了设置或重新点播放。一直连不上：先歇一分钟，别让每一句都干等
        if (e.stop) this.down[T.k] = { why, until: Infinity };
        else if (e.wait !== undefined && (this.miss[T.k] = (this.miss[T.k] || 0) + 1) >= (T.k === "bridge" ? 1 : 2)) this.down[T.k] = { why, until: Date.now() + 60000 };
        throw new Error(why);
      }
    }
  },
  async keyOf(T) {
    const key = await RCAI.key(T.base, "t").catch(() => "");
    return key || (T.k === "own" && RCAI.norm(T.base) === RCAI.norm(RCAI.cfg().base) ? RCAI.key(T.base).catch(() => "") : "");
  },
  async ask1(T, input, who) {
    const key = await this.keyOf(T), url = (RCAI.norm(T.base) || T.base.replace(/\/+$/, "")) + "/audio/speech", no = (m, o) => Object.assign(new Error(m), { rc: true }, o);
    if (this.ENGINES[T.k].page && !key) throw no("还没填密钥", { stop: true });
    if (!T.base) throw no("还没填地址", { stop: true });
    const body = { model: T.model, input, ...(T.k === "moss" ? { voice_id: T[who], language: /[\u4e00-\u9fff]/.test(input) ? "Chinese" : "English" } : { voice: T[who] }), response_format: /^google\//.test(T.model) ? "wav" : "mp3", ...(T.say ? { instructions: T.say } : {}) };
    const ac = new (RCAI.ctor("AbortController"))(), secs = Math.round(20 + input.length / 8), timer = RC_TIMER.setTimeout(() => ac.abort(), secs * 1000);
    try {
      const r = await this.call(url, { method: "POST", signal: ac.signal, headers: { "Content-Type": "application/json", ...(T.k === "bridge" ? { "X-Reading-Card": "1" } : {}), ...(key ? { Authorization: "Bearer " + key } : {}) }, body: JSON.stringify(body) });
      if (!r.ok) throw no(...(await this.fault(r)));
      const blob = await r.blob();
      if (blob.size < 200 || /json|html|text/.test(blob.type)) throw no("回来的不是声音");
      return blob;
    } catch (e) {
      throw e.rc ? e : ac.signal.aborted ? no(`${secs} 秒没回应`, { wait: 0 }) : T.k === "bridge" ? no("没打开", { wait: 0 }) : no("连不上", { wait: 500 });
    } finally { RC_TIMER.clearTimeout(timer); }
  },
  // 服务的报错换成人话。stop：改了设置才有用；wait：等一下再要
  async fault(r) {
    const text = (await r.text().catch(() => "")).slice(0, 4000);
    let e = {};
    try { const j = JSON.parse(text); e = j.error || j; } catch (x) {}
    const said = String(e.message || (typeof e === "string" ? e : "")).replace(/\s+/g, " ").trim().slice(0, 80), all = `${e.code || ""} ${e.type || ""} ${said}`;
    if (r.status === 402 || /insufficient|余额|欠费/i.test(all)) return ["的余额用完了", { stop: true }];
    if (/guardrail|safety|moderat|安全/i.test(all)) return ["不肯念这一句"];
    if (r.status === 401 || r.status === 403) return ["不认这把密钥", { stop: true }];
    if (/voice/i.test(all) && /not.?found|invalid|unknown|不存在/i.test(all)) return ["没有这个声音，请换一个", { stop: true }];
    if (r.status === 404) return ["没有这个模型", { stop: true }];
    if (r.status === 429) return ["太忙，要排队", { wait: Math.min(6000, (parseFloat(r.headers.get("Retry-After")) || 1.5) * 1000) }];
    if (r.status >= 500) return [`出错了（${r.status}）`, { wait: 700 }];
    return [`没念这一句（${said || r.status}）`];
  },
  // 同一家最多同时要三句，再多会被拒
  line: {},
  async queue(k, fn, { first, still } = {}) {
    const Q = (this.line[k] ||= { n: 0, wait: [] });
    if (Q.n >= 3) await new Promise((ok) => (first ? Q.wait.unshift(ok) : Q.wait.push(ok)));
    else Q.n++;
    try {
      if (still && !still()) throw Object.assign(new Error("不用念了"), { skip: true });
      return await fn();
    } finally { const next = Q.wait.shift(); if (next) next(); else Q.n--; }
  },

  /* ---- 念过的句子存在本机 ---- */
  LIMIT: 800e6,
  shelf: () => PathUtils.join(ReadingCard.backupDir(), "voice"),
  // 文件名由服务、模型、声音、语气和这句话算出来，换一样就重新合成。免费的声音随时能再要，不存
  fileOf(T, input, who) {
    return T.k === "bridge" ? "" : PathUtils.join(this.shelf(), this.sum([this.ENGINES[T.k].since || T.base, T.model, T[who], T.say, input].join("\n")) + ".mp3");
  },
  sum(s) {
    const H = Components.classes["@mozilla.org/security/hash;1"].createInstance(Components.interfaces.nsICryptoHash), b = new (RCAI.ctor("TextEncoder"))().encode(s);
    H.init(H.SHA1);
    H.update(b, b.length);
    return Array.from(H.finish(false), (c) => c.charCodeAt(0).toString(16).padStart(2, "0")).join("");
  },
  async store(file, blob) {
    try {
      await ReadingCard.mkdir(this.shelf());
      await IOUtils.write(file, new Uint8Array(await blob.arrayBuffer()), { tmpPath: file + ".tmp" });
      if ((this._stored = (this._stored || 0) + 1) % 100 === 1) await this.tidy();
    } catch (e) { Zotero.logError(e); } // 存不下不耽误听
  },
  async kept() {
    const all = [];
    for (const f of await IOUtils.getChildren(this.shelf()).catch(() => [])) if (/\.(?:mp3|tmp)$/.test(f)) { const s = await IOUtils.stat(f).catch(() => null); if (s) all.push({ f, size: s.size, at: s.lastModified }); }
    return { all, size: all.reduce((n, x) => n + x.size, 0) };
  },
  async tidy(limit = this.LIMIT) {
    const { all, size } = await this.kept();
    let n = size;
    for (const x of n > limit ? all.sort((a, b) => a.at - b.at) : []) { if (n <= limit * 0.75) break; await IOUtils.remove(x.f, { ignoreAbsent: true }); n -= x.size; }
  },
  // 念完这一份还要多少字、多少钱
  async bill(d) {
    const T = this.tts(), G = this.ENGINES[T.k], have = new Set((await IOUtils.getChildren(this.shelf()).catch(() => [])).map((f) => PathUtils.filename(f)));
    let left = 0;
    for (const p of d.paras) for (const s of p.s) {
      const text = this.spoken(s, d.gloss), f = this.fileOf(T, text, p.who === "乙" ? "b" : "a");
      if (!f || !have.has(PathUtils.filename(f))) left += text.length;
    }
    return { left, yuan: G.yuan && T.model === G.model ? (left / 10000) * G.yuan : null };
  },

  /* ---- 试听 ---- */
  TRY: "你有没有想过，坐在图书馆的哪个位置，别人最容易看清你的屏幕？结果出乎意料，我们接着往下听。",
  // 还没有密钥也能先听：放官方的试听录音
  async sample(T, id) {
    const get = async (u) => { const r = await RCAI.fn("fetch")(u, { credentials: "omit" }); if (!r.ok) throw new Error(String(r.status)); return r; }, x = this.ENGINES[T.k].VOICES[id];
    if (!x) throw new Error("这个声音没有试听录音，填好密钥再试");
    try {
      if (x[2]) return await (await get("https://g-adoc.alcasset.com/media/maas_docs/sfm-cn/" + x[2] + ".wav")).blob();
      const v = (await (await get("https://create.moss.cn/api/v1/voices/" + id)).json()).data.voice;
      return await (await get(v.preview_audio_url || v.audio_sample_url)).blob();
    } catch (e) { throw new Error("官方的试听录音没取到，看看网络"); }
  },
  // 只放选中的这个声音，不用别的顶替。say(字, 好不好)
  async audition(win, who, say, good = "接通了。") {
    const T = this.tts(), turn = this.stopTry(), P = this.player;
    if (P?.state === "playing" || P?.state === "loading") { this.toggle(P.item, P.kind); P.held = true; } // 正在念稿子就先停一下，听完接着念
    say("正在合成…", "run");
    try {
      const free = !!this.ENGINES[T.k].page && !(await this.keyOf(T));
      if (!free) this.again(T.k);
      const blob = free ? await this.sample(T, T[who]) : await this.voice(T, this.TRY, who);
      if (turn !== this._try) return;
      const a = (this._sample = new win.Audio(win.URL.createObjectURL(blob)));
      a.volume = this.volume;
      const done = new Promise((ok) => { a.onended = a.onpause = a.onerror = ok; });
      try {
        await a.play();
        say(free ? "这是官方的试听录音。填好密钥，它就能念论文。" : good, "ok");
        if (!free) this.fresh();
        await done;
      } finally { win.URL.revokeObjectURL(a.src); }
    } catch (e) { if (turn === this._try) say(e.message + "。", "err"); }
    if (turn === this._try) this.quiet(); // 连着试几个时，等最后一个放完
  },
  // 不试听了（换了一家、收起设置、换了论文）：停下，为它让过路的稿子接着念
  quiet() {
    this.stopTry();
    const P = this.player;
    if (!P?.held) return;
    P.held = false;
    if (P.state === "paused") this.toggle(P.item, P.kind);
  },
  stopTry() {
    try { this._sample?.pause(); } catch (e) {} // 那个窗口可能已经关了
    this._sample = null;
    return (this._try = (this._try || 0) + 1);
  },
  /* ---- 你自己的声音：在 MOSS 写一句话做出来的，存在你的账号里。名字记一份在本机，打开设置就有 ---- */
  mine() {
    try { return Object.fromEntries(JSON.parse(this.pref("mine") || "[]").map(([id, name]) => [id, [name]])); } catch (e) { return {}; }
  },
  keepMine: (list) => ReadingCard.setPref("listen.mine", list.length ? JSON.stringify(list) : ""),
  async ask(T, path, body) {
    const key = await this.keyOf(T);
    if (!key) throw new Error("先填好密钥");
    const ac = new (RCAI.ctor("AbortController"))(), timer = RC_TIMER.setTimeout(() => ac.abort(), body ? 120000 : 15000);
    try {
      const r = await this.call(T.base + path, { method: body ? "POST" : "GET", signal: ac.signal, headers: { Authorization: "Bearer " + key, ...(body ? { "Content-Type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) })
        .catch(() => { throw new Error(this.lead(this.ENGINES[T.k].tag) + (ac.signal.aborted ? "没回应" : "连不上")); });
      if (!r.ok) throw new Error(this.lead(this.ENGINES[T.k].tag) + (await this.fault(r))[0]);
      return await r.json();
    } finally { RC_TIMER.clearTimeout(timer); }
  },
  // 去问一遍账号里有哪些。变了才回 true
  async findMine(T) {
    const j = await this.ask(T, "/audio/voices/private?limit=150"), had = this.mine(), now = this.pref("mine"), on = this.tts(T.k); // 问的这会儿可能又做好一个，回来了再读
    if (!Array.isArray(j.data)) return false;
    const list = j.data.filter((v) => v.id && /^active$/i.test(v.status || "active")).map((v) => [v.id, had[v.id]?.[0] || v.name || v.voice_name || "我的声音"]);
    for (const id of [on.b, on.a]) if (had[id] && !list.some((x) => x[0] === id)) list.unshift([id, had[id][0]]); // 刚做好的，那边的清单可能慢一拍
    this.keepMine(list);
    return this.pref("mine") !== now;
  },
  // 名字取你写的前几个字，重了就编号
  async design(T, words) {
    const j = await this.ask(T, "/audio/voice/generations", { model: "moss-voice-design-2.0", input: this.TRY, instruction: words, delivery_method: "url", response_format: "mp3", sample_rate: 48000, create_voice: true });
    if (!j.voice_id) throw new Error("MOSS 没做成，换个说法再试");
    const had = Object.entries(this.mine()).map(([id, [name]]) => [id, name]), first = words.split(/[，,。；;、]/)[0].trim().slice(0, 12) || "我的声音";
    let name = first;
    for (let n = 2; had.some((x) => x[1] === name); n++) name = first + " " + n;
    this.keepMine([[j.voice_id, name], ...had]);
    ReadingCard.setPref("listen.a.moss", j.voice_id);
    this.fresh();
  },
  // 换了声音：正在念的从下一句起用新的
  fresh() {
    this.again();
    const P = this.player;
    if (!P) return;
    for (const [i, v] of P.made) if (i !== P.i) { P.made.delete(i); this.drop(P, v); }
    P.note = "";
    this.emit(P.itemID);
  },

  /* ---- 选声音的一组格子，听读一栏和设置页共用。o：{ S 正在看的稿子, say(字, 好不好), redraw() } ---- */
  voiceForm(doc, o) {
    const E = (...a) => RCView.el(doc, ...a), B = (text, onclick, title) => RCView.btn(doc, { kind: "ghost", cls: "rl-side", text, title, onclick }), win = doc.defaultView;
    const k = this.engine(), G = this.ENGINES[k], T = this.tts(), names = Object.keys(this.ENGINES), set = (n, v) => { ReadingCard.setPref("listen." + n, v); this.fresh(); };
    // 四张小卡。选中的那一圈从上一张滑过来
    const cards = names.map((n) => E("button", { type: "button", class: "rl-pick", role: "radio", "aria-checked": String(n === k), onclick: () => { if (n === k) return; this.quiet(); o.say(""); set("engine", n); o.redraw(); } },
      n === k ? E("i", { class: "rl-pick-on" }) : null, E("b", { text: this.ENGINES[n].name }), E("small", { text: this.ENGINES[n].note })));
    const seg = E("div", { class: "rl-picks", role: "radiogroup", "aria-label": "用谁的声音" }, ...cards), was = o.S._was ?? k;
    o.S._was = k;
    if (was !== k) win.requestAnimationFrame(() => {
      const from = cards[names.indexOf(was)].getBoundingClientRect(), ring = cards[names.indexOf(k)].firstChild;
      if (from.width) RCMotion.flip(ring, from, 320, RCMotion.standard);
    });
    const row = (label, main, ...side) => E("div", { class: "rl-f" }, E("span", { class: "rl-fl", text: label }), E("div", { class: "rl-fi" }, main, ...side));
    const input = (label, attrs) => E("input", { class: "rc-input rl-in", spellcheck: "false", autocomplete: "off", "aria-label": label, ...attrs });
    const field = (n, label, hint, after) => {
      const x = input(label, { placeholder: hint });
      x.value = this.pref(n);
      x.addEventListener("change", () => { set(n, x.value.trim()); o.say("存好了。", "ok"); if (after) win.setTimeout(after, 0); }); // 等点中的那一格拿到光标，再重画
      return row(label, x);
    };
    const fills = []; // 声音单子变了，重填一遍
    let make = null; // “自己做”那一行：有密钥才出来
    const look = () => { if (k === "moss") this.findMine(T).then((changed) => { if (changed) for (const f of fills) f(); }, () => {}); }; // 没填密钥、连不上：先用记着的
    const out = [seg, E("p", { class: "rl-about", text: G.about })];
    if (k === "own") out.push(field("base", "地址", "例如 http://127.0.0.1:8880/v1", o.redraw)); // 密钥按地址存，所以先填地址
    if (G.page || k === "own") {
      const key = input("密钥", { type: "password", placeholder: k === "own" ? "本机的服务一般不用填" : "粘贴到这里" }), box = RCView.secret(doc, key), get = G.page && B("申请", () => Zotero.launchURL(G.page), "打开 " + G.page);
      const drop = B("删掉", async () => { await RCAI.setKey(T.base, "", "t", true); this.fresh(); has(""); o.say("密钥删掉了。", "ok"); }, "从 Zotero 的密码库里删掉");
      const has = (v) => { key.keep(v); key.shut(); drop.hidden = !v; if (get) get.hidden = !!v; if (make) make.hidden = !v; }, save = async () => {
        const v = key.fresh();
        if (!v) return;
        if (!T.base) return o.say("先填上面的地址，再填密钥。", "err");
        if (!/^[\x21-\x7e]+$/.test(v)) return o.say("这不像一把密钥，回去再复制一次。", "err");
        try { await RCAI.setKey(T.base, v, "t", true); } catch (e) { return o.say("没存进去：" + (e.message || e), "err"); }
        has(v);
        look();
        this.audition(win, "a", o.say); // 存好就念一句，对不对一听便知
      };
      drop.hidden = true;
      if (get) get.hidden = true; // 有没有存着，读一下才知道
      RCAI.key(T.base, "t").catch(() => "").then((v) => key.value || has(v));
      key.addEventListener("change", save);
      key.addEventListener("input", (e) => e.inputType === "insertFromPaste" && save()); // 粘贴进来就存，不用再按回车
      out.push(row("密钥", box, get, drop));
    }
    if (k === "own") out.push(field("tts", "模型", T.model), field("a.own", "主讲", T.a), field("b.own", "搭话和回答", T.b), field("say", "语气", "例如：温柔、有起伏。要服务支持"));
    else {
      const pick = (who, label) => {
        const x = E("select", { class: "rl-in", "aria-label": label }), opts = (V) => Object.keys(V).map((id) => E("option", { value: id, text: this.called(id, V) }));
        const fill = (V) => {
          const now = this.tts()[who], own = k === "moss" ? this.mine() : {}, some = Object.keys(own).length;
          x.replaceChildren(...(V[now] || own[now] ? [] : opts({ [now]: [] })), ...(some ? [E("optgroup", { label: "我做的" }, ...opts(own)), E("optgroup", { label: G.name + " 自带" }, ...opts(V))] : opts(V)));
          x.value = now;
        };
        fill(G.VOICES);
        fills.push(() => fill(G.VOICES));
        // 换了别家的模型：它有哪些声音，问 OpenRouter 公开的清单
        if (k === "router" && T.model !== G.model) this.catalog(T).then((v) => v && fill(Object.fromEntries(v.map((id) => [id, []]))), () => {});
        x.addEventListener("change", () => { set(k === "bridge" ? who : who + "." + k, x.value === G[who] ? "" : x.value); this.audition(win, who, o.say); });
        return row(label, x, B("试听", () => this.audition(win, who, o.say), "念一句听听"));
      };
      out.push(pick("a", "主讲"), pick("b", "搭话和回答"));
      if (k === "moss") {
        const words = input("自己做一个声音", { placeholder: "例如：三十岁上下的女声，低一点，慢慢讲", maxlength: "300" }), go = B("生成", async () => {
          const text = words.value.trim();
          if (!text) { words.focus(); return o.say("先用一句话写出想要的声音。", "err"); }
          if (o.S.making) return;
          this.quiet();
          const job = (o.S.making = this.design(T, text)), done = "做好了，主讲换成了它。不满意就改几个字再生成。";
          hold();
          try {
            await job;
            if (this.engine() !== k) return; // 等的时候换了一家：存好了，不念
            if (o.say.el.getClientRects().length) this.audition(win, "a", o.say, done); else o.say(done, "ok"); // 设置收起来了也不念。不等它念完：听着不对，马上能改
          } catch (e) { o.say(e.message + "。", "err"); } finally { o.S.making = null; }
        }, "MOSS 照这句话做一个新的声音，存进你的账号");
        // 正在做一个：收起来再打开、换一家再回来，等的还是它，不会再做一个
        const hold = async () => {
          go.disabled = words.disabled = true;
          o.say("MOSS 正在做…", "run");
          try { await o.S.making; for (const f of fills) f(); } catch (e) {} finally { go.disabled = words.disabled = false; }
        };
        if (o.S.making) hold();
        words.value = o.S.words || "";
        words.addEventListener("input", () => { o.S.words = words.value; });
        words.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); go.click(); } });
        out.push((make = row("自己做", words, go)));
        make.hidden = true;
        look();
      }
      if (k === "router") out.push(field("say.router", "语气", G.say), field("model.router", "模型", G.model, o.redraw));
    }
    if (G.page) {
      const bill = E("p", { class: "rl-about" + (o.S.d?.paras ? " two" : ""), text: "它连不上时，自动换成免费的声音，再不行用系统自带的。" });
      out.push(bill);
      if (o.S.d?.paras) this.bill(o.S.d).then((b) => {
        const yuan = b.yuan === null ? "" : b.yuan < 0.1 ? "，不到 1 毛钱" : `，约 ${b.yuan.toFixed(1)} 元`;
        bill.prepend(b.left ? `念完这一篇还要合成 ${b.left < 2000 ? b.left + " " : (b.left / 10000).toFixed(1) + " 万"}字${yuan}。念过的存在本机，再听不花钱。` : "这一篇已经全部存在本机，再听不花钱。");
      }, () => {});
    }
    return out;
  },
  async catalog(T) {
    const j = await (await RCAI.fn("fetch")(T.base + "/audio/speech/models", { credentials: "omit" })).json();
    return j.data?.find((x) => x.id === T.model)?.output_modalities?.find((x) => x.type === "speech")?.supported_parameters?.voice?.values;
  },
});

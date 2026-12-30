/* 听读用谁的声音。
   主声音可以是云端的（要一把密钥），也可以是装在这台电脑上的。它一时不通先重试，还不行就由免费的声音念这一句，再不行用系统自带的。
   念过的句子存在这台电脑上：再听不花钱、不等待，断网也能听。 */
Object.assign(RCListen, {
  // VOICES：id → [名字, 听起来怎样, 官方试听录音]。yuan：念一万字大约几元
  ENGINES: {
    free: {
      name: "离线", tag: "离线声音", note: "免费，不用密钥", about: "装在这台电脑上，不花钱，断网也能念，中英文都行。没有云端的那么像真人。",
      base: "", model: "matcha-zh-en-20251010", a: "a", b: "b", VOICES: { a: ["女声", "清楚、不急"], b: ["低一些的女声"] },
    },
    moss: {
      name: "MOSS", tag: "MOSS", note: "盲听第一，3 毛一篇", about: "普通话真人盲听投票的第一名（2026 年 12 月）。",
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
      name: "Qwen", tag: "OpenRouter", note: "盲听第三，6 毛一篇", about: "同一个投票的第三名，在 OpenRouter 上买。同一把密钥还能换成豆包、ElevenLabs 的声音。",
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
      name: "微软", tag: "朗读桥", note: "免费，要朗读桥", about: "不花钱，每个声音中英文都能念。由本机的朗读桥转接，没有它就用系统自带的声音。",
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
    if (own && RCAI.norm(own) !== RCAI.norm(this.ENGINES.bridge.base) && this.port(own) !== "8766") return "own";
    return own || this.pref("bridge") ? "bridge" : "free"; // 旧设置里存着的就是朗读桥；什么都没设过的用离线声音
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
    if (T.k === "free") return this.packed("say");
    if (T.k !== "bridge") return !!(await this.keyOf(T));
    return !!this.pref("bridge") || RCAI.fn("fetch")(T.base.replace(/v1$/, ""), { credentials: "omit" }).then((r) => this.ours(r), () => false);
  },

  /* ---- 要一句 ---- */
  down: {}, // 哪一家先别去要：{ why, until }
  miss: {},
  again(k) {
    for (const x of k ? [k] : Object.keys(this.ENGINES)) { delete this.down[x]; this.miss[x] = 0; }
    if (!k) this._noBridge = 0;
  },
  // 朗读桥开着没有。没选过它的文件夹，就先敲敲门，确认是它才把句子交过去：那个口上也可能是别的程序。没有就记五分钟，不用每句都等
  async bridged() {
    if (this.pref("bridge")) return true;
    if (this._noBridge > Date.now()) return false;
    const on = await this.usable(this.tts("bridge"));
    if (!on) this._noBridge = Date.now() + 300000;
    return on;
  },
  // o：first 排到最前面；still() 回 false 就不用合成了。排队的时候换了一家，也不再发给原来那家
  async speech(input, who = "a", o = {}) {
    if (!this.SOUND.test(input)) throw Object.assign(new Error("这一句没有可念的字"), { skip: true });
    const T = this.tts(), on = { ...o, still: () => { const N = this.tts(); return N.k === T.k && N.base === T.base && (!o.still || o.still()); } };
    try { return await this.voice(T, input, who, on); } catch (e) {
      if (e.skip) throw e;
      if (!on.still()) throw Object.assign(e, { skip: true });
      const blob = await this.spare(input, who, on, T.k);
      if (!blob) throw e;
      blob.rcWhy = this.plain(e, "，先用免费的声音念。");
      return blob;
    }
  },
  // 念不了的时候谁来顶：装好的离线声音，再是朗读桥。朗读桥会把句子交给微软去念：自己填了服务的、选了或装了离线声音的，
  // 多半是不想让稿子出这台电脑，就只用电脑里有的
  async spare(input, who, o, not) {
    const inside = not === "own" || (not === "free" && (this.pref("engine") === "free" || (await this.packed("say"))));
    for (const k of inside ? ["free"] : ["free", "bridge"]) {
      if (k === not || !(await (k === "free" ? this.packed("say") : this.bridged()))) continue;
      const blob = await this.voice(this.tts(k), input, who, o).catch(() => null);
      if (blob) return blob;
    }
    return null;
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
    if (old?.length > 200 || (T.k === "deepseek" && old?.length >= 46 && this.CLOUD.riff(old))) {
      IOUtils.setModificationTime(file).catch(() => {}); // 满了先删久没听的
      return Object.assign(new (RCAI.ctor("Blob"))([old], { type: old[0] === 82 && old[1] === 73 ? "audio/wav" : "audio/mpeg" }), { rcFile: file }); // RI(FF)
    }
    if (off?.until > Date.now()) throw new Error(off.why);
    for (let n = 0; ; n++) {
      try {
        const blob = await this.queue(T.k, () => this.ask1(T, input, who, o.still), o);
        this.again(T.k);
        if (file) { await this.store(file, blob); blob.rcFile = file; } // 放不出来的时候，好知道是哪个文件坏了
        return blob;
      } catch (e) {
        if (e.skip) throw e;
        if (e.wait && n < 2) { await Zotero.Promise.delay(e.wait * (n + 1)); continue; }
        const why = this.lead(this.ENGINES[T.k].tag) + this.plain(e, " ").trim();
        // 密钥不对、没余额：再要也没用，等改了设置或重新点播放。一直连不上：先歇一分钟，别让每一句都干等
        if (e.stop) this.down[T.k] = { why, until: Infinity };
        else if (e.wait !== undefined && (this.miss[T.k] = (this.miss[T.k] || 0) + 1) >= (T.k === "bridge" ? 1 : 2)) this.down[T.k] = { why, until: Date.now() + 60000 };
        throw new Error(why);
      }
    }
  },
  async keyOf(T) {
    const key = await RCAI.key(T.base, "t").catch(() => "");
    return key || this.textKey(T);
  },
  // 声音和文字模型是同一家的：用同一把密钥，不用再贴一遍
  async textKey(T) {
    const { base } = RCAI.cfg(), own = T.k === "own", at = own ? RCAI.norm(base) : RCAI.origin(base);
    const same = own ? at && at === RCAI.norm(T.base) : at.startsWith("https://") && at === RCAI.origin(T.base);
    return same ? RCAI.key(base).catch(() => "") : "";
  },
  requests: new Set(),
  async ask1(T, input, who, still) {
    if (T.k === "free") return this.offline(input, who);
    const key = await this.keyOf(T), url = (RCAI.norm(T.base) || T.base.replace(/\/+$/, "")) + "/audio/speech", no = (m, o) => Object.assign(new Error(m), { rc: true }, o), C = this.CLOUD[T.k];
    if (this.gone || (still && !still())) throw no("不用念了", { skip: true }); // 取密钥的工夫换了一家的，也不发
    if (this.ENGINES[T.k].page && !key) throw no("还没填密钥", { stop: true });
    if (!T.base) throw no("还没填地址", { stop: true });
    const body = { model: T.model, input, ...(T.k === "moss" ? { voice_id: T[who], language: /[\u4e00-\u9fff]/.test(input) ? "Chinese" : "English" } : { voice: T[who] }), response_format: /^google\//.test(T.model) ? "wav" : "mp3", ...(T.say ? { instructions: T.say } : {}) };
    const ac = new (RCAI.ctor("AbortController"))(), secs = Math.round(20 + input.length / 8), timer = RC_TIMER.setTimeout(() => ac.abort(), secs * 1000);
    this.requests.add(ac);
    try {
      const q = C?.speak(T, input, who, key) || { url, headers: { "Content-Type": "application/json", ...(T.k === "bridge" ? { "X-Reading-Card": "1" } : {}), ...(key ? { Authorization: "Bearer " + key } : {}) }, body: JSON.stringify(body) };
      const r = await this.call(q.url, { method: "POST", signal: ac.signal, headers: q.headers, body: q.body });
      if (!r.ok) throw no(...(await this.fault(r, T.k, key)));
      const x = await C?.sound(r, (u) => this.call(u, { signal: ac.signal })), blob = x ? new (RCAI.ctor("Blob"))([x.bytes], { type: x.type }) : await r.blob();
      if ((T.k !== "deepseek" && blob.size < 200) || /json|html|text/.test(blob.type)) throw no("回来的不是声音");
      return blob;
    } catch (e) {
      throw e.rc ? e : ac.signal.aborted ? no(`${secs} 秒没回应`, { wait: 0 }) : T.k === "bridge" ? no("没打开", { wait: 0 }) : no("连不上", { wait: 500 });
    } finally { this.requests.delete(ac); RC_TIMER.clearTimeout(timer); }
  },
  // 服务的报错换成人话。stop：改了设置才有用；wait：等一下再要
  async fault(r, k, key) {
    const text = (await r.text().catch(() => "")).slice(0, 4000), own = this.CLOUD.fault(k, r.status, (h) => r.headers.get(h), text);
    if (own) return own;
    let e = {};
    try { const j = JSON.parse(text); e = j.error || j; } catch (x) {}
    const said = RCAI.veil(e.message || (typeof e === "string" ? e : ""), key).replace(/\s+/g, " ").trim().slice(0, 80), all = `${e.code || ""} ${e.type || ""} ${said}`;
    if (r.status === 402 || /insufficient|余额|欠费/i.test(all)) return ["的余额用完了", { stop: true }];
    if (/guardrail|safety|moderat|安全/i.test(all)) return ["不肯念这一句"];
    if (r.status === 401 || r.status === 403) return ["不认这把密钥", { stop: true }];
    if (/voice/i.test(all) && /not.?found|invalid|unknown|不存在/i.test(all)) return ["没有这个声音，请换一个", { stop: true }];
    if (k === "deepseek" && r.status === 400) return ["没念这一句"];
    if (r.status === 404) return ["没有这个模型", { stop: true }];
    if (r.status === 429) return ["太忙，要排队", { wait: Math.min(6000, (parseFloat(r.headers.get("Retry-After")) || 1.5) * 1000) }];
    if (r.status >= 500) return [`出错了（${r.status}）`, { wait: 700 }];
    return [`没念这一句（${said || r.status}）`];
  },
  // 同一家最多同时要三句，再多会被拒。离线的一句一句来，正要念的那句才排得到前面
  line: {},
  async queue(k, fn, { first, still } = {}) {
    const Q = (this.line[k] ||= { n: 0, wait: [] });
    if (Q.n >= (k === "free" ? 1 : 3)) await new Promise((ok) => (first ? Q.wait.unshift(ok) : Q.wait.push(ok)));
    else Q.n++;
    try {
      if (this.gone || (still && !still())) throw Object.assign(new Error("不用念了"), { skip: true });
      return await fn();
    } finally { const next = Q.wait.shift(); if (next) next(); else Q.n--; }
  },

  /* ---- 念过的句子存在本机 ---- */
  LIMIT: 800e6,
  shelf: () => PathUtils.join(ReadingCard.backupDir(), "voice"),
  // 文件名由服务、模型、声音、语气和这句话算出来，换一样就重新合成。免费的声音随时能再要，不存
  fileOf(T, input, who) {
    return T.k === "bridge" || T.k === "free" ? "" : PathUtils.join(this.shelf(), this.sum([this.ENGINES[T.k].since || T.base, T.model, T[who], T.say, input].join("\n")) + ".mp3");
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
      if ((this._stored = (this._stored || 0) + 1) % 100 === 1) this.tidy().catch((e) => Zotero.logError(e));
    } catch (e) { Zotero.logError(e); } // 存不下不耽误听
  },
  async kept() {
    const all = [];
    for (const f of await IOUtils.getChildren(this.shelf()).catch(() => [])) if (/\.(?:mp3|tmp)$/.test(f)) { const s = await IOUtils.stat(f).catch(() => null); if (s) all.push({ f, size: s.size, at: s.lastModified }); }
    return { all, size: all.reduce((n, x) => n + x.size, 0) };
  },
  async tidy(limit = this.LIMIT) {
    if (this._tidying) return;
    this._tidying = true;
    try {
      const { all, size } = await this.kept();
      let n = size;
      for (const x of n > limit ? all.sort((a, b) => a.at - b.at) : []) {
        if (n <= limit * 0.75) break;
        if (this.flying.has(x.f.replace(/\.tmp$/, ""))) continue;
        await IOUtils.remove(x.f, { ignoreAbsent: true });
        n -= x.size;
      }
    } finally { this._tidying = false; }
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
    if (!x || (!x[2] && T.k !== "moss")) throw new Error("这个声音没有试听录音，填好密钥再试");
    try {
      if (x[2]) return await (await get("https://g-adoc.alcasset.com/media/maas_docs/sfm-cn/" + x[2] + ".wav")).blob();
      const v = (await (await get("https://create.moss.cn/api/v1/voices/" + id)).json()).data.voice;
      return await (await get(v.preview_audio_url || v.audio_sample_url)).blob();
    } catch (e) { throw new Error("官方的试听录音没取到，看看网络"); }
  },
  // 等的时候在别处换了一家：这边还写着的“正在做…”收掉，后来说的别的话不动
  swapped(say, k) { if (this.engine() === k) return false; if (say.by === k) say(""); return true; },
  // 只放选中的这个声音，不用别的顶替。say(字, 好不好)
  async audition(win, who, say, good = "接通了。") {
    const T = this.tts(), turn = this.stopTry(), P = this.player, up = this.awake();
    this._tryOwner = say;
    this.giveWay();
    // 试听的窗口关了，等不到“放完了”：为它停下的稿子接着念。关的就是念稿子的那个窗口，停在那一句
    const own = P?.win === win, left = () => { if (turn !== this._try) return; if (own && this.player === P) P.held = false; this.quiet(); };
    win.addEventListener?.("unload", left, { once: true });
    say("正在合成…", "run");
    try {
      const free = !!this.ENGINES[T.k].page && !(await this.keyOf(T));
      if (!free) this.again(T.k);
      const blob = free ? await this.sample(T, T[who]) : await this.voice(T, this.TRY, who, { still: () => turn === this._try && this.engine() === T.k });
      if (up) await up;
      if (turn !== this._try) return;
      if (this.swapped(say, T.k)) return this.quiet(); // 不放，也不说
      const a = (this._sample = new win.Audio(win.URL.createObjectURL(blob)));
      a.volume = this.volume;
      const done = new Promise((ok) => { a.onended = a.onpause = a.onerror = ok; });
      try {
        await a.play();
        say(free ? "这是官方的试听录音。填好密钥，它就能念论文。" : good, "ok");
        if (!free) this.fresh();
        await done;
      } finally { win.URL.revokeObjectURL(a.src); }
    } catch (e) { if (turn === this._try && !this.swapped(say, T.k)) say(this.plain(e, "。"), "err"); } finally { try { win.removeEventListener?.("unload", left); } catch (e) {} }
    if (turn === this._try) this.quiet(); // 连着试几个时，等最后一个放完
  },
  // 试听、示例要出声：正在念的稿子、回答先停一下，听完由 quiet 接着放
  giveWay() {
    const P = this.player, V = this.voicing;
    if (P?.state === "playing" || P?.state === "loading") { this.toggle(P.item, P.kind); P.held = true; }
    if (V) { V.stop(); V.held = true; }
  },
  // 不试听了（换了一家、收起设置、换了论文）：停下，为它让过路的稿子、回答接着念
  quiet() {
    this.stopTry();
    const P = this.player, V = this.voicing;
    if (V?.held) { V.held = false; V.go(); }
    if (!P?.held) return;
    P.held = false;
    if (P.state === "paused") this.toggle(P.item, P.kind);
  },
  stopTry() {
    const say = this._tryOwner;
    this._tryOwner = null;
    if (say?.el?.textContent === "正在合成…") say(""); // 没等到就不听了：这句话不一直挂着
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
      if (!r.ok) throw new Error(this.lead(this.ENGINES[T.k].tag) + (await this.fault(r, T.k, key))[0]);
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
  // 换了声音：正念着的这句念完，后面的用新的；再回到这一句，也是新的
  fresh() {
    this.again();
    for (const b of this.bodies || []) {
      const S = b._rl;
      if (S?.d && S.kind === "trans" && !S.started) S.controls?.(false, true);
    }
    const P = this.player;
    if (!P) return;
    for (const [i, v] of P.made) if (i === P.i && P.audio && !P.spare) v.then((x) => (P.spare = x.url)).catch(() => {}); else this.drop(P, v); // 正放着的，放完再收
    P.made.clear();
    P.note = "";
    if (P.state === "loading") return void this.jump(P.i, 0, true); // 还没出声：这一句就换
    this.emit(P.itemID);
  },

  /* ---- 选声音的一组格子，听读一栏和设置页共用。o：{ S 正在看的稿子, say(字, 好不好), redraw() } ---- */
  voiceForm(doc, o) {
    const E = (...a) => RCView.el(doc, ...a), B = (text, onclick, title) => RCView.btn(doc, { kind: "ghost", cls: "rl-side", text, title, onclick }), win = doc.defaultView;
    const k = this.engine(), G = this.ENGINES[k], T = this.tts(), set = (n, v) => { ReadingCard.setPref("listen." + n, v); this.fresh(); }, was = o.S._was ?? k;
    const choose = (n) => { const now = this.engine(); if (n === now) { if (n !== k) o.redraw(); return; } this.quiet(); o.say(""); set("engine", n); o.redraw(); }; // 看现在用的是谁，不看画这一行的时候：可能在别处换过
    o.S._was = k;
    const row = (label, main, ...side) => E("div", { class: "rl-f" }, E("span", { class: "rl-fl", text: label }), E("div", { class: "rl-fi" }, main, ...side));
    const input = (label, attrs) => E("input", { class: "rc-input rl-in", spellcheck: "false", autocomplete: "off", "aria-label": label, ...attrs });
    const field = (n, label, hint, after) => {
      const x = input(label, { placeholder: hint });
      x.value = this.pref(n);
      x.addEventListener("change", () => { set(n, x.value.trim()); o.say("存好了。", "ok"); if (after) this.afterPress(x.closest(".rl-pickset") || x, after); });
      return row(label, x);
    };
    const fills = []; // 声音单子变了，重填一遍
    let make = null; // “自己做”那一行：有密钥才出来
    const look = () => { if (k === "moss") this.findMine(T).then((changed) => { if (changed) for (const f of fills) f(); }, () => {}); }; // 没填密钥、连不上：先用记着的
    const out = [E("p", { class: "rl-about", text: G.about })];
    if (k === "free") out.push(this.packRow(doc, "say", o.say));
    if (k === "bridge") out.push(...this.bridgeForm(doc, o.say));
    if (k === "own") out.push(field("base", "地址", "例如 http://127.0.0.1:8880/v1", o.redraw)); // 密钥按地址存，所以先填地址
    if (G.page || k === "own") {
      const at = k === "own" && out.at(-1).querySelector("input"), key = this.voiceKey(doc, T, o.say, (v, saved) => {
        if (make) make.hidden = !v;
        if (saved && v && this.engine() === k) { look(); this.audition(win, "a", o.say, "密钥存好了，声音也接通了。"); }
      });
      // 地址刚改过，这一行还没来得及换：它认的是旧地址的密钥，删、复制、粘贴都不作数
      if (at) for (const t of ["click", "input", "change"]) key.addEventListener(t, (e) => { if (at.value.trim() !== T.base) e.stopPropagation(); }, true);
      out.push(key);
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
            if (this.swapped(o.say, k)) return; // 存好了，不念
            if (o.say.el.getClientRects().length) this.audition(win, "a", o.say, done); else o.say(done, "ok"); // 设置收起来了也不念。不等它念完：听着不对，马上能改
          } catch (e) { if (!this.swapped(o.say, k)) o.say(this.plain(e, "。"), "err"); } finally { o.S.making = null; }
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
    if (o.say.el) out.push(o.say.el); // 接没接通、正在合成：就说在这一家的格子下面
    return [this.provs(doc, "用谁的声音", this.SAYERS.map((n) => [n, this.ENGINES[n].name, this.ENGINES[n].note]), k, choose, out, { was, rest: this.SAYERS.slice(4), S: o.S })];
  },
  SAYERS: ["free", "moss", "deepseek", "router", "bridge", "ali", "doubao", "google", "own"], // 后五家平时收着，正用着的那一家总在外面
  voiceKeys() {
    const hosts = [...this.bodies].map((b) => b._rl?.setIn);
    if (typeof RCPane !== "undefined") for (const view of RCPane.views) hosts.push(view.host);
    return hosts.flatMap((h) => [...(h?.querySelectorAll(".rl-secret") || [])]);
  },
  textChanged() {
    for (const k of this.SAYERS) this.again(k);
    for (const x of this.voiceKeys()) x._text();
  },
  // 听写和声音共用密码库里的同一把。只填听写时不试听，免得拿另一家的声音来试。
  voiceKey(doc, T, say, change) {
    const G = this.ENGINES[T.k], blank = T.k === "own" ? "本机的服务一般不用填" : "粘贴到这里", B = (text, onclick, title) => RCView.btn(doc, { kind: "ghost", cls: "rl-side", text, title, onclick });
    const key = RCView.el(doc, "input", { class: "rc-input rl-in rl-secret", type: "password", autocomplete: "off", spellcheck: "false", "aria-label": "密钥", placeholder: blank });
    const box = RCView.secret(doc, key), get = G.page && B("申请密钥", () => Zotero.launchURL(G.page), "打开 " + G.page);
    const drop = B("删掉", () => store(""), "从 Zotero 的密码库里删掉");
    const row = this.formRow(doc, "密钥", box, get, drop);
    let writing;
    const share = T.k === "deepseek" && B("写稿、翻译也用这把", async () => {
      const rev = RCAI.trev();
      share.disabled = true;
      try {
        const saved = await RCAI.commit(async () => {
          const v = await RCAI.key(T.base, "t");
          // 排队的工夫，别的窗口可能已经接好了。
          if (!v || v !== key._kept || key.fresh() || RCAI.ready() || RCAI.trev() !== rev) return false;
          await RCAI.setKey(T.base, v);
          RCAI.save({ base: T.base, model: "deepseek-flash", ok: true });
          return true;
        });
        if (!saved) return;
        RCSet.textSaved(true);
        for (const view of RCPane.views) view.s?.refresh?.();
        say("写稿、翻译也用这把密钥了。", "ok");
      } catch (e) { say("文字模型没存好，请再试一次。", "err"); }
      finally { share.disabled = false; key._text(); }
    });
    key._text = async () => {
      if (share) share.hidden = !key._kept || RCAI.ready();
      if (key._kept) return;
      const borrowed = await this.textKey(T);
      if (key._kept || key.fresh()) return;
      if (get) get.hidden = !!borrowed;
      key.placeholder = borrowed ? "正在用文字模型的那把" : blank;
    };
    if (share) share.hidden = true;
    const has = (v, saved) => {
      key.keep(v);
      key.shut();
      drop.hidden = !v;
      if (get) get.hidden = !!v;
      key._text();
      change?.(v, saved);
    };
    const store = async (v) => {
      if (v === writing) return;
      if (!T.base) return say("先填上面的地址，再填密钥。", "err");
      if (v && !/^[\x21-\x7e]+$/.test(v)) return say("这不像一把密钥，回去再复制一次。", "err");
      writing = v;
      try { await RCAI.setKey(T.base, v, "t", true); }
      catch (e) { if (writing === v) { writing = undefined; say("没存进去：" + this.plain(e), "err"); } return; }
      if (writing !== v || this.gone) return;
      writing = undefined;
      this.again(T.k);
      if (this.engine() === T.k) this.fresh();
      // 另一扇窗口也开着，没在改的那一格一起换。
      for (const x of this.voiceKeys()) if (x !== key && x._base === T.base && !x.fresh()) x._sync(v);
      if (!key.isConnected || (v && key.value.trim() !== v)) return;
      say(v ? "密钥存好了。" : "密钥删掉了。", "ok");
      has(v, true);
    };
    key._base = T.base;
    key._sync = has;
    drop.hidden = true;
    RCAI.key(T.base, "t").catch(() => "").then((v) => { if (!key.value && writing === undefined) has(v); });
    const save = () => { const v = key.fresh(); if (v) return store(v); };
    key.addEventListener("change", save);
    key.addEventListener("input", (e) => e.inputType === "insertFromPaste" && save());
    return share ? RCView.el(doc, "div", {}, row, share) : row;
  },
  // 谁来听写。above：声音那一页用的是哪一家，同一把密钥不用再填一遍。设置页的声音和听写分开展开，那里总要有自己的格子
  earForm(doc, say, above) {
    const E = (...a) => RCView.el(doc, ...a), box = E("div", { class: "rl-form" }), about = E("p", { class: "rl-about" }), tell = this.sayer(E("p", { class: "rl-say", role: "status" })), S = {};
    const HOW = { free: ["离线听写", "免费，不联网", "说的话在这台电脑上变成文字，不发给谁。说完停一下就自动问，中英韩日都认得。"], sys: ["电脑自带的语音输入", "不用装", Zotero.isWin ? "点话筒会打开 Windows 的语音输入（Win + H），字打进框里，说完按回车。" : "点话筒后按系统的听写键说，说完按回车。"] };
    for (const n of this.SAYERS) { const G = this.ENGINES[n]; if (G.ears) HOW[n] = [G.name, n === "deepseek" ? "要密钥，约 4 毛一小时" : "要密钥", `你说的话会发给${G.name}听写。`]; }
    HOW.bridge = ["朗读桥", "免费，另装的小程序", "由本机的朗读桥录音、听写。"];
    if (!Zotero.isWin) for (const k of Object.keys(HOW)) if (!["sys", "bridge"].includes(k)) delete HOW[k];
    let x = this.pref("ears"), was;
    const choose = (k) => { ReadingCard.setPref("listen.ears", k); say(""); tell(""); if (k === x) return; was = x; x = k; this.morph(box, paint); };
    const paint = () => {
      const cloud = this.ENGINES[x]?.ears, inside = [about];
      if (cloud && x !== above) inside.push(this.voiceKey(doc, this.tts(x), (t, state) => { tell(t, state); if (!above) say(""); }), tell.el);
      if (x === "free") inside.push(this.packRow(doc, "ear", (t, k) => { say(t, k); note(); }));
      if (x === "bridge") inside.push(...(above === "bridge" ? [] : this.bridgeForm(doc, say, () => guess())), ...this.micForm(doc, say));
      box.replaceChildren(this.provs(doc, "谁来听写", Object.entries(HOW).map(([k, [name, text]]) => [k, name, text]), x, choose, inside, { was, S }));
      box.dataset.now = x;
      note();
    };
    const note = () => {
      const k = x, cloud = this.ENGINES[k]?.ears;
      about.textContent = HOW[k][2] + (cloud ? (k === above ? "用的是“声音”里填的那把密钥。" : "") + "没填密钥时用电脑自带的语音输入。" : "");
      if (k === "free") this.packed("ear").then((ok) => { if (!ok && x === k) about.textContent = HOW[k][2] + "没下载以前，用电脑自带的语音输入。"; });
    };
    if (!HOW[x]) x = HOW.free ? "free" : "sys";
    // 没挑过：有朗读桥就摆朗读桥，不然摆离线听写（没下载以前用电脑自带的，下面写着）。装上、卸掉了，换了朗读桥的文件夹，再看一次
    const guess = () => { if (!this.pref("ears")) this.earKind().then((k) => { const to = k === "bridge" ? k : HOW.free ? "free" : "sys"; if (!this.pref("ears") && x !== to) { x = to; paint(); } }); };
    this.packUp.add(() => { if (!about.isConnected) return false; if (!this.packs.ear?.job) { if (x === "free") note(); guess(); } });
    paint();
    guess();
    return [box];
  },
  async catalog(T) {
    const j = await (await RCAI.fn("fetch")(T.base + "/audio/speech/models", { credentials: "omit" })).json();
    return j.data?.find((x) => x.id === T.model)?.output_modalities?.find((x) => x.type === "speech")?.supported_parameters?.voice?.values;
  },
});

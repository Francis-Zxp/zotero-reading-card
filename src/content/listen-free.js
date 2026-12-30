/* 不用密钥的声音和听写。
   念：一次下载，以后断网也能念，中英文都行。听写：你说的话在这台电脑上变成文字，不发给谁。
   引擎是 sherpa-onnx 的网页版（speech/ 里的四个文件原样收进来，Apache-2.0，全文在 licenses.txt），模型按需下载，核对过指纹才装。 */
Object.assign(RCListen, {
  // size、sha：官方文件的大小和指纹。words：音素表在模型数据里的位置，转英文词表要用
  PACKS: {
    say: {
      name: "离线声音", worker: "say-worker.js",
      files: [["v2.0.4/sherpa-onnx-wasm-simd-2.0.4-matcha-icefall-zh-en.tar.bz2", 126603036, "115a58fe6038a97f8d0c6200ce345c9577a574514bd8b6f173acf5f40d595c5b"], ["tts-models/lexicon-en-us.txt", 6305773, "8b67ae549a465eee78f92ecb74644ad90c3c58ce65f19c68baf85878a10ef73a"]],
      keep: { "sherpa-onnx-wasm-main-tts.wasm": "engine.wasm", "sherpa-onnx-wasm-main-tts.data": "model.data" }, words: [77334622, 77355768],
    },
    ear: {
      name: "离线听写", worker: "hear-worker.js",
      files: [["v2.0.4/sherpa-onnx-wasm-2.0.4-vad-asr-sense-voice-int8-silero-vad.tar.bz2", 166545914, "839728551f3f3abbe05fba8e8e47e17756648298c9ac5fb59cf0f1e740ebd37b"]],
      keep: { "sherpa-onnx-wasm-main-vad-asr.wasm": "engine.wasm", "sherpa-onnx-wasm-main-vad-asr.data": "model.data" },
    },
  },
  // 国内连 GitHub 常常断，第二个是公共的转接站。文件一样不一样看指纹，走哪条路都放心
  SITES: ["https://github.com/k2-fsa/sherpa-onnx/releases/download/", "https://gh-proxy.com/https://github.com/k2-fsa/sherpa-onnx/releases/download/"],
  packDir: (k) => PathUtils.join(ReadingCard.backupDir(), "offline", k),
  packed(k) { return IOUtils.readUTF8(PathUtils.join(this.packDir(k), "ok.txt")).then((s) => s === this.PACKS[k].files[0][2], () => false); },
  packMB: (k) => Math.round(RCListen.PACKS[k].files.reduce((n, f) => n + f[1], 0) / 1e6),
  worker: (f) => new (RCAI.ctor("ChromeWorker"))("chrome://readingcard/content/speech/" + f),

  /* ---- 装 ---- own：自己下好的那个压缩包 */
  packs: {}, // 哪个在装：{ stage, n, all, w }，没装成的留着 err
  packUp: new Set(), // 开着的界面，进度变了叫一声
  packTell() { for (const f of [...this.packUp]) if (f() === false) this.packUp.delete(f); },
  install(k, own) {
    if (this.packs[k]?.job) return this.packs[k].job;
    const P = this.PACKS[k], J = (this.packs[k] = { stage: "get", n: 0, all: 1, err: "" }), dir = this.packDir(k), home = PathUtils.join(ReadingCard.backupDir(), "offline");
    J.job = (async () => {
      try {
        await IOUtils.makeDirectory(home, { createAncestors: true, ignoreExisting: true });
        // 自己下好的：选的是压缩包，别的几个小文件放在同一个文件夹里就一起用，断网也装得上
        const files = await Promise.all(P.files.map(async ([path, size, sha], i) => {
          const name = path.split("/").pop(), near = own && (i ? PathUtils.join(PathUtils.parent(own), name) : own);
          return near && (!i || (await IOUtils.exists(near).catch(() => false))) ? { file: near, size, sha, own: true } : { urls: this.SITES.map((s) => s + path), file: PathUtils.join(home, name + ".part"), size, sha };
        }));
        if (this.gone) throw { stopped: true };
        await new Promise((ok, no) => {
          J.stop = () => no(Object.assign(new Error(""), { stopped: true }));
          J.w = this.worker("pack-worker.js");
          J.w.onerror = (e) => no(new Error("没装成：" + this.plain(e)));
          J.w.onmessage = ({ data: m }) => {
            if (m.err) return no(new Error(m.err));
            if (m.done) return ok();
            Object.assign(J, m);
            this.packTell();
          };
          J.w.postMessage({ dir, files, keep: P.keep, words: P.words, sign: P.files[0][2] });
        });
        if (own) await this.dropParts(k);
        delete this.packs[k];
        return true;
      } catch (e) {
        if (e.stopped) delete this.packs[k]; else this.packs[k] = { err: this.plain(e) };
        return false;
      } finally { J.w?.terminate(); this.fresh(); this.packTell(); }
    })();
    this.packTell();
    return J.job;
  },
  async dropParts(k) {
    for (const [path] of this.PACKS[k].files) await IOUtils.remove(PathUtils.join(ReadingCard.backupDir(), "offline", path.split("/").pop() + ".part"), { ignoreAbsent: true }).catch((e) => Zotero.logError(e));
  },
  async uninstall(k) {
    this.rest1(k);
    await IOUtils.remove(this.packDir(k), { recursive: true, ignoreAbsent: true });
    await this.dropParts(k);
    this.fresh();
    this.packTell();
  },
  // 一行：多大、装到哪了、装、停、删。设置里和播放台下面共用
  packRow(doc, k, say = () => {}, kind = "primary", name = "") {
    const E = (...a) => RCView.el(doc, ...a), B = (text, onclick, o) => RCView.btn(doc, { cls: "rl-small", text, onclick, ...o }), P = this.PACKS[k], mb = this.packMB(k);
    const text = E("span", { class: "rl-pack-t" }), bar = E("b"), rail = E("i", { class: "rl-bar" }, bar), get = B("", () => this.install(k), { kind }), stop = B("停", () => this.packs[k]?.stop?.()), drop = B("卸载", () => this.uninstall(k));
    const own = B("从文件装…", async () => {
      const f = await this.pick(doc.defaultView, "选下载好的 " + P.files[0][0].split("/").pop(), "modeOpen", ["压缩包", "*.bz2"]);
      if (f) this.install(k, f);
    }, { title: "网不好时，用别的办法下好 " + P.files.map(([path]) => path.split("/").pop()).join(" 和 ") + (P.files[1] ? "，放在同一个文件夹里" : "") + "，再从这里装" });
    const box = E("div", { class: "rl-pack", role: "status" }, E("div", { class: "rl-pack-h" }, text, get, stop, own, drop), rail);
    let was = null;
    const paint = async () => {
      const J = this.packs[k], on = !!J?.job, have = !on && (await this.packed(k));
      text.textContent = on ? (J.stage === "get" ? `正在下载 ${Math.round(J.n / 1e6)} / ${Math.round(J.all / 1e6) || mb} MB` : "正在解开，几秒就好…") : have ? "装好了，断网也能用。" : J?.err ? J.err + "。" : `${name ? name + "，" : "下载 "}${mb} MB，只下一次。`;
      RCView.txt(get._label, J?.err ? "接着下" : "下载");
      bar.style.transform = `scaleX(${on ? Math.min(1, J.n / J.all) : 0})`;
      rail.hidden = stop.hidden = !on;
      get.hidden = on || have;
      own.hidden = on || have || !J?.err; // 平时用不着，下载不成时才给这条路
      drop.hidden = !have;
      if (was === false && have) say(k === "say" ? "装好了，点“试听”听听看。" : "装好了，点话筒就能说话问。", "ok");
      was = have;
    };
    this.packUp.add(() => (box.isConnected ? void paint() : false));
    paint();
    return box;
  },

  // 没装离线声音、正用别的顶着：播放台上就给一个“下载”，不用去设置里找。装好了这一行自己收走
  async offerPack(S, P) {
    const box = S.packB, on = this.engine() === "free" && !!(this.packs.say || (P && P.engine !== "api")) && !(await this.packed("say"));
    if (!box || box !== S.packB || on === !box.hidden) return;
    if (!on) return void (box.hidden = true);
    box.replaceChildren(this.packRow(box.ownerDocument, "say", undefined, "", "免费的离线声音")); // 不和播放键抢眼
    box.hidden = false;
    globalThis.RCMotion?.unfold(box);
  },

  /* ---- 用 ---- 引擎开一次要一两秒，占三四百兆内存：三分钟没人用就关掉 */
  engines: {},
  async run(k, msg, move = []) {
    if (this.gone) throw new Error("停了");
    const g = (this.engines[k] ||= this.start(k));
    RC_TIMER.clearTimeout(g.idle);
    g.busy++;
    try {
      await g.ready;
      if (g.off) throw new Error("停了");
      return await new Promise((ok, no) => { const id = ++g.id; g.wait.set(id, { ok, no }); g.w.postMessage({ ...msg, id }, move); });
    } catch (e) { this.rest1(k, g); throw e; } finally {
      if (!--g.busy && !g.off) g.idle = RC_TIMER.setTimeout(() => this.rest1(k, g), 180000);
    }
  },
  start(k) {
    const g = { w: null, id: 0, wait: new Map(), busy: 0, idle: 0 }, all = (e) => { for (const x of g.wait.values()) x.no(e); g.wait.clear(); };
    g.ready = (async () => {
      const at = (f) => PathUtils.join(this.packDir(k), f), read = async (f) => (await IOUtils.read(at(f))).buffer, [wasm, data] = await Promise.all([read("engine.wasm"), read("model.data")]), words = k === "say" ? await IOUtils.read(at("words.txt")) : undefined;
      if (g.off) throw new Error("停了");
      g.w = this.worker(this.PACKS[k].worker);
      g.w.onerror = (e) => all(new Error(this.plain(e)));
      g.w.onmessage = ({ data: m }) => {
        const x = g.wait.get(m.id);
        if (!x) return void (m.err && all(new Error(m.err)));
        g.wait.delete(m.id);
        if (m.err) x.no(new Error(m.err)); else x.ok(m);
      };
      await new Promise((ok, no) => { g.wait.set(0, { ok, no }); g.w.postMessage({ wasm, data, words, id: 0 }, [wasm, data]); });
    })();
    g.ready.catch(() => {});
    g.end = all;
    return g;
  },
  rest1(k, g = this.engines[k]) {
    if (!g) return;
    if (this.engines[k] === g) delete this.engines[k];
    g.off = true;
    RC_TIMER.clearTimeout(g.idle);
    g.w?.terminate();
    g.end(new Error("停了"));
  },
  // 只有一个人的声音。第二个角色压低一点：念快些，放慢些，长短不变
  async offline(text, who) {
    if (!(await this.packed("say"))) throw Object.assign(new Error("还没装"), { rc: true, stop: true });
    if (/ko|ja/.test(this.tongue(text))) throw Object.assign(new Error("只会中文和英文"), { rc: true });
    const low = who === "b" ? 0.86 : 1;
    try {
      const x = await this.run("say", { text, speed: 1 / low }), rate = Math.round(x.rate * low);
      if (!x.samples.length) throw new Error("一个字也没念出来");
      return new (RCAI.ctor("Blob"))([this.wav([x.samples], rate, rate)], { type: "audio/wav" });
    } catch (e) { throw Object.assign(new Error("没念成：" + this.plain(e, " ").trim()), { rc: true }); }
  },
  async offlineEar(wav) {
    const v = new DataView(wav.buffer, wav.byteOffset, wav.byteLength), x = new Float32Array((wav.byteLength - 44) >> 1);
    for (let i = 0; i < x.length; i++) x[i] = v.getInt16(44 + i * 2, true) / 32768;
    return (await this.run("ear", { samples: x }, [x.buffer])).text.trim();
  },
});

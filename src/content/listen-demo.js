/* 先听听效果：插件自带的二十秒。没有密钥、没有网也听得到，念到哪句，小纸页上亮到哪句。
   论文是编的。声音就是设置里能免费下载的那个离线声音，原样录下来的。 */
Object.assign(RCListen, {
  // 从第几秒起、说的话、原文
  DEMO: [
    [0.12, "最难不去听的是人说话，因为脑子总想听懂它。", "Speech is the sound that readers find hardest to ignore, because the mind keeps trying to understand it."],
    [4.26, "咖啡馆里到处是说话声。所以作者猜，屋里越吵，读得越慢。", "A cafe is full of speech. We therefore expected readers to slow down as the room grew louder."],
    [9.86, "声音一大，读得慢了百分之八。", "Reading was 8% slower at 65 dB than at 45 dB."],
    [12.51, "噪声占了一点时间，没有碰到理解。", "The noise took a little time and left understanding alone."],
    [15.86, "所以去咖啡馆读书没什么问题，只要不是今晚就要交。", "A cafe seems a fair place to read, as long as the deadline is not tonight."],
  ],
  demoBtn(S, doc, kind = "ghost") {
    const key = RCView.btn(doc, { kind, text: "先听听效果", title: "二十秒的示例，不用密钥，不用联网", onclick: () => this.demo(S, key).catch((e) => Zotero.logError(e)) });
    return key;
  },
  // 在“还没有稿子”那张卡里放。再按一下是停。画面和字用的就是选好的那一套样子
  async demo(S, key) {
    if (S.demo) return S.demo.pause();
    const { body } = S, card = key.closest(".rl-blank"), doc = card.ownerDocument, win = doc.defaultView, E = (...a) => RCView.el(doc, ...a), D = this.DEMO, turn = this.stopTry(), P = this.player;
    this._tryOwner = S;
    if (P?.state === "playing" || P?.state === "loading") { this.toggle(P.item, P.kind); P.held = true; } // 正在念别的：停一下，听完接着念
    const page = E("p", { lang: "en" }, ...D.map(([, , en]) => E("span", { class: "rl-demo-s", text: en }))), wave = E("div", { class: "rl-wave" }), say = E("p", { class: "rl-demo-say" });
    [...page.children].forEach((x, i) => i && x.before(" "));
    const box = E("div", { class: "rl-demo" }, E("div", { class: "rl-demo-page" }, E("span", { class: "rl-demo-tag", text: "示例，内容是编的" }), E("b", { lang: "en", text: "Do noisy cafes slow readers down?" }), page), say, wave);
    RCMotion.resize(S.face, () => { card.querySelector(".rl-demo")?.remove(); card.classList.add("demo"); card.querySelector(".rl-acts").before(box); });
    const up = this.awake();
    let blob, b;
    try {
      blob = await (await RCAI.fn("fetch")("chrome://readingcard/content/demo.mp3")).blob();
      b = await new win.OfflineAudioContext(1, 1, 44100).decodeAudioData(await blob.arrayBuffer()).catch(() => null);
    } catch (e) {
      if (turn === this._try) this.quiet();
      throw e;
    }
    if (turn !== this._try) return;
    if (!box.isConnected) return this.quiet();
    const all = b?.duration || 20.7, to = (i) => D[i + 1]?.[0] ?? all, X = { i: 0 };
    const sound = b ? await Promise.all(D.map(async ([from], i) => { const at = [b.getChannelData(0), b.sampleRate, from, to(i)]; return { peaks: this.loudness(...at), tones: await this.tones(...at) }; })) : [];
    if (up) await up;
    if (turn !== this._try) return; // 算高低的这一会儿，别的声音接过去了：什么都不碰
    if (!box.isConnected) return this.quiet();
    const a = (this._sample = S.demo = new win.Audio(win.URL.createObjectURL(blob)));
    a.volume = this.volume;
    const which = (f) => Math.max(0, D.findLastIndex(([t]) => t <= f * all)), cuts = D.slice(1).map(([t]) => t / all), whole = () => Math.min(1, a.currentTime / all);
    const as = (S.demoAs = {
      wave, line: say, verse: null, each: (f) => { as.verse?.run(X.off ? 2 : f.at); },
      // 画的是整篇的那几套：这五句就是整篇，点哪、拖到哪，从那一句念起
      whole: { jump: (f, i = which(f)) => { if (!X.off) a.currentTime = D[i][0]; }, at: () => ({ now: X.i + 1, max: D.length, text: `第 ${X.i + 1} 句，共 ${D.length} 句` }), name: (f) => `第 ${which(f) + 1} 句` },
      id: {
        sound: () => (X.off ? { key: "", whole: whole(), cuts } : { key: X.i, whole: whole(), cuts, ...sound[X.i], at: Math.max(0, (a.currentTime - D[X.i][0]) / (to(X.i) - D[X.i][0])), long: (to(X.i) - D[X.i][0]) * 1000, rate: 1, going: !a.paused, a }),
        seek: (f) => { a.currentTime = D[X.i][0] + f * (to(X.i) - D[X.i][0]); },
      },
    });
    this.dress(body);
    const put = (text, peaks) => { as.verse?.el.remove(); as.verse = text ? this.lyric(doc, text, peaks) : null; if (as.verse) say.append(as.verse.el); S.stage?.fresh(); S.stage?.wake(); };
    const lines = [...page.children], light = (i) => { lines.forEach((x, k) => x.classList.toggle("on", k === i)); if (i >= 0) { X.i = i; put(D[i][1], sound[i]?.peaks); RCMotion.wipe(as.verse.el); } };
    const tick = () => {
      if (S.demo !== a) return;
      if (!box.isConnected) return a.pause(); // 换了论文、开始写稿子：不放了
      const i = Math.max(0, D.findLastIndex(([t]) => t <= a.currentTime + 0.1));
      if (!lines[i].classList.contains("on")) light(i);
      win.requestAnimationFrame(tick);
    };
    const label = (t) => RCView.txt(key._label, t);
    a.onpause = a.onended = a.onerror = () => {
      if (S.demo !== a) return;
      S.demo = null;
      X.off = true;
      win.URL.revokeObjectURL(a.src);
      label("再听一遍");
      light(-1);
      put(a.ended ? "换成你的论文，也是这样听。" : "");
      if (turn === this._try) this.quiet();
    };
    label("停止示例");
    try { await a.play(); } catch (e) {
      a.onerror();
      if (e?.name === "AbortError") return; // 刚开口就按了停
      throw e;
    }
    tick();
  },
});

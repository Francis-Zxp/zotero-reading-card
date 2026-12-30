/* 现在响着什么、响到哪：正在念的这一句，念着的回答，或者你正说着的话。画成什么样在 look-*.js */
Object.assign(RCListen, {
  // 每秒五十格，每格多响，最响的是 1。轻的地方抬一点，不然只看得见几个尖
  loudness(d, R, from, to) {
    const n = Math.max(1, Math.round((to - from) * 50)), out = new Float32Array(n);
    let top = 0;
    for (let k = 0; k < n; k++) {
      const a = Math.floor((from + k / 50) * R), z = Math.min(d.length, a + Math.ceil(R / 50));
      let e = 0;
      for (let j = a; j < z; j += 4) e += d[j] * d[j];
      out[k] = Math.sqrt(e / Math.max(1, (z - a) / 4));
      top = Math.max(top, out[k]);
    }
    return top ? out.map((v) => (v / top) ** 0.72) : out;
  },
  voicing: null, // 正在念的回答：{ a, peaks, said, long }。系统的声音只有 said，按字数估
  // 现在响着的是不是这一张台子上的：这一篇的回答，或者正是这一种听法。同一篇在文库和阅读器里各开着一种时，拖这边不动那边
  hears(S) { return !!this.talks.get(S.item.id)?.ac || !!this.onAir(S); },
  // 正在念的是不是这张台子上的这一份：同一篇、同一种听法、同一份 PDF（一篇下面可以挂着正文和附录，各开着一份）
  // 这里还没有原文、译文可念：看这一栏是哪份 PDF 旁边的
  onAir(S, P = this.player) { return P?.itemID === S.item.id && P.kind === S.kind && this.samePDF(S.d || (S.file && !this.hasTape(S.kind) ? { att: S.file } : null), P.d) ? P : null; },
  samePDF: (a, b) => !a || !b || a.att === b.att || (!!a.noteID && a.noteID === b.noteID),
  /* 这一篇现在响着什么。key 换了就是换了一段；peaks 高低；at 念到几成；live 正说着的话；wait 在等；hold 两句之间，先留着上一句的样子 */
  sounding(id) {
    if (id?.sound) return id.sound(); // 示例：自己说自己放到哪
    const T = this.talks.get(id), P = this.player, V = this.voicing, of = (x, key) => ({ key, peaks: x.peaks, tones: x.tones, at: x.said(), long: x.long(), rate: x.a.playbackRate, going: !x.a.paused, a: x.a });
    if (T?.ac) return T.stage === "hear" ? { key: "hear", live: (T.levels ||= []) } : T.stage === "say" && V ? (V.a ? of(V, V.a) : { key: V, at: V.said(), long: 1e9, going: !V.held }) : { key: "wait", wait: true };
    if (P?.itemID !== id || P.state === "done" || P.state === "err") return { key: "" };
    if (P.audio && P.said) return of({ a: P.audio, peaks: P.peaks, tones: P.tones, said: P.said, long: P.long }, P.audio);
    if (P.say && P.guess) return { key: P.say, at: P.guess(), long: 1e9, going: P.state === "playing", loose: P.span || 1 }; // 系统的声音：按字数估。loose：大约多长，能从半句接着念，只是要重新开口
    if (P.cut != null && P.state === "paused") { const t = this.spoken(P.list[P.i].s, P.d.gloss); return { key: P.mute || P.list[P.i], at: P.cut / (t.length || 1), long: 1e9, going: false, loose: ((this.sayLength(t) / this.pace) * 1000) / P.rate || 1 }; } // 系统的声音让开了：停在半句，照样能挑从哪个字接着念
    return P.state === "loading" ? { hold: true, wait: !P.breath } : { hold: true };
  },
  // 从这一句的几成接着念。lead：点的那个字，和它后面的几个
  seek(id, f, lead = "") {
    if (id?.seek) return id.seek(Math.max(0, Math.min(0.995, f)));
    const T = this.talks.get(id), P = this.player, on = !T?.ac && P?.itemID === id, still = on && P.state === "paused", text = () => this.spoken(P.list[P.i].s, P.d.gloss);
    if (on && ((P.say && P.guess) || (still && P.cut != null && !P.audio))) {
      const cut = this.cutAt(text(), f, lead);
      if (!still) return void this.jump(P.i, 0, false, cut);
      Object.assign(P, { cut, next: null }); // 停着：先不出声，按播放再从这里开口
      if (P.tick) P.tick.n = (cut / text().length) * P.span;
      return this.ripples();
    }
    const V = T?.ac && T.stage === "say" ? this.voicing : null, x = V || (P?.itemID === id && P.audio && P.said ? { a: P.audio, to: P.to } : null);
    const t = x?.to ? x.to(Math.max(0, Math.min(0.995, f))) : NaN;
    if (!Number.isFinite(t)) return; // 刚要开口，还不知道多长
    x.a.currentTime = t;
    if (still && P.next != null) Object.assign(P, { cut: this.cutAt(text(), f, lead), next: null }); // 这一句刚念完就停了，又往回拖：接着念还是这一句
    this.ripples(); // 播放台和字幕条各有一条，拖了这一条，那一条也跟上
  },
  /* 系统自带的声音不能往前往后拖，只能从半句重新开口：从第几个字母起。
     念的和写的不全一样（数字、符号念成了字），先在附近找那几个字；找不到就估，英文退到一个词的开头 */
  cutAt(text, f, lead = "") {
    const near = Math.max(0, Math.min(text.length - 3, Math.round(f * text.length))), key = lead.trim(); // 拖到最末尾：也留两三个字念
    for (let n = key.length; n > 0; n -= n > 4 ? 2 : 1) {
      const at = [], bit = key.slice(0, n);
      for (let k = text.indexOf(bit); k >= 0; k = text.indexOf(bit, k + 1)) at.push(k);
      const got = at.sort((a, b) => Math.abs(a - near) - Math.abs(b - near))[0];
      if (got !== undefined && Math.abs(got - near) <= n * 6) return got; // 找得越短，越要离得近才算
    }
    return this.english(text) ? text.lastIndexOf(" ", near) + 1 : near;
  },
  // 有变化：眼前的画面都动起来
  ripples() {
    for (const b of this.bodies) b._rl?.stage?.wake();
    this.beam?.stage?.wake();
  },
});

/* 动效档位跟着卡片所在窗口。切到克制或关闭时，正在播放的动作也一并结束。 */
var RCMotion = (() => {
  const roots = new WeakMap();
  const pref = "extensions.zotero.readingcard.motion";
  const normalize = (v) => ["subtle", "off"].includes(v) ? v : "rich";
  const get = () => normalize(ReadingCard.pref("motion", "rich"));
  const set = (v) => ReadingCard.setPref("motion", normalize(v));
  const spring = "linear(0, .38 14%, .82 32%, 1.04 52%, 1.015 72%, 1)";
  // 和 base.css 的 --rc-out、--rc-move 是同一对：出现和离开用前一条，整块的移动、长高变矮用后一条
  const enter = "cubic-bezier(.16,1,.3,1)";
  const standard = "cubic-bezier(.32,.72,0,1)";
  const span = (el) => el.ownerDocument.createElementNS("http://www.w3.org/1999/xhtml", "span");

  function cancel(state) {
    for (const animation of state.animations) animation.cancel();
    state.animations.clear();
  }
  function detach(root) {
    const state = roots.get(root);
    if (!state) return;
    Services.prefs.removeObserver(pref, state);
    state.media.removeEventListener("change", state.observe);
    root.ownerDocument.removeEventListener?.("visibilitychange", state.visibility);
    state.observer?.disconnect();
    state.stopOrb?.();
    cancel(state);
    roots.delete(root);
  }
  function attach(root, onChange) {
    detach(root);
    const media = root.ownerDocument.defaultView.matchMedia("(prefers-reduced-motion: reduce)");
    const state = {
      media,
      animations: new Set(),
      visibility() {
        if (root.ownerDocument.hidden) { root.setAttribute("data-rc-hidden", ""); cancel(state); } // 看不见时直接到位，回来不补放半截
        else root.removeAttribute?.("data-rc-hidden");
      },
      observe() {
        const wanted = get(), mode = media.matches && wanted !== "off" ? "subtle" : wanted;
        if (state.mode !== mode) cancel(state);
        state.mode = mode;
        root.setAttribute("data-rc-motion", mode);
        state.refreshOrb?.();
        if (onChange) onChange();
      },
    };
    roots.set(root, state);
    root.ownerDocument.addEventListener?.("visibilitychange", state.visibility);
    state.visibility();
    Services.prefs.addObserver(pref, state);
    media.addEventListener("change", state.observe);
    state.observe();
  }
  // 所有长时间循环共用视图的可见性观察器。脱离文档的回合不再保留。
  function watch(el) {
    const root = el.closest("[data-rc-motion]"), s = roots.get(root);
    const IO = el.ownerDocument.defaultView.IntersectionObserver;
    if (!s || !IO) return;
    s.observer ||= new IO((entries, observer) => {
      for (const { target, isIntersecting } of entries) {
        target.setAttribute("data-rc-visible", isIntersecting && target.isConnected ? "1" : "0");
        // 换标签时整张卡会暂离文档。随根一起回来的坞、滑块仍要能恢复。
        if (!target.isConnected && target.closest("[data-rc-motion]") !== root) observer.unobserve(target);
      }
    });
    s.observer.observe(el);
  }
  // 标签切换不一定触发可见性变化。已有的 tab 通知和窗口重新获焦都重查一次。
  function rebindOrb(root) {
    roots.get(root)?.mouse?.bind();
  }
  function trackWindows(win, move) {
    const targets = new Set(), waiting = new WeakSet();
    // 即使阅读器拦住鼠标事件，Gecko 的系统事件组仍能收到。只观察，不取消事件。
    const capture = { capture: true, mozSystemGroup: true };
    let shell, watcher;
    function after(promise) {
      if (!promise || waiting.has(promise)) return;
      waiting.add(promise);
      promise.then(() => { if (targets.has(win)) bind(); }, () => {});
    }
    function unbind(w) {
      targets.delete(w);
      if (w === shell) {
        watcher?.disconnect();
        shell = watcher = null;
      }
      try {
        w.removeEventListener("pointermove", move, capture);
        w.removeEventListener("mousemove", move, capture);
        w.removeEventListener("load", load, true);
        if (w === win) w.removeEventListener("focus", bind);
        else w.removeEventListener("unload", unload);
      } catch (e) {} // 阅读器 iframe 已销毁
    }
    function unload(e) {
      unbind(e.currentTarget);
    }
    function load(e) {
      if (["iframe", "browser"].includes(e.target.localName)) bind();
    }
    function bind() {
      const windows = new Set([win]);
      watcher?.disconnect();
      try {
        const reader = win.Zotero_Tabs && Zotero.Reader.getByTabID(win.Zotero_Tabs.selectedID);
        if (reader) {
          after(reader._initPromise);
          const r = reader._internalReader, main = r?._primaryView, split = r?._secondaryView;
          const primary = main?._iframeWindow, secondary = split?._iframeWindow;
          shell = reader._iframeWindow || reader._iframe?.contentWindow;
          if (shell && !shell.closed) {
            windows.add(shell);
            if (shell.document) {
              // PDF 重载可能只换内部窗口，分屏还会先插入 iframe 再建副视图。
              for (const frame of shell.document.querySelectorAll?.("iframe") || []) {
                if (frame.contentWindow) windows.add(frame.contentWindow);
              }
              watcher = new win.MutationObserver(() => {
                if (!targets.has(win)) return;
                try {
                  if (r !== reader._internalReader || main !== r?._primaryView || split !== r?._secondaryView ||
                      primary !== main?._iframeWindow || secondary !== split?._iframeWindow) bind();
                } catch (e) { bind(); } // 旧视图已销毁
              });
              watcher.observe(shell.document, { childList: true, subtree: true });
            }
          }
          after(main?.initializedPromise);
          after(split?.initializedPromise);
          for (const w of [primary, secondary]) if (w && !w.closed) windows.add(w);
        }
      } catch (e) {} // 没有阅读器内部字段时仍跟随主窗口
      for (const w of targets) if (!windows.has(w)) unbind(w);
      for (const w of windows) {
        // 同一个 WindowProxy 换文档后也要重新挂。相同回调和捕获标记不会重复登记。
        try {
          targets.add(w);
          w.addEventListener("pointermove", move, capture);
          w.addEventListener("mousemove", move, capture);
          w.addEventListener("load", load, true);
          if (w === win) w.addEventListener("focus", bind);
          else w.addEventListener("unload", unload);
        } catch (e) { unbind(w); } // 这一帧里关掉了分屏
      }
    }
    bind();
    return { bind, stop() { for (const w of targets) unbind(w); } };
  }
  // 丰富档、看得见的时候小球才流动，空闲时眼睛跟着鼠标（眨眼写在 orb.css 里）。设置预览与坞共用。
  function watchOrb(root, orb, ball = orb, ask) {
    const state = roots.get(root);
    const doc = root.ownerDocument, win = doc.defaultView;
    const prefs = ["extensions.zotero.readingcard.orb.", "extensions.zotero.readingcard.accent"];
    let active, frame, pointer, options;
    function look(x = 0, y = 0) {
      orb.style.setProperty("--look-x", x + "px");
      orb.style.setProperty("--look-y", y + "px");
    }
    function aim() {
      frame = null;
      const r = ball.getBoundingClientRect();
      let x, y;
      if (ask && doc.activeElement === ask) {
        const box = ask.getBoundingClientRect();
        x = box.left + box.width / 2;
        y = box.top + box.height / 2;
      } else if (pointer) {
        ({ x, y } = pointer);
        if (pointer.screen) {
          x -= win.mozInnerScreenX;
          y -= win.mozInnerScreenY;
        }
        pointer = null;
      } else return look();
      const dx = x - r.left - r.width / 2, dy = y - r.top - r.height / 2;
      const scale = .1 * r.width / Math.max(r.width, Math.hypot(dx, dy), 1);
      look(dx * scale, dy * scale);
    }
    function queueAim() {
      if (frame == null) frame = win.requestAnimationFrame(aim);
    }
    function orbMove(e) {
      if (!options.follow || (ask && doc.activeElement === ask)) return;
      // 阅读器重开时，首个事件的 screen 坐标可能少算整个 PDF 窗口的偏移。
      // 用产生事件的文档而非接收监听的窗口定位，跨帧只保留数字。
      const source = e.view || e.target?.ownerDocument?.defaultView;
      const w = source || e.currentTarget;
      if (w === win) pointer = { x: e.clientX, y: e.clientY };
      else if (source && Number.isFinite(w.mozInnerScreenX) && Number.isFinite(w.mozInnerScreenY))
        pointer = { x: w.mozInnerScreenX + e.clientX, y: w.mozInnerScreenY + e.clientY, screen: true };
      else if (Number.isFinite(e.screenX) && Number.isFinite(e.screenY)) pointer = { x: e.screenX, y: e.screenY, screen: true };
      else pointer = {
        x: e.clientX + (w.mozInnerScreenX - win.mozInnerScreenX || 0),
        y: e.clientY + (w.mozInnerScreenY - win.mozInnerScreenY || 0),
      };
      queueAim();
    }
    function pause() {
      active = false;
      state.mouse?.stop();
      state.mouse = null;
      if (frame != null) win.cancelAnimationFrame(frame);
      pointer = frame = null;
      ask?.removeEventListener("focus", queueAim);
      ask?.removeEventListener("blur", queueAim);
      look();
    }
    function refresh() {
      const last = options;
      options = RCTheme.orbOptions();
      const changed = !last || last.choice !== options.choice || last.colors.join() !== options.colors.join();
      if (changed) RCTheme.paintOrb(orb, options);
      const visible = state.mode === "rich" && !doc.hidden && orb.isConnected && orb.dataset.rcVisible === "1";
      orb.dataset.rcFlow = visible && orb.dataset.state !== "offline" ? "running" : "paused";
      const run = visible && orb.dataset.state === "idle" && !orb.matches(".celebrate,.drawing,.connected");
      if (run === active && last?.follow === options.follow) return;
      pause();
      if (!run) return;
      active = true;
      state.mouse = trackWindows(win, orbMove);
      if (options.follow && ask) {
        ask.addEventListener("focus", queueAim);
        ask.addEventListener("blur", queueAim);
        if (doc.activeElement === ask) queueAim();
      }
    }
    const onUnload = () => {
      RCTheme.detach(root);
      detach(root);
    };
    const changes = new win.MutationObserver(refresh);
    changes.observe(orb, { attributes: true, attributeFilter: ["class", "data-state", "data-rc-visible"] });
    state.refreshOrb = refresh;
    state.stopOrb = () => {
      orb.dataset.rcFlow = "paused";
      pause();
      changes.disconnect();
      doc.removeEventListener("visibilitychange", refresh);
      win.removeEventListener("unload", onUnload);
      for (const key of prefs) Services.prefs.removeObserver(key, state);
    };
    doc.addEventListener("visibilitychange", refresh);
    win.addEventListener("unload", onUnload);
    for (const key of prefs) Services.prefs.addObserver(key, state);
    watch(orb);
    refresh();
  }
  function active(el) {
    const s = roots.get(el.closest("[data-rc-motion]"));
    return s && s.mode !== "off" && el.animate ? s : null;
  }
  function play(s, el, frames, duration, easing, done, options) {
    const a = el.animate(frames, { duration, easing, ...options });
    s.animations.add(a);
    a.onfinish = a.oncancel = () => {
      s.animations.delete(a);
      if (done) done();
    };
    return a;
  }
  const fade = (s, el) => play(s, el, [{ opacity: 0 }, { opacity: 1 }], 120, enter);
  // 对话页共用同一档位。取消时也清掉临时的文字和高度。
  function animate(el, frames, duration, easing = standard, options, done) {
    const s = active(el);
    if (!s || el.ownerDocument.hidden) return;
    if (s.mode === "subtle") {
      const out = frames.at(-1).opacity === 0;
      return play(s, el, [{ opacity: out ? 1 : 0 }, { opacity: out ? 0 : 1 }], 120, enter, done);
    }
    return play(s, el, frames, duration, easing, done, options);
  }

  // 只在自然进位时动后几位。旧字由伪元素绘制，不占宽度，也不混入计时文字。
  function minute(el, next) {
    const old = el.textContent, s = active(el);
    if (!s || !old || old === next) {
      el.textContent = next;
      return;
    }
    let i = 0;
    while (old[i] === next[i]) i++;
    const current = span(el);
    current.textContent = next.slice(i);
    el.textContent = next.slice(0, i);
    el.append(current);
    const from = { opacity: .78 };
    if (s.mode === "rich") {
      from.transform = "translateY(.11em)";
      if (old.length === next.length) {
        const prev = span(el);
        prev.setAttribute("data-rc-prev", old.slice(i));
        prev.setAttribute("aria-hidden", "true");
        el.append(prev);
        play(s, prev, [{ opacity: .22 }, { opacity: 0, transform: "translateY(-.1em)" }], 80, standard, () => prev.remove());
      }
    }
    play(s, current, [from, { opacity: 1 }], s.mode === "rich" ? 160 : 120, standard, () => {
      if (current.parentNode === el) el.textContent = next;
    });
  }
  function brighten(el) {
    const s = active(el);
    if (s) play(s, el, [{ opacity: .78 }, { opacity: 1 }], 120, standard);
  }
  // 先记下原位置，再改布局，最后传入原来的 getBoundingClientRect()。
  function flip(el, before, duration = 320, easing = spring) {
    const s = active(el);
    if (!s) return;
    if (s.mode === "subtle") return fade(s, el);
    const after = el.getBoundingClientRect();
    if (!after.width || !after.height) return;
    const dx = before.left - after.left + (before.width - after.width) / 2;
    const dy = before.top - after.top + (before.height - after.height) / 2;
    const from = "translate(" + dx + "px," + dy + "px) scale(" + before.width / after.width + "," + before.height / after.height + ")";
    return play(s, el, [{ transform: from }, { transform: "none" }], duration, easing);
  }

  /* ---- 离开 ----
     原件照常立刻藏起来或者拆掉，别处的代码和读屏软件看到的都是“已经没了”；另留一个影子，把最后一下做完。
     在藏之前调用。离开比出现快，不和下一步抢 */
  const ghosts = new WeakMap();
  const drop = (el) => { ghosts.get(el)?.remove(); ghosts.delete(el); };
  function ghost(s, el, frames, duration, easing) {
    const g = el.cloneNode(true);
    drop(el);
    for (const n of [g, ...g.querySelectorAll("[id], [name], [data-rc-busy]")]) for (const k of ["id", "name", "data-rc-busy"]) n.removeAttribute(k); // 影子不算“还没保存”，也不和原件的单选抢
    // 影子里的输入框和小图照原样画。密钥不抄，只画一样多的点
    const now = el.querySelectorAll("input, textarea, select, canvas");
    g.querySelectorAll("input, textarea, select, canvas").forEach((x, i) => {
      if (x.localName === "canvas") now[i].width && now[i].height && x.getContext("2d").drawImage(now[i], 0, 0);
      else x.value = x.type === "password" ? "x".repeat(now[i].value.length) : now[i].value;
    });
    g.inert = true;
    g.setAttribute("aria-hidden", "true");
    g.classList.add("rc-leaving");
    el.after(g);
    g.scrollTop = el.scrollTop;
    ghosts.set(el, g);
    play(s, g, frames, duration, easing, () => g.remove(), { fill: "forwards" }); // 正忙的时候晚拿掉一会儿，也停在看不见的样子
  }
  const shown = (el) => !el.ownerDocument.hidden && !!el.offsetHeight;
  function leave(el, y = 4) {
    const s = active(el);
    if (!s || !shown(el)) return;
    if (s.mode === "subtle") return ghost(s, el, [{ opacity: 1 }, { opacity: 0 }], 120, enter);
    ghost(s, el, [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(" + y + "px) scale(.985)" }], 160, enter);
  }
  /* ---- 长高、变矮 ----
     一块东西出现或收起，下面的内容跟着让开或补上，不跳一下。字一直按原来的宽排，只是露出多少，所以不会重新折行。
     克制档不动高矮，直接到位 */
  const EDGES = ["paddingTop", "paddingBottom", "marginTop", "marginBottom", "borderTopWidth", "borderBottomWidth"];
  const flat = { height: "0px", minHeight: "0px", opacity: 0, overflow: "clip", ...Object.fromEntries(EDGES.map((k) => [k, "0px"])) };
  function tall(el) {
    const c = el.ownerDocument.defaultView.getComputedStyle(el);
    return { height: el.offsetHeight + "px", minHeight: "0px", opacity: +c.opacity, overflow: "clip", ...Object.fromEntries(EDGES.map((k) => [k, c[k]])) };
  }
  const rich = (el) => { const s = active(el); return s?.mode === "rich" && shown(el) ? s : null; };
  function unfold(el, done, place) { // 露出来以后调用。收到一半又打开，从那一半接着长。place：影子清掉以后先摆位置，回 false 就不长了
    const s = rich(el), g = ghosts.get(el), from = s && g?.isConnected ? tall(g) : flat;
    drop(el);
    if (place?.() === false) return;
    if (s) return play(s, el, [from, tall(el)], 240, standard, done);
    done?.();
  }
  function fold(el) { // 藏起来以前调用
    const s = rich(el);
    if (s) ghost(s, el, [tall(el), flat], 200, standard);
  }
  // 按摊开、收起都走完以后的样子量：把正在走的拨到头，量完马上拨回去，中间不画出来
  function settled(root, measure) {
    const run = (root.getAnimations?.({ subtree: true }) || []).filter((a) => a.playState === "running" && a.effect?.getKeyframes().some((k) => "height" in k)), at = run.map((a) => a.currentTime);
    for (const a of run) a.currentTime = a.effect.getComputedTiming().endTime;
    try { return measure(); } finally { run.forEach((a, i) => { a.currentTime = at[i]; }); }
  }
  // 换了里面的内容：整块的高度慢慢过去。上一次还没走完：从这会儿的高度接着走，先撤掉它，才量得到新的高度
  const sizing = new WeakMap();
  function resize(el, change, duration = 320) {
    const s = rich(el), a = s && el.offsetHeight;
    sizing.get(el)?.cancel();
    change();
    const b = s && el.offsetHeight;
    if (a && b && a !== b) return sizing.set(el, play(s, el, [{ height: a + "px", overflowY: "clip" }, { height: b + "px", overflowY: "clip" }], duration, standard)).get(el);
  }
  // 滑块按格数定位，没挂到页面或字号变了也不用量。位移交给 CSS，连点时从半路转向。
  function segment(seg, selected) {
    if (!seg._slab) {
      const slab = seg._slab = span(seg);
      slab.className = "rc-seg2-slab";
      slab.setAttribute("aria-hidden", "true");
      seg.append(slab);
      // 设置页先画选项再挂动效，读图也先画表再挂到卡上。
      seg.ownerDocument.defaultView.requestAnimationFrame?.(() => watch(seg));
    }
    const slab = seg._slab, at = [...seg.children].indexOf(selected), prev = slab._at;
    if (prev === at) return;
    slab._at = at;
    slab.style.setProperty("--seg-at", at);
    if (prev == null || seg.ownerDocument.hidden || seg.getAttribute("data-rc-visible") === "0") return;
    const s = active(slab);
    if (!s) return;
    if (s.mode === "subtle") return fade(s, slab);
    return play(s, slab, [{ transform: "none" }, { transform: "scaleX(1.06)", offset: .4 }, { transform: "none" }], 240, "ease-in-out");
  }
  function burst(el) {
    const s = active(el);
    if (!s || s.mode !== "rich") return;
    const layer = span(el);
    layer.setAttribute("aria-hidden", "true");
    layer.style.cssText = "position:absolute;top:0;left:0;width:0;height:0;pointer-events:none";
    el.append(layer);
    const b = el.getBoundingClientRect(), p = layer.getBoundingClientRect();
    layer.style.left = b.left + b.width / 2 - p.left + "px";
    layer.style.top = b.top + b.height / 2 - p.top + "px";
    let remaining = 6;
    for (let i = 0; i < 6; i++) {
      const dot = span(el);
      dot.style.cssText = "position:absolute;left:-2px;top:-2px;width:4px;height:4px;border-radius:50%;background:var(--rc-ok)";
      layer.append(dot);
      const rotate = "rotate(" + i * 60 + "deg) ";
      play(s, dot, [
        { transform: rotate + "translateX(.4em)", opacity: 1 },
        { transform: rotate + "translateX(1.4em) scale(.4)", opacity: 0 },
      ], 320, enter, () => {
        if (!--remaining) layer.remove();
      });
    }
  }
  function wipe(el) {
    const s = active(el);
    if (!s) return;
    if (s.mode === "subtle") return fade(s, el);
    return play(s, el, [
      { opacity: 0, transform: "translateY(3px)" },
      { opacity: 1, transform: "translateY(0)" },
    ], 200, enter);
  }
  function pulse(el) {
    const s = active(el);
    if (!s) return;
    if (s.mode === "subtle") return fade(s, el);
    return play(s, el, [{ transform: "scale(.95)" }, { transform: "scale(1.06)" }, { transform: "none" }], 240, standard);
  }
  // 换一问：每一问从原来的地方滑过去，题目的字跟着长大或缩小，新露出来的几行淡入。连点时从头接上
  function questions(view, update) {
    const s = active(view.list);
    if (!s || s.mode === "subtle") return update();
    const size = (el) => parseFloat(el.ownerDocument.defaultView.getComputedStyle(el).fontSize);
    const inset = (title, box) => (title ? title.getBoundingClientRect().top - box.top : 0); // 题目离这一块的上沿多远：白卡里多一行“第 5 问”
    const parts = [...view.list.children]; // 题目下面的“没懂的地方”“去第二遍”跟着一起移
    for (let n = view.list.nextElementSibling; n && !n.classList.contains("rc-dock-wrap"); n = n.nextElementSibling) parts.push(n);
    const rows = parts.map((el) => {
      const title = el.parentNode === view.list ? el.querySelector(".rc-title") : null, rect = el.getBoundingClientRect();
      const before = { el, title, rect, at: inset(title, rect), size: title && size(title), on: el.classList.contains("active") };
      for (const a of [...el.getAnimations(), ...(title?.getAnimations() || [])]) if (s.animations.has(a)) a.cancel();
      return before;
    });
    update();
    const from = rows.find((b) => b.on && b.rect.height), to = rows.find((b) => !b.on && b.el.classList.contains("active"));
    if (from && to && from !== to) stage(s, view.list, from.rect, to);
    const boxes = rows.map((b) => { const box = b.el.getBoundingClientRect(); return { box, at: inset(b.title, box) }; }); // 先一次量完再动，量到的都是停下来的位置
    rows.forEach((b, i) => {
      const { box, at } = boxes[i], dy = b.rect.top - box.top;
      if (b.rect.height && box.height && Math.abs(dy) >= 1) play(s, b.el, [{ transform: "translateY(" + dy + "px)" }, { transform: "none" }], 320, standard);
      if (!b.title) return;
      const now = size(b.title);
      if (now && b.size && now !== b.size) play(s, b.title, [{ transform: "translateY(" + (b.at - at) + "px) scale(" + b.size / now + ")" }, { transform: "none" }], 320, standard);
      if (b.on || !b.el.classList.contains("active")) return;
      for (const el of b.el.querySelectorAll(".rc-qs, .rc-lab, .rc-figs, .rc-mine, .rc-answer, .rc-stitch, .rc-notes, .rc-chips, .rc-qfoot, .rc-hint, .rc-eg, .rc-srcbox, .rc-guess, .rc-topicline"))
        if (el.offsetHeight) play(s, el, [{ opacity: 0 }, { opacity: 1 }], 240, enter, null, { delay: 60, fill: "backwards" });
    });
  }
  // 白卡从上一题滑到这一题。题目那一块自己也在移，所以从它的旧位置算起；滑的时候在别的题的字下面走
  function stage(s, list, was, to) {
    const now = to.el.getBoundingClientRect();
    if (!now.height) return;
    const top = was.top - (to.rect.height ? to.rect.top : now.top), bottom = now.height - top - was.height;
    list.setAttribute("data-glide", "");
    list._glide?.cancel();
    const a = (list._glide = play(s, to.el, [{ top: top + "px", bottom: bottom + "px" }, { top: "0px", bottom: "0px" }], 320, standard, () => {
      if (list._glide !== a) return;
      list._glide = null;
      list.removeAttribute("data-glide");
    }, { pseudoElement: "::before" }));
  }
  // 引线：从批改的词开始，一笔画到页边那条批注
  function draw(path) {
    const s = active(path);
    if (!s || s.mode !== "rich") return;
    return play(s, path, [{ strokeDasharray: "1 1", strokeDashoffset: 1 }, { strokeDasharray: "1 1", strokeDashoffset: 0 }], 420, standard, null, { delay: 160, fill: "backwards" });
  }
  return { get, set, attach, detach, animate, flip, leave, drop, unfold, fold, settled, resize, standard, segment, minute, brighten, burst, wipe, pulse, draw, watch, watchOrb, rebindOrb, questions };
})();

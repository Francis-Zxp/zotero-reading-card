/* 动效档位跟着卡片所在窗口。切到克制或关闭时，正在播放的动作也一并结束。 */
var RCMotion = (() => {
  const roots = new WeakMap();
  const pref = "extensions.zotero.readingcard.motion";
  const normalize = (v) => ["subtle", "off"].includes(v) ? v : "rich";
  const get = () => normalize(ReadingCard.pref("motion", "rich"));
  const set = (v) => ReadingCard.setPref("motion", normalize(v));
  const spring = "linear(0, .38 14%, .82 32%, 1.04 52%, 1.015 72%, 1)";
  const enter = "cubic-bezier(.05,.7,.1,1)";
  const standard = "cubic-bezier(.2,0,0,1)";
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
      observe() {
        const mode = media.matches ? "off" : get();
        if (state.mode !== mode) cancel(state);
        state.mode = mode;
        root.setAttribute("data-rc-motion", mode);
        state.refreshOrb?.();
        if (onChange) onChange();
      },
    };
    roots.set(root, state);
    Services.prefs.addObserver(pref, state);
    media.addEventListener("change", state.observe);
    state.observe();
  }
  // 所有长时间循环共用视图的可见性观察器。脱离文档的回合不再保留。
  function watch(el) {
    const s = roots.get(el.closest("[data-rc-motion]"));
    const IO = el.ownerDocument.defaultView.IntersectionObserver;
    if (!s || !IO) return;
    s.observer ||= new IO((entries, observer) => {
      for (const { target, isIntersecting } of entries) {
        target.setAttribute("data-rc-visible", isIntersecting && target.isConnected ? "1" : "0");
        // 换标签页时整张卡可能暂离文档。小球随根节点复用，到 detach 时才取消观察。
        if (!target.isConnected && target !== s.orb) observer.unobserve(target);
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
  // 丰富档可见时流光，空闲时再跟随和眨眼。设置预览与坞共用。
  function watchOrb(root, orb, ball = orb, ask) {
    const state = roots.get(root);
    const doc = root.ownerDocument, win = doc.defaultView, eyes = orb.querySelector(".rc-eyes");
    const prefs = ["extensions.zotero.readingcard.orb.", "extensions.zotero.readingcard.accent"];
    let active, frame, pointer, lastMove = 0, blink, options;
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
      const scale = .08 * r.width / Math.max(r.width, Math.hypot(dx, dy), 1);
      look(dx * scale, dy * scale);
    }
    function queueAim() {
      if (frame == null) frame = win.requestAnimationFrame(aim);
    }
    function orbMove(e) {
      lastMove = Date.now();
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
    function nextBlink() {
      blink = win.setTimeout(() => {
        if (Date.now() - lastMove >= 3000 && (!ask || doc.activeElement !== ask))
          play(state, eyes, [{ scale: "1 1" }, { scale: "1 .12" }, { scale: "1 1" }], 200, standard);
        nextBlink();
      }, 4000 + Math.random() * 4000);
    }
    function pause() {
      active = false;
      state.mouse?.stop();
      state.mouse = null;
      win.clearTimeout(blink);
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
      orb.dataset.rcFlow = visible && !["offline", "error"].includes(orb.dataset.state) ? "running" : "paused";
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
      nextBlink();
    }
    const onUnload = () => {
      RCTheme.detach(root);
      detach(root);
    };
    const changes = new win.MutationObserver(refresh);
    changes.observe(orb, { attributes: true, attributeFilter: ["class", "data-state", "data-rc-visible"] });
    state.orb = orb;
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
  // 反向操作从当前裁切位置接续。外壳 120 ms 达到全宽，右端按钮这时才淡入。
  function foldDock(view, next) {
    const s = active(view.dock);
    if (!s || s.mode !== "rich") return;
    const close = next === "typing";
    const open = view.dock.dataset.state === "typing" && ["ask", "ready", "offline", "full"].includes(next);
    const full = "inset(0 round 1.57em)";
    const start = (open || close) && view.doc.defaultView.getComputedStyle(view.dock).clipPath;
    for (const a of view._dockMotion || []) if (s.animations.has(a)) a.cancel();
    if (!open && !close) return;
    const from = { clipPath: start === "none" ? full : start, easing: standard };
    const frames = close ? [from, { clipPath: "var(--rc-orb-clip)" }]
      : [from, { clipPath: "inset(0 round 1.285em)", offset: .75 }, { clipPath: full }];
    const group = view._dockMotion = [play(s, view.dock, frames, close ? 200 : 160, "linear")];
    if (close) return;
    const controls = next === "ask" ? view.compose.children : view.dockCheck.children;
    for (const el of controls) {
      if (el.hidden) continue;
      const left = el === view.dockCheck._label;
      group.push(play(s, el, [{ opacity: 0 }, { opacity: 1 }], left ? 100 : 80, standard, null,
        { delay: left ? 60 : 120, fill: "backwards" }));
    }
  }
  // 数字和右侧说明共用缓动，进度线只在新的头部范围内变亮。
  function header(view, before, notesLeft, compact) {
    const s = active(view.clock);
    if (!s) return;
    const after = view.clock.getBoundingClientRect();
    const rich = s.mode === "rich";
    if (rich && before.width && after.width) {
      const transform = "translate(" + (before.left - after.left) + "px," + (before.top - after.top) + "px) scale(" + before.width / after.width + ")";
      const shift = notesLeft - view.goalText.getBoundingClientRect().left;
      play(s, view.clock, [{ transform }, { transform: "none" }], 200, standard);
      play(s, view.goalText, [{ transform: "translateX(" + shift + "px)" }, { transform: "none" }], 200, standard);
    }
    play(s, view.track, [{ opacity: .4 }, { opacity: 1 }], rich ? 200 : 120, standard);
    play(s, view.seg, [{ opacity: 0 }, { opacity: 1 }], rich && !compact ? 200 : 120, standard, null,
      { delay: rich && compact ? 80 : 0, fill: "backwards" });
  }
  // 两段线从各自的外端伸缩，刻度和线头按同一缓动水平移动。
  function progress(view, update) {
    const s = active(view.track);
    if (!s || s.mode !== "rich" || !view.bar.classList.contains("in-view")) return update();
    const before = [view.line, view.overSeg, view.tickMark, view.dot].map(el => [el, el.getBoundingClientRect()]);
    for (const [el] of before) for (const a of el.getAnimations()) if (s.animations.has(a)) a.cancel();
    update();
    for (const [el, from] of before) {
      const to = el.getBoundingClientRect();
      if (!from.width || !to.width || (from.width === to.width && from.left === to.left)) continue;
      const transform = el === view.line || el === view.overSeg
        ? "scaleX(" + from.width / to.width + ")" : "translateX(" + (from.left - to.left) + "px)";
      play(s, el, [{ transform }, { transform: "none" }], 320, standard);
    }
  }

  // 先记下原位置，再改布局，最后传入原来的 getBoundingClientRect()。
  function flip(el, before) {
    const s = active(el);
    if (!s) return;
    if (s.mode === "subtle") return fade(s, el);
    const after = el.getBoundingClientRect();
    if (!after.width || !after.height) return;
    const dx = before.left - after.left + (before.width - after.width) / 2;
    const dy = before.top - after.top + (before.height - after.height) / 2;
    const from = "translate(" + dx + "px," + dy + "px) scale(" + before.width / after.width + "," + before.height / after.height + ")";
    return play(s, el, [{ transform: from }, { transform: "none" }], 320, spring);
  }
  // 数字容器只放文字。换档、连跳或动画结束后，只留下最新值。
  function roll(el, value) {
    const next = String(value);
    const old = el.firstElementChild?.getAttribute("data-rc-roll") ?? el.textContent;
    if (old === next) return;
    el.textContent = next;
    const s = active(el);
    if (!s || !old) return;
    if (s.mode === "subtle") return fade(s, el);
    const wrap = span(el), outgoing = span(el), incoming = span(el);
    wrap.setAttribute("data-rc-roll", next);
    wrap.style.cssText = "display:inline-block;position:relative;overflow:hidden;vertical-align:bottom";
    outgoing.style.cssText = "position:absolute;inset:0";
    outgoing.setAttribute("aria-hidden", "true");
    outgoing.textContent = old;
    incoming.style.display = "block";
    incoming.textContent = next;
    wrap.append(outgoing, incoming);
    el.replaceChildren(wrap);
    play(s, outgoing, [{ transform: "translateY(0)" }, { transform: "translateY(-100%)" }], 320, spring);
    return play(s, incoming, [{ transform: "translateY(100%)" }, { transform: "translateY(0)" }], 320, spring, () => {
      if (wrap.parentNode === el) el.textContent = next;
    });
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
    const green = el.ownerDocument.defaultView.matchMedia("(prefers-color-scheme: dark)").matches ? "#4ADE80" : "#16A34A";
    let remaining = 6;
    for (let i = 0; i < 6; i++) {
      const dot = span(el);
      dot.style.cssText = "position:absolute;left:-2px;top:-2px;width:4px;height:4px;border-radius:50%;background:" + green;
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
      { opacity: 0, transform: "translateY(3px)", clipPath: "inset(0 100% 0 0)" },
      { opacity: 1, transform: "translateY(0)", clipPath: "inset(0)" },
    ], 200, enter);
  }
  function pulse(el) {
    const s = active(el);
    if (!s) return;
    if (s.mode === "subtle") return fade(s, el);
    return play(s, el, [{ transform: "scale(.94)" }, { transform: "scale(1.14)" }, { transform: "none" }], 320, spring);
  }
  // 连点时从当前可见的边界继续。题卡和竖条一起移动，新增正文从下沿展开。
  function questions(view, update) {
    const s = active(view.list);
    if (!s) return update();
    const positions = [...view.list.children].map(el => [el, el.getBoundingClientRect()]);
    for (const [el] of positions) {
      for (const a of el.getAnimations()) if (s.animations.has(a)) a.cancel();
      for (const a of el.querySelector(".rc-stripe")?.getAnimations() || []) if (s.animations.has(a)) a.cancel();
    }
    update();
    for (const [i, [el, rect]] of positions.entries()) {
      if (!rect.height) continue;
      const after = el.getBoundingClientRect();
      const dy = rect.top - after.top;
      const height = Math.max(0, Math.min(rect.height, (positions[i + 1]?.[1].top ?? rect.bottom) - rect.top));
      const grow = after.height - height;
      if (Math.abs(dy) < 1 && grow < 1) continue;
      if (s.mode === "subtle") {
        brighten(el);
        continue;
      }
      const from = { transform: "translateY(" + dy + "px)" }, to = { transform: "none" };
      if (grow >= 1) {
        from.clipPath = "inset(0 0 " + grow + "px 0 round .86em)";
        to.clipPath = "inset(0 round .86em)";
        from.opacity = .84;
        to.opacity = 1;
        const stripe = el.querySelector(".rc-stripe");
        if (stripe?.offsetHeight) {
          const scale = Math.max(0, 1 - grow / stripe.offsetHeight);
          play(s, stripe, [{ transform: "scaleY(" + scale + ")" }, { transform: "none" }], 200, enter);
        }
      }
      play(s, el, [from, to], 200, enter);
    }
  }
  // 切换对话后，面板下方的内容从旧高度回到新位置。只裁切新增部分，不拉伸字和图。
  function chatSwap(view, before) {
    const s = active(view.chat);
    if (!s) return;
    if (s.mode === "subtle") return fade(s, view.chat);
    const dy = before - view.checkRow.offsetHeight;
    const from = { opacity: 0 }, to = { opacity: 1 };
    if (dy < 0) {
      from.clipPath = "inset(0 0 " + -dy + "px 0 round 1.14em)";
      to.clipPath = "inset(0 round 1.14em)";
    }
    play(s, view.chat, [from, to], 200, enter);
    if (!dy) return;
    for (let el = view.checkRow.nextElementSibling; el && el !== view.dockWrap; el = el.nextElementSibling)
      if (el.offsetHeight) play(s, el, [{ transform: "translateY(" + dy + "px)" }, { transform: "none" }], 200, enter);
  }
  return { get, set, attach, detach, flip, roll, minute, brighten, header, progress, foldDock, burst, wipe, pulse, watch, watchOrb, rebindOrb, questions, chatSwap };
})();

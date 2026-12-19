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
        if (!target.isConnected) observer.unobserve(target);
      }
    });
    s.observer.observe(el);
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
  return { get, set, attach, detach, flip, roll, minute, brighten, header, progress, foldDock, burst, wipe, pulse, watch, questions };
})();

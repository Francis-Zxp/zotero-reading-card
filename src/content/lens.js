/* 只折弯浮层下面的纸，字、图标和热区仍在原处。 */
var RCLens = (() => {
  const maps = new Map();
  let serial = 0;

  // 圆角矩形到边缘的距离和法线。只算外圈，中心的红绿都为 128。
  function map(doc, key, w, h, r, edge) {
    if (maps.has(key)) return maps.get(key);
    const canvas = doc.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
    canvas.width = w;
    canvas.height = h;
    const g = canvas.getContext("2d"), pixels = g.createImageData(w, h);
    for (let y = 0; y < h; y++) {
      const dy = y + .5 - h / 2, b = Math.abs(dy) - h / 2 + r;
      for (let x = 0; x < w; x++) {
        const dx = x + .5 - w / 2, a = Math.abs(dx) - w / 2 + r;
        const i = (y * w + x) * 4;
        let u = 0, v = 0;
        if (Math.max(a, b) > -edge) {
          const round = a > 0 && b > 0, length = round ? Math.hypot(a, b) : Math.max(a, b);
          const t = Math.max(0, Math.min(1, 1 + (length - r) / edge));
          const bend = 127 * (1 - Math.sqrt(1 - t * t));
          u = Math.sign(dx) * bend * (round ? a / length : +(a > b));
          v = Math.sign(dy) * bend * (round ? b / length : +(b >= a));
        }
        pixels.data[i] = 128 - u;
        pixels.data[i + 1] = 128 - v;
        pixels.data[i + 2] = 128;
        pixels.data[i + 3] = 255;
      }
    }
    g.putImageData(pixels, 0, 0);
    if (maps.size >= 24) maps.delete(maps.keys().next().value);
    const url = canvas.toDataURL();
    maps.set(key, url);
    return url;
  }

  function svg(parent, tag, attrs) {
    const el = parent.ownerDocument.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    parent.append(el);
    return el;
  }
  function filter(defs) {
    const id = "rc-lens-" + ++serial;
    const node = svg(defs, "filter", { id, x: 0, y: 0, filterUnits: "userSpaceOnUse", primitiveUnits: "userSpaceOnUse", "color-interpolation-filters": "sRGB" });
    const image = svg(node, "feImage", { x: 0, y: 0, preserveAspectRatio: "none", result: "map" });
    svg(node, "feGaussianBlur", { in: "SourceGraphic", stdDeviation: .7, result: "soft" });
    const bend = svg(node, "feDisplacementMap", { in: "soft", in2: "map", xChannelSelector: "R", yChannelSelector: "G" });
    return { id, node, image, bend };
  }

  function mount(view) {
    const { root, scroller, doc, paper, top, bar, seg, dockWrap, dockBase, chatWrap, chatSc, readBox } = view;
    const win = doc.defaultView, visible = new Set(), lenses = new Map();
    const defs = svg(root, "svg", { width: 0, height: 0, style: "position:absolute", "aria-hidden": "true" });
    root.setAttribute("data-rc-lens", "");
    let frame, timer, shine;

    function schedule() {
      if (!frame && !doc.hidden && visible.size) frame = win.requestAnimationFrame(paint);
    }
    function remove(el) {
      lenses.get(el)?.node.remove();
      lenses.delete(el);
      el.removeAttribute("data-rc-optic");
      for (const name of ["--rc-sample", "--rc-bend", "--rc-radius", "--rc-pan"]) el.style.removeProperty(name);
    }
    function sample(source, rect) {
      if (!source.hasAttribute("id")) {
        source.setAttribute("id", "rc-source-" + ++serial);
        source.setAttribute("data-rc-source", "");
      }
      const s = source.getBoundingClientRect();
      return "-moz-element(#" + source.getAttribute("id") + ") " + (s.left - rect.left) + "px " + (s.top - rect.top) + "px / " + s.width + "px " + s.height + "px no-repeat";
    }
    function measure(el, sources) {
      const rect = el.getBoundingClientRect(), w = el.clientWidth, h = el.clientHeight;
      if (!w || !h) return;
      const layers = sources.filter(s => s && !s.contains(el)).map(s => sample(s, rect));
      if (!layers.length) return remove(el);
      const radius = win.getComputedStyle(el).borderTopLeftRadius;
      const r = Math.round(Math.min(w / 2, h / 2, radius.endsWith("%") ? w * parseFloat(radius) / 100 : parseFloat(radius)));
      return { el, w, h, r, bg: layers.join(", "), pan: el.scrollTop };
    }
    function update({ el, w, h, r, bg, pan }) {
      const key = w + "-" + h + "-" + r;
      let f = lenses.get(el);
      if (!f) {
        f = filter(defs);
        lenses.set(el, f);
        el.style.setProperty("--rc-bend", "url(#" + f.id + ")");
      }
      if (f.size !== key) {
        f.size = key;
        el.style.setProperty("--rc-radius", r + "px");
        for (const n of [f.image, f.node]) {
          n.setAttribute("width", w);
          n.setAttribute("height", h);
        }
        // 拉宽和输入多行时，先把旧图铺到新边界。停下来再画一次。
        if (f.map && !maps.has(key)) {
          win.clearTimeout(timer);
          timer = win.setTimeout(() => { timer = null; schedule(); }, 110);
        }
      }
      if (f.map !== key && (!f.map || !timer || maps.has(key))) {
        const edge = Math.min(26, Math.max(18, Math.min(w, h) * .4));
        f.image.setAttribute("href", map(doc, key, w, h, r, edge));
        f.bend.setAttribute("scale", edge * 2.8);
        f.map = key;
      }
      if (f.bg !== bg) el.style.setProperty("--rc-sample", f.bg = bg);
      if (f.pan !== pan) el.style.setProperty("--rc-pan", (f.pan = pan) + "px");
      if (!el.hasAttribute("data-rc-optic")) el.setAttribute("data-rc-optic", "");
    }
    function paint() {
      frame = 0;
      if (doc.hidden || !root.isConnected || !visible.size || !root.hasAttribute("data-rc-lens")) return;
      const sheet = dockWrap?.classList.contains("sheet");
      const page = !sheet ? null : chatWrap.hidden ? readBox.querySelector(".rc-read-b") : chatSc;
      if (page && page !== chatSc) {
        const h = page.parentNode.querySelector(".rc-read-h").offsetHeight;
        const d = dockBase.offsetHeight;
        page.style.setProperty("--rc-over-top", h + "px");
        page.style.setProperty("--rc-over-bottom", d + "px");
      }
      // 先统一量位置，避免每滚一帧就反复算布局。
      const batch = [];
      for (const el of visible) {
        if (!root.contains(el) || el.hidden) continue;
        if (el === seg && (!bar.classList.contains("stuck") || root.classList.contains("rc-covered"))) {
          if (lenses.has(el)) remove(el);
          continue;
        }
        const sources = el.matches(".rc-fig-pop") ? [el.parentNode.querySelector(".rc-figv-ov"), el.parentNode.querySelector(".rc-figv-img")]
          : el.matches(".rc-menu, .rc-tip") ? [el === view.tipBox && view.menuOpen?.menu, dockBase, page, top, bar, paper]
          : [el === seg ? paper : page || paper];
        const result = measure(el, sources);
        if (result) batch.push(result);
      }
      for (const item of batch) update(item);
    }
    const io = new win.IntersectionObserver(entries => {
      for (const { target, isIntersecting } of entries) {
        if (isIntersecting && root.contains(target)) visible.add(target);
        else {
          visible.delete(target);
          if (lenses.has(target)) remove(target);
          if (!root.contains(target)) {
            io.unobserve(target);
            ro.unobserve(target);
          }
        }
      }
      schedule();
    });
    const ro = new win.ResizeObserver(schedule);
    const selector = ".rc-seg, .rc-dock-base, .rc-chat-x, .rc-chat-tools, .rc-read-h, .rc-latest, .rc-menu, .rc-tip, .rc-toast, .rc-feed, .rc-fig-pop";
    function watch(el) {
      io.observe(el);
      ro.observe(el);
      if (el.matches(".rc-menu, .rc-tip")) changes.observe(el, { attributeFilter: ["style"] });
    }
    // 只看浮层的开关和位置。流式出字时，滚动层自己会重画取样。
    const changes = new win.MutationObserver(entries => {
      for (const entry of entries) {
        if (entry.attributeName === "hidden" && !entry.target.matches(".rc-fig-pop")) continue;
        for (const el of entry.addedNodes) if (el.matches?.(selector)) watch(el);
        if (entry.attributeName === "hidden") watch(entry.target);
        schedule();
      }
    });
    changes.observe(root, { childList: true, attributeFilter: ["class"] });
    if (readBox) changes.observe(readBox, { childList: true });
    if (chatSc) changes.observe(chatSc, { subtree: true, attributeFilter: ["hidden"] });
    for (const el of [bar, dockWrap, dockBase]) if (el) changes.observe(el, { attributeFilter: ["class"] });
    for (const el of root.querySelectorAll(selector)) watch(el);
    for (const el of [paper, top, chatSc, scroller]) if (el) ro.observe(el);
    function move(e) {
      const btn = e.target.closest?.(".rc-chat-x, .rc-latest, .rc-add, .rc-play, .rc-bar-btns .rc-iconbtn");
      if (!btn || btn.disabled || doc.hidden) return;
      const b = btn.getBoundingClientRect();
      if (shine !== btn) shine?.style.removeProperty("--rc-shine");
      shine = btn;
      btn.style.setProperty("--rc-shine", (e.clientX - b.left) + "px " + (e.clientY - b.top) + "px");
    }
    function end(e) {
      if (lenses.has(e.target)) schedule();
    }
    doc.addEventListener("visibilitychange", schedule);
    scroller?.addEventListener("scroll", schedule, { passive: true });
    root.addEventListener("scroll", end, true);
    root.addEventListener("animationend", end);
    root.addEventListener("transitionend", end);
    root.addEventListener("pointermove", move);
    return () => {
      doc.removeEventListener("visibilitychange", schedule);
      scroller?.removeEventListener("scroll", schedule);
      root.removeEventListener("scroll", end, true);
      root.removeEventListener("animationend", end);
      root.removeEventListener("transitionend", end);
      root.removeEventListener("pointermove", move);
      shine?.style.removeProperty("--rc-shine");
      io.disconnect();
      ro.disconnect();
      changes.disconnect();
      win.clearTimeout(timer);
      if (frame) win.cancelAnimationFrame(frame);
      for (const el of lenses.keys()) remove(el);
      defs.remove();
      for (const page of root.querySelectorAll(".rc-read-b")) {
        page.style.removeProperty("--rc-over-top");
        page.style.removeProperty("--rc-over-bottom");
      }
      for (const el of root.querySelectorAll("[data-rc-source]")) {
        el.removeAttribute("data-rc-source");
        el.removeAttribute("id");
      }
      root.removeAttribute("data-rc-lens");
    };
  }

  function attach(view) {
    const { root, doc } = view, win = doc.defaultView;
    if (!win.CSS?.supports("background", "-moz-element(#a)")) return;
    const reduce = win.matchMedia("(prefers-reduced-transparency: reduce)");
    let stop;
    function refresh() {
      if (root.dataset.rcLook === "glass" && !reduce.matches) stop ||= mount(view);
      else { stop?.(); stop = null; }
    }
    const look = new win.MutationObserver(refresh);
    look.observe(root, { attributeFilter: ["data-rc-look"] });
    reduce.addEventListener("change", refresh);
    refresh();
    return () => {
      look.disconnect();
      reduce.removeEventListener("change", refresh);
      stop?.();
    };
  }
  return { attach };
})();

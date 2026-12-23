/* 插图来自模型或存档。只把白名单里的值写回新 SVG，原文不交给页面解析。 */
(function (root) {
  "use strict";
  const shapes = new Set("path rect circle ellipse line polyline polygon use".split(" "));
  const words = new Set(["text", "tspan", "title", "desc", "style"]);
  const tags = new Set(["svg", "g", "defs", "symbol", "clipPath", "marker", ...shapes, ...words]);
  const entities = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
  const escapes = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" };
  const esc = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff\ud800-\udfff]/gu, "")
    .replace(/[&<>"']/g, c => escapes[c]);
  function unescapeXML(s) {
    return s.replace(/&(amp|lt|gt|quot|apos|#\d{1,7}|#x[\da-fA-F]{1,6});/g, (_, name) => {
      if (name[0] !== "#") return entities[name];
      const n = Number(name.slice(1).replace(/^x/, "0x"));
      return n <= 0x10ffff ? String.fromCodePoint(n) : "";
    });
  }

  // 只读带引号的属性。未知标签连同子树跳过，半截的字等下次再显示。
  function parse(s, streaming) {
    if (typeof s !== "string" || s.length > 300000 || /<!DOCTYPE|<!ENTITY/i.test(s)) return null;
    let i = s.search(/<svg(?=[\s>])/), count = 0;
    if (i < 0) return null;
    const open = /<(\/?)([\w:.-]+)/y, attr = /\s+([\w:.-]+)\s*=\s*(?:"([^"<]*)"|'([^'<]*)')/y, end = /\s*(\/?)>/y;
    const stack = [];
    while (i < s.length) {
      const parent = stack.at(-1)?.node;
      if (s[i] !== "<") {
        const next = s.indexOf("<", i);
        if (next < 0) break;
        if (words.has(parent?.tag)) parent.children.push(unescapeXML(s.slice(i, next)));
        i = next;
      }
      if (s.startsWith("<!--", i)) {
        const close = s.indexOf("-->", i + 4);
        if (close < 0) break;
        i = close + 3;
        continue;
      }
      open.lastIndex = i;
      const token = open.exec(s);
      if (!token) break;
      const [, closing, tag] = token, attrs = Object.create(null);
      i = open.lastIndex;
      if (!closing) {
        attr.lastIndex = i;
        for (let m; (m = attr.exec(s)); ) {
          if (Object.hasOwn(attrs, m[1])) return null;
          attrs[m[1]] = unescapeXML(m[2] ?? m[3]).trim();
          i = attr.lastIndex;
        }
      }
      end.lastIndex = i;
      const done = end.exec(s);
      if (!done) break;
      i = end.lastIndex;
      if (closing) {
        const top = stack.pop();
        if (done[1] || top?.tag !== tag) return null;
        if (!stack.length) return top.node;
        continue;
      }
      if (++count > 6000 || stack.length > 48) return null;
      const allowed = !stack.length || (parent && tags.has(tag) && !shapes.has(parent.tag)
        && (!words.has(parent.tag) || (tag === "tspan" && /^(text|tspan)$/.test(parent.tag))));
      const node = allowed ? { tag, attrs, children: [] } : null;
      if (node) parent?.children.push(node);
      if (!done[1]) stack.push({ tag, node });
      else if (!stack.length) return node;
    }
    if (!streaming || !stack.length) return null;
    const unfinished = stack.findIndex(e => words.has(e.tag) || shapes.has(e.tag));
    if (unfinished > 0 && stack[unfinished].node) stack[unfinished - 1].node.children.pop();
    return stack[0].node;
  }

  const number = /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?$/i;
  const numeric = s => number.test(s) && Math.abs(Number(s)) <= 100000;
  const bounded = s => (s.match(/[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?/gi) || []).every(numeric);
  const length = s => numeric(s.replace(/(?:px|em|%)$/, ""));
  const split = s => s.split(/[\s,]+/);
  const colors = /^(?:#[\da-f]{3,4}|#[\da-f]{6}|#[\da-f]{8}|none|currentColor|transparent|black|white|gray|grey|red|blue|green|teal|navy|rgba?\([\d.,%\s]+\))$/i;
  const paint = new Map([
    ["fill", colors], ["stroke", colors], ["color", colors], ["fill-rule", /^(nonzero|evenodd)$/],
    ["font-family", /^[\p{L}\d\s,'"-]+$/u], ["font-weight", /^(normal|bold|[1-9]00)$/],
    ["font-style", /^(normal|italic|oblique)$/], ["font-variant-numeric", /^(normal|tabular-nums)$/],
    ["text-anchor", /^(start|middle|end)$/], ["dominant-baseline", /^(auto|middle|central|hanging|alphabetic)$/],
    ["stroke-linecap", /^(butt|round|square)$/], ["stroke-linejoin", /^(round|miter|bevel)$/],
  ]);
  function presentation(key, value) {
    if (value.length > 256) return false;
    if (paint.has(key)) return paint.get(key).test(value);
    if (/^(font-size|stroke-width|stroke-dashoffset|letter-spacing|baseline-shift)$/.test(key)) return length(value);
    if (/^(fill-|stroke-)?opacity$/.test(key)) return numeric(value);
    if (key === "stroke-dasharray") return value === "none" || split(value).every(v => numeric(v) && +v >= 0.1);
    return false;
  }
  const dimensions = new Map([
    ["svg", "x y width height"], ["rect", "x y width height rx ry"], ["use", "x y width height"], ["circle", "cx cy r"], ["ellipse", "cx cy rx ry"],
    ["line", "x1 x2 y1 y2"], ["text", "x y dx dy"], ["tspan", "x y dx dy"], ["marker", "refX refY markerWidth markerHeight"],
    ["symbol", "width height"],
  ]);
  function geometry(tag, key, value) {
    if (key === "d" && tag === "path") return value.length < 24000 && /^[MmLlHhVvCcSsQqTtAaZzEe\d.,+\-\s]+$/.test(value) && bounded(value);
    if (key === "points" && /^(polygon|polyline)$/.test(tag)) return value.length < 24000 && split(value).every(numeric);
    if (value.length > 512) return false;
    if (key === "transform" && tag !== "svg") return /^(?:(?:translate|rotate|scale|matrix|skewX|skewY)\([\d.,eE+\-\s]+\)[,\s]*)+$/.test(value) && bounded(value);
    if (key === "viewBox" && /^(svg|symbol|marker)$/.test(tag)) {
      const v = split(value);
      return v.length === 4 && v.every(numeric) && +v[2] >= 1 && +v[3] >= 1 && +v[2] <= 8192 && +v[3] <= 8192;
    }
    if (key === "orient" && tag === "marker") return /^(auto|auto-start-reverse)$/.test(value) || numeric(value);
    if (key === "markerUnits" && tag === "marker") return /^(userSpaceOnUse|strokeWidth)$/.test(value);
    if (key === "overflow" && (tag === "symbol" || tag === "svg")) return value === "visible";
    if (key === "pathLength" && shapes.has(tag)) return numeric(value) && +value > 0;
    if (key === "data-p" && tag === "g") return /^[1-9]\d{0,5}$/.test(value);
    if (key === "data-q" && tag === "g") return true;
    return dimensions.get(tag)?.split(" ").includes(key) && length(value);
  }

  // 参考图有 .标题、text 这类简单规则。逐项筛完转成展示属性，不把样式表或类名带进页面。
  function declarations(css) {
    const result = Object.create(null);
    for (const part of css.split(";")) {
      const [key, value, extra] = part.split(":").map(s => s.trim());
      if (!extra && value && (presentation(key, value) || /^(marker-end|marker-start|clip-path)$/.test(key))) result[key] = value;
    }
    return result;
  }
  let serial = 0;
  function tree(s, prefix, streaming) {
    const doc = parse(s, streaming);
    if (!doc) return null;
    if (!prefix || !/^[a-zA-Z_][\w-]{0,39}$/.test(prefix)) prefix = "draw" + Date.now().toString(36) + "_" + ++serial + "_";
    const ids = new Map(), rules = new Map(), links = new Map();
    function index(node) {
      if (typeof node === "string") return;
      const { tag, attrs, children } = node;
      if (tag === "style") {
        for (const rule of children.join("").split("}")) {
          const [name, body, extra] = rule.split("{").map(s => s.trim());
          if (!extra && body && (name === "text" || /^\.[\w-]+$/.test(name))) {
            rules.set(name, { ...rules.get(name), ...declarations(body) });
          }
        }
        return;
      }
      if (/^(g|symbol|marker|clipPath|rect|path|circle|ellipse|line|polyline|polygon|text)$/.test(tag)
          && /^[a-zA-Z_][\w.-]{0,95}$/.test(attrs.id || "") && !ids.has(attrs.id)) {
        ids.set(attrs.id, { node, id: prefix + ids.size });
      }
      children.forEach(index);
    }
    index(doc);
    function clean(node) {
      if (typeof node === "string") return true;
      const { tag, attrs: raw } = node;
      if (tag === "style") return false;
      const safe = {};
      if (node === doc) {
        const box = raw.viewBox && geometry(tag, "viewBox", raw.viewBox) ? split(raw.viewBox) : ["0", "0", "1600", "900"];
        Object.assign(safe, { xmlns: "http://www.w3.org/2000/svg", viewBox: box.join(" "), width: box[2], height: box[3] });
      }
      if (ids.get(raw.id)?.node === node) safe.id = ids.get(raw.id).id;
      function link(key, value, type) {
        const id = key === "href" ? /^#([\w.-]+)$/.exec(value)?.[1] : /^url\(\s*['"]?#([\w.-]+)['"]?\s*\)$/.exec(value)?.[1];
        const target = ids.get(id);
        if (!target || !type.test(target.node.tag)) return false;
        safe[key] = key === "href" ? "#" + target.id : "url(#" + target.id + ")";
        if (!links.has(node)) links.set(node, []);
        links.get(node).push(target.node);
        return true;
      }
      if (tag === "use" && !link("href", raw.href ?? raw["xlink:href"], /^(symbol|g|path|rect|circle|ellipse|line|polyline|polygon|text)$/)) return false;
      if (rules.has(tag)) Object.assign(raw, rules.get(tag));
      for (const name of (raw.class || "").split(/\s+/, 16)) Object.assign(raw, rules.get("." + name));
      if (raw.style) Object.assign(raw, declarations(raw.style));
      for (const [key, value] of Object.entries(raw)) {
        if (node === doc && /^(viewBox|width|height|x|y|overflow)$/.test(key)) continue;
        // 去掉网格图案时也要清空填色，否则原来的透明区域会被涂黑。
        if (key === "fill" && /^url\(/i.test(value)) safe.fill = "none";
        else if (key === "clip-path") link(key, value, /^clipPath$/);
        else if (/^marker-(start|end)$/.test(key) && /^(line|path|polyline|polygon)$/.test(tag)) link(key, value, /^marker$/);
        else if (presentation(key, value) || geometry(tag, key, value)) safe[key] = value;
      }
      node.attrs = safe;
      node.children = node.children.filter(clean);
      return true;
    }
    clean(doc);
    // 连同复用的图元一起数，拦住循环引用和反复嵌套的成倍展开。
    let budget = 30000, characters = 1500000;
    function fits(node, depth = 0) {
      characters -= typeof node === "string" ? node.length : Object.values(node.attrs).reduce((sum, value) => sum + value.length, 0);
      if (characters < 0) return false;
      if (depth > 64 || --budget < 0) return false;
      if (typeof node === "string") return true;
      const check = child => fits(child, depth + 1);
      return node.children.every(check) && (!links.has(node) || links.get(node).every(check));
    }
    return fits(doc) ? expandText(doc, links) : null;
  }

  // use 显示的字不在可点、可量的 DOM 里。只展开含字的引用，每个实例单独编辑。
  function expandText(doc, links) {
    const memo = new Map();
    function hasText(n) {
      if (typeof n === "string" || /^(defs|marker|clipPath)$/.test(n.tag)) return false;
      if (!memo.has(n)) memo.set(n, n.tag === "text" || (n.tag === "use" ? hasText(links.get(n)[0]) : n.children.some(hasText)));
      return memo.get(n);
    }
    if (![...links.keys()].some(n => n.tag === "use" && hasText(n))) return doc;
    const group = (attrs, children) => ({ tag: "g", attrs, children });
    function copy(n, clone = false) {
      if (typeof n === "string") return n;
      if (n.tag === "use" && hasText(n)) {
        const { x = "0", y = "0", width, height, ...style } = n.attrs;
        delete style.href;
        let target = copy(links.get(n)[0], true);
        if (target.tag === "symbol") {
          const { transform, ...attrs } = target.attrs;
          const children = transform ? [group({ transform }, target.children)] : target.children;
          target = { tag: "svg", attrs: { ...attrs, x, y, width: width || attrs.width || "100%", height: height || attrs.height || "100%" }, children };
        } else if (/%|em/.test(x + y)) {
          target = { tag: "svg", attrs: { x, y, overflow: "visible" }, children: [target] };
        } else if (x !== "0" || y !== "0") {
          target = group({ transform: "translate(" + parseFloat(x) + " " + parseFloat(y) + ")" }, [target]);
        }
        return group(style, [target]);
      }
      const attrs = { ...n.attrs };
      if (clone) delete attrs.id;
      return { tag: n.tag, attrs, children: n.children.map(q => copy(q, clone)) };
    }
    // 展开前已按引用关系查过循环。展开后再按普通图的长度、层数和元素数检查一遍。
    return parse(stringify(copy(doc)), false);
  }
  function stringify(node) {
    if (typeof node === "string") return esc(node);
    if (!node) return "";
    const { tag, attrs, children } = node;
    const start = "<" + tag + Object.entries(attrs).map(([key, val]) => " " + key + '="' + esc(val) + '"').join("");
    if (shapes.has(tag)) return start + "/>";
    return start + ">" + children.map(stringify).join("") + "</" + tag + ">";
  }
  const sanitize = (str, prefix) => stringify(tree(str, prefix));
  const partial = (str, prefix) => stringify(tree(str, prefix, true));

  function numbers(text) {
    const s = String(text || "").replace(/【PDF 第 \d+ 页｜页码 [^】]*】/g, "").normalize("NFKC")
      .replace(/−/g, "-").replace(/(\d)\s*-\s*(?=\d)/g, "$1 ").replace(/([+-])\s+(?=\.?\d)/g, "$1")
      .replace(/(\d),(?=\d{3}(?!\d))/g, "$1");
    const all = s.match(/[+-]?(?:\d*\.\d+|\d+)(?:[eE][+-]?\d+)?\s*%?/g) || [];
    return all.map(n => n.trim().replace(/\s/g, ""));
  }
  const numberKey = s => String(Number(s.replace("%", ""))) + (s.endsWith("%") ? "%" : "");
  const hit = (a, b, pad = 0) => a.r + pad >= b.x && b.r + pad >= a.x && a.b + pad >= b.y && b.b + pad >= a.y;
  const near = (q, b, pad) => q.x >= b.x - pad && q.x <= b.r + pad && q.y >= b.y - pad && q.y <= b.b + pad;
  // Zotero 里 getScreenCTM 给的是 SVGMatrix，没有 transformPoint，自己乘。
  const place = (m, x, y) => ({ x: m.a * x + m.c * y + m.e, y: m.b * x + m.d * y + m.f });
  function box(el, matrix) {
    const { x, y, width: w, height: h } = el.getBBox();
    const p = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(([a, b]) => place(matrix, a, b));
    const xs = p.map(q => q.x), ys = p.map(q => q.y);
    return { x: Math.min(...xs), r: Math.max(...xs), y: Math.min(...ys), b: Math.max(...ys) };
  }
  // 图已挂进 DOM。用画布坐标量，排除页面缩放，保留图内的缩放和旋转。
  function measure(svg, paperText) {
    const win = svg.ownerDocument.defaultView, canvas = svg.viewBox.baseVal;
    const inverse = svg.getScreenCTM().inverse(), texts = [], figures = [], issues = [];
    const style = el => win.getComputedStyle(el);
    const visible = el => !el.closest("defs,symbol,marker,clipPath") && style(el).display !== "none" && style(el).opacity !== "0";
    const values = new Set([...numbers(paperText).map(numberKey), ...(root.AtlasAsk?.spelled(paperText) || []).map(String)]), missing = new Set();
    for (const el of svg.querySelectorAll("text")) {
      if (!visible(el) || !el.textContent.trim()) continue;
      const m = inverse.multiply(el.getScreenCTM()), b = box(el, m);
      const label = "「" + el.textContent.trim().slice(0, 45) + "」";
      const font = Math.min(...[el, ...el.querySelectorAll("tspan")].map(t => parseFloat(style(t).fontSize))) * Math.hypot(m.c, m.d);
      if (font < 13.99) issues.push(label + "字号小于 14");
      if (b.x < canvas.x || b.y < canvas.y || b.r > canvas.x + canvas.width || b.b > canvas.y + canvas.height) {
        issues.push(label + "超出画布");
      }
      const other = texts.find(t => hit(b, t, -1));
      if (other) issues.push(label + "与" + other.label + "文字重叠");
      texts.push({ ...b, label });
      for (const n of numbers(el.textContent)) if (!values.has(numberKey(n))) missing.add(n);
    }
    for (const n of missing) issues.push("全文未找到数字 " + n);

    // 沿真实轮廓取样。只测文字附近的描边，空心框的内部留给文字。
    let samples = 32000;
    for (const el of svg.querySelectorAll("line,path,rect,polyline,polygon,circle,ellipse,use")) {
      if (!visible(el)) continue;
      const m = inverse.multiply(el.getScreenCTM()), b = box(el, m), css = style(el);
      const arrow = el.hasAttribute("marker-end") || el.hasAttribute("marker-start");
      const scale = Math.max(Math.hypot(m.a, m.b), Math.hypot(m.c, m.d));
      const stroke = css.stroke === "none" || css.strokeOpacity === "0" ? 0 : parseFloat(css.strokeWidth) * scale;
      if (!stroke && css.fill === "none" && !arrow && el.localName !== "use") continue;
      const edge = stroke > 0 && /^(rect|circle|ellipse|polygon)$/.test(el.localName);
      const candidates = edge || stroke >= 1.5 ? texts.filter(t => hit(t, b, stroke / 2)) : [];
      const item = { ...b, arrow, points: [] };
      figures.push(item);
      if (!arrow && !candidates.length || !el.getTotalLength || !el.getPointAtLength) continue;
      const length = el.getTotalLength();
      if (!(length > 0 && Number.isFinite(length))) continue;
      const count = Math.max(1, Math.min(520, Math.ceil(length * scale / 3), samples));
      samples -= count;
      for (let i = 0; i <= count; i++) { const q = el.getPointAtLength(length * i / count); item.points.push(place(m, q.x, q.y)); }
      for (const t of candidates) {
        if (!t.covered && item.points.some(p => near(p, t, stroke / 2))) {
          issues.push(t.label + (edge ? "压在框边上" : "压在粗线上"));
          t.covered = true;
        }
      }
    }
    // 两端应在内容附近，落在整张底色或大框中央不算接上了。
    function connected(p, item) {
      return texts.some(t => near(p, t, 16)) || figures.some(f => {
        if (f === item || !near(p, f, 16)) return false;
        return f.points.length ? f.points.some(q => Math.hypot(q.x - p.x, q.y - p.y) <= 16) : !near(p, f, -16);
      });
    }
    for (const f of figures) if (f.arrow && f.points.length) {
      const a = f.points[0], b = f.points.at(-1);
      const ends = [!connected(a, f) && "起点", !connected(b, f) && "终点"].filter(Boolean);
      if (ends.length) issues.push("箭头（" + Math.round(a.x) + "，" + Math.round(a.y) + "）" + ends.join("和") + "悬空");
    }
    return issues;
  }

  const api = { sanitize, partial, tree, stringify, measure };
  root.AtlasDrawSVG = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);

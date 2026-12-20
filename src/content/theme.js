/* 同一个强调色算出浅、深两套。CSS 随系统切换，换色时只更新根上的变量。 */
var RCTheme = (() => {
  const presets = { sun: "#EA6A1F", cobalt: "#2563EB", teal: "#0D9488", berry: "#DB2777", grape: "#7C3AED", graphite: "#3F3F46" };
  const cool = ["#34D399", "#22D3EE", "#3B82F6"];
  const warm = ["#22D3EE", "#FACC15", "#FDBA74"];
  const orbs = { cool, warm, ocean: ["#67E8F9", "#38BDF8", "#2563EB"], coral: ["#FDE68A", "#FDBA74", "#FB7185"] };
  const observers = new WeakMap();
  const pref = "extensions.zotero.readingcard.accent";

  function normalize(v) {
    if (typeof v !== "string") return "sun";
    if (Object.hasOwn(presets, v)) return v;
    return /^#[\da-f]{6}$/i.test(v) ? v.toUpperCase() : "sun";
  }
  const get = () => normalize(ReadingCard.pref("accent", "sun"));
  const set = (v) => ReadingCard.setPref("accent", normalize(v));
  const hex = (v) => presets[normalize(v)] || normalize(v);
  const rgb = (v) => [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16));
  const pack = (channels) => "#" + channels.map((n) => Math.round(Math.min(1, Math.max(0, n)) * 255).toString(16).padStart(2, "0")).join("").toUpperCase();

  // 滑条、语义色提醒和两种光色都按 HSL 色相（钴蓝 221°）判断。
  function hue(v) {
    const [r, g, b] = rgb(hex(v));
    const hi = Math.max(r, g, b);
    const d = hi - Math.min(r, g, b);
    if (!d) return 0;
    const h = hi === r ? (g - b) / d : hi === g ? 2 + (b - r) / d : 4 + (r - g) / d;
    return Math.round(h * 60 + 360) % 360;
  }
  function fromHue(degrees) {
    const h = ((Number(degrees) % 360) + 360) % 360;
    return pack([0, 8, 4].map((n) => {
      const k = (n + h / 30) % 12;
      return 0.5 - 0.4 * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    }));
  }
  function warning(v) {
    const channels = rgb(hex(v));
    if (Math.max(...channels) === Math.min(...channels)) return "";
    for (const [c, label] of [["#DC2626", "“读错”的红色"], ["#16A34A", "“完成”的绿色"]]) {
      const diff = Math.abs(hue(v) - hue(c));
      if (Math.min(diff, 360 - diff) < 20) return "这个颜色接近" + label + "，仍可使用。";
    }
    return "";
  }

  function linear(v) {
    return rgb(v).map((channel) => {
      const c = channel / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
  }
  function luminance(v) {
    const [r, g, b] = linear(v);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  function lab(v) {
    const [r, g, b] = linear(v);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [
      0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
    ];
  }
  // OKLCH 固定色相等同于 OKLab 的 a、b 同比缩放。仅超出 sRGB 时才减小彩度。
  function atLightness(L, a, b) {
    const channels = (k) => {
      const l = (L + k * (0.3963377774 * a + 0.2158037573 * b)) ** 3;
      const m = (L - k * (0.1055613458 * a + 0.0638541728 * b)) ** 3;
      const s = (L - k * (0.0894841775 * a + 1.291485548 * b)) ** 3;
      return [
        4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
        -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
        -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
      ];
    };
    let lo = 0, hi = 1;
    const inside = (v) => v.every((x) => x >= 0 && x <= 1);
    if (inside(channels(1))) lo = 1;
    else for (let i = 0; i < 12; i++) {
      const mid = (lo + hi) / 2;
      if (inside(channels(mid))) lo = mid;
      else hi = mid;
    }
    return pack(channels(lo).map((c) => c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055));
  }
  function palette(v, dark, glow) {
    // 用各组实际底色中最难通过的一档，兼顾现有深色设置分组和新版面板。
    const bg = luminance(dark ? "#3A3A3F" : "#ECEDEF") + 0.05;
    const [L, a, b] = lab(v);
    const adjust = (ratio) => {
      const passes = (c) => dark ? (luminance(c) + 0.05) / bg >= ratio : bg / (luminance(c) + 0.05) >= ratio;
      if (passes(v)) return v;
      let bad = L, good = dark ? 1 : 0;
      for (let i = 0; i < 14; i++) {
        const mid = (bad + good) / 2;
        if (passes(atLightness(mid, a, b))) good = mid;
        else bad = mid;
      }
      return atLightness(good, a, b);
    };
    const accent = adjust(3);
    const onAccent = (luminance(accent) + 0.05) / 0.05 >= 4.5 ? "#000000" : "#FFFFFF";
    return { accent, accentInk: adjust(4.5), accentSoft: "rgb(" + rgb(accent).join(" ") + " / 12%)", onAccent, glow };
  }
  function warmGlow(value) {
    const h = hue(value);
    return hex(value) !== presets.graphite && h >= 80 && h <= 250;
  }
  function orbOptions() {
    const read = (name, fallback) => ReadingCard.pref("orb." + name, fallback);
    const color = read("color", "auto");
    const choice = Object.hasOwn(orbs, color) || color === "custom" ? color : "auto";
    const pair = ["first", "last"].map((k, i) => {
      const c = read(k, "");
      return /^#[\da-f]{6}$/i.test(c) ? c.toUpperCase() : cool[2 * i];
    });
    const name = choice === "auto" ? (warmGlow(get()) ? "warm" : "cool") : choice;
    const a = rgb(pair[0]), b = rgb(pair[1]);
    const colors = orbs[name] || [pair[0], pack(a.map((v, i) => (v + b[i]) / 510)), pair[1]];
    return { choice, name, colors, pair, cycle: read("cycle", false) === true, follow: read("follow", true) !== false };
  }
  // 在选色附近往返，红色用负角度表示。限制色带宽度，避免两种相距很远的自选色混出紫色。
  function cycleOrb(colors, ms) {
    const delta = 18 * Math.sin(2 * Math.PI * ms / 27000);
    const stops = colors.map((c, i) => {
      const channels = rgb(c), hi = Math.max(...channels), lo = Math.min(...channels);
      if (hi - lo >= 24) return { hi, lo, hue: hue(c) };
      // 纯灰没有色相。只在换色时借一点冷光，让选黑白两色时也看得见变化。
      const v = Math.max(0, Math.min(231, (hi + lo) / 2 - 12));
      return { hi: v + 24, lo: v, hue: hue(cool[i]) };
    });
    const angles = stops.map(({ hue: h }) => {
      return Math.max(-18, Math.min(228, h > 285 ? h - 360 : h));
    });
    const mid = (Math.min(...angles) + Math.max(...angles)) / 2;
    return stops.map(({ hi, lo }, i) => {
      const h = Math.max(mid - 78, Math.min(mid + 78, angles[i])) + delta;
      return pack([0, 8, 4].map((n) => {
        const k = (n + h / 30 + 12) % 12;
        return (hi + lo - (hi - lo) * Math.max(-1, Math.min(k - 3, 9 - k, 1))) / 510;
      }));
    });
  }
  function paintOrb(el, colors) {
    colors.forEach((value, i) => el.style.setProperty("--rc-orb-" + (i + 1), value));
    el.style.setProperty("--rc-eye", luminance(colors[1]) >= .19 ? "#0B1220" : "#FFFFFF");
  }
  function compute(value) {
    const v = hex(value);
    const graphite = v === presets.graphite;
    const glow = warmGlow(v) ? warm : cool;
    return { light: palette(v, false, glow), dark: palette(graphite ? "#E4E4E7" : v, true, glow) };
  }
  function detach(root) {
    const observer = observers.get(root);
    if (observer) Services.prefs.removeObserver(pref, observer);
    observers.delete(root);
  }
  function attach(root, onChange) {
    detach(root);
    const paint = () => {
      for (const [mode, c] of Object.entries(compute(get()))) {
        const put = (name, value) => root.style.setProperty("--rc-" + name + "-" + mode, value);
        put("accent", c.accent);
        put("accent-ink", c.accentInk);
        put("accent-soft", c.accentSoft);
        put("on-accent", c.onAccent);
        c.glow.forEach((v, i) => put("glow-" + (i + 1), v));
      }
      if (onChange) onChange();
    };
    const observer = { observe: paint };
    Services.prefs.addObserver(pref, observer);
    observers.set(root, observer);
    paint();
  }
  return { presets, get, set, hex, hue, fromHue, warning, warmGlow, compute, attach, detach, orbs, orbOptions, cycleOrb, paintOrb };
})();

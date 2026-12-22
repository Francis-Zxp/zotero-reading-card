/* 先载入 atlas-core.js。场景只产出 SVG 片段，所有尺寸均在本列局部坐标中绘制。 */
(function (root) {
  "use strict";

  const { F, P, TONES, FONT_KR, measure, wrap, text, rect, line, path, circle, group, arrow } = root.AtlasCore;
  const kinds = {
    distance:    { zh: "距离", ex: [0.6, 1.2, 2.4], unit: "m" },
    partition:   { zh: "隔断高度", ex: [0, 900, 1400], unit: "mm" },
    screen:      { zh: "屏幕视角", ex: ["15°", "35°", "65°"], unit: "° / m" },
    light:       { zh: "光环境", ex: ["2700 K · 500 lx", "4000 K · 500 lx", "6500 K · 500 lx"], unit: "K / lx" },
    noise:       { zh: "声环境", ex: [35, 55, 75], unit: "dB / 声源" },
    density:     { zh: "入座率", ex: ["25%", "50%", "100%"], unit: "% / 人" },
    layout:      { zh: "座位布局", ex: ["同向", "面对面", "背靠背"], unit: "同向 / 面对面 / 背靠背 / 圆桌 / 岛型" },
    view:        { zh: "窗外景观", ex: ["墙", "城市", "绿"], unit: "没窗 / 墙 / 城市 / 绿" },
    plants:      { zh: "室内植物", ex: [0, 2, 6], unit: "盆 / %" },
    ceiling:     { zh: "层高", ex: [2.4, 3, 4.2], unit: "m" },
    room:        { zh: "房间大小", ex: ["3×2", "6×4", "L 形 140"], unit: "m² / 长×宽 (m)，前面可写 L 形、长方形" },
    colour:      { zh: "墙面颜色", ex: ["#D5D1C9", "#ADCBC5", "#DBB39B"], unit: "颜色名 / #hex" },
    medium:      { zh: "呈现媒介", ex: ["照片", "屏幕", "VR"], unit: "照片 / 屏幕 / VR / 真房间" },
    temperature: { zh: "室温", ex: [18, 24, 30], unit: "°C" },
    crowd:       { zh: "走道人流", ex: ["低", "中", "高"], unit: "人 / 人/m² / 低中高" },
  };

  // 类别和定性等级保留原义，不给“高”“安静”等词虚构测量值。
  const aliases = {
    layout: {
      parallel: "同向|同向排列|排排坐|教室型|parallel|same direction|rows|classroom",
      facing: "面对面|对坐|对向|相向|facing|face to face|opposite",
      back: "背靠背|背对背|back to back|back",
      round: "圆桌|圆桌式|围坐|round|round table|circular",
      island: "岛型|岛形|岛式|岛型对坐|island|cluster|pod",
    },
    view: {
      none: "没窗|无窗|没有窗户|无窗户|none|no window|windowless",
      wall: "墙|墙面|白墙|砖墙|墙壁|wall|blank wall",
      city: "城市|都市|街景|建筑|城市景观|city|urban|skyline|cityscape",
      green: "绿|绿地|绿景|绿化|绿植|树木|自然|森林|green|greenery|trees|nature|forest",
    },
    noise: {
      quiet: "静音|安静|无声|静谧|quiet|silence|silent",
      speech: "说话|交谈|对话|谈话|人声|speech|talk|talking|conversation",
      music: "音乐|音乐声|music",
      traffic: "交通|交通声|交通噪声|车流|车流声|traffic|road traffic",
    },
    medium: {
      photo: "照片|图片|相片|纸质照片|photo|photograph|picture|print",
      display: "屏幕|显示器|电脑屏幕|电脑|display|screen|monitor",
      vr: "vr|头显|虚拟现实|vr头显|virtual reality|headset",
      real: "真房间|真实房间|真实环境|实体房间|实景|现场|real|room|real room|physical room",
    },
  };
  const colours = {
    "#ffffff": "白|白色|white", "#000000": "黑|黑色|black", "#808080": "灰|灰色|grey|gray",
    "#d3d3d3": "浅灰|浅灰色|lightgray|lightgrey", "#555960": "深灰|深灰色|炭灰",
    "#ff0000": "红|红色|red", "#0000ff": "蓝|蓝色|blue", "#008000": "绿|绿色|green",
    "#ffa500": "橙|橙色|橘色|orange", "#ffff00": "黄|黄色|yellow", "#800080": "紫|紫色|purple",
    "#ffc0cb": "粉|粉色|粉红色|pink", "#a52a2a": "棕|棕色|褐色|brown", "#008080": "青绿|青绿色|teal",
    "#00ffff": "青|青色|cyan", "#f5f5dc": "米|米色|beige", "#fffff0": "象牙白|ivory",
    "#add8e6": "浅蓝|浅蓝色|淡蓝|lightblue", "#90ee90": "浅绿|浅绿色|淡绿|lightgreen",
    "#87ceeb": "天蓝|天蓝色|skyblue", "#000080": "藏蓝|海军蓝|navy", "#f5f1e7": "米白|米白色|暖白",
    "#acba9d": "鼠尾草绿|sage", "#bc7860": "陶土色|terracotta", "#d9c2a4": "原木色|木色",
  };
  const levels = { low: "低|少|稀疏|low|sparse", mid: "中|中等|mid|medium|moderate", high: "高|多|密集|high|dense" };
  const own = (o, key) => Object.prototype.hasOwnProperty.call(o, key);
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const compact = s => s.replace(/[\s_-]+/g, "");
  function matchName(table, s) {
    const key = compact(s);
    return Object.keys(table).find(k => table[k].split("|").some(v => compact(v) === key)) || null;
  }

  function length(s, unit) {
    const a = s.match(/^(\d*\.?\d+)(mm|cm|m|毫米|厘米|米)?$/);
    let m;
    if (a) {
      const u = a[2] || unit;
      m = +a[1] / (/^(mm|毫米)$/.test(u) ? 1000 : /^(cm|厘米)$/.test(u) ? 100 : 1);
    } else {
      const b = s.match(/^(?:(\d*\.?\d+)(?:英尺|feet|foot|ft\.?|'))?(?:(\d*\.?\d+)(?:英寸|inch(?:es)?|in\.?|"))?$/);
      if (!b || !s || (b[1] && +b[2] >= 12)) return null;
      m = (Number(b[1] || 0) * 12 + Number(b[2] || 0)) * 0.0254;
    }
    return unit === "mm" ? Math.round(m * 1e6) / 1000 : m;
  }

  // 房间的形状写在尺寸前面或后面：“L 形 140 m²”“长方形 12×8”。只有面积的，形状是示意
  const SHAPE = /^(?:(l)(?:-?shaped?|字?[形型]|자형?)|[ㄱ\u1100]자형?|(长方形|矩形|rect(?:angular|angle)?|직사각형)|(?:正方形|方形|square|정사각형))[:：,，]?|[,，]?(?:(l)(?:-?shaped?|字?[形型]|자형?)|[ㄱ\u1100]자형?|(长方形|矩形|rect(?:angular|angle)?|직사각형)|(?:正方形|方形|정사각형))$/;
  function roomSize(s) {
    const m = s.match(SHAPE), rest = m ? s.replace(m[0], "") : s, shape = !m ? "" : /^[,，]?[lㄱ\u1100]/.test(m[0]) ? "L" : m[2] || m[4] ? "R" : "", v = flatSize(rest);
    if (!v || !shape) return v;
    // L 形缺右上那四分之一；长方形按 3:2 画
    if (shape === "L") { const k = v.explicit ? 1 : Math.sqrt(4 / 3); return { ...v, w: v.w * k, d: v.d * k, area: v.explicit ? v.area * 0.75 : v.area, shape }; }
    return v.explicit ? v : { ...v, w: v.w * Math.sqrt(1.5), d: v.d / Math.sqrt(1.5) };
  }
  function flatSize(s) {
    const dims = s.match(/^가로(.+)세로(.+)$/) || s.match(/^(.+?)(?:[x×*]|by)(.+)$/);
    const square = s.match(/^(.+)(?:见方|square)$/);
    if (dims || square) {
      let [, left, right = left] = dims || square;
      // 共用单位的写法（如 10 × 23 ft）两边都按该单位解释。
      const unit = s.match(/mm|cm|m|毫米|厘米|米|英尺|feet|foot|ft|英寸|inch(?:es)?|in|['"]/);
      if (unit && /^\d*\.?\d+$/.test(left)) left += unit[0];
      if (unit && /^\d*\.?\d+$/.test(right)) right += unit[0];
      const w = length(left, "m"), d = length(right, "m");
      return w >= 0.5 && d >= 0.5 && Math.max(w, d) <= 200 ? { w, d, area: w * d, explicit: true } : null;
    }
    const a = s.match(/^(\d*\.?\d+)(?:m\^?2|平方米|平米|平|sqm|(平方英尺|sq\.?ft\.?|ft\^?2))?$/);
    if (!a) return null;
    const area = +a[1] * (a[2] ? 0.3048 ** 2 : 1), side = Math.sqrt(area);
    return area >= 1 && area <= 40000 ? { w: side, d: side, area, explicit: false } : null;
  }

  function lighting(s) {
    // 无单位的单值按室内照明常用量级分辨，组合值要求带单位。
    if (/^\d*\.?\d+$/.test(s)) s += +s >= 1667 ? "k" : "lx";
    s = s.replace(/开尔文|开氏度/g, "k").replace(/勒克斯|勒克司|lux/g, "lx");
    const a = s.match(/^(\d*\.?\d+)(k|lx)(?:[·,/、+|×;]?(\d*\.?\d+)(k|lx))?$/);
    if (!a || a[2] === a[4]) return null;
    const v = { k: null, lx: null };
    v[a[2]] = +a[1];
    if (a[4]) v[a[4]] = +a[3];
    if (v.k !== null && (v.k < 1667 || v.k > 25000)) return null;
    return v.lx > 200000 ? null : v;
  }

  function parse(kind, value) {
    if (typeof kind !== "string" || !own(kinds, kind)) return null;
    if (typeof value !== "string" && !Number.isFinite(value)) return null;
    const raw = String(value);
    if (raw.length > 128 || !raw.trim()) return null;
    let s = raw.normalize("NFKC").trim().toLowerCase().replace(/−/g, "-");
    if (kind === "colour") return /^#(?:[a-f\d]{3}|[a-f\d]{6})$/.test(s) ? s : matchName(colours, s);
    if (own(aliases, kind)) {
      const key = matchName(aliases[kind], s);
      if (key || kind !== "noise") return key;
    }
    if (/^(partition|noise|density|plants|crowd)$/.test(kind)) {
      const label = kind === "partition" ? s.replace(/隔断$/, "") : kind === "noise" ? s : s.replace(/密度$/, "");
      const level = matchName(levels, label);
      if (level) return level;
    }
    if (kind === "partition" && /^(无|无隔断|没有隔断|没隔断|none|no\s*partition|open)$/.test(s)) return 0;
    if (kind === "plants" && /^(无|无植物|无绿植|没植物|none|no\s*plants)$/.test(s)) return 0;
    if ((kind === "density" || kind === "crowd") && /^(无人|空|空座|空置|empty|none)$/.test(s)) return 0;
    if (/\d\s+\d/.test(s)) return null;
    s = s.replace(/\s+/g, "").replace(/^(\d{1,3}),(?=\d{3}(?!\d))/, "$1")
      .replace(/[′’]/g, "'").replace(/''|”/g, '"');
    if (kind === "light") return lighting(s);
    if (kind === "room") return roomSize(s);
    if (kind === "screen" && !/(?:m|米)$/.test(s)) {
      const a = s.match(/^([+-]?\d*\.?\d+)(?:°|度|deg|degrees?)?$/);
      return a && Math.abs(+a[1]) <= 90 ? { deg: +a[1] } : null;
    }
    if (/^(distance|ceiling|partition|screen)$/.test(kind)) {
      const n = length(s, kind === "partition" ? "mm" : "m");
      if (n == null) return null;
      if (kind === "partition") return n <= 10000 ? n : null;
      if (kind === "ceiling") return n >= 1.68 && n <= 100 ? n : null;
      if (n <= 0 || n > 100) return null;
      return kind === "screen" ? { m: n } : n;
    }
    if (kind === "temperature") {
      const a = s.match(/^([+-]?\d*\.?\d+)(?:°c?|c|摄氏度|度)?$/);
      return a && +a[1] >= -100 && +a[1] <= 100 ? +a[1] : null;
    }
    if (kind === "noise") {
      const a = s.match(/^(\d*\.?\d+)(?:db(?:a|\(a\))?|分贝)?$/);
      return a && +a[1] <= 200 ? +a[1] : null;
    }
    const pct = s.match(/^(\d*\.?\d+)%$/);
    if (pct) return +pct[1] <= 100 ? { pct: +pct[1] } : null;
    if (kind === "crowd") {
      const rate = s.match(/^(\d*\.?\d+)(?:人|persons?|people|p)(?:\/(?:m\^?2|平米|平方米)|·?m-2)$/);
      if (rate) return +rate[1] <= 6 ? { rate: +rate[1] } : null;
    }
    const count = s.match(/^(\d+)(.*)$/);
    if (!count) return null;
    const unit = kind === "plants" ? /^(盆|株|pots?|plants?)?$/ : /^(人|位|名|人次|people|persons?|seats?)?$/;
    return unit.test(count[2]) && +count[1] <= (kind === "plants" ? 24 : 96) ? +count[1] : null;
  }

  const W = 301, X = W / 2, wall = "#3A3E46", edge = "#7D838E", white = "#FFFFFF";
  const furniture = { fill: white, stroke: edge, sw: 1.2 };
  const thin = { stroke: edge, sw: 1.2 };
  const slab = (x, y, x2, y2, sw = 5) => P.wall(x, y, x2, y2, 1, sw);
  const dim = (x, y, x2, y2, t) => P.dim(x, y, x2, y2, "", 1, { color: t.deep });
  const largest = (row, f, min) => row.reduce((a, b) => Math.max(a, f(b)), min);
  const num = n => String(+n.toFixed(3));
  const withUnit = (value, unit) => {
    const s = String(value).trim();
    return /^[\d.,\s]+$/.test(s.normalize("NFKC")) ? s + " " + unit : s;
  };
  const main = (b, label, numeric = true) => b.label(X, b.h - 8, label, numeric ? 19 : 14);
  const word = (b, zh, en, kr) => b.lang === "en" ? en : /^(kr|ko)$/.test(b.lang) ? kr : zh;
  function person(x, y, m, tone, rot, pose = "walk") {
    // 小比例平面里一并缩放白描边，以免遮掉头部和肩线。
    if (m < 36) return group(P.person(0, 0, 36, { tone, pose, rot }), x, y, { scale: m / 36 });
    return P.person(x / m, y / m, m, { tone, pose, rot });
  }

  // 人体路径以米为单位，原点是地面投影。坐姿朝右，可围绕髋部垂线镜像。
  function seated(x, y, m, t, left = false, pose = "work") {
    const dir = left ? -1 : 1;
    const px = d => x + dir * d * m, py = h => y - h * m;
    let s = line(px(-0.21), py(0.86), px(-0.16), py(0.43), thin) +
      line(px(-0.16), py(0.43), px(0.29), py(0.43), thin) +
      line(px(0.055), py(0.43), px(0.055), y - 2, thin) +
      line(px(-0.16), y - 2, px(0.25), y - 2, thin);
    const resting = pose === "rest";
    const body = path("M0 .50 L.39 .50 L.41 .07", { stroke: t.c, sw: 0.125 }) +
      path("M.38 .04 L.54 .04", { stroke: t.c, sw: 0.075 }) +
      path("M-.09 .48 L-.105 .88 Q-.10 1.01 .01 1.01 Q.1 1.01 .1 .90 L.12 .50Z", { fill: t.c }) +
      path("M.01 .94 L.035 1.085", { stroke: t.c, sw: 0.082 }) +
      path(resting ? "M.028 .93 L.11 .67 L.35 .56" : "M.028 .93 L.21 .76 L.47 .765", { stroke: t.c, sw: 0.085 }) +
      circle(resting ? 0.35 : 0.49, resting ? 0.56 : 0.765, 0.046, { fill: t.c }) +
      circle(0.06, 1.15, 0.1, { fill: t.c });
    s += group(body, x, y, { scale: dir * m + " " + -m });
    if (pose === "vr") {
      s += line(px(-0.04), py(1.16), px(0.15), py(1.16), { stroke: wall, sw: 0.047 * m }) +
        rect(Math.min(px(0.105), px(0.26)), py(1.225), 0.155 * m, 0.15 * m, { ...furniture, stroke: wall, sw: 2 }) +
        line(px(0.23), py(1.19), px(0.23), py(1.11), { stroke: wall, sw: 2 });
    }
    return s;
  }

  function standing(x, y, m, t) {
    return group(
      path("M-.153 .82 L-.12 .02 L-.043 .02 L0 .70 L.043 .02 L.12 .02 L.153 .82Z", { fill: t.c }) +
      path("M-.145 .74 L-.17 1.28 Q-.18 1.38 -.095 1.40 L.095 1.40 Q.18 1.38 .17 1.28 L.145 .74Z", { fill: t.c }) +
      path("M-.12 1.35 Q-.19 1.32 -.188 1.22 L-.18 .83 M.12 1.35 Q.19 1.32 .188 1.22 L.18 .83", { stroke: t.c, sw: 0.08 }) +
      path("M-.15 .03 L-.055 .03 M.055 .03 L.15 .03", { stroke: t.c, sw: 0.06 }) +
      rect(-0.043, 1.39, 0.086, 0.12, { fill: t.c }) + circle(0, 1.58, 0.1, { fill: t.c }),
      x, y, { scale: m + " " + -m });
  }

  function table(x1, x2, y, m) {
    const top = y - m * 0.72;
    return line(x1 + 4, top, x1 + 4, y, thin) + line(x2 - 4, top, x2 - 4, y, thin) +
      rect(x1, top, x2 - x1, m * 0.055, furniture);
  }

  function distance(b, v) {
    const { h, t, row } = b;
    const m = Math.min(106, (W - 32) / (largest(row, n => n, 0) + 0.54));
    const a = X - v * m / 2, z = W - a, y = (h - b.extra) * 0.51, dy = h - 33 - b.extra;
    let s = slab(0, 3, W, 3, 6);
    for (let j = 0; j < 3; j++) {
      const x = X + (j - 1.5) * m * 0.84;
      s += P.desk(x / m, 6 / m, 0.84, 0.32, m) +
        line(x + m * 0.33, 3 + m * 0.32, x + m * 0.51, 3 + m * 0.32, thin);
    }
    s += rect(a, y - m * 0.21, z - a, m * 0.42, { fill: t.c, opacity: 0.21 }) +
      line(a, y, z, y, { stroke: t.deep, dash: "4 4" });
    for (const x of [a, z]) {
      const arms = path("M-.19 0L-.2 .12 M.19 0L.2 .12", { stroke: t.c, sw: 0.08 });
      const rot = x === a ? -90 : 90;
      s += line(x, y, x, dy + 4, { stroke: t.c }) + group(arms, x, y, { rot, scale: m }) +
        person(x, y, m, t, rot, "stand");
    }
    return s + dim(a, dy, z, dy, t) + main(b, withUnit(b.value, "m"));
  }

  function partition(b, v) {
    const { h, t, row } = b;
    const height = n => typeof n === "number" ? n / 1000 : { low: 0.85, mid: 1.1, high: 1.5 }[n];
    const m = Math.min(99, (h - 43 - b.extra) / largest(row, height, 1.25));
    const y = h - 11, top = y - height(v) * m, eye = y - 1.15 * m;
    const blocked = height(v) >= 1.15, half = 1.10 * m, end = blocked ? X - 3 : X + half - 0.16 * m;
    let s = table(X - 0.86 * m, X + 0.86 * m, y, m) +
      seated(X - half, y, m, t) + seated(X + half, y, m, t, true);
    if (v !== 0) {
      s += rect(X - 3, top, 6, y - top, { fill: wall }) +
        line(X - 6, top, X + 6, top, { stroke: t.deep, sw: 2.4 }) +
        dim(X + 13, top, X + 13, y, t);
    }
    const start = X - half + 0.16 * m;
    s += line(start, eye, end, eye, { stroke: t.deep, sw: 1.7, dash: "5 4" }) +
      circle(start, eye, 2.5, { fill: t.deep }) +
      circle(end, eye, blocked ? 4 : 2.5, { fill: blocked ? white : t.deep, stroke: t.deep, sw: blocked ? 2 : 1 });
    return s + slab(12, y + 2, W - 12, y + 2, 4) +
      (typeof v === "number" ? b.label(X, 22, withUnit(b.value, "mm")) : b.label(X, 22, levelName(b, v), 14));
  }

  // 扇区是图例约定，顶点在屏幕中心。偏角以屏幕法线为 0°，正值向图右。
  function screen(b, v) {
    const { t, h, row } = b;
    const range = 1.9, half = 35, rad = Math.PI / 180;
    const angle = n => n.deg == null ? 32 : n.deg, radius = n => n.m || 1.55;
    const a = angle(v), r = radius(v);
    const depth = largest(row, n => radius(n) * Math.cos(angle(n) * rad) + 0.32, range);
    const width = largest(row, n => radius(n) * Math.abs(Math.sin(angle(n) * rad)) + 0.32, range * Math.sin(half * rad));
    const m = Math.min((h - 14) / (0.32 + depth), 106 / width);
    const x = 116, y = 7 + 0.32 * m;
    // 比较近距离时，整排采用同一个偏侧工位，给旁观者留出位置。
    const offset = row.some(n => n.m < 1.1) ? 0.3 : 0, turn = offset ? 22 : 0;
    const dx = r * m * Math.sin(rad * a), dy = r * m * Math.cos(rad * a);
    const inside = Math.abs(a) <= half && r <= range;
    let s = P.desk(x / m - 0.78, y / m - 0.22, 1.56, 0.68, m) +
      P.envelope(x / m, y / m, range, 90 - half, 90 + half, m, { tone: t });
    for (const sign of [-1, 1]) {
      s += line(x, y, x + sign * range * m * Math.sin(rad * half), y + range * m * Math.cos(rad * half), { stroke: t.c, sw: 1.3 });
    }
    s += line(x, y, x, y + range * m, { stroke: edge, dash: "2 4" }) +
      line(x, y, x + dx, y + dy, { stroke: t.deep, sw: 1.8, dash: inside ? "" : "5 4" }) +
      rect(x - 0.14 * m, y - 0.1 * m, 0.28 * m, 0.15 * m, furniture) +
      slab(x - m * 0.32, y, x + m * 0.32, y, 4) +
      group(rect(-m * 0.19, -m * 0.065, m * 0.38, m * 0.13, furniture), x - offset * m / 2, y + m * 0.37, { rot: turn }) +
      chair(x - offset * m, y + 0.71 * m, m, t, turn) +
      circle(x + dx, y + dy, 0.31 * m, { stroke: t.deep, sw: 1.5, dash: inside ? "" : "3 3" }) +
      person(x + dx, y + dy, m, t, 180 - a);
    return s + b.label(248, h - 40, v.m ? num(r) + " m" : num(a) + "°") +
      b.label(248, h - 18, inside ? word(b, "扇区内", "Inside", "범위 안") : word(b, "扇区外", "Outside", "범위 밖"), 14);
  }

  // 黑体轨迹的分段 xy 近似，等亮度 XYZ 转至 sRGB。高光混白以保留纸面明度。
  function lampColour(k) {
    if (!k) return white;
    const u = 1000 / k;
    const x = k <= 4000 ? -0.2661239 * u ** 3 - 0.2343589 * u ** 2 + 0.8776956 * u + 0.17991
      : -3.0258469 * u ** 3 + 2.1070379 * u ** 2 + 0.2226347 * u + 0.24039;
    const y = k <= 2222 ? -1.1063814 * x ** 3 - 1.3481102 * x * x + 2.18555832 * x - 0.20219683
      : k <= 4000 ? -0.9549476 * x ** 3 - 1.37418593 * x * x + 2.09137015 * x - 0.16748867
      : 3.081758 * x ** 3 - 5.8733867 * x * x + 3.75112997 * x - 0.37001483;
    const a = x / y, z = (1 - x - y) / y;
    const rgb = [3.2406 * a - 1.5372 - 0.4986 * z, -0.9689 * a + 1.8758 + 0.0415 * z, 0.0557 * a - 0.204 + 1.057 * z];
    const channel = c => Math.round(255 * (0.32 + 0.68 * Math.pow(Math.max(0, c) / Math.max(...rgb), 1 / 2.2)));
    return "rgb(" + rgb.map(channel).join(",") + ")";
  }

  function pendant(x, top, y, w) {
    return line(x, top, x, y - 5, thin) + rect(x - w / 2, y - 6, w, 6, { fill: wall }) +
      line(x - w * 0.42, y - 1, x + w * 0.42, y - 1, { stroke: white });
  }

  function light(b, v) {
    const { t, h, row } = b;
    const y = h - 36, m = (y - 10) / 2, top = y - 1.55 * m, x = 171, dt = y - 0.72 * m;
    const intensity = n => Math.sqrt(n.lx == null ? 500 : n.lx);
    const power = intensity(v) / largest(row, intensity, Math.sqrt(750));
    const c = lampColour(v.k), width = 0.66 * m;
    const label = [v.k != null && num(v.k) + " K", v.lx != null && num(v.lx) + " lx"].filter(Boolean).join(" · ");
    let s = rect(22, 9, W - 44, y - 9, { fill: "#D5D8DC" }) + slab(20, 8, W - 20, 8);
    const poly = [[x - width / 2, top], [x + width / 2, top], [x + 73, dt], [x - 73, dt]];
    s += path("M" + poly.map(p => p.map(F).join(" ")).join("L") + "Z", { fill: c, opacity: F(power) }) +
      pendant(x, 9, top, width) + table(x - 74, x + 74, y, m) +
      line(x - 72, dt, x + 72, dt, { stroke: c, sw: 2.6, opacity: F(power) }) +
      seated(x - 74 - 0.22 * m, y, m, t);
    return s + slab(20, y + 2, W - 20, y + 2, 4) + main(b, label);
  }

  function speaker(x, y, m, music) {
    const w = m * 0.43, ht = m * 0.74;
    let s = rect(x - w / 2, y - ht, w, ht, furniture) +
      circle(x, y - ht * 0.32, w * 0.34, thin) + circle(x, y - ht * 0.32, w * 0.13, { fill: edge }) +
      circle(x, y - ht * 0.76, w * 0.14, { fill: wall });
    if (music) s += line(x - 8, y - ht - 8, x + 8, y - ht - 11, { stroke: wall, sw: 2.5 }) +
      line(x - 8, y - ht - 8, x - 8, y - ht + 2, { stroke: wall, sw: 1.6 }) +
      line(x + 8, y - ht - 11, x + 8, y - ht - 1, { stroke: wall, sw: 1.6 }) +
      circle(x - 10, y - ht + 2, 3, { fill: wall }) + circle(x + 6, y - ht, 3, { fill: wall });
    return s;
  }

  function noise(b, v) {
    const { h, t, row } = b, y = h - 36, m = (y - 11) / 1.45;
    const db = typeof v === "number";
    const level = db ? v / largest(row, n => typeof n === "number" ? n : 0, 90)
      : ({ quiet: 0, low: 0.1, mid: 0.5, high: 1 })[v] ?? 0.45;
    const n = v === "quiet" || v === 0 ? 0 : Math.max(1, Math.round(7 * level));
    let s = slab(12, y + 2, W - 12, y + 2, 4);
    if (v === "speech") s += seated(55, y, m, t, false, "rest");
    else if (v === "traffic") {
      s += group(path("M0 0V-19L9-22L19-37H56L71-23L88-19V0Z", furniture) +
        path("M13-22L21-34H54L66-22Z", thin) + line(38, -22, 38, -34, thin) +
        circle(19, 0, 7, { fill: wall }) + circle(68, 0, 7, { fill: wall }) +
        circle(19, 0, 3, { fill: white }) + circle(68, 0, 3, { fill: white }), 12, y - 7);
    } else {
      s += table(26, 96, y, m) + speaker(61, y - 0.72 * m, 0.82 * m, v === "music");
    }
    const cy = y - m * (v === "traffic" ? 0.57 : 1.02);
    for (let j = 0; j < n; j++) {
      const r = 38 + j * 15, dy = r * Math.min(0.36, (cy - 7) / 128), x = 73 + Math.sqrt(r * r - dy * dy);
      s += path("M" + F(x) + " " + F(cy - dy) + "a" + r + " " + r + " 0 0 1 0 " + F(2 * dy),
        { stroke: t.c, sw: F(1.5 + level * 2.5) });
    }
    const names = { quiet: ["安静", "Quiet", "정숙"], speech: ["说话", "Speech", "대화"], music: ["音乐", "Music", "음악"], traffic: ["交通", "Traffic", "교통"] };
    const weighted = db && /a/i.test(String(b.value).normalize("NFKC"));
    const label = db ? num(v) + (weighted ? " dB(A)" : " dB") : own(names, v) ? word(b, ...names[v]) : levelName(b, v);
    return s + seated(241, y, m, t, true, "rest") + main(b, label, db);
  }

  const fractions = { low: 0.2, mid: 0.5, high: 0.9 };
  function levelName(b, v) {
    const words = { low: ["低", "Low", "낮음"], mid: ["中", "Medium", "중간"], high: ["高", "High", "높음"] };
    return word(b, ...words[v]);
  }
  function countLabel(b, v, pots = false) {
    if (typeof v === "string") return levelName(b, v);
    if (typeof v === "number") {
      const en = pots ? (v === 1 ? " pot" : " pots") : (v === 1 ? " person" : " people");
      return v + word(b, pots ? " 盆" : " 人", en, pots ? " 개" : " 명");
    }
    if (v.rate != null) return num(v.rate) + word(b, " 人/m²", " people/m²", " 명/m²");
    return num(v.pct) + "%";
  }
  function quantity(v, capacity) {
    if (typeof v === "number") return v;
    if (v.rate != null) return Math.round(v.rate * 12);
    return Math.round(capacity * (typeof v === "string" ? fractions[v] : v.pct / 100));
  }

  function chair(x, y, m, t, angle, occupied = true) {
    return P.chair(x / m, y / m, m, { rot: angle }) +
      (occupied ? person(x, y, m, t, angle + 180, "sit") : "");
  }

  // 每次增加一个人都沿用原座位。取与格数互素的步长，把最先入座的人分散开。
  function places(size, n) {
    let step = Math.floor(size * 0.38);
    function gcd(a, b) { return b ? gcd(b, a % b) : a; }
    while (gcd(step, size) !== 1) step++;
    const set = new Set();
    for (let j = 0; j < n; j++) set.add((j * step + 1) % size);
    return set;
  }

  function density(b, v) {
    const { t, h, row } = b;
    const n = largest(row, a => typeof a === "number" ? a : 0, 0);
    // 优先选能精确表示整行百分比的座位数，否则按最接近的整座绘制。
    const exact = [12, 10, 16, 20, 24].find(k => k >= n && row.every(a => a.pct == null || Number.isInteger(k * a.pct / 100)));
    const rows = exact ? (exact === 24 ? 3 : 2) : Math.max(2, Math.ceil(Math.sqrt(n / 4)));
    const cols = Math.ceil((exact || Math.max(n, 12)) / rows), total = cols * rows;
    const occupied = places(total, quantity(v, total));
    const m = Math.min((W - 27) / cols, (h - 43) / (rows * 1.24));
    const top = (h - 32 - rows * 1.24 * m) / 2;
    let s = "";
    for (let r = 0; r < rows; r++) {
      const y = top + r * 1.24 * m;
      for (let c = 0; c < cols; c++) {
        const x = X + (c - cols / 2 + 0.5) * m;
        s += P.desk(x / m - 0.5, y / m, 1, 0.56, m) + chair(x, y + 0.81 * m, m, t, 0, occupied.has(r * cols + c));
      }
    }
    return s + main(b, countLabel(b, v), typeof v !== "string");
  }


  function layout(b, v) {
    const { t, h } = b, m = Math.min((h - 16) / 2.86, 61), y = h / 2;
    let s = "";
    if (v === "round") {
      s += circle(X, y, 0.87 * m, furniture);
      for (let j = 0; j < 6; j++) {
        const a = j * Math.PI / 3;
        s += chair(X - 1.12 * m * Math.sin(a), y + 1.12 * m * Math.cos(a), m, t, j * 60);
      }
    } else if (v === "island") {
      s += P.desk(X / m - 1.25, y / m - 0.64, 2.5, 1.28, m);
      for (const d of [-1, 1]) {
        for (const dx of [-0.625, 0.625]) s += chair(X + dx * m, y + d * 0.9 * m, m, t, d > 0 ? 0 : 180);
        s += chair(X + d * 1.51 * m, y, m, t, -d * 90);
      }
    } else {
      for (const d of [-1, 1]) {
        const up = v === "parallel" || (v === "facing" ? d > 0 : d < 0);
        const deskY = v === "parallel" ? d * 0.69 - 0.27 : d * (v === "facing" ? 0.33 : 1.03);
        for (let j = -1; j <= 1; j++) {
          const x = X + j * (v === "facing" ? 1.32 : 1.48) * m;
          s += P.desk(x / m - 0.66, y / m + deskY - 0.33, 1.32, 0.66, m) +
            chair(x, y + (deskY + (up ? 0.59 : -0.59)) * m, m, t, up ? 0 : 180);
        }
      }
    }
    return s;
  }

  function crowd(b, v) {
    const { t, h, row } = b;
    const max = largest(row, a => quantity(a, 20), 20);
    const rows = Math.max(2, 2 * Math.ceil(Math.sqrt(max / 3) / 2)), cols = Math.ceil(max / rows);
    const y = (h - 30) / 2, height = h - 56, pitch = (height - 11) / rows;
    const people = places(rows * cols, quantity(v, 20));
    const m = Math.min(44, pitch / 0.64, 246 / cols / 0.58);
    let s = line(5, y, W - 5, y, { stroke: "#C5C9D0", dash: "6 5" });
    for (const d of [-1, 1]) {
      const wy = y + d * height / 2;
      s += slab(0, wy, W, wy, 6) +
        arrow(d > 0 ? 271 : 30, y + d * height / 4, d > 0 ? 294 : 7, y + d * height / 4, { stroke: edge, head: 6 });
    }
    for (const k of people) {
      const r = Math.floor(k / cols), c = k % cols, direction = r < rows / 2 ? -1 : 1;
      const px = 28 + (c + 0.5 + 0.12 * Math.sin(r * 4 + c * 3)) * 245 / cols;
      const py = y + (r - rows / 2 + 0.5 + 0.065 * Math.cos(k * 4)) * pitch;
      s += person(px, py, m, t, -direction * 90 + (k % 3 - 1) * 6);
    }
    return s + main(b, countLabel(b, v), typeof v !== "string");
  }

  // 共用同一个正立面和背影，玻璃内的景物由远到近叠放。
  function windowView(x, y, w, h, v) {
    let s = rect(0, 0, w, h, { fill: v === "green" || v === "city" ? "#E9EFF1" : white });
    if (v === "wall") {
      s += rect(0, 0, w, h, { fill: "#E1E2E3" });
      for (let j = 0; j < 5; j++) {
        const y0 = j * h / 5;
        s += line(0, y0, w, y0, { stroke: white, sw: 1.2 });
        for (let i = 0.5 * (j % 2); i < 6; i++) s += line(i * w / 6, y0, i * w / 6, y0 + h / 5, { stroke: white });
      }
    } else if (v === "city") {
      [0.5, 0.72, 0.4, 0.57, 0.82, 0.45, 0.64, 0.3].forEach((f, j) => {
        s += rect(j * w / 8, h * (1 - f), w / 8 + 0.1, f * h, { fill: "#C6D1D6" });
      });
      [0.32, 0.6, 0.39, 0.28, 0.44, 0.64, 0.24].forEach((f, j) => {
        const x0 = w / 7 * j, y0 = h * (1 - f);
        s += rect(x0, y0, w / 7, h - y0, { fill: j % 2 ? "#8E9CA6" : "#A8B4BD" });
        for (let k = y0 + 5; k < h - 3; k += 7) {
          for (let p = 0; p < 3; p++) s += rect(x0 + 4 + 7 * p, k, 4, 2.5, { fill: "#E3EAED" });
        }
      });
    } else if (v === "green") {
      s += rect(0, 0.65 * h, w, 0.35 * h, { fill: "#C0D1BE" });
      for (let j = 0; j < 6; j++) {
        const cx = (j + 0.5) * w / 6, cy = h * (0.32 + (j * 5 % 7) * 0.055), r = w / 12;
        s += group(path("M-15 5 Q-18-6 -10-9 Q-9-19 1-18 Q12-19 13-7 Q20-3 15 8 Q11 17 1 15 Q-12 18 -15 5Z",
          { fill: ["#95B09A", "#779881", "#ABC2A9"][j % 3] }), cx, cy, { scale: F(r / 17) }) +
          line(cx, h, cx, cy + 1, { stroke: "#627E6B", sw: 1.8 }) +
          line(cx, cy + 11, cx + (j % 2 ? 8 : -8), cy + 4, { stroke: "#627E6B", sw: 1.2 });
      }
    }
    for (const fx of [0.28, 0.72]) s += line(fx * w, 0, fx * w, h, { stroke: white, sw: 5 }) + line(fx * w, 0, fx * w, h, thin);
    s += rect(0, 0, w, h, { stroke: edge, sw: 1.6 }) + rect(-4, h, w + 8, 3.5, furniture);
    return group(s, x, y);
  }

  function backDesk(y, m, t, books) {
    const x = X, top = y - 0.72 * m;
    return table(x - 71, x + 71, y, m) +
      (books ? rect(x + 32, top - 4, 23, 4, furniture) + line(x + 29, top - 6, x + 52, top - 6, thin) : "") +
      group(path("M-.20 .43 L-.23 .88 Q-.23 .965 -.11 .99 L.11 .99 Q.23 .965 .23 .88 L.20 .43Z", { fill: t.c }) +
        path("M-.18 .88 L-.28 .74 L-.35 .74 M.18 .88 L.28 .74 L.35 .74", { stroke: t.c, sw: 0.085 }) +
        path("M-.115 .48 V.053 M.115 .48 V.053", { stroke: t.c, sw: 0.1 }) +
        rect(-0.045, 0.97, 0.09, 0.115, { fill: t.c }) + circle(0, 1.15, 0.1, { fill: t.c }),
        x, y, { scale: m + " " + -m }) +
      line(x, y - 0.43 * m, x, y - 2, thin) + line(x - 0.22 * m, y - 2, x + 0.22 * m, y - 2, thin) +
      rect(x - 0.215 * m, y - 0.67 * m, 0.43 * m, 0.26 * m, { ...furniture, r: 2 });
  }

  function plant(x, y, size) {
    const leaf = (angle, length, fill) => group(
      path("M0 0 Q-12-12 0-31 Q10-13 0 0Z", { fill }) +
      path("M0 2 Q-1-7 0-21", { stroke: "#5D7867", sw: 0.8 }), 0, -19, { rot: angle, scale: length });
    return group(leaf(-25, 1.32, "#96B49B") + leaf(22, 1.52, "#769881") + leaf(64, 0.83, "#88A78F") +
      leaf(-62, 0.93, "#6B907B") + leaf(1, 1.04, "#587F69") + leaf(40, 0.88, "#A1BA9B") +
      path("M-12-18H12L9 0H-9Z", { ...furniture, sw: F(1.2 / size) }) +
      line(-12, -14, 12, -14, { stroke: edge, sw: F(1 / size) }), x, y, { scale: size });
  }

  // 百分比取立面净宽的相应比例，两侧等宽。该投影是示意，不从盆数反推绿视率。
  function greenWall(y, pct) {
    const w = (W - 28) * pct / 200, h = y - 11;
    if (!w) return "";
    const cols = Math.ceil(w / 17), rows = Math.ceil(h / 22);
    let s = rect(0, 0, w, h, { fill: "#C8D7C9" });
    for (let j = 0; j < cols; j++) {
      const width = w / cols, step = h / rows, x = (j + 0.5) * width;
      s += line(x, 0, x, h, { stroke: "#8EA997", sw: 0.9 });
      for (let k = 0; k < rows; k++) {
        const leaf = path("M0 8 Q-9 5 -7-4 Q-1-2 0 8 M0 1 Q7-1 7-10 Q0-8 0 1Z",
          { fill: ["#769580", "#94AF98", "#63846F"][(k + j * 2) % 3] });
        s += group(leaf, x, step * (k + 0.5), { scale: F(width / 16) + " " + F(step / 21) });
      }
    }
    return group(s, 14, 11) + group(s, W - 14, 11, { scale: "-1 1" });
  }

  function potsOnShelves(b, v, y, m) {
    const n = quantity(v, 6), max = largest(b.row, a => quantity(a, 6), 6);
    let s = "";
    if (max <= 6) {
      for (const d of [-1, 1]) {
        s += rect(X + d * 104 - 26, y - 1.15 * m, 52, 3, furniture);
      }
      const spots = [[104, 0, 0.81], [51, 0.72, 0.53], [104, 1.15, 0.62]];
      for (let j = 0; j < n; j++) {
        const [dx, dy, size] = spots[Math.floor(j / 2)];
        s += plant(X + (j % 2 ? dx : -dx), y - dy * m, +F(size * m / 51));
      }
      return s;
    }
    const cols = max > 8 ? 3 : 2, step = m * (max > 12 ? 0.46 : 0.84);
    for (let r = 1; r < Math.ceil(max / (cols * 2)); r++) {
      s += rect(16, y - step * r, 61, 2.6, furniture) + rect(W - 77, y - step * r, 61, 2.6, furniture);
    }
    for (let j = 0; j < n; j++) {
      const col = Math.floor(j / 2) % cols, r = Math.floor(j / (2 * cols));
      const dx = cols === 2 ? 90 + 28 * col : 84 + 20 * col;
      const size = Math.min(0.55, m / 88) * (max > 12 ? 0.58 : cols === 3 ? 0.76 : 1) * (col % 2 ? 0.78 : 1);
      s += plant(X + (j % 2 ? dx : -dx), y - step * r, +size.toFixed(3));
    }
    return s;
  }

  function elevation(b, v, kind) {
    const { h, t, row } = b;
    const pots = kind === "plants", y = h - (pots ? 36 : 10), m = (y - 11) / 2.18;
    let s = slab(10, 8, W - 10, 8) + slab(12, 8, 12, y, 4) + slab(W - 12, 8, W - 12, y, 4);
    if (kind === "view" && v !== "none") s += windowView(54, 0.17 * y, W - 108, y * 0.45, v);
    if (kind === "colour") {
      // 保留色样本身的 RGB。高饱和色也只用于小块墙板。
      const vivid = row.some(hex => {
        const rgb = hex.slice(1).match(hex.length === 4 ? /./g : /../g).map(c => parseInt(c.length === 1 ? c + c : c, 16));
        return Math.max(...rgb) - Math.min(...rgb) > 100;
      });
      const width = vivid ? 112 : 185, height = y * (vivid ? 0.22 : 0.36);
      s += rect(X - width / 2, 0.33 * y - height / 2, width, height, { fill: v, stroke: "#BABEC4" });
    }
    if (pots && v.pct != null) s += greenWall(y, v.pct);
    s += backDesk(y, m, t, !pots);
    if (pots && v.pct == null) s += potsOnShelves(b, v, y, m);
    if (pots) s += main(b, countLabel(b, v, true), typeof v !== "string");
    return s + slab(10, y + 2, W - 10, y + 2, 4);
  }

  function ceiling(b, v) {
    const { h, t, row } = b;
    const m = (h - 29) / largest(row, n => n, 1.68), y = h - 13, top = y - m * v;
    const door = Math.min(v, 2.05) * m;
    return slab(18, top - 3, 212, top - 3, 6) + slab(21, top - 1, 21, y, 6) +
      rect(45, y - door, 0.89 * m, door, furniture) + circle(45 + 0.77 * m, y - 0.96 * m, 1.8, { fill: edge }) +
      standing(145, y, m, t) + slab(18, y + 3, 212, y + 3, 6) +
      dim(215, top, 215, y, t) + b.label(257, (y + top) / 2 + 6, withUnit(b.value, "m"), 19, 72);
  }

  function room(b, v) {
    const { h, t, row } = b;
    // 整行一次决定平面朝向，尽量把长边放在图的横向。
    const maxW = largest(row, a => a.w, 0), maxD = largest(row, a => a.d, 0);
    const m = Math.min(166 / Math.max(maxW, maxD), (h - 26) / Math.min(maxW, maxD));
    const w = (maxW >= maxD ? v.w : v.d) * m, d = (maxW >= maxD ? v.d : v.w) * m;
    const x = 92 - w / 2, y = h / 2 - d / 2, door = Math.min(Math.max(0.86 * m, 9), w * 0.42, d * 0.4);
    const hinge = 0.11 * w, sw = clamp(m * 0.12, 3, 6), L = v.shape === "L", cx = w / 2, cy = d / 2;
    const floor = L ? `M0 0H${F(cx)}V${F(cy)}H${F(w)}V${F(d)}H0Z` : `M0 0H${F(w)}V${F(d)}H0Z`;
    let s = path(floor, { fill: t.soft, opacity: 0.56 }) +
      (L ? slab(-sw / 2, 0, cx + sw / 2, 0, sw) + slab(cx, 0, cx, cy, sw) + slab(cx - sw / 2, cy, w + sw / 2, cy, sw) + slab(w, cy, w, d + sw / 2, sw)
        : slab(0, 0, w, 0, sw) + slab(w, -sw / 2, w, d + sw / 2, sw)) +
      slab(0, -sw / 2, 0, d + sw / 2, sw) +
      slab(0, d, hinge, d, sw) + slab(hinge + door, d, w, d, sw) +
      line(hinge, d, hinge, d - door, thin) +
      path("M" + F(hinge) + " " + F(d - door) + "a" + F(door) + " " + F(door) + " 0 0 1 " + F(door) + " " + F(door), { stroke: edge, dash: "3 3" });
    // 房间很大时人缩得看不见，换成一根比例尺
    if (m >= 16) s += person(w * (L ? 0.3 : 0.58), d * (L ? 0.62 : 0.48), m, t, -55);
    else {
      const n = [1, 2, 5, 10, 20, 50].find((q) => q * m >= 22) || 50, q = n * m, bx = w / 2 - q / 2 + (L ? 0 : door / 2), by = d - Math.max(12, d * 0.16);
      if (q < w * 0.7) s += line(bx, by, bx + q, by, { stroke: t.deep, sw: 1.4 }) + line(bx, by - 3, bx, by + 3, { stroke: t.deep, sw: 1.4 }) + line(bx + q, by - 3, bx + q, by + 3, { stroke: t.deep, sw: 1.4 }) + text(bx + q / 2, by - 6, n + " m", { size: 11, fill: t.deep, anchor: "middle" }).svg;
    }
    // 形状已经画出来了，旁边只写数
    const all = String(b.value).trim(), raw = all.replace(/^(?:L|ㄱ|长方|矩|正方|方|직사각|정사각|rectangular|square)[\s-]*(?:字?[形型]|자?형|shaped?)?[\s:：,，]*/i, "") || all, norm = raw.normalize("NFKC");
    const label = v.explicit && /^[\d.,\s×x*]+$/i.test(norm) ? raw + " m" : withUnit(raw, "m²");
    const showArea = v.explicit && /^[\d.,\s×x*m米]+$/i.test(norm) && measure(label, 15, 500) <= 112;
    return group(s, x, y) + (showArea
      ? b.label(238, h / 2 - 4, num(v.area) + " m²", 19, 112) + b.label(238, h / 2 + 18, label, 15, 112)
      : b.label(238, h / 2 + (v.explicit ? 6 : -2), label, 19, 112) + (v.explicit ? "" : text(238, h / 2 + 20, word(b, "形状是示意", "shape is schematic", "형태는 예시"), { size: 12, fill: "#6B7280", anchor: "middle", ...(/^(kr|ko)$/.test(b.lang) ? { font: FONT_KR } : {}) }).svg));
  }

  // 照片、显示器和实景复用相同的窗格和矮柜，使内容和媒介能分开辨认。
  function interior(x, y, w, h) {
    const x0 = x + 0.12 * w, y0 = y + 0.14 * h, k = Math.min(1.2, w / 50);
    const pen = { stroke: edge, sw: k };
    return rect(x, y, w, h, { ...furniture, sw: k }) +
      rect(x0, y0, 0.46 * w, 0.48 * h, { ...pen, fill: "#E4E7EB" }) +
      line(x0 + 0.23 * w, y0, x0 + 0.23 * w, y0 + 0.48 * h, pen) +
      rect(x + 0.43 * w, y + 0.72 * h, 0.5 * w, 0.28 * h, { ...pen, fill: white }) +
      line(x + 0.68 * w, y + 0.72 * h, x + 0.68 * w, y + h, pen);
  }

  function medium(b, v) {
    const { t, h } = b;
    const y = h - 12, m = (y - 15) / 1.93, top = y - 0.72 * m, x = 75;
    let s = slab(14, 10, W - 14, 10) + slab(14, y + 2, W - 14, y + 2, 4);
    if (v === "real") {
      return s + standing(x, y, m, t) + interior(123, 14, 149, y - 14) + slab(275, 10, 275, y);
    }
    const vr = v === "vr";
    s += table(x + m * 0.24, 259, y, m) + seated(x, y, m, t, false, v);
    if (vr) return s;
    const photo = v === "photo", w = m * (photo ? 0.60 : 1.05), ht = 0.66 * w;
    const cx = photo ? 165 : 190, cy = top - ht / 2 - (photo ? 0 : m * 0.16);
    const ex = x + m * 0.16, ey = y - m * 1.15;
    s += line(ex, ey, cx - w / 2, cy, { stroke: t.deep, sw: 1.4, dash: "4 4" });
    if (photo) {
      s += line(cx, cy, cx + 0.64 * w, top, thin) + rect(cx - w / 2, cy - ht / 2, w, ht, furniture) +
        interior(cx - w / 2 + 3, cy - ht / 2 + 3, w - 6, ht - 7);
    } else {
      s += line(cx, cy, cx, top, { stroke: edge, sw: 4 }) + line(cx - 15, top - 1, cx + 15, top - 1, { stroke: edge, sw: 2 }) +
        rect(cx - w / 2, cy - ht / 2, w, ht, { fill: wall }) + interior(cx - w / 2 + 3, cy - ht / 2 + 3, w - 6, ht - 8);
    }
    return s;
  }

  function thermometer(x, y, length, color, fraction) {
    let s = line(x, y, x, y - length, { stroke: edge, sw: 13 }) + circle(x, y, 11, { ...furniture }) +
      line(x, y, x, y - length, { stroke: white, sw: 10 });
    for (let j = 0; j <= 10; j++) {
      const py = y - 13 - (length - 14) * j / 10;
      s += line(x + 10, py, x + (j % 5 ? 14 : 20), py, thin);
    }
    if (color) s += line(x, y, x, y - 13 - (length - 14) * fraction, { stroke: color, sw: 6 }) + circle(x, y, 8, { fill: color });
    return s;
  }

  function temperature(b, v) {
    const { t, h, row } = b, y = h - 13, m = (y - 15) / 2.32;
    const min = -largest(row, a => -a, -14), max = largest(row, a => a, 34);
    const c = v < 21 ? "#729DB9" : v > 26 ? "#C57F69" : "#929A91";
    return slab(16, 11, 16, y) + slab(13, 10, 168, 10) + slab(13, y + 2, 168, y + 2, 4) +
      standing(108, y, m, t) + rect(34, y - m * 1.51, 18, 11, furniture) +
      line(39, y - m * 1.51 + 5, 47, y - m * 1.51 + 5, thin) +
      thermometer(189, y - 13, y - 36, c, (v - min) / (max - min)) + b.label(254, h / 2 + 6, num(v) + " °C");
  }

  const renderers = { distance, partition, screen, light, noise, density, layout, view: elevation,
    plants: elevation, ceiling, room, colour: elevation, medium, temperature, crowd };

  // 缺值时只画场景母题，不渲染一组看似真实的默认实验条件。
  function motif(kind, t) {
    switch (kind) {
      case "distance": return slab(-50, -25, -50, 25) + slab(50, -25, 50, 25);
      case "partition": return table(-55, 55, 29, 53) + line(0, -31, 0, 29, { stroke: t.c, sw: 5, dash: "6 4" });
      case "screen": return rect(-43, -32, 86, 52, furniture) + slab(0, 20, 0, 32) + slab(-17, 32, 17, 32);
      case "light": return slab(-51, -34, 51, -34) + pendant(0, -34, 1, 48) + table(-48, 48, 37, 31);
      case "noise": return speaker(0, 31, 84, false);
      case "density": return P.chair(0, 0, 108);
      case "layout": return P.desk(-0.5, -0.23, 1, 0.46, 77) + P.chair(0, 0.5, 64);
      case "view": return windowView(-46, -29, 92, 55, "");
      case "plants": return path("M0 32V-6Q0-34 33-34Q33-4 0-4M0 13Q-34 13-34-16Q0-16 0 13", { stroke: wall, sw: 3 });
      case "ceiling": return slab(-43, -30, 43, -30) + slab(-43, 30, 43, 30) + slab(-40, -30, -40, 30);
      case "room": return rect(-42, -31, 84, 62, { fill: white, stroke: wall, sw: 5 }) + line(18, -30, 18, 5, thin);
      case "colour": return rect(-34, -31, 50, 50, furniture) + rect(-16, -18, 50, 50, { ...furniture, fill: t.soft });
      case "medium": return interior(-42, -27, 84, 54);
      case "temperature": return thermometer(-4, 29, 60);
      case "crowd": return slab(-57, -29, 57, -29) + slab(-57, 29, 57, 29) +
        arrow(30, -10, -30, -10, { stroke: t.deep }) + arrow(-30, 10, 30, 10, { stroke: t.deep });
      default: return P.desk(-0.64, -0.42, 1.28, 0.84, 66, { laptop: true });
    }
  }

  function fallback(b, kind, value) {
    let s = typeof value === "string" || Number.isFinite(value) ? String(value) : "";
    s = s.replace(/[\u0000-\u001f\u007f-\u009f\ud800-\udfff\ufffe\uffff]/gu, " ").trim();
    const label = !s || /^(?:NaN|undefined|[+-]?Infinity)$/i.test(s) ? "—" : s;
    // 原文中的富文本记号和异常值字样不交给引擎解释。
    const literal = label.replace(/\*(?=\*)|\{(?=[otgbry]:)|N(?=aN)|I(?=nfinity)|u(?=ndefined)/g, "$&\u200b");
    return group(motif(kind, TONES.grey), X, (b.h - 48) / 2, { opacity: 0.5 }) + b.label(X, b.h - 22, literal, 17);
  }

  let serial = 0;
  function draw(kind, value, box) {
    const id = "atlas-scene-" + ++serial;
    const clip = (x, y, w, h, s) => group('<defs><clipPath id="' + id + '">' +
      rect(0, 0, w, h, { fill: white }) + '</clipPath></defs><g clip-path="url(#' + id + ')">' + s + "</g>", x, y);
    try {
      const o = box || {};
      const coord = (n, def) => Number.isFinite(n) && Math.abs(n) < 1e8 ? n : def;
      const x = coord(o.x, 0), y = coord(o.y, 0), w = Math.max(0, coord(o.w, W)), height = Math.max(0, coord(o.h, 152));
      if (!w || !height) return clip(x, y, w, height, "");
      const scale = Math.min(w / W, height / 152), h = clamp(height / scale, 152, 186);
      const tone = typeof o.tone === "string" && own(TONES, o.tone) ? TONES[o.tone] : o.tone || {};
      const t = {};
      for (const k of ["c", "soft", "deep"]) {
        t[k] = typeof tone[k] === "string" && /^#(?:[a-f\d]{3}|[a-f\d]{6})$/i.test(tone[k]) ? tone[k] : TONES.grey[k];
      }
      // 距离、隔断的标注在图下方或上方，任一列折行时整行共同留出第二行。
      const v = parse(kind, value), row = [v];
      const lengthUnit = kind === "partition" ? "mm" : kind === "distance" ? "m" : "";
      const wraps = raw => lengthUnit && measure(withUnit(raw, lengthUnit), 15, 700) > W - 18;
      let extra = v != null && wraps(value) ? 19 : 0;
      if (v != null && Array.isArray(o.all)) {
        for (const j of Object.keys(o.all)) {
          if (+j === o.i) continue;
          const u = parse(kind, o.all[j]);
          if (u != null) {
            row.push(u);
            if (wraps(o.all[j])) extra = 19;
          }
        }
      }
      const label = (px, py, s, size = 19, width = W - 18) => {
        s = s.replace(/\s+/g, " ");
        const weight = size === 19 ? 700 : 500, font = /^(kr|ko)$/.test(o.lang) ? FONT_KR : undefined;
        const wide = str => measure(str, size, weight, font);
        if (size > 15 && wide(s) > width) size = 15;
        let scaleX = 1;
        if (wide(s) > width) {
          // 先按尺寸分界或单词换行。长串没有断点时仍保留完整原文。
          const pair = v != null && (s.match(/^(.+?[×x*])\s*(\d.+)$/i) || s.match(/^(.+?)\s+(\d+\.?\d*\s*(?:英寸|in\b).*)$/i));
          let lines = pair ? pair.slice(1) : wrap(s, width, size, weight, font);
          if (lines.length !== 2) {
            const chars = Array.from(s), mid = Math.ceil(chars.length / 2);
            lines = [chars.slice(0, mid).join(""), chars.slice(mid).join("")];
          }
          scaleX = Math.min(1, width / Math.max(...lines.map(wide)));
          s = lines.join("\n");
          py = clamp(py - 10, 18, h - 26);
        }
        const opts = { size, weight, font, anchor: "middle", fill: v == null ? TONES.grey.deep : t.deep, lh: 1.25 };
        const x0 = scaleX === 1 ? px : 0;
        let svg;
        if (typeof o.tx === "function") {
          try {
            const result = o.tx(x0, py, s, opts);
            if (result && typeof result.svg === "string" && !/NaN|undefined|Infinity/.test(result.svg)) svg = result.svg;
          } catch (_) { /* 字体回调不可用时沿用核心图元 */ }
        }
        if (!svg) svg = text(x0, py, s, opts).svg;
        return scaleX === 1 ? svg : group(svg, px, 0, { scale: scaleX + " 1" });
      };
      const b = { h, t, row, value, label, extra, lang: typeof o.lang === "string" ? o.lang : "zh" };
      const inner = v == null ? fallback(b, kind, value) : renderers[kind](b, v, kind);
      const out = rect(0, 0, w, height, { fill: o.hl ? white : "#F5F6F7" }) +
        group(inner, (w - scale * W) / 2, (height - scale * h) / 2, { scale });
      return clip(x, y, w, height, out);
    } catch (_) {
      return clip(0, 0, 0, 0, "");
    }
  }

  root.AtlasScenes = { draw, kinds, parse };
})(typeof window !== "undefined" ? window : globalThis);

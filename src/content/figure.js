/* 读论文提问卡 1.5.1：图表助手。设计见 开发\设计\图表助手\（Gemini 的读图提示词与界面建议、Codex 的表格逐格比对）
   RCTable：两份表格（MinerU 的 HTML、看图模型读的格子）对齐、逐格比较（Codex 写的，30 个测试在 开发\设计\图表助手\tablecheck_codex_test.js）。
   RCFig：把框出来的图或表交给看图模型读字、翻译；表格再拿 MinerU 读一遍逐格核对，对不上的格子请看图模型看图裁决。
   ai.js、mineru.js 之后读进来。 */

var RCTable = (() => {
function parseHtmlTable(html) {
  const g = [];

  const entities = new Map(Object.entries({
    nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'",
    minus: "−", ndash: "–", mdash: "—", plusmn: "±",
    times: "×", sup2: "²", sup3: "³", ast: "*"
  }));

  let r = -1;
  let c = 0;
  let cell = null;
  let depth = 0;

  // 将当前单元格写入所有覆盖的位置
  function flush() {
    if (!cell) return;

    const { h, w, parts } = cell;
    const s = parts.join("").trim();

    // 跳过前面 rowspan 已经占用的位置
    for (let j = c; j < c + w; j++) {
      if (j >= 4096) throw RangeError("表格过宽");
      if (g[r][j] !== undefined) c = j + 1;
    }

    if ((r + h) * (c + w) > 1e6) {
      throw RangeError("表格过大");
    }

    for (let i = r; i < r + h; i++) {
      const row = g[i] || (g[i] = []);

      for (let j = c; j < c + w; j++) {
        row[j] = s;
      }
    }

    c += w;
    cell = null;
  }

  // 分离注释、标签与普通文本，允许属性中出现 >
  const tokens =
    /<!--[\s\S]*?-->|<\/?[a-z](?:"[^"]*"|'[^']*'|[^'">])*>|[^<]+|</gi;

  for (const [t] of html.matchAll(tokens)) {
    if (t.startsWith("<!--")) continue;

    const tag = /^<(\/?[\w-]+)/.exec(t)?.[1].toLowerCase();

    // 只读取第一张表，跳过嵌套表
    if (tag === "table") {
      depth++;
      continue;
    }

    if (tag === "/table" && --depth <= 0) break;
    if (depth > 1) continue;

    if (tag === "tr") {
      flush();
      r++;

      if (!g[r]) g[r] = [];

      c = 0;
    } else if (["td", "th"].includes(tag)) {
      // 容忍省略 </td> 或 </th>
      flush();

      if (r < 0) {
        r = 0;
        g[0] = [];
      }

      const span = key => Number(
        new RegExp(
          "\\s" + key + "\\s*=\\s*['\"]?(\\d+)",
          "i"
        ).exec(t)?.[1]
      ) || 1;

      cell = {
        h: span("rowspan"),
        w: span("colspan"),
        parts: []
      };
    } else if (["/td", "/th", "/tr"].includes(tag)) {
      flush();
    } else if (cell && !tag) {
      // 解码 HTML 实体
      cell.parts.push(
        t.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (raw, k) => {
          if (k[0] !== "#") return entities.get(k) ?? raw;

          const n = Number(k.slice(1).replace(/^x/i, "0x"));

          return n <= 0x10ffff
            ? String.fromCodePoint(n)
            : raw;
        })
      );
    } else if (
      cell &&
      ["br", "sup", "sub", "/sup", "/sub"].includes(tag)
    ) {
      // 保留上下标语义，交给 normCell 处理
      cell.parts.push(tag === "br" ? "\n" : t);
    }
  }

  flush();

  // 补齐矩形网格
  const w = g.reduce(
    (m, row) => Math.max(m, row.length), 0
  );

  if (w * g.length > 1e6) throw RangeError("表格过大");

  return g.map(row =>
    Array.from({ length: w }, (_, j) => row[j] ?? "")
  );
}

function normCell(value) {
  let s = String(value ?? "")

    // 必须在 NFKC 之前提取上下标语义
    .replace(
      /<(sup|sub)\b[^>]*>(.*?)<\/\1>/gis,
      (_, k, v) =>
        (k.toLowerCase() === "sup" ? "^" : "_") +
        "{" + v + "}"
    )

    // Unicode 上标、下标
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁽⁾ⁿⁱ]+/gu, "^{$&}")
    .replace(/[₀-₉₊₋₍₎]+/gu, "_{$&}")

    // 全角半角、兼容字符
    .normalize("NFKC")

    // 各种负号、连字符、破折号
    .replace(/[‐‑‒–—―−﹣]/g, "-")
    .replace(/[∗⋆]/g, "*")

    // 换行及 LaTeX 数学环境
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/\$([^$]*)\$/g, "$1")

    // 常见 LaTeX 数学记号
    .replace(/\\pm(?![a-zA-Z])/g, "±")
    .replace(/\\times(?![a-zA-Z])/g, "×")
    .replace(/\\(?:ast|star)\b/g, "*")
    .replace(/\\%/g, "%")
    .replace(/\\[,;!]/g, "")

    // 压缩空白，移除数学符号周围的空白
    .trim()
    .replace(/\s+/g, " ")
    .replace(/\s*([±×^_%*(){}])\s*/g, "$1")

    // ^{2} → ^2，显著性星号保留
    .replace(/([_^])\{([^{}]+)\}(?![\d])/g, "$1$2")
    .replace(/\^(?=\*)/g, "")

    // - 0.12 → -0.12
    .replace(/^([+-]) +(?=\d|\.)/, "$1")

    // 只移除符合三位分组规则的千位分隔符
    .replace(
      /(^|[^\d.,])(\d{1,3}(?:[, ]\d{3})+)(?!\d|,\d)/g,
      (_, p, n) => p + n.replace(/[, ]/g, "")
    );

  // 仅将完整数值、科学计数法、百分数及其星号后缀
  // 送入数值规范化，避免误改普通文字
  const m =
    /^([+-]?)(\d*\.?\d+|\d+\.)(?:(?:[eE]|×10\^)([+-]?\d+))?(%?\**)$/
      .exec(s);

  if (!m) return s;

  const [, sign, num, exp = "0", suffix] = m;

  const [whole, frac = ""] = num.split(".");

  // 删除无意义的前导零
  const digits = (whole + frac).replace(/^0+/, "");

  // -0、0.00 等统一为 0
  if (!digits) return "0" + suffix;

  // 有效数字与十进制指数分开计算
  const sig = digits.replace(/0+$/, "");

  const power =
    BigInt(exp) +
    BigInt(digits.length - sig.length - frac.length);

  // 极大或极小的指数保留科学计数形式
  let body = sig + "e" + power;

  if (power >= 0n && power <= 20n) {
    body = sig + "0".repeat(Number(power));
  }

  if (power < 0n && power >= -20n) {
    const k = sig.length + Number(power);

    body = k > 0
      ? sig.slice(0, k) + "." + sig.slice(k)
      : "0." + "0".repeat(-k) + sig;
  }

  return (sign === "-" ? "-" : "") + body + suffix;
}

function similarity(x, y) {
  if (x === y) return 1;

  function grams(s) {
    const a = ["", ...s, ""];
    const set = new Set();

    for (let i = 1; i < a.length; i++) {
      // 使用 JSON 编码，避免边界字符发生碰撞
      set.add(JSON.stringify([a[i - 1], a[i]]));
    }

    return set;
  }

  const a = grams(x);
  const b = grams(y);

  let n = 0;

  for (const g of a) {
    if (b.has(g)) n++;
  }

  return n / (a.size + b.size - n);
}

// 前缀动态规划
// 返回每一步消耗的原始下标，空数组表示缺失
function align(n, m, score, merge) {
  const dp = Array.from(
    { length: n + 1 },
    () => Array(m + 1)
  );

  dp[0][0] = { cost: 0 };

  for (let i = 0; i <= n; i++) {
    for (let j = 0; j <= m; j++) {

      // 尝试一种转移，保留代价最小的路径
      function tryStep(p, q, cost) {
        const v = dp[i - p][j - q].cost + cost;

        if (!dp[i][j] || v < dp[i][j].cost) {
          dp[i][j] = { cost: v, p, q };
        }
      }

      // 1:1 匹配
      if (i && j) {
        tryStep(1, 1, 1 - score(i - 1, j - 1));
      }

      // 单边多一行或多一列
      if (i) tryStep(1, 0, 0.6);
      if (j) tryStep(0, 1, 0.6);

      // 2:1 合并
      if (merge && i >= 2 && j && merge(i - 2, j - 1, true)) {
        tryStep(2, 1, 0.45);
      }

      // 1:2 合并
      if (merge && j >= 2 && i && merge(i - 1, j - 2, false)) {
        tryStep(1, 2, 0.45);
      }
    }
  }

  // 从右下角回溯
  const out = [];

  const range = (i, p) =>
    Array.from({ length: p }, (_, k) => i - p + k);

  while (n || m) {
    const { p, q } = dp[n][m];

    out.push([
      range(n, p),
      range(m, q)
    ]);

    n -= p;
    m -= q;
  }

  return out.reverse();
}

function alignTables(a, b) {
  const norm = t => t.map(row => row.map(normCell));

  const A = norm(a);
  const B = norm(b);

  // 第一阶段：按整行内容对齐
  const keys = t => t.map(
    row => row.filter(Boolean).join(" ")
  );

  const x = keys(A);
  const y = keys(B);

  const rows = align(
    a.length,
    b.length,
    (i, j) => similarity(x[i], y[j])
  ).map(([u, v]) => [
    u[0] ?? null,
    v[0] ?? null
  ]);

  // 只有双边都存在的行才参与列对齐
  const pairs = rows.filter(
    ([i, j]) => i !== null && j !== null
  );

  const width = t => t.reduce(
    (w, row) => Math.max(w, row.length), 0
  );

  // 第二阶段：按已对齐行计算两列的平均相似度
  function score(c, d) {
    let total = 0;
    let count = 0;

    for (const [i, j] of pairs) {
      const u = A[i][c];
      const v = B[j][d];

      // 双方都为空的格子不提供匹配证据
      if (u || v) {
        total += similarity(u ?? "", v ?? "");
        count++;
      }
    }

    return count ? total / count : 0.5;
  }

  // 判断相邻两列是否疑似被合并
  function merge(c, d, left) {
    let hits = 0;
    let count = 0;

    for (const [i, j] of pairs) {
      const [u, v, w] = left
        ? [A[i][c], A[i][c + 1], B[j][d]]
        : [B[j][d], B[j][d + 1], A[i][c]];

      if (u || v || w) count++;

      if (
        u && v && w &&
        (u + v).replace(/\s/g, "") === w.replace(/\s/g, "")
      ) {
        hits++;
      }
    }

    // 至少一行命中，且命中率不低于一半
    return hits > 0 && hits * 2 >= count;
  }

  const cols = [];
  const merges = [];

  for (const [u, v] of align(width(a), width(b), score, merge)) {

    // 记录疑似合并关系，供界面单独标记
    if (u.length === 2 || v.length === 2) {
      merges.push({
        c: cols.length,
        a: u,
        b: v
      });
    }

    // 展开为公共网格，保留所有原始列
    for (let k = 0; k < Math.max(u.length, v.length); k++) {
      cols.push([
        u[k] ?? null,
        v[k] ?? null
      ]);
    }
  }

  return { rows, cols, merges };
}

function diffCells(a, b, { rows, cols }) {
  const out = [];

  rows.forEach(([i, j], r) => {
    cols.forEach(([u, v], c) => {
      const x = a[i]?.[u] ?? null;
      const y = b[j]?.[v] ?? null;

      // 双方均不存在，不生成虚假差异
      if (x === null && y === null) return;

      const kind =
        x === null ? "onlyB" :
        y === null ? "onlyA" :
        normCell(x) === normCell(y) ? "same" :
        "differ";

      out.push({
        r,
        c,
        a: x,
        b: y,
        kind
      });
    });
  });

  return out;
}

  return { parseHtmlTable, normCell, similarity, alignTables, diffCells };
})();

var RCFig = {
  // 读图：英文提示词（Gemini 给的，坐标统一成 0–1000 的 [ymin, xmin, ymax, xmax]），只要 JSON
  PROMPT_READ: "You are a precision scientific figure and table parser. Analyze the provided image cropped from an academic paper and extract all text/data into a single strict JSON object.\n\n## Output Rules (CRITICAL)\n1. Output ONLY raw valid JSON. Do NOT wrap in markdown code fences (```json), and do NOT include any explanatory text before or after the JSON.\n2. NEVER hallucinate or guess illegible characters. If a character/number is blurry, occluded, or too small to read reliably, replace only the unreadable part with \"[?]\" and set \"legible\": false. If the entire span is unreadable, set \"text\": null and \"legible\": false.\n3. Preserve all numbers, signs (-, +, ±, <, >, ≤, ≥), units, p-values, significance asterisks (*, **, ***), footnotes markers, and scientific notation verbatim in \"text\". Do NOT round, reformat, or auto-complete sequences (e.g., do not extrapolate missing axis ticks).\n4. Translate text into concise, standard academic Simplified Chinese in \"zh\".\n   - For pure numbers, pure symbols, or single-letter panel labels (e.g., \"10\", \"0.05\", \"a\", \"B\"), keep \"zh\" identical to \"text\" for figure_labels, or set \"zh\": null for data-only table cells.\n\n## Classification\nSet \"kind\" to:\n- \"figure\": charts, plots, diagrams, microscopy/photos with labels.\n- \"table\": tabular grids (with or without title/footnotes).\n- \"composite\": a figure containing an embedded table, or multi-part mixed figure+table.\n\n## Coordinate & Angle Convention (for \"figure_labels\")\n- \"bbox\": an OBJECT {\"y0\": ymin, \"x0\": xmin, \"y1\": ymax, \"x1\": xmax} (NOT an array) with integers normalized to 0-1000 relative to THIS image's height (y) and width (x), where (0, 0) is top-left and (1000, 1000) is bottom-right. Make boxes tight around the text. Give each label its own box; never copy another label's box.\n- \"angle\": clockwise rotation in degrees matching CSS transform:\n  - 0: normal horizontal text (reads left-to-right)\n  - -90: rotated 90° counter-clockwise (reads bottom-to-top, typical Y-axis title)\n  - 90: rotated 90° clockwise (reads top-to-bottom)\n  - 180: upside-down horizontal text\n- \"role\": strictly one of [\"axis_title\", \"tick\", \"legend\", \"panel_label\", \"annotation\", \"title\", \"other\"].\n  - Use \"panel_label\" for subfigure tags like \"a\", \"(b)\", \"A\", \"C\".\n  - Use \"annotation\" for callouts, p-values, arrows/curve labels, scale bar texts inside plots.\n\n## Table Grid Convention (for \"table\")\n- Model the table as a logical grid of \"n_rows\" by \"n_cols\" AFTER expanding merged cells.\n- \"header_rows\": integer count of top rows forming column headers (supports multi-row headers).\n- Each item in \"cells\" represents one visual cell anchored at its top-left logical indices (0-based):\n  - \"r\": row index (0 .. n_rows-1)\n  - \"c\": col index (0 .. n_cols-1)\n  - \"rs\": rowspan (>= 1)\n  - \"cs\": colspan (>= 1)\n  - Empty cells: include with \"text\": \"\", \"zh\": null, \"legible\": true (or omit only if covered by a preceding cell's rs/cs).\n- Do NOT include \"bbox\" inside \"table.cells\".\n\n## JSON Schema\n{\n  \"kind\": \"figure\" | \"table\" | \"composite\",\n  \"image_quality\": \"clear\" | \"blurry\" | \"low_res\",\n  \"caption_in_crop\": { \"text\": string | null, \"zh\": string | null },\n  \"figure_labels\": [\n    {\n      \"id\": string,\n      \"role\": \"axis_title\" | \"tick\" | \"legend\" | \"panel_label\" | \"annotation\" | \"title\" | \"other\",\n      \"bbox\": { \"y0\": int, \"x0\": int, \"y1\": int, \"x1\": int },\n      \"angle\": 0 | 90 | -90 | 180,\n      \"text\": string | null,\n      \"zh\": string | null,\n      \"legible\": boolean,\n      \"note\": string | null\n    }\n  ],\n  \"table\": null | {\n    \"title\": { \"text\": string | null, \"zh\": string | null },\n    \"n_rows\": int,\n    \"n_cols\": int,\n    \"header_rows\": int,\n    \"cells\": [\n      {\n        \"r\": int,\n        \"c\": int,\n        \"rs\": int,\n        \"cs\": int,\n        \"is_header\": boolean,\n        \"text\": string,\n        \"zh\": string | null,\n        \"legible\": boolean\n      }\n    ],\n    \"footnotes\": [\n      { \"marker\": string | null, \"text\": string, \"zh\": string }\n    ]\n  }\n}\n\nIf \"kind\" is \"figure\", set \"table\": null. If \"kind\" is \"table\", set \"figure_labels\": [] (unless there are standalone graphic labels outside the grid).\n\n## Example of an illegible label (format only)\n{\"id\":\"t7\",\"role\":\"tick\",\"bbox\":{\"y0\":912,\"x0\":40,\"y1\":940,\"x1\":88},\"angle\":0,\"text\":\"12.[?]\",\"zh\":\"12.[?]\",\"legible\":false,\"note\":\"blurry\"}",
  // 逐格裁决：两边读得不一样的格子，看图判定
  PROMPT_JUDGE: "You are a strict visual table verification judge. You are given:\n1) An image of a table from an academic paper.\n2) A JSON list of \"disputed_cells\" where two upstream extractors (Source A and Source B) disagree.\n\n## Task\nFor EACH item in \"disputed_cells\", visually locate the exact cell in the image using (r, c) (0-based logical grid indices after expanding merged cells) together with \"row_anchor\" and \"col_anchor\" as semantic landmarks. Determine what the image ACTUALLY shows.\n\n## Strict Rules\n1. Output ONLY raw valid JSON. No markdown fences, no prose outside JSON.\n2. Judge independently from the image first—do NOT assume either A or B must be right.\n3. Preserve every character verbatim: signs (-, +, ±), decimal points, parentheses, superscripts/footnotes (*, †, a, b), and whitespace sensitivity where meaningful (e.g., \"12.3 (0.4)\" vs \"12.3 ± 0.4\").\n4. Choose \"verdict\" from:\n   - \"A\": Source A's reading matches the image exactly. Set \"resolved_text\" equal to \"a_text\".\n   - \"B\": Source B's reading matches the image exactly. Set \"resolved_text\" equal to \"b_text\".\n   - \"C\": BOTH A and B are wrong (or only partially right). Provide the exact true reading in \"resolved_text\" (do NOT translate; keep original language/symbols).\n   - \"unclear\": The cell in the image is too blurry, occluded, cut off, or ambiguous to decide reliably. Set \"resolved_text\": null. Do NOT guess.\n5. Write \"reason\" in Simplified Chinese, concise (<= 20 characters), explaining the visual difference (e.g., \"Image shows digit 7, A misread as 1\", \"B omitted negative sign\", \"Blurry exponent\").\n\n## Output JSON Schema\n{\n  \"adjudications\": [\n    {\n      \"id\": string,\n      \"r\": int,\n      \"c\": int,\n      \"verdict\": \"A\" | \"B\" | \"C\" | \"unclear\",\n      \"resolved_text\": string | null,\n      \"confidence\": \"high\" | \"medium\" | \"low\",\n      \"reason\": string\n    }\n  ]\n}",
  ROLES: { axis_title: "坐标轴", tick: "刻度", legend: "图例", panel_label: "子图编号", annotation: "标注", title: "标题", other: "其他" },

  vmodel() {
    return String(ReadingCard.pref("ai.vmodel", "") || "").trim();
  },
  // 1.5.2：看图可以用另一个服务（ai.vbase，空着就和文字模型同一个服务）。密钥照样按服务地址存在 Zotero 的密码库里
  vbase() {
    return String(ReadingCard.pref("ai.vbase", "") || "").trim();
  },
  // 发给看图模型用的连接：另一个服务时，地址换掉、文字模型的附加参数不带；同一个服务时 undefined（RCAI.chat 用默认的）
  vcfg(base) {
    const b = base === undefined ? this.vbase() : base;
    if (!b) return undefined;
    const c = RCAI.cfg();
    return { ...c, base: b, model: this.vmodel(), temp: "", extraText: "", extra: {}, ok: true, keySlot: "v" };
  },
  // 文字模型的服务换过、看图模型还没重测（ai.vstale）：不算好，不把论文的图发给没测过的服务
  // 这一刻看图实际用的连接（一份不会再变的副本）：共用时是文字模型的服务和它的密钥，另一个服务时是那个服务和它的密钥
  snap() {
    const v = this.vcfg();
    if (v) return { ...v };
    const c = RCAI.cfg();
    return { ...c, model: this.vmodel(), temp: "", extraText: "", extra: {}, ok: true, keySlot: "" };
  },
  ready() {
    return !!this.vmodel() && ReadingCard.pref("ai.vstale", false) !== true && (this.vbase() ? ReadingCard.pref("ai.vok", false) === true : RCAI.ready());
  },
  // 发给看图模型：一张图 + 一段话。温度 0（Claude 只认 1，就不发）；文字模型的附加参数（关思考之类）不带
  async see(dataURL, text, o = {}) {
    const model = o.model || this.vmodel();
    const content = [{ type: "text", text }, { type: "image_url", image_url: { url: dataURL } }];
    const cfg = o.cfg || this.vcfg(o.base);
    return RCAI.chat([{ role: "user", content }], { model, temp: /claude/i.test(model) ? "" : 0, max: o.max || 8192, noExtra: true, signal: o.signal, on: o.on, first: 240000, guard: o.guard, ...(cfg ? { cfg } : {}), ...(o.key !== undefined ? { key: o.key } : {}) });
  },
  // 模型回的字里拿出 JSON（可能包在代码块里、前后有话）
  json(text) {
    const t = String(text || "");
    const at = t.indexOf("{");
    if (at < 0) return null;
    const body = RCAir.balanced(t, at);
    let got = RCAir.json(body);
    // 有的中转站会删掉“全是整数的方括号”，留下 "bbox":, 这样的空值：补成 null 再读
    if (!got.ok) got = RCAir.json(body.replace(/:\s*(?=[,}\]])/g, ":null"));
    return got.ok ? got.v : null;
  },

  // 一个框 → [y0, x0, y1, x1]（数），认不出来就 null
  box(b) {
    let v = null;
    if (Array.isArray(b) && b.length === 4) v = b;
    else if (b && typeof b === "object") {
      const k = (...ns) => ns.map((n) => b[n]).find((u) => u !== undefined && u !== null);
      v = [k("y0", "ymin", "top", "t"), k("x0", "xmin", "left", "l"), k("y1", "ymax", "bottom", "b"), k("x1", "xmax", "right", "r")];
    } else if (typeof b === "string") v = (b.match(/-?\d+(?:\.\d+)?/g) || []).slice(0, 4);
    if (!v || v.length !== 4) return null;
    v = v.map(Number);
    return v.every((n) => Number.isFinite(n)) ? v : null;
  },

  /* ---- 读图的结果整理成统一的样子：框是 0–1000 的 [y0, x0, y1, x1]；看不出是像素坐标、xy 颠倒的修一下；不合理的框丢掉 ---- */
  norm(r, W, H) {
    const out = { kind: "figure", quality: "", caption: null, labels: [], table: null };
    if (!r || typeof r !== "object") return out;
    out.kind = ["figure", "table", "composite"].includes(r.kind) ? r.kind : r.table ? "table" : "figure";
    out.quality = String(r.image_quality || "");
    if (r.caption_in_crop && r.caption_in_crop.text) out.caption = { text: String(r.caption_in_crop.text), zh: String(r.caption_in_crop.zh || "") };
    let labels = (Array.isArray(r.figure_labels) ? r.figure_labels : []).map((x, i) => ({
      id: String(x.id || "t" + (i + 1)),
      role: this.ROLES[x.role] ? x.role : "other",
      box: this.box(x.bbox ?? x.box_2d ?? x.box),
      angle: [0, 90, -90, 180].includes(Number(x.angle)) ? Number(x.angle) : 0,
      text: x.text === null || x.text === undefined ? "" : String(x.text),
      zh: x.zh === null || x.zh === undefined ? "" : String(x.zh),
      legible: x.legible !== false,
    }));
    // 像素坐标：有数大于 1000、又不超过图的宽高 → 按宽高换成 0–1000
    if (labels.some((x) => x.box && x.box.some((v) => v > 1000)))
      labels.forEach((x) => {
        if (x.box) x.box = [(x.box[0] / H) * 1000, (x.box[1] / W) * 1000, (x.box[2] / H) * 1000, (x.box[3] / W) * 1000];
      });
    // xy 颠倒：横排的字大多给成了细高的框 → 按 [x0, y0, x1, y1] 读
    const flat = labels.filter((x) => x.box && x.angle === 0 && x.text.length >= 3);
    if (flat.length >= 3 && flat.filter((x) => x.box[2] - x.box[0] > (x.box[3] - x.box[1]) * 1.8).length > flat.length / 2)
      labels.forEach((x) => {
        if (x.box) x.box = [x.box[1], x.box[0], x.box[3], x.box[2]];
      });
    labels.forEach((x) => {
      if (!x.box) return;
      x.box = x.box.map((v) => Math.max(0, Math.min(1000, v)));
      const [y0, x0, y1, x1] = x.box;
      if (!(y1 > y0 && x1 > x0 && (y1 - y0) * (x1 - x0) < 850000)) x.box = null;
    });
    // 框的形状和方向对不上（按像素算）：竖排的字给了扁框、横排的长字给了细高框
    const px = (x) => [((x.box[3] - x.box[1]) / 1000) * (W || 1000), ((x.box[2] - x.box[0]) / 1000) * (H || 1000)];
    const iou = (a, b) => {
      const w = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
      const h = Math.min(a[2], b[2]) - Math.max(a[0], b[0]);
      if (w <= 0 || h <= 0) return 0;
      const i = w * h;
      return i / ((a[3] - a[1]) * (a[2] - a[0]) + (b[3] - b[1]) * (b[2] - b[0]) - i);
    };
    labels.forEach((x) => {
      if (!x.box || [...x.text].length < 3) return;
      const [w, h] = px(x);
      const vert = x.angle === 90 || x.angle === -90;
      if (vert && w > h * 2) {
        // 多半是抄了别的字的框：和别的框几乎重合就不叠（只进列表），不然信框、改成横排
        if (labels.some((y) => y !== x && y.box && iou(x.box, y.box) > 0.6)) x.box = null;
        else x.angle = 0;
      } else if (!vert && h > w * 2) x.angle = -90;
    });
    out.labels = labels;
    const t = r.table;
    if (t && Array.isArray(t.cells) && t.cells.length) {
      const nr = Math.max(Number(t.n_rows) || 0, ...t.cells.map((c) => (Number(c.r) || 0) + (Number(c.rs) || 1)));
      const nc = Math.max(Number(t.n_cols) || 0, ...t.cells.map((c) => (Number(c.c) || 0) + (Number(c.cs) || 1)));
      if (nr > 0 && nc > 0 && nr * nc <= 20000) {
        const grid = Array.from({ length: nr }, () => Array(nc).fill(""));
        const zh = Array.from({ length: nr }, () => Array(nc).fill(""));
        const ill = Array.from({ length: nr }, () => Array(nc).fill(false));
        const spans = [];
        for (const c of t.cells) {
          const r0 = Number(c.r) || 0;
          const c0 = Number(c.c) || 0;
          const rs = Math.max(1, Number(c.rs) || 1);
          const cs = Math.max(1, Number(c.cs) || 1);
          spans.push({ r: r0, c: c0, rs, cs, head: !!c.is_header });
          for (let i = r0; i < Math.min(nr, r0 + rs); i++)
            for (let j = c0; j < Math.min(nc, c0 + cs); j++) {
              grid[i][j] = String(c.text ?? "");
              zh[i][j] = c.zh ? String(c.zh) : "";
              ill[i][j] = c.legible === false;
            }
        }
        out.table = {
          title: t.title && t.title.text ? { text: String(t.title.text), zh: String(t.title.zh || "") } : null,
          head: Math.max(0, Math.min(nr, Number(t.header_rows) || 0)),
          grid,
          zh,
          ill,
          spans,
          notes: (Array.isArray(t.footnotes) ? t.footnotes : []).map((f) => ({ mark: f.marker ? String(f.marker) : "", text: String(f.text || ""), zh: String(f.zh || "") })),
        };
      }
    }
    return out;
  },

  /* ---- 表格核对：A = MinerU，B = 看图模型。对齐、逐格比较；“对不上”的格子（differ）请看图模型裁决 ---- */
  compare(mineruHtml, B) {
    let A = [];
    try {
      A = RCTable.parseHtmlTable(mineruHtml || "");
    } catch (e) {
      A = [];
    }
    if (!A.length || !B || !B.length) return null;
    const alignment = RCTable.alignTables(A, B);
    const cells = RCTable.diffCells(A, B, alignment);
    return { A, B, alignment, cells, differ: cells.filter((x) => x.kind === "differ"), only: cells.filter((x) => x.kind === "onlyA" || x.kind === "onlyB") };
  },
  // 裁决用的“锚”：这一行最左边有字的那一格、这一列从上往下的表头路径（合并单元格时只给行号列号，模型容易数错）
  anchors(B, head, r, c) {
    const row = B[r] || [];
    const rowA = row.find((x, j) => j !== c && String(x || "").trim()) || "";
    const path = [];
    for (let i = 0; i < Math.max(1, head); i++) {
      const v = String((B[i] || [])[c] || "").trim();
      if (v && path[path.length - 1] !== v) path.push(v);
    }
    return { row_anchor: rowA, col_anchor: path.join(" > ") };
  },
  judgePrompt(cmp, head) {
    const list = cmp.differ.slice(0, 30).map((d, i) => {
      const bi = cmp.alignment.rows[d.r][1];
      const bj = cmp.alignment.cols[d.c][1];
      return { id: "d" + (i + 1), r: bi, c: bj, ...this.anchors(cmp.B, head, bi, bj), a_text: d.a, b_text: d.b };
    });
    return { list, text: this.PROMPT_JUDGE + "\n\n" + JSON.stringify({ disputed_cells: list }, null, 1) };
  },
};

/* ================= 图表助手：任务、界面 ================= */
Object.assign(RCFig, {
  // 一次图表任务：读图 → （表格）MinerU 再读一遍、逐格比较 → 对不上的请看图模型裁决 → 存进“AI 解答”
  async start(view, src) {
    const item = Zotero.Items.get(view.itemID);
    if (!item) return;
    if (!this.ready()) return RCPane.open(RCAI.ready() ? "vmodel" : "base");
    const old = RCChat.thread(item.id);
    if (old && old.status === "run") RCChat.stop(item.id, "换成了新任务");
    const label = src.label || (src.page ? `第 ${src.page} 页的一块` : "框选的一块");
    const th = {
      id: (RCChat._seq = (RCChat._seq || 0) + 1),
      itemID: item.id,
      task: "figure",
      title: "图表：" + label,
      model: this.vmodel(),
      opts: { model: this.vmodel(), noExtra: true, temp: /claude/i.test(this.vmodel()) ? "" : 0, cfg: this.snap() },
      vsee: { model: this.vmodel(), cfg: this.snap() },
      rev: RCAI.rev(),
      guard: () => (RCAI.rev() !== th.rev ? "看图模型或它用的服务刚改过，这次读图停下了，不把图发给换过的服务。点“再试一次”用新的设置重读。" : ""),
      at: Date.now(),
      turns: [],
      msgs: [],
      status: "run",
      stage: "img",
      ac: null,
      pages: [],
      saved: 0,
      noteID: old ? old.noteID : null,
      cite: ReadingCard.cite(item) || "",
      fig: { src, label, data: "", bytes: null, w: 0, h: 0, res: null, mineru: null, cmp: null, verdicts: {}, choices: {}, sel: -1, show: "zh", ticks: false },
    };
    th.opts.guard = th.guard; // 追问也一样：每次真的发之前看一眼连接
    RCChat.threads().set(item.id, th);
    th.turns.push({ role: "me", fig: "me", text: label, at: Date.now() });
    const ai = RCChat.aiTurn();
    ai.fig = "res";
    th.turns.push(ai);
    RCChat.openChat(view);
    RCChat.emit(item.id, true);
    RCChat.tickStart(th);
    try {
      await this.run(th, ai);
    } catch (e) {
      if (th.status === "run") {
        ai.status = e && e.rcKind === "stop" ? "stop" : "err";
        ai.kind = (e && e.rcKind) || "";
        ai.err = (e && e.message) || String(e);
        th.status = ai.status;
      }
    }
    th.stage = "";
    th.ac = null;
    RCChat.tickStop(th);
    ai.ms = Date.now() - ai.t0;
    RCChat.emit(item.id, true);
    if (ai.status === "done") await RCChat.saveNote(th);
  },
  async run(th, ai) {
    const F = th.fig;
    const AC = RCAI.ctor("AbortController");
    th.ac = new AC();
    const live = () => th.status === "run";
    // 1. 取图
    const img = await this.capture(F.src);
    if (!live()) return;
    Object.assign(F, img);
    RCChat.emit(th.itemID, true);
    // 2. 看图模型读一遍
    th.stage = "see";
    ai.status = "wait";
    RCChat.emit(th.itemID, true);
    if (th.guard && th.guard()) throw Object.assign(new Error(th.guard()), { rcKind: "fig-conn" });
    const r = await this.see(F.data, this.PROMPT_READ, {
      ...(th.vsee || {}),
      guard: th.guard,
      signal: th.ac.signal,
      on: (e) => {
        if (e.type === "think") ai.status = "think";
        else ai.status = "text";
      },
    });
    if (!live()) return;
    ai.usage = r.usage;
    const raw = this.json(r.text);
    F.rawText = raw ? "" : String(r.text || "").slice(0, 6000);
    if (!raw) throw Object.assign(new Error("看图模型回的不是 JSON，读不出来。换一个看图模型再试。"), { rcKind: "fig-json" });
    F.res = this.norm(raw, F.w, F.h);
    RCChat.emit(th.itemID, true);
    // 3. 表格：MinerU 再读一遍，逐格比较
    const T = F.res.table;
    if (T && typeof RCMinerU !== "undefined") {
      const token = await RCMinerU.token().catch(() => "");
      if (token) {
        th.stage = "mineru";
        RCChat.emit(th.itemID, true);
        if (th.guard && th.guard()) throw Object.assign(new Error(th.guard()), { rcKind: "fig-conn" });
        try {
          const base = String(ReadingCard.pref("mineru.base", "") || "").trim() || undefined; // 平常不填：mineru.net
          const m = await RCMinerU.parseImage(F.bytes, { token, base, guard: th.guard, signal: th.ac.signal, onStage: (s) => ((F.mstage = s), RCChat.emit(th.itemID)) });
          F.mineru = { html: m.tableHtml || "" };
          F.cmp = this.compare(m.tableHtml, T.grid);
          if (!F.cmp) Object.assign(F.mineru, { err: "MinerU 没认出表格（可能把它当成了图片）", kind: "mineru-notable" });
        } catch (e) {
          if (e && (e.rcKind === "stop" || e.rcKind === "fig-conn")) throw e;
          F.mineru = { html: "", err: (e && e.message) || String(e), kind: (e && e.rcKind) || "" };
        }
        if (!live()) return;
        // 4. 对不上的格子请看图模型看图裁决
        if (F.cmp && F.cmp.differ.length) {
          th.stage = "judge";
          RCChat.emit(th.itemID, true);
          const J = this.judgePrompt(F.cmp, T.head);
          try {
            if (th.guard && th.guard()) throw Object.assign(new Error(th.guard()), { rcKind: "fig-conn" });
            const jr = await this.see(F.data, J.text, { ...(th.vsee || {}), guard: th.guard, signal: th.ac.signal, max: 4096 });
            const got = this.json(jr.text);
            const list = (got && Array.isArray(got.adjudications) ? got.adjudications : []).filter((x) => x && x.id);
            const byId = new Map(J.list.map((x, i) => [x.id, F.cmp.differ[i]]));
            for (const v of list) {
              const d = byId.get(String(v.id));
              if (d) F.verdicts[`${d.r},${d.c}`] = { verdict: String(v.verdict || "unclear"), text: v.resolved_text === null || v.resolved_text === undefined ? null : String(v.resolved_text), why: String(v.reason || ""), conf: String(v.confidence || "") };
            }
            if (jr.usage && ai.usage) ai.usage = { in: (ai.usage.in || 0) + (jr.usage.in || 0), out: (ai.usage.out || 0) + (jr.usage.out || 0) };
          } catch (e) {
            if (e && (e.rcKind === "stop" || e.rcKind === "fig-conn")) throw e;
            F.judgeErr = (e && e.message) || String(e);
          }
        }
      } else F.mineru = { html: "", skip: true };
    }
    if (!live()) return;
    if (th.guard && th.guard()) throw Object.assign(new Error(th.guard()), { rcKind: "fig-conn" });
    // 5. 接着问用：把图和读出来的结果放进对话
    const summary = this.summary(th);
    ai.text = summary.md;
    ai.noteHTML = summary.html;
    th.msgs = [
      { role: "user", content: [{ type: "text", text: "这是论文里的一张图或表。下面是已经读出来的文字和翻译；我接下来会问关于它的问题。用中文回答，简短直接；看不清的地方就说看不清。\n\n" + summary.plain }, { type: "image_url", image_url: { url: F.data } }] },
      { role: "assistant", content: "好的，我看到了这张图，也有读出来的结果。请问。" },
    ];
    ai.status = "done";
    th.status = "done";
  },

  /* 取图：Zotero 的“选择区域”标注，Zotero 自己画好的 PNG（4 倍，约 288 dpi）在缓存里；还没画的请 Zotero 画。
     原图给 MinerU（字越清楚越好）；给看图模型的缩到长边 1600 px（再大模型也会自己缩，白花 token）。返回 { data, bytes, w, h } */
  async capture(src) {
    const ann = src.ann;
    if (!ann || ann.annotationType !== "image") throw Object.assign(new Error("这一块不是用“选择区域”框出来的图。"), { rcKind: "fig-img" });
    const IO = RCAI.ctor("IOUtils") || (typeof IOUtils !== "undefined" ? IOUtils : null);
    const path = Zotero.Annotations.getCacheImagePath({ libraryID: ann.libraryID, key: ann.key });
    if (!(await IO.exists(path))) {
      try {
        await Zotero.PDFWorker.renderAttachmentAnnotations(ann.parentID, true);
      } catch (e) {
        Zotero.logError(e);
      }
    }
    if (!(await IO.exists(path))) throw Object.assign(new Error("Zotero 还没画出这一块的图片。等一下再试，或者在阅读器里打开这篇 PDF。"), { rcKind: "fig-img" });
    const bytes = await IO.read(path);
    const { w, h } = this.pngSize(bytes);
    const full = "data:image/png;base64," + this.b64(bytes);
    const data = Math.max(w, h) > 1600 ? await this.shrink(full, w, h, 1600) : full;
    return { data, bytes, w, h };
  },
  pngSize(b) {
    // PNG 的 IHDR：第 16–23 个字节是宽、高（大端）
    const u = (i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
    return b.length > 24 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 ? { w: u(16), h: u(20) } : { w: 0, h: 0 };
  },
  b64(bytes) {
    let s = "";
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return RCAI.win().btoa(s);
  },
  // 缩小：主窗口里的画布
  shrink(url, w, h, max) {
    const win = RCAI.win();
    const k = max / Math.max(w, h);
    return new Promise((ok, no) => {
      const img = new win.Image();
      img.onload = () => {
        const c = win.document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
        c.width = Math.round(w * k);
        c.height = Math.round(h * k);
        const g = c.getContext("2d");
        g.imageSmoothingQuality = "high";
        g.drawImage(img, 0, 0, c.width, c.height);
        ok(c.toDataURL("image/png"));
      };
      img.onerror = () => no(Object.assign(new Error("图片读不出来。"), { rcKind: "fig-img" }));
      img.src = url;
    });
  },
  // 一块“选择区域”标注叫什么：看它的评论里有没有“图 3 / Fig. 3 / Table 2”，没有就用页码
  annLabel(ann) {
    const m = String(ann.annotationComment || "").match(/(?:fig(?:ure)?\.?|table|tab\.|图|表)\s*\d+[a-z]?/i);
    const pg = ann.annotationPageLabel || "";
    return m ? m[0] + (pg ? `（第 ${pg} 页）` : "") : pg ? `第 ${pg} 页的一块` : "框选的一块";
  },
  // 这篇 PDF 上最近框的那一块（卡片菜单里“读图表”用）
  lastImageAnn(att) {
    try {
      return att.getAnnotations().filter((a) => a.annotationType === "image" && !a.deleted).sort((a, b) => (a.dateModified < b.dateModified ? 1 : -1))[0] || null;
    } catch (e) {
      return null;
    }
  },
  // 阅读器里“选择区域”标注的右键菜单：多一项“用提问卡读这张图 / 表”
  register(pluginID) {
    this._menu = (ev) => {
      try {
        const { reader, params, append } = ev;
        const att = Zotero.Items.get(reader.itemID);
        if (!att) return;
        const items = Array.from(params.ids || [], String).map((k) => Zotero.Items.getByLibraryAndKey(att.libraryID, k)).filter(Boolean);
        const ann = items.length === 1 && items[0].annotationType === "image" ? items[0] : null;
        if (!ann) return;
        append({ label: "用提问卡读这张图 / 表", onCommand: () => this.fromReader(reader, ann) });
      } catch (e) {
        Zotero.logError(e);
      }
    };
    try {
      Zotero.Reader.registerEventListener("createAnnotationContextMenu", this._menu, pluginID);
    } catch (e) {
      Zotero.logError(e);
    }
  },
  unregister() {
    try {
      if (this._menu) Zotero.Reader.unregisterEventListener("createAnnotationContextMenu", this._menu);
    } catch (e) {}
    this._menu = null;
  },
  // 从右键菜单来：找这篇的卡（阅读器旁边那一张），在卡里开图表任务
  fromReader(reader, ann) {
    const att = Zotero.Items.get(reader.itemID);
    const item = att && (ReadingCard.target ? ReadingCard.target(att) : att.parentItem || att);
    const views = item ? [...((ReadingCard._views && ReadingCard._views.get(item.id)) || [])].filter((v) => !v.dead) : [];
    const v = views.find((x) => x.body && x.body.closest && x.body.closest("#zotero-context-pane")) || views[0];
    if (!v) {
      Zotero.alert(null, "读论文提问卡", "先在阅读器右边打开这篇的提问卡，再点一次。");
      return;
    }
    this.start(v, { ann, page: ann.annotationPageLabel, label: this.annLabel(ann) });
  },
  // 卡片菜单里的“读图表”：这篇 PDF 上最近框的那一块
  async fromCard(view) {
    const item = Zotero.Items.get(view.itemID);
    const pdf = item && (await ReadingCard.pdfFor(item, view.body));
    const ann = pdf && pdf.att ? this.lastImageAnn(pdf.att) : null;
    if (!ann) return RCView.feed(view, "先用阅读器工具栏的“选择区域”框住一张图或表，再点“读图表”。也可以在框好的那一块上点右键，选“用提问卡读这张图 / 表”。", false, true);
    this.start(view, { ann, page: ann.annotationPageLabel, label: this.annLabel(ann) });
  },

  /* ---- 摘要：存进笔记、接着问时给模型看 ---- */
  summary(th) {
    const F = th.fig;
    const R = F.res;
    const esc = (s) => RCAir.esc(String(s || ""));
    const md = [];
    const plain = [];
    const html = [];
    if (R.caption) {
      md.push(`**${R.caption.text}**${R.caption.zh ? "：" + R.caption.zh : ""}`);
      plain.push(`标题：${R.caption.text}${R.caption.zh ? "（" + R.caption.zh + "）" : ""}`);
      html.push(`<p><strong>${esc(R.caption.text)}</strong>${R.caption.zh ? "：" + esc(R.caption.zh) : ""}</p>`);
    }
    const shown = R.labels.filter((x) => x.text && x.zh && x.zh !== x.text);
    if (shown.length) {
      md.push("图里的字：");
      for (const x of shown) md.push(`- ${x.text} → ${x.zh}${x.legible ? "" : "（看不清）"}`);
      plain.push("图里的字：" + shown.map((x) => `${x.text}（${x.zh}）`).join("；"));
      html.push(`<table><tr><th>原文</th><th>中文</th></tr>${shown.map((x) => `<tr><td>${esc(x.text)}</td><td>${esc(x.zh)}${x.legible ? "" : "（看不清）"}</td></tr>`).join("")}</table>`);
    }
    const T = R.table;
    if (T) {
      const g = this.cells(F);
      const flag = (c) => (c.st === "fixed" ? "（核对改过）" : c.st === "differ" || c.st === "unclear" ? "（两边读得不一样）" : "");
      md.push(`表格：${g.length} 行 × ${g[0] ? g[0].length : 0} 列${F.cmp ? `；MinerU 逐格核对，${F.cmp.differ.length} 处对不上` : ""}`);
      plain.push("表格（每行用 | 分开）：\n" + g.map((row) => row.map((c) => (c ? c.t : "")).join(" | ")).join("\n"));
      html.push(`<table>${g.map((row) => `<tr>${row.map((c) => (c ? `<${c.head ? "th" : "td"}>${esc(c.t)}${c.head && c.zh && c.zh !== c.t ? "<br>" + esc(c.zh) : ""}${esc(flag(c))}</${c.head ? "th" : "td"}>` : "<td></td>")).join("")}</tr>`).join("")}</table>`);
      for (const n of T.notes) html.push(`<p>${esc(n.mark)} ${esc(n.text)}${n.zh ? "（" + esc(n.zh) + "）" : ""}</p>`);
    }
    return { md: md.join("\n"), plain: plain.join("\n"), html: html.join("") };
  },
  // 表格要显示的格子：有 MinerU 时按对齐后的网格（标出对不上的），没有就是看图模型读的
  cells(F) {
    const T = F.res.table;
    if (!F.cmp)
      return T.grid.map((row, i) => row.map((t, j) => ({ t, zh: T.zh[i][j], head: i < T.head, ill: T.ill[i][j], st: T.ill[i][j] ? "unclear" : "", key: `${i},${j}` })));
    const { alignment, cells } = F.cmp;
    const g = Array.from({ length: alignment.rows.length }, () => Array(alignment.cols.length).fill(null));
    for (const d of cells) {
      const bi = alignment.rows[d.r][1];
      const bj = alignment.cols[d.c][1];
      const key = `${d.r},${d.c}`;
      const head = bi !== null && bi < T.head;
      const zh = bi !== null && bj !== null ? T.zh[bi][bj] : "";
      const v = F.verdicts[key];
      const ch = F.choices[key];
      let t = d.b !== null ? d.b : d.a;
      let st = d.kind === "same" ? "" : d.kind;
      if (ch) {
        t = ch;
        st = "chosen";
      } else if (d.kind === "differ" && v && v.verdict !== "unclear" && v.text !== null) {
        t = v.text;
        st = "fixed";
      } else if (d.kind === "differ") st = v ? "unclear" : "differ";
      g[d.r][d.c] = { t, zh, head, d, v, st, key };
    }
    return g;
  },
});

/* ---- 面板里怎么画：图（原图 + 原位中文 + 对照列表）、表（双语表头、对不上的格子、裁决） ---- */
Object.assign(RCFig, {
  ORDER: ["title", "axis_title", "legend", "annotation", "other", "panel_label", "tick"],
  statusText(th, turn) {
    const F = th.fig;
    const s = Math.max(0, Math.round((Date.now() - turn.t0) / 1000));
    if (th.stage === "img") return "正在取图…";
    if (th.stage === "mineru") return (F.mstage || "MinerU 正在读表格…") + ` · ${s} 秒`;
    if (th.stage === "judge") return `${F.cmp ? F.cmp.differ.length : 0} 个数两次读得不一样，请看图模型对着原图复核…`;
    if (turn.status === "think") return `看图模型在想 · ${s} 秒`;
    if (turn.status === "text") return "看图模型正在写…";
    return `看图模型正在读图 · ${s} 秒`;
  },
  turnEl(view, th, turn) {
    const E = (...a) => RCView.el(view.doc, ...a);
    if (turn.fig === "me") {
      const el = E("div", { class: "rc-turn rc-me rc-fig-me" });
      el._img = E("img", { class: "rc-fig-thumb", alt: "", hidden: true });
      el._t = E("div", { class: "rc-me-m" });
      el.append(el._img, el._t);
      return el;
    }
    const el = E("div", { class: "rc-turn rc-ai-turn rc-fig-res" });
    el._st = E("div", { class: "rc-ai-st" }, E("span", { class: "rc-ai-st-t" }));
    el._view = E("div", { class: "rc-figbox" });
    el._err = E("div", { class: "rc-turn-err", role: "alert", hidden: true });
    el._retry = RCView.btn(view.doc, { kind: "ghost", cls: "rc-ai-retry", icon: "update", text: "再试一次", hidden: true, onclick: () => this.start(view, th.fig.src) });
    el._setfix = RCView.btn(view.doc, { kind: "ghost", cls: "rc-ai-setfix", icon: "tune", text: "改看图模型", hidden: true, onclick: () => RCPane.open("vmodel") });
    el._btns = E("div", { class: "rc-ai-errbtns" }, el._retry, el._setfix);
    el.append(el._st, el._view, el._err, el._btns);
    return el;
  },
  paintTurn(view, th, turn, el) {
    const F = th.fig;
    if (turn.fig === "me") {
      if (F.data && el._img.getAttribute("src") !== F.data) {
        el._img.setAttribute("src", F.data);
        RCView.hide(el._img, false);
      }
      RCView.txt(el._t, F.src && F.src.page ? `第 ${F.src.page} 页` : F.label);
      if (F.w) el._img.title = `${F.label} · ${F.w}×${F.h} 像素`;
      return;
    }
    const live = th.status === "run" && th.turns[th.turns.length - 1] === turn;
    RCView.hide(el._st, !live);
    if (live) RCView.txt(el._st.lastChild, this.statusText(th, turn));
    const sig = JSON.stringify([!!F.res, F.mineru && (F.mineru.err || F.mineru.html.length), Object.keys(F.verdicts).length, th.stage]);
    if (F.res && el._sig !== sig) {
      el._sig = sig;
      this.build(view, th, el._view);
    } else if (F.res && el._view._sync) el._view._sync();
    const bad = turn.status === "err" || turn.status === "stop";
    RCView.txt(el._err, bad ? turn.err : "");
    RCView.hide(el._err, !bad);
    el._err.classList.toggle("stop", turn.status === "stop");
    const fixable = turn.status === "err" && RCChat.FIX_KINDS.includes(turn.kind);
    RCView.hide(el._retry, !bad || fixable);
    RCView.hide(el._setfix, !fixable);
    RCView.hide(el._btns, el._retry.hidden && el._setfix.hidden);
  },
  build(view, th, box) {
    const E = (...a) => RCView.el(view.doc, ...a);
    const F = th.fig;
    const R = F.res;
    const kids = [];
    if (R.caption) kids.push(E("div", { class: "rc-fig-cap" }, E("span", { class: "rc-fig-cap-o", text: R.caption.text }), R.caption.zh ? E("span", { class: "rc-fig-cap-z", text: R.caption.zh }) : null));
    if (R.labels.length || !R.table) kids.push(this.figView(view, th, false));
    if (R.table) kids.push(this.tableView(view, th));
    if (R.quality && R.quality !== "clear") kids.push(E("div", { class: "rc-fig-q", text: "看图模型说这张图" + (R.quality === "blurry" ? "有点糊" : "分辨率低") + "，读出来的字要对照原图。" }));
    box.replaceChildren(...kids);
    box._sync = () => kids.forEach((k) => k._sync && k._sync());
  },

  /* 图：原图上叠中文（同样的位置、同样的方向）；太小放不下的换成编号小圆点，下面的对照列表里看。刻度、子图编号默认不叠 */
  figView(view, th, big) {
    const doc = view.doc;
    const E = (...a) => RCView.el(doc, ...a);
    const F = th.fig;
    const R = F.res;
    const box = E("div", { class: "rc-figv" + (big ? " rc-figv-big" : "") });
    const img = E("img", { class: "rc-figv-img", alt: F.label, src: F.data });
    const ov = E("div", { class: "rc-figv-ov", "aria-hidden": "true" });
    const stage = E("div", { class: "rc-figv-stage" }, img, ov);
    const list = E("div", { class: "rc-figv-list" });
    const hasTicks = R.labels.some((x) => x.role === "tick" || x.role === "panel_label");
    const st = (F.ui = F.ui || { show: "zh", ticks: false });
    const segZh = E("button", { type: "button", class: "rc-seg2-b", text: "中文" });
    const segRaw = E("button", { type: "button", class: "rc-seg2-b", text: "原图" });
    const seg = E("div", { class: "rc-seg2", role: "group", "aria-label": "显示" }, segZh, segRaw);
    const tick = RCView.btn(doc, { kind: "ghost", cls: "rc-figv-tick", text: "叠上刻度", hidden: !hasTicks });
    const bigBtn = big ? null : RCView.btn(doc, { kind: "ghost", cls: "rc-figv-big-b", icon: "expand", text: "放大", onclick: () => this.openBig(th) });
    const bar = E("div", { class: "rc-figv-bar" }, seg, E("span", { class: "rc-grow" }), tick, bigBtn);
    // 默认只叠要翻译的字；“叠上刻度”时，刻度、子图编号、纯数字也叠（照原文）
    const shown = () => R.labels.filter((x) => x.text && (st.ticks || (x.role !== "tick" && x.role !== "panel_label" && x.zh && x.zh !== x.text)));
    const zhOf = (x) => x.zh || x.text;
    const paintSeg = () => {
      segZh.setAttribute("aria-pressed", String(st.show === "zh"));
      segRaw.setAttribute("aria-pressed", String(st.show !== "zh"));
      tick.setAttribute("aria-pressed", String(!!st.ticks));
      box.classList.toggle("raw", st.show !== "zh");
    };
    // 原文那一处的底色：取原图上框外一圈像素的中位色，叠中文前先用它盖住原文（中文就像印在原处）
    let pix = null;
    const bgOf = (x) => {
      if (x._bg !== undefined) return x._bg;
      x._bg = "";
      try {
        if (!pix) {
          const nw = img.naturalWidth;
          const nh = img.naturalHeight;
          if (!nw || !nh) return "";
          const k = Math.min(1, 700 / Math.max(nw, nh));
          const c = doc.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
          c.width = Math.max(1, Math.round(nw * k));
          c.height = Math.max(1, Math.round(nh * k));
          const g = c.getContext("2d", { willReadFrequently: true });
          g.drawImage(img, 0, 0, c.width, c.height);
          pix = { w: c.width, h: c.height, d: g.getImageData(0, 0, c.width, c.height).data };
        }
        const [y0, x0, y1, x1] = x.box;
        const L0 = Math.floor((x0 / 1000) * pix.w) - 2;
        const T0 = Math.floor((y0 / 1000) * pix.h) - 2;
        const R0 = Math.ceil((x1 / 1000) * pix.w) + 1;
        const B0 = Math.ceil((y1 / 1000) * pix.h) + 1;
        const ch = [[], [], []];
        const take = (u, v) => {
          if (u < 0 || v < 0 || u >= pix.w || v >= pix.h) return;
          const i = (v * pix.w + u) * 4;
          ch[0].push(pix.d[i]);
          ch[1].push(pix.d[i + 1]);
          ch[2].push(pix.d[i + 2]);
        };
        for (let u = L0; u <= R0; u++) take(u, T0), take(u, B0);
        for (let v = T0; v <= B0; v++) take(L0, v), take(R0, v);
        if (!ch[0].length) return "";
        const med = (a) => a.sort((m, n) => m - n)[a.length >> 1];
        x._bg = `rgb(${med(ch[0])}, ${med(ch[1])}, ${med(ch[2])})`;
      } catch (e) {
        x._bg = "";
      }
      return x._bg;
    };
    const rowOf = new Map();
    const hot = (x, on) => {
      ov.querySelectorAll(".rc-figl, .rc-figd").forEach((n2) => n2.classList.toggle("hot", on && n2._x === x));
      list.querySelectorAll(".rc-figv-row.hot").forEach((r2) => r2.classList.remove("hot"));
      if (on && rowOf.get(x)) rowOf.get(x).classList.add("hot");
    };
    // 叠字：中心对准原文（图例左对齐），同一类字用同一个字号（随原文大小，不小于能看清的字号）；
    // 量出真实大小，和已经放下的不重叠、也不比原文长太多才放；撞了可以上下挪一点（不超过大半个字高），否则换成编号小圆点（放在原文旁边）
    const PRI = { title: 0, axis_title: 1, legend: 2, annotation: 3, other: 4, panel_label: 5, tick: 6 };
    const layout = () => {
      const W = img.clientWidth;
      const H = img.clientHeight;
      if (!W || !H) return;
      const L = shown().filter((x) => x.box);
      R.labels.forEach((x) => (x._dot = 0));
      ov.replaceChildren();
      const kids = [];
      const masks = [];
      const placed = [];
      const dots = [];
      const maxFs = big ? 20 : 15;
      const minFs = big ? 11 : 10;
      const hit = (a) => placed.some((b) => a.l < b.r + 2 && b.l < a.r + 2 && a.t < b.b + 2 && b.t < a.b + 2);
      const geo = (x) => {
        const [y0, x0, y1, x1] = x.box;
        const g = { bx: (x0 / 1000) * W, by: (y0 / 1000) * H, bw: ((x1 - x0) / 1000) * W, bh: ((y1 - y0) / 1000) * H, vert: x.angle === 90 || x.angle === -90 };
        g.side = g.vert ? g.bw : g.bh; // 字的高度方向
        g.len = g.vert ? g.bh : g.bw; // 字排开的方向
        return g;
      };
      // 同一类字一个字号：这一类里各自算出来的字号取中位数
      const fsOf = new Map();
      for (const role of Object.keys(PRI)) {
        const a = L.filter((x) => x.role === role).map((x) => Math.max(minFs, Math.min(maxFs, geo(x).side * 0.72))).sort((m, n) => m - n);
        if (a.length) fsOf.set(role, a[a.length >> 1]);
      }
      for (const x of [...L].sort((a, b) => (PRI[a.role] ?? 4) - (PRI[b.role] ?? 4))) {
        const { bx, by, bw, bh, vert, len } = geo(x);
        let node = null;
        for (const fs of [...new Set([fsOf.get(x.role) || minFs, minFs])]) {
          const n = E("div", { class: "rc-figl" + (vert ? " vert" : "") + (x.legible ? "" : " dim") + (x.angle === 180 ? " flip" : "") + (x.role === "legend" && !vert ? " left" : ""), text: zhOf(x) });
          n.style.fontSize = fs.toFixed(1) + "px";
          n.style.visibility = "hidden";
          ov.append(n);
          const w = n.offsetWidth;
          const h = n.offsetHeight;
          n.remove();
          if ((vert ? h : w) > len * 2.4 + 28) continue; // 比原文长太多：会盖住图
          let l = x.role === "legend" && !vert ? bx : bx + bw / 2 - w / 2;
          let t = by + bh / 2 - h / 2;
          l = Math.max(0, Math.min(W - w, l));
          t = Math.max(0, Math.min(H - h, t));
          const t0 = t;
          let r = { l, t, r: l + w, b: t + h };
          if (hit(r)) {
            const near = (vert ? w : h) * 0.6;
            const tries = [];
            for (const b of placed) if (r.l < b.r + 2 && b.l < r.r + 2 && r.t < b.b + 2 && b.t < r.b + 2) tries.push(b.b + 3, b.t - h - 3);
            r = null;
            for (const t2 of tries) {
              if (t2 < 0 || t2 + h > H || Math.abs(t2 - t) > near) continue;
              const r2 = { l, t: t2, r: l + w, b: t2 + h };
              if (!hit(r2)) {
                r = r2;
                t = t2;
                break;
              }
            }
            if (!r) continue;
          }
          placed.push(r);
          // 挪开了、或者比原文宽：加白底和细边，看得出是贴上去的；在原位、不比原文大：透明，像印在原处
          if (Math.abs(t - t0) > 0.5 || w > bw + 6 || h > bh + 6) n.classList.add("lift");
          n.style.visibility = "";
          n.style.left = l.toFixed(1) + "px";
          n.style.top = t.toFixed(1) + "px";
          node = n;
          // 盖住原文
          const m = E("div", { class: "rc-figm" });
          m.style.left = (bx - 2).toFixed(1) + "px";
          m.style.top = (by - 2).toFixed(1) + "px";
          m.style.width = (bw + 4).toFixed(1) + "px";
          m.style.height = (bh + 4).toFixed(1) + "px";
          const bg = bgOf(x);
          if (bg) m.style.backgroundColor = bg;
          masks.push(m);
          break;
        }
        if (!node) {
          // 圆点放在原文旁边（右、左、上、下，找第一个不撞的），不盖住原文；鼠标停上去看原文和中文
          node = E("div", { class: "rc-figd", title: `${x.text} → ${zhOf(x)}` });
          const cy = by + bh / 2;
          const cx = bx + bw / 2;
          const spots = [[bx + bw + 11, cy], [bx - 11, cy], [cx, by - 11], [cx, by + bh + 11]].map(([u, v]) => [Math.max(10, Math.min(W - 10, u)), Math.max(10, Math.min(H - 10, v))]);
          const [u, v] = spots.find(([u2, v2]) => !hit({ l: u2 - 9, t: v2 - 9, r: u2 + 9, b: v2 + 9 })) || spots[0];
          placed.push({ l: u - 9, t: v - 9, r: u + 9, b: v + 9 });
          node.style.left = u.toFixed(1) + "px";
          node.style.top = v.toFixed(1) + "px";
          node.addEventListener("mouseenter", () => hot(x, true));
          node.addEventListener("mouseleave", () => hot(x, false));
          dots.push([x, node]);
        }
        node._x = x;
        kids.push(node);
      }
      // 圆点按阅读顺序编号（从上到下、从左到右）
      dots.sort((a, b) => a[0].box[0] - b[0].box[0] || a[0].box[1] - b[0].box[1]);
      dots.forEach(([x, node], i) => ((x._dot = i + 1), (node.textContent = String(i + 1))));
      ov.replaceChildren(...masks, ...kids);
      // 对照列表：按类别排，原文（中性）→ 中文（墨水蓝）；用了编号的，编号放在原文前面
      const E2 = (...a) => RCView.el(doc, ...a);
      const groups = [];
      const all = shown();
      rowOf.clear();
      for (const role of this.ORDER) {
        const xs = all.filter((x) => x.role === role);
        if (!xs.length) continue;
        groups.push(E2("div", { class: "rc-figv-g", text: this.ROLES[role] }));
        for (const x of xs) {
          const row = E2(
            "div",
            { class: "rc-figv-row" + (x.legible ? "" : " dim") },
            E2("span", { class: "rc-figv-o" }, x._dot ? E2("span", { class: "rc-figd s", text: String(x._dot) }) : null, E2("span", { text: x.text })),
            E2("span", { class: "rc-figv-z", text: x.legible ? zhOf(x) : zhOf(x) + " · 看不清" })
          );
          row.addEventListener("mouseenter", () => hot(x, true));
          row.addEventListener("mouseleave", () => hot(x, false));
          rowOf.set(x, row);
          groups.push(row);
        }
      }
      const lost = all.filter((x) => !x.box).length;
      if (lost) groups.unshift(E2("div", { class: "rc-figv-lost", text: lost === all.length ? "看图模型没给出字在图上的位置，中文只列在下面。" : `有 ${lost} 段字看图模型没给出可靠的位置，只列在下面。` }));
      list.replaceChildren(...groups);
      RCView.hide(list, !groups.length);
    };
    segZh.addEventListener("click", () => ((st.show = "zh"), paintSeg()));
    segRaw.addEventListener("click", () => ((st.show = "raw"), paintSeg()));
    tick.addEventListener("click", () => ((st.ticks = !st.ticks), paintSeg(), layout()));
    img.addEventListener("load", layout);
    const RO = doc.defaultView.ResizeObserver;
    if (RO) new RO(() => layout()).observe(stage);
    paintSeg();
    box.append(bar, stage, list);
    box._sync = layout;
    return box;
  },
  // 放大：另开一个窗口，大图 + 中文 + 对照列表
  openBig(th) {
    try {
      const w = RCAI.win().openDialog("chrome://readingcard/content/figview.xhtml", "", "chrome,resizable,centerscreen,dialog=no,width=1100,height=820", {
        render: (doc) => {
          doc.title = th.title;
          const host = doc.getElementById("rc-big");
          const view = { doc, timers: new Set(), dead: false };
          host.replaceChildren(RCView.el(doc, "h1", { class: "rc-big-t", text: th.title }), this.figView(view, th, true));
        },
      });
      return w;
    } catch (e) {
      Zotero.logError(e);
      return null;
    }
  },

  /* 表：表头双语（原文中性小字、中文墨水蓝），数字原样；MinerU 核对过的：对不上的格子有记号，点开看两边怎么读、看图裁决的结果，可以自己选 */
  tableView(view, th) {
    const doc = view.doc;
    const E = (...a) => RCView.el(doc, ...a);
    const F = th.fig;
    const T = F.res.table;
    const box = E("div", { class: "rc-tbl" });
    const say = E("div", { class: "rc-tbl-say" });
    const nav = E("div", { class: "rc-tbl-nav" });
    const prev = RCView.btn(doc, { kind: "ghost", cls: "rc-iconbtn rc-tbl-prev", icon: "chevron", text: "上一处" });
    const next = RCView.btn(doc, { kind: "ghost", cls: "rc-iconbtn rc-tbl-next", icon: "chevron", text: "下一处" });
    const pos = E("span", { class: "rc-tbl-pos" });
    nav.append(prev, pos, next);
    const tz = T.title ? T.title.zh || T.title.text : (F.label || "").replace(/（第 .*$/, "") || "表格";
    const head = E("div", { class: "rc-tbl-h" }, E("span", { class: "rc-tbl-title" + (T.title ? "" : " lab"), text: tz }), T.title && T.title.zh && T.title.text && T.title.zh !== T.title.text ? E("span", { class: "rc-tbl-title-o", text: T.title.text }) : null);
    const scroll = E("div", { class: "rc-tbl-s" });
    const card = E("div", { class: "rc-tbl-card", hidden: true });
    const notes = E("div", { class: "rc-tbl-notes" });
    const g = this.cells(F);
    const flagged = [];
    const table = E("table", { class: "rc-tbl-t" });
    const same = (a, b) => a && b && a.head && b.head && a.t === b.t && !a.st && !b.st;
    const covered = g.map((row) => row.map(() => false));
    const span = g.map((row) => row.map(() => [1, 1]));
    g.forEach((row, i) =>
      row.forEach((c, j) => {
        if (covered[i][j] || !c || !c.head) return;
        let cs = 1;
        while (j + cs < row.length && !covered[i][j + cs] && same(c, row[j + cs])) cs++;
        let rs = 1;
        while (i + rs < g.length && [...Array(cs).keys()].every((k) => !covered[i + rs][j + k] && same(c, g[i + rs][j + k]))) rs++;
        span[i][j] = [rs, cs];
        for (let a = 0; a < rs; a++) for (let b = 0; b < cs; b++) if (a || b) covered[i + a][j + b] = true;
      })
    );
    g.forEach((row, i) => {
      const tr = E("tr");
      row.forEach((c, j) => {
        if (covered[i][j]) return;
        const td = E(c && c.head ? "th" : "td");
        if (span[i][j][0] > 1) td.rowSpan = span[i][j][0];
        if (span[i][j][1] > 1) td.colSpan = span[i][j][1];
        if (!c) {
          td.className = "rc-c-none";
          tr.append(td);
          return;
        }
        td.className = "rc-c " + (c.st ? "st-" + c.st : "");
        td.append(E("span", { class: "rc-c-o", text: c.t }));
        if (c.head && c.zh && c.zh !== c.t) td.append(E("span", { class: "rc-c-z", text: c.zh }));
        if (c.st === "differ" || c.st === "unclear" || c.st === "fixed" || c.st === "chosen") {
          td.tabIndex = 0;
          td.setAttribute("role", "button");
          td._k = flagged.length;
          flagged.push({ c, td, i, j });
          td.addEventListener("click", () => select(td._k));
          td.addEventListener("keydown", (e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              select(td._k);
            }
          });
        }
        tr.append(td);
      });
      table.append(tr);
    });
    scroll.append(table);
    // 上面一行说核对的结果：直接说几个数不一样、改好了几个、还有几个没定
    let s = "";
    let fix = null;
    if (F.cmp) {
      const n = F.cmp.differ.length;
      const cnt = (st) => flagged.filter((f) => f.c.st === st).length;
      const fixed = cnt("fixed");
      const chosen = cnt("chosen");
      const left = cnt("differ") + cnt("unclear");
      if (!n) s = "MinerU 又读了一遍，每格都一样。";
      else {
        const part = [fixed && `${fixed} 个已按原图改好（蓝字）`, chosen && `${chosen} 个你选过了`, left && `${left} 个还没定（浅黄底），点它看两种读法`].filter(Boolean);
        s = `${n} 个数两次读得不一样：${part.join("，")}。`;
      }
      if (F.cmp.only.length) s += ` 另有 ${F.cmp.only.length} 格只有一边读到（行列可能没对齐）。`;
    } else if (F.mineru && F.mineru.err) {
      const why = { "mineru-token": "令牌不对或过期了", "mineru-quota": "今天的额度用完了", "mineru-timeout": "等太久了", "mineru-net": "连不上 MinerU", "mineru-cors": "连不上 MinerU", "mineru-zip": "结果读不出来", "mineru-fail": "它这次没读成", "mineru-notable": "没认出表格" }[F.mineru.kind] || "出错了";
      s = `MinerU 这次没核对成：${why}。`;
      say.title = F.mineru.err;
      if (F.mineru.kind === "mineru-token") fix = "去设置";
    } else if (F.mineru && F.mineru.skip) {
      s = "只有看图模型读了一遍。";
      fix = "加上 MinerU 逐格核对";
    }
    if (F.judgeErr) s += " 复核没成功：" + F.judgeErr;
    RCView.txt(say, s);
    if (fix) say.append(" ", RCView.btn(doc, { kind: "ghost", cls: "rc-tbl-fix", text: fix, onclick: () => RCPane.open("mtoken") }));
    RCView.hide(say, !s);
    const select = (k) => {
      F.sel = k;
      flagged.forEach((f, n) => f.td.classList.toggle("sel", n === k));
      const f = flagged[k];
      if (!f) return RCView.hide(card, true);
      try {
        f.td.scrollIntoView({ block: "nearest", inline: "nearest" });
      } catch (e) {}
      RCView.txt(pos, `${k + 1} / ${flagged.length}`);
      const d = f.c.d || {};
      const v = f.c.v;
      const rows = [];
      if (d.a !== undefined) rows.push(["MinerU", d.a === null ? "（没读到）" : d.a]);
      if (d.b !== undefined) rows.push(["看图模型", d.b === null ? "（没读到）" : d.b]);
      if (v) rows.push(["复核", v.verdict === "unclear" || v.text === null ? "看不清" + (v.why ? "：" + v.why : "") : v.text + (v.why ? "：" + v.why : "")]);
      const pick = (t) => {
        F.choices[f.c.key] = t;
        this.rebuild(view, th);
      };
      const btns = [];
      const choice = (cls, val, src) => {
        const b = RCView.btn(doc, { cls, text: val, onclick: () => pick(val) });
        b.append(E("span", { class: "rc-tbl-src", text: src }));
        // 定下来了（自己选的，或复核按原图改的）才按下去；还没定的两个都不按
        b.setAttribute("aria-pressed", String((f.c.st === "chosen" || f.c.st === "fixed") && f.c.t === val));
        return b;
      };
      if (d.a) btns.push(choice("rc-tbl-pa", d.a, "MinerU"));
      if (d.b && d.b !== d.a) btns.push(choice("rc-tbl-pb", d.b, "看图模型"));
      card.replaceChildren(
        E("div", { class: "rc-tbl-card-h" }, E("span", { class: "rc-tbl-card-t", text: this.cellName(g, f.i, f.j) }), E("span", { class: "rc-grow" }), nav),
        ...rows.map(([k2, v2]) => E("div", { class: "rc-tbl-card-r" }, E("span", { class: "rc-tbl-card-k", text: k2 }), E("span", { class: "rc-tbl-card-v" + (k2 === "复核" ? " ai" : ""), text: v2 }))),
        btns.length ? E("div", { class: "rc-tbl-card-a" }, ...btns) : null
      );
      RCView.hide(card, false);
    };
    prev.addEventListener("click", () => select((F.sel - 1 + flagged.length) % flagged.length));
    next.addEventListener("click", () => select((F.sel + 1) % flagged.length));
    RCView.hide(nav, flagged.length < 2);
    // 脚注：记号已经写在正文开头的，不再重复
    const noteText = (n) => (n.mark && !n.text.trimStart().startsWith(n.mark) ? n.mark + " " + n.text : n.text);
    for (const n of T.notes) notes.append(E("div", { class: "rc-tbl-note" }, E("span", { class: "rc-tbl-note-o", text: noteText(n) }), n.zh && n.zh !== n.text && n.zh !== noteText(n) ? E("span", { class: "rc-tbl-note-z", text: n.zh }) : null));
    RCView.hide(notes, !T.notes.length);
    box.append(head, say, scroll, card, notes);
    if (F.sel >= 0 && flagged[F.sel]) select(F.sel);
    return box;
  },
  // 格子的名字：“行名 · 列名”（行名是这一行第一格，列名是表头最后一行这一列，空的往上找）；拿不到就写第几行（只数数据行）
  cellName(g, i, j) {
    const t = (c) => (c && String(c.t || "").trim()) || "";
    const heads = g.map((row) => row.some((c) => c && c.head)).lastIndexOf(true);
    let col = "";
    for (let r = heads; r >= 0 && !col; r--) col = t(g[r][j]);
    const row = j > 0 ? t(g[i][0]) : "";
    const n = i - heads;
    return [row || (n > 0 ? `第 ${n} 行` : `第 ${i + 1} 行`), col || `第 ${j + 1} 列`].join(" · ");
  },
  rebuild(view, th) {
    const v = RCChat.views(th.itemID);
    for (const x of v) {
      const el = x.chatBody && x.chatBody.querySelector(".rc-fig-res .rc-figbox");
      if (el) this.build(x, th, el);
    }
    const ai = th.turns.find((t) => t.fig === "res");
    if (ai && ai.status === "done") {
      const s = this.summary(th);
      ai.text = s.md;
      ai.noteHTML = s.html;
    }
  },
});

/* ---- Zotero 设置 → 读论文提问卡：图表助手一节（看图模型、MinerU 令牌） ---- */
Object.assign(RCFig, {
  paneSection(view) {
    const doc = view.doc;
    const E = (...a) => RCView.el(doc, ...a);
    const B = (o) => RCView.btn(doc, o);
    const field = (label, input, side) => E("div", { class: "rc-f" }, E("div", { class: "rc-f-top" }, E("span", { class: "rc-f-l", text: label }), side || null), input);
    view.vModel = E("input", { class: "rc-input rc-v-model", type: "text", spellcheck: "false", autocomplete: "off", placeholder: "能看图的模型，例如 Gemini、GPT、Qwen-VL", "aria-label": "看图模型" });
    view.vModel.value = this.vmodel();
    view.vModels = E("div", { class: "rc-c-models", role: "listbox", "aria-label": "模型", hidden: true });
    view.vList = B({ kind: "ghost", cls: "rc-c-list rc-v-list", icon: "list", text: "列表", title: "问这个服务有哪些模型", onclick: () => this.paneList(view) });
    view.vStatusT = E("div", { class: "rc-c-status-t" });
    view.vStatus = E("div", { class: "rc-c-status", role: "status", "aria-live": "polite", hidden: true }, view.vStatusT);
    view.vYes = B({ kind: "primary", cls: "rc-v-yes", icon: "image", text: "测试看图并保存", onclick: () => this.paneTest(view) });
    view.mToken = E("input", { class: "rc-input rc-c-key rc-m-token", type: "password", spellcheck: "false", autocomplete: "off", placeholder: "可选", "aria-label": "MinerU 令牌" });
    view.mStatusT = E("div", { class: "rc-c-status-t" });
    view.mStatus = E("div", { class: "rc-c-status", role: "status", "aria-live": "polite", hidden: true }, view.mStatusT);
    view.mOff = B({ kind: "ghost", cls: "rc-m-off", text: "删掉令牌", hidden: true, onclick: () => this.paneToken(view, "", true) });
    view.mYes = B({ cls: "rc-m-yes", icon: "check", text: "保存令牌", onclick: () => this.paneToken(view, view.mToken.value.trim()) });
    const say = (el, t, text, kind) => {
      RCView.txt(t, text);
      RCView.hide(el, !text);
      el.className = "rc-c-status" + (kind ? " " + kind : "");
    };
    view._vsay = (text, kind) => say(view.vStatus, view.vStatusT, text, kind);
    view._msay = (text, kind) => say(view.mStatus, view.mStatusT, text, kind);
    view.vModel.addEventListener("input", () => {
      view.vYes.classList.add("rc-primary");
      this.paneOpts(view);
    });
    view.vModel.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.isComposing) {
        e.preventDefault();
        this.paneTest(view);
      }
    });
    if (this.vmodel()) {
      view.vYes.classList.remove("rc-primary");
      view._vsay(`在用：${this.vmodel()}`, "ok");
    }
    if (typeof RCMinerU !== "undefined")
      RCMinerU.token()
        .then((t) => {
          if (view.dead) return;
          if (t) {
            view.mToken.placeholder = "已保存（不改就留空）";
            RCView.hide(view.mOff, false);
          }
        })
        .catch(() => {});
    return E(
      "section",
      { class: "rc-pref-sec" },
      E("h2", { class: "rc-pref-t", text: "图表助手" }),
      E("p", { class: "rc-pref-d", text: "在阅读器里用“选择区域”框住一张图或表，右键选“用提问卡读这张图 / 表”：看图模型读出里面的字、翻成中文，叠在图上原来的位置；表格还能用 MinerU 再读一遍，逐格核对。用的是上面同一个服务和密钥。" }),
      E(
        "div",
        { class: "rc-conn" },
        field("看图模型", view.vModel, view.vList),
        view.vModels,
        view.vStatus,
        E("div", { class: "rc-row rc-c-act" }, E("span", { class: "rc-grow" }), view.vYes)
      ),
      E(
        "div",
        { class: "rc-conn" },
        field("MinerU 令牌（表格逐格核对，可选）", view.mToken),
        E("div", { class: "rc-c-note rc-m-up", text: "填了以后，你框的表格图片会上传到 mineru.net。" }),
        E("div", { class: "rc-c-note", text: "在 mineru.net 的“API 管理”里申请，免费，每天 1000 页。表格会让 MinerU 再读一遍，和看图模型逐格对照；读得不一样的格子，再请看图模型看图复核。令牌存在 Zotero 的密码库里（和它存其他登录信息的地方一样）。" }),
        view.mStatus,
        E("div", { class: "rc-row rc-c-act" }, view.mOff, E("span", { class: "rc-grow" }), view.mYes)
      )
    );
  },
  async paneList(view) {
    const c = RCAI.cfg();
    if (!c.ok) return view._vsay("先在上面连接好服务。", "err");
    view._vsay("正在问有哪些模型…", "run");
    try {
      view._vmodels = await RCAI.models(c, await RCAI.key(c.base));
      if (view.dead) return;
      view._vsay(`有 ${view._vmodels.length} 个模型。输入几个字可以筛。`, "");
      this.paneOpts(view, true);
    } catch (e) {
      if (!view.dead) view._vsay(e.message, "err");
    }
  },
  paneOpts(view, open) {
    const list = view._vmodels;
    if (!list || !list.length) return RCView.hide(view.vModels, true);
    if (!open && view.vModels.hidden) return;
    const q = view.vModel.value.trim().toLowerCase();
    const hit = list.filter((m) => !q || m.toLowerCase().includes(q)).slice(0, 60);
    view.vModels.replaceChildren(
      ...hit.map((m) =>
        RCView.el(view.doc, "button", { type: "button", class: "rc-c-mopt", role: "option", text: m, onclick: () => {
          view.vModel.value = m;
          RCView.hide(view.vModels, true);
          view.vYes.classList.add("rc-primary");
          view.vModel.focus();
        } })
      )
    );
    RCView.hide(view.vModels, !hit.length);
  },
  // 测试看图：画一张小图（一行横字、一行竖字），请模型读，读得出就存下模型名
  testImage(doc) {
    const c = doc.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
    c.width = 480;
    c.height = 240;
    const g = c.getContext("2d");
    g.fillStyle = "#fff";
    g.fillRect(0, 0, 480, 240);
    g.fillStyle = "#111";
    g.font = "bold 26px sans-serif";
    g.fillText("Reading speed (wpm)", 120, 214);
    g.save();
    g.translate(40, 170);
    g.rotate(-Math.PI / 2);
    g.font = "24px sans-serif";
    g.fillText("Noise level", 0, 0);
    g.restore();
    g.strokeStyle = "#111";
    g.beginPath();
    g.moveTo(80, 20);
    g.lineTo(80, 180);
    g.lineTo(460, 180);
    g.stroke();
    return c.toDataURL("image/png");
  },
  async paneTest(view) {
    const model = view.vModel.value.trim();
    if (!RCAI.ready()) return view._vsay("先在上面连接好服务。", "err");
    if (!model) return view._vsay("填上能看图的模型名，或者点“列表”选一个。", "err");
    const seq = (view._vseq = (view._vseq || 0) + 1);
    view.vYes.disabled = true;
    view._vsay("正在发一张小图试试…", "run");
    try {
      const t0 = Date.now();
      const r = await this.see(this.testImage(view.doc), this.PROMPT_READ, { model, max: 2048 });
      if (view.dead || seq !== view._vseq) return;
      const got = this.norm(this.json(r.text), 480, 240);
      const texts = got.labels.map((x) => x.text).join(" ");
      const ok = /reading/i.test(texts) || /noise/i.test(texts);
      if (!ok) throw Object.assign(new Error("模型回了话，但没读出图里的字。它可能看不了图：换一个能看图的模型。"), { rcKind: "fig-see" });
      ReadingCard.setPref("ai.vmodel", model);
      const vert = got.labels.some((x) => /noise/i.test(x.text) && (x.angle === 90 || x.angle === -90));
      view._vsay(`看得到 · 读出 ${got.labels.length} 段字${vert ? "，竖着的字也认出来了" : ""} · ${((Date.now() - t0) / 1000).toFixed(1)} 秒。已保存。`, "ok");
      view.vYes.classList.remove("rc-primary");
    } catch (e) {
      if (!view.dead && seq === view._vseq) view._vsay(e.message || String(e), "err");
    } finally {
      if (!view.dead) view.vYes.disabled = false;
    }
  },
  async paneToken(view, t, del) {
    if (typeof RCMinerU === "undefined") return view._msay("MinerU 的部分没读进来。", "err");
    if (del) {
      await RCMinerU.setToken("");
      view.mToken.value = "";
      view.mToken.placeholder = "可选";
      RCView.hide(view.mOff, true);
      return view._msay("令牌删掉了。表格只用看图模型读一遍。", "");
    }
    if (!t) return view._msay("填上令牌再保存。", "err");
    await RCMinerU.setToken(t);
    view.mToken.value = "";
    view.mToken.placeholder = "已保存（不改就留空）";
    RCView.hide(view.mOff, false);
    view._msay("令牌存好了。下次读表格时会请 MinerU 再读一遍。", "ok");
  },
});

/* PDF 文字层 → 表格。坐标只用来归格，不改原页的字、行号和顺序（原句定位还要用）。 */
var RCTables = (() => {
  "use strict";
  // 题号：前面可以有 Supplementary、Extended Data、续、附，外面可以套 <表 1>、[표 1]；编号认 3、3.1、A1、A.1、S2、1a、IV、一。
  const before = "[<＜〈《\\[【]?\\s*((?:extended\\s+data|supplement(?:ary|al)|supporting|suppl?\\.|appendix|online|web)\\s+)?";
  const no = "((?:[A-Z]{1,2}[.-]?)?\\d+(?:[.–-]\\d+)*[a-z]?|[IVXLCDM]+|[一二三四五六七八九十]{1,3}(?=[\\s:.、]|$))(?![A-Z0-9])\\s*[>＞〉》\\]】]?";
  const title = new RegExp("^" + before + "(table|tab\\.|tabelle|tableau|tabla|[续附]?\\s?表格?|표)\\s*" + no, "i");
  const drawn = new RegExp("^" + before + "(fig(?:ures?|s)?\\.?|scheme|chart|plate|abb(?:ildung|\\.)|[续附]?\\s?[图圖図]|그림|사진)\\s*" + no, "i");
  const mention = /^(?:shows?|lists?|reports?|presents?|summari[sz]es?|provides?|compares?|illustrates?|displays?|gives?|describes?|contains?|is|was|and|in|for|we)\b|^(?:所示|显示|列出|给出|中的|[的为をではに])/i;
  // 小写的动词、助动词、连词开头，是正文在说“表 4 列出了……”；大写开头的 Reported difficulties 才是标题。
  const says = /^(?:highlights|categori[sz]es|confirms|includes|outlines|demonstrates|indicates|depicts|reveals|offers|explains|specifies|elaborates|details|clarifies|enumerates|captures|showed|described|listed|presented|reported|summari[sz]ed|provided|compared|illustrated|displayed|gave|contained|could|can|may|might|will|would|should|also|has|have|had|are|were|does|did|that|which|where|shown|further|clearly|briefly|to\s+[a-z]+)\b|^[a-z]{4,}s\s+(?:the|an?|our|all|some|how|that|which|these|both|each|several|two|three)\b/;
  const note = /^(?:(?:notes?|sources?|notation)(?:\(s\))?\s*[.：:]|【?注(?:[】.:：\s]|$)|資料|출처|주[:：]|[*∗†‡□\ufffd]+\s*(?:[:：]|p\s*[<=]|[a-z])|ANOVA:|[a-z][\w.-]* indicates\b|(?:values|data) are (?:mean|median|n\s*\(|presented|shown|expressed)|\(?continued(?: on next page)?\s*\)?$)/i;
  const number = /^[<>=≤≥±+−\-\u0001\ufffd]?\s*\.?\d/;
  const mid = b => (b.x + b.r) / 2;
  const text = row => row.cells.map(b => b.s).join(" ");
  const median = a => a.sort((x, y) => x - y)[Math.floor(a.length / 2)];
  const byX = (a, b) => a.x - b.x;
  const cjk = /[\p{sc=Han}\p{sc=Hira}\p{sc=Kana}]/u; // 中文、日文折行处没有空格

  // 一行字开头是不是题号。行首正好提到某张表、某张图的正文不算。
  function numbered(s, re) {
    const t = s.trim().normalize("NFKC"), m = t.match(re);
    if (!m || m[1] && /^[a-z]/.test(t)) return null;
    const tail = t.slice(m[0].length), rest = tail.trim();
    if (/^[a-z]/.test(t) && /^[a-z\d]/.test(rest)) return null; // “…was measured on the / table 80 cm high”
    const next = rest.replace(/^\([^()]{1,40}\)\s*(?=[a-z])/, ""); // “Table 1 (available online) presents”
    const plural = /^fig(?:ure)?s/i.test(m[2]);
    if (!plural && mention.test(next) && !(re === drawn && /^(?:In|For|We)\s+[a-z]/.test(next)) || says.test(next) || rest === "。" || /^-\s*(?:tab|fig|표|그림|[表图圖図])/i.test(rest) || /^(?:[)）]|['’]s\b|below\b|above\b|(?:near|about|goes)\s+here\b|是|为)/i.test(rest)) return null;
    // 表号结束了上一句话，同一行接着出现主谓句或倒装句。
    if (/^\.\s+(?:(?:we|they|it|this(?!\s+(?:is|figure|table|graph|diagram|image|chart|plot|map|photo|illustrat|screen|view|picture|drawing|scheme|flow)))\s+|not only\s+(?:did|do|does|is|are|was|were|can|has|have)\b)/i.test(rest) ||
        /^of the\b|^\([a-z](?:\s*[,–-]\s*[a-z])*\)\s*,/i.test(rest) || rest === "." && /–/.test(m[3]) ||
        /^\.\)|^\.\s+(?:lastly|finally|firstly|secondly|though|although|however|moreover|furthermore|in addition|additionally|therefore|thus|hence|nevertheless|nonetheless|meanwhile|consequently)\b,?\s|^\.\s+(?:as\s+(?:shown|seen|can|expected|illustrated)|there\s+(?:is|are|was|were))\b/i.test(rest)) return null;
    // “Table 1, accuracy reaches”“Table 2–4”“표 1의 결과”“表 1、表 2”，还有图表目录里带点线和页码的一行。
    // “Figure 1 – Plan of the room”是题注，“Table 1 – which we describe”“Figure 2 – about here”不是。
    const range = plural && tail.match(/^((?:\s*(?:,|and|&|[–—-]|to)\s*\d+(?:[.–-]\d+)*[a-z]?)*)\s*(?::|[–—]\s|\.(?=\s))/);
    if (plural && (!range || /\.$/.test(range[0]) && !/[–—-]/.test(m[3] + range[1]))) return null;
    if (!range && (/^[,;、~]\s*\S/.test(rest) || /^[–—]/.test(rest) && !/^[–—]\s*[\p{Lu}\p{Lo}(“"]/u.test(rest)) || /^(?:은|는|이|가|을|를|의|와|과|로|으로|에|에서|에는|도|처럼|까지|까지는|부터|보다|만)(?=\s|$)/.test(tail) || /^(?:은|는|을|를|의|와|과|및|에서|에는|로|으로)\s/.test(rest) || re === title && /^(?:description|legend|footnotes?)\b\s*[:.]/i.test(rest) || /(?:[.·…]\s?){5,}\s*\d*$/.test(rest)) return null;
    const from = /^ext/i.test(m[1] || "") ? "E" : /^app/i.test(m[1] || "") || /附/.test(m[2]) ? "A" : m[1] ? "S" : "";
    const key = s => { const n = s.toUpperCase().replace(/^([A-Z]{1,2})[.-]?(?=\d)/, "$1").replace(/–/g, "-"); return (/^[A-Z]+\d/.test(n) ? "" : from) + (/^[IVX]+$/.test(n) && !from ? arabic(n) : n); };
    const keys = [key(m[3])];
    if (range) { // “Figures 33 – 35.”“Figures 3.4 and 3.5:”
      const more = range[1].match(/\d+(?:[.–-]\d+)*[a-z]?/gi) || [], a = +m[3], b = +more[0];
      if (more.length === 1 && /[–—-]|to/.test(range[1]) && b > a && b - a < 12) for (let k = a + 1; k <= b; k++) keys.push(key(String(k)));
      else keys.push(...more.map(key));
    }
    return { name: ((m[1] || "") + m[2]).replace(/\s+/g, " ") + " " + m[3], key: keys[0], keys, rest: range ? tail.slice(range[0].length).trim() : rest };
  }
  const arabic = n => [...n].reduce((sum, c, i) => { const v = { I: 1, V: 5, X: 10 }, a = v[c]; return sum + (a < (v[n[i + 1]] || 0) ? -a : a); }, 0);
  // 图表目录：一行一个题号，行末是页码，越往下越大。
  // 图表目录、文末“补充材料”清单、投稿稿件末尾的题注清单：一条接一条全是题注，中间没有表。返回这些题注。
  const listed = /^[^\p{L}\d]*(?:list\s+of\s+(?:tables|figures|captions)|표\s*목\s*차|표\s*차\s*례|插?表\s*(?:目\s*[录錄次]|清\s*单)|図?表\s*(?:目次|一覧))|support(?:ing|ive) information|supplement(?:ary|al) (?:materials?|data|information)|online version of this article|available for download/iu;
  function contents(seen) {
    const all = seen.filter(l => titled(l.s)), ends = all.map(l => +(l.s.match(/[\s.·…](\d{1,3})\s*$/)?.[1] || 0)).filter(Boolean);
    if (all.length > 3 && all.length > .4 * seen.length && ends.length > .4 * all.length && ends.at(-1) > 9 && ends.every((n, i) => !i || n >= ends[i - 1])) return new Set(all);
    const out = new Set();
    let chain = [], last, more = 0, head = -9;
    // “图 8 / Fig. 8 / 表 3 / Table 3”这样中英文各写一遍的，按编号只算两条。
    const key = l => { const t = numbered(l.s, title); return t ? "表" + t.key : "图" + numbered(l.s, drawn).key; };
    const close = () => { const n = new Set(chain.map(key)).size; if (n > (head >= 0 ? 1 : 2) && new Set(chain.map(l => l.s)).size === chain.length) chain.forEach(l => out.add(l)); chain = []; };
    for (const [i, l] of seen.entries()) {
      const gap = last && last.base - l.base, near = chain.length && l.turn === last.turn && gap > -.5 * l.fh;
      if (chain.length && Math.abs(gap) < .3 * l.fh && /^[\d.·…\s]{1,9}$/.test(l.s)) continue; // 右边的页码
      if (titled(l.s)) {
        if (!near || gap > 3.4 * l.fh || gap < .8 * l.fh) close();
        chain.push(l);
        more = 0;
      } else if (near && gap > .8 * l.fh && gap < 1.9 * l.fh && ++more < 4 && Math.abs(l.fh - chain.at(-1).fh) < .1 * l.fh) { /* 折行 */ } else {
        close();
        if (listed.test(l.s)) head = i;
        else if (i > head + 6) head = -9;
      }
      last = l;
    }
    close();
    return out;
  }
  const label = s => numbered(s, title)?.name || "";
  const titled = s => !!numbered(s, title) || !!numbered(s, drawn);

  // 空格有时被 pdf.js 拉到下一格，不能用它的右边界量列宽。先保留词组，再在整块里找竖向空白。
  // turn：横放的字转正了再看。1 从下往上写，-1 从上往下写。
  function pieces(line, i, cs, turn) {
    const h = line.fh, out = [], origin = cs[0].x0;
    let b, space = false;
    for (const [k, c] of cs.entries()) {
      if (/\s/.test(c.c)) { space = true; continue; }
      const x = turn ? turn * line.base + c.x0 - origin : c.x0, r = x + c.x1 - c.x0;
      let ch = c.c;
      // U+FFFD 本身不是负号。只认这种数学字体的宽、矮字框，且下文还要验证数字位置。
      if (ch === "\ufffd" && Math.abs((r - x) / h - .77) < .04 && Math.abs((c.y1 - c.y0) / h - .9) < .05) ch = "\u0001";
      // 脚注星号常用没登记的字体，读出来是 U+FFFD。后面不挨着数字就不会改变数值，写成 □ 照常归格；挨着数字的可能是负号或小于号，仍算认不出。
      if (ch === "\ufffd" && !/^[\s.]*\d/.test(cs.slice(k + 1, k + 5).map(d => d.c).join(""))) ch = "□";
      // 出版社的等号字形宽而矮，且位于括号中的统计量或表注缩写之后。普通的数字 5 原样留着。
      if (ch === "5" && space && r - x > .78 * h && c.y1 - c.y0 < .8 * h &&
          (/\([nNM]\s*$/.test(b?.s) || (note.test(b?.s) && /\b[A-Z]{2,}$/.test(b.s)))) ch = "=";
      if (!b || x - b.r > .68 * h || x < b.x - h) {
        b = { x, r, y: turn ? -turn * origin : line.base, h, i, s: ch };
        if (line.odd && !turn) b.odd = true;
        out.push(b);
      } else {
        if (x < b.r - .18 * h && /\d/.test(ch)) b.bad = true;
        b.s += (space || x - b.r > .18 * h ? " " : "") + ch;
        b.r = Math.max(b.r, r);
      }
      if (!(r > x)) b.bad = true;
      space = false;
    }
    return out;
  }

  // 一段一段的字：文字、左右边界、基线、字高。隔得开的两个字之间补空格。
  function strings(P) {
    const lines = P.lines.map(l => ({ s: "", x0: null, x1: null, base: l.base, fh: l.fh, turn: way(l) }));
    for (const c of P.chars) {
      const l = lines[c.line], blank = !c.c.trim();
      if (!blank && l.x1 != null && c.x0 - l.x1 > .18 * l.fh && !/\s$/.test(l.s)) l.s += " ";
      l.s += c.c;
      if (!blank) { l.x0 ??= c.x0; l.x1 = c.x1; }
    }
    for (const l of lines) if (l.turn && l.x0 != null) [l.x0, l.x1, l.base] = [l.turn * l.base, l.turn * l.base + l.x1 - l.x0, -l.turn * l.x0];
    return lines;
  }
  const way = l => !l.odd ? 0 : l.up === false ? -1 : 1;
  // 有的 PDF 一个词就是一段：“Table”和“1.”是两行。同一条基线上前后挨着的几段合起来，才是印出来的一行。
  function printed(lines) {
    const out = [];
    for (const [i, l] of lines.entries()) {
      const g = out.at(-1), s = l.s.trim(), gap = g && l.x0 - g.x1;
      if (!s) continue; // 只有空格的一段
      if (g && g.turn === l.turn && Math.abs(g.base - l.base) < .5 * Math.max(g.fh, l.fh) && gap > -.3 * l.fh && gap < 1.2 * l.fh) {
        g.ids.push(i);
        g.s += " " + s;
        g.x1 = l.x1;
      } else out.push({ i, ids: [i], s, x0: l.x0, x1: l.x1, base: l.base, fh: l.fh, turn: l.turn });
    }
    return out;
  }

  // 同一条基线上隔得不远的字连成一段。正文一行是一段，表里一行是好几段。
  const runs = (boxes, gap = 1.3) => baselines(boxes).map(row => row.cells.reduce((out, b) => {
    const last = out.at(-1);
    if (last && b.x - last.r < gap * row.h) { last.r = b.r; last.s += " " + b.s; }
    else out.push({ x: b.x, r: b.r, s: b.s, y: row.y });
    return out;
  }, []));

  // 只在另一栏有独立的行流时才收窄范围。短标题也可能属于一张通栏表。
  function scope(boxes, a, view, ids) {
    const m = (view[0] + view[2]) / 2, left = boxes.filter(b => ids.includes(b.i)).every(b => b.r < m);
    const near = boxes.filter(b => Math.abs(b.y - a.y) < 12 * a.h);
    if (left || a.x > m) {
      const W = view[2] - view[0], mine = b => left ? b.x < m : b.r > m;
      const long = t => t.r - t.x > .3 * W && t.s.length > 18 && (/[\p{sc=Han}\p{sc=Kana}\p{sc=Hang}]{8}/u.test(t.s) || t.s.split(/\s+/).length > 4);
      const lines = r => r.length === 1 && long(r[0]);
      const next = Math.max(a.y - 14 * a.h, ...boxes.filter(b => mine(b) && b.y < a.y - a.h && titled(b.s)).map(b => b.y)); // 只看到自己这一栏的下一个题注为止
      const under = b => b.y < a.y - .5 * a.h && b.y > next;
      // 别处的正文一行行横穿页面中线：这一页不分栏，表也不会只占半边。
      const rest = runs(boxes.filter(b => b.y > a.y + a.h || b.y <= next), .9), across = t => long(t) && t.x < m - 4 * a.h && t.r > m + 4 * a.h;
      const full = rest.filter(r => r.some(across)).length, split = rest.filter(r => !r.some(across) && r.some(long)).length;
      if (full > 3 && full > 2 * split && !near.some(b => !mine(b) && titled(b.s))) return boxes;
      const here = runs(boxes.filter(b => under(b) && mine(b))), there = runs(boxes.filter(b => under(b) && !mine(b))), text = there.filter(lines);
      // 另一半是正文，而且和这一页别处的正文从同一个横坐标起头：分栏，表只在自己这一栏。
      const away = runs(boxes.filter(b => !under(b) && !mine(b))).filter(lines);
      // 通栏的长文字表，两条记录之间的空白左右一起空着。
      const ys = here.map(r => r[0].y), pitch = Math.min(...ys.slice(1).map((y, i) => ys[i] - y)), blank = ys.slice(1).map((y, i) => [ys[i], y]).filter(([a, b]) => a - b > 1.35 * pitch);
      const shared = blank.length > 1 && blank.filter(([y, z]) => there.some(r => r[0].y < y - .35 * a.h && r[0].y > z + .35 * a.h)).length < .3 * blank.length;
      // 表题在下、表通栏：题注上面紧挨着几行左右都有短格，下面才是双栏正文。
      const over = runs(boxes.filter(b => b.y > a.y + .5 * a.h && b.y < a.y + 14 * a.h)).reverse(), stop = over.findIndex(r => r.some(t => titled(t.s)));
      const grid = over.slice(0, stop < 0 ? over.length : stop).slice(0, 8).filter(r => r.length > 2 && !r.some(long) && r.some(t => t.r < m) && r.some(t => t.x > m));
      if (grid.length > 2 && over[0][0].y - a.y < 3 * a.h && text.length > 1 && here.filter(lines).length > 1 && here.filter(r => r.length > 1).length < 2) return boxes;
      const column = text.filter(r => away.filter(q => Math.abs(q[0].x - r[0].x) < .6 * a.h).length >= 4);
      if (!shared && text.length >= 3 && text.length >= .5 * there.length && column.length >= .6 * text.length) return boxes.filter(mine);
      // 题注短、表通栏：题注下面每一行在另一半同一条基线上都有短字，另一半又没有自己的题注。
      const met = here.filter(r => there.some(q => Math.abs(q[0].y - r[0].y) < .2 * a.h));
      if (here.length >= 3 && met.length >= .8 * here.length && there.length <= 1.25 * met.length && !text.length &&
          !near.some(b => !mine(b) && titled(b.s))) return boxes;
      // 题注下面有好几行横穿中线、右边同一条基线上还有别的格，也是通栏。
      if (met.filter(r => r.some(t => t.x < m - 2 * a.h && t.r > m + 2 * a.h)).length > 1) return boxes;
      // 问卷表开头先有一段说明，一行行横穿中线，字不比题注大。
      if (boxes.filter(b => under(b) && mine(b) && across(b) && b.h < 1.05 * a.h).length > 2) return boxes;
      // 末列是公式或图：表头那一行在另一半同一条基线上还有短列名，那半边没有正文，也没有别的图表题。
      const top = here.findIndex(r => there.some(q => Math.abs(q[0].y - r[0].y) < .12 * a.h)), y = here[top]?.[0].y;
      const names = top >= 0 && top < 3 && here.slice(0, top).every(r => r.length === 1) && there.find(q => Math.abs(q[0].y - y) < .12 * a.h);
      if (names && here.length + there.length > 3 && names.every(t => t.s.length < 40 && /\p{L}/u.test(t.s)) && !column.length &&
          !boxes.some(b => !mine(b) && (Math.abs(b.y - a.y) < 40 * a.h && titled(b.s) || b.y > y + .5 * a.h && b.y < a.y + 2.2 * a.h))) return boxes;
    }
    // 版心可能偏在纸张一侧。相邻图题和成段图注都在表题左端以外时，以实际栏缝为界。
    if (!left && a.x <= m) {
      const side = near.filter(b => b.r < a.x - a.h);
      if (a.x > m - 6 * a.h && side.some(b => numbered(b.s, drawn)) &&
          side.filter(b => b.s.length > 25).length >= 2) return boxes.filter(b => b.r >= a.x - a.h);
      return boxes;
    }
    if (near.filter(b => b.y < a.y && b.x < m && b.r > m + 2 * a.h &&
        near.some(c => c.r < b.x && Math.abs(b.y - c.y) < .2 * a.h)).length >= 3) return boxes;
    const same = b => left ? b.x < m : b.r > m;
    const side = near.filter(same);
    const other = near.filter(b => !same(b));
    if (other.some(b => label(b.s))) return boxes.filter(same);
    // 两端对齐的一行正文可能被拆成十几个词，只能算一次对齐。
    // 题注上方左右两栏的正文常在同一条基线上，说明不了下面的表有多宽。
    const wide = b => b.r - b.x > .3 * (view[2] - view[0]) && b.s.length > 18;
    const lines = baselines(other).filter(r => !(r.y > a.y + .5 * a.h && r.cells.some(wide) && side.some(b => Math.abs(b.y - r.y) < .18 * a.h && wide(b))));
    const paired = lines.filter(b => side.some(d => Math.abs(d.y - b.y) < .18 * a.h));
    if (lines.filter(r => r.y < a.y - a.h && r.h > 1.1 * a.h && !paired.includes(r)).length >= 3) return boxes.filter(same);
    if (paired.length >= Math.max(3, lines.length - paired.length) && paired.some(r => r.cells.some(b => b.s.length < 16))) return boxes;
    // 对栏的图有时只有图注有字，直到表的中段才遇到它。
    const prose = boxes.some(b => !same(b) && b.r - b.x > .28 * (view[2] - view[0]) && b.s.length > 18);
    return lines.length - paired.length >= 3 || prose || !other.length ? boxes.filter(same) : boxes;
  }

  function baselines(boxes) {
    const rows = [];
    for (const b of boxes.sort((a, b) => b.y - a.y || byX(a, b))) {
      let row = rows.at(-1);
      const small = row && Math.min(row.h, b.h) < .72 * Math.max(row.h, b.h);
      if (!row || row.y - b.y > (small ? .55 : .37) * Math.max(row.h, b.h)) {
        row = { y: b.y, h: b.h, cells: [] };
        rows.push(row);
      }
      row.cells.push(b);
    }
    // 抬得高的上标（星号、脚注字母）自成一条基线，挨着下一行某个词的右边，归回那一行。
    for (let k = rows.length - 2; k >= 0; k--) {
      const a = rows[k], b = rows[k + 1], H = Math.max(...b.cells.map(c => c.h));
      if (a.y - b.y < .7 * H && a.cells.every(t => t.h < .86 * H && /^(?:[*†‡§¶∗]{1,4}|[a-z\d](?:,\s?[a-z\d])*)$/i.test(t.s) &&
          b.cells.some(c => t.x > c.r - .15 * H && t.x - c.r < .5 * H))) rows.splice(k, 1), b.cells.push(...a.cells);
    }
    for (const row of rows) {
      const H = Math.max(...row.cells.map(b => b.h)), main = row.cells.filter(b => b.h > .86 * H); // 上标不参与量行高和基线
      row.h = median(main.map(b => b.h));
      row.y = median(main.map(b => b.y));
      const merged = [];
      for (const b of row.cells.sort(byX)) {
        const last = merged.at(-1);
        const stars = /^[*†‡]+$/.test(b.s) && /\d$/.test(last?.s);
        if (last && b.x >= last.r - .1 * row.h && b.x - last.r < (stars ? 1 : .6) * row.h && (stars || b.i !== last.i)) {
          if (/\d$/.test(last.s) && /^\d/.test(b.s)) last.bad = true;
          last.s += (b.x - last.r > .18 * row.h ? " " : "") + b.s;
          last.r = b.r;
          last.ids = [...last.ids || [last.i], b.i];
          last.parts.push(b);
        } else merged.push({ ...b, parts: [b] });
      }
      row.cells = merged;
    }
    return rows;
  }

  // 侧题与表注在左边独占一条窄栏，分别与右侧表头和末行齐平，下面还要有明显的留白。
  function side(col, a) {
    const h = a.h, aligned = col.filter(b => b.y <= a.y && Math.abs(b.x - a.x) < .3 * h)
      .sort((b, c) => c.y - b.y);
    const n = aligned.findIndex(b => note.test(b.s));
    if (n < 2 || aligned[n - 1].y - aligned[n].y < 2 * h) {
      // 题注在表左上方，首行与表头交错。题注的每行必须在表头之前输出，且左右有连续空白。
      const title = [a];
      for (const b of aligned.slice(1)) {
        if (title.at(-1).y - b.y > 1.55 * h || Math.abs(b.h - h) > .1 * h || label(b.s)) break;
        title.push(b);
      }
      if (title.length < 2) return null;
      const ids = new Set(title.map(b => b.i)), captions = baselines(col.filter(b => ids.has(b.i)));
      const edge = Math.max(...captions.flatMap(r => r.cells.map(b => b.r)));
      const rows = baselines(col.filter(b => !ids.has(b.i) && b.y <= a.y + .35 * h));
      if (!rows.length || rows[0].y < title.at(-1).y || rows[0].cells.length < 2 ||
          rows[0].cells[0].i <= title.at(-1).i) return null;
      const part = block([captions[0], ...rows], 0, 1);
      if (part.body.length < 3 || part.body.some(r => r.cells[0].x < edge + h)) return null;
      return { ...part, captions };
    }
    let m = n + 1;
    while (m < aligned.length && note.test(aligned[m].s) && aligned[m - 1].y - aligned[m].y < 1.8 * h) m++;
    const bottom = aligned[m - 1].y, tail = col.filter(b => b.y <= a.y + .35 * h);
    if (tail.some(b => b.y < bottom - .4 * h && b.y > bottom - 2 * h)) return null;
    const lead = aligned.slice(0, n), foot = aligned.slice(n, m);
    if (lead.some((b, i) => i && (lead[i - 1].y - b.y > 1.6 * h || label(b.s) || number.test(b.s)))) return null;
    const captions = baselines(col.filter(b => b.i === a.i || lead.includes(b))), notes = baselines(foot);
    const edge = Math.max(...captions.concat(notes).flatMap(r => r.cells.map(b => b.r)));
    const right = tail.filter(b => b.y >= bottom - .4 * h && b.i !== a.i && !lead.includes(b) && !foot.includes(b));
    if (right.some(b => b.x < edge + h || label(b.s))) return null;
    const body = baselines(right);
    if (body.length < 3 || a.y - body[0].y > h || Math.abs(body.at(-1).y - bottom) > .4 * h ||
        body.some((r, i) => i && body[i - 1].y - r.y > 2.8 * h)) return null;
    return { body, captions, notes, end: "侧栏表注" };
  }

  // 左右各一长句：多半是双栏正文
  const pair = r => r.cells.length === 2 && r.cells.every(b => b.s.length > 18) && r.cells.some(b => b.s.length > 36);

  // 这一行还按表里的列起头：两格以上对上不同的列；单独一格的，要对上第一列以外的列，紧接着的几行里还有第一列的行名。
  function inline(rows, k, body) {
    const row = rows[k];
    const lead = body.reduce((a, r) => r.cells.length > a.cells.length ? r : a, body[0]), h = row.h;
    // 字比表里都大的、左右各一长句的，是表下面的正文
    if (!lead || lead.cells.length < 2 || h > 1.08 * Math.max(...body.map(r => r.h)) || pair(row) && !body.some(pair) ||
        row.cells.length === 1 && !/\p{L}/u.test(text(row)) || note.test(text(row))) return false;
    const hit = new Set(row.cells.map(b => lead.cells.findIndex(c => Math.abs(c.x - b.x) < .3 * h || Math.abs(mid(c) - mid(b)) < .3 * h)).filter(j => j >= 0));
    if (hit.size > 1) return true;
    // 字距拉开的一句话会断成几段，都在同一列里就还是一格
    const at = lead.cells.findIndex(c => Math.abs(c.x - row.cells[0].x) < .12 * h);
    if (at < 1 || lead.cells[at + 1] && row.cells.at(-1).r > lead.cells[at + 1].x) return false;
    for (let i = k + 1; i < k + 9 && rows[i] && rows[i - 1].y - rows[i].y < 3 * h && !titled(text(rows[i])); i++) {
      const [b] = rows[i].cells;
      if (b.r < row.cells[0].x && b.s.length < 40 && (Math.abs(b.x - lead.cells[0].x) < .3 * h || Math.abs(mid(b) - mid(lead.cells[0])) < .5 * h)) return true;
    }
    return false;
  }

  // 题注的下一行：编号自己占一行的，紧跟着的那行就是标题；长标题折行的，可能居中，也可能缩进，和下面的表隔得比行距开。
  function more(rows, k, captions) {
    const a = captions.at(-1), row = rows[k], next = rows[k + 1], [b] = row.cells, [c] = a.cells, h = a.h, gap = a.y - row.y, s = text(row);
    if (!next || !/\p{L}{2}/u.test(s) || next.cells.length < 2 && !/^\p{Ll}/u.test(s)) return false;
    const rest = numbered(text(captions[0]), title)?.rest.replace(/^[.:：。\s]+/, "") ?? "x";
    if (captions.length === 1 && !rest) return gap < 2.4 * h && row.h > .7 * h && row.h < 1.2 * h && s.length > 12;
    return gap < 1.4 * h && row.y - next.y > 1.12 * gap && Math.abs(row.h - h) < .05 * h && c.s.length > 45 && c.r > b.r &&
      (Math.abs(mid(b) - mid(c)) < .5 * h || b.x > c.x && b.x < c.x + 8 * h && /^[\p{Ll}\d(]/u.test(s));
  }

  // 题注和表隔得开，可下面几行明明是表：至多隔 9 行。中间立着斜排、竖排的列名，至多隔 22 行。
  function apart(rows, k) {
    // 题注上面紧挨着就是一张表：这是写在表下面的题注，下面那张是别人的
    if (rows.slice(Math.max(0, k - 8), k - 1).filter(r => r.cells.length > 2 && r.y - rows[k - 1].y < 9 * r.h).length > 1) return 0;
    const near = rows.slice(k, k + 4).filter((r, i, a) => !i || a[i - 1].y - r.y < 3 * r.h);
    if (near.some(r => titled(text(r))) || near.filter(r => r.cells.length > 2).length < 2) return 0;
    return rows[k].cells.filter(b => b.odd).length > 1 ? 22 : 9;
  }

  function block(rows, at, dir) {
    const body = [], captions = [rows[at]], notes = [];
    let prev = rows[at], end = dir < 0 ? "下置表题" : "";
    for (let k = at + dir; rows[k]; k += dir) {
      const row = rows[k], s = text(row), h = prev.h, gap = Math.abs(prev.y - row.y);
      const nextTitle = titled(s);
      const lone = row.cells.length === 1;
      if (nextTitle || gap > h * (body.length ? 3 : 3.9) && !(dir > 0 && !body.length && gap < apart(rows, k) * h) && !(dir > 0 && !notes.length && body.length > 1 && gap < 9 * h && inline(rows, k, body))) {
        end ||= nextTitle ? "下一处图表标题" : "行距突变";
        break;
      }
      if (dir > 0 && !body.length && lone && /^\(?(?:continued|cont\.)\)?$/i.test(s)) {
        captions.push(row);
        prev = row;
        continue;
      }
      const fine = body.length >= 3 && row.h < .97 * h && lone && !number.test(s) && (s.length > 25 || /^[a-z]\./i.test(s)) &&
        (/[.。]$/.test(s) || row.cells[0].x <= body[0].cells[0].x + h && body.some(r => r.cells.some(x => number.test(x.s))));
      // 没有“Note.”打头的表注：一长句从首列写到末列底下，后面也没有数据了
      const spread = lone && body.length >= 3 && s.length > 45 && row.cells[0].x <= body[0].cells[0].x + h && !rows.slice(k + 1, k + 4).some(r => r.cells.length > 1) &&
        body.filter(r => r.cells.length > 2 && r.cells.at(-1).x < row.cells[0].r).length > 1;
      const marker = note.test(s) || lone && body.length > 1 && /^[a-z][A-Z][A-Za-z\d-]*\s?:\s|^[a-z]\s?(?:positive|negative|significant(?:ly)?|indicates?|denotes?)\b.*\bp\s*[<>=≤]/.test(s) ||
        lone && /^(?:notes?|source|notation)\s+/i.test(s) &&
        Math.abs(row.cells[0].x - captions[0].cells[0].x) < h;
      if ((marker && (lone || /[:：】]/.test(row.cells[0].s))) || fine || dir > 0 && !notes.length && spread) {
        if (dir > 0 && !notes.length && body.length >= 3 && gap < 1.5 * h && !/^\(?continued/i.test(s) &&
            body[0].cells.slice(1).some(b => Math.abs(row.cells[0].x - b.x) < .3 * h))
          return { body, captions, notes, end: "", reason: "表注标记出现在数据列里，无法确定表尾" };
        if (dir > 0 && body.length) { notes.push(row); end = "表注"; }
        else if (dir < 0 && body.every(r => r.cells.length === 1 && r.h <= 1.1 * row.h)) {
          // 表题在下方，向上读到表注首行时，把此前收集的续行一起移回表注。
          notes.unshift(row, ...body.splice(0).reverse());
        }
        else break;
      } else if (dir > 0 && notes.length) {
        if (gap > 1.85 * notes[0].h || row.h > 1.1 * notes[0].h ||
            !lone && row.h >= .8 * notes[0].h && row.cells.some(x => number.test(x.s))) break;
        notes.push(row);
      } else if (dir > 0 && !body.length && lone && (gap < 1.6 * h &&
               Math.abs(row.h - h) < .12 * h && Math.abs(row.cells[0].x - captions[0].cells[0].x) < h || more(rows, k, captions))) captions.push(row);
      else {
        const prose = lone && row.cells[0].x < body[0]?.cells[0].x + h && s.length > 30 && /[。．.!?]$/.test(s);
        // 横贯几列的一长句，字比表里大，或者两头都比表宽：接着的是正文
        if (dir > 0 && lone && body.length >= 2 && size(s) > 45) {
          const cells = body.flatMap(r => r.cells), wide = body.reduce((a, r) => r.cells.length > a.cells.length ? r : a);
          if (wide.cells.length > 1 && row.cells[0].r > wide.cells[1].x + h && row.cells[0].x < wide.cells[1].x - 2 * h &&
              (row.h > 1.05 * Math.max(...body.map(r => r.h)) || row.cells[0].x < Math.min(...cells.map(b => b.x)) - h && row.cells[0].r > Math.max(...cells.map(b => b.r)) + h)) {
            end ||= "正文换行";
            break;
          }
        }
        if (body.length >= 2 && (row.h > 1.12 * Math.max(...body.map(r => r.h)) && lone || prose && gap > 1.6 * h ||
            lone && gap > 2.5 * h && /^\d+\.\d+\.?\s/.test(s))) {
          if (gap > 1.6 * h) end ||= "正文换行";
          break;
        }
        body.push(row);
      }
      prev = row;
    }
    if (dir < 0) body.reverse();
    else if (body.length >= 3) {
      // 拦截“半张表”：看似换到正文、表注或图题后，下面仍有按原列排列的数据。
      const last = notes.at(-1) || body.at(-1);
      for (let k = rows.indexOf(last) + 1; rows[k] && last.y - rows[k].y < 5 * last.h; k++) {
        const row = rows[k];
        if (label(text(row))) break;
        if (row.cells.length < 2 || !row.cells.some(x => number.test(x.s))) continue;
        if (body.some(r => Math.abs(r.h - row.h) < .15 * r.h && r.cells.some(x => number.test(x.s)) && row.cells.filter(b =>
          r.cells.some(c => number.test(c.s) === number.test(b.s) &&
            (Math.abs(b.x - c.x) < .5 * r.h || Math.abs(mid(b) - mid(c)) < .5 * r.h))
        ).length >= 2)) return { body, captions, notes, end: "", reason: "下方还有同列对齐的数据，可能只读到半张表" };
      }
    }
    // 链接也可能是数据。只有表尾独占一行的 URL 或 DOI 移入表注。
    const tail = body.at(-1);
    if (tail?.cells.length === 1 && /^(?:(?:https?:\/\/|www\.)\S+|(?:doi\s*:\s*)?10\.\d{4,9}\/\S+)$/i.test(text(tail))) {
      notes.unshift(body.pop());
      end ||= "表注";
    }
    return { body, captions, notes, end };
  }

  // 区间在数值下方，行名与数值同高或居中。只合并能一一对应的上下两格。
  function stacked(lines) {
    const rows = [];
    for (let i = 0; i < lines.length; i++) {
      const a = lines[i], b = lines[i + 1], c = lines[i + 2];
      const centered = c && a.y - c.y < 1.8 * a.h && Math.abs((a.y + c.y) / 2 - b.y) < .18 * a.h &&
        a.cells.length === c.cells.length && c.cells.every(x => /^\[.*\]$/.test(x.s));
      const lower = centered ? c : b;
      if (!lower || a.y - lower.y > 1.8 * a.h || !lower.cells.every(x => /^\[.*\]$/.test(x.s))) {
        rows.push(a);
        continue;
      }
      const pairs = lower.cells.map(z => a.cells.filter(x => number.test(x.s) &&
        (Math.abs(mid(x) - mid(z)) < a.h || Math.abs(x.x - z.x) < .3 * a.h)));
      if (pairs.some(p => p.length !== 1) || new Set(pairs.flat()).size !== pairs.length) return [];
      for (const [j, [x]] of pairs.entries()) {
        const z = lower.cells[j];
        x.s += " " + z.s;
        x.x = Math.min(x.x, z.x);
        x.r = Math.max(x.r, z.r);
      }
      rows.push(centered ? { ...b, cells: b.cells.concat(a.cells).sort(byX) } : a);
      i += centered ? 2 : 1;
    }
    return rows;
  }

  function join(a, b) {
    return a + (a && b && !/[-‐‑]$/.test(a) && !(cjk.test(a.at(-1)) && cjk.test(b[0])) ? " " : "") + b;
  }

  // 表头同列换行与上下两层分组不同。只在列一一对齐、行距紧时接字。
  function headings(rows) {
    for (let i = 0; i < 2 && i + 1 < rows.length;) {
      const a = rows[i], b = rows[i + 1], h = a.h;
      if (a.y - b.y > 2 * h || a.cells.some(x => number.test(x.s) && !/[<>]/.test(x.s)) ||
          b.cells.some(x => number.test(x.s) && !/[<>].*\p{L}/u.test(x.s))) break;
      // 第二行和表头一样多格，它就是第一条记录；再来一整行，是下一条记录。
      if (i && rows[0].cells.length >= a.cells.length && b.cells.length >= a.cells.length) break;
      // 项目符号起头、写着文献号的是记录
      if (i && b.cells.some(x => /^[•◦○●▪■Ÿ‣∙]\s|^\[\d/.test(x.s))) break;
      // 前几行接得好好的，这一行忽然隔得更开：表头写完了
      if (a.step > .8 * h && a.y - b.y > 1.12 * a.step) { i++; continue; }
      const pairs = b.cells.map(x => a.cells.filter(t =>
        Math.abs(x.x - t.x) < .35 * h || Math.abs(mid(x) - mid(t)) < .55 * h));
      const matched = pairs.flat();
      if (pairs.some(p => p.length > 1) || new Set(matched).size !== matched.length) break;
      const expanded = a.cells.length < b.cells.length;
      const tight = a.y - b.y < 1.48 * h;
      // 若下面还有一行更细的子列，前两行是同一层组名；重复出现的统计量另起一层。
      const hasChildren = !i && rows[3] && rows[2].cells.length > b.cells.length &&
        b.y - rows[2].y < 1.5 * h && rows[2].y - rows[3].y > 1.7 * h;
      const statistic = !i && b.cells.length > 1 && b.cells.every(t => /^mean\b/i.test(t.s));
      const centered = a.cells.length >= 2 && a.cells.length + 1 === b.cells.length &&
        a.cells.every((x, j) => Math.abs(mid(x) - mid(b.cells[j + 1])) < .3 * h);
      const aligned = a.cells.length + 1 === b.cells.length && a.cells.length >= 2 && rows[i+2]?.cells.length === b.cells.length &&
        b.y - rows[i+2].y > 1.7 * h && a.cells.every(x => b.cells.some(y => Math.abs(x.x - y.x) < .2 * h));
      const upper = expanded && matched.length === a.cells.length &&
        (centered || aligned || hasChildren || a.cells.every(t => /^\(|[-,]$|[<>]/.test(t.s)));
      const lower = matched.length === b.cells.length &&
        (b.cells.length < a.cells.length && !pairs[0].includes(a.cells[0]) ||
         !i && b.cells.length === a.cells.length && rows[2]?.cells.length > b.cells.length ||
         !i && rows[2] && a.y - b.y < .88 * (b.y - rows[2].y) && b.cells.some(x => /^\p{Ll}/u.test(x.s)) ||
         b.cells.some((x, j) => /[-,(]$/.test(pairs[j][0].s) || /^\(|^[^(]*\)$/.test(x.s)));
      // 跨两层、竖直居中的单独列名。
      const middle = b.cells.length === 1 && a.cells.length > 1 && a.y - b.y < h &&
        a.cells.every(t => b.cells[0].x > t.r || b.cells[0].r < t.x);
      if (statistic || !middle && !(tight && (upper || lower))) {
        // 首列的折行可能恰好与下层表头处于同一基线。
        if (expanded && pairs[0]?.[0]?.s.includes("(") && /\)$/.test(b.cells[0].s) &&
            !pairs[0][0].s.includes(")")) pairs[0][0].s = join(pairs[0][0].s, b.cells.shift().s);
        i++;
        continue;
      }
      for (const [k, x] of b.cells.entries()) {
        const t = pairs[k][0];
        if (!t) a.cells.push(x);
        else {
          t.s = join(t.s, x.s);
          t.x = Math.min(t.x, x.x);
          t.r = Math.max(t.r, x.r);
        }
      }
      a.cells.sort(byX);
      a.step = a.y - b.y;
      a.y = b.y;
      rows.splice(i + 1, 1);
    }
    return rows;
  }

  function headerCount(rows) {
    const [a, b, c] = rows;
    if (a?.cells.length === 2 && number.test(a.cells[1].s) && a.cells[1].s.includes("±")) return 0;
    if (a?.cells.length >= 4 && b?.cells.length * 2 === a.cells.length &&
        rows.every(r => r.cells.every((v, j) => /\p{L}/u.test(v.s) &&
          Math.abs(v.x - a.cells[r.cells.length === a.cells.length ? j : 2 * j + 1]?.x) < .3 * a.h))) return 0;
    if (!c || b.cells.length < 2) return 1;
    const next = b.cells.every(x => number.test(x.s)) && b.cells[0].x > a.cells[0].r &&
      a.cells.length + b.cells.length - 1 === c.cells.length;
    const names = b.cells.every(x => !number.test(x.s) || /^\d+[A-Z]{2,}\b/.test(x.s)) && (c.cells.some(x => number.test(x.s)) || a.cells.length < b.cells.length ||
      b.cells.every(t => /^mean\b/i.test(t.s)));
    return next || names || (a.cells.length < b.cells.length && a.y - b.y < 1.5 * a.h && b.y - c.y > 1.65 * b.h) ? 2 : 1;
  }

  // 同一列里有多行文字，PDF 按格输出：第一列的第二行会排在本行的第二列之前。
  function wrapped(rows, h) {
    const parts = rows.flatMap(r => r.cells).sort((a, b) => a.i - b.i || byX(a, b));
    const used = new Set();
    for (let i = 0; i < parts.length - 2; i++) {
      const a = parts[i], open = /\([^()]*$/.test(a.s);
      let k = i + 1, edge = a.r;
      while (k < parts.length) {
        const b = parts[k], dy = parts[k - 1].y - b.y;
        const hanging = a.i < b.i && dy < 1.45 * h && b.x > a.x && b.x < a.r && b.x - a.x < 1.25 * h;
        if (dy <= .7 * h || dy >= 2.6 * h || number.test(b.s) && !(open && hanging) ||
            !hanging && Math.abs(mid(a) - mid(b)) >= .6 * h && Math.abs(a.x - b.x) >= .35 * h) break;
        edge = Math.max(edge, b.r);
        k++;
      }
      const c = parts[k];
      if (!c || k === i + 1 || Math.abs(c.y - a.y) >= .3 * h || c.x <= edge) continue;
      const rest = parts.slice(i + 1, k);
      // 首列整段先于右格输出，续行却与其他记录同高。只有括号闭合、缩进一致才认作组名。
      if (open && rows.some(r => rest.includes(r.cells[0]) && r.cells.slice(1).some(x => number.test(x.s)))) {
        a.groupLabel = /^[^()]*\)$/.test(rest.map(b => b.s).join("")) && rest.every((b, j) =>
          b.i > (rest[j-1] || a).i && b.i < c.i && b.x > a.x && Math.abs(b.x - rest[0].x) < .2 * h);
      }
      for (const b of rest) {
        a.s = join(a.s, b.s);
        used.add(b);
      }
      i = k - 1;
    }
    // 末列折行也可能是最后两个文字块。
    const a = parts.at(-2), b = parts.at(-1);
    if (a && used.has(parts.at(-3)) && Math.abs(mid(a) - mid(b)) < .6 * h && a.y > b.y && !number.test(b.s)) {
      a.s += " " + b.s;
      used.add(b);
    }
    return rows.map(r => ({ ...r, cells: r.cells.filter(b => !used.has(b)) })).filter(r => r.cells.length);
  }

  // 把数据行投影到 x 轴，整块都有的空白才是分栏依据。跨列的大标题和小组行不参与切分。
  function bands(boxes, h) {
    const cols = [];
    for (const b of boxes.sort(byX)) {
      const last = cols.at(-1);
      if (last && b.x - last.r < .5 * h) last.r = Math.max(last.r, b.r);
      else cols.push({ x: b.x, r: b.r });
    }
    return cols;
  }

  // 开头、括号和比较符后面的短横是负号；“3 - 5”中间隔着空格的是区间，照原样留着。
  function clean(s) {
    return s.replace(/(^|[[(,;:<>≤≥=]\s*)[\u0001−-]\s*(?=\.?\d)/g, "$1−").replace(/(^|[[(,;:<>≤≥=]\s*)\+\s+(?=\.?\d)/g, "$1+")
      .replace(/(\s)[\u0001-](?=\.?\d)/g, "$1−").replace(/(\d\s)\u0001(?=\s\.?\d)/g, "$1−").replace(/(\d)\s+([*†‡]+)/g, "$1$2");
  }
  // “0.45 0.51”是两列并到了一格，“1 234”是带空格的千分位。
  const two = s => /^[+−\-\d.]+\s+[+−\-\d.]+$/.test(s) && !/^[+−-]?\d{1,3}(?:\s\d{3})+(?:\.\d+)?$/.test(s);

  // 跨列表头按下层表头的起点或中心对齐。只写在所跨的第一格，不重复填数。
  function spanning(cells, cols, h, firstLeaf, skip = firstLeaf === 1) {
    const row = cols.map(() => "");
    let start = skip && cells[0].x > cols[0].r ? 1 : 0;
    if (cells.length === 1 && cols.length > 2 && Math.abs((mid(cols[1]) + mid(cols.at(-1))) / 2 - mid(cells[0])) < h) {
      start = 1;
      firstLeaf = 1;
    }
    for (const b of cells) {
      let col = cols.findIndex((c, j) => j >= start && Math.abs(c.x - b.x) < .65 * h);
      const span = cols.findIndex((c, j) => j > start && Math.abs((mid(cols[start]) + mid(c)) / 2 - mid(b)) < h);
      if (span >= 0 && (col < 0 || col > start && Math.abs(cols[col].x - b.x) > .3 * h) &&
          (b === cells.at(-1) || cells[cells.indexOf(b) + 1].x > cols[span].r)) {
        row[start] = clean(b.s);
        start = span + 1;
        continue;
      }
      if (b === cells.at(-1) && start === firstLeaf && start < cols.length &&
          Math.abs((mid(cols[start]) + mid(cols.at(-1))) / 2 - mid(b)) < 1.4 * h) col = start;
      if (col < 0) {
        const end = cols.findIndex((c, j) => j >= start && Math.abs((mid(cols[start]) + mid(c)) / 2 - mid(b)) < 1.4 * h);
        if (end >= 0) col = start;
        else col = cols.findIndex((c, j) => j >= start && Math.abs(mid(c) - mid(b)) < 1.4 * h);
        if (col < 0) return null;
        start = Math.max(end, col) + 1;
      } else start = col + 1;
      row[col] = clean(b.s);
    }
    return row;
  }

  // 长段落表：每条记录顶对齐、首行满格。折行要有 PDF 按格输出的顺序作证。
  function longRows(body, continued) {
    const split = body.findIndex((r, i) => i && body[i - 1].y - r.y > 1.7 * body[i - 1].h);
    if (split < 1 || split > 3) return null;
    const data = body.slice(split), leaf = body[split - 1].cells, n = leaf.length;
    const full = data.filter(r => r.cells.length === n);
    if (n < 4 || full.length < 2 || data.length < 4 * full.length ||
        data.filter(r => r.cells.length === 1).length < full.length) return null;
    const h = median(data.map(r => r.h)), cols = bands(body.flatMap(r => r.cells), h);
    if (cols.length !== n) return { reason: "长表的竖向空白与表头不一致" };
    const rows = [cols.map(() => "")];
    let start;
    for (const [i, r] of body.entries()) {
      const first = i >= split && r.cells.length === n;
      if (i > split && (body[i - 1].y - r.y > 1.6 * h || body[i - 1].y - r.y < .8 * h))
        return { reason: "长表的行距不稳定" };
      if (first || i === split) rows.push(cols.map(() => ""));
      if (first) {
        if (start && r.cells[0].i < start.at(-1).i) return { reason: "首列仍在折行，不能确定新记录的起点" };
        start = r.cells;
        // 至少一列的下一行文字在下一列之前，才能确定是在同一格里换行。
        if (!body[i + 1]?.cells.some(b => start.some((a, j) =>
          a.i < b.i && b.i < start[j + 1]?.i && a.x < b.r && b.x < a.r)))
          return { reason: "缺少按格折行的证据" };
      }
      let prev = -1;
      for (const b of r.cells) {
        const j = cols.findIndex(c => c.x <= b.x && b.r <= c.r);
        if (j <= prev) return { reason: "同一行有多个文字块落入同一列" };
        if (i < split - 1 && (b.i >= leaf[j].i || Math.abs(mid(b) - mid(leaf[j])) > h))
          return { reason: "长表表头折行归属不清" };
        if (i >= split && !first && (!start ? !continued || j < 2 :
          (j === 0 || r.cells.length > 1) && b.i >= start[j + 1]?.i))
          return { reason: "空格较多，无法区分折行和新记录" };
        const row = rows.at(-1);
        row[j] += (row[j] ? " " : "") + b.s;
        prev = j;
      }
    }
    return { rows, head: 1, fromPrevious: continued && !rows[1][0] };
  }

  // 项目符号和它后面的字隔得开，会各成一格。每个符号右边都跟着字的，接回一格；单独打点表示“有”的不动。
  function bullets(body) {
    const dot = b => /^[•◦○●▪■Ÿ‣∙·–—-]$/.test(b.s), next = (r, j) => r.cells[j + 1], h = median(body.map(r => r.h));
    const all = body.flatMap(r => r.cells.flatMap((b, j) => dot(b) ? [[b, next(r, j)]] : []));
    if (!all.length || !all.every(([b, t]) => t && /\p{L}/u.test(t.s) && t.x - b.r < 3 * h)) return body;
    return body.map(r => ({ ...r, cells: r.cells.flatMap((b, j) => dot(b) ? [] : j && dot(r.cells[j - 1]) ? [{ ...b, x: r.cells[j - 1].x, i: r.cells[j - 1].i, s: r.cells[j - 1].s + " " + b.s }] : [b]) }));
  }

  // 同行各格都折行、垂直居中。换行距、列缝和按格输出的次序三者都要吻合。
  function centeredText(body) {
    const h = body[0].h, n = body[0].cells.length;
    if (n < 2 || body.length < 7 || body.some(r => Math.abs(r.h - h) > .1 * h)) return null;
    const cols = bands(body.flatMap(r => r.cells), h);
    if (cols.length !== n || body[0].cells.some((b, j) => Math.abs(mid(b) - mid(cols[j])) > .3 * h)) return null;
    const groups = [];
    for (const [i, r] of body.entries()) {
      if (!i || body[i - 1].y - r.y > 1.8 * h) groups.push(cols.map(() => []));
      for (const [j, c] of cols.entries()) {
        const words = r.cells.filter(b => c.x <= b.x && b.r <= c.r);
        if (!words.length) continue;
        const s = words.map(b => b.s).join(" ");
        if (words.some(b => number.test(b.s))) return null;
        const x = words[0].x, right = words.at(-1).r;
        if (x - c.x > .3 * h && Math.abs((x + right) / 2 - mid(c)) > .3 * h) return null;
        groups.at(-1)[j].push({ y: r.y, i: words[0].i, end: words.at(-1).i, s });
      }
    }
    if (groups.length < 4 || groups[0].some(a => a.length !== 1)) return null;
    const center = a => (a[0].y + a.at(-1).y) / 2;
    for (const row of groups.slice(1)) {
      if (row.some(a => a.length < 2 || !a.some(b => /\p{L}/u.test(b.s))) || row.every(a => a.length === row[0].length)) return null;
      if (row.some((a, j) => Math.abs(center(a) - center(row[0])) > .15 * h ||
          (j && a[0].i <= row[j - 1].at(-1).end) ||
          a.some((b, k) => k && (b.i <= a[k - 1].end || Math.abs(a[k - 1].y - b.y - h) > .15 * h)))) return null;
    }
    return { rows: groups.map(row => row.map(a => a.map(b => b.s).join(" "))), head: 1 };
  }

  // 多数 PDF 是一格一格写出来的：一格的几行连着写完再写右边那格，整条写完才到下一条。
  // 顺着原文的次序走一遍，位置也处处对得上，就知道哪几行同属一格，用不着猜词义。对不上的一律不认。
  function cellwise(body, continued) {
    const all = body.flatMap(r => r.cells), size = r => r.filter(a => a.length).length;
    if (body.length < 4) return null;
    // 字号小、行距大的表，同一行的几格基线会差得多一点
    const steps = body.slice(1).map((r, k) => body[k].y - r.y), h = median(body.map(r => r.h));
    const near = .33 * Math.max(h, .85 * (median(steps.filter(d => d > .8 * h && d < 1.6 * h)) || 0));
    let cols = bands([...all], h);
    // 列挨得近、长短行互相探过界的，按格数最多的那一行分列：和谁重合得多就归谁。
    const lead = body.reduce((a, r) => r.cells.length > a.cells.length ? r : a).cells;
    let col = b => cols.findIndex(c => c.x <= b.x + .1 * h && c.r >= b.r - .1 * h);
    if (cols.length < lead.length) {
      cols = lead.map(b => ({ x: b.x, r: b.r }));
      const over = b => cols.map((c, j) => [Math.min(c.r, b.r) - Math.max(c.x, b.x), j]).sort((x, y) => y[0] - x[0]), home = new Map(all.map(b => [b, over(b)]));
      if (all.some(b => { const [x, y] = home.get(b); return x[0] <= 0 || y && y[0] > .25 * x[0]; })) return null;
      col = b => home.get(b)[0][1];
      for (const b of all) { const c = cols[col(b)]; c.x = Math.min(c.x, b.x); c.r = Math.max(c.r, b.r); }
    }
    const n = cols.length;
    if (n < 2) return null;
    // 每个小项右边都有自己的数据，小项就各是一条记录
    const mark = b => /^[•◦○●▪■Ÿ‣∙·–—-]\s/.test(b.s);
    const dots = new Set(all.filter(mark).map(col)), [at] = dots;
    const items = dots.size === 1 && all.some(b => mark(b) && all.some(c => Math.abs(c.y - b.y) < near && col(c) > at) && !all.some(c => Math.abs(c.y - b.y) < near && col(c) < at));
    const own = r => items && r.slice(at).some(a => a.length) ? r.slice(at) : r, lowest = r => Math.min(...own(r).flat().map(t => t.y)); // 小项左边的组名可以折行，不算在内
    const recs = [];
    let rec, prev, order = 0;
    for (const b of all.sort((a, b) => a.i - b.i || byX(a, b))) {
      const j = col(b), above = rec?.[j]?.at(-1), low = rec && Math.min(...rec.flat().map(t => t.y)), dy = above && above.y - b.y;
      if (j < 0) return null;
      // 接着上一行往下写，或者右边那格写完又回到左边：同一格的下一行。
      const back = prev && col(prev) > j && prev.y < b.y + .3 * h && b.y > low - .3 * h;
      if (above && !(items && mark(b)) && dy > .8 * h && dy < 1.55 * h && (prev === above || back)) {
        if (number.test(b.s) && number.test(above.s) && !/^[(\[]/.test(b.s)) return null;
        rec[j].push(b);
        if (back) order++;
      } else if (!rec || b.y < (items && mark(b) ? lowest(rec) : low) - .7 * h) recs.push(rec = cols.map(() => [])), rec[j].push(b);
      else if (!above && (recs.length === 1 || b.y > (Math.max(...rec.flat().map(t => t.y)) + low) / 2 - near)) {
        // 左边那格写完，再回到上面写右边这格。
        if (prev.y < b.y - .5 * h) order++;
        rec[j].push(b);
      } else return null;
      prev = b;
    }
    // 单独写在上面的组名，下面几条的首格都空着：并进它的第一条
    for (let i = recs.length - 2; i > 0; i--) if (size(recs[i]) === 1 && recs[i][0].length && !recs[i + 1][0].length) recs[i + 1][0] = recs[i][0], recs[i + 1].above = true, recs.splice(i, 1);
    const data = recs.slice(1);
    // 几格行数不同时，要么都顶齐，要么都居中，要么都底齐；上一条的最后一行在下一条的第一行上面。
    const even = f => data.every(r => { const v = own(r).filter((a, j) => a.length && (j || !r.above)).map(f); return Math.max(...v) - Math.min(...v) < near; });
    if (!even(a => a[0].y) && !even(a => (a[0].y + a.at(-1).y) / 2) && !even(a => a.at(-1).y)) return null;
    if (recs.some((r, i) => i && lowest(recs[i - 1]) - Math.max(...r.flat().map(b => b.y)) < .7 * h)) return null;
    if (data.length < 2 || !order || size(recs[0]) < Math.max(2, n - 1)) return null;
    // 只有一格的记录说不清是组名还是折行；几格行数一样、行行都短的，多半是几条记录按列写的。
    const short = (a, j) => a.slice(0, -1).every((b, k) => !/[-‐,(]$/.test(b.s) && !/^[\p{Ll}(]/u.test(a[k + 1].s) && b.r + .5 * h + (a[k + 1].r - a[k + 1].x) * (a[k + 1].s.match(/^\S+/)?.[0].length || 1) / a[k + 1].s.length < cols[j].r - h);
    if (data.some(r => size(r) < 2 && !(items && mark(r.flat()[0])) ||
        (m => m.length > 1 && m.every(([a, j]) => a.length === m[0][0].length && short(a, j)))(r.map((a, j) => [a, j]).filter(([a]) => a.length > 1)))) return null;
    const rows = recs.map(r => r.map(a => a.reduce((s, b) => join(s, clean(b.s)), "")));
    if (rows.some(r => r.some(two))) return null;
    // 续表没再印表头：第一条和下面的一样，写着“作者 (年份)”或数字
    const cite = s => /\((?:19|20)\d\d[a-z]?\)/.test(s), plain = s => cite(s) || continued && /^[<>≈~]?\s*[\d.,]+%?$/.test(s);
    const head = rows[0].some((s, j) => plain(s) && rows.slice(1).filter(r => plain(r[j])).length > .6 * (rows.length - 1)) ? 0 : 1;
    return { rows, head, grouped: data.some(r => !r[0].length), fromPrevious: continued && !rows[head][0] };
  }

  // 悬挂缩进：每条记录首行各列齐全，后续文字均向右缩进相同距离。
  // 必须有多列独立印证，且源文字按格排出，避免把缩进的子项目并到上一行。
  function hanging(body) {
    const [top, ...data] = body, n = top.cells.length, h = top.h;
    if (n < 2 || data.length < 4 || data[0].cells.length !== n) return null;
    const cols = bands(body.flatMap(r => r.cells), h);
    if (cols.length !== n) return null;
    const starts = data[0].cells, rows = [top.cells.map(b => b.s)], offsets = new Set();
    let indent, first;
    for (const [i, r] of data.entries()) {
      const full = r.cells.length === n && r.cells.every((b, j) => Math.abs(b.x - starts[j].x) < .2 * h);
      if (full) {
        if (first && r.cells[0].i <= first.at(-1).i) return null;
        rows.push(r.cells.map(b => b.s));
        first = r.cells;
        continue;
      }
      const gap = data[i-1].y - r.y;
      if (gap < .85 * h || gap > 1.45 * h) return null;
      let prev = -1;
      for (const b of r.cells) {
        const j = cols.findIndex(c => c.x <= b.x && c.r >= b.r);
        if (j <= prev || !/\p{L}/u.test(b.s) || b.i <= first[j].i || b.i >= first[j+1]?.i) return null;
        const dx = b.x - starts[j].x;
        if (dx < .5 * h || dx > 2 * h || indent && Math.abs(dx - indent) > .2 * h) return null;
        indent = dx;
        offsets.add(j);
        rows.at(-1)[j] = join(rows.at(-1)[j], b.s);
        prev = j;
      }
    }
    return offsets.size >= 2 && rows.length >= 3 ? { rows, head: 1 } : null;
  }

  // 纯文字表。列间全高留白，列内要么左齐，要么居中。不能靠词义推测断行。
  function flow(body) {
    const all = body.flatMap(r => r.cells);
    if (body.length < 5 || all.some(b => b.bad || !/\p{L}/u.test(b.s) || /[\u0000\u0001\ufffd]/.test(b.s))) return null;
    const h = median(body.map(r => r.h)), cols = bands(all, h), n = cols.length;
    if (n < 3 || all.some(b => Math.abs(b.h - h) > .12 * h)) return null;
    const col = b => cols.findIndex(c => c.x <= b.x && c.r >= b.r);
    const centered = b => Math.abs(mid(b) - mid(cols[col(b)])) <= .3 * h;
    if (cols.some((c, j) => {
      const bs = all.filter(b => col(b) === j);
      return !bs.every(centered) && !bs.every(b => b.x - c.x <= .3 * h);
    })) return null;
    const blank = () => cols.map(() => []);
    const pack = rows => ({ rows: rows.map(row => row.map(a => a.map(b => b.s).join(" "))), head: 1 });
    // 每格是词条列表。标题到数据、组与组的间距相同，显著大于格内行距。
    if (body[0].cells.length === n && all.every(centered)) {
      const gap = body[0].y - body[1].y, rows = [blank()];
      let small = 0;
      for (const [i, r] of body.entries()) {
        const d = i && body[i - 1].y - r.y;
        if (d && Math.abs(d - gap) < .1 * h) rows.push(blank());
        else if (d) {
          if (d < .8 * h || d > gap * .76 || (small && Math.abs(small - d) > .1 * h)) break;
          small = d;
        }
        if (r.cells.some(b => Math.abs(b.y - r.y) > .1 * h)) break;
        for (const b of r.cells) rows.at(-1)[col(b)].push(b);
        if (i === body.length - 1 && small && rows.length >= 4 && rows.slice(1).every(row =>
          row[0].length > 1 && row.slice(1).some(a => a.length >= 2) &&
          row.every(a => a.every((b, k) => !k || Math.abs(a[k-1].y - b.y - small) < .1 * h))) &&
          rows.slice(1).some(([a,...rest]) => rest.some(b => b.length > a.length &&
            b[0].y > a[0].y && b.at(-1).y < a.at(-1).y))) return pack(rows);
      }
    }
    // PDF 按格输出。每行各列依次出现，每格各行的中心高度相同。首列可跨多行。
    const rows = [];
    let prev = n;
    for (const b of all.sort((a, b) => a.i - b.i || byX(a, b))) {
      const j = col(b);
      if (j < prev) rows.push(blank());
      rows.at(-1)[j].push(b);
      prev = j;
    }
    // 单条长记录。每格整段在下一列之前输出，续行的列内间距一致。
    if (rows.length === 2 && rows[0].every(a => a.length === 1) && rows[1][0].length === 1 &&
        body[0].y - body[1].y > 1.5 * h && body[1].cells.length === n &&
        rows[1].slice(1).every(a => a.length > 2 && a.every((b, k) => k ?
          a[k-1].y - b.y > .8 * h && a[k-1].y - b.y < 1.4 * h : Math.abs(b.y - body[1].y) < .15 * h))) return pack(rows);
    if (rows.length < 4) return null;
    if (!rows.some(r => r.some(a => a.length > 1))) return null;
    const center = a => (a[0].y + a.at(-1).y) / 2;
    let top = Infinity;
    for (const [i, row] of rows.entries()) {
      if (row.some((a, j) => !a.length && (j || i < 2)) || !row.slice(1).some(a => a.length === 1)) return null;
      const y = center(row[1]);
      let end = i;
      while (row[0].length && rows[end+1] && !rows[end+1][0].length) end++;
      for (const [j, a] of row.entries()) {
        if (!a.length) continue;
        if (a.some((b, k) => k && (a[k-1].y - b.y < .45 * h || a[k-1].y - b.y > 1.4 * h))) return null;
        if (!j && end > i) {
          const first = Math.max(...row.slice(1).flat().map(b => b.y));
          const last = Math.min(...rows[end].slice(1).flat().map(b => b.y));
          if (a.length > 1 || Math.abs(center(a) - (first + last) / 2) > h || center(a) >= y - .5 * h) return null;
        } else if (Math.abs(center(a) - y) > .34 * h) return null;
      }
      const line = row.slice(end > i ? 1 : 0).flat();
      if (top - Math.max(...line.map(b => b.y)) < (i === 1 ? 1.4 : .7) * h) return null;
      top = Math.min(...line.map(b => b.y));
    }
    return { ...pack(rows), grouped: rows.some(row => !row[0].length) };
  }

  // 组名可能和中间一条记录同高，也可能独占一条基线。原始顺序给出组首，
  // 上下边界取相邻两组的第一条记录，再独立验证每个组名是否真的居中。
  function centeredGroups(data, cols, h) {
    const n = cols.length;
    if (n < 3) return null;
    // 有空格的稀疏表也可能把组名印在中间一行，证据不足时不能照抄到那一行。
    const displaced = data.some(r => r.cells.length > 1 && r.cells[0].r < cols[1].x &&
      data.some(v => v.y > r.y + .35 * h && v.cells[0].x >= cols[1].x && v.cells[0].i === r.cells[0].i + 1));
    if (!displaced && (data[0].cells.length !== n - 1 || data[0].cells[0].x < cols[1].x)) return null;
    const labels = [], records = [];
    for (const r of data) {
      const [b] = r.cells;
      const label = b.r < cols[1].x;
      if (label) labels.push(b);
      const cells = label ? r.cells.slice(1) : r.cells;
      if (!cells.length) continue;
      if (cells.length !== n - 1) return displaced ? { reason: "有空格，无法确定居中组名的范围" } : null;
      records.push({ ...r, cells, y: median(cells.map(x => x.y)) });
    }
    if (!labels.length) return null;
    // 组名在自己这一组第一条记录之前写出；和数据整行一起写的（汇总行），就是它自己那一条。
    const starts = labels.map(b => { const k = records.findIndex(r => r.cells[0].i === b.i); return k >= 0 ? k : records.findIndex(r => r.cells[0].i === b.i + 1); });
    if (!displaced && starts[0] !== 0 && records.length - labels.length < 2) return null;
    if (labels.some(b => number.test(b.s))) return { reason: "首列数字可能是跨行组名，无法确定归属" };
    for (const [k, b] of labels.entries()) {
      const first = starts[k], last = (starts[k+1] ?? records.length) - 1;
      if (k === 0 && first !== 0 || first < 0 || last < first ||
          Math.abs((records[first].y + records[last].y) / 2 - b.y) > .3 * h)
        return { reason: "居中组名与组内首尾行对不上" };
    }
    labels.forEach((b, k) => {
      cols[0].x = Math.min(cols[0].x, b.x);
      cols[0].r = Math.max(cols[0].r, b.r);
      records[starts[k]].cells.unshift(b);
    });
    return { records };
  }

  function grid(body, caption) {
    if (body.length < 3) return { reason: "没有足够的对齐行" };
    // 下面会边认边接字。不成的话还要用原来的行去排开，所以在副本上做。
    body = bullets(body.map(r => ({ ...r, cells: r.cells.map(b => ({ ...b })) })));
    if (body.some(r => /[\u0000\u0002-\u0008\ufffd]|(?:^|\s)þ(?:\s|$)|\bP\s*¼(?=\s*\d)/i.test(text(r))))
      return { reason: "文字层有无法辨认的符号" };
    if (body.some(r => note.test(text(r)) && r.cells.length > 1 && !number.test(r.cells[1].s)))
      return { reason: "表注和数据混在同一行" };
    if (body.some(r => r.cells.some(b => b.bad))) return { reason: "字符重叠或宽度不明" };
    if (body.some(r => r.cells.some((b, j) => j && b.x < r.cells[j-1].r - .25 * r.h)))
      return { reason: "同一位置叠了多段文字" };
    const long = cellwise(body, /continued|계속|续表|続き/i.test(caption)) || hanging(body) || centeredText(body) || longRows(body, /continued/i.test(caption)) || flow(body);
    if (long) return body.some(r => text(r).includes("\u0001")) ? { reason: "文字层有无法辨认的符号" } : long;
    const h = median(body.map(r => r.h)), rows = headings(stacked(body)), head = headerCount(rows);
    let data = wrapped(rows.slice(head), h);
    // 标签折行已收好。孤立数字须和上一行未写完的统计量对齐，不能仅凭空行名合并。
    for (let i = data.length - 1; i > 0; i--) {
      const r = data[i], b = r.cells[0], above = data[i-1];
      if (r.cells.length !== 1 || !number.test(b.s)) continue;
      const pending = above.cells.filter(a => /[=(,±]$|.–$/.test(a.s));
      if (!pending.length) continue;
      const [a] = pending;
      if (pending.length !== 1 || above.y - r.y > 1.5 * h || above.y - r.y < .7 * h ||
          Math.abs(a.x - b.x) > .4 * h && Math.abs(mid(a) - mid(b)) > .5 * h ||
          !/^[+−\u0001-]?(?:\d+(?:[.,]\d+)?|\.\d+)%?[)\]]?(?:\s*[*†‡]+)?$/.test(b.s))
        return { reason: "孤立的数与上一行未写完的统计量对不上" };
      a.s = /[(–]$/.test(a.s) ? a.s + b.s : join(a.s, b.s);
      a.x = Math.min(a.x, b.x);
      a.r = Math.max(a.r, b.r);
      data.splice(i, 1);
    }
    const regular = data.filter(r => r.cells.length > 1);
    if (regular.length < 2) return { reason: "找不到重复的数据列" };
    const footer = regular.at(-1);
    const merged = footer.cells.length < median(regular.map(r => r.cells.length)) &&
      footer.cells.every(b => !number.test(b.s)) && regular.slice(0, -1).every(r => r.cells.some(b => number.test(b.s)));
    const main = regular.filter(r => !merged || r !== footer);
    const leaf = rows[head - 1]?.cells || [];
    const boxes = main.flatMap(r => r.cells);
    let cols = bands(boxes.concat(leaf, head === 2 && rows[0].cells.length >= leaf.length ? rows[0].cells : []), h);
    // 居中的宽表头可能遮住列缝。只在每行满格、每个表头中心都落在对应数据列时按数据分列。
    const wide = head === 1 && cols.length < leaf.length && main.length >= 3 && main.every(r => r.cells.length === leaf.length);
    if (wide) {
      const dataCols = bands(boxes, h);
      if (dataCols.length === leaf.length && dataCols.every((c, j) => c.x <= mid(leaf[j]) && mid(leaf[j]) <= c.r)) cols = dataCols;
    }
    const n = cols.length, empty = () => cols.map(() => "");
    if (n < 2 || n < Math.max(...main.map(r => r.cells.length), leaf.length)) return { reason: "列之间没有一致的空白" };
    const assigned = b => cols.findIndex(c => c.x <= b.x + .15 * h && c.r >= b.r - .15 * h);
    const centered = centeredGroups(data, cols, h);
    if (centered?.reason) return centered;
    if (centered) data = centered.records;
    const samples = cols.map(() => []);
    const out = [];
    for (const row of rows.slice(0, head)) {
      // 组名都在首列右边的，先当它们不管首列（首列的列名写在下一层）
      const first = assigned(leaf[0]), top = row.cells !== leaf && row.cells.length < n &&
        (!first && row.cells.length > 1 && row.cells[0].x > cols[0].r && spanning(row.cells, cols, h, first, true) || spanning(row.cells, cols, h, first));
      if (top) { out.push(top); continue; }
      const cells = empty();
      for (const [k, b] of row.cells.entries()) {
        const j = wide ? k : assigned(b);
        if (j < 0 || cells[j]) return { reason: "表头和数据列对不上" };
        cells[j] = clean(b.s);
      }
      out.push(cells);
    }

    // 纵向居中的行名：原始顺序在这一组第一格之前，基线却在组内（不能挂到最靠近的数字上）。
    const stubs = new Map();
    for (const r of data) {
      const [b] = r.cells;
      if (r.cells.length !== 1 || number.test(b.s) || b.r >= cols[1].x) continue;
      const first = main.find(v => v.cells[0].i === b.i + 1 && v.cells[0].x >= cols[1].x && v.y > b.y + .35 * h);
      if (first && main.some(v => v.y < b.y)) stubs.set(first, b);
    }
    const moved = new Set(stubs.values());
    // 组内还有子列跨行时，首列可能单独占一条基线。除源顺序外，逐组检查组名落在首尾记录之间。
    if (stubs.size) {
      const starts = main.filter(r => stubs.has(r));
      const invalid = starts[0] !== main[0] || main.some(r => r.cells[0].x < cols[1].x) ||
        starts.some((r, i) => {
          const end = starts[i+1] ? main[main.indexOf(starts[i+1]) - 1] : main.at(-1);
          const y = stubs.get(r).y;
          return y <= end.y || Math.abs(y - (r.y + end.y) / 2) > .85 * h;
        });
      if (invalid) return { reason: "跨行组名的起止位置不清" };
    }
    const pitch = median(data.slice(1).map((r, i) => data[i].y - r.y));
    const textOnly = data.every(r => !r.cells.some(x => number.test(x.s)));
    // 首列居中的表，各行起点本来就不齐，那不是缩进。
    const firsts = data.map(r => r.cells[0]).filter(b => b.r < cols[1].x);
    const middle = firsts.length > 2 && firsts.filter(b => Math.abs(mid(b) - mid(cols[0])) < .25 * h).length > .8 * firsts.length &&
      firsts.filter(b => Math.abs(b.x - cols[0].x) < .3 * h).length < .6 * firsts.length;
    const leftAligned = !middle && main.some(r => Math.abs(r.cells[0].x - cols[0].x) < .1 * h);
    const groups = data.filter((r, i) => r.cells.length === 1 && !number.test(r.cells[0].s) &&
      data[i+1]?.cells.length >= n - 1 && n >= 4 && Math.abs(mid(r.cells[0]) - (cols[0].x + cols.at(-1).r) / 2) < .4 * h);
    let prev, half = "";
    for (let i = 0; i < data.length; i++) {
      const r = data[i], [b] = r.cells;
      if (moved.has(b)) continue;
      if (prev && prev.y - r.y < .7 * h) return { reason: "相邻行重叠" };
      const gap = prev ? prev.y - r.y : Infinity;
      prev = r;
      if (merged && r === footer) {
        const cells = spanning(r.cells, cols, h);
        if (!cells) return { reason: "末行跨列范围不清" };
        out.push(cells);
        continue;
      }
      const cells = empty();
      const subheading = r.cells.length === 1 && !number.test(b.s) && b.x < cols[0].r && b.r > cols[1].x &&
        b.r < cols[1].r && n >= 3 && [data[i-1], data[i+1]].every(t =>
          t?.cells.length === n && t.cells.slice(1).every(x => number.test(x.s))) &&
        out.slice(0, head).some(row => row.some(s => s.endsWith(" " + b.s.split(/\s/).at(-1))));
      if (subheading || groups.length > 1 && groups.includes(r)) {
        cells[0] = clean(b.s);
      } else {
        for (const x of r.cells) {
          const lone = r.cells.length === 1;
          let j = assigned(x);
          if (lone && j < 0) {
            j = cols.findIndex(c => Math.abs(c.x - x.x) < .4 * h || Math.abs(mid(x) - mid(c)) < .4 * h);
            if (number.test(x.s) && !/[±<>]$/.test(out.at(-1)?.[j])) return { reason: "孤立的数无法归列" };
            if (x.r < cols[1].x || x.x < cols[0].x) j = 0;
          }
          const s = clean(/^\d\s+\.\d+(?:\s+\d)?$/.test(x.s) ? x.s.replace(/\s/g, "") : x.s);
          if (j < 0 || cells[j] || two(s)) return { reason: "同一格出现多个数或文字块" };
          cells[j] = s;
        }
        if (stubs.has(r)) cells[0] = stubs.get(r).s;
        const above = out.at(-1), after = data[i + 1], lone = r.cells.length === 1 && cells[0] && after?.cells.length > 1 && after.cells[0].r < cols[1].x;
        if (lone && !half && gap > .985 * pitch && r.y - after.y < .98 * pitch && /^\p{Ll}/u.test(after.cells[0].s) && !/^\p{Ll}/u.test(b.s)) {
          half = cells[0];
          continue;
        }
        if (half) cells[0] = join(half, cells[0]), half = "";
        if (lone && gap > .97 * pitch && /^[•◦○●▪■–—-]\s/.test(after.cells[0].s) && !/^[•◦○●▪■–—-]\s/.test(b.s)) { out.push(cells); continue; }
        if (gap < 1.4 * h && above[0] && above.slice(1).every(s => !s) && /^(median|mean)\b/i.test(cells[0]) &&
            after?.cells.every(x => /^\(\d/.test(x.s)) && cells.slice(1).every(s => number.test(s))) {
          cells[0] = join(out.pop()[0], cells[0]);
        }
        if (!centered && gap <= 1.5 * h && !stubs.has(r) && cells.every((s, j) => !s || above[j])) {
          // 下行必须能逐列对应。小一截的行距、缩进、未闭合区间和 ± 是同格折行的线索。
          const short = gap < .88 * pitch || after && gap < .82 * (r.y - after.y);
          const indent = cells[0] && leftAligned && b.x > cols[0].x + .5 * h;
          const values = cells.slice(1).some(Boolean) && cells.every((s, j) => !j || !s ||
            /(?:±|[<>/]|[\[(][^\])]*[-,;])$/.test(above[j]) ||
            /^\(\s*[\d.]+(?:\s*[-–−/,)]|$)/.test(s) && number.test(above[j]));
          const words = cells.every((s, j) => !s || !number.test(s) && !number.test(above[j]));
          // 首列省略组名的新记录：行距和别处一样，几格又都是新起的词。中文、韩文看不出大小写，拿不准就按位置排开。
          if (!cells[0] && r.cells.some(x => /^[•◦○●▪■–—*·Ÿ](?:\s|$)/.test(x.s))) { out.push(cells); continue; } // 项目符号起头，是下一条
          if (words && !cells[0] && !short && r.cells.length > 1 && !values) {
            const half = cells.some((s, j) => s && (/^[a-z(]/.test(s) || /[-‐,;:(/]$|\b(?:and|or|of|the|to|in|on|for|with|by|an?|from|as|at)$/i.test(above[j])));
            if (!half && cells.every(s => !s || /^["“”‘'([]?[A-Z]/.test(s))) { out.push(cells); continue; }
            if (!half) return { reason: "空格较多，无法区分折行和新记录" };
          }
          const statistic = /^(median|mean)\b/i.test(cells[0]) && cells.slice(1).every(s => !s || /^\(/.test(s));
          const continued = indent && (n === 2 && textOnly || r.cells.length === 1) ||
            !cells[0] && head || short && r.cells.length < n;
          if (values && (!cells[0] || indent || short || statistic || /[-‐]$/.test(above[0])) ||
              words && continued) {
            cells.forEach((s, j) => { if (s) above[j] = join(above[j], s); });
            continue;
          }
        }
        if (r.cells.length === 1 && !cells[0] && !number.test(b.s)) return { reason: "折行归属不清" };
        if (r.cells.length > 1) for (const x of r.cells) samples[assigned(x)].push(x);
      }
      out.push(cells);
    }
    if (main.length < 2) return { reason: "没有足够的对齐行" };
    if (out.some(row => row.some(s => /[\u0000\u0001\ufffd]/.test(s)))) return { reason: "有无法辨认的符号" };
    if (out.slice(head).some(row => row.some(s => /[=±]$|^p\s*[<>]$|^[[(]\s*[-−\d.]+\s*[-–,]$/i.test(s))))
      return { reason: "有未接完的数值或区间" };
    const left = samples[0], right = samples.at(-1);
    // 末列整段排在左侧第二条记录之前。基线碰巧对齐也不能把一段说明拆给各行。
    if (left.length >= 2 && right.length >= 2 &&
        right.every(b => b.i >= left[0].i && b.i < left[1].i && /\p{L}/u.test(b.s)))
      return { reason: "右列文字跨越多行，无法确定对应范围" };
    // 原稿也可能漏印右括号。要有独立的闭括号或后续缩进，才是拆行的证据。
    const open = left.findIndex(b => /\([^()]*$/.test(b.s));
    const wrappedGroups = left.some(b => b.groupLabel != null);
    if (open >= 0 && left.slice(open+1).some(b => /^[^()]*\)/.test(b.s) || b.x > left[open].x + .3 * h) ||
        wrappedGroups && (!out[head][0] || out.slice(head).filter(r => r[0]).length !== left.length ||
          !left.every(b => b.groupLabel && Math.abs(b.x - left[0].x) < .2 * h)))
      return { reason: "首列括号未闭合或跨行组名范围不清" };
    const named = cols.map((_, j) => out.slice(0, head).some(r => r[j]));
    // 表头与整列数据互相错开，不能各排一列、给两边都补空格。
    if (samples.some((bs, j) => !bs.length && named[j] && !(j === 0 && moved.size)) &&
        samples.some((bs, j) => j && bs.length && !named[j])) return { reason: "表头和数据列错位" };
    for (const [j, bs] of samples.entries()) {
      if (bs.length < 2 && !named[j]) return { reason: "孤立的数无法归列" };
      if (bs.length && bs.every(b => /^[*†‡+−-]+$/.test(b.s))) return { reason: "符号和数字分开了" };
      // 左对齐、右对齐、居中至少符合一种；避免把落在列缝里的孤立数字吸到相邻列。
      const indented = !j && (bs.every(x => !number.test(x.s)) ||
        out.slice(head).some(r => r[0] && !r.slice(1).some(Boolean)) &&
        bs.filter(b => !number.test(b.s)).length > bs.length / 2 &&
        bs.every(b => bs.some(a => a !== b && Math.abs(a.x - b.x) < .15 * h)));
      if (bs.length > 1 && ![b => b.x, b => b.r, mid].some(at => {
        const xs = bs.map(at);
        return Math.max(...xs) - Math.min(...xs) <= (indented ? 2 : 1.25) * h;
      })) return { reason: "同一列的位置不稳定" };
    }
    if (named[0] && !samples[0].length && !stubs.size) return { reason: "首列表头下没有数据，可能混入了侧边题注" };
    return { rows: out, head, grouped: !!centered || stubs.size > 0 || wrappedGroups };
  }

  // 页尾留白本身不证明表已结束。整列编号连续，且紧跟一行齐全的总计或均值才算收尾。
  function summary(g, low, view, h, turn) {
    const data = g.rows.slice(g.head, -1), last = g.rows.at(-1);
    if (turn || low - view[1] < 5 * h || data.length < 3 || !/^(?:total|average|mean|合计|总计|平均)$/i.test(last[0]) ||
        !last.slice(1).every(s => number.test(s))) return false;
    const prefix = data[0][0].match(/^(.*?)1$/)?.[1];
    return prefix != null && data.every((r, i) => r[0] === prefix + (i + 1) && r.slice(1).every(s => number.test(s)));
  }

  function brokenRow(rows, head, fromPrevious) {
    return rows.slice(head).some((r, i) => {
      if (/^(?:et\s+al\.|(?:and|of)\b)/i.test(r[0])) return true;
      const prev = rows[head + i - 1];
      return prev && (i || !fromPrevious) && !r[0] && r.some((s, j) => s && prev[j] && !/[.!?。！？]$/.test(prev[j]) &&
        (/^[a-z](?![A-Z])/.test(s) && !/\d/.test(s) || /\([^()]*$/.test(prev[j]) && s.includes(")")));
    });
  }

  function markdown(rows, head) {
    const pipe = a => "| " + a.map(s => s.replace(/[\\|]/g, "\\$&")).join(" | ") + " |";
    if (!head) rows = [rows[0].map(() => ""), ...rows];
    return [pipe(rows[0]), pipe(rows[0].map(() => "---")), ...rows.slice(1).map(pipe)].join("\n");
  }

  // 行列拿不准时的底线：每个词组按它在纸上的左右位置排开，同一横坐标的永远落在同一列字符上。只挪空白，不丢字、不判断归哪一格。
  function layout(rows) {
    const boxes = rows.flatMap(r => r.cells), left = Math.min(...boxes.map(b => b.x)), q = .3 * median(rows.map(r => r.h));
    const at = b => Math.round((b.x - left) / q), stop = [];
    for (const r of rows) for (const [j, b] of r.cells.entries()) if (j) (stop[at(b)] ||= []).push([at(r.cells[j - 1]), r.cells[j - 1].s.length + 2]);
    const col = [0], n = Math.max(...boxes.map(at));
    for (let k = 1; k <= n; k++) col[k] = Math.max(col[k - 1], ...(stop[k] || []).map(([p, w]) => p < k ? col[p] + w : 0));
    return rows.map(r => r.cells.reduce((s, b) => (s && s.length >= col[at(b)] ? s + "  " : s.padEnd(col[at(b)])) + b.s, "").trimEnd()).join("\n");
  }

  // 整行的字都排进去了，原行才拿走。同一行号里还有别的字时原行照留，宁可重复。
  function whole(boxes, rows) {
    const need = new Map(), got = new Set(rows.flatMap(r => r.cells.flatMap(b => b.parts || [b])));
    for (const b of boxes) for (const id of b.ids || [b.i]) need.set(id, (need.get(id) ?? true) && got.has(b));
    return [...need].filter(x => x[1]).map(x => x[0]).sort((a, b) => a - b);
  }

  // 从表题往下（或往上）一直取到下一张图表、连着的正文或一大片空白。取多了只是多带几行正文，取少了的行仍留在原处。
  const size = s => s.length + (s.match(/[\p{sc=Han}\p{sc=Hang}\p{sc=Kana}]/gu)?.length || 0); // 汉字、韩文一个顶两个
  const prose = r => r && r.cells.length === 1 && size(r.cells[0].s) > 45 && !/\d\s+[<−-]?\.?\d+(?:\.\d+)?\s+[<−-]?\.?\d/.test(r.cells[0].s);
  // 段落里的一行：紧挨着的上一行或下一行是同样大小的长句，左右两边都和它对齐。中间有个宽空格也还是正文。
  const para = (rows, r) => { const k = rows.indexOf(r), h = r.h; return [rows[k - 1], rows[k + 1]].some(q => q && q.cells.length === 1 && size(q.cells[0].s) > 28 &&
    Math.abs(q.h - h) < .04 * h && Math.abs(q.y - r.y) < 1.7 * h && Math.abs(q.cells[0].x - r.cells[0].x) < .6 * h && Math.abs(q.cells[0].r - r.cells.at(-1).r) < .6 * h); };

  function reach(rows, at, dir) {
    const out = [], base = rows[at].h;
    let wide = 0;
    for (let k = at + dir, prev = rows[at]; rows[k]; prev = rows[k], k += dir) {
      const r = rows[k], s = text(r);
      const gap = Math.abs(prev.y - r.y) / Math.max(base, prev.h);
      // 页眉
      if (dir < 0 && !k && out.length > 2 && gap > 1.6 && /et al\b|\b(?:19|20)\d\d\b|’\d\d\b|^\d+$|\bvol(?:ume|\.)/i.test(s)) break;
      if (titled(s) || gap > (out.length ? 4.5 : 5.5) && !(dir > 0 && !out.length && gap < apart(rows, k)) && !(dir > 0 && wide && gap < 9 && inline(rows, k, out))) break;
      if (wide >= 2 && prose(r) && prose(rows[k + dir]) && !rows.slice(Math.max(0, Math.min(k, k + 6 * dir)), Math.max(k, k + 6 * dir) + 1).some(x => x.cells.length > 2)) break;
      // 一长句，或左右各一长句，字又比表里的都大：接着的是正文
      if (out.length > 1 && (prose(r) || pair(r)) && r.h > 1.05 * Math.max(...out.map(x => x.h))) break;
      if (r.cells.length > 1) wide++;
      out.push(r);
    }
    while (out.length && prose(out.at(-1)) && out.at(-1).h > 1.04 * median(out.map(r => r.h))) out.pop();
    return dir < 0 ? out.reverse() : out;
  }

  // 每个原行号只能整行替换。逐字符清点次数，换行和分列允许改变原先的阅读顺序。
  function inventory(s) {
    return [...s.replace(/\s/g, "").replace(/[\u0001−]/g, "-")].sort().join("");
  }

  function find(P) {
    const lines = P.lines.map(() => []);
    for (const ch of P.chars) lines[ch.line].push(ch);
    const result = [], again = new Map();
    const cache = new Map();
    const seen = printed(strings(P));
    const index = contents(seen);
    if (index.size && seen.every(l => index.has(l) || !titled(l.s))) return result;
    const sizes = new Map(); // 这一页正文的字号：字数最多的那一种
    lines.forEach((v, k) => { const f = Math.round(P.lines[k].fh * 5) / 5; sizes.set(f, (sizes.get(f) || 0) + v.length); });
    const size0 = [...sizes].sort((a, b) => b[1] - a[1])[0]?.[0] || 10;
    // 整页的字多半是横放的：表转了九十度印
    const amount = [0, 0, 0];
    lines.forEach((v, k) => amount[way(P.lines[k]) + 1] += v.length);
    const lying = amount[0] > 1.2 * (amount[1] + amount[2]) ? -1 : amount[2] > 1.2 * (amount[0] + amount[1]) ? 1 : 0;
    for (const [n, { i, ids: same, s: raw }] of seen.entries()) {
      const glued = raw.match(/^(?:图|図)\s*\d+.*?(表\s*\d+[。:：].+)$/);
      const name = label(glued ? glued[1] : raw);
      if (!name || index.has(seen[n])) continue;
      const p = seen[n - 1], l = seen[n];
      if (p && /^table\s*[A-Z0-9.]+\.$/i.test(raw) && /\b(in|see|of|from|as|appendix\s+\w+,)\s*$/i.test(p.s) &&
          Math.abs(p.base - l.base) < 1.6 * l.fh) continue;
      // “…were also presented in / Table 1. Pylorus preserving…”：上一行没说完，表号只是句子的一部分。
      if (p && p.turn === l.turn && Math.abs(p.fh - l.fh) < .04 * l.fh && p.base - l.base > .8 * l.fh && p.base - l.base < 1.6 * l.fh &&
          /(?:^|[\p{L}\d,.;:)\]”"]\s+)(?:in|see|of|from|as|by|with|and|to|using|per|the|or|than|via)\s*$/iu.test(p.s)) continue;
      // 横放的文字段在 airDoc 中各自成行：基线是横坐标，段首 x 是行距方向，段内宽度仍然有效。
      const known = P.lines[i].up != null || !l.turn && lying && P.lines.some(l => l.odd && l.up != null);
      const turn = l.turn && (known || P.lines.filter(l => l.odd).length > P.lines.length / 2) ? l.turn : l.turn ? 0 : lying;
      if (!cache.has(turn)) cache.set(turn, lines.flatMap((v, k) =>
        v.length && (!turn || way(P.lines[k]) === turn) ? pieces(P.lines[k], k, v, turn) : []));
      let boxes = cache.get(turn);
      // 题注横着印、表竖着印：把题注的几行摆到转正后的表的正上方，再照常认。
      if (turn && !l.turn) {
        const cap = [l];
        for (const q of seen.slice(n + 1)) if (!q.turn && !titled(q.s) && Math.abs(q.fh - l.fh) < .05 * l.fh && Math.abs(q.x0 - l.x0) < 2 * l.fh && cap.at(-1).base - q.base < 1.6 * l.fh && cap.at(-1).base > q.base) cap.push(q); else break;
        const row = boxes.filter(b => boxes.filter(c => Math.abs(c.y - b.y) < .5 * b.h).length > 2), all = row.length ? row : boxes; // 页边竖着的“Downloaded by …”只有一段
        const x = Math.min(...all.map(b => b.x)), y = Math.max(...all.map(b => b.y)), h = median(all.map(b => b.h));
        boxes = [...cap.map((q, k) => ({ x, r: x + q.x1 - q.x0, y: y + (1.6 + 1.2 * (cap.length - k)) * h, h, i: q.i, ids: q.ids, s: q.s })), ...boxes];
      }
      const a = boxes.find(b => b.i === i);
      const col = turn ? boxes : scope(boxes, a, P.view, same);
      // 页边刊名从表题旁开始、靠页边右对齐，竖排的有时会被展开到页面以外。
      // 下面还要按表格范围查漏，不能只按字号删掉表头。
      const margin = !turn && col.find(b => b.i !== i && b.h > 1.16 * a.h && Math.abs(b.y - a.y) < a.h &&
        (b.x > P.view[2] * .82 || b.r < P.view[2] * .18));
      const selected = col.filter(b => b.i === i || !(
        margin && Math.abs(b.r - margin.r) < 1 && b.h === margin.h ||
        !turn && P.lines[b.i].odd && b.r > P.view[2]));
      const rows = baselines(selected);
      const at = rows.findIndex(r => r.cells.some(b => b.i === i));
      if (at < 0 || !glued && !label(text(rows[at]))) continue;
      let part = !turn && side(col, a) || block(rows, at, 1);
      // 图注末尾紧跟表号，下一行才是表题的后半句。保留整行图注。
      const tail = rows[at+1];
      if (glued && tail?.cells.length === 1 && !label(text(tail)) && a.y - tail.y < 5 * a.h &&
          Math.abs(tail.cells[0].x - a.x) < 2 * a.h && tail.h === a.h) {
        part = block(rows, at+1, 1);
        part.captions.unshift(rows[at]);
      }
      // 左右各一长句的是双栏正文，算不上表。表题在下的，表在上面。
      const real = r => r.cells.length > 2 || r.cells.length > 1 && !r.cells.every(b => b.s.length > 28);
      if (part.body.filter(r => r.cells.length > 1).length < 2 || rows[at-1] && note.test(text(rows[at-1])) || part.body.filter(real).length < 2) {
        const up = block(rows, at, -1);
        if (up.body.filter(r => r.cells.length > 1).length >= 2 && (up.body.filter(r => real(r) && !para(rows, r)).length > 1 || part.body.length < 2)) part = up;
      }
      const { body, captions, notes, end } = part;
      const all = [...captions, ...body, ...notes].flatMap(r => r.cells);
      const ids = new Set(all.flatMap(b => b.ids || [b.i]));
      // 两次清点。先按几何范围找未入选的原行，再按行号核对所有非空白字符。
      const low = Math.min(...all.map(b => b.y)), high = Math.max(...all.map(b => b.y));
      const left = Math.min(...all.map(b => b.x)), right = Math.max(...all.map(b => b.r));
      const missing = boxes.some(b => !ids.has(b.i) && b.y >= low && b.y <= high && b.x < right && b.r > left);
      const indexes = [...ids].sort((a, b) => a - b);
      const y0 = Math.min(...indexes.map(k => P.lines[k].y0)), y1 = Math.max(...indexes.map(k => P.lines[k].y1));
      const caption = captions.map(text).join(" ");
      const off = r => Math.abs(r.h - size0) > .04 * size0; // 字号和正文不一样
      const loose = () => {
        // 双栏正文也是一行两格，不能当成表。两边都说不准时，看哪边的字号和正文不一样，再不行就取下面。
        const down = reach(rows, at, 1), up = reach(rows, at, -1), wide = r => r.filter(x => x.cells.length > 1 && !pair(x) && !para(rows, x)).length;
        const odd = r => r.filter(x => x.cells.length > 1 && Math.abs(x.h - size0) > .04 * size0).length;
        const mine = new Set([...body, ...notes]);
        const own = r => r.filter(x => !captions.includes(x) && off(x)).length;
        const more = wide(down) >= 2 || wide(down) > wide(up) || wide(down) === wide(up) && (odd(down) > odd(up) || odd(down) === odd(up) && (own(down) || !own(up))) ? down : up;
        const all = (wide(more) >= wide([...mine]) ? more : [...new Set([...more, ...mine])]).filter(r => !captions.includes(r)).sort((a, b) => b.y - a.y);
        // 一行只有一个词组的表（问卷、清单）也算有内容。
        if (wide(all) < 2 && all.filter(r => !prose(r) || off(r)).length < 4) return;
        return { text: layout(all), lines: whole(boxes, all.concat(captions)), caption };
      };
      const table = { label: name, caption, y0, y1, lines: indexes, rows: [], head: 0, note: notes.map(text).join("\n"), md: "", sure: false };
      const g = grid(body, caption);
      // rows 保留原图左上格，原文核对只数一次。仅在给 AI 的副本展开已验证的组名。
      let printed = g.rows;
      if (g.grouped) {
        let group = "";
        printed = g.rows.map((r, k) => {
          if (k < g.head) return r;
          if (r[0]) group = r[0];
          return [group, ...r.slice(1)];
        });
      }
      if (turn && !known && P.rotate && P.rotate !== 90) table.reason = "页面方向不明";
      else if (missing) table.reason = "表格范围内还有未归格的字";
      else if (all.some(b => /\p{Co}/u.test(b.s))) table.reason = "文字层含有无法辨认的私用区符号";
      else if (part.reason || g.reason) table.reason = part.reason || g.reason;
      else if (brokenRow(printed, g.head, g.fromPrevious)) table.reason = "有半句话被拆成单独一行，折行归属不清";
      else if (!end && !summary(g, low, P.view, a.h, turn)) table.reason = "找不到表格的下边界";
      else {
        const source = boxes.filter(b => ids.has(b.i)).map(b => b.s).join("");
        if (inventory(source) !== inventory(caption + g.rows.flat().join("") + table.note)) table.reason = "原文字符没有逐一归格";
        else Object.assign(table, g, { md: markdown(printed, g.head), sure: true });
      }
      // 文字层叠了两份时两份的字会粘在一起，按原文一行一行给反而清楚。
      if (/^字符重叠/.test(table.reason || "")) table.twice = true;
      else if (!table.sure && !(table.loose = loose())) {
        // 没有一行字可排：表题落在页尾时表在下一页，其余的是一张图片。
        const foot = P.view[1] + .18 * (P.view[3] - P.view[1]);
        if (reach(rows, at, 1).filter(r => !captions.includes(r) && (!prose(r) || off(r))).length > 1) table.plain = true;
        else if (!turn && a.y < foot) table.next = true;
        else table.image = true;
      }
      result.push(table);
      again.set(table, loose);
    }
    // 同一页的重复文字层可能印了两次相同表题。分处两地的同号真表仍要保留，one 不能猜。
    // “<표 2>”和“Table 2”并排写着的是同一张表，有一个认出来就够了。
    const bare = s => s.replace(/\s+/g, "");
    const no = t => t.label.replace(/^\D+/, ""), said = t => t.image && no(t) && result.some(u => u !== t && !u.image && !u.next && no(u) === no(t) && Math.min(...t.lines.map(k => Math.min(...u.lines.map(i => Math.abs(P.lines[i].y0 - P.lines[k].y0))))) < 40);
    const kept = result.filter(t => !said(t));
    const unique = kept.filter((t, i) => !kept.some((u, j) => i !== j && u.label === t.label &&
      !t.sure && (u.sure || u.lines.length > t.lines.length || u.lines.length === t.lines.length && j < i) &&
      (bare(u.caption).startsWith(bare(t.caption)) || bare(t.caption).startsWith(bare(u.caption)) || u.lines.some(k => t.lines.includes(k)))));
    for (const t of unique) if (unique.some(u => u !== t && u.lines.some(i => t.lines.includes(i)))) {
      t.sure = false;
      t.reason = "两张表的范围重叠";
      // 两张表都认领了同一片数据，归格结果不可信。各自从自己的表题重新往下取，按位置排开。
      t.loose ||= again.get(t)() || { text: [t.md, t.note].filter(Boolean).join("\n"), lines: t.lines, caption: t.caption };
      t.md = "";
    }
    return unique;
  }

  // 表题印在上一页末尾、表从这一页开头接着排。
  function top(P, caption) {
    const lines = P.lines.map(() => []);
    for (const ch of P.chars) lines[ch.line].push(ch);
    const sum = P.lines.reduce((n, l) => n + way(l), 0), turn = Math.abs(sum) > P.lines.length / 2 ? Math.sign(sum) : 0;
    const boxes = lines.flatMap((v, k) => v.length && way(P.lines[k]) === turn ? pieces(P.lines[k], k, v, turn) : []), rows = baselines(boxes);
    const from = rows.findIndex(r => r.cells.length > 1 && r.cells.length + (rows[rows.indexOf(r) + 1]?.cells.length || 0) > 4);
    // 页眉可以是一两行长句，连着三行就是正文了。
    if (from < 0 || from > 6 || rows.slice(0, from).filter(prose).length > 2 || rows.slice(0, from).some(r => label(text(r)))) return;
    const body = [rows[from], ...reach(rows, from, 1)];
    if (body.filter(r => r.cells.length > 1).length < 3) return;
    return { text: layout(body), caption, lines: whole(boxes, body) };
  }

  function one(P, name) {
    // “TABLE II”“表 2”，“Supplementary Table 1”“Table S1”是同一张。
    const key = s => (numbered(s, title) || numbered("表 " + s, title))?.key, id = key(String(name || ""));
    const matches = id ? find(P).filter(t => key(t.label) === id) : [];
    return matches.length === 1 ? matches[0] : null;
  }
  /* ---- 图 ---- */
  // 一段话里提到的图、表：“看图 3 和 5”“Fig. 2a, Table A1”。no 和题注的编号是同一种写法，name 用来显示。
  const kinds = "(?:(?<![A-Za-z])((?:extended\\s+data|supplement(?:ary|al)|supporting|suppl?\\.|appendix)\\s+)?(?:(fig(?:ure)?s?\\.?|scheme)|(tables?|tab\\.))|(?<![地插企试力构截贴拼绘制]|(?<![注留])意|[标標关關备備批附专專倾傾投脚腳灌贯貫夹夾评評译譯校旁眉尾押赌賭]注意|[保停去挽残殘遗遺滞滯逗居收截拘扣预預驻駐存弥彌]留意)([续附]?[图圖図](?!表))|(그림)|(?<![代发外仪手钟报图列填张張个個此该該本这這那])([续附]?表格?|표))"; // “这张表 65 dB”“本表 3 行”里的数不是表号
  // “表 1 人口统计”“图 3 组间差异”里的“人”“组”不是量词
  const nouns = "人(?:[口流员員数數群际際均物]|[体體](?![验驗]))|[组組][间間内內别別合]|[类類][别別型似目]|位[置点點移]|名[称稱义義字]|元(?:[素件]|分析)|天[空花然气氣窗津]|年[龄齡级級代均度份轻輕]|月[份收均度]|日[照光期常均间間]|度[数數量]|倍[数數率]|[条條][件形目]|次[数數序要]|[项項]目(?![标標])|[种種](?:[类類](?!型)|[植族])|[张張]力|幅度|篇幅|[个個](?:[体體](?![验驗])|性(?![别別])|[别別案]|人[信特因差背资資属屬])";
  const unit = "(?!(?:[.–-]\\d+)*\\s*(?!" + nouns + ")(?:[个個种種张張幅篇组組条條次项項类類位名人元天年月日度倍%％°℃]|分[贝貝钟鐘]|小时|毫[升米秒]|岁|(?:dBA?|lx|lux|k?Hz)(?![a-z])))";
  const said = new RegExp(kinds + "\\s*[<＜〈《]?\\s*((?:[A-Z]{1,2}[.-]?)?\\d+(?:[.–-]\\d+)*[a-z]?|[IVX]{2,}|[IVX](?=[^\\w]|$))(?![\\w%])" + unit, "gi");
  const plus = new RegExp("^\\s*(?:[、,，和及与&]|and|以及)\\s*(\\d+(?:[.–-]\\d+)*[a-z]?)(?![\\w%]|[.–-]\\d)(?!\\s+(?:K|m?s|min|h|[cm]?m|[km]?g|ml|lm|cd|W|V)\\b)" + unit, "i"); // “表 2，65 dB”后面那个数不是表号
  function refs(text) {
    const out = [], s = String(text || "").normalize("NFKC");
    const put = (figure, from, n, text, more) => {
      const id = n.toUpperCase().replace(/^([A-Z]{1,2})[.-]?(?=\d)/, "$1").replace(/–/g, "-"), own = /^[A-Z]+\d/.test(id);
      const no = (own ? "" : from) + (/^[IVX]+$/.test(id) ? arabic(id) : id), kind = figure ? "图" : "表";
      if (!out.some(r => r.kind === kind && r.no === no)) out.push({ kind, no, name: kind + " " + (own ? "" : from) + n, text, ...(more ? { more } : {}) });
    };
    // “第三张图”“第 2 个表”
    for (const m of s.matchAll(/第\s*(\d+|[一二三四五六七八九十]{1,3})\s*[张張幅个個]?\s*(图|圖|図|表)(?!示|格式|明|现|达)/g)) {
      const cn = "一二三四五六七八九", c = m[1], n = /\d/.test(c) ? c : String(c.length === 1 ? c === "十" ? 10 : cn.indexOf(c) + 1 : (c[0] === "十" ? 1 : cn.indexOf(c[0]) + 1) * 10 + (c.at(-1) === "十" ? 0 : cn.indexOf(c.at(-1)) + 1));
      put(m[2] !== "表", "", n, m[0]);
    }
    for (const m of s.matchAll(said)) {
      if (/^[ivx]+$/i.test(m[7]) && !/^(?:[A-Z]|\S*[图圖図表표그])/.test(m[0])) continue; // “the table I saw”
      const figure = m[2] || m[4] || m[5], from = /^ext/i.test(m[1] || "") ? "E" : /^app/i.test(m[1] || "") || /附/.test(m[4] || m[6] || "") ? "A" : m[1] ? "S" : "";
      put(figure, from, m[7], m[0].trim());
      for (let at = m.index + m[0].length, last = m[7], x; (x = s.slice(at).match(plus)); at += x[0].length) {
        if (/[smghkwv]$/i.test(x[1]) && !/\d[a-z]$/i.test(last)) continue; // “图 3，4s 时”“表 2、4000K”是单位，“图 3j 和 3k”才是分图
        put(figure, from, last = x[1], x[1], x[0].trim()[0]);
      }
    }
    return out;
  }
  // 一页上的图题。并排的两张图，图题常写在同一行，按编号拆开。
  function figs(P) {
    const out = [];
    for (const l of P.rows || printed(strings(P))) {
      const first = numbered(l.s, drawn), sign = t => t.rest.match(/^[.:：|(（–—]/)?.[0] || "";
      if (!first) continue;
      const cut = [0];
      for (const m of l.s.matchAll(/\s+(?=(?:fig(?:ure|\.)?|[图圖図]|그림)\s*[A-Z]?\d)/gi)) {
        const at = m.index + m[0].length, b = numbered(l.s.slice(at), drawn);
        if (b && b.key !== first.key && sign(b) === sign(first)) cut.push(at);
      }
      const x = k => l.x0 + (l.x1 - l.x0) * k / l.s.length;
      for (const [k, at] of cut.entries()) {
        const s = l.s.slice(at, cut[k + 1]).trim(), t = numbered(s, drawn);
        if (t) out.push({ no: t.key, keys: t.keys, text: s, x0: x(at), x1: cut[k + 1] ? x(at + s.length) : l.x1, y: l.base, h: l.fh, turn: l.turn });
      }
    }
    return out;
  }
  // 图题旁边那张图占哪一块（连图题）：往上、再往下找到最近的一段正文为止。拿不准就交回空，用整页。
  function area(P, f) {
    if (f.turn) return null;
    const [left, foot, right, head] = P.view, W = right - left, H = head - foot, m = (left + right) / 2;
    const lines = (P.rows || printed(strings(P))).filter(l => !l.turn), sizes = new Map();
    for (const l of lines) if (l.s.length > 25) { const k = Math.round(l.fh * 5) / 5; sizes.set(k, (sizes.get(k) || 0) + l.s.length); }
    const size = [...sizes].sort((a, b) => b[1] - a[1])[0]?.[0] || f.h;
    const cols = lines.filter(l => Math.abs(l.fh - size) < .12 * size && l.s.length > 25);
    const cross = l => l.x0 < m - .04 * W && l.x1 > m + .04 * W, two = cols.filter(l => !cross(l)).length > cols.filter(cross).length;
    const full = two ? .3 * W : .5 * W, body = cols.filter(l => l.x1 - l.x0 > full);
    // 只有一行的长句多半是图里的字、图题的折行；上下都有同样的一行才是一段正文
    const para = body.filter(l => body.some(b => b !== l && Math.abs(b.base - l.base) < 2 * l.fh && Math.abs(b.base - l.base) > .7 * l.fh && Math.min(b.x1, l.x1) - Math.max(b.x0, l.x0) > .5 * full));
    const titles = lines.filter(l => titled(l.s) && !(Math.abs(l.base - f.y) < .5 * f.h && l.x0 <= f.x0 + 1 && l.x1 >= f.x1 - 1));
    // 图题自己折的几行
    let low = f.y, wide = [f.x0, f.x1];
    for (const l of lines.filter(l => l.base < f.y && Math.abs(l.fh - f.h) < .08 * f.h).sort((a, b) => b.base - a.base)) {
      if (low - l.base > 1.7 * f.h) break;
      if (Math.min(l.x1, wide[1]) - Math.max(l.x0, wide[0]) > .3 * (l.x1 - l.x0) && !titled(l.s)) { low = l.base; wide = [Math.min(wide[0], l.x0), Math.max(wide[1], l.x1)]; }
    }
    const own = l => l.base <= f.y + .3 * f.h && l.base >= low - .3 * f.h && l.x0 < wide[1] && l.x1 > wide[0];
    const over = (l, a, b) => Math.min(l.x1, b) - Math.max(l.x0, a) > .2 * Math.min(l.x1 - l.x0, b - a);
    const walls = para.concat(titles).filter(l => !own(l));
    const up = (a, b) => Math.min(head - .03 * H, ...walls.filter(l => l.base > f.y + .5 * f.h && over(l, a, b)).map(l => l.base - .3 * l.fh));
    const down = (a, b) => Math.max(foot + .03 * H, ...walls.filter(l => l.base < low - .5 * f.h && over(l, a, b)).map(l => l.base + l.fh));
    // 同一高度上还有别的图题：并排的图，从两条图题中间分开
    const beside = titles.filter(l => Math.abs(l.base - f.y) < 3 * f.h && (l.x0 >= wide[1] || l.x1 <= wide[0]));
    let a = Math.max(left, ...beside.filter(l => l.x1 <= wide[0]).map(l => (l.x1 + wide[0]) / 2)), b = Math.min(right, ...beside.filter(l => l.x0 >= wide[1]).map(l => (l.x0 + wide[1]) / 2));
    if (two && !beside.length && !(wide[0] < m - .04 * W && wide[1] > m + .04 * W)) {
      // 图题只占一栏。另一栏同样的高度上没有正文，图就可能横跨两栏
      const half = (wide[0] + wide[1]) / 2 < m ? [left, m] : [m, right], side = half[0] === left ? [m, right] : [left, m], top = up(...half);
      if (walls.some(l => l.base > f.y && l.base < top && over(l, ...side))) [a, b] = half;
    }
    const top = up(a, b), end = down(a, b), above = top - f.y - f.h, below = low - .3 * f.h - end;
    if (Math.max(above, below) < .07 * H) return null;
    return above >= .07 * H && above * 2.5 > below ? [a, low - .5 * f.h, b, top] : [a, end, b, f.y + 1.2 * f.h];
  }

  // 这一页有没有像表题的一行。整篇翻找某张表时先筛一遍，省得每页都去归格。
  const maybe = P => (P.rows || printed(strings(P))).some(l => /(?:tab|表|표)[^\s\d]*\s*[\dA-Z一二三四五六七八九十]/i.test(l.s));

  /* ---- 看图抄下来的表 ---- */
  // 一张表在页上占哪一块：整页宽，上下多留一点。横放的、不知道到哪一行为止的用整页，turn 是要顺时针转多少度才正过来。
  function place(P, t) {
    const own = [...new Set([...t.lines, ...(t.loose?.lines || [])])].map(i => P.lines[i]).filter(Boolean), sum = own.reduce((n, l) => n + way(l), 0);
    const turn = !P.rotate && Math.abs(sum) > own.length / 2 ? Math.sign(sum) : 0;
    const [left, foot, right, head] = P.view, H = head - foot, y0 = Math.min(...own.map(l => l.y0)), y1 = Math.max(...own.map(l => l.y1));
    const cut = !t.image && !turn && !/边界|半张|范围重叠|对齐行|表尾|侧边/.test(t.reason || "") && y1 - y0 > .06 * H && y1 - y0 < .6 * H;
    return { turn: 90 * turn, box: cut ? [left, Math.max(foot, y0 - .05 * H), right, Math.min(head, y1 + .05 * H)] : null };
  }
  // 一格里的数字。写法统一以后再比：各种横线都当负号，千分位的逗号、小数点前的 0 去掉。范围“1–7”里的横线不是负号。
  function figures(cells) {
    return cells.flatMap(c => {
      const s = c.replace(/[⁰¹²³⁴-⁹]+/g, " ").normalize("NFKC").replace(/[\u0001−‐-―]/g, "-").replace(/(\d)·(?=\d)/g, "$1.").replace(/(\d)\s+(?=[.,]\d)/g, "$1").trim();
      return [...s.matchAll(/(?:(?<=(?:^|[([=<>≤≥~,;/]|[^\d\s]\s)\s*)(-)\s?)?(\d+(?:[.,]\d+)*|\.\d+)/g)].map(m => ({
        neg: !!m[1], s: m[2],
        key: (/^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(m[2]) ? m[2].replace(/,/g, "") : m[2].replace(/,(?=\d+$)/, ".")).replace(/^0+(?=\.\d)/, ""),
      }));
    });
  }
  /* 看图模型抄的表，数字逐个去这一页的文字层里找。只差一位、又只有一种改法的，照文字层改过来；漏了负号的补上。
     n 是抄了几个数，near 是其中这一页上真有的占几成，total 是文字层里这张表有几个数；fixed 是改过的，extra 是这一页上没有的，
     lost 是表里有、没抄到的；other 是抄成了同一页的另一张表。 */
  function compare(md, P, t) {
    const lines = P.lines.map(() => []);
    for (const ch of P.chars) lines[ch.line].push(ch);
    const boxes = keep => lines.flatMap((v, k) => v.length && keep(k) ? pieces(P.lines[k], k, v, way(P.lines[k])) : []), of = u => { const ids = new Set([...u.lines, ...(u.loose?.lines || [])]); return boxes(k => ids.has(k)); };
    const count = list => { const m = new Map(); for (const x of figures(list)) { const c = m.get(x.key) || { n: 0, neg: 0, s: x.s }; c.n++; c.neg += x.neg; m.set(x.key, c); } return m; };
    const size = m => [...m.values()].reduce((a, c) => a + c.n, 0), hits = m => [...mine].reduce((a, [k, c]) => a + Math.min(c.n, m.get(k)?.n || 0), 0);
    const body = md.split("\n").filter(l => /\d/.test(l)), read = () => count(body.flatMap(l => l.split("|")));
    const own = of(t), all = own.map(b => b.s), words = boxes(() => true).map(b => b.s), page = count(words), rows = baselines(own);
    // 表身的范围有时会连着下面的正文和下一节的标题一起圈进来，那几行里的数字不算漏抄
    const here = count(rows.filter(r => !prose(r) && !para(rows, r) && !label(text(r)) && !(r.cells.length === 1 && /^\d+(?:\.\d+)+\.?\s+\p{L}/u.test(text(r)))).flatMap(r => r.cells.map(b => b.s)));
    const flat = P.chars.map(c => c.c).join("").replace(/\s/g, "").replace(/(\d)[:;·](?=\d)/g, "$1.");
    const one = (a, b) => a.length === b.length && [...a].filter((c, i) => c !== b[i]).length === 1 && !/[.]/.test([...a].map((c, i) => c === b[i] ? "" : c + b[i]).join(""));
    let mine = read(), lost = [...here].filter(([k, c]) => c.n > (mine.get(k)?.n || 0)).map(([k]) => k), extra = [...mine].filter(([k, c]) => c.n > (page.get(k)?.n || 0)).map(([k]) => k);
    const was = size(mine), other = was > 5 && find(P).some(u => u.label !== t.label && hits(count(of(u).map(b => b.s))) > hits(count(all)) + .3 * was);
    // 数字后面挨着的脚注号，文字层里会连成一串：0.35 和 0.351
    const foot = new Map();
    for (const k of [...extra]) { const b = lost.find(b => b.startsWith(k) && b.length - k.length < 3); if (b) { foot.set(k, b); extra = extra.filter(x => x !== k); lost = lost.filter(x => x !== b); } }
    const fixed = [], swap = (k, to) => { // 只在这个数恰好出现一次时动手
      const re = new RegExp("(?<![\\d.,])" + mine.get(k).s.replace(/[.]/g, "\\.") + "(?![\\d]|[.,]\\d)", "g");
      if ((body.join("\n").match(re) || []).length !== 1) return false;
      const at = body.findIndex(l => l.search(re) >= 0), old = body[at];
      body[at] = old.replace(re, to);
      md = md.replace(old, () => body[at]);
      return true;
    };
    for (const k of [...extra]) {
      const near = lost.filter(b => one(k, b));
      if (near.length !== 1 || extra.filter(a => one(a, near[0])).length !== 1) continue;
      const from = mine.get(k).s, to = here.get(near[0]).s;
      if (!swap(k, to)) continue;
      fixed.push([from, to]);
      extra = extra.filter(x => x !== k);
      lost = lost.filter(x => x !== near[0]);
    }
    mine = read();
    // 印着的负号，看图时漏了
    for (const [k, c] of [...mine]) { const p = page.get(k); if (p && c.n === 1 && p.n === 1 && p.neg && !c.neg && swap(k, "−" + c.s)) fixed.push([c.s, "−" + c.s]); }
    extra = extra.filter(k => !page.has(k) && !(k.length > 1 && flat.includes(k)) || lost.some(b => one(k, b)));
    // 抄成了负数，这一页上这个数前面却没有横线。文字层也可能丢负号：只提醒，不替原表改成正数
    const signed = words.join(" ").normalize("NFKC").replace(/[\u0001−‐-―-]\s*/g, "-").replace(/(\d)[:;·](?=\d)/g, "$1.").replace(/(\d)\s+(?=[.,]\d)/g, "$1");
    const dash = new Set(signed.match(/-(?:\d+(?:[.,]\d+)*|\.\d+)(?:[eE][+-]?\d+)?/g));
    // 正文里另有一个 0.57 时，表里带脚注的 −0.57¹ 在上面没配上，到没抄到的里面找
    const note = k => lost.filter(b => b.startsWith(k) && /^[1-9]\d?$/.test(b.slice(k.length)));
    for (const [k, c] of mine) if (c.neg && !page.get(k)?.neg && ![k, c.s, foot.get(k), ...note(k)].some((x) => dash.has("-" + x) || dash.has("-0" + x))) {
      extra = extra.filter(x => x !== k);
      extra.push("−" + c.s);
    }
    // 单个的数字多半是上标、脚注号。整张表本来就是个位数的才逐个报
    const n = size(mine), few = [...here].reduce((a, [k, c]) => a + (k.length < 2 ? c.n : 0), 0) < .5 * size(here), told = k => !few || k.length > 1;
    // 同一个数正的负的都印着（−0.34 和 0.34），负的抄少了：个数对得上，上面看不出来
    const now = read(), minus = [...here].filter(([k, c]) => !(told(k) && lost.includes(k)) && c.neg > (now.get(k)?.neg ?? c.neg)).map(([, c]) => "−" + c.s);
    return { md, n, near: n ? hits(page) / n : 0, other, total: figures(all).length, fixed, extra: extra.map(k => mine.get(k)?.s || k), lost: [...lost.filter(told).map(k => here.get(k).s), ...minus] };
  }

  return { find, one, top, refs, figs, area, maybe, place, compare, rows: printed, tableNo: s => numbered(s, title)?.key || "", figNo: s => numbered(s, drawn)?.key || "" };
})();

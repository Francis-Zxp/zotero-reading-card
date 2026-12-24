/* PDF 文字层 → 表格。坐标只用来归格，不改原页的字、行号和顺序（原句定位还要用）。 */
var RCTables = (() => {
  "use strict";
  const title = /^(table|表|표)\s*([A-Z]?\d+(?:[.-]\d+)*|[IVXLCDM]+)(?![A-Z0-9])/i;
  const mention = /^(?:shows?|lists?|reports?|presents?|summari[sz]es?|provides?|compares?|illustrates?|displays?|gives?|describes?|contains?|is|was|and|in|for|we)\b|^(?:所示|显示|列出|给出|中的|に示|[的为をでは]|에서|은|는)/i;
  const says = /^(?:highlights|categori[sz]es|confirms|includes|outlines|demonstrates|indicates|depicts|reveals|offers|explains|specifies)\b|^[a-z]{4,}s\s+(?:the|an?|our|all|some|how|that|which|these|both|each|several|two|three)\b/;
  const note = /^(?:(?:notes?|sources?|notation)(?:\(s\))?\s*[.：:]|【?注(?:[】.:：\s]|$)|資料|출처|주[:：]|[*∗†‡□\ufffd]+\s*(?:[:：]|p\s*[<=]|[a-z])|ANOVA:|[a-z][\w.-]* indicates\b|(?:values|data) are (?:mean|median|n\s*\(|presented|shown|expressed)|\(?continued(?: on next page)?\s*\)?$)/i;
  const number = /^[<>=≤≥±+−\-\u0001\ufffd]?\s*\.?\d/;
  const mid = b => (b.x + b.r) / 2;
  const text = row => row.cells.map(b => b.s).join(" ");
  const median = a => a.sort((x, y) => x - y)[Math.floor(a.length / 2)];
  const byX = (a, b) => a.x - b.x;

  function label(s) {
    const t = s.trim().normalize("NFKC"), m = t.match(title);
    if (!m) return "";
    const rest = t.slice(m[0].length).trim();
    if (mention.test(rest) || says.test(rest) || /^(?:[)）]|['’]s\b|below\b|above\b|是|为)/i.test(rest)) return "";
    // 表号结束了上一句话，同一行接着出现主谓句或倒装句。
    if (/^\.\s+(?:(?:we|they|this|it)\s+|not only\s+(?:did|do|does|is|are|was|were|can|has|have)\b)/i.test(rest)) return "";
    return m[1] + " " + m[2];
  }

  // 空格有时被 pdf.js 拉到下一格，不能用它的右边界量列宽。先保留词组，再在整块里找竖向空白。
  function pieces(line, i, cs, turn) {
    const h = line.fh, out = [], origin = cs[0].x0;
    let b, space = false;
    for (const [k, c] of cs.entries()) {
      if (/\s/.test(c.c)) { space = true; continue; }
      const x = turn ? line.base + c.x0 - origin : c.x0, r = x + c.x1 - c.x0;
      let ch = c.c;
      // U+FFFD 本身不是负号。只认这种数学字体的宽、矮字框，且下文还要验证数字位置。
      if (ch === "\ufffd" && Math.abs((r - x) / h - .77) < .04 && Math.abs((c.y1 - c.y0) / h - .9) < .05) ch = "\u0001";
      // 脚注星号常用没登记的字体，读出来是 U+FFFD。后面不挨着数字就不会改变数值，写成 □ 照常归格；挨着数字的可能是负号或小于号，仍算认不出。
      if (ch === "\ufffd" && !/^[\s.]*\d/.test(cs.slice(k + 1, k + 5).map(d => d.c).join(""))) ch = "□";
      // 出版社的等号字形宽而矮，且位于括号中的统计量或表注缩写之后。普通的数字 5 原样留着。
      if (ch === "5" && space && r - x > .78 * h && c.y1 - c.y0 < .8 * h &&
          (/\([nNM]\s*$/.test(b?.s) || (note.test(b?.s) && /\b[A-Z]{2,}$/.test(b.s)))) ch = "=";
      if (!b || x - b.r > .68 * h || x < b.x - h) {
        b = { x, r, y: turn ? -origin : line.base, h, i, s: ch };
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

  // 只在另一栏有独立的行流时才收窄范围。短标题也可能属于一张通栏表。
  function scope(boxes, a, view) {
    const m = (view[0] + view[2]) / 2, left = boxes.filter(b => b.i === a.i).every(b => b.r < m);
    const near = boxes.filter(b => Math.abs(b.y - a.y) < 12 * a.h);
    // 版心可能偏在纸张一侧。相邻图题和成段图注都在表题左端以外时，以实际栏缝为界。
    if (!left && a.x <= m) {
      const side = near.filter(b => b.r < a.x - a.h);
      if (a.x > m - 6 * a.h && side.some(b => /^fig(?:ure)?\.?\s*\d/i.test(b.s)) &&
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
    const lines = baselines(other);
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
    for (const row of rows) {
      row.h = median(row.cells.map(b => b.h));
      row.y = median(row.cells.map(b => b.y));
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

  function block(rows, at, dir) {
    const body = [], captions = [rows[at]], notes = [];
    let prev = rows[at], end = dir < 0 ? "下置表题" : "";
    for (let k = at + dir; rows[k]; k += dir) {
      const row = rows[k], s = text(row), h = prev.h, gap = Math.abs(prev.y - row.y);
      const nextTitle = label(s) || /^(?:fig(?:ure)?\.?\s*\d|[图図]\s*\d)/i.test(s);
      const lone = row.cells.length === 1;
      if (nextTitle || gap > h * (body.length ? 3 : 3.9)) {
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
      const marker = note.test(s) || lone && /^(?:notes?|source|notation)\s+/i.test(s) &&
        Math.abs(row.cells[0].x - captions[0].cells[0].x) < h;
      if ((marker && (lone || /[:：】]/.test(row.cells[0].s))) || fine) {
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
      } else if (dir > 0 && !body.length && lone && gap < 1.6 * h &&
               Math.abs(row.h - h) < .12 * h && Math.abs(row.cells[0].x - captions[0].cells[0].x) < h) captions.push(row);
      else {
        const prose = lone && row.cells[0].x < body[0]?.cells[0].x + h && s.length > 30 && /[。．.!?]$/.test(s);
        if (body.length >= 2 && (row.h > 1.12 * h && lone || prose && gap > 1.6 * h ||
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
    return a + (a && b && !/[-‐‑]$/.test(a) ? " " : "") + b;
  }

  // 表头同列换行与上下两层分组不同。只在列一一对齐、行距紧时接字。
  function headings(rows) {
    for (let i = 0; i < 2 && i + 1 < rows.length;) {
      const a = rows[i], b = rows[i + 1], h = a.h;
      if (a.y - b.y > 2 * h || a.cells.some(x => number.test(x.s) && !/[<>]/.test(x.s)) ||
          b.cells.some(x => number.test(x.s) && !/[<>].*\p{L}/u.test(x.s))) break;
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
         b.cells.some((x, j) => /[-,(]$/.test(pairs[j][0].s) || /^\(|\)$/.test(x.s)));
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

  function clean(s) {
    return s.replace(/(^|[\s[(,;:<>≤≥=])[\u0001-]\s*(?=\.?\d)/g, "$1−").replace(/(\d)\s+([*†‡]+)/g, "$1$2");
  }

  // 跨列表头按下层表头的起点或中心对齐。只写在所跨的第一格，不重复填数。
  function spanning(cells, cols, h, firstLeaf) {
    const row = cols.map(() => "");
    let start = firstLeaf === 1 && cells[0].x > cols[0].r ? 1 : 0;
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
    const starts = labels.map(b => records.findIndex(r => r.cells[0].i === b.i + 1));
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
    if (body.some(r => /[\u0000\u0002-\u0008\ufffd]|(?:^|\s)þ(?:\s|$)|\bP\s*¼(?=\s*\d)/i.test(text(r))))
      return { reason: "文字层有无法辨认的符号" };
    if (body.some(r => note.test(text(r)) && r.cells.length > 1 && !number.test(r.cells[1].s)))
      return { reason: "表注和数据混在同一行" };
    if (body.some(r => r.cells.some(b => b.bad))) return { reason: "字符重叠或宽度不明" };
    if (body.some(r => r.cells.some((b, j) => j && b.x < r.cells[j-1].r - .25 * r.h)))
      return { reason: "同一位置叠了多段文字" };
    const long = hanging(body) || centeredText(body) || longRows(body, /continued/i.test(caption)) || flow(body);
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
      const top = row.cells !== leaf && row.cells.length < n && spanning(row.cells, cols, h, assigned(leaf[0]));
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
    const leftAligned = main.some(r => Math.abs(r.cells[0].x - cols[0].x) < .1 * h);
    const groups = data.filter((r, i) => r.cells.length === 1 && !number.test(r.cells[0].s) &&
      data[i+1]?.cells.length >= n - 1 && n >= 4 && Math.abs(mid(r.cells[0]) - (cols[0].x + cols.at(-1).r) / 2) < .4 * h);
    let prev;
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
          const s = /^\d\s+\.\d+(?:\s+\d)?$/.test(x.s) ? x.s.replace(/\s/g, "") : x.s;
          if (j < 0 || cells[j] || /^[+−\-\d.]+\s+[+−\-\d.]+$/.test(s)) return { reason: "同一格出现多个数或文字块" };
          cells[j] = clean(s);
        }
        if (stubs.has(r)) cells[0] = stubs.get(r).s;
        const above = out.at(-1), after = data[i + 1];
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
        (/^[a-z]/.test(s) && !/\d/.test(s) || /\([^()]*$/.test(prev[j]) && s.includes(")")));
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
  const prose = r => r && r.cells.length === 1 && r.cells[0].s.length > 45 && !/\d\s+[<−-]?\.?\d+(?:\.\d+)?\s+[<−-]?\.?\d/.test(r.cells[0].s);
  function reach(rows, at, dir) {
    const out = [], base = rows[at].h;
    let wide = 0;
    for (let k = at + dir, prev = rows[at]; rows[k]; prev = rows[k], k += dir) {
      const r = rows[k], s = text(r);
      if (label(s) || /^(?:fig(?:ure)?\.?\s*\d|[图図]\s*\d)/i.test(s) || Math.abs(prev.y - r.y) > (out.length ? 4.5 : 5.5) * Math.max(base, prev.h)) break;
      if (wide >= 2 && prose(r) && prose(rows[k + dir]) && !rows.slice(Math.max(0, Math.min(k, k + 6 * dir)), Math.max(k, k + 6 * dir) + 1).some(x => x.cells.length > 2)) break;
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
    for (const [i, cs] of lines.entries()) {
      const raw = cs.map(c => c.c).join("").trim();
      const glued = raw.match(/^(?:图|図)\s*\d+.*?(表\s*\d+[。:：].+)$/);
      const name = label(glued ? glued[1] : raw);
      if (!name) continue;
      if (/^table\s*[A-Z0-9.]+\.$/i.test(raw) && i && /\b(in|see|of|from|as|appendix\s+\w+,)\s*$/i.test(lines[i-1].map(c => c.c).join("")) &&
          Math.abs(P.lines[i - 1].base - P.lines[i].base) < 1.6 * P.lines[i].fh) continue;
      // “…were also presented in / Table 1. Pylorus preserving…”：上一行没说完，表号只是句子的一部分。
      const p = P.lines[i - 1], l = P.lines[i];
      if (p && !p.odd && !l.odd && Math.abs(p.fh - l.fh) < .04 * l.fh && p.base - l.base > .8 * l.fh && p.base - l.base < 1.6 * l.fh &&
          /[a-z,]\s+(?:in|see|of|from|as|by|with|and|to)\s*$/.test(lines[i - 1].map(c => c.c).join(""))) continue;
      // 横放的文字段在 airDoc 中各自成行：基线是横坐标，段首 x 是行距方向，段内宽度仍然有效。
      const turn = !!P.lines[i].odd && P.lines.filter(l => l.odd).length > P.lines.length / 2;
      if (!cache.has(turn)) cache.set(turn, lines.flatMap((v, k) =>
        v.length && (!turn || P.lines[k].odd) ? pieces(P.lines[k], k, v, turn) : []));
      const boxes = cache.get(turn), a = boxes.find(b => b.i === i);
      const col = turn ? boxes : scope(boxes, a, P.view);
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
      if (part.body.filter(r => r.cells.length > 1).length < 2 || rows[at-1] && note.test(text(rows[at-1]))) {
        const up = block(rows, at, -1);
        if (up.body.filter(r => r.cells.length > 1).length >= 2) part = up;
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
      const loose = () => {
        const down = reach(rows, at, 1), up = reach(rows, at, -1), wide = r => r.filter(x => x.cells.length > 1).length;
        const mine = new Set([...body, ...notes]);
        const more = wide(down) >= 2 || wide(down) >= wide(up) ? down : up;
        const all = (wide(more) >= wide([...mine]) ? more : [...new Set([...more, ...mine])]).filter(r => !captions.includes(r)).sort((a, b) => b.y - a.y);
        // 一行只有一个词组的表（问卷、清单）也算有内容。
        if (wide(all) < 2 && all.filter(r => !prose(r)).length < 4) return;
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
      if (turn && P.rotate && P.rotate !== 90) table.reason = "页面方向不明";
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
        if (reach(rows, at, 1).filter(r => !captions.includes(r) && !prose(r)).length > 1) table.plain = true;
        else if (!turn && a.y < foot) table.next = true;
        else table.image = true;
      }
      result.push(table);
      again.set(table, loose);
    }
    // 同一页的重复文字层可能印了两次相同表题。分处两地的同号真表仍要保留，one 不能猜。
    const unique = result.filter((t, i) => !result.some((u, j) => i !== j && u.label === t.label &&
      !t.sure && (u.sure || u.lines.length > t.lines.length || u.lines.length === t.lines.length && j < i) &&
      (u.caption.startsWith(t.caption) || t.caption.startsWith(u.caption) || u.lines.some(k => t.lines.includes(k)))));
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
    const turn = P.lines.filter(l => l.odd).length > P.lines.length / 2;
    const boxes = lines.flatMap((v, k) => v.length && !turn === !P.lines[k].odd ? pieces(P.lines[k], k, v, turn) : []), rows = baselines(boxes);
    const from = rows.findIndex(r => r.cells.length > 1 && r.cells.length + (rows[rows.indexOf(r) + 1]?.cells.length || 0) > 4);
    // 页眉可以是一两行长句，连着三行就是正文了。
    if (from < 0 || from > 6 || rows.slice(0, from).filter(prose).length > 2 || rows.slice(0, from).some(r => label(text(r)))) return;
    const body = [rows[from], ...reach(rows, from, 1)];
    if (body.filter(r => r.cells.length > 1).length < 3) return;
    return { text: layout(body), caption, lines: whole(boxes, body) };
  }

  function one(P, name) {
    const key = s => (label(s) || label("表 " + s)).replace(/^(table|表|표)\s*/i, "").toUpperCase();
    const id = key(String(name || ""));
    const matches = find(P).filter(t => key(t.label) === id);
    return matches.length === 1 ? matches[0] : null;
  }
  return { find, one, top };
})();

/* 听读稿的每一句，依据原文的哪一句。
   写稿以前，先把原文一句一句编上号；模型写每句中文时，把依据的编号一起写出来。编号对得回 PDF 里的字，念到哪一句就亮哪一句。
   编号由本机编、由本机核对，模型只能从里面挑：挑错了只会亮到旁边那句，不会亮到论文里没有的地方。 */
Object.assign(RCListen, {
  /* ---- 一页的行，和 RCAI.lineText 的行一模一样。ci：每个字是这一页的第几个字，补出来的空格是 -1 ---- */
  rows(P) {
    const by = P.lines.map(() => []);
    P.chars.forEach((c, i) => by[c.line]?.push(i));
    const out = [];
    by.forEach((list, k) => {
      let text = "", last = null, x0 = Infinity, x1 = -Infinity;
      const tall = list.map((i) => P.chars[i].y1 - P.chars[i].y0).sort((a, b) => a - b)[list.length >> 1];
      const ci = [], put = (c, i) => { if (/\s/.test(c)) { if (text && !text.endsWith(" ")) { text += " "; ci.push(-1); } } else for (const u of c.split("")) { text += u; ci.push(i); } };
      for (const i of list) {
        const c = P.chars[i];
        if (last && last.c !== " " && c.c !== " " && c.x0 - last.x1 > 0.18 * Math.max(1, c.y1 - c.y0)) put(" ", -1);
        put(c.c, i);
        last = c;
        if (c.c.trim()) { x0 = Math.min(x0, c.x0); x1 = Math.max(x1, c.x1); }
      }
      if (text.endsWith(" ")) { text = text.slice(0, -1); ci.pop(); }
      const l = P.lines[k], fh = l.lean || l.fh; // lean：横着排、压斜了当斜体的字，和别的字一样念
      if (text) out.push({ text, ci, k, x0, x1, base: l.base, fh, tall: (tall * fh) / l.fh, zone: !!l.zone, odd: !!l.odd && !l.lean });
    });
    return out;
  },

  /* ---- 老排版的坏字 ----
     不少期刊 2005–2023 年的 PDF，等号、加减号、乘号、度、破折号没带对照，取出来是 ¼（或 Z）、þ、控制字符和字母 e：“n ¼ 17”“(\x023)”“18e26”。照着念全错，模型看了也会把 −3 当成 3。
     同一个控制字符，这篇是减号，那篇是正负号、等号：先看整篇怎么用，再换。看不出来的不猜，留空。回一个改字的函数；这篇没有坏字，回 null */
  oldSigns(text) {
    const more = this.digitSigns(text), first = this.pageSigns(text);
    return more && first ? (s, table) => first(more(s, table), table) : more || first;
  },
  // 还有一种字体，等号取出来是 5、正负号是 6、度是 8：“(M 5 23.07, SD 5 1.28)”“32.4 6 3.1 years”“3608 vision”。整篇的统计量都这样写、又几乎没有真的等号，才换。
  // � 是取不出来的一个字符：看左右认得出是减号、度、乘号的，换上；认不出的去掉，不念
  digitSigns(text) {
    const stat = "(?:(?<![\\p{L}\\d.])(?:M|SD|SE|SEM|MD|HR|OR|RR|ICC|df|[nNpPrtzZdbBFQHxyz]|[βαηχκρ]²?|η2|χ2|R2|R²|t-value|[pP][ -]?values?|[pP]\\s?值|mean|median|score|[Aa]lpha)|(?<![\\p{L}\\d.])(?:[tF]|[xχ][2²]?)\\s?\\(\\d+(?:[.,]\\s?\\d+)*\\))", num = "[−\\ufffd-]?\\s?\\.?\\d", n = (re) => (text.match(new RegExp(re, "gu")) || []).length;
    const five = n(`${stat}\\s5(?:\\s${num}|\\.0\\d)`), eq = five > 3 && (n(`${stat}\\s?[=¼]\\s?${num}`) * 5 < five || n(`[(,;]\\s?${stat}\\s5\\s${num}[\\d.]*\\s?[),;]`) > 7), angle = "(?<![\\d.,]|\\d\\d-)(360|270|180|120)8(?![\\d.,%])", wide = n(`${angle}\\s(?:views?|vision|visib|visual|fields?|rotat|turn|angle|isovist|panoram|cameras?|videos?|images?|photo|forward|perspective|arc|FOV|VR)`), deg = wide > (n("\\d\\s?°") < 3 ? 1 : 7) && n(angle) > 2, lost = text.includes("\ufffd"), dot = n("(?<![\\d:._])0:(?:[6-9]\\d|\\d{3,4})(?![\\d:])") > 2 && n("(?:[=<>≤≥¼àxIyZ+þðd]|\\u2044\\d)\\s?[−–-]?\\d{0,3}:\\d{2,4}(?![\\d:])") > 2; // 小数点印成了冒号：“p < 0:001”“0:95”，钟点没有这样的
    if (!eq && !deg && !lost && !dot) return null;
    const is = new RegExp(`(?<=${stat}\\s)5(?=\\s${num})`, "gu"), turn = new RegExp(angle, "gu");
    // � 有几种来历。“= �1.42”是减号；“360�”“45�”是度；“0.81���”是表里的星号
    const minus = /[=¼]\s?\ufffd\s?\.?\d/.test(text) || (eq && new RegExp(`${stat}\\s5\\s\\ufffd\\d`, "u").test(text)), round = /(?<![\d.,])(?:360|270|180|120|90|45)\s?\ufffd(?![\ufffd\d])/.test(text);
    return (s, table) => {
      if (dot) s = s.replace(/(?<![\d:._])(\d{1,3}):(\d{1,4})(?![\d:]|\s?(?:[ap]\.?\s?m\b|min|sec|h(?:ours?|rs?)?\b))/gi, (m, a, b, i, all) => (/^0\d/.test(a) || (/^(?:[1-9]|1\d|2[0-3])$/.test(a) && /^[0-5]\d$/.test(b) && (/^\s?[–-]\s?\d{1,2}:[0-5]\d(?!\d)/.test(all.slice(i + m.length)) || /(?<!\d)\d{1,2}:[0-5]\d\s?[–-]\s?$/.test(all.slice(0, i)) || !/[=<>≤≥¼±−(à]\s?$|\u2044\d\s?$/.test(all.slice(0, i)))) ? m : a + "." + b)).replace(/(?<=[=<>≤≥¼]\s?[−–-]?\s?):(?=\d{2,4}(?!\d))/g, ".").replace(/(?<=(?:[\p{L}\d)]|²)\s)à(?=\sˇ?\d)/gu, "=").replace(/ˇ(?=\.?\d)/g, "−"); // 同一种字体里“=”是 à，“−”是 ˇ
      if (eq) s = s.replace(is, "=").replace(/(?<=(?<![\p{L}\d.])[pP]\s)5(?=\.0?\d)/gu, "= ").replace(/(?<=(?<![\d.])\d\s)5(?=\s(?:strongly|very|not|never|always|extremely|completely|totally|low|high|no|yes|poor|excellent|disagree|agree|none|absent|present|mild|moderate|severe|worst|best|least|most)\b)/g, "=")
        .replace(/(?<=\d\s)6(?=\s\d[\d.]*\s?(?:S\.?D\b|S\.?E|years?\b|yrs?\b|months?\b|mm\b|cm\b|kg\b|ms\b|min\b|s\b|%|岁|年|个月))/g, "±");
      if (deg) s = s.replace(turn, "$1°").replace(/(?<![\d.,])(90|60|45|30|15)8(?=\s(?:rotat|turn|angle|to the|of (?:visual|vision)|field|view|left|right|intersection))/g, "$1°");
      if (lost) {
        if (minus) s = s.replace(/(?<=[=¼<>≤≥]\s?)\ufffd(?=\s?\.?\d)|(?<=[([,;:]\s?|(?<!\p{L})(?:to|from|and|between)\s)\ufffd(?=\d*\.\d)|(?<=\s|^)\ufffd(?=\d{0,3}\.\d+(?:\s|$))/gu, "−");
        s = s.replace(/(?<=\d\s?)\ufffd(?=[CFK](?!\p{L}))/gu, "°").replace(/(?<=(?<![\d.,])(?:360|270|180|120|90|60|45|30))\ufffd(?![\ufffd\d])/g, "°");
        if (round && !table) s = s.replace(/(?<=(?<![\d.,])[1-9]\d{0,2}(?:\.\d)?)\ufffd(?![\ufffd\d\p{L}])/gu, "°");
        s = s.replace(/(?<=(?<![\d.])\d\s)\ufffd(?=\s\d(?![\d.]))|(?<=(?<![\d.])\d{3,4}\s)\ufffd(?=\s\d{3,4}(?![\d.]))|(?<=(?<![\d.])\d[\d.]*\s?)\ufffd(?=\s?\d[\d.]*\s?(?:mm|cm|km|m|px|pixels)(?!\p{L}))/gu, "×")
          .replace(/(?<=\p{Script=Latin})\ufffd+(?=\p{Script=Latin})/gu, "").replace(/([^\S\n]*)\ufffd+([^\S\n]*)/g, (m, a, b, i, all) => (a && b ? " " : a || b || (i && /[\p{L}\d]/u.test(all[i + m.length] || "") ? " " : "")));
      }
      return s.replace(/ {2,}/g, " ").trim();
    };
  },
  pageSigns(text) {
    text = text.replace(/\S*(?::\/\/|www\.|[?&]\w+=)\S*/g, " "); // 网址里的“12e122”“id=5”不算
    const has = (re) => new RegExp(re, "u").test(text), n = (re) => (text.match(new RegExp(re, "gu")) || []).length;
    const dash = new Set([...text.matchAll(/(?<![\w/-]|\d\.)(\d{2,4})e(\d{2,4})(?![\w/-]|\.\d)/g)].filter((m) => +m[2] > +m[1]).map((m) => m[1])).size > 2; // 页码“18e26”“112e130”：后一个数总比前一个大，前一个各不相同
    const eq = (dash && text.includes("¼")) || has("[\\p{L})]\\s?¼(?:\\s?[\\x00-\\x08]\\s?|\\s[−–-]\\s?|\\s?)\\.?\\d|\\p{L}¼[−–-]\\.?\\d|(?:(?<!\\p{L})(?:[b-zB-Z]|\\p{Script=Greek})|\\))\\s¼[−–-](?:0?\\.\\d|\\d{1,2}\\.\\d\\d)(?![\\d.]*\\s?(?:inch|in\\.|m[gmlL]\\b|[ck][mg]\\b|ft\\b|oz\\b|lbs?\\b))|(?<!\\p{L})(?:S?MD|WMD|[OHR]R|ES|SE|SD|CI|ICC|AUC|rho|beta|alpha|eta|tau|kappa|[b-z])\\s¼\\s?−\\s?0?\\.\\d|Þ\\s?¼|¼\\s?[ðþ]"), zed = !eq && n("\\b[pP]\\sZ\\s0?\\.\\d") > 1, old = eq || zed || dash; // “¼ 0.05”“Þ ¼ ”：真的四分之一不会这样用（“¼-20 螺栓”“¼–0.50 mg”是真的）
    if (!old && !/[\x00-\x08\x0e-\x1f]/.test(text)) return null;
    const as = {}, both = {}, unit = "(?:mm|cm|km|m|in|ft|px)", power = "(?:[mshdgKLlW]|sr|min)", meter = "(?:accuracy|precision|uncertainty|tolerance)(?:\\s(?:of|was|is))?\\s?", spread = "(?:S\\.?D\\b|S\\.?E\\.?M?\\b|standard (?:deviation|error))";
    // 两个整数中间明摆着是乘号：“2 □ 3 factorial”“1024 □ 768 pixels”“a 2 □ 2 (”。i：这个字符在 all 的第几个；w：后面跟着的字
    const size = /^(?:640 480|800 600|1024 768|1152 864|1280 (?:720|768|800|960|1024)|136[06] 768|1400 1050|1440 (?:900|1080)|1600 (?:900|1200)|1680 1050|1920 (?:1080|1200)|2048 1536|2560 (?:1440|1600)|3840 2160)$/, what = /^\s?(?:pixels?|px|resolution|monitors?|(?:touch)?screens?|displays?|LCD|LED|TFT|CRT|images?|pictures?|photos?)(?!\p{L})/iu;
    const design = /^\s?(?:factorial|matrix|grid|array|ANOVA|designs?|layout|mixed|repeated[\s-]measures|crossover|contingency|latin|convolution\p{L}*|kernels?|filters?|pooling|neighbou?rhoods?|windows?|patch(?:es)?|confusion|covariance|rotation|(?:between|within)[\s-]?(?:subjects?|participants?))(?!\p{L})/iu, plan = /^\s?(?:table|cell|room|block|factors?|interactions?|study|experiment)(?!\p{L})/iu, counted = /^\s?(?:%|°|\p{L}{1,2}(?!\p{L})|(?:years?|points?|times|min|sec|days?|weeks?|months?|hours?|lux)(?!\p{L}))/iu, near = (a, b) => Math.min(a, b) > 99 && b >= a / 2 && b <= a * 2;
    const times = (a, b, w) => /^\d+$/.test(a + b) && (size.test(a + " " + b) || (near(a, b) && what.test(w)) || design.test(w) || (a < 10 && b < 10 && plan.test(w)) || (a === b && b < 10 && !counted.test(w) && !/^\s?(?:\p{Ll}{3}|=\s?0(?!\.?\d))/u.test(w)));
    const mult = (i, all) => { const a = /(?<![\d.])(\d+)\s$/.exec(all.slice(Math.max(0, i - 12), i)), b = /^\s(\d+)(?!\.?\d)([^]*)/.exec(all.slice(i + 1, i + 40)); return !!a && !!b && times(a[1], b[1], b[2]); };
    const paired = has(`\\b[mM](?:eans?)?\\s?\\(?(?:±|[\\x00-\\x08])\\s?${spread}`); // 写着“Mean ± SD”
    // 表里挨着的一排数，带这个字符的是不是负数。“1.2 3.4 □0.5 2.8”是；一个隔一个成对排的（“23.9 □1.8 45.2 □3.1”）是正负号。打头的行号、组号不算
    const row = (i, all) => {
      const L = /(?:(\p{L})\s+)?((?:[\x00-\x08−]?\.?\d[\d.,]*\s+)+)$/u.exec(all.slice(Math.max(0, i - 80), i)), R = /^.\.?\d[\d.,]*((?:\s+[\x00-\x08−]?\.?\d[\d.,]*)*)/.exec(all.slice(i, i + 80));
      if (!L || !R) return false;
      const left = L[2].trim().split(/\s+/), signed = (t) => /^[\x00-\x08−]/.test(t);
      if (left.length > 1 && /^\d{1,2}$/.test(left[0]) && (L[1] || paired) && left.slice(1).some((t) => /\.\d/.test(t))) left.shift();
      const list = [...left, all[i], ...R[1].trim().split(/\s+/).filter(Boolean)];
      return list.length > 2 && !list.every((t, k) => signed(t) === !!(k % 2));
    };
    for (const c of new Set(text.match(/[\x00-\x08]/g))) {
      const x = "\\x0" + c.charCodeAt(0);
      if (c === "\x00" && n(`${x}\\s?\\.?\\d`) * 3 >= n(x)) { // TeX 的符号字体里，0 号就是减号。“n □ 25”“mean □ SD”“3 cm □ 4 cm”这样用的除外
        const other = n(`\\b[nN]\\s?${x}\\s?\\d\\d`) > 1 ? "=" : has(`\\b[mM](?:eans?)?\\s?${x}\\s?(?:${spread})`) ? "±" : has(`\\d\\s?${unit}\\s${x}\\s\\.?\\d[\\d.]*\\s?${unit}(?!\\p{L})`) ? "×" : "";
        as[c] = other && !has(`(?:^|[=<>≤≥(\\[,])\\s?${x}\\s?\\.?\\d`) ? other : "−"; continue;
      }
      if (has(`\\d${x}{2}|\\bG${x}Power|<\\s?0?\\.0\\d*${x}(?=\\s|$)`)) { as[c] = "*"; continue; } // “0.006□□”“<.001□ ”“G□Power”
      // 铁证（□ 是这个字符）。“n □35”反复出现，是等号；“accuracy □2.5%”“mean □ SD”“SD 23.9□ 1.8”是正负号；“m□2”“from □3”“+3 to □3”是减号；“3 m □ 4 m”是乘号
      const sure = [
        n(`\\b[nN]\\s?${x}\\s?\\d`) > 1 && "=",
        (has(`${meter}${x}\\s?1?\\d(?:\\.\\d+)?\\s?(?:%|[\\x0e°]|\\p{L}{1,3}(?!\\p{L}))`) || has(`\\b[mM](?:eans?)?\\s?${x}\\s?(?:${spread})`) || [...text.matchAll(new RegExp(`(?:±|\\b${spread})(?:[^.;]|\\.(?=\\d)){0,60}?(\\d[\\d.]*)(?<!\\b10)(?:${x}\\s?|\\s${x}\\s)(\\.?\\d[\\d.]*)(?![\\d.]|\\s?[=¼])(?=([^]{0,30}))`, "gu"))].some(([, a, b, w]) => !times(a, b, w))) && "±",
        has(`${power}${x}[1-4](?!\\d|\\.\\d)|\\b(?:from|between)\\s${x}\\.?\\d|[þ+]\\s?(\\d+)\\D{1,60}${x}\\1(?!\\d)|${x}(\\d+)\\D{1,60}[þ+]\\s?\\2(?!\\d)`) && "−",
        has(`\\d\\s?${unit}\\s${x}\\s\\.?\\d[\\d.]*\\s?${unit}(?!\\p{L})`) && "×",
      ].filter(Boolean);
      // 没有铁证，再看这几样：“23.9□ 1.8”是正负号（后面跟着等号的是算式）；“= □1.5”是减号；“2 □ 2”“1024 □ 768”“2 □ 3 factorial”是乘号
      const cross = () => [...text.matchAll(new RegExp(`(?<![\\d.])(\\d+)\\s${x}\\s(\\d+)(?!\\.?\\d)(?=([^]{0,30}))`, "gu"))].some(([, a, b, w]) => a === b || times(a, b, w) || (near(a, b) && !/^\s?\p{L}/u.test(w)) || /^\s?(?:mixed|pixels?|px|cells?|plan|repeated|between|within)(?!\p{L})/iu.test(w) || (+b > +a && /^\s?(?:mm|cm|m|ft)(?!\p{L})/u.test(w)));
      if (sure.length > 1) both[c] = sure;
      // 也没有这几样的，看整篇怎么用。“P < 0□05”“= 0□83”又从来只夹在两个数中间，是小数点；“59.8□3.4”后一个数总是小，是正负号，总是大，是几到几；“p □ .01”“p □ .001”是小于号（只有 .05 的说不准）；表里的一排数、“, □41.7”“33.1 to □50.2”是负号
      const pairs = sure.length ? [] : [...text.matchAll(new RegExp(`(?<![\\d.])(\\d+\\.\\d+)${x}(\\d+(?:\\.\\d+)?)(?![\\d.])`, "g"))].map((m) => +m[2] - +m[1]), p = `\\b[pP]\\s?${x}\\s?0?\\.`;
      const least = () => has(p + "0(?:1|01|05|001)(?!\\d)") && n(p + "\\d") === n(p + "(?:1|05|01|001|005|0001)(?!\\d)") && !has(`\\)\\s?${x}\\s?\\d`);
      const minus = () => has(`[,;(\\[]\\s?${x}\\d*\\.\\d|\\d\\sto\\s${x}\\.?\\d`) || text.split("\n").reduce((k, l) => { if (l.includes(c)) for (let i = -1; (i = l.indexOf(c, i + 1)) >= 0; ) if (/(?:^|\s)$/.test(l.slice(0, i)) && /^\.?\d/.test(l.slice(i + 1)) && row(i, l)) k++; return k; }, 0) > 1;
      const usual = sure.length ? "" : has(`[=<>¼]\\s?0${x}\\d`) && n(`\\d${x}\\d`) === n(x) ? "." : pairs.length > 1 && pairs.every((d) => d < 0) ? "±" : pairs.length > 1 && pairs.every((d) => d > 0) ? "–" : least() ? "<" : "";
      as[c] = sure[0] || usual || (has(`\\d${x}\\s\\.?\\d[\\d.]*(?![\\d.]|\\s?[=¼])`) ? "±" : has(`[=¼Z]\\s?${x}\\s?\\.?\\d`) ? "−" : minus() ? "−" : cross() ? "×" : " ");
    }
    const tex = as["\x00"] === "−"; // 这种字体的减号后面总多一个空格
    // 两种用法都有铁证：这个字符在两种字体里各是一个符号。一处一处看左右，看不出来的留空
    const here = (c, i, all) => {
      const a = all.slice(Math.max(0, i - 24), i), b = all.slice(i + 1, i + 24), num = /^\s?\.?\d/.test(b), sum = /\d\s?$/.test(a) && /^\s?\.?\d[\d.]*\s?[=¼]/.test(b), next = /\d\s$/.test(a) && /^\.?\d/.test(b) && row(i, all);
      const on = { "=": /\b[nN]\s?$/.test(a) && num, "±": (num && !sum && !next && (new RegExp(meter + "$").test(a) || (/\d\s?$/.test(a) && !(/\b10$/.test(a) && /^\d/.test(b))))) || (/\b[mM](?:eans?)?\s?$/.test(a) && new RegExp("^\\s?" + spread).test(b)), "−": sum || next || (new RegExp(power + "$").test(a) && /^[1-4](?!\d|\.\d)/.test(b)) || (num && /(?:[=¼Z]|\b(?:from|between|to))\s?$/.test(a)), "×": new RegExp(`\\d\\s?${unit}\\s$`).test(a) && /^\s\.?\d/.test(b) }, hit = both[c].filter((k) => on[k]);
      return hit.length === 1 ? hit[0] : " ";
    };
    const over = { "\x12": "\u0300", "\x13": "\u0301", "\x14": "\u030c", "\x15": "\u0306", "\x16": "\u0304", "\x17": "\u030a" }; // 分开印的声调、重音
    // 真的四分之一：“¼ inch”“¼-20 UNC”“¼ of the rooms”“the ¼ mark”
    const quarter = (i, all) => /^.(?:\s?of\s(?=\p{L})|[\s-]?(?:inch(?:es)?|in\.|miles?|cups?|pounds?|lbs?|oz)(?!\p{L})|-(?:hour|turn)|-\d+\s?UN)/iu.test(all.slice(i, i + 16)) || (/(?:^|\s)(?:an|the|one|per|every|each)\s$/i.test(all.slice(Math.max(0, i - 8), i)) && /^.[\s-]?\p{Ll}{2}/u.test(all.slice(i, i + 5)));
    // 单独的字母 e：“where e is…”“the number e is…”“e = 0.5”；表里的角标 a b c d e 也是。破折号成对用的（“— a warm room — was”）不算
    const name = /\b(?:where|let|here|term|errors?|variable|constant|letter|residuals?)\se\b|\bd\b[^\p{L}]*e$/iu;
    const own = (k, all) => {
      const a = all.slice(Math.max(0, k - 160), k + 1), b = all.slice(k + 1, k + 30), line = a.slice(a.search(/[^.!?]*$/), -2);
      if (/(?:^|\s)\p{L}\s\p{L}\se$/u.test(a) || /^\s\p{L}\s\p{L}(?:\s|$)/u.test(b)) return true; // 一个字母一个字母隔开印的：“a r t i c l e i n f o”
      return name.test(a) || /^\s?[=¼<≤≥∈~]/.test(b) || (/^\s(?:is|are|was|were|has|denotes?|represents?|stands?|refers?|equals?|means?)\b/.test(b) && !/\s[e–]\s/.test(line));
    };
    // 紧挨着的“3e5”：是范围，还是科学记数（1e−5、2.4e+06、5e3）。两头带正负号的，一头比一头大才是范围（−3e+3）。论文里别处就在用科学记数的，个位数打头的不动
    const digits = /(?<![\w.−–+-])[1-9](?:\.\d+)?[eE][-+]\d/.test(text), science = (s1, x, s2, y) => {
      const A = parseFloat(x) * (s1 === "−" ? -1 : 1), B = parseFloat(y) * (s2 === "−" ? -1 : 1);
      if (/\.\d/.test(y)) return false;
      if (/^0\d/.test(y) && !/^0\d/.test(x)) return true;
      return s2 ? B <= A || (!s1 && A !== 0) : /^\d(?:\.\d+)?$/.test(x) && (B <= A || digits);
    };
    const several = (k, all) => /(?:^|[^\p{L}])(?:figs?|figures|tables|pp|pages|eqs|eqns|equations|sections|studies|experiments|hypotheses|refs|items)\.?\s?$/iu.test(all.slice(Math.max(0, k - 16), k)); // 前面写着“图”“表”“页”：几到几
    const link = (k, all) => /:\/\/|www\.|[?&]\w+=|@|\bdoi\b/i.test(/\S*$/.exec(all.slice(Math.max(0, k - 200), k))[0]); // 网址里的不动
    // “2.00□ 3.57”：前面贴着、后面空着，后一个数又大些，是几到几
    const upto = (i, all) => { const a = /(?:^|[^\d.])(\d*\.?\d+)$/.exec(all.slice(Math.max(0, i - 12), i)), b = /^\s(\d*\.?\d+)/.exec(all.slice(i + 1, i + 14)); return !!a && !!b && +b[1] > +a[1] && !/[×⋅·∙*]\s?10$/.test(all.slice(Math.max(0, i - 6), i)); };
    // 夹在字母中间的，是连在一起印的几个字母：“classi□ed”“defini□on”“coe□cient”“□e room”
    const glued = (c, i, all) => {
      const a = /\p{L}*$/u.exec(all.slice(Math.max(0, i - 20), i))[0], b = /^\p{Ll}+/u.exec(all.slice(i + 1, i + 24))?.[0] || "";
      if (!a) return /^(?:e|is|at|us|en|ere|ese|eir|ird|rough|erefore)$/.test(b) ? "Th" : /^(?:rst|nd|nds|nding|ndings|nal|nally|eld|elds|gure|gures|ve|ll|lled|t|x|xed)$/.test(b) ? "fi" : c;
      if (/^(?:coe|e|su|o|di|ine|insu)$/i.test(a) && /^(?:ci|ce|cu|ca)/.test(b)) return "ffi";
      if (/^a$/i.test(a) && /^er/.test(b)) return "ft";
      if (/^(?:e|o|a|di|su|sta)$/i.test(a) && /^(?:ect|er|or)/.test(b)) return "ff";
      if (/(?:speci|signi|classi|identi|modi|quali|quanti|simpli|veri|scienti|justi|noti|clari|strati|certi|arti|de|con|bene|pro|in)$/i.test(a) && /^(?:c|e[drs]|n[aei]|rm|ts?$|le|ng|den|gu)/.test(b)) return "fi";
      if (/^(?:the|and|or|not|was|is|are|it|that|this|so|go|put|based|depends?|focus(?:e[sd])?|turn(?:ed)?|carried|later|rel(?:y|ies))$/i.test(a)) return c;
      return a.length > 1 && /^(?:on(?:s|ed|ing|al|ally|ality|ships?)?|ve(?:s|ly|ness)?|vity|vities|vat(?:e[sd]?|ion|ions|ing)|cal(?:ly)?|cs?|cles?|cipa\p{Ll}+|cular\p{Ll}*|ngs?|me[sd]?|ma(?:l|lly|te[sd]?|tion|tions|ting)|es|als?|ally|fied|fies|fy|fication)$/u.test(b) ? "ti" : c;
    };
    return (s, table) => {
      s = s.replace(/[\x00-\x08](?=\p{Ll})/gu, glued);
      if (eq) s = s.replace(/(?<=(?<!\p{L})(?!(?:family|link|method|type|alpha|model|data|level|size|mode|value|name|function|distribution|formula|weights?)=)(?:km|m|W|mW|lm|cd|\p{Ll}{4,}))=(?=\p{L})(?!mg(?!\p{L}))/gu, (m, i, all) => (/[?&]|www|:\/\//.test(/\S*$/.exec(all.slice(0, i))[0] + /^\S*/.exec(all.slice(i))[0]) ? m : "/")).replace(/¼/g, (m, i, all) => (quarter(i, all) ? m : "=")); // 等号印成 ¼ 的，剩下的“=”是斜杠：“120 km=h”
      if (zed) s = s.replace(/(?<=[\p{L}\d)]\s)Z(?=\s[\x00-\x08−–-]?\.?\d)/gu, "=");
      if (old) s = s.replace(/ð([^ðÞ]{1,80})(?<![\s-])Þ/g, "($1)").replace(/(?<!\p{Ll})ð([^ðÞ]{1,80})Þ(?!\p{L})/gu, "($1)").replace(/½([^½\x8a]{1,60})\x8a/g, "[$1]").replace(/þ(?!\p{L}{2})/gu, "+"); // 冰岛人名里的 ð、Þ 不是括号
      s = s.replace(/[\x00-\x08]/g, (c, i, all) => (mult(i, all) ? "×" : both[c] ? here(c, i, all) : as[c] === "−" && upto(i, all) ? "–" : as[c] ?? " ")).replace(/(?<=\d ?|\*)\x0e(?=[CFK]\b)/g, "°").replace(/(?<=^|\s)\x0f(?=\s|$)/g, "•");
      if (tex) s = s.replace(table ? /(?<=^|[\s(\[|])− (?=\.?\d)/g : /(?<=(?:^|[=<>≤≥~≈(\[,;:]|[×⋅·∙*]\s?10|(?<!\p{L})(?!(?:max|min|log|ln|exp|sin|cos|tan)\s)\p{Ll}{2,})\s?)− (?=\.?\d)/gu, "−").replace(/(?<=^|[\s(\[=])¡(?=\.?\d)/g, "−");
      if (old) s = s.replace(/(?<=[\x12-\x17])\x10/g, "i").replace(/([\x12-\x17])(\p{L})/gu, (_, a, b) => (b + over[a]).normalize("NFC"))
        .replace(/(?<=\p{Ll})\x0e(?=\p{Ll})/gu, "ffi").replace(/(?<=\p{Ll})\x0f(?=\p{Ll})/gu, "ffl").replace(/[\x0e\x0f\x14\x15]/g, (c) => ({ "\x0e": "°", "\x0f": "•", "\x14": "≤", "\x15": "≥" })[c]);
      s = s.replace(/[\x0e-\x1f]/g, " ");
      if (dash) {
        s = s.replace(/(?<=(?<![\p{L}\d/_-])([−+]?)([\d.,:]*\d))(\s?)e(?=(\s?)([−+]?)(\.?\d[\d.,:]*))/gu, (m, s1, x, a, b, s2, y, i, all) => ((a && b ? own(i + 1, all) : !a && !b && (s2 || !several(i - x.length - s1.length, all)) && science(s1, x, s2, y)) || link(i, all) ? m : a + "–")).replace(/ e> /g, " → ");
        if (!table) s = s.replace(/(?<=[\p{L}\d)\]”’"'.,;:?!%*]\s)e(?=\s[\p{L}\d(\[“‘"'.])/gu, (m, i, all) => (own(i, all) ? m : "–"));
      }
      return s.replace(/(?<=\d)– (?=[\d.])|(?<=\d) –(?=[\d.])/g, "–").replace(/ {2,}/g, " ").trim();
    };
  },
  // 拿两处的字来比：换过的符号、单独的 e 不算数。换过字的句子，和译文插件存的原文、模型抄下来的几个词，照样对得上
  allLetters: (s) => String(s).replace(/(?<=[\s\d])[eZ](?=[\s\d>])|[¼½¾þðÞ]/g, "").normalize("NFKD").replace(/[^\p{L}\p{N}]/gu, ""),
  // 同一句话的几种写法，一种比一种松：一字不差；连在一起的 ff fi fl 不算（有的 PDF 里取不出来），断在行尾的“ef-fect”先接上；全连起来再去掉 ff fi fl；
  // 单独的 e 也留着（effect 丢了 ff，剩下“e ect”）。有一种对得上就算像。几句都像，挑第一种也对得上的：firing 和 ring 去掉 fi 是一样的
  forms(s) {
    const t = String(s).normalize("NFKD"), slim = (x) => x.replace(/ff?[il]|ff/g, ""), all = this.allLetters(s);
    return [all, this.allLetters(slim(t.replace(/(?<=\p{L})[-\u2010\u00ad]\s*(?=\p{Ll})/gu, ""))), slim(all), slim(t.replace(/[^\p{L}\p{N}]/gu, ""))];
  },
  // 数字前面的符号，按先后排成一串：字母一样、只差一个正负号或大小于号的两句，靠它分开
  signsOf: (s) => (String(s).normalize("NFKC").replace(/[−–—‒]/g, "-").match(/[+<>=≤≥±×~≈-](?=\s?\.?\d)/g) || []).join(""),
  // 两串符号合不合：2 对得上；1 有一边少了几个（取字的时候丢了）；0 对不上，一边是加、一边是减
  signFit(a, b) {
    const inside = (x, y) => { let i = 0; for (const c of y) if (c === x[i]) i++; return i === x.length; };
    return a.includes(b) ? 2 : inside(a, b) || inside(b, a) ? 1 : 0;
  },

  /* ---- 断句 ---- */
  // 点号后面不算一句完：缩写、名字的首字母、编号
  ABBR: /(?:^|[\s(（[“"'‘/–-])(?:et\s+al|e\.\s?g|i\.\s?e|cf|op|loc|vs?|figs?|eqs?|eqn|nos?|drs?|mrs?|ms|prof|st|approx|ca|resp|refs?|secs?|sects?|tabs?|vols?|pp?|eds?|inc|ltd|co|corp|jr|sr|u\.\s?s|u\.\s?k|ph\.\s?d|m\.\s?sc|b\.\s?sc|avg|std|dept|univ|assoc|appx?|chap|ch|art|para|nr|viz|incl|excl|esp|temp|sp|spp|ser|suppl|[A-Z]|(?:[A-Z]\.\s?)+[A-Z])\.$/iu,
  // 从 at 起的一段话里，每句到哪里为止（不含）
  ends(t) {
    const out = [];
    for (const m of t.matchAll(/([.!?。！？．]+)([”’"'»)\]）】》」』]*)((?:\s?\[\d{1,3}(?:\s?[,，–-]\s?\d{1,3})*\]|(?<=\p{Ll}[.!?][”’"')]*)\d{1,3}(?:[,，–-]\s?\d{1,3})*(?=\s+\p{Lu}))?)/gu)) {
      const at = m.index, end = at + m[0].length, before = t.slice(Math.max(0, at - 24), at + 1), next = t.slice(end, end + 12);
      if (/[。！？]/.test(m[1]) || (m[1] === "．" && /^\s*[\u3040-\u30ff\u2e80-\u9fff「『（]/.test(next) && !/^[\d０-９.．\s]*$/.test(t.slice(out.at(-1) || 0, at)))) { if (end > (out.at(-1) || 0) + 1) out.push(end); continue; }
      if (next && !/^\s/.test(next)) { if (/[다요]\.$/.test(before) && /^[\uac00-\ud7af“‘"'「『<〈(①-⑳]/.test(next)) out.push(end); continue; } // 小数、网址不算；“알 수 있다.남녀의”没留空，也是说完了
      const c = next.trimStart()[0] || "";
      if (c && !/[\p{Lu}\p{Lo}\d“‘"'(（[•▪■●○◦–—©]/u.test(c) && !(/[<〈《【①-⑳]/.test(c) && /[\uac00-\ud7af]\.$/.test(before))) continue; // 后面是小写：没完。韩文里“…다. <표 3>은 …”是说完了
      if (m[1] === ".") {
        const from = out.at(-1) || 0, head = t.slice(from, at).trim();
        if (/^(?:\(?\d{1,2}|[IVX]{1,4}|[A-Z])(?:\.\d{1,2})*$/.test(head)) continue; // “2.”“3.1.”后面跟着小节名
        if (/^[<〈《【[(（]?\s?(?:그림|표|사진|圖|图|図|表)\s?\d{1,3}(?:\s?[-–.]\s?\d{1,3})?(?:\D.*\b(?:fig(?:ure)?|tab(?:le)?)\.?\s?\d{1,3})?$/i.test(head)) continue; // “그림 8. 자리의 분포”“그림 8. … Fig. 8. Seats”
        if (/\betc\.$/i.test(before) && !/\p{Lu}/u.test(c)) continue;
        if (c === "(" && !/^\s*\(\d{1,2}\)/.test(next) && /\d\s?(?:in|ft|lbs?|oz|min|sec|hrs?|yrs?|mi|yd)\.$/i.test(before)) continue; // “30 in. (762 mm)”
        // “2023. 9. 17”“2012. 4.～6.”：韩文里的日期
        if (/[\uac00-\ud7af]/.test(t) && ((/(?:^|\D)(?:19|20)\d\d\.$/.test(before) && /^\s?\d{1,2}\.(?:\s?\d{1,2}(?!\d)|\s?[~～–(-]|[\uac00-\ud7af])/.test(next)) || (/(?:^|\D)(?:19|20)\d\d\.\s?\d{1,2}\.$/.test(before) && /^\s?\d{1,2}(?!\d)/.test(next)))) continue;
        if (/(?:그림|표|사진|식|부록|table|fig(?:ure)?)\.?\s?\d{1,3}\.$/i.test(before) && /^\s?(?:과|와|은|는|이|가|을|를|에|의|로|에서|처럼|및)(?=[\s,])/.test(next)) continue; // “조도분포도는 표 3. 과 같다.”
        const goes = /^\s+(?:The|This|These|In|We|It|Our|However|They|For|To|As)\s/.test(next);
        // “… was 5.98 m. The average”“at 4000 K. The”：数字后面的是单位，不是人名的首字母
        if (this.ABBR.test(before) && !(/(?:^|\s)(?:et\s+al)\.$/i.test(before) && goes) && !(/\d\s[mshg]\.$/.test(before) && /^\s+(?:\p{Lu}[\p{L}’'-]|A\s)/u.test(next)) && !(/\d\s[KWVN]\.$/.test(before) && goes)) continue;
        if (/\d/.test(c) && /(?:^|[\s=<>≤≥(−-])0?\.$/.test(before)) continue; // “0. 05”
      }
      out.push(end);
    }
    if (out.at(-1) !== t.length && t.slice(out.at(-1) || 0).trim()) out.push(t.length);
    return out;
  },
  /* 韩文的行末常把一个词断成两半：“공|간의”，PDF 里看不出断没断。靠这一篇自己的用词来认：两截连起来的词别处也有、前一截单独不成词，就是断开的。
     这几个数是从 52 篇韩文论文（行末留着空格、有标准答案的 1.7 万处）里算出来的，接上的 98% 是对的，断开的接回将近九成。字太少、整篇都在词和词之间换行的不接 */
  seam(rows) {
    const HAN = "\\uac00-\\ud7af", tail = new RegExp(`[${HAN}]+$`), head = new RegExp(`^[${HAN}]+`), C = new Map(), P = new Map(), D = new Map(), at = (m, k) => m.get(k) || 0, more = (m, k) => m.set(k, at(m, k) + 1);
    let n = 0;
    // D：分开写的（“할 수”“받은 후”）
    for (const r of rows) if (/[\uac00-\ud7af]/.test(r.text)) {
      let was = "";
      for (const w of r.text.trim().split(/\s+/).slice(1, -1)) {
        const t = w.replace(/^[^\uac00-\ud7afA-Za-z0-9]+/, "").replace(/[^\uac00-\ud7af]+$/, "");
        if (t && t.length < 40) { n++; more(C, t); for (let j = 1; j <= t.length; j++) more(P, t.slice(0, j)); }
        if (was && t && w[0] === t[0]) { more(D, was + " " + t); if (t.length > 1) more(D, was + " " + t[0] + "…"); }
        was = t && w.endsWith(t) && t.length < 40 ? t : "";
      }
    }
    if (n < 500) return () => false;
    const ALONE = /^(?:및|더|더욱|총|그|그의|큰|것|것[이을은도]|것으로|등|등[이을은의에과]|중|각각|모두|같이|같은|다른|다양한|통한|통해|통하여|위해|위한|위하여|대한|대해|대하여|따라|따른|의해|의한|이후|없는|없다|있는|있다|있고|있으며|때문에|또는|또한)$/, AHEAD = /^(?:여러|모든|매우|가장|각종|특히|또는|또한|이와|그때|다른|같은|어떤|이러한|그러한)$/;
    const L = Math.log1p, cut = (a, b) => {
      const A = tail.exec(a.slice(-40))?.[0], B = head.exec(b.slice(0, 40))?.[0];
      if (!A || !B) return false;
      const j = at(P, A + B[0]), c = at(C, A), on = b[B.length];
      if (/^[가나라마바][.)](?:\s|$)/.test(b) || (/^다[.)](?:\s|$)/.test(b) && c && !j)) return false; // “가. 나. 다.”是编号；“…있|다.”是话的结尾
      // “관찰할 수”“받은 후”“중 한 명”：本来就分开写的小词。这一篇里连着写的（“갈등”“집중”“이후”）比分开写的多，才接
      if ((ALONE.test(B) || AHEAD.test(A)) && at(C, A + B) <= at(D, A + " " + B) && !/^가장자리/.test(A + B)) return false;
      const end = (A.charCodeAt(A.length - 1) - 0xac00) % 28; // 收音：4 是 ㄴ，8 是 ㄹ
      const same = at(P, A + B[0]) - (B[0] === "수" ? at(P, A + "수록") : 0), two = at(D, A + " " + B[0]) + at(D, A + " " + B[0] + "…"); // “입원일수를”写过，“입원일 수”没写过：是一个词
      if (same <= two && ((/^수[가는도를]?$/.test(B) && end === 8 && !/^[필실홀]$/.test(A)) || (/^[후뒤때]/.test(B) && B.length < 3 && A.length > 1 && (end === 4 || end === 8)) || (/^[할될볼]$/.test(B) && A.length > 1 && /(?:[을를이]|[다라]고)$/.test(A)) || (A === "중" && /^(?:한|두|세|가장|일부)$/.test(B)))) return false;
      return -0.7 - 1.3 * L(j) + 2.7 * L(c) + 2.7 * Math.log((j + 0.5) / (c + 0.5)) - 0.6 * L(B.length > 1 ? at(P, B.slice(0, 2)) : at(C, B)) - 0.5 * L(at(C, B)) + (C.has(A + B) ? 0.6 : 0) + (A.length === 1 ? 1.7 : A.length === 2 ? 1.4 : A.length > 3 ? -0.3 : 0) + (B.length === 1 ? 3.5 : B.length === 2 ? 1.1 : 0) + (on && !/\s/.test(on) ? 0.4 : 0) > 1;
    };
    let all = 0, yes = 0;
    for (let k = 1; k < rows.length; k++) { const a = rows[k - 1], b = rows[k]; if (a.i === b.i && a.base > b.base + 0.5 * b.fh && this.alike(a, b) && tail.test(a.text) && head.test(b.text)) { all++; if (cut(a.text, b.text)) yes++; } }
    return yes > all * 0.18 ? cut : () => false;
  },
  // 每一行所在的那一栏，左边从哪里起，右边到哪里为止：看上下几行里最宽的。双栏的页，页眉、横跨两栏的图题会伸到这一栏外面去，那时照这一栏自己的
  sides(flow) {
    const pages = new Map(), mid = (v) => v.sort((a, b) => a - b)[v.length >> 1];
    for (const r of flow) if (r.ci && !r.zone && !r.odd && !r.t) (pages.get(r.i) || pages.set(r.i, []).get(r.i)).push(r);
    // 许多行都停在同一个地方，那里就是一栏的右边；它右边还另有一栏的，才算双栏
    const cols = new Map([...pages].map(([i, rows]) => {
      const v = [...rows].sort((a, b) => b.x1 - a.x1), out = [];
      for (let a = 0; a < v.length; a++) {
        let b = a;
        while (b < v.length && v[a].x1 - v[b].x1 < 4) b++;
        if (b - a < Math.max(8, 0.12 * v.length)) continue;
        const same = v.slice(a, b), x0 = mid(same.map((r) => r.x0));
        if (v[a].x1 - x0 > 12 * v[a].fh) out.push({ x0, x1: v[a].x1 });
        while (a + 1 < v.length && v[a + 1].x1 > same[0].x1 - 30) a++;
      }
      return [i, out.reverse()];
    }));
    return (r, n) => {
      let L = r.x0, R = r.x1;
      const all = cols.get(r.i) || [], own = all.find((c, k) => r.x0 < c.x1 && r.x1 <= c.x1 + 1.5 && all.slice(k + 1).some((d) => d.x0 > c.x1 - 2)), left = Math.max(-1e9, ...all.filter((c, k) => r.x0 > c.x1 - 2 && all.slice(k + 1).some((d) => d.x0 > c.x1 - 2)).map((c) => c.x1));
      for (let k = Math.max(0, n - 6); k < Math.min(flow.length, n + 7); k++) { const q = flow[k]; if (q.i === r.i && this.alike(q, r) && q.x0 < r.x1 && q.x1 > r.x0) { if (q.x0 > left - 2) L = Math.min(L, q.x0); R = Math.max(R, q.x1); } }
      return [L, own && R > own.x1 + 2 * r.fh ? Math.max(r.x1, own.x1) : R];
    };
  },
  // 一样大的字：行首的项目符号、上标会让这一行看着不一样大，再比一比多数的字
  alike: (a, b) => Math.abs(a.fh - b.fh) < 0.06 * Math.max(a.fh, b.fh) || Math.abs(a.tall - b.tall) < 0.04 * Math.max(a.tall, b.tall),
  DEEP: /^\d{1,2}(?:\.\d{1,2}){1,3}\.?\s+\S/, // “3.2 …”“2.3.1. …”
  ON: /[,，\-–(（]$|\b(?:and|or|of|the|in|to|for|with|by|a|an|on|at|from|as|is|are|was|were|that|into|onto|between|than|their|its|our|which|whose|has|have|been|be|through|within|via)$/i, // 停在这些上，话没说完
  // 中文、日文、韩文停在助词上，或者“为了…”“随着…”起头：也没说完（“…的目的”是小标题）
  CJ_ON: /(?:(?<!目)的|[をがとの]|(?<!はじめ|おわり|終わり|終り)に|(?<!と)は|(?<!마|가|노)을|[를는은]|에서|에게|으로|하고|하여|하며|또는|되어|및|(?:대|위|관|통)한|따른|의한)$|^(?:为了|為了|由于|由於|如果|根据|根據|随着|隨著|虽然|雖然|因为|因為)[^，。]{0,24}$/,
  NUMBERED: /^\d{1,2}(?:\.\d{1,2})*[.．]?\s+\S/, LABEL: /^(?:(?:fig|figure|table|tab)\b|(?:그림|표|图|圖|図|表)\s?\d|(?:authors?|source|published|stable|doi|url|issn|journal|received|accepted|citation|e-?mail)\b)/i,
  // 扫描件：认出来的字，字号是按那一行的高矮估的，一行一个样。一栏里挨着的行有一成半以上对不上，就把和正文差不多大的都算正文的字号，断不断只看位置
  evenOut(flow) {
    const R = flow.filter((r) => r.ci && !r.odd && r.text.length > 25), mid = (f) => { const v = R.map(f).sort((a, b) => a - b); return v[v.length >> 1]; };
    let n = 0, m = 0;
    for (let k = 1; k < R.length; k++) { const a = R[k - 1], b = R[k], d = a.base - b.base; if (a.i === b.i && Math.abs(a.x0 - b.x0) < 4 && Math.abs(a.x1 - b.x1) < 6 && d > 5 && d < 20) { m++; if (!this.alike(a, b)) n++; } }
    if (m < 40 || n < 0.15 * m) return;
    const fh = mid((r) => r.fh), tall = mid((r) => r.tall);
    for (const r of flow) if (r.ci && !r.odd && r.fh > 0.5 * fh && r.fh < 1.5 * fh) Object.assign(r, { fh, tall });
  },
  // 字号对不上，可左边对齐、行距照常、上一行写满了没说完、下一行正接着它说：还是同一段。行首夹着小一号的英文、扫描件认出来的字，量出来的字号一行一个样
  runsOn(a, b, lead, R) {
    const down = a.base - b.base, by = a.x0 - b.x0, open = (t) => (t.match(/[(（[［]/g) || []).length - (t.match(/[)）\]］]/g) || []).length;
    if (a.i !== b.i || down < 0.8 * lead || down > 1.2 * lead || by < -1.5 || by > 3 * Math.min(a.fh, b.fh) || a.x1 < Math.max(R, b.end || b.x1) - 2.5 * a.fh || Math.max(a.fh, b.fh) > 1.4 * Math.min(a.fh, b.fh)) return false;
    if (/[.!?。！？．:：;；][”’"')\]]*\d{0,3}$/.test(a.text) || /^\s*(?:fig(?:ure)?s?|tables?)\b/i.test(a.text)) return false;
    return /^\p{Ll}/u.test(b.text) || (open(a.text) > 0 && /^[^()（）[\]［］]{0,200}[)）\]］]/.test(b.text) && !/^\s*[\da-zA-Z가-하]{1,2}[)）]/.test(b.text)) || (/[a-z,]$/.test(a.text) && this.ON.test(a.text));
  },
  // 两行之间，话是不是断了：字号变了、隔得开、短短一行后面起了新的一行。R 是这一栏右边到哪里；top 是这一段的头一行（这一段还没有说完过一句）
  broken(a, b, lead, R, top) {
    if (!this.alike(a, b) && !this.runsOn(a, b, lead, R)) return true;
    const down = a.base - b.base, end = /[.!?。！？．:：;；][”’"')\]]*(?:\d{0,3})$/.test(a.text);
    // 换了栏、换了页，字也不完全一样大，上一行又说完了（脚注、邮箱）：是脚注下面接着另一栏的正文，从这里断开，前面断掉的那句才找得到它
    if ((a.i !== b.i || down < -b.fh) && (a.off !== false || b.off !== false) && Math.abs(a.fh - b.fh) + Math.abs(a.tall - b.tall) > 0.04 * b.tall && (end || /[)\]\d]$|@\S+$/.test(a.text))) return true;
    if (a.i !== b.i) return /^\s*(?:fig(?:ure)?s?|tables?)\.?\s?[a-z]?\d+(?:\.\d+)*\s?[.:]/i.test(b.text) || (end ? /^\p{Ll}/u.test(b.text) && /[.!?][”’"')\]]*$/.test(a.text) && !this.ABBR.test(a.text.trim()) : a.x1 < R - 2.5 * a.fh || /^[“"(]?\p{Lu}/u.test(b.text)); // 换了页，话没说完，下一页却另起了一句（或者说完了，下一页却小写起头）：先断开，再找它真正的后半句
    if (/^\s*[•▪■●○◦]/.test(b.text)) return true;
    // 图题自成一段：“그림 2. …”起头的行；韩文图题下面跟着的“Fig. 2. …”
    if (/^\s*[<〈《【[(（]?\s?(?:그림|표|사진|圖|图|図|表)\s?\d{1,3}(?:[-–]\d{1,3})?\s?(?:[.．](?!\d)|[:：]|$)/.test(b.text) || (/^\s*(?:fig(?:ure)?|tab(?:le)?)\b\.?\s?\d{1,3}(?:[-–]\d{1,3})?\s?(?:[.:](?!\d)|$)/i.test(b.text) && /^\s*[<〈《【[(（]?\s?(?:그림|표|사진|圖|图|図|表)\s?\d/.test((top || a).text))) return true;
    if (Math.abs(down) > 1.45 * lead && down < 400 && Math.min(a.x1, b.x1) > Math.max(a.x0, b.x0)) return true; // 在同一栏里往上跑的，是另外一处
    const short = a.x1 < R - 2 * a.fh;
    // 大字的标题分成两三行，左边对齐或者居中：还是一个标题
    if (a.big && b.big && !end && top && /\p{L}{2}/u.test(a.text) && (Math.abs(a.from - b.from) < 3 * a.fh || Math.abs(a.from + a.end - b.from - b.end) < 3 * a.fh)) return down > 0 && (this.LABEL.test(b.text) || (this.NUMBERED.test(b.text) && (short || this.NUMBERED.test(top.text))));
    // “3.2 小节名”后面缩进着起了一段，或者小节名没写满、下面大写开头写满一行（一句说完了）：小节名到这里为止。下面那行也短，是小节名的后半截
    if (!end && down > 0 && this.DEEP.test((top || a).text) && (b.tip || (short && /^\p{Lu}/u.test(b.text))) && (b.end > R - 2.5 * b.fh || /[.!?。．:：]$/.test(b.text)) && !this.ON.test(a.text)) return true;
    // 下面那行的头一个词要是放得下，标题就不会在这里换行：那是另起的正文
    const word = b.text.trim().split(/\s/)[0].length + 1, fits = a.x1 + (word * (b.x1 - b.x0)) / Math.max(1, b.text.length) < R;
    const headed = !b.tip && a.x1 - a.from > 0.5 * (R - a.from) && b.end < R - 2.5 * b.fh && !/[.!?。．:：]$/.test(b.text); // 为了两行一样长，提前换行的
    if (!end && down > 0 && short && (!fits || headed) && this.DEEP.test((top || a).text) && /^\p{Lu}/u.test(b.text) && b.x0 > a.from - 1) return false;
    // 小标题常常和正文一样大：短、没有句号，下一行大写开头
    // 韩文、中文没有大写：下一行比它长出一截才算（表格一格里的几行差不多宽）
    return !end && down > 0 && a.x1 < R - 0.2 * (R - a.x0 + 1) - 2 * a.fh && ((/^[\p{Lu}\d“"(①-⑳㉠-㉻]/u.test(b.text) && !/^\(\p{Ll}{3,}/u.test(b.text)) || (a.x1 < (b.end || b.x1) - 2 * a.fh && a.x1 < R - 0.2 * (R - (a.from ?? a.x0)) - 2 * a.fh && /^[\u3040-\u30ff\u2e80-\u9fff\uac00-\ud7af‘「『<〈]/.test(b.text) && !this.CJ_ON.test(a.text))) && !this.ON.test(a.text);
  },

  // 有的 PDF 一个词存一截（两端对齐的韩文论文、有的预印本）：先拼回整行。每个词各算一行的话，看不出一行到哪里为止，
  // 常用的词碰巧在好几页的同一个高度上，还会被当成页眉丢掉
  wholeLines(flow) {
    const sets = [], CJ = /[\u2e80-\u9fff\uff01-\uff0f\uff1a-\uff1f]/, gap = (q, r) => (r.x0 - q.x1) / r.fh;
    // “…, ηp”后面的“² = .734, and …”：头一个字是上标、下标，这一截就单成了一行。字的大小、高低都照前面那一截算
    const nick = (q, r) => (/\p{Ll}{4}/u.test(r.text) || /^\S{1,3}\s?\S?\s?[=<>≤≥]/.test(r.text) || /\d[.:]\d{2,}\s?[,)]/.test(r.text)) && q.fh > 1.2 * r.fh && r.tall > 1.3 * r.fh && r.tall > 0.8 * q.tall && Math.abs(q.base - r.base) < 0.6 * q.fh && r.x0 > q.x1 - 0.7 * q.fh && r.x0 < q.x1 + 0.4 * q.fh;
    for (const r of flow) {
      const g = sets.at(-1), q = g?.at(-1);
      const line = q && q.ci && r.ci && !q.t && !r.t && q.i === r.i && !q.zone === !r.zone && !q.odd === !r.odd;
      if (line && Math.abs(q.base - r.base) < 0.2 * r.fh && gap(q, r) > -0.15 && gap(q, r) < 9 && this.alike(q, r)) g.push(r); else if (line && nick(q, r)) g.push({ ...r, base: q.base, fh: q.fh }); else sets.push([r]);
    }
    if (sets.length === flow.length) return;
    const most = (g, k) => { const m = new Map(); for (const r of g) m.set(r[k], (m.get(r[k]) || 0) + r.text.length); return [...m].sort((a, b) => b[1] - a[1])[0][0]; }, all = (g) => g.map((r) => r.text).join("");
    // 词少、拉得很开的一行：上面或下面有一行正文和它左右都一样齐，就是一整行，不是表里的几格
    // 邻行在这几处空当上得有字：左右两栏并排的两行，空当是对着的
    const even = (g, n) => n && n[0].ci && n[0].i === g[0].i && this.alike(n[0], g[0]) && Math.abs(n[0].base - g[0].base) < 3 * g[0].fh && Math.abs(n[0].x0 - g[0].x0) < 1.5 && Math.abs(n.at(-1).x1 - g.at(-1).x1) < 1.5 && all(n).length > 12 && g.every((r, k) => { const mid = k && (g[k - 1].x1 + r.x0) / 2; return !k || gap(g[k - 1], r) < 1.5 || n.some((x) => x.x0 - 0.7 * x.fh < mid && mid < x.x1 + 0.7 * x.fh); });
    const whole = sets.flatMap((g, k) => {
      if (g.length < 2 || !g.some((r, n) => n && gap(g[n - 1], r) >= 1.5) || ((all(g).match(/\p{L}/gu) || []).length > 0.4 * all(g).replace(/\s/g, "").length && (even(g, sets[k - 1]) || even(g, sets[k + 1])))) return [g];
      const out = [[g[0]]];
      for (let n = 1; n < g.length; n++) if (gap(g[n - 1], g[n]) < 1.5) out.at(-1).push(g[n]); else out.push([g[n]]);
      return out;
    });
    flow.length = 0;
    for (const g of whole) {
      if (g.length > 1) {
        let { text, ci } = g[0];
        for (let n = 1; n < g.length; n++) {
          const r = g[n], on = gap(g[n - 1], r) < 0.08 || (CJ.test(text.at(-1)) && CJ.test(r.text[0])) || /\s$/.test(text) || /^\s/.test(r.text);
          text += (on ? "" : " ") + r.text;
          ci = [...ci, ...(on ? [] : [-1]), ...r.ci];
        }
        Object.assign(g[0], { text, ci, x1: g.at(-1).x1, fh: most(g, "fh"), tall: most(g, "tall") });
      }
      flow.push(g[0]);
    }
  },
  /* 表框得比实际宽的时候（多半是拿不准的 t.loose），上下、旁边的正文也在里面：给模型看，多一点没关系；念的时候，正文得留下来。
     正文的样子：一串行距正常的行，字和全篇的正文一样大，从这一栏的左边起（段首可以缩进），至少有一行写满到右边，同一行里没有别的格子，读起来是话。
     跟着它留下的：绕着图排的窄行、上面的小节名、单独一句的短段 */
  freeBody(flow) {
    const held = (r) => !!r.t && !!r.ci;
    if (!flow.some(held)) return;
    // 每页同一个地方都印着的同一行字（水印、网址）不算
    const seen = new Map(), spot = (r) => [r.text, Math.round(r.base / 2), Math.round(r.x0 / 2)].join("@"); for (const r of flow) if (r.ci && r.text.length > 7) (seen.get(spot(r)) || seen.set(spot(r), new Set()).get(spot(r))).add(r.i);
    const W = flow.filter((r) => r.ci && (!r.zone || held(r)) && !r.odd && !(seen.get(spot(r))?.size > 2)).map((r) => ({ ...r, t: null, in: held(r), from: r.t }));
    this.wholeLines(W);
    // 认准了的表，表题有好几行的，后几行也是表题（拿不准的表，表题里混着正文，不能这么认）
    const bare = (t) => String(t || "").replace(/\s+/g, ""); for (const l of W) if (l.from?.sure) l.topic = bare(l.text).length > 5 && bare(l.from.caption).includes(bare(l.text));
    const most = (list, key, n = () => 1) => { const m = new Map(); for (const x of list) m.set(key(x), (m.get(key(x)) || 0) + n(x)); return [...m].sort((a, b) => b[1] - a[1]); };
    const size = (most(W.filter((l) => !l.in && !l.zone), (l) => Math.round(l.fh * 20), (l) => l.text.length)[0]?.[0] || 0) / 20, same = (l) => Math.abs(l.fh - size) < 0.012 * size, out = W.filter((l) => !l.in && same(l) && l.text.length > 12);
    // 正文的几栏，看表外面的行：左边对得齐、行数多的才算。每段第一行缩进去的，不另算一栏
    const cols = [], left = most(out, (l) => Math.round(l.x0));
    for (const [x, n] of left) {
      if (n < 5 || n < 0.25 * left[0][1]) break;
      if (cols.some((c) => Math.abs(c.x0 - x) < 2 || (x > c.x0 && x - c.x0 < 4.5 * size && n < 0.6 * c.n))) continue;
      const on = out.filter((l) => Math.abs(l.x0 - x) < 1.5), end = on.map((l) => l.x1).sort((a, b) => a - b);
      cols.push({ n, x0: on.reduce((sum, l) => sum + l.x0, 0) / on.length, x1: end[Math.floor(end.length * 0.9)] });
    }
    if (!cols.length) return;
    const step = (list) => most(list.flatMap((l, k) => { const q = list[k - 1], d = q && q.i === l.i && Math.abs(q.x0 - l.x0) < 1.5 ? q.base - l.base : 0; return d > 0.9 * size && d < 3 * size ? [Math.round(d * 4) / 4] : []; }), (d) => d)[0]?.[0], lead = step(out) || 1.5 * size;
    const TALK = /(?<=[가-힣”’"')\]」』])\s?(?:[은는을를에의이가와과로도]|으로|에서|에게|부터|까지)(?=[\s.,)]|$)|[가-힣](?:[한할된될인및]|하[고며여]|되[고며어]|있다|위해|통해)(?=[\s.,)]|$)|[다요음함됨까](?=[.?!])|(?<!\p{L})(?:the|and|of|to|in|is|are|was|were|that|for|with|as|by|we|this|on|from|be|or|an?)(?!\p{L})|[\u4e00-\u9fff][，。、的了在是和与为]|[はがをにのでと](?=[\u3040-\u9fff、。])/giu, talk = (l) => (l.text.match(TALK) || []).length;
    const NOT = /^\s*(?:\*|※|[<〈《【[(（]?\s?(?:그림|표|사진|[圖图図表]|table|fig)\.?\s?\d|(?:주|注|註|자료|출처|note)s?\s?[:：)）.])/i, HEAD = /^\s*(?:[(（]?\d{1,2}[)）]|[가-하][.)]|[①-⑳]|제\s?\d+\s?[장절])\s*\p{L}/u, CELL = /(?:^|\s)[-–−]?\d*[.,]\d+\s?(?:%|\*{1,3})?$/, END = /[.。．!?！？][”’"')）\]」』]?\s?(?:\d{1,2}[)）])?$/;
    // “Table 8은 …”“<표 20>과 같이 …”“Table 2 shows …”：说到一张表的正文，不是表题
    const SAID = /^\s*[<〈《【[(（]?\s?(?:그림|표|사진|table|fig(?:ure)?)\.?\s?\d+(?:[-–.]\d+)*\s?[>〉》】\])）]?\s?(?:은|는|이|가|을|를|과|와|에|의|로|에서|처럼|참[고조])(?=[\s,])|^\s*(?:table|fig(?:ure|s)?)\.?\s?\d+(?:[a-z]|[-–.]\d+)*\)?[,;]?\s(?:shows?|presents?|lists?|gives?|reports?|summari[sz]es|illustrates?|provides?|displays?|indicates?|and|is|was|are|were|we)(?!\p{L})|^\s*[表图圖図]\s?\d+\s?(?:中|显示|列出|给出|所示|表明|充分|は|に|の|を|から)/iu;
    const pages = new Map(), free = new Set(); for (const l of W) (pages.get(l.i) || pages.set(l.i, []).get(l.i)).push(l);
    for (const [, L] of pages) {
      if (!L.some((l) => l.in)) continue;
      const alone = (l, x0, x1) => !L.some((o) => o !== l && o.fh > 0.8 * l.fh && Math.abs(o.base - l.base) < 0.5 * l.fh && o.x0 < x1 && o.x1 > x0), no = (l) => l.topic || ((NOT.test(l.text) || this.LABEL.test(l.text)) && !SAID.test(l.text)), below = (a, b, n) => a.base - b.base > 0.5 * lead && a.base - b.base < n * lead; // b 在 a 下面，隔着不到 n 行
      for (const c of cols) {
        const near = (l) => l.x0 < c.x1 && l.x1 > c.x0, room = L.filter((l) => l.x0 > c.x0 - 2 * l.fh && l.x1 < c.x1 + 2.5 * l.fh); if (!room.some((l) => l.in)) continue;
        const wide = (l) => Math.abs(l.x1 - c.x1) < 2.5 * l.fh && l.text.length > 12, head = (l) => l.text.length < 60 && (this.NUMBERED.test(l.text) || HEAD.test(l.text) || l.fh > 1.04 * size), body = new Map(); // body：正文的行 → 它从哪里起
        const line = room.filter((l) => same(l) && l.x0 > c.x0 - 0.6 * l.fh && l.x0 < c.x0 + (wide(l) ? 4.5 : 3.5) * l.fh && alone(l, c.x0, c.x1)).sort((a, b) => b.base - a.base);
        for (let i = 0; i < line.length; ) {
          if (no(line[i])) { i++; continue; }
          // 像表题的一行，只有上一行没说完、写满了、紧挨着的时候，才是正文的下半句
          let j = i + 1; while (j < line.length && below(line[j - 1], line[j], 1.3) && (!no(line[j]) || (Math.abs(line[j].x0 - c.x0) < 1.5 && Math.abs(line[j - 1].x1 - c.x1) < 1.5 && !END.test(line[j - 1].text) && below(line[j - 1], line[j], 1.15)))) j++;
          const run = line.slice(i, j), n = run.reduce((sum, l) => sum + talk(l), 0); i = j;
          if (run.length > 1 && run.some(wide) && n > 1 && n >= 0.5 * run.length && run.filter((l) => CELL.test(l.text) || /^[A-Z]{1,3}-?\d{1,2}[.):]?\s/.test(l.text)).length < 0.3 * run.length
            && run.filter((l, k) => l.x1 < c.x1 - 8 * l.fh && !END.test(l.text) && !head(l) && ![run[k - 1], run[k + 1]].some((o) => o && Math.abs(o.x1 - l.x1) < 1.5)).length <= Math.max(1, 0.2 * run.length)) for (const l of run) body.set(l, c.x0); // 没写满、没说完、右边又不齐的行多了，是一格一格的
        }
        // 一栏最底下写满的一行（话没说完，下一页接着）、最顶上接着上一页说完的一行
        const peer = L.filter((o) => near(o) && !o.zone && same(o) && /\p{L}/u.test(o.text));
        for (const l of line) if (l.in && !body.has(l) && !no(l) && !CELL.test(l.text) && ((Math.abs(l.x1 - c.x1) < 1.5 && talk(l) > 1 && !END.test(l.text) && !peer.some((o) => o !== l && o.base < l.base)) || (Math.abs(l.x0 - c.x0) < 1.5 && END.test(l.text) && talk(l) > 0 && !peer.some((o) => o !== l && o.base > l.base)))) body.set(l, c.x0);
        // l 和正文的一行 b 之间没有剩下别的东西
        const clear = (l, b) => { const hi = Math.max(l.base, b.base) - 0.35 * size, lo = Math.min(l.base, b.base) + 0.35 * size; return !L.some((o) => o !== l && !body.has(o) && o.base < hi && o.base > lo && near(o)); };
        for (let more = body.size > 0; more; ) {
          more = false;
          for (const l of room) {
            if (body.has(l) || no(l)) continue;
            const up = [...body].find(([b]) => below(b, l, 1.3)); let to = null;
            // 左边有图，正文绕着排：一直写到这一栏的右边，紧接在正文下面
            if (up && same(l) && up[0].base - l.base < 1.15 * lead && l.text.length > 4 && (Math.abs(l.x0 - up[1]) < 1.5 && up[1] > c.x0 + 1.5 ? alone(l, up[1], c.x1) : Math.abs(l.x1 - c.x1) < 1.5 && l.x1 - l.x0 > 8 * l.fh && l.x0 > c.x0 + 3.5 * l.fh && alone(l, up[1] > c.x0 + 1.5 ? up[1] : c.x0, c.x1))) to = up[1] > c.x0 + 1.5 ? up[1] : l.x0;
            // 小节名、单独一句的短段：上面或者下面就是正文
            else if (l.in && l.fh > 0.985 * size && !CELL.test(l.text) && l.x0 < c.x0 + 3.5 * l.fh && alone(l, c.x0, c.x1)) {
              const name = head(l), one = same(l) && l.x0 > c.x0 - 1.5 && l.text.length > 9 && (END.test(l.text) || Math.abs(l.x1 - c.x1) < 1.5) && talk(l) > 1;
              if ((name && [...body].some(([b]) => below(l, b, 3.2) && clear(l, b))) || (one && [...body].some(([b]) => (below(l, b, 2.6) || below(b, l, 2.6)) && clear(l, b)))) to = c.x0;
            }
            if (to != null) { body.set(l, to); more = true; }
          }
        }
        for (const [l] of body) if (l.in) for (const k of l.ci) if (k >= 0) free.add(l.i + "," + k);
      }
    }
    for (const r of flow) if (held(r) && r.ci && free.has(r.i + "," + r.ci.find((c) => c >= 0))) r.t = null;
  },
  /* ---- 整篇 → 一句一句。pages 是 RCAI.paper 的 pages，page(i) 给第 i 页的字，cuts 是不念的那几段（在各页连起来的文字里的位置）。
     回 [{ id, page, i, text, segs: [{ p, ci: [字的下标…] }], head, table }]，小标题和零碎的几个字没有 id ---- */
  // 有的 PDF 把“人、一、见”存成部首（⼈⼀⻅），把连字符存成另一个码位：看着一样，念出来不对，行尾断开的词也接不上。一个换一个，位置不动
  usual: (s) => s.replace(/[\u2010\u2011]/g, "-").replace(/[\u2e80-\u2fd5]/g, (c) => { const k = "⺠⻁⻄⻅⻆⻉⻋⻑⻓⻔⻘⻙⻚⻛⻜⻝⻢⻣⻤⻥⻦⻧⻨⻩⻫⻬⻭⻮⻯⻰⻲".indexOf(c); return k < 0 ? c.normalize("NFKC") : "民虎西见角贝车長长门青韦页风飞食马骨鬼鱼鸟卤麦黄斉齐歯齿竜龙亀"[k]; }),
  /* 离页边太近的短行，读页时一律当成页眉页脚（RCAir.page）。有的论文正文一直排到页边：和旁边的正文字号一样、行距一样、写满一行或者正好说完，
     又不是每页都印的，就是正文的头一行、末一行，要念 */
  marginLines(flow) {
    const pages = new Map(), times = new Map(), bare = (r) => r.text.replace(/\d+/g, "#").trim(), END = /[.。．!?！？][”’"')）\]」』]?\s?(?:\d{1,2}[)）])?$/;
    for (const r of flow) if (r.ci && !r.odd) { times.set(bare(r), (times.get(bare(r)) || 0) + 1); if (!r.t) (pages.get(r.i) || pages.set(r.i, []).get(r.i)).push(r); }
    // 整篇里这个字号最常见的行距：一页上只有三五行正文的时候，照它认
    const usual = new Map(), key = (r) => Math.round(r.fh * 10), often = (m) => [...m].sort((x, y) => y[1] - x[1])[0]?.[0];
    for (const [, L] of pages) L.forEach((r, n) => { const q = L[n - 1], d = q && key(q) === key(r) && Math.abs(q.x0 - r.x0) < 1.5 ? Math.round((q.base - r.base) * 2) / 2 : 0; if (d > 0.8 * r.fh && d < 3 * r.fh) { const m = usual.get(key(r)) || usual.set(key(r), new Map()).get(key(r)); m.set(d, (m.get(d) || 0) + 1); } });
    for (const [, L] of pages) {
      const like = (a, b) => Math.abs(a.fh - b.fh) < 0.02 * b.fh && a.x0 < b.x1 && a.x1 > b.x0;
      for (let more = L.some((r) => r.zone); more; ) {
        more = false;
        for (const r of L) {
          if (!r.zone || ((r.text.match(/\p{L}/gu) || []).length < 4 && !/^[^()（）]{1,24}[)）][.,;。，；]?$/.test(r.text.trim())) || times.get(bare(r)) > 1) continue;
          // 旁边那一行正文，和它所在的那一栏
          const by = (x, y) => Math.abs(x.base - r.base) - Math.abs(y.base - r.base), b = L.filter((o) => !o.zone && like(o, r) && Math.abs(o.base - r.base) > 0.8 * r.fh).sort(by)[0]; if (!b) continue;
          // 上面那行前半截是小一号的斜体（“Objective 1: … A semi-”）：它没说完，这一行小写接着，行距也对，就认
          const c = L.filter((o) => !o.zone && o.base > r.base && Math.abs(o.fh - r.fh) < 0.13 * r.fh && o.x0 < r.x1 && o.x1 > r.x0).sort(by)[0], far = often(usual.get(key(r)) || []);
          if (c && c !== b && c.base < b.base && far && Math.abs(c.base - r.base - far) < 0.12 * far && !END.test(c.text) && /^\p{Ll}{2}/u.test(r.text)) { r.zone = false; more = true; continue; }
          const col = L.filter((o) => !o.zone && like(o, b) && Math.abs(o.x0 - b.x0) < 5 * b.fh).sort((x, y) => y.base - x.base), steps = new Map();
          col.forEach((o, k) => { const d = k ? Math.round((col[k - 1].base - o.base) * 2) / 2 : 0; if (d > 0.8 * o.fh && d < 3 * o.fh) steps.set(d, (steps.get(d) || 0) + 1); });
          const ends = col.map((o) => o.x1).sort((x, y) => x - y), right = ends[Math.floor(ends.length * 0.8)], left = Math.min(...col.map((o) => o.x0));
          if (r.x0 < left - 1.5 || r.x0 > left + 5 * r.fh) continue;
          const [up, low] = r.base > b.base ? [r, b] : [b, r], next = [col.length > 3 && often(steps), often(usual.get(key(r)) || [])].some((d) => d && Math.abs(up.base - low.base - d) < 0.12 * d), small = /^[“‘"'(]?(?!doi|https?:|www\.)\p{Ll}/u;
          // 右边不对齐的英文，写不满也认：上一行没说完，下一行小写接着。页顶单独一行，小写开头、说完了的，是上一页那一句的尾巴
          if ((r.text.match(/\p{L}/gu) || []).length < 4 ? next && low === r && Math.abs(r.x0 - left) < 1.5 && /[(（][^()（）]*$/.test(up.text) : next ? Math.abs(r.x1 - right) < 2 * r.fh || (END.test(r.text) && r.x1 < right) || (!END.test(up.text) && small.test(low.text)) : up === r && small.test(r.text) && END.test(r.text) && Math.abs(r.x0 - left) < 1.5) { r.zone = false; more = true; }
        }
      }
    }
    // 页底最后一行，上面隔着小标题，行距对不上；可它没说完，右边那一栏（没有右栏就是下一页）的头一行正文小写接着：也是正文
    const lead = (list) => { const m = Math.min(...list.map((o) => o.x0)); return list.filter((o) => o.x0 < m + 5 * o.fh).sort((x, y) => y.base - x.base)[0]; };
    for (const [i, L] of pages) for (const r of L) {
      if (!r.zone || times.get(bare(r)) > 1 || END.test(r.text) || (r.text.match(/(?<!\p{L})\p{Ll}{2,}/gu) || []).length < 3 || /https?:|\bdoi\b|©|\b(?:vol|journal|proceedings)\b/i.test(r.text)) continue;
      const same = (o) => !o.zone && Math.abs(o.fh - r.fh) < 0.02 * r.fh, near = L.filter((o) => same(o) && o.x0 < r.x1 && o.x1 > r.x0);
      if (!near.length || near.some((o) => o.base < r.base) || Math.min(...near.map((o) => o.base)) - r.base > 4 * r.fh) continue;
      const beside = L.filter((o) => same(o) && o.x0 > r.x1 - 1), next = lead(beside.length ? beside : (pages.get(i + 1) || []).filter(same));
      if (next && /^\p{Ll}{2}/u.test(next.text) && (/\p{L}$|[,-]$/u.test(r.text.trim()))) r.zone = false;
    }
  },
  // 有的 PDF 把右栏存在左栏前面：照先左后右排回来。好几页都这样才算；只有一页的，要右栏的头一行接得上左栏的末一行。
  // refs：左栏里已经到了参考文献的那几页，右栏整个都是参考文献
  leftFirst(flow, refs) {
    const pages = new Map(), far = (v, f) => v.reduce((m, n) => f(m, flow[n].base), flow[v[0]].base);
    flow.forEach((r, n) => { if (r.ci && !r.zone && !r.odd && !r.t && (!r.off || refs.has(r.i)) && r.text.length > 2) (pages.get(r.i) || pages.set(r.i, []).get(r.i)).push(n); });
    const swap = (body, least) => {
      if (body.length < 2 * least) return null;
      const x0 = Math.min(...body.map((n) => flow[n].x0)), mid = (x0 + Math.max(...body.map((n) => flow[n].x1))) / 2, runs = [];
      for (const n of body) { const r = flow[n], side = r.x0 > mid - r.fh ? "R" : r.x1 < mid + r.fh ? "L" : "W"; if (runs.at(-1)?.side === side) runs.at(-1).at.push(n); else runs.push({ side, at: [n] }); }
      const big = runs.filter((q) => q.at.length >= least), [r, l] = big;
      if (r?.side !== "R" || l?.side !== "L" || runs.slice(runs.indexOf(r), runs.indexOf(l)).some((q) => q.side === "W")) return null;
      let z = runs.indexOf(l);
      for (let k = z + 1; k < runs.length && runs[k].side !== "W" && !(runs[k].side === "R" && runs[k].at.length >= least); k++) if (runs[k].side === "L") z = k;
      // 左栏正文上面的小节名（字比正文大，不在 body 里）跟着左栏走
      let to = l.at[0];
      while (to - 1 > r.at.at(-1) && flow[to - 1].ci && !flow[to - 1].t && !flow[to - 1].zone && flow[to - 1].x1 < mid + flow[to - 1].fh && flow[to - 1].base > flow[to].base) to--;
      return { from: r.at[0], to, end: runs[z].at.at(-1), r: r.at, l: l.at, tail: runs[z].at.at(-1) };
    };
    const goes = ({ r, tail }) => { const a = flow[tail], b = flow[r[0]]; return !/[.!?。！？．:：][”’"')\]\d]*$/.test(a.text) && (/^\p{Ll}/u.test(b.text) || (/[\p{Script=Han}\p{Script=Hangul}]$/u.test(a.text) && /^[\p{Script=Han}\p{Script=Hangul}]/u.test(b.text) && b.x0 < flow[r[1]].x0 + 0.6 * b.fh)); };
    const sure = [...pages].map(([i, body]) => [i, swap(body, 8)]).filter(([, w]) => w && far(w.l, Math.max) > far(w.r, Math.min) && far(w.r, Math.max) > far(w.l, Math.min));
    if (!sure.some(([, w]) => goes(w))) return;
    const todo = sure.filter(([, w]) => goes(w)).length > 1 ? [...pages].map(([, body]) => swap(body, 4)).filter(Boolean) : sure.map(([, w]) => w).filter(goes);
    for (const w of todo) { const right = flow.slice(w.from, w.to); if (refs.has(right[0].i)) for (const r of right) r.odd = true; flow.splice(w.from, w.end + 1 - w.from, ...flow.slice(w.to, w.end + 1), ...right); }
  },
  NAME: /^\s*(?:(?:Abstract|ABSTRACT|A\s?B\s?S\s?T\s?R\s?A\s?C\s?T)|(?:국문\s?)?초\s?록|국문\s?요약|(?:中文|内容)?摘\s?要)\s*[:：.]?\s*$/, // 单独一行的“摘要”：不和上面的作者单位、下面的正文连
  /* 有的 PDF 先存正文，再存这一页顶上的题目和摘要（韩国几种学会论文集、SAGE、施普林格都有这样的）：
     摘要排在引言上面、却存在引言后面，照版面把上面这一块挪到前面。右边那一栏存在最前头的，也放回左边那一栏后面 */
  topFirst(flow, pages) {
    const abs = /^[［【\[]?\s*(?:(?:Abstract|ABSTRACT|[aA]\s[bB]\s[sS]\s[tT]\s[rR]\s[aA]\s[cC]\s[tT])(?:\s*[:：.–—-]|\s*$|\s+(?=[^\p{Ll}\s]))|(?:(?:中文|内容)?摘\s*要|(?:국문\s*)?(?:초\s*록|요\s*약))(?:\s|[:：.–—\]］】-]|$))/u, intro = /^(?:[1１ⅠI][.．]?\s*)?(?:서\s*론|머리말|introduction|はじめに|引\s*言|[绪緒]\s*[论論]|前\s*言)$|^[1１][.．]?\s+[\p{Script=Han}\p{Script=Hangul}][\p{Script=Han}\p{Script=Hangul}\s·、]{1,24}$/iu;
    for (const p of pages.slice(0, 3).map((x) => x.i)) {
      const s = flow.findIndex((r) => r.i === p), L = flow.filter((r) => r.i === p), text = (r) => r.ci && !r.zone && !r.t ? r.text.trim() : "";
      const row = (k) => { let t = text(L[k]); for (let n = k + 1; t && n < k + 6 && L[n]?.ci && !L[n].t && Math.abs(L[n].base - L[k].base) < 0.2 * L[k].fh && L[n].x0 > L[n - 1].x1 - 1; n++) t += " " + L[n].text.trim(); return t; }; // “1. 서”“론”分成了两截
      let a = L.findIndex((r, k) => intro.test(row(k)));
      if (a < 0) { // 引言没写名字的（SAGE 的几种期刊）：存在摘要前头、和摘要一样大的连着四行长正文，整段排在摘要下面
        const m = L.findIndex((r) => this.NAME.test(text(r))), q = L[m + 1];
        let z = m;
        while (m > 3 && L[z + 1]?.ci && L[z + 1].base < L[z].base + 0.1 * L[z].fh && L[z].base - L[z + 1].base < 3 * L[z].fh) z++;
        const prose = (r) => r.ci && !r.zone && !r.t && r.text.length > 44 && r.base < L[z].base && Math.abs(r.fh - q.fh) < 0.05 * q.fh;
        if (z > m + 2) a = L.findIndex((r, k) => k + 3 < m && L.slice(k, k + 4).every(prose));
      }
      const b = a < 0 ? -1 : L.findIndex((r, k) => k > a && abs.test(row(k)) && r.base > L[a].base + L[a].fh);
      if (b < 0) continue;
      const tongue = (t) => (/^a/i.test(t) ? "en" : /^(?:中文|内容)?摘/.test(t) ? "zh" : "ko"), had = L.slice(0, a).map((r, k) => row(k)).filter((t) => abs.test(t)), name = row(b);
      if (had.length && (had.some((t) => tongue(t) === tongue(name)) || !/^(?:a\s*b\s*s\s*t\s*r\s*a\s*c\s*t|(?:中文|内容)?摘\s*要|(?:국문\s*)?(?:초\s*록|요\s*약))\s*(?:[:：.–—-]|$)/i.test(name))) continue; // 引言前面已经有摘要了；另一种语言的那一份照样挪上来
      let c = b;
      while (L[c + 1]?.ci && L[c + 1].base < L[c].base + 0.1 * L[c].fh && L[c].base - L[c + 1].base < 3 * L[c].fh && L[c + 1].base > L[a].base + L[a].fh) c++;
      const under = (r) => !!r.ci && r.base < L[c].base, size = (list) => list.reduce((n, r) => n + (r.zone ? 0 : r.text.length), 0);
      if (size(L.slice(c + 1).filter((r) => under(r) && r.base > L[a].base * 0.35)) > 900) continue; // 摘要后面还有一大段正文：不是这种排法
      const edge = Math.max(...L.slice(a, b).filter((r) => under(r) && Math.abs(r.x0 - L[a].x0) < 2 * L[a].fh).map((r) => r.x1)), far = (r, k) => k < a && under(r) && !r.zone && r.x0 > edge - r.fh;
      const back = (r, k) => (k >= a && k < b && (!r.ci || under(r))) || far(r, k), body = L.slice(a, b).filter((x) => x.ci && !x.zone && under(x)), own = (r, k) => { if (k <= c || !under(r) || r.zone || r.off) return false; const over = body.filter((x) => x.x0 < r.x1 && x.x1 > r.x0); return over.length > 0 && over.every((x) => x.base > r.base); }; // own：存在摘要后面、接着引言往下念的正文
      flow.splice(s, L.length, ...L.filter((r, k) => !back(r, k) && !own(r, k)), ...L.slice(a, b).filter((r, k) => back(r, k + a)), ...L.filter(own), ...L.slice(0, a).filter(far));
    }
  },
  units(pages, page, cuts = [], tables = () => []) {
    const flow = [], fix = this.oldSigns(pages.map((p) => p.text).join("\n"));
    let at = 0;
    for (const pg of pages) {
      const P = page(pg.i), lines = pg.text.split("\n"), rows = P ? this.rows(P) : [], hold = new Map();
      // 一张表算一句：整张给模型看，念到它时整张框起来
      if (P) for (const t of pg.tables || tables(P)) { const on = t.sure ? t.lines : t.loose ? [...new Set([...t.loose.lines, t.lines[0]])] : t.plain ? t.lines : []; if (on.length > 1) for (const k of on) if (!hold.has(k)) hold.set(k, t); }
      lines.forEach((text, n) => {
        const from = at, r = rows[n], same = r && r.text === text;
        at += text.length + 1;
        let a = 0, b = text.length;
        for (const [x, y] of cuts) if (y > from && x < from + text.length) { if (x > from) b = Math.min(b, x - from); else a = Math.max(a, y - from); }
        if (a >= b || !text.trim()) return;
        const o = same ? { ...r, text: text.slice(a, b), ci: r.ci.slice(a, b) } : { text: text.slice(a, b), ci: null, k: -1, x0: 0, x1: 0, base: 0, fh: 0, zone: false, odd: false };
        o.text = this.usual(o.text);
        if (fix) o.text = o.text.replace(/(?<=^|\s)\x0f(?=\s|$)/g, "•"); // 行首的项目符号：断句、分段要认它
        const t = same ? hold.get(r.k) : null;
        const c = same && P.chars[r.ci[a]];
        flow.push({ ...o, i: pg.i, page: String(pg.label), t, cap: c ? c.y1 - c.y0 : 0, ...(!t && /^[\s.·‧ㆍ∙⋯…_=–—-]{10,}$/.test(o.text) ? { odd: true } : {}) }); // 一整行点或横线：是隔开上下的
      });
    }
    this.evenOut(flow);
    this.freeBody(flow);
    this.wholeLines(flow);
    this.marginLines(flow);
    // 汉字之间全是空格的（扫描件认出来的字、老学位论文）：空格去掉，念着才连得上
    const HAN = /(?<=[\p{Script=Han}，。、；：“”（）《》])\s(?=[\p{Script=Han}，。、；：“”（）《》])/gu, wide = flow.reduce((n, r) => n + (r.text.match(HAN) || []).length, 0), close2 = wide > 200 ? flow.reduce((n, r) => n + (r.text.match(/\p{Script=Han}(?=\p{Script=Han})/gu) || []).length, 0) : 0;
    const tighten = (r, re) => { const cut = new Set([...r.text.matchAll(re)].map((m) => m.index)); if (r.ci && cut.size) { r.ci = r.ci.filter((_, k) => !cut.has(k)); r.text = r.text.split("").filter((_, k) => !cut.has(k)).join(""); } };
    if (wide > 200 && wide > close2 * 0.15) for (const r of flow) tighten(r, HAN);
    // 只有这一行的字一个个拉开排（两端对齐的日文、中文）：去掉中间的空
    const CJ = "[\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}ー，。．、；：「」『』（）０-９]", apart = new RegExp(`(?<=${CJ})\\s(?=${CJ})`, "gu"), tight = new RegExp(`${CJ}(?=${CJ})`, "gu");
    for (const r of flow) { const n = (r.text.match(apart) || []).length; if (n > 5 && n > (r.text.match(tight) || []).length) tighten(r, apart); }
    // 刊名、文章名、“3 of 19”这样的一行，在好几页的同一个高度都有：不是正文
    const often = new Map(), bare = (r) => r.text.replace(/\d+/g, "#"), has = (r) => (r.text.match(/\p{L}/gu) || []).length;
    for (const r of flow) if (r.k >= 0 && r.text.length < 500 && has(r) > 1) { const k = bare(r) + "@" + Math.round(r.base / 3); (often.get(k) || often.set(k, new Map()).get(k)).set(r.i, r.text); }
    // 页眉里跟着页变的只有页码。句式一样、数不一样的正文（“‘40대’ 3.71점, ‘30대’ 3.65점”），碰巧在几页的同一个高度，留着
    for (const [k, v] of often) {
      const list = [...v], all = list.map(([, t]) => t.match(/\d+/g) || []), times = new Map();
      for (const [, t] of list) times.set(t, (times.get(t) || 0) + 1);
      const moves = (j) => { const most = list.length / (list.some(([, t]) => t.endsWith(all[0][j]) || t.startsWith(all[0][j])) ? 2 : 3); return [1, 2].some((s) => new Set(list.map(([i], n) => all[n][j] - s * i)).size <= Math.max(1, most)); };
      if (Math.max(...times.values()) < 3 && !all[0].every((x, j) => all.every((y) => y[j] === x) || moves(j))) often.delete(k);
    }
    // “9.2. 小节名 251”：章节名、章节号一章一变，可开头或末尾那个数正好是页码，好几页都在同一个高度：也是页眉
    const folio = new Map(), pageNo = (r) => (r.k < 0 || r.text.length > 160 ? [] : [/^\s*(\d{1,4})(?![\d.,]*\d|[.)）])/.exec(r.text)?.[1], /(?:^|[^\d.,])(\d{1,4})\s*$/.exec(r.text)?.[1]].filter(Boolean).map((x) => x - r.i + "@" + Math.round(r.base / 3)));
    for (const r of flow) for (const k of pageNo(r)) (folio.get(k) || folio.set(k, new Set()).get(k)).add(r.i);
    for (const r of flow) if (pageNo(r).some((k) => folio.get(k).size > 3)) r.zone = true;
    // 单独一行的页码：好几页都在同一个高度，数字跟着页走
    const no = (r) => { const m = r.k >= 0 && /^[\s–—-]*(\d{1,4})[\s–—-]*$/.exec(r.text); return m ? `№${m[1] - r.i}@${Math.round(r.base / 3)}` : ""; };
    for (const r of flow) { const k = no(r); if (k) (often.get(k) || often.set(k, new Map()).get(k)).set(r.i, r.text); }
    for (const r of flow) if (often.get(no(r))?.size > 2) r.zone = true;
    for (const r of flow) if (r.k >= 0 && !r.zone && !r.t && /^\d{1,4}$/.test(r.text.trim()) && r.text.trim() === r.page && (!flow.some((q) => q.i === r.i && q.k >= 0 && !q.zone && q.base < r.base - 1) || !flow.some((q) => q.i === r.i && q.k >= 0 && !q.zone && q.base > r.base + 1))) r.zone = true;
    const same = new Set([...often].filter(([, v]) => v.size > 2).map(([k]) => k.slice(0, k.lastIndexOf("@"))));
    for (const r of flow) if (same.has(bare(r)) && (has(r) > 11 || often.get(bare(r) + "@" + Math.round(r.base / 3))?.size > 2)) r.zone = true;
    // 只有五六页的文章，单页、双页的页眉各出现两次：同样的字在两页的同一个高度，都在那一页的最上头，又和下面的正文隔得开（或者字号不一样）。只出现一次的，和文章的题目一样
    const heads = new Map(), letters = (t) => t.replace(/[^\p{L}\p{N}]/gu, "").toLowerCase(), name = letters(flow.filter((r) => r.i === flow[0]?.i && r.fh > 13 && !r.zone).map((r) => r.text).join(""));
    for (const r of flow) if (r.k >= 0 && !r.odd && !r.zone && r.i !== flow[0].i) { const p = heads.get(r.i) || heads.set(r.i, []).get(r.i), q = p.find((g) => Math.abs(g[0].base - r.base) < 0.3 * r.tall); if (q) q.push(r); else p.push([r]); }
    for (const p of heads.values()) {
      const L = p.sort((x, y) => y[0].base - x[0].base), sizes = new Map();
      for (const g of L) for (const r of g) sizes.set(Math.round(r.tall * 10), (sizes.get(Math.round(r.tall * 10)) || 0) + r.text.length);
      const main = [...sizes].sort((x, y) => y[1] - x[1])[0]?.[0] / 10, plain = (t) => t.replace(/^\s*\d{1,4}\s|\s\d{1,4}\s*$/g, "").trim(), twice = (r) => [...(often.get(bare(r) + "@" + Math.round(r.base / 3)) || [])].filter(([, t]) => plain(t) === plain(r.text)).length > 1;
      for (let n = 0; n < Math.min(3, L.length - 1); n++) {
        const g = L[n], t = g.map((r) => r.text).join(" "), far = g[0].base - L[n + 1][0].base > 1.9 * g[0].tall, odd = Math.abs(g[0].tall - main) > 0.045 * main;
        if (g.some((r) => r.t) || has({ text: t }) < 12 || /^\s*[<〈《【[(（]?\s?(?:(?:그림|표|사진|圖|图|図|表)\s?\d|(?:fig(?:ure)?s?|tab(?:le)?s?)\b\.?\s?[a-z]?\d)/i.test(t) || !(far || odd) || !(g.every(twice) || (letters(t).length > 24 && name.includes(letters(t))))) break;
        for (const r of g) r.zone = true;
      }
    }
    for (const r of flow) if (/^\s*j\s?o\s?u\s?r\s?n\s?a\s?l\s*h\s?o\s?m\s?e\s?p\s?a\s?g\s?e\s*:/i.test(r.text)) r.zone = true; // 刊物主页那一行（字母常常一个个拉开）：不是正文，别接到正文的半句话上
    this.topFirst(flow, pages);
    // 首字下沉：大大的第一个字母自成一行，下一行就缺了头（“C”“hildbirth is…”），或者在同一行里隔着一个空（“H EMIPARETIC”）
    let words;
    const count = (w) => { if (!words) { words = new Map(); for (const p of pages) for (const [m] of p.text.matchAll(/\p{L}+/gu)) { const k = m.toLowerCase(); words.set(k, (words.get(k) || 0) + 1); } } return words.get(w.toLowerCase()) || 0; };
    // 拼起来是一个词的接上；“A common way”各是各的，中间空着；拿不准的不动。broken：没有哪个英文词这样开头（“ccording”“nstead”）
    const broken = /^(?!bl|br|ch|cl|cr|dr|dw|fl|fr|gh|gl|gn|gr|kh|kl|kn|kr|ph|pl|pn|pr|ps|rh|sc|sh|sk|sl|sm|sn|sp|sq|st|sv|sw|th|tr|ts|tw|vr|wh|wr)[b-df-hj-np-tv-xz]{2}/i;
    const drop = (L, w, line = "") => {
      if (!w || (w !== w.toLowerCase() && w !== w.toUpperCase())) return null;
      const rest = count(w) - 1, own = L === "A" || L === "I";
      const usual = own && (L === "A" ? /^(?:mong|fter|lthough|bout|bove|cross|ccording|dditional|ge?ing|ll|lso|lways|ny|pproximate|rchitect|re$|rea(?:s|$)|round|rtificial|ssess|ssist|ssociat|ttention|ugmented|utis|utonom|ctiv|dvance|dult|lzheimer|naly|nxi|ppl|nd$)/i : /^(?:mmers|mprov|ncreas|ndividual|ndoor|nformation|nterest|nterior|nternational|nclus|nteract|ntellig|ndustr|magin|mplement|nvestigat|nnovat|ntroduc|nside|nstead)/i).test(w);
      if (own && (/^(?:part|side|way|round) (?:of|to)\b/.test(line) || (!usual && (/^\p{Lu}{2,}\s\p{Ll}/u.test(line) || (w.length < 2 && !/^(?:A[mnst]|I[fnst])$/i.test(L + w)))))) return " "; // 后面自成一个词：“A DNA sample”“A p value”“A part of”
      return w.length < 2 || count(L + w) > rest || (rest < 1 && (!own || usual || broken.test(w))) ? "" : own && rest > 0 ? " " : null;
    };
    for (let n = 0; n < flow.length; n++) {
      const r = flow[n], m = r.ci && !r.t && /^(\p{Lu})(?: (\p{L}+)|$)/u.exec(r.text);
      if (m?.[2] && r.cap > 1.8 * r.tall && drop(m[1], m[2], r.text.slice(2)) === "") Object.assign(r, { text: m[1] + r.text.slice(2), ci: [r.ci[0], ...r.ci.slice(2)] });
      if (!m || m[2]) continue;
      // 紧挨在大字母右边、高低也对得上的正文，最上面那一行。PDF 里它俩不一定前后挨着
      const q = flow.slice(Math.max(0, n - 90), n + 90).filter((q) => q.ci && !q.t && q.i === r.i && q.text.length > 20 && r.tall > 1.8 * q.tall && q.x0 > r.x1 - 0.1 * r.tall && q.x0 < r.x1 + r.tall && q.base > r.base - 0.5 * q.tall && q.base < r.base + 1.2 * r.tall).sort((a, b) => b.base - a.base)[0];
      const gap = q ? drop(m[1], /^\p{L}+/u.exec(q.text)?.[0], q.text) : null;
      if (gap === null) continue;
      Object.assign(q, { text: m[1] + gap + q.text, ci: [r.ci[0], ...(gap ? [-1] : []), ...q.ci], x0: r.x0 });
      r.odd = true;
    }
    // 带连字符的词：在同一行里出现过的，换行时保留连字符
    const hyphen = new Set();
    for (const r of flow) for (const m of r.text.matchAll(/\p{L}+(?:-\p{L}+)+/gu)) hyphen.add(m[0].toLowerCase());
    // 正文的字多大：占了两成篇幅以上的字号里最大的那一种（参考文献可能比正文还长）。大字占了一成多的（扫描件、海报），不判。big 是比正文大一截的（标题），off 是和正文不一样大的（脚注、标题）
    const plain = flow.filter((r) => r.ci && !r.zone && !r.t), all = plain.reduce((n, r) => n + r.text.length, 0), most = (list, of) => { const m = new Map(); for (const r of list) { const k = Math.round(of(r) * 10); m.set(k, (m.get(k) || 0) + r.text.length); } return [...m].map(([k, n]) => [k / 10, n]); };
    const body = most(plain, (r) => r.fh).filter(([, n]) => n > 0.2 * all).sort((x, y) => y[0] - x[0])[0]?.[0];
    if (body) { const tall = most(plain.filter((r) => Math.abs(r.fh - body) < 0.06), (r) => r.tall).sort((x, y) => y[1] - x[1])[0][0], off = (x, y) => Math.abs(x - y) > 0.045 * y; for (const r of plain) { r.off = off(r.fh, body) || off(r.tall, tall); r.big = r.off && (r.fh > 1.12 * body ? r.tall > 0.95 * tall : r.tall > 1.12 * tall && r.fh > 0.95 * body); }
      // 字号和正文一样，只是夹着英文、字框高一点点的，也是正文（脚注、标题另有字号的 PDF 才这样认）
      if (plain.reduce((n, r) => n + (off(r.fh, body) ? r.text.length : 0), 0) > 0.01 * all) for (const r of plain) if (/[\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af]/.test(r.text) && Math.abs(r.fh - body) < 0.006 * body && Math.abs(r.tall - tall) < 0.12 * tall) Object.assign(r, { off: false, big: false, size: tall });
      if (plain.reduce((n, r) => n + (r.big ? r.text.length : 0), 0) > 0.12 * all) for (const r of plain) { delete r.off; delete r.big; } }
    let sum = 0;
    this.leftFirst(flow, new Set(pages.filter((p) => { const from = sum, to = (sum += p.text.length + 1) - 1; return cuts.some(([x, y]) => x > from && x < to && y >= to); }).map((p) => p.i)));
    // 每一页常见的行距，和每一行所在那一栏的右边
    const lead = new Map();
    for (let n = 1; n < flow.length; n++) { const a = flow[n - 1], b = flow[n], d = a.base - b.base; if (a.i === b.i && d > 0.8 * a.fh && d < 3 * a.fh && this.alike(a, b)) (lead.get(a.i) || lead.set(a.i, []).get(a.i)).push(d); }
    for (const [k, v] of lead) lead.set(k, v.sort((x, y) => x - y)[v.length >> 1]);
    // 一页里小字多（表、脚注）的时候，正文自己的行距更大：照正文自己的算
    // 这一页只有几行正文（别的都是表）的时候，照整篇里这个字号的行距算
    const gaps = new Map(), wide1 = new Map(), key = (r) => Math.round(r.fh * 10) + ":" + Math.round(r.tall * 10);
    for (let n = 1; n < flow.length; n++) { const a = flow[n - 1], b = flow[n], d = a.base - b.base; if (a.ci && b.ci && !a.t && !b.t && a.i === b.i && key(a) === key(b) && Math.abs(a.x0 - b.x0) < 1.5 && d > 0.8 * a.fh && d < 2.2 * a.fh) (wide1.get(key(a)) || wide1.set(key(a), []).get(key(a))).push(d); }
    const gapOf = (r) => {
      const k = r.i + ":" + key(r);
      if (!gaps.has(k)) { const v = [], w = wide1.get(key(r)) || []; for (let n = 1; n < flow.length; n++) { const a = flow[n - 1], b = flow[n], d = a.base - b.base; if (a.i === r.i && b.i === r.i && d > 0.8 * a.fh && d < 2.2 * a.fh && this.alike(a, b) && this.alike(a, r)) v.push(d); } gaps.set(k, v.length > 5 ? v.sort((x, y) => x - y)[v.length >> 1] : w.length > 30 ? w.sort((x, y) => x - y)[w.length >> 1] : 0); }
      return Math.max(gaps.get(k), lead.get(r.i) || 1.3 * r.fh, r.big ? 1.25 * r.fh : 0);
    };
    const side = this.sides(flow);
    flow.forEach((r, n) => { [r.L, r.R] = side(r, n); });
    for (let n = flow.length - 1; n >= 0; n--) { const r = flow[n], q = flow[n + 1]; r.end = q && q.i === r.i && Math.abs(q.base - r.base) < 0.2 * r.fh && q.x0 > r.x1 - 1 && q.x0 - r.x1 < 3 * r.fh ? q.end : r.x1; } // 一行字在 PDF 里常常分成几截（两端对齐的韩文）：整行到哪里为止，从哪里开始
    flow.forEach((r, n) => { const q = flow[n - 1]; r.from = q && q.i === r.i && q.end === r.end && Math.abs(q.base - r.base) < 0.2 * r.fh ? q.from : r.x0; });
    // tip：一段的头一行，缩进着，下一行又顶回去
    flow.forEach((r, n) => { const q = r.ci && r.from === r.x0 && flow.slice(n + 1, n + 5).find((q) => q.i === r.i && q.base < r.base - 0.5 * r.fh); r.tip = !!q && this.alike(q, r) && r.base - q.base < 1.45 * gapOf(r) && r.x0 - q.from > 0.6 * r.fh && r.x0 - q.from < 5 * r.fh; });

    const out = [], open = new Map(); // open：字号 → 被图表打断、还没说完的那一句
    const make = (text, map, o) => {
      const segs = [];
      for (const [p, i] of map) { if (i < 0) continue; const s = segs.at(-1); if (s?.p === p) { if (s.ci.at(-1) !== i) s.ci.push(i); } else segs.push({ p, ci: [i] }); }
      const u = { text: text.trim(), segs, i: map.find((x) => x)?.[0] ?? o.i, page: o.page, ...(o.table ? { table: o.table } : {}), ...(o.big ? { big: true } : {}), ...(o.small ? { small: true } : {}) };
      out.push(u);
      return u;
    };
    // 一段连着的行 → 一句一句
    const LOW = /^(?!o\s+\p{Lu}|\p{Ll}{1,2}\p{Lu}|[\u{1D400}-\u{1D7FF}]|a[Bb][Ss][Tt][Rr][Aa][Cc][Tt]\s*(?:[:.—–-]|\p{Lu}))[\p{Ll}&,;)]/u, STOP = /[.!?。！？．][”’"')\]\d]*$/, HANG = /(?:[,，(（&–-]|(?:^|\s)(?:and|or|of|the|in|to|for|with|by|a|an|on|at|from|as|is|are|was|were|that|which|et|al\.?))$/i, size = (run) => { const m = new Map(); for (const r of run) { const k = Math.round((r.size || r.tall) * 10); m.set(k, (m.get(k) || 0) + r.text.length); } return [...m].reduce((a, b) => (b[1] > a[1] ? b : a))[0]; };
    const hangs = (t) => HANG.test(t) && !/\p{Lu}[\p{L}.’'-]*\s[a-z]$/u.test(t); // “Kate L. Lapane a”：名字后面的单位记号，不是停在冠词上
    const KO = /[\u3040-\u30ff\u2e80-\u9fff\uac00-\ud7af]/, full = (r) => r.x1 > r.R - 1.6 * r.fh, MARK = /^\s*(?:제?\s?[\d０-９]{1,2}\s?(?:[장절](?!(?:에서|에|의|은|는|을|를|과|와|까지|부터)(?:는|도)?\s)|[.)章节節]|차시)|\(?\d{1,2}\)|(?:국\s?문|영\s?문)?\s?(?:초\s?록|요\s?약|목\s?차|차\s?례)|주제어|키워드|참\s?고\s?문\s?헌|(?:关键|關鍵)[词詞字]|参考文献|단위|자료|출처|(?:fig|table|tab|abstract|key\s?words?|source|note)(?![a-z])|第\s?[\d一二三四五六七八九十]+\s?[章节節]|[가-하][.)]|[①-⑳㉠-㉻•▪■●○◦*※]|[<〈《【\[]|(?:그림|표|圖|图|図|表|주|figures?)\s?\d)/i;
    const seam = this.seam(flow.filter((r) => r.ci && !r.zone)); // 行末断成两半的韩文词
    const last = (s) => s.endsWith("-") && /(\p{L}+)-$/u.exec(s.slice(Math.max(0, s.lastIndexOf(" "), s.length - 400))); // 只看最后一个词：一段有几千字时，从头扫一遍很慢
    const split = (a, b) => { const w = last(a), v = /^\p{Ll}+/u.exec(b); return !!w && !!v && !hyphen.has((w[1] + "-" + v[0]).toLowerCase()); };
    const beside = (a, b) => a.i === b.i && Math.abs(a.base - b.base) < 0.2 * b.fh; // 同一行里的两截：中间本来就空着
    let top = 0;
    const crown = () => { if (!top) { const m = new Map(); for (const r of flow) if (r.ci && !r.zone && !r.t && !(m.get(r.i) >= r.base)) m.set(r.i, r.base); top = [...m.values()].sort((a, b) => a - b)[m.size >> 1] || 1; } return top; }; // 这篇一栏的头一行多半在多高
    const CAPS = [/^\s*(?:fig(?:ure)?s?|tables?)\.?\s?[a-z]?\d+(?:\.\d+)*\s?[.:]/i, /^\s*(?:T\s?A\s?B\s?L\s?E|F\s?I\s?G\s?U\s?R\s?E)\s\d+\s+\p{Lu}/u], CAP = { test: (t) => CAPS.some((x) => x.test(t)) };
    // 表最下面的一行就是题注，或者是题注的第二、三行。题注在上面的，最下面是数据，它后面是正文
    // 一行字在 PDF 里可能存成几截：挨着的是一行题注，隔得远的是一行数据
    const NO = /^\s*[<〈《【\[]?\s?(?:fig(?:ure)?s?|tables?|표|그림|表|图|圖|図)\s?\.?\s?[a-z]?\d{1,2}(?:[.-]\d{1,2})?\s?[.:：>〉》】\]]?\s*$/i; // “Table 3    Visual privacy …”：表号后面空得宽
    const whole = (t, r) => { const l = t.lines.filter((x) => Math.abs(x.base - r.base) < 0.3 * r.fh).sort((a, b) => a.x0 - b.x0); return l.every((x, k) => !k || x.x0 - l[k - 1].x1 < (k < 3 && NO.test(l.slice(0, k).map((y) => y.text).join(" ")) ? 6 : 1.5) * r.fh) ? l : null; }, bareName = (s) => s.replace(/[^\p{L}\d]/gu, "").toLowerCase();
    const titled = (t, l) => {
      const name = bareName(t.table.label || "");
      for (let n = 0; l && n < 3; n++) {
        const s = l.map((x) => x.text).join(" "), r = l[0];
        if (/^\s*[<〈《【\[]?\s?(?:fig(?:ure)?s?|tables?|표|그림|表|图|圖|図)\s?\.?\s?[a-z]?\d/i.test(s) || (/\d/.test(name) && bareName(s).startsWith(name))) return true;
        const up = t.lines.filter((x) => x.base > r.base + 0.5 * r.fh && x.base < r.base + 1.6 * r.fh), q = up.length ? whole(t, up.reduce((a, b) => (b.x0 < a.x0 ? b : a))) : null;
        l = q && q.length === up.length && Math.abs(q[0].x0 - r.x0) < 1.5 ? q : null;
      }
      return false;
    };
    const dangles = (t, run) => { if (!t?.table || /^\s*(?:\d{1,2}(?:\.\d{1,2})*\.?|[IVX]{1,4}\.)\s+\p{Lu}[\p{L}\s,&:’'-]{2,70}$/u.test(run[0].text)) return false; const f = run[0], l = whole(t, t.lines.reduce((m, r) => (r.base < m.base ? r : m))), a = l?.[0]; return !!a && !(run[2]?.i === f.i && !CAP.test(l.map((x) => x.text).join(" "))) && a.i === f.i && a.base - f.base > 0.8 * f.fh && a.base - f.base < 1.5 * f.fh && Math.abs(a.x0 - f.x0) < 1.5 && !STOP.test(l.at(-1).text) && titled(t, l); };
    const close = (run, no, runs) => {
      let text = "", map = [];
      const starts = [0], first = run[0], add = (r, n) => {
        if (text) {
          const w = last(text), v = /^\p{Ll}+/u.exec(r.text);
          if (split(text, r.text)) { text = text.slice(0, -1); map.pop(); } // 换行断开的一个词
          else if (!(w && v) && !(/[\u2e80-\u9fff\uac00-\ud7af\uff01-\uff0f\uff1a-\uff1f]$/.test(text) && /^[\u2e80-\u9fff\uff01-\uff0f\uff1a-\uff1f]/.test(r.text)) && !(!beside(run[n - 1], r) && seam(text, r.text))) { text += " "; map.push([r.i, -1]); }
        }
        // 缩进，或者上一行没写满：这里另起一段
        const q = run[n - 1];
        if (q && ((q.i === r.i && q.base > r.base && r.x0 - q.x0 > 0.7 * r.fh && r.x0 - q.x0 < 5 * r.fh) || q.x1 < q.R - 2.5 * q.fh)) starts.push(text.length);
        for (let k = 0; k < r.text.length; k++) { text += r.text[k]; map.push([r.i, r.ci ? r.ci[k] : -1]); }
      };
      run.forEach(add);
      const pageAt = (k) => run.find((r) => r.i === map[k]?.[0])?.page || first.page;
      let from = 0, went = 0; // went：头一句给了前面那半句话
      // 前面有一句被图表、脚注、换页打断：这一段小写开头，或者那一句停在 and、逗号上，这里就是它的后半句
      // 换页以后字号差一点点，还是同一篇正文
      // 隔了整整一页（或几页）的，中间那几页只有图和表，没有别的正文，才还算数
      const own = size(run), fresh = (v) => first.i - v[1].i < 2 || (first.i - v[1].i < 6 && !first.off && !v[1].off && !runs.slice(v[2] + 1, no).some((q) => !q.table && q[0].i > v[1].i && q[0].i < first.i && q.length > 2 && Math.abs(size(q) - own) <= 0.045 * own && !CAP.test(q[0].text)));
      const live = [...open].filter(([k, v]) => Math.abs(k - own) <= 0.045 * own && fresh(v)).sort((a, b) => b[1][2] - a[1][2]);
      const body = (live.find(([k]) => Math.abs(k - own) < 1.5) || (/^\p{Ll}/u.test(text) && live.find(([, v]) => v[1].i === first.i - 1 && v[2] === no - 1)) || (LOW.test(text) && [...open].find(([k, v]) => typeof k === "number" && v[2] === no - 1 && Math.abs(k - own) <= 0.13 * own && full(v[1]) && (v[1].i === first.i ? v[1].base > first.base && v[1].base - first.base < 3 * first.fh && Math.abs(v[1].x0 - first.x0) < 1.5 : v[1].i === first.i - 1 && /\p{L}-$/u.test(v[0].text)))))?.[0] ?? own;
      // 图题自己断成两截的，单放一处（题 + 字号）：紧挨在它下面的一段接给它，不接给前面那半句正文
      const mine = open.get("题" + body), just = open.get("行" + body), under1 = (v, n) => v && v[1].i === first.i && v[1].base > first.base && v[1].base - first.base < n * first.fh && first.x0 < v[1].x1 && first.x1 > v[1].x0;
      const key = under1(mine, 2.2) && mine[2] === no - 1 ? "题" + body : under1(just, 9) && LOW.test(text) ? "行" + body : body;
      const got = open.get(key), [was, end, on, lone, one] = got && fresh(got) ? got : [], ends = this.ends(text), e = ends[0];
      // 表题写在表下面、占了两行，第二行没圈进表里：不是哪半句正文的后半句
      const hung = dangles(runs[no - 1], run);
      // 首页顶上的“Contents lists available at …”常常排在这一页的最后：在同一栏里往上跑的不接
      const up = end && end.i === first.i && first.base > end.base && first.x0 < end.x1 && first.x1 > end.x0;
      // 韩文、中文没有大小写可看：上一截写满了那一栏、没有句号，这一截顶格起，不像小标题、图题、脚注、列表，就是它的后半句
      // 单独一行，和下面隔得比下面自己的行距大得多：是小标题，不接
      const under = run[1] || runs[no + 1]?.[0], drop1 = one && on === no - 1 && end.i === first.i ? end.base - first.base : 0, drop2 = under && under.i === first.i ? first.base - under.base : 0;
      // 行距特别大的，下面那行自己就是一句完整的话，前面又明明没说完（停在“은”“총”上）：接
      const waits = drop1 > 2.6 * first.fh && drop1 < 4 * first.fh && STOP.test(text.slice(0, e).trim()) && (this.CJ_ON.test(was.text.trim().slice(-14)) || /\s(?:총|약|각|그|이|한|두|세|및|더|가장|모든|여러)$/.test(was.text.trim()));
      const goes = was && !up && !((drop1 > 2.6 * first.fh && !waits) || (drop2 > 0.8 * first.fh && drop1 > 1.5 * drop2)) && full(end) && KO.test(was.text.slice(-6)) && (!lone || ((was.text.match(/[\u3040-\u30ff\u2e80-\u9fff\uac00-\ud7af]/g) || []).length > 11 && (ends.length > 1 || STOP.test(text) || full(run.at(-1))))) && !MARK.test(was.text) && (run.length > 1 || STOP.test(text) || full(first)) && first.i - end.i < 2 && first.x0 < first.L + 0.6 * first.fh && /^.{0,40}[\u3040-\u30ff\u2e80-\u9fff\uac00-\ud7af]/.test(text) && !MARK.test(text);
      // 后面几段里有小写开头的，那才是它的后半句
      // 正好从另一栏、下一页的最上头接着念的（turn），后面那个小写开头的，要是接着别的半句话、接着公式（“where Q is …”），不算
      const sum = (p) => !!p && !p.table && p.length < 4 && p.every((r) => (r.text.match(/\p{Ll}{3,}\s/gu) || []).length < 2);
      const ahead = () => {
        let cut = turn && run.length > 2 && run.slice(0, -1).every(full) && !STOP.test(run.at(-1).text);
        for (let k = no + 1; k < Math.min(runs.length, no + 12); k++) {
          const q = runs[k], p = runs[k - 1];
          if (q.table || size(q) !== key || dangles(p, q)) continue;
          if (q[0].i > end.i + 1) return false;
          if (LOW.test(q[0].text) && !(turn && (cut || sum(p)))) return true;
          if (!p.table && k - 1 > no && size(p) === key && p.length > 1 && !STOP.test(p.at(-1).text)) return false;
          if (q.length > 1) cut = turn && !STOP.test(q.at(-1).text);
        }
        return false;
      };
      if (was && !goes && !up && drop1 > 2.6 * first.fh && first.x0 < end.x1 && first.x1 > end.x0 && !LOW.test(text) && KO.test(was.text.slice(-6)) && STOP.test(text.slice(0, e).trim()) && !MARK.test(text)) open.delete(key);
      // 中间只隔着那一页页底的小字（脚注、版权）、这一页顶上的图和图题，上一页写满了还没说完，这一页顶格接着：也是它的后半句
      // 同一页里从左栏的最底下到右栏的最上头，也一样
      const between = was ? runs.slice(on + 1, no) : [], flush = !!was && full(end) && first.x0 < first.L + 0.6 * first.fh && !MARK.test(text) && (run.length > 1 || STOP.test(text));
      const aside = (q) => { const r = q.table ? q.lines[0] : q[0]; return !!r && (q.table || CAP.test(r.text) || q.every((x) => /^[\d\s]{1,5}$/.test(x.text)) || (r.off && !r.big) || (!r.i && !end.i && q.length < 3 && r.base > end.base + 20 * end.fh)); };
      const like = (r, x) => r.i === x.i && r.ci && !r.zone && !r.odd && !r.t && r.x0 < x.x1 && r.x1 > x.x0 && Math.abs((r.size || r.tall) - (x.size || x.tall)) < 0.045 * x.tall && !CAP.test(r.text);
      const tip = () => !flow.some((r) => r !== first && like(r, first) && r.base > first.base + 0.5 * r.fh) && !flow.some((r) => r !== end && like(r, end) && r.base < end.base - 0.5 * r.fh);
      const turn = !!was && ((first.i === end.i + 1 && !between.length) || (flush && (first.i === end.i + 1 || (first.i === end.i && first.x0 > end.x1 - first.fh && first.base > end.base)) && between.every(aside) && tip()));
      // 英文停在半句上：下一段从数字接着（“has around｜20 million neurons”“Figure｜1.7 shows”）；括号还没关上，下一段把它关上（“(Ke et al. 2016;｜Lee 2012)”）
      const words = was ? was.text.trim() : "", near = was && !up && first.i - end.i < 2 && first.x0 < first.L + 0.6 * first.fh;
      const digit = near && /[\p{L},]$/u.test(words) && !KO.test(words.slice(-6)) && /^[$€£]?\d+(?:[.,]\d+)*\s?(?:[%°]|\p{Ll})/u.test(text) && ((full(end) && words.split(/\s+/).length > 5) || /(?:^|\s)(?:Fig(?:ure)?s?|Tables?|Sections?|Chapters?|Eq(?:uation)?s?)$/.test(words));
      const quote = near && (words.match(/“/g) || []).length > (words.match(/”/g) || []).length && /^[^“”]{0,300}”/.test(text);
      const bracket = near && [...words].reduce((n, c) => (/[(（[]/.test(c) ? n + 1 : /[)）\]]/.test(c) && n ? n - 1 : n), 0) > 0 && /^[^()（）[\]]{0,300}[)）\]]/.test(text) && !/^\s*[\da-zA-Z가-하]{1,2}[)）]/.test(text);
      // 后半句只剩括号里的统计值：“… also prolonged stays｜(p < .01, β = −0.349).”
      const stat = near && /\p{L}$/u.test(words) && /^\(\s?(?:p|M|SD|SE|t|F|r|[bB]|beta|β|χ|n|N|d|z|Z|η|OR|CI)\s?\d?\s?[=<>≤≥(]|^\(\s?\d+(?:[.,]\d+|\d{2,}|\s?%)[^()]{0,60}\)\s?(?:[.,;:]|\p{Ll})/u.test(text);
      // 从助词接着的：“… 유사도 분석, MDPREF｜를 이용한 선호도 분석을 …”
      const part = near && full(end) && /[\p{L}\p{N})\]’”'"]$/u.test(words) && [...words].reduce((n, c) => (/[(（[]/.test(c) ? n + 1 : /[)）\]]/.test(c) ? n - 1 : n), 0) <= 0 && /^(?:을|를|은|는|가|의|와|과|로|으로|에|에서|에게|까지|부터|보다|처럼|이며|이나|이라|라는|라고)\s/.test(text);
      // “Figure 6: …”是图题；“Figure 6. …”要前面停在 in、see、of 这样的词上，又正好接在它下面，或者在另一栏、下一页的最上面，才是同一句
      const label = was && /^\s*(?:fig(?:ure)?s?|tables?)\.?\s?[a-z]?\d+(?:\.\d+)*\s?([.:])/i.exec(text), flows = !!label && ((first.i === end.i && end.base > first.base && end.base - first.base < 2.2 * first.fh && first.x0 < end.x1 && first.x1 > end.x0) || first.base > crown() - 1.5 * first.fh);
      const named = !!label && (label[1] === ":" || !flows || !/(?:^|[\s(])(?:in|see|of|from|and|by|to|with|on|at|or|per|also|as|consider|using|between)$/i.test(was.text.trim()));
      // “…the aggregated violation, 𝐿 =｜𝑖 𝑤𝑖 · violation𝑖 …”：句子里的公式断成了两行
      const math = was && /[=≤≥<>+−×·][\s∑∏∫\ue000-\uf8ff]*$/.test(words) && /^[\u{1D400}-\u{1D7FF}]/u.test(text);
      const site = /^(?:https?:|www\.|doi\b)/i.test(text) && !/(?:(?<!\p{L})(?:at|from|in|on|see|via|to|under|with|and|or|is|are|the|of|link|website|address)|[:：(（\[,，、/-])$/iu.test(words); // 单独一行网址：前面那句不是停在“available at”上的，不接
      if (was && !up && !named && !hung && !site && (LOW.test(text) || math || stat || goes || bracket || quote || part || ((turn || digit || (hangs(was.text) && (run.length > 2 || /^[\u2e80-\u9fff\uac00-\ud7af]/.test(text) || STOP.test(text.slice(0, e).trim())))) && !ahead()))) {
        const rest = make(text.slice(0, e), map.slice(0, e), { page: pageAt(0), i: first.i });
        out.pop();
        was.text = split(was.text, rest.text) ? was.text.slice(0, -1) + rest.text : was.text + ((/\p{L}-$/u.test(was.text) && /^\p{Ll}/u.test(rest.text)) || part || seam(was.text, rest.text) ? "" : " ") + rest.text;
        for (const s of rest.segs) if (was.segs.at(-1)?.p === s.p) was.segs.at(-1).ci.push(...s.ci); else was.segs.push(s);
        from = went = e;
        open.delete(key);
        if (ends.length === 1 && !/[.!?。！？．:：][”’"')\]\d]*$/.test(rest.text)) open.set(key, [was, run.at(-1), no]);
      }
      const lead = first.big && run[1] && !run[1].off ? run[1] : first; // 首字放大的那一行字高算大了，看下一行
      for (const e of ends) {
        if (e <= from) continue;
        // 一直没有句号的（表、清单）：每四百来字分一段
        for (let a = from; a < e; ) {
          let b = e;
          if (e - a > 700) { b = text.lastIndexOf(" ", a + 420); if (b <= a + 100) b = a + 420; }
          const s = a + /^\s*/.exec(text.slice(a, b))[0].length;
          if (s < b) { const u = make(text.slice(s, b), map.slice(s, b), { page: pageAt(s), i: first.i, big: lead.big, small: lead.off && !lead.big }); if (a === from && starts.some((x) => x >= from - 1 && x <= s)) u.para = true; if (hung && !s) u.hung = true; if (went && from === went) u.goes = true; }
          a = b;
        }
        from = e;
      }
      const tail = out.at(-1);
      if (tail && !tail.table && from > 0 && (text.length > 60 || (text.length > 36 && !first.big && !first.off && full(run.at(-1)) && /\s\p{Ll}{2,}/u.test(text)) || (KO.test(tail.text.slice(-6)) && text.length > 16 && full(run.at(-1)) && !MARK.test(text))) && !(up && run.length < 3) && !/[.!?。！？．:：][”’"')\]\d]*$/.test(tail.text)) {
        // 最后这半句整个就是短短一行、大写开头、没停在 of 这样的词上：多半是小标题，别顶掉前面那半句正文；也可能是公式上面的一行，另放着，只给紧挨在下面的用
        // 带编号的小标题（“4.2.1. Scene graph prior learning”）没有后半句。图题没说完的也另放
        const z = run.at(-1), short = z.x1 < z.R - 0.25 * (z.R - z.L) && !hangs(tail.text.trim()), name = short && tail.text.trim() === z.text.trim() && /^\p{Lu}/u.test(tail.text);
        const title = short && tail.text.length < 110 && /^(?:\d{1,2}(?:\.\d{1,2})+\.?|\d{1,2}\.|[IVX]{1,4}\.|[A-H]\.)\s?\p{Lu}/u.test(tail.text);
        const address = /@[\w-]+(?:\.[\w-]+)+[)\]]?$/.test(tail.text) || (first.i < 2 && tail.text.length < 70 && /대학교?(?:원)?\s.{0,24}(?:학과|학부|전공|대학원|교수|과정)$/.test(tail.text)); // 作者的单位、邮箱
        const keyed = runs[no - 1]?.length === 1 && /^\s*(?:주\s?제\s?어|키\s?워\s?드|핵\s?심\s?어|중\s?심\s?어|색\s?인\s?어|key\s?words?|index terms|关键[词字]|關鍵[詞字])\s*[:：]?\s*$/i.test(runs[no - 1][0].text); // 这一串是关键词
        if (!title && !address && !keyed) open.set(CAP.test(text) ? "题" + body : name ? "行" + body : body, [tail, z, no, ends.length < 2, run.length < 2]);
      }
    };
    const runs = [];
    let run = null, high = false; // high：这一段是排在页尾、其实在页顶的
    for (let n = 0; n < flow.length; n++) {
      const r = flow[n], last = run?.at(-1);
      if (r.zone || r.odd) continue; // 页眉、页脚、竖着印的
      if (r.t) {
        const t = r.t, lines = [];
        for (let k = n; k < flow.length && k < n + 1500; k++) if (flow[k].t === t) { lines.push(flow[k]); if (k > n) flow[k] = { ...flow[k], odd: true }; }
        runs.push({ table: t, lines });
        run = null;
        continue;
      }
      if (!last || (last.i !== r.i && (high || CAP.test(run[0].text) || dangles(runs.at(-2), run))) || this.NAME.test(r.text) || this.NAME.test(last.text) || this.broken(last, r, gapOf(r), last.R, run.length < 5 && !run.some((x) => /[.!?。！？．](?:\s|$)/.test(x.text.replace(/^\s*(?:[\d.]+(?=\s)|[<〈《【[(（]?\s?(?:그림|표|사진|圖|图|図|表|fig(?:ure)?\.?|table)\s?\d{1,3}[.．]?)\s*/i, ""))) ? run[0] : null)) {
        const q = runs.at(-1)?.at?.(-1);
        high = !!q && q.i === r.i && r.base > q.base && r.x0 < q.x1 && r.x1 > q.x0;
        runs.push((run = []));
      }
      run.push(r);
    }
    runs.forEach((run, no) => {
      const t = run.table, lines = run.lines;
      if (!t) return close(run, no, runs);
      const text = t.sure && t.md ? [t.caption, t.md, t.note].filter(Boolean).join("\n") : t.loose ? [t.loose.caption || t.caption, t.loose.text].filter(Boolean).join("\n") : lines.map((x) => x.text).join("\n");
      make(text, lines.flatMap((x) => (x.ci || []).map((c) => [x.i, c])), { page: lines[0].page, i: lines[0].i, table: t.label });
    });
    // 单独一行、没有句号的多半是小标题：给模型看，不编号。图题、表题要编
    let id = 0;
    for (const u of out) {
      const n = (u.text.match(/[\p{L}\p{N}]/gu) || []).length, title = (u.text.length < 90 || (u.big && u.text.length < 500) || (u.text.length < 220 && this.DEEP.test(u.text) && !/\b(?:is|are|was|were|has|have|had|can|will|shall|should|must|we|they|it)\b/i.test(u.text))) && !/[.!?。！？．:：][”’"')\]\d,–-]*$/.test(u.text) && !/\p{Ll}{3}[.!?][”’"')\]]*\d{1,3}(?:(?:,\s?|[–-])\d{1,3})+$/u.test(u.text) && !/^(?:fig|table|图|圖|図|表|그림|표)/i.test(u.text);
      if (u.segs.length && (u.table || (n >= 24 && !title) || (n >= 8 && /[。！？．]$|[다요]\.$/.test(u.text)))) u.id = ++id;
      if (u.table) u.text = this.usual(u.text);
      if (fix) u.text = fix(u.text, !!u.table);
    }
    return Object.assign(out, { fix }); // 这篇怎么换坏字：译文插件存的原文、标进 PDF 的字也照它换
  },

  /* ---- 一块约两页，都在一句话说完的地方断开。五块一起写 ---- */
  chunks(units) {
    const out = [];
    let n = 0;
    for (const u of units) {
      const len = u.text.length;
      if (!out.length || n + len > 8200 || (n > 5600 && (u.para || !u.id))) { out.push([]); n = 0; }
      out.at(-1).push(u);
      n += len;
    }
    return out.filter((b) => b.some((u) => u.id));
  },
  // 写给模型看的原文：换页说一声，每句前面是编号，另起一段的空一行
  show(units) {
    let page = null, out = "";
    for (const u of units) {
      if (u.page !== page) { out += `${out ? "\n\n" : ""}【页码 ${u.page}】`; page = u.page; }
      out += (u.para || !u.id || u.table ? "\n\n" : "\n") + (u.id ? `[${u.id}] ` : "") + (u.table ? "【表】" : "") + u.text;
    }
    return out;
  },

  /* ---- 一句原文在 PDF 里的位置，存进笔记的样子：第几页.从第几个字起.几个字.这些字的指纹（都是三十六进制）。
     字只算字母和数字（RCAir.index）。文件换过一份、前面多了封面，按指纹还找得回来 ---- */
  B: 131,
  print(s, a = 0, n = s.length) {
    let h = 0;
    for (let k = a; k < a + n; k++) h = (Math.imul(h, this.B) + s.charCodeAt(k)) >>> 0;
    return h;
  },
  // 一句话在这一页上的几处。半句之间隔着图题、脚注的，分开记，不把中间的也圈进去。表格整张算一处
  spot(seg, ix, whole) {
    const at = (ix.at ||= ix.map.reduce((m, [, c], k) => { const e = m.get(c); if (e) e[1] = k; else m.set(c, [k, k]); return m; }, new Map())), out = [];
    for (const c of seg.ci) {
      const e = at.get(c), x = out.at(-1);
      if (!e) continue;
      if (x && (whole || (e[0] >= x.a && e[0] <= x.z + 4))) { x.a = Math.min(x.a, e[0]); x.z = Math.max(x.z, e[1]); } else out.push({ a: e[0], z: e[1] });
    }
    const big = out.filter((x) => x.z - x.a > 1); // 一两个零散的字（角标）不单独亮
    return (big.length ? big : out).map(({ a, z }) => ({ p: seg.p, a, n: z - a + 1, h: this.print(ix.s, a, z - a + 1) }));
  },
  // 几句原文 → 几处位置。挨着的并成一处；表格记一个 t，亮的时候整张框起来
  spots(units, at) {
    const out = [];
    for (const u of units) for (const g of u.segs) for (const x of this.spot(g, at(g.p), !!u.table)) {
      const last = out.at(-1);
      if (u.table) x.t = 1;
      if (last && !x.t && !last.t && last.p === x.p && last.a + last.n === x.a) Object.assign(last, { n: last.n + x.n, h: this.print(at(x.p).s, last.a, last.n + x.n) });
      else out.push(x);
    }
    return out.length ? out : null;
  },
  // 指纹对得上就是它；对不上先在这一页找，再找别的页。回 { p, a, n } 或 null
  findSpot(x, index, n) {
    const has = (p, a) => { const ix = index(p); return !!ix && a + x.n <= ix.s.length && this.print(ix.s, a, x.n) === x.h; };
    if (has(x.p, x.a)) return { p: x.p, a: x.a, n: x.n };
    let top;
    const order = [x.p, ...Array.from({ length: n * 2 }, (_, k) => x.p + (k % 2 ? -1 : 1) * ((k >> 1) + 1))].filter((p) => p >= 0 && p < n);
    for (const p of order) {
      const s = index(p)?.s || "";
      if (s.length < x.n) continue;
      if (top === undefined) { // 笔记里的长度可能写坏了，先看有没有这么长的页
        top = 1;
        for (let k = 1; k < x.n; k++) top = Math.imul(top, this.B) >>> 0;
      }
      let h = this.print(s, 0, x.n);
      for (let a = 0; ; a++) {
        if (h === x.h && this.print(s, a, x.n) === x.h) return { p, a, n: x.n };
        if (a + x.n >= s.length) break;
        h = (Math.imul((h - Math.imul(s.charCodeAt(a), top)) >>> 0, this.B) + s.charCodeAt(a + x.n)) >>> 0;
      }
    }
    return null;
  },
  // 最后一格：1 是整张表，2 是只知道大概在这儿；写进笔记的（note）还有 4：字面上很像，模型说它没有出处也不信
  code: (list, note) => list.map((x) => { const f = (x.t ? 1 : 0) + (x.r ? 2 : 0) + (note && x.k ? 4 : 0); return [x.p, x.a, x.n, x.h, ...(f ? [f] : [])].map((v) => v.toString(36)).join("."); }).join("_"),
  decode(t) {
    const list = String(t || "").replace(/^-/, "").split("_").map((x) => x.split(".").map((v) => parseInt(v, 36)));
    return list.every((x) => (x.length === 4 || x.length === 5) && x.every((v) => v >= 0)) ? list.map(([p, a, n, h, f]) => ({ p, a, n, h, ...(f & 1 ? { t: 1 } : {}), ...(f & 2 ? { r: 1 } : {}), ...(f & 4 ? { k: 1 } : {}) })) : null;
  },
  // 一段里每句中文的依据，写进这一段页码链接的 src。按句子的字认，不按顺序认：在笔记里改了、删了别的句子也不会错位
  tag(s) {
    return this.print(this.bare(s)).toString(36);
  },
  // 没有出处的也记一笔（空着），以后才分得出“本来就没有”和“这句后来改过”。同一段里一字不差的两句，读的时候按先后认。
  // 指纹后面一道横线；两道的，是还没请模型核对过的（p.ask）
  packSrc(p) {
    const tags = p.s.map((x) => this.tag(x)), twin = (t) => tags.indexOf(t) !== tags.lastIndexOf(t);
    return (p.src || []).map((x, k) => (p.s[k] && (x !== undefined || twin(tags[k])) ? tags[k] + (p.ask?.includes(k) ? "--" : "-") + (x?.length ? this.code(x, true) : "") : "")).filter(Boolean).join("~");
  },
  // 一段的出处写在页码链接里是什么样；反过来，照这一段现在的字读出来。raw：链接里原来那一串，字改了它不变，参数换了先后、换了写法也认得
  stamp(p) {
    return (p.src.some((x) => x !== undefined) ? "&src=" + this.packSrc(p) : "") + (p.fill ? "&fill=" + (p.ask?.length ? 1 : 2) : "");
  },
  unstamp(link, s) {
    const q = new URLSearchParams(link.slice(link.search(/[?&]/) + 1)), text = q.get("src"), src = this.openSrc(text, s);
    return { src, ask: this.toAsk(q, s, src), gone: this.goneSrc(text, s), fill: parseInt(q.get("fill")) || 0, raw: ["src", "fill"].map((k) => (q.has(k) ? `&${k}=${q.get(k)}` : "")).join("") };
  },
  // 链接里照先后记着的每一句：[指纹, 位置]
  srcList: (text) => String(text || "").split("~").flatMap((x) => { const k = x.indexOf("-"); return k > 0 ? [[x.slice(0, k), x.slice(k + 1)]] : []; }),
  // 两串指纹照先后对上最多的一种对法：b 的第几个是 a 的第几个，对不上的空着
  inOrder(a, b) {
    const N = a.map(() => new Array(b.length + 1).fill(0)).concat([new Array(b.length + 1).fill(0)]), out = [];
    for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) N[i][j] = a[i] === b[j] ? N[i + 1][j + 1] + 1 : Math.max(N[i + 1][j], N[i][j + 1]);
    for (let i = 0, j = 0; i < a.length && j < b.length;) if (a[i] === b[j]) out[j++] = i++; else if (N[i + 1][j] >= N[i][j + 1]) i++; else j++;
    return out;
  },
  // 每句对着链接里的哪一条，回那一条的位置（没解开的）；undefined：这句的字在这里找不到。
  // 一字不差的几句删掉过一句：照前后的句子，认留下来的是哪一句
  srcOn(text, s) {
    const was = this.srcList(text), tags = s.map((x) => this.tag(x)), by = new Map(), count = (list, t) => list.reduce((n, x) => n + (x === t), 0), old = was.map(([t]) => t);
    was.forEach(([t], i) => (by.get(t) || by.set(t, []).get(t)).push(i));
    const on = [...by].some(([t, all]) => all.length > 1 && count(tags, t) < all.length && tags.includes(t)) ? this.inOrder(old, tags) : [];
    for (const i of on) { const all = by.get(old[i]); if (all?.length > 1) all.splice(all.indexOf(i), 1); }
    return tags.map((t, k) => { const all = by.get(t); return all && was[on[k] ?? (all.length > 1 ? all.shift() : all[0])][1]; });
  },
  // 回 null：早就知道没有出处；undefined：在笔记里改过、添上的，等着重新对
  openSrc(text, s) {
    return text ? this.srcOn(text, s).map((v) => (v === undefined ? v : this.decode(v))) : s.map(() => null);
  },
  // 字改过的句子，原来的出处是哪几处：回一份单子，第几项就是第几句，认不出的空着。
  // 字没变的句子两边都有，隔出一段一段。同一段里少了几句、多了几句，数目一样才按先后认：在前面删一句、在后面添一句，不是改字
  goneSrc(text, s) {
    const was = this.srcList(text), old = was.map(([t]) => t), tags = s.map((x) => this.tag(x)), on = this.inOrder(old, tags), used = new Set(on), out = [], count = (list, t) => list.reduce((n, x) => n + (x === t), 0);
    const lost = (i) => !used.has(i) && count(old, old[i]) > count(tags, old[i]), odd = (k) => on[k] === undefined && !old.includes(tags[k]), span = (a, b, f) => Array.from({ length: Math.max(0, b - a) }, (_, n) => a + n).filter(f);
    let i = 0, k = 0;
    for (let e = 0; e <= tags.length; e++) {
      if (e < tags.length && on[e] === undefined) continue;
      const end = e < tags.length ? on[e] : was.length, A = span(i, end, lost), B = span(k, e, odd);
      if (A.length === B.length) B.forEach((j, m) => (out[j] = this.decode(was[A[m]][1]) || undefined));
      i = end + 1; k = e + 1;
    }
    return out;
  },
  // 模型抄下来的开头几个词，和编号对不对得上。对不上多半是数串了：按那几个词把编号找回来；哪里都没有，就当没有出处
  sure(ids, words, units) {
    const w = this.bare(words.replace(/【表】/g, "")).slice(0, 40), on = (k) => { const at = this.bare(units.get(k).text.slice(0, 160)).indexOf(w); return at >= 0 && at < 40; };
    if (w.length < (/[\u2e80-\u9fff\uac00-\ud7af]/.test(w) ? 3 : 6) || (ids.length && on(ids[0]))) return ids;
    const to = [...units.keys()].filter(on).sort((a, b) => Math.abs(a - ids[0]) - Math.abs(b - ids[0]))[0];
    return to === undefined ? [] : ids.length ? ids.map((k) => k + to - ids[0]).filter((k) => units.has(k)) : [to];
  },
  // “12”“12,13”“12-14”→ [12, 13, 14]，只留这一块里有的，最多四句
  ids(t, has) {
    const out = [];
    // 模型偶尔连着吐一长串数字。大到加一都不变的编号会卡住整个窗口。
    for (const m of String(t).matchAll(/(\d+)(?:\s*[-–—~～至到]\s*(\d+))?/g)) for (let a = +m[1], b = Math.min(+(m[2] || m[1]), +m[1] + 3); Number.isSafeInteger(a) && a <= b; a++) if (has(a) && !out.includes(a)) out.push(a);
    return out.slice(0, 4);
  },
});

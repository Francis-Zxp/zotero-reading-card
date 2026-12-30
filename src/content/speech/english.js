var RCEnglish = (() => {
  const east = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
  function clean(s) {
    return s.replace(/\(\s*\)|\[\s*\]/g, " ").replace(/\s+/g, " ").trim()
      .replace(/ ([,;:!?)]|\.(?!\d))/g, "$1").replace(/,+([,.;:!?])/g, "$1").replace(/[,;]+\)/g, ")").replace(/^, ?/g, "").trim();
  }

  /* 网址、DOI、邮箱念出来没有用，去掉。排版时断开的也认：“https://goo. gl/8HJfMZ”“http:// www.unity3d.com” */
  const TOP = "com|org|net|info|edu|gov|eu|io|ch|gl|se|no|de|fr|it|es|nl|ca|au|kr|jp|cn|uk|us|be|at|html?|pdf|php|jsp|aspx?";
  const BODY = "[^\\s<>（）［］「」，。、；\\u2e80-\\u9fff\\uac00-\\ud7af]", PIECE = new RegExp("^\\s((?:(?![()\\[\\]])" + BODY + ")+)", "u"), PAGE = new RegExp("^[\\w%~-]*\\.?(?:" + TOP + ")(?![\\w-])", "i");
  function unlink(text) {
    const start = new RegExp("(?:https?\\s?[:：]\\s?[/／]{1,2}\\s?(?:www\\.)?|(?<![\\w.])(?:[/／]{2}\\s?)?www\\.|(?<![\\w.])(?:doi\\s*:?\\s*)?10\\.\\d{4,9}\\/)" + BODY + "*|(?<![\\w.])[\\w.+-]+@[\\w.-]+\\.\\w+", "giu");
    let out = "", at = 0;
    for (let m; (start.lastIndex = at) >= 0 && (m = start.exec(text)); ) {
      let url = m[0], end = m.index + url.length;
      if (!/@/.test(url)) for (let k = 0; k < 7; k++) {
        const p = PIECE.exec(text.slice(end))?.[1];
        if (!p || /^(?:https?\b|www\.)/i.test(p) || /[),;\]!]$|[a-z\d]\.$/i.test(url) && !/^(?:[a-z\d -]+\.)*[a-z\d -]*\.$/i.test(url.replace(/^https?\s?[:：]\s?[/／]{1,2}\s?/i, ""))) break;
        const host = url.replace(/^(?:https?\s?[:：]\s?)?[/／]{0,2}\s?(?:www\.)?/i, ""), half = !/^10\.|^doi/i.test(url) && !/\.[a-z]{2,6}\.?(?:[/:?#]|$)/i.test(host); // half：域名还没写完
        const on = half ? /^[a-z\d-]/i.test(p) && (!host || /[.-]$/.test(host) || PAGE.test(p) || (/^[a-z\d-]{1,12}\.$/.test(p) && PAGE.test(PIECE.exec(text.slice(end + p.length + 1))?.[1] || ""))) :
          /^[_/]\S|^-(?:\d{4}-|[\w-]+\.)/.test(p) || /\.(?:html?|pdf|php|jsp|aspx?)\b/i.test(p) || (/[/_=&?.-]$/.test(url) && /[/_=]/.test(p) && !/^(?:and|or|he|his|her|she|him|either)\//i.test(p)) || (/\.$/.test(url) && PAGE.test(p));
        if (!on) break;
        url += " " + p; end += p.length + 1;
      }
      const tail = /[.,;:!?)\]]+$/.exec(url)?.[0].length || 0; // 句末的标点还给这句话
      out += text.slice(at, m.index);
      at = end - tail;
    }
    return at ? (out + text.slice(at)).replace(/[(（]\s*(?:last )?(?:accessed|retrieved)(?: on)?:?[^()（）]{0,40}[)）]/gi, "").replace(/[(（]\s*(?:(?:图片|资料|数据)?(?:来源|出处)|来源网站|网址|출처|자료|出典)?\s*[:：]?\s*[)）]/g, " ") : text;
  }

  /* 括号里的文献出处不念，哪种语言都一样：“（Haka 等人，2009；Smith-Jackson & Klein，2009）”“(de Croon et al., 2005, p. 12)”“(김진홍, 2003)”。
     一项一项看：引导语、名字、年份、页码都对得上才算出处；同一个括号里别的内容留着 */
  const LEAD = /^(?:(?:(?:but|and|or|though|although|also|as|(?:more |most )?recently|originally|first)\s+)*(?:see(?:\s+(?:also|reviews?))?(?:\s+by)?(?:\s+(?:the\s+)?reviews?\s+(?:by|in|of))?|e\s?\.?\s?g\b\.?|i\s?\.\s?e\.?|cf\b\.?|for (?:example|instance|(?:an?\s+)?(?:reviews?|overview|details|discussion))(?=[\s,]+(?:see\b|\p{Lu}))|such as|namely|(?:as )?(?:reviewed|cited|quoted) (?:in|by)|(?:adapted|modified|reproduced|taken) from|according to|based on|following|after|per|by|from|exceptions?(?=\s?:))(?=[\s,:.])|(?:综述|具体|详细|详|可|请|另|并|亦|也)*(?:参见|参阅|参考|参照|见)|例如|比如|譬如|诸如|如|(?:转)?引自|改编自|源自|来自|根据|据|例外|(?:资料|数据|图片)?来源|出处|예를\s?들어|예컨대|예(?=\s*[:：,)])|출처|자료(?=\s*[:：])|참고|참조|例えば|たとえば|例(?=\s*[:：])|出典|参照)[\s,:：，、.]*/iu;
  const DATED = /(?:(?:1[5-9]|20)\d\d(?:[a-f](?:\s?[,，&-]\s?[a-f](?![\p{L}.]))*)?(?:\s?年)?(?:\s?\[\d{4}\])?|\bn\.\s?d\.?|\b[Ii]n press|\b[Ff]orthcoming)(?=에서 ?재인용|[^\d\p{L}]|$)/u; // 字母只认紧挨着的 a–f：“1800 K”“1500 m”“1800s”是量和年代
  const LOCUS = /^(?:\s*[,，:：]\s*|\s+(?=pp?\s?\.))(?:(?:ch|chap|sec|vol|fig|figs)\s?\.\s*|pp?\s?[.,]?\s?(?=\d)|(?:pages?|chapters?|sections?|tables?|figures?)\s+|第\s*|§\s*)?(?:\d{1,4}|[ivxlc]{1,6})(?:\s*[-–—,，]\s*\d{1,4}(?!\d))*(?:\s*(?:ff?\.?|页|쪽|면|頁))?(?![\d\p{L}])/iu;
  const TAIL = /^[\s,，]*(?:for\s(?:an?|the|more|further|recent|similar|other|evidence|details?|reviews?|discussions?|examples?)\b\D*|among (?:many )?others|and (?:many )?others|and references therein|etc\.?|emphasis (?:added|in original)|italics added|original emphasis|等(?:人)?|的?综述|재인용|에서 재인용|참조|참고|등|参照|など)?[\s.]*$/iu;
  const SEASON = /^(?:jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec|january|february|march|april|august|september|october|november|december|spring|summer|autumn|fall|winter|early|late|mid|since|until|before|between|during|version|wave|phase|cohort|year)\b/i;
  const PARTICLE = /^(?:de|den|der|des|di|da|do|dos|del|della|van|von|vom|zu|zur|la|le|les|el|al|ten|ter|tom|bin|ibn|af|av|[dlt]?[’'‘`]t?)[\s’'‘-]+.*\p{Lu}|^\p{Ll}{1,2}\p{Lu}/u;
  const VERBISH = /^(?:在|自|从|至|截|到|约|共|第|始|据)|.于|建(?:于|成|造|设)|[始兴重修]建|数据|时间|日期|调查|出版|修订|竣工|开业|成立|发布|年|월|기준|준공|설립|개정|시행|현재|이후|이전|부터|까지|당시|매년|완공|개관|개장|기간|시점|제정|발표|現在|時点|竣工|改正/u;
  // “（首尔，2019年；釜山，2021年）”“（Revit 2020）”：地点、软件带着年份，不是人名
  const THING = new RegExp("^(?:the )?(?:(?:Autodesk|Adobe|Microsoft|Google|IBM|Epic)\\s+)?(?:Seoul|Busan|Daegu|Incheon|Gwangju|Daejeon|Ulsan|Jeju|(?:South |North )?Korea|Beijing|Shanghai|Guangzhou|Shenzhen|Hong Kong|Taipei|Taiwan|Tokyo|Osaka|Kyoto|Singapore|Bangkok|Istanbul|Ankara|Izmir|London|Paris|Berlin|Munich|Rome|Milan|Venice|Madrid|Barcelona|Lisbon|Amsterdam|Rotterdam|Delft|Zurich|Vienna|Prague|Copenhagen|Stockholm|Oslo|Helsinki|Moscow|New York(?: City)?|NYC|Boston|Chicago|Los Angeles|San Francisco|Seattle|Toronto|Vancouver|Montreal|Sydney|Melbourne|China|Japan|USA?|U\\.S\\.(?:A\\.)?|UK|U\\.K\\.|United States|United Kingdom|Germany|France|Italy|Spain|Portugal|Netherlands|Switzerland|Turkey|Türkiye|Canada|Australia|New Zealand|India|Iran|Egypt|Brazil|Malaysia|Indonesia|Thailand|Vietnam|Europe|Revit|Rhino(?:ceros)?(?: ?\\dD?)?|Grasshopper|SketchUp|Auto ?CAD|Archi ?CAD|Vectorworks|Navisworks|Solid ?Works|Unity(?: ?3D)?|Unreal(?: Engine)?|UE|Blender|Enscape|Lumion|Twinmotion|V-?Ray|Corona|3[Dd]s? ?Max|Maya|Cinema ?4D|DIALux(?: evo)?|Relux|Radiance|Ladybug(?: Tools)?|Honeybee|Climate ?Studio|EnergyPlus|DesignBuilder|OpenStudio|Ecotect|Odeon|COMSOL|ANSYS|Fluent|PHOENICS|SPSS(?: Statistics)?|AMOS|SmartPLS|Stata|SAS|JASP|MATLAB|Python|R|RStudio|Excel|Word|PowerPoint|(?:Microsoft |MS )?Office|Windows|macOS|Android|iOS|Photoshop|Illustrator|InDesign|NVivo|MAXQDA|CiteSpace|VOSviewer|EndNote|Zotero|Qualtrics|LabVIEW|PsychoPy|E-?Prime|iMotions|depthmapX?|Depthmap|ArcGIS|QGIS|TensorFlow|PyTorch|OpenCV|Midjourney|ChatGPT|Vuforia|HoloLens|Oculus(?: Quest)?|首尔|釜山|大邱|仁川|光州|大田|蔚山|济州岛?|世宗|水原|庆州|全州|京畿道?|江南|北京|上海|广州|深圳|香港|澳门|台北|台湾|高雄|南京|杭州|苏州|成都|重庆|武汉|西安|天津|长沙|青岛|大连|厦门|沈阳|哈尔滨|郑州|济南|合肥|昆明|宁波|无锡|福州|东京|大阪|京都|名古屋|横滨|札幌|福冈|神户|新加坡|曼谷|河内|吉隆坡|雅加达|马尼拉|孟买|新德里|迪拜|伊斯坦布尔|安卡拉|伦敦|巴黎|柏林|慕尼黑|汉堡|法兰克福|罗马|米兰|威尼斯|佛罗伦萨|马德里|巴塞罗那|里斯本|阿姆斯特丹|鹿特丹|代尔夫特|布鲁塞尔|苏黎世|日内瓦|巴塞尔|维也纳|布拉格|华沙|布达佩斯|哥本哈根|斯德哥尔摩|奥斯陆|赫尔辛基|莫斯科|纽约|波士顿|芝加哥|洛杉矶|旧金山|西雅图|华盛顿|费城|休斯敦|多伦多|温哥华|蒙特利尔|墨西哥城|圣保罗|悉尼|墨尔本|奥克兰|开罗|开普敦|中国|韩国|南韩|日本|朝鲜|印度|美国|英国|法国|德国|意大利|西班牙|葡萄牙|荷兰|比利时|瑞士|奥地利|丹麦|瑞典|挪威|芬兰|波兰|捷克|土耳其|希腊|俄罗斯|加拿大|澳大利亚|新西兰|巴西|墨西哥|阿根廷|智利|埃及|南非|伊朗|以色列|沙特|泰国|越南|马来西亚|印度尼西亚|印尼|菲律宾|欧洲|亚洲|非洲|北美|南美|欧盟|全球|国内|国外|本地|서울|부산|대구|인천|광주|대전|울산|제주도?|세종|수원|경주|전주|경기도?|강남|한국|국내|국외|해외|미국|일본|중국|영국|독일|프랑스|이탈리아|스페인|네덜란드|호주|캐나다|대만|홍콩|싱가포르|런던|뉴욕|도쿄|오사카|파리|베를린|베이징|상하이|유럽|東京|大阪|京都|札幌|福岡|仙台|広島|神戸|横浜|韓国|日本|中国|米国|英国|独国|台湾|香港|ソウル|釜山|ロンドン|パリ|ニューヨーク|.*(?:大学|公司|研究[所院]|学院|医院|图书馆|博物馆|美术馆|展览|世博会|艺术节|设计节|地铁站|火车站|车站|机场|公园|广场|大厦|中心|酒店|住宅|别墅|教堂|工厂|校区|校园|实验室|教室|宿舍|咖啡馆|商场|도서관|대학교|박물관|미술관|병원|호텔|아파트|센터|공원))(?:市|시|특별시|광역시)?$", "u");
  function named(raw) {
    const t = raw.replace(/\[[\p{Lu}&\d-]{2,12}\]/gu, "").replace(/(외|等|他)\s?\d{1,2}\s?[명인人名]/g, "$1").replace(/^[\s,，、;&＆/]+/, "").replace(/^(?:and|和|与|及|以及|와|과|と)\s+/i, "").replace(/[\s,，、]+$/, "");
    if (!t || t.length > 160 || /[\d=<>≤≥%()[\]{}|+*“”"：:?？!！]/.test(t) || SEASON.test(t) || /[\p{L}\d-]$/u.test(raw) && !east.test(raw.at(-1))) return false; // “Konica-Minolta CS-2000”是型号
    if (THING.test(t)) return false;
    if (!east.test(t)) return /^\p{Lu}/u.test(t) || PARTICLE.test(t);
    // 中文、韩文、日文的名字：短，逗号后面就是年份
    const parts = t.replace(/\bet al\b\.?|等人?|(?<=[\s\uac00-\ud7af])외(?=$|[\s,，])|(?<=\s)外|ほか|他$|ら$/gu, " ").split(/[,，、·・ㆍ･&＆]|\s(?:and|和|与|及|와|과|と)\s|(?<=\p{Script=Han}\s?)(?:和|与|及)(?=\s?\p{Script=Han})|(?<=[A-Za-z.])\s?(?:和|与|及|와|과)\s?|\s?(?:和|与|及)\s?(?=[A-Za-z])/u).map((x) => x.trim()).filter(Boolean);
    return !!parts.length && parts.every((x) => (east.test(x) ? x.replace(/\s/g, "").length < 16 && !VERBISH.test(x) : /^\p{Lu}/u.test(x) || PARTICLE.test(x))) && (/[,，]\s*$/.test(raw) || /(?:等人?|외|外|[A-Za-z.])\s*$/u.test(raw));
  }
  // 这一项从头到尾都是出处吗
  function citing(item, before) {
    let t = item.trim(), had = false;
    for (let m; (m = LEAD.exec(t)) && m[0].length < t.length; ) { t = t.slice(m[0].length); had = true; }
    for (let n = 0; n < 40; n++) {
      const m = DATED.exec(t);
      if (!m) return n > 0 && TAIL.test(t);
      const name = t.slice(0, m.index);
      if (!n && !had && !/[,，&＆]|\band\b|\bet al\b|等|외|[和与및]/.test(name) && /(?:软件|工具|平台|程序|引擎|插件|版本|型号|系统|소프트웨어|프로그램|엔진|ソフト(?:ウェア)?|\b(?:software|engine|version|plug-?in|toolkit))\s*$/iu.test(before)) return false;
      if (n && LOCUS.test(name)) { t = t.replace(LOCUS, ""); continue; }
      if (n ? !/^[\s,，/&和与及]*(?:and\s*)?$/.test(name) && !named(name) : name.trim() ? !named(name) : had || (/年/.test(m[0]) && !/(?:[A-Za-z.]|等|人|外|외)\s*$/u.test(before))) return false;
      t = t.slice(m.index + m[0].length);
      if (LOCUS.test(t) && !DATED.test(LOCUS.exec(t)[0])) t = t.replace(LOCUS, "");
    }
    return false;
  }
  function uncite(text) {
    let out = text.replace(/\s?[(（]([^()（）]*)[)）]|\s?\[([^[\]]*)\]/g, (all, a, b, i, line) => {
      const s = a ?? b, before = line.slice(0, i);
      if (!/\d{4}|n\.\s?d|in press|forthcoming/i.test(s) || (b && !/\p{L}{2}/u.test(b) && !(/^\s*\d{4}\s*$/.test(b) && /[\p{L}.]$/u.test(before)))) return all; // “[1500, 2000] Hz”是范围
      const items = s.split(/[;；]/), kept = items.filter((x) => x.trim() && !citing(x, before));
      if (kept.length === items.filter((x) => x.trim()).length) return all;
      const rest = kept.filter((x) => !/^\s*pp?\s?\.\s*\d+(?:\s*[-–—]\s*\d+)?\s*$/i.test(x));
      if (rest.length) return all.replace(s, () => rest.map((x) => x.trim()).join(/；/.test(s) ? "；" : "; "));
      // “an implementation of [Li et al. 2015]”“如（Hall，1966）所述”：出处当名词用，留下名字
      if (!/(?:\b(?:of|in|by|with|from|to|as|see|than|on|at|like|using|following|after|per|via)|根据|依据|按照|参照|参见|详见|正如|例如)\s*$/iu.test(before)) return "";
      const who = items.map((x) => { let t = x.trim(); for (let m; (m = LEAD.exec(t)) && m[0].length < t.length; ) t = t.slice(m[0].length); return t.slice(0, DATED.exec(t)?.index ?? 0).replace(/[\s,，]+$/, ""); }).filter(Boolean);
      return who.length ? (/^\s/.test(all) ? " " : "") + who.join(/[\u3400-\u9fff]/.test(before) ? "、" : ", ") : "";
    });
    // 只剩半边括号的（译文断在换页的地方、译漏了一边）：“（A，1994；B，2007；还有其他研究……”“，2004；Lu，2010），其中……”
    let k = -1;
    for (let i = out.length - 1, shut = 0; i > 0 && k < 0; i--) { if (/[)）]/.test(out[i])) shut++; else if (/[(（]/.test(out[i]) && --shut < 0) k = i; }
    if (k > 0) {
      const items = out.slice(k + 1).split(/(?<=[;；])/), bare = (x) => x.replace(/[;；.。]\s*$/, "");
      let n = 0;
      while (n < items.length && citing(bare(items[n]), out.slice(0, k))) n++;
      const rest = items.slice(n).join("").trim();
      if (n) out = out.slice(0, k).trimEnd() + (rest ? (/[；]/.test(out.slice(k)) ? "；" : "; ") + rest : /[.。]\s*$/.exec(text)?.[0] || "");
    }
    const j = out.search(/[)）]/);
    if (j > 3 && !/[(（]/.test(out.slice(0, j))) {
      const items = out.slice(0, j).split(/[;；]/), rest = out.slice(j + 1).replace(/^[\s,，、;；]+/, "");
      if (/\p{L}{2}/u.test(rest) && items.length > 1 && items.slice(1).every((x) => citing(x, "")) && (/^[\s,，、]*(?:19|20)\d\d[a-f]?\s*$/.test(items[0]) || citing(items[0], ""))) out = rest;
    }
    return out;
  }

  // “a scale of [1, 7]”“mapped to [1, 7]”“映射到[1, 7]”是范围；“a Likert scale [32]”“[12, 13]”是文献的编号
  function span(all, before) {
    const m = /^\s?[[［]\s*(\d+)\s*[,，;~～–—-]\s*(\d+)\s*[\]］]$/.exec(all), a = m && +m[1], b = m && +m[2], ci = /(?:interval|\bci)\s*(?:(?:of|is|was)\s)?$/i.test(before);
    if (!m || b <= a || (b - a < 2 && a && !ci)) return false;
    if (/(?:\b(?:range|interval|scale|between|ci)|(?<!\p{L})(?:map|scal|rescal|normali[sz]|clip|bound|restrict|limit|fall|lie|rang)\p{L}*\s(?:\S+\s){0,3}?(?:to|in|into|within|between|from))\s(?:(?:of|from|in|is|was)\s)?$/iu.test(before)) return a < 2 || b > 99 || ci || /interval|\bci\b/i.test(before.slice(-24));
    return /(?:范围|区间|取值|介于|범위|구간|範囲)\S{0,3}\s?$/.test(before) || /(?:映射|归一|标准化|缩放|限定|限制|约束|变换|转换|落|分布|调整|压缩|裁剪)\S{0,8}(?:到|至|在|于|为|成)\s?$/.test(before);
  }
  // “0.21 – 0.41 – 0.20 – 0.46 = −0.86”：算得对的，中间的短横是减号。“18–25 = 1”是给年龄段编的号
  const sums = (s, minus, plus) => s.replace(/(?<![\d.A-Za-z])\d[\d.]*(?:\s*[−–+-]\s*\d[\d.]*)+(?=\s*[=＝]\s*([−–-]?\s?(?:\d+(?:\.\d+)?|\.\d+)))/g, (m, r) => {
    const x = m.match(/[−–+-]|\d[\d.]*/g), want = Number(r.replace(/[−–-]\s?/, "-")), fine = /\./.test(m + r) ? 10 ** -(r.split(".")[1] || "").length : 0;
    let v = Number(x[0]);
    for (let i = 1; i < x.length; i += 2) v += (x[i] === "+" ? 1 : -1) * x[i + 1];
    return Math.abs(v - want) <= fine * (x.length + 3) / 4 + 1e-9 || (x.length > 3 && !/\d[–-]\d/.test(m)) ? m.replace(/\s*[−–-]\s*/g, minus).replace(/\s*\+\s*/g, plus) : m;
  });
  // 各家的声音念不对、念法又不一样的符号，先换成词。拿微软的声音念过、再让识别写下来对过：“W/m2”念成 w slash m two，“1:50”念成 150，“∼40%”念成 tilde operator，“***”念成三个 asterisk
  const UNIT = { W: "watts", kW: "kilowatts", kWh: "kilowatt hours", Wh: "watt hours", MJ: "megajoules", GJ: "gigajoules", kJ: "kilojoules", J: "joules", lm: "lumens", cd: "candelas", kg: "kilograms", g: "grams", mg: "milligrams", "μg": "micrograms", ug: "micrograms", ng: "nanograms", N: "newtons", kN: "kilonewtons" };
  // 单个字母的单位，声音念的是字母：“2.5 m”念成 two point five em，“45 s”念成 forty-five es
  const LONE = { m: "meter", s: "second", h: "hour", W: "watt", V: "volt", g: "gram" }, LINK = /^\s(?:to|and|or|in|at|from|of|with|for|by|on|is|are|was|were|when|while|as|between|away|left|right|above|below|apart|around|per|each|than|but|which|that|so|if|respectively|long|wide|high|tall|deep|thick|after|before|during|later|earlier|into|through|across|along|behind|ahead|off|over|under|until|since|within|without|using|where)(?![\p{L}-])/u;
  // “beyond 5m users”“at 2m people”说的是距离；“estimated at 2m homes”是两百万
  const FAR = /\b(?:beyond|within|past|distances? of|every)\s$/i, NEAR = /(?<!\b(?:estimated|put|valued|stood|stands?|peaked|reported|capped|calculated)\s)\bat\s$/i, HEADS = /^\s(?:homes|dwellings|households|customers|downloads|jobs|followers|views|visits)\b/i;
  function lone(all, n, gap, u, i, line) {
    const before = line.slice(0, i), after = line.slice(i + all.length);
    // “Figure 14h”“Figures 2a, 2c, and 2h”“Figures 3a to 3h”“Fig. 2a–d & 2h”。每个空格只许有一种归法：有两种的话，“Tables 1, 2, 3, …”列二十几个就卡死
    const led = /(?:^|[\s(])(?:figs?|figures?|tables?|panels?|plates?|schemes?|parts?|appendix|appendices|sections?|eqs?|equations?|stud(?:y|ies)|experiments?|H|RQ)\.?\s?((?:\d+(?:\.\d+)*(?:\s?[a-z](?:\s?(?:,(?:\s?(?:(?:and|or)(?=\s)|&))?|[–&-]|(?:and|or|to)(?=\s))\s?[a-z](?![a-z]))*)?\s?(?:,(?:\s?(?:and|or|&))?|[;–&/-]|and|or|to|through)\s?)*)$/i.exec(before.slice(-240));
    // 数和字母中间有空格的，前面几项也得有空格，或者是同一张图：“Figures 2a–c, 1.5 m was used”里的是米
    const pair = led && /^\W*(?:figs|figures|tables|panels|plates|schemes|parts|appendices|sections|eqs|equations)\b/i.test(led[0]) && /^\d+(?:\.\d+)*\s?[a-z]?\s?(?:,(?:\s?(?:and|or|&))?|and|or|&)\s?$/i.test(led[1]); // “Figures 2a and 3 h”：说了是几张，这才第二张
    if (led && (!gap || !led[1] || pair || /\d\s[a-z](?![a-z])/i.test(led[1]) || new RegExp("(?<![\\d.])" + n.replace(/\./g, "\\.") + "[a-z](?![a-z])", "i").test(led[1]))) return all;
    if (u === "s") {
      if (/^(?:1[5-9]|20)\d0$/.test(n)) return n + "s"; // “the late 1990 s”
      if (!gap && !/\./.test(n) && (/0$/.test(n) || !/(?:\b(?:over|below|within|under|than|after|every|about|approximately|for|lasting|lasted|took|takes?)|[=<>≤≥~≈])\s?$/i.test(before))) return all; // “in their 20s”“counts backward by 3s”
      if (gap !== "-" && /^[1-9]0$/.test(n) && /(?:\bthe|\blate|\bearly|\bmid-?|\bage[^.;]{0,24})\s?\(?$/i.test(before)) return all; // “the 80 s”
    }
    if (u === "m" && (/^\s?(?:[,;&]|and)\s?\d+\s?f(?!\p{L})/u.test(after) || /\d\s?f\s?(?:[,;&]|and)\s?$/.test(before) || /^\s?(?:to|[–-])\s?\d+\s?(?:years?|yrs?|y)\b/.test(after))) return all; // “(12 m, 15 f)”“6 m to 2 years”
    if (u === "m" && ((!gap && (/(?:\b(?:populations?|visits?|visitors|views|viewers|audiences?|attracted|sales|revenues?|downloads|numbers? (?:of \S+ )?(?:fell|rose|grew|increased|decreased|dropped))\b[^;]{0,60}|[£$€]\s?)$/i.test(before))) || (!(FAR.test(before) || (NEAR.test(before) && (gap || !HEADS.test(after)))) && /^\s(?:views|visits|visitors|users|people|inhabitants|residents|citizens|tourists|followers|households|homes|dwellings|customers|downloads|jobs)\b/i.test(after)) || /^\s(?:euros?|dollars|pounds)\b/i.test(after) || /\byears?\b[^.;]{0,32}$/.test(before))) return all; // “162.32m views”“6 years, SD ± 5 m”
    const one = gap === "-" || n === "1" || /^-\p{L}/u.test(after) || (/\b(?:an?|the|this|each|every|one)\s$/i.test(before) && /^\s\p{L}/u.test(after) && !LINK.test(after));
    return n + (gap === "-" ? "-" : " ") + LONE[u] + (one ? "" : "s");
  }
  const SUP = "⁰¹²³⁴⁵⁶⁷⁸⁹", low = (x) => x.replace(/[⁰¹²³⁴-⁹]/g, (c) => SUP.indexOf(c));
  function aloud(s) {
    const cube = (p) => (/[²2]/.test(p) ? "square" : "cubic"), size = { "": "", k: "kilo", c: "centi", m: "milli" };
    return sums(s, " minus ", " plus ")
      .replace(/[∗⁎＊]/g, "*").replace(/(?<![\d.,])(\d+)\s?\*\s?(?=\d+(?![\d%]|\.\d))/g, "$1 by ").replace(/(\d\s?[ckm]?m)\s?\*\s?(?=\d[\d.]*\s?[ckm]?m(?![A-Za-z]))/g, "$1 by ").replace(/(?<=[a-z]{3})\*(?=(?!(?:of|in|on|at|to|for|with|and|or|by|from|is|are|was|were|the|see)\b)[a-z]{3})/g, " by ") // “distance*angle”
      .replace(/(?<=^|[\s(\[])\*{1,3}\s?(?=p\s?(?:[<>=≤≥]|value)|\.\d)/g, "") // “*p < 0.05”“the * .05 level”
      .replace(/\s?\{\s*([^{}]*?)\s*\}(?=(\p{L})?)/gu, (_, x, near) => " " + x + (near ? " " : "")).replace(/(absolute\s(?:values?|magnitudes?)\s(?:of\s)?)?\|\s?(\p{Ll}{1,2})\s?\|/gu, (_, a, x) => (a || "absolute ") + x)
      .replace(/<(\p{Ll}[^<>=\d]{2,60}\p{Ll})>/gu, "$1").replace(/(?<=\p{L}{2})−(?=\p{L}{2})/gu, "-").replace(/(\d)\s?%p(?![A-Za-z])/g, "$1 percentage points")
      .replace(/(?<![\w.,−–-])((?!10−)\d+(?:\.\d+)?)−(?=(\d+(?:\.\d+)?)\s?(?:%|percent|[a-z]{2,}|[mshKWV](?![A-Za-z\d²³])))/g, (m, a, b) => (+b > +a ? a + " to " : m)) // “10.66−12.29%”
      .replace(/(\d)\s?[×✕]\s+(?=\p{Ll}{2})/gu, "$1 times ") // “5× more than”
      .replace(/µ/g, "μ").replace(/<=/g, "≤").replace(/>=/g, "≥").replace(/=>/g, "→").replace(/={2}/g, "=").replace(/<([A-Z][a-z]{2,}(?:\s[A-Za-z]+){0,6})>|<([A-Z][^<>=\d]{1,60}[^<>=\s\d])>(?!\s?[\d.])/g, "$1$2").replace(/(\d(?:[\d.,]*\d)?%?)\s?\*{1,4}(?![\w*:=])/g, "$1").replace(/(?<=[\p{L}\d%)])[†‡]+/gu, "").replace(/(?<=\d\)|\p{L}{2})\*{1,4}(?=\s|\p{Lu}|[,.;)]|$)/gu, (m, i, all) => (/\p{Lu}/u.test(all[i + m.length] || "") ? ", " : "")).replace(/(?<![\p{L}\d*])\*{2,4}(?=\p{L}{2})/gu, "").replace(/\bG\*\s?Power\b/g, "G Power").replace(/\bL\s?\*\s?([aCu])\s?\*\s?([bhv])(?:\s?\*|(?![A-Za-z]))/g, "L $1 $2").replace(/(?<![\p{L}\d*])(\p{L})\*(?![\p{L}\d*])/gu, "$1 star")
      .replace(/([A-Za-z])\s?[\u0304\u0305]/g, "$1 bar")
      // 乘方：“3.5 × 10−5”“10⁻⁵”
      .replace(/\s?[×✕xX·*]\s?10\s?(?:\^\s?[({]?\s?)?[−–⁻-]\s?(\d{1,2}|[⁰¹²³⁴-⁹]{1,2})[)}]?(?!\d|\.\d)/g, (_, n) => " times 10 to the minus " + low(n)).replace(/(?<![\d.,])10−(\d{1,2})(?!\d|\.\d|\s?=)(?=(\s?(?:%|\p{Ll}))?)/gu, (_, n, unit) => (unit && +n > 10 ? "10 to " : "10 to the minus ") + n).replace(/(?<![\d.,])10(⁻?)([⁰¹²³⁴-⁹]{1,2})/g, (_, g, n) => "10 to the " + (g ? "minus " : "power of ") + low(n))
      // 平方米、立方米，和“每平方米”
      .replace(/(?<![A-Za-z])(kWh|Wh|kW|W|MJ|GJ|kJ|J|lm|cd|kg|mg|μg|ug|ng|g|kN|N)\s?(?:\/\s?\(?\s?m\s?\^?|[·⋅∙•.]?\s?m\s?\^?[−–⁻-]\s?)([²³23])(?![\d.]\d|\d)(?:\s?[·⋅∙•.]?\s?K(?:\s?[−–⁻-]\s?[1¹])?(?![A-Za-z]))?\)?(\s?[·⋅∙•.\/]?\s?(?:yr?|a|years?|annum|h|hr|day)(?:\s?[−–⁻-]\s?[1¹])?\)?(?![A-Za-z]))?/g, (m, u, p, t, i, all) => (/^\s+(?:a|h)$/.test(t || "") ? UNIT[u] + " per " + cube(p) + " meter" + t : UNIT[u] + " per " + cube(p) + " meter" + (/K/.test(m.slice(u.length)) ? " kelvin" : "") + (t ? (/h/.test(t) ? " per hour" : /d/.test(t) ? " per day" : " per year") : "")))
      .replace(/(\d)\s?([ckm]?)m\s?\^?([²³]|[23](?!\d|\.\d))(?![A-Za-z])/g, (_, a, k, p) => a + " " + cube(p) + " " + size[k] + "meters").replace(/(\d)\s?ft\s?(?:²|2(?!\d))/g, "$1 square feet")
      .replace(/(?:\s?\/\s?|\bper\s)([ckm]?)m\s?([²³]|[23](?!\d|\.\d))(?![A-Za-z])/g, (_, k, p) => " per " + cube(p) + " " + size[k] + "meter").replace(/(?<![A-Za-z\d])([ckm]?)m([²³])/g, (_, k, p) => cube(p) + " " + size[k] + "meters").replace(/(?<=meters)\s?\/\s?(h|s|person|occupant|user|student|worker|people|desk|seat|year|day)(?![A-Za-z])/g, (_, u) => " per " + ({ h: "hour", s: "second" }[u] || u))
      .replace(/(\d)\s?m\s?[·⋅∙]?\s?s\s?[−–⁻-]\s?[1¹](?!\d)/g, "$1 meters per second").replace(/(\d)\s?lx(?![A-Za-z\d])/g, "$1 lux").replace(/(\d)\s?dB\s?(?:\(A\)|A(?![A-Za-z]))/g, "$1 decibels")
      // η²、R²、χ²。“R2”要看得出是个数，不是编号
      .replace(/(partial\s)?η\s?([pP])?\s?(?:²|2(?!\d))(?:\s?([pP])(?![A-Za-z]))?/g, (_, a, b, c) => (a || b || c ? "partial " : "") + "eta squared").replace(/eta squared(?=[\d.])/g, "eta squared ").replace(/[χΧ]\s?(?:²|2(?!\d))\s?/g, "chi squared ").replace(/(?<![A-Za-z\d])X\s?(?:²|2(?=\s?\(\d))\s?/g, "chi squared ")
      .replace(/(?<![A-Za-z\d])([A-Za-z])²/g, "$1 squared").replace(/(?<![A-Za-z\d])R2(?=\s?[=<>≥≤≈]|\s(?:values?|of|was|is|were)\s(?:of\s|was\s|is\s)?[−-]?\.?\d)|(?<=(?:adjusted|adj\.|pseudo|marginal|conditional|Nagelkerke(?:[’']s)?|McFadden(?:[’']s)?|Δ)\s?)R2(?!\d)/g, "R squared").replace(/(?<![A-Za-z\d])r2(?=\s?[=≈<>≥≤]\s?0?\.\d)/g, "r squared")
      // 编号、范围、比例
      .replace(/\beqs?\.\s*((?:\(\d+[a-z]?\)|\d+[a-z]?)(?:\s*(?:,|and|–|-|to|&)\s*(?:\(\d+[a-z]?\)|\d+[a-z]?))+)/gi, (_, x) => "Equations " + x.replace(/[()]/g, "").replace(/\s*[–-]\s*/g, " to ")).replace(/(\d[a-z])\s?[–-]\s?([a-z])(?![A-Za-z])/g, "$1 to $2").replace(/(?<![\w–-])([A-Z]{1,3})(\d{1,3})\s?–\s?\1(\d{1,3})(?![\w–-]|\.\d)/g, (m, k, a, b) => (+b > +a ? k + a + " to " + k + b : m)) // “P1–P12”
      .replace(/(?<![\d:.,])(?:(\d{1,3}(?:\.\d+)?):(\d\.\d+)|(\d{1,3}\.\d+):(\d{1,3}))(?![\d:]|\.\d)/g, (_, a, b, c, d) => (a || c) + " to " + (b || d)) // “4.5:1”
      .replace(/(\d)\s?°\s?[–-]\s?(\d[\d.]*)\s?(?=°)/g, "$1 to $2").replace(/(?<![\w.,–-])(\d[\d,]*(?:\.\d+)?)\s?–\s?(?=(\d[\d,]*(?:\.\d+)?)(?![\d–-]))/g, (m, a, b) => (+b.replace(/,/g, "") > +a.replace(/,/g, "") ? a + " to " : m))
      .replace(/(?<![\d:.])(\d{1,3}):(\d{1,4})(?![\d:.]\d|\d)/g, (m, a, b, i, all) => (!(b === "00" || (a.length > 1 && a[0] === "0")) && !/^\s?(?:[ap]\.?m\b|h\b|hrs?\b|o’clock)/i.test(all.slice(i + m.length)) && !(b.length === 2 && +a < 25 && +b < 60 && /(?:\bat|from|until|till|to|by|before|after|around|between|[–-])\s?$/i.test(all.slice(0, i))) && !/^(?:19|20)\d\d$/.test(b) && (b.length === 1 || b.length > 2 || /^\s?-?(?:scale|ratio|model|mock|drawing|plan|map|section|elevation|physical|prototype|VR\b|virtual)/i.test(all.slice(i + m.length)) || /\b(?:scale[ds]?|downscaled|ratios?|proportions?|mapping|matched|balanced?)\b[^.;]{0,24}$/i.test(all.slice(0, i))) ? a + " to " + b : m))
      .replace(/(\d\s?(lux|K|%|m|cm|mm|min|s|h|Hz|kHz|dB|decibels|kg|ms|meters|years))\s?–\s?(?=\d[\d.,]*\s?\2(?![A-Za-z]))/g, "$1 to ")
      .replace(/\s?(?:→|⟶)\s?/g, " to ")
      // 大小、正负、大约
      .replace(/(\d(?:[\d.,]*\d)?\s?(?:[ckm]?m|ft|in|px|pixels|meters?|°)?)\s?[×✕]\s?(?=\d)/g, "$1 by ").replace(/(\d(?:[\d.,]*\d)?\s?(?:[ckm]?m|ft|px|pixels|meters?)?)(?:\s?x\s?|\sX\s)(?=\d)/g, "$1 by ").replace(/(?<=\b(?:[WLDH]|widths?|lengths?|depths?|heights?))\sx\s(?=(?:[WLDH]|widths?|lengths?|depths?|heights?)\b)/g, " by ").replace(/(?<=\p{L}\)?)\s?×\s?(?=\(?\p{L})|\)\s?×\s?(?=\d+\s?\(|[\d.]+\s?(?:[cmk]?m|in|ft)(?![A-Za-z]))|(?<=\p{Ll}{3}\)?)\s?×\s?(?=\d+\s\p{Ll})/gu, (m) => (m[0] === ")" ? ") by " : " by "))
      .replace(/(^|[^\w)\]°%])[~∼˜]\s?(?=[$€£]?\d)/g, "$1about ").replace(/(\d)\s?[~∼]\s?(?=\d)/g, "$1 to ")
      .replace(/\s?≤\s?/g, " less than or equal to ").replace(/\s?≥\s?/g, " greater than or equal to ").replace(/\s?≠\s?/g, " not equal to ").replace(/\s?≈\s?(?=[$€£]?\d)/g, (m, i, all) => (/(?:^|[\s(,])(?:\p{L}|[A-Z]{2,4}|\p{L}{1,2}\d{0,2}|[\d.]+|\p{L}{1,3}\([\d.,\s]+\))$/u.test(all.slice(0, i)) && !/(?:^|\s)(?:a|an|is|as|at|of|to|by|in|on|or|be)$/i.test(all.slice(0, i)) ? " is about " : " about ")).replace(/\s?±\s?(?=[\d.(]|\p{L}{1,3}(?!\p{L})|$)/gu, " plus or minus ")
      .replace(/\s?=\s?/g, " equals ").replace(/\s?<\s?(?=[$€£−–-]?\s?\.?\d)/g, " less than ").replace(/\s?>\s?(?=[$€£−–-]?\s?\.?\d)/g, " greater than ").replace(/(?<=\S)\s<\s(?=\S)/g, " less than ").replace(/(?<=\S)\s>\s(?=\S)/g, " greater than ")
      .replace(/(\d)\s?m\s?\/\s?s\s?(?:²|\^?2(?!\d))/g, "$1 meters per second squared").replace(/(?<![\p{L}\d.,]|\d\s?[:/])(\d+(?:,\d{3})*(?:\.\d+)?)(\s?|-)(?:([mshg])(?!\.\s?\p{Ll})|([WV])(?!\.\s?\p{L}))(?![\p{L}\d²³^·⋅]|\s?[/^=]|\s?[−–]\s?[1¹])/gu, (all, n, gap, a, b, i, line) => lone(all, n, gap, a || b, i, line))
      .replace(/\s?°\s?C(?![A-Za-z])/g, " degrees Celsius").replace(/\s?°\s?F(?![A-Za-z])/g, " degrees Fahrenheit").replace(/\s?°\s?K(?![A-Za-z])/g, " kelvin").replace(/\s?°\s?\/\s?s(?:ec)?(?![A-Za-z])/g, " degrees per second").replace(/°(?=[A-Za-z\d])/g, "° ").replace(/(\d)\s?°(?=(-|\s(?!(?:wide|high|relative|horizontal(?:ly)?|vertical(?:ly)?|angled|tilted|rotated|to|and|or|in|at|from|of|with|for|by|on|is|was|were|when|while|as|between|away|left|right|clockwise|counter-?clockwise|anti-?clockwise|off|above|below|apart|around|per|each|than|but|which|that|so|if|respectively|latitude|longitude|north|south|east|west)\b)[a-z])?)/g, (_, a, noun) => a + (noun ? " degree" : " degrees"))
      .replace(/([(\[])\s+/g, "$1").replace(/\s+([)\],;:]|\.(?!\d))/g, "$1").replace(/ {2,}/g, " ");
  }

  // 句尾的上标文献号：“… for patients.12”“… of his own body.”1,2”。“was.85”是漏了 0 的小数，“Fig.12”“Dec.12”是名字
  const NOTE = /(?<!(?<!\p{L})(?:vol|figs?|secs?|sect|chap|refs?|eqs?|nos|ver|art|para|tabs?|table|approx|min|max|avg|std|est|expt?|vers?|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec|eqns?|exps|suppl?|appx|thms?|lem|defs?|props|probs?|algs?|vars?|obs|pars|cols|pts|exs|regs|tel|ext|dept|bldg|was|were|are|and|than|the|from|with|for))(?<=\p{L}\p{Ll}{2}|(?<!\p{L})et al|[)\]”’"'])([.!?][”’"')\]]*)(?!0)\d{1,3}(?:(?:,\s?|[–-])\d{1,3})*\s*$/iu;
  function tidy(text) {
    if (east.test(text)) return text;
    text = text.replace(NOTE, "$1");
    return aloud(clean(uncite(unlink(text.replace(/(?<=\d)\s?•+(?=\s?[,\]–-])/g, "")).replace(/_+/g, " "))
      .replace(/\[\s*(?!0\s*[,;\]–—~-])\d{1,3}(?:\s*[,;–—-]\s*\d{1,3})*\s*\](?!\s?(?:k?Hz|K|lu?x|[mc]?m|ms|dBA?|%|°|years?)(?![A-Za-z]))/g, (all, i, line) => (span(all, line.slice(0, i)) ? all : ""))
      .replace(/\(([^()]*)\)/g, (all, s, i, line) => {
        s = s.trim();
        if (/^(?:see\s+)?(?:table|figs?\.|figures?)\s*\d/i.test(s)) return ", " + s + (line.slice(i + all.length).trim() ? ", " : "");
        return all;
      })
      .replace(/([a-z])-\s+(?!(?:and|or)\b)(?=[a-z])/g, "$1")
      .replace(/\be\.\s?g\./gi, "for example").replace(/\bi\.\s?e\./gi, "that is")
      .replace(/(?<![\p{L}.])e\.g(?=[\s,])/gu, "for example").replace(/(?<![\p{L}.])i\.e(?=[\s,])/gu, "that is") // 少了后一点的
      .replace(/\bvs\./gi, "versus").replace(/(?<=[\p{L}\d”"’')%]\s)vs(?=\s(?!(?:is|was|are|equals)\b)[\p{L}\d“"‘'(])/gu, "versus").replace(/\bcf\./gi, "compare").replace(/\bet al\./gi, "and colleagues")
      .replace(/\betc\.(?=\s*$|\s+[A-Z])/g, "and so on.").replace(/\betc\./gi, "and so on")
      .replace(/\bfig(s?)(?:\.\s*|\s+)(?=(?:[A-Z]\.?)?\d)/gi, (_, s) => s ? "Figures " : "Figure ")
      .replace(/(?<!\d\s?)\bsec(?:t(?:ion)?)?(s?)\.\s*(?=(?:[A-Z]\.)?\d)/gi, (_, s) => s ? "Sections " : "Section ")
      .replace(/\bArt(s?)\.\s*(?=\d)/g, (_, s) => s ? "Articles " : "Article ").replace(/\bpara\.\s*(?=\d)/g, "paragraph ")
      .replace(/\beq\.\s*(?:\((\d+)\)|(\d+))/gi, (_, a, b) => "Equation " + (a || b))
      .replace(/\bno\.\s*(?=\d)/gi, "Number ")
      .replace(/\bpp\.\s*(\d+)\s*[–-]\s*(\d+)/gi, "pages $1 to $2")
      .replace(/\bp(p?)\.\s*(?=\d)/gi, (_, p) => p ? "pages " : "page ")));
  }

  const small = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
  const tens = "  twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
  const units = ["hundred", "thousand", "million", "billion", "trillion"];
  function number(n) {
    if (n < 20) return small[n];
    if (n < 100) return tens[Math.floor(n / 10)] + (n % 10 ? " " + small[n % 10] : "");
    let i = 0;
    while (i + 1 < units.length && 1000 ** (i + 1) <= n) i++;
    const d = i ? 1000 ** i : 100;
    return number(Math.floor(n / d)) + " " + units[i] + (n % d ? " " + number(n % d) : "");
  }
  const cue = "in|since|by|from|during|of|january|february|march|april|may|june|july|august|september|october|november|december";
  const before = new RegExp("\\b(?:" + cue + ")\\s+$", "i"), after = new RegExp("^\\s+(?:" + cue + ")\\b", "i");
  const ordinal = { one: "first", two: "second", three: "third", five: "fifth", eight: "eighth", nine: "ninth", twelve: "twelfth" };
  function digits(raw, suffix, i, text) {
    const [a, b] = raw.replaceAll(",", "").split("."), n = Number(a);
    if (a.length > 15) return [...a].map(c => small[c]).join(" ");
    if (b) return (a ? number(n) + " " : "") + "point " + [...b].map(c => small[c]).join(" ");
    if (suffix && suffix !== "s") return number(n).replace(/\w+$/, s => ordinal[s] || s.replace(/y$/, "ie") + "th");
    const right = text.slice(i + raw.length);
    const quantity = /^\s*(?:%|°|(?:percent|degrees|lux|hz|db|kg|[cmk]?m|mg|ml|min|mm|s|(?!(?:was|is|as|has|this|its|shows)\b)[a-z]+s)\b)/i.test(right);
    const year = /^\d{4}$/.test(raw) && (suffix || (!quantity && ((n >= 1900 && n <= 2099) || before.test(text.slice(0, i)) || after.test(right))));
    let s = number(n);
    if (year && (n < 2000 || n >= 2010)) {
      const rest = n % 100;
      s = number(Math.floor(n / 100)) + " " + (rest ? (rest < 10 ? "oh " : "") + number(rest) : "hundred");
    }
    return suffix ? s.replace(/y$/, "ie") + "s" : s;
  }

  const symbols = {
    "<": "less than", ">": "greater than", "=": "equals", "≤": "less than or equal to",
    "≥": "greater than or equal to", "±": "plus or minus", "×": "times", "&": "and", "+": "plus",
    "°C": "degrees Celsius", "°": "degrees", "%": "percent", "m²": "square meters", m2: "square meters",
    "R²": "R squared", R2: "R squared", "α": "alpha", "β": "beta", "χ²": "chi squared", "η²": "eta squared",
  };
  function word(w, has) {
    const s = w.toLowerCase(), spell = x => [...x.replaceAll("'", "")].join(" ");
    if (/^[A-Z]{2,}s?$/.test(w) && (w.length < 4 || w.endsWith("s") || !has(s))) return spell(w);
    if (has(s) || w.length === 1) return w;
    // 这版英文词典漏了 or，借同音词把它念出来。
    if (s === "or" && has("oar")) return "oar";
    if (s.endsWith("'s") && has(s.slice(0, -2))) return w.slice(0, -2);
    const m = s.match(/^(.+?)(es|s|ed|ing|ly)$/);
    if (m) {
      const root = [m[1], m[1] + "e", m[1].replace(/i$/, "y"), m[1].replace(/(.)\1$/, "$1")].find(has);
      if (root) {
        const endings = { s: ["s", "es"], es: ["es", "s"], ed: ["ed", "d"], ing: ["ing"], ly: ["ly"] };
        return endings[m[2]].map(e => root + e).find(has) || root;
      }
    }
    for (let i = 3; i <= s.length - 3; i++) {
      if (has(s.slice(0, i)) && has(s.slice(i))) return s.slice(0, i) + " " + s.slice(i);
    }
    if (s.length <= 5) return spell(w);
    // 词典只能问有没有，先试同音节常见的补写法，找不到才逐字母念。
    return s.replaceAll("'", "").match(/[^aeiouy]*[aeiouy]+(?:[^aeiouy](?![aeiouy]))*|[^aeiouy]+/g).map(part => {
      return [part, part + "e", part + "h", part.replace(/y$/, "i")].find(has) || spell(part);
    }).join(" ");
  }

  function plain(text, has) {
    const mixed = east.test(text);
    if (mixed && !/[a-z]/i.test(text)) return text;
    let s = text.replace(/(?<=[a-z])’(?=[a-z])/gi, "'").replace(/(?<=[a-z])[‐‑–/-](?=[a-z])/gi, " ");
    s = s.replace(/°C|[χη]²|(?<![a-zA-Z])[mR](?:²|2(?!\d))|[<>=≤≥±×&+°%αβ]/g, (x, i) => {
      if (!mixed) return " " + symbols[x] + " ";
      const a = s.slice(0, i), b = s.slice(i + x.length);
      if (!/[a-z]/i.test(x) && !/[a-z]\s*$/i.test(a) && !/^\s*[a-z]/i.test(b)) return x;
      return (/[a-z\d]$/i.test(a) ? " " : "") + symbols[x] + (/^[a-z\d]/i.test(b) ? " " : "");
    });
    if (!mixed) s = s.replace(/(?<=\d)\s*[–-]\s*(?=\d)/g, " to ")
      .replace(/[-−](?=\.?\d)/g, " minus ")
      .replace(/(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d*\.\d+|\d+)(?:(st|nd|rd|th|s)\b)?/g,
        (_, x, end, i, all) => " " + digits(x, end, i, all) + " ");
    s = s.replace(/[a-z]+(?:'[a-z]+)*/gi, w => word(w, has));
    return mixed ? s : clean(s.replace(/\(\s+/g, "("));
  }

  function lexicon(text, tokens) {
    const allowed = new Set(tokens.split(/\r?\n/).map(s => s.replace(/\s+\d+$/, "") || " "));
    const seen = new Set(), out = [];
    const pairs = Object.entries({
      "ʔˌn̩": "tᵊn", "ʔn̩": "tᵊn", "n̩": "ᵊn", "l̩": "ᵊl", "aɪ": "I", "aʊ": "W", "dʒ": "ʤ",
      "eɪ": "A", "tʃ": "ʧ", "ɔɪ": "Y", "oʊ": "O", "əl": "ᵊl", "ɜːɹ": "ɜɹ", "ɜː": "ɜɹ", "ɚ": "əɹ",
      "oːɹ": "ɔɹ", "ɔːɹ": "ɔɹ", "ɐ": "ə", r: "ɹ", x: "k", "ʔ": "t", e: "A", "ː": "", "ʲ": "", "̩": "", "̃": "",
      "ɹɹ": "ɹ",
    });
    for (const m of text.matchAll(/^(?!#)(\S+)[ \t]*\|\|(.+)$/gm)) {
      const w = m[1].toLowerCase();
      if (seen.has(w)) continue;
      let s = m[2].replace(/\s/g, "").replace(/([aeoɔ])([ˈˌ])([ɪʊ])/g, "$2$1$3")
        .replace(/([dt])([ˈˌ])([ʒʃ])/g, "$1$3$2");
      for (const [a, b] of pairs) if (s.includes(a)) s = s.replaceAll(a, b);
      const phones = [...s];
      if (!phones.length || !phones.every(x => allowed.has(x))) continue;
      seen.add(w);
      out.push(w + " " + phones.join(" "));
    }
    return out.join("\n");
  }
  // 拆开存的重音：TeX 的记号在字母前（“M¨uller”“Nikoli´c”），别的软件在字母后（“Gru¨n”“fac¸ade”）。
  // 只在拉丁字母之间找，配得上哪个字母就给哪个；都配不上、是引号或撇号（“`low vision´”“people´s”）的，不动
  const MARK = { "¨": ["\u0308", "aeiouy"], "´": ["\u0301", "aeiouyı"], "`": ["\u0300", "aeiou"], "¸": ["\u0327", "cst"], "˜": ["\u0303", "nao"], "ˇ": ["\u030c", "cszrendt"] };
  const accents = (text) => !/[¨´`¸˜ˇ]/.test(text) ? text : text
    .replace(/(?<=[A-Za-z])´(?=(?:s|t|re|ve|ll|d|m)(?![\p{L}\p{M}¨´`¸˜ˇ]))/gu, "’")
    .replace(/(?<![\p{L}´`])(\p{Lu}) ([¨´])(?=[aeiouyı]\p{Ll})/gu, "$1$2") // “H ¨olscher”
    .replace(/[¨´`¸˜ˇ]/g, (k, i, all) => {
      const [mark, set] = MARK[k], a = all[i - 1] || "", b = all[i + 1] || "", latin = (c) => /[A-Za-z\u00c0-\u024f]/.test(c), last = !latin(all[i + 2] || "") && !/[¨´`¸˜ˇ]/.test(all[i + 2] || "");
      const takes = (c) => c && set.includes(c.toLowerCase()), slavic = k === "´" && /[cnsz]/i.test(b) && last && takes(a);
      let left = takes(a), right = takes(b) || slavic;
      if (!latin(a) && !(k !== "`" && /\p{Lu}/u.test(b) && latin(all[i + 2] || ""))) return k;
      if (!latin(b) && (k === "`" || /(?:^|[\s([“])[`´‘][^`´‘’]*$/.test(all.slice(0, i)))) return k; // 后引号
      if (left && right) { const next = slavic || b === "ı" || /y/i.test(a) || (k === "`" && a !== "ı") || (k === "˜" && !/n/i.test(a) && /n/i.test(b)) || (k === "ˇ" && /[cszr]/i.test(b)); left = !next; right = next; }
      return left ? mark : right ? "\ue000" + mark : k;
    }).replace(/\ue000(\p{M})(\p{L})/gu, "$2$1").replace(/ı(?=\u0301)/g, "i").normalize("NFC");

  return { tidy, plain, lexicon, unlink, uncite, span, accents, sums };
})();

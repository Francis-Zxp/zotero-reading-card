/* 读论文提问卡 1.5.1：MinerU 精准解析。把截下来的一张表格图交给 MinerU（mineru.net），拿回表格的 HTML，用来逐格核对。
   过程：先要一个上传地址（POST /api/v4/file-urls/batch），把图片 PUT 上去，MinerU 自己开始识别；
   隔一阵问一次结果（GET /api/v4/extract-results/batch/{batch_id}），好了就下载结果压缩包，从里面的 content_list.json 取出表格。
   令牌放 Firefox 的密码库（和 RCAI 的密钥一样），不进 prefs.js，不写日志。
   ai.js 之后读进来，用它的 RCAI（借主窗口的 fetch、计时器、AbortController）。接口说明：https://mineru.net/apiManage/docs */

var RCMinerU = {
  ORIGIN: "chrome://readingcard",
  REALM: "读论文提问卡 MinerU 令牌",
  WHO: "https://mineru.net", // 密码库里的“用户名”：说明这个令牌是哪个服务的
  BASE: "https://mineru.net",
  // 识别中的各个状态，给人看的话
  STAGE: {
    "waiting-file": "等 MinerU 收到图片…",
    pending: "MinerU 排队中…",
    running: "MinerU 正在识别…",
    converting: "MinerU 正在整理结果…",
  },

  /* ---- 令牌：Firefox 的密码库，存法和 RCAI.setKey 一样 ---- */
  async logins() {
    const L = Services.logins;
    try {
      if (L.searchLoginsAsync) return await L.searchLoginsAsync({ origin: this.ORIGIN, httpRealm: this.REALM });
    } catch (e) {}
    return L.findLogins(this.ORIGIN, null, this.REALM);
  },
  async token() {
    const l = (await this.logins()).find((x) => x.username === this.WHO);
    return l ? l.password : "";
  },
  async setToken(t) {
    const tok = String(t || "").trim(); // 复制令牌时常带上空格、换行
    const L = Services.logins;
    const old = (await this.logins()).find((x) => x.username === this.WHO);
    if (!tok) {
      if (old) L.removeLogin(old);
      return;
    }
    const Info = Components.Constructor("@mozilla.org/login-manager/loginInfo;1", Components.interfaces.nsILoginInfo, "init");
    const info = new Info(this.ORIGIN, null, this.REALM, this.WHO, tok, "", "");
    if (old) {
      if (old.password !== tok) L.modifyLogin(old, info);
    } else if (L.addLoginAsync) await L.addLoginAsync(info);
    else L.addLogin(info);
  },

  /* ---- 出错时给人看的话：说是什么问题、怎么办。e.rcKind 说是哪一类 ---- */
  SAY: {
    "mineru-token": (d) =>
      d ? `MinerU 不认这个令牌：可能填错了，或者过期了（${d}）。到 mineru.net 重新建一个令牌，再填一次。` : "还没填 MinerU 令牌。到 mineru.net 登录，在“API 管理”里新建一个令牌，复制过来填上。",
    "mineru-quota": (d) => `MinerU 的解析额度用完了，或者一时请求太多（${d}）。等一会儿，或者明天再试。`,
    "mineru-fail": (d) => `MinerU 这次没识别成${d ? "：" + d : ""}。`,
    "mineru-timeout": (d, n) => `等了 ${n} 秒，MinerU 还没识别完。它那边可能在排队，过一会儿再试。`,
    "mineru-cors": () => "MinerU 拒绝了这次请求（HTTP 403：Invalid CORS request）。它不接受带“网页来源”（Origin）的请求，而这次带上了。这要改插件，请把这句话告诉作者。",
    "mineru-net": (d) => `连不上 MinerU${d ? "（" + d + "）" : ""}。检查网络和代理。`,
    "mineru-zip": (d) => `MinerU 的结果没读出来${d ? "：" + d : ""}。再试一次。`,
    stop: () => "已停止。",
  },
  err(kind, detail, n) {
    const f = this.SAY[kind] || this.SAY["mineru-fail"];
    const e = new Error(f(detail || "", n));
    e.rcKind = kind;
    e.detail = detail || "";
    return e;
  },

  /* data_id：MinerU 要求 [A-Za-z0-9_.-]，最长 64 */
  dataId() {
    return ("rc_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 10)).slice(0, 64);
  },

  /* 图片的字节 → Uint8Array。不用带类型的 Blob：那样 fetch 会自己加 Content-Type，上传地址的签名就对不上 */
  async bytesOf(b) {
    if (!b) return null;
    if (typeof b.byteLength === "number") {
      if (b.buffer) return new Uint8Array(b.buffer, b.byteOffset || 0, b.byteLength); // Uint8Array 之类、DataView
      return new Uint8Array(b); // ArrayBuffer
    }
    if (typeof b.arrayBuffer === "function") return new Uint8Array(await b.arrayBuffer()); // Blob、File
    if (Array.isArray(b)) return Uint8Array.from(b);
    return null;
  },

  /* 一次解析的“开关”：外面的停止和总的等待时间，都落到同一个 AbortController 上。r.why 说是谁停的 */
  run(outer, timeout) {
    const AC = RCAI.ctor("AbortController");
    const setT = RCAI.fn("setTimeout");
    const clearT = RCAI.fn("clearTimeout");
    const ac = new AC();
    const r = { signal: ac.signal, why: "", timeout };
    const halt = (w) => {
      if (!r.why) r.why = w;
      ac.abort();
    };
    const onAbort = () => halt("stop");
    if (outer) {
      if (outer.aborted) onAbort();
      else outer.addEventListener("abort", onAbort);
    }
    const timer = setT(() => halt("mineru-timeout"), timeout);
    // 等 ms 毫秒；中途被停止或超时，马上结束（抛错）
    r.sleep = (ms) =>
      new Promise((ok, no) => {
        if (ac.signal.aborted) return no(new Error("aborted"));
        const off = () => {
          clearT(t);
          no(new Error("aborted"));
        };
        const t = setT(() => {
          ac.signal.removeEventListener("abort", off);
          ok();
        }, ms);
        ac.signal.addEventListener("abort", off, { once: true });
      });
    r.end = () => {
      clearT(timer);
      if (outer) outer.removeEventListener("abort", onAbort);
    };
    return r;
  },
  // 出了错：已经说清楚的照抛；被停止、超时的说是哪一个；别的都算连不上
  lost(r, e) {
    if (e && e.rcKind) return e;
    if (r.why) return this.err(r.why, "", Math.round(r.timeout / 1000));
    return this.err("mineru-net");
  },

  /* ---- 请求 ---- */
  // 不带 cookie。Zotero 这边发的请求本来不带 Origin（MinerU 见到 Origin 就回 403）
  async send(r, url, init) {
    const fetchF = RCAI.fn("fetch");
    const g = r.guard && r.guard();
    if (g) throw Object.assign(new Error(g), { rcKind: "fig-conn" });
    try {
      return await fetchF(url, { ...init, signal: r.signal, credentials: "omit" });
    } catch (e) {
      throw this.lost(r, e);
    }
  },
  async text(r, res) {
    try {
      return await res.text();
    } catch (e) {
      throw this.lost(r, e);
    }
  },
  isCors(status, text) {
    return status === 403 && /invalid cors/i.test(String(text || ""));
  },
  // 带令牌的接口（申请上传、问结果）：回的是 { code, msg, data }，code 是 0 才算成
  async api(r, method, url, token, json) {
    const headers = { Authorization: "Bearer " + token, Accept: "application/json" };
    if (json) headers["Content-Type"] = "application/json";
    const res = await this.send(r, url, { method, headers, body: json ? JSON.stringify(json) : undefined });
    return this.check(res.status, await this.text(r, res));
  },
  check(status, text) {
    const t = String(text || "");
    if (this.isCors(status, t)) throw this.err("mineru-cors");
    let j = null;
    try {
      j = JSON.parse(t);
    } catch (e) {}
    if (!j || typeof j !== "object") j = null;
    const code = String((j && (j.code ?? j.msgCode)) ?? "");
    const http = status >= 200 && status < 300;
    if (http && j && code === "0") return j.data || {};
    let msg = String((j ? j.msg || j.message : t) || "").replace(/\s+/g, " ").trim();
    if (/^<(?:!doctype|html|\?xml)/i.test(msg)) msg = ""; // 网页（服务器的错误页），不照搬
    const d = [http ? "" : "HTTP " + status, code && code !== "0" ? code : "", msg.slice(0, 160)].filter(Boolean).join("，");
    if (status === 401 || code === "A0202" || code === "A0211" || /login required/i.test(t)) throw this.err("mineru-token", d);
    if (status === 429 || code === "-60018" || code === "-60019") throw this.err("mineru-quota", d);
    throw this.err("mineru-fail", d || "回的内容看不懂");
  },
  // 把图片 PUT 到上传地址：不带 Content-Type（地址是签好名的，多一个头签名就对不上），也不带令牌
  async upload(r, url, bytes) {
    const res = await this.send(r, url, { method: "PUT", body: bytes });
    if (res.ok) return;
    if (this.isCors(res.status, await this.text(r, res))) throw this.err("mineru-cors");
    throw this.err("mineru-fail", `上传图片没成功（HTTP ${res.status}）`);
  },
  // 隔一阵问一次：pollFirst 起，每次翻倍，最多 pollMax。返回结果压缩包的地址
  async wait(r, o) {
    let gap = o.pollFirst;
    for (;;) {
      await r.sleep(gap);
      gap = Math.min(gap * 2, o.pollMax);
      const d = await this.api(r, "GET", o.base + "/api/v4/extract-results/batch/" + encodeURIComponent(o.id), o.token);
      const list = Array.isArray(d.extract_result) ? d.extract_result : [];
      const x = list.find((it) => it && it.data_id === o.dataId) || list[0] || {};
      const st = String(x.state || "");
      if (st === "done") {
        if (!x.full_zip_url) throw this.err("mineru-fail", "识别完了，但没给结果的下载地址");
        return x.full_zip_url;
      }
      if (st === "failed") throw this.err("mineru-fail", String(x.err_msg || "").slice(0, 160));
      o.stage(this.STAGE[st] || "MinerU 正在识别…");
    }
  },
  // 下载结果压缩包（公开地址，不带令牌）
  async download(r, url) {
    const res = await this.send(r, url, { method: "GET" });
    if (!res.ok) {
      if (this.isCors(res.status, await this.text(r, res))) throw this.err("mineru-cors");
      throw this.err("mineru-zip", `下载结果没成功（HTTP ${res.status}）`);
    }
    try {
      return new Uint8Array(await res.arrayBuffer());
    } catch (e) {
      throw this.lost(r, e);
    }
  },

  /* ---- 结果压缩包 ---- */
  // 要读哪几个文件：表格清单（*_content_list.json → content_list.json → 别的 .json 里第一个是数组的），文字稿（full.md → 别的 .md）
  pick(names) {
    const files = names.filter((n) => n && !/\/$/.test(n));
    const base = (n) => n.replace(/\\/g, "/").split("/").pop().toLowerCase();
    const lists = files.filter((n) => base(n).endsWith("content_list.json"));
    const named = [...lists.filter((n) => base(n).endsWith("_content_list.json")), ...lists.filter((n) => !base(n).endsWith("_content_list.json"))];
    const other = files.filter((n) => base(n).endsWith(".json") && !named.includes(n));
    const mds = files.filter((n) => base(n).endsWith(".md"));
    return { lists: [...named, ...other], md: mds.find((n) => base(n) === "full.md") || mds[0] || "" };
  },
  file(path) {
    if (typeof Zotero !== "undefined" && Zotero.File && Zotero.File.pathToFile) return Zotero.File.pathToFile(path);
    const f = Components.classes["@mozilla.org/file/local;1"].createInstance(Components.interfaces.nsIFile);
    f.initWithPath(path);
    return f;
  },
  // 压缩包里的一个文件 → 字符串，按 UTF-8 解码（中文、日文、−0.30 里的减号都不乱）
  readEntry(zr, name) {
    const cis = Components.classes["@mozilla.org/intl/converter-input-stream;1"].createInstance(Components.interfaces.nsIConverterInputStream);
    cis.init(zr.getInputStream(name), "UTF-8", 0, 0xfffd);
    try {
      let s = "";
      const o = {};
      while (cis.readString(0xffffffff, o)) s += o.value;
      return s.replace(/^\uFEFF/, "");
    } finally {
      cis.close();
    }
  },
  // 写进临时文件，用 Firefox 自带的 nsIZipReader 打开，读出要的文件；最后关掉、删掉临时文件
  async unzip(bytes) {
    const path = PathUtils.join(PathUtils.tempDir, "readingcard-mineru-" + this.dataId() + ".zip");
    let zr = null;
    try {
      await IOUtils.write(path, bytes);
      zr = Components.classes["@mozilla.org/libjar/zip-reader;1"].createInstance(Components.interfaces.nsIZipReader);
      zr.open(this.file(path));
      const names = [];
      const en = zr.findEntries(null);
      while (en.hasMore()) names.push(en.getNext());
      const p = this.pick(names);
      const markdown = p.md ? this.readEntry(zr, p.md) : "";
      let contentList = null;
      for (const n of p.lists) {
        let v = null;
        try {
          v = JSON.parse(this.readEntry(zr, n));
        } catch (e) {
          continue;
        }
        if (Array.isArray(v)) {
          contentList = v;
          break;
        }
      }
      if (!contentList && !markdown.trim()) throw this.err("mineru-zip", "结果包里没有 content_list.json，也没有 full.md");
      return { markdown, contentList: contentList || [] };
    } catch (e) {
      if (e && e.rcKind) throw e;
      const x = this.err("mineru-zip", "压缩包打不开");
      x.cause = e;
      throw x;
    } finally {
      if (zr)
        try {
          zr.close();
        } catch (e) {}
      try {
        await IOUtils.remove(path, { ignoreAbsent: true });
      } catch (e) {}
    }
  },

  /* ---- 从结果里挑表格（纯函数，不碰网络，可以单独测）----
     content_list 里 type 是 "table"、有 table_body 的每一项 → tables（table_body 原样保留，可能包着 <html><body>）；
     tableHtml 是第一张表；清单里没有表、文字稿里有 <table> 的，取文字稿里第一个完整的 <table>…</table>。都没有就是 ""（调用的地方另想办法） */
  extractTable(markdown, contentList) {
    const list = Array.isArray(contentList) ? contentList : [];
    const tables = list
      .filter((it) => it && it.type === "table" && typeof it.table_body === "string" && it.table_body.trim())
      .map((it) => ({ html: it.table_body, caption: it.table_caption || [], footnote: it.table_footnote || [], bbox: it.bbox || null }));
    return { tableHtml: tables.length ? tables[0].html : this.tableIn(markdown), tables };
  },
  // 文字稿里第一个完整的 <table>…</table>（表里套表也算到最外层的结尾）
  tableIn(md) {
    const s = String(md || "");
    const re = /<(\/?)table\b[^>]*>/gi;
    let depth = 0;
    let start = -1;
    let m;
    while ((m = re.exec(s))) {
      if (!m[1]) {
        if (depth++ === 0) start = m.index;
      } else if (depth > 0 && --depth === 0) return s.slice(start, m.index + m[0].length);
    }
    return "";
  },

  /* ---- 一张图 → 表格 ----
     返回 { ok: true, tableHtml, tables, markdown, contentList }；出错抛 err（rcKind：mineru-token / mineru-quota / mineru-fail /
     mineru-timeout / mineru-cors / mineru-net / mineru-zip / stop）。onStage(一句短话) 报进度。token 不给就用密码库里存的 */
  async parseImage(bytes, { name = "crop.png", token, signal, onStage, guard, base = "https://mineru.net", pollFirst = 2000, pollMax = 15000, timeout = 300000, language = "en" } = {}) {
    const tok = String((token === undefined || token === null ? await this.token() : token) || "").trim();
    if (!tok) throw this.err("mineru-token");
    const body = await this.bytesOf(bytes);
    if (!body || !body.byteLength) throw this.err("mineru-fail", "图片是空的");
    const root = String(base || this.BASE).replace(/\/+$/, "");
    let said = "";
    const stage = (t) => {
      if (t === said || typeof onStage !== "function") return;
      said = t;
      try {
        onStage(t);
      } catch (e) {}
    };
    const r = this.run(signal, Math.max(1000, Number(timeout) || 300000));
    r.guard = guard; // 读图任务的连接改过了（看图设置、MinerU 令牌）：下一次请求之前停下
    try {
      stage("上传图片…");
      const dataId = this.dataId();
      const req = { files: [{ name: String(name || "crop.png"), data_id: dataId }], model_version: "vlm", enable_table: true, enable_formula: true, language };
      const d = await this.api(r, "POST", root + "/api/v4/file-urls/batch", tok, req);
      const put = Array.isArray(d.file_urls) ? d.file_urls[0] : "";
      if (!d.batch_id || !put) throw this.err("mineru-fail", "没拿到上传地址");
      await this.upload(r, put, body);
      stage("MinerU 正在识别…");
      const first = Math.max(10, Number(pollFirst) || 2000);
      const zipUrl = await this.wait(r, { base: root, id: d.batch_id, token: tok, dataId, pollFirst: first, pollMax: Math.max(first, Number(pollMax) || 15000), stage });
      stage("下载结果…");
      const got = await this.unzip(await this.download(r, zipUrl));
      if (r.why) throw this.lost(r, null); // 读压缩包的时候被停了
      const t = this.extractTable(got.markdown, got.contentList);
      return { ok: true, tableHtml: t.tableHtml, tables: t.tables, markdown: got.markdown, contentList: got.contentList };
    } catch (e) {
      throw this.lost(r, e);
    } finally {
      r.end();
    }
  },
};

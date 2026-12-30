/* 读论文提问卡 · 自动更新
 *
 * 1.4.0：清单里的 update_url 只要不是 https，Zotero 10 就把整个插件停用（“Updates for add-on … must be provided over HTTPS.”，
 * 试验见 开发\更新试验\结论.md），当时没有 https 地址，所以更新由插件自己做：读“发布文件夹”里的 latest.json → 核对 sha256 →
 * AddonManager.getInstallForURL(file:///…, {hash}) → 有人在写就先暂存（postpone，下次启动 Zotero 自动换上），
 * 空下来再当场换上（continuePostponedInstall，约 0.2 秒）。
 * 1.4.1：公开到 GitHub。发布文件夹就是公开仓库 main 分支的 release/，网址
 *   https://raw.githubusercontent.com/Francis-Zxp/zotero-reading-card/main/release
 * 安装包里的 content/update-source.json 指着它；清单的 update_url 是同一个文件夹里的 update.json，Zotero 自己每天也查一次。
 * 两条路查到同一版时不会装两次：Zotero 自己下载的新版也先经过这里的升级监听（offer），见 offer / screen 前面的说明。
 *
 * 接入（bootstrap.js 的 startup 里，ReadingCard.init 之后）：
 *   Services.scriptloader.loadSubScript(rootURI + "content/updater.js");      // 定义 RCUpdater
 *   RCUpdater.init({ id, version, rootURI,
 *     isBusy: () => ReadingCard.updateBusy(),           // 返回 "" 表示可以换；否则返回一句原因（“计时中”“正在输入”…）
 *     beforeInstall: () => ReadingCard.beforeUpdate(),  // 换之前存好。返回 { ok, why, carry }：ok 为 false 就不换（留着暂存，下次启动换上）；
 *                                                       // carry 是一个小对象，新版在 onUpdated 里拿到
 *     onState: (s) => ReadingCard.onUpdateState(s),     // 卡上的“新版本已就绪”小标签
 *     onUpdated: (info) => ReadingCard.onUpdated(info), // 新版第一次启动时调一次：{ kind, from, to, notes, carry }
 *   });
 *   shutdown 里（APP_SHUTDOWN 也要）：RCUpdater.shutdown();
 *
 * 1.4.0 起放在 src\content\ 里（试验那一份在 开发\更新试验\）。和试验版的不同：
 *   - beforeInstall 能说“不换”：有卡没存上时不换，暂存的留着，下次启动 Zotero 换上；退回上一版也一样先存好，存不上就不退；
 *   - setAuto(on) 开关自动更新；rollbackTarget() 告诉界面能退到哪一版；
 *   - 退回过的版本被手动装进来、正在等空下来时，定时检查不把状态改成“跳过”。
 * 1.4.1：网址用 XMLHttpRequest 读（有超时，HTTP 出错、连不上都说得清）；状态里多一个 remote（发布文件夹是不是网址）和 net
 *   （网址读不到时是哪一种：down 连不上、超时、服务器出错；missing 地址上没有、内容不对），界面按它们说“连不上更新地址”
 *   “更新地址上找不到新版信息”还是“找不到发布文件夹”；Zotero 自己下载的新版（update.json）：退回过的版本、自动更新关着时取消
 *   （在等的时候关掉自动更新也取消），别的也等空下来再换，等之前先把现在这一版存进更新备份；在等的那份没了（被取消、没装成）就不再等它；
 *   退回时核对旧版的大小、sha256、版本号。安装包按“多久没收到新数据”算超时，整个下载另有上限。
 *
 * 设置（前缀默认 extensions.zotero.readingcard.update.，可在 init 里用 prefPrefix 换）：
 *   dir          发布文件夹。本机路径 / 网盘同步文件夹 / \\server\share 都行；也可以是 https:// 开头的网址。
 *                不设就用安装包里 content/update-source.json 的 {"dir": …}（打包时写进去），再没有就不检查。
 *   auto         true（默认）：空下来自动换上；false：只提示，点了“现在更新”才换。
 *   intervalH    多少小时查一次（默认 3，最少 0.25）。启动后 firstDelaySec（默认 20）秒先查一次。
 *   idlePollSec  已就绪时多久看一次是否空下来（默认 5）；idleQuietSec 要连续空多久才换（默认 20）。
 *   retryMin     自动检查出错（多半是安装包还没拷完）后多少分钟再试（默认 10）。
 *   timeoutSec   网址多少秒没有回应就不等了（默认 30）。读 latest.json 按整个请求算；下载安装包按多久没收到新数据算。
 *   downloadMaxSec  下载一个安装包最多多少秒（默认 600），慢慢下、一直有数据也不超过它。
 *   skip         退回过的版本（逗号分开），这些版本不再自动装。
 *   lastSeen / justUpdated / lastCheck   内部记账。
 *
 * 发布文件夹里的 latest.json（打包脚本写，见 发布打包.py）：
 *   { "id": "reading-card@local.zotero", "version": "1.4.1", "file": "reading-card-1.4.1.xpi",
 *     "sha256": "<64 位十六进制>", "size": 123456, "minZotero": "7.0", "date": "…", "notes": "这一版改了什么",
 *     "history": [ { "version": "1.4.0", "file": "读论文提问卡-1.4.0.xpi", "sha256": "…", "size": 156525 } ] }
 *   file 只能是发布文件夹里面的相对路径；history 里的旧版和它放在同一个文件夹里，“退回上一版”按相对路径找得到。
 */
var RCUpdater = (function () {
  const { setTimeout, clearTimeout } = ChromeUtils.importESModule("resource://gre/modules/Timer.sys.mjs");
  // Zotero 7.0 早期的 Gecko 115 万一还没有 .sys.mjs，退回老的 .jsm（都没有就整个更新器不加载，bootstrap 里接住，提问卡照常用）
  const { AddonManager } = (() => {
    try {
      return ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
    } catch (e) {
      return ChromeUtils.import("resource://gre/modules/AddonManager.jsm");
    }
  })();
  const vc = (a, b) => Services.vc.compare(String(a || "0"), String(b || "0"));
  const ERR = {};
  for (const k in AddonManager) if (k.startsWith("ERROR_") && typeof AddonManager[k] == "number") ERR[AddonManager[k]] = k;
  const pick = (L) => (L ? { version: L.version, notes: L.notes || "", date: L.date || "" } : null);
  const verified = new WeakMap(); // 安装器 → 下载时核过的 sha256，放行前再核一次原件

  const U = {
    o: null,
    state: { status: "idle" },
    _dead: true,
    _t: 0,
    _idleT: 0,
    _gateT: 0,
    _cleanT: 0,
    _sym: null,
    _pending: null, // 自己准备好的 AddonInstall（暂存或待装）
    _resume: null, // 别处来的新版（Zotero 自己的后台检查、手动拖进来的）被拦下后，放行用的函数
    _resumeBg: false, // 1.4.1：_resume 是 Zotero 按 update.json 自己下载的（关掉自动更新时取消它；用户自己装的不动）
    _resumeTok: null, // 1.4.1：认 _resume 那份安装的事件用（换了、丢掉了以后，旧那份的“取消”“失败”不再算数）
    _info: null, // 待装那一版的 { version, notes, date }
    _applying: false,
    _applyingNow: "",
    _checking: false,
    _quietSince: 0,
    _staging: "", // 1.4.1：自己正在暂存（postpone）的那一版：Zotero 这时也会回调 offer，认得出是自己的
    _remote: false, // 1.4.1：发布文件夹是不是网址（界面按它换说法）
    _L: null, // 1.4.1：最近读到的 latest.json { dir, at, L }，“退回上一版”能退到哪一版时先用它，免得每次都再读一遍网址

    init(o) {
      this.o = Object.assign(
        {
          prefPrefix: "extensions.zotero.readingcard.update.",
          defaultDir: "",
          backupDir: PathUtils.join(Zotero.DataDirectory.dir, "reading-card", "更新备份"),
          keepBackups: 3,
          gateNative: true,
          isBusy: () => "",
          beforeInstall: async () => null,
          onState: () => {},
          onUpdated: () => {},
          log: (m) => Zotero.debug("[读论文提问卡·更新] " + m),
        },
        o
      );
      this._dead = false;
      this._quietSince = Date.now();
      this.state = { status: "idle", current: this.o.version, why: "" };
      this.announce();
      if (this.o.gateNative) this.gate();
      this.schedule(this.num("firstDelaySec", 20) * 1000);
      this._cleanT = setTimeout(() => this.cleanStale(), 3000);
      return this;
    },

    shutdown() {
      this._dead = true;
      clearTimeout(this._t);
      clearTimeout(this._idleT);
      clearTimeout(this._gateT);
      clearTimeout(this._cleanT);
      this._t = this._idleT = this._gateT = this._cleanT = 0;
      if (this._sym) {
        try {
          AddonManager.removeUpgradeListener(this._sym);
        } catch (e) {}
        this._sym = null;
      }
      // 暂存（postpone）的新版不取消：Zotero 下次启动会自动装上，这正是想要的
    },

    /* ---------- 设置 ---------- */
    pref(name, def) {
      const k = this.o.prefPrefix + name, P = Services.prefs;
      try {
        const t = P.getPrefType(k);
        if (t === P.PREF_STRING) return P.getStringPref(k);
        if (t === P.PREF_INT) return P.getIntPref(k);
        if (t === P.PREF_BOOL) return P.getBoolPref(k);
      } catch (e) {}
      return def;
    },
    setPref(name, v) {
      const k = this.o.prefPrefix + name, P = Services.prefs;
      try {
        if (typeof v === "boolean") P.setBoolPref(k, v);
        else if (typeof v === "number") P.setIntPref(k, Math.round(v));
        else P.setStringPref(k, String(v));
      } catch (e) {
        this.o.log("写设置失败 " + k + "：" + e);
      }
    },
    num(name, def) {
      const v = Number(this.pref(name, def));
      return Number.isFinite(v) && v >= 0 ? v : def;
    },
    skipped(v) {
      return String(this.pref("skip", "")).split(",").map((s) => s.trim()).includes(String(v));
    },
    addSkip(v) {
      const list = String(this.pref("skip", "")).split(",").map((s) => s.trim()).filter(Boolean);
      if (!list.includes(String(v))) list.push(String(v));
      this.setPref("skip", list.slice(-10).join(","));
    },
    /* 1.4.0：正在用的这一版是用户要的（退回以后又手动装回来的），从跳过名单里去掉；以后从它退回时 rollback 会重新记上。
       不去掉的话，“退回上一版”会越过它，退到更早的一版 */
    unskip(v) {
      const list = String(this.pref("skip", "")).split(",").map((s) => s.trim()).filter(Boolean);
      const next = list.filter((x) => x !== String(v));
      if (next.length !== list.length) this.setPref("skip", next.join(","));
    },

    async dir() {
      let d = String(this.pref("dir", "") || "").trim() || this.o.defaultDir;
      if (!d && this.o.rootURI) {
        // 打包时写进安装包的 content/update-source.json（jar: 地址里有 @，用 getResourceAsync；老版本 Zotero 退回同步读）
        try {
          const url = this.o.rootURI + "content/update-source.json";
          const txt = Zotero.File.getResourceAsync ? await Zotero.File.getResourceAsync(url) : Zotero.File.getContentsFromURL(url);
          d = JSON.parse(String(txt).replace(/^\uFEFF/, "")).dir || "";
        } catch (e) {}
      }
      d = String(d || "").trim();
      if (/^file:\/\//i.test(d)) {
        try {
          d = Services.io.newURI(d).QueryInterface(Ci.nsIFileURL).file.path;
        } catch (e) {}
      } else if (d && !this.isRemote(d)) {
        try {
          d = PathUtils.normalize(d);
        } catch (e) {}
      }
      return d;
    },
    isRemote(d) {
      // 远程只认 https；本机回环地址只是为了测试
      return /^https:\/\//i.test(d) || /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/i.test(d);
    },

    /* ---------- 状态 ---------- */
    set(patch) {
      const prev = this.state || {};
      const next = Object.assign({}, prev, patch, { current: this.o.version, remote: !!this._remote });
      if (!("why" in patch)) next.why = "";
      if (!("net" in patch)) next.net = "";
      this.state = next;
      const pl = prev.latest || {}, nl = next.latest || {};
      const changed = prev.status !== next.status || prev.why !== next.why || prev.remote !== next.remote || prev.net !== next.net || pl.version !== nl.version || pl.notes !== nl.notes;
      if (changed && !this._dead) {
        try {
          this.o.onState(next);
        } catch (e) {
          this.o.log("onState 出错：" + e);
        }
      }
      return next;
    },

    /* 新版第一次跑：告诉卡片“刚从哪一版换过来”。in-session 升级时 Zotero 给新版的理由码是 ADDON_INSTALL(5)，
       重启时装上的是 APP_STARTUP(1)，都看不出是更新，所以靠自己记的 lastSeen / justUpdated */
    announce() {
      this.unskip(this.o.version);
      let info = null;
      const raw = this.pref("justUpdated", "");
      if (raw) {
        try {
          info = JSON.parse(raw);
        } catch (e) {}
        this.setPref("justUpdated", "");
      }
      if (info && info.to !== this.o.version) info = null; // 记的是别的版本（没装成），不算
      const last = this.pref("lastSeen", "");
      if (!info && last !== this.o.version) info = { from: last, to: this.o.version, notes: "" };
      this.setPref("lastSeen", this.o.version);
      if (!info) return;
      info.kind = !info.from ? "first" : vc(info.to, info.from) < 0 ? "rollback" : "update";
      this.state.updated = info;
      setTimeout(() => {
        if (this._dead) return;
        try {
          this.o.onUpdated(info);
        } catch (e) {
          this.o.log("onUpdated 出错：" + e);
        }
      }, 0);
    },

    /* ---------- 查 ---------- */
    schedule(ms) {
      if (this._dead) return;
      clearTimeout(this._t);
      this._t = setTimeout(async () => {
        this._t = 0;
        try {
          await this.check();
        } catch (e) {}
        if (this._dead || this._t) return; // check() 出错时已经自己排了 10 分钟后再试
        this.schedule(Math.max(0.25, this.num("intervalH", 3)) * 3600000);
      }, ms);
    },

    async check({ manual = false } = {}) {
      if (this._dead || this._checking || this._applying) return this.state;
      this._checking = true;
      try {
        const dir = await this.dir();
        if (this._dead) return this.state;
        this._remote = !!dir && this.isRemote(dir);
        const waiting = !!(this._pending || this._resume); // 查不到发布文件夹时保留已有暂存，放行前另查原件
        if (!dir) return waiting ? this.state : this.set({ status: "off", why: "没有设发布文件夹" });
        if (this.state.status !== "ready") this.set({ status: "checking" });
        let L;
        try {
          L = await this.readLatest(dir);
        } catch (e) {
          // 网盘没同步好、U 盘没插、连不上网：安静地当作“没有新版”，到点再查
          if (this._dead) return this.state;
          if (this._remote) this.o.log("读更新地址失败：" + (e.detail || e));
          return waiting
            ? this.state
            : this.set({ status: "none", why: this._remote ? e.message || String(e) : "读不到发布文件夹里的 latest.json（" + (e.name || e) + "）", net: this._remote ? this.netKind(e) : "" });
        } finally {
          this.setPref("lastCheck", Math.round(Date.now() / 1000));
        }
        if (this._dead) return this.state;
        if (!L || typeof L != "object") return this.set({ status: "error", why: "latest.json 不是 JSON" });
        if (L.id && L.id !== this.o.id) return this.set({ status: "error", why: "latest.json 写的是别的插件：" + L.id });
        if (!L.version || !L.file || !/^[0-9a-f]{64}$/i.test(String(L.sha256 || ""))) return this.set({ status: "error", why: "latest.json 缺 version / file / sha256" });
        if (vc(L.version, this.o.version) <= 0) {
          if (this._pending) await this.drop(); // 发布文件夹退回了：暂存的那一版也不要了
          return this._resume ? this.state : this.set({ status: "none", latest: pick(L) });
        }
        if (this.skipped(L.version)) {
          if (this._pending) await this.drop();
          // 别处来的（用户自己又装了一次）正在等空下来：那是用户要的，状态不改成“跳过”
          return this._resume ? this.state : this.set({ status: "skipped", latest: pick(L), why: L.version + " 退回过，跳过" });
        }
        if (L.minZotero && vc(Zotero.version, L.minZotero) < 0) return this.set({ status: "needs-zotero", latest: pick(L), why: "要 Zotero " + L.minZotero + " 以上" });
        if (this._info && this._info.version === L.version && (this._pending || this._resume)) {
          // 1.4.1：同一版已经在等着换（Zotero 自己下载的那份没有说明）：补上这一版写的说明，换上以后卡上照样说改了什么
          if (!this._info.notes && L.notes && !this._applying) {
            this._info = pick(L);
            this.mark(this._info, true);
            this.set({ status: "ready", latest: this._info, why: this.state.why || "" });
          } else if (manual) this.set({ status: "ready", latest: this._info, why: this.state.why || "" }); // 1.4.1：在等什么照旧写着
          return this.state;
        }
        // 先核对新的；核对好了才放掉上一份暂存（新的还没拷完时，旧的暂存还在）
        const inst = await this.prepare(dir, L);
        if (this._dead) {
          try {
            inst.cancel();
          } catch (e) {}
          return this.state;
        }
        if (this._pending || this._resume) await this.drop();
        this._pending = inst;
        this._info = pick(L);
        if (this.pref("auto", true)) {
          if (!(await this.stage(inst))) return this.state;
          this.set({ status: "ready", latest: this._info });
          this.watchIdle();
        } else {
          this.set({ status: "ready", latest: this._info, why: "自动更新关着，点“现在更新”才换" });
        }
        return this.state;
      } catch (e) {
        this.o.log("检查更新出错：" + (e.detail || e));
        if (this._dead) return this.state;
        if (!manual) this.schedule(this.num("retryMin", 10) * 60000); // 多半是安装包还没拷完：10 分钟后再看一次
        if (this.state.status === "ready" && (this._pending || this._resume)) return this.state; // 更新的一版没下成，等着换的那一版还在
        return this.set({ status: "error", why: e.message || String(e) });
      } finally {
        this._checking = false;
      }
    },

    /* 1.4.1：读网址上的一个文件。用 XMLHttpRequest（插件的沙箱里有，Zotero 7 和 10 都一样），超时、HTTP 出错、连不上都抛出一句能给人看的原因；
       技术细节放在 detail 里只记日志。binary 为 true 时返回 ArrayBuffer，否则按 UTF-8 解成文字。
       超时：读 latest.json 这类小文件按整个请求算（timeoutSec 秒）；下载安装包（binary）按多久没收到新数据算（timeoutSec 秒），
       网慢、一直有数据就接着下，整个下载最多 downloadMaxSec 秒（默认 600）。XHR 自己的 timeout 是整个请求的时长，单靠它网慢时一定下不完 */
    netErr(kind, why, detail, status) {
      const e = new Error(why);
      e.kind = kind; // net 连不上 | timeout 没有回应 | http 返回出错 | json 内容不对 | slow 下载太慢
      e.detail = detail || why;
      if (status) e.status = status;
      return e;
    },
    /* 网址读不到是哪一种：一会儿就好的（连不上、超时、服务器出错 5xx、太忙 429）是 "down"；地址上没有（404 这类）、内容不对是 "missing" */
    netKind(e) {
      const s = Number(e && e.status) || 0;
      if (e && (e.kind === "json" || (e.kind === "http" && s >= 400 && s < 500 && s !== 408 && s !== 429))) return "missing";
      return "down";
    },
    httpGet(url, { binary = false } = {}) {
      const sec = Math.max(1, this.num("timeoutSec", 30));
      const cap = binary ? Math.max(sec, this.num("downloadMaxSec", 600)) : sec;
      const fail = (kind, why, detail, status) => this.netErr(kind, why, detail, status);
      const late = () => fail("timeout", "更新地址 " + sec + " 秒没有回应", "超时 " + sec + " 秒 " + url);
      if (typeof XMLHttpRequest === "undefined") return this.fetchGet(url, { binary, sec, cap }); // 万一沙箱里没有 XHR
      return new Promise((resolve, reject) => {
        let x,
          idle = 0,
          over = false;
        const end = (f) => {
          if (over) return;
          over = true;
          clearTimeout(idle);
          f();
        };
        // 下载安装包：sec 秒没收到新数据就不等了（收到响应头、每收到一段数据都重新算）
        const quiet = () => {
          if (over) return;
          clearTimeout(idle);
          idle = setTimeout(
            () =>
              end(() => {
                reject(fail("timeout", "更新地址 " + sec + " 秒没有回应", "下载时 " + sec + " 秒没有收到新数据 " + url));
                try {
                  x.abort();
                } catch (e) {}
              }),
            sec * 1000
          );
        };
        try {
          x = new XMLHttpRequest();
          x.open("GET", url, true);
          x.responseType = "arraybuffer";
          x.timeout = cap * 1000;
          try {
            x.channel.loadFlags |= Ci.nsIRequest.LOAD_BYPASS_CACHE | Ci.nsIRequest.INHIBIT_CACHING;
          } catch (e) {}
        } catch (e) {
          reject(fail("net", "连不上更新地址", "XMLHttpRequest " + url + "：" + e));
          return;
        }
        x.onload = () =>
          end(() => {
            if (x.status < 200 || x.status >= 300) return reject(fail("http", "更新地址返回 HTTP " + x.status, "HTTP " + x.status + " " + url, x.status));
            try {
              resolve(binary ? x.response : new TextDecoder("utf-8").decode(x.response));
            } catch (e) {
              reject(fail("net", "连不上更新地址", "读回来的内容不对 " + url + "：" + e));
            }
          });
        x.onerror = () => end(() => reject(fail("net", "连不上更新地址", "网络错误 " + url)));
        x.ontimeout = () => end(() => reject(binary ? fail("slow", "安装包下载太慢，没下完，过一会儿再试", "下载超过 " + cap + " 秒 " + url) : late()));
        x.onabort = () => end(() => reject(fail("net", "连不上更新地址", "请求被中止 " + url)));
        if (binary) x.onprogress = x.onreadystatechange = quiet;
        try {
          x.send();
          if (binary) quiet();
        } catch (e) {
          end(() => reject(fail("net", "连不上更新地址", "发不出请求 " + url + "：" + e)));
        }
      });
    },

    /* 没有 XMLHttpRequest 时退回 fetch：超时只是不再等它（fetch 在插件沙箱里没法中止）。响应头最多等 sec 秒；
       内容：文字最多再等 sec 秒，安装包最多再等 cap 秒（这里数不了“多久没收到新数据”，只看总时长） */
    async fetchGet(url, { binary = false, sec = 30, cap = sec } = {}) {
      const fail = (kind, why, detail, status) => this.netErr(kind, why, detail, status);
      const late = () => fail("timeout", "更新地址 " + sec + " 秒没有回应", "超时 " + sec + " 秒 " + url);
      const race = async (p, ms, err) => {
        let t = 0;
        try {
          return await Promise.race([p, new Promise((_, no) => (t = setTimeout(() => no(err()), ms)))]);
        } finally {
          clearTimeout(t);
        }
      };
      let r;
      try {
        r = await race(fetch(url, { cache: "no-store" }), sec * 1000, late);
      } catch (e) {
        if (e && e.kind) throw e;
        throw fail("net", "连不上更新地址", "fetch " + url + "：" + e);
      }
      if (!r.ok) throw fail("http", "更新地址返回 HTTP " + r.status, "HTTP " + r.status + " " + url, r.status);
      try {
        if (!binary) return await race(r.text(), sec * 1000, late);
        return await race(r.arrayBuffer(), cap * 1000, () => fail("slow", "安装包下载太慢，没下完，过一会儿再试", "下载超过 " + cap + " 秒 " + url));
      } catch (e) {
        if (e && e.kind) throw e;
        throw fail("net", "连不上更新地址", "读内容 " + url + "：" + e);
      }
    },

    async readLatest(dir) {
      let L;
      if (this.isRemote(dir)) {
        // ?t= 绕开路上的缓存（raw.githubusercontent.com 会缓存几分钟）
        const txt = await this.httpGet(dir.replace(/\/+$/, "") + "/latest.json?t=" + Date.now());
        try {
          L = JSON.parse(String(txt).replace(/^\uFEFF/, ""));
        } catch (e) {
          throw this.netErr("json", "更新地址上的 latest.json 不是 JSON", "latest.json 不是 JSON：" + e);
        }
      } else L = JSON.parse((await IOUtils.readUTF8(PathUtils.join(dir, "latest.json"))).replace(/^\uFEFF/, ""));
      this._L = { dir, at: Date.now(), L };
      return L;
    },
    /* 最近 maxMin 分钟里读过就用那一份（“退回上一版”能退到哪一版，每次状态变了都要问一次） */
    async latestCached(dir, maxMin = 10) {
      const c = this._L;
      if (c && c.dir === dir && Date.now() - c.at < maxMin * 60000) return c.L;
      return this.readLatest(dir);
    },

    /* latest.json 里的 file 只能是发布文件夹里面的相对路径 */
    rel(file) {
      const s = String(file || "");
      if (!s || /^[a-z]:|^[\\/]|^[a-z]+:\/\//i.test(s) || s.split(/[\\/]+/).includes("..")) throw new Error("latest.json 里的 file 不对：" + s);
      return s.split(/[\\/]+/);
    },

    /* 拿到安装包的本机路径：本机文件夹直接用；网址先下到临时文件夹 */
    async localFile(dir, L) {
      const parts = this.rel(L.file);
      if (!this.isRemote(dir)) return PathUtils.join(dir, ...parts);
      let buf;
      try {
        buf = await this.httpGet(dir.replace(/\/+$/, "") + "/" + parts.map(encodeURIComponent).join("/"), { binary: true });
      } catch (e) {
        // “安装包下载太慢…”本身就是一句完整的话，不再加前缀
        const err = new Error(e.kind === "slow" ? e.message : "下载安装包失败：" + (e.message || e));
        err.detail = e.detail || String(e);
        throw err;
      }
      const p = PathUtils.join(PathUtils.tempDir, this.safeId() + "-update-" + L.version + ".xpi");
      await IOUtils.write(p, new Uint8Array(buf));
      return p;
    },

    async sha256(bytes) {
      const d = await crypto.subtle.digest("SHA-256", bytes);
      return Array.from(new Uint8Array(d), (x) => x.toString(16).padStart(2, "0")).join("");
    },

    /* 核对：大小、sha256、Zotero 再按 hash 核一遍、插件 id、版本号 */
    async prepare(dir, L) {
      const file = await this.localFile(dir, L);
      let bytes;
      try {
        bytes = await IOUtils.read(file);
      } catch (e) {
        throw new Error("找不到安装包 " + L.file);
      }
      if (L.size && bytes.byteLength !== Number(L.size)) throw new Error("安装包大小不对（可能还没拷完），下次再试");
      const hex = await this.sha256(bytes);
      if (hex !== String(L.sha256).toLowerCase()) throw new Error("安装包校验不对（sha256 不一致），不装");
      const inst = await AddonManager.getInstallForURL(PathUtils.toFileURI(file), { hash: "sha256:" + hex });
      const bad = (why) => {
        try {
          inst.cancel();
        } catch (e) {}
        return new Error(why);
      };
      if (inst.state !== AddonManager.STATE_DOWNLOADED || inst.error) throw bad("Zotero 不认这个安装包（" + (ERR[inst.error] || inst.error || inst.state) + "）");
      if (!inst.addon || inst.addon.id !== this.o.id) throw bad("安装包不是这个插件的（" + (inst.addon && inst.addon.id) + "）");
      if (inst.addon.version !== L.version) throw bad("安装包里的版本号 " + inst.addon.version + " 和 latest.json 的 " + L.version + " 不一致");
      verified.set(inst, hex);
      inst.addListener({
        onInstallFailed: (i) => this.failed(i, "安装失败"),
        onInstallCancelled: (i) => this.failed(i, "安装被取消", true),
      });
      return inst;
    },

    failed(i, what, quiet) {
      if (this._dead) return;
      try {
        const m = JSON.parse(this.pref("justUpdated", "") || "null");
        if (!m || m.to === i.version) this.setPref("justUpdated", "");
      } catch (e) {
        this.setPref("justUpdated", "");
      }
      this._applying = false;
      this._applyingNow = "";
      if (this._pending === i) this._pending = null;
      if (!this._pending && !this._resume) this._info = null;
      if (!quiet) this.set({ status: "error", why: what + "（" + (ERR[i.error] || i.error || "") + "）" });
    },

    /* 先暂存：Zotero 退出再开时自动装上；在这之前空下来就当场换 */
    async stage(inst) {
      await this.backup(); // 下次启动才换上的，也先把现在这一版存一份
      if (this._dead || this._pending !== inst) return false;
      // postpone 时 Zotero 会回调升级监听（offer），记下是自己在暂存哪一版，offer 认得出来
      this._staging = String((inst.addon && inst.addon.version) || inst.version || "");
      try {
        await inst.postpone();
      } catch (e) {
        this.o.log("暂存失败：" + e);
      } finally {
        this._staging = "";
      }
      // Gecko 暂存失败时也会正常返回，此前 onInstallFailed 已经清空了 _pending。
      if (this._dead || this._pending !== inst) return false;
      if (inst.state === AddonManager.STATE_POSTPONED) this.mark(this._info, true);
      else if (inst.state !== AddonManager.STATE_DOWNLOADED) {
        this.failed(inst, "暂存安装包失败");
        return false;
      }
      return true;
    },

    mark(info, staged) {
      if (!info) return;
      this.setPref("justUpdated", JSON.stringify({ from: this.o.version, to: info.version, notes: info.notes || "", at: Date.now(), staged: !!staged }));
    },

    async drop() {
      const p = this._pending;
      this._pending = null;
      this._resume = null;
      this._resumeBg = false;
      this._resumeTok = null; // 先清掉：下面取消那份安装时，它的“取消”事件不再算数
      this._info = null;
      if (p) {
        try {
          p.cancel();
        } catch (e) {}
      }
      // 别处来的、被拦下暂存的那份（我们手里只有放行函数）：在 Zotero 的安装列表里找出来取消，免得下次启动又装上
      try {
        for (const i of await AddonManager.getAllInstalls()) {
          if (i.addon && i.addon.id === this.o.id && i.state === AddonManager.STATE_POSTPONED) {
            try {
              i.cancel();
            } catch (e) {}
          }
        }
      } catch (e) {}
      this.setPref("justUpdated", "");
    },

    /* ---------- 什么时候换 ---------- */
    busy({ quiet = true } = {}) {
      let b = "";
      try {
        b = this.o.isBusy() || "";
      } catch (e) {
        this.o.log("isBusy 出错：" + e);
      }
      const now = Date.now();
      if (b) {
        this._quietSince = 0;
        return String(b);
      }
      if (!this._quietSince) this._quietSince = now;
      if (quiet && now - this._quietSince < this.num("idleQuietSec", 20) * 1000) return "刚停下";
      return "";
    },

    watchIdle(opts) {
      if (this._idleT || this._dead) return;
      const tick = () => {
        this._idleT = 0;
        if (this._dead || this._applying || (!this._pending && !this._resume)) return;
        if (!this.pref("auto", true) && (!this._resume || this._resumeBg)) return; // 手动从文件安装的仍要等空闲
        const b = this.busy(opts);
        if (!b) {
          this.apply(opts || {});
          return;
        }
        if (this.state.status === "ready") this.set({ status: "ready", why: "等你停下来再换（" + b + "）" });
        this._idleT = setTimeout(tick, Math.max(0.5, this.num("idlePollSec", 5)) * 1000);
      };
      this._idleT = setTimeout(tick, 200);
    },

    /* 菜单里的“自动更新”开关。按新的设置重来一遍：开着就暂存、等空下来换；关着就只提示，点“现在更新”才换。
       用户自己装进来、正在等的那一版（_resume）不动它。
       1.4.1：Zotero 按 update.json 自己下载、正在等的那一版（_resumeBg），关掉自动更新时和自己暂存的一样取消（不取消的话下次启动照样装上），
       再查一次，只提示。正在换的时候（_applying）只记下开关，不打断 */
    async setAuto(on) {
      this.setPref("auto", !!on);
      if (this._dead || this._applying) return this.state;
      if (this._resume && (on || !this._resumeBg)) {
        if (on) this.watchIdle();
        return this.state;
      }
      if (this._pending || this._resume) await this.drop();
      return this.check({ manual: true });
    },

    /* 卡上的“现在更新”按钮。force：正在计时/正在写也换（beforeInstall 会先存好，并把计时带过去） */
    async installNow({ force = false } = {}) {
      if (this._dead) return false;
      if (!this._pending && !this._resume) {
        await this.check({ manual: true });
        if (!this._pending && !this._resume) return false;
      }
      const b = this.busy({ quiet: false });
      if (b && !force) {
        this.set({ status: "ready", why: "等你停下来再换（" + b + "）" });
        this.watchIdle();
        return false;
      }
      return this.apply();
    },

    /* 换之前问一句卡片：返回 { ok, why, carry }。出错也当成“不换”：拿不准的时候宁可下次启动再换 */
    async prepareSwitch() {
      try {
        const r = await this.o.beforeInstall();
        if (r && typeof r === "object" && "ok" in r) return { ok: r.ok !== false, why: String(r.why || ""), carry: r.carry || null };
        return { ok: true, why: "", carry: r || null };
      } catch (e) {
        this.o.log("beforeInstall 出错：" + e);
        return { ok: false, why: "存卡时出错", carry: null };
      }
    },

    // idle：自己挑空闲换的（人点的“现在更新”不带）。备份、核对安装包这一会儿里又忙起来了，就再等等
    async apply(idle) {
      if (this._dead || this._applying || (!this._pending && !this._resume)) return false;
      this._applying = true;
      const info = this._info || {};
      this.set({ status: "installing", latest: info });
      const r = await this.prepareSwitch();
      if (this._dead) return false;
      if (!r.ok) {
        // 有卡没存上：这次不换。暂存的留着（没暂存的现在暂存），下次启动 Zotero 一定是新版；在这之前存好了、空下来了，再试一次
        this._applying = false;
        const inst = this._pending;
        if (inst && inst.state !== AddonManager.STATE_POSTPONED && !(await this.stage(inst))) return false;
        this._quietSince = Date.now();
        this.set({ status: "ready", latest: info, why: "有卡没存上，先不换（" + (r.why || "还有没存的字") + "），下次启动再换" });
        this.watchIdle();
        return false;
      }
      const carry = r.carry;
      // 1.4.1：别处来的那份（Zotero 下载的、从文件装的），放行之前再看一眼还在不在暂存。被取消了、Zotero 放在临时文件夹里的下载没了，
      // 放行也装不上（Zotero 只记一句警告），卡就一直停在“正在换新版…”。不在了就不等它，重新查一次
      const candidate = this._pending || (await this.installOf(info.version));
      if (!candidate) {
        if (this._dead) return false;
        this.o.log("要换的 " + info.version + " 已经不在暂存状态了，不等它，重新查");
        this.resumeGone(null, "");
        await this.check({ manual: true });
        return false;
      }
      if (this._dead) return false;
      await this.backup();
      // Gecko 会先卸载旧版，再从原件重新拷贝。原件不可用时保留暂存，不能在这次会话里放行。
      let available = false;
      try {
        const bytes = await IOUtils.read(candidate.file.path);
        available = !!bytes.byteLength && (!verified.has(candidate) || (await this.sha256(bytes)) === verified.get(candidate));
      } catch (e) {}
      if (this._dead || !this._applying) return false;
      if (this._info !== info) {
        this._applying = false;
        this.watchIdle();
        return false;
      }
      if (!available) {
        this._applying = false;
        if (candidate.state === AddonManager.STATE_POSTPONED) {
          this.set({ status: "ready", why: "安装包原件不可用，重启 Zotero 时用暂存的版本" });
        } else {
          await this.drop();
          this.set({ status: "error", why: "安装包原件不可用，请重新检查更新" });
        }
        return false;
      }
      const late = idle && this.busy(idle);
      if (late) {
        this._applying = false;
        this.set({ status: "ready", latest: info, why: "等你停下来再换（" + late + "）" });
        this.watchIdle(idle);
        return false;
      }
      this.setPref("justUpdated", JSON.stringify({ from: this.o.version, to: info.version, notes: info.notes || "", at: Date.now(), carry }));
      try {
        const inst = this._pending;
        if (inst && inst.state === AddonManager.STATE_POSTPONED) inst.continuePostponedInstall();
        else if (inst) {
          this._applyingNow = this.verOf(inst);
          inst.install();
        } else this._resume();
        // 几百毫秒内新版接管；这一份会收到 shutdown（_dead），后面什么都不做
        return true;
      } catch (e) {
        this.setPref("justUpdated", "");
        this._applying = false;
        this.set({ status: "error", why: "安装失败：" + (e.message || e) });
        return false;
      }
    },

    /* ---------- 退回 ---------- */
    installedFile() {
      try {
        return Services.io.newURI(this.o.rootURI).QueryInterface(Ci.nsIJARURI).JARFile.QueryInterface(Ci.nsIFileURL).file.path;
      } catch (e) {
        return null;
      }
    },
    safeId() {
      return String(this.o.id).replace(/[^\w.-]+/g, "_");
    },

    /* 换新版之前把现在这一版的安装包存一份（只留最近几份），退回不靠发布文件夹也行 */
    async backup() {
      try {
        const src = this.installedFile();
        if (!src) return this.o.log("没有 rootURI，跳过备份");
        await IOUtils.makeDirectory(this.o.backupDir, { ignoreExisting: true, createAncestors: true });
        await IOUtils.copy(src, PathUtils.join(this.o.backupDir, this.safeId() + "-" + this.o.version + ".xpi"));
        const list = await this.backups();
        for (const b of list.slice(this.o.keepBackups)) await IOUtils.remove(b.path, { ignoreAbsent: true });
      } catch (e) {
        this.o.log("备份这一版失败（不影响更新）：" + e);
      }
    },
    async backups() {
      const out = [];
      try {
        const pre = this.safeId() + "-";
        for (const p of await IOUtils.getChildren(this.o.backupDir)) {
          const n = PathUtils.filename(p);
          if (n.startsWith(pre) && n.endsWith(".xpi")) out.push({ version: n.slice(pre.length, -4), path: p });
        }
      } catch (e) {}
      return out.sort((a, b) => vc(b.version, a.version));
    },

    /* 退回能退到哪一版：先找本机备份，再找发布文件夹 latest.json 的 history（只看，不装）。找不到返回 null。
       1.4.1：history 先用最近读到的 latest.json（10 分钟内），网址上的不用每次都再读；raise 为 true 时读不到发布文件夹就抛出原因 */
    async rollbackTarget({ remote = true, raise = false } = {}) {
      const cur = this.o.version;
      const local = (await this.backups()).find((b) => vc(b.version, cur) < 0 && !this.skipped(b.version));
      if (local) return local;
      if (!remote) return null;
      let dir = "";
      try {
        dir = await this.dir();
        const L = dir ? await this.latestCached(dir) : null;
        const h = ((L && L.history) || []).filter((x) => x && x.version && x.file && vc(x.version, cur) < 0 && !this.skipped(x.version)).sort((a, b) => vc(b.version, a.version))[0];
        if (h) return { version: String(h.version), dir, entry: h, sha256: h.sha256, size: h.size };
      } catch (e) {
        this.o.log("退回：读不到发布文件夹里的 latest.json：" + (e.detail || e));
        // 网址读不到：原因已经是一句话（“连不上更新地址”这类），说出来；本机文件夹读不到：和 1.4.0 一样只说找不到旧的安装包，IOUtils 的原话和路径只进日志
        if (raise && dir && this.isRemote(dir)) throw new Error("找不到上一版的安装包：" + (e.message || e));
      }
      return null;
    },

    /* 退回上一版：先找本机备份，再找发布文件夹 latest.json 的 history。现在这一版记进 skip，不再自动装回来。
       1.4.0：先把卡存好（beforeInstall），有没存上的就不退，抛出一句原因。
       1.4.1：发布文件夹（网址）里的旧版：先下到临时文件夹，核对大小、sha256；装之前再核对包里的版本号 */
    async rollback() {
      if (this._dead) throw new Error("插件正在关");
      if (this._applying) throw new Error("正在换版本");
      const cur = this.o.version;
      const cand = await this.rollbackTarget({ raise: true });
      if (!cand) throw new Error("找不到比 " + cur + " 旧的安装包");
      if (!cand.path) cand.path = await this.localFile(cand.dir, cand.entry);
      if (cand.entry) {
        let bytes = null;
        try {
          bytes = await IOUtils.read(cand.path);
        } catch (e) {}
        if (!bytes) throw new Error("找不到上一版的安装包 " + cand.entry.file);
        if (cand.size && bytes.byteLength !== Number(cand.size)) throw new Error("上一版的安装包大小不对，不装");
        if (cand.sha256 && (await this.sha256(bytes)) !== String(cand.sha256).toLowerCase()) throw new Error("上一版的安装包校验不对（sha256 不一致），不装");
      }
      if (this._dead) return null;
      const inst = cand.sha256
        ? await AddonManager.getInstallForURL(PathUtils.toFileURI(cand.path), { hash: "sha256:" + String(cand.sha256).toLowerCase() })
        : await AddonManager.getInstallForFile(Zotero.File.pathToFile(cand.path));
      if (!inst || inst.state !== AddonManager.STATE_DOWNLOADED || !inst.addon || inst.addon.id !== this.o.id) {
        try {
          inst && inst.cancel();
        } catch (e) {}
        throw new Error("上一版的安装包不能用（" + (inst ? ERR[inst.error] || inst.state : "null") + "）");
      }
      if (cand.version && String(inst.addon.version) !== String(cand.version)) {
        try {
          inst.cancel();
        } catch (e) {}
        throw new Error("上一版的安装包里是 " + inst.addon.version + "，应该是 " + cand.version + "，不装");
      }
      this._applying = true;
      const r = await this.prepareSwitch();
      if (this._dead || !r.ok) {
        this._applying = false;
        try {
          inst.cancel();
        } catch (e) {}
        if (this._dead) return null;
        throw new Error("有卡没存上，先不退回（" + (r.why || "还有没存的字") + "）");
      }
      const carry = r.carry;
      this.addSkip(cur);
      await this.drop();
      this.setPref("justUpdated", JSON.stringify({ from: cur, to: inst.addon.version, notes: "退回到上一版", at: Date.now(), carry }));
      const lost = (i) => this.failed(i, "退回失败");
      inst.addListener({ onInstallFailed: lost, onInstallCancelled: lost });
      this._applyingNow = inst.addon.version;
      inst.install();
      return { from: cur, to: inst.addon.version, file: cand.path };
    },

    /* ---------- 也管住别处来的新版 ----------
       有监听时，Zotero 自己的后台检查（清单里的 update_url，1.4.1 起是 GitHub 上的 update.json）、用户手动拖进来的安装包，
       都会先暂存、交给这里决定什么时候换。
       instanceID 是 Zotero/Firefox 内部的 XPIProvider 给的；在会话里刚升级上来时还没有，过一会儿再挂。挂不上也不影响自己的更新。 */
    gate(tries = 0) {
      if (this._dead || this._sym) return;
      try {
        // 和 AddonManager 一样：Zotero 7 早期的 Gecko 115 万一还没有 .sys.mjs，退回老的 .jsm。挂不上的话，Zotero 自己下载的新版会马上装上，
        // 不等空下来，跳过名单、自动更新开关也管不住它
        const { XPIProvider } = (() => {
          try {
            return ChromeUtils.importESModule("resource://gre/modules/addons/XPIProvider.sys.mjs");
          } catch (e) {
            return ChromeUtils.import("resource://gre/modules/addons/XPIProvider.jsm");
          }
        })();
        const sym = XPIProvider.activeAddons.get(this.o.id) && XPIProvider.activeAddons.get(this.o.id).instanceID;
        if (typeof sym !== "symbol") {
          if (tries < 40) this._gateT = setTimeout(() => this.gate(tries + 1), 500);
          return;
        }
        AddonManager.addUpgradeListener(sym, (info) => this.offer(info));
        this._sym = sym;
        this.o.log("已挂上升级监听：别处来的新版也等空下来再换");
      } catch (e) {
        this.o.log("没挂上升级监听（不影响自己的更新）：" + e);
      }
    },

    offer(info) {
      // 已经关掉的旧版收到的：别挡着
      if (this._dead) return info.install();
      // 自己点了“现在装”、退回：放行
      if (this._applyingNow && info.version === this._applyingNow) return info.install();
      // 1.4.0：用户自己从文件装的旧版或同一版（照说明手动回到 1.3.3、重装）：放行。关掉这一版时 bootstrap 会先把卡存好
      if (vc(info.version, this.o.version) <= 0) return info.install();
      // 自己暂存的（stage 里的 postpone）：自己拿着 AddonInstall，空下来用 continuePostponedInstall，不用这个
      if (this._staging && String(info.version) === this._staging) return undefined;
      // 1.4.1：别处来的：先看清是哪来的再定
      this.screen(info).catch((e) => this.o.log("别处来的新版没处理好：" + e));
      return undefined;
    },

    /* 1.4.1：别处来的新版。Zotero 回调 offer 时这份安装已经暂存好了（什么都不做的话，下次启动就装上），所以先看清是哪来的：
       - Zotero 按 update.json 自己下载的（来源是网址，也没有人在插件管理里点“检查更新”）：
         · 那一版退回过，或者自动更新关着：取消，不装。不取消的话，退回以后第二天又被装回来；
         · 我们已经暂存了同一版：不管它。两份是同一个包，空下来换上的是我们那份。取消它会把暂存的文件（按插件 id 只有一份）
           一起清掉；换上新版以后 cleanStale 再清它；
         · 别的：和自己查到的一样，等连续 idleQuietSec 秒不忙再换，说明从 latest.json 补上；等着的时候关掉自动更新，就取消它（见 setAuto）；
       - 用户自己从文件装的、在插件管理里点了更新的：照旧，当下空着就换，忙就等空下来。
       接下之前先把现在这一版存进更新备份（和 stage 一样）：等不到空下来就关了 Zotero 的话，下次启动换上的是这一份，“退回上一版”要退得回现在这一版。
       接下以后盯着这份安装：被取消、真要换时没装成（比如 Zotero 放在临时文件夹里的下载被清掉了），就不再等它（resumeGone） */
    async screen(info) {
      const v = String(info.version);
      const inst = await this.installOf(v);
      if (this._dead) return;
      if (!inst) return this.o.log("别处来的 " + v + " 已经不在暂存状态了（被取消或已装上），不管它"); // 放行也没有用，还会卡在“正在换新版”
      const bg = this.downloaded(inst) && !inst.isUserRequestedUpdate;
      if (bg && (this.skipped(v) || !this.pref("auto", true))) {
        const minePostponed = !!this._pending && this.verOf(this._pending) === v && this._pending.state === AddonManager.STATE_POSTPONED;
        if (!minePostponed) {
          try {
            inst.cancel();
          } catch (e) {
            this.o.log("取消 Zotero 下载的 " + v + " 没成：" + e);
          }
        }
        this.o.log("Zotero 自己下载了 " + v + "：" + (this.skipped(v) ? "退回过，不装" : "自动更新关着，不装"));
        if (this._pending || this._resume) return;
        if (this.skipped(v)) this.set({ status: "skipped", latest: { version: v, notes: "", date: "" }, why: v + " 退回过，跳过" });
        else this.check({ manual: true }).catch(() => {}); // 自动更新关着：照常提示有新版，点“现在更新”才换
        return;
      }
      await this.backup();
      if (this._dead) return;
      if (inst.state !== AddonManager.STATE_POSTPONED) return this.o.log("别处来的 " + v + " 存备份的时候被取消了，不管它");
      const mine = !!this._pending && this.verOf(this._pending) === v;
      const minePostponed = mine && this._pending.state === AddonManager.STATE_POSTPONED;
      if (mine) {
        if (bg || minePostponed) return;
        // 用户自己从文件装了同一版，我们这份还没暂存（自动更新关着）：用他装的这份
        const p = this._pending;
        this._pending = null;
        try {
          p.cancel();
        } catch (e) {}
      } else if (this._pending) {
        // 两边的版本不一样（latest.json 和 update.json 没对上，或者用户自己装了另一版）：留新的那份。
        // 我们那份已经暂存的就不取消：暂存的文件按插件 id 只有一份，现在是别处这一份的，取消会把它一起清掉；换上新版以后 cleanStale 清它
        if (vc(v, this.verOf(this._pending)) <= 0) return;
        const p = this._pending;
        this._pending = null;
        if (p.state !== AddonManager.STATE_POSTPONED) {
          try {
            p.cancel();
          } catch (e) {}
        }
      }
      if (this._resume && this._info && this._info.version === v) return; // 同一版已经有一份在等
      const tok = {};
      this._resume = info.install;
      this._resumeBg = bg;
      this._resumeTok = tok;
      try {
        inst.addListener({
          onInstallFailed: (i) => this.resumeGone(tok, "安装失败（" + (ERR[i.error] || i.error || "") + "），过一会儿再查"),
          onInstallCancelled: () => this.resumeGone(tok, ""),
        });
      } catch (e) {
        this.o.log("盯不住别处来的 " + v + "（不要紧，换之前还会再看一眼）：" + e);
      }
      this._info = { version: v, notes: "", date: "" };
      this.mark(this._info, true);
      this.set({ status: "ready", latest: this._info });
      if (bg) {
        this.fillNotes(v);
        this.watchIdle();
      } else if (!this.busy({ quiet: false })) this.apply({ quiet: false });
      else this.watchIdle();
    },

    /* 1.4.1：别处来、在等着换的那一版没了：被取消了（why 为空，安安静静，到点照常查），或者真要换时没装成（why 是原因，retryMin 分钟后再查，
       那时自己下载、核对、暂存）。tok 对不上的是旧事件（那一份已经换成别的、或者 drop 过了），不管。tok 为 null 是 apply 自己发现它不在了 */
    resumeGone(tok, why) {
      if (this._dead || !this._resume || (tok && this._resumeTok !== tok)) return;
      const v = this._info ? this._info.version : "";
      this._resume = null;
      this._resumeBg = false;
      this._resumeTok = null;
      if (!this._pending) this._info = null;
      this._applying = false;
      this._applyingNow = "";
      try {
        const m = JSON.parse(this.pref("justUpdated", "") || "null");
        if (m && m.to === v) this.setPref("justUpdated", "");
      } catch (e) {
        this.setPref("justUpdated", "");
      }
      this.o.log("别处来的 " + v + " 不等了：" + (why || "被取消了"));
      if (why) {
        this.set({ status: "error", why });
        this.schedule(this.num("retryMin", 10) * 60000);
      } else this.set({ status: "idle", latest: null });
    },

    verOf(i) {
      return String((i && i.addon && i.addon.version) || (i && i.version) || "");
    },
    /* Zotero 安装列表里，这个插件、这一版、正在暂存的那份（不算自己的 _pending） */
    async installOf(v) {
      try {
        const all = (await AddonManager.getAllInstalls()).filter((i) => i && i !== this._pending && i.state === AddonManager.STATE_POSTPONED && i.addon && i.addon.id === this.o.id && this.verOf(i) === String(v));
        return all.length ? all[all.length - 1] : null;
      } catch (e) {
        return null;
      }
    },
    /* 从网址下载来的（Zotero 按 update.json 下的）；从文件装的、我们自己装的都是 file: */
    downloaded(i) {
      const u = i && i.sourceURI;
      return /^https?:/i.test(String((u && u.spec) || ""));
    },
    /* Zotero 下载的那份没有说明：读 latest.json，同一版就把说明补上（换上以后卡上说改了什么） */
    async fillNotes(v) {
      try {
        const dir = await this.dir();
        if (!dir || this._dead) return;
        const L = await this.readLatest(dir);
        if (this._dead || this._applying || !L || String(L.version) !== v || !L.notes || !this._info || this._info.version !== v || this._info.notes) return;
        this._info = pick(L);
        this.mark(this._info, true);
        this.set({ status: this.state.status, latest: this._info, why: this.state.why || "" });
      } catch (e) {}
    },
    /* 1.4.1：新版刚换上来时，Zotero 自己下载、和我们暂存的同一版留下的那份安装还在“暂存”状态，已经用不上了，取消掉，
       免得插件管理里一直挂着。有比现在新的暂存就不动（取消会把按插件 id 暂存的文件一起清掉） */
    async cleanStale() {
      this._cleanT = 0;
      if (this._dead) return;
      try {
        const all = (await AddonManager.getAllInstalls()).filter((i) => i && i.state === AddonManager.STATE_POSTPONED && i.addon && i.addon.id === this.o.id);
        if (this._dead || !all.length || all.some((i) => vc(this.verOf(i), this.o.version) > 0)) return;
        for (const i of all) {
          try {
            i.cancel();
          } catch (e) {}
        }
        this.o.log("清掉了 " + all.length + " 份用不上的暂存安装");
      } catch (e) {}
    },
  };
  return U;
})();

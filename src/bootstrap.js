/* 读论文提问卡：启动与关闭。结构照 Zotero 官方 Make It Red 示例。
   1.4：startup 还没跑完就被关掉时，后半段不再接着跑（rcAlive）；升级、降级插件时表不停（见 ReadingCard.flushAll）；
   自动更新（content/updater.js）：自己查发布文件夹，挑空下来的时候换，见 开发\更新试验\结论.md */
var chromeHandle;
var rcAlive = false;
var rcGen = 0; // 每次 startup 加一：关了又很快开，前一次 startup 的后半段不再接着跑

// 还没读进 readingcard.js 时，ReadingCard 这个名字还不存在，直接写 ReadingCard?.x 会出错
function rc() {
  return typeof ReadingCard === "undefined" ? null : ReadingCard;
}
function rcUpd() {
  return typeof RCUpdater === "undefined" ? null : RCUpdater;
}

// 脚本在安装包里（jar:file: 地址）。Zotero 11（Firefox 153）起要写明 allowUnsafeURL 才给读，以前的版本不认识这一项，写了没影响
function rcLoad(url) {
  Services.scriptloader.loadSubScriptWithOptions(url, { allowUnsafeURL: true });
}

function install() {}

async function startup({ id, version, rootURI }, reason) {
  rcAlive = true;
  const gen = ++rcGen;
  await Zotero.initializationPromise;
  if (!rcAlive || gen !== rcGen) return;
  const aomStartup = Cc["@mozilla.org/addons/addon-manager-startup;1"].getService(Ci.amIAddonManagerStartup);
  const manifestURI = Services.io.newURI(rootURI + "manifest.json");
  chromeHandle = aomStartup.registerChrome(manifestURI, [["content", "readingcard", rootURI + "content/"]]);
  for (const file of ["theme.js", "motion.js", "lens.js", "readingcard.js"]) rcLoad(rootURI + "content/" + file);
  RCStyles.start(version);
  for (const win of Zotero.getMainWindows()) RCStyles.main(win.document);
  try {
    rcLoad(rootURI + "content/tables.js");
  } catch (e) {
    Zotero.logError(e);
  }
  // 1.5：卡里的 AI（ai.js）。读不进来也不能拖垮提问卡：卡照常用，只是没有“卡里的 AI”
  try {
    rcLoad(rootURI + "content/ai.js");
    RCPane.register(rootURI); // Zotero 设置里的“读论文提问卡”一页
  } catch (e) {
    Zotero.logError(e);
  }
  // 1.5.1：MinerU（表格逐格核对）、图表助手。读不进来也不影响卡和卡里的 AI
  // 论文图和大标签页共用同一份按需加载的脚本列表，atlas-core.js 在最前面
  for (const f of ["mark-view.js", "mineru.js", "figure.js", "guide.js", "settings.js", "atlas.js", "clean.js", "speech/english.js", "listen.js", "listen-source.js", "listen-match.js", "listen-fill.js", "listen-read.js", "listen-voice.js", "listen-cloud.js", "listen-free.js", "listen-live.js", "listen-tape.js", "listen-ui.js", "listen-light.js", "listen-bar.js", "listen-veil.js", "listen-wave.js", "listen-view.js", "listen-face.js", "look-edge.js", "look-flow.js", "look-tide.js", "look-land.js", "look-ink.js", "look-star.js", "listen-dust.js", "cite.js", "listen-demo.js"])
    try {
      rcLoad(rootURI + "content/" + f);
    } catch (e) {
      Zotero.logError(e);
    }
  try {
    if (typeof RCFig !== "undefined") RCFig.register(id);
    if (typeof RCAtlas !== "undefined") {
      RCAtlas.PURE.push("atlas-frame.js", "atlas-frame-ask.js", "atlas-frame-flow.js", "atlas-frame-panel.js",
        "atlas-plain.js", "atlas-draw-svg.js", "atlas-draw.js");
      RCAtlas.register({ rootURI });
    }
  } catch (e) {
    Zotero.logError(e);
  }
  // 放大的图可以一直开着，升级后不会再触发一次 load。
  try {
    for (const win of Services.wm.getEnumerator(null)) {
      if (win.document?.documentURI === "chrome://readingcard/content/figview.xhtml") RCStyles.figure(win.document).catch((e) => Zotero.logError(e));
    }
  } catch (e) {
    Zotero.logError(e);
  }
  // “听读”排在提问卡前面：提问卡要是最后一栏，底下的输入区才贴得到底
  try {
    if (typeof RCListen !== "undefined") RCListen.register(id);
  } catch (e) {
    Zotero.logError(e);
  }
  ReadingCard.init({ id, version, rootURI, reason });
  // 自动更新：更新坏了也不能拖垮提问卡，所以包在 try 里
  try {
    rcLoad(rootURI + "content/updater.js");
    RCUpdater.init({
      id,
      version,
      rootURI,
      isBusy: () => (rc() ? rc().updateBusy() : ""),
      beforeInstall: () => (rc() ? rc().beforeUpdate() : { ok: false, why: "插件正在关" }),
      onState: (s) => rc()?.onUpdateState(s),
      onUpdated: (info) => rc()?.onUpdated(info),
    });
  } catch (e) {
    Zotero.logError(e);
  }
  await Zotero.uiReadyPromise;
  if (!rcAlive || gen !== rcGen || !rc()) return;
  for (const win of Zotero.getMainWindows()) ReadingCard.addToWindow(win);
}

function onMainWindowLoad({ window }) {
  rc()?.addToWindow(window);
}

function onMainWindowUnload({ window }) {
  rc()?.removeFromWindow(window);
}

async function shutdown(data, reason) {
  rcAlive = false;
  rcGen++;
  // 先停掉自动更新（定时器、升级监听）。暂存好的新版不取消：下次启动 Zotero 自动换上
  try {
    rcUpd()?.shutdown();
  } catch (e) {
    Zotero.logError(e);
  }
  const R = rc();
  // 先把还没落盘的字存完。Zotero 会等这一步，关得再快也不丢最后一句。
  // 1.4：升级、降级时表不停：记一笔账、存卡，计时文件写“还在走”，新版启动后自己接着走
  if (R) await R.flushAll({ keepClock: reason === ADDON_UPGRADE || reason === ADDON_DOWNGRADE });
  if (reason === APP_SHUTDOWN) return;
  if (R) {
    R.shutdown();
    // 注销分区的通知逐个异步送达。新版注册同名分区前，让还在用旧回调的阅读器先移除它。
    if (R._paneID) {
      for (const win of Zotero.getMainWindows()) {
        for (const el of win.document.querySelectorAll("item-pane-custom-section[data-pane]")) {
          if (el.dataset.pane !== R._paneID && !el.dataset.pane.endsWith("-reading-card-listen")) continue;
          try {
            el.closest("item-details")?.renderCustomSections?.();
          } catch (e) {
            Zotero.logError(e);
          }
        }
      }
    }
    ReadingCard = undefined;
  }
  if (typeof RCClean !== "undefined") RCClean = undefined;
  if (rcUpd()) RCUpdater = undefined;
  if (chromeHandle) {
    chromeHandle.destruct();
    chromeHandle = null;
  }
}

function uninstall() {}

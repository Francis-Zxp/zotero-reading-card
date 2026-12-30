"use strict";
/* 设置窗口加载“读论文提问卡”这一页时，Zotero 先把这个文件读进一个以设置窗口为原型的沙盒，再插页面、对页面的根发 load。
   在捕获阶段听 load：是我们的根（#rc-prefs-root）就画页面（RCPane.load 自己防重复）。不用内联 onload：Zotero 11 起会被拦掉 */
document.addEventListener(
  "load",
  (e) => {
    const t = e.target;
    if (t && t.id === "rc-prefs-root" && Zotero.ReadingCardPane) Zotero.ReadingCardPane.load(window).catch((e) => Zotero.logError(e));
  },
  true
);

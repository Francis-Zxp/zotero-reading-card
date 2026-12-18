/* 读论文提问卡：图表“放大”的窗口。内容由打开它的一方（figure.js 的 RCFig.openBig）画进来 */
window.addEventListener("load", () => {
  const a = window.arguments && window.arguments[0];
  const arg = a && a.wrappedJSObject ? a.wrappedJSObject : a;
  if (arg && typeof arg.render === "function") arg.render(document);
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") window.close();
  });
});

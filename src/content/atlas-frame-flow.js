/* 研究框架图的三步请求。查出处和审稿都在副本上做，停止或只复查时不改图。 */
(function (root) {
  "use strict";
  const Q = root.AtlasFrameAsk;
  const list = v => Array.isArray(v) ? v : [];
  // 图上的字由读者定，审稿人只提建议。画法讲解不在审稿范围。
  const words = /^(?:title|sub|nodes\.\d+\.(?:t|sub|bullets(?:\.\d+)?))$/;
  // 少写一个空列表不算没答。两样都没有才算。
  function tidy(a, why) {
    if (!Array.isArray(a?.fixes) && !Array.isArray(a?.warn)) throw new Error(why);
    return { ...a, fixes: list(a.fixes), warn: list(a.warn) };
  }

  function build(o) {
    return [{ role: "system", content: root.AtlasAsk.SYS }, { role: "user", content: Q.build(o) }];
  }

  async function check(raw, { paper, lang, ask, step, again }) {
    step(1, "每条箭头找原文…");
    const proof = tidy(await ask(Q.evidence(raw, { paper, lang })), "没有读到有效的出处核对结果");
    // 这一步只许改页码和摘句，别的留给审稿人。
    proof.fixes = proof.fixes.filter(f => /^(nodes|edges)\.\d+\.(page|quote)$/.test(f?.path));
    const checked = Q.apply(raw, proof);
    const doubts = checked.warn.map((weak, i) => ({ target: checked.warnPaths[i], weak }));
    step(2, "当审稿人挑一遍…");
    const ans = tidy(await ask(Q.review(checked.raw, { paper, lang, evidence: doubts })), "审稿人没按格式回答，点「再核对一次」");
    ans.fixes = ans.fixes.filter(f => !/^lessons\b/.test(f?.path));
    const told = again ? [] : ans.fixes.filter(f => words.test(f?.path));
    const result = Q.apply(checked.raw, { ...ans, fixes: ans.fixes.filter(f => !told.includes(f)) });
    const advice = Q.apply(checked.raw, { fixes: told, warn: [] });

    // 被删的边定位到端点，保留的边按新下标定位。复查仅给建议，仍用原下标。
    const edges = list(raw.edges), nodes = list(raw.nodes);
    const dropped = new Set(again ? [] : result.fixes.filter(f => f.to === null).map(f => f.path));
    const remap = p => typeof p !== "string" ? "" : p.replace(/\bedges\.(\d+)\b(\.\w+)?/g, (_, i, suffix) => {
      if (dropped.has("edges." + i)) {
        const ends = Q.endpoints(edges, edges[i]);
        return nodes.flatMap((n, j) => ends.includes(n?.id) ? ["nodes." + j] : []).join(" ");
      }
      return "edges." + (Number(i) - [...dropped].filter(d => +d.slice(6) < +i).length) + (suffix || "");
    });

    const evidence = [], source = again ? checked.raw : result.raw;
    for (const key of ["nodes", "edges"]) list(source[key]).forEach((item, i) => {
      if (item) evidence.push({ path: key + "." + i, weak: "", page: String(item.page ?? ""), quote: item.quote || "" });
    });
    for (const d of doubts) {
      const owner = d.target.match(/^(?:nodes|edges)\.\d+\b/)?.[0];
      if (dropped.has(owner)) continue;
      const hit = owner && evidence.find(e => e.path === remap(owner));
      if (hit) {
        // 同一张卡的微缩图和测量条目可能各有一条疑问，逐条保留定位。
        const entry = { path: hit.path, target: remap(d.target), weak: d.weak };
        if (hit.weak) evidence.push(entry);
        else Object.assign(hit, entry);
      } else {
        result.warn.push(d.weak);
        result.warnPaths.push(d.target);
      }
    }
    const read = Q.measured(source);
    if (!again) for (const f of read) {
      const e = result.raw.edges[+f.path.split(".")[1]];
      e.kind = "ns";
      e.sign = "";
    }
    const changes = [...checked.fixes, ...result.fixes].map(f => ({ ...f, target: remap(f.path) })).concat(read);
    if (!again) {
      if (dropped.size && raw.lessonPaths) result.raw.lessonPaths = list(raw.lessonPaths).map(remap);
      Object.assign(raw, result.raw);
    }
    return { fixes: again ? again.fixes || [] : changes, suggestions: again ? changes : advice.fixes.map(f => ({ ...f, target: f.path })),
      warn: result.warn, warnPaths: result.warnPaths.map(remap), evidence, skipped: checked.skipped + result.skipped + advice.skipped };
  }

  function render(raw, options) {
    const engine = raw.look === "art" ? root.AtlasDraw : raw.look === "plain" ? root.AtlasPlain : root.AtlasFrame;
    return engine.render(raw, options);
  }

  root.AtlasFrameFlow = { types: Q.types, build, check, render };
})(typeof window !== "undefined" ? window : globalThis);

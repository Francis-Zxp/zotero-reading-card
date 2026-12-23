/* 论文图选模型：过滤非文字模型、按厂商分组、缓存 10 分钟、换服务后作废。不碰 Zotero，可在 Node 测试。 */
(function (root) {
  "use strict";

  const TTL = 10 * 60 * 1000;
  const NON_TEXT = /embedding|whisper|tts|dall-e|image|rerank|moderation/i;
  const ART_GOOD = /(?:claude-sonnet|claude-opus|gpt-6)/i;
  const ART_SMALL = /mini|nano/i;
  const PLAIN_HINT = /flash|mini|lite|deepseek|glm|qwen/i;

  const VENDORS = [
    ["Claude", /claude|^anthropic\//i],
    ["OpenAI", /\b(?:gpt-|chatgpt-|o[134](?:-|$))|^openai\//i],
    ["Gemini", /gemini|gemma|^google\//i],
    ["DeepSeek", /deepseek/i],
    ["智谱 GLM", /glm|chatglm|zhipu|zai-org\//i],
    ["通义千问", /qwen|qwq|tongyi/i],
    ["Kimi", /kimi|moonshot/i],
    ["豆包", /doubao|bytedance/i],
    ["MiniMax", /minimax|abab/i],
    ["xAI", /grok|^x-ai\//i],
    ["Llama", /llama|^meta-llama\//i],
    ["Mistral", /mistral|mixtral|codestral|^mistralai\//i],
  ];
  const ORDER = ["适合插图", ...VENDORS.map(([name]) => name), "其他"];

  const normBase = (base) => String(base || "").trim().replace(/\/+$/, "");
  const usable = (id) => typeof id === "string" && !!id.trim() && !NON_TEXT.test(id);
  const isArtGood = (id) => usable(id) && ART_GOOD.test(id) && !ART_SMALL.test(id);
  const hint = (id, art) => (art && PLAIN_HINT.test(id) ? "更适合极简灰" : "");

  function vendor(id) {
    for (const [name, re] of VENDORS) if (re.test(id)) return name;
    return "其他";
  }

  // 把已知模型和拉来的列表合到一起，按画法、搜索词与每组最多 8 个整理好
  function organize({ models, known, current, art = false, query = "", expanded = null, limit = 8 } = {}) {
    const seen = new Set();
    const all = [];
    const chosen = typeof current === "string" ? current.trim() : ""; // 自己填的名字照样列，哪怕里面有 image
    for (const raw of [chosen, ...(known || []), ...(models || [])]) {
      const id = typeof raw === "string" ? raw.trim() : "";
      if (!id || (id !== chosen && !usable(id)) || seen.has(id)) continue;
      seen.add(id);
      all.push(id);
    }
    const q = String(query || "").trim().toLowerCase();
    const filtered = q ? all.filter((id) => id.toLowerCase().includes(q)) : all;
    const buckets = new Map();
    for (const id of filtered) {
      const g = art && isArtGood(id) ? "适合插图" : vendor(id);
      if (!buckets.has(g)) buckets.set(g, []);
      buckets.get(g).push({ id, hint: hint(id, art) });
    }
    const isExpanded = (name) => (expanded instanceof Set ? expanded.has(name) : Array.isArray(expanded) ? expanded.includes(name) : false);
    const groups = [];
    for (const name of ORDER) {
      const items = buckets.get(name);
      if (!items?.length) continue;
      items.sort((a, b) => a.id.localeCompare(b.id));
      const open = !!q || !isFinite(limit) || isExpanded(name) || items.length <= limit;
      const visible = open ? items : items.slice(0, limit);
      groups.push({ name, items, visible, more: items.length - visible.length, total: items.length });
    }
    return { groups, total: filtered.length, allCount: all.length };
  }

  // 画图模型允许超出最近 6 个；只要没换服务地址就继续认
  function resolve({ ready, textModel, base, savedModel, savedBase } = {}) {
    if (!ready) return "";
    const text = String(textModel || "").trim();
    const mine = String(savedModel || "").trim();
    if (!mine) return text;
    const sb = normBase(savedBase), now = normBase(base);
    if (sb && now && sb !== now) return text;
    return mine;
  }

  function errorText(e) {
    if (!e) return "没拿到模型列表，可以直接填模型名。";
    if (e.rcKind === "path") return "这个服务不支持自动获取模型列表，可以直接填模型名。";
    if (e.rcKind === "net") return "连不上这个地址，检查网络或代理，也可以直接填模型名。";
    if (e.rcKind === "auth" || e.rcKind === "nokey") return "密钥不对或读不到，去连接设置检查，也可以直接填模型名。";
    return (e.message || String(e)).replace(/[。.]+$/, "") + "，可以直接填模型名。";
  }

  // 按服务地址和连接版本缓存 10 分钟；失败不缓存，避免网络恢复后卡住
  function createCache({ fetch, now = () => Date.now(), ttl = TTL } = {}) {
    const map = new Map();
    const inflight = new Map();
    const keyOf = (base, rev = 0) => normBase(base) + "|" + rev;

    function peek(base, rev = 0) {
      const k = keyOf(base, rev), hit = map.get(k);
      if (!normBase(base) || !hit || now() - hit.at >= ttl) return null;
      return { list: hit.list, at: hit.at };
    }

    function seed(base, list, rev = 0) {
      if (!normBase(base) || !Array.isArray(list)) return;
      const uniq = [...new Set(list.map((x) => String(x || "").trim()).filter(Boolean))];
      map.set(keyOf(base, rev), { list: uniq, at: now() });
    }

    async function get(base, { force = false, rev = 0 } = {}) {
      const b = normBase(base);
      if (!b) return { ok: false, error: "还没填服务地址，可以直接填模型名。" };
      if (!force) {
        const cached = peek(b, rev);
        if (cached) return { ok: true, list: cached.list, cached: true };
      }
      const k = keyOf(b, rev);
      if (inflight.has(k)) return inflight.get(k);
      const task = (async () => {
        try {
          const raw = await fetch(b);
          const uniq = [...new Set((Array.isArray(raw) ? raw : []).map((x) => String(x || "").trim()).filter(Boolean))];
          if (!uniq.some(usable)) return { ok: false, error: "这个服务没有返回可用的模型列表，可以直接填模型名。" };
          map.set(k, { list: uniq, at: now() });
          return { ok: true, list: uniq, cached: false };
        } catch (e) {
          return { ok: false, error: errorText(e) };
        } finally {
          inflight.delete(k);
        }
      })();
      inflight.set(k, task);
      return task;
    }

    function invalidate(base) {
      if (!base) return map.clear();
      const prefix = normBase(base) + "|";
      for (const k of [...map.keys()]) if (k.startsWith(prefix)) map.delete(k);
    }

    return { peek, seed, get, invalidate };
  }

  const api = { TTL, usable, isArtGood, hint, vendor, organize, resolve, errorText, createCache };
  root.AtlasModel = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);

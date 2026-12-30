/* 装一个离线包：下载、核对、解开、放好。在自己的线程里做，界面不卡。
   中途停下，下载好的一截留在电脑上，下次接着下。哪里下来的都要核对指纹，对不上就不装 */
importScripts("unpack.js", "english.js");
const tell = (o) => postMessage(o), no = (m) => Object.assign(new Error(m), { rc: true });
const sizeOf = async (f) => (await IOUtils.stat(f).catch(() => null))?.size || 0;

async function get(url, F, on) {
  let have = await sizeOf(F.file), buf = [], n = 0;
  const ac = new AbortController();
  let still = setTimeout(() => ac.abort(), 20000); // 二十秒一个字节也没来，换一个地址
  const r = await fetch(url, { headers: have ? { Range: `bytes=${have}-` } : {}, credentials: "omit", cache: "no-store", signal: ac.signal });
  if (!r.ok) throw no("服务器回了 " + r.status);
  if (have && r.status !== 206) { await IOUtils.remove(F.file); have = 0; } // 它不会接着给，从头来
  if (/html/i.test(r.headers.get("Content-Type") || "")) throw no("回来的是网页");
  const put = async () => {
    const all = new Uint8Array(n);
    let o = 0;
    for (const b of buf) { all.set(b, o); o += b.length; }
    buf = [];
    n = 0;
    if (o) await IOUtils.write(F.file, all, { mode: "appendOrCreate" });
  };
  try {
    for (const reader = r.body.getReader(); ; ) {
      const { done, value } = await reader.read();
      clearTimeout(still);
      if (done) break;
      still = setTimeout(() => ac.abort(), 20000);
      buf.push(value);
      n += value.length;
      have += value.length;
      on(have);
      if (n > 4e6) await put();
    }
  } finally { clearTimeout(still); await put(); }
}
async function load(F, on) {
  let why = "";
  for (let turn = 0; turn < 3; turn++) for (const url of F.urls) {
    const had = await sizeOf(F.file);
    if (had > F.size) await IOUtils.remove(F.file);
    if (had !== F.size) try { await get(url, F, on); } catch (e) { why = e.rc ? e.message : "网络断了"; }
    if ((await sizeOf(F.file)) < F.size) continue;
    if ((await sizeOf(F.file)) === F.size && (await IOUtils.computeHexDigest(F.file, "sha256")) === F.sha) return;
    await IOUtils.remove(F.file);
    why = "下来的文件和原来的对不上";
  }
  throw no("没下载成：" + why + "。下好的部分留着，再点一次接着下");
}
async function check(F) {
  if ((await sizeOf(F.file)) !== F.size || (await IOUtils.computeHexDigest(F.file, "sha256")) !== F.sha) throw no("选的不是这个文件，或者没下完整");
}

// P：{ dir, files: [{ urls, file, size, sha, own }], keep: { 包里的文件名: 放成什么 }, words }
onmessage = async ({ data: P }) => {
  try {
    const all = P.files.reduce((n, f) => n + f.size, 0);
    let done = 0;
    for (const F of P.files) {
      if (F.own) await check(F); else await load(F, (n) => tell({ stage: "get", n: done + n, all }));
      done += F.size;
      tell({ stage: "get", n: done, all });
    }
    tell({ stage: "open", n: 0, all: 1 });
    const [tar, list] = P.files, out = RCUnpack.untar(RCUnpack.bunzip(await IOUtils.read(tar.file), (n, m) => tell({ stage: "open", n, all: m })));
    await IOUtils.makeDirectory(P.dir, { createAncestors: true, ignoreExisting: true });
    const got = {};
    for (const [name, to] of Object.entries(P.keep)) {
      const x = out.find((f) => f.name.split("/").pop() === name);
      if (!x) throw no("包里少了 " + name);
      got[to] = x.bytes;
      await IOUtils.write(PathUtils.join(P.dir, to), x.bytes);
    }
    if (P.words) {
      const [a, b] = P.words, tokens = new TextDecoder().decode(got["model.data"].subarray(a, b));
      await IOUtils.writeUTF8(PathUtils.join(P.dir, "words.txt"), RCEnglish.lexicon(await IOUtils.readUTF8(list.file), tokens));
    }
    await IOUtils.writeUTF8(PathUtils.join(P.dir, "ok.txt"), P.sign); // 最后写它：有它才算装好
    for (const F of P.files) if (!F.own) await IOUtils.remove(F.file, { ignoreAbsent: true });
    tell({ done: true });
  } catch (e) { tell({ err: e.rc ? e.message : /space|NotReadable|NS_ERROR_FILE/i.test(String(e)) ? "存不下，看看磁盘还有没有地方" : "没装成：" + (e.message || e) }); }
};

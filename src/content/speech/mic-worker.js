/* 用 Windows 自带的录音接口（winmm）录一段话：16 kHz、16 位、单声道。Zotero 自己拿不到麦克风。
   声音一小段一小段递出去，不存盘。递进来 { stop } 就关 */
let on = false;
const tell = (o, move) => postMessage(o, move || []);

function open(query) {
  const t = ctypes, { StructType, ArrayType } = ctypes, lib = ctypes.open("winmm.dll");
  const Format = new StructType("WAVEFORMATEX", [{ wFormatTag: t.uint16_t }, { nChannels: t.uint16_t }, { nSamplesPerSec: t.uint32_t }, { nAvgBytesPerSec: t.uint32_t }, { nBlockAlign: t.uint16_t }, { wBitsPerSample: t.uint16_t }, { cbSize: t.uint16_t }]);
  const Head = new StructType("WAVEHDR", [{ lpData: t.voidptr_t }, { dwBufferLength: t.uint32_t }, { dwBytesRecorded: t.uint32_t }, { dwUser: t.uintptr_t }, { dwFlags: t.uint32_t }, { dwLoops: t.uint32_t }, { lpNext: t.voidptr_t }, { reserved: t.uintptr_t }]);
  const f = (name, ...args) => lib.declare(name, ctypes.winapi_abi, t.uint32_t, ...args), H = t.uintptr_t, size = Head.size;
  const inOpen = f("waveInOpen", H.ptr, t.uint32_t, Format.ptr, t.uintptr_t, t.uintptr_t, t.uint32_t), count = f("waveInGetNumDevs");
  const fmt = new Format(1, 1, 16000, 32000, 2, 16, 0), any = 0xffffffff; // WAVE_MAPPER：系统里设的默认麦克风
  if (!count()) { lib.close(); throw new Error("没找到麦克风"); }
  if (query) { const r = inOpen(null, any, fmt.address(), 0, 0, 1); lib.close(); return { ok: !r, n: count, r }; } // 只问行不行，不真的打开
  const h = new H(), r = inOpen(h.address(), any, fmt.address(), 0, 0, 0);
  if (r) { lib.close(); throw new Error(r === 4 ? "麦克风正被别的程序占着" : "麦克风没打开（" + r + "）"); }
  const each = (name) => f(name, H, Head.ptr, t.uint32_t), prep = each("waveInPrepareHeader"), un = each("waveInUnprepareHeader"), add = each("waveInAddBuffer"), one = (name) => f(name, H);
  const N = 1600, heads = [], close = () => { one("waveInReset")(h); for (const { w } of heads) un(h, w.address(), size); one("waveInClose")(h); lib.close(); };
  const must = (r) => { if (r) { close(); throw new Error("麦克风没打开（" + r + "）"); } }; // 哪一步没成都先关好再说
  for (let i = 0; i < 8; i++) {
    const b = new (ArrayType(t.int16_t, N))(), w = new Head();
    w.lpData = b.address();
    w.dwBufferLength = N * 2;
    must(prep(h, w.address(), size));
    heads.push({ b, w });
    must(add(h, w.address(), size));
  }
  must(one("waveInStart")(h));
  let k = 0;
  return {
    // 录满了的几格，按先后拿出来
    take() {
      const out = [];
      while (heads[k].w.dwFlags & 1) {
        const { b, w } = heads[k], n = w.dwBytesRecorded >> 1, x = new Float32Array(n);
        for (let i = 0; i < n; i++) x[i] = b[i] / 32768;
        out.push(x);
        w.dwFlags &= ~1;
        w.dwBytesRecorded = 0;
        if (add(h, w.address(), size)) throw new Error("麦克风断开了"); // 录到一半被拔掉
        k = (k + 1) % heads.length;
      }
      return out;
    },
    close,
  };
}
onmessage = async ({ data: m }) => {
  if (m.stop) { on = false; return; }
  let mic;
  try {
    mic = open(m.query);
    if (m.query) return tell({ query: mic.ok });
    on = true;
    tell({ on: true });
    while (on) {
      await new Promise((ok) => setTimeout(ok, 40));
      for (const x of mic.take()) tell({ samples: x }, [x.buffer]);
    }
  } catch (e) { tell({ err: String(e?.message || e) }); } finally { if (!m.query) mic?.close(); tell({ off: true }); }
};

var RCUnpack = (() => {
  function bad() { throw new Error("这个文件不完整"); }

  const crc = new Int32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i << 24;
    for (let j = 0; j < 8; j++) c = (c << 1) ^ (c < 0 ? 0x04c11db7 : 0);
    crc[i] = c;
  }

  function bunzip(bytes, on) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
    let bit = 0, size = 0, next = 4 << 20;
    let out = new Uint8Array(bytes.length + (bytes.length >>> 2)), buf = new Uint8Array(900000);
    function read(n) {
      const i = Math.floor(bit / 8), shift = bit & 7;
      bit += n;
      if (bit > bytes.length * 8) bad();
      const x = bytes[i] << 24 | bytes[i + 1] << 16 | bytes[i + 2] << 8 | bytes[i + 3];
      return (x << shift) >>> (32 - n);
    }
    const check = () => read(16) << 16 | read(16);

    // 短码直接查，长码用这一档的首个码值算出序号。
    function table(n) {
      const lens = new Uint8Array(n), count = new Int32Array(21);
      let len = read(5);
      for (let i = 0; i < n; i++) {
        while (true) {
          if (len < 1 || len > 20) bad();
          if (!read(1)) break;
          len += read(1) ? -1 : 1;
        }
        lens[i] = len;
        count[len]++;
      }
      const fast = new Uint16Array(1024), start = new Int32Array(21);
      const base = new Int32Array(21), order = new Uint16Array(n);
      let code = 0, k = 0;
      for (let j = 1; j <= 20; j++) {
        code *= 2;
        start[j] = code;
        base[j] = k - code;
        if (code + count[j] > 1 << j) bad();
        for (let i = 0; i < n; i++) if (lens[i] === j) {
          order[k++] = i;
          if (j <= 10) fast.fill(i << 5 | j, code << (10 - j), (code + 1) << (10 - j));
          code++;
        }
      }
      return { fast, start, base, count, order };
    }

    const tt = new Int32Array(900000), freq = new Int32Array(256);
    const list = new Uint8Array(256);
    function block(limit) {
      const wanted = check();
      if (read(1)) bad(); // 旧格式打乱过字节，不能按普通块读。
      const row = read(24), used = read(16);
      let n = 0;
      for (let i = 0; i < 16; i++) if (used & (32768 >> i)) {
        const mask = read(16);
        for (let j = 0; j < 16; j++) if (mask & (32768 >> j)) list[n++] = i * 16 + j;
      }
      const groups = read(3), selectors = read(15);
      if (!n || groups < 2 || groups > 6 || !selectors || selectors > 18002) bad();
      const ids = [0, 1, 2, 3, 4, 5], sel = new Uint8Array(selectors);
      for (let i = 0; i < selectors; i++) {
        let j = 0;
        while (read(1)) if (++j >= groups) bad();
        sel[i] = ids[j];
        for (; j; j--) ids[j] = ids[j - 1];
        ids[0] = sel[i];
      }
      const tables = [];
      for (let i = 0; i < groups; i++) tables.push(table(n + 2));

      // 每五十个符号换一张表。0 和 1 连起来表示表头字节的重复次数。
      freq.fill(0);
      let pos = bit, len = 0, step = 1;
      decode: for (let g = 0; ; g++) {
        if (g >= selectors) bad();
        const t = tables[sel[g]], fast = t.fast;
        for (let j = 0; j < 50; j++) {
          const i = (pos / 8) >>> 0;
          if (i + 4 > bytes.length) bad();
          const bits = view.getUint32(i) << (pos & 7), entry = fast[bits >>> 22];
          let sym = entry >> 5;
          if (entry) pos += entry & 31;
          else {
            let l = 11;
            while (l <= 20 && (bits >>> (32 - l)) >= t.start[l] + t.count[l]) l++;
            if (l > 20) bad();
            sym = t.order[(bits >>> (32 - l)) + t.base[l]];
            pos += l;
          }
          if (sym < 2) {
            const run = step * (sym + 1);
            if (len + run > limit) bad();
            tt.fill(list[0], len, len + run);
            freq[list[0]] += run;
            len += run;
            step *= 2;
            continue;
          }
          if (sym === n + 1) break decode;
          if (len >= limit) bad();
          step = 1;
          const c = list[sym - 1];
          list.copyWithin(1, 0, sym - 1);
          list[0] = c;
          freq[c]++;
          tt[len++] = c;
        }
      }
      bit = pos;
      if (row >= len) bad();

      // 低八位留给原字节，高位串起排好序的行，反查时只读一次内存。
      for (let i = 0, s = 0; i < 256; i++) {
        const f = freq[i];
        freq[i] = s;
        s += f;
      }
      for (let i = 0; i < len; i++) tt[freq[tt[i] & 255]++] |= i << 8;
      let p = tt[row] >>> 8, last = -1, same = 0, sum = -1, usedBytes = 0;
      for (let i = 0; i < len; i++) {
        const v = tt[p], c = v & 255;
        p = v >>> 8;
        // 连着四个一样的字节后面，紧跟着多写几次的计数。
        const run = same === 4 ? c : 1;
        if (usedBytes + run > buf.length) {
          const more = new Uint8Array(buf.length * 2);
          more.set(buf);
          buf = more;
        }
        if (same === 4) {
          buf.fill(last, usedBytes, usedBytes + run);
          usedBytes += run;
          for (let j = 0; j < run; j++) sum = sum << 8 ^ crc[(sum >>> 24) ^ last];
          same = 0;
        } else {
          buf[usedBytes++] = c;
          sum = sum << 8 ^ crc[(sum >>> 24) ^ c];
          same = c === last ? same + 1 : 1;
          last = c;
        }
      }
      if (same === 4 || ~sum !== wanted) bad();
      if (size + usedBytes > out.length) {
        const more = new Uint8Array(Math.max(size + usedBytes, out.length * 2));
        more.set(out.subarray(0, size));
        out = more;
      }
      out.set(buf.subarray(0, usedBytes), size);
      size += usedBytes;
      return wanted;
    }

    on?.(0);
    do {
      if (read(24) !== 0x425a68) bad();
      const level = read(8) - 48;
      if (level < 1 || level > 9) bad();
      let sum = 0;
      while (true) {
        const a = read(24), b = read(24);
        if (a === 0x177245 && b === 0x385090) break;
        if (a !== 0x314159 || b !== 0x265359) bad();
        sum = (sum << 1 | sum >>> 31) ^ block(level * 100000);
        if (size >= next) {
          on?.(bit / (bytes.length * 8));
          next = size + (4 << 20);
        }
      }
      if (check() !== sum) bad();
      bit = Math.ceil(bit / 8) * 8;
    } while (bit < bytes.length * 8);
    on?.(1);
    return out.subarray(0, size);
  }

  function untar(bytes) {
    const files = [], utf = typeof TextDecoder !== "undefined" && new TextDecoder();
    function str(i, n) {
      let j = i;
      while (j < i + n && bytes[j]) j++;
      const field = bytes.subarray(i, j);
      if (utf) return utf.decode(field);
      // 空的 Node vm 没有 TextDecoder。
      return decodeURIComponent(Array.from(field, x => "%" + x.toString(16).padStart(2, "0")).join(""));
    }
    let path = "";
    for (let i = 0; i + 512 <= bytes.length && bytes[i];) {
      const type = bytes[i + 156], start = i + 512;
      let size = 0;
      if (bytes[i + 124] & 128) {
        if (bytes[i + 124] !== 128) bad();
        for (let j = i + 125; j < i + 136; j++) size = size * 256 + bytes[j];
      } else {
        const s = str(i + 124, 12).trim();
        if (!/^[0-7]+$/.test(s)) bad();
        size = parseInt(s, 8);
      }
      const end = start + size;
      if (end > bytes.length) bad();
      if (type === 76) path = str(start, size);
      else if (type === 120) {
        // pax 把长度写成字节数，中文名不能按字符截。
        for (let j = start; j < end;) {
          const space = bytes.indexOf(32, j);
          if (space < j || space >= end) bad();
          const stop = j + Number(str(j, space - j));
          if (!Number.isInteger(stop) || stop <= space + 1 || stop > end) bad();
          const field = str(space + 1, stop - space - 2);
          if (field.startsWith("path=")) path = field.slice(5);
          j = stop;
        }
      } else {
        if (!type || type === 48) {
          const prefix = str(i + 257, 6) === "ustar" ? str(i + 345, 155) : "";
          const name = path || (prefix ? prefix + "/" : "") + str(i, 100);
          if (name && !/\.\.|^[/\\]|[a-z]:/i.test(name)) files.push({ name, bytes: bytes.subarray(start, end) });
        }
        path = "";
      }
      i = start + Math.ceil(size / 512) * 512;
    }
    return files;
  }

  return { bunzip, untar };
})();

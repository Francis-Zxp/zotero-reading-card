/* 字纹：声音长在字底下。没念到的是一排极细的点，念到哪个字，哪个字底下弹起来，念过的慢慢落到一半。再没有别的装饰 */
RCListen.LOOKS.ink = (() => {
  const make = () => {
    let bars = [], from = null, past = [], acc = 0, foot = 0, edge = 0;
    return (g, w, h, f, l) => {
      const words = l.words?.() || [], P = f.peaks, n = P?.length || 0, sec = (f.long || 4000) / 1000, { ink, rest, hot } = l.ink, rgba = (c, a) => `rgba(${c},${a})`;
      if (from !== words) { // 换了一句、换了宽窄：重新摆。每个字底下按宽度放几根
        const was = from === null ? 0 : 1, old = from?.of && from.of === words.of ? bars : null; // 还是这一句，只是重新量了位置：高低接着原来的走
        from = words;
        bars = words.flatMap((o) => { const m = Math.max(1, Math.round(o.w / 3.7)), out = [], low = (words.low || 1) * (o.small ? 0.75 : 1); for (let i = 0; i < m; i++) { const x = o.x + ((i + 0.5) / m) * o.w; out.push({ x, y: o.y, t: o.a + ((i + 0.5) / m) * (o.z - o.a), h: was ? 0 : 1.4, low }); } return out; });
        if (old?.length === bars.length) bars.forEach((b, i) => { b.h = old[i].h; });
      }
      if (["hear", "think", "load"].includes(f.kind)) { // 看得见的最后一行，字底下那条线在哪；字的左边在哪。每一帧看一眼：浮窗从一行长到两行要一会儿
        const box = (l.host?._lid || 0) + (l.host?.parentNode?.clientHeight || h) + 1;
        foot = Math.max(0, ...[...(words.rows || words.map((o) => o.y))].filter((y) => y < box));
        edge = foot ? Math.max(0, Math.min(...words.map((o) => o.x))) : 0;
      }
      const low = h < 44, row = (at, tall, amp, color) => { // 没有字可以长的时候：整行一排，跟着你的声音，或者来回走一个小鼓包。最高 tall，不碰上面的字，也不顶到底边
        const m = Math.floor((w - edge * 2) / 4.2), step = (w - edge * 2) / m;
        g.fillStyle = color;
        g.beginPath();
        for (let i = 0; i < m; i++) { const v = Math.max(1.5, Math.min(1, amp(i, m)) * tall), x = edge + (i + 0.5) * step; g.roundRect(x - 0.9, at - v / 2, 1.8, v, 0.9); }
        g.fill();
      };
      if (f.kind === "hear") {
        acc += f.dt;
        while (acc > 34) { acc -= 34; past.push(f.level); }
        if (past.length > 400) past.splice(0, 200);
        const room = low ? 11 : foot ? Math.min(19, h - foot + 4) : 23; // 字底到底边之间有多少地方，就画多高
        row(foot && !low ? foot - 4 + room / 2 : h - room / 2, room - 1, (i, m) => (f.still ? 0.22 + 0.3 * Math.abs(Math.sin(i * 0.83) * Math.sin(i * 0.31)) : past[past.length - (m - i)] || 0), rgba(hot, 1));
        return true;
      }
      past.length = 0;
      if (f.kind === "think" || f.kind === "load") { const c = 0.5 - 0.42 * Math.cos(f.t / 620); const tight = (words.low || 1) < 1; row(foot && !low ? Math.min(foot + (tight ? 0.6 : 1), h - 6) : h - (low ? 5.5 : 7), low ? 6 : tight ? 6.6 : 11, (i, m) => f.gain * Math.exp(-((((i + 0.5) / m - c) * 9) ** 2)), rgba(rest, 0.9)); return !f.still; }
      const talking = ["play", "say", "pause"].includes(f.kind), at = f.idle || f.kind === "done" ? 2 : talking && !f.hold ? f.at : -1, set = [[], [], []], lid = l.host?._lid || 0;
      let off = 0;
      for (const b of bars) {
        let to = 1.4, c = 0;
        if (b.t <= at) {
          const p = n ? P[Math.min(n - 1, Math.floor(b.t * n))] : 0.35 + 0.4 * Math.abs(Math.sin(b.t * 71) * Math.sin(b.t * 23)), ago = (at - b.t) * sec;
          to = 1.4 + p * 8.6 * b.low * (0.4 + (f.still || !f.going ? 0 : 0.85 * f.gain * Math.exp(-ago / 0.3)));
          c = ago < 0.4 && f.kind !== "pause" && f.kind !== "done" ? 2 : 1;
        }
        const k = f.still ? 1 : 1 - Math.exp(-f.dt / (to > b.h ? 42 : 170));
        off = Math.max(off, Math.abs(to - b.h));
        b.h += (to - b.h) * k;
        if (g && b.y >= lid) set[c].push(b);
      }
      if (!g) return;
      [rgba(rest, 0.75), rgba(ink, 0.42), rgba(hot, 1)].forEach((color, i) => {
        if (!set[i].length) return;
        g.fillStyle = color;
        g.beginPath();
        for (const b of set[i]) g.roundRect(b.x - 0.8, b.y - b.h / 2, 1.6, b.h, 0.8);
        g.fill();
      });
      return !f.still && off > 0.12;
    };
  };
  return { name: "字纹", about: "声音长在字底下，念到哪个字哪个字动", dark: false, ring: true, panel: () => ({ line: make() }), bar: () => ({ line: make() }) };
})();

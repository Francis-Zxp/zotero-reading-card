/* 落点的飞点：换一句，一群点从山脊线上的那一点飞到论文上这一句。按读的顺序落下，落稳了化进底色里。
   上一句的点先起来，一多半直接搬到下一句：看得出是同一群。
   画在窗口最上面的一层，飞完就撤掉；快慢在设置里调（listen.dust，1 就是 100%） */
Object.assign(RCListen, {
  // 论文里面那个框，左上角在窗口的哪里；看得见的一块从哪到哪
  paneOf(B) {
    const frame = B.r._iframe, inner = B.win.frameElement;
    if (!frame || !inner) return null;
    const o = frame.getBoundingClientRect(), q = inner.getBoundingClientRect(), x = o.left + q.left, y = o.top + q.top;
    return o.width && q.width ? { x, y, x1: x + q.width, y1: y + q.height } : null;
  },
  // 从哪起飞：播放台在眼前就从播放台，不然从字幕条
  springOf(B, O = this.paneOf(B)) {
    const at = (X) => { const l = X?.layers.find((n) => n.from), r = l?.host.getBoundingClientRect(); return r?.width ? [r.left + l.from[0], r.top + l.from[1]] : null; };
    const P = this.player;
    for (const b of this.bodies) if (P && this.shows(b, P, B.r._window.document)) { const p = at(b._rl.stage); if (p) return p; }
    const q = B.bar.hidden ? null : at(B.stage);
    return q && O && [q[0] + O.x, q[1] + O.y];
  },
  // 几行字上落多少点、各落在哪：隔行错开半格。记的是第几行、这一行的几成，页面在滚也落得准
  seeds(R) {
    const len = R.reduce((a, r) => a + r.width, 0), st = Math.max(6, Math.min(11, len / 105)), out = [];
    R.forEach((r, k) => { const m = Math.max(2, Math.round(r.height / st)); for (let x = st / 2; x < r.width; x += st) for (let q = 0; q < m; q++) out.push([k, (x + (q % 2 ? st / 2 : 0)) / r.width, (q + 0.5) / m]); });
    out.st = st;
    return out;
  },
  // els：这一句的几行；was：上一句的几行；from：不从山脊线起飞时，从哪个点
  launch(B, els, was = [], from = null) {
    const O = this.paneOf(B), win = B.r._window, doc = win.document, spring = from || this.springOf(B, O), rects = (list) => list.map((n) => n.getBoundingClientRect()), seen = (r) => O && r.width > 2 && r.bottom + O.y > O.y - 40 && r.top + O.y < O.y1 + 400;
    const R = rects(els);
    if (!O || !els.length || !R.some(seen) || doc.hidden || !this.facing(B)) return 0;
    const T = this.seeds(R), W = rects(was), old = B.flock ? B.flock.dots.filter((d) => d.x !== undefined && !d.down) : [], Q = old.length ? [] : W.some(seen) ? this.seeds(W) : [], rnd = Math.random, pace = 1.15 * this.dust();
    if (!spring && !Q.length && !old.length) return 0;
    B.flock?.stop();
    const dots = T.map((_, i) => {
      const o = old[i * 2] && rnd() < 0.6 ? [old[i * 2].x, old[i * 2].y] : Q.length && (!spring || i % 10 < 7) ? ((q) => [W[q[0]].left + O.x + q[1] * W[q[0]].width, W[q[0]].top + O.y + q[2] * W[q[0]].height])(Q[Math.floor((i / T.length) * Q.length)]) : spring || [old[0].x, old[0].y];
      return { x0: o[0], y0: o[1], wait: ((i / T.length) * 420 + rnd() * 90) / pace, d: (520 + rnd() * 260) / pace, ax: rnd(), ay: rnd() };
    });
    const cv = doc.createElementNS("http://www.w3.org/1999/xhtml", "canvas"), g = cv.getContext("2d"), w = win.innerWidth, h = win.innerHeight, k = Math.min(win.devicePixelRatio || 1, 2, Math.sqrt(5e6 / Math.max(1, w * h))), ink = `rgb(${B.root.style.getPropertyValue("--a")})`, t0 = win.performance.now(), F = (B.flock = { dots, cv, ms: 0 });
    let raf = 0;
    cv.className = "rcl-sky";
    cv.setAttribute("aria-hidden", "true");
    cv.setAttribute("style", "position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483000;pointer-events:none");
    cv.width = Math.round(w * k);
    cv.height = Math.round(h * k);
    (doc.body || doc.documentElement).append(cv);
    F.stop = () => { win.cancelAnimationFrame(raf); win.clearTimeout(F.end); cv.remove(); if (B.flock === F) B.flock = null; };
    // 弧线：先往上抬，再落到字上
    const arc = (d, x1, y1, e) => {
      const { x0, y0 } = d, dx = x1 - x0, up = (24 + 86 * d.ay) * Math.max(0.16, Math.min(1.3, Math.hypot(dx, y1 - y0) / 300)) + Math.abs(dx) * 0.08, a = 1 - e, m = Math.min(y0, y1) - up;
      const c1x = x0 + dx * (0.16 + 0.14 * d.ax), c2x = x1 - dx * 0.16 * d.ax, c2y = Math.min(y0, y1 + 40) - up * 0.55;
      return [a * a * a * x0 + 3 * a * a * e * c1x + 3 * a * e * e * c2x + e * e * e * x1, a * a * a * y0 + 3 * a * a * e * m + 3 * a * e * e * c2y + e * e * e * y1];
    };
    const frame = (now) => {
      if (this.beam !== B || this.gone || win.closed || !this.facing(B)) return F.stop(); // 切到别的标签页了：不在别人的页面上飞
      const N = rects(els), t = now - t0, land = 240 / pace;
      let left = 0;
      g.setTransform(k, 0, 0, k, 0, 0);
      g.clearRect(0, 0, w, h);
      g.fillStyle = ink;
      g.beginPath();
      const falls = [];
      dots.forEach((d, i) => {
        const p = (t - d.wait) / d.d, [n, u, v] = T[i], r = N[n], X = r.left + O.x + u * r.width, Y = r.top + O.y + v * r.height;
        if (p <= 0) return void left++;
        if (p >= 1) { d.down = true; const q = (t - d.wait - d.d) / land; if (q < 1) { left++; falls.push([X, Y, q]); } return; }
        left++;
        const [x, y] = arc(d, X, Y, 1 - (1 - p) ** 2.1), vx = x - (d.x ?? x), vy = y - (d.y ?? y), m = Math.hypot(vx, vy);
        d.x = x;
        d.y = y;
        if (m > 2.4) for (let j = 1; j < 4; j++) { const q = (Math.min(m * 1.5, 26) / m) * (j / 3), s = 1.45 * (0.8 - j * 0.19), a = x - vx * q, b = y - vy * q; g.moveTo(a + s, b); g.arc(a, b, s, 0, 6.2832); } // 快的时候拖三点尾巴
        g.moveTo(x + 1.45, y);
        g.arc(x, y, 1.45, 0, 6.2832);
      });
      g.fill();
      // 落下来：只在这一句的几行里铺开，一边铺一边淡进底色
      if (falls.length) {
        g.save();
        g.beginPath();
        for (const r of N) g.rect(r.left + O.x, r.top + O.y - 1, r.width, r.height + 2);
        g.clip();
        for (let s = 0; s < 5; s++) { // 差不多一样淡的一起画
          const some = falls.filter((f) => Math.min(4, Math.floor(f[2] * 5)) === s);
          if (!some.length) continue;
          g.globalAlpha = 0.62 * (1 - (s + 0.5) / 5);
          g.beginPath();
          for (const [x, y, q] of some) { const r = 1.5 + (T.st * 0.72 - 1.5) * (1 - (1 - q) ** 3); g.moveTo(x + r, y); g.arc(x, y, r, 0, 6.2832); }
          g.fill();
        }
        g.restore();
      }
      if (left) raf = win.requestAnimationFrame(frame); else F.stop();
    };
    raf = win.requestAnimationFrame(frame);
    F.end = win.setTimeout(F.stop, 1900 / pace + 400); // 标签页转到后台，动画不走了：到时间直接撤
    // 底色跟着落下来的点从左铺到右：第几行什么时候开始、铺多久
    let sum = 0;
    const all = T.length;
    els.forEach((n, j) => { const c = T.filter((s) => s[0] === j).length, wash = n.firstChild, a = (sum / all) * 420, z = ((sum + c) / all) * 420; sum += c; if (wash) Object.assign(wash.style, { animationDelay: (a + 480) / pace + "ms", animationDuration: Math.max(180, z - a + 200) / pace + "ms", animationTimingFunction: "cubic-bezier(.3, .4, .5, 1)" }); });
    return dots.length;
  },
});

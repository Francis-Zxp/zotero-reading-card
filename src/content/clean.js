/* 读论文提问卡 1.9.2：清理这一篇（清点、备份、清理、10 分钟内跨篇撤销）。
   对外只留 RCClean；卡片弹层与坞上撤销条共用 ReadingCard 的数据、AI 对话、指正账本和论文图接口。 */
var RCClean = {
  TTL: 10 * 60 * 1000,
  _undo: new Map(), // itemID -> { itemID, lib, key, at, file, label, picks, timer }
  _busy: new Set(), // 防止同一条目在清/撤期间重入

  dir() {
    return PathUtils.join(ReadingCard.backupDir(), "cleaned");
  },

  // 备份留 90 天，过了自己清掉
  async prune() {
    try {
      const old = Date.now() - 90 * 864e5;
      for (const p of await IOUtils.getChildren(this.dir())) {
        const at = Number(PathUtils.filename(p).split("_")[2]);
        if (at > 0 && at < old) await IOUtils.remove(p, { ignoreAbsent: true });
      }
    } catch (e) {
      Zotero.logError(e);
    }
  },

  clone(v) {
    return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
  },

  noteTags() {
    const idx = typeof RCAir !== "undefined" && RCAir.INDEX_TAG ? RCAir.INDEX_TAG : "AI指正索引";
    const names = typeof RCAtlas !== "undefined" && RCAtlas.NAMES ? Object.values(RCAtlas.NAMES) : ["结果总览图", "研究框架图"];
    return new Set(["AI解答", idx, ...names, "框架图"]);
  },

  async flush(item) {
    const views = [...(ReadingCard._views?.get(item.id) || [])].filter((v) => !v.dead);
    for (const v of views) {
      const act = v.doc?.activeElement;
      if (act && (v.list?.contains(act) || v.dList?.contains(act))) {
        v.composing = null;
        try {
          act.blur();
        } catch (e) {}
      }
      RCView.settleAll?.(v, false);
    }
    try {
      await ReadingCard.flush(item);
    } catch (e) {
      Zotero.logError(e);
    }
  },

  // 标上去以后有没有人动过。别的电脑同步来的标注，这台没有记账，只能看这个：新建时两个时间一样，改了颜色、批注就不一样了
  touched: (it) => String(it.dateModified || "") !== String(it.dateAdded || ""),
  // 论文图存进条目的附件、出处笔记：光有“框架图”这个标签不算，那也可能是你自己加的。标题照插件写的开头才是
  drawn(text) {
    return ReadingCard.ATLAS.some((name) => String(text || "").replace(/<[^>]*>/g, "").trimStart().startsWith(name + "｜"));
  },
  fmtMin(ms) {
    const m = RCData.minutes(ms);
    if (m >= 60) return `${Math.floor(m / 60)} 小时${m % 60 ? " " + (m % 60) + " 分" : ""}`;
    if (m >= 1) return `${m} 分`;
    return "不到 1 分";
  },

  isAINote(item, n) {
    if (!n || n.deleted || !n.isNote?.() || n.parentItemID !== item.id) return false;
    // 提问卡自己的笔记和冲突副本必须留在条目下，不能放进回收站。
    if (n.hasTag?.(ReadingCard.TAG) || ReadingCard.ownsNote?.(item, n)) return false;
    const tags = this.noteTags(), figs = new Set(ReadingCard.ATLAS);
    // “AI解答”这个标签你自己的笔记也可能有：标题是插件写的才算
    for (const tag of tags) if (n.hasTag?.(tag) && (tag === RCAir.INDEX_TAG ? RCAir.isIndex(n) : tag === "AI解答" ? /^AI 解答｜/.test(n.getNoteTitle()) : !figs.has(tag) || this.drawn(n.getNote?.()))) return true;
    return false;
  },

  serializeThread(th) {
    if (!th) return null;
    const fig = th.fig ? {
      label: th.fig.label || "",
      lang: th.fig.lang || null,
      data: th.fig.data || "",
      patchFile: th.fig.patchFile || "",
      patchRev: th.fig.patchRev || "",
      patchLine: th.fig.patchLine || "",
      patchEmpty: th.fig.patchEmpty || "",
      res: th.fig.res ? this.clone(th.fig.res) : null,
      undo: th.fig.undo ? this.clone(th.fig.undo) : null,
      choices: th.fig.choices ? this.clone(th.fig.choices) : null,
      mode: th.fig.mode || "",
      sel: th.fig.sel ?? -1,
      w: th.fig.w || 0,
      h: th.fig.h || 0,
      png: th.fig.bytes ? RCFig.b64(th.fig.bytes) : "", // 原图：撤销后还能用 MinerU 核对数字
      mineru: this.clone(th.fig.mineru ?? null),
      cmp: this.clone(th.fig.cmp ?? null),
      verdicts: this.clone(th.fig.verdicts || {}),
      src: th.fig.src ? { page: th.fig.src.page, pageIndex: th.fig.src.pageIndex, rect: th.fig.src.rect, annKey: th.fig.src.ann?.key || "", annLib: th.fig.src.ann?.libraryID || 0 } : null,
    } : null;
    return {
      itemID: th.itemID,
      task: th.task || "",
      title: th.title || "",
      cite: th.cite || "",
      more: th.more && [...th.more], // 看图时补读的那几页：回答里的页码靠它点得开
      model: th.model || "",
      host: th.host || "",
      at: th.at || 0,
      scope: th.scope || "",
      questionCount: th.questionCount || 0,
      attID: th.att?.id || 0,
      status: th.status || "done",
      saved: th.saved || 0,
      noteID: th.noteID || 0,
      noteSaved: th.noteSaved || 0,
      noteErr: th.noteErr || "",
      cleared: !!th.cleared,
      lost: th.lost ? this.clone(th.lost) : null,
      off: th.off ? this.clone(th.off) : null,
      pending: th.pending || "",
      unsent: th.unsent || "",
      turns: this.clone(th.turns || []),
      msgs: this.clone(th.msgs || []),
      plan: th.plan ? this.clone(th.plan) : null,
      // 核对走到哪一步：哪几条处理过、标了哪些、当时的答案。漏掉就要重新核对
      ...Object.fromEntries(["question", "answers", "review", "handled", "ticked", "drawn", "noDraw", "drawErr", "shut", "planAt", "pages"]
        .filter((k) => th[k] !== undefined).map((k) => [k, this.clone(th[k])])),
      fig,
    };
  },

  restoreThread(raw, connection) {
    const th = Object.assign(this.clone(raw), connection);
    th.id = RCChat._seq = (RCChat._seq || 0) + 1; // 每段对话一个新编号，两段恢复的不会互相顶
    if (th.fig?.png) th.fig.bytes = Uint8Array.from(RCAI.win().atob(th.fig.png), (c) => c.charCodeAt(0));
    if (th.fig) delete th.fig.png;
    if (th.more) th.more = new Map(th.more);
    if (th.attID) th.att = Zotero.Items.get(th.attID) || null;
    if (th.fig?.src?.annKey && th.fig.src.annLib) {
      th.fig.src.ann = Zotero.Items.getByLibraryAndKey(th.fig.src.annLib, th.fig.src.annKey) || th.fig.src;
    }
    return th;
  },

  /* 清点这一篇里 7 类（拆成 9 行）有哪些、各有多少、是不是正忙着。只读，不改动任何数据。 */
  async inspect(item) {
    const card = await ReadingCard.load(item);
    const d = card.data;
    const now = Date.now();
    const runPass = RCData.runningPass(d);
    const regular = !!item.isRegularItem?.();

    const atts = regular
      ? (await ReadingCard.children(item, "attachments")).map((id) => Zotero.Items.get(id)).filter((a) => a && !a.deleted)
      : item.isAttachment?.() && !item.deleted ? [item] : [];
    const notes = regular
      ? (await ReadingCard.children(item, "notes")).map((id) => Zotero.Items.get(id)).filter((n) => n && !n.deleted)
      : [];

    const rows = [];

    // 1. 第一遍、第二遍、第三遍
    for (const p of RC_PASSES) {
      const n = p.n;
      let qCount = 0;
      const usedVals = new Set(Object.values(d.used || {}));
      for (const k of p.fields) {
        const f = d.f[k] || {};
        const has =
          (typeof f.mine === "string" && f.mine.trim()) ||
          (typeof f.src === "string" && f.src.trim()) ||
          (k === "q7" && Array.isArray(f.choice) && f.choice.length > 0) ||
          !!d.ok[k] ||
          RCData.isNA(d, k) ||
          !!d.f.ai?.q?.[k]?.trim() ||
          usedVals.has(k);
        if (has) qCount++;
      }
      const ms = RCData.elapsed(d, n, now);
      const gap = Number(d.t?.[n]?.gap) || 0;
      if (qCount || ms > 0 || gap > 0) {
        const tText = ms > 0 ? this.fmtMin(ms) : gap > 0 ? "未计入一段" : "";
        rows.push({
          id: "p" + n,
          name: p.name,
          meta: [qCount ? `${qCount} 问` : "", tText].filter(Boolean).join(" · "),
          timing: runPass === n, // 表在走也能选，清之前替人停下
          busy: false,
        });
      }
    }

    // 2. 只清用时
    const total = RCData.total(d, now);
    const totalGap = RCData.pendingGap(d);
    if (total > 0 || totalGap > 0) {
      rows.push({
        id: "time",
        name: "用时（字留着）",
        meta: total > 0 ? this.fmtMin(total) : "有未计入用时",
        timing: runPass > 0,
        busy: false,
      });
    }

    // 3. 没懂的地方
    const doubtsCount = RCData.realDoubts(d).length;
    if (doubtsCount > 0) {
      rows.push({
        id: "doubts",
        name: "没懂的地方",
        meta: `${doubtsCount} 条`,
        busy: false,
      });
    }

    // 4. AI 对话（包括内存对话与磁盘上的读图译文缓存）
    const curThread = typeof RCChat !== "undefined" ? RCChat.thread(item.id) : null;
    const histThreads = typeof RCChat !== "undefined" ? RCChat.history(item.id) : [];
    const threads = [curThread, ...histThreads].filter((t) => t && t.turns?.length);
    const airAtts = ReadingCard.airAtts(item);
    const patchFiles = [];
    const figAnnIDs = new Set();
    for (const att of airAtts) {
      let anns = [];
      try {
        anns = await ReadingCard.children(att, "annotations");
      } catch (e) {}
      for (const a of anns) {
        if (!a || a.deleted) continue;
        figAnnIDs.add(a.id);
        const pf = PathUtils.join(ReadingCard.airDir("图表译文"), `${a.libraryID}_${a.key}.json`);
        try {
          if (await IOUtils.exists(pf)) patchFiles.push(pf);
        } catch (e) {}
      }
    }
    const orphanPatches = patchFiles.filter((pf) => !threads.some((t) => t.fig?.patchFile === pf));
    const chatCount = threads.length + orphanPatches.length;
    const chatBusy =
      threads.some((t) => t.status === "run" || t.planning || t.drawing || t.marking) ||
      (typeof RCChat !== "undefined" && !!RCChat._notes?.has(item.id));
    if (chatCount > 0 || chatBusy) {
      rows.push({
        id: "chat",
        name: "AI 对话",
        meta: chatCount > 0 ? `${chatCount} 段` : "1 段",
        busy: chatBusy,
      });
    }

    // 5. AI 标进 PDF 的高亮（只认账本未改的 + 跨机同步来且带 AI指正 标签的；用户画的与改过的都不算）
    const hlTargets = new Map();
    const hlKeySetByAtt = new Map();
    for (const att of airAtts) {
      const L = await ReadingCard.airLedger(att);
      const editedKeys = new Set();
      const recordedKeys = new Set();
      for (const b of L.batches || []) {
        for (const a of b.anns || []) {
          recordedKeys.add(a.key);
          const it = Zotero.Items.getByLibraryAndKey(att.libraryID, a.key);
          if (!it || it.deleted || !it.isAnnotation?.()) continue;
          const untouched = !a.kept && it.parentItemID === att.id && ReadingCard.airHash(it, a.hash) === a.hash;
          if (!untouched) editedKeys.add(a.key);
          else if (!b.undone) hlTargets.set(`${att.libraryID}_${a.key}`, { att, it });
        }
      }
      hlKeySetByAtt.set(att.id, { L, editedKeys, recordedKeys });
      let anns = [];
      try {
        anns = await ReadingCard.children(att, "annotations");
      } catch (e) {}
      const airTag = typeof RCAir !== "undefined" ? RCAir.TAG : "AI指正";
      for (const it of anns) {
        if (!it || it.deleted || !it.isAnnotation?.()) continue;
        if (!it.hasTag?.(airTag)) continue;
        if (editedKeys.has(it.key) || (!recordedKeys.has(it.key) && this.touched(it))) continue;
        if (!hlTargets.has(`${att.libraryID}_${it.key}`)) hlTargets.set(`${att.libraryID}_${it.key}`, { att, it });
      }
    }
    const hlBusy = threads.some((t) => t.drawing || t.marking || t.planning);
    if (hlTargets.size > 0 || hlBusy) {
      rows.push({
        id: "highlights",
        name: "AI 标进 PDF 的高亮",
        meta: `${hlTargets.size} 处`,
        busy: hlBusy,
      });
    }

    // 6. AI 写的子笔记（提问卡自己的笔记不在内）
    const aiNotes = notes.filter((n) => this.isAINote(item, n));
    const notesBusy = typeof RCChat !== "undefined" && !!RCChat._notes?.has(item.id);
    if (aiNotes.length > 0 || notesBusy) {
      rows.push({
        id: "notes",
        name: "AI 写的子笔记",
        meta: `${aiNotes.length} 条`,
        busy: notesBusy,
      });
    }

    // 7. 论文图（结果总览图、研究框架图，连同存进条目的附件）
    let atlasT = null;
    let atlasJsonPath = "";
    let atlasJsonExists = false;
    let atlasAtts = [];
    let atlasCount = 0;
    let atlasBusy = false;
    if (typeof RCAtlas !== "undefined" && regular) {
      atlasT = RCAtlas.task(item);
      await atlasT.ready;
      const ov = atlasT.kind === "overview" ? atlasT : atlasT.peer;
      const fr = atlasT.kind === "frame" ? atlasT : atlasT.peer;
      atlasJsonPath = RCAtlas.file(atlasT);
      try {
        atlasJsonExists = await IOUtils.exists(atlasJsonPath);
      } catch (e) {}
      const refKeys = new Set([ov.fig?.att?.key, fr.fig?.att?.key].filter(Boolean));
      atlasAtts = atts.filter((a) => refKeys.has(a.key) || (ReadingCard.isAtlas(a) && this.drawn(a.getField?.("title"))));
      const hasOv = !!(ov.fig?.data || atlasAtts.some((a) => a.hasTag?.("结果总览图") || a.hasTag?.("框架图") || a.key === ov.fig?.att?.key));
      const hasFr = !!(fr.fig?.data || atlasAtts.some((a) => a.hasTag?.("研究框架图") || a.key === fr.fig?.att?.key));
      atlasCount = (hasOv ? 1 : 0) + (hasFr ? 1 : 0);
      if (!atlasCount && atlasJsonExists) atlasCount = 1;
      atlasBusy = !!(atlasT.busy || atlasT.peer.busy || atlasT.saving || atlasT.reading || atlasT.peer.reading);
    }
    if (atlasCount > 0 || atlasAtts.length > 0 || atlasBusy) {
      rows.push({
        id: "atlas",
        name: "论文图",
        meta: `${atlasCount || 1} 张`,
        busy: atlasBusy,
      });
    }

    return {
      item,
      card,
      rows,
      detail: {
        curThread,
        histThreads,
        patchFiles,
        figAnnIDs,
        hlTargets,
        hlKeySetByAtt,
        aiNotes,
        atlasT,
        atlasJsonPath,
        atlasJsonExists,
        atlasAtts,
      },
    };
  },

  /* 收集完整备份并在磁盘落盘后才执行清理；备份写不进去则中断，绝不删任何数据。 */
  async run(view, pickIds) {
    const item = Zotero.Items.get(view.itemID);
    if (!item || !view.ctx.editable) return { ok: false, err: "这个文库只读，不能清理" };
    if (this._busy.has(item.id)) return { ok: false, err: "正在清理中，请稍候" };
    this._busy.add(item.id);
    const done = []; // 动过手的几样：半路出错时，撤销条照样给
    let undoInfo = null;
    try {
      await this.flush(item);
      const info = await this.inspect(item);
      const rowMap = new Map(info.rows.map((r) => [r.id, r]));
      const chosen = (pickIds || []).filter((id) => {
        const r = rowMap.get(id);
        return r && !r.busy;
      });
      if (!chosen.length) return { ok: false, err: "没有可清理的项目" };
      if (chosen.some((id) => rowMap.get(id).timing)) {
        ReadingCard.timer(item, info.card, "toggle"); // 表停下，用时先记进卡里，备份里才有
        await this.flush(item);
      }

      const now = Date.now(), back = [];
      const d = info.card.data;
      const pk = ReadingCard.pendKey(item);
      const D = info.detail;

      const patchSnapshots = [];
      for (const pf of D.patchFiles) {
        try {
          if (await IOUtils.exists(pf)) patchSnapshots.push({ path: pf, text: await IOUtils.readUTF8(pf) });
        } catch (e) {
          return { ok: false, err: "读图记录备份读取失败，什么都没删" };
        }
      }

      const hlAnns = [];
      for (const { att, it } of D.hlTargets.values()) {
        hlAnns.push({
          attID: att.id,
          attLib: att.libraryID,
          attKey: att.key,
          json: {
            key: it.key,
            type: it.annotationType,
            color: it.annotationColor || "",
            comment: it.annotationComment || "",
            text: it.annotationText || "",
            pageLabel: it.annotationPageLabel || "",
            sortIndex: it.annotationSortIndex || "",
            position: JSON.parse(it.annotationPosition || "null"),
            tags: (it.getTags?.() || []).map((t) => ({ name: t.tag, type: t.type || 0 })),
          },
        });
      }

      const hlLedgers = [];
      for (const att of ReadingCard.airAtts(item)) {
        const entry = D.hlKeySetByAtt.get(att.id);
        if (!entry) continue;
        const p = ReadingCard.airLedgerPath(att);
        let existed = false;
        try {
          existed = Zotero.File.pathToFile(p).exists();
        } catch (e) {}
        hlLedgers.push({
          attID: att.id,
          attLib: att.libraryID,
          attKey: att.key,
          existed,
          ledger: this.clone(entry.L),
        });
      }

      let atlasJsonText = null;
      if (D.atlasJsonExists && D.atlasJsonPath) {
        try {
          atlasJsonText = await IOUtils.readUTF8(D.atlasJsonPath);
        } catch (e) {
          return { ok: false, err: "论文图备份读取失败，什么都没删" };
        }
      }

      const hist = D.histThreads.filter((t) => t !== D.curThread);
      const asks = new Map();
      if (chosen.includes("chat")) for (const v of ReadingCard._views?.get(item.id) || []) {
        asks.set(v, { text: v.ask?.value, prev: v._prevAsk, key: v._figDraftKey });
      }
      const snap = {
        v: 1,
        at: now,
        lib: item.libraryID,
        key: item.key,
        itemID: item.id,
        picks: chosen,
        // 没写过的那一遍不在清单里，不影响“全清了”的判断
        all: [1, 2, 3].every((n) => chosen.includes("p" + n) || !rowMap.has("p" + n)),
        card: {
          data: this.clone(d),
          pending: ReadingCard._pending?.get(pk) ? this.clone(ReadingCard._pending.get(pk)) : null,
        },
        chat: {
          cur: this.serializeThread(D.curThread),
          hist: hist.map((t) => this.serializeThread(t)),
          drafts: typeof RCChat !== "undefined" ? (RCChat._drafts || []).filter((e) => e.id === item.id).map((e) => ({ id: e.id, who: e.who, text: e.text, at: e.th?.at || 0, task: e.th?.task || "" })) : [],
          figDrafts: typeof RCChat !== "undefined" ? (RCChat._figDrafts || []).filter((e) => D.figAnnIDs.has(Number(String(e.key).split(":")[1]))).map((e) => ({ key: e.key, who: e.who, text: e.text })) : [],
          patches: patchSnapshots,
        },
        highlights: {
          anns: hlAnns,
          ledgers: hlLedgers,
        },
        notes: D.aiNotes.map((n) => ({ id: n.id, key: n.key })),
        atlas: {
          jsonPath: D.atlasJsonPath,
          jsonText: atlasJsonText,
          atts: D.atlasAtts.map((a) => ({ id: a.id, key: a.key })),
          mem: D.atlasT ? (() => {
            const ov = D.atlasT.kind === "overview" ? D.atlasT : D.atlasT.peer;
            const fr = D.atlasT.kind === "frame" ? D.atlasT : D.atlasT.peer;
            return this.clone({
              activeKind: D.atlasT.kind,
              over: { fig: ov.fig, lessons: ov.lessons, undo: ov.undo, chosen: ov.chosen },
              frame: { fig: fr.fig, lessons: fr.lessons, undo: fr.undo, chosen: fr.chosen },
            });
          })() : null,
        },
      };

      // 写备份的这会儿，另一个窗口里又写了字、又问了一句：备份里没有，就不能清
      const sum = () => { const t = typeof RCChat !== "undefined" && RCChat.thread(item.id); return JSON.stringify([d.f, d.qs, d.ok, t?.id, t?.turns?.length]); }, was = sum();
      const file = PathUtils.join(this.dir(), `${item.libraryID}_${item.key}_${now}_${Math.random().toString(36).slice(2, 6)}.json`);
      try {
        await IOUtils.makeDirectory(this.dir(), { createAncestors: true, ignoreExisting: true });
        await IOUtils.writeUTF8(file, JSON.stringify(snap), { tmpPath: file + ".tmp" });
      } catch (e) {
        Zotero.logError(e);
        this.notify(item.id, "备份没写进磁盘，什么都没删：" + (e?.message || e), true);
        return { ok: false, err: "备份没写进磁盘，什么都没删" };
      }
      if (sum() !== was) return { ok: false, err: "备份的时候这篇又写了新的，什么都没删。再清理一次就行" };

      // 备份已落盘，再按勾选执行清理。
      const pickSet = new Set(chosen);
      undoInfo = { file, label: "一部分（半路出错）", picks: done, back };
      const wiped = {}; // 哪几样是什么时候清的：别的电脑同步来更早的一份时，不把清掉的字带回来
      done.push(...chosen.filter((id) => /^(p[123]|time|doubts)$/.test(id)));
      let cardDirty = false;
      const meta = RCData.meta(d);
      const okSig = { ...meta.okSig };
      const na = { ...meta.na };
      let doneAt = meta.doneAt;
      let clearedPasses = 0;

      for (const n of [1, 2, 3]) {
        if (!pickSet.has("p" + n)) continue;
        clearedPasses++;
        const fields = RC_PASSES[n - 1].fields;
        for (const k of fields) {
          // 保留 f[k] 空对象，否则 absentFields 会判定成旧版本缺题并在同步时合并回来。
          d.f[k].src = "";
          d.f[k].mine = "";
          if (k === "q7") d.f.q7.choice = [];
          delete d.ok[k];
          delete okSig[k];
          delete na[k];
          if (d.f.ai?.q && k in d.f.ai.q) delete d.f.ai.q[k];
          for (const [uk, uv] of Object.entries(d.used || {})) if (uv === k) delete d.used[uk];
        }
        d.t[n] = { acc: 0, gap: 0, since: 0 };
        wiped["p" + n] = now;
        doneAt = 0;
        for (const v of ReadingCard._views?.get(item.id) || []) {
          if (v.dead) continue;
          if (v.moved && fields.includes(v.moved.k)) v.moved = null;
          if (v.keepLong) for (const k of fields) delete v.keepLong[k];
          v.settled = {};
          v.wasFinished = false;
        }
        cardDirty = true;
      }

      if (clearedPasses) {
        if (d.f.ai && typeof d.f.ai === "object") {
          if (snap.all) RCData.clearAI(d, now);
          else d.f.ai.at = now;
        }
        RCData.setMeta(d, { okSig, na, doneAt }, now);
        if (ReadingCard._pending?.has(pk)) ReadingCard.holdStop(item, info.card);
      }

      if (pickSet.has("time")) {
        for (const n of [1, 2, 3]) d.t[n] = { acc: 0, gap: 0, since: 0 };
        wiped.time = now;
        if (ReadingCard._pending?.has(pk)) ReadingCard.holdStop(item, info.card);
        cardDirty = true;
      }

      if (pickSet.has("doubts")) {
        d.qs.length = 0;
        wiped.doubts = now;
        cardDirty = true;
      }

      if (clearedPasses || pickSet.has("time")) info.card.paused = false; // 是清理让表停的，不算你按了暂停
      if (cardDirty) {
        RCData.setMeta(d, { wiped: { ...d.f.meta?.wiped, ...wiped } }, now);
        d.updated = now;
        ReadingCard.schedule(item, { structural: true });
        await ReadingCard.flush(item);
        ReadingCard.sync(item.id, null);
        ReadingCard.beat();
      }

      if (pickSet.has("chat")) {
        done.push("chat");
        // 连接只留在十分钟的撤销记录里，顺序和备份里的对话相同
        undoInfo.connections = [D.curThread, ...hist].map((t) => t && ({ guard: t.guard, opts: t.opts, vsee: t.vsee, rev: t.rev }));
        if (typeof RCFig !== "undefined" && RCFig._saving) {
          try {
            await RCFig._saving;
          } catch (e) {}
        }
        if (typeof RCChat !== "undefined") {
          RCChat.threads().delete(item.id);
          ReadingCard._thHist?.delete(item.id);
          if (Array.isArray(RCChat._drafts)) RCChat._drafts = RCChat._drafts.filter((e) => {
            if (e.id !== item.id) return true;
            if (snap.chat.drafts.some((d) => d.who === e.who && d.at === (e.th?.at || 0) && d.task === (e.th?.task || "") && d.text === e.text)) return false;
            e.th = null; // 对话清掉了，新写的字跟着这篇走
            return true;
          });
          for (const v of ReadingCard._views?.get(item.id) || []) {
            if (v.dead) continue;
            const was = asks.get(v), same = was && was.text === v.ask?.value && was.key === v._figDraftKey;
            v._draftThread = null; // 草稿已跟到这篇，重画时别再从旧对话搬一遍
            if (was && was.prev === v._prevAsk) v._prevAsk = "";
            if (v._submitFig) {
              if (same) {
                snap.chat.figDrafts.push({ key: was.key, who: v._who, text: was.text });
                RCChat.tray(v, null);
              } else v._trayThread = null;
            } else if (same && v.ask) {
              v.ask.value = "";
              RCView.grow(v.ask);
            }
            v._quote = null;
            v._free = null;
            if (RCChat.drawerOpen?.(v)) RCChat.closeChat(v);
            if (v._pdf && typeof RCFig !== "undefined") RCFig.clearPDF(v);
          }
          // 收确认框时会把没发的字存回来：收完了再清
          if (Array.isArray(RCChat._figDrafts)) RCChat._figDrafts = RCChat._figDrafts.filter((e) => !snap.chat.figDrafts.some((d) => d.who === e.who && d.key === e.key && d.text === e.text));
          RCChat.emit(item.id, true);
        }
        for (const p of patchSnapshots) await IOUtils.remove(p.path, { ignoreAbsent: true });
      }

      if (pickSet.has("highlights")) {
        done.push("highlights");
        const delIDs = [...D.hlTargets.values()].map((x) => x.it.id);
        if (delIDs.length) await Zotero.Items.erase(delIDs);
        for (const att of ReadingCard.airAtts(item)) {
          const entry = D.hlKeySetByAtt.get(att.id);
          if (!entry) continue;
          const L = entry.L;
          const edited = entry.editedKeys;
          // 只留用户改动过的记录，避免清掉 AI 标注后账本还显示“可撤销/清除”。本来就没画过的（待核实、读对）不是高亮，跟着笔记走
          L.batches = (L.batches || []).filter((b) => {
            const drew = !!b.anns?.length;
            b.anns = (b.anns || []).filter((a) => edited.has(a.key));
            return b.anns.length > 0 || (!drew && !pickSet.has("notes"));
          });
          await ReadingCard.airSaveLedger(att, L);
        }
        if (typeof RCChat !== "undefined" && !pickSet.has("chat")) {
          RCChat.restart?.(item.id);
          // 刚清掉的，黑按钮不马上又问“标进 PDF”；对话里还能再标
          for (const th of [RCChat.thread(item.id), ...RCChat.history(item.id)]) if (th?.plan && !th.noDraw) { th.noDraw = true; back.push(() => { th.noDraw = false; }); }
          RCChat.emit(item.id, true);
        }
        ReadingCard.airPaintMenus(item);
        const hl = await ReadingCard.highlights(item);
        for (const v of ReadingCard._views?.get(item.id) || []) if (!v.dead) RCView.refreshHighlights(v, hl);
      }

      if (pickSet.has("notes")) {
        done.push("notes");
        for (const n of D.aiNotes) {
          n.deleted = true;
          await n.saveTx({ skipSelect: true });
        }
        if (typeof RCChat !== "undefined") {
          for (const th of [RCChat.thread(item.id), ...RCChat.history(item.id)]) {
            if (!th) continue;
            const { noteID, saved } = th;
            back.push(() => { if (!th.noteID) Object.assign(th, { noteID, saved }); });
            th.noteID = 0;
            th.saved = 0;
          }
          RCChat.emit(item.id, true);
        }
      }

      if (pickSet.has("atlas") && D.atlasT) {
        done.push("atlas");
        for (const a of D.atlasAtts) {
          a.deleted = true;
          await a.saveTx({ skipSelect: true });
        }
        if (D.atlasJsonPath) await IOUtils.remove(D.atlasJsonPath, { ignoreAbsent: true });
        if (typeof RCAtlas !== "undefined") {
          RCAtlas.files?.delete(`${item.libraryID}_${item.key}.json`);
          for (const t of [D.atlasT, D.atlasT.peer]) {
            t.fig = null;
            t.undo = [];
            t.lessons = [];
            t.err = "";
            t.note = "";
            t.just = false;
            t.chosen = false;
          }
          RCAtlas.emit(D.atlasT);
          RCAtlas.recount?.().catch((e) => Zotero.logError(e));
        }
      }

      const names = chosen.map((id) => rowMap.get(id).name.replace("（字留着）", ""));
      const label = chosen.length === info.rows.length ? "这一篇的全部内容" : names.length > 3 ? names.slice(0, 2).join("、") + "等 " + names.length + " 样" : names.join("、");
      this.prune();
      this.rememberUndo(item, { ...undoInfo, label, picks: chosen });
      return { ok: true, file, label, picks: chosen };
    } catch (e) {
      Zotero.logError(e);
      if (undoInfo && done.length) this.rememberUndo(item, undoInfo);
      const err = undoInfo && done.length ? "清理到一半出错了，清掉的点“撤销”能拿回来" : "没有清理成";
      this.notify(item.id, err + "：" + (e?.message || e), true);
      return { ok: false, err };
    } finally {
      this._busy.delete(item.id);
      this.paintAll(item.id); // 收尾以后再画一次，“撤销”才按得动
    }
  },

  rememberUndo(item, info) {
    const prev = this._undo.get(item.id);
    if (prev?.timer) RC_TIMER.clearTimeout(prev.timer);
    const rec = {
      itemID: item.id,
      lib: item.libraryID,
      key: item.key,
      at: Date.now(),
      file: info.file,
      label: info.label,
      picks: info.picks,
      connections: info.connections,
      times: new Set(),
      back: info.back || [], // 内存里的对话跟着改过的几处，撤销时改回去
      timer: RC_TIMER.setTimeout(() => {
        if (this._undo.get(item.id) === rec) {
          this._undo.delete(item.id);
          this.paintAll(item.id);
        }
      }, this.TTL),
    };
    this._undo.set(item.id, rec);
    for (const v of ReadingCard._views?.get(item.id) || []) if (!v.dead) RCView.hideFeed?.(v);
    this.paintAll(item.id);
  },

  dismissUndo(itemID) {
    const rec = this._undo.get(itemID);
    if (!rec) return;
    if (rec.timer) RC_TIMER.clearTimeout(rec.timer);
    this._undo.delete(itemID);
    this.paintAll(itemID);
  },

  /* 撤销从磁盘备份文件读回，严格只还原当时勾中的类别，未清过的部分保持原样。 */
  async undo(itemID) {
    const rec = this._undo.get(itemID);
    if (!rec) return { ok: false, err: "没有可撤销的清理记录" };
    if (Date.now() - rec.at > this.TTL) {
      this.dismissUndo(itemID);
      return { ok: false, err: "已经超过 10 分钟，不能再从提示条撤销" };
    }
    const item = Zotero.Items.get(itemID) || Zotero.Items.getByLibraryAndKey(rec.lib, rec.key);
    if (!item || item.deleted) return { ok: false, err: "这篇文献已经不在了" };
    if (Zotero.Libraries.get(item.libraryID)?.editable === false) return { ok: false, err: "这个文库只读，无法撤销" };
    if (this._busy.has(item.id)) return { ok: false, err: "正在处理中，请稍候" };
    this._busy.add(item.id);
    this.paintAll(item.id);
    try {
      let snap;
      try {
        snap = JSON.parse(await IOUtils.readUTF8(rec.file));
      } catch (e) {
        Zotero.logError(e);
        this.notify(item.id, "备份读不出来，没能撤销：" + (e?.message || e), true);
        return { ok: false, err: "备份读不出来，没能撤销" };
      }

      const pickSet = new Set(rec.picks);
      const got = (...ids) => { rec.picks = rec.picks.filter((id) => !ids.includes(id)); }; // 拿回来一样划掉一样：后面哪一步没成、再撤一次，只做剩下的
      const card = await ReadingCard.load(item);
      const d = card.data;
      const old = snap.card?.data;
      const now = Date.now();
      let cardDirty = false;
      const kept = (rec.kept ||= []); // 清完以后又写了字的几问：新写的留着，旧的还在备份里

      if (old) {
        const meta = RCData.meta(d);
        const oldMeta = RCData.meta({ f: { meta: old.f?.meta } });
        const okSig = { ...meta.okSig };
        const na = { ...meta.na };
        let doneAt = meta.doneAt;
        let restoredPasses = 0;
        const freshAI = RCData.hasAI(d) ? this.clone(d.f.ai) : null;

        for (const n of [1, 2, 3]) {
          if (!pickSet.has("p" + n)) continue;
          restoredPasses++;
          const fields = RC_PASSES[n - 1].fields;
          for (const k of fields) {
            if (d.f[k].src?.trim() || d.f[k].mine?.trim() || (k === "q7" && d.f.q7.choice?.length)) {
              kept.push(k);
              continue;
            }
            d.f[k].src = old.f?.[k]?.src || "";
            d.f[k].mine = old.f?.[k]?.mine || "";
            if (k === "q7") d.f.q7.choice = [...(old.f?.q7?.choice || [])];
            if (old.ok?.[k]) d.ok[k] = true;
            else delete d.ok[k];
            if (oldMeta.okSig[k]) okSig[k] = oldMeta.okSig[k];
            else delete okSig[k];
            if (oldMeta.na[k]) na[k] = true;
            else delete na[k];
            if (old.f?.ai?.q?.[k] && !freshAI?.q?.[k]) { // 清完以后又贴了新终稿：新的留着
              if (!d.f.ai || typeof d.f.ai !== "object") d.f.ai = { at: now, note: "", q: {} };
              d.f.ai.q = d.f.ai.q || {};
              d.f.ai.q[k] = old.f.ai.q[k];
            }
            for (const [uk, uv] of Object.entries(old.used || {})) if (uv === k) d.used[uk] = uv;
          }
          this.addTime(d, old, n, rec);
          doneAt = kept.length ? 0 : oldMeta.doneAt || doneAt;
          cardDirty = true;
        }

        if (restoredPasses) {
          if (old.f?.ai && (snap.all ?? [1, 2, 3].every((n) => pickSet.has("p" + n)))) {
            // 清完以后又存过新终稿：新的留着，只补它没写的几问
            const fresh = freshAI ? d.f.ai : null;
            d.f.ai = this.clone(old.f.ai);
            for (const k of kept) delete d.f.ai.q?.[k]; // 你又写了新答案的那几问，旧终稿不跟回来
            if (fresh) d.f.ai = { ...d.f.ai, ...fresh, at: now, note: freshAI.note || d.f.ai.note || "", q: { ...d.f.ai.q, ...freshAI.q } };
          }
          else if (d.f.ai) d.f.ai.at = now;
          RCData.setMeta(d, { okSig, na, doneAt }, now);
        }

        if (pickSet.has("time")) {
          for (const n of [1, 2, 3]) if (!pickSet.has("p" + n)) this.addTime(d, old, n, rec);
          cardDirty = true;
        }

        // 停着的计时文件跟着卡上的数走，下次启动不会拿清零后的数盖回来
        if ((pickSet.has("time") || restoredPasses) && ReadingCard._pending?.has(ReadingCard.pendKey(item))) ReadingCard.holdStop(item, card);

        if (pickSet.has("doubts")) {
          const was = this.clone(old.qs || []), ids = new Set(was.map((q) => q.id));
          d.qs.splice(0, d.qs.length, ...was, ...d.qs.filter((q) => !ids.has(q.id)));
          cardDirty = true;
        }

        if (cardDirty) {
          const m = d.f.meta;
          if (m?.wiped) {
            for (const id of pickSet) delete m.wiped[id];
            if (!Object.keys(m.wiped).length) delete m.wiped;
            // 清之前卡上没有这一格，就不留一个空的
            if (!old.f?.meta && Object.entries(m).every(([k, v]) => k === "at" || !v || (typeof v === "object" && !Object.keys(v).length))) delete d.f.meta;
          }
          d.updated = now;
          for (const v of ReadingCard._views?.get(item.id) || []) {
            if (v.dead) continue;
            v.settled = {};
          }
          ReadingCard.schedule(item, { structural: true });
          got("p1", "p2", "p3", "time", "doubts");
          await ReadingCard.flush(item);
          ReadingCard.sync(item.id, null);
          ReadingCard.beat();
        }
      }

      if (pickSet.has("chat") && snap.chat) {
        if (snap.chat.patches?.length) {
          const fig = typeof RCFig !== "undefined" && RCFig;
          const restore = Promise.resolve(fig._saving).then(async () => {
            await IOUtils.makeDirectory(ReadingCard.airDir("图表译文"), { createAncestors: true, ignoreExisting: true });
            for (const p of snap.chat.patches) {
              if (await IOUtils.exists(p.path)) continue;
              await IOUtils.writeUTF8(p.path, p.text, { tmpPath: p.path + ".tmp" });
            }
          });
          if (fig) fig._saving = restore.catch(() => {}); // 撤销失败也不能挡住下一次补图
          await restore;
        }
        if (typeof RCChat !== "undefined") {
          const hist = (snap.chat.hist || []).map((t, i) => this.restoreThread(t, rec.connections[i + 1]));
          const cur = snap.chat.cur ? this.restoreThread(snap.chat.cur, rec.connections[0]) : null;
          // 清完以后新问的排在前面
          const fresh = [RCChat.thread(item.id), ...RCChat.history(item.id)].filter((t, i, a) => t?.turns?.length && a.indexOf(t) === i);
          const all = [...fresh, cur, ...hist].filter(Boolean);
          if (all.length) {
            // 先清后按时间反序压入，才能保持历史列表顺序一致。
            RCChat.threads().delete(item.id);
            for (const t of all.reverse()) RCChat.threads().set(item.id, t);
          }
          if (snap.chat.drafts?.length) {
            RCChat._drafts = RCChat._drafts || [];
            for (const dr of snap.chat.drafts) {
              const targetTh = all.find((t) => t.at === dr.at && t.task === dr.task) || cur || null;
              const e = targetTh === cur && RCChat._drafts.find((e) => e.id === item.id && e.who === dr.who && !e.th), text = !targetTh && e ? dr.text + "\n" + e.text : dr.text;
              if (e && e.text.includes(dr.text)) continue; // 框里已经有这一句了；打的是别的话，两句都留
              if (!targetTh && e) e.text = text; // 还没有对话：两句本来就是同一格的，并成一份
              else RCChat._drafts.push({ id: item.id, th: targetTh, who: dr.who || 0, text });
              if (!all.length) for (const v of ReadingCard._views?.get(item.id) || []) {
                const mine = v._who === dr.who;
                if (v._submitFig) { if (mine) v._prevAsk = text; else if (!v._prevAsk) v._draftThread = undefined; } // 正开着读图的确认条：框里那句先收在一边
                else if (v.ask && (mine || !v.ask.value)) { v.ask.value = ""; v._draftThread = undefined; } // 框里照着重摆，不然再打一个字就把它盖了。卡关了又打开过、框还空着的也摆上
              }
            }
          }
          if (snap.chat.figDrafts?.length) {
            RCChat._figDrafts = RCChat._figDrafts || [];
            for (const dr of snap.chat.figDrafts) {
              if (!RCChat._figDrafts.some((e) => e.key === dr.key && e.who === dr.who)) RCChat._figDrafts.push(dr);
            }
          }
          RCChat.emit(item.id, true);
        }
        got("chat");
      }

      if (pickSet.has("highlights") && snap.highlights) {
        const keyMap = (rec.keys ||= new Map()); // 上回撤到一半时放回去的也在里面
        const renderAttIDs = new Set();
        const byAtt = new Map();
        const books = []; // 现在的账先读出来再动手
        for (const recL of snap.highlights.ledgers || []) {
          const att = Zotero.Items.get(recL.attID) || Zotero.Items.getByLibraryAndKey(recL.attLib, recL.attKey);
          if (att) books.push({ recL, att, now: await ReadingCard.airLedger(att) });
        }
        for (const a of snap.highlights.anns || []) {
          const att = Zotero.Items.get(a.attID) || Zotero.Items.getByLibraryAndKey(a.attLib, a.attKey);
          if (!att || att.deleted) continue;
          if (!byAtt.has(att.id)) byAtt.set(att.id, { att, list: [] });
          byAtt.get(att.id).list.push(a);
        }
        for (const { att, list } of byAtt.values()) {
          const queue = new Zotero.Notifier.Queue();
          try {
            for (const a of list) {
              if (a.json.type === "image") renderAttIDs.add(att.id);
              if (keyMap.has(a.json.key)) continue;
              const json = this.clone(a.json);
              let saved = null;
              try {
                saved = await Zotero.Annotations.saveFromJSON(att, json, { notifierQueue: queue });
              } catch (e) {
                // 如果 Zotero 拒绝复用刚 erase 掉的旧 key，退回新 key 并更新恢复的账本映射。
                json.key = Zotero.DataObjectUtilities.generateKey();
                saved = await Zotero.Annotations.saveFromJSON(att, json, { notifierQueue: queue });
              }
              if (saved) keyMap.set(a.json.key, saved.key);
            }
          } finally {
            try {
              await Zotero.Notifier.commit(queue);
            } catch (e) {}
          }
        }
        for (const id of renderAttIDs) {
          Zotero.PDFWorker?.renderAttachmentAnnotations?.(id).catch((e) => Zotero.logError(e));
        }
        for (const { recL, att, now } of books) {
          const L = this.clone(recL.ledger);
          if (keyMap.size) {
            for (const b of L.batches || []) {
              for (const a of b.anns || []) if (keyMap.has(a.key)) a.key = keyMap.get(a.key);
              for (const t of b.tints || []) if (keyMap.has(t.key)) t.key = keyMap.get(t.key);
            }
          }
          // 清完以后又标了新的一批：接在后面，菜单里照样能撤
          const had = new Set((L.batches || []).flatMap((b) => (b.anns || []).map((a) => a.key)));
          const later = now.batches.filter((b) => (b.anns || []).some((a) => !had.has(a.key)));
          if (later.length) L.batches = [...(L.batches || []), ...later];
          ReadingCard._airL = ReadingCard._airL || new Map();
          ReadingCard._airL.set(`${att.libraryID}_${att.key}`, L);
          if ((recL.existed || later.length) && L.batches?.length) {
            await ReadingCard.mkdir(ReadingCard.airDir("AI指正"));
            await Zotero.File.putContentsAsync(ReadingCard.airLedgerPath(att), JSON.stringify(L, null, 1));
          } else {
            await Zotero.File.removeIfExists(ReadingCard.airLedgerPath(att));
          }
        }
        got("highlights");
        ReadingCard.airPaintMenus(item);
        const hl = await ReadingCard.highlights(item);
        for (const v of ReadingCard._views?.get(item.id) || []) if (!v.dead) RCView.refreshHighlights(v, hl);
      }

      if (pickSet.has("notes") && snap.notes?.length) {
        for (const nRef of snap.notes) {
          const n = Zotero.Items.get(nRef.id) || Zotero.Items.getByLibraryAndKey(item.libraryID, nRef.key);
          if (n) {
            n.deleted = false;
            await n.saveTx({ skipSelect: true });
          }
        }
        // 对话连着哪条笔记：没清对话的由 rec.back 改回去，清了的跟着备份里那一段回来。清完新问的不碰
        if (typeof RCChat !== "undefined") RCChat.emit(item.id, true);
      }

      if (pickSet.has("atlas") && snap.atlas) {
        for (const aRef of snap.atlas.atts || []) {
          const a = Zotero.Items.get(aRef.id) || Zotero.Items.getByLibraryAndKey(item.libraryID, aRef.key);
          if (a) {
            a.deleted = false;
            await a.saveTx({ skipSelect: true });
          }
        }
        // 清完以后又画了新图：新图留着，旧图的附件照样从回收站拿回来
        const T0 = typeof RCAtlas !== "undefined" ? RCAtlas.task(item) : null;
        const redrawn = !!(T0?.fig?.data || T0?.peer?.fig?.data);
        if (!redrawn && snap.atlas.jsonText != null && snap.atlas.jsonPath && typeof RCAtlas !== "undefined") {
          await IOUtils.makeDirectory(RCAtlas.dir(), { createAncestors: true, ignoreExisting: true });
          await IOUtils.writeUTF8(snap.atlas.jsonPath, snap.atlas.jsonText, { tmpPath: snap.atlas.jsonPath + ".tmp" });
          if (RCAtlas.files) RCAtlas.files.set(`${item.libraryID}_${item.key}.json`, JSON.parse(snap.atlas.jsonText));
        }
        if (!redrawn && typeof RCAtlas !== "undefined" && snap.atlas.mem) {
          let T = RCAtlas.task(item);
          const m = snap.atlas.mem;
          const ov = T.kind === "overview" ? T : T.peer;
          const fr = T.kind === "frame" ? T : T.peer;
          if (T.kind !== m.activeKind) T = T.peer;
          RCAtlas.tasks.set(item.id, T);
          Object.assign(ov, { fig: this.clone(m.over.fig), lessons: this.clone(m.over.lessons || []), undo: this.clone(m.over.undo || []), chosen: !!m.over.chosen, err: "", note: "" });
          Object.assign(fr, { fig: this.clone(m.frame.fig), lessons: this.clone(m.frame.lessons || []), undo: this.clone(m.frame.undo || []), chosen: !!m.frame.chosen, err: "", note: "" });
          RCAtlas.emit(T);
          RCAtlas.recount?.().catch((e) => Zotero.logError(e));
        }
      }

      for (const f of rec.back) f();
      if (rec.back.length && typeof RCChat !== "undefined") RCChat.emit(item.id, true);
      this.dismissUndo(item.id);
      const late = card.fails ? "。" + card.failText : ""; // 没存上：别说得像已经存好了
      for (const v of ReadingCard._views?.get(item.id) || []) if (!v.dead) RCView.status?.(v, (kept.length ? `已恢复。有 ${kept.length} 问你后来又写了，留着新写的` : "已恢复：" + rec.label) + late, !!late);
      return { ok: true };
    } catch (e) {
      Zotero.logError(e);
      const err = "撤销没做完，再点一次“撤销”接着来";
      this.notify(item.id, err + "：" + (e?.message || e), true);
      return { ok: false, err };
    } finally {
      this._busy.delete(item.id);
      this.paintAll(item.id); // 收尾以后再画一次，“撤销”才按得动
    }
  },

  // 清完以后又读了一会儿：两段加起来
  addTime(d, old, n, rec) {
    if (rec.times.has(n)) return;
    const o = old.t?.[n] || {}, t = d.t[n];
    d.t[n] = { ...t, acc: (o.acc || 0) + (t.acc || 0), gap: (o.gap || 0) + (t.gap || 0) };
    rec.times.add(n);
  },

  notify(itemID, text, err) {
    for (const v of ReadingCard._views?.get(itemID) || []) {
      if (!v.dead) RCView.feed?.(v, text, false, !!err);
    }
  },

  /* ---------- 卡片内「清理这一篇」弹层（320–560 px 通用） ---------- */
  async open(view, mouse) {
    if (!view || view.dead || !view.ctx.editable) return;
    const item = Zotero.Items.get(view.itemID);
    if (!item) return;
    let info;
    try {
      info = await this.inspect(item);
    } catch (e) {
      Zotero.logError(e);
      return this.notify(item.id, "这会儿清理不了：" + (e?.message || e), true);
    }
    if (view.dead) return;
    const doc = view.doc;
    if (!view.cleanmenu) {
      view.cleanmenu = RCView.el(doc, "div", {
        class: "rc-menu rc-clean",
        role: "dialog",
        "aria-label": "清理这一篇",
        tabindex: "-1",
        hidden: true,
      });
      view.root.append(view.cleanmenu);
    }
    this.renderPanel(view, info);
    RCView.openMenu(view, view.cleanmenu, view.moreBtn, mouse);
    if (!mouse) {
      const first = view.cleanmenu.querySelector("button:not(:disabled)");
      first?.focus({ preventScroll: true });
    }
  },

  /* 面板开着时计时/AI/画图状态变了，就地更新每一行的可点状态与文字。 */
  async refresh(view) {
    if (!view || view.dead || !view.cleanmenu || view.cleanmenu.hidden || view._cleanBusy || view._cleanReading) return;
    const item = Zotero.Items.get(view.itemID);
    if (!item) return;
    const selected = new Set([...view.cleanmenu.querySelectorAll('.rc-clean-row[aria-checked="true"]')].map((b) => b.dataset.id));
    view._cleanReading = true;
    let info;
    try {
      info = await this.inspect(item);
    } catch (e) {
      return Zotero.logError(e);
    } finally {
      view._cleanReading = false;
    }
    if (view.dead || view.cleanmenu.hidden) return;
    // 数的这一小会儿里又点了几下的，以现在的为准
    selected.clear();
    for (const b of view.cleanmenu.querySelectorAll('.rc-clean-row[aria-checked="true"]')) selected.add(b.dataset.id);
    const sig = JSON.stringify([info.rows.map((r) => [r.id, r.timing ? 1 : r.meta, r.busy]), !!view.ctx.editable]);
    if (view.cleanmenu._sig === sig) return;
    this.renderPanel(view, info, selected);
  },

  renderPanel(view, info, prevSelected) {
    const doc = view.doc;
    const E = (...a) => RCView.el(doc, ...a);
    const m = view.cleanmenu;
    const rows = info.rows || [];
    const sig = JSON.stringify([rows.map((r) => [r.id, r.timing ? 1 : r.meta, r.busy]), !!view.ctx.editable]);
    m._sig = sig;

    const checked = new Set();
    if (prevSelected) {
      for (const r of rows) if (!r.busy && prevSelected.has(r.id)) checked.add(r.id);
    }

    const rowBtns = [];
    const allBtn = RCView.btn(doc, { kind: "ghost", cls: "rc-clean-all", text: "全选", disabled: !rows.some((r) => !r.busy) });
    const goBtn = RCView.btn(doc, { kind: "primary", cls: "rc-clean-go", text: "选要清理的", disabled: true });
    const closeBtn = RCView.btn(doc, { kind: "ghost", cls: "rc-clean-cancel", text: "取消", onclick: () => RCView.closeMenu(view, true) });

    const syncUI = () => {
      const selectable = rowBtns.filter((b) => !b.disabled);
      const n = rowBtns.filter((b) => b.getAttribute("aria-checked") === "true").length;
      const allOn = selectable.length > 0 && n === selectable.length;
      RCView.attr(allBtn, "aria-pressed", String(allOn));
      RCView.txt(allBtn._label, allOn ? "全不选" : "全选");
      RCView.txt(goBtn._label, n > 0 ? `清理 ${n} 样` : "选要清理的");
      goBtn.disabled = n === 0 || !!view._cleanBusy;
    };

    allBtn.addEventListener("click", () => {
      const selectable = rowBtns.filter((b) => !b.disabled);
      if (!selectable.length) return;
      const want = selectable.some((b) => b.getAttribute("aria-checked") !== "true");
      for (const b of selectable) this.setChecked(b, want);
      syncUI();
    });

    for (const r of rows) {
      const b = RCView.mi(view, {
        role: "checkbox",
        cls: "rc-clean-row" + (r.busy ? " busy" : ""),
        icon: "blank",
        text: r.name,
        disabled: r.busy,
      });
      b.tabIndex = 0;
      b.dataset.id = r.id;
      const blank = b.querySelector(".rc-ico-blank");
      const box = E("span", { class: "rc-clean-box", "aria-hidden": "true" }, RCView.icon(doc, "check", "rc-clean-ck"));
      if (blank) blank.replaceWith(box);
      else b.prepend(box);
      b.append(E("small", { class: "rc-clean-meta", text: r.busy ? "AI 正忙，等一下" : r.timing ? "正在计时" : r.meta }));
      this.setChecked(b, !r.busy && checked.has(r.id));
      b.addEventListener("click", () => {
        if (b.disabled) return;
        this.setChecked(b, b.getAttribute("aria-checked") !== "true");
        syncUI();
      });
      rowBtns.push(b);
    }

    goBtn.addEventListener("click", async () => {
      const picks = rowBtns.filter((b) => b.getAttribute("aria-checked") === "true").map((b) => b.dataset.id);
      if (!picks.length || view._cleanBusy) return;
      view._cleanBusy = true;
      goBtn.disabled = true;
      RCView.closeMenu(view);
      try {
        const r = await this.run(view, picks);
        if (r && !r.ok && r.err && !view.dead) this.notify(view.itemID, r.err, true);
      } finally {
        view._cleanBusy = false;
      }
    });

    const mine = rowBtns.filter((b) => /^(p[123]|doubts|time)$/.test(b.dataset.id));
    m.replaceChildren(
      E("div", { class: "rc-clean-h" }, E("b", { class: "rc-clean-t", text: "清理这一篇" }), allBtn),
      rows.length
        ? E("div", { class: "rc-clean-list" }, ...[["我写的", mine], ["AI 做的", rowBtns.filter((b) => !mine.includes(b))]].filter(([, list]) => list.length).flatMap(([t, list]) => [
            E("div", { class: "rc-clean-g", text: t }), ...list]))
        : E("div", { class: "rc-clean-empty", text: "这一篇还没有写过或生成过内容。" }),
      E("div", { class: "rc-clean-f" }, closeBtn, goBtn)
    );
    syncUI();
  },

  setChecked(btn, on) {
    RCView.attr(btn, "aria-checked", String(!!on));
    btn.classList.toggle("on", !!on);
  },

  /* ---------- 坞上方「已清理：…… · 撤销」提示条 ---------- */
  paintAll(itemID) {
    for (const v of ReadingCard._views?.get(itemID) || []) {
      if (!v.dead) this.paintBar(v);
    }
  },

  paintBar(view) {
    if (!view || view.dead) return;
    const rec = this._undo.get(view.itemID);
    const active = !!(rec && Date.now() - rec.at <= this.TTL);
    if (!active) {
      if (view.cleanBar) RCView.hide(view.cleanBar, true);
      return;
    }
    if (!view.cleanBar) {
      const doc = view.doc;
      const E = (...a) => RCView.el(doc, ...a);
      view.cleanBarT = E("span", { class: "rc-clean-bar-t" });
      view.cleanBarUndo = RCView.btn(doc, {
        kind: "ghost",
        cls: "rc-clean-undo",
        icon: "undo",
        text: "撤销",
        onclick: () => this.undo(view.itemID),
      });
      view.cleanBarX = RCView.btn(doc, {
        kind: "ghost",
        cls: "rc-clean-x rc-iconbtn",
        icon: "close",
        text: "收起",
        onclick: () => this.dismissUndo(view.itemID),
      });
      view.cleanBar = E(
        "div",
        { class: "rc-clean-bar", role: "status", hidden: true },
        view.cleanBarT,
        E("span", { class: "rc-clean-bar-act" }, view.cleanBarUndo, view.cleanBarX)
      );
      if (view.dockBase) view.dockBase.prepend(view.cleanBar);
      else view.root?.append(view.cleanBar);
    }
    RCView.txt(view.cleanBarT, `已清理：${rec.label}`);
    if (view.cleanBarUndo) view.cleanBarUndo.disabled = !view.ctx.editable || this._busy.has(view.itemID);
    RCView.hide(view.cleanBar, false);
  },

  shutdown() {
    for (const rec of this._undo.values()) {
      if (rec.timer) RC_TIMER.clearTimeout(rec.timer);
    }
    this._undo.clear();
    this._busy.clear();
  },
};

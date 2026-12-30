// 接在 listen-voice.js 后面，发请求和重试仍由听读管。
Object.assign(RCListen, {
  CLOUD: {
    post(k, path, headers, body) {
      return { url: RCListen.ENGINES[k].base + path, headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) };
    },
    no: (m = "回来的不是声音", o) => Object.assign(new Error(m), { rc: true }, o),
    async read(r, as = "json") {
      try { return await r[as](); } catch (e) { throw RCListen.CLOUD.no(); }
    },
    async transcript(r, k) {
      try {
        const j = await r.json(), text = k === "doubao" ? j?.result?.text : j?.choices?.[0]?.message?.content;
        return text?.trim() || "";
      } catch (e) { throw RCListen.CLOUD.no("听写没成功"); }
    },

    ali: {
      speak(T, text, who, key) {
        const input = { text, voice: T[who], format: "mp3", sample_rate: 24000 };
        if (T.say) input.instruction = T.say;
        return RCListen.CLOUD.post("ali", "/api/v1/services/audio/tts/SpeechSynthesizer", { Authorization: "Bearer " + key }, { model: T.model, input });
      },
      async sound(r, get) {
        const C = RCListen.CLOUD, j = await C.read(r);
        let u, file;
        try { u = new (RCAI.ctor("URL"))(j?.output?.audio?.url); } catch (e) { throw C.no(); }
        if (!/^https?:$/.test(u.protocol) || u.username || u.password || !/(^|\.)aliyuncs\.com$/i.test(u.hostname)) throw C.no();
        u.protocol = "https:";
        try { file = await get(u.href); } catch (e) { throw C.no("没取到声音", { wait: 500 }); }
        const type = file.headers?.get("Content-Type") || "";
        if (file.ok === false || /json|html|text|xml/i.test(type)) throw C.no();
        const bytes = new Uint8Array(await C.read(file, "arrayBuffer"));
        if (!bytes.length) throw C.no();
        return { bytes, type: C.riff(bytes) || /wav/i.test(type) ? "audio/wav" : "audio/mpeg" };
      },
      hear(model, wav, key) {
        const C = RCListen.CLOUD, content = [{ type: "input_audio", input_audio: { data: "data:audio/wav;base64," + C.b64(wav) } }];
        return C.post("ali", "/compatible-mode/v1/chat/completions", { Authorization: "Bearer " + key }, {
          model, messages: [{ role: "user", content }], stream: false, asr_options: { enable_itn: true },
        });
      },
      async words(r) { return RCListen.CLOUD.transcript(r); },
    },

    doubao: {
      speak(T, text, who, key) {
        const C = RCListen.CLOUD, req_params = { text, speaker: T[who], audio_params: { format: "mp3", sample_rate: 24000 } };
        return C.post("doubao", "/api/v3/tts/unidirectional", C.douHeaders(T.model, key), { req_params });
      },
      async sound(r) {
        const C = RCListen.CLOUD, parts = [];
        let n = 0;
        for (const p of C.packets(await C.read(r, "text"))) {
          if (![0, 20000000, "0", "20000000"].includes(p.code)) throw C.no(...(C.fault("doubao", r.status, (k) => r.headers?.get(k), p.message) || ["没念这一句"]));
          if (!p.data) continue;
          const b = C.un64(p.data); // 每段自己补了等号，拼起来再解会丢字节
          parts.push(b);
          n += b.length;
        }
        if (!n) throw C.no();
        const bytes = new Uint8Array(n);
        let i = 0;
        for (const part of parts) { bytes.set(part, i); i += part.length; }
        return { bytes, type: "audio/mpeg" };
      },
      hear(model, wav, key) {
        const C = RCListen.CLOUD, headers = { ...C.douHeaders(model, key), "X-Api-Sequence": "-1" };
        return C.post("doubao", "/api/v3/auc/bigmodel/recognize/flash", headers, {
          user: { uid: "reading-card" }, audio: { data: C.b64(wav) }, request: { model_name: "bigmodel" },
        });
      },
      async words(r) {
        const C = RCListen.CLOUD, get = (k) => r.headers?.get(k), code = String(get("X-Api-Status-Code"));
        if (code === "20000003") return "";
        if (code !== "20000000") throw C.no(...(C.fault("doubao", r.status, get, "") || ["听写没成功"]));
        return C.transcript(r, "doubao");
      },
    },
    douHeaders(model, key) {
      const id = "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
        const n = Math.floor(Math.random() * 16);
        return (c === "x" ? n : (n & 3) | 8).toString(16);
      });
      return { "X-Api-Key": key, "X-Api-Resource-Id": model, "X-Api-Request-Id": id };
    },
    // 豆包的两段之间可以没有换行，只有字符串外的大括号才算数。
    *packets(s) {
      let start, depth = 0, quoted = false;
      for (let i = 0; i < s.length; i++) {
        const c = s[i];
        if (quoted) {
          if (c === "\\") i++;
          else if (c === '"') quoted = false;
        } else if (c === '"' && depth) quoted = true;
        else if (c === "{") { if (!depth) start = i; depth++; }
        else if (c === "}" && --depth === 0) {
          try { yield JSON.parse(s.slice(start, i + 1)); } catch (e) { throw RCListen.CLOUD.no(); }
        }
      }
      if (depth) throw RCListen.CLOUD.no();
    },

    google: {
      speak(T, text, who, key) {
        const block = { type: "text", text };
        if (T.say) block.annotations = [{ type: "speech_metadata", style: T.say }];
        return RCListen.CLOUD.post("google", "/v1beta/interactions", { "x-goog-api-key": key }, {
          model: T.model, input: [{ type: "user_input", content: [block] }], response_format: { type: "audio" }, generation_config: { speech_config: [{ voice: T[who] }] },
        });
      },
      async sound(r) {
        const C = RCListen.CLOUD, j = await C.read(r);
        if (!Array.isArray(j?.steps)) throw C.no();
        for (const step of j.steps) {
          if (step?.type !== "model_output" || !Array.isArray(step.content)) continue;
          const audio = step.content.find((x) => x?.type === "audio" && x.data);
          if (!audio) continue;
          const b = C.un64(audio.data);
          return { bytes: C.riff(b) ? b : C.wav(b), type: "audio/wav" };
        }
        throw C.no();
      },
      hear(model, wav, key) {
        const C = RCListen.CLOUD, content = [
          { type: "text", text: "把这段录音里的话原样写下来，只写话，不解释。没有人说话就只回一个 0。" },
          { type: "input_audio", input_audio: { data: C.b64(wav), format: "wav" } },
        ];
        return C.post("google", "/v1beta/openai/chat/completions", { Authorization: "Bearer " + key }, { model, messages: [{ role: "user", content }] });
      },
      async words(r) {
        const text = await RCListen.CLOUD.transcript(r);
        return text === "0" ? "" : text;
      },
    },

    deepseek: {
      speak(T, text, who, key) {
        const C = RCListen.CLOUD;
        let n = 0;
        for (const c of text) n += /\p{Script=Han}/u.test(c) ? 2 : 1;
        if (n > 10000) throw C.no("这一句太长了");
        return C.post("deepseek", "/tools/tts", { Authorization: "Bearer " + key }, { text, voice_id: T[who], format: "wav", filter_markdown: false });
      },
      async sound(r) {
        // 断在半路就不算数：这里直接抛出去，ask1 会再要一次，不把半句存下来
        const C = RCListen.CLOUD, b = new Uint8Array(await r.arrayBuffer()), v = new DataView(b.buffer);
        const tag = (i) => String.fromCharCode(...b.subarray(i, i + 4));
        if (!C.riff(b) || tag(8) !== "WAVE") throw C.no();
        // 边念边发，头里的两个长度可能都没填。跳过说明块，只算收到的完整采样。
        let pcm = false;
        for (let i = 12; i + 8 <= b.length;) {
          const size = v.getUint32(i + 4, true), start = i + 8;
          if (tag(i) === "fmt " && size >= 16 && start + 16 <= b.length) {
            pcm = v.getUint16(start, true) === 1 && v.getUint16(start + 14, true) === 16;
          }
          if (tag(i) === "data") {
            const end = b.length - b.length % 2;
            if (!pcm || end <= start) throw C.no();
            v.setUint32(4, end - 8, true);
            v.setUint32(i + 4, end - start, true);
            return { bytes: b.subarray(0, end), type: "audio/wav" };
          }
          i = start + size + size % 2;
        }
        throw C.no();
      },
      hear(_, wav, key) {
        const boundary = "----ReadingCard" + Math.random().toString(36).slice(2), ascii = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));
        const head = ascii('--' + boundary + '\r\nContent-Disposition: form-data; name="file"; filename="q.wav"\r\nContent-Type: audio/wav\r\n\r\n');
        const tail = ascii("\r\n--" + boundary + "--\r\n"), body = new Uint8Array(head.length + wav.length + tail.length);
        body.set(head);
        body.set(wav, head.length);
        body.set(tail, head.length + wav.length);
        return { url: RCListen.ENGINES.deepseek.base + "/tools/asr", headers: { Authorization: "Bearer " + key, "Content-Type": "multipart/form-data; boundary=" + boundary }, body };
      },
      async words(r) {
        try { return (await r.json()).text.trim(); } catch (e) { throw RCListen.CLOUD.no("听写没成功"); }
      },
    },
    riff: (b) => String.fromCharCode(...b.subarray(0, 4)) === "RIFF",
    // 谷歌有时只回采样，已经是 24 kHz 的 16 位单声道，补个头就能放。
    wav(b) {
      const bytes = new Uint8Array(44 + b.length), v = new DataView(bytes.buffer), str = (i, s) => [...s].forEach((c, j) => v.setUint8(i + j, c.charCodeAt(0)));
      str(0, "RIFF"); v.setUint32(4, 36 + b.length, true); str(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
      v.setUint32(24, 24000, true); v.setUint32(28, 48000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, "data"); v.setUint32(40, b.length, true);
      bytes.set(b, 44);
      return bytes;
    },

    fault(k, status, get, text) {
      if (!["ali", "doubao", "google", "deepseek"].includes(k)) return null;
      const stop = { stop: true }, wrong = ["不认这把密钥", stop], busy = () => ["太忙，要排队", { wait: Math.min(6000, (parseFloat(get("Retry-After")) || 1.5) * 1000) }];
      if (k === "ali") {
        let code = "";
        try { const j = JSON.parse(text); code = (j.error || j).code || ""; } catch (e) {}
        if (code === "InvalidApiKey") return wrong;
        if (code === "Arrearage") return ["的余额用完了", stop];
        if (/^Throttling/.test(code)) return busy();
        if (/^AccessDenied/.test(code)) return ["没给这把密钥开通这个模型", stop];
        if (code === "ModelNotFound") return ["没有这个模型", stop];
        if (code === "DataInspectionFailed") return ["不肯念这一句"];
      }
      if (k === "doubao") text = (get("X-Api-Message") || "") + " " + (text || "");
      if (k === "google" && /User location is not supported/i.test(text)) return ["在你这个地区用不了", stop];
      if (k === "deepseek") {
        if (status === 400 && /Content Exists Risk/i.test(text)) return ["不肯念这一句"];
        if (status === 400 && /voice_id|\bvoice\b/i.test(text)) return ["没有这个声音，请换一个", stop];
        if (status === 408) return ["没回应", { wait: 700 }];
        if (status === 413) return ["录音太大，试着说短一点"];
      }
      if (status === 401 || /API_KEY_INVALID|invalid api key|api key not valid/i.test(text)) return wrong;
      if (status === 402 || /insufficient balance|余额不足|欠费/i.test(text)) return ["的余额用完了", stop];
      if (/safety|content filter|内容审核/i.test(text)) return ["不肯念这一句"];
      if (/per.?minute|per.?second|rate.?limit|请求过快|并发/i.test(text)) return busy();
      if (/quota exceeded|exceeded your current quota|quota exhausted|额度用完/i.test(text)) return ["的额度用完了", stop];
      if (status === 429 || /RESOURCE_EXHAUSTED/.test(text)) return busy();
      return null;
    },

    // 录音有几百万字节，先填好字符码，分块转成字符串。
    abc: Uint8Array.from("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/", (c) => c.charCodeAt(0)),
    b64(b) {
      const a = RCListen.CLOUD.abc, out = new Uint8Array(4 * Math.ceil(b.length / 3));
      for (let i = 0, j = 0; i < b.length; i += 3) {
        const x = (b[i] << 16) | (b[i + 1] << 8) | b[i + 2];
        out[j++] = a[x >> 18]; out[j++] = a[(x >> 12) & 63]; out[j++] = a[(x >> 6) & 63]; out[j++] = a[x & 63];
      }
      if (b.length % 3) out.fill("=".charCodeAt(0), b.length % 3 - 3);
      let s = "";
      for (let i = 0; i < out.length; i += 0x4000) s += String.fromCharCode.apply(null, out.subarray(i, i + 0x4000));
      return s;
    },
    un64(s) {
      if (typeof s !== "string" || s.length % 4 || !/^[A-Za-z0-9+/]*={0,2}$/.test(s)) throw RCListen.CLOUD.no();
      const a = new Uint8Array(128), pad = s.endsWith("==") ? 2 : s.endsWith("=") ? 1 : 0, out = new Uint8Array(s.length / 4 * 3 - pad);
      RCListen.CLOUD.abc.forEach((c, i) => { a[c] = i; });
      for (let i = 0, j = 0; i < s.length; i += 4) {
        const x = (a[s.charCodeAt(i)] << 18) | (a[s.charCodeAt(i + 1)] << 12) | (a[s.charCodeAt(i + 2)] << 6) | a[s.charCodeAt(i + 3)];
        out[j++] = x >> 16;
        if (j < out.length) out[j++] = x >> 8;
        if (j < out.length) out[j++] = x;
      }
      return out;
    },
  },
});

Object.assign(RCListen.ENGINES, {
  ali: {
    name: "阿里", tag: "阿里", note: "百炼的密钥", about: "阿里云百炼的 Qwen 语音，盲听第三的那个，国内直连。同一把密钥也能听写。",
    base: "https://dashscope.aliyuncs.com", model: "qwen-audio-3.1-tts-flash", ears: "qwen3-asr-flash", page: "https://bailian.console.aliyun.com/?tab=model#/api-key",
    say: "像在给朋友讲论文，语气自然、温和，句间稍作停顿。", a: "yeqinghe_v3.1", b: "xunanchuan_v3.1",
    // 和 OpenRouter 上卖的是同一个模型，声音也一样
    VOICES: {
      ...RCListen.ENGINES.router.VOICES,
      "longanhuan_v3.1": ["龙安欢", "女，会多种语言"], "longanlingxin_v3.1": ["龙安灵心", "女，会多种语言"], "longanfengyue_v3.1": ["龙安风悦", "女，会多种语言"], "yuxiaoyun_v3.1": ["于小云", "女，元气、亲切"],
    },
  },
  doubao: {
    name: "豆包", tag: "豆包", note: "火山引擎的密钥", about: "火山引擎的豆包语音 2.0，国内直连，按用量计费。同一把密钥也能听写。",
    base: "https://openspeech.bytedance.com", model: "seed-tts-2.0", ears: "volc.bigasr.auc_turbo", page: "https://console.volcengine.com/speech/new/setting/apikeys",
    a: "zh_female_vv_uranus_bigtts", b: "zh_male_m191_uranus_bigtts",
    VOICES: {
      zh_female_vv_uranus_bigtts: ["Vivi", "女，有感情"], zh_female_xiaohe_uranus_bigtts: ["小何", "女，自然亲切"], zh_female_liuchangnv_uranus_bigtts: ["流畅女声", "女，适合长文"], zh_female_cancan_uranus_bigtts: ["知性灿灿", "女，干练"],
      zh_male_m191_uranus_bigtts: ["云舟", "男，自然"], zh_male_taocheng_uranus_bigtts: ["小天", "男，年轻"], zh_male_ruyayichen_uranus_bigtts: ["儒雅逸辰", "男，成熟"],
    },
  },
  google: {
    name: "谷歌", tag: "谷歌", note: "有免费额度", about: "Google AI Studio 的密钥，有免费额度。要能连上谷歌。同一把密钥也能听写。",
    base: "https://generativelanguage.googleapis.com", model: "gemini-3.8-flash-tts", ears: "gemini-2.5-flash-lite", page: "https://aistudio.google.com/apikey",
    say: "calm and relaxed", a: "Sulafat", b: "Charon",
    VOICES: {
      Sulafat: ["Sulafat", "女，温暖"], Vindemiatrix: ["Vindemiatrix", "女，轻柔"], Gacrux: ["Gacrux", "女，成熟"], Charon: ["Charon", "男，沉稳"],
    },
  },
  deepseek: {
    name: "DeepSeek", tag: "DeepSeek", note: "能用文字模型的密钥", about: "朗读和听写都能用 DeepSeek 文字模型的那把密钥。",
    base: "https://api.deepseek.com/v1", model: "deepseek-tts", ears: "deepseek-asr", page: "https://platform.deepseek.com/api_keys", yuan: 6,
    a: "stella", b: "tide",
    VOICES: {
      stella: ["海星", "女，默认声音"], tide: ["暗潮", "男，会多种语言"],
    },
  },
});

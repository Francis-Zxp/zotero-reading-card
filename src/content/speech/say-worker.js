/* 离线念：sherpa-onnx 的网页版引擎，跑在自己的线程里。模型和程序由外面读好递进来 */
importScripts("english.js");
let tts = null, has = () => false;
const tell = (o, move) => postMessage(o, move || []), fail = (e) => tell({ err: String(e?.message || e) });

function start({ wasm, data, words, id }) {
  has = ((all) => (w) => all.has(w))(new Set(Array.from(new TextDecoder().decode(words).matchAll(/^\S+/gm), (m) => m[0])));
  self.Module = {
    wasmBinary: wasm, getPreloadedPackage: () => data, locateFile: (p) => p, setStatus() {}, print() {}, printErr() {}, onAbort: fail,
    onRuntimeInitialized() {
      try {
        self.Module.FS_createDataFile("/", "words.txt", words, true, true, true);
        tts = createOfflineTts(self.Module, {
          offlineTtsModelConfig: {
            offlineTtsMatchaModelConfig: { acousticModel: "./model-steps-3.onnx", vocoder: "./vocos-16khz-univ.onnx", lexicon: "./lexicon.txt,./words.txt", tokens: "./tokens.txt", noiseScale: 0.667, lengthScale: 1 },
            numThreads: 1, debug: 0, provider: "cpu",
          },
          ruleFsts: "./phone-zh.fst,./date-zh.fst,./number-zh.fst", ruleFars: "", maxNumSentences: 1, silenceScale: 0.2,
        });
        tell({ id, ready: true });
      } catch (e) { fail(e); }
    },
  };
  importScripts("sherpa-onnx-wasm-main-tts.js", "sherpa-onnx-tts.js");
}
onmessage = ({ data: m }) => {
  try {
    if (m.wasm) return start(m);
    // 词典里没有的英文，它会不出声地跳过去：先换成念得出来的写法
    const x = tts.generate({ text: RCEnglish.plain(m.text, has), sid: 0, speed: m.speed || 1 });
    tell({ id: m.id, samples: x.samples, rate: tts.sampleRate }, [x.samples.buffer]);
  } catch (e) { tell({ id: m.id, err: String(e?.message || e) }); }
};

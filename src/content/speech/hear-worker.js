/* 离线听写：把 16 kHz 的一段话变成文字。中英日韩粤都认得 */
let ear = null;
const tell = (o) => postMessage(o), fail = (e) => tell({ err: String(e?.message || e) });

function start({ wasm, data, id }) {
  self.Module = {
    wasmBinary: wasm, getPreloadedPackage: () => data, locateFile: (p) => p, setStatus() {}, print() {}, printErr() {}, onAbort: fail,
    onRuntimeInitialized() {
      try {
        ear = new OfflineRecognizer({ modelConfig: { debug: 0, numThreads: 1, tokens: "./tokens.txt", senseVoice: { model: "./sense-voice.onnx", useInverseTextNormalization: 1 } } }, self.Module);
        tell({ id, ready: true });
      } catch (e) { fail(e); }
    },
  };
  importScripts("sherpa-onnx-wasm-main-vad-asr.js", "sherpa-onnx-asr.js");
}
onmessage = ({ data: m }) => {
  try {
    if (m.wasm) return start(m);
    const s = ear.createStream();
    try {
      s.acceptWaveform(16000, m.samples);
      ear.decode(s);
      tell({ id: m.id, text: ear.getResult(s).text });
    } finally { s.free(); }
  } catch (e) { tell({ id: m.id, err: String(e?.message || e) }); }
};

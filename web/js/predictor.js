// Зарежда preprocessing.json и модела; подготвя входа и връща вероятности.
// Реален модел: model/model.json (+ .bin) и model/preprocessing.json от export_for_web.
// Ако ги няма, работи в ДЕМО режим (най-близък среден профил на сорта) и го казва ясно.

async function getJSON(url) {
  const r = await fetch(url, { cache: "no-cache" });
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.json();
}

export const state = { prep: null, model: null, demo: null, mode: "loading", error: null };

export async function init() {
  try {
    try { state.prep = await getJSON("model/preprocessing.json"); }
    catch { state.prep = await getJSON("data/preprocessing.json"); }
    state.demo = await getJSON("data/demo.json").catch(() => null);
  } catch (e) {
    state.mode = "error"; state.error = e.message; return state;
  }
  try {
    if (!window.tf) await new Promise((res) => { // tf.js се зарежда с defer – изчакваме го
      const t = setInterval(() => { if (window.tf) { clearInterval(t); res(); } }, 50);
      setTimeout(() => { clearInterval(t); res(); }, 4000);
    });
    if (!window.tf) throw new Error("tf.js не се зареди");
    try { state.model = await tf.loadGraphModel("model/model.json"); }
    catch { state.model = await tf.loadLayersModel("model/model.json"); }
    state.mode = "model";
  } catch {
    state.model = null;
    state.mode = state.demo ? "demo" : "error";
    if (!state.demo) state.error = "Няма нито модел, нито демо данни.";
  }
  return state;
}

const softmax = (z) => { const m = Math.max(...z); const e = z.map((v) => Math.exp(v - m)); const s = e.reduce((a, b) => a + b, 0); return e.map((v) => v / s); };

export function scale(row) {
  const { mean, std } = state.prep.scaler;
  return row.map((v, i) => (v - mean[i]) / std[i]);
}

/** rows: масив от масиви с 8 стойности в реда на feature_order (оригинални единици). Връща масив от 7-елементни вероятности. */
export async function predict(rows) {
  const X = rows.map(scale);
  if (state.mode === "model") {
    return tf.tidy(() => {
      let out = state.model.predict(tf.tensor2d(X, [X.length, X[0].length], "float32"));
      if (Array.isArray(out)) out = out[0];
      else if (!(out instanceof tf.Tensor)) out = Object.values(out)[0];
      const flat = out.dataSync(); const k = out.shape[1];
      return X.map((_, i) => Array.from(flat.slice(i * k, (i + 1) * k)));
    });
  }
  // ДЕМО: -d²/2 като логити спрямо среден профил на сорта (в мащабирано пространство)
  const Cs = state.demo.centroids_scaled;   // вече са в мащабирано пространство (от train.csv)
  return X.map((x) => softmax(Cs.map((c) => -c.reduce((s, v, i) => s + (v - x[i]) ** 2, 0) / 2)));
}

import { init, predict, state } from "./predictor.js";

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const COLORS = ["#0072B2", "#D55E00", "#009E73", "#E69F00", "#CC79A7", "#56B4E9", "#555555"];
const T_HIGH = 0.75, T_LOW = 0.5;                       // прагове на увереност

// Пет независими показателя се въвеждат; другите три се изчисляват (точни функции – виж документацията на данните)
const INPUTS = [
  { key: "AspectRation", label: "AspectRation", hint: "голяма ос / малка ос", min: 1 },
  { key: "Extent", label: "Extent", hint: "площ / ограждащ правоъгълник", max: 1 },
  { key: "Solidity", label: "Solidity", hint: "площ / изпъкнала обвивка", max: 1 },
  { key: "roundness", label: "roundness", hint: "4π·площ / периметър²", max: 1 },
  { key: "ShapeFactor4", label: "ShapeFactor4", hint: "площ / площ на елипсата", max: 1 },
];
const DERIVED = [
  { key: "Eccentricity", label: "Eccentricity", f: (v) => Math.sqrt(1 - 1 / v.AspectRation ** 2) },
  { key: "Compactness", label: "Compactness", f: (v) => Math.sqrt(v.ShapeFactor4 / v.AspectRation) },
  { key: "ShapeFactor3", label: "ShapeFactor3", f: (v) => v.ShapeFactor4 / v.AspectRation },
];
const FEATURE_INFO = {
  AspectRation: ["Колко е издължено зърното", "голяма ос ÷ малка ос"],
  Eccentricity: ["Издължеността като ексцентрицитет на елипса", "√(1 − 1/AspectRation²)"],
  Extent: ["Колко от ограждащия правоъгълник заема зърното", "площ ÷ площ на правоъгълника"],
  Solidity: ["Колко е „пълно“ (без вдлъбнатини)", "площ ÷ площ на изпъкналата обвивка"],
  roundness: ["Колко е кръгъл и гладък контурът", "4π · площ ÷ периметър²"],
  Compactness: ["Компактност", "еквив. диаметър ÷ голяма ос = √(ShapeFactor4 ÷ AspectRation)"],
  ShapeFactor3: ["Коефициент на формата 3", "= Compactness² = ShapeFactor4 ÷ AspectRation"],
  ShapeFactor4: ["Колко контурът прилича на елипса", "площ ÷ площ на елипсата с тези оси"],
};
const fmt = (v, d = 4) => (Number.isFinite(v) ? v.toFixed(d) : "–");
const pct = (p, d = 1) => (p * 100).toFixed(d).replace(".", ",") + "%";

/* ------------------------- табове ------------------------- */
const tabs = ["single", "batch", "about"];
function showTab(name, push = true) {
  tabs.forEach((t) => {
    const on = t === name;
    const b = $("#tab-" + t); b.setAttribute("aria-selected", on); b.tabIndex = on ? 0 : -1;
    $("#panel-" + t).hidden = !on;
  });
  if (push) history.replaceState(null, "", "#" + name);
  window.scrollTo({ top: 0 });
}
tabs.forEach((t) => $("#tab-" + t).addEventListener("click", () => showTab(t)));
$(".tabs").addEventListener("keydown", (e) => {
  const i = tabs.findIndex((t) => $("#tab-" + t).getAttribute("aria-selected") === "true");
  if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
    const n = tabs[(i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length]; showTab(n); $("#tab-" + n).focus();
  }
});
$(".brand").addEventListener("click", (e) => { e.preventDefault(); showTab("single"); });

/* ------------------------- едно зърно ------------------------- */
function buildFields() {
  const ranges = state.prep.input_ranges_raw?.train || {};
  $("#fields").innerHTML = INPUTS.map((f) => {
    const r = ranges[f.key];
    const typ = r ? `обичайно ${fmt(r.min, 2)}–${fmt(r.max, 2)}` : "";
    return `<div class="field" data-key="${f.key}">
      <label for="in-${f.key}">${f.label}<small>${typ}</small></label>
      <input id="in-${f.key}" inputmode="decimal" placeholder="напр. ${r ? fmt((r.min + r.max) / 2, 3) : "0.9"}" aria-describedby="m-${f.key}">
      <span class="msg" id="m-${f.key}">${f.hint}</span></div>`;
  }).join("");
  $("#derived").innerHTML = DERIVED.map((d) => `<div><dt>${d.label}</dt><dd id="d-${d.key}">–</dd></div>`).join("");
  document.querySelectorAll("#fields input").forEach((i) => i.addEventListener("input", () => { readInputs(false); }));
}
function readInputs(strict) {
  const ranges = state.prep.input_ranges_raw?.train || {};
  const vals = {}; let ok = true;
  INPUTS.forEach((f) => {
    const box = $(`.field[data-key=${f.key}]`), msg = $("#m-" + f.key), raw = $("#in-" + f.key).value.trim().replace(",", ".");
    box.classList.remove("warn", "bad"); msg.textContent = f.hint;
    if (raw === "") { ok = false; if (strict) { box.classList.add("bad"); msg.textContent = "Въведете стойност."; } return; }
    const v = Number(raw);
    if (!Number.isFinite(v)) { ok = false; box.classList.add("bad"); msg.textContent = "Невалидно число."; return; }
    if ((f.min !== undefined && v < f.min) || (f.max !== undefined && v > f.max) || v <= 0) {
      ok = false; box.classList.add("bad");
      msg.textContent = f.min !== undefined ? `Трябва да е поне ${f.min}.` : "Трябва да е между 0 и 1."; return;
    }
    vals[f.key] = v;
    const r = ranges[f.key];
    if (r && (v < r.min || v > r.max)) { box.classList.add("warn"); msg.textContent = `Извън обучаващия диапазон (${fmt(r.min, 3)}–${fmt(r.max, 3)}).`; }
  });
  if (ok) DERIVED.forEach((d) => { vals[d.key] = d.f(vals); $("#d-" + d.key).textContent = fmt(vals[d.key]); });
  else DERIVED.forEach((d) => { $("#d-" + d.key).textContent = "–"; });
  return ok ? vals : null;
}
function setExamples() {
  const ex = state.demo?.examples; if (!ex) { $(".examples").hidden = true; return; }
  $("#example-chips").innerHTML = state.prep.class_names.map((n, i) => `<button type="button" class="chip" data-ex="${esc(n)}"><i style="background:${COLORS[i]}"></i>${esc(n)}</button>`).join("");
  $("#example-chips").addEventListener("click", (e) => {
    const b = e.target.closest("[data-ex]"); if (!b) return;
    const v = ex[b.dataset.ex]; INPUTS.forEach((f) => { $("#in-" + f.key).value = Number(v[f.key]).toFixed(4); });
    readInputs(false); runSingle();
  });
}
function meterClass(p) { return p >= T_HIGH ? "" : p >= T_LOW ? "mid" : "low"; }
async function runSingle() {
  const vals = readInputs(true); if (!vals) return;
  const order = state.prep.feature_order;
  const probs = (await predict([order.map((k) => vals[k])]))[0];
  const names = state.prep.class_names;
  const idx = probs.map((p, i) => i).sort((a, b) => probs[b] - probs[a]);
  const top = idx[0], p = probs[top], second = idx[1];
  $("#result-empty").hidden = true; $("#result-body").hidden = false;
  $("#res-name").textContent = names[top]; $("#res-name").style.color = COLORS[top];
  $("#res-conf").textContent = pct(p);
  const lvl = meterClass(p);
  const m = $("#res-meter"); m.className = "meter " + lvl; m.setAttribute("aria-label", `Увереност ${pct(p, 0)}`);
  requestAnimationFrame(() => { m.firstElementChild.style.width = (p * 100).toFixed(1) + "%"; });
  const nt = $("#res-notice"); nt.className = "notice " + lvl;
  const close = probs[top] - probs[second] < 0.15;
  const hard = [names[top], names[second]].sort().join() === "Dermason,Sira";
  nt.textContent = lvl === "low"
    ? "Моделът не е сигурен: зърното не прилича ясно на нито един сорт. Проверете въведените стойности, измерете друго зърно или направете лабораторна проверка."
    : lvl === "mid"
      ? `Умерена увереност. ${close ? `Има съмнение между ${names[top]} и ${names[second]}. ` : ""}Препоръчваме да проверите и още зърна от партидата.`
      : "Уверен резултат за това зърно.";
  if (lvl !== "low" && hard) nt.textContent += " Dermason и Sira са почти неразличими по форма.";
  $("#res-probs").innerHTML = idx.map((i, r) => `<li class="${r === 0 ? "top" : ""}"><span>${esc(names[i])}</span><span class="bar"><i style="background:${COLORS[i]}" data-w="${(probs[i] * 100).toFixed(1)}"></i></span><span class="pct">${pct(probs[i])}</span></li>`).join("");
  requestAnimationFrame(() => document.querySelectorAll("#res-probs i").forEach((b) => { b.style.width = b.dataset.w + "%"; }));
  const w = [];
  const ranges = state.prep.input_ranges_raw?.train || {};
  INPUTS.forEach((f) => { const r = ranges[f.key]; if (r && (vals[f.key] < r.min || vals[f.key] > r.max)) w.push(`${f.label} е извън диапазона на обучаващите данни – резултатът е по-малко надежден.`); });
  if (state.mode === "demo") w.push("Демо режим: това не е предсказание на обучения модел.");
  $("#res-warnings").innerHTML = w.map((t) => `<p>${esc(t)}</p>`).join("");
  if (matchMedia("(max-width:900px)").matches) $("#result").scrollIntoView({ behavior: "smooth", block: "start" });
}
$("#single-form").addEventListener("submit", (e) => { e.preventDefault(); runSingle(); });
$("#btn-clear").addEventListener("click", () => {
  document.querySelectorAll("#fields input").forEach((i) => (i.value = "")); readInputs(false);
  $("#result-empty").hidden = false; $("#result-body").hidden = true;
});

/* ------------------------- партида ------------------------- */
let lastBatch = null;
function parseCSV(text) {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim() !== "");
  if (lines.length < 2) throw new Error("Файлът трябва да има заглавен ред и поне един ред с данни.");
  const sep = (lines[0].match(/;/g) || []).length > (lines[0].match(/,/g) || []).length ? ";" : ",";
  const split = (l) => l.split(sep).map((c) => c.trim().replace(/^"|"$/g, ""));
  return { header: split(lines[0]), rows: lines.slice(1).map(split) };
}
async function runBatch(text, filename) {
  const order = state.prep.feature_order;
  try {
    const { header, rows } = parseCSV(text);
    const norm = header.map((h) => h.toLowerCase().replace(/\s+/g, ""));
    const cols = order.map((k) => norm.indexOf(k.toLowerCase()));
    const missing = order.filter((_, i) => cols[i] < 0);
    if (missing.length) throw new Error("Липсват колони: " + missing.join(", "));
    const labelCol = ["class_name", "class", "label"].map((n) => norm.indexOf(n)).find((i) => i >= 0);
    const X = [], meta = []; let skipped = 0;
    rows.forEach((r, n) => {
      const v = cols.map((c) => Number((r[c] ?? "").replace(",", ".")));
      if (v.some((x) => !Number.isFinite(x)) || v[0] < 1 || v.slice(1).some((x) => x <= 0)) { skipped++; return; }
      X.push(v); meta.push({ line: n + 2, label: labelCol !== undefined ? r[labelCol] : null });
    });
    if (!X.length) throw new Error("Няма нито един валиден ред с числови стойности.");
    const probs = await predict(X);
    const names = state.prep.class_names;
    const res = probs.map((p, i) => { const t = p.indexOf(Math.max(...p)); return { ...meta[i], top: t, conf: p[t], probs: p }; });
    lastBatch = { res, X, filename, skipped };
    renderBatch();
  } catch (e) {
    lastBatch = null; $("#batch-body").hidden = true; $("#batch-empty").hidden = false;
    $("#batch-empty").innerHTML = `<p style="color:var(--red)"><b>Файлът не може да се обработи.</b><br>${esc(e.message)}</p>`;
  }
}
function renderBatch() {
  const { res, skipped, filename } = lastBatch; const names = state.prep.class_names; const n = res.length;
  const thr = Number($("#purity").value) / 100;
  const counts = names.map(() => 0), confSum = names.map(() => 0);
  res.forEach((r) => { counts[r.top]++; confSum[r.top] += r.conf; });
  const order = counts.map((c, i) => i).sort((a, b) => counts[b] - counts[a]);
  const dom = order[0], share = counts[dom] / n, unsure = res.filter((r) => r.conf < T_LOW).length / n;
  let cls, icon, title, text;
  if (share >= thr && unsure <= 0.3) { cls = "good"; icon = "✓"; title = "Партидата изглежда чиста"; text = `${pct(share, 0)} от зърната са разпознати като ${names[dom]} (праг ${pct(thr, 0)}).`; }
  else if (share >= thr - 0.15) { cls = "mid"; icon = "!"; title = "Възможни примеси"; text = `Преобладава ${names[dom]} (${pct(share, 0)}), но е под прага ${pct(thr, 0)} или има много несигурни зърна (${pct(unsure, 0)}). Препоръчваме допълнителна проверка.`; }
  else { cls = "bad"; icon = "×"; title = "Партидата е смесена"; text = `Най-често срещаният сорт е ${names[dom]} само с ${pct(share, 0)} – далеч под прага ${pct(thr, 0)}.`; }
  const labelled = res.filter((r) => r.label);
  const agree = labelled.length ? labelled.filter((r) => r.label.toLowerCase() === names[r.top].toLowerCase()).length / labelled.length : null;
  $("#verdict").className = "card verdict " + cls;
  $("#verdict").innerHTML = `<div class="badge" aria-hidden="true">${icon}</div><div><h2>${title}</h2><p>${esc(text)}</p>
    <div class="stats"><div><b>${n}</b>зърна</div><div><b>${pct(share, 0)}</b>${esc(names[dom])}</div><div><b>${pct(unsure, 0)}</b>несигурни (&lt; ${pct(T_LOW, 0)})</div>${agree !== null ? `<div><b>${pct(agree, 0)}</b>съвпадение с етикета</div>` : ""}</div>
    ${n < 30 ? `<p style="color:var(--amber)">Малко зърна (${n}) – оценката е ненадеждна, препоръчват се поне 30.</p>` : ""}
    ${skipped ? `<p style="color:var(--amber)">${skipped} реда са пропуснати (липсващи или невалидни стойности).</p>` : ""}
    <p class="hint">Оценката се основава на предсказанията на модела, а той не е безгрешен (по форма ≈ 8 от 10 зърна са верни).</p></div>`;
  $("#stack").setAttribute("aria-label", "Състав: " + order.filter((i) => counts[i]).map((i) => `${names[i]} ${pct(counts[i] / n, 0)}`).join(", "));
  $("#stack").innerHTML = order.filter((i) => counts[i]).map((i) => `<i style="width:${(counts[i] / n) * 100}%;background:${COLORS[i]}" title="${esc(names[i])} ${pct(counts[i] / n)}"></i>`).join("");
  $("#comp tbody").innerHTML = order.map((i) => `<tr><td><span class="sw" style="background:${COLORS[i]}"></span>${esc(names[i])}</td><td class="num">${counts[i]}</td><td class="num">${pct(counts[i] / n)}</td><td class="num">${counts[i] ? pct(confSum[i] / counts[i], 0) : "–"}</td></tr>`).join("");
  const hasL = labelled.length > 0, LIM = 300;
  $("#rows thead").innerHTML = `<tr><th class="num">Ред</th><th>Сорт</th><th>Увереност</th>${hasL ? "<th>Етикет</th>" : ""}</tr>`;
  $("#rows tbody").innerHTML = res.slice(0, LIM).map((r) => {
    const lv = r.conf >= T_HIGH ? "ok" : r.conf >= T_LOW ? "mid" : "low";
    const bad = hasL && r.label && r.label.toLowerCase() !== names[r.top].toLowerCase();
    return `<tr class="${r.conf < T_LOW ? "low" : ""} ${bad ? "bad-match" : ""}"><td class="num">${r.line}</td><td><span class="sw" style="background:${COLORS[r.top]}"></span>${esc(names[r.top])}</td><td><span class="pill ${lv}">${pct(r.conf, 0)}</span></td>${hasL ? `<td>${esc(r.label || "")}${bad ? " ≠" : ""}</td>` : ""}</tr>`;
  }).join("");
  $("#rows-note").textContent = n > LIM ? `Показани са първите ${LIM} от ${n} зърна. Всички са в изтегления CSV.` : `Файл: ${filename}`;
  $("#batch-empty").hidden = true; $("#batch-body").hidden = false;
}
function downloadResults() {
  if (!lastBatch) return; const names = state.prep.class_names, order = state.prep.feature_order;
  const head = [...order, "predicted_class", "confidence", ...names.map((n) => "p_" + n)].join(",");
  const lines = lastBatch.res.map((r, i) => [...lastBatch.X[i], names[r.top], r.conf.toFixed(4), ...r.probs.map((p) => p.toFixed(4))].join(","));
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([[head, ...lines].join("\n")], { type: "text/csv" })); a.download = "beanshape_results.csv"; a.click(); URL.revokeObjectURL(a.href);
}
const drop = $("#drop");
$("#file").addEventListener("change", (e) => { const f = e.target.files[0]; if (f) f.text().then((t) => runBatch(t, f.name)); e.target.value = ""; });
["dragenter", "dragover"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("over"); }));
["dragleave", "drop"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
drop.addEventListener("drop", (e) => { const f = e.dataTransfer.files[0]; if (f) f.text().then((t) => runBatch(t, f.name)); });
document.querySelectorAll("[data-sample]").forEach((b) => b.addEventListener("click", async () => {
  const f = b.dataset.sample; runBatch(await (await fetch("data/" + f)).text(), f);
}));
$("#purity").addEventListener("input", () => { $("#purity-val").textContent = $("#purity").value + "%"; if (lastBatch) renderBatch(); });
$("#btn-dl").addEventListener("click", downloadResults);

/* ------------------------- за модела ------------------------- */
function fillAbout() {
  const p = state.prep;
  $("#about-classes").textContent = p.class_names.join(", ");
  $("#about-arch").textContent = p.model_summary || (state.mode === "demo" ? "демо (профили на сортовете)" : "Dense слоеве, ReLU");
  const rows = p.split?.rows || {};
  $("#about-split").innerHTML = [["Обучение", rows.train], ["Валидация", rows.val], ["Тест", rows.test]].map(([k, v]) => `<dt>${k}</dt><dd>${v ? v.toLocaleString("bg-BG") : "–"}</dd>`).join("");
  $("#about-features tbody").innerHTML = p.feature_order.map((k) => `<tr><td>${esc(k)}</td><td>${esc((FEATURE_INFO[k] || [""])[0])}</td><td>${esc((FEATURE_INFO[k] || ["", ""])[1])}</td></tr>`).join("");
  $("#need-cols").textContent = p.feature_order.join(", ");
}

/* ------------------------- старт ------------------------- */
(async function main() {
  const hash = location.hash.slice(1); if (tabs.includes(hash)) showTab(hash, false);
  await init();
  const st = $("#status"), tx = $("#status-text");
  if (state.mode === "error") { st.className = "status err"; tx.textContent = "Грешка при зареждане"; $("#demo-banner").hidden = false; $("#demo-banner").innerHTML = `<div class="wrap"><strong>Приложението не може да се стартира.</strong> ${esc(state.error)} Отворете страницата през уеб сървър (напр. <code>python3 -m http.server</code> в папка <code>web/</code>), а не директно като файл.</div>`; return; }
  st.className = "status " + (state.mode === "model" ? "ok" : "demo");
  tx.textContent = state.mode === "model" ? "Моделът е зареден" : "Демо режим";
  $("#demo-banner").hidden = state.mode === "model";
  buildFields(); setExamples(); fillAbout();
})();

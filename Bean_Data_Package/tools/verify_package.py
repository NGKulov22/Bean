"""Independent check of the data package. Re-reads the ORIGINAL raw xlsx and verifies every delivered file against it.
Run from anywhere:  python tools/verify_package.py      (needs pandas, numpy, openpyxl)
Exit code 0 = all checks passed."""
import json, os, sys
import numpy as np
import pandas as pd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = lambda *a: os.path.join(ROOT, *a)
FEATS = ["AspectRation", "Eccentricity", "Extent", "Solidity", "roundness", "Compactness", "ShapeFactor3", "ShapeFactor4"]
DERIVED = ["ln_AspectRation", "ln_1m_Solidity", "ln_1m_ShapeFactor4"]
failures = []

def check(name, cond, detail=""):
    print(("PASS  " if cond else "FAIL  ") + name + (f"  [{detail}]" if detail else ""))
    if not cond:
        failures.append(name)

# ---------- raw ----------
raw = pd.read_excel(P("data", "raw", "Dry_Bean_Dataset.xlsx"))
raw["Class"] = raw["Class"].str.title()
check("raw: 13611 rows, 17 columns, no missing values", raw.shape == (13611, 17) and raw.isna().sum().sum() == 0)
dup_rows = raw.duplicated(FEATS + ["Class"])
check("raw: exactly 68 duplicate rows (all Horoz)", dup_rows.sum() == 68 and set(raw[dup_rows].Class) == {"Horoz"})

# ---------- bean_clean ----------
clean = pd.read_csv(P("data", "bean_clean.csv"))
check("bean_clean: columns", list(clean.columns) == ["source_row"] + FEATS + ["class_name", "class_id", "split"])
check("bean_clean: 13543 rows = 13611 - 68", len(clean) == 13543)
check("bean_clean: source_row unique, ascending, within raw", clean.source_row.is_unique and clean.source_row.is_monotonic_increasing and clean.source_row.between(0, 13610).all())
check("bean_clean: values identical to raw rows at source_row", np.array_equal(clean[FEATS].values, raw.loc[clean.source_row, FEATS].values))
check("bean_clean: class_name identical to raw", (clean.class_name.values == raw.loc[clean.source_row, "Class"].values).all())
check("bean_clean: no duplicate rows (8 features)", not clean.duplicated(FEATS).any())
check("bean_clean: removed rows are exactly the raw duplicates", set(range(13611)) - set(clean.source_row) == set(raw.index[dup_rows]))
check("bean_clean: no NaN/inf", np.isfinite(clean[FEATS].values).all())
names = sorted(clean.class_name.unique())
check("class ids: alphabetical 0..6", names == ["Barbunya", "Bombay", "Cali", "Dermason", "Horoz", "Seker", "Sira"] and (clean.class_id.values == clean.class_name.map({n: i for i, n in enumerate(names)}).values).all())

# ---------- split ----------
sizes = clean.split.value_counts().to_dict()
check("split sizes 9480/2031/2032", sizes == {"train": 9480, "val": 2031, "test": 2032}, str(sizes))
share = pd.crosstab(clean.class_name, clean.split, normalize="columns")
check("split: class shares equal within 0.1 pp (stratified)", (share.max(axis=1) - share.min(axis=1)).max() < 0.001, f"{(share.max(axis=1) - share.min(axis=1)).max() * 100:.3f} pp")
key = clean[FEATS].round(12).apply(tuple, axis=1)
leak = len(set(key[clean.split == "train"]) & set(key[clean.split == "test"])) + len(set(key[clean.split == "train"]) & set(key[clean.split == "val"])) + len(set(key[clean.split == "val"]) & set(key[clean.split == "test"]))
check("split: no identical feature vector in two different splits (no leakage)", leak == 0, f"{leak} shared")
rows = {s: clean[clean.split == s].reset_index(drop=True) for s in ["train", "val", "test"]}

# ---------- preprocessing / scaling ----------
pj = json.load(open(P("data", "model_ready", "preprocessing.json"), encoding="utf-8"))
mean, std = np.array(pj["scaler"]["mean"]), np.array(pj["scaler"]["std"])
tr = rows["train"][FEATS].values
check("scaler params = train-only mean/std (ddof=0)", np.allclose(mean, tr.mean(0), atol=1e-12) and np.allclose(std, tr.std(0, ddof=0), atol=1e-12))
allm = clean[FEATS].values.mean(0)
check("scaler params differ from all-data statistics (not fitted on val/test)", not np.allclose(mean, allm, atol=1e-9))
check("preprocessing.json: feature_order / class_names / seed", pj["feature_order"] == FEATS and pj["class_names"] == names and pj["seed"] == 42)
check("preprocessing.json: split counts", pj["split"]["rows"] == {"train": 9480, "val": 2031, "test": 2032})

for s in ["train", "val", "test"]:
    f = pd.read_csv(P("data", "model_ready", f"{s}.csv"))
    exp = (rows[s][FEATS].values - mean) / std
    check(f"model_ready/{s}.csv: columns, shape, labels", list(f.columns) == FEATS + ["class_id", "class_name"] and len(f) == len(rows[s]) and np.array_equal(f.class_id.values, rows[s].class_id.values) and (f.class_name.values == rows[s].class_name.values).all())
    check(f"model_ready/{s}.csv: features = (raw - mean)/std, row order = bean_clean order", np.allclose(f[FEATS].values, exp, atol=1e-5), f"max diff {np.abs(f[FEATS].values - exp).max():.1e}")
    check(f"model_ready/{s}.csv: no NaN/inf, class_id in 0..6", np.isfinite(f[FEATS].values).all() and f.class_id.between(0, 6).all())
ftr = pd.read_csv(P("data", "model_ready", "train.csv"))
check("train.csv: mean 0 / std 1 per feature", np.allclose(ftr[FEATS].mean(), 0, atol=1e-5) and np.allclose(ftr[FEATS].std(ddof=0), 1, atol=1e-5))

# ---------- extended ----------
pe = json.load(open(P("data", "model_ready_extended", "preprocessing.json"), encoding="utf-8"))
me, se = np.array(pe["scaler"]["mean"]), np.array(pe["scaler"]["std"])
def ext(df):
    e = df[FEATS].copy()
    e["ln_AspectRation"] = np.log(df.AspectRation)
    e["ln_1m_Solidity"] = np.log(np.maximum(1 - df.Solidity, 1e-4))
    e["ln_1m_ShapeFactor4"] = np.log(np.maximum(1 - df.ShapeFactor4, 1e-4))
    return e.values
check("extended: scaler = train-only stats of 11 features", np.allclose(me, ext(rows["train"]).mean(0), atol=1e-10) and np.allclose(se, ext(rows["train"]).std(0), atol=1e-10) and pe["feature_order"] == FEATS + DERIVED)
for s in ["train", "val", "test"]:
    f = pd.read_csv(P("data", "model_ready_extended", f"{s}.csv"))
    check(f"model_ready_extended/{s}.csv: = (derived features - mean)/std", list(f.columns) == FEATS + DERIVED + ["class_id", "class_name"] and np.allclose(f[FEATS + DERIVED].values, (ext(rows[s]) - me) / se, atol=1e-5) and np.array_equal(f.class_id.values, rows[s].class_id.values))

# ---------- all16 ----------
a16 = pd.read_csv(P("data", "bean_clean_all16_for_size_experiment.csv"))
check("all16: same rows/split/labels as bean_clean and 16 original columns equal raw", len(a16) == len(clean) and (a16.source_row.values == clean.source_row.values).all() and (a16.split.values == clean.split.values).all() and (a16.class_id.values == clean.class_id.values).all() and np.array_equal(a16[[c for c in raw.columns if c != "Class"]].values, raw.loc[clean.source_row, [c for c in raw.columns if c != "Class"]].values))

# ---------- robustness ----------
yte = rows["test"].class_id.values
for lvl in ["mild", "moderate", "strong"]:
    f = pd.read_csv(P("data", "robustness_test", f"test_{lvl}.csv"))
    check(f"robustness/test_{lvl}.csv: 2032 rows, labels = test labels, finite, differs from clean", len(f) == 2032 and np.array_equal(f.class_id.values, yte) and np.isfinite(f[FEATS].values).all() and not np.allclose(f[FEATS].values, pd.read_csv(P("data", "model_ready", "test.csv"))[FEATS].values))
rl = pd.read_csv(P("data", "robustness_test", "robustness_all_levels_raw_units.csv"))
check("robustness raw-units file: 3 x 2032 rows; scaled files = (raw - mean)/std",
      len(rl) == 3 * 2032 and all(np.allclose(pd.read_csv(P("data", "robustness_test", f"test_{l}.csv"))[FEATS].values, (rl[rl.severity == l][FEATS].values - mean) / std, atol=1e-5) for l in ["mild", "moderate", "strong"]))
check("robustness: physical bounds respected (Extent, Solidity, roundness, SF4 <= 1)", (rl[["Extent", "Solidity", "roundness", "ShapeFactor4"]] <= 1).all().all() and (rl.AspectRation >= 1).all())

# ---------- augmented ----------
aug = pd.read_csv(P("data", "model_ready_augmented", "train_augmented.csv"))
check("augmented: 3 x 9480 rows, first block = clean train.csv, noisy copies share train labels", len(aug) == 28440 and aug.augmentation.value_counts().to_dict() == {"none": 9480, "mild": 9480, "moderate": 9480}
      and np.allclose(aug[aug.augmentation == "none"][FEATS].values, ftr[FEATS].values, atol=1e-6) and all(np.array_equal(aug[aug.augmentation == k].class_id.values, ftr.class_id.values) for k in ["mild", "moderate"]))

# ---------- notebook ----------
import nbformat
nb = nbformat.read(P("kazus_4_bean_shape_classifier_data_part.ipynb"), as_version=4)
errs = [o for c in nb.cells if c.cell_type == "code" for o in c.outputs if o.output_type == "error"]
text = "\n".join(c.source for c in nb.cells)
check("notebook: executed, no error outputs", not errs and sum(1 for c in nb.cells if c.cell_type == "code" and c.outputs) > 20)
check("notebook: no unfilled placeholders (@@, TBD)", "@@" not in text and "TBD" not in text)
for marker in ["# TODO: разпределение на сортовете", "# TODO: кутийни диаграми", "# TODO: корелации", "# TODO: двумерни проекции", "# TODO: използвайте само SHAPE_FEATURES", "# TODO: кодирайте", "# TODO: разделете", "# TODO: мащабирайте", "# TODO: конструирайте", "# TODO: експеримент: подобряват", "preprocessing = {}   # TODO"]:
    check(f"notebook: data TODO removed -> {marker[:45]}", marker not in text)

print()
print("ALL CHECKS PASSED" if not failures else f"{len(failures)} CHECK(S) FAILED: {failures}")
sys.exit(1 if failures else 0)

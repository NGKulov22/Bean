# Bean shape classifier – data package (Kazus 4)

Cleaned, split and scaled data for the MLP that recognises the bean variety from the 8 scale-free shape features.
Prepared by the **data role** (CRISP-DM phases 2 and 3 + "own test data"). Full details: [`docs/DATA_DOCUMENTATION.md`](docs/DATA_DOCUMENTATION.md).

## If you train the model: use these three files

| File | Rows | What it is |
| --- | --- | --- |
| `data/model_ready/train.csv` | 9 480 | training data (70 %) |
| `data/model_ready/val.csv` | 2 031 | validation data (15 %) – tune and early-stop on this |
| `data/model_ready/test.csv` | 2 032 | test data (15 %) – use **once**, at the very end |
| `data/model_ready/preprocessing.json` | – | feature order, scaler mean/std, class names – goes to `export_for_web` |

Columns: the 8 features (already z-scored with **train-only** mean/std) + `class_id` (int 0–6, the label for `sparse_categorical_crossentropy`) + `class_name`.
Class ids: `0 Barbunya, 1 Bombay, 2 Cali, 3 Dermason, 4 Horoz, 5 Seker, 6 Sira`.

```python
import pandas as pd, json
prep = json.load(open("data/model_ready/preprocessing.json", encoding="utf-8"))
feats = prep["feature_order"]                                   # 8 columns, fixed order
tr, va, te = (pd.read_csv(f"data/model_ready/{s}.csv") for s in ("train", "val", "test"))
X_train, y_train = tr[feats].values.astype("float32"), tr["class_id"].values
X_val,   y_val   = va[feats].values.astype("float32"), va["class_id"].values
X_test,  y_test  = te[feats].values.astype("float32"), te["class_id"].values
```

Inside the notebook the same arrays already exist as `X_train, y_train, X_val, y_val, X_test, y_test`, and the dict `preprocessing` is ready for `export_for_web(...)`.

## Everything in the package

```
kazus_4_bean_shape_classifier_data_part.ipynb   the notebook, phases 2–3 + own test data filled in and executed (Bulgarian text)
data/
  model_ready/            MAIN dataset (8 features)                 train.csv val.csv test.csv preprocessing.json
  model_ready_extended/   optional: 8 + 3 log features (11)         train.csv val.csv test.csv preprocessing.json
  model_ready_augmented/  optional: train + noisy copies (28 440)   train_augmented.csv   (val/test: use the main ones)
  robustness_test/        phone-camera noise on the test set        test_mild/moderate/strong.csv (+ raw units)
  bean_clean.csv          cleaned, UNscaled, 8 features + split + source_row (traceability to the raw file)
  bean_clean_all16_for_size_experiment.csv   all 16 columns, same split – ONLY for the "with size features" experiment (section 5)
  raw/Dry_Bean_Dataset.xlsx                  original file, untouched
docs/
  DATA_DOCUMENTATION.md   full documentation (what was found, what was done, why, risks)
  figures/                7 figures used in the notebook
  verification_report.txt output of tools/verify_package.py (52 checks, all pass)
tools/verify_package.py   independent re-check of every file against the raw data
```

## Five things the modeller must know

1. **Dataset = 13 543 beans**, not 13 611: 68 exact duplicates (all Horoz) were removed *before* splitting to avoid train/test leakage.
2. **Information ceiling ≈ 79 % accuracy** with these 8 features (MLP, SVM and boosting all land at 77–79 %); with all 16 features it is ≈ 92 %. The client's 75 % target is reachable but the margin is only ~4 points. Naive baseline: 26.2 % accuracy.
3. **Only 5 of the 8 features are independent** (`Eccentricity`, `Compactness`, `ShapeFactor3` are exact functions of `AspectRation` and `ShapeFactor4`). Extra engineered features did **not** help in our test – the main set is the plain 8.
4. **Bombay is the weak class** (≈ 37 % recall without size); **Dermason ↔ Sira** is the hardest pair. Resampling did not improve macro F1; `class_weight_balanced` is in `preprocessing.json` if you want to try it.
5. **Phone-camera robustness is the real risk:** with *mild* simulated noise a reference model drops from 79.7 % to 69.8 % (below 75 %). Training on `model_ready_augmented/` recovers much of it (73.7 % mild / 60.0 % strong) at ≈ 2.6 points cost on clean data. Evaluate your final model on `data/robustness_test/`.

Rules: never fit anything on val/test; augmentation only at training time (never inside the saved model); the web app must apply `(x − mean) / std` from `preprocessing.json` in the order of `feature_order`.

## Re-running / verifying

* `python tools/verify_package.py` (needs pandas, numpy, openpyxl, nbformat) re-reads the raw xlsx and checks every file (row counts, no leakage, scaler fitted on train only, scaled values, labels, notebook has no errors).
* Re-running the notebook from the package folder regenerates the files (fixed seed 42; verified here by running it end to end several times). It needs `tensorflow`, `pandas`, `scikit-learn`, `matplotlib`, `openpyxl` (the notebook's own setup cell).

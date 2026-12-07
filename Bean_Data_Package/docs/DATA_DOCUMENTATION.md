# Data documentation – Kazus 4: bean variety from shape only

Scope: CRISP-DM phase 2 (data understanding), phase 3 (data preparation) and the "own test data" item. Written for the team members who train the model and build the web app, and for anyone reading the project report. The Bulgarian per-phase documentation required by the assignment is inside the notebook; this file is the complete English reference.

---

## 1. What the assignment requires of the data

From the notebook's case description:

* **Input:** only the 8 scale-free features `AspectRation, Eccentricity, Extent, Solidity, roundness, Compactness, ShapeFactor3, ShapeFactor4` (the 8 size-dependent columns are forbidden as model input, because a phone photo has an unknown scale).
* **Output:** variety (7 classes) + probabilities. **Success criterion:** accuracy ≥ 75 % on test.
* Phase 3 rules: use only `SHAPE_FEATURES`; check duplicates and extreme values; encode classes 0–6 and keep names for `preprocessing.json`; stratified **70/15/15** split with `random_state=SEED` (42); scale with parameters from **train only**; feature engineering allowed (scale-free features only), with a table and an experiment proving it helps.
* Everything the web app needs goes to `preprocessing.json`.
* Data-role extras: robustness test data that simulates phone-camera errors.

Everything above is implemented; where the data forced a different outcome than one might expect (e.g. engineered features do not help), that is reported honestly below.

## 2. Source data

Dry Bean Dataset (Koklu & Ozkan, 2020; UCI id 602; CC BY 4.0). 13 611 beans, 7 varieties, 16 measurements computed from images taken by an industrial camera. The provided `.xlsx` and `.arff` contain **identical numbers** (max difference 0.0); the `.xlsx` is used, as the notebook requires.

Quality audit of the raw file: no missing values, no infinities, 14 float + 2 integer columns + label, all values inside their physical ranges (`Solidity`, `Extent`, `roundness`, `Compactness`, `ShapeFactor3/4` ≤ 1; `AspectRation` ≥ 1; `Eccentricity` < 1). The file is **sorted by class** (7 contiguous blocks) → it must never be split sequentially.
Naming quirks: the column is spelled `AspectRation` (original typo, kept so the names match the assignment); the class `DERMASON` is "Dermosan" in the original readme; labels are upper-case in the file and converted to Title case (`Dermason`) as in the assignment.

## 3. Data dictionary (the 8 model features)

| Feature | Meaning / formula | Raw range | Independent? |
| --- | --- | --- | --- |
| `AspectRation` K | major axis L / minor axis l | 1.02 – 2.43 | yes |
| `Eccentricity` | √(1 − 1/K²) | 0.22 – 0.91 | **no** – function of K |
| `Extent` | area / bounding-box area | 0.56 – 0.87 | yes (depends on the grain's rotation) |
| `Solidity` | area / convex-hull area | 0.919 – 0.995 | yes |
| `roundness` | 4π·area / perimeter² | 0.49 – 0.99 | yes (depends on perimeter measurement) |
| `Compactness` | equivalent diameter / L = √(ShapeFactor4 / K) | 0.64 – 0.99 | **no** |
| `ShapeFactor3` | 4·area / (π L²) = Compactness² | 0.41 – 0.97 | **no** |
| `ShapeFactor4` | 4·area / (π L l) = ShapeFactor3 · K ("how elliptical is the outline") | 0.948 – 0.9997 | yes |

The identities were verified numerically on all 13 611 rows (max difference ≈ 1e-13; notebook section 2.3 "own directions", figure `fig05`). Consequence: the 8 columns contain only **5 independent quantities** (K, ShapeFactor4, Extent, Solidity, roundness).

Target: `class_id` 0–6 in alphabetical order – `0 Barbunya, 1 Bombay, 2 Cali, 3 Dermason, 4 Horoz, 5 Seker, 6 Sira` (also stored in `preprocessing.json → class_names`, index = id).

## 4. What we found (data understanding)

*(Exploration numbers in this section are computed on the raw 13 611 rows, as phase 2 precedes cleaning; none of them is used to fit any parameter. Items 5–6 and the resampling result in §9 come from exploratory runs outside the notebook, with the same split and seed.)*

1. **Imbalanced classes.** Dermason 26.1 % … Bombay 3.8 % (ratio 6.8 : 1). A model that always says "Dermason" has 26.1 % accuracy (26.2 % on our test split) and macro F1 ≈ 0.059 – this is the naive baseline.
2. **Heavy redundancy.** Spearman |ρ| ≥ 0.9997 between `AspectRation`, `Eccentricity`, `Compactness`, `ShapeFactor3`; VIF up to ≈ 244 000; PCA: 2 components explain 81 %, 3 explain 92 %, the last three < 1 %.
3. **Which features carry the signal.** ANOVA-F: `AspectRation` 10 377, `Compactness` 10 166, `ShapeFactor3` 9 900, `Eccentricity` 8 277, `roundness` 6 156, `ShapeFactor4` 1 255, `Solidity` 632, `Extent` 422. Elongation/roundness separate Seker (round) and Horoz (elongated) well; `Extent` and `Solidity` barely differ between varieties.
4. **Overlap between varieties (shape only).** Pairwise balanced accuracy (logistic regression, 1.0 = separable, 0.5 = chance): Dermason–Sira **0.76**, Cali–Bombay 0.80, Bombay–Sira 0.85, Cali–Sira 0.87; easiest Seker–Horoz and Seker–Cali 0.99 (figure `fig06`). In the original dataset Bombay is recognised mainly by its size, which is forbidden here – hence its low recall.
5. **Cost of scale-independence.** Same MLP: 8 shape features ≈ 78.6–79.7 % vs. all 16 features ≈ 92.4 % (validation) – roughly **14 points**.
6. **Ceiling.** 5-fold CV on train+val: MLP 79.3 %, SVM-RBF 79.4 %, gradient boosting 77.6 %, kNN 76.2 %, logistic regression 75.7 %. Different model families agree → the limit comes from the information in the features, not from the model.
7. **Skewed tails.** `Solidity` (skew −2.6) and `ShapeFactor4` (−2.8) are squeezed against the upper limit 1 with long tails of irregular grains.

Figures: `docs/figures/fig01…fig07` (class distribution, boxplots, correlation, projections, identities, pair separability, robustness shift).

## 5. What we did (data preparation) and why

| # | Step | Result | Decision and evidence |
| --- | --- | --- | --- |
| 1 | Keep only the 8 `SHAPE_FEATURES` + class | 9 columns | Assignment rule. The 16-column file is kept separately, only for the "size" experiment and noise simulation. |
| 2 | **Remove exact duplicates** | 13 611 → **13 543** rows (−68) | All 68 are `Horoz`, sit directly after their original (same grain recorded twice), identical in all 16 columns, no conflicting labels. Removed **before** splitting; otherwise a copy lands in train and another in test (leakage inflates test accuracy). |
| 3 | Extreme values | **kept** (338 rows = 2.5 % lie outside 3·IQR; 80 train rows are Mahalanobis outliers) | All are physically valid (irregular/broken/touching grains) and will occur in real use. Validation test (6 seeds, MLP): keep all 78.9 %, drop outliers 78.4 %, winsorise 0.5/99.5 % 78.9 %. No benefit from touching them. |
| 4 | Encode classes | `class_id` 0–6 | Alphabetical – stable and reproducible. Names stored in `preprocessing.json`. |
| 5 | **Stratified split** 70/15/15 | 9 480 / 2 031 / 2 032 | `train_test_split(test_size=0.30, stratify, random_state=42)`, then the remainder 50/50 with stratify. Rows sorted by `source_row` inside each split. Class shares equal within 0.05 pp; KS tests find no distribution shift between parts (p ≥ 0.18). |
| 6 | **Scale** (z-score) | mean 0 / std 1 on train | `mean`, `std` (ddof = 0) from **train only**, applied to val/test. Verified: they differ from all-data statistics. z-score instead of min-max because min-max would be set by extreme grains; z-score is trivial to repeat in the browser. |
| 7 | Feature engineering | see §6 | No measurable gain → main set stays the 8 basic features. |
| 8 | Write files + `preprocessing.json` | see §7 | Re-loaded and compared with in-memory data inside the notebook; independently verified by `tools/verify_package.py`. |
| 9 | Robustness test data | see §8 | |

Alternatives rejected: group-aware split instead of dropping duplicates (needless complexity for 68 rows); class resampling (see §9); clipping/removing outliers (no gain, §5 row 3).

## 6. Feature engineering – experiment

Candidates (all scale-free, computable in the app from the same 8 inputs): `ln_AspectRation = ln(K)`, `ln_1m_Solidity = ln(max(1 − Solidity, 1e-4))`, `ln_1m_ShapeFactor4 = ln(max(1 − ShapeFactor4, 1e-4))`. The logs reduce skew (Solidity −2.55 → 0.85, ShapeFactor4 −2.76 → 0.02; the 1e-4 floor prevents `ln 0` if a user types 1.0).

5-fold stratified CV on **train + validation only** (test untouched), sklearn MLP (64,64) as a quick stand-in, identical folds, paired comparison:

| Variant | #features | accuracy | macro F1 | Δ accuracy vs A (paired) |
| --- | --- | --- | --- | --- |
| **A** 8 basic (chosen) | 8 | **79.40 %** | 0.769 | – |
| B only the 5 independent | 5 | 79.12 % | 0.767 | −0.28 ± 0.19 pp |
| C 8 + 3 log features | 11 | 79.21 % | 0.763 | −0.19 ± 0.31 pp |
| D 8 + PCA decorrelation (fitted inside each fold) | 8 | 79.23 % | 0.770 | −0.17 ± 0.31 pp |

**Nothing helps** (differences are within noise). An MLP learns such simple non-linearities by itself, and the ceiling is set by the information in the features. Therefore the main dataset is the plain 8; the 11-feature set is shipped as an *optional* extra (`model_ready_extended/`) so the modeller can retry with the real Keras architecture – but we do not claim it helps. Caveat: the stand-in is sklearn, not the final Keras model.

Feature table (what enters the model, transformation, why, how the web app computes it): see notebook section 3.2 (all 8: `(x − mean[i]) / std[i]`; optional three: log first, then z-score).

## 7. The final dataset

**Class distribution after cleaning**

| Class (id) | all | train | val | test |
| --- | --- | --- | --- | --- |
| Barbunya (0) | 1 322 | 925 | 199 | 198 |
| Bombay (1) | 522 | 366 | 78 | 78 |
| Cali (2) | 1 630 | 1 141 | 244 | 245 |
| Dermason (3) | 3 546 | 2 482 | 532 | 532 |
| Horoz (4) | 1 860 | 1 302 | 279 | 279 |
| Seker (5) | 2 027 | 1 419 | 304 | 304 |
| Sira (6) | 2 636 | 1 845 | 395 | 396 |
| **Total** | **13 543** | **9 480** | **2 031** | **2 032** |

**Scaler (train only)** – also in `preprocessing.json → scaler`:

| | AspectRation | Eccentricity | Extent | Solidity | roundness | Compactness | ShapeFactor3 | ShapeFactor4 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| mean | 1.58048 | 0.75019 | 0.75007 | 0.98714 | 0.87400 | 0.80047 | 0.64452 | 0.99505 |
| std | 0.24479 | 0.09168 | 0.04859 | 0.00468 | 0.05903 | 0.06137 | 0.09851 | 0.00441 |

**Files** (all CSV are UTF-8, comma-separated, header row; floats written with 8 significant digits)

| File | Columns | Notes |
| --- | --- | --- |
| `model_ready/{train,val,test}.csv` | 8 features (z-scored), `class_id`, `class_name` | main dataset |
| `model_ready/preprocessing.json` | `feature_order`, `scaler{mean,std,std_ddof,fitted_on}`, `class_names`, `class_ids`, `class_counts_train`, `class_weight_balanced`, `input_ranges_raw` (train min/max per raw feature), `consistency_rules`, `split`, `seed` | `export_for_web` adds `input_shape`, `output_shape`, `test_examples` |
| `model_ready_extended/…` | 8 + 3 log features (z-scored), labels | `preprocessing.json` additionally has `derived_features` and `raw_input_order` |
| `model_ready_augmented/train_augmented.csv` | 8 features, labels, `augmentation` ∈ {none, mild, moderate} | 28 440 rows = clean train + 2 noisy copies of the same train beans; same scaler; use main `val`/`test` |
| `bean_clean.csv` | `source_row`, 8 raw features, `class_name`, `class_id`, `split` | un-scaled; `source_row` = 0-based row in the raw xlsx |
| `bean_clean_all16_for_size_experiment.csv` | all 16 raw columns + labels + `split` | **only** for the "with size features" experiment (notebook section 5) and for the noise simulator |
| `robustness_test/test_{mild,moderate,strong}.csv` | same format as `test.csv` | same 2 032 beans, same order, perturbed; plus `robustness_all_levels_raw_units.csv` (un-scaled, with `severity`) |

Properties guaranteed (checked by `tools/verify_package.py`, 52 checks): row counts above; no NaN/inf; no feature vector appears in two different splits; `source_row` traces every row to the raw file with identical values; scaled = (raw − mean)/std in `feature_order`; labels consistent everywhere; row order of the CSVs equals the order in `bean_clean.csv`.

## 8. Own test data – phone-camera robustness

Dimensionless ≠ camera-independent. Perimeter is resolution/contour-smoothness dependent (`roundness`), perspective deforms the shape (axes ratio), `Extent` depends on grain rotation, and `ShapeFactor4` varies by only ≈ 0.4 %, so a 1 % measurement error is already large.

**Simulation** (applied to the 2 032 **test** beans only; it perturbs the underlying measurements and recomputes the 8 features with the verified formulas, so they stay mutually consistent): (1) contour offset by ε·EquivDiameter px, ε ~ N(0, σ_edge) – scale-free; (2) perimeter roughness N(0, σ_perim) and blur shortening U(0, b); (3) perspective: affine stretch s ∈ [1, 1+t] in a random direction; (4) `Extent` noise N(0, σ_E). Levels (σ_edge, σ_perim, b, t, σ_E): mild (0.5 %, 1 %, 1 %, 2 %, 1 %), moderate (1 %, 2.5 %, 3 %, 5 %, 2 %), strong (2 %, 5 %, 6 %, 10 %, 4 %). Self-check: with all noise = 0 the simulator reproduces the original features (max diff 1e-14).
**These parameters are assumptions, not measurements** – no phone photos were available.

**Results** (reference sklearn MLP trained on clean train; *indicative only*, the final Keras model must be re-evaluated on these files):

| | clean | mild | moderate | strong |
| --- | --- | --- | --- | --- |
| accuracy | 79.7 % | **69.8 %** | 57.2 % | 45.2 % |
| macro F1 | 0.772 | 0.671 | 0.540 | 0.399 |
| trained on augmented train | 77.1 % | 73.7 % | 67.9 % | 60.0 % |

* Most damaging single effect at the mild level: perimeter noise 71.3 %, blur 76.7 %, contour offset 78.2 %, perspective and `Extent` noise ≈ 79.6 % (clean 79.7 %). → The risk is concentrated in `roundness` (feature shift +0.14/+0.42/+0.65 σ for the three levels) and `ShapeFactor4`.
* Even mild noise breaks the 75 % target. Noise-augmented training recovers a large part at a cost of ≈ 2.6 pp on clean data.

## 9. Risks, limits, recommendations

For the modeller
* The 75 % target has only a ~3–4 pp margin on clean data and is **not** reached under phone-like noise without mitigation. Report this honestly (the assignment allows it) and consider `model_ready_augmented/`, regularisation, or reporting confidence.
* Macro F1 and per-class recall matter more than accuracy (Bombay ≈ 37 % recall in our reference model; Dermason ↔ Sira confusion). Resampling to balance classes raised Bombay recall to ≈ 71 % but lowered Cali/Sira and did **not** improve macro F1 (0.760 → 0.754), so the data is **not** resampled; `class_weight_balanced` (train) is provided if you want to test weights.
* Use val for tuning, test only once. Augmented data: training only; never inside the exported model.
* Our numbers come from sklearn stand-ins; expect small differences with Keras.

For the web app
* Apply `(x − mean[i]) / std[i]` in `feature_order` order, float32. Do not re-estimate parameters from user data.
* The 8 inputs are not free: `Eccentricity = √(1−1/K²)`, `ShapeFactor3 = Compactness²`, `ShapeFactor4 = ShapeFactor3·K`, `Compactness = √(ShapeFactor4/K)` (`consistency_rules`). Inconsistent hand-typed or CSV values signal an input error → warn the user (tolerance ≈ 1e-3 relative).
* Warn when an input lies outside `input_ranges_raw` (training range) and show low confidence for ambiguous beans.

Limits of the data
* One industrial camera, one set of lab conditions; real phone images will shift the features (see §8).
* No images – the "compute features from a photo" challenge needs an own pipeline.
* Possible hidden near-duplicates: none found (smallest nearest-neighbour distance 0.032 in standardised units, i.e. no two beans are even close to identical).

## 10. Changes made to the original notebook

Original `kazus_4_bean_shape_classifier.ipynb` is untouched. In the copy `kazus_4_bean_shape_classifier_data_part.ipynb`: (a) intro box after "Работна част"; (b) loader cell now reads `data/raw/Dry_Bean_Dataset.xlsx` first and falls back to the original UCI download, converts class names to Title case and creates output folders; (c) filled cells in phase 2 (quality check, class distribution, boxplots, correlations, projections, identities, pair separability, feature ranking), phase 3 (cleaning, encoding, split, scaling, feature engineering + experiment, feature table, `preprocessing`, file export) and "Собствени тестови данни" (simulator, ablation, augmented set), each chart followed by an interpretation, plus the phase 2 and 3 documentation blocks; (d) all other cells (phases 1, 4, 5, 6, diary, team contribution, …) are unchanged. The notebook runs from start to finish without errors; modelling cells remain TODO for the other roles. The names of the team member responsible for each phase are left as placeholders to fill in.

## 11. Reproduce and verify

Run the notebook from the package folder (executed here with Python 3.13, TensorFlow 2.22 / Keras 3.16, pandas 3.1, scikit-learn 1.9; needs `tensorflow`, `pandas`, `scikit-learn`, `matplotlib`, `openpyxl`); seed 42 fixes the split and all simulated noise. Then `python tools/verify_package.py` – the report from our final run is in `docs/verification_report.txt` (52/52 PASS).

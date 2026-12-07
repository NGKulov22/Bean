# BeanShape – dry bean variety from shape only (Kazus 4)

Recognises one of 7 dry-bean varieties from 8 scale-free shape features, so it works for photos taken at any distance.

```
Bean/
├─ web/                 front end (static HTML/CSS/JS, runs fully in the browser)
├─ Bean_Data_Package/   cleaned/split/scaled data, data notebook, data documentation
├─ app.ipynb            model training notebook (reads Bean_Data_Package/data/model_ready)
├─ DryBeanDataset/      original UCI files
└─ docs/architecture/   diagrams of the three studied architectures
```

## Run the front end

```
cd web
python3 -m http.server 8000      # then open http://localhost:8000
```
(It must be served over http; opening `index.html` directly as a file will not load data.)

Three screens: **Едно зърно** (enter 5 features, the other 3 are computed → variety, confidence, probabilities), **Партида** (upload a CSV → composition and a "pure batch" verdict with an adjustable threshold, results download), **За модела** (data path, data, limits).

## Connect the trained model

The page loads `web/model/model.json` (+ `.bin`) and `web/model/preprocessing.json`. Produce them with `export_for_web(...)` in `app.ipynb`, then copy the `web/` output of that function into `web/model/`. Until then the app runs in a clearly labelled **demo mode** (nearest class-average classifier) that is not the trained model.

Rules the app follows: inputs in the order of `feature_order`, scaled with `(x − mean) / std` from `preprocessing.json`; confidence bands: ≥ 75 % high, 50–75 % moderate, < 50 % "model not sure".

See `Bean_Data_Package/README.md` for the data, and its documentation for known risks (accuracy ceiling ≈ 79 % from shape alone; phone-camera noise).

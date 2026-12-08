# BeanShape – разпознаване на сорт боб по форма (Казус 4)

Разпознава един от 7 сорта боб по 8 безразмерни показателя за формата на зърното. Моделът е малка невронна мрежа (8 → 128 → 7), а уеб приложението изчислява всичко в браузъра.

## Стартиране на уеб приложението

Обученият модел вече е в `web/model/`, така че **не е нужно да обучавате нищо**.

Трябват ви:

- [Python 3](https://www.python.org/downloads/) (само за локален уеб сървър, без допълнителни пакети);
- съвременен браузър;
- интернет – TensorFlow.js се зарежда от `cdn.jsdelivr.net`.

```bash
git clone https://github.com/NGKulov22/Bean.git
cd Bean/web
python -m http.server 8000
```

На macOS и Linux използвайте `python3` вместо `python`.

Отворете <http://localhost:8000>. Горе вдясно трябва да пише **„Моделът е зареден“**. Сървърът се спира с `Ctrl+C`.


### Какво има в приложението

- **Едно зърно** – изберете пример или въведете 5 показателя (другите 3 се изчисляват) и получавате сорт и увереност.
- **Партида** – качете CSV файл (по един ред на зърно) или натиснете някой от трите примера, за да видите състава на партидата и дали е чиста.
- **За модела** – данни, архитектура и ограничения.

### Ако нещо не работи

| Проблем | Решение |
| --- | --- |
| Пише „Демо режим“ | TensorFlow.js или моделът не са се заредили. Проверете интернет връзката и презаредете страницата. |
| „Грешка при зареждане“ | Страницата е отворена като файл или сървърът не е стартиран от папка `web/`. |
| Портът 8000 е зает | `python -m http.server 8080` и отворете <http://localhost:8080>. |
| `python` не се разпознава (Windows) | Опитайте `py -m http.server 8000`. |

## Повторно обучение на модела (по желание)

Тествано с Python 3.13, TensorFlow 2.22 и Keras 3.16. Командите се изпълняват от основната папка на проекта.

```bash
python -m venv .venv
.venv\Scripts\activate          # Windows (PowerShell или cmd)
source .venv/bin/activate       # macOS / Linux – вместо горния ред
pip install tensorflow keras pandas scikit-learn matplotlib openpyxl jupyter
jupyter notebook app.ipynb
```


- Нужен е интернет: notebook-ът сам инсталира `tf_keras` и `tensorflowjs`, а диаграмите се рисуват чрез `kroki.io` / `mermaid.ink`.
- Презаписват се `final_model.keras`, `bean_shape_classifier/`, диаграмите в `docs/images/` и моделът в `web/model/` – приложението използва новия модел след презареждане на страницата.

## Данни

Подготвените данни са в `Bean_Data_Package/`
```bash
pip install nbformat
python Bean_Data_Package/tools/verify_package.py
```

## Структура на проекта

```
Bean/
├─ web/                      уеб приложението (HTML, CSS, JavaScript) и моделът за него
├─ app.ipynb                 обучение, оценка и експорт на модела
├─ final_model.keras         финалният модел (Keras)
├─ bean_shape_classifier/    експорт на модела: Keras, SavedModel и уеб формат
├─ Bean_Data_Package/        почистени и разделени данни, notebook и документация за тях
├─ DryBeanDataset/           оригиналните файлове от UCI
├─ docs/images/              графики и диаграми
└─ dokumentacia_bean_shape_classifier_final.docx   документацията на проекта
```

Данни: [Dry Bean Dataset](https://archive.ics.uci.edu/dataset/602/dry+bean+dataset) (Koklu и Ozkan, 2020), CC BY 4.0.

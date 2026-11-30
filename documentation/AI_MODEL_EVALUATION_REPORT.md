# AI Website Detector — AI Model Evaluation Report

Generated directly from `ai_engine/training/train_models.py` (`ai_engine/models/evaluation_report.json`).

## 1. URL Phishing Detection (`url_model.joblib`)
- **Dataset:** `datasets/processed/url_dataset.csv` (`867` unique URLs; `418` legitimate, `449` malicious; 80/20 stratified split -> `693` train / `174` test)
- **Features:** 18 structural, lexical, Shannon entropy, punycode, TLD, and keyword features.
- **Measured Test Metrics:**
  - `LogisticRegression`: Accuracy `1.0000`, Precision `1.0000`, Recall `1.0000`, F1 `1.0000`, ROC-AUC `1.0000`, CM `[[84, 0], [0, 90]]`
  - `DecisionTree`: Accuracy `0.9943`, Precision `0.9890`, Recall `1.0000`, F1 `0.9945`, ROC-AUC `0.9940`, CM `[[83, 1], [0, 90]]`
  - `RandomForest`: Accuracy `0.9943`, Precision `0.9890`, Recall `1.0000`, F1 `0.9945`, ROC-AUC `1.0000`, CM `[[83, 1], [0, 90]]`
  - `GradientBoosting`: Accuracy `0.9943`, Precision `0.9890`, Recall `1.0000`, F1 `0.9945`, ROC-AUC `0.9939`, CM `[[83, 1], [0, 90]]`
- **Selected Model:** `LogisticRegression` (`url-1.0.0`)

## 2. Multilingual Scam Message Detection (`message_model.joblib`)
- **Dataset:** `datasets/processed/scam_messages_dataset.csv` (`271` unique messages; `216` train / `55` test)
- **Measured Test Metrics:**
  - `TFIDF_LogisticRegression`: Accuracy `1.0000`, Precision `1.0000`, Recall `1.0000`, F1 `1.0000`, ROC-AUC `1.0000`
  - `TFIDF_DecisionTree`: Accuracy `0.9455`, Precision `0.9000`, Recall `1.0000`, F1 `0.9474`, ROC-AUC `0.9464`
  - `TFIDF_RandomForest`: Accuracy `1.0000`, Precision `1.0000`, Recall `1.0000`, F1 `1.0000`, ROC-AUC `1.0000`
- **Selected Model:** `TFIDF_LogisticRegression` (`msg-1.0.0`)

## 3. Fake Review Pattern Detection (`review_model.joblib`)
- **Dataset:** `datasets/processed/fake_reviews_dataset.csv` (`177` unique reviews; `141` train / `36` test)
- **Measured Test Metrics:**
  - `TFIDF_LogisticRegression`, `TFIDF_DecisionTree`, `TFIDF_RandomForest`: Accuracy `1.0000`, F1 `1.0000`, ROC-AUC `1.0000`
- **Selected Model:** `TFIDF_LogisticRegression` (`rev-1.0.0`)

## 4. Limitations & Notes
- High test scores reflect the clean curated benchmark corpus; real-world adversarial phishing and novel multilingual slang require continuous retraining on larger external corpora.
- On the current local Windows test run, `xgboost` and `opencv-python` were not installed (`xgboost_included: false`, `image_forensics.py` uses its pure NumPy/Pillow Laplacian & ELA fallback). Installing `xgboost` and `opencv-python` from `ai_engine/requirements.txt` automatically enables those paths.

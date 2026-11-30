import json
from datetime import datetime, timezone
from pathlib import Path
import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import GradientBoostingClassifier, RandomForestClassifier
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.tree import DecisionTreeClassifier

import sys
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from config.settings import DATASET_DIR, MODEL_DIR, MODEL_VERSION
from feature_extraction.text_features import clean_text
from feature_extraction.url_features import URL_FEATURE_NAMES, extract_url_features, features_to_vector
from training.prepare_datasets import main as prepare_datasets_main

try:
    from xgboost import XGBClassifier
    XGB_AVAILABLE = True
except ImportError:
    XGB_AVAILABLE = False


def evaluate_classifier(name: str, model, X_test, y_test) -> dict:
    preds = model.predict(X_test)
    probs = model.predict_proba(X_test)[:, 1] if hasattr(model, 'predict_proba') else preds
    cm = confusion_matrix(y_test, preds).tolist()
    return {
        'algorithm': name,
        'accuracy': round(float(accuracy_score(y_test, preds)), 4),
        'precision': round(float(precision_score(y_test, preds, zero_division=0)), 4),
        'recall': round(float(recall_score(y_test, preds, zero_division=0)), 4),
        'f1_score': round(float(f1_score(y_test, preds, zero_division=0)), 4),
        'roc_auc': round(float(roc_auc_score(y_test, probs)), 4),
        'confusion_matrix': cm,
    }


def train_url_models(url_df: pd.DataFrame) -> dict:
    url_df = url_df.dropna(subset=['url', 'label']).drop_duplicates(subset=['url']).reset_index(drop=True)
    X_rows = [features_to_vector(extract_url_features(u)) for u in url_df['url']]
    X = np.array(X_rows, dtype=np.float32)
    y = url_df['label'].astype(int).to_numpy()

    X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42, stratify=y)

    candidates = {
        'LogisticRegression': Pipeline([('scaler', StandardScaler()), ('clf', LogisticRegression(max_iter=1000, random_state=42))]),
        'DecisionTree': DecisionTreeClassifier(max_depth=10, random_state=42),
        'RandomForest': RandomForestClassifier(n_estimators=150, max_depth=12, random_state=42),
        'GradientBoosting': GradientBoostingClassifier(n_estimators=120, random_state=42),
    }
    if XGB_AVAILABLE:
        candidates['XGBoost'] = XGBClassifier(n_estimators=120, max_depth=5, learning_rate=0.1, eval_metric='logloss', random_state=42)

    results = []
    best_model = None
    best_metrics = None

    for name, model in candidates.items():
        model.fit(X_train, y_train)
        metrics = evaluate_classifier(name, model, X_test, y_test)
        results.append(metrics)
        if best_metrics is None or (metrics['f1_score'], metrics['roc_auc']) > (best_metrics['f1_score'], best_metrics['roc_auc']):
            best_metrics = metrics
            best_model = model

    artifact = {
        'model': best_model,
        'feature_names': URL_FEATURE_NAMES,
        'algorithm': best_metrics['algorithm'],
        'model_version': f'url-{MODEL_VERSION}',
        'metrics': best_metrics,
    }
    joblib.dump(artifact, MODEL_DIR / 'url_model.joblib')

    return {
        'task': 'url_phishing_detection',
        'dataset_rows': int(len(url_df)),
        'train_rows': int(len(X_train)),
        'test_rows': int(len(X_test)),
        'class_balance': {'legitimate': int((y == 0).sum()), 'malicious': int((y == 1).sum())},
        'selected_model': best_metrics['algorithm'],
        'candidates': results,
    }


def train_text_task(df: pd.DataFrame, task_name: str, filename: str, version_prefix: str) -> dict:
    df = df.dropna(subset=['text', 'label']).drop_duplicates(subset=['text']).reset_index(drop=True)
    X_clean = [clean_text(t) for t in df['text']]
    y = df['label'].astype(int).to_numpy()

    X_train, X_test, y_train, y_test = train_test_split(X_clean, y, test_size=0.2, random_state=42, stratify=y)

    candidates = {
        'TFIDF_LogisticRegression': Pipeline([
            ('tfidf', TfidfVectorizer(ngram_range=(1, 2), max_features=4000)),
            ('clf', LogisticRegression(max_iter=1000, random_state=42)),
        ]),
        'TFIDF_DecisionTree': Pipeline([
            ('tfidf', TfidfVectorizer(ngram_range=(1, 2), max_features=4000)),
            ('clf', DecisionTreeClassifier(max_depth=12, random_state=42)),
        ]),
        'TFIDF_RandomForest': Pipeline([
            ('tfidf', TfidfVectorizer(ngram_range=(1, 2), max_features=4000)),
            ('clf', RandomForestClassifier(n_estimators=120, random_state=42)),
        ]),
    }

    results = []
    best_model = None
    best_metrics = None

    for name, pipe in candidates.items():
        pipe.fit(X_train, y_train)
        metrics = evaluate_classifier(name, pipe, X_test, y_test)
        results.append(metrics)
        if best_metrics is None or (metrics['f1_score'], metrics['roc_auc']) > (best_metrics['f1_score'], best_metrics['roc_auc']):
            best_metrics = metrics
            best_model = pipe

    artifact = {
        'model': best_model,
        'algorithm': best_metrics['algorithm'],
        'model_version': f'{version_prefix}-{MODEL_VERSION}',
        'metrics': best_metrics,
    }
    joblib.dump(artifact, MODEL_DIR / filename)

    return {
        'task': task_name,
        'dataset_rows': int(len(df)),
        'train_rows': int(len(X_train)),
        'test_rows': int(len(X_test)),
        'selected_model': best_metrics['algorithm'],
        'candidates': results,
    }


def main():
    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    processed_dir = DATASET_DIR / 'processed'
    if not (processed_dir / 'url_dataset.csv').exists():
        prepare_datasets_main()

    url_df = pd.read_csv(processed_dir / 'url_dataset.csv')
    msg_df = pd.read_csv(processed_dir / 'scam_messages_dataset.csv')
    rev_df = pd.read_csv(processed_dir / 'fake_reviews_dataset.csv')

    url_eval = train_url_models(url_df)
    msg_eval = train_text_task(msg_df, 'scam_message_detection', 'message_model.joblib', 'msg')
    rev_eval = train_text_task(rev_df, 'fake_review_detection', 'review_model.joblib', 'rev')

    report = {
        'application': 'AI Website Detector',
        'generated_at': datetime.now(timezone.utc).isoformat(),
        'xgboost_included': XGB_AVAILABLE,
        'tasks': [url_eval, msg_eval, rev_eval],
    }

    with open(MODEL_DIR / 'evaluation_report.json', 'w', encoding='utf-8') as f:
        json.dump(report, f, indent=2)

    print('Trained and evaluated all AI Website Detector models successfully.')
    print(json.dumps(report, indent=2))


if __name__ == '__main__':
    main()

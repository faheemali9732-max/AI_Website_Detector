import json
from pathlib import Path
import joblib
import numpy as np

from config.settings import MODEL_DIR
from feature_extraction.text_features import clean_text
from feature_extraction.url_features import URL_FEATURE_NAMES, extract_url_features, features_to_vector


class ModelRegistry:
    def __init__(self, model_dir: Path = MODEL_DIR):
        self.model_dir = Path(model_dir)
        self.models = {}
        self.evaluation_report = None
        self.load_all()

    def load_all(self):
        self.models = {}
        for key, filename in [
            ('url', 'url_model.joblib'),
            ('message', 'message_model.joblib'),
            ('review', 'review_model.joblib'),
        ]:
            path = self.model_dir / filename
            if path.exists():
                self.models[key] = joblib.load(path)

        eval_path = self.model_dir / 'evaluation_report.json'
        if eval_path.exists():
            with open(eval_path, 'r', encoding='utf-8') as f:
                self.evaluation_report = json.load(f)

    def get_status(self) -> dict:
        return {
            name: {
                'loaded': name in self.models,
                'algorithm': self.models[name].get('algorithm') if name in self.models else None,
                'model_version': self.models[name].get('model_version') if name in self.models else None,
                'metrics': self.models[name].get('metrics') if name in self.models else None,
            }
            for name in ('url', 'message', 'review')
        }

    def predict_url(self, url: str) -> dict:
        if 'url' not in self.models:
            return {'available': False, 'error': 'URL classification model is not trained/loaded.'}
        artifact = self.models['url']
        feats = extract_url_features(url)
        vec = np.array([features_to_vector(feats)], dtype=np.float32)
        model = artifact['model']
        prob_malicious = float(model.predict_proba(vec)[0][1])
        label = 'malicious' if prob_malicious >= 0.5 else 'legitimate'

        # Explainable feature contributions
        clf = model.named_steps['clf'] if hasattr(model, 'named_steps') else model
        top_features = []
        if hasattr(clf, 'feature_importances_'):
            importances = clf.feature_importances_
            ranked = sorted(zip(URL_FEATURE_NAMES, importances, vec[0]), key=lambda x: x[1], reverse=True)[:5]
            top_features = [{'feature': f, 'importance': round(float(imp), 4), 'value': float(val)} for f, imp, val in ranked]

        return {
            'available': True,
            'label': label,
            'probability_malicious': round(prob_malicious, 4),
            'algorithm': artifact['algorithm'],
            'model_version': artifact['model_version'],
            'extracted_features': feats,
            'top_contributing_features': top_features,
        }

    def predict_message(self, text: str) -> dict:
        if 'message' not in self.models:
            return {'available': False, 'error': 'Message scam model is not trained/loaded.'}
        artifact = self.models['message']
        cleaned = clean_text(text)
        prob_scam = float(artifact['model'].predict_proba([cleaned])[0][1])
        return {
            'available': True,
            'label': 'scam' if prob_scam >= 0.5 else 'benign',
            'probability_scam': round(prob_scam, 4),
            'algorithm': artifact['algorithm'],
            'model_version': artifact['model_version'],
        }

    def predict_reviews(self, reviews: list) -> dict:
        if 'review' not in self.models:
            return {'available': False, 'error': 'Review NLP model is not trained/loaded.'}
        artifact = self.models['review']
        cleaned_list = [clean_text(r) for r in reviews]
        probs = artifact['model'].predict_proba(cleaned_list)[:, 1]
        flagged = [i for i, p in enumerate(probs) if p >= 0.55]
        return {
            'available': True,
            'total_reviews': len(reviews),
            'flagged_indices': flagged,
            'suspicious_ratio': round(len(flagged) / max(1, len(reviews)), 4),
            'probabilities': [round(float(p), 4) for p in probs],
            'algorithm': artifact['algorithm'],
            'model_version': artifact['model_version'],
        }

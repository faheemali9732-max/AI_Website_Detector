import json
from pathlib import Path

from config.settings import MODEL_DIR

MODEL_FILES = {
    'url': 'url_model.joblib',
    'message': 'message_model.joblib',
    'review': 'review_model.joblib',
}


class ModelRegistry:
    def __init__(self, model_dir: Path = MODEL_DIR, lazy: bool = True):
        self.model_dir = Path(model_dir)
        self.models = {}
        self.evaluation_report = None
        self._load_evaluation_report()
        if not lazy:
            self.load_all()

    def _load_evaluation_report(self):
        eval_path = self.model_dir / 'evaluation_report.json'
        if eval_path.exists():
            with open(eval_path, 'r', encoding='utf-8') as f:
                self.evaluation_report = json.load(f)

    def _load_model(self, key: str):
        if key in self.models:
            return self.models[key]
        filename = MODEL_FILES.get(key)
        if not filename:
            return None
        path = self.model_dir / filename
        if not path.exists():
            return None
        import joblib
        self.models[key] = joblib.load(path)
        return self.models[key]

    def load_all(self):
        self.models = {}
        for key in MODEL_FILES:
            self._load_model(key)
        self._load_evaluation_report()

    def get_status(self) -> dict:
        report_models = (self.evaluation_report or {}).get('models') or {}
        status = {}
        for name, filename in MODEL_FILES.items():
            path = self.model_dir / filename
            loaded = name in self.models
            artifact = self.models.get(name) if loaded else None
            meta = report_models.get(name) or {}
            status[name] = {
                'loaded': loaded,
                'ready': path.exists() and path.stat().st_size > 0,
                'algorithm': artifact.get('algorithm') if artifact else meta.get('algorithm'),
                'model_version': artifact.get('model_version') if artifact else meta.get('model_version'),
                'metrics': artifact.get('metrics') if artifact else meta.get('metrics'),
            }
        return status

    def predict_url(self, url: str) -> dict:
        artifact = self._load_model('url')
        if not artifact:
            return {'available': False, 'error': 'URL classification model is not trained/loaded.'}
        import numpy as np
        from feature_extraction.url_features import URL_FEATURE_NAMES, extract_url_features, features_to_vector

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
        artifact = self._load_model('message')
        if not artifact:
            return {'available': False, 'error': 'Message scam model is not trained/loaded.'}
        from feature_extraction.text_features import clean_text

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
        artifact = self._load_model('review')
        if not artifact:
            return {'available': False, 'error': 'Review NLP model is not trained/loaded.'}
        from feature_extraction.text_features import clean_text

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

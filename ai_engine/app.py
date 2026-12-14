import hmac
import os
import sys
from pathlib import Path
from flask import Flask, jsonify, request
from flask_cors import CORS

sys.path.insert(0, str(Path(__file__).resolve().parent))

from config.settings import AI_ENGINE_HOST, AI_ENGINE_PORT, FRONTEND_URL
from prediction.predictor import ModelRegistry

_image_forensics_mod = None


def _get_image_forensics():
    global _image_forensics_mod
    if _image_forensics_mod is None:
        from services import image_forensics as mod
        _image_forensics_mod = mod
    return _image_forensics_mod


def create_app(model_dir: Path = None) -> Flask:
    app = Flask(__name__)
    CORS(app)
    ai_internal_secret = os.getenv('AI_INTERNAL_SECRET', '').strip()

    registry = ModelRegistry(model_dir) if model_dir else ModelRegistry()

    @app.before_request
    def verify_internal_service_secret():
        if not ai_internal_secret:
            return None
        if request.path in ('/', '/health', '/favicon.ico') or request.method == 'OPTIONS':
            return None
        provided = (request.headers.get('X-AI-Internal-Secret') or '').strip()
        if not provided or not hmac.compare_digest(provided, ai_internal_secret):
            return jsonify({'success': False, 'error': 'Unauthorized internal AI service request.'}), 401
        return None

    @app.get('/')
    def root_info():
        return jsonify({
            'success': True,
            'service': 'AI Website Detector — Python AI Engine (API Microservice)',
            'message': f'This port serves the Python AI inference API. Open the React web interface at {FRONTEND_URL}/',
            'frontend_url': FRONTEND_URL,
            'endpoints': ['/health', '/models/info', '/predict/url', '/predict/message', '/predict/review', '/analyze/image', '/analyze/deepfake', '/analyze/visual-compare'],
        })

    @app.get('/favicon.ico')
    def favicon():
        return ('', 204)

    @app.get('/health')
    def health():
        return jsonify({
            'success': True,
            'service': 'AI Website Detector — Python AI Engine',
            'status': 'ok',
            'models': registry.get_status(),
        })

    @app.get('/models/info')
    def models_info():
        registry.load_all()
        return jsonify({
            'success': True,
            'data': {
                'models': registry.get_status(),
                'evaluation_report': registry.evaluation_report,
            },
        })

    @app.post('/predict/url')
    def predict_url():
        body = request.get_json(silent=True) or {}
        url = (body.get('url') or '').strip()
        if not url:
            return jsonify({'success': False, 'error': 'Field "url" is required.'}), 400
        res = registry.predict_url(url)
        if not res.get('available'):
            return jsonify({'success': False, 'error': res.get('error')}), 503
        return jsonify({'success': True, 'data': res})

    @app.post('/predict/message')
    def predict_message():
        body = request.get_json(silent=True) or {}
        text = (body.get('text') or '').strip()
        if not text:
            return jsonify({'success': False, 'error': 'Field "text" is required.'}), 400
        res = registry.predict_message(text)
        if not res.get('available'):
            return jsonify({'success': False, 'error': res.get('error')}), 503
        return jsonify({'success': True, 'data': res})

    @app.post('/predict/review')
    def predict_review():
        body = request.get_json(silent=True) or {}
        reviews = body.get('reviews')
        if not isinstance(reviews, list) or not reviews:
            return jsonify({'success': False, 'error': 'Field "reviews" must be a non-empty list.'}), 400
        res = registry.predict_reviews([str(r) for r in reviews[:50]])
        if not res.get('available'):
            return jsonify({'success': False, 'error': res.get('error')}), 503
        return jsonify({'success': True, 'data': res})

    @app.post('/analyze/image')
    def analyze_image():
        body = request.get_json(silent=True) or {}
        b64 = body.get('image_base64')
        if not b64:
            return jsonify({'success': False, 'error': 'Field "image_base64" is required.'}), 400
        try:
            forensics = _get_image_forensics()
            raw = forensics.decode_base64_image(b64)
            data = forensics.analyze_image_bytes(raw, mode='image')
            return jsonify({'success': True, 'data': data})
        except Exception as exc:
            return jsonify({'success': False, 'error': f'Invalid image input: {exc}'}), 400

    @app.post('/analyze/deepfake')
    def analyze_deepfake():
        body = request.get_json(silent=True) or {}
        b64 = body.get('image_base64')
        mime_type = str(body.get('mime_type') or '').lower()
        filename = str(body.get('filename') or '').lower()
        if not b64:
            return jsonify({'success': False, 'error': 'Field "image_base64" is required.'}), 400
        try:
            forensics = _get_image_forensics()
            raw = forensics.decode_base64_image(b64)
            is_video = mime_type in ('video/mp4', 'video/webm') or filename.endswith(('.mp4', '.webm')) or raw[:4] == b'\x1a\x45\xdf\xa3' or raw[4:8] == b'ftyp'
            if is_video:
                data = forensics.analyze_video_container_bytes(raw, mime_type=mime_type, filename=filename)
            else:
                data = forensics.analyze_image_bytes(raw, mode='deepfake')
            return jsonify({'success': True, 'data': data})
        except Exception as exc:
            return jsonify({'success': False, 'error': f'Invalid media input: {exc}'}), 400

    @app.post('/analyze/visual-compare')
    def analyze_visual_compare():
        body = request.get_json(silent=True) or {}
        suspect_b64 = body.get('suspect_base64')
        reference_b64 = body.get('reference_base64')
        label = str(body.get('label') or '').strip()[:80]
        if not suspect_b64 or not reference_b64:
            return jsonify({'success': False, 'error': 'Fields "suspect_base64" and "reference_base64" are required.'}), 400
        try:
            forensics = _get_image_forensics()
            suspect_raw = forensics.decode_base64_image(suspect_b64)
            reference_raw = forensics.decode_base64_image(reference_b64)
            data = forensics.compare_visual_images(suspect_raw, reference_raw, label=label)
            return jsonify({'success': True, 'data': data})
        except Exception as exc:
            return jsonify({'success': False, 'error': f'Invalid visual comparison input: {exc}'}), 400

    return app


app = create_app()


if __name__ == '__main__':
    print(f'[AI Website Detector] Python AI Engine API listening on http://{AI_ENGINE_HOST}:{AI_ENGINE_PORT}/ (React Frontend UI: {FRONTEND_URL}/)')
    app.run(host=AI_ENGINE_HOST, port=AI_ENGINE_PORT, debug=False)

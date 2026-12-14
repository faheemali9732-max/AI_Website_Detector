import base64
import io
import sys
from pathlib import Path
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app import app as wsgi_app, create_app
from feature_extraction.url_features import extract_url_features


def test_wsgi_app_exported():
    assert wsgi_app is not None
    assert wsgi_app.test_client().get('/health').status_code == 200


def test_url_feature_extraction():
    feats = extract_url_features('http://paypa1-verify.tk/login?token=123')
    assert feats['has_https'] == 0
    assert feats['suspicious_tld'] == 1
    assert feats['sensitive_keyword_count'] >= 2


def test_missing_model_handling(tmp_path, monkeypatch):
    monkeypatch.delenv('AI_INTERNAL_SECRET', raising=False)
    app = create_app(model_dir=tmp_path)
    client = app.test_client()

    res = client.post('/predict/url', json={'url': 'https://example.com'})
    assert res.status_code == 503
    assert res.get_json()['success'] is False


def test_prediction_and_image_endpoints(monkeypatch):
    monkeypatch.delenv('AI_INTERNAL_SECRET', raising=False)
    app = create_app()
    client = app.test_client()

    root = client.get('/')
    assert root.status_code == 200
    assert root.get_json()['frontend_url'] == 'http://localhost:5173'

    fav = client.get('/favicon.ico')
    assert fav.status_code == 204

    health = client.get('/health')
    assert health.status_code == 200
    assert health.get_json()['success'] is True

    # Prediction input validation
    bad = client.post('/predict/url', json={})
    assert bad.status_code == 400

    # Valid prediction if model is trained
    pred = client.post('/predict/url', json={'url': 'http://paypa1-verify.tk/login'})
    if pred.status_code == 200:
        data = pred.get_json()['data']
        assert 'probability_malicious' in data
        assert 'model_version' in data

    # Image forensics check
    img = Image.new('RGB', (64, 64), color=(20, 120, 220))
    buf = io.BytesIO()
    img.save(buf, format='PNG')
    b64 = base64.b64encode(buf.getvalue()).decode('utf-8')
    img_res = client.post('/analyze/image', json={'image_base64': b64})
    assert img_res.status_code == 200
    assert 'phash' in img_res.get_json()['data']

    # Deepfake MP4 & WEBM container checks + invalid MP4 rejection
    mp4_bytes = b'\x00\x00\x00\x18ftypisom\x00\x00\x02\x00isomiso2'
    mp4_res = client.post('/analyze/deepfake', json={
        'image_base64': base64.b64encode(mp4_bytes).decode('utf-8'),
        'mime_type': 'video/mp4',
        'filename': 'sample.mp4',
    })
    assert mp4_res.status_code == 200
    assert mp4_res.get_json()['data']['video_metadata_only'] is True
    assert mp4_res.get_json()['data']['container'] == 'MP4'

    bad_mp4 = client.post('/analyze/deepfake', json={
        'image_base64': base64.b64encode(b'not-a-valid-video-payload').decode('utf-8'),
        'mime_type': 'video/mp4',
        'filename': 'fake.mp4',
    })
    assert bad_mp4.status_code == 400

    # Visual clone comparison endpoint (similar layout vs dissimilar layout)
    from PIL import ImageDraw
    ref = Image.new('RGB', (240, 160), color=(248, 250, 252))
    d_ref = ImageDraw.Draw(ref)
    d_ref.rectangle([0, 0, 240, 44], fill=(0, 48, 135))
    d_ref.rectangle([30, 64, 210, 118], fill=(226, 232, 240))
    d_ref.rectangle([70, 126, 170, 146], fill=(0, 112, 186))

    clone = ref.copy()
    d_clone = ImageDraw.Draw(clone)
    d_clone.rectangle([10, 8, 42, 34], fill=(255, 255, 255))

    other = Image.new('RGB', (240, 160), color=(15, 23, 42))
    d_other = ImageDraw.Draw(other)
    d_other.rectangle([0, 110, 240, 160], fill=(220, 38, 38))

    def to_b64(pil_img):
        b = io.BytesIO()
        pil_img.save(b, format='PNG')
        return base64.b64encode(b.getvalue()).decode('utf-8')

    vc_high = client.post('/analyze/visual-compare', json={
        'suspect_base64': to_b64(clone),
        'reference_base64': to_b64(ref),
        'label': 'paypal_clone_fixture',
    })
    assert vc_high.status_code == 200
    high_data = vc_high.get_json()['data']
    assert high_data['overall_similarity'] >= 0.72
    assert high_data['layout_similarity'] >= 0.75

    vc_low = client.post('/analyze/visual-compare', json={
        'suspect_base64': to_b64(other),
        'reference_base64': to_b64(ref),
        'label': 'dissimilar_fixture',
    })
    assert vc_low.status_code == 200
    assert vc_low.get_json()['data']['overall_similarity'] < high_data['overall_similarity']

    assert client.post('/analyze/visual-compare', json={'suspect_base64': to_b64(ref)}).status_code == 400


def test_internal_secret_enforcement(monkeypatch):
    monkeypatch.setenv('AI_INTERNAL_SECRET', 'super_secret_render_bridge_token_2026')
    secured_app = create_app()
    client = secured_app.test_client()

    assert client.get('/health').status_code == 200
    assert client.post('/predict/url', json={'url': 'https://example.com'}).status_code == 401
    authorized = client.post(
        '/predict/url',
        json={'url': 'https://example.com'},
        headers={'X-AI-Internal-Secret': 'super_secret_render_bridge_token_2026'},
    )
    assert authorized.status_code in (200, 503)


def test_lazy_health_ready_and_on_demand_model_loading(monkeypatch):
    monkeypatch.delenv('AI_INTERNAL_SECRET', raising=False)
    lazy_app = create_app()
    client = lazy_app.test_client()

    health = client.get('/health').get_json()
    assert health['models']['url']['ready'] is True
    assert health['models']['url']['loaded'] is False

    pred = client.post('/predict/url', json={'url': 'https://example.com'})
    assert pred.status_code == 200
    assert pred.get_json()['data']['available'] is True

    after = client.get('/health').get_json()
    assert after['models']['url']['loaded'] is True

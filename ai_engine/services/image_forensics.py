import base64
import io
import numpy as np
from PIL import Image, ExifTags, ImageChops
import imagehash

try:
    import cv2
    CV2_AVAILABLE = True
except ImportError:
    CV2_AVAILABLE = False


AI_SOFTWARE_MARKERS = ('photoshop', 'gimp', 'midjourney', 'dall-e', 'stable diffusion', 'comfyui', 'automatic1111', 'adobe firefly')


def extract_exif_metadata(img: Image.Image) -> dict:
    exif_out = {}
    try:
        raw_exif = img.getexif()
        if raw_exif:
            for tag_id, value in raw_exif.items():
                tag_name = ExifTags.TAGS.get(tag_id, str(tag_id))
                exif_out[tag_name] = str(value)[:200]
    except Exception:
        pass
    for k, v in (img.info or {}).items():
        if isinstance(v, (str, int, float)):
            exif_out[str(k)] = str(v)[:200]
    return exif_out


def compute_ela_score(img: Image.Image) -> float:
    rgb = img.convert('RGB')
    buf = io.BytesIO()
    rgb.save(buf, format='JPEG', quality=90)
    buf.seek(0)
    recompressed = Image.open(buf)
    diff = ImageChops.difference(rgb, recompressed)
    arr = np.asarray(diff, dtype=np.float32)
    return float(np.mean(arr))


def compute_noise_variance(img: Image.Image) -> float:
    gray = np.asarray(img.convert('L'), dtype=np.float32)
    if CV2_AVAILABLE:
        lap = cv2.Laplacian(gray, cv2.CV_32F)
        return float(np.var(lap))
    # Pure NumPy Laplacian approximation fallback
    padded = np.pad(gray, 1, mode='edge')
    lap = (
        padded[:-2, 1:-1]
        + padded[2:, 1:-1]
        + padded[1:-1, :-2]
        + padded[1:-1, 2:]
        - 4.0 * padded[1:-1, 1:-1]
    )
    return float(np.var(lap))


def analyze_image_bytes(image_bytes: bytes, mode: str = 'image') -> dict:
    img = Image.open(io.BytesIO(image_bytes))
    width, height = img.size
    img_format = img.format or 'UNKNOWN'
    exif = extract_exif_metadata(img)

    phash = str(imagehash.phash(img))
    dhash = str(imagehash.dhash(img))
    ela_mean = round(compute_ela_score(img), 3)
    lap_var = round(compute_noise_variance(img), 3)

    software_tag = str(exif.get('Software', '') + ' ' + exif.get('parameters', '')).lower()
    editor_detected = [m for m in AI_SOFTWARE_MARKERS if m in software_tag]

    anomaly_score = 0
    indicators = []

    if editor_detected:
        anomaly_score += 45
        indicators.append(f'Metadata references editing/generative software: {", ".join(editor_detected)}')

    if not exif:
        anomaly_score += 18
        indicators.append('No EXIF camera metadata present (common in screenshots, web-reencoded, or synthetic images).')

    if ela_mean > 12.0:
        anomaly_score += 22
        indicators.append(f'Elevated Error Level Analysis (ELA mean={ela_mean}) suggesting localized recompression or edits.')

    if mode == 'deepfake' and lap_var < 25.0:
        anomaly_score += 25
        indicators.append(f'Unusually smooth high-frequency texture variance ({lap_var}), often observed in AI-synthesized portraits.')

    anomaly_score = min(95, anomaly_score)
    summary = indicators[0] if indicators else 'No strong metadata or ELA manipulation anomalies observed.'

    return {
        'width': width,
        'height': height,
        'format': img_format,
        'phash': phash,
        'dhash': dhash,
        'ela_mean': ela_mean,
        'laplacian_variance': lap_var,
        'opencv_used': CV2_AVAILABLE,
        'exif': exif,
        'editor_markers': editor_detected,
        'anomaly_score': anomaly_score,
        'indicators': indicators,
        'summary': summary,
        'model_version': 'cv-forensics-1.0',
    }


def analyze_video_container_bytes(video_bytes: bytes, mime_type: str = '', filename: str = '') -> dict:
    if len(video_bytes) < 12:
        raise ValueError('Video file is too small to contain a valid container header.')

    lower_mime = (mime_type or '').lower()
    lower_name = (filename or '').lower()
    is_webm = lower_mime == 'video/webm' or lower_name.endswith('.webm') or video_bytes[:4] == b'\x1a\x45\xdf\xa3'
    is_mp4 = lower_mime == 'video/mp4' or lower_name.endswith('.mp4') or video_bytes[4:8] == b'ftyp'

    if is_webm:
        if video_bytes[:4] != b'\x1a\x45\xdf\xa3':
            raise ValueError('Invalid WEBM container header: missing EBML magic signature.')
        container = 'WEBM'
        major_brand = 'webm'
    elif is_mp4:
        if video_bytes[4:8] != b'ftyp':
            raise ValueError('Invalid MP4 container header: missing ISO Base Media ftyp box.')
        container = 'MP4'
        major_brand = video_bytes[8:12].decode('ascii', errors='replace').strip()
    else:
        raise ValueError('Unsupported video container format. Only MP4 and WEBM are supported.')

    sample_ascii = video_bytes[:65536].decode('latin-1', errors='ignore').lower()
    detected_markers = [m for m in AI_SOFTWARE_MARKERS + ('lavf', 'handbrake', 'capcut', 'premiere', 'runway', 'sora', 'kling', 'luma', 'pika', 'topaz') if m in sample_ascii]
    indicators = [f'Valid {container} container signature verified (brand: {major_brand or "standard"}, {len(video_bytes)} bytes).']
    if detected_markers:
        indicators.append(f'Container metadata references software/encoder markers: {", ".join(detected_markers)}.')
    indicators.append('Frame-by-frame / temporal neural deepfake decoding is unavailable without FFmpeg/OpenCV video extractors; returning inconclusive container inspection only.')

    return {
        'video_metadata_only': True,
        'container': container,
        'major_brand': major_brand,
        'size_bytes': len(video_bytes),
        'opencv_used': CV2_AVAILABLE,
        'editor_markers': detected_markers,
        'anomaly_score': None,
        'indicators': indicators,
        'summary': indicators[0],
        'model_version': 'container-forensics-1.0',
    }


def decode_base64_image(b64_str: str) -> bytes:
    if ',' in b64_str:
        b64_str = b64_str.split(',', 1)[1]
    return base64.b64decode(b64_str)

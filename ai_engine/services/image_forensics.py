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


def _hash_similarity(hash_a, hash_b, bits: int = 64) -> float:
    dist = int(hash_a - hash_b)
    return round(max(0.0, min(1.0, 1.0 - (dist / float(bits)))), 4)


def _layout_similarity(img_a: Image.Image, img_b: Image.Image) -> float:
    grid_a = np.asarray(img_a.convert('L').resize((32, 32), Image.Resampling.BILINEAR), dtype=np.float32).flatten()
    grid_b = np.asarray(img_b.convert('L').resize((32, 32), Image.Resampling.BILINEAR), dtype=np.float32).flatten()

    std_a = float(np.std(grid_a))
    std_b = float(np.std(grid_b))
    if std_a < 1e-3 and std_b < 1e-3:
        # Solid color blocks: compare mean intensity closely
        diff = abs(float(np.mean(grid_a)) - float(np.mean(grid_b))) / 255.0
        return round(max(0.0, 1.0 - diff), 4)
    if std_a < 1e-3 or std_b < 1e-3:
        return 0.15

    norm_a = (grid_a - np.mean(grid_a)) / std_a
    norm_b = (grid_b - np.mean(grid_b)) / std_b
    corr = float(np.dot(norm_a, norm_b) / len(norm_a))
    return round(max(0.0, min(1.0, (corr + 1.0) / 2.0)), 4)


def _palette_similarity(img_a: Image.Image, img_b: Image.Image) -> float:
    def color_hist(img: Image.Image) -> np.ndarray:
        small = np.asarray(img.convert('RGB').resize((64, 64), Image.Resampling.BILINEAR), dtype=np.uint8)
        quant = (small[:, :, 0] // 32) * 64 + (small[:, :, 1] // 32) * 8 + (small[:, :, 2] // 32)
        hist = np.bincount(quant.flatten(), minlength=512).astype(np.float64)
        total = float(np.sum(hist))
        return hist / total if total > 0 else hist

    hist_a = color_hist(img_a)
    hist_b = color_hist(img_b)
    bhattacharyya = float(np.sum(np.sqrt(hist_a * hist_b)))
    return round(max(0.0, min(1.0, bhattacharyya)), 4)


def _crop_header_region(img: Image.Image) -> Image.Image:
    w, h = img.size
    header_h = max(16, int(h * 0.34))
    return img.crop((0, 0, max(16, w), min(h, header_h)))


def compare_visual_images(suspect_bytes: bytes, reference_bytes: bytes, label: str = '') -> dict:
    suspect_img = Image.open(io.BytesIO(suspect_bytes)).convert('RGB')
    reference_img = Image.open(io.BytesIO(reference_bytes)).convert('RGB')

    phash_s = imagehash.phash(suspect_img)
    phash_r = imagehash.phash(reference_img)
    dhash_s = imagehash.dhash(suspect_img)
    dhash_r = imagehash.dhash(reference_img)

    phash_sim = _hash_similarity(phash_s, phash_r, 64)
    dhash_sim = _hash_similarity(dhash_s, dhash_r, 64)
    layout_sim = _layout_similarity(suspect_img, reference_img)
    palette_sim = _palette_similarity(suspect_img, reference_img)

    header_s = _crop_header_region(suspect_img)
    header_r = _crop_header_region(reference_img)
    logo_phash = _hash_similarity(imagehash.phash(header_s), imagehash.phash(header_r), 64)
    logo_dhash = _hash_similarity(imagehash.dhash(header_s), imagehash.dhash(header_r), 64)
    logo_palette = _palette_similarity(header_s, header_r)
    logo_region_sim = round((logo_phash * 0.4) + (logo_dhash * 0.3) + (logo_palette * 0.3), 4)

    overall_sim = round(
        (phash_sim * 0.22)
        + (dhash_sim * 0.18)
        + (layout_sim * 0.25)
        + (logo_region_sim * 0.20)
        + (palette_sim * 0.15),
        4,
    )

    return {
        'label': label or 'visual_comparison',
        'suspect_dimensions': {'width': suspect_img.size[0], 'height': suspect_img.size[1]},
        'reference_dimensions': {'width': reference_img.size[0], 'height': reference_img.size[1]},
        'phash_similarity': phash_sim,
        'dhash_similarity': dhash_sim,
        'layout_similarity': layout_sim,
        'logo_region_similarity': logo_region_sim,
        'palette_similarity': palette_sim,
        'overall_similarity': overall_sim,
        'methods': ['perceptual_phash', 'gradient_dhash', 'spatial_luminance_layout', 'header_logo_region', 'rgb_bhattacharyya_palette'],
        'model_version': 'cv-visual-clone-1.0',
    }

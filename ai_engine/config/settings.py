import os
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
ROOT_DIR = BASE_DIR.parent
load_dotenv(BASE_DIR / '.env')

AI_ENGINE_HOST = os.getenv('AI_ENGINE_HOST', '0.0.0.0' if (os.getenv('RENDER') or os.getenv('CONTAINER')) else '127.0.0.1')
AI_ENGINE_PORT = int(os.getenv('AI_ENGINE_PORT') or os.getenv('PORT') or '8000')
FRONTEND_URL = os.getenv('FRONTEND_URL', 'http://localhost:5173')

_raw_model_dir = os.getenv('MODEL_DIR', '')
if _raw_model_dir:
    _cand = Path(_raw_model_dir)
    if _cand.is_absolute():
        MODEL_DIR = _cand.resolve()
    elif (BASE_DIR / _cand).exists() and any((BASE_DIR / _cand).glob('*.joblib')):
        MODEL_DIR = (BASE_DIR / _cand).resolve()
    elif (ROOT_DIR / _cand).exists() and any((ROOT_DIR / _cand).glob('*.joblib')):
        MODEL_DIR = (ROOT_DIR / _cand).resolve()
    else:
        MODEL_DIR = (BASE_DIR / _cand).resolve()
else:
    MODEL_DIR = (BASE_DIR / 'models').resolve()

DATASET_DIR = (ROOT_DIR / 'datasets').resolve()
MODEL_VERSION = '1.0.0'

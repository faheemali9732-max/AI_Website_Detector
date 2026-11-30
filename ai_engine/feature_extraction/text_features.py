import re


def clean_text(text: str) -> str:
    if not text:
        return ''
    cleaned = re.sub(r'https?://\S+', ' __url__ ', str(text).lower())
    cleaned = re.sub(r'\b\d{4,}\b', ' __num__ ', cleaned)
    cleaned = re.sub(r'[^\w\s\u0600-\u06FF]', ' ', cleaned)
    cleaned = re.sub(r'\s+', ' ', cleaned).strip()
    return cleaned

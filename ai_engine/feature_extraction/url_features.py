import math
import re
from urllib.parse import urlparse
import tldextract

_TLD_EXTRACTOR = tldextract.TLDExtract(suffix_list_urls=(), cache_dir=False)

SUSPICIOUS_TLDS = {'tk', 'ml', 'ga', 'cf', 'gq', 'xyz', 'top', 'club', 'work', 'click', 'loan', 'zip', 'cfd', 'sbs'}
SENSITIVE_WORDS = ('login', 'signin', 'verify', 'secure', 'account', 'update', 'bank', 'wallet', 'password', 'confirm', 'claim', 'prize', 'otp', 'ebay', 'paypal', 'easypaisa', 'jazzcash')
SHORTENERS = {'bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'ow.ly', 'is.gd', 'rb.gy', 'cutt.ly'}

URL_FEATURE_NAMES = [
    'url_length',
    'host_length',
    'path_length',
    'num_dots',
    'num_hyphens',
    'num_underscores',
    'num_slashes',
    'num_digits',
    'digit_ratio',
    'has_https',
    'has_ip_host',
    'has_at_symbol',
    'has_punycode',
    'subdomain_count',
    'suspicious_tld',
    'is_shortener',
    'sensitive_keyword_count',
    'shannon_entropy',
]


def shannon_entropy(text: str) -> float:
    if not text:
        return 0.0
    freq = {}
    for ch in text:
        freq[ch] = freq.get(ch, 0) + 1
    length = len(text)
    return -sum((count / length) * math.log2(count / length) for count in freq.values())


def extract_url_features(raw_url: str) -> dict:
    url = (raw_url or '').strip()
    if not re.match(r'^https?://', url, re.IGNORECASE):
        url = f'https://{url}'

    parsed = urlparse(url)
    host = (parsed.hostname or '').lower()
    path = parsed.path or ''
    ext = _TLD_EXTRACTOR(url)
    subdomains = [s for s in (ext.subdomain or '').split('.') if s]
    tld = (ext.suffix or '').split('.')[-1].lower()
    registered = f'{ext.domain}.{ext.suffix}' if ext.suffix else host

    digits = sum(c.isdigit() for c in url)
    lower_url = url.lower()
    kw_count = sum(1 for kw in SENSITIVE_WORDS if kw in lower_url)
    has_ip = 1 if re.match(r'^\d{1,3}(\.\d{1,3}){3}$', host) else 0

    features = {
        'url_length': len(url),
        'host_length': len(host),
        'path_length': len(path),
        'num_dots': url.count('.'),
        'num_hyphens': url.count('-'),
        'num_underscores': url.count('_'),
        'num_slashes': url.count('/'),
        'num_digits': digits,
        'digit_ratio': round(digits / max(1, len(url)), 4),
        'has_https': 1 if parsed.scheme == 'https' else 0,
        'has_ip_host': has_ip,
        'has_at_symbol': 1 if '@' in url else 0,
        'has_punycode': 1 if 'xn--' in host else 0,
        'subdomain_count': len(subdomains),
        'suspicious_tld': 1 if tld in SUSPICIOUS_TLDS else 0,
        'is_shortener': 1 if registered in SHORTENERS else 0,
        'sensitive_keyword_count': kw_count,
        'shannon_entropy': round(shannon_entropy(url), 4),
    }
    return features


def features_to_vector(features: dict) -> list:
    return [features[name] for name in URL_FEATURE_NAMES]

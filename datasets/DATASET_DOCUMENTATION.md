# AI Website Detector — Dataset Documentation

## Overview
`ai_engine/training/prepare_datasets.py` generates reproducible, cleaned, deduplicated benchmark corpora in `datasets/processed/` for training and evaluating the platform's baseline ML models.

## Processed Datasets
1. `datasets/processed/url_dataset.csv`
   - **Columns:** `url` (string), `label` (`0` = legitimate, `1` = phishing/malicious)
   - **Cleaning:** URL deduplication (`drop_duplicates`), null removal (`dropna`), stratified 80/20 split (`random_state=42`) to prevent train/test leakage.
   - **Extracted Features (`18`):** `url_length`, `host_length`, `path_length`, `num_dots`, `num_hyphens`, `num_underscores`, `num_slashes`, `num_digits`, `digit_ratio`, `has_https`, `has_ip_host`, `has_at_symbol`, `has_punycode`, `subdomain_count`, `suspicious_tld`, `is_shortener`, `sensitive_keyword_count`, `shannon_entropy`.
2. `datasets/processed/scam_messages_dataset.csv`
   - **Columns:** `text` (string, English + Roman Urdu), `label` (`0` = benign, `1` = scam)
   - **Preprocessing:** URL masking (`__url__`), long numeric masking (`__num__`), punctuation stripping, TF-IDF n-grams `(1, 2)`.
3. `datasets/processed/fake_reviews_dataset.csv`
   - **Columns:** `text` (string), `label` (`0` = authentic review pattern, `1` = suspicious promotional/repetitive pattern)

## Licensing & Limitations
- Generated synthetic-benchmark corpora are MIT-licensed for academic evaluation within the **AI Website Detector** university Web Technologies project.
- External production deployments should augment or fine-tune these baselines on licensed corpora such as PhishTank, OpenPhish, or UCI SMS Spam Collection.

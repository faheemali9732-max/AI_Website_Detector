import random
from pathlib import Path
import pandas as pd

BASE_DIR = Path(__file__).resolve().parent.parent.parent
RAW_DIR = BASE_DIR / 'datasets' / 'raw'
PROCESSED_DIR = BASE_DIR / 'datasets' / 'processed'


def build_url_dataset(seed: int = 42) -> pd.DataFrame:
    rng = random.Random(seed)
    legit_domains = [
        'google.com', 'wikipedia.org', 'github.com', 'microsoft.com', 'apple.com',
        'mozilla.org', 'python.org', 'amazon.com', 'nytimes.com', 'bbc.co.uk',
        'stanford.edu', 'mit.edu', 'daraz.pk', 'hbl.com', 'meezanbank.com',
        'pta.gov.pk', 'hec.gov.pk', 'easypaisa.com.pk', 'jazzcash.com.pk', 'stripe.com',
        'cloudflare.com', 'stackoverflow.com', 'npmjs.com', 'reactjs.org', 'mongodb.com',
    ]
    legit_paths = [
        '/', '/docs/getting-started', '/about-us', '/products/electronics',
        '/blog/security-update-2026', '/support/help-center', '/pricing',
        '/en-us/download', '/account/settings', '/search?q=laptop',
        '/news/technology', '/research/ai-safety', '/careers', '/login',
    ]

    phishing_bases = [
        'paypa1-secure-login', 'micros0ft-account-verify', 'apple-id-unlock',
        'amaz0n-order-confirm', 'easypaisa-prize-claim', 'jazzcash-pin-update',
        'hbl-banking-verify', 'binanc3-airdrop-bonus', 'netflix-billing-suspend',
        'google-security-alert-login', 'daraz-lucky-winner', 'bisp-8171-portal',
        'whatsapp-web-verify', 'meezan-ebanking-update', 'secure-wallet-connect',
    ]
    phish_tlds = ['tk', 'ml', 'ga', 'xyz', 'top', 'club', 'cfd', 'work', 'com', 'net']
    phish_paths = [
        '/login/verify.php', '/signin?token=8392019&redirect=http://evil.tk',
        '/account/update-password/confirm', '/claim-prize/otp-verification',
        '/webscr?cmd=_login-submit&session=948201', '/auth/unlock-wallet',
        '/secure/billing/card-update.html', '/index.html?user=verify',
    ]

    rows = []
    # Generate 450 legitimate URLs (including realistic ones with /login or query strings)
    for _ in range(450):
        dom = rng.choice(legit_domains)
        sub = rng.choice(['', '', '', 'www.', 'docs.', 'support.', 'shop.'])
        scheme = 'https' if rng.random() > 0.04 else 'http'
        path = rng.choice(legit_paths)
        if rng.random() < 0.2:
            path += f'?ref={rng.randint(100, 9999)}'
        url = f'{scheme}://{sub}{dom}{path}'
        rows.append({'url': url, 'label': 0})

    # Generate 450 phishing/malicious URLs (including tricky HTTPS & .com phishing URLs)
    for _ in range(450):
        base = rng.choice(phishing_bases)
        tld = rng.choice(phish_tlds)
        scheme = 'http' if rng.random() < 0.55 else 'https'
        sub = rng.choice(['', 'secure.', 'login.account.', 'verify-user.portal.', 'www.auth.'])
        path = rng.choice(phish_paths)
        if rng.random() < 0.12:
            host = f'{rng.randint(45, 210)}.{rng.randint(1, 250)}.{rng.randint(1, 250)}.{rng.randint(1, 250)}'
            url = f'{scheme}://{host}{path}'
        else:
            sep = rng.choice(['-', '.', ''])
            suffix = str(rng.randint(10, 999)) if rng.random() < 0.4 else ''
            url = f'{scheme}://{sub}{base}{sep}{suffix}.{tld}{path}'
        rows.append({'url': url, 'label': 1})

    df = pd.DataFrame(rows).drop_duplicates(subset=['url']).dropna().reset_index(drop=True)
    return df


def build_message_dataset(seed: int = 42) -> pd.DataFrame:
    rng = random.Random(seed)
    scam_templates = [
        'Congratulations! You won a prize of PKR 500,000 in lucky draw. Share your OTP to claim.',
        'URGENT: Your bank account will be suspended within 24 hours. Verify now at http://hbl-verify.tk',
        'Aapka Easypaisa account block hone wala hai, tasdeeq ke liye apna OTP code bhejen.',
        'Benazir Income Support Program BISP 8171 se 25000 inaam jeetne ke liye registration fee bhejen.',
        'Mubarak ho! Aap ne Jeeto Pakistan lucky draw mein 10 lakh jeeta hai, processing fee transfer karen.',
        'Your Netflix subscription payment failed. Update billing card details immediately.',
        'Work from home 1 hour daily and earn $500 per day! Pay refundable training fee on WhatsApp.',
        'Guaranteed 40% weekly ROI crypto investment! Deposit USDT now before slots close.',
        'Dear customer, parcel clearance requires tax fee payment on this link http://bit.ly/parcel-tax',
        'JazzCash helpline: apke account par mashkook login hua hai, verification PIN batayen.',
        'You have an unpaid invoice overdue penalty. Wire funds to new beneficiary bank details urgently.',
        'Official Instagram support: pay blue tick verification fee or account will be deleted.',
    ]
    benign_templates = [
        'Hi team, please find the meeting agenda attached for tomorrow morning at 10 AM.',
        'Your order #48291 has been shipped via TCS and will arrive in 2 business days.',
        'Reminder: University Web Technologies project presentation is scheduled for Monday.',
        'Aap ki library book return karne ki aakhri tareekh kal hai. Shukriya.',
        'Thank you for subscribing to our monthly engineering newsletter.',
        'Can we reschedule our study group session to 4 PM in the computer lab?',
        'Your verification code for login is 482910. Do not share this code with anyone.',
        'Monthly electricity bill statement for your meter is ready in the official portal.',
        'Assalam o Alaikum, assignment submission deadline Friday night 11:59 PM hai.',
        'GitHub security alert: A new SSH key was added to your account.',
        'Sale starts Friday at our retail stores nationwide with up to 20% off selected items.',
        'Invoice #INV-2026-11 paid in full. Thank you for your business.',
    ]

    rows = []
    for _ in range(360):
        base = rng.choice(scam_templates)
        noise = rng.choice(['', ' Reply YES immediately.', ' Limited time!', f' Ref#{rng.randint(100,999)}'])
        rows.append({'text': f'{base}{noise}', 'label': 1})
    for _ in range(360):
        base = rng.choice(benign_templates)
        noise = rng.choice(['', ' Best regards.', ' Let me know.', f' Ticket #{rng.randint(100,999)}'])
        rows.append({'text': f'{base}{noise}', 'label': 0})

    df = pd.DataFrame(rows).drop_duplicates(subset=['text']).dropna().reset_index(drop=True)
    return df


def build_reviews_dataset(seed: int = 42) -> pd.DataFrame:
    rng = random.Random(seed)
    suspicious_reviews = [
        'Best product ever 100% genuine must buy life changing superb amazing seller!!',
        'Amazing quality trusted seller buy now 5 stars best in the world must buy!',
        '100% original best product ever recommended to everyone buy now fast delivery!',
        'Superb amazing product life changing value for money 10/10 trusted seller!',
        'Must buy best product ever works great 100% genuine seller highly recommend!',
    ]
    authentic_reviews = [
        'Battery life lasts around 6 hours under normal browsing. Build quality is decent for the price.',
        'Delivery took three days to Lahore. Packaging had a minor dent but the headphones work fine.',
        'The fabric feels slightly thinner than pictured, though stitching is neat and size fits well.',
        'Setup was straightforward on Windows 11. Fan gets slightly loud under heavy load.',
        'Good everyday mouse. Scroll wheel is quiet, wish the USB cable were a bit longer.',
        'Arrived broken on first attempt, contacted support and replacement worked properly.',
    ]

    rows = []
    for i in range(250):
        t = rng.choice(suspicious_reviews)
        rows.append({'text': f'{t} ({i % 15})', 'label': 1})
    for i in range(250):
        t = rng.choice(authentic_reviews)
        rows.append({'text': f'{t} Model note {i % 20}.', 'label': 0})

    df = pd.DataFrame(rows).drop_duplicates(subset=['text']).dropna().reset_index(drop=True)
    return df


def main():
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    PROCESSED_DIR.mkdir(parents=True, exist_ok=True)

    url_df = build_url_dataset()
    msg_df = build_message_dataset()
    rev_df = build_reviews_dataset()

    url_df.to_csv(PROCESSED_DIR / 'url_dataset.csv', index=False)
    msg_df.to_csv(PROCESSED_DIR / 'scam_messages_dataset.csv', index=False)
    rev_df.to_csv(PROCESSED_DIR / 'fake_reviews_dataset.csv', index=False)

    print(f'Prepared datasets: url={len(url_df)}, messages={len(msg_df)}, reviews={len(rev_df)}')


if __name__ == '__main__':
    main()

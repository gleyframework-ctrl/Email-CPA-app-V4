#!/usr/bin/env python3
import requests, re, sys, csv, time, os
from bs4 import BeautifulSoup
from googlesearch import search

HEADERS = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36"}
EMAIL_REGEX = re.compile(r"[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}")
JUNK = ["example","test","noreply","no-reply","domain","wix","wordpress","sentry","schema","png","jpg","css","js"]

def get_emails_from_url(url):
    try:
        r = requests.get(url, headers=HEADERS, timeout=10)
        emails = set(EMAIL_REGEX.findall(r.text))
        return {e for e in emails if not any(j in e.lower() for j in JUNK)}
    except:
        return set()

def extract(keyword, niche, limit=20):
    print(f"[EXTRACTOR] Keyword: {keyword}")
    all_emails = set()
    urls = []
    try:
        for url in search(keyword, num_results=limit, lang="en"):
            urls.append(url)
            print(f"  Found URL: {url[:70]}")
            time.sleep(2)
    except Exception as e:
        print(f"  [Search Error] {e}")
    print(f"  Scanning {len(urls)} sites...")
    for i, url in enumerate(urls):
        print(f"  [{i+1}/{len(urls)}] {url[:60]}")
        emails = get_emails_from_url(url)
        if emails:
            print(f"    Emails: {emails}")
            all_emails.update(emails)
        time.sleep(1)
    os.makedirs("/opt/warmup/leads", exist_ok=True)
    filename = f"/opt/warmup/leads/{niche}_leads.csv"
    existing = set()
    if os.path.exists(filename):
        with open(filename) as f:
            for row in csv.DictReader(f):
                existing.add(row.get("email",""))
    new_emails = all_emails - existing
    with open(filename, "a", newline="") as f:
        writer = csv.writer(f)
        if not existing:
            writer.writerow(["email","name","niche","source"])
        for email in new_emails:
            writer.writerow([email, "Friend", niche, keyword])
    print(f"Total: {len(all_emails)} | New: {len(new_emails)} | Saved: {filename}")
    return len(new_emails), filename

if __name__ == "__main__":
    keyword = sys.argv[1] if len(sys.argv) > 1 else "real estate agents email contact"
    niche = sys.argv[2] if len(sys.argv) > 2 else "real_estate"
    limit = int(sys.argv[3]) if len(sys.argv) > 3 else 20
    extract(keyword, niche, limit)

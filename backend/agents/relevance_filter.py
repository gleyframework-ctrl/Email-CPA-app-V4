#!/usr/bin/env python3
"""RELEVANCE FILTER AGENT v1.0 — Pre-send lead qualification.
Scores leads on relevance signals, drops dead leads before icebreaker runs.
Protects sender reputation + saves Groq tokens."""
import csv, re, sys, logging
from pathlib import Path
from datetime import datetime

BASE_DIR = Path(__file__).resolve().parent
OUTPUT_DIR = BASE_DIR / "leads" / "filtered"
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
log = logging.getLogger("relevance_filter")

MIN_RELEVANCE_SCORE = 40

NICHE_KEYWORDS = [
    "bathroom", "kitchen", "remodel", "renovation", "repair", "roof",
    "window", "door", "flooring", "plumbing", "electrical", "hvac",
    "solar", "energy", "insulation", "siding", "painting", "landscaping",
    "home", "house", "property", "contractor", "service"
]

SPAM_DOMAIN_PATTERNS = ["casino", "poker", "lottery", "crypto", "bitcoin", "xxx"]
GENERIC_EMAIL_PREFIXES = ["info", "admin", "contact", "support", "hello",
                          "noreply", "no-reply", "sales", "marketing", "office"]

def score_relevance(email, url, title, keyword):
    """Score lead 0-100 on relevance signals. Returns (score, reasons)."""
    score = 0
    reasons = []

    email = (email or "").strip().lower()
    url = (url or "").strip().lower()
    title = (title or "").strip().lower()
    keyword = (keyword or "").strip().lower()
    combined = f"{url} {title} {keyword}"

    # 1. Email quality (0-20)
    if email and "@" in email:
        prefix = email.split("@")[0]
        if prefix not in GENERIC_EMAIL_PREFIXES:
            score += 20
            reasons.append("personal email")
        else:
            reasons.append("generic email prefix")

    # 2. URL quality (0-20)
    if url and ("http" in url or "." in url):
        if any(spam in url for spam in SPAM_DOMAIN_PATTERNS):
            score -= 30
            reasons.append("spam domain")
        else:
            score += 20
            reasons.append("valid url")

    # 3. Niche keyword match (0-30)
    niche_matches = sum(1 for kw in NICHE_KEYWORDS if kw in combined)
    if niche_matches >= 3:
        score += 30
        reasons.append(f"strong niche match ({niche_matches})")
    elif niche_matches >= 1:
        score += 15
        reasons.append(f"weak niche match ({niche_matches})")
    else:
        reasons.append("no niche match")

    # 4. Commercial intent (0-20)
    commercial_signals = ["cost", "price", "quote", "estimate", "near me",
                         "contractor", "hire", "service", "company", "best"]
    if any(sig in combined for sig in commercial_signals):
        score += 20
        reasons.append("commercial intent")

    # 5. US country signal (0-10)
    us_signals = [".com", "usa", "united states", "texas", "california",
                  "florida", "new york", " tx", " ca", " fl", " ny"]
    if any(sig in combined for sig in us_signals):
        score += 10
        reasons.append("us signal")

    return min(max(score, 0), 100), reasons

def filter_leads(input_csv: Path) -> tuple:
    """Read CSV, score each lead, output filtered CSV + rejection report."""
    log.info(f"Reading leads from {input_csv}")

    rows = []
    fieldnames = None
    with open(input_csv, newline="", encoding="utf-8", errors="replace") as f:
        reader = csv.DictReader(f)
        fieldnames = reader.fieldnames
        for row in reader:
            rows.append(row)

    log.info(f"Total leads: {len(rows)}")

    passed = []
    rejected = []

    for row in rows:
        email = row.get("Item") or row.get("email") or row.get("Email") or ""
        url = row.get("Url") or row.get("url") or row.get("URL") or ""
        title = row.get("Title") or row.get("title") or ""
        keyword = row.get("Keyword") or row.get("keyword") or ""

        score, reasons = score_relevance(email, url, title, keyword)
        row["relevance_score"] = score
        row["relevance_reasons"] = "; ".join(reasons)

        if score >= MIN_RELEVANCE_SCORE:
            passed.append(row)
        else:
            rejected.append(row)

    log.info(f"PASSED: {len(passed)} | REJECTED: {len(rejected)} (threshold={MIN_RELEVANCE_SCORE})")

    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    filtered_path = OUTPUT_DIR / f"filtered_{timestamp}.csv"

    if passed:
        out_fieldnames = list(passed[0].keys())
        with open(filtered_path, "w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=out_fieldnames)
            writer.writeheader()
            writer.writerows(passed)
        log.info(f"Filtered output: {filtered_path}")
    else:
        with open(filtered_path, "w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=fieldnames or ["email"])
            writer.writeheader()
        log.warning("No leads passed filter — empty output created")

    reject_path = OUTPUT_DIR / f"rejected_{timestamp}.csv"
    if rejected:
        with open(reject_path, "w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=list(rejected[0].keys()))
            writer.writeheader()
            writer.writerows(rejected)
        log.info(f"Rejection report: {reject_path}")

    return filtered_path, len(passed), len(rejected)

if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python3 relevance_filter.py <input_csv>")
        sys.exit(1)

    input_path = Path(sys.argv[1])
    filtered, passed_count, rejected_count = filter_leads(input_path)
    print(f"\n✅ Filter complete!")
    print(f"   Passed: {passed_count}")
    print(f"   Rejected: {rejected_count}")
    print(f"   Output: {filtered}")
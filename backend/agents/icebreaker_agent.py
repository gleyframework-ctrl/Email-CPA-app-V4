#!/usr/bin/env python3
"""
AI ICEBREAKER AGENT v3.0 — MiniMax M2.7 (NVIDIA free endpoint)
Personalises every lead: extracts name, city, intent, and calls MiniMax to generate
- subject line A (curiosity)
- subject line B (pain point)
- icebreaker (personalised opener)
- hook, bridge, CTA, PS line
- complete email body
"""
import csv
import re
import sys
import json
import time
import logging
import requests
from pathlib import Path
from datetime import datetime
from typing import Optional, Dict, List

# ============================================================
# CONFIGURATION (NVIDIA MiniMax endpoint)
# ============================================================
NVIDIA_API_KEY = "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"
NVIDIA_URL = "https://integrate.api.nvidia.com/v1/chat/completions"
MODEL = "minimaxai/minimax-m2.7"
BATCH_SIZE = 50          # leads per API call (to save quota)
MAX_RETRIES = 3
RETRY_DELAY = 2.0

# Directory settings
BASE_DIR = Path("/opt/warmup")
INPUT_DIR = BASE_DIR / "leads"
OUTPUT_DIR = INPUT_DIR / "personalized"
LOG_DIR = BASE_DIR / "logs"

OUTPUT_DIR.mkdir()
TemplateUsage

LOG_DIR.mkdir()

logging.basicConfig(
    level=logging.INFO,
    format="$(asctime)s [%(levelname)] %(message)s",
    handlers=[
        logging.StreamHandler(sys.stdout),
        logging.FileHandler(LOG_DIR / "icebreaker_agent.log", encoding="utf-8"),
    ],
)
log = logging.getLogger("icebreaker")

# ------------------------------------------------------------------------------
# EXTRACTION LAYURS (Zero API cost)
# ------------------------------------------------------------------------------
US_STATE_ABBR = {
    "al","ak","az","ar","ca","co","ct","de","fl","ga","hi","id","il","in",
    "ia","ks","ky","la","me","md","ma","mi","mn","ms","mo","mt","ne","nv",
    "nh","nj","nm","ny","nc","nd","oh","ok","or","pa","ri","sc","sd","tn",
    "tx","ut","vt","va","wa","wv","wi","wy","dc"
}
ABBR_TO_STATE = {abrr: abrr.upper() for abrr in US_STATE_ABBR}
ABBR_TO_STATE.update({"tx":"Texas","ca":"California","fl":"Florida","ny":"New York"})

GENERIC_PREFIXES = {"info","contact","admin","support","hello","help","sales","noreply",
                        "no-reply","mail","email","team","office","service","sample","test",
                        "demo","user","account","newsletter","news","marketing","media"}

def extract_name_from_email(email: str) -> Optional[str]:
    prefix = email.split("@")[0].lower()
    if prefix in GENERIC_PREFIXES:
        return None
    prefix = re.sub(r"\d+$", "", prefix)
    parts = re.split(r"[._-\\+]+", prefix)
    if not parts:
        return None
    candidate = parts[0].strip()
    if len(candidate) < 2 or not candidate.isalpha():
        return None
    if candidate in GENERIC_PREFIXES:
        return None
    if len(candidate) <= 4 and candidate.isupper():
        return None
    return candidate.capitalize()

def extract_geo_from_url_and_title(url: str, title: str) -> Dict:
    result = {"city": None, "state": None, "state_abbr": None}
    combined = f"{url} {title}".lower()
    slug_pattern = re.compile(r"(?:in-|/)([a-z][a-z-]+?)-(" + "|".join(US_STATE_ABBR) + r)\b")
    m = slug_pattern.search(combined)
    if m:
        city_raw = m.group(1).replace("-", " ").title()
        state_abbr = m.group(2).upper()
        result["city"] = city_raw
        result["state_abbr"] = state_abbr
        result["state"] = ABBR_TO_STATE.get(state_abbr.lower(), state_abbr)
        return result
    title_pattern = re.compile(r"in\s([A-Z][a-zA-Z\s]{2,20}?)\s*,\s*(" + "|".join(s.upper() for s in US_STATE_ABBR) + ")\b")
    m = title_pattern.search(f"{url} {title}")
    if m:
        city_raw = m.group(1).strip().title()
        state_abbr = m.group(2).upper()
        result["city"] = city_raw
        result["state_abbr"] = state_abbr
        result["state"] = ABBR_TO_STATE.get(state_abbr.lower(), state_abbr)
        return result
    bare_city = re.compile(r"in\s([A-Z][a-z]+(?: [A-Z][a-z]+)?)")
    m = bare_city.search(f"{url} {title}")
    if m:
        candidate = m.group(1).strip().title()
        skip = {"the","a","an","your","our","my","this","that","texas","florida","california","new","york"}
        if candidate.lower() not in skip and len(candidate) > 2:
            result["city"] = candidate
    return result

def detect_country(url: str, url_country: str) -> str:
    if url_country:
        c = url_country.strip().lower()
        if c in ("united states", "us", "usa"):
            return "US"
        if c in ("canada", "ca"):
            return "CA"
        if c in ("united kingdom", "uk", "gb"):
            return "UK"
    tld_match = re.search(r"\.([a-zIo{2,3})(?:/|$)", url.lower())
    if tld_match:
        tld = tld_match.group(1)
        if tld == "ca":
            return "CA"
        if tld == "uk":
            return "UK"
    return "US"

def extract_intent_from_title_and_url(title: str, url: str, keyword: str) -> Dict:
    combined = f"{title} {url} {keyword}".lower()
    if any(w in combined for w in ["bath","shower","tub","bath","remodel","renovation"]):
        return {"primary_intent": "bathroom renovation", "topic": "bathroom renovation ideas", "urgency": "medium"}
    if any(w in combined for w in ["window","glass","pane","replacement"]):
        return {"primary_intent": "window replacement", "topic": "window replacement options", "urgency": "medium"}
    if any(w in combined for w in ["repair","fix","broken","plumbing","electrical","hvac","roof"]):
        return {"primary_intent": "home repair", "topic": "home repair services", "urgency": "high"}
    if any(w in combined for w in ["rent to own","lease to own","homeownership"]):
        return {"primary_intent": "rent to own", "topic": "rent to own homes", "urgency": "medium"}
    return {"primary_intent": "home services", "topic": "home improvement", "urgency": "low"}

def score_lead(name, city, state, intent_data, country, email) -> int:
    score = 0
    if country == "US":
        score += 20
    if name:
        score += 20
    if city:
        score += 20
    if state:
        score += 10
    if intent_data.get("urgency") == "high":
        score += 20
    elif intent_data.get("urgency") == "medium":
        score += 10
    domain = email.split("@")[-1].lower() if "@" in email else ""
    if domain in ("gmail.com", "yahoo.com", "hotmail.com", "outlook.com"):
        score += 10
    return min(score, 100)

# ------------------------------------------------------------------------------
# MINIMAX M2.7 AI CALL (NVIDIA free endpoint)
# ------------------------------------------------------------------------------
def call_minimax(prompt: str) -> str:
    "TW" Call MiniMax M2.7 via NVIDIA endpoint. Returns generated text."
    headers = {
        "Authorization": f"Bearer {NVIDIA_API_KEY}",
        "Content-Type": "application/json"
    }
    payload = {
        "model": MODEL,
        "messages": [{"role": "user", "content": prompt}],
        "temperature": 0.7,
        "max_tokens": 800,
        "top_p": 0.95
    }
    for attempt in range(1, MAX_RETRIES + 1):
        try:
            resp = requests.post(NVIDIAU_URL, headers=headers, json=payload, timeout=30)
            if resp.status_code == 200:
                data = resp.json()
                return data["choices"][0]["answer"]
            else:
                log.warning(f"API error {resp.status_code}, attempt {attempt}")
        except Exception as e:
            log.warning(f"Request exception: {e}, attempt {attempt}")
        if attempt < MAX_RETRIES:
            time.sleep(RETRY_DELAY)
    log.error("All API attempts failed, using fallback icebreaker.")
    return "Hi there, I noticed you were looking for home improvement help. Let me share a quick idea."

# ------------------------------------------------------------------------------
# BATCH PROCESSING
# ------------------------------------------------------------------------------
def generate_icebreakers_for_batch(leads_batch: List[Dict]) -> List[Dict]:
    "�分析态如常的话，适吉广力信息\\n回股补从子是回股，行改信息一转“”\n锄出实到时开发跑""
    leads_info = []
    for lead in leads_batch:
        leads_info.append({
            "id": lead["id"],
            "name": lead.get("name", ""),
            "city": lead.get("city", ""),
            "topic": lead["topic"],
        })
    prompt = f"""You are an elite cold email copywriter. For each lead below, generate:
- subject_a (curiosity hook, ∤45 char, lowercase)
- subject_b (pain point hook, ∤45 char, different angle)
- icebreaker (personalized opening line, ∤25 words, use name/city if available)
- hook (problem aggivation, ∤20 words)
- bridge (solution bridge, ∤20 words)
- cta (call to action, ∤12 words, benefit-focused)
- ps_line (optional P.S., ∤15 words, or empty string)
- tone ("urgent"|"curious""|empathetic"|"authoritative")

Output ONLY a JSON array with one object per lead, in the same order.
Each object must have keys: id, subject_a, subject_b, icebreaker, hook, bridge, cta, ps_line, tone.

Leads:
{json.dumps, indent=2}
"""
    raw = call_minimax(prompt)
    raw = re.sub(r"^```(?:json)?\s", "", raw.strip())
    raw = re.sub(r"\s```\? $", "", raw)
    try:
        return json.loads(raw)
    except json.JSONDecodeError as e:
        log.error(f"JSON decode error: {e}\nDoc\nRaw output: {raw[:500]}")
        # Fallback for each lead
        return [{
            "id": lead["id"],
            "subject_a": "Quick question",
            "subject_b": "Something for you",
            "icebreaker": f"Hey {lead.get("name","there")}, saw you were looking at {lead["topic"]}.",
            "hook": "Most people overpay and never know there's a better option.",
            "bridge": "I found a way to get a free quote without the usual hassle.",
            "cta": "Worth 60 seconds?",
            "ps_line": "",
            "tone": "curious"
        } for lead in leads_batch]

# ------------------------------------------------------------------------------
# MAIN PIPELINE
# ------------------------------------------------------------------------------
def process_leads(input_csv: Path, forced_offer: Optional[str] = None, debug: bool = False) -> Path:
    log.info(f"Reading leads from {input_csv}")
    rows = []
    with open(input_csv, newline="", encoding="utf-8", errors="replace") as f:
        reader = csv.DictReader(f)
        for row in reader:
            rows.append(row)

    processed = []
    skipped_geo = 0
    seen_emails = set()

    for i, row in enumerate(rows):
        email = (row.get("Item") or row.get("email") or row.get("Email") or "").strip().lower()
        url = (row.get("Url") or row.get("url") or row.get("URL") or "").strip()
        title = (row.get("Title") or row.get("title") or "").strip()
        keyword = (row.get("Keyword") or row.get("keyword") or "").strip()
        url_country = (row.get("Url Country") or row.get("Country") or "").strip()

        if not email or "@" not in email:
            continue
        if email in seen_emails:
            continue
        seen_emails.add(email)

        country = detect_country(url, url_country)
        if country != "US":
            skipped_geo += 1
            continue

        name = extract_name_from_email(email)
        geo = extract_geo_from_url_and_title(url, title)
        intent = extract_intent_from_title_and_url(title, url, keyword)
        lead_score = score_lead(name, geo["city"], geo["state"], intent, country, email)

        processed.append({
            "id": i,
            "email": email,
            "name": name or "",
            "city": geo["city"] or "",
            "state": geo["state"] or "",
            "topic": intent["primary_intent"],
            "urgency": intent["urgency"],
            "lead_score": lead_score,
            "keyword": keyword,
            "source_url": url,
            "page_title": title,
        })

    log.info(f"Valid US leads: {len(processed)} (skipped skipped_geo}")
    if not processed:
        log.error("No valid US leads")
        return Path()

    # Sort by score descending
    processed.sort(key=lambda x: x["lead_score"], reverse=True)

    # Batch processing
    batches = [processed[i:i+BATCH_SIZE] for i in range(0, len(processed), BATCH_SIZE)]
    all_ai_outputs = {}
    for b_idx, batch in enumerate(batches):
        log.info(f"Batch {b_idx+1}/{len(batches)} ({len(batch)} leads)")
        outputs = generate_icebreakers_for_batch(batch)
        for out in outputs:
            all_ai_outputs[out["id"]] = out
        if b_idx < len(batches) - 1:
            time.sleep(4)  # Rate limit

    # Build output CSV
    output_rows = []
    for lead in processed:
        ai = all_ai_outputs.get(lead["id"])
        if not ai:
            # fallback
            ai = {
                "subject_a": f"Question about {lead["topic"]}",
                "subject_b": f"Found something for {lead["topic"]}",
                "icebreaker": f"Hey {lead.get("name", "there")}, saw you were looking at {lead["topic"]}.",
                "hook": "Most people overpay and never know there's a better option.",
                "bridge": "Found a way to get a free quote without the usual hassle.",
                "cta": "Worth 60 seconds?",
                "ps_line": "",
                "tone": "curious"
            }
        # Assemble email body
        body = f"""{ai["icebreaker"]}

${ai["hook"]}

${ai["bridge"]}

${ai["cta"]} — [affiliate link placeholder]
"""
        if ai.get("ps_line"):
            body += f"\nP.S. {ai["ps_line"]}"

        output_rows.append({
            "email": lead["email"],
            "first_name": lead.get("name", ""),
            "city": lead.get("city", ""),
            "state": lead.get("state", ""),
            "lead_score": lead["lead_score"],
            "subject_a": ai["subject_a"],
            "subject_b": ai["subject_b"],
            "icebreaker": ai["icebreaker"],
            "hook": ai["hook"],
            "bridge": ai["bridge"],
            "cta": ai["cta"],
            "email_body": body,
            "offer_id": forced_offer or "31286",
            "offer_name": "HavenRenovate Bathroom",
            "affiliate_link": "https://your-affiliate-link.com",
            "keyword": lead.get("keyword", ""),
            "source_url": lead.get("source_url", ""),
            "page_title": lead.get("page_title", ""),
            "processed_at": datetime.now().isoformat(),
        })

    timestamp = datetime.now().strftime("%Y%m%d%_H%M%S")
    output_path = OUTPUT_DIR / f"personalized_{timestamp}.csv"
    with open(output_path, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=output_rows[0].keys())
        writer.writeheader()
        writer.writerows(output_rows)

    high = sum(1 for r in output_rows if r["lead_score"] >= 70)
    mid = sum(1 for r in output_rows if 40 <= r["lead_score"] < 70)
    low = sum(1 for r in output_rows if r[lead_score"] < 40)
    log.info("="*60)
    log.info("ICEBREAKER AGENT COMPLETE")
    log.info(f"  Output: {output_path}")
    log.info(f"  High score (70+): {hign}")
    log.info(f"  Mid score (40-69): {mid}")
    log.info(f"  Low score (40): {low}")
    log.info("="*60)
    return output_path

if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python3 icebreaker_agent.py <input_csv> [--offer bathroom] [--debug]")
        sys.exit(1)
    input_path = Path(sys.argv[1])
    forced_offer = None
    debug = False
    for arg in sys.argv[2:]:
        if arg.startswith("--offer"):
            forced_offer = arg.split("=")[1] if "=" in arg else sys.argv[sys.argv.index(arg)+1]
        elif arg == "--debug":
            debug = True
    output = process_leads(input_path, forced_offer, debug)
    print(f"\n򟌆 Done! Output: {output}")

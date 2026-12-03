#!/usr/bin/env python3
"""
AI ICEBREAKER AGENT v3.1 — MiniMax M2.7 via NVIDIA (timeout fixed)
"""
import csv, re, sys, json, time, logging, requests, os
from pathlib import Path
from datetime import datetime
from typing import Optional, Dict, List

# API configuration – timeout increased to 90 seconds
NVIDIA_API_KEY = os.getenv("NVIDIA_API_KEY", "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")
NVIDIA_URL = "https://integrate.api.nvidia.com/v1/chat/completions"
MODEL = "minimaxai/minimax-m2.7"
BATCH_SIZE = 50
MAX_RETRIES = 3
RETRY_DELAY = 2.0

BASE_DIR = Path("/opt/warmup")
OUTPUT_DIR = BASE_DIR / "leads/personalized"
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
log = logging.getLogger("icebreaker")

US_STATE_ABBR = {"al","ak","az","ar","ca","co","ct","de","fl","ga","hi","id","il","in",
                 "ia","ks","ky","la","me","md","ma","mi","mn","ms","mo","mt","ne","nv",
                 "nh","nj","nm","ny","nc","nd","oh","ok","or","pa","ri","sc","sd","tn",
                 "tx","ut","vt","va","wa","wv","wi","wy","dc"}
ABBR_TO_STATE = {abbr: abbr.upper() for abbr in US_STATE_ABBR}
ABBR_TO_STATE.update({"tx":"Texas","ca":"California","fl":"Florida","ny":"New York"})
GENERIC_PREFIXES = {"info","contact","admin","support","hello","help","sales","noreply",
                    "no-reply","mail","email","team","office","service","sample","test",
                    "demo","user","account","newsletter","news","marketing","media"}

def extract_name_from_email(email: str) -> Optional[str]:
    prefix = email.split("@")[0].lower()
    if prefix in GENERIC_PREFIXES: return None
    prefix = re.sub(r"\d+$", "", prefix)
    parts = re.split(r"[._\-+]", prefix)
    if not parts: return None
    candidate = parts[0].strip()
    if len(candidate) < 2 or not candidate.isalpha(): return None
    if candidate in GENERIC_PREFIXES: return None
    if len(candidate) <= 4 and candidate.isupper(): return None
    return candidate.capitalize()

def extract_geo_from_url_and_title(url: str, title: str) -> Dict:
    result = {"city": None, "state": None, "state_abbr": None}
    combined = f"{url} {title}".lower()
    slug_pattern = re.compile(r"(?:in-|/)([a-z][a-z-]+?)-(" + "|".join(US_STATE_ABBR) + r")\b")
    m = slug_pattern.search(combined)
    if m:
        result["city"] = m.group(1).replace("-", " ").title()
        result["state_abbr"] = m.group(2).upper()
        result["state"] = ABBR_TO_STATE.get(result["state_abbr"].lower(), result["state_abbr"])
        return result
    title_pattern = re.compile(r"\bin\s+([A-Z][a-zA-Z\s]{2,20}?)\s*,?\s*(" + "|".join(s.upper() for s in US_STATE_ABBR) + r")\b")
    m = title_pattern.search(f"{url} {title}")
    if m:
        result["city"] = m.group(1).strip().title()
        result["state_abbr"] = m.group(2).upper()
        result["state"] = ABBR_TO_STATE.get(result["state_abbr"].lower(), result["state_abbr"])
        return result
    bare_city = re.compile(r"\bin\s+([A-Z][a-z]+(?: [A-Z][a-z]+)?)\b")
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
        if c in ("united states","us","usa"): return "US"
        if c in ("canada","ca"): return "CA"
        if c in ("united kingdom","uk","gb"): return "UK"
    tld_match = re.search(r"\.([a-z]{2,3})(?:/|$)", url.lower())
    if tld_match:
        tld = tld_match.group(1)
        if tld == "ca": return "CA"
        if tld == "uk": return "UK"
    return "US"

def extract_intent_from_title_and_url(title: str, url: str, keyword: str) -> Dict:
    combined = f"{title} {url} {keyword}".lower()
    if any(w in combined for w in ["bathroom","shower","tub","bath","remodel","renovation"]):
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
    if country == "US": score += 20
    if name: score += 20
    if city: score += 20
    if state: score += 10
    if intent_data.get("urgency") == "high": score += 20
    elif intent_data.get("urgency") == "medium": score += 10
    domain = email.split("@")[-1].lower() if "@" in email else ""
    if domain in ("gmail.com","yahoo.com","hotmail.com","outlook.com"): score += 10
    return min(score, 100)

def call_minimax(prompt: str) -> str:
    headers = {"Authorization": f"Bearer {NVIDIA_API_KEY}", "Content-Type": "application/json"}
    payload = {"model": MODEL, "messages": [{"role": "user", "content": prompt}],
               "temperature": 0.7, "max_tokens": 800, "top_p": 0.95}
    for attempt in range(1, MAX_RETRIES + 1):
        try:
            resp = requests.post(NVIDIA_URL, headers=headers, json=payload, timeout=90)  # ← timeout increased
            if resp.status_code == 200:
                return resp.json()["choices"][0]["message"]["content"]
            else:
                log.warning(f"API error {resp.status_code}, attempt {attempt}")
        except Exception as e:
            log.warning(f"Request exception: {e}, attempt {attempt}")
        if attempt < MAX_RETRIES: time.sleep(RETRY_DELAY)
    log.error("All API attempts failed, using fallback.")
    return "Hi, I saw you were looking for home improvement help. Let me share a quick idea."

def generate_icebreakers_for_batch(leads_batch: List[Dict]) -> List[Dict]:
    leads_info = [{"id": l["id"], "name": l.get("name",""), "city": l.get("city",""), "topic": l["topic"]} for l in leads_batch]
    prompt = f"""You are an elite cold email copywriter. For each lead below, generate:
- subject_a (curiosity hook, ≤45 chars, lowercase)
- subject_b (pain point hook, ≤45 chars, different angle)
- icebreaker (personalized opening line, ≤25 words, use name/city if available)
- hook (problem agitation, ≤20 words)
- bridge (solution bridge, ≤20 words)
- cta (call to action, ≤12 words, benefit-focused)
- ps_line (optional P.S., ≤15 words, or empty)
- tone ("urgent"|"curious"|"empathetic"|"authoritative")

Output ONLY a JSON array with one object per lead. Keys: id, subject_a, subject_b, icebreaker, hook, bridge, cta, ps_line, tone.

Leads:
{json.dumps(leads_info, indent=2)}"""
    raw = call_minimax(prompt)
    raw = re.sub(r"^```(?:json)?\s*", "", raw.strip())
    raw = re.sub(r"\s*```$", "", raw.strip())
    try:
        return json.loads(raw)
    except:
        return [{"id": l["id"], "subject_a": "Quick question", "subject_b": "Something for you",
                 "icebreaker": f"Hey {l.get('name','there')}, saw you were looking at {l['topic']}.",
                 "hook": "Most people overpay and never know there's a better option.",
                 "bridge": "Found a way to get a free quote without the usual hassle.",
                 "cta": "Worth 60 seconds?", "ps_line": "", "tone": "curious"} for l in leads_batch]

def process_leads(input_csv: Path, forced_offer: Optional[str] = None, debug: bool = False) -> Path:
    log.info(f"Reading leads from {input_csv}")
    rows = []
    with open(input_csv, newline="", encoding="utf-8", errors="replace") as f:
        reader = csv.DictReader(f)
        for row in reader: rows.append(row)

    processed = []
    seen_emails = set()
    for i, row in enumerate(rows):
        email = (row.get("Item") or row.get("email") or row.get("Email") or "").strip().lower()
        url = (row.get("Url") or row.get("url") or row.get("URL") or "").strip()
        title = (row.get("Title") or row.get("title") or "").strip()
        keyword = (row.get("Keyword") or row.get("keyword") or "").strip()
        url_country = (row.get("Url Country") or row.get("Country") or "").strip()
        if not email or "@" not in email: continue
        if email in seen_emails: continue
        seen_emails.add(email)
        country = detect_country(url, url_country)
        if country != "US": continue
        name = extract_name_from_email(email)
        geo = extract_geo_from_url_and_title(url, title)
        intent = extract_intent_from_title_and_url(title, url, keyword)
        lead_score = score_lead(name, geo["city"], geo["state"], intent, country, email)
        processed.append({"id": i, "email": email, "name": name or "", "city": geo["city"] or "",
                          "state": geo["state"] or "", "topic": intent["primary_intent"],
                          "urgency": intent["urgency"], "lead_score": lead_score,
                          "keyword": keyword, "source_url": url, "page_title": title})
    log.info(f"Valid US leads: {len(processed)}")
    if not processed: return Path()
    processed.sort(key=lambda x: x["lead_score"], reverse=True)
    batches = [processed[i:i+BATCH_SIZE] for i in range(0, len(processed), BATCH_SIZE)]
    all_ai_outputs = {}
    for b_idx, batch in enumerate(batches):
        log.info(f"Batch {b_idx+1}/{len(batches)} ({len(batch)} leads)")
        outputs = generate_icebreakers_for_batch(batch)
        for out in outputs: all_ai_outputs[out["id"]] = out
        if b_idx < len(batches)-1: time.sleep(4)
    output_rows = []
    for lead in processed:
        ai = all_ai_outputs.get(lead["id"])
        if not ai:
            ai = {"subject_a": f"Question about {lead['topic']}", "subject_b": f"Found something for {lead['topic']}",
                  "icebreaker": f"Hey {lead['name'] or 'there'}, saw you were looking at {lead['topic']}.",
                  "hook": "Most people overpay and never know there's a better option.",
                  "bridge": "Found a way to get a free quote without the usual hassle.",
                  "cta": "Worth 60 seconds?", "ps_line": "", "tone": "curious"}
        body = f"""{ai['icebreaker']}\n\n{ai['hook']}\n\n{ai['bridge']}\n\n{ai['cta']} → [affiliate link]"""
        if ai.get("ps_line"): body += f"\n\nP.S. {ai['ps_line']}"
        output_rows.append({"email": lead["email"], "first_name": lead["name"], "city": lead["city"],
                            "state": lead["state"], "lead_score": lead["lead_score"],
                            "subject_a": ai["subject_a"], "subject_b": ai["subject_b"],
                            "email_body": body, "offer_id": forced_offer or "31286",
                            "offer_name": "HavenRenovate Bathroom", "affiliate_link": "https://your-affiliate-link.com",
                            "keyword": lead["keyword"], "source_url": lead["source_url"],
                            "processed_at": datetime.now().isoformat()})
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    output_path = OUTPUT_DIR / f"personalized_{timestamp}.csv"
    with open(output_path, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=output_rows[0].keys())
        writer.writeheader()
        writer.writerows(output_rows)
    log.info(f"Done. Output: {output_path}")
    return output_path

if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python3 icebreaker_fixed.py <input_csv> [--offer bathroom]")
        sys.exit(1)
    input_path = Path(sys.argv[1])
    forced_offer = None
    for arg in sys.argv[2:]:
        if arg.startswith("--offer"):
            forced_offer = arg.split("=")[1] if "=" in arg else sys.argv[sys.argv.index(arg)+1]
    output = process_leads(input_path, forced_offer)
    print(f"\n✅ Done! Output: {output}")

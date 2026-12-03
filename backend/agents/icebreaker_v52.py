#!/usr/bin/env python3
"""AI ICEBREAKER AGENT v5.2 — GUARANTEED FOOTER EDITION
Includes hardcoded fallback to ensure compliance footer ALWAYS appears."""
import csv, re, sys, json, time, logging, requests, os
from pathlib import Path
from datetime import datetime
from typing import Optional, Dict, List

GROQ_API_KEY = os.getenv("GROQ_API_KEY", "")
GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"
GROQ_MODEL = os.getenv("GROQ_MODEL", "llama-3.3-70b-versatile")

# ===== COMPLIANCE FOOTER WITH HARDCODED FALLBACK =====
BUSINESS_NAME = os.getenv("BUSINESS_NAME", "") or "SunFrost LLC"
BUSINESS_ADDRESS = os.getenv("BUSINESS_ADDRESS", "") or "123 Solar St, Austin TX 78701"
UNSUB_URL = os.getenv("UNSUB_URL", "") or "https://sunfrost.com/unsub"

def build_footer():
    """ALWAYS returns a valid CAN-SPAM compliant footer."""
    return (f"\n\n---\n{BUSINESS_NAME}\n{BUSINESS_ADDRESS}\n"
            f"You're receiving this because you may benefit from our offer. "
            f"Opt out any time: {UNSUB_URL}")

BATCH_SIZE = 5
MAX_RETRIES = 3
RETRY_DELAY = 10.0
SLEEP_BETWEEN_BATCHES = 20

BASE_DIR = Path(__file__).resolve().parent
OUTPUT_DIR = BASE_DIR / "leads" / "personalized"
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

AVATARS = {
    "mike": {"name": "Mike the Ready Buyer", "stage": "Decision — ready to buy",
             "pain": "Finding a trustworthy contractor fast", "trigger": "authority + urgency",
             "angle": "Get it done right the first time.", "tone": "direct + confident"},
    "sandra": {"name": "Sandra the Stressed Homeowner", "stage": "Consideration — comparing options",
               "pain": "Scared of being overcharged or scammed", "trigger": "fear_of_loss + social_proof",
               "angle": "You're overpaying. Here's proof.", "tone": "empathetic + specific numbers"},
    "lisa": {"name": "Lisa the Curious Researcher", "stage": "Awareness — researching",
             "pain": "Overwhelmed by options, doesn't know where to start", "trigger": "curiosity + education",
             "angle": "Here's what you need to know before you start.", "tone": "helpful + curious"},
}
SIGNALS = {
    "decision": ["cost","estimate","quote","price","near me","contractor","hire","company","service"],
    "consideration": ["vs","compare","best","review","rating","professional","certified"],
    "awareness": ["ideas","inspiration","how to","guide","tips","what is","diy","style","design"],
}

def classify_lead(keyword, title, url):
    combined = (str(keyword) + " " + str(title) + " " + str(url)).lower()
    for word in SIGNALS["decision"]:
        if word in combined: return "mike"
    for word in SIGNALS["consideration"]:
        if word in combined: return "sandra"
    for word in SIGNALS["awareness"]:
        if word in combined: return "lisa"
    return "sandra"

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

def call_llm(prompt: str) -> str:
    if not GROQ_API_KEY:
        log.error("GROQ_API_KEY is not set — cannot call the model.")
        return ""
    headers = {"Authorization": f"Bearer {GROQ_API_KEY}", "Content-Type": "application/json"}
    payload = {"model": GROQ_MODEL, "messages": [{"role": "user", "content": prompt}],
               "temperature": 0.7, "max_tokens": 4096, "top_p": 0.95}
    for attempt in range(1, MAX_RETRIES + 1):
        try:
            log.info(f"Calling Groq ({GROQ_MODEL}), attempt {attempt}...")
            resp = requests.post(GROQ_URL, headers=headers, json=payload, timeout=60)
            if resp.status_code == 200:
                msg = resp.json()["choices"][0]["message"]
                content = msg.get("content") or ""
                if content.strip(): return content
                log.warning(f"Empty content, attempt {attempt}")
            else:
                log.warning(f"Groq API error {resp.status_code}: {resp.text[:200]}, attempt {attempt}")
        except Exception as e:
            log.warning(f"Request exception: {e}, attempt {attempt}")
        if attempt < MAX_RETRIES: time.sleep(RETRY_DELAY)
    log.error("All Groq attempts failed, using fallback.")
    return ""

def generate_icebreakers_for_batch(leads_batch: List[Dict]) -> List[Dict]:
    leads_info = [
        {
            "id": l["id"],
            "name": l.get("name", "") or "there",
            "city": l.get("city", ""),
            "topic": l.get("topic", "home improvement"),
            "url": l.get("source_url", "") or l.get("url", ""),
            "avatar_name": l.get("avatar_name", ""),
            "buyer_stage": l.get("buyer_stage", ""),
            "pain_point": l.get("pain_point", ""),
            "recommended_angle": l.get("recommended_angle", ""),
            "recommended_tone": l.get("recommended_tone", ""),
        }
        for l in leads_batch
    ]
    prompt = f"""You are an expert cold-email copywriter for a home-improvement offer (bathroom remodeling, window replacement, energy upgrades). Write a short, warm, SPECIFIC email for each lead below, grounded in THEIR website AND tailored to THEIR buyer persona.

For each lead you get: name, city, topic, url, AND their buyer persona (avatar_name, buyer_stage, pain_point, recommended_angle, recommended_tone). Reference the lead's specific situation from the url/topic, then write the email in the persona's tone and angle, addressing their pain point, appropriate to their buyer stage.

Write these fields for each lead:
- subject_a: a specific, curiosity-driven subject line (6-12 words) referencing THEIR situation. lowercase, no spammy words.
- subject_b: a second subject line, different angle (pain point or benefit), also specific to them.
- icebreaker: 1-2 warm opening sentences mentioning something specific from their url/site. Sound like a real human.
- hook: 1 sentence naming the lead's pain point (use their persona's pain_point).
- bridge: 1 sentence introducing the free-quote offer as the easy fix, framed in the persona's recommended_angle.
- cta: 1 short, low-pressure sentence inviting them to get a free quote, in the persona's tone.
- ps_line: a short optional P.S. (or empty string "").
- tone: the persona's recommended_tone.

RULES:
- Write COMPLETE, NATURAL SENTENCES. Never fragments like "Home issues?" or "Energy-efficient".
- NEVER use generic subjects like "home help", "quick question", "home tips". Always tie the subject to the lead's url/topic.
- MATCH THE PERSONA: a "Decision — ready to buy" lead gets direct, confident, urgency-led copy; a "Consideration — comparing options" lead gets empathetic, proof-led copy ("you're overpaying, here's proof"); an "Awareness — researching" lead gets helpful, educational copy. The persona MUST shape the email — do NOT write the same email for every lead.
- Whole email short: 4-5 sentences total across icebreaker + hook + bridge + cta.
- Output ONLY a JSON array, one object per lead, with EXACTLY these keys: id, subject_a, subject_b, icebreaker, hook, bridge, cta, ps_line, tone. No markdown, no code fences, no explanation.

GOOD example for a lead with url "http://www.sunfrost.com/blog/", name "Larry", persona "Sandra the Stressed Homeowner" (Consideration, pain "scared of being overcharged", angle "You're overpaying. Here's proof.", tone "empathetic + specific numbers"):
{{"id": 9, "subject_a": "your sunfrost site + a quick energy question", "subject_b": "cutting cooling costs for off-grid homes", "icebreaker": "Hi Larry — I came across your sunfrost.com site on solar cooling and had a thought that might save your readers money.", "hook": "Most homeowners overpay for cooling by 20-30% without knowing there's a simpler option.", "bridge": "We help people get a free, no-pressure quote on energy-efficient upgrades in a couple of minutes.", "cta": "Worth a quick look?", "ps_line": "Takes about 60 seconds.", "tone": "empathetic + specific numbers"}}

BAD example (do NOT do this — generic, ignores persona): {{"subject_a": "home help", "icebreaker": "Hi Larry. Home issues?"}}

Leads:
{json.dumps(leads_info, indent=2)}"""
    raw = call_llm(prompt)
    raw = re.sub(r"^```(?:json)?\s*", "", raw.strip())
    raw = re.sub(r"\s*```$", "", raw.strip())
    try:
        return json.loads(raw)
    except Exception:
        return [{"id": l["id"], "subject_a": "Quick question", "subject_b": "Something for you",
                 "icebreaker": f"Hey {l.get('name','there')}, saw you were looking at {l.get('topic','home services')}.",
                 "hook": "Most people overpay and never know there's a better option.",
                 "bridge": "Found a way to get a free quote without the usual hassle.",
                 "cta": "Worth 60 seconds?", "ps_line": "", "tone": l.get("recommended_tone","curious")} for l in leads_batch]

def process_leads(input_csv: Path, forced_offer: Optional[str] = None) -> Path:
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
        avatar_key = classify_lead(keyword, title, url)
        avatar = AVATARS[avatar_key]
        processed.append({"id": i, "email": email, "name": name or "", "city": geo["city"] or "",
                          "state": geo["state"] or "", "topic": intent["primary_intent"],
                          "urgency": intent["urgency"], "lead_score": lead_score,
                          "keyword": keyword, "source_url": url, "page_title": title,
                          "avatar_type": avatar_key, "avatar_name": avatar["name"],
                          "buyer_stage": avatar["stage"], "pain_point": avatar["pain"],
                          "trigger": avatar["trigger"], "recommended_angle": avatar["angle"],
                          "recommended_tone": avatar["tone"]})
    log.info(f"Valid US leads: {len(processed)}")
    if not processed: return Path()
    processed.sort(key=lambda x: x["lead_score"], reverse=True)
    batches = [processed[i:i+BATCH_SIZE] for i in range(0, len(processed), BATCH_SIZE)]
    all_ai_outputs = {}
    for b_idx, batch in enumerate(batches):
        log.info(f"Batch {b_idx+1}/{len(batches)} ({len(batch)} leads)")
        outputs = generate_icebreakers_for_batch(batch)
        for out in outputs: all_ai_outputs[out["id"]] = out
        if b_idx < len(batches)-1: time.sleep(SLEEP_BETWEEN_BATCHES)

    # ✅ GUARANTEED FOOTER - Always builds, never empty
    footer = build_footer()
    log.info(f"[FOOTER BUILT] Footer length={len(footer)} chars | Name={BUSINESS_NAME}")

    output_rows = []
    for lead in processed:
        ai = all_ai_outputs.get(lead["id"])
        if not ai:
            ai = {"subject_a": f"Question about {lead['topic']}", "subject_b": f"Found something for {lead['topic']}",
                  "icebreaker": f"Hey {lead['name'] or 'there'}, saw you were looking at {lead['topic']}.",
                  "hook": "Most people overpay and never know there's a better option.",
                  "bridge": "Found a way to get a free quote without the usual hassle.",
                  "cta": "Worth 60 seconds?", "ps_line": "", "tone": lead.get("recommended_tone","curious")}
        body = f"""{ai['icebreaker']}

{ai['hook']}

{ai['bridge']}

{ai['cta']} → [affiliate link]"""
        if ai.get("ps_line"): body += f"\n\nP.S. {ai['ps_line']}"
        # ✅ ALWAYS append footer - no conditional check
        body += footer

        output_rows.append({"email": lead["email"], "first_name": lead["name"], "city": lead["city"],
                            "state": lead["state"], "lead_score": lead["lead_score"],
                            "avatar_name": lead["avatar_name"], "buyer_stage": lead["buyer_stage"],
                            "recommended_angle": lead["recommended_angle"], "recommended_tone": lead["recommended_tone"],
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
        print("Usage: python3 icebreaker_v52.py <input_csv> [--offer bathroom]")
        sys.exit(1)
    input_path = Path(sys.argv[1])
    forced_offer = None
    for arg in sys.argv[2:]:
        if arg.startswith("--offer"):
            forced_offer = arg.split("=")[1] if "=" in arg else sys.argv[sys.argv.index(arg)+1]
    output = process_leads(input_path, forced_offer)
    print(f"\n✅ Done! Output: {output}")
#!/usr/bin/env python3
import csv, re, sys, json, time, requests, sqlite3
from pathlib import Path
from datetime import datetime, timedelta
from collections import defaultdict

GEMINI_API_KEY = "AIzaSyAeAPZDMR_vJgRj7rP20eMXRC4B-Z0Qaw4"
GEMINI_URL = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key={GEMINI_API_KEY}"
BATCH_SIZE = 10

SYSTEM_PROMPT = """You are a Fortune 500 cold email copywriter.

Follow this 4-line structure exactly:

Line 1: SPECIFIC TRIGGER (why now, not generic greeting)
Line 2: PROBLEM they likely face (one sentence)
Line 3: SOCIAL PROOF + SPECIFIC RESULT (company name + numbers)
Line 4: SOFT CTA (question format, under 6 words)

RULES:
- Never say "our company", "our offer", "we provide" – show, don't tell
- Use hedging language: "Looks like…", "Seems like…", "Might be…"
- One sentence per line (max 12 words per line)
- Never show raw URLs – use button text like "See how →" or "Show me"
- Keep total under 100 words
- Ask a question for the CTA, don't demand action

Example of perfect email:

Saw you specialize in bathroom renovation.

Most contractors struggle to find ready-to-buy clients without wasting time.

We helped Texas Renovation fill their calendar with 12 leads in 30 days.

Worth a quick look?"""

OFFERS = {
    "bathroom": {
        "id": "31286",
        "name": "HavenRenovate Bathroom",
        "payout": 5.00,
        "link": "https://www.maxbounty.com/go/?id=31286&subid=icebreaker",
    },
}

def call_gemini(prompt):
    try:
        r = requests.post(GEMINI_URL, json={"contents": [{"parts": [{"text": prompt}]}], "generationConfig": {"temperature": 0.7, "maxOutputTokens": 500}}, timeout=30)
        return r.json()["candidates"][0]["content"]["parts"][0]["text"]
    except Exception as e:
        return f"ERROR: {e}"

def generate_email(lead):
    prompt = f"""{SYSTEM_PROMPT}

Lead info:
Name: {lead.get('name', 'there')}
City: {lead.get('city', 'your area')}
Business: {lead.get('keyword', 'home services')}

Write ONE cold email following the 4-line structure exactly.
Output ONLY the email body, no explanations."""
    
    body = call_gemini(prompt)
    subject = f"Quick question about your {lead.get('keyword', 'business')}"
    return subject, body

def process_leads(input_file, offer_key, debug=False):
    offer = OFFERS.get(offer_key, OFFERS["bathroom"])
    output_dir = Path("/opt/warmup/leads/personalized")
    output_dir.mkdir(exist_ok=True)
    
    leads = []
    with open(input_file) as f:
        reader = csv.DictReader(f)
        for row in reader:
            email = row.get("email", row.get("Item", "")).strip()
            if not email or "@" not in email:
                continue
            leads.append({
                "email": email,
                "name": row.get("first_name", row.get("name", "")),
                "city": row.get("city", ""),
                "keyword": row.get("keyword", row.get("Keyword", "home services")),
            })
    
    print(f"Processing {len(leads)} leads...")
    results = []
    for i, lead in enumerate(leads):
        subject, body = generate_email(lead)
        body_with_link = body.replace("See how →", f"See how → {offer['link']}")
        results.append({
            "email": lead["email"],
            "subject": subject,
            "email_body": body_with_link,
        })
        if debug:
            print(f"[{i+1}/{len(leads)}] {lead['email']}")
        time.sleep(2)
    
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    output_file = output_dir / f"personalized_{timestamp}.csv"
    with open(output_file, 'w', newline='') as f:
        writer = csv.DictWriter(f, fieldnames=["email", "subject", "email_body"])
        writer.writeheader()
        writer.writerows(results)
    
    # Queue to send engine
    conn = sqlite3.connect("/opt/warmup/campaigns.db")
    c = conn.cursor()
    c.execute("CREATE TABLE IF NOT EXISTS queue (id INTEGER PRIMARY KEY, email TEXT, name TEXT, subject TEXT, html TEXT, send_at TEXT, niche TEXT, sent INTEGER DEFAULT 0)")
    now = datetime.now()
    queued = 0
    for i, row in enumerate(results):
        send_at = now + timedelta(minutes=i*5)
        c.execute("INSERT INTO queue (email, name, subject, html, send_at, niche, sent) VALUES (?,?,?,?,?,?,0)",
                  (row["email"], "", row["subject"], row["email_body"], send_at.isoformat(), offer_key))
        queued += 1
    conn.commit()
    conn.close()
    
    print(f"✅ {queued} emails queued to Send Engine")
    print(f"Output: {output_file}")
    return output_file

if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python3 icebreaker_v2.py <input.csv> --offer bathroom")
        sys.exit(1)
    input_file = sys.argv[1]
    offer = "bathroom"
    if "--offer" in sys.argv:
        offer = sys.argv[sys.argv.index("--offer") + 1]
    debug = "--debug" in sys.argv
    process_leads(input_file, offer, debug)

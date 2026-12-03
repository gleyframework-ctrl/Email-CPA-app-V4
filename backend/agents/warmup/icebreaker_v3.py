#!/usr/bin/env python3
import csv, sys, time, requests, sqlite3
from pathlib import Path
from datetime import datetime, timedelta

GEMINI_API_KEY = "AIzaSyAeAPZDMR_vJgRj7rP20eMXRC4B-Z0Qaw4"
GEMINI_URL = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key={GEMINI_API_KEY}"

SYSTEM_PROMPT = """You are a Fortune 500 cold email copywriter.

CRITICAL: You MUST write exactly 4 lines. Each line is a separate sentence.

Line 1: Specific trigger (mention their business or situation)
Line 2: Problem they likely face (one sentence)
Line 3: Social proof with specific result (company name + number)
Line 4: Soft CTA question (under 6 words)

EXAMPLE (copy this format exactly):

Saw you specialize in bathroom renovation.

Most contractors struggle to find ready-to-buy clients without wasting time.

We helped Texas Renovation fill their calendar with 12 leads in 30 days.

Worth a quick look?

RULES:
- Never say "our company" or "we provide"
- Never show raw URLs in the body
- Keep each line under 12 words
- Do not add extra lines or paragraphs
- Do not add a signature or closing

Now write an email for the person below:"""

OFFERS = {
    "bathroom": {
        "id": "31286",
        "link": "https://www.maxbounty.com/go/?id=31286&subid=icebreaker",
    },
}

def call_gemini(prompt):
    try:
        r = requests.post(GEMINI_URL, json={"contents": [{"parts": [{"text": prompt}]}], "generationConfig": {"temperature": 0.5, "maxOutputTokens": 200}}, timeout=30)
        return r.json()["candidates"][0]["content"]["parts"][0]["text"]
    except Exception as e:
        return f"Error: {e}"

def generate_email(lead):
    prompt = f"""{SYSTEM_PROMPT}

Business: {lead.get('keyword', 'bathroom renovation')}
Location: {lead.get('city', 'your area')}

Write exactly 4 lines. No extra text."""
    
    body = call_gemini(prompt)
    subject = f"Quick question about your {lead.get('keyword', 'business')}"
    
    # Clean up the body - remove any extra quotes or newlines
    lines = [l.strip() for l in body.split('\n') if l.strip()]
    body = '\n\n'.join(lines[:4])
    
    # Add the affiliate link as a button at the end
    body += f"\n\nðŸ‘‰í±‰ See how â†’ {OFFERS['bathroom']['link']}"
    
    return subject, body

def process_leads(input_file, offer_key, debug=False):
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
                "keyword": row.get("keyword", row.get("Keyword", "bathroom renovation")),
                "city": row.get("city", ""),
            })
    
    print(f"Processing {len(leads)} leads...")
    results = []
    for i, lead in enumerate(leads):
        subject, body = generate_email(lead)
        results.append({"email": lead["email"], "subject": subject, "email_body": body})
        if debug:
            print(f"[{i+1}/{len(leads)}] Generated for {lead['email']}")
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
    
    print(f"âœ… {queued} emails queued")
    return output_file

if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python3 icebreaker_v3.py <input.csv>")
        sys.exit(1)
    input_file = sys.argv[1]
    offer = "bathroom"
    if "--offer" in sys.argv:
        offer = sys.argv[sys.argv.index("--offer") + 1]
    debug = "--debug" in sys.argv
    process_leads(input_file, offer, debug)

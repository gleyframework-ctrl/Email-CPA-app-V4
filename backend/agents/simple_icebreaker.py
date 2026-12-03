#!/usr/bin/env python3
# -*- coding: utf-8 -*-
import csv, sys, time, requests, sqlite3
from pathlib import Path
from datetime import datetime, timedelta

GEMINI_API_KEY = "AIzaSyAeAPZDMR_vJgRj7rP20eMXRC4B-Z0Qaw4"
GEMINI_URL = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key={GEMINI_API_KEY}"

OFFERS = {
    "bathroom": {
        "link": "https://www.maxbounty.com/go/?id=31286&subid=icebreaker",
    },
}

PROMPT = """Write a cold email for a bathroom renovation contractor.

CRITICAL: You MUST write exactly 4 lines. Each line is a separate sentence on its own line.

Line 1: Mention their business (start with "Saw you...")
Line 2: State a common problem they face
Line 3: Give a specific example with a number
Line 4: Ask a soft yes/no question

EXAMPLE (copy this format exactly):

Saw you specialize in bathroom renovation.

Most contractors struggle to find ready-to-buy clients without wasting time.

We helped Texas Renovation fill their calendar with 12 leads in 30 days.

Worth a quick look?

Write ONLY the 4 lines. No greetings, no signoffs, no extra text."""

def get_email():
    try:
        r = requests.post(GEMINI_URL, json={"contents": [{"parts": [{"text": PROMPT}]}], "generationConfig": {"temperature": 0.5, "maxOutputTokens": 200}}, timeout=30)
        text = r.json()["candidates"][0]["content"]["parts"][0]["text"]
        lines = [l.strip() for l in text.split('\n') if l.strip()]
        body = '\n\n'.join(lines[:4])
        body += f"\n\nðŸ‘‰í±‰ See how -> {OFFERS['bathroom']['link']}"
        return body
    except Exception as e:
        return f"Error: {e}"

def process(input_file):
    leads = []
    with open(input_file) as f:
        reader = csv.DictReader(f)
        for row in reader:
            email = row.get("email", "").strip()
            if email and "@" in email:
                leads.append(email)
    
    print(f"Processing {len(leads)} leads...")
    results = []
    for i, email in enumerate(leads):
        body = get_email()
        results.append({"email": email, "subject": "Quick question about your business", "body": body})
        print(f"[{i+1}/{len(leads)}] Generated for {email}")
        time.sleep(2)
    
    out_dir = Path("/opt/warmup/leads/personalized")
    out_dir.mkdir(exist_ok=True)
    out_file = out_dir / f"personalized_{datetime.now().strftime('%Y%m%d_%H%M%S')}.csv"
    with open(out_file, 'w', newline='') as f:
        writer = csv.DictWriter(f, fieldnames=["email", "subject", "body"])
        writer.writeheader()
        writer.writerows(results)
    
    conn = sqlite3.connect("/opt/warmup/campaigns.db")
    c = conn.cursor()
    c.execute("CREATE TABLE IF NOT EXISTS queue (id INTEGER PRIMARY KEY, email TEXT, name TEXT, subject TEXT, html TEXT, send_at TEXT, niche TEXT, sent INTEGER DEFAULT 0)")
    now = datetime.now()
    queued = 0
    for i, row in enumerate(results):
        send_at = now + timedelta(minutes=i*5)
        c.execute("INSERT INTO queue (email, name, subject, html, send_at, niche, sent) VALUES (?,?,?,?,?,?,0)",
                  (row["email"], "", row["subject"], row["body"], send_at.isoformat(), "bathroom"))
        queued += 1
    conn.commit()
    conn.close()
    
    print(f"\nâœ… {queued} emails queued")
    print(f"Output: {out_file}")

if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python3 simple_icebreaker.py <input.csv>")
        sys.exit(1)
    process(sys.argv[1])

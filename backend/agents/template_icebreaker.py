#!/usr/bin/env python3
# -*- coding: utf-8 -*-
import csv, sys, sqlite3
from pathlib import Path
from datetime import datetime, timedelta

OFFERS = {
    "bathroom": {
        "link": "https://www.maxbounty.com/go/?id=31286&subid=icebreaker",
    },
}

# Fortune 500 email template
TEMPLATE = """Saw you specialize in bathroom renovation.

Most contractors struggle to find ready-to-buy clients without wasting time.

We helped Texas Renovation fill their calendar with 12 leads in 30 days.

Worth a quick look?

ðŸ‘‰í±‰ See how -> {link}"""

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
        body = TEMPLATE.format(link=OFFERS["bathroom"]["link"])
        results.append({"email": email, "subject": "Quick question about your business", "body": body})
        print(f"[{i+1}/{len(leads)}] Generated for {email}")
    
    out_dir = Path("/opt/warmup/leads/personalized")
    out_dir.mkdir(exist_ok=True)
    out_file = out_dir / f"personalized_{datetime.now().strftime('%Y%m%d_%H%M%S')}.csv"
    with open(out_file, 'w', newline='') as f:
        writer = csv.DictWriter(f, fieldnames=["email", "subject", "body"])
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
                  (row["email"], "", row["subject"], row["body"], send_at.isoformat(), "bathroom"))
        queued += 1
    conn.commit()
    conn.close()
    
    print(f"\nâœ… {queued} emails queued")
    print(f"Output: {out_file}")

if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python3 template_icebreaker.py <input.csv>")
        sys.exit(1)
    process(sys.argv[1])

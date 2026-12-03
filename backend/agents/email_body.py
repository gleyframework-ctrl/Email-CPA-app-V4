import csv, sys, os, json, time, requests
from pathlib import Path
from datetime import datetime

GROQ_API_KEY = os.getenv("GROQ_API_KEY", "")
GROQ_MODEL = os.getenv("GROQ_MODEL", "groq/compound")

def clean_text(s):
    if not s:
        return s
    replacements = [("\u2019", "-"), ("\u201c", "'"), ("\u2018", "'"), ("\u201d", "'"), ("\u2013", "-"), ("\u2014", "-"), ("\u2026", "...")]
    for a, b in replacements:
        s = s.replace(a, b)
    return s

def call(prompt):
    if not GROQ_API_KEY:
        return ""
    for attempt in range(3):
        try:
            r = requests.post("https://api.groq.com/openai/v1/chat/completions",
                headers={"Authorization": "Bearer " + GROQ_API_KEY},
                json={"model": GROQ_MODEL, "messages": [{"role": "user", "content": prompt}], "max_tokens": 4096, "temperature": 0.7},
                timeout=90)
            if r.status_code == 200:
                return clean_text(r.json()["choices"][0]["message"].get("content") or "")
            if r.status_code == 429:
                time.sleep(5 * (attempt + 1))
                continue
            return ""
        except Exception:
            time.sleep(3)
    return ""

def run(csv_path):
    with open(csv_path, newline='', encoding='utf-8-sig', errors='replace') as f:
        rows = list(csv.DictReader(f))
    
    if not rows:
        print("ERROR: No rows in input CSV")
        return None
    
    out_rows = []
    for row in rows:
        email = row.get("email", "")
        name = row.get("first_name", "")
        url = row.get("source_url", "")
        
        # Generate a polished, long-form email body
        prompt = f"Write a professional, persuasive cold email to {name} at {url}. The goal is to start a conversation. Keep it under 150 words. Be friendly, direct, and focus on their pain points. Return ONLY the email body text, no subject line."
        
        body = call(prompt)
        if not body:
            body = f"Hi {name},\n\nI came across {url} and wanted to reach out.\n\nBest,\nIncome Engine"
        
        row["email_body_long"] = body
        out_rows.append(row)
        time.sleep(1)
    
    if not out_rows:
        print("ERROR: No rows generated")
        return None
    
    op = Path(__file__).parent / "leads" / "bodies" / ("b_" + datetime.now().strftime("%H%M%S") + ".csv")
    op.parent.mkdir(parents=True, exist_ok=True)
    with open(op, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(out_rows[0].keys()))
        w.writeheader()
        w.writerows(out_rows)
    return op

if __name__ == "__main__":
    print("Done: " + str(run(sys.argv[1])))

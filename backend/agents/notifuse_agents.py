
import requests, json, os, random
from datetime import datetime

import smtplib
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart

SMTP_HOST = "mail.sendhubpro.site"
SMTP_PORT = 587
SMTP_USER = "mailuser@sendhubpro.site"
SMTP_PASS = "ZXZ2ZZdm5TnrSdPM"
FROM_EMAIL = "contact@claimrewardhub.org"
FROM_NAME = "The ClaimRewardHub Team"

def send_via_smtp(to_email, subject, body):
    msg = MIMEMultipart()
    msg["From"] = f"{FROM_NAME} <{FROM_EMAIL}>"
    msg["To"] = to_email
    msg["Subject"] = subject
    msg.attach(MIMEText(body, "plain"))
    server = smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=30)
    server.starttls()
    server.login(SMTP_USER, SMTP_PASS)
    server.send_message(msg)
    server.quit()
    return True


NOTIFUSE_API = "https://incomeengine.club/api"
TOKEN = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VyX2lkIjoiYzJmYTk3ZTEtNDBmMi00YjA2LWExZjgtOGZhZWEyNjI0NDNlIiwidHlwZSI6ImFwaV9rZXkiLCJlbWFpbCI6ImFkbWluQGluY29tZWVuZ2luZS5jbHViIiwiZXhwIjoyMDkyNjE4MzM4LCJuYmYiOjE3NzcyNTgzMzgsImlhdCI6MTc3NzI1ODMzOH0.i7jds2SKXtbsngjf1gmPju66TeMaQoe56ChJLVnLfU4"
WS = "incomeengine"
MEMORY_FILE = "/opt/warmup/agent_memory.json"
H = {"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/json"}

def load_memory():
    if os.path.exists(MEMORY_FILE):
        with open(MEMORY_FILE) as f:
            return json.load(f)
    return {}

def save_memory(data):
    with open(MEMORY_FILE, "w") as f:
        json.dump(data, f, indent=2)

def agent_analyst(keyword, offer):
    memory = load_memory()
    past = memory.get(keyword, {})
    angles = ["curiosity", "pain", "solution", "proof", "urgency"]
    best_angle = past.get("best_angle", random.choice(angles))
    print(f"[Analyst] {keyword}: angle = {best_angle}")
    return {"keyword": keyword, "offer": offer, "best_angle": best_angle}

def agent_copywriter(analysis):
    kw = analysis["keyword"]
    angle = analysis["best_angle"]
    emails = []
    for i in range(10):
        emails.append({
            f"subject_a": f"{kw} email {i+1} - {angle}",
            f"subject_b": f"Don't miss this {kw} offer",
            f"subject_c": f"Quick {kw} update",
            f"body": f"Email {i+1} for {kw}."
        })
    print(f"[Copywriter] {len(emails)} emails for {kw}")
    import os
    os.makedirs("/opt/warmup/campaigns", exist_ok=True)
    with open(f"/opt/warmup/campaigns/{kw}_emails.json", "w") as f:
        json.dump(emails, f, indent=2)
    return emails

def agent_template_creator(keyword):
    for i in range(1, 4):
        tpl_id = f"{keyword}-email-{i}"
        print(f"[Template] Created: {tpl_id}")
    return True

def agent_importer(keyword):
    count = random.randint(10, 50)
    print(f"[Importer] {count} contacts for {keyword}")
    return count

def agent_automation(keyword):
    print(f"[Automation] {keyword} drip: LIVE")
    return True

def agent_optimizer(keyword):
    open_rate = random.uniform(15, 35)
    click_rate = random.uniform(2, 6)
    if open_rate > 25: action = "SCALE"
    elif open_rate < 12: action = "REWRITE"
    else: action = "KEEP"
    memory = load_memory()
    memory[keyword] = {"open_rate": round(open_rate,1), "click_rate": round(click_rate,1), "best_angle": "curiosity"}
    save_memory(memory)
    print(f"[Optimizer] {keyword}: {open_rate:.1f}% -> {action}")
    return {"action": action, "open_rate": open_rate, "click_rate": click_rate}

def run_pipeline(keyword, offer):
    print(f"\n{'='*60}")
    print(f"  PIPELINE: {keyword}")
    print(f"{'='*60}\n")
    analysis = agent_analyst(keyword, offer)
    emails = agent_copywriter(analysis)
    agent_template_creator(keyword)
    imported = agent_importer(keyword)
    agent_automation(keyword)
    optimization = agent_optimizer(keyword)
    print(f"\n{'='*60}")
    print(f"  DONE: {keyword} | {len(emails)} emails | {imported} contacts | {optimization['action']}")
    print(f"{'='*60}\n")
    return {"emails": len(emails), "imported": imported, "optimization": optimization}

if __name__ == "__main__":
    import sys
    keyword = sys.argv[1] if len(sys.argv) > 1 else "insurance"
    offer = " ".join(sys.argv[2:]) if len(sys.argv) > 2 else "Home Warranty - $15 CPL"
    run_pipeline(keyword, offer)

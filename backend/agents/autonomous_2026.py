import os, json, time, random, smtplib
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
from datetime import datetime

SMTP_HOST = "mail.sendhubpro.site"
SMTP_PORT = 587
SMTP_USER = "mailuser@sendhubpro.site"
SMTP_PASS = "ZXZ2ZZdm5TnrSdPM"
FROM_EMAIL = "contact@claimrewardhub.org"
FROM_NAME = "The ClaimRewardHub Team"
STATE_FILE = "/opt/warmup/state_2026.json"
SEED_FILE = "/opt/warmup/coop_seeds.json"

SUBJECTS = [
    "Re: Following up on our chat",
    "Quick question for you",
    "Thought you might find this useful",
    "Just checking in", "Updates from our side",
    "Friendly hello", "Catching up",
    "A quick note for you", "Weekly roundup",
    "Something I wanted to share",
]

BODIES = [
    "Hey! Just checking in. Hope everything is going well.",
    "Quick follow-up. Any updates you'd like to share?",
    "I came across something that reminded me of our discussion.",
    "Just a friendly hello from our team.",
    "Wanted to share some updates. Nothing urgent.",
    "Hope you're having a great week!",
    "Quick note: we're making some improvements.",
    "Checking in to see how things are progressing.",
]

if os.path.exists(SEED_FILE):
    with open(SEED_FILE) as f:
        seed_data = json.load(f)
    all_seeds = []
    for provider, emails in seed_data.items():
        all_seeds.extend(emails)
else:
    all_seeds = ["gleyaccess@gmail.com", "gleyskool@gmail.com", "gleyframework@gmail.com"]

if os.path.exists(STATE_FILE):
    with open(STATE_FILE) as f:
        state = json.load(f)
    start_date = datetime.fromisoformat(state["start_date"])
else:
    start_date = datetime.now()
    state = {"start_date": start_date.isoformat(), "total_sent": 0}

day = (datetime.now() - start_date).days + 1

if day <= 2: base = 20
elif day <= 4: base = 40
elif day <= 6: base = 80
elif day <= 8: base = 150
elif day <= 10: base = 300
elif day <= 12: base = 500
elif day <= 14: base = 800
elif day <= 16: base = 1200
elif day <= 18: base = 2000
elif day <= 21: base = 3000
else: base = 5000

daily = int(base * random.uniform(0.88, 1.12))

print(f"Day {day} | Volume: {daily} | Seeds: {len(all_seeds)}")

sent = 0
errors = 0

for i in range(daily):
    seed = random.choice(all_seeds)
    subject = random.choice(SUBJECTS)
    body = random.choice(BODIES)
    
    msg = MIMEMultipart()
    msg["From"] = f"{FROM_NAME} <{FROM_EMAIL}>"
    msg["To"] = seed
    msg["Subject"] = subject
    msg.attach(MIMEText(body, "plain"))
    
    try:
        server = smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=30)
        server.starttls()
        server.login(SMTP_USER, SMTP_PASS)
        server.send_message(msg)
        server.quit()
        sent += 1
    except:
        errors += 1
        if errors > 10:
            break
    
    if sent % 5 == 0:
        print(f"  {sent}/{daily}")
    
    time.sleep(random.uniform(0.5, 2))

state["total_sent"] += sent
with open(STATE_FILE, "w") as f:
    json.dump(state, f)

print(f"Done! {sent} sent | Total: {state['total_sent']}")

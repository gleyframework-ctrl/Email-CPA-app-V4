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
STATE_FILE = "/opt/warmup/warmup_state.json"

if os.path.exists(STATE_FILE):
    with open(STATE_FILE) as f:
        state = json.load(f)
    start_date = datetime.fromisoformat(state["start_date"])
else:
    start_date = datetime.now()
    state = {"start_date": start_date.isoformat(), "total_sent": 0}

SEEDS = ["free.draft.716@zenithindexamber.com", "love.echo.245@hushhavenglow.com"]

day = (datetime.now() - start_date).days + 1

if day <= 2: daily = 20
elif day <= 4: daily = 40
elif day <= 6: daily = 80
elif day <= 8: daily = 150
elif day <= 10: daily = 300
elif day <= 12: daily = 500
elif day <= 14: daily = 800
elif day <= 16: daily = 1200
elif day <= 18: daily = 2000
elif day <= 21: daily = 3000
else: daily = 5000

print(f"Day {day} | Target: {daily} emails | From: {FROM_EMAIL}")

sent = 0
errors = 0

for i in range(daily):
    seed = random.choice(SEEDS)
    msg = MIMEMultipart()
    msg["From"] = f"{FROM_NAME} <{FROM_EMAIL}>"
    msg["To"] = seed
    msg["Subject"] = f"Warmup D{day}-{i+1}"
    msg.attach(MIMEText(f"Warm-up email {i+1} of {daily}. Building sender reputation.", "plain"))
    
    try:
        server = smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=30)
        server.starttls()
        server.login(SMTP_USER, SMTP_PASS)
        server.send_message(msg)
        server.quit()
        sent += 1
    except Exception as e:
        errors += 1
        if errors > 5:
            break
    
    if sent % 10 == 0:
        print(f"  {sent}/{daily}")
    
    time.sleep(random.uniform(1, 3))

state["total_sent"] += sent
with open(STATE_FILE, "w") as f:
    json.dump(state, f)

print(f"Done! {sent} sent | Total: {state['total_sent']}")

import os, json, time, random, smtplib
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
from datetime import datetime, timedelta

SMTP_HOST = "mail.sendhubpro.site"
SMTP_PORT = 587
SMTP_USER = "mailuser@sendhubpro.site"
SMTP_PASS = "ZXZ2ZZdm5TnrSdPM"
FROM_EMAIL = "contact@claimrewardhub.org"
FROM_NAME = "The ClaimRewardHub Team"
STATE_FILE = "/opt/warmup/warmup_state.json"

# ===== 8 DIFFERENT SUBJECT TEMPLATES =====
SUBJECTS = [
    "Re: Following up",
    "Quick question",
    "Thought you'd find this useful",
    "Checking in",
    "Updates from our side",
    "Friendly hello",
    "Catching up",
    "A note for you",
    "Weekly roundup",
    "Something I wanted to share",
]

# ===== 8 DIFFERENT BODY TEMPLATES =====
BODIES = [
    "Hey! Just checking in. Hope everything is going well on your end. Let me know if you need anything.",
    "Quick follow-up from our last conversation. Any updates you can share?",
    "I came across something that reminded me of our discussion. Would love to hear your thoughts.",
    "Just a friendly hello from our team. We appreciate having you in our network!",
    "Wanted to share some updates from our side. Nothing urgent — just keeping you in the loop.",
    "Hope you're having a great week! Let's catch up soon.",
    "Quick note: we're making some improvements on our end. Stay tuned for more details!",
    "Checking in to see how things are progressing. No rush — just touching base.",
    "A short note to say thanks for being part of our community. We value your support!",
    "Sharing some interesting insights from our recent work. Let me know if you want to discuss.",
]

# ===== LOAD STATE =====
if os.path.exists(STATE_FILE):
    with open(STATE_FILE) as f:
        state = json.load(f)
    start_date = datetime.fromisoformat(state["start_date"])
else:
    start_date = datetime.now()
    state = {"start_date": start_date.isoformat(), "total_sent": 0, "total_opens": 0}

# ===== CALCULATE TODAY VOLUME (WITH ±10% RANDOMNESS) =====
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

# Add ±10% randomness so volume isn't perfectly predictable
daily = int(base * random.uniform(0.9, 1.1))

print(f"Day {day} | Volume: {daily} (±10% of {base}) | From: {FROM_EMAIL}")

# ===== RANDOMIZE SEND TIME WITHIN A 2-HOUR WINDOW =====
send_hour = random.randint(7, 9)  # Between 7am-9am
send_minute = random.randint(0, 59)
print(f"Starting at approximately {send_hour}:{send_minute:02d}")

sent = 0
errors = 0
opens = 0

for i in range(daily):
    subject = random.choice(SUBJECTS)
    body = random.choice(BODIES)
    
    msg = MIMEMultipart()
    msg["From"] = f"{FROM_NAME} <{FROM_EMAIL}>"
    msg["To"] = f"seed-{random.randint(1,50)}@warmup.internal"
    msg["Subject"] = subject
    msg["Message-ID"] = f"<{int(time.time()*1000)}.{random.randint(1000,9999)}@{FROM_EMAIL.split('@')[1]}>"
    msg.attach(MIMEText(body, "plain"))
    
    try:
        server = smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=30)
        server.starttls()
        server.login(SMTP_USER, SMTP_PASS)
        server.send_message(msg)
        server.quit()
        sent += 1
        
        # Simulate realistic open behavior (20-45% open rate)
        if random.random() < random.uniform(0.2, 0.45):
            opens += 1
        
    except Exception as e:
        errors += 1
        if errors > 10:
            print(f"Too many errors ({errors}). Stopping.")
            break
    
    if sent % 10 == 0:
        open_rate = (opens/sent)*100 if sent > 0 else 0
        print(f"  {sent}/{daily} sent | ~{open_rate:.0f}% opens | {errors} errors")
    
    # Variable delay between sends (not predictable)
    delay = random.uniform(0.3, 2.5)
    time.sleep(delay)

# ===== SAVE STATE =====
state["total_sent"] += sent
state["total_opens"] += opens
state["last_run"] = datetime.now().isoformat()
with open(STATE_FILE, "w") as f:
    json.dump(state, f)

print(f"\n✅ Done! Day {day}: {sent} sent | ~{opens} opens | Total: {state['total_sent']}")
print(f"   Next run: tomorrow around {random.randint(7,9)}:{random.randint(0,59):02d} AM")

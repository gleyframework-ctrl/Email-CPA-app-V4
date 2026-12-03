#!/usr/bin/env python3
import smtplib
import random
import time
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart

MAILBOXES = [
    {"email": "info@claimrewardhub.org", "smtp": "64.188.8.251", "user": "mailuser@claimrewardhub.org", "pass": "TrulyInbox2026!"},
    {"email": "hello@claimrewardhub.org", "smtp": "64.188.8.251", "user": "mailuser@claimrewardhub.org", "pass": "TrulyInbox2026!"},
    {"email": "offers@claimrewardhub.online", "smtp": "198.23.249.106", "user": "mailuser@claimrewardhub.online", "pass": "PNmmImavkWpeamVB"},
    {"email": "info@claimrewardhub.online", "smtp": "198.23.249.106", "user": "mailuser@claimrewardhub.online", "pass": "PNmmImavkWpeamVB"},
]

def send_email(from_mb, to_mb, subject, body):
    msg = MIMEMultipart()
    msg["From"] = from_mb["email"]
    msg["To"] = to_mb["email"]
    msg["Subject"] = subject
    msg.attach(MIMEText(body, "plain"))
    try:
        with smtplib.SMTP(from_mb["smtp"], 587, timeout=30) as s:
            s.starttls()
            s.login(from_mb["user"], from_mb["pass"])
            s.sendmail(from_mb["email"], to_mb["email"], msg.as_string())
        return True
    except Exception as e:
        print(f"Send error: {e}")
        return False

def main():
    print("Warm-up started. Sending between your mailboxes...")
    while True:
        random.shuffle(MAILBOXES)
        for i, from_mb in enumerate(MAILBOXES):
            to_mb = MAILBOXES[(i+1) % len(MAILBOXES)]
            if from_mb["email"] == to_mb["email"]:
                continue
            subject = f"Quick note {random.randint(100,999)}"
            body = f"Hi,\n\nJust checking in. Let me know your thoughts.\n\nBest,\n{from_mb['email'].split('@')[0]}"
            if send_email(from_mb, to_mb, subject, body):
                print(f"Sent: {from_mb['email']} -> {to_mb['email']}")
                time.sleep(random.randint(60, 180))
        time.sleep(300)

if __name__ == "__main__":
    main()

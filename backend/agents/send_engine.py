#!/usr/bin/env python3
import smtplib
import sqlite3
import time
from datetime import datetime
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart

DB_PATH = "/opt/warmup/campaigns.db"
SMTP_HOST = "127.0.0.1"
SMTP_PORT = 2525
FROM_EMAIL = "offers@claimrewardhub.org"

SENDER_NAMES = {
    "bathroom": "Bathroom Renovation Guide",
    "windows": "Window Replacement Experts",
    "homerepair": "HomeFix Specialist",
    "rto": "Rent to Own Advisors",
}
DEFAULT_SENDER = "Income Engine"

def get_sender_name(niche):
    return SENDER_NAMES.get(niche, DEFAULT_SENDER)

def send_email(to_email, subject, html_body, niche):
    sender_name = get_sender_name(niche)
    msg = MIMEMultipart('alternative')
    msg['From'] = f"{sender_name} <{FROM_EMAIL}>"
    msg['To'] = to_email
    msg['Subject'] = subject
    msg.attach(MIMEText(html_body, 'html'))

    try:
        with smtplib.SMTP(SMTP_HOST, SMTP_PORT) as server:
            server.send_message(msg)
        return True
    except Exception as e:
        print(f"Send error to {to_email}: {e}")
        return False

def main():
    print("Send Engine started with KumoMTA on port 2525")
    while True:
        conn = sqlite3.connect(DB_PATH)
        c = conn.cursor()
        now = datetime.now().isoformat()
        c.execute("SELECT id, email, subject, html, niche FROM queue WHERE sent=0 AND send_at <= ? ORDER BY send_at LIMIT 10", (now,))
        rows = c.fetchall()
        for row in rows:
            email_id, to_email, subject, html, niche = row
            if send_email(to_email, subject, html, niche):
                c.execute("UPDATE queue SET sent=1 WHERE id=?", (email_id,))
                conn.commit()
                print(f"Sent {to_email} (niche: {niche})")
            else:
                print(f"Failed {to_email}")
            time.sleep(5)
        conn.close()
        time.sleep(30)

if __name__ == "__main__":
    main()

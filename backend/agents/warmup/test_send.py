#!/usr/bin/env python3
import smtplib
from email.mime.text import MIMEText

SMTP_HOST = "mail.sendhubpro.site"
SMTP_PORT = 587
SMTP_USER = "mailuser@sendhubpro.site"
SMTP_PASS = "ZXZ2ZZdm5TnrSdPM"
FROM_EMAIL = "contact@claimrewardhub.org"
FROM_NAME = "Claim Reward Hub Pro Team"

def send_email(to_email, subject, body_html):
    msg = MIMEText(body_html, 'html')
    msg['Subject'] = subject
    msg['From'] = f"{FROM_NAME} <{FROM_EMAIL}>"
    msg['To'] = to_email
    
    with smtplib.SMTP(SMTP_HOST, SMTP_PORT) as server:
        server.starttls()
        server.login(SMTP_USER, SMTP_PASS)
        server.send_message(msg)
    print(f"✅ Email sent to {to_email}")

# Test
send_email("gleyskool@gmail.com", "Test from Script", "<h1>Hello</h1><p>This is a test from your Python script.</p>")

#!/usr/bin/env python3
# -*- coding: utf-8 -*-
import smtplib
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
from email_templates import format_professional_email

SMTP_HOST = "mail.sendhubpro.site"
SMTP_PORT = 587
SMTP_USER = "mailuser@sendhubpro.site"
SMTP_PASS = "ZXZ2ZZdm5TnrSdPM"
FROM_EMAIL = "contact@claimrewardhub.org"
FROM_NAME = "Claim Reward Hub Pro Team"

def send_professional_email(to_email, subject, body_text, recipient_name="Valued Customer"):
    html_body = format_professional_email(subject, body_text, recipient_name)
    
    msg = MIMEMultipart('alternative')
    msg['Subject'] = subject
    msg['From'] = f"{FROM_NAME} <{FROM_EMAIL}>"
    msg['To'] = to_email
    
    html_part = MIMEText(html_body, 'html')
    msg.attach(html_part)
    
    with smtplib.SMTP(SMTP_HOST, SMTP_PORT) as server:
        server.starttls()
        server.login(SMTP_USER, SMTP_PASS)
        server.send_message(msg)
    
    print(f"Email sent to {to_email}")
    return True

def test():
    test_body = "We recently helped a family save 30% on their insurance premiums. The joy they felt was immense. This story isn't unique. It could be you too. Click below to get your free quote."
    send_professional_email("gleyskool@gmail.com", "The insurance secret they hide", test_body)

if __name__ == "__main__":
    test()

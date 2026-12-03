#!/usr/bin/env python3
# -*- coding: utf-8 -*-
import requests
import sys

MAUTIC_URL = "http://localhost:8080"
MAUTIC_USER = "gleycapo"
MAUTIC_PASS = "&&MAUTICapa11"

def api_get(endpoint):
    url = f"{MAUTIC_URL}/api/{endpoint}"
    r = requests.get(url, auth=(MAUTIC_USER, MAUTIC_PASS), timeout=30)
    return r.json()

def api_post(endpoint, data):
    url = f"{MAUTIC_URL}/api/{endpoint}"
    r = requests.post(url, auth=(MAUTIC_USER, MAUTIC_PASS), json=data, timeout=30)
    return r.json()

def create_contact(email, firstname="", lastname=""):
    return api_post("contacts/new", {"email": email, "firstname": firstname, "lastname": lastname})

def create_segment(name):
    alias = name.lower().replace(" ", "_")
    return api_post("segments/new", {"name": name, "alias": alias, "isPublished": True})

def create_email(name, subject, html, segment_ids, from_name="Claim Reward Hub Pro Team", from_email="contact@claimrewardhub.org"):
    data = {
        "name": name,
        "subject": subject,
        "language": "en",
        "emailType": "list",
        "isPublished": True,
        "fromAddress": from_email,
        "fromName": from_name,
        "customHtml": html,
        "template": "blank",
        "lists": segment_ids
    }
    return api_post("emails/new", data)

def send_email(email_id):
    return api_post(f"emails/{email_id}/send", {})

def test():
    print("Testing Mautic API...")
    try:
        contacts = api_get("contacts")
        print(f"Contacts: {contacts.get('total', 0)} contacts found")
        
        # Try to create a test email
        email = create_email("Test API Email", "Test Subject", "<h1>Test</h1>", [1])
        print(f"Email created: ID {email.get('email', {}).get('id')}")
        
        print("SUCCESS: Mautic API is working!")
    except Exception as e:
        print(f"ERROR: {e}")

if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "test":
        test()
    else:
        print("Usage: python mautic_agent.py test")

# ============================================================
# DIRECT SMTP SENDING (Bypasses Mautic queue)
# ============================================================

import smtplib
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart

SMTP_HOST = "mail.sendhubpro.site"
SMTP_PORT = 587
SMTP_USER = "mailuser@sendhubpro.site"
SMTP_PASS = "ZXZ2ZZdm5TnrSdPM"
FROM_EMAIL = "contact@claimrewardhub.org"
FROM_NAME = "Claim Reward Hub Pro Team"

def send_email_direct(to_email, subject, body_html, recipient_name="Valued Customer"):
    """Send email directly via SMTP — bypasses Mautic queue completely"""
    
    msg = MIMEMultipart('alternative')
    msg['Subject'] = subject
    msg['From'] = f"{FROM_NAME} <{FROM_EMAIL}>"
    msg['To'] = to_email
    
    # Create HTML email
    html_part = MIMEText(body_html, 'html')
    msg.attach(html_part)
    
    with smtplib.SMTP(SMTP_HOST, SMTP_PORT) as server:
        server.starttls()
        server.login(SMTP_USER, SMTP_PASS)
        server.send_message(msg)
    
    print(f"✅ Email sent directly to {to_email}")
    return True

def send_campaign_direct(contacts, email_sequences):
    """Send full campaign directly via SMTP (no Mautic)"""
    results = []
    for contact in contacts:
        email = contact.get('email')
        name = contact.get('name', 'Valued Customer')
        for seq in email_sequences:
            send_email_direct(email, seq['subject'], seq['body'], name)
        results.append({'email': email, 'status': 'sent'})
    return results

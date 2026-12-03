#!/usr/bin/env python3
# -*- coding: utf-8 -*-
from test_send import send_email
from virtual_team_v4 import run_virtual_team
import time
import sys

def run_campaign(niche, offer, recipient_email):
    print(f"\n Starting campaign for: {niche}")
    print(f"Offer: {offer}")
    print(f"Recipient: {recipient_email}\n")
    
    campaign = run_virtual_team(niche, offer)
    
    for i, email in enumerate(campaign['emails'], 1):
        subject = email['subject_a']
        body = f"<html><body><h1>{subject}</h1><p>{email['body']}</p></body></html>"
        send_email(recipient_email, subject, body)
        print(f"Email {i}/10 sent: {subject[:40]}...")
        time.sleep(3)
    
    print(f"\n Campaign complete for {niche}!")
    return campaign

if __name__ == "__main__":
    if len(sys.argv) < 3:
        print("Usage: python auto_campaign.py <niche> <offer> [recipient]")
        print("Example: python auto_campaign.py insurance 'Free Quote' gleyskool@gmail.com")
        sys.exit(1)
    
    niche = sys.argv[1]
    offer = sys.argv[2]
    recipient = sys.argv[3] if len(sys.argv) > 3 else "gleyskool@gmail.com"
    
    run_campaign(niche, offer, recipient)

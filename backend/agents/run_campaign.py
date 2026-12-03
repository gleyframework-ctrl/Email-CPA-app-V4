#!/usr/bin/env python3
# -*- coding: utf-8 -*-
from send_professional import send_professional_email
from virtual_team_v4 import run_virtual_team
import time
import sys

def run_campaign(niche, offer, recipient_email):
    print(f"\nStarting campaign for: {niche}")
    
    campaign = run_virtual_team(niche, offer)
    emails = campaign.get('emails', [])
    
    for i, email in enumerate(emails, 1):
        subject = email.get('subject_a', 'Special Offer')
        body = email.get('body', '')
        
        send_professional_email(recipient_email, subject, body)
        print(f"Email {i}/{len(emails)} sent")
        time.sleep(3)
    
    print(f"Campaign complete for {niche}")
    return True

if __name__ == "__main__":
    if len(sys.argv) < 3:
        print("Usage: python run_campaign.py <niche> <offer> [recipient]")
        sys.exit(1)
    
    niche = sys.argv[1]
    offer = sys.argv[2]
    recipient = sys.argv[3] if len(sys.argv) > 3 else "gleyskool@gmail.com"
    
    run_campaign(niche, offer, recipient)

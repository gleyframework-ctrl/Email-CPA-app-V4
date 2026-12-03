#!/usr/bin/env python3
# -*- coding: utf-8 -*-
from send_professional import send_professional_email
from virtual_team_v4 import run_virtual_team
import time
import sys

def run_pro_campaign(niche, offer, recipient_email, recipient_name="Valued Customer"):
    """Run full campaign with professional email formatting"""
    
    print(f"\n{'='*60}")
    print(f"Starting campaign for: {niche}")
    print(f"Offer: {offer}")
    print(f"Recipient: {recipient_email}")
    print(f"{'='*60}\n")
    
    # Generate 10 emails with AI
    campaign = run_virtual_team(niche, offer)
    
    # Send all 10 emails with professional formatting
    for i, email in enumerate(campaign['emails'], 1):
        subject = email['subject_a']
        body_text = email['body']
        
        send_professional_email(recipient_email, subject, body_text, recipient_name)
        print(f"âœ… Professional Email {i}/10 sent: {subject[:40]}...")
        time.sleep(5)  # Delay between emails
    
    print(f"\nðŸŽ‰í¾‰ Professional campaign complete for {niche}!")
    return campaign

if __name__ == "__main__":
    if len(sys.argv) < 3:
        print("Usage: python auto_campaign_pro.py <niche> <offer> [recipient]")
        print("Example: python auto_campaign_pro.py insurance 'Free Quote' gleyskool@gmail.com")
        sys.exit(1)
    
    niche = sys.argv[1]
    offer = sys.argv[2]
    recipient = sys.argv[3] if len(sys.argv) > 3 else "gleyskool@gmail.com"
    
    run_pro_campaign(niche, offer, recipient)

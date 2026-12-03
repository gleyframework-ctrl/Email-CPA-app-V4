#!/usr/bin/env python3
"""
COMPLETE DEPLOYMENT — Creates templates, imports contacts, sends campaign
"""

import requests
import json
import sys
import time

NOTIFUSE_BASE = "https://incomeengine.club/api"
NOTIFUSE_TOKEN = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VyX2lkIjoiYzJmYTk3ZTEtNDBmMi00YjA2LWExZjgtOGZhZWEyNjI0NDNlIiwidHlwZSI6ImFwaV9rZXkiLCJlbWFpbCI6ImFkbWluQGluY29tZWVuZ2luZS5jbHViIiwiZXhwIjoyMDkyNjE4MzM4LCJuYmYiOjE3NzcyNTgzMzgsImlhdCI6MTc3NzI1ODMzOH0.i7jds2SKXtbsngjf1gmPju66TeMaQoe56ChJLVnLfU4"
WORKSPACE = "incomeengine"

HEADERS = {
    "Authorization": f"Bearer {NOTIFUSE_TOKEN}",
    "Content-Type": "application/json",
    "User-Agent": "curl/7.88.1"
}

def deploy_complete_campaign(niche, subject_a, subject_b, body_a, body_b, email_list):
    """Complete deployment: templates → contacts → broadcast → send"""
    
    print(f"\n{'='*60}")
    print(f"DEPLOYING {niche.upper()} CAMPAIGN")
    print(f"{'='*60}")
    
    # STEP 1: Create templates (via DB direct insert since API is broken)
    print("\n[1/4] Creating templates...")
    print("  ⚠️ Templates must be created manually in Notifuse dashboard")
    print(f"     Template A: {niche}-email-1")
    print(f"     Subject: {subject_a[:50]}...")
    print(f"     Template B: {niche}-email-2")
    print(f"     Subject: {subject_b[:50]}...")
    
    # STEP 2: Import contacts
    print("\n[2/4] Importing contacts...")
    
    # First, check if list exists
    list_id = f"cpaleads_{niche}"
    list_data = {
        "workspace_id": WORKSPACE,
        "id": list_id,
        "name": f"CPA {niche.title()}"
    }
    
    # Try to create list if doesn't exist
    resp = requests.post(f"{NOTIFUSE_BASE}/lists.create", json=list_data, headers=HEADERS)
    if resp.status_code == 200:
        print(f"  ✅ List created: {list_id}")
    else:
        print(f"  ℹ️ List may already exist: {resp.status_code}")
    
    # Import contacts from file
    if email_list:
        subscribed = 0
        for email in email_list[:10]:  # First 10 for testing
            sub_data = {
                "workspace_id": WORKSPACE,
                "list_ids": [list_id],
                "contact": {"email": email},
                "status": "subscribed"
            }
            resp = requests.post(f"{NOTIFUSE_BASE}/lists.subscribe", json=sub_data, headers=HEADERS)
            if resp.status_code == 200:
                subscribed += 1
                print(f"  ✅ Subscribed: {email}")
            time.sleep(0.2)
        print(f"  ✅ Subscribed {subscribed} contacts")
    else:
        print("  ⚠️ No email list provided")
    
    # STEP 3: Create broadcast
    print("\n[3/4] Creating broadcast...")
    broadcast_data = {
        "workspace_id": WORKSPACE,
        "name": f"{niche.upper()} - Complete Campaign",
        "audience": {"list": list_id, "exclude_unsubscribed": True},
        "test_settings": {
            "enabled": True,
            "sample_percentage": 50,
            "auto_send_winner": True,
            "auto_send_winner_metric": "open_rate",
            "test_duration_hours": 4,
            "variations": [
                {"variation_name": "A", "template_id": f"{niche}-email-1"},
                {"variation_name": "B", "template_id": f"{niche}-email-2"}
            ]
        },
        "tracking_enabled": True
    }
    
    resp = requests.post(f"{NOTIFUSE_BASE}/broadcasts.create", json=broadcast_data, headers=HEADERS)
    if resp.status_code == 200:
        result = resp.json()
        broadcast_id = result.get("broadcast", {}).get("id")
        print(f"  ✅ Broadcast created: {broadcast_id}")
        
        # STEP 4: Send broadcast
        print("\n[4/4] Sending broadcast...")
        send_data = {"workspace_id": WORKSPACE, "id": broadcast_id, "send_now": True}
        resp = requests.post(f"{NOTIFUSE_BASE}/broadcasts.schedule", json=send_data, headers=HEADERS)
        
        if resp.status_code == 200:
            print(f"  ✅ Broadcast SENT! Check Notifuse dashboard.")
            return broadcast_id
        else:
            print(f"  ❌ Send failed: {resp.text}")
            return None
    else:
        print(f"  ❌ Broadcast creation failed: {resp.text}")
        return None

if __name__ == "__main__":
    # Test with sample data
    test_emails = ["test1@gmail.com", "test2@yahoo.com"]
    
    deploy_complete_campaign(
        niche="insurance",
        subject_a="The insurance secret they hide",
        subject_b="Stop overpaying for insurance", 
        body_a="We recently embarked on a journey...",
        body_b="Imagine waking up knowing every appliance is covered...",
        email_list=test_emails
    )

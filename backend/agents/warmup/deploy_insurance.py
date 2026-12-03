#!/usr/bin/env python3
"""
REAL CAMPAIGN DEPLOYMENT — Insurance
"""

import requests
import json

NOTIFUSE_BASE = "https://incomeengine.club/api"
NOTIFUSE_TOKEN = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VyX2lkIjoiYzJmYTk3ZTEtNDBmMi00YjA2LWExZjgtOGZhZWEyNjI0NDNlIiwidHlwZSI6ImFwaV9rZXkiLCJlbWFpbCI6ImFkbWluQGluY29tZWVuZ2luZS5jbHViIiwiZXhwIjoyMDkyNjE4MzM4LCJuYmYiOjE3NzcyNTgzMzgsImlhdCI6MTc3NzI1ODMzOH0.i7jds2SKXtbsngjf1gmPju66TeMaQoe56ChJLVnLfU4"
WORKSPACE = "incomeengine"

HEADERS = {
    "Authorization": f"Bearer {NOTIFUSE_TOKEN}",
    "Content-Type": "application/json",
    "User-Agent": "curl/7.88.1"
}

def deploy_insurance_campaign():
    """Deploy real insurance campaign"""
    
    print("\n" + "="*60)
    print("DEPLOYING INSURANCE CAMPAIGN TO NOTIFUSE")
    print("="*60)
    
    # Create broadcast
    broadcast_data = {
        "workspace_id": WORKSPACE,
        "name": "INSURANCE - CURIOSITY Angle Campaign",
        "audience": {"list": "cpaleads_insurance", "exclude_unsubscribed": True},
        "test_settings": {
            "enabled": True,
            "sample_percentage": 50,
            "auto_send_winner": True,
            "auto_send_winner_metric": "open_rate",
            "test_duration_hours": 4,
            "variations": [
                {"variation_name": "A", "template_id": "insurance-email-1"},
                {"variation_name": "B", "template_id": "insurance-email-2"}
            ]
        },
        "tracking_enabled": True
    }
    
    print("\n[1] Creating broadcast...")
    resp = requests.post(f"{NOTIFUSE_BASE}/broadcasts.create", json=broadcast_data, headers=HEADERS)
    print(f"    Status: {resp.status_code}")
    print(f"    Response: {resp.text[:500]}")
    
    if resp.status_code == 200:
        result = resp.json()
        broadcast_id = result.get("broadcast", {}).get("id")
        
        if broadcast_id:
            print(f"\n[2] Sending broadcast {broadcast_id}...")
            send_data = {"workspace_id": WORKSPACE, "id": broadcast_id, "send_now": True}
            resp2 = requests.post(f"{NOTIFUSE_BASE}/broadcasts.schedule", json=send_data, headers=HEADERS)
            print(f"    Status: {resp2.status_code}")
            print(f"    Response: {resp2.text[:200]}")
            
            if resp2.status_code == 200:
                print("\n✅ INSURANCE CAMPAIGN DEPLOYED AND SENT!")
                print(f"   Broadcast ID: {broadcast_id}")
                print(f"   Check: https://incomeengine.club/broadcasts/{broadcast_id}")
            else:
                print(f"\n❌ Failed to send: {resp2.text}")
        else:
            print(f"\n❌ No broadcast ID in response: {result}")
    else:
        print(f"\n❌ Failed to create broadcast: {resp.text}")

if __name__ == "__main__":
    deploy_insurance_campaign()

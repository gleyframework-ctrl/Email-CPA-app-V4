#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
REAL DEPLOYMENT — Actually creates broadcast in Notifuse
"""

import requests
import json
import sys

NOTIFUSE_BASE = "https://incomeengine.club/api"
NOTIFUSE_TOKEN = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VyX2lkIjoiYzJmYTk3ZTEtNDBmMi00YjA2LWExZjgtOGZhZWEyNjI0NDNlIiwidHlwZSI6ImFwaV9rZXkiLCJlbWFpbCI6ImFkbWluQGluY29tZWVuZ2luZS5jbHViIiwiZXhwIjoyMDkyNjE4MzM4LCJuYmYiOjE3NzcyNTgzMzgsImlhdCI6MTc3NzI1ODMzOH0.i7jds2SKXtbsngjf1gmPju66TeMaQoe56ChJLVnLfU4"
WORKSPACE = "incomeengine"

HEADERS = {
    "Authorization": f"Bearer {NOTIFUSE_TOKEN}",
    "Content-Type": "application/json",
    "User-Agent": "curl/7.88.1"
}

def list_lists():
    """Get all lists in Notifuse"""
    url = f"{NOTIFUSE_BASE}/lists.list?workspace_id={WORKSPACE}"
    resp = requests.get(url, headers=HEADERS)
    return resp.json()

def list_templates():
    """Get all templates in Notifuse"""
    url = f"{NOTIFUSE_BASE}/templates.list?workspace_id={WORKSPACE}"
    resp = requests.get(url, headers=HEADERS)
    return resp.json()

def list_broadcasts():
    """Get all broadcasts in Notifuse"""
    url = f"{NOTIFUSE_BASE}/broadcasts.list?workspace_id={WORKSPACE}"
    resp = requests.get(url, headers=HEADERS)
    return resp.json()

def create_broadcast(niche, subject_a, subject_b, list_id="cpaleads"):
    """Create REAL A/B broadcast in Notifuse"""
    
    broadcast_data = {
        "workspace_id": WORKSPACE,
        "name": f"{niche.upper()} Campaign - Hybrid Agent",
        "audience": {
            "list": list_id,
            "exclude_unsubscribed": True
        },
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
    
    print(f"\n[NOTIFUSE] Creating broadcast for {niche}...")
    print(f"  Data: {json.dumps(broadcast_data, indent=2)}")
    
    resp = requests.post(
        f"{NOTIFUSE_BASE}/broadcasts.create",
        json=broadcast_data,
        headers=HEADERS
    )
    
    if resp.status_code == 200:
        result = resp.json()
        print(f"  ✅ Broadcast created: {result}")
        return result
    else:
        print(f"  ❌ Failed: {resp.status_code} - {resp.text}")
        return None

def send_broadcast(broadcast_id):
    """Send broadcast immediately"""
    send_data = {
        "workspace_id": WORKSPACE,
        "id": broadcast_id,
        "send_now": True
    }
    
    print(f"\n[NOTIFUSE] Sending broadcast {broadcast_id}...")
    resp = requests.post(
        f"{NOTIFUSE_BASE}/broadcasts.schedule",
        json=send_data,
        headers=HEADERS
    )
    
    if resp.status_code == 200:
        print(f"  ✅ Broadcast sent!")
        return True
    else:
        print(f"  ❌ Failed: {resp.status_code} - {resp.text}")
        return False

def main():
    print("="*60)
    print("REAL DEPLOYMENT TO NOTIFUSE")
    print("="*60)
    
    # Step 1: Check connection
    print("\n[1] Checking Notifuse connection...")
    try:
        resp = requests.get(f"{NOTIFUSE_BASE}/", headers=HEADERS)
        print(f"  ✅ Connected: {resp.status_code}")
    except Exception as e:
        print(f"  ❌ Connection failed: {e}")
        return
    
    # Step 2: List existing lists
    print("\n[2] Fetching lists...")
    lists = list_lists()
    if lists.get("lists"):
        for l in lists["lists"]:
            print(f"  - {l.get('id')}: {l.get('name')}")
    else:
        print(f"  Response: {lists}")
    
    # Step 3: List existing templates
    print("\n[3] Fetching templates...")
    templates = list_templates()
    if templates.get("templates"):
        for t in templates["templates"][:5]:
            print(f"  - {t.get('id')}: {t.get('name')}")
    else:
        print(f"  Response: {templates}")
    
    # Step 4: List existing broadcasts
    print("\n[4] Fetching existing broadcasts...")
    broadcasts = list_broadcasts()
    if broadcasts.get("broadcasts"):
        for b in broadcasts["broadcasts"][:3]:
            print(f"  - {b.get('id')}: {b.get('name')} - {b.get('status')}")
    else:
        print(f"  Response: {broadcasts}")
    
    # Step 5: Create a test broadcast
    print("\n[5] Creating test broadcast...")
    result = create_broadcast("test", "Test Subject A", "Test Subject B")
    
    if result and result.get("broadcast", {}).get("id"):
        broadcast_id = result["broadcast"]["id"]
        
        # Step 6: Send it
        print("\n[6] Sending broadcast...")
        send_broadcast(broadcast_id)
    
    print("\n" + "="*60)
    print("DEPLOYMENT CHECK COMPLETE")
    print("="*60)

if __name__ == "__main__":
    main()

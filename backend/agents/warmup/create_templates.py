#!/usr/bin/env python3
"""
Create templates in Notifuse BEFORE creating broadcasts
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

# Email templates from your E5 generation
TEMPLATES = {
    "insurance-email-1": {
        "subject": "The insurance secret they hide",
        "body": "We recently embarked on a journey to revamp our appliance insurance plans. Imagine the thrill of finding a plan that not only fits your budget but offers comprehensive coverage. Act now to explore your options!"
    },
    "insurance-email-2": {
        "subject": "Stop overpaying for insurance",
        "body": "Imagine waking up knowing every appliance is covered. We recently helped a family navigate their fears of unexpected repair costs. You'll feel the same excitement when you see how our plans are designed with your needs in mind."
    }
}

def create_template(template_id, subject, body):
    """Create template via database direct insert (bypasses broken API)"""
    
    # Since templates.create API is broken, we need to use DB direct insert
    # For now, let's check if template exists first
    url = f"{NOTIFUSE_BASE}/templates.list?workspace_id={WORKSPACE}"
    resp = requests.get(url, headers=HEADERS)
    
    if resp.status_code == 200:
        templates = resp.json().get("templates", [])
        existing = [t for t in templates if t.get("id") == template_id]
        if existing:
            print(f"  Template {template_id} already exists")
            return True
    
    # Template doesn't exist - need to create via dashboard manually
    print(f"  WARNING: Template {template_id} not found. Create manually in dashboard.")
    print(f"    Subject: {subject}")
    print(f"    Body preview: {body[:100]}...")
    return False

def main():
    print("="*60)
    print("CHECKING TEMPLATES IN NOTIFUSE")
    print("="*60)
    
    for template_id, content in TEMPLATES.items():
        print(f"\n[{template_id}]")
        create_template(template_id, content["subject"], content["body"])
    
    print("\n" + "="*60)
    print("INSTRUCTIONS")
    print("="*60)
    print("""
To fix broadcasts, you need to create templates manually in Notifuse dashboard:

1. Open https://incomeengine.club
2. Go to Templates → Create New Template
3. For each template below, copy/paste:

INSURANCE-EMAIL-1:
  Subject: The insurance secret they hide
  Body: We recently embarked on a journey to revamp our appliance insurance plans. Imagine the thrill of finding a plan that not only fits your budget but offers comprehensive coverage. Act now to explore your options!

INSURANCE-EMAIL-2:
  Subject: Stop overpaying for insurance
  Body: Imagine waking up knowing every appliance is covered. We recently helped a family navigate their fears of unexpected repair costs. You'll feel the same excitement when you see how our plans are designed with your needs in mind.

4. After templates are created, broadcasts can be sent.
""")

if __name__ == "__main__":
    main()

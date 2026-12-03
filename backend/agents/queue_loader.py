#!/usr/bin/env python3
import json, csv, sys
from send_engine import schedule_sequence, init

campaign_file = sys.argv[1]
leads_file = sys.argv[2]
niche = sys.argv[3]

init()

with open(campaign_file) as f:
    raw = json.load(f)

emails = []
for em in raw:
    emails.append({
        "subject": em.get("subject_a") or em.get("subject") or "Special offer for you",
        "html": em.get("html") or em.get("body") or "",
        "delay_days": em.get("delay_days", 0)
    })

loaded = 0
with open(leads_file) as f:
    for row in csv.DictReader(f):
        email = row.get("email") or row.get("Email") or list(row.values())[0]
        name = row.get("name") or row.get("Name") or "Friend"
        if email and "@" in email:
            schedule_sequence(email.strip(), name.strip(), niche, emails)
            loaded += 1

print(f"Queued {loaded} leads x {len(emails)} emails = {loaded * len(emails)} total")

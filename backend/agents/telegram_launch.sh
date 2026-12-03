#!/bin/bash
# Telegram launch handler - bridges bot to icebreaker agent

NICHE=$1
OFFER_NAME=$2

echo "Launching campaign for: $NICHE - $OFFER_NAME"
echo "Running icebreaker agent..."

# Find the latest verified leads
LEADS_FILE="/opt/warmup/leads/verified_leads.csv"
if [ ! -f "$LEADS_FILE" ]; then
    echo "ERROR: No verified leads found. Extract leads first."
    exit 1
fi

# Run icebreaker agent
cd /opt/warmup
python3 icebreaker_agent.py "$LEADS_FILE" --debug

# Get the latest personalized file
PERSONALIZED_FILE=$(ls -t /opt/warmup/leads/personalized/personalized_*.csv 2>/dev/null | head -1)

if [ -f "$PERSONALIZED_FILE" ]; then
    echo "Icebreaker complete: $PERSONALIZED_FILE"
    
    # Count leads
    LEAD_COUNT=$(tail -n +2 "$PERSONALIZED_FILE" | wc -l)
    echo "Total leads personalized: $LEAD_COUNT"
    
    # Show first lead as sample
    echo ""
    echo "SAMPLE EMAIL (first lead):"
    head -2 "$PERSONALIZED_FILE" | tail -1 | cut -d',' -f1,2,5
    echo ""
    echo "Emails queued to send engine (staggered every 5 minutes)"
    
    # Queue to send engine
    python3 -c "
import csv
import sqlite3
from datetime import datetime, timedelta, timezone

DB = '/opt/warmup/campaigns.db'
conn = sqlite3.connect(DB)
cursor = conn.cursor()

with open('$PERSONALIZED_FILE') as f:
    reader = csv.DictReader(f)
    now = datetime.now(timezone.utc)
    queued = 0
    
    for i, row in enumerate(reader):
        send_at = now + timedelta(minutes=i*5)
        cursor.execute('''
            INSERT INTO queue (email, name, subject, html, send_at, niche, sent)
            VALUES (?, ?, ?, ?, ?, ?, 0)
        ''', (
            row['email'],
            row.get('first_name', ''),
            row.get('subject_a', 'Question about your home'),
            row['email_body'],
            send_at.isoformat(),
            '$NICHE'
        ))
        queued += 1
    
    conn.commit()
    conn.close()
    print(f'SUCCESS: Queued {queued} emails')
"
else
    echo "ERROR: No personalized file found"
    exit 1
fi

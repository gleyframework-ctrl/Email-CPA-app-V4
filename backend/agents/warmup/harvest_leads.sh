#!/bin/bash
NICHE=$1
DOMAIN=$2
OUTPUT="/opt/warmup/leads/${NICHE}_leads.csv"

cd /opt/theHarvester
/opt/warmup/venv/bin/python theHarvester.py -d "$DOMAIN" -b bing -l 200 -f /tmp/harvest_${NICHE}

# Convert JSON to CSV
python3 << PYEOF
import json, csv, os
with open('/tmp/harvest_${NICHE}.json') as f:
    data = json.load(f)
emails = data.get('emails', [])
with open('$OUTPUT', 'a', newline='') as f:
    writer = csv.writer(f)
    if not os.path.exists('$OUTPUT'):
        writer.writerow(['email','name','niche','source'])
    for email in emails:
        writer.writerow([email, 'Friend', '$NICHE', '$DOMAIN'])
print(f'Saved {len(emails)} emails to $OUTPUT')
PYEOF

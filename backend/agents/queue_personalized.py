import csv, sqlite3
from datetime import datetime, timedelta
import sys, glob, os

if len(sys.argv) > 1:
    csv_file = sys.argv[1]
else:
    files = glob.glob("/opt/warmup/leads/personalized/personalized_*.csv")
    if not files:
        print("No personalized files found")
        sys.exit(1)
    csv_file = max(files, key=os.path.getctime)

print(f"Using file: {csv_file}")

conn = sqlite3.connect('/opt/warmup/campaigns.db')
c = conn.cursor()
c.execute('''CREATE TABLE IF NOT EXISTS queue (id INTEGER PRIMARY KEY, email TEXT, name TEXT, subject TEXT, html TEXT, send_at TEXT, niche TEXT, sent INTEGER DEFAULT 0)''')

with open(csv_file) as f:
    reader = csv.DictReader(f)
    now = datetime.now()
    queued = 0
    for i, row in enumerate(reader):
        send_at = now + timedelta(minutes=i*5)
        c.execute('INSERT INTO queue (email, name, subject, html, send_at, niche, sent) VALUES (?,?,?,?,?,?,0)',
                  (row['email'], row.get('first_name', ''), row.get('subject_a', ''), row.get('email_body', ''), send_at.isoformat(), 'bathroom'))
        queued += 1
conn.commit()
conn.close()
print(f"✅ Queued {queued} emails")

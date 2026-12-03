import sqlite3, sys
from io import BytesIO
from flask import Flask, request, send_file, redirect

app = Flask(__name__)
DB = "/opt/warmup/jordan_data.db"

# ---- 1‑by‑1 transparent GIF pixel (standard) ----
PIXEL = b'GIF89a\x01\x00\x01\x00\x80\x00\x00\xff\xff\xff\x00\x00\x00!\xf9\x04\x00\x00\x00\x00\x00,\x00\x00\x00\x00\x01\x00\x01\x00\x00\x02\x02D\x01\x00;'

def init_db():
    conn = sqlite3.connect(DB)
    conn.execute('''CREATE TABLE IF NOT EXISTS tracking_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        email TEXT,
        campaign_id TEXT,
        event_type TEXT,
        timestamp TEXT DEFAULT (datetime('now'))
    )''')
    conn.execute('''CREATE TABLE IF NOT EXISTS social_capital (
        email TEXT PRIMARY KEY,
        score INTEGER DEFAULT 0,
        last_updated TEXT DEFAULT (datetime('now'))
    )''')
    conn.commit()
    conn.close()

def log_event(email, event_type, campaign_id):
    conn = sqlite3.connect(DB)
    conn.execute(
        "INSERT INTO tracking_events (email, campaign_id, event_type) VALUES (?,?,?)",
        (email, campaign_id, event_type)
    )
    points = 1 if event_type == 'open' else 5
    conn.execute(
        "INSERT INTO social_capital (email, score, last_updated) VALUES (?,?,datetime('now')) ON CONFLICT(email) DO UPDATE SET score = score + ?, last_updated = datetime('now')",
        (email, points, points)
    )
    conn.commit()
    conn.close()

@app.route('/track/open')
def track_open():
    email = request.args.get('email')
    campaign_id = request.args.get('cid')
    if email:
        log_event(email, 'open', campaign_id)
    return send_file(BytesIO(PIXEL), mimetype='image/gif')

@app.route('/track/click')
def track_click():
    email = request.args.get('email')
    url = request.args.get('url')
    campaign_id = request.args.get('cid')
    if email:
        log_event(email, 'click', campaign_id)
    if url:
        return redirect(url)
    return "OK"

if __name__ == '__main__':
    init_db()
    app.run(host='0.0.0.0', port=5000)

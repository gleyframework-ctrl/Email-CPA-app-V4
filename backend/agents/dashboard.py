#!/usr/bin/env python3
from flask import Flask, request, render_template_string, jsonify, Response
import sqlite3, csv, subprocess, requests, os, glob
from pathlib import Path
from datetime import datetime, timedelta
import urllib.parse

app = Flask(__name__)
BASE = Path("/opt/warmup")
LEADS_DIR = BASE / "leads"
PERS_DIR = LEADS_DIR / "personalized"
DB_PATH = BASE / "campaigns.db"
BOT_TOKEN = "8176488974:AAHhyfPJdAk64yZeyq8TKhDOjHDzOi--ouU"
CHAT_ID = "6488310267"
LEADS_DIR.mkdir(exist_ok=True)
PERS_DIR.mkdir(exist_ok=True)

SPAM = ['wordpress', 'cardston', 'trip.com', 'hotel', 'directory', 'logancountychamber', 'intelivisto', 'gusales', 'carbonneutral']
GOOD = ['construction', 'remodel', 'contractor', 'bath', 'tile', 'renovation', 'build', 'home', 'repair']

def tg(msg):
    try:
        urllib.request.urlopen(f"https://api.telegram.org/bot{BOT_TOKEN}/sendMessage", data=urllib.parse.urlencode({"chat_id": CHAT_ID, "text": msg[:500]}).encode(), timeout=5)
    except: pass

HTML = '''<!DOCTYPE html>
<html><head><title>Income Engine</title><style>
body{background:#0a0e27;color:#e0e0e0;font-family:Arial;padding:20px}
.container{max-width:1200px;margin:0 auto}
h1{color:#00d4ff}
.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:15px;margin:20px 0}
.stat-card{background:#1a1f3a;padding:15px;border-radius:10px;text-align:center}
.stat-num{font-size:32px;font-weight:bold;color:#00d4ff}
.upload-area{border:2px dashed #2a2f4a;padding:20px;margin:20px 0;border-radius:10px;text-align:center}
input,select,button{padding:10px;margin:10px;border-radius:5px;border:none}
button{background:#00d4ff;color:#0a0e27;font-weight:bold;cursor:pointer}
.log{background:#0f1322;padding:15px;border-radius:10px;font-family:monospace;font-size:12px;height:300px;overflow-y:auto}
</style></head>
<body>
<div class=container>
<h1>Income Engine Academy</h1>
<div class=stats><div class=stat-card><div class=stat-num id=q>0</div><div>Queue</div></div>
<div class=stat-card><div class=stat-num id=s>0</div><div>Sent Today</div></div>
<div class=stat-card><div class=stat-num id=t>0</div><div>Total Sent</div></div>
<div class=stat-card><div class=stat-num id=p>0</div><div>Personalized</div></div></div>
<div class=upload-area><h3>Upload Leads</h3>
<form id=f enctype=multipart/form-data>
<input type=file name=extracted accept=.csv required><br>
<input type=file name=validated accept=.csv required><br>
<select name=offer><option value=bathroom>HavenRenovate Bathroom ($5)</option><option value=windows>HavenRenovate Windows ($5)</option></select><br>
<button type=submit>Process</button></form></div>
<div class=log id=log>Ready...</div></div>
<script>
async function load(){const r=await fetch('/stats');const d=await r.json();q.innerText=d.queue;s.innerText=d.sent;t.innerText=d.total;p.innerText=d.personalized;}
document.getElementById('f').onsubmit=async function(e){e.preventDefault();const fd=new FormData(this);const log=document.getElementById('log');log.innerHTML='';
const resp=await fetch('/process',{method:'POST',body:fd});const reader=resp.body.getReader();while(true){const{done,value}=await reader.read();if(done)break;
log.innerHTML+=new TextDecoder().decode(value)+'<br>';log.scrollTop=log.scrollHeight;}load();};
load();setInterval(load,10000);
</script></body></html>'''

@app.route('/')
def index(): return render_template_string(HTML)

@app.route('/stats')
def stats():
    conn = sqlite3.connect(DB_PATH)
    c = conn.cursor()
    c.execute("SELECT COUNT(*) FROM queue WHERE sent=0")
    queue = c.fetchone()[0] or 0
    c.execute("SELECT COUNT(*) FROM queue WHERE sent=1 AND date(send_at)=date('now')")
    sent = c.fetchone()[0] or 0
    c.execute("SELECT COUNT(*) FROM queue WHERE sent=1")
    total = c.fetchone()[0] or 0
    conn.close()
    pers = len(list(PERS_DIR.glob("personalized_*.csv")))
    return jsonify({"queue": queue, "sent": sent, "total": total, "personalized": pers})

@app.route('/process', methods=['POST'])
def process():
    def gen():
        ext = request.files.get('extracted')
        val = request.files.get('validated')
        offer = request.form.get('offer', 'bathroom')
        if not ext or not val:
            yield "ERROR: Both files required\n"
            return
        yield "Processing...\n"
        extracted = {}
        for line in ext.read().decode('utf-8-sig').splitlines():
            if ',' in line:
                p = line.split(',',1)
                if p[0] and '@' in p[0]:
                    extracted[p[0].strip().lower()] = p[1].strip() if len(p)>1 else ''
        validated = set()
        for line in val.read().decode('utf-8-sig').splitlines():
            if line and '@' in line and ',' not in line:
                validated.add(line.strip().lower())
        yield f"Extracted: {len(extracted)} | Validated: {len(validated)}\n"
        merged = [(e, extracted[e]) for e in validated if e in extracted]
        yield f"Merged: {len(merged)}\n"
        good = [(e,u) for e,u in merged if not any(x in u.lower() for x in SPAM) and any(x in u.lower() for x in GOOD)]
        yield f"Relevant: {len(good)}\n"
        if not good:
            yield "No relevant leads\n"
            return
        tmp = LEADS_DIR / "filtered.csv"
        with open(tmp,'w') as f:
            f.write("email,url\n")
            for e,u in good:
                f.write(f"{e},{u}\n")
        yield "Running Icebreaker...\n"
        ib = BASE / "icebreaker_agent.py"
        if ib.exists():
            subprocess.run(['python3', str(ib), str(tmp), '--offer', offer], capture_output=True, timeout=180)
        pers_files = sorted(PERS_DIR.glob("personalized_*.csv"), key=lambda x: x.stat().st_ctime, reverse=True)
        if not pers_files:
            yield "Icebreaker failed\n"
            return
        yield f"Personalized: {pers_files[0].name}\n"
        conn = sqlite3.connect(DB_PATH)
        c = conn.cursor()
        c.execute('''CREATE TABLE IF NOT EXISTS queue (id INTEGER PRIMARY KEY, email TEXT, name TEXT, subject TEXT, html TEXT, send_at TEXT, niche TEXT, sent INTEGER DEFAULT 0)''')
        now = datetime.now()
        q = 0
        with open(pers_files[0]) as f:
            reader = csv.DictReader(f)
            for i,row in enumerate(reader):
                send_at = now + timedelta(minutes=i*5)
                c.execute('INSERT INTO queue (email, name, subject, html, send_at, niche, sent) VALUES (?,?,?,?,?,?,0)',
                         (row.get('email',''), row.get('first_name',''), row.get('subject_a','Quick question'), row.get('email_body',''), send_at.isoformat(), offer))
                q += 1
        conn.commit()
        conn.close()
        yield f"Queued {q} emails\n"
        tg(f"Campaign ready! {q} emails queued for {offer}. Send 'launch {offer}' on Telegram.")
        yield "Done! Check Telegram.\n"
    return Response(gen(), mimetype='text/plain')

if __name__ == '__main__':
    print("\n" + "="*50)
    print("Dashboard: http://107.173.41.13:8080")
    print("="*50 + "\n")
    app.run(host='0.0.0.0', port=8080, debug=False)

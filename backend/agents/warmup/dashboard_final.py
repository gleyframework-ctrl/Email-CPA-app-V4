#!/usr/bin/env python3
from flask import Flask, request, render_template_string, jsonify, Response
import sqlite3, csv, subprocess, urllib.parse, os, glob
from pathlib import Path
from datetime import datetime, timedelta

app = Flask(__name__)
BASE = Path("/opt/warmup")
LEADS_DIR = BASE / "leads"
PERS_DIR = LEADS_DIR / "personalized"
DB_PATH = BASE / "campaigns.db"
BOT_TOKEN = "8176488974:AAHhyfPJdAk64yZeyq8TKhDOjHDzOi--ouU"
CHAT_ID = "6488310267"
LEADS_DIR.mkdir(exist_ok=True)
PERS_DIR.mkdir(exist_ok=True)

SPAM = ['wordpress', 'cardston', 'trip.com', 'hotel', 'directory', 'logancountychamber', 'intelivisto', 'carbonneutral']
GOOD = ['construction', 'remodel', 'contractor', 'bath', 'tile', 'renovation', 'build', 'home', 'repair']

def tg(msg):
    try:
        data = urllib.parse.urlencode({"chat_id": CHAT_ID, "text": msg[:500]}).encode()
        urllib.request.urlopen(f"https://api.telegram.org/bot{BOT_TOKEN}/sendMessage", data=data, timeout=5)
    except: pass

HTML = '''
<!DOCTYPE html>
<html>
<head><title>Income Engine</title>
<style>
body{background:#0a0e27;color:#e0e0e0;font-family:Arial;padding:20px}
.container{max-width:1000px;margin:0 auto}
h1{color:#00d4ff}
.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:15px;margin:20px 0}
.stat-card{background:#1a1f3a;padding:15px;border-radius:10px;text-align:center}
.stat-num{font-size:28px;font-weight:bold;color:#00d4ff}
.upload-box{border:2px solid #2a2f4a;padding:20px;margin:15px 0;border-radius:10px;background:#0f1322}
input,select,button{padding:10px;margin:10px;border-radius:5px}
button{background:#00d4ff;color:#000;font-weight:bold;cursor:pointer;border:none}
.log{background:#0a0e27;padding:15px;border-radius:10px;font-family:monospace;font-size:12px;height:300px;overflow-y:auto;border:1px solid #2a2f4a}
.file-info{color:#00d4ff;font-size:12px;margin-top:5px}
</style>
</head>
<body>
<div class=container>
<h1>Income Engine Academy</h1>
<div class=stats>
<div class=stat-card><div class=stat-num id=q>0</div><div>Queue</div></div>
<div class=stat-card><div class=stat-num id=s>0</div><div>Sent Today</div></div>
<div class=stat-card><div class=stat-num id=t>0</div><div>Total Sent</div></div>
<div class=stat-card><div class=stat-num id=p>0</div><div>Personalized</div></div>
</div>

<div class=upload-box>
<h3>1. Extracted CSV (from Sky Extractor)</h3>
<input type=file id=extracted accept=.csv>
<div id=extractedInfo class=file-info></div>
</div>

<div class=upload-box>
<h3>2. Validated CSV (from Sky Verifier)</h3>
<input type=file id=validated accept=.csv>
<div id=validatedInfo class=file-info></div>
</div>

<div class=upload-box>
<h3>3. Select Offer</h3>
<select id=offer>
<option value=bathroom>HavenRenovate Bathroom ($5 CPL)</option>
<option value=windows>HavenRenovate Windows ($5 CPL)</option>
<option value=homerepair>HomeFix.Expert ($31.50 CPL)</option>
</select>
<button onclick=processFiles()>ðŸš€íº€ PROCESS</button>
<button onclick=location.reload()>ðŸ”„í´„ Refresh</button>
</div>

<div class=log id=log>Waiting for files...</div>
</div>

<script>
let extractedFile = null;
let validatedFile = null;

document.getElementById('extracted').onchange = (e) => {
    extractedFile = e.target.files[0];
    document.getElementById('extractedInfo').innerHTML = extractedFile ? `Selected: ${extractedFile.name}` : '';
};
document.getElementById('validated').onchange = (e) => {
    validatedFile = e.target.files[0];
    document.getElementById('validatedInfo').innerHTML = validatedFile ? `Selected: ${validatedFile.name}` : '';
};

async function loadStats() {
    try {
        const r = await fetch('/stats');
        const d = await r.json();
        document.getElementById('q').innerText = d.queue;
        document.getElementById('s').innerText = d.sent;
        document.getElementById('t').innerText = d.total;
        document.getElementById('p').innerText = d.personalized;
    } catch(e) { console.log(e); }
}

async function processFiles() {
    if (!extractedFile || !validatedFile) {
        alert('Please select both extracted and validated files');
        return;
    }
    const logDiv = document.getElementById('log');
    logDiv.innerHTML = 'Processing...\\n';
    const formData = new FormData();
    formData.append('extracted', extractedFile);
    formData.append('validated', validatedFile);
    formData.append('offer', document.getElementById('offer').value);
    
    const response = await fetch('/process', { method: 'POST', body: formData });
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        logDiv.innerHTML += decoder.decode(value) + '\\n';
        logDiv.scrollTop = logDiv.scrollHeight;
    }
    loadStats();
}

loadStats();
setInterval(loadStats, 15000);
</script>
</body></html>
'''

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
            yield "ERROR: Missing files\n"
            return
        
        yield f"File 1: {ext.filename}\n"
        yield f"File 2: {val.filename}\n"
        
        # Read extracted
        extracted = {}
        content = ext.read().decode('utf-8-sig')
        for line in content.splitlines():
            if ',' in line:
                p = line.split(',', 1)
                email = p[0].strip().lower()
                url = p[1].strip() if len(p) > 1 else ''
                if email and '@' in email and url:
                    extracted[email] = url
        yield f"Extracted emails: {len(extracted)}\n"
        
        # Read validated
        validated = set()
        content = val.read().decode('utf-8-sig')
        for line in content.splitlines():
            if line and '@' in line and ',' not in line:
                validated.add(line.strip().lower())
        yield f"Validated emails: {len(validated)}\n"
        
        # Merge
        merged = []
        for email in validated:
            if email in extracted:
                merged.append([email, extracted[email]])
        yield f"Merged pairs: {len(merged)}\n"
        
        # Filter spam
        good = []
        for email, url in merged:
            url_lower = url.lower()
            is_spam = any(x in url_lower for x in SPAM)
            is_good = any(x in url_lower for x in GOOD)
            if not is_spam and is_good:
                good.append([email, url])
        yield f"Good leads after filter: {len(good)}\n"
        
        if not good:
            yield "No good leads found!\n"
            return
        
        # Save filtered
        ts = datetime.now().strftime("%Y%m%d_%H%M%S")
        tmp = LEADS_DIR / f"filtered_{ts}.csv"
        with open(tmp, 'w') as f:
            f.write("email,url\n")
            for e,u in good:
                f.write(f"{e},{u}\n")
        
        # Run icebreaker
        yield "Running Icebreaker Agent...\n"
        ib = BASE / "icebreaker_agent.py"
        if ib.exists():
            subprocess.run(['python3', str(ib), str(tmp), '--offer', offer], capture_output=True, timeout=180)
            yield "Icebreaker completed\n"
        
        # Find output
        pers_files = sorted(PERS_DIR.glob("personalized_*.csv"), key=lambda x: x.stat().st_ctime, reverse=True)
        if not pers_files:
            yield "Icebreaker failed - no output\n"
            return
        yield f"Personalized file: {pers_files[0].name}\n"
        
        # Queue
        conn = sqlite3.connect(DB_PATH)
        c = conn.cursor()
        c.execute('''CREATE TABLE IF NOT EXISTS queue (id INTEGER PRIMARY KEY, email TEXT, name TEXT, subject TEXT, html TEXT, send_at TEXT, niche TEXT, sent INTEGER DEFAULT 0)''')
        now = datetime.now()
        queued = 0
        with open(pers_files[0]) as f:
            reader = csv.DictReader(f)
            for i, row in enumerate(reader):
                send_at = now + timedelta(minutes=i*5)
                c.execute('INSERT INTO queue (email, name, subject, html, send_at, niche, sent) VALUES (?,?,?,?,?,?,0)',
                         (row.get('email',''), row.get('first_name',''), row.get('subject_a',''), row.get('email_body',''), send_at.isoformat(), offer))
                queued += 1
        conn.commit()
        conn.close()
        yield f"Queued {queued} emails to Send Engine\n"
        
        tg(f"Process complete! {queued} emails queued for {offer}. Send 'launch {offer}' on Telegram.")
        yield "Done! Check Telegram.\n"
    
    return Response(gen(), mimetype='text/plain')

if __name__ == '__main__':
    print("\n" + "="*50)
    print("Income Engine Dashboard")
    print("http://107.173.41.13:8080")
    print("="*50)
    app.run(host='0.0.0.0', port=8080, debug=False)

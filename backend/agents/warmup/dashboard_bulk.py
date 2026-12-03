#!/usr/bin/env python3
from flask import Flask, request, render_template_string, jsonify, Response
import sqlite3, csv, subprocess, urllib.parse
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
        urllib.request.urlopen(f"https://api.telegram.org/bot{BOT_TOKEN}/sendMessage", 
            data=urllib.parse.urlencode({"chat_id": CHAT_ID, "text": msg[:500]}).encode(), timeout=5)
    except: pass

HTML = '''
<!DOCTYPE html>
<html>
<head>
    <title>Income Engine - Bulk Upload</title>
    <meta charset="UTF-8">
    <style>
        body{background:#0a0e27;color:#e0e0e0;font-family:Arial;padding:20px}
        .container{max-width:1200px;margin:0 auto}
        h1{color:#00d4ff}
        .stats{display:grid;grid-template-columns:repeat(4,1fr);gap:15px;margin:20px 0}
        .stat-card{background:#1a1f3a;padding:15px;border-radius:10px;text-align:center}
        .stat-num{font-size:32px;font-weight:bold;color:#00d4ff}
        .upload-area{border:2px dashed #2a2f4a;padding:20px;margin:20px 0;border-radius:10px;text-align:center}
        .file-list{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
        .file-badge{background:#0f1322;padding:5px 10px;border-radius:15px;font-size:11px}
        input[type=file]{margin:10px 0}
        select,button{padding:10px;margin:10px;border-radius:5px;border:none}
        button{background:#00d4ff;color:#0a0e27;font-weight:bold;cursor:pointer}
        .log{background:#0f1322;padding:15px;border-radius:10px;font-family:monospace;font-size:12px;height:300px;overflow-y:auto}
        .btn-group{display:flex;gap:10px;justify-content:center}
        .clear-btn{background:#dc3545;color:white}
    </style>
</head>
<body>
<div class="container">
    <h1>ğŸ í¿  Income Engine Academy - Bulk Upload</h1>
    <div class="stats">
        <div class="stat-card"><div class="stat-num" id="q">0</div><div>Queue</div></div>
        <div class="stat-card"><div class="stat-num" id="s">0</div><div>Sent Today</div></div>
        <div class="stat-card"><div class="stat-num" id="t">0</div><div>Total Sent</div></div>
        <div class="stat-card"><div class="stat-num" id="p">0</div><div>Personalized</div></div>
    </div>

    <div class="upload-area">
        <h3>ğŸ“¤í³¤ STEP 1: Upload Extracted Files (Sky Extractor)</h3>
        <input type="file" id="extractedInput" multiple accept=".csv">
        <div id="extractedList" class="file-list"></div>
    </div>

    <div class="upload-area">
        <h3>âœ… STEP 2: Upload Validated Files (Sky Verifier)</h3>
        <input type="file" id="validatedInput" multiple accept=".csv">
        <div id="validatedList" class="file-list"></div>
    </div>

    <div class="upload-area">
        <h3>ğŸ¯í¾¯ STEP 3: Select Offer & Process</h3>
        <select id="offerSelect">
            <option value="bathroom">ğŸš¿íº¿ HavenRenovate Bathroom ($5 CPL)</option>
            <option value="windows">ğŸªŸíºŸ HavenRenovate Windows ($5 CPL)</option>
            <option value="homerepair">ğŸ”§í´§ HomeFix.Expert ($31.50 CPL)</option>
        </select>
        <div class="btn-group">
            <button id="processBtn" onclick="processAll()">ğŸš€íº€ PROCESS ALL FILES</button>
            <button class="clear-btn" onclick="clearAll()">ğŸ—‘í·‘ï¸ Clear All</button>
        </div>
    </div>

    <div class="log" id="log">Ready... Select multiple extracted and validated files.</div>
</div>

<script>
let extractedFiles = [];
let validatedFiles = [];

document.getElementById('extractedInput').addEventListener('change', (e) => {
    extractedFiles = Array.from(e.target.files);
    updateFileList('extractedList', extractedFiles);
});
document.getElementById('validatedInput').addEventListener('change', (e) => {
    validatedFiles = Array.from(e.target.files);
    updateFileList('validatedList', validatedFiles);
});

function updateFileList(containerId, files) {
    const container = document.getElementById(containerId);
    container.innerHTML = files.map(f => `<span class="file-badge">ğŸ“„í³„ ${f.name}</span>`).join('');
}

function clearAll() {
    extractedFiles = [];
    validatedFiles = [];
    document.getElementById('extractedInput').value = '';
    document.getElementById('validatedInput').value = '';
    updateFileList('extractedList', []);
    updateFileList('validatedList', []);
    document.getElementById('log').innerHTML = 'Cleared. Select new files.';
}

async function loadStats() {
    const r = await fetch('/stats');
    const d = await r.json();
    document.getElementById('q').innerText = d.queue;
    document.getElementById('s').innerText = d.sent;
    document.getElementById('t').innerText = d.total;
    document.getElementById('p').innerText = d.personalized;
}

async function processAll() {
    if (extractedFiles.length === 0) {
        alert('Please select extracted files first');
        return;
    }
    if (validatedFiles.length === 0) {
        alert('Please select validated files first');
        return;
    }
    
    const btn = document.getElementById('processBtn');
    btn.disabled = true;
    btn.innerHTML = 'â³ PROCESSING...';
    
    const logDiv = document.getElementById('log');
    logDiv.innerHTML = 'ğŸš€íº€ Starting bulk processing...\\n';
    
    const formData = new FormData();
    extractedFiles.forEach(f => formData.append('extracted_files', f));
    validatedFiles.forEach(f => formData.append('validated_files', f));
    formData.append('offer', document.getElementById('offerSelect').value);
    
    const response = await fetch('/process-bulk', { method: 'POST', body: formData });
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    
    while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        logDiv.innerHTML += decoder.decode(value) + '\\n';
        logDiv.scrollTop = logDiv.scrollHeight;
    }
    
    btn.disabled = false;
    btn.innerHTML = 'ğŸš€íº€ PROCESS ALL FILES';
    loadStats();
}

loadStats();
setInterval(loadStats, 10000);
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

@app.route('/process-bulk', methods=['POST'])
def process_bulk():
    def generate():
        extracted_files = request.files.getlist('extracted_files')
        validated_files = request.files.getlist('validated_files')
        offer = request.form.get('offer', 'bathroom')
        
        yield f"ğŸ“Ší³Š BULK PROCESSING STARTED\\n"
        yield f"ğŸ“í³ Extracted files: {len(extracted_files)}\\n"
        yield f"ğŸ“í³ Validated files: {len(validated_files)}\\n"
        
        all_extracted = {}
        for f in extracted_files:
            content = f.read().decode('utf-8-sig')
            count = 0
            for line in content.splitlines():
                if ',' in line:
                    parts = line.split(',', 1)
                    email = parts[0].strip().lower()
                    url = parts[1].strip() if len(parts) > 1 else ''
                    if email and '@' in email:
                        all_extracted[email] = url
                        count += 1
            yield f"  âœ… {f.filename}: {count} emails\\n"
        
        all_validated = set()
        for f in validated_files:
            content = f.read().decode('utf-8-sig')
            count = 0
            for line in content.splitlines():
                if line and '@' in line and ',' not in line:
                    all_validated.add(line.strip().lower())
                    count += 1
            yield f"  âœ… {f.filename}: {count} emails\\n"
        
        yield f"\\nğŸ“¦í³¦ Total extracted: {len(all_extracted)}\\n"
        yield f"âœ… Total validated: {len(all_validated)}\\n"
        
        merged = [(e, all_extracted[e]) for e in all_validated if e in all_extracted]
        yield f"ğŸ“Ší³Š Merged pairs: {len(merged)}\\n"
        
        good = [(e,u) for e,u in merged if not any(x in u.lower() for x in SPAM) and any(x in u.lower() for x in GOOD)]
        yield f"ğŸ”í´ Relevant leads (after spam filter): {len(good)}\\n"
        
        if not good:
            yield "âŒ No relevant leads found!\\n"
            return
        
        tmp = LEADS_DIR / f"bulk_{datetime.now().strftime('%Y%m%d_%H%M%S')}.csv"
        with open(tmp, 'w') as f:
            f.write("email,url\\n")
            for e,u in good:
                f.write(f"{e},{u}\\n")
        
        yield "\\nğŸ§Ší·Š Running Icebreaker Agent...\\n"
        ib = BASE / "icebreaker_agent.py"
        if ib.exists():
            result = subprocess.run(['python3', str(ib), str(tmp), '--offer', offer], capture_output=True, text=True, timeout=180)
            yield f"  Icebreaker output: {result.stdout[:200] if result.stdout else 'Completed'}\\n"
        
        pers_files = sorted(PERS_DIR.glob("personalized_*.csv"), key=lambda x: x.stat().st_ctime, reverse=True)
        if not pers_files:
            yield "âŒ Icebreaker failed!\\n"
            return
        yield f"âœ… Personalized file: {pers_files[0].name}\\n"
        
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
        
        yield f"\\nâœ… {q} emails queued to Send Engine (staggered every 5 min)\\n"
        tg(f"Bulk processing complete! {q} emails queued for {offer}. Send 'launch {offer}' on Telegram.")
        yield "\\nğŸ“±í³± Telegram notification sent!\\n"
        yield "\\nğŸ‰í¾‰ BULK PROCESSING COMPLETE!\\n"
    
    return Response(generate(), mimetype='text/plain')

if __name__ == '__main__':
    print("\n" + "="*50)
    print("ğŸš€íº€ BULK UPLOAD DASHBOARD")
    print("ğŸ“Ší³Š http://107.173.41.13:8080")
    print("="*50)
    app.run(host='0.0.0.0', port=8080, debug=False)

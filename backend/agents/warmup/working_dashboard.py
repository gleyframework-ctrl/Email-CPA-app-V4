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
        data = urllib.parse.urlencode({"chat_id": CHAT_ID, "text": msg[:500]}).encode()
        urllib.request.urlopen(f"https://api.telegram.org/bot{BOT_TOKEN}/sendMessage", data=data, timeout=5)
    except: pass

# Simple HTML template as a single string (no backticks, safe for heredoc)
HTML_TEMPLATE = '''
<!DOCTYPE html>
<html>
<head><title>Income Engine</title>
<style>
body{background:#0a0e27;color:#e0e0e0;font-family:monospace;padding:20px}
.container{max-width:1000px;margin:0 auto}
h1{color:#00d4ff}
.stats{display:flex;gap:10px;margin:20px 0}
.stat-card{background:#1a1f3a;padding:10px;border-radius:8px;min-width:100px}
.stat-num{font-size:28px;font-weight:bold;color:#00d4ff}
.upload-box{border:2px solid #2a2f4a;border-radius:8px;padding:15px;margin:15px 0}
.file-badge{background:#1a1f3a;padding:4px 8px;border-radius:12px;font-size:11px;margin:4px;display:inline-block}
button{background:#00d4ff;color:#000;border:none;padding:10px 20px;margin:5px;cursor:pointer;border-radius:5px}
.log{background:#0a0e27;border:1px solid #2a2f4a;padding:15px;height:300px;overflow:auto;font-size:12px}
</style>
</head>
<body>
<div class=container>
<h1>Income Engine Academy - Bulk Upload</h1>
<div class=stats id=stats></div>
<div class=upload-box><h3>Extracted CSVs</h3><input type=file id=extracted multiple accept=.csv><div id=extList></div></div>
<div class=upload-box><h3>Validated CSVs</h3><input type=file id=validated multiple accept=.csv><div id=valList></div></div>
<div class=upload-box><h3>Select Offer</h3><select id=offer><option value=bathroom>Bathroom ($5)</option><option value=windows>Windows ($5)</option></select><button id=process>Process All</button><button onclick=clearAll()>Clear</button></div>
<div class=log id=log>Ready...</div>
</div>
<script>
let extractedFiles=[], validatedFiles=[];
document.getElementById('extracted').onchange=e=>{extractedFiles=Array.from(e.target.files);updateList('extList',extractedFiles);}
document.getElementById('validated').onchange=e=>{validatedFiles=Array.from(e.target.files);updateList('valList',validatedFiles);}
function updateList(id,files){document.getElementById(id).innerHTML=files.map(f=>'<span class=file-badge>'+f.name+'</span>').join('');}
function clearAll(){extractedFiles=[];validatedFiles=[];document.getElementById('extracted').value='';document.getElementById('validated').value='';updateList('extList',[]);updateList('valList',[]);document.getElementById('log').innerHTML='Cleared.';}
async function loadStats(){let r=await fetch('/stats');let d=await r.json();document.getElementById('stats').innerHTML='<div class=stat-card><div class=stat-num>'+d.queue+'</div><div>Queue</div></div><div class=stat-card><div class=stat-num>'+d.sent+'</div><div>Sent Today</div></div><div class=stat-card><div class=stat-num>'+d.total+'</div><div>Total Sent</div></div><div class=stat-card><div class=stat-num>'+d.pers+'</div><div>Personalized</div></div>';}
document.getElementById('process').onclick=async()=>{if(extractedFiles.length==0||validatedFiles.length==0){alert('Select files');return;}let fd=new FormData();extractedFiles.forEach(f=>fd.append('extracted',f));validatedFiles.forEach(f=>fd.append('validated',f));fd.append('offer',document.getElementById('offer').value);let logDiv=document.getElementById('log');logDiv.innerHTML='Processing...\\n';let res=await fetch('/process',{method:'POST',body:fd});let reader=res.body.getReader();let decoder=new TextDecoder();while(true){let{done,value}=await reader.read();if(done)break;logDiv.innerHTML+=decoder.decode(value)+'\\n';logDiv.scrollTop=logDiv.scrollHeight;}loadStats();};
loadStats();setInterval(loadStats,15000);
</script>
</body></html>
'''

@app.route('/')
def index():
    return render_template_string(HTML_TEMPLATE)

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
    return jsonify({"queue": queue, "sent": sent, "total": total, "pers": pers})

@app.route('/process', methods=['POST'])
def process():
    def generate():
        extracted_files = request.files.getlist('extracted')
        validated_files = request.files.getlist('validated')
        offer = request.form.get('offer', 'bathroom')
        yield f"Received {len(extracted_files)} extracted, {len(validated_files)} validated files.\n"
        # Load all extracted
        extracted = {}
        for f in extracted_files:
            content = f.read().decode('utf-8-sig')
            c = 0
            for line in content.splitlines():
                if ',' in line:
                    p = line.split(',', 1)
                    email = p[0].strip().lower()
                    url = p[1].strip() if len(p) > 1 else ''
                    if email and '@' in email and url:
                        extracted[email] = url
                        c += 1
            yield f"  {f.filename}: {c} emails\n"
        # Load all validated
        validated = set()
        for f in validated_files:
            content = f.read().decode('utf-8-sig')
            c = 0
            for line in content.splitlines():
                if line and '@' in line and ',' not in line:
                    validated.add(line.strip().lower())
                    c += 1
            yield f"  {f.filename}: {c} emails\n"
        yield f"Total extracted: {len(extracted)}, validated: {len(validated)}\n"
        # Merge
        merged = [(e, extracted[e]) for e in validated if e in extracted]
        yield f"Merged pairs: {len(merged)}\n"
        # Filter
        good = []
        for e, u in merged:
            ul = u.lower()
            if not any(x in ul for x in SPAM) and any(x in ul for x in GOOD):
                good.append([e, u])
        yield f"Relevant leads: {len(good)}\n"
        if not good:
            yield "No leads left. Aborting.\n"
            return
        tmp = LEADS_DIR / f"filtered_{datetime.now().strftime('%Y%m%d_%H%M%S')}.csv"
        with open(tmp, 'w') as f:
            f.write("email,url\n")
            for e,u in good:
                f.write(f"{e},{u}\n")
        yield "Running Icebreaker...\n"
        ib = BASE / "icebreaker_agent.py"
        if ib.exists():
            subprocess.run(['python3', str(ib), str(tmp), '--offer', offer], capture_output=True, timeout=180)
            yield "Icebreaker done.\n"
        else:
            yield "Icebreaker not found!\n"
            return
        pers_files = sorted(PERS_DIR.glob("personalized_*.csv"), key=lambda x: x.stat().st_ctime, reverse=True)
        if not pers_files:
            yield "No personalized output.\n"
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
                         (row.get('email',''), row.get('first_name',''), row.get('subject_a','Quick question'), row.get('email_body',''), send_at.isoformat(), offer))
                queued += 1
        conn.commit()
        conn.close()
        yield f"Queued {queued} emails.\n"
        tg(f"Bulk process complete: {queued} emails queued for {offer}. Send 'launch {offer}'.")
        yield "Done. Check Telegram.\n"
    return Response(generate(), mimetype='text/plain')

if __name__ == '__main__':
    print("\n" + "="*50)
    print("Dashboard: http://107.173.41.13:8080")
    print("="*50)
    app.run(host='0.0.0.0', port=8080, debug=False)

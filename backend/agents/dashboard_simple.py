#!/usr/bin/env python3
import sqlite3, os, subprocess
from flask import Flask, render_template_string
from datetime import datetime, timezone

app = Flask(__name__)

HTML = """
<!DOCTYPE html>
<html>
<head><title>Income Engine</title>
<meta charset="UTF-8"><meta http-equiv="refresh" content="60">
<style>
body{background:#0a0e27;color:#fff;font-family:Arial,sans-serif;padding:30px;}
h1{text-align:center;color:#00ff88;margin-bottom:20px;}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:16px;}
.card{background:#111640;border-radius:12px;padding:20px;border:1px solid #1a1f55;}
.card h3{font-size:11px;color:#888;text-transform:uppercase;margin-bottom:4px;}
.card .val{font-size:36px;font-weight:700;color:#00ff88;}
.card .val.blue{color:#448aff;}.card .val.gold{color:#ffd740;}
.row{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:15px;}
.dot{width:10px;height:10px;border-radius:50%;display:inline-block;margin-right:6px;}
.up{background:#00ff88;}.down{background:#ff3344;}
.svc{font-size:13px;color:#aaa;}
</style>
</head>
<body>
<h1>Income Engine</h1>
<div class="row">{% for s in services %}<span class="svc"><span class="dot {{s.status}}"></span>{{s.name}}</span>{% endfor %}</div>
<div class="grid">
<div class="card"><h3>Sent Today</h3><div class="val blue">{{stats.today_sent}}</div></div>
<div class="card"><h3>In Queue</h3><div class="val gold">{{stats.in_queue}}</div></div>
<div class="card"><h3>Opens Today</h3><div class="val">{{stats.today_opens}}</div></div>
<div class="card"><h3>Clicks Today</h3><div class="val blue">{{stats.today_clicks}}</div></div>
<div class="card"><h3>Total Sent</h3><div class="val blue">{{stats.total_sent}}</div></div>
<div class="card"><h3>Leads Available</h3><div class="val gold">{{stats.leads}}</div></div>
</div>
</body>
</html>
"""

@app.route("/")
def dash():
    c = sqlite3.connect("/opt/warmup/campaigns.db")
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    today_sent = c.execute("SELECT COUNT(*) FROM queue WHERE sent=1 AND date(send_at)=?",(today,)).fetchone()[0]
    in_queue = c.execute("SELECT COUNT(*) FROM queue WHERE sent=0").fetchone()[0]
    total_sent = c.execute("SELECT COUNT(*) FROM queue WHERE sent=1").fetchone()[0]
    c.close()
    c2 = sqlite3.connect("/opt/warmup/jordan_data.db")
    today_opens = c2.execute("SELECT COUNT(*) FROM tracking_events WHERE event_type='open' AND date(timestamp)=?",(today,)).fetchone()[0]
    today_clicks = c2.execute("SELECT COUNT(*) FROM tracking_events WHERE event_type='click' AND date(timestamp)=?",(today,)).fetchone()[0]
    c2.close()
    leads = 0
    if os.path.exists("/opt/warmup/leads"):
        for f in os.listdir("/opt/warmup/leads"):
            if f.endswith(".csv"):
                with open(f"/opt/warmup/leads/{f}") as fp:
                    leads += sum(1 for _ in fp) - 1
    svcs = []
    for s in ["send-engine","income-engine-bot","income-engine-watcher","warmup-agent","n8n-bridge"]:
        r = subprocess.run(["systemctl","is-active",s],capture_output=True,text=True)
        svcs.append({"name":s,"status":"up" if "active" in r.stdout else "down"})
    return render_template_string(HTML, stats={"today_sent":today_sent,"in_queue":in_queue,"total_sent":total_sent,"today_opens":today_opens,"today_clicks":today_clicks,"leads":leads}, services=svcs)

if __name__ == "__main__":
    app.run(host="0.0.0.0",port=300
app.run(host="0.0.0.0",port=3002)

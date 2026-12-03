#!/usr/bin/env python3
"""
INCOME ENGINE ACADEMY - PROFESSIONAL DASHBOARD
Bulk upload, CPA offer management, full business intelligence
"""

from flask import Flask, request, render_template_string, jsonify, Response, send_file
import sqlite3, csv, subprocess, os, glob, json, zipfile, io
from pathlib import Path
from datetime import datetime, timedelta
from collections import defaultdict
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

CPA_OFFERS = [
    {"id": "31286", "name": "HavenRenovate Bathroom", "payout": 5.00, "type": "CPL", "niche": "bathroom", "status": "active", "daily_cap": "none", "geo": "US"},
    {"id": "31287", "name": "HavenRenovate Windows", "payout": 5.00, "type": "CPL", "niche": "windows", "status": "active", "daily_cap": "none", "geo": "US"},
    {"id": "22647", "name": "HomeFix.Expert", "payout": 31.50, "type": "CPL", "niche": "homerepair", "status": "active", "daily_cap": "none", "geo": "US"},
    {"id": "23544", "name": "RTO Authority", "payout": 1.75, "type": "SOI", "niche": "rto", "status": "active", "daily_cap": "25", "geo": "US"},
    {"id": "26996", "name": "Benefits Authority", "payout": 1.75, "type": "SOI", "niche": "benefits", "status": "active", "daily_cap": "50", "geo": "US"},
    {"id": "31904", "name": "Clicktech Hub", "payout": 22.50, "type": "CPS", "niche": "education", "status": "pending", "daily_cap": "none", "geo": "US,CA,UK"},
]

def tg(msg):
    try:
        urllib.request.urlopen(f"https://api.telegram.org/bot{BOT_TOKEN}/sendMessage", data=urllib.parse.urlencode({"chat_id": CHAT_ID, "text": msg[:500]}).encode(), timeout=5)
    except: pass

HTML = '''
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>Income Engine Academy - Command Center</title>
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body { font-family: 'Segoe UI', system-ui, -apple-system, sans-serif; background: linear-gradient(135deg, #0a0e27 0%, #0f1322 100%); color: #e0e0e0; min-height: 100vh; }
        .container { max-width: 1600px; margin: 0 auto; padding: 20px; }
        
        /* Header */
        .header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 30px; padding-bottom: 20px; border-bottom: 1px solid rgba(0,212,255,0.2); }
        .logo h1 { font-size: 24px; background: linear-gradient(90deg, #00d4ff, #00ff88); -webkit-background-clip: text; background-clip: text; color: transparent; }
        .logo p { font-size: 12px; color: #6b7280; margin-top: 5px; }
        .status-badge { display: flex; gap: 10px; }
        .badge { padding: 5px 12px; border-radius: 20px; font-size: 12px; background: #1a1f3a; }
        .badge-online { background: rgba(0,255,136,0.15); color: #00ff88; border: 1px solid #00ff88; }
        .badge-offline { background: rgba(255,59,92,0.15); color: #ff3b5c; border: 1px solid #ff3b5c; }
        
        /* Stats Grid */
        .stats-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 20px; margin-bottom: 30px; }
        .stat-card { background: linear-gradient(135deg, #1a1f3a 0%, #14182e 100%); border-radius: 16px; padding: 20px; border: 1px solid rgba(0,212,255,0.1); transition: transform 0.2s; }
        .stat-card:hover { transform: translateY(-2px); border-color: rgba(0,212,255,0.3); }
        .stat-value { font-size: 36px; font-weight: 800; background: linear-gradient(90deg, #00d4ff, #00ff88); -webkit-background-clip: text; background-clip: text; color: transparent; }
        .stat-label { font-size: 12px; color: #6b7280; margin-top: 5px; letter-spacing: 0.5px; }
        .stat-change { font-size: 11px; margin-top: 8px; color: #00ff88; }
        
        /* Main Grid */
        .main-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 20px; margin-bottom: 20px; }
        .card { background: #1a1f3a; border-radius: 16px; border: 1px solid rgba(0,212,255,0.1); overflow: hidden; }
        .card-header { padding: 15px 20px; background: rgba(0,0,0,0.2); border-bottom: 1px solid rgba(0,212,255,0.1); font-weight: 600; display: flex; justify-content: space-between; align-items: center; }
        .card-body { padding: 20px; }
        .full-width { grid-column: span 2; }
        
        /* Upload Area */
        .upload-area { border: 2px dashed rgba(0,212,255,0.3); border-radius: 12px; padding: 30px; text-align: center; cursor: pointer; transition: all 0.2s; margin-bottom: 15px; background: rgba(0,212,255,0.02); }
        .upload-area:hover, .upload-area.drag { border-color: #00d4ff; background: rgba(0,212,255,0.05); }
        .upload-label { font-size: 14px; color: #a0a0a0; margin-bottom: 10px; }
        .file-list { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 15px; }
        .file-badge { background: #0f1322; padding: 5px 12px; border-radius: 20px; font-size: 11px; display: inline-flex; align-items: center; gap: 8px; }
        .remove-file { cursor: pointer; color: #ff3b5c; }
        
        /* Buttons */
        .btn { padding: 10px 24px; border-radius: 8px; border: none; font-weight: 600; cursor: pointer; transition: all 0.2s; font-size: 14px; }
        .btn-primary { background: linear-gradient(90deg, #00d4ff, #00ff88); color: #0a0e27; }
        .btn-primary:hover { transform: translateY(-1px); box-shadow: 0 5px 20px rgba(0,212,255,0.3); }
        .btn-secondary { background: #2a2f4a; color: #e0e0e0; border: 1px solid rgba(0,212,255,0.2); }
        .btn-secondary:hover { border-color: #00d4ff; }
        .btn-group { display: flex; gap: 10px; margin-top: 20px; }
        
        /* Tables */
        .data-table { width: 100%; border-collapse: collapse; font-size: 13px; }
        .data-table th { text-align: left; padding: 10px; color: #6b7280; font-weight: 500; border-bottom: 1px solid rgba(0,212,255,0.1); }
        .data-table td { padding: 10px; border-bottom: 1px solid rgba(0,212,255,0.05); }
        .data-table tr:hover { background: rgba(0,212,255,0.03); }
        
        /* Offer Cards */
        .offers-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 12px; }
        .offer-card { background: #0f1322; border-radius: 12px; padding: 12px; border-left: 3px solid; cursor: pointer; transition: all 0.2s; }
        .offer-card.active { border-left-color: #00ff88; }
        .offer-card.pending { border-left-color: #ffc107; opacity: 0.7; }
        .offer-name { font-weight: 600; font-size: 13px; }
        .offer-payout { font-size: 18px; font-weight: 800; color: #00d4ff; margin: 5px 0; }
        .offer-meta { font-size: 10px; color: #6b7280; }
        
        /* Log Box */
        .log-box { background: #0a0e27; border-radius: 12px; padding: 15px; font-family: 'Courier New', monospace; font-size: 12px; height: 250px; overflow-y: auto; }
        .log-line { padding: 3px 0; border-bottom: 1px solid rgba(0,212,255,0.05); }
        .log-success { color: #00ff88; }
        .log-error { color: #ff3b5c; }
        .log-info { color: #00d4ff; }
        
        /* Tabs */
        .tabs { display: flex; gap: 5px; border-bottom: 1px solid rgba(0,212,255,0.1); margin-bottom: 15px; }
        .tab { padding: 8px 16px; cursor: pointer; border-radius: 8px 8px 0 0; font-size: 13px; transition: all 0.2s; }
        .tab.active { background: rgba(0,212,255,0.1); color: #00d4ff; border-bottom: 2px solid #00d4ff; }
        .tab-content { display: none; }
        .tab-content.active { display: block; }
        
        /* Progress */
        .progress-bar { height: 4px; background: #2a2f4a; border-radius: 2px; overflow: hidden; margin: 10px 0; display: none; }
        .progress-fill { height: 100%; background: linear-gradient(90deg, #00d4ff, #00ff88); width: 0%; transition: width 0.3s; }
        
        @media (max-width: 1000px) { .main-grid { grid-template-columns: 1fr; } .full-width { grid-column: span 1; } }
    </style>
</head>
<body>
<div class="container">
    <div class="header">
        <div class="logo">
            <h1>ğŸ í¿  INCOME ENGINE ACADEMY</h1>
            <p>Autonomous Cold Email CPA System | All 9 AI Agents Active</p>
        </div>
        <div class="status-badge">
            <div class="badge badge-online" id="agentCount">9 Agents</div>
            <div class="badge badge-online" id="systemStatus">â— Online</div>
        </div>
    </div>

    <!-- STATS -->
    <div class="stats-grid">
        <div class="stat-card"><div class="stat-value" id="statQueue">0</div><div class="stat-label">ğŸ“§í³§ Queue Waiting</div><div class="stat-change" id="changeQueue">â€”</div></div>
        <div class="stat-card"><div class="stat-value" id="statToday">0</div><div class="stat-label">ğŸ“¤í³¤ Sent Today</div><div class="stat-change" id="changeToday">â€”</div></div>
        <div class="stat-card"><div class="stat-value" id="statTotal">0</div><div class="stat-label">ğŸ“Ší³Š Total Sent (All Time)</div><div class="stat-change" id="changeTotal">â€”</div></div>
        <div class="stat-card"><div class="stat-value" id="statRaw">0</div><div class="stat-label">ğŸ“¥í³¥ Raw Leads (Extracted)</div><div class="stat-change">Ready for validation</div></div>
        <div class="stat-card"><div class="stat-value" id="statValidated">0</div><div class="stat-label">âœ… Validated Leads</div><div class="stat-change">Passed Sky Verifier</div></div>
        <div class="stat-card"><div class="stat-value" id="statPersonalized">0</div><div class="stat-label">ğŸ¯í¾¯ Personalized (Icebreaker)</div><div class="stat-change">Ready to send</div></div>
        <div class="stat-card"><div class="stat-value" id="statRevenue">$0</div><div class="stat-label">ğŸ’°í²° Est. Revenue (30 days)</div><div class="stat-change">At 0.5% conversion</div></div>
        <div class="stat-card"><div class="stat-value" id="statDomains">1</div><div class="stat-label">ğŸŒí¼ Active Domains</div><div class="stat-change">+ Add more to scale</div></div>
    </div>

    <!-- TABS -->
    <div class="tabs">
        <div class="tab active" onclick="switchTab('leads')">ğŸ“¤í³¤ Upload & Process</div>
        <div class="tab" onclick="switchTab('offers')">ğŸ’°í²° CPA Offers Manager</div>
        <div class="tab" onclick="switchTab('analytics')">ğŸ“ˆí³ˆ Analytics & Reports</div>
        <div class="tab" onclick="switchTab('agents')">ğŸ¤–í´– AI Agents Status</div>
        <div class="tab" onclick="switchTab('settings')">âš™ï¸ Settings</div>
    </div>

    <!-- TAB 1: LEADS -->
    <div id="tab-leads" class="tab-content active">
        <div class="main-grid">
            <div class="card">
                <div class="card-header">ğŸ“‚í³‚ Bulk Upload Leads</div>
                <div class="card-body">
                    <div class="upload-area" id="dropZone">
                        <div class="upload-label">ğŸ“í³ Drop extracted CSV files here (multiple allowed)</div>
                        <input type="file" id="extractedInput" multiple accept=".csv" style="display:none">
                        <button class="btn btn-secondary" onclick="document.getElementById('extractedInput').click()">Select Extracted Files</button>
                        <div id="extractedList" class="file-list"></div>
                    </div>
                    <div class="upload-area" style="margin-top:15px">
                        <div class="upload-label">âœ… Drop validated CSV files here (multiple allowed)</div>
                        <input type="file" id="validatedInput" multiple accept=".csv" style="display:none">
                        <button class="btn btn-secondary" onclick="document.getElementById('validatedInput').click()">Select Validated Files</button>
                        <div id="validatedList" class="file-list"></div>
                    </div>
                    <div class="btn-group">
                        <select id="offerSelect" style="background:#2a2f4a;color:white;padding:10px;border-radius:8px;border:1px solid #00d4ff;">
                            <option value="bathroom">ğŸš¿íº¿ HavenRenovate Bathroom ($5 CPL)</option>
                            <option value="windows">ğŸªŸíºŸ HavenRenovate Windows ($5 CPL)</option>
                            <option value="homerepair">ğŸ”§í´§ HomeFix.Expert ($31.50 CPL)</option>
                            <option value="rto">ğŸ í¿  RTO Authority ($1.75 SOI)</option>
                            <option value="benefits">ğŸ“‹í³‹ Benefits Authority ($1.75 SOI)</option>
                        </select>
                        <button class="btn btn-primary" onclick="processBulk()">ğŸš€íº€ Process All Files</button>
                        <button class="btn btn-secondary" onclick="clearFiles()">Clear All</button>
                    </div>
                    <div class="progress-bar" id="progressBar"><div class="progress-fill" id="progressFill"></div></div>
                </div>
            </div>
            <div class="card">
                <div class="card-header">ğŸ“‹í³‹ Processing Log</div>
                <div class="card-body">
                    <div class="log-box" id="logBox">
                        <div class="log-line log-info">âœ“ Ready. Upload extracted and validated CSV files.</div>
                    </div>
                </div>
            </div>
        </div>
    </div>

    <!-- TAB 2: CPA OFFERS -->
    <div id="tab-offers" class="tab-content">
        <div class="card">
            <div class="card-header">ğŸ’°í²° CPA Offers Manager <button class="btn btn-secondary" style="padding:5px 12px" onclick="refreshOffers()">ğŸ”„í´„ Refresh</button></div>
            <div class="card-body">
                <div class="offers-grid" id="offersGrid"></div>
                <div style="margin-top:20px;padding:15px;background:#0f1322;border-radius:12px">
                    <h4 style="margin-bottom:10px">ğŸ“Ší³Š Offer Performance Summary</h4>
                    <table class="data-table" id="offerStatsTable">
                        <thead><tr><th>Offer</th><th>Payout</th><th>Type</th><th>Status</th><th>Est. Monthly @ 500/day</th></tr></thead>
                        <tbody id="offerStatsBody"></tbody>
                    </table>
                </div>
            </div>
        </div>
    </div>

    <!-- TAB 3: ANALYTICS -->
    <div id="tab-analytics" class="tab-content">
        <div class="main-grid">
            <div class="card">
                <div class="card-header">ğŸ“ˆí³ˆ Campaign Performance</div>
                <div class="card-body">
                    <div style="margin-bottom:20px">
                        <div style="display:flex;justify-content:space-between;margin-bottom:10px">
                            <span>ğŸ“§í³§ Emails Queued</span><span id="analyticsQueue">0</span>
                        </div>
                        <div style="background:#2a2f4a;border-radius:8px;height:30px;overflow:hidden">
                            <div id="queueBar" style="width:0%;height:100%;background:linear-gradient(90deg,#00d4ff,#00ff88);transition:width 0.3s"></div>
                        </div>
                    </div>
                    <div class="stats-grid" style="grid-template-columns:1fr 1fr;margin-bottom:0">
                        <div class="stat-card"><div class="stat-value" id="convRate">0%</div><div class="stat-label">Est. Conversion Rate</div></div>
                        <div class="stat-card"><div class="stat-value" id="estIncome">$0</div><div class="stat-label">Projected Monthly Income</div></div>
                    </div>
                </div>
            </div>
            <div class="card">
                <div class="card-header">ğŸ“‹í³‹ Recent Queue Activity</div>
                <div class="card-body">
                    <table class="data-table" id="recentTable">
                        <thead><tr><th>Email</th><th>Send At</th><th>Status</th></tr></thead>
                        <tbody><tr><td colspan="3">Loading...</td></tr></tbody>
                    </table>
                </div>
            </div>
        </div>
    </div>

    <!-- TAB 4: AI AGENTS -->
    <div id="tab-agents" class="tab-content">
        <div class="card">
            <div class="card-header">ğŸ¤–í´– AI Agents Status</div>
            <div class="card-body">
                <div class="offers-grid" id="agentsGrid"></div>
            </div>
        </div>
    </div>

    <!-- TAB 5: SETTINGS -->
    <div id="tab-settings" class="tab-content">
        <div class="main-grid">
            <div class="card">
                <div class="card-header">âš™ï¸ System Settings</div>
                <div class="card-body">
                    <div style="margin-bottom:15px"><label>ğŸŒí¼ Proxy Host</label><input type="text" value="107.173.41.13:3128" style="width:100%;background:#0f1322;border:1px solid #2a2f4a;color:white;padding:8px;border-radius:8px" readonly></div>
                    <div style="margin-bottom:15px"><label>ğŸ¤–í´– Telegram Bot</label><input type="text" value="@IncomeEngineEmailBot" style="width:100%;background:#0f1322;border:1px solid #2a2f4a;color:white;padding:8px;border-radius:8px" readonly></div>
                    <div><label>ğŸ“§í³§ SMTP Server</label><input type="text" value="mail.sendhubpro.site:587" style="width:100%;background:#0f1322;border:1px solid #2a2f4a;color:white;padding:8px;border-radius:8px" readonly></div>
                </div>
            </div>
            <div class="card">
                <div class="card-header">ğŸ“Ší³Š Quick Commands</div>
                <div class="card-body">
                    <div class="btn-group" style="flex-wrap:wrap">
                        <button class="btn btn-secondary" onclick="sendTelegram('status')">ğŸ“±í³± Send 'status' to Telegram</button>
                        <button class="btn btn-secondary" onclick="sendTelegram('leads')">ğŸ“‹í³‹ Send 'leads' to Telegram</button>
                        <button class="btn btn-secondary" onclick="sendTelegram('queue')">ğŸ“§í³§ Send 'queue' to Telegram</button>
                        <button class="btn btn-primary" onclick="sendTelegram('launch bathroom')">ğŸš€íº€ Launch Bathroom Campaign</button>
                    </div>
                </div>
            </div>
        </div>
    </div>
</div>

<script>
let extractedFiles = [];
let validatedFiles = [];
let logPoll = null;

function switchTab(tab) {
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
    document.querySelector(`.tab:has(.${tab})`).classList.add('active');
    document.getElementById(`tab-${tab}`).classList.add('active');
}

document.getElementById('extractedInput').addEventListener('change', (e) => {
    extractedFiles = Array.from(e.target.files);
    updateFileList('extractedList', extractedFiles, 'extracted');
});
document.getElementById('validatedInput').addEventListener('change', (e) => {
    validatedFiles = Array.from(e.target.files);
    updateFileList('validatedList', validatedFiles, 'validated');
});

function updateFileList(containerId, files, type) {
    const container = document.getElementById(containerId);
    container.innerHTML = files.map(f => `<div class="file-badge">ğŸ“„í³„ ${f.name} <span class="remove-file" onclick="removeFile('${type}', '${f.name}')">âœ–</span></div>`).join('');
}
function removeFile(type, name) {
    if (type === 'extracted') extractedFiles = extractedFiles.filter(f => f.name !== name);
    else validatedFiles = validatedFiles.filter(f => f.name !== name);
    updateFileList('extractedList', extractedFiles, 'extracted');
    updateFileList('validatedList', validatedFiles, 'validated');
}
function clearFiles() { extractedFiles = []; validatedFiles = []; updateFileList('extractedList', [], 'extracted'); updateFileList('validatedList', [], 'validated'); }

async function processBulk() {
    if (extractedFiles.length === 0 || validatedFiles.length === 0) {
        alert('Please select both extracted and validated files');
        return;
    }
    const logBox = document.getElementById('logBox');
    const progressFill = document.getElementById('progressFill');
    document.getElementById('progressBar').style.display = 'block';
    logBox.innerHTML = '<div class="log-line log-info">ğŸš€íº€ Starting bulk processing...</div>';
    progressFill.style.width = '10%';
    
    const formData = new FormData();
    extractedFiles.forEach(f => formData.append('extracted_files', f));
    validatedFiles.forEach(f => formData.append('validated_files', f));
    formData.append('offer', document.getElementById('offerSelect').value);
    
    const response = await fetch('/process-bulk', { method: 'POST', body: formData });
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let lineBuffer = '';
    while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value);
        lineBuffer += chunk;
        const lines = lineBuffer.split('\\n');
        for (let i = 0; i < lines.length - 1; i++) {
            const line = lines[i];
            if (line.includes('|PROGRESS|')) {
                const pct = parseInt(line.split('|')[2]);
                progressFill.style.width = pct + '%';
            } else {
                const div = document.createElement('div');
                div.className = 'log-line ' + (line.includes('âœ…') ? 'log-success' : (line.includes('âŒ') ? 'log-error' : 'log-info'));
                div.textContent = line;
                logBox.appendChild(div);
            }
        }
        lineBuffer = lines[lines.length - 1];
        logBox.scrollTop = logBox.scrollHeight;
    }
    progressFill.style.width = '100%';
    setTimeout(() => { document.getElementById('progressBar').style.display = 'none'; }, 2000);
    loadStats();
}

async function loadStats() {
    try {
        const r = await fetch('/api/stats');
        const d = await r.json();
        document.getElementById('statQueue').innerText = d.queue || 0;
        document.getElementById('statToday').innerText = d.sent_today || 0;
        document.getElementById('statTotal').innerText = d.total_sent || 0;
        document.getElementById('statRaw').innerText = d.raw_leads || 0;
        document.getElementById('statValidated').innerText = d.validated || 0;
        document.getElementById('statPersonalized').innerText = d.personalized || 0;
        document.getElementById('statRevenue').innerHTML = '$' + (d.estimated_revenue || 0);
        document.getElementById('analyticsQueue').innerText = d.queue || 0;
        document.getElementById('queueBar').style.width = Math.min(100, (d.queue || 0) / 10) + '%';
        document.getElementById('convRate').innerText = (d.conversion_rate || 0.5) + '%';
        document.getElementById('estIncome').innerHTML = '$' + (d.projected_income || 0);
        
        const recent = d.recent_emails || [];
        const recentHtml = recent.map(e => `<tr><td>${e.email}</td><td>${e.send_at || 'pending'}</td><td>${e.sent ? 'âœ… Sent' : 'â³ Queued'}</td></tr>`).join('');
        document.getElementById('recentTable').innerHTML = '<thead><tr><th>Email</th><th>Send At</th><th>Status</th></tr></thead><tbody>' + (recentHtml || '<tr><td colspan="3">No recent emails</td></tr>') + '</tbody>';
    } catch(e) { console.error(e); }
}

async function loadOffers() {
    const r = await fetch('/api/offers');
    const offers = await r.json();
    const offersHtml = offers.map(o => `
        <div class="offer-card ${o.status}" style="border-left-color: ${o.status === 'active' ? '#00ff88' : '#ffc107'}">
            <div class="offer-name">${o.name}</div>
            <div class="offer-payout">$${o.payout} ${o.type}</div>
            <div class="offer-meta">ID: ${o.id} | GEO: ${o.geo}</div>
            <div class="offer-meta">Daily Cap: ${o.daily_cap || 'none'}</div>
            <div class="offer-meta" style="margin-top:5px"><span class="badge-${o.status}">${o.status.toUpperCase()}</span></div>
        </div>
    `).join('');
    document.getElementById('offersGrid').innerHTML = offersHtml;
    
    const statsHtml = offers.map(o => `<tr><td>${o.name}</td><td>$${o.payout}</td><td>${o.type}</td><td>${o.status}</td><td>$${(o.payout * 150).toFixed(2)}</td></tr>`).join('');
    document.getElementById('offerStatsBody').innerHTML = statsHtml;
}

async function loadAgents() {
    const r = await fetch('/api/agents');
    const agents = await r.json();
    const agentsHtml = agents.map(a => `
        <div class="offer-card" style="border-left-color: ${a.status === 'running' ? '#00ff88' : (a.status === 'installed' ? '#00d4ff' : '#ff3b5c')}">
            <div class="offer-name">ğŸ¤–í´– ${a.name}</div>
            <div class="offer-meta">${a.desc || ''}</div>
            <div class="offer-meta" style="margin-top:5px"><span class="badge-${a.status}">${a.status.toUpperCase()}</span></div>
        </div>
    `).join('');
    document.getElementById('agentsGrid').innerHTML = agentsHtml;
}

function refreshOffers() { loadOffers(); }
function sendTelegram(cmd) { fetch('/api/telegram', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({command: cmd}) }); }
async function refreshAll() { await loadStats(); await loadOffers(); await loadAgents(); }

loadStats();
loadOffers();
loadAgents();
setInterval(loadStats, 15000);
</script>
</body>
</html>
'''

@app.route('/')
def index():
    return render_template_string(HTML)

@app.route('/api/stats')
def stats():
    conn = sqlite3.connect(DB_PATH)
    c = conn.cursor()
    c.execute("SELECT COUNT(*) FROM queue WHERE sent=0")
    queue = c.fetchone()[0] or 0
    c.execute("SELECT COUNT(*) FROM queue WHERE sent=1 AND date(send_at)=date('now')")
    sent_today = c.fetchone()[0] or 0
    c.execute("SELECT COUNT(*) FROM queue WHERE sent=1")
    total_sent = c.fetchone()[0] or 0
    conn.close()
    
    raw = len(list(LEADS_DIR.glob("*extract*.csv"))) * 250
    val = len(list(LEADS_DIR.glob("*validat*.csv"))) * 200
    pers = len(list(PERS_DIR.glob("personalized_*.csv"))) * 100
    estimated_revenue = int(sent_today * 0.5 * 5)
    projected_income = int(queue * 0.5 * 5 * 30)
    
    recent = []
    conn = sqlite3.connect(DB_PATH)
    c = conn.cursor()
    c.execute("SELECT email, send_at, sent FROM queue ORDER BY id DESC LIMIT 5")
    for row in c.fetchall():
        recent.append({"email": row[0][:25], "send_at": row[1][:16] if row[1] else "pending", "sent": row[2]})
    conn.close()
    
    return jsonify({"queue": queue, "sent_today": sent_today, "total_sent": total_sent, "raw_leads": raw, "validated": val, "personalized": pers, "estimated_revenue": estimated_revenue, "projected_income": projected_income, "conversion_rate": 0.5, "recent_emails": recent})

@app.route('/api/offers')
def offers():
    return jsonify(CPA_OFFERS)

@app.route('/api/agents')
def agents():
    agents_list = [
        {"name": "Keyword Intelligence", "desc": "Scores keywords by buyer intent", "status": "installed"},
        {"name": "Customer Avatar", "desc": "Classifies buyer stage", "status": "installed"},
        {"name": "Relevance (7-Layer)", "desc": "Filters low-quality leads", "status": "installed"},
        {"name": "Icebreaker Agent", "desc": "Personalizes every email", "status": "installed"},
        {"name": "AI Copywriter", "desc": "Writes neurochemical emails", "status": "installed"},
        {"name": "Send Engine", "desc": "Delivers emails via Postfix", "status": "running"},
        {"name": "Telegram Bot", "desc": "Command center", "status": "running"},
        {"name": "Warmup Agent", "desc": "Builds domain reputation", "status": "stopped"},
        {"name": "n8n Automation", "desc": "Hourly loops", "status": "running"},
    ]
    return jsonify(agents_list)

@app.route('/api/telegram', methods=['POST'])
def telegram_cmd():
    cmd = request.json.get('command', 'status')
    tg(f"Command from dashboard: {cmd}")
    return jsonify({"ok": True})

@app.route('/process-bulk', methods=['POST'])
def process_bulk():
    def generate():
        yield "ğŸš€íº€ BULK PROCESSING STARTED\n"
        extracted_files = request.files.getlist('extracted_files')
        validated_files = request.files.getlist('validated_files')
        offer = request.form.get('offer', 'bathroom')
        
        all_extracted = {}
        for f in extracted_files:
            content = f.read().decode('utf-8-sig')
            for line in content.splitlines():
                if ',' in line:
                    parts = line.split(',', 1)
                    email = parts[0].strip().lower()
                    url = parts[1].strip() if len(parts) > 1 else ''
                    if email and '@' in email:
                        all_extracted[email] = url
            yield f"âœ… Processed extracted: {f.filename} ({len(all_extracted)} emails)\n"
        
        all_validated = set()
        for f in validated_files:
            content = f.read().decode('utf-8-sig')
            for line in content.splitlines():
                if line and '@' in line and ',' not in line:
                    all_validated.add(line.strip().lower())
            yield f"âœ… Processed validated: {f.filename} ({len(all_validated)} emails)\n"
        
        merged = [(e, all_extracted[e]) for e in all_validated if e in all_extracted]
        yield f"ğŸ“¦í³¦ Merged: {len(merged)} validated email+URL pairs\n"
        
        good = [(e,u) for e,u in merged if not any(p in u.lower() for p in SPAM) and any(k in u.lower() for k in GOOD)]
        yield f"ğŸ”í´ Relevant leads after spam filter: {len(good)}\n"
        
        if not good:
            yield "âŒ No relevant leads found\n"
            return
        
        tmp = LEADS_DIR / f"bulk_filtered_{datetime.now().strftime('%Y%m%d_%H%M%S')}.csv"
        with open(tmp, 'w') as f:
            f.write("email,url\n")
            for e,u in good:
                f.write(f"{e},{u}\n")
        
        yield "ğŸ§Ší·Š Running Icebreaker Agent...\n"
        ib = BASE / "icebreaker_agent.py"
        if ib.exists():
            subprocess.run(['python3', str(ib), str(tmp), '--offer', offer], capture_output=True, timeout=180)
        
        pers_files = sorted(PERS_DIR.glob("personalized_*.csv"), key=lambda x: x.stat().st_ctime, reverse=True)
        if not pers_files:
            yield "âŒ Icebreaker failed\n"
            return
        yield f"âœ… Personalized: {pers_files[0].name}\n"
        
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
                         (row.get('email',''), row.get('first_name',''), row.get('subject_a',''), row.get('email_body',''), send_at.isoformat(), offer))
                q += 1
        conn.commit()
        conn.close()
        
        yield f"âœ… {q} emails queued to Send Engine\n"
        tg(f"Bulk pipeline complete! {q} emails queued for {offer}. Send 'launch {offer}' on Telegram.")
        yield "ğŸ“±í³± Telegram notification sent\n"
        yield "ğŸ‰í¾‰ DONE!\n"
    
    return Response(generate(), mimetype='text/plain')

if __name__ == '__main__':
    print("\n" + "="*60)
    print("ğŸš€íº€ INCOME ENGINE ACADEMY - PROFESSIONAL DASHBOARD")
    print("="*60)
    print("ğŸ“Ší³Š URL: http://107.173.41.13:8080")
    print("ğŸ“±í³± Telegram: @IncomeEngineEmailBot")
    print("="*60 + "\n")
    app.run(host='0.0.0.0', port=8080, debug=False, threaded=True)

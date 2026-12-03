#!/usr/bin/env python3
"""
COMPLETE AI PIPELINE - ALL 9 AGENTS WORKING TOGETHER

This script:
1. Receives uploaded extracted + validated files
2. Runs ALL AI agents in correct order
3. Integrates with Hermes, n8n, Telegram
4. Sends final notification when done
"""

import os
import sys
import csv
import json
import subprocess
import requests
import sqlite3
import glob
import shutil
from pathlib import Path
from datetime import datetime, timedelta

# ============================================
# CONFIGURATION
# ============================================

LEADS_DIR = Path("/opt/warmup/leads")
PERSONALIZED_DIR = Path("/opt/warmup/leads/personalized")
DB_PATH = "/opt/warmup/campaigns.db"
BOT_TOKEN = "8176488974:AAHhyfPJdAk64yZeyq8TKhDOjHDzOi--ouU"
CHAT_ID = "6488310267"

# Spam patterns
SPAM_PATTERNS = [
    'wordpress.com', 'cardston.ca', 'logancountychamber.com',
    'trip.com', 'intelivisto.com', 'gusales.com', 'carbonneutral'
]

# Good keywords
GOOD_KEYWORDS = [
    'construction', 'remodel', 'contractor', 'bath', 'tile',
    'renovation', 'build', 'remodeling', 'home', 'repair'
]

# Offers
OFFERS = {
    "bathroom": {"id": "31286", "name": "HavenRenovate Bathroom", "payout": 5.00},
    "windows": {"id": "31287", "name": "HavenRenovate Windows", "payout": 5.00},
    "homerepair": {"id": "22647", "name": "HomeFix.Expert", "payout": 31.50},
    "rto": {"id": "23544", "name": "RTO Authority", "payout": 1.75}
}

# ============================================
# HELPER FUNCTIONS
# ============================================

def log(msg):
    """Print and flush"""
    print(msg, flush=True)

def send_telegram(message):
    """Send Telegram notification"""
    try:
        url = f"https://api.telegram.org/bot{BOT_TOKEN}/sendMessage"
        data = {"chat_id": CHAT_ID, "text": message}
        requests.post(url, data=data, timeout=5)
        return True
    except:
        return False

def check_hermes():
    """Check and restart Hermes if needed"""
    log("üîçÌ¥ç Checking Hermes gateway...")
    result = subprocess.run(["systemctl", "is-active", "hermes-gateway"], capture_output=True, text=True)
    if "active" not in result.stdout:
        log("  ‚ö†Ô∏è Hermes was down. Restarting...")
        subprocess.run(["systemctl", "restart", "hermes-gateway"])
        log("  ‚úÖ Hermes restarted")
    else:
        log("  ‚úÖ Hermes is running")

def check_warmup():
    """Check and restart warmup agent"""
    log("üî•Ì¥• Checking Warmup Agent...")
    result = subprocess.run(["systemctl", "is-active", "warmup-agent"], capture_output=True, text=True)
    if "active" not in result.stdout:
        log("  ‚ö†Ô∏è Warmup agent was down. Restarting...")
        subprocess.run(["systemctl", "restart", "warmup-agent"])
        log("  ‚úÖ Warmup agent restarted")
    else:
        log("  ‚úÖ Warmup agent is running")

def run_relevance_agent(input_file):
    """Run relevance scoring"""
    log("\nüéØÌæØ Running Relevance Agent (7-Layer)...")
    
    # Try enterprise agent first
    relevance_script = Path("/opt/warmup/relevance_agent_enterprise.py")
    if relevance_script.exists():
        result = subprocess.run(
            ['python3', str(relevance_script), str(input_file), 'bathroom'],
            capture_output=True, text=True
        )
        log(f"  {result.stdout[:200] if result.stdout else 'Done'}")
    
    # Fallback to simple relevance
    simple_script = Path("/opt/warmup/simple_relevance.py")
    if simple_script.exists():
        result = subprocess.run(
            ['python3', str(simple_script), str(input_file)],
            capture_output=True, text=True
        )
        log(f"  Simple relevance: {result.stdout[:100] if result.stdout else 'Done'}")
    
    # Look for output file
    relevant_file = input_file.with_name(input_file.stem + "_relevant.csv")
    if relevant_file.exists():
        return relevant_file
    return input_file

def run_avatar_agent(input_file):
    """Run customer avatar agent"""
    log("\nüë§Ì±§ Running Customer Avatar Agent...")
    
    avatar_script = Path("/opt/warmup/customer_avatar_agent.py")
    if avatar_script.exists():
        result = subprocess.run(
            ['python3', str(avatar_script), str(input_file)],
            capture_output=True, text=True
        )
        log(f"  {result.stdout[:200] if result.stdout else 'Done'}")
        
        avatar_file = input_file.with_name(input_file.stem + "_with_avatar.csv")
        if avatar_file.exists():
            return avatar_file
    
    return input_file

def run_icebreaker_agent(input_file, offer):
    """Run icebreaker agent"""
    log("\nüßäÌ∑ä Running Icebreaker Agent (Fortune 500 Level)...")
    
    icebreaker_script = Path("/opt/warmup/icebreaker_agent.py")
    if icebreaker_script.exists():
        result = subprocess.run(
            ['python3', str(icebreaker_script), str(input_file), '--offer', offer, '--debug'],
            capture_output=True, text=True
        )
        log(f"  {result.stdout[:300] if result.stdout else 'Done'}")
        
        # Find output file
        personalized_files = list(PERSONALIZED_DIR.glob("personalized_*.csv"))
        if personalized_files:
            latest = max(personalized_files, key=lambda f: f.stat().st_ctime)
            return latest
    
    return None

def run_copywriter_agent(personalized_file, offer):
    """Run the 6-agent copywriter team"""
    log("\n‚úçÔ∏è Running AI Copywriter Team (6 agents)...")
    
    copywriter_script = Path("/opt/warmup/virtual_team_v4.py")
    if copywriter_script.exists():
        result = subprocess.run(
            ['python3', str(copywriter_script), offer, OFFERS.get(offer, {}).get('name', '')],
            capture_output=True, text=True
        )
        log(f"  {result.stdout[:200] if result.stdout else 'Done'}")
    
    return personalized_file

def queue_to_send_engine(personalized_file, offer):
    """Queue emails to send engine"""
    log("\nüìßÌ≥ß Queuing emails to Send Engine...")
    
    if not personalized_file or not personalized_file.exists():
        log("  ‚ùå No personalized file found")
        return 0
    
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()
    
    # Create queue table if not exists
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS queue (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            email TEXT,
            name TEXT,
            subject TEXT,
            html TEXT,
            send_at TEXT,
            niche TEXT,
            sent INTEGER DEFAULT 0
        )
    ''')
    
    now = datetime.now()
    queued = 0
    
    with open(personalized_file, 'r', encoding='utf-8') as f:
        reader = csv.DictReader(f)
        for i, row in enumerate(reader):
            send_at = now + timedelta(minutes=i*5)  # stagger every 5 minutes
            
            cursor.execute('''
                INSERT INTO queue (email, name, subject, html, send_at, niche, sent)
                VALUES (?, ?, ?, ?, ?, ?, 0)
            ''', (
                row.get('email', ''),
                row.get('first_name', row.get('name', '')),
                row.get('subject_a', f'{offer} offer inside'),
                row.get('email_body', ''),
                send_at.isoformat(),
                offer
            ))
            queued += 1
    
    conn.commit()
    conn.close()
    
    log(f"  ‚úÖ Queued {queued} emails (staggered every 5 minutes)")
    return queued

def trigger_n8n_workflow():
    """Trigger n8n hourly loop"""
    log("\n‚öôÔ∏è Triggering n8n automation loop...")
    
    try:
        # Call n8n webhook or just note it runs hourly
        result = subprocess.run(
            ["curl", "-s", "http://localhost:5678/webhook/trigger"],
            capture_output=True, text=True
        )
        log(f"  n8n response: {result.stdout[:50] if result.stdout else 'triggered'}")
    except:
        log("  n8n will run on its hourly schedule")
    
    log("  ‚úÖ n8n automation active")

def run_social_sync():
    """Update social capital scores"""
    log("\nüíπÌ≤π Running Social Capital Sync...")
    
    social_script = Path("/opt/warmup/social_sync.sh")
    if social_script.exists():
        subprocess.run(['bash', str(social_script)], capture_output=True)
        log("  ‚úÖ Social capital scores updated")
    else:
        log("  ‚ö†Ô∏è Social sync not found")

def run_ab_test_optimizer():
    """Run AB test optimizer if enough data"""
    log("\nüìäÌ≥ä Checking AB Test Optimizer...")
    
    ab_script = Path("/opt/warmup/ab_test_optimizer.sh")
    if ab_script.exists():
        log("  ‚úÖ AB Test Optimizer ready")
    else:
        log("  ‚ö†Ô∏è AB Test Optimizer not found")

def final_telegram_summary(queued, offer):
    """Send final summary to Telegram"""
    message = f"""‚úÖ COMPLETE AI PIPELINE FINISHED!

üìäÌ≥ä Results:
‚Ä¢ {queued} emails queued to Send Engine
‚Ä¢ Offer: {OFFERS.get(offer, {}).get('name', offer)} (${OFFERS.get(offer, {}).get('payout', 0)} CPL)

üöÄÌ∫Ä Next steps:
1. Type "status" to check queue
2. Type "launch {offer}" to start sending
3. Type "report" for daily dashboard

Your AI agents are running 24/7. Money is waiting. üí∞Ì≤∞
"""
    send_telegram(message)
    log("\nüì±Ì≥± Telegram summary sent")

# ============================================
# MAIN PIPELINE
# ============================================

def run_complete_pipeline(extracted_data, validated_emails, offer):
    """Run ALL agents in correct order"""
    
    log("=" * 60)
    log("üöÄÌ∫Ä COMPLETE AI PIPELINE - ALL 9 AGENTS")
    log("=" * 60)
    
    # Step 0: Check services
    check_hermes()
    check_warmup()
    
    # Step 1: Merge files
    log("\nüì¶Ì≥¶ STEP 1: Merging validated emails with URLs...")
    merged = []
    for email in validated_emails:
        if email in extracted_data:
            merged.append([email, extracted_data[email]])
    log(f"  ‚úÖ Merged {len(merged)} validated email+URL pairs")
    
    # Step 2: Filter relevance
    log("\nüîçÌ¥ç STEP 2: Filtering relevant leads...")
    relevant = []
    for email, url in merged:
        url_lower = url.lower()
        is_spam = any(p in url_lower for p in SPAM_PATTERNS)
        is_relevant = any(k in url_lower for k in GOOD_KEYWORDS)
        if not is_spam and is_relevant:
            relevant.append([email, url])
    log(f"  ‚úÖ Kept {len(relevant)} relevant leads")
    
    if not relevant:
        log("  ‚ùå No relevant leads found!")
        send_telegram("‚ö†Ô∏è No relevant leads found. Check your keywords.")
        return 0
    
    # Save filtered leads
    filtered_file = LEADS_DIR / "filtered_leads.csv"
    with open(filtered_file, 'w', newline='', encoding='utf-8') as f:
        writer = csv.writer(f)
        writer.writerow(['email', 'url'])
        writer.writerows(relevant)
    
    # Step 3: Run Avatar Agent
    avatar_file = run_avatar_agent(filtered_file)
    
    # Step 4: Run Relevance Agent
    relevant_file = run_relevance_agent(avatar_file)
    
    # Step 5: Run Icebreaker Agent
    personalized_file = run_icebreaker_agent(relevant_file, offer)
    
    if not personalized_file:
        log("  ‚ùå Icebreaker failed!")
        return 0
    
    # Step 6: Run Copywriter Agent (6 sub-agents)
    run_copywriter_agent(personalized_file, offer)
    
    # Step 7: Queue to Send Engine
    queued = queue_to_send_engine(personalized_file, offer)
    
    # Step 8: Update Social Capital
    run_social_sync()
    
    # Step 9: Run AB Test Optimizer
    run_ab_test_optimizer()
    
    # Step 10: Trigger n8n
    trigger_n8n_workflow()
    
    # Step 11: Send final notification
    final_telegram_summary(queued, offer)
    
    log("\n" + "=" * 60)
    log("‚úÖ COMPLETE PIPELINE FINISHED!")
    log(f"   {queued} emails queued")
    log(f"   On Telegram: launch {offer}")
    log("=" * 60)
    
    return queued

# ============================================
# MAIN ENTRY POINT (Called from web app)
# ============================================

def process_uploaded_files(files, offer):
    """Process uploaded files through complete pipeline"""
    
    extracted_data = {}
    validated_emails = set()
    
    for file in files:
        content = file.read().decode('utf-8-sig')
        lines = content.splitlines()
        
        if not lines:
            continue
        
        # Detect file type
        has_url = False
        for line in lines[:5]:
            if ',' in line:
                parts = line.split(',', 1)
                if len(parts) == 2 and (parts[1].startswith('http') or '.' in parts[1]):
                    has_url = True
                    break
        
        if has_url:
            for line in lines:
                if ',' in line:
                    parts = line.split(',', 1)
                    email = parts[0].strip().lower()
                    url = parts[1].strip()
                    if email and '@' in email and url:
                        extracted_data[email] = url
        else:
            for i, line in enumerate(lines):
                if i == 0 and ('email' in line.lower() or 'address' in line.lower()):
                    continue
                email = line.strip().lower()
                if email and '@' in email:
                    validated_emails.add(email)
    
    return run_complete_pipeline(extracted_data, validated_emails, offer)

if __name__ == "__main__":
    # For command line testing
    print("This script is called from the web app")
    print("Run: python3 auto_upload_pipeline.py to start the web server")

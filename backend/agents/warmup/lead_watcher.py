#!/usr/bin/env python3
"""
Income Engine — Lead File Watcher
Watches /opt/warmup/leads/ for new CSV files
When a new file appears → auto-launches campaign
"""
import os, time, subprocess, requests

BOT_TOKEN  = "8176488974:AAHhyfPJdAk64yZeyq8TKhDOjHDzOi--ouU"
CHAT_ID    = "6488310267"
LEADS_DIR  = "/opt/warmup/leads"
WARMUP_DIR = "/opt/warmup"
SEEN_FILE  = "/opt/warmup/seen_files.txt"

def load_seen():
    if os.path.exists(SEEN_FILE):
        return set(open(SEEN_FILE).read().splitlines())
    return set()

def save_seen(seen):
    open(SEEN_FILE, 'w').write('\n'.join(seen))

def notify(msg):
    try:
        requests.post(f"https://api.telegram.org/bot{BOT_TOKEN}/sendMessage", data={"chat_id": CHAT_ID, "text": msg}, timeout=10)
    except: pass

def count_leads(filepath):
    try:
        with open(filepath) as f:
            return sum(1 for line in f) - 1
    except: return 0

def launch_campaign(niche, filepath):
    count = count_leads(filepath)
    notify(f"New leads detected!\nNiche: {niche}\nCount: {count} emails\n\nAuto-launching campaign...")
    result = subprocess.run(["bash", f"{WARMUP_DIR}/launch_campaign.sh", niche, f"Auto Campaign - {niche}"], capture_output=True, text=True, timeout=180, cwd=WARMUP_DIR)
    output = (result.stdout + result.stderr).strip()
    notify(f"Campaign launched for {niche}!\n\n{output[:400]}")

def watch():
    os.makedirs(LEADS_DIR, exist_ok=True)
    seen = load_seen()
    print(f"Watching {LEADS_DIR} for new lead files...")
    while True:
        try:
            files = set(f for f in os.listdir(LEADS_DIR) if f.endswith(".csv"))
            new_files = files - seen
            for fname in new_files:
                print(f"New file detected: {fname}")
                niche = fname.replace("_leads.csv", "").replace("-leads.csv", "")
                filepath = f"{LEADS_DIR}/{fname}"
                time.sleep(3)
                launch_campaign(niche, filepath)
                seen.add(fname)
                save_seen(seen)
        except Exception as e:
            print(f"Watcher error: {e}")
        time.sleep(10)

watch()

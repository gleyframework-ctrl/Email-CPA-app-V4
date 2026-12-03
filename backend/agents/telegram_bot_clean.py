#!/usr/bin/env python3
# -*- coding: utf-8 -*-
import requests, time, sqlite3, subprocess, os
BOT_TOKEN = "8176488974:AAHhyfPJdAk64yZeyq8TKhDOjHDzOi--ouU"
CHAT_ID = "6488310267"
OFFSET_FILE = "/opt/warmup/tg_offset.txt"
def get_offset():
    try: return int(open(OFFSET_FILE).read().strip())
    except: return 0
def save_offset(o): open(OFFSET_FILE,"w").write(str(o))
def send_message(chat_id, text):
    try: requests.post(f"https://api.telegram.org/bot{BOT_TOKEN}/sendMessage", data={"chat_id": chat_id, "text": text}, timeout=10)
    except: pass
def get_queue():
    try: conn=sqlite3.connect("/opt/warmup/campaigns.db"); c=conn.execute("SELECT COUNT(*) FROM queue WHERE sent=0"); return c.fetchone()[0]
    except: return 0
def handle_status(): return f"SYSTEM READY\nQueue: {get_queue()} emails\nSend launch bathroom"
def handle_launch():
    send_message(CHAT_ID, "Launching...")
    subprocess.Popen(["python3", "/opt/warmup/icebreaker_fixed.py", "leads/merged_final.csv", "--offer", "bathroom"])
    subprocess.Popen(["python3", "/opt/warmup/queue_personalized.py"])
    return "Campaign launched! Check queue."
def main():
    print("Bot started")
    while True:
        try:
            offset = get_offset()
            updates = requests.get(f"https://api.telegram.org/bot{BOT_TOKEN}/getUpdates", params={"offset": offset, "timeout": 10}, timeout=15).json().get("result", [])
            for u in updates:
                save_offset(u["update_id"]+1)
                msg = u.get("message", {})
                text = msg.get("text", "").strip().lower()
                cid = msg.get("chat", {}).get("id")
                if not text or not cid: continue
                if text == "status": reply = handle_status()
                elif "launch" in text: reply = handle_launch()
                else: reply = "Commands: status, launch bathroom"
                send_message(cid, reply)
            time.sleep(2)
        except Exception as e: print(e); time.sleep(5)
if __name__ == "__main__": main()

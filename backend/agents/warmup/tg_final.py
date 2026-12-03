#!/usr/bin/env python3
import requests
import sqlite3
import time

BOT_TOKEN = "8176488974:AAHhyfPJdAk64yZeyq8TKhDOjHDzOi--ouU"
OFFSET_FILE = "/opt/warmup/tg_offset.txt"

def get_offset():
    try:
        return int(open(OFFSET_FILE).read().strip())
    except:
        return 0

def save_offset(offset):
    open(OFFSET_FILE, "w").write(str(offset))

def send_message(chat_id, text):
    url = f"https://api.telegram.org/bot{BOT_TOKEN}/sendMessage"
    try:
        requests.post(url, data={"chat_id": chat_id, "text": text}, timeout=10)
    except:
        pass

def get_queue():
    try:
        conn = sqlite3.connect("/opt/warmup/campaigns.db")
        c = conn.execute("SELECT COUNT(*) FROM queue WHERE sent=0")
        count = c.fetchone()[0]
        conn.close()
        return count
    except:
        return 0

print("Final Telegram Bot Started")
while True:
    try:
        offset = get_offset()
        url = f"https://api.telegram.org/bot{BOT_TOKEN}/getUpdates"
        r = requests.get(url, params={"offset": offset, "timeout": 10}, timeout=15)
        updates = r.json().get("result", [])
        for update in updates:
            save_offset(update["update_id"] + 1)
            msg = update.get("message", {})
            text = msg.get("text", "").strip().lower()
            cid = msg.get("chat", {}).get("id")
            if not text or not cid:
                continue
            if text == "status":
                queue = get_queue()
                reply = f"Queue: {queue} emails\nSent: {624 - queue} emails"
            elif "launch" in text:
                reply = "Campaign active. Emails are sending."
            else:
                reply = "Commands: status, launch"
            send_message(cid, reply)
        time.sleep(2)
    except Exception as e:
        print(f"Error: {e}")
        time.sleep(5)

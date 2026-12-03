#!/usr/bin/env python3
import requests
import sqlite3
import time

TOKEN = "8176488974:AAHhyfPJdAk64yZeyq8TKhDOjHDzOi--ouU"
offset = 0

def get_queue():
    conn = sqlite3.connect("/opt/warmup/campaigns.db")
    c = conn.execute("SELECT COUNT(*) FROM queue WHERE sent=0")
    count = c.fetchone()[0]
    conn.close()
    return count

while True:
    try:
        url = f"https://api.telegram.org/bot{TOKEN}/getUpdates?offset={offset}&timeout=10"
        data = requests.get(url, timeout=15).json()
        for update in data.get("result", []):
            offset = update["update_id"] + 1
            msg = update.get("message", {})
            text = msg.get("text", "").strip().lower()
            cid = msg.get("chat", {}).get("id")
            if text == "status" and cid:
                queue = get_queue()
                reply = f"Queue: {queue} emails"
                requests.post(f"https://api.telegram.org/bot{TOKEN}/sendMessage", data={"chat_id": cid, "text": reply})
        time.sleep(2)
    except:
        time.sleep(5)

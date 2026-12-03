#!/usr/bin/env python3
import sqlite3
import datetime

DB_TRACKING = '/opt/warmup/jordan_data.db'
DB_QUEUE = '/opt/warmup/campaigns.db'

def get_opens_last_7_days():
    conn = sqlite3.connect(DB_TRACKING)
    c = conn.cursor()
    week_ago = datetime.date.today() - datetime.timedelta(days=7)
    c.execute("SELECT COUNT(*) FROM tracking_events WHERE event_type='open' AND timestamp >= ?", (week_ago,))
    opens = c.fetchone()[0]
    conn.close()
    return opens

def get_queue_size():
    conn = sqlite3.connect(DB_QUEUE)
    c = conn.cursor()
    c.execute("SELECT COUNT(*) FROM queue WHERE sent=0")
    queue = c.fetchone()[0]
    conn.close()
    return queue

def get_new_opens_today():
    conn = sqlite3.connect(DB_TRACKING)
    c = conn.cursor()
    today = datetime.date.today().isoformat()
    c.execute("SELECT COUNT(*) FROM tracking_events WHERE event_type='open' AND DATE(timestamp) = ?", (today,))
    opens = c.fetchone()[0]
    conn.close()
    return opens

def main():
    queue = get_queue_size()
    opens_7d = get_opens_last_7_days()
    opens_today = get_new_opens_today()
    print("===== BUSINESS REPORT =====")
    print(f"Date: {datetime.date.today()}")
    print(f"Emails in queue: {queue}")
    print(f"Opens (last 7 days): {opens_7d} (including {opens_today} today)")
    if opens_today == 0 and queue > 0:
        print("⏳ No opens yet today – emails are still being delivered. Check again in 2-3 hours.")
    elif opens_7d < 10:
        print("⚠️ Low open rate – check subject lines or deliverability.")
    elif opens_7d > 50:
        print("✅ Good open rate. Consider scaling volume.")
    else:
        print("📊��� Average open rate. Run A/B tests to improve.")

if __name__ == "__main__":
    main()

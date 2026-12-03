from datetime import datetime, timezone
import sqlite3, json
from datetime import datetime

DB = "/opt/warmup/jordan_data.db"

def get_stats():
    conn = sqlite3.connect(DB)
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    
    opens = conn.execute(
        "SELECT COUNT(*) FROM tracking_events WHERE event_type='open' AND date(timestamp)=?", (today,)
    ).fetchone()[0]
    
    clicks = conn.execute(
        "SELECT COUNT(*) FROM tracking_events WHERE event_type='click' AND date(timestamp)=?", (today,)
    ).fetchone()[0]
    
    conn.close()
    
    report = f"""📊**Daily Report – {today}***

Opens: {opens}
Clicks: {clicks}
Revenue: $0.00 (add CPA webhook later)

Keep going! 🚀"""
    return report

if __name__ == "__main__":
    print(get_stats())

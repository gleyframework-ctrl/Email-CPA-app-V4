import sqlite3, json
from datetime import datetime, timezone

DB = "/opt/warmup/jordan_data.db"

def sync():
    conn = sqlite3.connect(DB)
    conn.execute("""CREATE TABLE IF NOT EXISTS social_capital (
        email TEXT PRIMARY KEY,
        score INTEGER DEFAULT 0,
        last_updated TEXT
    )""")
    
    # Calculate score from tracking events
    conn.execute("""INSERT OR REPLACE INTO social_capital (email, score, last_updated)
        SELECT email,
            SUM(CASE WHEN event_type='open' THEN 1
                 WHEN event_type='click' THEN 5
                 WHEN event_type='replied' THEN 15
                 ELSE 0 END) AS score,
            DATETIME('now')
        FROM tracking_events
        GROUP BY email""")
    
    count = conn.execute("SELECT COUNT(*) FROM social_capital").fetchone()[0]
    conn.commit()
    conn.close()
    
    print(f"🔥 Social Capital synced: {count} leads have scores now")

if __name__ == "__main__":
    sync()

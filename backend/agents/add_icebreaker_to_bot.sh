#!/bin/bash
# Add icebreaker summary function to telegram bot

cat >> /opt/warmup/telegram_ai_bot.py << 'ICEEOF'

def get_icebreaker_summary():
    """Get summary of latest icebreaker run"""
    import csv
    from pathlib import Path
    
    output_dir = Path("/opt/warmup/leads/personalized")
    files = list(output_dir.glob("personalized_*.csv"))
    if not files:
        return "No icebreaker data yet."
    
    latest = max(files, key=lambda x: x.stat().st_ctime)
    with open(latest, encoding='utf-8') as f:
        rows = list(csv.DictReader(f))
    
    total = len(rows)
    high = sum(1 for r in rows if int(r.get("lead_score", 0)) >= 70)
    with_name = sum(1 for r in rows if r.get("first_name", "").strip())
    with_city = sum(1 for r in rows if r.get("city", "").strip())
    
    return f"ðŸ§Ší·Š Personalized: {total} leads | {high} high-quality | {with_name} names | {with_city} cities"
ICEEOF

echo "âœ… Icebreaker summary added to bot"

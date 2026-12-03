#!/bin/bash
cd /opt/warmup
echo "================================"
echo "OPEN & CLICK SUMMARY"
echo "================================"
OPENS=$(sqlite3 jordan_data.db "SELECT COUNT(*) FROM tracking_events WHERE event_type='open';" 2>/dev/null)
CLICKS=$(sqlite3 jordan_data.db "SELECT COUNT(*) FROM tracking_events WHERE event_type='click';" 2>/dev/null)
echo "Total Opens:  $OPENS"
echo "Total Clicks: $CLICKS"
echo ""
echo "TOP ENGAGED LEADS (Social Capital)"
sqlite3 jordan_data.db "SELECT email, score FROM social_capital ORDER BY score DESC LIMIT 5;" 2>/dev/null
echo "================================"

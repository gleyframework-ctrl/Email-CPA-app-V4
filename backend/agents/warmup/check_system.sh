#!/bin/bash
echo "========================================="
echo "INCOME ENGINE SYSTEM STATUS"
echo "========================================="
echo ""

echo "SERVICES:"
echo "  Send Engine: $(systemctl is-active send-engine)"
echo "  Telegram Bot: $(systemctl is-active income-engine-bot)"
echo ""

echo "LEADS:"
if [ -f "/opt/warmup/leads/verified_leads.csv" ]; then
    COUNT=$(tail -n +2 /opt/warmup/leads/verified_leads.csv | wc -l)
    echo "  Verified leads: $COUNT"
else
    echo "  Verified leads: NO FILE"
fi

echo ""
echo "PERSONALIZED OUTPUT:"
PERSONALIZED=$(ls -t /opt/warmup/leads/personalized/personalized_*.csv 2>/dev/null | head -1)
if [ -f "$PERSONALIZED" ]; then
    COUNT=$(tail -n +2 "$PERSONALIZED" | wc -l)
    echo "  Latest file: $(basename $PERSONALIZED)"
    echo "  Leads personalized: $COUNT"
    echo ""
    echo "  SAMPLE (first lead):"
    head -2 "$PERSONALIZED" | tail -1 | cut -d',' -f1,2,5
else
    echo "  No personalized files yet"
fi

echo ""
echo "QUEUE:"
sqlite3 /opt/warmup/campaigns.db "SELECT COUNT(*) FROM queue WHERE sent=0" 2>/dev/null | xargs echo "  Emails waiting:"

echo ""
echo "========================================="

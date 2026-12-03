#!/bin/bash
NICHE="$1"
OFFER="$2"
echo "--- Launching campaign for: $NICHE - $OFFER ---"
cd /opt/warmup && /opt/warmup/venv/bin/python virtual_team_v4.py "$NICHE" "$OFFER"
echo "--- Campaign generation complete ---"
CAMPAIGN_FILE="/opt/warmup/campaigns/${NICHE}_emails_v4.json"
if [ -f "$CAMPAIGN_FILE" ]; then
    echo "--- Skipping enhancer (runs async separately) ---
exit 0 || true"
    /opt/warmup/venv/bin/python /opt/warmup/copy_enhancer.py "$CAMPAIGN_FILE"
fi

# Step 3: Load generated emails into send queue
CAMPAIGN_FILE="/opt/warmup/campaigns/${NICHE}_emails_v4.json"
LEADS_FILE="/opt/warmup/leads/${NICHE}_leads.csv"

if [ -f "$CAMPAIGN_FILE" ] && [ -f "$LEADS_FILE" ]; then
    echo "--- Loading campaign into send queue ---"
    /opt/warmup/venv/bin/python /opt/warmup/queue_loader.py "$CAMPAIGN_FILE" "$LEADS_FILE" "$NICHE"
    echo "--- Emails queued. Send engine will deliver them. ---"
else
    echo "WARNING: Missing campaign file or leads file for $NICHE"
fi

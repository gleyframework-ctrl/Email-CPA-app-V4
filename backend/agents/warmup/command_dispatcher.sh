#!/bin/bash
MSG="$1"

if [[ "$MSG" == launch\ * ]]; then
    # Extract niche and offer from: launch real_estate RTO Authority
    PARTS=(${MSG#launch })
    NICHE="${PARTS[0]}"
    OFFER="${PARTS[@]:1}"
    echo "Launching $NICHE campaign: $OFFER"
    bash /opt/warmup/launch_campaign.sh "$NICHE" "$OFFER"

elif [[ "$MSG" == report* ]]; then
    bash /opt/warmup/data_reporter.sh

elif [[ "$MSG" == warmup\ status* ]]; then
    systemctl status warmup-agent --no-pager -l | head -10

elif [[ "$MSG" == deliverability* ]]; then
    bash /opt/warmup/deliverability_inspector.sh

elif [[ "$MSG" == social* ]]; then
    bash /opt/warmup/social_sync.sh

else
    echo "Unknown command. Try: launch <niche> <offer>, report, warmup status, deliverability, social"
fi

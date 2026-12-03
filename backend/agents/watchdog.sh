#!/bin/bash
# Check critical services and restart if down

SERVICES=("hermes-gateway" "send-engine" "warmup-agent")

for svc in "${SERVICES[@]}"; do
    if ! systemctl is-active --quiet "$svc"; then
        echo "[$(date)] $svc is DOWN — restarting" >> /var/log/watchdog.log
        systemctl restart "$svc"
        # Send alert via Telegram
        curl -s -X POST "https://api.telegram.org/bot8176488974:AAHhyfPJdAk64yZeyq8TKhDOjHDzOi--ouU/sendMessage" \
            -d "chat_id=6488310267" \
            -d "text=⚠️ $svc was down. Restarted."
    fi
done

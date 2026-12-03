#!/usr/bin/env python3
import json
import os
from datetime import datetime

EVENTS_LOG = "/opt/warmup/events.log"

def log_event(event_type: str, data: dict):
    """Append-only event log — never overwrite"""
    os.makedirs(os.path.dirname(EVENTS_LOG), exist_ok=True)
    event = {
        "timestamp": datetime.now().isoformat(),
        "type": event_type,
        "data": data
    }
    with open(EVENTS_LOG, "a") as f:
        f.write(json.dumps(event) + "\n")
    print(f"[EVENT] {event_type} logged")

def get_events(event_type: str = None, limit: int = 100):
    """Read events from log"""
    events = []
    if not os.path.exists(EVENTS_LOG):
        return events
    with open(EVENTS_LOG, "r") as f:
        for line in f:
            event = json.loads(line.strip())
            if event_type is None or event["type"] == event_type:
                events.append(event)
    return events[-limit:]

def get_best_angle(niche: str):
    """Find best angle from campaign history"""
    events = get_events("campaign_complete")
    campaigns = [e for e in events if e["data"].get("niche") == niche]
    if not campaigns:
        return "CURIOSITY"
    best = max(campaigns, key=lambda x: x["data"].get("open_rate", 0))
    return best["data"].get("angle", "CURIOSITY")

if __name__ == "__main__":
    log_event("test", {"message": "DPM pattern working"})
    print("Events:", get_events())

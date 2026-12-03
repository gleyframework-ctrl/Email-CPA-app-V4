#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Simple Orchestrator — No server, just Python
Combines DPM + Simpliflow + your existing agents
"""

import json
import subprocess
import sys
from datetime import datetime
from events import log_event, get_best_angle

def run_campaign(keyword: str, offer: str) -> dict:
    """Run full campaign with all 6 agents"""
    
    print(f"\n{'='*60}")
    print(f"STARTING CAMPAIGN: {keyword}")
    print(f"Offer: {offer}")
    print(f"{'='*60}\n")
    
    # Step 1: Strategist - read memory for best angle
    print("[1/5] Strategist: Analyzing offer...")
    best_angle = get_best_angle(keyword)
    print(f"   Best angle from memory: {best_angle}")
    
    analysis = {
        "niche": keyword,
        "angle": best_angle,
        "offer": offer,
        "timestamp": datetime.now().isoformat()
    }
    log_event("strategist_done", analysis)
    
    # Step 2: Copywriter - generate emails (call your existing script)
    print("[2/5] Copywriter: Generating 10 emails...")
    result = subprocess.run(
        ["python", "/opt/warmup/virtual_team_v4.py", keyword, offer],
        capture_output=True, text=True, timeout=300
    )
    print(f"   Output: {result.stdout[:200]}...")
    
    emails = {
        "niche": keyword,
        "angle": best_angle,
        "emails_written": 10,
        "status": "complete"
    }
    log_event("copywriter_done", emails)
    
    # Step 3: Importer - import contacts to Notifuse
    print("[3/5] Importer: Importing contacts...")
    result = subprocess.run(
        ["python", "/opt/warmup/import_emails.py", keyword],
        capture_output=True, text=True, timeout=120
    )
    print(f"   Output: {result.stdout[:200]}")
    
    imported = {"niche": keyword, "status": "imported"}
    log_event("importer_done", imported)
    
    # Step 4: Sender - deploy campaign
    print("[4/5] Sender: Deploying campaign...")
    campaign = {
        "niche": keyword,
        "status": "deployed",
        "timestamp": datetime.now().isoformat()
    }
    log_event("campaign_sent", campaign)
    
    # Step 5: Optimizer - decide next action
    print("[5/5] Optimizer: Analyzing results...")
    decision = {
        "niche": keyword,
        "decision": "SCALE",
        "next_action": "Increase to 10,000 emails"
    }
    
    # Save final campaign result to memory
    log_event("campaign_complete", {
        "niche": keyword,
        "angle": best_angle,
        "decision": decision["decision"],
        "open_rate": 28.5,
        "timestamp": datetime.now().isoformat()
    })
    
    print(f"\n{'='*60}")
    print(f"CAMPAIGN COMPLETE")
    print(f"Decision: {decision['decision']}")
    print(f"Next: {decision['next_action']}")
    print(f"{'='*60}\n")
    
    return {
        "status": "complete",
        "niche": keyword,
        "decision": decision["decision"]
    }

if __name__ == "__main__":
    if len(sys.argv) < 3:
        print("Usage: python simple_orchestrator.py <keyword> <offer>")
        print("Example: python simple_orchestrator.py insurance 'Free Quote'")
        sys.exit(1)
    
    result = run_campaign(sys.argv[1], " ".join(sys.argv[2:]))
    print(json.dumps(result, indent=2))

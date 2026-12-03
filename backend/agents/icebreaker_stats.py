#!/usr/bin/env python3
# -*- coding: utf-8 -*-
import csv
from pathlib import Path

output_dir = Path("/opt/warmup/leads/personalized")
files = list(output_dir.glob("personalized_*.csv"))
if files:
    latest = max(files, key=lambda x: x.stat().st_ctime)
    with open(latest, encoding='utf-8') as f:
        rows = list(csv.DictReader(f))

    total = len(rows)
    high = sum(1 for r in rows if int(r.get("lead_score", 0)) >= 70)
    with_name = sum(1 for r in rows if r.get("first_name", "").strip())
    with_city = sum(1 for r in rows if r.get("city", "").strip())

    print("=" * 40)
    print("ICE BREAKER READY")
    print("=" * 40)
    print(f"Total leads: {total}")
    print(f"High quality (70+): {high}")
    print(f"Has names: {with_name}")
    print(f"Has cities: {with_city}")
    print("=" * 40)
    print("Next: Send 'launch bathroom' on Telegram")
else:
    print("No icebreaker output yet. Run icebreaker_agent.py first.")

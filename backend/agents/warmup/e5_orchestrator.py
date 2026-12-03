#!/usr/bin/env python3
# -*- coding: utf-8 -*-
import json
import os
import requests
import time
import argparse
import logging
from datetime import datetime

CONFIG = {
    "notifuse": {"base_url": "https://incomeengine.club/api", "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VyX2lkIjoiYzJmYTk3ZTEtNDBmMi00YjA2LWExZjgtOGZhZWEyNjI0NDNlIiwidHlwZSI6ImFwaV9rZXkiLCJlbWFpbCI6ImFkbWluQGluY29tZWVuZ2luZS5jbHViIiwiZXhwIjoyMDkyNjE4MzM4LCJuYmYiOjE3NzcyNTgzMzgsImlhdCI6MTc3NzI1ODMzOH0.i7jds2SKXtbsngjf1gmPju66TeMaQoe56ChJLVnLfU4", "workspace": "incomeengine"},
    "telegram": {"token": "8176488974:AAHhyfPJdAk64yZeyq8TKhDOjHDzOi--ouU", "base_url": "https://api.telegram.org/bot"},
    "cpa_payouts": {"insurance": 15.0, "surveys": 2.5, "loans": 20.0, "fitness": 3.0, "crypto": 50.0},
    "paths": {"campaigns": "/opt/warmup/campaigns"}
}

os.makedirs(CONFIG["paths"]["campaigns"], exist_ok=True)

logging.basicConfig(level=logging.INFO, format='%(asctime)s - E5 - %(message)s')
logger = logging.getLogger(__name__)

def calculate_cpcmos(price):
    return {"low": (price * 1.5) * 0.004, "high": (price * 3.0) * 0.005}

def get_lead_type(level):
    types = {1: "Story", 2: "Problem-Solution", 3: "Prediction", 4: "Secret", 5: "System", 6: "Big Promise", 7: "Offer"}
    return types.get(level, "Secret")

def run_pipeline(niche, keyword):
    payout = CONFIG["cpa_payouts"].get(niche, 10.0)
    cpcmos = calculate_cpcmos(payout)
    ltv = payout * 1.2 * 6
    lead_type = get_lead_type(4)
    
    result = []
    result.append("\n" + "="*55)
    result.append(f"E5 PIPELINE: {niche.upper()}")
    result.append(f"CPA Payout: ${payout}")
    result.append("="*55)
    result.append(f"CPCmos Low: ${cpcmos['low']:.2f}/click")
    result.append(f"CPCmos High: ${cpcmos['high']:.2f}/click")
    result.append(f"Lead Type: {lead_type}")
    result.append(f"Estimated LTV: ${ltv:.2f}")
    
    campaign_file = f"{CONFIG['paths']['campaigns']}/{keyword}_{int(time.time())}.json"
    with open(campaign_file, 'w') as f:
        json.dump({"niche": niche, "payout": payout, "cpcmos": cpcmos, "ltv": ltv}, f, indent=2)
    
    result.append(f"Saved: {campaign_file}")
    result.append("="*55)
    result.append("E5 COMPLETE - Send traffic at CPC < ${:.2f}".format(cpcmos['low']))
    result.append("="*55)
    return "\n".join(result)

class TelegramBot:
    def __init__(self):
        self.base = f"{CONFIG['telegram']['base_url']}{CONFIG['telegram']['token']}/"
    def send(self, chat_id, text):
        try:
            requests.post(f"{self.base}sendMessage", json={"chat_id": chat_id, "text": text}, timeout=10)
        except Exception as e:
            logger.error(f"Send error: {e}")
    def handle(self, text, chat_id):
        t = text.lower().strip()
        if "مرحبا" in t:
            return "مرحبا! ارسل: ابي حملة insurance"
        elif "ابي حملة" in t:
            for n in ["insurance", "surveys", "loans", "fitness", "crypto"]:
                if n in t:
                    self.send(chat_id, f"تشغيل {n}...")
                    return run_pipeline(n, "telegram")
            return "اختر: insurance, surveys, loans, fitness, crypto"
        return "ارسل 'مرحبا' للبدء"

def run_bot():
    bot = TelegramBot()
    last_id = 0
    logger.info("Bot started")
    while True:
        try:
            r = requests.get(f"{bot.base}getUpdates", params={"offset": last_id+1, "timeout": 30}, timeout=35)
            if r.ok:
                for u in r.json().get("result", []):
                    last_id = u["update_id"]
                    if "message" in u and "text" in u["message"]:
                        chat = u["message"]["chat"]["id"]
                        reply = bot.handle(u["message"]["text"], chat)
                        bot.send(chat, reply)
            time.sleep(1)
        except Exception as e:
            logger.error(f"Bot error: {e}")
            time.sleep(5)

def main():
    p = argparse.ArgumentParser()
    p.add_argument("--niche")
    p.add_argument("--keyword")
    p.add_argument("--telegram", action="store_true")
    args = p.parse_args()
    if args.telegram:
        run_bot()
    elif args.niche and args.keyword:
        print(run_pipeline(args.niche, args.keyword))
    else:
        print("Usage: python3 e5_orchestrator.py --niche insurance --keyword test")
        print("       python3 e5_orchestrator.py --telegram")

if __name__ == "__main__":
    main()

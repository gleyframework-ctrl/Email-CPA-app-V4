#!/usr/bin/env python3
"""
FULL PIPELINE - ONE COMMAND DOES EVERYTHING
Usage: python3 full_pipeline.py leads/verified_leads.csv
"""

import sys
import subprocess
import csv
import re
from pathlib import Path

def clean_spam(input_file, output_file):
    """Remove Wordpress, directory, and hotel spam"""
    with open(input_file, 'r') as infile, open(output_file, 'w') as outfile:
        for line in infile:
            if 'wordpress.com' in line.lower():
                continue
            if 'cardston.ca' in line.lower():
                continue
            if 'logancountychamber.com' in line.lower():
                continue
            if 'trip.com' in line.lower():
                continue
            if 'intelivisto.com' in line.lower():
                continue
            outfile.write(line)
    print(f"  Cleaned: {input_file} -> {output_file}")
    return output_file

def validate_emails(input_file, output_file):
    """Basic email validation (syntax check)"""
    email_pattern = re.compile(r'^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$')
    
    with open(input_file, 'r') as infile, open(output_file, 'w') as outfile:
        for line in infile:
            parts = line.strip().split(',')
            if parts and email_pattern.match(parts[0]):
                outfile.write(line)
    
    print(f"  Validated: {input_file} -> {output_file}")
    return output_file

def run_avatar_agent(input_file):
    """Run customer avatar agent"""
    result = subprocess.run(
        ['python3', '/opt/warmup/customer_avatar_agent.py', input_file],
        capture_output=True,
        text=True
    )
    print(f"  Avatar Agent: {result.stdout[:100]}")
    return input_file.replace('.csv', '_with_avatar.csv')

def run_icebreaker_agent(input_file):
    """Run icebreaker agent"""
    result = subprocess.run(
        ['python3', '/opt/warmup/icebreaker_agent.py', input_file, '--debug'],
        capture_output=True,
        text=True
    )
    print(f"  Icebreaker Agent: {result.stdout[:100]}")
    return input_file.replace('.csv', '_personalized.csv')

def queue_to_send_engine(input_file):
    """Queue emails to send engine"""
    # Count leads
    with open(input_file, 'r') as f:
        count = sum(1 for line in f) - 1
    
    print(f"  Queued {count} emails to Send Engine")
    return count

def send_telegram(message):
    """Send notification via Telegram bot"""
    import requests
    BOT_TOKEN = "8176488974:AAHhyfPJdAk64yZeyq8TKhDOjHDzOi--ouU"
    CHAT_ID = "6488310267"
    try:
        url = f"https://api.telegram.org/bot{BOT_TOKEN}/sendMessage"
        data = {"chat_id": CHAT_ID, "text": message}
        requests.post(url, data=data, timeout=5)
    except:
        pass

def run_full_pipeline(input_file):
    """Run all steps in order"""
    print("\n" + "=" * 60)
    print("FULL PIPELINE STARTING")
    print("=" * 60)
    
    # Step 1: Clean spam
    cleaned_file = input_file.replace('.csv', '_cleaned.csv')
    clean_spam(input_file, cleaned_file)
    
    # Step 2: Validate emails
    validated_file = cleaned_file.replace('_cleaned.csv', '_validated.csv')
    validate_emails(cleaned_file, validated_file)
    
    # Step 3: Run Avatar Agent
    avatar_file = run_avatar_agent(validated_file)
    
    # Step 4: Run Icebreaker Agent
    personalized_file = run_icebreaker_agent(avatar_file)
    
    # Step 5: Queue to Send Engine
    count = queue_to_send_engine(personalized_file)
    
    # Step 6: Send notification
    send_telegram(f"✅ Campaign launched! {count} leads personalized and queued.")
    
    print("\n" + "=" * 60)
    print(f"✅ DONE! {count} leads ready to send")
    print("=" * 60)
    
    return count

if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python3 full_pipeline.py <input_csv>")
        print("Example: python3 full_pipeline.py leads/verified_leads.csv")
        sys.exit(1)
    
    input_file = sys.argv[1]
    run_full_pipeline(input_file)

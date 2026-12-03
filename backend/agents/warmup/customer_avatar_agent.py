#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
CUSTOMER AVATAR AGENT v1.0
Classifies each lead into buyer personas and stages.
Input: CSV with email, url, title, keyword
Output: Same CSV + avatar_type, buyer_stage, pain_point, trigger, recommended_angle, recommended_tone
"""

import sys
import csv
import re
from pathlib import Path

# Avatar definitions
AVATARS = {
    "mike": {
        "name": "Mike the Ready Buyer",
        "stage": "Decision — ready to buy",
        "pain": "Finding a trustworthy contractor fast",
        "trigger": "authority + urgency",
        "angle": "Get it done right the first time.",
        "tone": "direct + confident",
    },
    "sandra": {
        "name": "Sandra the Stressed Homeowner",
        "stage": "Consideration — comparing options",
        "pain": "Scared of being overcharged or scammed",
        "trigger": "fear_of_loss + social_proof",
        "angle": "You're overpaying. Here's proof.",
        "tone": "empathetic + specific numbers",
    },
    "lisa": {
        "name": "Lisa the Curious Researcher",
        "stage": "Awareness — researching",
        "pain": "Overwhelmed by options, doesn't know where to start",
        "trigger": "curiosity + education",
        "angle": "Here's what you need to know before you start.",
        "tone": "helpful + curious",
    },
}

# Keyword signals for each stage
SIGNALS = {
    "decision": ["cost", "estimate", "quote", "price", "near me", "contractor", "hire", "company", "service"],
    "consideration": ["vs", "compare", "best", "review", "rating", "professional", "certified"],
    "awareness": ["ideas", "inspiration", "how to", "guide", "tips", "what is", "diy", "style", "design"],
}

def classify_lead(keyword, title, url):
    """Return avatar key and extra info based on keyword and content."""
    combined = (keyword + " " + title + " " + url).lower()
    
    # Check decision signals first (highest intent)
    for word in SIGNALS["decision"]:
        if word in combined:
            return "mike"
    
    for word in SIGNALS["consideration"]:
        if word in combined:
            return "sandra"
    
    for word in SIGNALS["awareness"]:
        if word in combined:
            return "lisa"
    
    # Default to Sandra (most common for home services)
    return "sandra"

def process_csv(input_file, output_file=None):
    if output_file is None:
        output_file = input_file.with_name(input_file.stem + "_with_avatar" + input_file.suffix)
    
    rows = []
    with open(input_file, 'r', encoding='utf-8', errors='replace') as f:
        reader = csv.DictReader(f)
        fieldnames = list(reader.fieldnames) + ["avatar_type", "avatar_name", "buyer_stage", "pain_point", "trigger", "recommended_angle", "recommended_tone"]
        
        for row in reader:
            keyword = row.get("Keyword", row.get("keyword", ""))
            title = row.get("Title", row.get("title", ""))
            url = row.get("Url", row.get("url", ""))
            
            avatar_key = classify_lead(keyword, title, url)
            avatar = AVATARS[avatar_key]
            
            row["avatar_type"] = avatar_key
            row["avatar_name"] = avatar["name"]
            row["buyer_stage"] = avatar["stage"]
            row["pain_point"] = avatar["pain"]
            row["trigger"] = avatar["trigger"]
            row["recommended_angle"] = avatar["angle"]
            row["recommended_tone"] = avatar["tone"]
            
            rows.append(row)
    
    with open(output_file, 'w', newline='', encoding='utf-8') as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)
    
    print(f"✅ Avatar Agent complete: {len(rows)} leads classified")
    print(f"   Output: {output_file}")
    return output_file

if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python3 customer_avatar_agent.py <input_csv> [output_csv]")
        print("Example: python3 customer_avatar_agent.py leads/merged_final.csv")
        sys.exit(1)
    
    input_path = Path(sys.argv[1])
    output_path = Path(sys.argv[2]) if len(sys.argv) > 2 else None
    process_csv(input_path, output_path)

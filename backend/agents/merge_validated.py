#!/usr/bin/env python3
"""
MERGE VALIDATED EMAILS WITH ORIGINAL URLs
Usage: python3 merge_validated.py <extracted_full.csv> <validated_emails.csv> <output.csv>
"""

import sys
import csv

def merge_files(extracted_file, validated_file, output_file):
    # Step 1: Read validated emails into a set
    validated_emails = set()
    with open(validated_file, 'r', encoding='utf-8', errors='replace') as f:
        for line in f:
            email = line.strip().lower()
            if email and '@' in email:
                validated_emails.add(email)
    
    print(f"Validated emails found: {len(validated_emails)}")
    
    # Step 2: Read extracted file and keep only validated emails
    kept = 0
    total = 0
    
    with open(extracted_file, 'r', encoding='utf-8', errors='replace') as infile, \
         open(output_file, 'w', newline='', encoding='utf-8') as outfile:
        
        reader = csv.reader(infile)
        writer = csv.writer(outfile)
        
        # Try to detect header
        first_row = next(reader)
        if first_row[0].lower() in ['email', 'item']:
            writer.writerow(first_row)  # Write header
            rows = list(reader)
        else:
            writer.writerow(['email', 'url', 'title', 'keyword', 'country'])
            rows = [first_row] + list(reader)
        
        for row in rows:
            total += 1
            if not row or not row[0]:
                continue
            
            email = row[0].strip().lower()
            if email in validated_emails:
                writer.writerow(row)
                kept += 1
    
    print(f"Total rows in extracted file: {total}")
    print(f"Kept (validated with full data): {kept}")
    print(f"Output saved to: {output_file}")

if __name__ == "__main__":
    if len(sys.argv) < 4:
        print("Usage: python3 merge_validated.py <extracted.csv> <validated_emails.csv> <output.csv>")
        print("Example: python3 merge_validated.py extracted_full.csv verified_emails.csv final_leads.csv")
        sys.exit(1)
    
    merge_files(sys.argv[1], sys.argv[2], sys.argv[3])

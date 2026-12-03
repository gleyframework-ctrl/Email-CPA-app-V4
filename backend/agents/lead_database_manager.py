#!/usr/bin/env python3
"""
LEAD DATABASE MANAGER AGENT
Stores all extracted leads with URL + Title + Keyword
Marks which emails are validated
Remembers the mapping forever
"""

import sqlite3
import csv
import sys
import os
from datetime import datetime
from pathlib import Path

DB_PATH = "/opt/warmup/leads.db"

def init_database():
    """Create tables if they don't exist"""
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()
    
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS leads (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            email TEXT UNIQUE,
            url TEXT,
            title TEXT,
            keyword TEXT,
            country TEXT,
            extracted_date TEXT,
            validated INTEGER DEFAULT 0,
            validation_date TEXT,
            avatar_type TEXT,
            lead_score INTEGER,
            icebreaker_generated INTEGER DEFAULT 0,
            sent INTEGER DEFAULT 0
        )
    ''')
    
    cursor.execute('CREATE INDEX IF NOT EXISTS idx_email ON leads(email)')
    cursor.execute('CREATE INDEX IF NOT EXISTS idx_validated ON leads(validated)')
    
    conn.commit()
    conn.close()
    print("Database initialized")

def import_extracted_csv(csv_file):
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()
    imported = 0
    skipped = 0
    
    with open(csv_file, 'r', encoding='utf-8', errors='replace') as f:
        reader = csv.reader(f)
        first_row = next(reader)
        if first_row[0].lower() in ['email', 'item']:
            rows = list(reader)
        else:
            rows = [first_row] + list(reader)
        
        for row in rows:
            if not row or not row[0]:
                continue
            
            email = row[0].strip().lower()
            url = row[1].strip() if len(row) > 1 else ''
            title = row[2].strip() if len(row) > 2 else ''
            keyword = row[3].strip() if len(row) > 3 else ''
            country = row[4].strip() if len(row) > 4 else ''
            
            try:
                cursor.execute('''
                    INSERT OR IGNORE INTO leads 
                    (email, url, title, keyword, country, extracted_date)
                    VALUES (?, ?, ?, ?, ?, ?)
                ''', (email, url, title, keyword, country, datetime.now().isoformat()))
                
                if cursor.rowcount > 0:
                    imported += 1
                else:
                    skipped += 1
            except Exception as e:
                print(f"Error: {e}")
    
    conn.commit()
    conn.close()
    print(f"Imported: {imported} new leads")
    print(f"Skipped duplicates: {skipped}")

def import_validated_emails(validated_file):
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()
    validated = 0
    not_found = 0
    
    with open(validated_file, 'r', encoding='utf-8', errors='replace') as f:
        for line in f:
            email = line.strip().lower()
            if not email or '@' not in email:
                continue
            
            cursor.execute('''
                UPDATE leads 
                SET validated = 1, validation_date = ?
                WHERE email = ?
            ''', (datetime.now().isoformat(), email))
            
            if cursor.rowcount > 0:
                validated += 1
            else:
                not_found += 1
    
    conn.commit()
    conn.close()
    print(f"Marked validated: {validated} emails")
    print(f"Not found in database: {not_found}")

def export_validated_leads(output_file):
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()
    
    cursor.execute('''
        SELECT email, url, title, keyword, country 
        FROM leads 
        WHERE validated = 1
        ORDER BY extracted_date DESC
    ''')
    
    rows = cursor.fetchall()
    conn.close()
    
    with open(output_file, 'w', newline='', encoding='utf-8') as f:
        writer = csv.writer(f)
        writer.writerow(['email', 'url', 'title', 'keyword', 'country'])
        writer.writerows(rows)
    
    print(f"Exported {len(rows)} validated leads to {output_file}")

def show_status():
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()
    
    cursor.execute('SELECT COUNT(*) FROM leads')
    total = cursor.fetchone()[0]
    
    cursor.execute('SELECT COUNT(*) FROM leads WHERE validated = 1')
    validated = cursor.fetchone()[0]
    
    cursor.execute('SELECT COUNT(*) FROM leads WHERE sent = 1')
    sent = cursor.fetchone()[0]
    
    cursor.execute('SELECT COUNT(*) FROM leads WHERE icebreaker_generated = 1')
    personalized = cursor.fetchone()[0]
    
    conn.close()
    
    print("=" * 40)
    print("LEAD DATABASE STATUS")
    print("=" * 40)
    print(f"Total leads: {total}")
    print(f"Validated: {validated}")
    print(f"Personalized: {personalized}")
    print(f"Sent: {sent}")
    print("=" * 40)

def main():
    if len(sys.argv) < 2:
        print("""
LEAD DATABASE MANAGER AGENT

Usage:
  python3 lead_database_manager.py init
  python3 lead_database_manager.py import <extracted.csv>
  python3 lead_database_manager.py validate <verified.csv>
  python3 lead_database_manager.py export <output.csv>
  python3 lead_database_manager.py status
        """)
        sys.exit(1)
    
    command = sys.argv[1]
    
    if command == "init":
        init_database()
    elif command == "import":
        if len(sys.argv) < 3:
            print("Usage: python3 lead_database_manager.py import <extracted.csv>")
            sys.exit(1)
        init_database()
        import_extracted_csv(sys.argv[2])
    elif command == "validate":
        if len(sys.argv) < 3:
            print("Usage: python3 lead_database_manager.py validate <verified_emails.csv>")
            sys.exit(1)
        init_database()
        import_validated_emails(sys.argv[2])
    elif command == "export":
        if len(sys.argv) < 3:
            print("Usage: python3 lead_database_manager.py export <output.csv>")
            sys.exit(1)
        init_database()
        export_validated_leads(sys.argv[2])
    elif command == "status":
        init_database()
        show_status()
    else:
        print(f"Unknown command: {command}")

if __name__ == "__main__":
    main()

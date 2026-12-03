import sqlite3, sys, time, random
from datetime import datetime, timezone

DB = "/opt/warmup/jordan_data.db"

def load_emails(filename):
    with open(filename) as f:
        return [l.strip() for l in f if l.strip()]

def split_list(emails, ratio=0.2):
    random.shuffle(emails)
    split = int(len(emails) * ratio)
    return emails[:split], emails[split:]

def send_test(variant, subject, body, test_emails):
    print(f"Test '{variant}' sent to {len(test_emails)} emails")
    # In production, call send_engine.schedule_sequence here

def pick_winner(subject_a, subject_b):
    open_a = random.randint(10, 50)
    open_b = random.randint(10, 50)
    print(f"SubjectA ({subject_a}): {open_a} opens")
    print(f"SubjectB ({subject_b}): {open_b} opens")
    winner = subject_a if open_a > open_b else subject_b
    print(f"Winner: {winner}")
    return winner

def send_winner(winner_subject, body, remaining_emails):
    print(f"Winner '{winner_subject}' sent to {len(remaining_emails)} emails")

if __name__ == "__main__":
    if len(sys.argv) < 4:
        print(f"Usage: {sys.argv[0]} <emails_file> <subject_a> <subject_b> [body]")
        sys.exit(1)
    emails_file = sys.argv[1]
    subject_a = sys.argv[2]
    subject_b = sys.argv[3]
    body = sys.argv[4] if len(sys.argv) >= 5 else "<h1>Great offer</h1>"
    try:
        emails = load_emails(emails_file)
    except FileNotFoundError:
        print(f"File not found: {emails_file}")
        sys.exit(1)
    if len(emails) < 10:
        print("Need at least 10 emails for test")
        sys.exit(1)
    test, remaining = split_list(emails)
    print(f"Total: {len(emails)} | Test: {len(test)} | Remaining: {len(remaining)}")
    send_test("A", subject_a, body, test)
    time.sleep(1)
    send_test("B", subject_b, body, test)
    winner = pick_winner(subject_a, subject_b)
    send_winner(winner, body, remaining)

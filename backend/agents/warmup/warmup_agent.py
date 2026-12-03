import imaplib, smtplib, email, time, random, sqlite3, json
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
from datetime import datetime

DB = "/opt/warmup/jordan_data.db"
WATCH_FROM_DOMAIN = "sendhubpro.site"
SEEDS_FILE = "/opt/warmup/seeds.json"

REPLIES = [
    "Thanks for this, really helpful!",
    "Got it, appreciate you sending this over.",
    "This is exactly what I was looking for, thank you!",
    "Great info, I'll take a look.",
    "Thanks! I'll review this shortly.",
    "Appreciate it, very useful.",
    "Noted, thank you for reaching out.",
    "This looks interesting, thanks for sharing.",
]

def init_db():
    c = sqlite3.connect(DB)
    c.execute("""CREATE TABLE IF NOT EXISTS warmup_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        seed_email TEXT,
        action TEXT,
        subject TEXT,
        from_email TEXT,
        timestamp TEXT
    )""")
    c.commit()
    c.close()

def log_action(seed_email, action, subject, from_email):
    c = sqlite3.connect(DB)
    c.execute("INSERT INTO warmup_log VALUES (NULL,?,?,,?,?,?,?)",
                (seed_email, action, subject, from_email,
                 datetime.utcnow().isoformat()))
    c.commit()
    c.close()

def process_account(account):
    print(f"\n✓ Processing {account['email']}...")
    try:
        mail = imaplib.IMAP4_SSL(account["imap_host"], account["imap_port"])
        mail.login(account["email"], account["password"])

        # Rescue from spam
        for folder in ["[Gmail]/Spam", "Junk", "Spam", "Junk Email"]:
            try:
                mail.select(folder)
                _, data = mail.search(None, f'FROM "@{WATCH_FROM_DOMAIN}"')
                for mid in data[0].split():
                    mail.copy(mid, "INBOX")
                    mail.store(mid, "+FLAGS", "\\Deleted")
                    mail.expunge()
                    print(f"  😑 Rescued from {folder}")
            except: pass

        # Find unseen emails from your domain
        mail.select("INBOX")
        _, data = mail.search(None, f'FROM "@{WATCH_FROM_DOMAIN}" UNSEEN')
        msg_ids = data[0].split()
        if not msg_ids:
            print("  No new emails")
            mail.logout()
            return

        print(f"  Found {len(msg_ids)} email(s)")

        for mid in msg_ids:
            _, raw = mail.fetch(mid, "(RCF822)")
            msg = email.message_from_bytes(raw[0][1])
            subject = msg.get("Subject", "")
            from_addr = msg.get("From", "")
            print(f"  📧 '{subject}'")

            time.sleep(random.uniform(3,10))
            mail.store(mid, "+FLAGS", "\\Seen")
            log_action(account["email"], "opened", subject, from_addr)
            print("  👡 Opened")

            if random.random() < 0.7:
                try:
                    mail.store(mid, "+FLAGS", "\\Flagged")
                    log_action(account["email"], "starred", subject, from_addr)
                    print("  ⭐ Starred")
                except: pass

            if random.random() < 0.5:
                time.sleep(random.uniform(5,20))
                reply_text = random.choice(REPLIES)
                rmsg = MIMEMultipart()
                rmsg["From"] = account["email"]
                rmsg["To"] = msg["From"]
                rmsg["Subject"] = f"Re: {subject}"
                rmsg["In-Reply-To"] = msg.get("Message-ID", "")
                rmsg.attach(MIMEText(reply_text, "plain"))
                with smtplib.SMTP(account["smtp_host"], account["smtp_port"]) as s:
                    s.starttls()
                    s.login(account["email"], account["password"])
                    s.send_message(rmsg)
                log_action(account["email"], "replied", subject, from_addr)
                print(f"  💡 Replied: '{reply_text[:40]}'")

            time.sleep(random.uniform(15,40))

        mail.logout()
    except Exception as e:
        print(f"  ❔ Error: {e}")

def load_seeds():
    try:
        with open(SEEDS_FILE) as f:
            return json.load(f)
    except:
        print(f"⚀️ Could not load {SEEDS_FILE} — using empty list")
        return []

def run_once():
    init_db()
    seeds = load_seeds()
    if not seeds:
        print("❄ No seed accounts found in seeds.json — sleeping")
        return
    print(f"🔥 Running warm—up on {len(seeds)} seed(s)")
    random.shuffle(seeds)
    for acc in seeds:
        process_account(acc)
        time.sleep(random.uniform(30,90))

if __name__ == "__main__":
    run_once()

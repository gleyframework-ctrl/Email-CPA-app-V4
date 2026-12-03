import smtplib
from email.mime.text import MIMEText
import time

SENDER_EMAIL = "gleybusiness@gmail.com"
SENDER_PASSWORD = "hfndyepecyqoezlu" 
SEED_EMAIL = "gleyskool@gmail.com"

def send_warmup_email():
    """Sends a warmup email and confirms it was sent successfully."""
    subject = f"Warmup Test - {int(time.time())}"
    body = "This is a warmup email to test deliverability."
    
    msg = MIMEText(body)
    msg['Subject'] = subject
    msg['From'] = SENDER_EMAIL
    msg['To'] = SEED_EMAIL
    
    try:
        print("📤 Connecting to SMTP server...")
        server = smtplib.SMTP('smtp.gmail.com', 587, timeout=15)
        server.starttls()
        server.login(SENDER_EMAIL, SENDER_PASSWORD)
        server.send_message(msg)
        server.quit()
        
        print("✅ Email sent successfully!")
        print("📍 Check your inbox at gleyskool@gmail.com to verify placement.")
        print("🔍 If it's in Primary Inbox, your domain health is GOOD!")
        return True
        
    except Exception as e:
        print(f"❌ Failed to send: {e}")
        return False

def run_warmup():
    print("🚀 Starting Warm-Up Engine (Simplified MVP Version)...")
    print(f"📤 Sending from: {SENDER_EMAIL}")
    print(f"📥 Testing delivery to: {SEED_EMAIL}")
    print("\n⏳ Sending test email...")
    
    success = send_warmup_email()
    
    if success:
        print("\n✅ Warm-Up Test Complete!")
        print("💡 PRO TIP: For automated inbox detection, generate an App Password for the seed email account.")
    else:
        print("\n❌ Warm-Up Test Failed!")

if __name__ == "__main__":
    run_warmup()

import smtplib, json, os, sys
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart

SMTP_HOST = "mail.sendhubpro.site"
SMTP_PORT = 587
SMTP_USER = "mailuser@sendhubpro.site"
SMTP_PASS = "ZXZ2ZZdm5TnrSdPM"
FROM_EMAIL = "contact@claimrewardhub.org"
FROM_NAME = "The ClaimRewardHub Team"

def send_email(to_email, subject, body):
    msg = MIMEMultipart()
    msg["From"] = f"{FROM_NAME} <{FROM_EMAIL}>"
    msg["To"] = to_email
    msg["Subject"] = subject
    msg.attach(MIMEText(body, "plain"))
    server = smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=30)
    server.starttls()
    server.login(SMTP_USER, SMTP_PASS)
    server.send_message(msg)
    server.quit()
    return True

if __name__ == "__main__":
    if len(sys.argv) < 3:
        print("Usage: python send_campaign_smtp.py <to_email> <subject>")
        sys.exit(1)
    send_email(sys.argv[1], sys.argv[2], "Test email from Income Engine")
    print(f"✅ Sent to {sys.argv[1]}")

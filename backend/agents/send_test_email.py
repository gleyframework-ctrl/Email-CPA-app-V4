#!/usr/bin/env python3
import smtplib
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart

AFF_LINK = 'https://afflat3e3.com/trk/lnk/5F080021-299A-4EE7-B683-2F78EE05EC43/?o=31286&c=918277&a=711937&k=EAE8CB6968C787F84DA4BB06A9AFEFAC&l=36378'

body = """<p>Saw you specialize in bathroom renovation.</p>
<p>Most contractors struggle to find ready-to-buy clients without wasting time.</p>
<p>We helped Texas Renovation fill their calendar with 12 leads in 30 days.</p>
<p>Worth a quick look?</p>
<p><a href=\"""" + AFF_LINK + """\">[Click here to see how]</a></p>"""

SMTP_HOST = 'mail.sendhubpro.site'
SMTP_PORT = 587
SMTP_USER = 'mailuser@sendhubpro.site'
SMTP_PASS = 'ZXZ2ZZdm5TnrSdPM'

msg = MIMEMultipart('alternative')
msg['From'] = 'SendHub Pro Team <info@claimrewardhub.org>'
msg['To'] = 'gleyskool@gmail.com'
msg['Subject'] = 'Quick question about your bathroom business'

html_part = MIMEText(body, 'html')
msg.attach(html_part)

try:
    server = smtplib.SMTP(SMTP_HOST, SMTP_PORT)
    server.starttls()
    server.login(SMTP_USER, SMTP_PASS)
    server.send_message(msg)
    server.quit()
    print('SUCCESS: Email sent to gleyskool@gmail.com')
    print('Subject: Quick question about your bathroom business')
    print(body)
except Exception as e:
    print('ERROR:', e)

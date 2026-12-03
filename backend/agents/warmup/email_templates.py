#!/usr/bin/env python3
# -*- coding: utf-8 -*-

def format_professional_email(subject, body_text, recipient_name="Valued Customer"):
    import re
    
    # Clean up the text
    body_text = body_text.replace('!', '. ').replace('?', '. ')
    
    # Split into sentences
    sentences = re.split(r'(?<=[.!])\s+', body_text)
    sentences = [s for s in sentences if len(s) > 10]
    
    # Build HTML email
    html = f'''<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>{subject}</title>
</head>
<body style="font-family: Arial, sans-serif; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
<div style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 20px; text-align: center; border-radius: 10px 10px 0 0;">
<h1 style="color: white; margin: 0;">Claim Reward Hub</h1>
</div>
<div style="background: #fff; padding: 30px; border: 1px solid #ddd; border-top: none; border-radius: 0 0 10px 10px;">
<h2 style="color: #667eea; margin-top: 0;">Hello {recipient_name},</h2>
'''
    
    # Add paragraphs
    for i in range(0, len(sentences), 2):
        para = ' '.join(sentences[i:i+2])
        if para.strip():
            html += f'<p style="line-height: 1.6; margin-bottom: 15px;">{para}</p>\n'
    
    # Add CTA button
    html += '''
<div style="text-align: center; margin: 30px 0;">
<a href="#" style="background: #667eea; color: white; padding: 12px 30px; text-decoration: none; border-radius: 5px; font-weight: bold; display: inline-block;">Claim Your Free Quote →</a>
</div>
<hr style="margin: 30px 0; border: none; border-top: 1px solid #eee;">
<p style="font-size: 12px; color: #999; text-align: center;">
You received this email because you expressed interest.<br>
<a href="#" style="color: #999;">Unsubscribe</a>
</p>
</div>
</body>
</html>'''
    
    return html

if __name__ == "__main__":
    test_html = format_professional_email("Test", "This is a test email. It has two sentences.")
    print(test_html[:200])

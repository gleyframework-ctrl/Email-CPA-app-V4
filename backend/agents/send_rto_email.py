#!/usr/bin/env python3
# -*- coding: utf-8 -*-
from test_send import send_email

subject = "Own a home for less than your rent"

body = """
<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
</head>
<body style="font-family: Arial, sans-serif; max-width: 550px; margin: 0 auto; padding: 20px;">
<div style="background: #1a1a2e; padding: 20px; text-align: center; border-radius: 10px 10px 0 0;">
<h1 style="color: white; margin: 0;">Rent to Own Homes</h1>
</div>
<div style="background: white; padding: 25px; border: 1px solid #ddd; border-top: none; border-radius: 0 0 10px 10px;">

<p style="font-size: 18px; font-weight: bold;">Here's something most renters don't know:</p>

<p style="font-size: 20px; color: #667eea; font-weight: bold;">You can own a home with $0 down and no bank approval.</p>

<p><strong>Rent-to-own lets you:</strong></p>

<ul style="line-height: 1.8;">
<li><strong>Move into a home in 30 days</strong> — start living in YOUR home this month</li>
<li><strong>Build equity while you rent</strong> — part of your rent goes to your down payment</li>
<li><strong>Bad credit? Still qualify</strong> — no minimum credit score required</li>
<li><strong>Homes in YOUR area</strong> — properties available near you right now</li>
</ul>

<div style="text-align: center; margin: 30px 0;">
<a href="#" style="background: #667eea; color: white; padding: 12px 30px; text-decoration: none; border-radius: 8px; display: inline-block; font-weight: bold;">See Available Homes →</a>
</div>

<p style="font-size: 13px; text-align: center; color: #666;">2 minutes to check. No obligation.</p>

<hr style="margin: 20px 0; border: none; border-top: 1px solid #eee;">

<p style="font-size: 11px; text-align: center; color: #999;">RTO Authority | Unsubscribe</p>

</div>
</body>
</html>
"""

send_email("gleybusiness@gmail.com", subject, body)
print("Email sent to gleybusiness@gmail.com")#!/usr/bin/env python3
# -*- coding: utf-8 -*-
from test_send import send_email

subject = "Own a home for less than your rent"

body = """
<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
</head>
<body style="font-family: Arial, sans-serif; max-width: 550px; margin: 0 auto; padding: 20px;">
<div style="background: #1a1a2e; padding: 20px; text-align: center; border-radius: 10px 10px 0 0;">
<h1 style="color: white; margin: 0;">Rent to Own Homes</h1>
</div>
<div style="background: white; padding: 25px; border: 1px solid #ddd; border-top: none; border-radius: 0 0 10px 10px;">

<p style="font-size: 18px; font-weight: bold;">Here's something most renters don't know:</p>

<p style="font-size: 20px; color: #667eea; font-weight: bold;">You can own a home with $0 down and no bank approval.</p>

<p><strong>Rent-to-own lets you:</strong></p>

<ul style="line-height: 1.8;">
<li><strong>Move into a home in 30 days</strong> — start living in YOUR home this month</li>
<li><strong>Build equity while you rent</strong> — part of your rent goes to your down payment</li>
<li><strong>Bad credit? Still qualify</strong> — no minimum credit score required</li>
<li><strong>Homes in YOUR area</strong> — properties available near you right now</li>
</ul>

<div style="text-align: center; margin: 30px 0;">
<a href="#" style="background: #667eea; color: white; padding: 12px 30px; text-decoration: none; border-radius: 8px; display: inline-block; font-weight: bold;">See Available Homes →</a>
</div>

<p style="font-size: 13px; text-align: center; color: #666;">2 minutes to check. No obligation.</p>

<hr style="margin: 20px 0; border: none; border-top: 1px solid #eee;">

<p style="font-size: 11px; text-align: center; color: #999;">RTO Authority | Unsubscribe</p>

</div>
</body>
</html>
"""

send_email("gleybusiness@gmail.com", subject, body)
print("Email sent to gleybusiness@gmail.com")

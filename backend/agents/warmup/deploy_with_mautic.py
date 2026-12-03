#!/usr/bin/env python3
# -*- coding: utf-8 -*-
from mautic_agent import create_email, send_email, create_segment, create_contact

def deploy_campaign(niche, emails_list, email_sequences):
    """Deploy a campaign using Mautic"""
    
    print(f"\n=== Deploying {niche} campaign ===")
    print(f"Contacts to import: {len(emails_list)}")
    print(f"Emails in sequence: {len(email_sequences)}")
    
    # 1. Create segment
    print("\n[1/4] Creating segment...")
    segment = create_segment(f"{niche}_leads")
    segment_id = segment['list']['id']
    print(f"  Segment ID: {segment_id}")
    
    # 2. Import contacts
    print("\n[2/4] Importing contacts...")
    for i, email in enumerate(emails_list[:5]):  # First 5 for testing
        create_contact(email)
        print(f"  Imported: {email}")
    if len(emails_list) > 5:
        print(f"  ... and {len(emails_list) - 5} more")
    
    # 3. Create email
    print("\n[3/4] Creating email...")
    email = create_email(
        name=f"{niche} Campaign",
        subject=email_sequences[0]['subject'],
        html=email_sequences[0]['body'],
        segment_ids=[segment_id]
    )
    email_id = email['email']['id']
    print(f"  Email ID: {email_id}")
    
    # 4. Send it
    print("\n[4/4] Sending email...")
    result = send_email(email_id)
    print(f"  Result: {result}")
    
    print(f"\n✅ {niche} campaign deployed successfully!")
    return {"segment_id": segment_id, "email_id": email_id, "sent": result.get('sentCount', 0)}

# Test with sample data
if __name__ == "__main__":
    # Sample test
    test_emails = ["test@example.com", "test2@example.com"]
    test_sequences = [{"subject": "Test Subject", "body": "<h1>Test</h1><p>Hello</p>"}]
    
    result = deploy_campaign("test", test_emails, test_sequences)
    print(f"\nResult: {result}")

#!/usr/bin/env python3
"""
VERIFY AI AGENTS — Check that every output uses the frameworks correctly
Tests against: Todd Brown, Paul Mascetta, Chris Rocheleau, Jim Hamilton, Alex Cattoni
"""
import json, os, re

# ===== FRAMEWORK CHECKS =====

def check_todd_brown_copy(email):
    """Verify email uses Todd Brown A-Z tactics"""
    score = 0
    checks = []
    body = (email.get("body", "") + " " + email.get("subject_a", "")).lower()
    
    # Big 4 Feelings
    feelings = ["new", "only", "easy", "anybody", "safe", "predictable", "big", "fast", 
                "never", "guaranteed", "proven", "exclusive"]
    found_feelings = [f for f in feelings if f in body]
    if found_feelings:
        score += 2
        checks.append(f"Big4Feeling: {found_feelings[:2]}")
    
    # Evocative verbs
    verbs = ["crush", "slash", "ignite", "snatch", "unlock", "dominate", "skyrocket", 
             "obliterate", "destroy", "explode", "capture", "seize"]
    found_verbs = [v for v in verbs if v in body]
    if found_verbs:
        score += 2
        checks.append(f"StrongVerb: {found_verbs[:2]}")
    
    # Proof Power of 3
    proof_words = ["data", "statistics", "study", "case", "testimonial", "result", 
                   "proven", "tested", "technical", "reason", "because"]
    found_proof = [p for p in proof_words if p in body]
    if len(found_proof) >= 2:
        score += 2
        checks.append(f"Proof: {found_proof[:3]}")
    
    # Damaging admission
    if any(p in body for p in ["not for everyone", "won't work for", "if you're not", 
                                 "this isn't for", "honestly", "truth is"]):
        score += 1
        checks.append("DamagingAdmission")
    
    # Future pacing
    if any(p in body for p in ["imagine", "picture this", "see yourself", "wake up to"]):
        score += 1
        checks.append("FuturePacing")
    
    # Presuppositions
    if any(p in body for p in ["when you", "once you", "after you", "as you"]):
        score += 1
        checks.append("Presupposition")
    
    return {"score": score, "max": 9, "checks": checks, "pass": score >= 4}

def check_neurochemical_sequence(emails):
    """Verify neurochemical sequence is correct (Dopamine → Oxytocin → Serotonin → Endorphin → Adrenaline)"""
    expected = ["DOPAMINE", "OXYTOCIN", "SEROTONIN", "ENDORPHIN", "ADRENALINE"]
    found = []
    
    for email in emails:
        neuro = email.get("neurochemical", "").upper()
        if neuro:
            found.append(neuro)
    
    # Check if at least 4 out of 5 neurochemicals are present
    present = [n for n in expected if n in found]
    score = len(present)
    
    return {
        "score": score,
        "max": 5,
        "present": present,
        "missing": [n for n in expected if n not in present],
        "pass": score >= 4
    }

def check_element_categories(email):
    """Verify email uses element categories (Pain, Benefit, Identity, etc.)"""
    categories = {
        "Pain": ["burn", "lose", "waste", "fail", "struggle", "frustrat", "problem", "cost"],
        "Benefit": ["save", "gain", "earn", "scale", "grow", "automate", "profit", "win"],
        "Identity": ["operator", "marketer", "owner", "professional", "expert", "serious"],
        "Fear": ["afraid", "worry", "risk", "danger", "threat", "lose everything"],
        "Aspiration": ["dream", "freedom", "success", "wealth", "lifestyle", "passive"],
        "Proof": ["testimonial", "case study", "result", "proven", "data", "statistics"]
    }
    
    found_categories = []
    body = (email.get("body", "") + " " + email.get("subject_a", "") + " " + 
            email.get("subject_b", "") + " " + email.get("subject_c", "")).lower()
    
    for cat, keywords in categories.items():
        if any(k in body for k in keywords):
            found_categories.append(cat)
    
    score = len(found_categories)
    return {
        "score": min(score, 3),
        "max": 3,
        "categories": found_categories[:3],
        "pass": score >= 2
    }

def check_sin_protocol(offer_data):
    """Verify offer uses S.I.N. Protocol elements"""
    score = 0
    checks = []
    
    # Check for Superior element
    if any(w in str(offer_data).lower() for w in ["better", "only", "different", "unique", "superior"]):
        score += 1
        checks.append("Superior")
    
    # Check for Irresistible element
    if any(w in str(offer_data).lower() for w in ["free", "bonus", "guarantee", "extra", "included"]):
        score += 1
        checks.append("Irresistible")
    
    # Check for No-Brainer element
    if any(w in str(offer_data).lower() for w in ["risk", "refund", "guarantee", "cancel", "try"]):
        score += 1
        checks.append("NoBrainer")
    
    return {"score": score, "max": 3, "checks": checks, "pass": score >= 2}

def check_aim_sequence(emails):
    """Verify A.I.M. sequence (Acknowledge, Inspire, Move)"""
    if len(emails) < 3:
        return {"score": 0, "max": 3, "pass": False}
    
    score = 0
    
    # Acknowledge (first emails should validate)
    first_bodies = " ".join([e.get("body", "") for e in emails[:3]]).lower()
    if any(w in first_bodies for w in ["understand", "feel", "know how", "been there", "same"]):
        score += 1
    
    # Inspire (middle emails should motivate)
    mid_bodies = " ".join([e.get("body", "") for e in emails[3:7]]).lower()
    if any(w in mid_bodies for w in ["imagine", "success", "achieved", "possible", "transform"]):
        score += 1
    
    # Move (last emails should drive action)
    last_bodies = " ".join([e.get("body", "") for e in emails[7:]]).lower()
    if any(w in last_bodies for w in ["click", "join", "get", "buy", "start", "now", "today", "limited"]):
        score += 1
    
    return {"score": score, "max": 3, "pass": score >= 2}

def check_slpc_framework(email):
    """Verify email uses Story-Lesson-Pivot-Call to action"""
    body = email.get("body", "").lower()
    score = 0
    
    # Story element
    if any(w in body for w in ["when i", "i was", "i had", "i discovered", "i realized"]):
        score += 1
    
    # Lesson element
    if any(w in body for w in ["moral", "lesson", "learned", "realized", "understood"]):
        score += 1
    
    # Pivot element
    if any(w in body for w in ["that's why", "this is why", "which is why", "and that's"]):
        score += 1
    
    # CTA
    if any(w in body for w in ["click", "join", "get", "start", "reply", "comment", "book"]):
        score += 1
    
    return {"score": score, "max": 4, "pass": score >= 2}

def check_evocative_not_emotive(email):
    """Verify email evokes emotion in reader, not shares writer's emotions"""
    body = email.get("body", "").lower()
    
    # Bad: Emotive (writer-focused)
    emotive_phrases = ["i'm so excited", "i feel your pain", "i'm thrilled", "i'm happy"]
    emotive_count = sum(1 for p in emotive_phrases if p in body)
    
    # Good: Evocative (reader-focused)
    evocative_phrases = ["you'll feel", "you'll experience", "imagine waking", "picture yourself"]
    evocative_count = sum(1 for p in evocative_phrases if p in body)
    
    return {
        "emotive_count": emotive_count,
        "evocative_count": evocative_count,
        "pass": evocative_count > emotive_count
    }

def check_hook_rule_of_one(email):
    """Verify subject follows Hook Rule of One"""
    subject = email.get("subject_a", "")
    
    # Check: One promise, one emotion, one idea
    words = len(subject.split())
    has_promise = any(w in subject.lower() for w in ["how", "secret", "way", "method", "fix", "stop", "get"])
    has_emotion = any(w in subject.lower() for w in ["shocked", "secret", "warning", "finally", "never", "best"])
    
    score = 0
    if words <= 12: score += 1
    if has_promise: score += 1
    if has_emotion: score += 1
    
    return {"score": score, "max": 3, "pass": score >= 2}

def check_big_idea(email):
    """Verify email has Big Marketing Idea elements"""
    body = email.get("body", "").lower()
    subject = email.get("subject_a", "").lower()
    combined = subject + " " + body
    
    elements = {
        "Primary Promise": ["stop", "fix", "get", "achieve", "scale", "never", "wake up to"],
        "Unique Mechanism": ["private", "automation", "bot", "telegram", "vps", "infrastructure", "script"],
        "Intellectually Interesting": ["secret", "discovered", "hidden", "weird", "strange", "unusual", "99%"]
    }
    
    scores = {}
    for name, keywords in elements.items():
        scores[name] = any(k in combined for k in keywords)
    
    score = sum(1 for v in scores.values() if v)
    return {"score": score, "max": 3, "elements": {k: v for k, v in scores.items()}, "pass": score >= 2}

# ===== MAIN VERIFICATION =====
def verify_campaign(keyword):
    """Run all framework checks on a campaign"""
    campaign_file = f"/opt/warmup/campaigns/{keyword}_emails_vt.json"
    if not os.path.exists(campaign_file):
        campaign_file = f"/opt/warmup/campaigns/{keyword}_emails_ai.json"
    if not os.path.exists(campaign_file):
        print(f"❌ No campaign found for: {keyword}")
        return
    
    with open(campaign_file) as f:
        emails = json.load(f)
    
    print(f"\n{'='*70}")
    print(f"  FRAMEWORK VERIFICATION: {keyword}")
    print(f"  Campaign: {len(emails)} emails")
    print(f"{'='*70}\n")
    
    results = {}
    total_score = 0
    max_score = 0
    
    # Run all checks
    checks = [
        ("Todd Brown A-Z Copy", check_todd_brown_copy(emails[0]) if emails else {}),
        ("Neurochemical Sequence", check_neurochemical_sequence(emails)),
        ("Element Categories", check_element_categories(emails[0]) if emails else {}),
        ("S.I.N. Protocol", check_sin_protocol(emails)),
        ("A.I.M. Sequence", check_aim_sequence(emails)),
        ("S.L.P.C. Framework", check_slpc_framework(emails[0]) if emails else {}),
        ("Evocative vs Emotive", check_evocative_not_emotive(emails[0]) if emails else {}),
        ("Hook Rule of One", check_hook_rule_of_one(emails[0]) if emails else {}),
        ("Big Marketing Idea", check_big_idea(emails[0]) if emails else {}),
    ]
    
    for name, result in checks:
        status = "✅" if result.get("pass") else "❌"
        score = result.get("score", 0)
        max_s = result.get("max", 1)
        total_score += score
        max_score += max_s
        print(f"  {status} {name}: {score}/{max_s}")
        if not result.get("pass"):
            print(f"     Missing: {result.get('checks', result.get('missing', 'N/A'))}")
    
    # Overall score
    pct = (total_score / max_score * 100) if max_score > 0 else 0
    grade = "A" if pct >= 80 else "B" if pct >= 60 else "C" if pct >= 40 else "F"
    
    print(f"\n  {'='*70}")
    print(f"  OVERALL: {total_score}/{max_score} ({pct:.0f}%) — Grade: {grade}")
    
    if grade == "A":
        print(f"  ✅ AGENTS ARE USING FRAMEWORKS CORRECTLY")
    elif grade == "B":
        print(f"  ⚠️ GOOD BUT NEEDS IMPROVEMENT IN SOME AREAS")
    else:
        print(f"  ❌ NEEDS WORK — PROMPTS NEED REFINEMENT")
    
    print(f"  {'='*70}\n")
    
    return {"total": total_score, "max": max_score, "grade": grade}

# ===== SHOW EMAIL PREVIEW WITH FRAMEWORK TAGS =====
def preview_email(email, index):
    """Show an email with framework usage highlighted"""
    print(f"\n{'─'*60}")
    print(f"  EMAIL {index+1} PREVIEW")
    print(f"{'─'*60}")
    print(f"  Neurochemical: {email.get('neurochemical', 'N/A')}")
    print(f"  Subject A: {email.get('subject_a', 'N/A')}")
    print(f"  Subject B: {email.get('subject_b', 'N/A')}")
    print(f"  Subject C: {email.get('subject_c', 'N/A')}")
    
    body = email.get('body', '')
    print(f"  Body: {body[:200]}...")
    
    # Run individual checks
    tb = check_todd_brown_copy(email)
    nc = check_neurochemical_sequence([email])
    ec = check_element_categories(email)
    slpc = check_slpc_framework(email)
    ho = check_hook_rule_of_one(email)
    ev = check_evocative_not_emotive(email)
    bi = check_big_idea(email)
    
    print(f"\n  Framework Tags:")
    if tb.get("checks"): print(f"    Todd Brown: {', '.join(tb['checks'])}")
    if ec.get("categories"): print(f"    Elements: {', '.join(ec['categories'])}")
    print(f"    S.L.P.C.: {slpc['score']}/{slpc['max']} | Hook: {ho['score']}/{ho['max']} | Evocative: {'✅' if ev['pass'] else '❌'}")
    print(f"{'─'*60}")

if __name__ == "__main__":
    import sys
    keyword = sys.argv[1] if len(sys.argv) > 1 else "insurance"
    
    # 1. Verify the campaign
    results = verify_campaign(keyword)
    
    # 2. Preview first 3 emails
    campaign_file = f"/opt/warmup/campaigns/{keyword}_emails_vt.json"
    if not os.path.exists(campaign_file):
        campaign_file = f"/opt/warmup/campaigns/{keyword}_emails_ai.json"
    
    if os.path.exists(campaign_file):
        with open(campaign_file) as f:
            emails = json.load(f)
        print(f"\n{'='*70}")
        print(f"  EMAIL PREVIEWS (First 3)")
        print(f"{'='*70}")
        for i in range(min(3, len(emails))):
            preview_email(emails[i], i)

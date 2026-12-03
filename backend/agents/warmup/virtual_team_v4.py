#!/usr/bin/env python3
"""
INCOME ENGINE - AI VIRTUAL TEAM V4
NVIDIA API Edition - Expert Cold Email Copywriter
"""
import requests, json, os, sys
from datetime import datetime

NVIDIA_KEY = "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"
NVIDIA_URL = "https://integrate.api.nvidia.com/v1/chat/completions"
MODEL = "meta/llama-4-maverick-17b-128e-instruct"
MEMORY_FILE = "/opt/warmup/team_memory.json"

NEURO_ORDER = ["DOPAMINE","DOPAMINE","OXYTOCIN","OXYTOCIN",
               "SEROTONIN","SEROTONIN","ENDORPHIN","ENDORPHIN",
               "ADRENALINE","ADRENALINE"]

def call_ai(system_prompt, user_prompt, max_tokens=4000):
    headers = {"Authorization": f"Bearer {NVIDIA_KEY}", "Content-Type": "application/json"}
    body = {"model": MODEL, "messages": [{"role": "system", "content": system_prompt}, {"role": "user", "content": user_prompt}], "max_tokens": max_tokens, "temperature": 0.85}
    try:
        r = requests.post(NVIDIA_URL, json=body, headers=headers, timeout=180)
        data = r.json()
        if "choices" in data:
            return data["choices"][0]["message"]["content"]
        else:
            print(f"  [API Error] {data}")
            return None
    except Exception as e:
        print(f"  [Connection Error] {e}")
        return None

def load_memory():
    if os.path.exists(MEMORY_FILE):
        with open(MEMORY_FILE) as f: return json.load(f)
    return {"campaigns": {}, "learnings": [], "notes": []}

def save_memory(data):
    with open(MEMORY_FILE, "w") as f: json.dump(data, f, indent=2, ensure_ascii=False)

def agent_strategist(keyword, offer):
    print(f"\n[STRATEGIST] Analyzing: {keyword}")
    system = "You are a CPA strategist. Return ONLY valid JSON: verdict, best_angle, pain_points (3), desires (3), objections (3), target_avatar, hook_emotion."
    result = call_ai(system, f"Niche: {keyword}\nOffer: {offer}", 600)
    analysis = {}
    if result:
        try:
            s = result.find("{"); e = result.rfind("}") + 1
            analysis = json.loads(result[s:e])
        except: pass
    if not analysis:
        analysis = {"verdict": "recommend", "best_angle": "curiosity", "pain_points": ["cost","time","confusion"], "desires": ["savings","clarity","speed"], "objections": ["trust","price","need"], "target_avatar": f"US adults interested in {keyword}", "hook_emotion": "curiosity"}
    print(f"  [Strategist] {keyword}: {analysis.get('verdict')} | angle: {analysis.get('best_angle')}")
    return analysis

def agent_copywriter(keyword, offer, analysis):
    print(f"\n[COPYWRITER] Writing 10 expert cold emails for: {keyword}")
    angle = analysis.get("best_angle", "curiosity")
    pains = analysis.get("pain_points", [])
    desires = analysis.get("desires", [])
    avatar = analysis.get("target_avatar", f"people interested in {keyword}")
    emotion = analysis.get("hook_emotion", "curiosity")

    system = f"""You are an elite cold email CPA copywriter. You write for strangers who give you 8 seconds.

RULES:
- 50-70 words per email. Never more.
- Pattern interrupt first line. Specific name, city, number.
- One pain or surprising result. Bridge to reader. CTA with URL.
- Never generic. Never "my friend". Always specific.
- Every email ends with the link.

OFFER: {offer}
NICHE: {keyword}
ANGLE: {angle}
EMOTION: {emotion}
PAINS: {', '.join(pains)}
DESIRES: {', '.join(desires)}

Return ONLY a JSON array of 10 objects with email_num, neurochemical, subject_a, subject_b, subject_c, body."""

    # Build the user prompt separately to avoid f-string dollar sign issues
    user = "Write 10 cold CPA emails for this offer: " + offer + " in the " + keyword + " niche.\n\n"
    user += "COLD EMAIL STRUCTURE (4 lines, 50-70 words):\n"
    user += "Line 1: Pattern interrupt -- specific person, name, city, number\n"
    user += "Line 2: Their specific pain or surprising result\n"
    user += "Line 3: Bridge to reader\n"
    user += "Line 4: CTA with the offer link\n\n"
    user += "PERFECT EXAMPLES -- match this style:\n\n"
    user += "Email 1 (DOPAMINE):\n"
    user += "Subject: Banks said no to Mark 3 times\n"
    user += "Body: Mark made USD58k last year. Wells Fargo said no. Chase said no. Credit Union said no. Six weeks later he was in a 3-bed in Austin through a program most loan officers never mention. Worth 60 seconds.\n\n"
    user += "Email 2 (OXYTOCIN):\n"
    user += "Subject: 41,000 families did this instead\n"
    user += "Body: Last year 41,000 US families stopped applying to banks and did something different. Average credit score: 561. Average days to move in: 47. They were not special. Same option available now.\n\n"
    user += "Email 3 (ENDORPHIN):\n"
    user += "Subject: No down payment. No credit check.\n"
    user += "Body: Jennifer in Memphis had USD800 saved and a 541 credit score. She stopped worrying about lease renewals 4 months ago. One form. No bank. No credit check. See openings.\n\n"
    user += "Email 4 (ADRENALINE):\n"
    user += "Subject: 9 spots left near you\n"
    user += "Body: This program just opened 9 units in your area. They filled in 11 days last time. I am sending this now so you are not the person emailing me back saying they missed it. Check availability.\n\n"
    user += "Write 10 NEW emails in EXACT same style. 50-70 words. Specific names, cities, numbers. Every email ends with the link."

    print(f"  [Copywriter] Calling NVIDIA...")
    result = call_ai(system, user, 5000)
    emails = []

    if result:
        try:
            s = result.find("["); e = result.rfind("]") + 1
            if s >= 0 and e > s:
                emails = json.loads(result[s:e])
                print(f"  [Copywriter] AI returned {len(emails)} emails")
        except Exception as ex:
            print(f"  [Parse Error] {ex}")

    if not emails:
        print("  [Copywriter] AI failed - using fallback")
        fallback_bodies = [
            "Mark made USD58k last year. Wells Fargo said no. Chase said no. Six weeks later he was in a 3-bed in Austin through a program most loan officers never mention. Worth 60 seconds.",
            "41,000 US families stopped applying to banks last year. Average credit score: 561. Average days to move in: 47. Same option available now.",
            "Diana got her 3rd mortgage rejection in Tampa. Her loan officer never mentioned rent-to-own. A neighbor did. One form. Moved in 6 weeks later.",
            "Homeowners in your zip code build USD800/month in equity. Renters build zero. The gap is not credit score. It is knowing which programs exist.",
            "The family 3 doors down had a 558 credit score. They used a program most agents never bring up. They own now. You could by next quarter.",
            "Jennifer in Memphis had USD800 and a 541 credit score. She stopped worrying about lease renewals 4 months ago. One form. No credit check.",
            "Carlos paid USD1,400 in rent for 6 years in Houston. Found a rent-to-own deal in month 7. His payment is now USD1,200 and he builds equity.",
            "This program just opened 9 units in your area. They filled in 11 days last time. Check availability before someone else does.",
            "The intake for your zip code closes Friday. Last month 340 people applied for 12 spots. You still have time.",
            "12 spots left. Last quarter they filled in 48 hours. Do not be the person who emails back asking if any are still open."
        ]
        for i in range(10):
            emails.append({
                "email_num": i+1,
                "neurochemical": NEURO_ORDER[i],
                "subject_a": f"Quick {keyword} update",
                "subject_b": f"About {keyword}",
                "subject_c": f"Re: {keyword}",
                "body": fallback_bodies[i]
            })

    for i, em in enumerate(emails[:10]):
        em["neurochemical"] = NEURO_ORDER[min(i, 9)]
        em["email_num"] = i + 1

    if emails:
        print(f"\n  -- Email 1 preview --")
        print(f"  Subject: {emails[0].get('subject_a','')}")
        print(f"  Body: {emails[0].get('body','')[:120]}...")
        print(f"  ---------------------")

    memory = load_memory()
    memory["campaigns"] = memory.get("campaigns", {})
    memory["campaigns"][keyword] = {"emails": emails, "offer": offer, "date": datetime.now().isoformat()}
    save_memory(memory)
    os.makedirs("/opt/warmup/campaigns", exist_ok=True)
    with open(f"/opt/warmup/campaigns/{keyword}_emails_v4.json", "w") as f:
        json.dump(emails, f, indent=2, ensure_ascii=False)
    print(f"  [Copywriter] {len(emails)} emails saved to campaigns/{keyword}_emails_v4.json")
    return emails

def agent_analyst(keyword):
    print(f"\n[ANALYST] Reviewing: {keyword}")
    memory = load_memory()
    campaign = memory.get("campaigns", {}).get(keyword, {})
    system = "You are a CPA optimizer. Return ONLY valid JSON: action (SCALE/REWRITE/PAUSE), reason."
    user = f"Campaign: {keyword}\nEmails: {len(campaign.get('emails', []))}"
    result = call_ai(system, user, 200)
    opt = {"action": "SCALE", "reason": "Expert copy generated"}
    if result:
        try:
            s = result.find("{"); e = result.rfind("}") + 1
            opt = json.loads(result[s:e])
        except: pass
    memory.setdefault("learnings", []).append({"keyword": keyword, "opt": opt, "time": datetime.now().isoformat()})
    save_memory(memory)
    print(f"  [Analyst] Decision: {opt.get('action')} -- {opt.get('reason','')[:80]}")
    return opt

def run_virtual_team(keyword, offer):
    print(f"\n{'='*60}")
    print(f"  INCOME ENGINE - AI VIRTUAL TEAM V4")
    print(f"  Niche: {keyword} | Offer: {offer[:50]}")
    print(f"{'='*60}")
    analysis = agent_strategist(keyword, offer)
    emails = agent_copywriter(keyword, offer, analysis)
    opt = agent_analyst(keyword)
    print(f"\n{'='*60}")
    print(f"  CAMPAIGN COMPLETE")
    print(f"  Niche: {keyword} | Emails: {len(emails)} | Decision: {opt.get('action')}")
    print(f"{'='*60}\n")
    return {"analysis": analysis, "emails": emails, "optimization": opt}

if __name__ == "__main__":
    keyword = sys.argv[1] if len(sys.argv) > 1 else "insurance"
    offer = " ".join(sys.argv[2:]) if len(sys.argv) > 2 else "Home Warranty - 15 CPL"
    run_virtual_team(keyword, offer)

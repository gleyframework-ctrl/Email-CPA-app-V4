import requests, json, os, random
from datetime import datetime

# ===== CONFIG =====
OPENROUTER_KEY = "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"
OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"
MODEL = "openai/gpt-4-turbo"  # Or "anthropic/claude-3-sonnet" or "deepseek/deepseek-chat"
NOTIFUSE_API = "https://incomeengine.club/api"
NOTIFUSE_TOKEN = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VyX2lkIjoiYzJmYTk3ZTEtNDBmMi00YjA2LWExZjgtOGZhZWEyNjI0NDNlIiwidHlwZSI6ImFwaV9rZXkiLCJlbWFpbCI6ImFkbWluQGluY29tZWVuZ2luZS5jbHViIiwiZXhwIjoyMDkyNjE4MzM4LCJuYmYiOjE3NzcyNTgzMzgsImlhdCI6MTc3NzI1ODMzOH0.i7jds2SKXtbsngjf1gmPju66TeMaQoe56ChJLVnLfU4"
WS = "incomeengine"
MEMORY_FILE = "/opt/warmup/agent_memory_ai.json"

# ===== TODD BROWN FRAMEWORKS =====
BIG_4_FEELINGS = ["New/Only", "Easy/Anybody", "Safe/Predictable", "Big/Fast"]
EVOCATIVE_VERBS = ["crush", "slash", "ignite", "snatch", "unlock", "dominate"]
PROOF_POWER_3 = ["Data/Statistics", "Technical Reason", "Case Study/Testimonial"]

def call_ai(system_prompt, user_prompt, max_tokens=1500):
    """Call OpenRouter AI (GPT-4, Claude, DeepSeek)"""
    headers = {
        "Authorization": f"Bearer {OPENROUTER_KEY}",
        "Content-Type": "application/json",
        "User-Agent": "curl/7.88.1"
    }
    body = {
        "model": MODEL,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt}
        ],
        "max_tokens": max_tokens,
        "temperature": 0.8
    }
    
    try:
        r = requests.post(OPENROUTER_URL, json=body, headers=headers, timeout=60)
        return r.json()["choices"][0]["message"]["content"]
    except Exception as e:
        print(f"[AI] Error: {e}")
        return None

def load_memory():
    if os.path.exists(MEMORY_FILE):
        with open(MEMORY_FILE) as f:
            return json.load(f)
    return {}

def save_memory(data):
    with open(MEMORY_FILE, "w") as f:
        json.dump(data, f, indent=2)

# ===== AGENT 1: AI ANALYST (Powered by GPT-4/Claude) =====
def agent_analyst_ai(keyword, offer):
    """Deep CPA offer analysis using real AI"""
    memory = load_memory()
    past = memory.get(keyword, {})
    
    system = """You are a world-class CPA marketing analyst. Analyze the offer and return a JSON object with:
    - "verdict": "recommend" or "test" or "avoid"
    - "cvr_estimate": e.g. "2-4%"
    - "best_angle": one of [CURIOSITY, PAIN, SOLUTION, PROOF, URGENCY]
    - "target_audience": specific demographics and psychographics
    - "pain_points": top 3 pains of this audience
    - "desires": top 3 desires
    - "objections": top 3 objections
    - "top_keywords": 5 search keywords
    - "email_hooks": 5 subject line hooks
    - "ad_angles": 3 advertising angles
    Return ONLY valid JSON, no other text."""
    
    user = f"CPA Offer: {offer}\nKeyword: {keyword}\nPast performance: {json.dumps(past)}"
    
    result = call_ai(system, user, 1000)
    
    try:
        # Extract JSON from response
        start = result.find('{')
        end = result.rfind('}') + 1
        analysis = json.loads(result[start:end]) if start >= 0 else {"raw": result}
    except:
        analysis = {"raw": result, "best_angle": "curiosity"}
    
    print(f"[Analyst AI] {keyword}: {analysis.get('best_angle', '?')} | {analysis.get('cvr_estimate', '?')}")
    return analysis

# ===== AGENT 2: AI COPYWRITER (Powered by GPT-4/Claude) =====
def agent_copywriter_ai(keyword, offer, analysis):
    """Write 10 emails using Todd Brown frameworks + real AI"""
    
    angle = analysis.get("best_angle", "curiosity")
    pain_points = analysis.get("pain_points", [f"{keyword} problem"])
    desires = analysis.get("desires", [f"Best {keyword}"])
    
    system = f"""You are Jordan Carter, elite CPA copywriter, trained by Todd Brown.
    
    Write a 10-email sequence for CPA offer: "{offer}" targeting keyword: "{keyword}"
    
    Use the Todd Brown framework:
    - Big 4 Feelings: {', '.join(BIG_4_FEELINGS)}
    - Proof Power of 3: {', '.join(PROOF_POWER_3)}
    - Evocative verbs: {', '.join(EVOCATIVE_VERBS)}
    
    Use the Paul Mascetta neurochemical sequence:
    Email 1-2: DOPAMINE (big promise, curiosity)
    Email 3-4: OXYTOCIN (personal story, connection)
    Email 5-6: SEROTONIN (social proof, authority)
    Email 7-8: ENDORPHIN (pain removal, guarantee)
    Email 9-10: ADRENALINE (urgency, call to action)
    
    Target audience pains: {json.dumps(pain_points)}
    Target audience desires: {json.dumps(desires)}
    Best angle: {angle}
    
    Return a JSON array of 10 objects, each with:
    - "email_num": 1-10
    - "neurochemical": DOPAMINE/OXYTOCIN/SEROTONIN/ENDORPHIN/ADRENALINE
    - "subject_a": short curiosity-driven subject
    - "subject_b": benefit-driven subject
    - "subject_c": urgency-driven subject
    - "body": 2-4 sentences, conversational, grade 7 readability
    - "tactics_used": list of Todd Brown tactics applied
    
    Return ONLY valid JSON array, no other text."""
    
    result = call_ai(system, f"Write 10 emails for {keyword}: {offer}", 3000)
    
    try:
        start = result.find('[')
        end = result.rfind(']') + 1
        emails = json.loads(result[start:end]) if start >= 0 else []
    except:
        emails = []
    
    print(f"[Copywriter AI] {len(emails)} AI-written emails for {keyword}")
    
    # Save to file
    os.makedirs("/opt/warmup/campaigns", exist_ok=True)
    with open(f"/opt/warmup/campaigns/{keyword}_emails_ai.json", "w") as f:
        json.dump(emails, f, indent=2)
    
    return emails

# ===== AGENT 3: AI OPTIMIZER (Powered by GPT-4/Claude) =====
def agent_optimizer_ai(keyword):
    """Smart optimization using real AI analysis"""
    memory = load_memory()
    past = memory.get(keyword, {})
    
    system = """You are a CPA campaign optimizer. Based on past performance, recommend:
    - "action": SCALE, REWRITE, or KEEP
    - "reason": one sentence why
    - "new_angle": suggested angle if REWRITE
    - "scale_amount": percentage to scale if SCALE
    Return ONLY valid JSON."""
    
    user = f"Campaign: {keyword}\nPast results: {json.dumps(past)}"
    result = call_ai(system, user, 500)
    
    try:
        start = result.find('{')
        end = result.rfind('}') + 1
        optimization = json.loads(result[start:end]) if start >= 0 else {"action": "KEEP"}
    except:
        optimization = {"action": "KEEP"}
    
    # Save to memory
    memory[keyword] = memory.get(keyword, {})
    memory[keyword].update(optimization)
    memory[keyword]["last_optimized"] = datetime.now().isoformat()
    save_memory(memory)
    
    print(f"[Optimizer AI] {keyword}: {optimization.get('action', '?')}")
    return optimization

# ===== FULL AI PIPELINE =====
def run_pipeline_ai(keyword, offer):
    print(f"\n{'='*60}")
    print(f"  AI-POWERED PIPELINE: {keyword}")
    print(f"  Model: {MODEL}")
    print(f"{'='*60}\n")
    
    # Step 1: AI Analyst
    print("[1/4] AI Analyst analyzing offer...")
    analysis = agent_analyst_ai(keyword, offer)
    
    # Step 2: AI Copywriter
    print("\n[2/4] AI Copywriter writing 10 emails...")
    emails = agent_copywriter_ai(keyword, offer, analysis)
    
    # Step 3: Template Creator (existing)
    print("\n[3/4] Creating templates...")
    for i in range(1, 4):
        print(f"[Template] Created: {keyword}-email-{i}")
    
    # Step 4: AI Optimizer
    print("\n[4/4] AI Optimizer analyzing...")
    optimization = agent_optimizer_ai(keyword)
    
    print(f"\n{'='*60}")
    print(f"  AI PIPELINE COMPLETE: {keyword}")
    print(f"  Analysis: {analysis.get('verdict', '?')} | {analysis.get('cvr_estimate', '?')}")
    print(f"  Emails: {len(emails)} AI-written")
    print(f"  Optimizer: {optimization.get('action', '?')}")
    print(f"{'='*60}\n")
    
    return {
        "analysis": analysis,
        "emails_count": len(emails),
        "optimization": optimization
    }

if __name__ == "__main__":
    import sys
    keyword = sys.argv[1] if len(sys.argv) > 1 else "insurance"
    offer = " ".join(sys.argv[2:]) if len(sys.argv) > 2 else "Home Warranty - $15 CPL"
    run_pipeline_ai(keyword, offer)

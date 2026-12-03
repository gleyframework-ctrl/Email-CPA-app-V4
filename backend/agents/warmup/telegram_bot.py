import requests, json, time, subprocess

TOKEN = "8176488974:AAHhyfPJdAk64yZeyq8TKhDOjHDzOi--ouU"
BASE = f"https://api.telegram.org/bot{TOKEN}"
NOTIFUSE_API = "https://incomeengine.club/api"
NOTIFUSE_TOKEN = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VyX2lkIjoiYzJmYTk3ZTEtNDBmMi00YjA2LWExZjgtOGZhZWEyNjI0NDNlIiwidHlwZSI6ImFwaV9rZXkiLCJlbWFpbCI6ImFkbWluQGluY29tZWVuZ2luZS5jbHViIiwiZXhwIjoyMDkyNjE4MzM4LCJuYmYiOjE3NzcyNTgzMzgsImlhdCI6MTc3NzI1ODMzOH0.i7jds2SKXtbsngjf1gmPju66TeMaQoe56ChJLVnLfU4"
WS = "incomeengine"

def send_message(chat_id, text):
    requests.post(f"{BASE}/sendMessage", json={"chat_id": chat_id, "text": text[:4000]})

def get_warmup_status():
    try:
        with open("/opt/warmup/state_2026.json") as f:
            state = json.load(f)
        return f"الاحماء: تم ارسال {state['total_sent']} ايميل"
    except:
        return "الاحماء غير متصل"

def get_notifuse_status():
    try:
        r = requests.get(f"{NOTIFUSE_API}/lists.list?workspace_id={WS}",
            headers={"Authorization": f"Bearer {NOTIFUSE_TOKEN}"}, timeout=10)
        lists = r.json().get("lists", [])
        return f"Notifuse: متصل | {len(lists)} قوائم"
    except:
        return "Notifuse غير متصل"

def run_campaign(keyword):
    try:
        result = subprocess.run(["python3", "/opt/warmup/notifuse_agents.py", keyword, "campaign"],
                                capture_output=True, text=True, timeout=60)
        return result.stdout[-800:] if result.stdout else "تم"
    except:
        return "خطأ في التنفيذ"

def process_message(chat_id, text):
    text_lower = text.lower().strip()
    
    # Campaign trigger - check FIRST
    if any(w in text_lower for w in ["حملة", "تسويق", "campaign", "ابي حملة"]):
        # Extract the FULL keyword from the message (including sub-keywords)
        full_kw = None
        for word in text.split():
            word_clean = word.strip().lower()
            if any(kw in word_clean for kw in ["insurance", "surveys", "fitness", "loans", "crypto", "dating", "realestate", "gambling", "forex", "health"]):
                full_kw = word_clean
                break
        
        if full_kw:
            send_message(chat_id, f"جاري بناء حملة {full_kw}...")
            output = run_campaign(full_kw)
            send_message(chat_id, f"تم!\n{output}")
        else:
            send_message(chat_id, "اكتب اسم المجال كاملاً: insurance_homewarranty, insurance_auto...")
        return
    
    # Other commands
    if any(w in text_lower for w in ["مرحبا", "هلا", "hello", "/start"]):
        send_message(chat_id, "اهلاً! تقدر تقولي:\n- 'كم حالة الاحماء؟'\n- 'كيف Notifuse؟'\n- 'ابي حملة تأمين'")
    
    elif any(w in text_lower for w in ["احماء", "warmup"]):
        send_message(chat_id, get_warmup_status())
    
    elif any(w in text_lower for w in ["notifuse", "نوتيفيوز"]):
        send_message(chat_id, get_notifuse_status())
    
    else:
        send_message(chat_id, "فهمت! تقدر تقولي:\n- 'كم حالة الاحماء؟'\n- 'كيف Notifuse؟'\n- 'ابي حملة تأمين'")

def poll_updates():
    last_id = 0
    while True:
        try:
            r = requests.get(f"{BASE}/getUpdates",
                params={"offset": last_id+1, "timeout": 30}, timeout=35)
            for update in r.json().get("result", []):
                last_id = update["update_id"]
                msg = update.get("message", {})
                chat_id = msg.get("chat", {}).get("id")
                txt = msg.get("text", "")
                if chat_id and txt:
                    process_message(chat_id, txt)
        except:
            time.sleep(5)

if __name__ == "__main__":
    print("Bot started...")
    poll_updates()

import json, sys, os
from openai import OpenAI

NVIDIA_URL = "https://integrate.api.nvidia.com/v1"
NVIDIA_KEY = os.environ.get("NVIDIA_API_KEY", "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")
NVIDIA_MODEL = "nvidia/nemotron-3-super-120b-a12b"

STORY_MATRIX = [
    "Old World - describe the pain of the current situation",
    "Catalyst - the moment that changed everything",
    "Mentor Intro - how they found a guide/solution/method",
    "Struggle - doubts and challenges along the way",
    "Breakthrough - the first real result",
    "New World - life now, after the transformation",
    "Offer Bridge - the one thing that made it possible",
    "Risk Reversal - why there is no risk to them",
    "Call to Action - simple next step to get the same result"
]

def enhance_email(subject, body, niche="insurance"):
    client = OpenAI(api_key=NVIDIA_KEY, base_url=NVIDIA_URL)
    prompt = f"""You are a master copywriter trained in Jordan Carter's Story Matrix. Rewrite the following email body for the {niche} niche, using the 12-beat story arc steps that are relevant: Old World, Catalyst, Mentor, Struggle, Breakthrough, New World, Offer Bridge, Risk Reversal, Call to Action. Make it personal, aligned with the reader's epistemology and axiology, and include a subtle call to action. Keep the same subject line: {subject}

Original email:
{body}

Rewritten email:"""
    response = client.chat.completions.create(
        model=NVIDIA_MODEL,
        messages=[{"role": "user", "content": prompt}],
        temperature=0.7,
        max_tokens=2048
    )
    enhanced = response.choices[0].message.content.strip()
    return enhanced

def enhance_campaign(campaign_file):
    with open(campaign_file) as f:
        data = json.load(f)
    # Support both list and dict formats
    if isinstance(data, list):
        emails = data
        extra = {}
    else:
        emails = data.get("emails", [])
        extra = {k: v for k, v in data.items() if k != "emails"}
    new_emails = []
    for em in emails:
        subject = em.get("subject_a", em.get("subject", ""))
        body = em.get("body", "")
        niche = extra.get("niche", "general")
        print(f"Enhancing: {subject}")
        try:
            new_body = enhance_email(subject, body, niche)
            new_emails.append({"subject": subject, "body": new_body})
        except Exception as e:
            print(f"Failed: {e}")
            new_emails.append(em)
    if isinstance(data, list):
        out_data = new_emails
    else:
        out_data = extra
        out_data["emails"] = new_emails
    outfile = campaign_file.replace(".json", "_enhanced.json")
    with open(outfile, "w") as f:
        json.dump(out_data, f, indent=2)
    print(f"Saved enhanced campaign to {outfile}")

if __name__ == "__main__":
    if len(sys.argv) < 2:
        print(f"Usage: {sys.argv[0]} <campaign_file>")
        sys.exit(1)
    enhance_campaign(sys.argv[1])

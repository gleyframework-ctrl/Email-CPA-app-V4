from fastapi import FastAPI
import uvicorn, json, os

app = FastAPI()

DATA_FILE = "/app/data/status.json"
os.makedirs("/app/data", exist_ok=True)

if not os.path.exists(DATA_FILE):
    with open(DATA_FILE, "w") as f:
        json.dump({"week": 1, "daily_limit": 10, "sent_today": 0, "total_sent": 0}, f)

@app.get("/api/v1/warmup/status")
def get_status():
    with open(DATA_FILE) as f:
        return json.load(f)

@app.post("/api/v1/warmup/schedule")
def update_schedule(data: dict):
    with open(DATA_FILE) as f:
        status = json.load(f)
    status["daily_limit"] = data.get("daily_limit", status["daily_limit"])
    with open(DATA_FILE, "w") as f:
        json.dump(status, f)
    return {"success": True, "new_limit": status["daily_limit"]}

if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=8000)

import sqlite3, json, sys
from flask import Flask, request, jsonify

app = Flask(__name__)
DB = "/opt/warmup/jordan_data.db"

def banned_emails():
    conn = sqlite3.connect(DB)
    rows = conn.execute("SELECT email FROM suppression").fetchall()
    conn.close()
    return [row[0] for row in rows]

@app.route('/report', methods=['POST'])
def report_spam():
    data = request.json
    email = data.get('email')
    if email:
        conn = sqlite3.connect(DB)
        conn.execute("CREATE TABLE IF NOT EXISTS suppression (email TEXT PRIMARY KEY)")
        conn.execute("INSERT OR REPLACE INTO suppression (email) VALUES (?)", (email,))
        conn.commit()
        conn.close()
        return jsonify({"status": "banned", "email": email}), 200
    return jsonify({"error": "missing email"}), 400

@app.route('/banned')
def list_banned():
    return jsonify(banned_emails())

if __name__ == "__main__":
    app.run(host='0.0.0.0', port=5001)

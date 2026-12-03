from flask import Flask, request, jsonify
import subprocess

app = Flask(__name__)

@app.route('/run', methods=['POST'])
def run():
    data = request.get_json()
    cmd = data.get('cmd', '')
    if not cmd:
        return jsonify({"error": "no cmd"}), 400
    result = subprocess.run(cmd, shell=True, capture_output=True, text=True, timeout=300)
    return jsonify({"stdout": result.stdout.strip(), "stderr": result.stderr.strip()})

app.run(host='0.0.0.0', port=5555)

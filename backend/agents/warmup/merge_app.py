#!/usr/bin/env python3
"""
Simple Web App to Merge Validated Emails with URLs
Run with: python3 merge_app.py
Then open: http://107.173.41.13:8080
"""

import csv
from pathlib import Path
from flask import Flask, request, render_template_string, Response

app = Flask(__name__)

HTML_TEMPLATE = '''
<!DOCTYPE html>
<html>
<head>
    <title>Email Validator Merger</title>
    <style>
        body { font-family: Arial, sans-serif; max-width: 800px; margin: 50px auto; padding: 20px; }
        .file-input { margin: 20px 0; padding: 20px; border: 2px dashed #ccc; border-radius: 10px; }
        input[type="file"] { margin: 10px 0; }
        button { background: #007bff; color: white; padding: 10px 20px; border: none; border-radius: 5px; cursor: pointer; }
        button:hover { background: #0056b3; }
        .result { margin-top: 20px; padding: 10px; border-radius: 5px; display: none; }
        .success { background: #d4edda; color: #155724; }
        .error { background: #f8d7da; color: #721c24; }
    </style>
</head>
<body>
    <h1>Email Validator Merger</h1>
    <p>Upload your files to merge validated emails with their URLs</p>
    
    <div class="file-input">
        <form method="post" enctype="multipart/form-data" id="mergeForm">
            <label><strong>Step 1:</strong> Upload EXTRACTED file (email, url, title, keyword, country)</label><br>
            <input type="file" name="extracted" accept=".csv" required><br><br>
            
            <label><strong>Step 2:</strong> Upload VALIDATED file (emails only from Sky Verifier)</label><br>
            <input type="file" name="validated" accept=".csv" required><br><br>
            
            <button type="submit">Merge Files</button>
        </form>
    </div>
    
    <div id="result" class="result"></div>
    
    <hr>
    <h3>Instructions:</h3>
    <ol>
        <li>Save your extracted leads as CSV (has email, url, title, keyword, country)</li>
        <li>Validate emails with Sky Email Verifier -> save as CSV</li>
        <li>Upload both files above</li>
        <li>Download the merged result (validated emails with URLs)</li>
    </ol>
    
    <script>
        document.getElementById('mergeForm').onsubmit = async function(e) {
            e.preventDefault();
            const formData = new FormData(this);
            const resultDiv = document.getElementById('result');
            resultDiv.style.display = 'block';
            resultDiv.innerHTML = 'Processing... Please wait.';
            resultDiv.className = 'result';
            
            try {
                const response = await fetch('/merge', { method: 'POST', body: formData });
                if (response.ok) {
                    const blob = await response.blob();
                    const url = window.URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = 'merged_validated.csv';
                    document.body.appendChild(a);
                    a.click();
                    a.remove();
                    window.URL.revokeObjectURL(url);
                    resultDiv.innerHTML = 'SUCCESS! Download started.';
                    resultDiv.className = 'result success';
                } else {
                    const error = await response.text();
                    resultDiv.innerHTML = 'ERROR: ' + error;
                    resultDiv.className = 'result error';
                }
            } catch (err) {
                resultDiv.innerHTML = 'ERROR: ' + err.message;
                resultDiv.className = 'result error';
            }
        };
    </script>
</body>
</html>
'''

@app.route('/')
def index():
    return render_template_string(HTML_TEMPLATE)

@app.route('/merge', methods=['POST'])
def merge():
    extracted_file = request.files.get('extracted')
    validated_file = request.files.get('validated')
    
    if not extracted_file or not validated_file:
        return "Missing files", 400
    
    # Read validated emails
    validated_content = validated_file.read().decode('utf-8-sig')
    validated_emails = set()
    
    lines = validated_content.splitlines()
    for i, line in enumerate(lines):
        if i == 0 and ('email' in line.lower() or 'address' in line.lower()):
            continue  # Skip header
        email = line.strip().lower()
        if email and '@' in email:
            validated_emails.add(email)
    
    # Read extracted file and filter
    extracted_content = extracted_file.read().decode('utf-8')
    output_lines = ['email,url']
    
    for line in extracted_content.splitlines():
        if not line.strip():
            continue
        parts = line.split(',', 1)
        if len(parts) == 2:
            email = parts[0].strip().lower()
            if email in validated_emails:
                output_lines.append(f"{parts[0]},{parts[1]}")
    
    output = '\n'.join(output_lines)
    return Response(output, mimetype='text/csv', headers={'Content-Disposition': 'attachment; filename=merged_validated.csv'})

if __name__ == '__main__':
    print("=" * 50)
    print("Email Validator Merger")
    print("=" * 50)
    print("Starting web server...")
    print("Open your browser to: http://107.173.41.13:8080")
    print("Press Ctrl+C to stop")
    print("=" * 50)
    app.run(host='0.0.0.0', port=8080, debug=False)

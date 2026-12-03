#!/usr/bin/env python3
"""
LEAD PIPELINE – Auto‑detects headers
"""
import pandas as pd
import os
import glob
from pathlib import Path

# ============================================================
# CONFIGURATION
# ============================================================
ORIGINAL_FOLDER = "original_leads"
VALIDATION_INPUT = "emails_for_validation.csv"
VALIDATION_RESULT = "validated_emails.csv"
FINAL_OUTPUT_FOLDER = "final_merged"
CHUNK_SIZE = 700

# Column names to look for (case‑insensitive)
POSSIBLE_EMAIL_COLS = ["email", "Email", "Item", "E-mail"]
POSSIBLE_URL_COLS   = ["url", "Url", "URL", "Website"]

# ============================================================
# STEP 1: COMBINE ALL ORIGINAL CSV FILES (WITH HEADER DETECTION)
# ============================================================
def combine_originals():
    print("Combining all original CSV files...")
    Path(ORIGINAL_FOLDER).mkdir(parents=True, exist_ok=True)
    all_files = glob.glob(os.path.join(ORIGINAL_FOLDER, "*.csv"))
    if not all_files:
        print(f"No CSV files found in '{ORIGINAL_FOLDER}'")
        return None

    dfs = []
    for f in all_files:
        print(f"   Reading: {os.path.basename(f)}")
        try:
            # Try reading with header (default)
            df = pd.read_csv(f, dtype=str, encoding='utf-8-sig', engine='python')
            df.columns = df.columns.str.lower().str.strip()
            # Check if we have email and url columns
            email_col = next((c for c in df.columns if c in ['email', 'item']), None)
            url_col   = next((c for c in df.columns if c in ['url', 'website']), None)
            
            if email_col and url_col:
                # Found headers – use them
                df = df[[email_col, url_col]].copy()
                df.columns = ['email', 'url']  # standardize
                dfs.append(df)
            else:
                # No header found – read without header and assign names
                print(f"   No header detected – treating first row as data.")
                df_no_header = pd.read_csv(f, dtype=str, header=None, encoding='utf-8-sig', engine='python')
                # Assume first column is email, second is url
                if len(df_no_header.columns) >= 2:
                    df_no_header.columns = ['email', 'url']
                    dfs.append(df_no_header)
                else:
                    print(f"   Skipping: file has less than 2 columns.")
        except Exception as e:
            print(f"   Error reading {os.path.basename(f)}: {e}")

    if not dfs:
        print("No valid files found.")
        return None

    combined = pd.concat(dfs, ignore_index=True)
    combined = combined.drop_duplicates(subset=['email'], keep='first')
    combined = combined[combined['email'].str.contains('@', na=False)]
    print(f"Combined {len(combined)} unique leads from {len(dfs)} files.")
    return combined

# ============================================================
# STEPS 2, 3, 4 – SAME AS BEFORE (unchanged for brevity)
# But I include them for completeness – they are identical to earlier
# ============================================================
def extract_emails(combined):
    if combined is None or combined.empty:
        print("No leads to extract.")
        return
    emails = combined[['email']].copy()
    emails.to_csv(VALIDATION_INPUT, index=False, encoding='utf-8-sig')
    print(f"Exported {len(emails)} emails to '{VALIDATION_INPUT}'")
    print("")
    print("=" * 60)
    print("STOP HERE - VALIDATE THE EMAILS")
    print("=" * 60)
    print(f"1. Download '{VALIDATION_INPUT}' via WinSCP to your Windows machine.")
    print("2. Open it in Sky Verifier and run validation.")
    print(f"3. Save the result as '{VALIDATION_RESULT}'.")
    print(f"4. Upload '{VALIDATION_RESULT}' back to the VPS (same folder as this script).")
    print("5. Run this script again.")
    print("=" * 60)

def merge_validated(combined):
    if combined is None or combined.empty:
        print("No master table available.")
        return None
    if not os.path.exists(VALIDATION_RESULT):
        print(f"Validation result file '{VALIDATION_RESULT}' not found.")
        print(f"Please run Sky Verifier on '{VALIDATION_INPUT}' and save as '{VALIDATION_RESULT}'.")
        return None
    print(f"Reading validation result from '{VALIDATION_RESULT}'...")
    try:
        valid_df = pd.read_csv(VALIDATION_RESULT, dtype=str, encoding='utf-8-sig')
        valid_df.columns = valid_df.columns.str.lower().str.strip()
    except Exception as e:
        print(f"Error reading validation result: {e}")
        return None
    email_col_candidates = [c for c in valid_df.columns if 'email' in c.lower() or 'item' in c.lower()]
    if not email_col_candidates:
        print("Could not find an 'email' column in validation result.")
        print(f"Columns found: {list(valid_df.columns)}")
        return None
    valid_email_col = email_col_candidates[0]
    print(f"Using column '{valid_email_col}' as email.")
    merged = pd.merge(
        combined,
        valid_df[[valid_email_col]],
        left_on='email',
        right_on=valid_email_col,
        how='inner'
    )
    if valid_email_col != 'email':
        merged = merged.drop(columns=[valid_email_col])
    print(f"Merged: {len(merged)} validated leads with their original URLs.")
    return merged

def save_chunks(df, base_name, chunk_size):
    if df is None or df.empty:
        print(f"No data to save for '{base_name}'.")
        return
    Path(FINAL_OUTPUT_FOLDER).mkdir(parents=True, exist_ok=True)
    total_rows = len(df)
    num_chunks = (total_rows + chunk_size - 1) // chunk_size
    print(f"Splitting {total_rows} leads into {num_chunks} chunks of >= {chunk_size} each.")
    for i in range(num_chunks):
        start = i * chunk_size
        end = min(start + chunk_size, total_rows)
        chunk = df.iloc[start:end]
        out_file = os.path.join(FINAL_OUTPUT_FOLDER, f"{base_name}_part{i+1}.csv")
        chunk.to_csv(out_file, index=False, encoding='utf-8-sig')
        print(f"Saved {len(chunk)} leads to {out_file}")
    print(f"All chunks saved to '{FINAL_OUTPUT_FOLDER}/'")

def main():
    print("=" * 70)
    print("       LEAD PIPELINE - COMBINE, VALIDATE, MERGE, SPLIT")
    print("=" * 70)
    print(f"Original files folder: {ORIGINAL_FOLDER}")
    print(f"Validation input file: {VALIDATION_INPUT}")
    print(f"Validation result file: {VALIDATION_RESULT}")
    print(f"Final output folder: {FINAL_OUTPUT_FOLDER}")
    print(f"Chunk size: {CHUNK_SIZE}")
    print("=" * 70)

    combined = combine_originals()
    if combined is None:
        return

    extract_emails(combined)

    if os.path.exists(VALIDATION_RESULT):
        print("")
        print("Validation result found - proceeding with merge and split...")
        merged = merge_validated(combined)
        if merged is not None and not merged.empty:
            save_chunks(merged, "final_merged", CHUNK_SIZE)
            print("")
            print("ALL DONE!")
            print(f"Download the files from: {FINAL_OUTPUT_FOLDER}/")
            print("These files are ready for your Icebreaker Agent.")
        else:
            print("No validated leads to process.")
    else:
        print("")
        print("Validation file not yet available.")
        print("Follow the steps above, then run this script again.")

    print("=" * 70)

if __name__ == "__main__":
    main()

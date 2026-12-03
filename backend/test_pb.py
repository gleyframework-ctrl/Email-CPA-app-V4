from pocketbase import PocketBase

# Connect to PocketBase
pb = PocketBase('http://127.0.0.1:8090')

# Login as superuser (use your actual password)
pb.admins.auth_with_password('gleyskool@gmail.com', '&&CMAP11gh&&FKJjj')

# Try to list profiles
try:
    result = pb.collection('profiles').get_list(1, 1)
    print("✅ Connection successful! Profiles count:", result.total_items)
except Exception as e:
    print("❌ Connection failed:", e)

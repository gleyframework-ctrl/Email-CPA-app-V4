import re

def extract_city_fixed(url, title):
    """Improved city extraction from URL and title"""
    combined = f"{url} {title}".lower()
    
    # Pattern 1: city-state in URL (conroe-tx)
    match = re.search(r'/([a-z]+)-([a-z]{2})(?:/|$)', combined)
    if match:
        city = match.group(1).capitalize()
        state = match.group(2).upper()
        return city, state
    
    # Pattern 2: "in City TX" in title
    match = re.search(r'in\s+([A-Z][a-z]+)\s+([A-Z]{2})', title, re.IGNORECASE)
    if match:
        return match.group(1), match.group(2)
    
    return None, None

# Test with your URL
test_url = "https://artisticrealestate.com/lease-to-own-homes-in-conroe-tx"
test_title = "Lease to Own Homes in Conroe TX — Rent Now Buy Later"

city, state = extract_city_fixed(test_url, test_title)
print(f"URL: {test_url}")
print(f"Extracted city: {city}")
print(f"Extracted state: {state}")

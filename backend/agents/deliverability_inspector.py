import dns.resolver, sqlite3, sys
from datetime import datetime

DOMAIN = "claimrewardhub.org"
IP = "64.188.8.251"

def check_spf(domain):
    try:
        answers = dns.resolver.resolve(domain, 'TXT')
        for rdata in answers:
            if 'v=spf1' in str(rdata):
                return True, str(rdata)
        return False, "SPF not found"
    except Exception as e:
        return False, str(e)

def check_dkim(domain, selector='mail'):
    dkim_domain = f"{selector}._domainkey.{domain}"
    try:
        answers = dns.resolver.resolve(dkim_domain, 'TXT')
        return True, str(answers[0])
    except Exception as e:
        return False, str(e)

def check_blacklist(ip):
    bl_Lists = {'zen.spamhaus.org': 'Spamhaus', 'bl.spamcop.net': 'SpamCop'}
    results = {}
    for bl, name in bl_Lists.items():
        query = '.'.join(reversed(ip.split('.'))) + '.' + bl
        try:
            dns.resolver.resolve(query, 'A')
            results[name] = 'LISTED'
        except:
            results[name] = 'CLEAN'
    return results

def check_rdns(ip):
    try:
        import dns.reversename
        rev = dns.reversename.from_address(ip)
        resolved = str(dns.resolver.resolve(rev, 'PTR')[0])
        return resolved.strip('.')
    except Exception as e:
        return None

if __name__ == "__main__":
    print(f"=== Deliverability Inspector for {DOMAIN} ({IP}) ===")
    spf_ok, spf_msg = check_spf(DOMAIN)
    print(f"SPF: {'PASS' if spf_ok else 'FAIL'} - {spf_msg[:80]}")
    dkim_ok, dkim_msg = check_dkim(DOMAIN, 'mail')
    print(f"DKIM: {'PASS' if dkim_ok else 'FAIL'} - {dkim_msg[:80]}")
    bls = check_blacklist(IP)
    for k,v in bls.items():
        print(f"Blacklist {k}: {v}")
    rdns = check_rdns(IP)
    print(f"rDNS: {rdns if rdns else 'FAIL'}")

from keyid import KeyID

# Create KeyID agent client
agent = KeyID()

# Provision a new identity
result = agent.provision()

print(f"API Key: {result.get('api_key', result)}")
print(f"Email:  {result.get('email', 'Check full result above')}")
print(f"Full:   {result}")

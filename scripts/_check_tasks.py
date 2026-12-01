import requests
resp = requests.get('http://localhost:3001/api/tasks', params={'limit': 20, 'offset': 0})
data = resp.json()
for t in data['data']['tasks']:
    status = t.get('status', '?')
    ocr = t.get('ocrStatus', '?')
    title = t.get('title', '?')[:60]
    print(f"{status:12s} | {ocr:12s} | {title}")

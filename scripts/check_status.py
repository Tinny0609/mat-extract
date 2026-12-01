import requests

task_ids = [
    '3cd322ea-232a-4ae8-97f6-dd030d3b4dac',
    '7d4e813a-04e1-4012-8554-51b94aa79ba6',
]

for tid in task_ids:
    url = f'http://localhost:3001/api/tasks/{tid}'
    resp = requests.get(url, timeout=10)
    data = resp.json()
    if data.get('success'):
        task = data['data']['task']
        print(f"Task {tid[:8]}: status={task['status']}, stage={task.get('progressStage')}, resultCount={task.get('resultCount')}")
    else:
        print(f"Task {tid[:8]}: error={data.get('error')}")

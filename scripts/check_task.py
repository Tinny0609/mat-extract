import requests
import time

task_id = '0de6de9d-33a5-40ae-aa26-98e25651d4ee'
url = f'http://localhost:3001/api/tasks/{task_id}'

for i in range(20):
    resp = requests.get(url, timeout=10)
    data = resp.json()
    if data.get('success'):
        task = data['data']['task']
        print(f"轮询{i+1}: status={task['status']}, ocrStatus={task.get('ocrStatus')}, progressStage={task.get('progressStage')}")
        if task['status'] in ('done', 'error'):
            print("任务结束!")
            # 获取结果
            comparison = data['data'].get('comparison', {})
            merged = comparison.get('merged', [])
            print(f"合并结果记录数: {len(merged)}")
            if merged:
                print("第一条记录:", merged[0])
            break
    time.sleep(5)

import requests
import json

task_ids = [
    '3cd322ea-232a-4ae8-97f6-dd030d3b4dac',
    '7d4e813a-04e1-4012-8554-51b94aa79ba6',
]

for tid in task_ids:
    url = f'http://localhost:3001/api/tasks/{tid}'
    resp = requests.get(url, timeout=10)
    data = resp.json()
    if data.get('success'):
        task_data = data['data']
        task = task_data['task']
        print(f"\n=== Task {tid[:8]}: {task['title']} ===")
        print(f"Status: {task['status']}, Stage: {task.get('progressStage')}")
        
        # Check comparison
        comparison = task_data.get('comparison', {})
        if comparison:
            print(f"Comparison keys: {list(comparison.keys())}")
            print(f"finalResult count: {len(comparison.get('finalResult', []))}")
            print(f"merged count: {len(comparison.get('merged', []))}")
            if comparison.get('finalResult'):
                print(f"First record keys: {list(comparison['finalResult'][0].keys())[:10]}")
        
        # Check results
        results = task_data.get('results', {})
        for model in ['model_a', 'model_b', 'model_c']:
            model_results = results.get(model, [])
            total_records = 0
            for item in model_results:
                if isinstance(item, dict) and 'result' in item:
                    r = item['result']
                    if isinstance(r, list):
                        total_records += len(r)
            print(f"{model}: {len(model_results)} batches, {total_records} total records")
    else:
        print(f"Task {tid[:8]}: error={data.get('error')}")

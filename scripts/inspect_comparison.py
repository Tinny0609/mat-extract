import requests
import json

tid = '3cd322ea-232a-4ae8-97f6-dd030d3b4dac'
url = f'http://localhost:3001/api/tasks/{tid}'
resp = requests.get(url, timeout=10)
data = resp.json()

if data.get('success'):
    task_data = data['data']
    comparison = task_data.get('comparison', {})
    print("Comparison keys:", list(comparison.keys()))
    
    # Check 'result' key
    if 'result' in comparison:
        result = comparison['result']
        print(f"\n'result' type: {type(result)}")
        if isinstance(result, list):
            print(f"'result' length: {len(result)}")
            if result:
                print(f"First item keys: {list(result[0].keys())[:10]}")
        elif isinstance(result, dict):
            print(f"'result' keys: {list(result.keys())}")
    
    # Check 'final' key
    if 'final' in comparison:
        final = comparison['final']
        print(f"\n'final' type: {type(final)}")
        if isinstance(final, list):
            print(f"'final' length: {len(final)}")
            if final:
                print(f"First item keys: {list(final[0].keys())[:10]}")
        elif isinstance(final, dict):
            print(f"'final' keys: {list(final.keys())}")
    
    # Check model results
    results = task_data.get('results', {})
    for model in ['model_a', 'model_b']:
        model_results = results.get(model, [])
        print(f"\n=== {model} ===")
        for i, item in enumerate(model_results):
            if isinstance(item, dict) and 'result' in item:
                r = item['result']
                if isinstance(r, list):
                    print(f"  Batch {i}: {len(r)} records")
                    if r:
                        print(f"    First record keys: {list(r[0].keys())[:10]}")

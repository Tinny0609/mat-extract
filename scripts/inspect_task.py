import requests
import json

task_id = '0de6de9d-33a5-40ae-aa26-98e25651d4ee'
url = f'http://localhost:3001/api/tasks/{task_id}'
resp = requests.get(url, timeout=10)
data = resp.json()

if data.get('success'):
    task_data = data['data']
    print('Keys in data:', list(task_data.keys()))
    
    task = task_data.get('task', {})
    print('\nTask keys:', list(task.keys()))
    print('Task status:', task.get('status'))
    print('Task resultCount:', task.get('resultCount'))
    
    comparison = task_data.get('comparison', {})
    print('\nComparison keys:', list(comparison.keys()) if comparison else 'None')
    if comparison:
        print('Comparison finalResult count:', len(comparison.get('finalResult', [])))
        print('Comparison merged count:', len(comparison.get('merged', [])))
        if comparison.get('finalResult'):
            print('First finalResult keys:', list(comparison['finalResult'][0].keys())[:10])
    
    results = task_data.get('results', {})
    print('\nResults keys:', list(results.keys()) if results else 'None')
    for model in ['model_a', 'model_b', 'model_c']:
        model_results = results.get(model, [])
        print(f'{model} result count: {len(model_results)}')
        if model_results:
            first = model_results[0]
            print(f'  First result keys: {list(first.keys())}')
            if 'result' in first:
                r = first['result']
                print(f'  First result type: {type(r)}, len: {len(r) if isinstance(r, list) else "N/A"}')
                if isinstance(r, list) and r:
                    print(f'  First item keys: {list(r[0].keys())[:10]}')

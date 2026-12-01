import requests

SERVER_URL = "http://localhost:3001"

def get_task_results(task_id: str):
    """获取任务提取结果"""
    url = f"{SERVER_URL}/api/tasks/{task_id}"
    try:
        response = requests.get(url, timeout=10)
        if response.status_code == 200:
            data = response.json()
            if not data.get('success'):
                return None
            
            task_data = data.get('data', {})
            all_records = []
            
            comparison = task_data.get('comparison', {})
            
            # 1. 优先从 comparison.result.finalResult 获取
            if isinstance(comparison, dict) and 'result' in comparison:
                result_data = comparison['result']
                if isinstance(result_data, dict) and 'finalResult' in result_data:
                    final_result = result_data['finalResult']
                    if isinstance(final_result, list) and len(final_result) > 0:
                        all_records.extend(final_result)
            
            # 2. 从 comparison.final 获取
            if not all_records and isinstance(comparison, dict):
                final = comparison.get('final', [])
                if isinstance(final, list) and len(final) > 0:
                    all_records.extend(final)
            
            return all_records if all_records else None
        return None
    except Exception as e:
        print(f"  ⚠️ 获取结果异常: {e}")
        return None

# 测试已完成的任务
task_ids = [
    '3cd322ea-232a-4ae8-97f6-dd030d3b4dac',
    '7d4e813a-04e1-4012-8554-51b94aa79ba6',
]

for tid in task_ids:
    results = get_task_results(tid)
    if results:
        print(f"Task {tid[:8]}: 成功获取 {len(results)} 条记录")
        if results:
            print(f"  第一条记录 keys: {list(results[0].keys())[:10]}")
    else:
        print(f"Task {tid[:8]}: 未获取到记录")

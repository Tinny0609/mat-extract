
import requests
import json

SERVER_URL = "http://localhost:3001"

# 先获取文件列表
response = requests.get(f"{SERVER_URL}/api/files?limit=5")
print("文件列表状态:", response.status_code)
if response.status_code == 200:
    data = response.json()
    files = data.get('files', data) if isinstance(data, dict) else data
    if files and len(files) > 0:
        f = files[0]
        print(f"测试文件: {f.get('originalName') or f.get('id')}")
        print(f"文件ID: {f.get('id')}")
    else:
        print("没有文件")
        print("响应:", json.dumps(data, ensure_ascii=False)[:500])
else:
    print("错误:", response.text[:500])

# 获取模型配置
resp = requests.get(f"{SERVER_URL}/api/models")
print("\n模型配置:")
models = resp.json().get('models', [])
for m in models:
    print(f"  {m['name']}: {m['provider']} / {m['modelId']}")

"""
提交剩余文献：74个高相关 + 11,166个中相关
使用阈值0.4，覆盖所有中相关及以上文件
"""
import json
import os
import requests
import time
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor, as_completed
import threading

SERVER_URL = "http://localhost:3001"

# 目录到模板的映射
DIR_TEMPLATE_MAP = {
    "不锈钢": {
        "prompt_template_id": "abbbebe6-a8cb-4706-a015-944ce7460bf4",
        "field_config_id": "7d731723-77ef-46f4-b107-196f680c3b79",
        "model_a": "7ee3f7b1-98b2-41b8-b2ed-560ae79c815b",
        "model_b": "7072e7ac-abdc-48a4-b774-6e8d968666d2",
        "model_c": "65f50d58-6fe6-441d-bb5f-4735dab936c6",
        "std_type": "literature",
    },
    "压力容器": {
        "prompt_template_id": "76b8f9fe-49da-4642-b67d-ce5bee4d1720",
        "field_config_id": "425287e9-2e98-4a2d-851e-cb9bceff8d9e",
        "model_a": "7ee3f7b1-98b2-41b8-b2ed-560ae79c815b",
        "model_b": "7072e7ac-abdc-48a4-b774-6e8d968666d2",
        "model_c": "65f50d58-6fe6-441d-bb5f-4735dab936c6",
        "std_type": "literature",
    },
}

# 已处理文件集合
processed_files = set()

def load_processed_files():
    """从数据库加载已处理的文件名"""
    import sqlite3
    conn = sqlite3.connect(r'd:\TRAE\mat-extract\server\data\mat-extract.db')
    c = conn.cursor()
    c.execute("SELECT DISTINCT original_file_name FROM extraction_tasks WHERE original_file_name IS NOT NULL")
    for row in c.fetchall():
        processed_files.add(row[0])
    conn.close()
    print(f"已加载 {len(processed_files)} 个已处理文件名", flush=True)

def upload_file(file_path: Path) -> str:
    """上传文件，返回文件ID"""
    with open(file_path, 'rb') as f:
        files = {'file': (file_path.name, f)}
        resp = requests.post(f"{SERVER_URL}/api/files/upload", files=files, timeout=120)
    
    if resp.status_code in (200, 201):
        data = resp.json()
        if 'files' in data and data['files']:
            return data['files'][0]['id']
        elif 'data' in data and 'file' in data['data']:
            return data['data']['file']['id']
        elif 'id' in data:
            return data['id']
    
    raise Exception(f"上传失败: {resp.status_code} - {resp.text[:200]}")

def create_task(file_id: str, file_name: str, config: dict) -> str:
    """创建提取任务"""
    payload = {
        "name": file_name,
        "fileIds": [file_id],
        "modelAId": config["model_a"],
        "modelBId": config["model_b"],
        "modelCId": config["model_c"],
        "promptTemplateId": config["prompt_template_id"],
        "fieldConfigId": config["field_config_id"],
        "stdType": config["std_type"],
    }
    
    resp = requests.post(f"{SERVER_URL}/api/tasks/batch", json=payload, timeout=30)
    
    if resp.status_code in (200, 201):
        data = resp.json()
        task_ids = data.get('taskIds', [])
        if task_ids:
            return task_ids[0]
    
    raise Exception(f"创建任务失败: {resp.status_code} - {resp.text[:200]}")

def process_file(file_path: Path, config: dict) -> bool:
    """处理单个文件：上传 + 创建任务"""
    try:
        if file_path.name in processed_files:
            return False  # 跳过已处理
        
        file_id = upload_file(file_path)
        task_id = create_task(file_id, file_path.name, config)
        processed_files.add(file_path.name)
        return True
    except Exception as e:
        print(f"  [ERROR] {file_path.name[:50]}: {e}")
        return False

def main():
    # 加载筛选报告
    report_path = r'W:\数据\导出结果\筛选报告_20260710_225456.json'
    with open(report_path, 'r', encoding='utf-8') as f:
        items = json.load(f)
    
    # 加载已处理文件
    load_processed_files()
    
    # 筛选需要处理的文件（阈值0.4）
    threshold = 0.4
    to_process = []
    skipped_no_path = 0
    for item in items:
        score = item.get('final_score', 0)
        if score < threshold:
            continue
        
        file_path = item.get('file_path', '')
        if not file_path:
            skipped_no_path += 1
            continue
        
        file_name = os.path.basename(file_path)
        if file_name in processed_files:
            continue
        
        # 确定配置
        config = None
        for dir_key, dir_config in DIR_TEMPLATE_MAP.items():
            if dir_key in file_path:
                config = dir_config
                break
        if not config:
            config = DIR_TEMPLATE_MAP["不锈钢"]
        
        to_process.append((Path(file_path), config, score))
    
    print(f"\n=== 待处理文件 ===", flush=True)
    print(f"  阈值: {threshold}", flush=True)
    print(f"  待处理数量: {len(to_process)}", flush=True)
    print(f"  跳过(无路径): {skipped_no_path}", flush=True)
    
    high = sum(1 for _, _, s in to_process if s >= 0.7)
    medium = sum(1 for _, _, s in to_process if 0.4 <= s < 0.7)
    print(f"  高相关: {high}", flush=True)
    print(f"  中相关: {medium}", flush=True)
    
    if not to_process:
        print("  无需处理", flush=True)
        return
    
    # 使用线程池并行上传
    max_workers = 3
    success_count = 0
    fail_count = 0
    start_time = time.time()
    
    print(f"\n开始提交（{max_workers}线程并行）...", flush=True)
    
    with ThreadPoolExecutor(max_workers=max_workers) as executor:
        futures = {}
        for file_path, config, score in to_process:
            future = executor.submit(process_file, file_path, config)
            futures[future] = file_path.name
        
        for i, future in enumerate(as_completed(futures)):
            name = futures[future]
            try:
                result = future.result()
                if result:
                    success_count += 1
                else:
                    pass  # 跳过的
            except Exception as e:
                fail_count += 1
                print(f"  [FAIL] {name[:50]}: {e}")
            
            if (i + 1) % 100 == 0:
                elapsed = time.time() - start_time
                rate = (i + 1) / elapsed
                print(f"  进度: {i+1}/{len(to_process)} | 成功: {success_count} | 失败: {fail_count} | 速度: {rate:.1f}/s", flush=True)
    
    elapsed = time.time() - start_time
    print(f"\n=== 提交完成 ===", flush=True)
    print(f"  成功: {success_count}", flush=True)
    print(f"  失败: {fail_count}", flush=True)
    print(f"  耗时: {elapsed:.1f}s", flush=True)
    if success_count > 0:
        print(f"  速度: {success_count/elapsed:.1f}/s", flush=True)

if __name__ == '__main__':
    main()

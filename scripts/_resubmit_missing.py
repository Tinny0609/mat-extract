
"""
重新提交遗漏的文件：
- 从数据库 uploaded_files 中找出没有对应 extraction_tasks 的文件
- 批量创建提取任务
"""

import requests
import json
import sqlite3
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor, as_completed
import time

DB_PATH = r"d:\TRAE\mat-extract\server\data\mat-extract.db"
SERVER_URL = "http://localhost:3001"

# 目录模板映射
DIR_TEMPLATE_MAP = {
    "不锈钢": {
        "prompt_template_id": "ee79454f-167b-4f2d-accc-b7b496caad6d",
        "field_config_id": "2f7a1b8b-7c02-4ed5-8c2a-eb1bad1ae720",
        "std_type": "material",
    },
    "压力容器": {
        "prompt_template_id": "76b8f9fe-49da-4642-b67d-ce5bee4d1720",
        "field_config_id": "425287e9-2e98-4a2d-851e-cb9bceff8d9e",
        "std_type": "literature",
    },
}

DEFAULT_MODEL_A_ID = "7ee3f7b1-98b2-41b8-b2ed-560ae79c815b"
DEFAULT_MODEL_B_ID = "7ee3f7b1-98b2-41b8-b2ed-560ae79c815b"
DEFAULT_MODEL_C_ID = "7ee3f7b1-98b2-41b8-b2ed-560ae79c815b"


def get_missing_files():
    """获取没有提取任务的上传文件"""
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()
    
    cursor.execute("""
        SELECT f.id, f.original_name, f.file_path, f.ocr_status
        FROM uploaded_files f
        WHERE NOT EXISTS (
            SELECT 1 FROM extraction_tasks t WHERE t.file_id = f.id
        )
        ORDER BY f.created_at DESC
    """)
    
    files = [dict(row) for row in cursor.fetchall()]
    conn.close()
    return files


def determine_dir_type(file_path: str, original_name: str) -> str:
    """根据文件路径或名称判断目录类型"""
    if file_path:
        if "不锈钢" in file_path:
            return "不锈钢"
        if "压力容器" in file_path:
            return "压力容器"
    if original_name:
        # 根据文件名中的关键词猜测
        pass
    # 默认按压力容器处理
    return "压力容器"


def create_task(file_id: str, file_name: str, dir_type: str):
    """创建单个提取任务"""
    url = f"{SERVER_URL}/api/tasks/batch"
    config = DIR_TEMPLATE_MAP.get(dir_type, DIR_TEMPLATE_MAP["压力容器"])
    
    data = {
        'name': file_name,
        'fileIds': [file_id],
        'modelAId': DEFAULT_MODEL_A_ID,
        'modelBId': DEFAULT_MODEL_B_ID,
        'modelCId': DEFAULT_MODEL_C_ID,
        'fieldConfigId': config['field_config_id'],
        'promptTemplateId': config['prompt_template_id'],
        'stdType': config['std_type'],
    }
    
    try:
        response = requests.post(url, json=data, timeout=30)
        if response.status_code in (200, 201):
            resp_data = response.json()
            if resp_data.get('taskIds') and len(resp_data['taskIds']) > 0:
                return True, resp_data['taskIds'][0]
            return False, resp_data.get('error', '创建失败')
        else:
            return False, f"HTTP {response.status_code}: {response.text[:100]}"
    except Exception as e:
        return False, str(e)


def main():
    print("=== 重新提交遗漏文件 ===")
    
    missing_files = get_missing_files()
    print(f"找到 {len(missing_files)} 个没有提取任务的文件")
    
    if len(missing_files) == 0:
        print("没有遗漏的文件，退出")
        return
    
    # 先显示前10个
    print("\n前10个文件:")
    for f in missing_files[:10]:
        dir_type = determine_dir_type(f.get('file_path', ''), f.get('original_name', ''))
        print(f"  [{dir_type}] {f['original_name'][:60]} (OCR: {f['ocr_status']})")
    
    # 按目录类型统计
    type_counts = {}
    for f in missing_files:
        dt = determine_dir_type(f.get('file_path', ''), f.get('original_name', ''))
        type_counts[dt] = type_counts.get(dt, 0) + 1
    print(f"\n按目录类型统计: {type_counts}")
    
    # 询问是否继续
    confirm = input(f"\n是否提交这 {len(missing_files)} 个文件? (y/n): ")
    if confirm.lower() != 'y':
        print("已取消")
        return
    
    # 批量提交
    success_count = 0
    fail_count = 0
    
    print(f"\n开始提交...")
    start_time = time.time()
    
    for i, f in enumerate(missing_files):
        dir_type = determine_dir_type(f.get('file_path', ''), f.get('original_name', ''))
        success, result = create_task(f['id'], f['original_name'], dir_type)
        
        if success:
            success_count += 1
        else:
            fail_count += 1
            print(f"  ❌ {f['original_name'][:50]}: {result}")
        
        if (i + 1) % 50 == 0:
            elapsed = time.time() - start_time
            speed = (i + 1) / elapsed
            eta = (len(missing_files) - i - 1) / speed
            print(f"  进度: {i+1}/{len(missing_files)} ({(i+1)/len(missing_files)*100:.1f}%) - "
                  f"成功: {success_count}, 失败: {fail_count} - "
                  f"速度: {speed:.1f}/s - 预计剩余: {eta:.0f}s")
    
    elapsed = time.time() - start_time
    print(f"\n=== 提交完成 ===")
    print(f"成功: {success_count}")
    print(f"失败: {fail_count}")
    print(f"总耗时: {elapsed:.1f}s")


if __name__ == '__main__':
    main()

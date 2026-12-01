
"""
批量重新提交文件：
- 从数据库找出所有已上传但没有提取任务的文件
- 按目录类型选择模板，批量创建提取任务
"""

import requests
import json
import sqlite3
import time
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor, as_completed

DB_PATH = r"d:\TRAE\mat-extract\server\data\mat-extract.db"
SERVER_URL = "http://localhost:3001"

# 模型配置ID (都是豆包)
MODEL_A_ID = "7ee3f7b1-98b2-41b8-b2ed-560ae79c815b"
MODEL_B_ID = "7ee3f7b1-98b2-41b8-b2ed-560ae79c815b"
MODEL_C_ID = "7ee3f7b1-98b2-41b8-b2ed-560ae79c815b"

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


def get_missing_files(limit=None):
    """获取没有提取任务的上传文件"""
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()
    
    query = """
        SELECT f.id, f.file_name, f.file_path, f.file_size
        FROM uploaded_files f
        WHERE NOT EXISTS (
            SELECT 1 FROM extraction_tasks t WHERE t.file_id = f.id
        )
        ORDER BY f.created_at DESC
    """
    if limit:
        query += f" LIMIT {limit}"
    
    cursor.execute(query)
    files = [dict(row) for row in cursor.fetchall()]
    conn.close()
    return files


def determine_dir_type(file_path: str, file_name: str) -> str:
    """根据文件路径判断目录类型"""
    if not file_path:
        return "压力容器"  # 默认
    
    path_lower = file_path.lower()
    name_lower = file_name.lower()
    
    # 根据路径关键词判断
    if "不锈钢" in file_path or "stainless" in path_lower:
        return "不锈钢"
    if "压力容器" in file_path or "pressure" in path_lower or "vessel" in path_lower:
        return "压力容器"
    
    # 默认压力容器
    return "压力容器"


def create_task(file_id: str, file_name: str, dir_type: str):
    """创建单个提取任务"""
    url = f"{SERVER_URL}/api/tasks/batch"
    config = DIR_TEMPLATE_MAP.get(dir_type, DIR_TEMPLATE_MAP["压力容器"])
    
    data = {
        'name': file_name,
        'fileIds': [file_id],
        'modelAId': MODEL_A_ID,
        'modelBId': MODEL_B_ID,
        'modelCId': MODEL_C_ID,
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
    print("=" * 60)
    print("  批量重新提交遗漏文件")
    print("=" * 60)
    
    # 1. 获取遗漏文件
    print("\n📁 查找遗漏的文件...")
    missing_files = get_missing_files()
    print(f"找到 {len(missing_files)} 个没有提取任务的已上传文件")
    
    if len(missing_files) == 0:
        print("✅ 没有遗漏的文件！")
        return
    
    # 2. 按目录类型分类
    type_counts = {}
    for f in missing_files:
        dt = determine_dir_type(f.get('file_path', ''), f.get('file_name', ''))
        type_counts[dt] = type_counts.get(dt, 0) + 1
    
    print(f"\n按目录类型统计:")
    for dtype, count in type_counts.items():
        print(f"  {dtype}: {count} 个")
    
    # 3. 显示前10个
    print(f"\n前10个文件:")
    for i, f in enumerate(missing_files[:10]):
        dt = determine_dir_type(f.get('file_path', ''), f.get('file_name', ''))
        size_mb = f.get('file_size', 0) / (1024*1024)
        print(f"  {i+1}. [{dt}] {f['file_name'][:50]} ({size_mb:.1f}MB)")
    
    if len(missing_files) > 10:
        print(f"  ... 还有 {len(missing_files) - 10} 个")
    
    # 4. 确认提交
    print(f"\n⚠️  准备提交 {len(missing_files)} 个文件")
    print("   模型: 豆包 (Model A + Model B)")
    print("   注意: 豆包模型速度较慢，预计每个文件需要几分钟")
    
    confirm = input("\n确认提交? (y/N): ").strip().lower()
    if confirm != 'y':
        print("已取消")
        return
    
    # 5. 批量提交
    print(f"\n🚀 开始提交...")
    success_count = 0
    fail_count = 0
    start_time = time.time()
    
    # 用5并发提交
    with ThreadPoolExecutor(max_workers=5) as executor:
        futures = {}
        for f in missing_files:
            dt = determine_dir_type(f.get('file_path', ''), f.get('file_name', ''))
            future = executor.submit(create_task, f['id'], f['file_name'], dt)
            futures[future] = f
        
        for i, future in enumerate(as_completed(futures), 1):
            f = futures[future]
            try:
                success, result = future.result()
                if success:
                    success_count += 1
                else:
                    fail_count += 1
                    if fail_count <= 10:
                        print(f"  ❌ {f['file_name'][:40]}: {result}")
            except Exception as e:
                fail_count += 1
                print(f"  ❌ 异常 {f['file_name'][:40]}: {e}")
            
            if i % 50 == 0 or i == len(missing_files):
                elapsed = time.time() - start_time
                speed = i / elapsed if elapsed > 0 else 0
                print(f"  进度: {i}/{len(missing_files)} ({i/len(missing_files)*100:.1f}%) | "
                      f"成功: {success_count} | 失败: {fail_count} | "
                      f"速度: {speed*60:.0f}个/分钟")
    
    elapsed = time.time() - start_time
    print(f"\n✅ 提交完成！")
    print(f"  成功: {success_count} 个")
    print(f"  失败: {fail_count} 个")
    print(f"  耗时: {int(elapsed // 60)}分{int(elapsed % 60)}秒")
    
    # 检查当前任务队列
    try:
        resp = requests.get(f"{SERVER_URL}/api/tasks?status=pending&limit=1")
        print(f"\n📊 当前任务队列:")
        # 简单统计一下
        total = requests.get(f"{SERVER_URL}/api/tasks?limit=1").headers.get('x-total-count', 'unknown')
        print(f"  任务总数: 请查看前端")
    except:
        pass


if __name__ == '__main__':
    main()

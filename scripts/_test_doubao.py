
"""
测试豆包模型提取 - 提交一个小文件并等待结果
"""

import requests
import json
import time
import sys

SERVER_URL = "http://localhost:3001"
MODEL_A_ID = "7ee3f7b1-98b2-41b8-b2ed-560ae79c815b"  # 豆包 (Model A)
MODEL_B_ID = "7ee3f7b1-98b2-41b8-b2ed-560ae79c815b"  # 也用豆包
MODEL_C_ID = "7ee3f7b1-98b2-41b8-b2ed-560ae79c815b"

# 用压力容器模板
PROMPT_TEMPLATE_ID = "76b8f9fe-49da-4642-b67d-ce5bee4d1720"
FIELD_CONFIG_ID = "425287e9-2e98-4a2d-851e-cb9bceff8d9e"
STD_TYPE = "literature"

TEST_FILE = r"W:\数据\文献\压力容器\2024\石油化工304L不锈钢压力容器腐蚀机理研究.pdf"


def upload_file(file_path: str):
    """上传文件"""
    url = f"{SERVER_URL}/api/files/upload"
    filename = file_path.split('\\')[-1]
    
    with open(file_path, 'rb') as f:
        files = {'file': (filename, f, 'application/pdf')}
        response = requests.post(url, files=files, timeout=120)
    
    if response.status_code in (200, 201):
        data = response.json()
        files_list = data.get('files') or data.get('data', {}).get('files') or []
        if files_list:
            return files_list[0]
    print(f"上传失败: HTTP {response.status_code} - {response.text[:200]}")
    return None


def create_task(file_id: str, file_name: str):
    """创建提取任务"""
    url = f"{SERVER_URL}/api/tasks/batch"
    data = {
        'name': file_name,
        'fileIds': [file_id],
        'modelAId': MODEL_A_ID,
        'modelBId': MODEL_B_ID,
        'modelCId': MODEL_C_ID,
        'fieldConfigId': FIELD_CONFIG_ID,
        'promptTemplateId': PROMPT_TEMPLATE_ID,
        'stdType': STD_TYPE,
    }
    
    response = requests.post(url, json=data, timeout=30)
    if response.status_code in (200, 201):
        resp = response.json()
        if resp.get('taskIds'):
            return resp['taskIds'][0]
    print(f"创建任务失败: HTTP {response.status_code} - {response.text[:200]}")
    return None


def get_task_status(task_id: str):
    """获取任务状态"""
    url = f"{SERVER_URL}/api/tasks/{task_id}"
    response = requests.get(url, timeout=10)
    if response.status_code == 200:
        return response.json()
    return None


def get_task_records(task_id: str):
    """获取任务的材料记录"""
    url = f"{SERVER_URL}/api/tasks/{task_id}/records"
    response = requests.get(url, timeout=10)
    if response.status_code == 200:
        return response.json()
    return None


def main():
    print("=== 测试豆包模型提取 ===\n")
    
    import os
    if not os.path.exists(TEST_FILE):
        print(f"测试文件不存在: {TEST_FILE}")
        # 找一个存在的文件
        import glob
        pdfs = glob.glob(r"W:\数据\文献\压力容器\*.pdf")[:5]
        if pdfs:
            print(f"找到其他文件: {pdfs[0]}")
        return
    
    # 1. 上传文件
    print("1. 上传文件...")
    file_info = upload_file(TEST_FILE)
    if not file_info:
        print("上传失败，退出")
        return
    
    file_id = file_info.get('id')
    file_name = file_info.get('fileName') or file_info.get('file_name') or 'test.pdf'
    print(f"   上传成功: {file_name} (ID: {file_id[:8]}...)")
    
    # 2. 创建任务
    print("\n2. 创建提取任务...")
    task_id = create_task(file_id, file_name)
    if not task_id:
        print("创建任务失败，退出")
        return
    print(f"   任务ID: {task_id}")
    
    # 3. 等待任务完成
    print("\n3. 等待任务完成...")
    max_wait = 300  # 最多等5分钟
    start = time.time()
    
    while time.time() - start < max_wait:
        status = get_task_status(task_id)
        if not status:
            print("   获取状态失败，重试...")
            time.sleep(5)
            continue
        
        task = status.get('task') or status
        task_status = task.get('status', 'unknown')
        print(f"   状态: {task_status} (已等 {int(time.time()-start)}s)")
        
        if task_status == 'done':
            print("\n✅ 任务完成！")
            
            # 获取记录
            records = get_task_records(task_id)
            record_list = records.get('records') or records.get('data') or []
            print(f"   提取到 {len(record_list)} 条材料记录")
            
            if record_list:
                print("\n   第一条记录预览:")
                first = record_list[0]
                for k, v in first.items():
                    if v and str(v).strip():
                        print(f"     {k}: {str(v)[:80]}")
            return
        
        if task_status == 'error':
            err = task.get('errorMessage') or task.get('error_message') or '未知错误'
            print(f"\n❌ 任务失败: {err}")
            return
        
        time.sleep(10)
    
    print(f"\n⏰ 超时（{max_wait}s），任务还在处理中")


if __name__ == '__main__':
    main()

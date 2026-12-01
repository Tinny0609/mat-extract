"""
检查并提交遗漏的高相关文件
- 读取已提交文件名列表
- 扫描高相关文件
- 找出未提交的文件
- 批量提交
"""

import json
import os
import sys
from pathlib import Path
from typing import List, Tuple, Dict, Optional
import requests
import time
from concurrent.futures import ThreadPoolExecutor, as_completed

# 配置
INPUT_DIRS = [
    Path(r"W:\数据\文献\不锈钢"),
    Path(r"W:\数据\文献\压力容器"),
]
SUBMITTED_NAMES_FILE = Path(r"W:\数据\导出结果\_已提交文件名列表.json")
SERVER_URL = "http://localhost:3001"
SCREENING_THRESHOLD = 0.7

# 三级关键词体系
STRONG_KEYWORDS = [
    '化学成分', '力学性能', '金相组织', '热处理', '耐腐蚀性',
    '拉伸试验', '冲击试验', '硬度', '疲劳', '蠕变',
    '焊接性', '工艺性能', '显微组织', '析出相', '晶粒度',
    '碳化物', '硫化物', '氧化物', '夹杂物', '偏析',
    '固溶处理', '时效处理', '退火', '淬火', '回火',
    '正火', '调质', '形变', '再结晶', '位错',
    '扩散', '相变', '马氏体', '奥氏体', '铁素体',
    '珠光体', '贝氏体', '索氏体', '屈氏体',
]

WEAK_KEYWORDS = [
    '不锈钢', '合金钢', '碳钢', '耐热钢', '低温钢',
    '压力容器用钢', '管线钢', '船体钢', '桥梁钢', '建筑用钢',
    '304', '316', '310', '321', '347', '2205', '2507',
    '904L', '254SMO', 'AL-6XN', 'Inconel', 'Hastelloy',
    'Monel', 'Incoloy', 'GH', 'GH4169', 'GH3536',
    'Q235', 'Q345', 'Q355', '16MnR', '15CrMo', '12Cr1MoV',
    'F91', 'P91', 'F92', 'P92', 'SA106', 'SA516',
]

NEGATIVE_KEYWORDS = [
    '价格', '市场', '行情', '营销', '销售', '采购',
    '招标', '投标', '合同', '报价', '成本', '利润',
    '管理', '制度', '流程', '规范', '标准解读',
    '政策', '法规', '规划', '战略', '发展趋势',
    '市场分析', '行业报告', '应用前景', '综述', '评论',
]

# 目录模板映射
DIR_TEMPLATE_MAP = {
    "不锈钢": {
        "prompt_template_id": "ee79454f-167b-4f2d-accc-b7b496caad6d",
        "field_config_id": "2f7a1b8b-7c02-4ed5-8c2a-eb1bad1ae720",
        "std_type": "material",
        "description": "不锈钢文献 - 材料标准数据提取",
    },
    "压力容器": {
        "prompt_template_id": "76b8f9fe-49da-4642-b67d-ce5bee4d1720",
        "field_config_id": "425287e9-2e98-4a2d-851e-cb9bceff8d9e",
        "std_type": "literature",
        "description": "压力容器文献 - 文献数据提取",
    },
}

DEFAULT_MODEL_A_ID = "7ee3f7b1-98b2-41b8-b2ed-560ae79c815b"
DEFAULT_MODEL_B_ID = "7ee3f7b1-98b2-41b8-b2ed-560ae79c815b"
DEFAULT_MODEL_C_ID = "7ee3f7b1-98b2-41b8-b2ed-560ae79c815b"


def calculate_relevance_score(file_path: Path) -> float:
    """计算文件名相关性得分（0-1）"""
    name = file_path.stem.lower()
    score = 0.0
    
    # 强相关关键词（每个+0.3）
    for kw in STRONG_KEYWORDS:
        if kw.lower() in name:
            score += 0.3
    
    # 弱相关关键词（每个+0.1）
    for kw in WEAK_KEYWORDS:
        if kw.lower() in name:
            score += 0.1
    
    # 负向关键词（每个-0.5）
    for kw in NEGATIVE_KEYWORDS:
        if kw.lower() in name:
            score -= 0.5
    
    # 归一化到0-1
    return max(0.0, min(1.0, score))


def scan_high_relevance_files() -> List[Tuple[Path, float, str]]:
    """扫描高相关文件并返回（路径、得分、目录类型）"""
    files = []
    
    for input_dir in INPUT_DIRS:
        if not input_dir.exists():
            continue
        
        dir_type = input_dir.name
        config = DIR_TEMPLATE_MAP.get(dir_type, DIR_TEMPLATE_MAP["压力容器"])
        
        for root, dirs, filenames in os.walk(input_dir):
            for fname in filenames:
                if fname.lower().endswith('.pdf'):
                    fpath = Path(root) / fname
                    score = calculate_relevance_score(fpath)
                    if score >= SCREENING_THRESHOLD:
                        files.append((fpath, score, dir_type))
    
    return files


def load_submitted_names() -> set:
    """加载已提交的文件名集合"""
    try:
        if SUBMITTED_NAMES_FILE.exists():
            with open(SUBMITTED_NAMES_FILE, 'r', encoding='utf-8') as f:
                names = json.load(f)
                return set(names)
    except Exception as e:
        print(f"⚠️ 加载已提交文件名失败: {e}")
    return set()


def upload_file(file_path: Path) -> Optional[Dict]:
    """上传文件到服务器"""
    url = f"{SERVER_URL}/api/files/upload"
    try:
        with open(file_path, 'rb') as f:
            files = {'file': (file_path.name, f, 'application/pdf')}
            response = requests.post(url, files=files, timeout=60)
            if response.status_code in (200, 201):
                data = response.json()
                if data.get('success'):
                    # 兼容两种返回格式
                    files_list = data.get('files') or data.get('data', {}).get('files') or []
                    if files_list and len(files_list) > 0:
                        return files_list[0]
                    file_obj = data.get('data', {}).get('file')
                    if file_obj:
                        return file_obj
    except Exception as e:
        print(f"  ⚠️ 上传失败 {file_path.name}: {e}")
    return None


def create_task(file_id: str, file_name: str, config: Dict) -> Optional[str]:
    """创建提取任务"""
    url = f"{SERVER_URL}/api/tasks/batch"
    try:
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
        response = requests.post(url, json=data, timeout=30)
        if response.status_code in (200, 201):
            resp_data = response.json()
            if resp_data.get('taskIds') and len(resp_data['taskIds']) > 0:
                return resp_data['taskIds'][0]
            else:
                print(f"  ❌ 创建任务失败: {resp_data.get('error', resp_data.get('message', '未知错误'))}")
                return None
        else:
            print(f"  ❌ 创建任务失败 {file_name}: HTTP {response.status_code} - {response.text[:200]}")
            return None
    except Exception as e:
        print(f"  ❌ 创建任务异常 {file_name}: {e}")
    return None


def submit_one_file(file_info: Tuple[Path, float, str]) -> bool:
    """提交一个文件，成功返回True"""
    file_path, score, dir_type = file_info
    config = DIR_TEMPLATE_MAP.get(dir_type, DIR_TEMPLATE_MAP["压力容器"])
    
    # 上传
    file_info_resp = upload_file(file_path)
    if not file_info_resp:
        return False
    
    file_id = file_info_resp.get('id')
    if not file_id:
        return False
    
    # 创建任务
    task_id = create_task(file_id, file_path.name, config)
    return task_id is not None


def main():
    print("=" * 60)
    print("  检查并提交遗漏的高相关文件")
    print("=" * 60)
    
    # 1. 扫描高相关文件
    print("\n📁 扫描高相关文件...")
    high_relevance_files = scan_high_relevance_files()
    print(f"高相关文件总数: {len(high_relevance_files)} (得分 >= {SCREENING_THRESHOLD})")
    
    # 2. 加载已提交文件名
    print("\n📋 加载已提交文件列表...")
    submitted_names = load_submitted_names()
    print(f"已提交文件名数: {len(submitted_names)}")
    
    # 3. 找出未提交的文件
    print("\n🔍 找出未提交的文件...")
    pending_files = []
    for fpath, score, dir_type in high_relevance_files:
        if fpath.name not in submitted_names:
            pending_files.append((fpath, score, dir_type))
    
    print(f"未提交文件数: {len(pending_files)}")
    
    if len(pending_files) == 0:
        print("\n✅ 所有高相关文件都已提交！")
        return
    
    # 列出前20个
    print("\n前20个未提交文件:")
    for i, (fpath, score, dir_type) in enumerate(pending_files[:20]):
        print(f"  {i+1}. [{dir_type}] {fpath.name} (得分: {score:.2f})")
    
    if len(pending_files) > 20:
        print(f"  ... 还有 {len(pending_files) - 20} 个")
    
    # 4. 提交未提交的文件
    print(f"\n🚀 开始提交 {len(pending_files)} 个文件...")
    print("并发数: 5")
    
    success_count = 0
    fail_count = 0
    start_time = time.time()
    
    with ThreadPoolExecutor(max_workers=5) as executor:
        futures = {executor.submit(submit_one_file, f): f for f in pending_files}
        
        for i, future in enumerate(as_completed(futures), 1):
            file_info = futures[future]
            try:
                success = future.result()
                if success:
                    success_count += 1
                else:
                    fail_count += 1
            except Exception as e:
                fail_count += 1
                print(f"  ❌ 异常 {file_info[0].name}: {e}")
            
            if i % 10 == 0 or i == len(pending_files):
                elapsed = time.time() - start_time
                speed = i / elapsed if elapsed > 0 else 0
                print(f"  进度: {i}/{len(pending_files)} | 成功: {success_count} | 失败: {fail_count} | 速度: {speed:.1f}个/分钟")
    
    elapsed = time.time() - start_time
    print(f"\n✅ 提交完成！")
    print(f"  成功: {success_count} 个")
    print(f"  失败: {fail_count} 个")
    print(f"  耗时: {int(elapsed // 60)}分{int(elapsed % 60)}秒")


if __name__ == '__main__':
    main()

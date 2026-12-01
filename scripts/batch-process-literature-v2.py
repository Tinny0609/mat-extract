#!/usr/bin/env python3
"""
批量文献自动处理脚本（增强版 v2 - 带筛选机制）

功能：
1. 文件名关键词预筛选（快速排除明显不相关文献）
2. 文件内容关键词二次筛选（基于OCR文本判断相关性）
3. 提取结果有效性筛选（基于模型输出判断是否有材料数据）
4. 支持人工审核模式（生成待审核列表）
5. 按子目录自动选择提示词模板和字段配置
6. 断点续传 + 统一Excel导出

用法示例：
    # 只运行筛选，生成候选列表（不处理）
    python batch-process-literature-v2.py --screening-only

    # 自动筛选并处理（置信度>0.7的直接处理，其他跳过）
    python batch-process-literature-v2.py --auto-screen --threshold 0.7

    # 处理已审核通过的列表
    python batch-process-literature-v2.py --use-approved-list approved.json

    # 全量处理（不筛选，兼容旧模式）
    python batch-process-literature-v2.py --no-screening
"""

import os
import sys
import re
import time
import json
import argparse
import requests
from pathlib import Path
from typing import List, Dict, Tuple, Optional, Set
from datetime import datetime
from concurrent.futures import ThreadPoolExecutor, as_completed
import threading

# ========== 配置参数 ==========
SERVER_URL = "http://localhost:3001"
OUTPUT_DIR_DEFAULT = "W:\\数据\\导出结果"

# 目录到模板的映射配置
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

# 模型配置ID
DEFAULT_MODEL_A_ID = "7ee3f7b1-98b2-41b8-b2ed-560ae79c815b"
DEFAULT_MODEL_B_ID = "7ee3f7b1-98b2-41b8-b2ed-560ae79c815b"
DEFAULT_MODEL_C_ID = "7ee3f7b1-98b2-41b8-b2ed-560ae79c815b"

SUPPORTED_EXTENSIONS = {'.pdf', '.png', '.jpg', '.jpeg', '.tiff', '.tif', '.md', '.txt', '.docx', '.zip'}

# ========== 筛选关键词配置 ==========

# 强相关关键词（出现即大概率相关）
STRONG_POSITIVE_KEYWORDS = [
    # 材料类型
    '不锈钢', '合金', '碳钢', '低合金钢', '高强钢', '管线钢', '奥氏体', '铁素体', 
    '马氏体', '双相钢', '耐热钢', '耐蚀钢', '工具钢', '轴承钢', '模具钢',
    '镍基合金', '钛合金', '铝合金', '铜合金', '钴合金',
    # 性能指标
    '抗拉强度', '屈服强度', '延伸率', '冲击韧性', '断裂韧性', '硬度', '疲劳',
    '蠕变', '应力腐蚀', '晶间腐蚀', '点蚀', '氢脆', '磨损',
    'tensile', 'yield strength', 'elongation', 'impact', 'fracture toughness',
    'fatigue', 'creep', 'corrosion', 'hydrogen embrittlement',
    # 工艺
    '焊接', '热处理', '正火', '淬火', '回火', '退火', '固溶', '时效',
    '轧制', '锻造', '铸造', '激光', '增材制造', '3D打印',
    'welding', 'heat treatment', 'normalizing', 'quenching', 'tempering',
    # 成分/组织
    '化学成分', '显微组织', '晶粒度', '相组成', '夹杂物', '析出相',
    'chemical composition', 'microstructure', 'grain size', 'phase',
    # 测试
    '拉伸试验', '冲击试验', '弯曲试验', '硬度测试', '金相分析',
    'tensile test', 'impact test', 'bend test', 'hardness test',
]

# 弱相关关键词（出现增加相关性，但单独不足）
WEAK_POSITIVE_KEYWORDS = [
    '材料', '金属', '钢材', '板材', '管材', '棒材', '线材',
    '力学性能', '物理性能', '工艺性能', '使用性能',
    '材料科学', '材料工程', '材料研究',
    '失效分析', '断裂分析', '腐蚀行为',
    'microstructure', 'mechanical properties', 'material',
    'steel', 'metal', 'specimen', 'sample',
]

# 负向关键词（出现即大概率不相关）
NEGATIVE_KEYWORDS = [
    # 商业/市场
    '新品推荐', '产品推荐', '市场推广', '营销策略', '销售价格', '市场调研',
    'advertisement', 'marketing', 'sales', 'price list', 'catalog',
    # 新闻/会议
    '新闻报道', '会议通知', '会议纪要', '活动报道', '培训通知',
    'news', 'conference', 'meeting minutes', 'event',
    # 政策/法规（纯文本类）
    '政策解读', '法规汇编', '标准汇编', '公告',
    'policy interpretation', 'regulation collection',
    # 其他
    '招聘', '求职', '简历', '招聘启事',
    'job posting', 'recruitment', 'CV',
    '菜谱', '食谱', '烹饪', '美食',
    'cooking', 'recipe', 'food',
]

# 材料牌号正则（出现即强相关）
GRADE_PATTERNS = [
    r'\bQ\d{3,4}\w?\b',           # Q345, Q345R
    r'\b\d{2,3}\w{1,3}\b',        # 304, 316L, 2205
    r'\b[A-Z]\d{2,3}\w{1,3}\b',   # X52, X70, X80
    r'\bSA[-]?\d{2,3}\b',          # SA-516
    r'\bAPI\s*5L\b',               # API 5L
    r'\bASTM\s*[A-Z]\d+\b',       # ASTM A36
    r'\bGB[/]?T?\s*\d+\b',        # GB/T 699
    r'\b15CrMoR\b', r'\b12Cr1MoV\b', r'\b1Cr18Ni9Ti\b',
    r'\b06Cr19Ni10\b', r'\b022Cr17Ni12Mo2\b',
]


def calculate_relevance_score(file_name: str) -> Tuple[float, List[str], List[str]]:
    """
    计算文件与材料数据的相关性得分
    
    返回: (得分0-1, 匹配到的正向关键词, 匹配到的负向关键词)
    """
    text = file_name.lower()
    matched_positive = []
    matched_negative = []
    score = 0.0
    
    # 1. 强相关关键词匹配 (+0.3 每个)
    for kw in STRONG_POSITIVE_KEYWORDS:
        if kw.lower() in text:
            score += 0.3
            matched_positive.append(kw)
    
    # 2. 弱相关关键词匹配 (+0.1 每个)
    for kw in WEAK_POSITIVE_KEYWORDS:
        if kw.lower() in text:
            score += 0.1
            matched_positive.append(kw)
    
    # 3. 材料牌号匹配 (+0.5 每个)
    for pattern in GRADE_PATTERNS:
        if re.search(pattern, file_name, re.IGNORECASE):
            score += 0.5
            matched_positive.append(f"牌号匹配: {pattern}")
    
    # 4. 负向关键词匹配 (-0.5 每个)
    for kw in NEGATIVE_KEYWORDS:
        if kw.lower() in text:
            score -= 0.5
            matched_negative.append(kw)
    
    # 5. 归一化到 0-1
    score = max(0.0, min(1.0, score))
    
    return score, matched_positive, matched_negative


def quick_content_screen(file_path: Path, max_pages: int = 2) -> Tuple[float, str]:
    """
    快速内容筛选：提取PDF前几页文本，判断相关性
    
    返回: (得分, 提取的文本片段)
    """
    try:
        # 尝试使用PyPDF2或pdfplumber提取文本
        text = ""
        ext = file_path.suffix.lower()
        
        if ext == '.pdf':
            try:
                import fitz  # PyMuPDF
                doc = fitz.open(str(file_path))
                for page_num in range(min(max_pages, len(doc))):
                    text += doc[page_num].get_text()[:2000]  # 每页前2000字符
                doc.close()
            except ImportError:
                try:
                    import PyPDF2
                    with open(file_path, 'rb') as f:
                        reader = PyPDF2.PdfReader(f)
                        for page_num in range(min(max_pages, len(reader.pages))):
                            text += reader.pages[page_num].extract_text()[:2000]
                except ImportError:
                    return 0.0, ""
        elif ext in ['.txt', '.md']:
            with open(file_path, 'r', encoding='utf-8', errors='ignore') as f:
                text = f.read(10000)
        
        if not text:
            return 0.0, ""
        
        text_lower = text.lower()
        score = 0.0
        
        # 检查文本中的关键词
        for kw in STRONG_POSITIVE_KEYWORDS:
            if kw.lower() in text_lower:
                score += 0.2
        
        for kw in WEAK_POSITIVE_KEYWORDS:
            if kw.lower() in text_lower:
                score += 0.05
        
        for pattern in GRADE_PATTERNS:
            if re.search(pattern, text, re.IGNORECASE):
                score += 0.3
        
        for kw in NEGATIVE_KEYWORDS:
            if kw.lower() in text_lower:
                score -= 0.3
        
        score = max(0.0, min(1.0, score))
        
        # 返回文本前500字符作为预览
        preview = text[:500].replace('\n', ' ').strip()
        return score, preview
        
    except Exception as e:
        return 0.0, f"读取失败: {e}"


class ScreeningReport:
    """筛选报告生成器"""
    
    def __init__(self, output_dir: Path):
        self.output_dir = output_dir
        self.output_dir.mkdir(parents=True, exist_ok=True)
        self.items: List[Dict] = []
    
    def add(self, file_path: str, file_name: str, dir_type: str, 
            filename_score: float, content_score: Optional[float],
            matched_pos: List[str], matched_neg: List[str],
            preview: Optional[str] = None):
        self.items.append({
            'file_path': file_path,
            'file_name': file_name,
            'dir_type': dir_type,
            'filename_score': round(filename_score, 3),
            'content_score': round(content_score, 3) if content_score is not None else None,
            'final_score': round(max(filename_score, content_score or 0), 3),
            'matched_positive': matched_pos,
            'matched_negative': matched_neg,
            'preview': preview,
            'approved': None,  # 待审核
        })
    
    def export(self):
        """导出筛选报告为JSON和HTML"""
        # JSON报告
        json_path = self.output_dir / f"筛选报告_{datetime.now().strftime('%Y%m%d_%H%M%S')}.json"
        with open(json_path, 'w', encoding='utf-8') as f:
            json.dump(self.items, f, ensure_ascii=False, indent=2)
        
        # 统计
        high = sum(1 for x in self.items if x['final_score'] >= 0.7)
        medium = sum(1 for x in self.items if 0.4 <= x['final_score'] < 0.7)
        low = sum(1 for x in self.items if x['final_score'] < 0.4)
        
        print(f"\n📊 筛选报告已生成: {json_path}")
        print(f"  高相关(>=0.7): {high} 个")
        print(f"  中相关(0.4-0.7): {medium} 个")
        print(f"  低相关(<0.4): {low} 个")
        
        return json_path
    
    def export_approved_list(self, threshold: float = 0.7) -> Path:
        """导出通过筛选的文件列表"""
        approved = [x for x in self.items if x['final_score'] >= threshold]
        path = self.output_dir / f"已审核列表_阈值{threshold}_{datetime.now().strftime('%Y%m%d_%H%M%S')}.json"
        with open(path, 'w', encoding='utf-8') as f:
            json.dump(approved, f, ensure_ascii=False, indent=2)
        print(f"  已导出通过列表({len(approved)}个): {path}")
        return path


class BatchLiteratureProcessor:
    def __init__(self, 
                 input_dirs: List[str],
                 output_dir: str,
                 batch_size: int = 5,
                 test_mode: bool = False,
                 test_count: int = 2,
                 resume: bool = True,
                 # 筛选相关参数
                 enable_screening: bool = True,
                 screening_mode: str = 'filename',  # 'filename', 'content', 'both'
                 auto_threshold: float = 0.0,  # >0 时自动处理高于阈值的
                 approved_list_path: Optional[str] = None,
                 screening_only: bool = False,
                 ):
        self.input_dirs = [Path(d) for d in input_dirs]
        self.output_dir = Path(output_dir)
        self.batch_size = batch_size
        self.test_mode = test_mode
        self.test_count = test_count
        self.resume = resume
        
        # 筛选参数
        self.enable_screening = enable_screening
        self.screening_mode = screening_mode
        self.auto_threshold = auto_threshold
        self.approved_list_path = approved_list_path
        self.screening_only = screening_only
        
        self.session = requests.Session()
        self.session.timeout = 180
        
        self.output_dir.mkdir(parents=True, exist_ok=True)
        
        # 进度文件
        self.progress_file = self.output_dir / "处理进度.json"
        self.processed_files: Set[str] = set()
        
        if self.resume and self.progress_file.exists():
            self._load_progress()
        
        self.stats = {
            'start_time': time.time(),
            'total_files': 0,
            'screening_passed': 0,
            'screening_rejected': 0,
            'skipped_files': 0,
            'uploaded_files': 0,
            'created_tasks': 0,
            'completed_tasks': 0,
            'failed_tasks': 0,
            'exported_tasks': 0,
        }
        
        self.all_results: List[Dict] = []
        self.lock = threading.Lock()
        self.task_records: List[Dict] = []
        
        # 筛选报告
        self.screening_report: Optional[ScreeningReport] = None

    def _load_progress(self):
        try:
            with open(self.progress_file, 'r', encoding='utf-8') as f:
                data = json.load(f)
                self.processed_files = set(data.get('processed_files', []))
                self.task_records = data.get('task_records', [])
                print(f"📋 已加载进度，已处理 {len(self.processed_files)} 个文件")
        except Exception as e:
            print(f"⚠️ 加载进度文件失败: {e}")
            self.processed_files = set()

    def _save_progress(self):
        try:
            data = {
                'processed_files': list(self.processed_files),
                'task_records': self.task_records,
                'last_update': datetime.now().isoformat(),
                'stats': self.stats,
            }
            with open(self.progress_file, 'w', encoding='utf-8') as f:
                json.dump(data, f, ensure_ascii=False, indent=2)
        except Exception as e:
            print(f"⚠️ 保存进度失败: {e}")

    def _get_dir_config(self, file_path: Path) -> Dict:
        path_parts = [p.lower() for p in file_path.parts]
        for part in reversed(path_parts[:-1]):
            for dir_name, config in DIR_TEMPLATE_MAP.items():
                if dir_name.lower() == part:
                    return config
        path_str = str(file_path.parent).lower()
        for dir_name, config in DIR_TEMPLATE_MAP.items():
            if dir_name.lower() in path_str:
                return config
        return DIR_TEMPLATE_MAP["压力容器"]

    def scan_and_screen_files(self) -> List[Tuple[Path, Dict, float]]:
        """扫描文件并进行筛选，返回通过筛选的文件列表"""
        print("\n📁 扫描文件...")
        
        # 1. 扫描所有文件
        all_files = []
        for input_dir in self.input_dirs:
            if not input_dir.exists():
                print(f"⚠️ 目录不存在: {input_dir}")
                continue
            for root, dirs, filenames in os.walk(input_dir):
                for filename in filenames:
                    ext = os.path.splitext(filename)[1].lower()
                    if ext in SUPPORTED_EXTENSIONS:
                        file_path = Path(root) / filename
                        config = self._get_dir_config(file_path)
                        all_files.append((file_path, config))
        
        # 去重
        seen = set()
        unique_files = []
        for fp, cfg in all_files:
            abs_path = str(fp.resolve())
            if abs_path not in seen:
                seen.add(abs_path)
                unique_files.append((fp, cfg))
        
        self.stats['total_files'] = len(unique_files)
        print(f"  共扫描到 {len(unique_files)} 个文件")
        
        # 2. 如果提供了已审核列表，直接使用
        if self.approved_list_path and Path(self.approved_list_path).exists():
            print(f"\n📋 加载已审核列表: {self.approved_list_path}")
            with open(self.approved_list_path, 'r', encoding='utf-8') as f:
                approved = json.load(f)
            approved_paths = {item['file_path'] for item in approved}
            filtered = [(fp, cfg) for fp, cfg in unique_files if str(fp.resolve()) in approved_paths]
            print(f"  从列表中匹配到 {len(filtered)} 个文件")
            return [(fp, cfg, 1.0) for fp, cfg in filtered]
        
        # 3. 如果不启用筛选，返回所有文件
        if not self.enable_screening:
            return [(fp, cfg, 1.0) for fp, cfg in unique_files]
        
        # 4. 执行筛选
        print(f"\n🔍 开始筛选（模式: {self.screening_mode}）...")
        self.screening_report = ScreeningReport(self.output_dir)
        
        passed_files = []
        
        for idx, (file_path, config) in enumerate(unique_files, 1):
            abs_path = str(file_path.resolve())
            dir_type = config.get('description', '未知').split(' - ')[0]
            
            # 文件名筛选
            filename_score, matched_pos, matched_neg = calculate_relevance_score(file_path.name)
            
            # 内容筛选（如果需要）
            content_score = None
            preview = None
            if self.screening_mode in ('content', 'both') and filename_score >= 0.3:
                content_score, preview = quick_content_screen(file_path)
                # 合并得分（内容筛选权重更高）
                if self.screening_mode == 'both':
                    final_score = max(filename_score, content_score * 0.8 + filename_score * 0.2)
                else:
                    final_score = content_score
            else:
                final_score = filename_score
            
            # 添加到报告
            self.screening_report.add(
                abs_path, file_path.name, dir_type,
                filename_score, content_score,
                matched_pos, matched_neg, preview
            )
            
            # 判断是否通过
            if final_score >= self.auto_threshold:
                passed_files.append((file_path, config, final_score))
                self.stats['screening_passed'] += 1
            else:
                self.stats['screening_rejected'] += 1
            
            if idx % 100 == 0:
                print(f"  已筛选 {idx}/{len(unique_files)} 个文件...")
        
        # 导出筛选报告
        report_path = self.screening_report.export()
        
        # 如果仅筛选，导出通过列表并退出
        if self.screening_only:
            approved_path = self.screening_report.export_approved_list(self.auto_threshold)
            print(f"\n✅ 筛选完成。请审核报告后，使用以下命令处理通过的文件:")
            print(f"   python batch-process-literature-v2.py --use-approved-list \"{approved_path}\"")
            return []
        
        print(f"\n✅ 筛选完成: 通过 {len(passed_files)} 个, 排除 {self.stats['screening_rejected']} 个")
        return passed_files

    def upload_file(self, file_path: Path) -> Optional[Dict]:
        url = f"{SERVER_URL}/api/files/upload"
        try:
            with open(file_path, 'rb') as f:
                files = {'files': (file_path.name, f)}
                response = self.session.post(url, files=files)
            if response.status_code == 200:
                data = response.json()
                if data.get('success') and data.get('files'):
                    return data['files'][0]
                else:
                    print(f"  ❌ 上传失败: {data.get('error')}")
                    return None
            else:
                print(f"  ❌ 上传失败: HTTP {response.status_code}")
                return None
        except Exception as e:
            print(f"  ❌ 上传异常: {e}")
            return None

    def create_task(self, file_id: str, file_name: str, config: Dict) -> Optional[str]:
        url = f"{SERVER_URL}/api/tasks/batch"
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
            response = self.session.post(url, json=data)
            if response.status_code in (200, 201):
                resp_data = response.json()
                if resp_data.get('taskIds') and len(resp_data['taskIds']) > 0:
                    return resp_data['taskIds'][0]
                else:
                    print(f"  ❌ 创建任务失败: {resp_data.get('error', '未知错误')}")
                    return None
            else:
                print(f"  ❌ 创建任务失败: HTTP {response.status_code}")
                return None
        except Exception as e:
            print(f"  ❌ 创建任务异常: {e}")
            return None

    def get_task_status(self, task_id: str) -> Optional[Dict]:
        url = f"{SERVER_URL}/api/tasks/{task_id}"
        try:
            response = self.session.get(url)
            if response.status_code == 200:
                return response.json()
            return None
        except Exception as e:
            print(f"  ⚠️ 获取状态异常: {e}")
            return None

    def get_task_results(self, task_id: str) -> Optional[List[Dict]]:
        url = f"{SERVER_URL}/api/tasks/{task_id}"
        try:
            response = self.session.get(url)
            if response.status_code == 200:
                data = response.json()
                if not data.get('success'):
                    return None
                
                task_data = data.get('data', {})
                all_records = []
                
                comparison = task_data.get('comparison', {})
                
                if isinstance(comparison, dict) and 'result' in comparison:
                    result_data = comparison['result']
                    if isinstance(result_data, dict) and 'finalResult' in result_data:
                        final_result = result_data['finalResult']
                        if isinstance(final_result, list) and len(final_result) > 0:
                            all_records.extend(final_result)
                
                if not all_records and isinstance(comparison, dict):
                    final = comparison.get('final', [])
                    if isinstance(final, list) and len(final) > 0:
                        all_records.extend(final)
                
                if not all_records:
                    results = task_data.get('results', {})
                    for model_key in ['model_a', 'model_b', 'model_c']:
                        model_results = results.get(model_key, [])
                        for item in model_results:
                            if isinstance(item, dict) and 'result' in item:
                                result = item['result']
                                if isinstance(result, list):
                                    all_records.extend(result)
                                elif isinstance(result, dict):
                                    all_records.append(result)
                
                return all_records if all_records else None
            return None
        except Exception as e:
            print(f"  ⚠️ 获取结果异常: {e}")
            return None

    def wait_for_tasks(self, task_infos: List[Dict], timeout: int = 3600) -> List[Dict]:
        start_time = time.time()
        pending = {t['task_id']: t for t in task_infos if t.get('task_id')}
        completed = []
        
        print(f"\n⏳ 等待 {len(pending)} 个任务完成...")
        
        while pending and (time.time() - start_time) < timeout:
            done_ids = []
            for task_id, info in list(pending.items()):
                task = self.get_task_status(task_id)
                if not task:
                    continue
                
                status = task.get('data', {}).get('task', {}).get('status')
                title = task.get('data', {}).get('task', {}).get('title', '未知')
                
                if status == 'done':
                    done_ids.append(task_id)
                    info['status'] = 'done'
                    info['task_data'] = task
                    completed.append(info)
                    with self.lock:
                        self.stats['completed_tasks'] += 1
                    print(f"  ✅ 完成: {title}")
                    
                    results = self.get_task_results(task_id)
                    if results:
                        for r in results:
                            r['文献名称'] = info.get('file_name', '')
                            r['来源分类'] = info.get('dir_type', '')
                            r['文件路径'] = info.get('file_path', '')
                            r['相关性得分'] = info.get('relevance_score', 0)
                        with self.lock:
                            self.all_results.extend(results)
                    
                elif status == 'error':
                    done_ids.append(task_id)
                    info['status'] = 'error'
                    info['error'] = task.get('data', {}).get('task', {}).get('errorMessage', '未知错误')
                    completed.append(info)
                    with self.lock:
                        self.stats['failed_tasks'] += 1
                    print(f"  ❌ 失败: {title}")
            
            for tid in done_ids:
                pending.pop(tid, None)
            
            if pending:
                elapsed = int(time.time() - start_time)
                print(f"  ...还剩 {len(pending)} 个任务，已等待 {elapsed}s")
                time.sleep(20)
        
        for task_id, info in pending.items():
            info['status'] = 'error'
            info['error'] = '超时'
            completed.append(info)
            with self.lock:
                self.stats['failed_tasks'] += 1
            print(f"  ⏰ 超时: {info.get('file_name', '')}")
        
        return completed

    def _prepare_export_data(self, results: List[Dict]) -> List[Dict]:
        """准备导出数据：将来源字段移到最前面"""
        source_fields = ['文献名称', '来源分类', '文件路径', '相关性得分']
        export_data = []
        for r in results:
            ordered = {}
            for f in source_fields:
                if f in r:
                    ordered[f] = r[f]
            for k, v in r.items():
                if k not in ordered:
                    ordered[k] = v
            export_data.append(ordered)
        return export_data

    def export_to_excel(self, results: List[Dict], output_file: Path):
        if not results:
            print("⚠️ 没有结果可导出")
            return
        
        try:
            import pandas as pd
            
            export_data = self._prepare_export_data(results)
            
            dir_groups = {}
            for r in export_data:
                dir_type = r.get('来源分类', '其他')
                if dir_type not in dir_groups:
                    dir_groups[dir_type] = []
                dir_groups[dir_type].append(r)
            
            with pd.ExcelWriter(output_file, engine='openpyxl') as writer:
                if export_data:
                    df_all = pd.DataFrame(export_data)
                    df_all.to_excel(writer, sheet_name='全部数据', index=False)
                    print(f"  📝 写入 '全部数据' sheet: {len(export_data)} 条记录")
                
                for dir_type, data in dir_groups.items():
                    if data:
                        sheet_name = dir_type[:31]
                        df = pd.DataFrame(data)
                        df.to_excel(writer, sheet_name=sheet_name, index=False)
                        print(f"  📝 写入 '{sheet_name}' sheet: {len(data)} 条记录")
            
            print(f"📊 Excel导出成功: {output_file}")
            
        except ImportError:
            print("⚠️ 未安装pandas/openpyxl，使用CSV导出...")
            self.export_to_csv(results, output_file.with_suffix('.csv'))
        except Exception as e:
            print(f"❌ Excel导出失败: {e}")
            self.export_to_csv(results, output_file.with_suffix('.csv'))

    def export_to_csv(self, results: List[Dict], output_file: Path):
        try:
            import pandas as pd
            export_data = self._prepare_export_data(results)
            if export_data:
                df = pd.DataFrame(export_data)
                df.to_csv(output_file, index=False, encoding='utf-8-sig')
                print(f"📊 CSV导出成功: {output_file}")
        except Exception as e:
            print(f"❌ CSV导出失败: {e}")

    def run(self):
        print("=" * 80)
        print("         批量文献自动处理脚本（增强版 v2 - 智能筛选）")
        print("=" * 80)
        print(f"输入目录: {[str(d) for d in self.input_dirs]}")
        print(f"输出目录: {self.output_dir}")
        print(f"批次大小: {self.batch_size}")
        print(f"筛选模式: {self.screening_mode}" if self.enable_screening else "筛选: 已禁用")
        print(f"自动处理阈值: {self.auto_threshold}" if self.auto_threshold > 0 else "自动处理: 已禁用")
        print(f"仅筛选模式: {'是' if self.screening_only else '否'}")
        print("=" * 80)
        
        # 1. 扫描并筛选文件
        files = self.scan_and_screen_files()
        
        if not files:
            if self.screening_only:
                print("\n✅ 筛选模式完成，请查看报告并审核。")
                return
            else:
                print("\n⚠️ 没有通过筛选的文件需要处理")
                self.print_summary()
                return
        
        # 2. 过滤已处理文件
        if self.resume:
            new_files = []
            for fp, cfg, score in files:
                abs_path = str(fp.resolve())
                if abs_path in self.processed_files:
                    self.stats['skipped_files'] += 1
                else:
                    new_files.append((fp, cfg, score))
            files = new_files
            print(f"  跳过已处理: {self.stats['skipped_files']} 个")
        
        print(f"\n📋 最终待处理: {len(files)} 个文件")
        
        # 3. 全流水线并行：上传/创建 与 轮询结果 同时进行
        # 使用两个线程：一个持续提交任务，一个持续轮询结果
        print(f"\n🚀 采用全流水线模式：持续提交 + 并行轮询结果")
        
        UPLOAD_WORKERS = 5  # 上传并发线程数
        POLL_CONCURRENCY = 8  # 同时轮询的任务数
        POLL_INTERVAL = 10  # 轮询间隔（秒）
        INTERMEDIATE_EXPORT_INTERVAL = 50  # 每完成N个任务导出中间结果
        
        all_task_infos = []
        pending_tasks = {}  # task_id -> info
        completed_count = 0
        failed_count = 0
        last_export_count = 0
        upload_index = 0
        stop_submit = threading.Event()
        
        # 阶段一：持续提交任务（在独立线程中运行）
        def submit_worker():
            nonlocal upload_index
            try:
                with ThreadPoolExecutor(max_workers=UPLOAD_WORKERS) as executor:
                    futures = {}
                    while upload_index < len(files) and not stop_submit.is_set():
                        while len(futures) < UPLOAD_WORKERS and upload_index < len(files):
                            file_path, config, score = files[upload_index]
                            batch_num = (upload_index // self.batch_size) + 1
                            future = executor.submit(
                                self._upload_and_create, file_path, config, score, batch_num
                            )
                            futures[future] = upload_index
                            upload_index += 1
                        
                        if not futures:
                            break
                        
                        done_futures = []
                        for future in list(futures.keys()):
                            if future.done():
                                done_futures.append(future)
                        
                        if not done_futures:
                            time.sleep(0.5)
                            continue
                        
                        for future in done_futures:
                            idx = futures.pop(future)
                            try:
                                result = future.result()
                                if result:
                                    all_task_infos.append(result)
                                    with self.lock:
                                        self.task_records.append(result)
                                        pending_tasks[result['task_id']] = result
                            except Exception as e:
                                print(f"  ❌ 提交异常(idx={idx}): {e}")
                        
                        if len(all_task_infos) % 5 == 0 and len(all_task_infos) > 0:
                            self._save_progress()
                            print(f"  📤 已提交 {len(all_task_infos)} 个任务, "
                                  f"进度 {upload_index}/{len(files)}")
                
                    for future in list(futures.keys()):
                        try:
                            result = future.result(timeout=60)
                            if result:
                                all_task_infos.append(result)
                                with self.lock:
                                    self.task_records.append(result)
                                    pending_tasks[result['task_id']] = result
                        except Exception as e:
                            print(f"  ❌ 收尾提交异常: {e}")
            except Exception as e:
                print(f"  💥 submit_worker 致命错误: {e}")
                import traceback
                traceback.print_exc()
            
            print(f"  ✅ 所有任务提交完成，共 {len(all_task_infos)} 个")
        
        # 启动提交线程
        submit_thread = threading.Thread(target=submit_worker, daemon=True)
        submit_thread.start()
        
        # 等待提交线程启动并产生第一批任务
        print(f"  ⏳ 等待第一批任务提交...")
        for _ in range(60):  # 最多等30秒
            if pending_tasks:
                break
            time.sleep(0.5)
        
        # 阶段二：并行轮询结果（主线程）
        print(f"  🔄 开始轮询结果（并发数={POLL_CONCURRENCY}）...")
        
        total_tasks = len(files)
        
        while submit_thread.is_alive() or pending_tasks:
            # 等待有任务可以轮询
            if not pending_tasks:
                time.sleep(2)
                continue
            
            # 并行轮询多个任务状态
            poll_ids = list(pending_tasks.keys())[:POLL_CONCURRENCY]
            
            with ThreadPoolExecutor(max_workers=POLL_CONCURRENCY) as poll_executor:
                poll_futures = {}
                for task_id in poll_ids:
                    poll_futures[poll_executor.submit(self.get_task_status, task_id)] = task_id
                
                for future in as_completed(poll_futures):
                    task_id = poll_futures[future]
                    try:
                        task_data = future.result()
                        if not task_data:
                            continue
                        
                        status = task_data.get('data', {}).get('task', {}).get('status')
                        info = pending_tasks.get(task_id)
                        if not info:
                            continue
                        
                        if status == 'done':
                            completed_count += 1
                            with self.lock:
                                self.stats['completed_tasks'] += 1
                            self.processed_files.add(info['file_path'])
                            
                            # 获取结果
                            results = self.get_task_results(task_id)
                            if results:
                                for r in results:
                                    r['文献名称'] = info.get('file_name', '')
                                    r['来源分类'] = info.get('dir_type', '')
                                    r['文件路径'] = info.get('file_path', '')
                                    r['相关性得分'] = info.get('relevance_score', 0)
                                with self.lock:
                                    self.all_results.extend(results)
                            
                            del pending_tasks[task_id]
                            
                            if completed_count % 10 == 0:
                                print(f"  ✅ 进度: {completed_count} 完成, "
                                      f"{len(pending_tasks)} 待处理, "
                                      f"已提取 {len(self.all_results)} 条记录, "
                                      f"已提交 {len(all_task_infos)}")
                        
                        elif status == 'error':
                            failed_count += 1
                            with self.lock:
                                self.stats['failed_tasks'] += 1
                            self.processed_files.add(info['file_path'])
                            del pending_tasks[task_id]
                            print(f"  ❌ 失败: {info.get('file_name', '')}")
                    
                    except Exception as e:
                        pass  # 轮询异常，下次重试
            
            # 每完成N个任务导出中间结果
            if len(self.all_results) > 0 and completed_count - last_export_count >= INTERMEDIATE_EXPORT_INTERVAL:
                timestamp = datetime.now().strftime('%Y%m%d_%H%M%S')
                mid_file = self.output_dir / f"中间结果_{completed_count}条_{timestamp}.xlsx"
                self.export_to_excel(self.all_results, mid_file)
                self._save_progress()
                last_export_count = completed_count
            
            time.sleep(POLL_INTERVAL)
        
        # 4. 最终导出
        print(f"\n{'='*80}")
        print("  最终导出")
        print(f"{'='*80}")
        
        if self.all_results:
            timestamp = datetime.now().strftime('%Y%m%d_%H%M%S')
            final_file = self.output_dir / f"文献提取结果_汇总_{timestamp}.xlsx"
            self.export_to_excel(self.all_results, final_file)
            
            json_file = self.output_dir / f"文献提取结果_汇总_{timestamp}.json"
            export_json_data = self._prepare_export_data(self.all_results)
            with open(json_file, 'w', encoding='utf-8') as f:
                json.dump(export_json_data, f, ensure_ascii=False, indent=2)
            print(f"📦 JSON备份: {json_file}")
        
        self.print_summary()

    def _upload_and_create(self, file_path: Path, config: Dict, score: float, batch_num: int) -> Optional[Dict]:
        """上传文件并创建任务（线程安全）"""
        abs_path = str(file_path.resolve())
        dir_type = config.get('description', '未知').split(' - ')[0]
        
        # 上传
        file_info = self.upload_file(file_path)
        if not file_info:
            return None
        with self.lock:
            self.stats['uploaded_files'] += 1
        
        # 创建任务
        task_id = self.create_task(file_info['id'], file_path.name, config)
        if not task_id:
            return None
        with self.lock:
            self.stats['created_tasks'] += 1
        
        return {
            'task_id': task_id,
            'file_path': abs_path,
            'file_name': file_path.name,
            'file_id': file_info['id'],
            'config_desc': config.get('description', ''),
            'dir_type': dir_type,
            'batch_num': batch_num,
            'relevance_score': score,
        }

    def print_summary(self):
        elapsed = time.time() - self.stats['start_time']
        
        print("\n" + "=" * 80)
        print("                    处理统计报告")
        print("=" * 80)
        print(f"总文件数:      {self.stats['total_files']}")
        if self.enable_screening:
            print(f"筛选通过:      {self.stats['screening_passed']}")
            print(f"筛选排除:      {self.stats['screening_rejected']}")
        print(f"跳过(已处理):  {self.stats.get('skipped_files', 0)}")
        print(f"上传成功:      {self.stats['uploaded_files']}")
        print(f"创建任务:      {self.stats['created_tasks']}")
        print(f"提取完成:      {self.stats['completed_tasks']}")
        print(f"失败任务:      {self.stats['failed_tasks']}")
        print(f"总记录数:      {len(self.all_results)}")
        print(f"耗时:          {int(elapsed // 60)}分{int(elapsed % 60)}秒")
        print(f"输出目录:      {self.output_dir}")
        print("=" * 80)
        
        record_file = self.output_dir / "处理记录.json"
        with open(record_file, 'w', encoding='utf-8') as f:
            json.dump({
                'task_records': self.task_records,
                'stats': self.stats,
                'processed_files': list(self.processed_files),
            }, f, ensure_ascii=False, indent=2)
        print(f"\n📋 处理记录已保存: {record_file}")


def main():
    parser = argparse.ArgumentParser(description='批量文献自动处理脚本（增强版 v2 - 智能筛选）')
    parser.add_argument('--input', '-i', nargs='+', 
                        default=["W:\\数据\\文献\\不锈钢", "W:\\数据\\文献\\压力容器"],
                        help='输入目录列表')
    parser.add_argument('--output', '-o', default=OUTPUT_DIR_DEFAULT, help='输出目录')
    parser.add_argument('--batch-size', '-b', type=int, default=5, help='批次大小')
    
    # 筛选相关参数
    parser.add_argument('--no-screening', action='store_true', help='禁用筛选（处理所有文件）')
    parser.add_argument('--screening-mode', default='filename', 
                        choices=['filename', 'content', 'both'],
                        help='筛选模式: filename=仅文件名, content=仅内容, both=两者结合')
    parser.add_argument('--auto-screen', action='store_true', 
                        help='自动筛选模式（高于阈值的自动处理）')
    parser.add_argument('--threshold', type=float, default=0.7, 
                        help='自动筛选阈值 (0-1)，默认0.7')
    parser.add_argument('--screening-only', action='store_true', 
                        help='仅运行筛选，生成报告后不处理')
    parser.add_argument('--use-approved-list', type=str, default=None,
                        help='使用已审核通过的列表文件（JSON格式）')
    
    parser.add_argument('--no-resume', action='store_true', help='不启用断点续传')
    parser.add_argument('--install-deps', action='store_true', help='安装依赖')
    
    args = parser.parse_args()
    
    if args.install_deps:
        print("📦 安装依赖...")
        os.system(f"{sys.executable} -m pip install pandas openpyxl requests")
        print("📦 可选依赖（用于内容筛选）:")
        print("   PyMuPDF: pip install PyMuPDF")
        print("   PyPDF2: pip install PyPDF2")
        return
    
    # 确定筛选参数
    enable_screening = not args.no_screening
    auto_threshold = args.threshold if args.auto_screen else 0.0
    
    processor = BatchLiteratureProcessor(
        input_dirs=args.input,
        output_dir=args.output,
        batch_size=args.batch_size,
        enable_screening=enable_screening,
        screening_mode=args.screening_mode,
        auto_threshold=auto_threshold,
        approved_list_path=args.use_approved_list,
        screening_only=args.screening_only,
        resume=not args.no_resume,
    )
    
    processor.run()


if __name__ == '__main__':
    main()

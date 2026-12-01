#!/usr/bin/env python3
"""
批量文献自动处理脚本（增强版）

功能：
1. 按子目录自动选择提示词模板和字段配置
2. 支持断点续传（记录已处理文件）
3. 统一导出到Excel（多sheet）
4. 支持小批量测试模式
5. 并发上传和任务创建

用法示例：
    # 小批量测试（每个目录各取2个文件）
    python batch-process-literature.py --test-mode --test-count 2

    # 全量处理（断点续传）
    python batch-process-literature.py

    # 指定输出目录
    python batch-process-literature.py --output "W:\数据\导出结果"
"""

import os
import sys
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
        "prompt_template_id": "ee79454f-167b-4f2d-accc-b7b496caad6d",  # 材料标准数据提取
        "field_config_id": "2f7a1b8b-7c02-4ed5-8c2a-eb1bad1ae720",      # 材料标准数据字段集
        "std_type": "material",
        "description": "不锈钢文献 - 材料标准数据提取",
    },
    "压力容器": {
        "prompt_template_id": "76b8f9fe-49da-4642-b67d-ce5bee4d1720",  # 压力容器文献数据提取
        "field_config_id": "425287e9-2e98-4a2d-851e-cb9bceff8d9e",      # 压力容器文献数据字段集
        "std_type": "literature",
        "description": "压力容器文献 - 文献数据提取",
    },
}

# 模型配置ID（使用系统中已有的模型）
DEFAULT_MODEL_A_ID = "7ee3f7b1-98b2-41b8-b2ed-560ae79c815b"
DEFAULT_MODEL_B_ID = "7ee3f7b1-98b2-41b8-b2ed-560ae79c815b"
DEFAULT_MODEL_C_ID = "7ee3f7b1-98b2-41b8-b2ed-560ae79c815b"

# 支持的文件类型
SUPPORTED_EXTENSIONS = {'.pdf', '.png', '.jpg', '.jpeg', '.tiff', '.tif', '.md', '.txt', '.docx', '.zip'}

# 状态常量
STATUS_PENDING = 'pending'
STATUS_EXTRACTING = 'extracting'
STATUS_COMPARING = 'comparing'
STATUS_DONE = 'done'
STATUS_ERROR = 'error'


class BatchLiteratureProcessor:
    def __init__(self,
                 input_dirs: List[str],
                 output_dir: str,
                 batch_size: int = 5,
                 test_mode: bool = False,
                 test_count: int = 2,
                 resume: bool = True):
        self.input_dirs = [Path(d) for d in input_dirs]
        self.output_dir = Path(output_dir)
        self.batch_size = batch_size
        self.test_mode = test_mode
        self.test_count = test_count
        self.resume = resume

        self.session = requests.Session()
        self.session.timeout = 180

        # 创建输出目录
        self.output_dir.mkdir(parents=True, exist_ok=True)

        # 进度文件
        self.progress_file = self.output_dir / "处理进度.json"
        self.processed_files: Set[str] = set()

        # 加载已有进度
        if self.resume and self.progress_file.exists():
            self._load_progress()

        # 记录统计信息
        self.stats = {
            'start_time': time.time(),
            'total_files': 0,
            'skipped_files': 0,
            'uploaded_files': 0,
            'created_tasks': 0,
            'completed_tasks': 0,
            'failed_tasks': 0,
            'exported_tasks': 0,
        }

        # 所有提取结果
        self.all_results: List[Dict] = []

        # 线程锁
        self.lock = threading.Lock()

        # 任务记录
        self.task_records: List[Dict] = []

    def _load_progress(self):
        """加载已有处理进度"""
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
        """保存处理进度"""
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
        """根据文件路径确定所属目录配置

        匹配规则：
        1. 优先匹配父目录名（如 '不锈钢'、'压力容器'）
        2. 从文件路径向上查找，找到第一个匹配的目录名
        """
        # 获取路径中的所有目录组件
        path_parts = [p.lower() for p in file_path.parts]

        # 优先匹配离文件最近的父目录（倒序查找）
        for part in reversed(path_parts[:-1]):  # 排除文件名本身
            for dir_name, config in DIR_TEMPLATE_MAP.items():
                if dir_name.lower() == part:
                    return config

        # 如果没有精确匹配，回退到包含匹配（但只匹配目录部分）
        path_str = str(file_path.parent).lower()
        for dir_name, config in DIR_TEMPLATE_MAP.items():
            if dir_name.lower() in path_str:
                return config

        # 默认使用压力容器配置
        return DIR_TEMPLATE_MAP["压力容器"]

    def scan_files(self) -> List[Tuple[Path, Dict]]:
        """扫描所有输入目录，返回文件路径和对应配置"""
        files = []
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
                        files.append((file_path, config))

        # 去重（按绝对路径）
        seen = set()
        unique_files = []
        for fp, cfg in files:
            abs_path = str(fp.resolve())
            if abs_path not in seen:
                seen.add(abs_path)
                unique_files.append((fp, cfg))

        # 测试模式：每个目录类型只取指定数量
        if self.test_mode:
            test_files = []
            for dir_name in DIR_TEMPLATE_MAP.keys():
                dir_files = [(fp, cfg) for fp, cfg in unique_files
                            if dir_name.lower() in str(fp).lower()]
                test_files.extend(dir_files[:self.test_count])
            unique_files = test_files
            print(f"🧪 测试模式：从每个目录类型选取 {self.test_count} 个文件")

        # 过滤已处理的文件
        if self.resume:
            new_files = []
            for fp, cfg in unique_files:
                abs_path = str(fp.resolve())
                if abs_path in self.processed_files:
                    self.stats['skipped_files'] += 1
                else:
                    new_files.append((fp, cfg))
            unique_files = new_files

        return sorted(unique_files, key=lambda x: str(x[0]))

    def upload_file(self, file_path: Path) -> Optional[Dict]:
        """上传单个文件"""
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
        """创建提取任务"""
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
                # API返回格式: { taskIds: ['uuid1', 'uuid2', ...] }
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
        """获取任务状态"""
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
        """获取任务提取结果

        从 /api/tasks/{id} 获取任务详情，按优先级从多个位置获取结果
        """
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

                # 1. 优先从 comparison.result.finalResult 获取（比对后的最终结果）
                if isinstance(comparison, dict) and 'result' in comparison:
                    result_data = comparison['result']
                    if isinstance(result_data, dict) and 'finalResult' in result_data:
                        final_result = result_data['finalResult']
                        if isinstance(final_result, list) and len(final_result) > 0:
                            all_records.extend(final_result)

                # 2. 从 comparison.final 获取（合并后的结果）
                if not all_records and isinstance(comparison, dict):
                    final = comparison.get('final', [])
                    if isinstance(final, list) and len(final) > 0:
                        all_records.extend(final)

                # 3. 如果comparison为空，从各模型结果中提取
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

                # 4. 最后尝试从 task.mergedResult 获取
                if not all_records:
                    task = task_data.get('task', {})
                    merged = task.get('mergedResult')
                    if merged:
                        try:
                            if isinstance(merged, str):
                                merged_data = json.loads(merged)
                                if isinstance(merged_data, list):
                                    all_records.extend(merged_data)
                                elif isinstance(merged_data, dict):
                                    all_records.append(merged_data)
                        except:
                            pass

                return all_records if all_records else None
            return None
        except Exception as e:
            print(f"  ⚠️ 获取结果异常: {e}")
            return None

    def wait_for_tasks(self, task_infos: List[Dict], timeout: int = 3600) -> List[Dict]:
        """等待一批任务完成"""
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

                status = task.get('status')
                title = task.get('title', '未知')

                if status == STATUS_DONE:
                    done_ids.append(task_id)
                    info['status'] = STATUS_DONE
                    info['task_data'] = task
                    completed.append(info)
                    with self.lock:
                        self.stats['completed_tasks'] += 1
                    print(f"  ✅ 完成: {title} ({info.get('config_desc', '')})")

                    # 获取结果
                    results = self.get_task_results(task_id)
                    if results:
                        for r in results:
                            r['_source_file'] = info.get('file_name', '')
                            r['_source_dir'] = info.get('dir_type', '')
                        with self.lock:
                            self.all_results.extend(results)

                elif status == STATUS_ERROR:
                    done_ids.append(task_id)
                    info['status'] = STATUS_ERROR
                    info['error'] = task.get('errorMessage', '未知错误')
                    completed.append(info)
                    with self.lock:
                        self.stats['failed_tasks'] += 1
                    print(f"  ❌ 失败: {title} - {info.get('error', '')}")

            for tid in done_ids:
                pending.pop(tid, None)

            if pending:
                elapsed = int(time.time() - start_time)
                print(f"  ...还剩 {len(pending)} 个任务，已等待 {elapsed}s")
                time.sleep(20)

        # 超时处理
        for task_id, info in pending.items():
            info['status'] = STATUS_ERROR
            info['error'] = '超时'
            completed.append(info)
            with self.lock:
                self.stats['failed_tasks'] += 1
            print(f"  ⏰ 超时: {info.get('file_name', '')}")

        return completed

    def export_to_excel(self, results: List[Dict], output_file: Path):
        """导出结果到Excel"""
        if not results:
            print("⚠️ 没有结果可导出")
            return

        try:
            import pandas as pd

            # 按目录类型分组
            dir_groups = {}
            for r in results:
                dir_type = r.get('_source_dir', '其他')
                if dir_type not in dir_groups:
                    dir_groups[dir_type] = []
                # 移除内部字段
                export_r = {k: v for k, v in r.items() if not k.startswith('_')}
                dir_groups[dir_type].append(export_r)

            # 创建Excel writer
            with pd.ExcelWriter(output_file, engine='openpyxl') as writer:
                # 汇总sheet
                all_data = []
                for r in results:
                    export_r = {k: v for k, v in r.items() if not k.startswith('_')}
                    all_data.append(export_r)

                if all_data:
                    df_all = pd.DataFrame(all_data)
                    df_all.to_excel(writer, sheet_name='全部数据', index=False)
                    print(f"  📝 写入 '全部数据' sheet: {len(all_data)} 条记录")

                # 按目录类型分sheet
                for dir_type, data in dir_groups.items():
                    if data:
                        sheet_name = dir_type[:31]  # Excel sheet名最长31字符
                        df = pd.DataFrame(data)
                        df.to_excel(writer, sheet_name=sheet_name, index=False)
                        print(f"  📝 写入 '{sheet_name}' sheet: {len(data)} 条记录")

            print(f"📊 Excel导出成功: {output_file}")

        except ImportError:
            print("⚠️ 未安装pandas/openpyxl，尝试使用CSV导出...")
            self.export_to_csv(results, output_file.with_suffix('.csv'))
        except Exception as e:
            print(f"❌ Excel导出失败: {e}")
            self.export_to_csv(results, output_file.with_suffix('.csv'))

    def export_to_csv(self, results: List[Dict], output_file: Path):
        """导出结果到CSV"""
        try:
            import pandas as pd

            all_data = []
            for r in results:
                export_r = {k: v for k, v in r.items() if not k.startswith('_')}
                all_data.append(export_r)

            if all_data:
                df = pd.DataFrame(all_data)
                df.to_csv(output_file, index=False, encoding='utf-8-sig')
                print(f"📊 CSV导出成功: {output_file}")
        except Exception as e:
            print(f"❌ CSV导出失败: {e}")

    def run(self):
        """执行主流程"""
        print("=" * 80)
        print("         批量文献自动处理脚本（增强版）")
        print("=" * 80)
        print(f"输入目录: {[str(d) for d in self.input_dirs]}")
        print(f"输出目录: {self.output_dir}")
        print(f"批次大小: {self.batch_size}")
        print(f"测试模式: {'是' if self.test_mode else '否'}")
        if self.test_mode:
            print(f"测试数量: 每个目录类型 {self.test_count} 个文件")
        print(f"断点续传: {'是' if self.resume else '否'}")
        print("=" * 80)

        # 1. 扫描文件
        print("\n📁 扫描文件...")
        files = self.scan_files()
        self.stats['total_files'] = len(files) + self.stats.get('skipped_files', 0)
        print(f"  发现 {len(files)} 个待处理文件 (已跳过 {self.stats.get('skipped_files', 0)} 个)")

        if not files:
            print("  ✅ 没有需要处理的新文件")
            self.print_summary()
            return

        # 显示文件分布
        dir_counts = {}
        for fp, cfg in files:
            desc = cfg.get('description', '未知')
            dir_counts[desc] = dir_counts.get(desc, 0) + 1
        print("  文件分布:")
        for desc, count in dir_counts.items():
            print(f"    - {desc}: {count} 个")

        # 2. 分批处理
        for batch_idx in range(0, len(files), self.batch_size):
            batch = files[batch_idx:batch_idx + self.batch_size]
            batch_num = (batch_idx // self.batch_size) + 1
            total_batches = (len(files) + self.batch_size - 1) // self.batch_size

            print(f"\n{'='*80}")
            print(f"  批次 {batch_num} / {total_batches} ({len(batch)} 个文件)")
            print(f"{'='*80}")

            # 上传并创建任务
            task_infos = []
            for file_path, config in batch:
                abs_path = str(file_path.resolve())
                dir_type = config.get('description', '未知').split(' - ')[0]

                print(f"\n  📤 处理: {file_path.name}")
                print(f"     类型: {config.get('description', '')}")

                # 上传文件
                file_info = self.upload_file(file_path)
                if not file_info:
                    print(f"     ❌ 上传失败")
                    continue

                self.stats['uploaded_files'] += 1
                file_id = file_info['id']
                print(f"     ✅ 上传成功")

                # 创建任务
                task_id = self.create_task(file_id, file_path.name, config)
                if not task_id:
                    print(f"     ❌ 创建任务失败")
                    continue

                self.stats['created_tasks'] += 1
                print(f"     ✅ 任务创建成功")

                task_info = {
                    'task_id': task_id,
                    'file_path': abs_path,
                    'file_name': file_path.name,
                    'file_id': file_id,
                    'config_desc': config.get('description', ''),
                    'dir_type': dir_type,
                    'batch_num': batch_num,
                }
                task_infos.append(task_info)
                self.task_records.append(task_info)

            if not task_infos:
                print(f"  ⚠️ 本批次没有成功创建任务")
                continue

            # 3. 等待任务完成
            completed = self.wait_for_tasks(task_infos)

            # 4. 标记已处理
            for info in completed:
                if info.get('status') == STATUS_DONE:
                    self.processed_files.add(info['file_path'])

            # 5. 保存进度
            self._save_progress()

            # 6. 每批次导出中间结果
            if self.all_results:
                timestamp = datetime.now().strftime('%Y%m%d_%H%M%S')
                mid_file = self.output_dir / f"中间结果_批次{batch_num}_{timestamp}.xlsx"
                self.export_to_excel(self.all_results, mid_file)

        # 7. 最终导出
        print(f"\n{'='*80}")
        print("  最终导出")
        print(f"{'='*80}")

        if self.all_results:
            timestamp = datetime.now().strftime('%Y%m%d_%H%M%S')
            final_file = self.output_dir / f"文献提取结果_汇总_{timestamp}.xlsx"
            self.export_to_excel(self.all_results, final_file)

            # 同时导出JSON备份
            json_file = self.output_dir / f"文献提取结果_汇总_{timestamp}.json"
            export_results = []
            for r in self.all_results:
                export_r = {k: v for k, v in r.items() if not k.startswith('_')}
                export_results.append(export_r)
            with open(json_file, 'w', encoding='utf-8') as f:
                json.dump(export_results, f, ensure_ascii=False, indent=2)
            print(f"📦 JSON备份: {json_file}")

        # 8. 输出统计
        self.print_summary()

    def print_summary(self):
        """输出统计报告"""
        elapsed = time.time() - self.stats['start_time']

        print("\n" + "=" * 80)
        print("                    处理统计报告")
        print("=" * 80)
        print(f"总文件数:      {self.stats['total_files']}")
        print(f"跳过(已处理):  {self.stats.get('skipped_files', 0)}")
        print(f"上传成功:      {self.stats['uploaded_files']}")
        print(f"创建任务:      {self.stats['created_tasks']}")
        print(f"提取完成:      {self.stats['completed_tasks']}")
        print(f"失败任务:      {self.stats['failed_tasks']}")
        print(f"总记录数:      {len(self.all_results)}")
        print(f"耗时:          {int(elapsed // 60)}分{int(elapsed % 60)}秒")
        print(f"输出目录:      {self.output_dir}")
        print("=" * 80)

        # 保存完整记录
        record_file = self.output_dir / "处理记录.json"
        with open(record_file, 'w', encoding='utf-8') as f:
            json.dump({
                'task_records': self.task_records,
                'stats': self.stats,
                'processed_files': list(self.processed_files),
            }, f, ensure_ascii=False, indent=2)
        print(f"\n📋 处理记录已保存: {record_file}")


def main():
    parser = argparse.ArgumentParser(description='批量文献自动处理脚本（增强版）')
    parser.add_argument('--input', '-i', nargs='+',
                        default=["W:\\数据\\文献\\不锈钢", "W:\\数据\\文献\\压力容器"],
                        help='输入目录列表')
    parser.add_argument('--output', '-o', default=OUTPUT_DIR_DEFAULT, help='输出目录')
    parser.add_argument('--batch-size', '-b', type=int, default=5, help='批次大小')
    parser.add_argument('--test-mode', '-t', action='store_true', help='测试模式（每个目录类型取少量文件）')
    parser.add_argument('--test-count', type=int, default=2, help='测试模式每个目录类型的文件数')
    parser.add_argument('--no-resume', action='store_true', help='不启用断点续传（重新处理所有文件）')
    parser.add_argument('--install-deps', action='store_true', help='安装依赖（pandas, openpyxl）')

    args = parser.parse_args()

    # 安装依赖
    if args.install_deps:
        print("📦 安装依赖...")
        os.system(f"{sys.executable} -m pip install pandas openpyxl requests")
        return

    processor = BatchLiteratureProcessor(
        input_dirs=args.input,
        output_dir=args.output,
        batch_size=args.batch_size,
        test_mode=args.test_mode,
        test_count=args.test_count,
        resume=not args.no_resume,
    )

    processor.run()


if __name__ == '__main__':
    main()

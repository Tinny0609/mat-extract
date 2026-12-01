#!/usr/bin/env python3
"""
自动处理文献目录脚本

功能：
1. 遍历指定目录下的所有文献文件（支持多级嵌套）
2. 自动上传文件到服务器
3. 创建任务进行解析提取
4. 等待任务完成
5. 按批次导出结果到CSV文件

使用方法：
    python auto-process-literature.py --input "W:\数据\文献" --output "W:\数据\导出结果" --batch-size 10
    
配置说明：
    在脚本中配置服务器地址和默认模板ID
"""

import os
import sys
import time
import json
import argparse
import requests
from pathlib import Path
from typing import List, Dict, Tuple, Optional

# ========== 配置参数 ==========
SERVER_URL = "http://localhost:3001"
OUTPUT_DIR_DEFAULT = "W:\\数据\\导出结果"
INPUT_DIR_DEFAULT = "W:\\数据\\文献"

# 默认配置ID（需要根据实际情况修改）
DEFAULT_MODEL_A_ID = "7ee3f7b1-98b2-41b8-b2ed-560ae79c815b"
DEFAULT_MODEL_B_ID = "7ee3f7b1-98b2-41b8-b2ed-560ae79c815b"
DEFAULT_MODEL_C_ID = "7ee3f7b1-98b2-41b8-b2ed-560ae79c815b"

# 默认提示词模板和字段配置（压力容器文献）
DEFAULT_PROMPT_TEMPLATE_ID = "76b8f9fe-49da-4642-b67d-ce5bee4d1720"  # 压力容器文献数据提取
DEFAULT_FIELD_CONFIG_ID = "425287e9-2e98-4a2d-851e-cb9bceff8d9e"    # 压力容器文献数据字段集

# 支持的文件类型
SUPPORTED_EXTENSIONS = {'.pdf', '.png', '.jpg', '.jpeg', '.tiff', '.tif', '.md', '.txt', '.docx', '.zip'}

# 状态常量
STATUS_PENDING = 'pending'
STATUS_EXTRACTING = 'extracting'
STATUS_COMPARING = 'comparing'
STATUS_DONE = 'done'
STATUS_ERROR = 'error'


class LiteratureProcessor:
    def __init__(self, input_dir: str, output_dir: str, batch_size: int = 10, 
                 prompt_template_id: str = None, field_config_id: str = None,
                 std_type: str = 'literature'):
        self.input_dir = Path(input_dir)
        self.output_dir = Path(output_dir)
        self.batch_size = batch_size
        self.prompt_template_id = prompt_template_id or DEFAULT_PROMPT_TEMPLATE_ID
        self.field_config_id = field_config_id or DEFAULT_FIELD_CONFIG_ID
        self.std_type = std_type
        
        self.session = requests.Session()
        self.session.timeout = 120
        
        # 创建输出目录
        self.output_dir.mkdir(parents=True, exist_ok=True)
        
        # 记录统计信息
        self.stats = {
            'total_files': 0,
            'uploaded_files': 0,
            'created_tasks': 0,
            'completed_tasks': 0,
            'failed_tasks': 0,
            'exported_batches': 0,
            'start_time': time.time(),
        }
        
        # 记录任务信息
        self.task_records: List[Dict] = []

    def scan_files(self) -> List[Path]:
        """扫描目录下所有支持的文件"""
        files = []
        for root, dirs, filenames in os.walk(self.input_dir):
            for filename in filenames:
                ext = os.path.splitext(filename)[1].lower()
                if ext in SUPPORTED_EXTENSIONS:
                    files.append(Path(root) / filename)
        return sorted(files)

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

    def create_task(self, file_id: str, file_name: str) -> Optional[str]:
        """创建提取任务"""
        url = f"{SERVER_URL}/api/tasks/batch"
        data = {
            'name': file_name,
            'fileIds': [file_id],
            'modelAId': DEFAULT_MODEL_A_ID,
            'modelBId': DEFAULT_MODEL_B_ID,
            'modelCId': DEFAULT_MODEL_C_ID,
            'fieldConfigId': self.field_config_id,
            'promptTemplateId': self.prompt_template_id,
            'stdType': self.std_type,
        }
        
        try:
            response = self.session.post(url, json=data)
            if response.status_code == 200:
                data = response.json()
                if data.get('success') and data.get('tasks'):
                    return data['tasks'][0]['id']
                else:
                    print(f"  ❌ 创建任务失败: {data.get('error')}")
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

    def wait_for_completion(self, task_ids: List[str], timeout: int = 3600) -> List[Tuple[str, str]]:
        """等待任务完成"""
        start_time = time.time()
        pending = set(task_ids)
        
        print(f"\n⏳ 等待 {len(pending)} 个任务完成...")
        
        while pending and (time.time() - start_time) < timeout:
            completed = []
            for task_id in list(pending):
                task = self.get_task_status(task_id)
                if not task:
                    continue
                
                status = task.get('status')
                title = task.get('title', '未知')
                
                if status in (STATUS_DONE, STATUS_ERROR):
                    completed.append((task_id, status))
                    pending.remove(task_id)
                    if status == STATUS_DONE:
                        print(f"  ✅ 任务完成: {title}")
                        self.stats['completed_tasks'] += 1
                    else:
                        error_msg = task.get('errorMessage', '')
                        print(f"  ❌ 任务失败: {title} - {error_msg}")
                        self.stats['failed_tasks'] += 1
            
            if pending:
                print(f"  ...还剩 {len(pending)} 个任务处理中，已等待 {int(time.time() - start_time)}s")
                time.sleep(30)
        
        # 超时处理
        for task_id in pending:
            print(f"  ⏰ 任务超时: {task_id}")
            completed.append((task_id, STATUS_ERROR))
            self.stats['failed_tasks'] += 1
        
        return completed

    def export_batch(self, task_ids: List[str], batch_num: int) -> bool:
        """导出一批任务的结果"""
        url = f"{SERVER_URL}/api/export/batch"
        data = {
            'task_ids': task_ids,
            'format': 'csv',
        }
        
        try:
            response = self.session.post(url, json=data)
            if response.status_code == 200:
                csv_content = response.text
                output_file = self.output_dir / f"文献提取结果_批次{batch_num}.csv"
                with open(output_file, 'w', encoding='utf-8-sig') as f:
                    f.write(csv_content)
                print(f"  📥 导出成功: {output_file}")
                self.stats['exported_batches'] += 1
                return True
            else:
                print(f"  ❌ 导出失败: HTTP {response.status_code}")
                return False
        except Exception as e:
            print(f"  ❌ 导出异常: {e}")
            return False

    def export_individual(self, task_id: str, title: str) -> bool:
        """导出单个任务的结果"""
        url = f"{SERVER_URL}/api/tasks/{task_id}/export?format=csv"
        try:
            response = self.session.get(url)
            if response.status_code == 200:
                csv_content = response.text
                safe_title = ''.join(c for c in title if c not in r'<>:"/\\|?*')
                output_file = self.output_dir / f"{safe_title}.csv"
                with open(output_file, 'w', encoding='utf-8-sig') as f:
                    f.write(csv_content)
                print(f"  📥 导出成功: {output_file}")
                return True
            else:
                print(f"  ❌ 导出失败: HTTP {response.status_code}")
                return False
        except Exception as e:
            print(f"  ❌ 导出异常: {e}")
            return False

    def run(self):
        """执行主流程"""
        print("=" * 70)
        print("         文献自动处理脚本")
        print("=" * 70)
        print(f"输入目录: {self.input_dir}")
        print(f"输出目录: {self.output_dir}")
        print(f"批次大小: {self.batch_size}")
        print(f"标准类型: {self.std_type}")
        print(f"提示词模板ID: {self.prompt_template_id}")
        print(f"字段配置ID: {self.field_config_id}")
        print("=" * 70)
        
        # 1. 扫描文件
        print("\n📁 扫描文件...")
        files = self.scan_files()
        self.stats['total_files'] = len(files)
        print(f"  发现 {len(files)} 个支持的文件")
        
        if not files:
            print("  没有找到任何支持的文件，脚本结束")
            return
        
        # 2. 分批处理
        for batch_idx in range(0, len(files), self.batch_size):
            batch_files = files[batch_idx:batch_idx + self.batch_size]
            batch_num = (batch_idx // self.batch_size) + 1
            
            print(f"\n{'='*70}")
            print(f"  处理批次 {batch_num} / {((len(files) + self.batch_size - 1) // self.batch_size)}")
            print(f"  本批次文件数: {len(batch_files)}")
            print(f"{'='*70}")
            
            batch_task_ids = []
            
            # 上传并创建任务
            for file_path in batch_files:
                print(f"\n  📤 处理文件: {file_path.name}")
                print(f"     路径: {file_path}")
                
                # 上传文件
                file_info = self.upload_file(file_path)
                if not file_info:
                    print(f"     ❌ 上传失败，跳过")
                    continue
                
                self.stats['uploaded_files'] += 1
                file_id = file_info['id']
                print(f"     ✅ 上传成功，文件ID: {file_id}")
                
                # 创建任务
                task_id = self.create_task(file_id, file_path.name)
                if not task_id:
                    print(f"     ❌ 创建任务失败")
                    continue
                
                self.stats['created_tasks'] += 1
                batch_task_ids.append(task_id)
                print(f"     ✅ 创建任务成功，任务ID: {task_id}")
                
                # 记录任务信息
                self.task_records.append({
                    'file_path': str(file_path),
                    'file_name': file_path.name,
                    'file_id': file_id,
                    'task_id': task_id,
                    'batch_num': batch_num,
                })
            
            if not batch_task_ids:
                print(f"  ⚠️ 本批次没有成功创建任务，跳过")
                continue
            
            # 3. 等待任务完成
            completed_tasks = self.wait_for_completion(batch_task_ids)
            
            # 4. 导出成功的任务
            successful_task_ids = [tid for tid, status in completed_tasks if status == STATUS_DONE]
            
            if successful_task_ids:
                print(f"\n  📥 导出本批次成功的 {len(successful_task_ids)} 个任务...")
                self.export_batch(successful_task_ids, batch_num)
                
                # 同时导出单个文件
                print(f"  📥 导出单个文件...")
                for tid, status in completed_tasks:
                    if status == STATUS_DONE:
                        task_info = self.get_task_status(tid)
                        if task_info:
                            self.export_individual(tid, task_info.get('title', f"任务{tid}"))
        
        # 5. 输出统计报告
        self.print_summary()

    def print_summary(self):
        """输出统计报告"""
        elapsed_time = time.time() - self.stats['start_time']
        
        print("\n" + "=" * 70)
        print("                    处理统计报告")
        print("=" * 70)
        print(f"总文件数:      {self.stats['total_files']}")
        print(f"上传成功:      {self.stats['uploaded_files']}")
        print(f"创建任务:      {self.stats['created_tasks']}")
        print(f"完成任务:      {self.stats['completed_tasks']}")
        print(f"失败任务:      {self.stats['failed_tasks']}")
        print(f"导出批次:      {self.stats['exported_batches']}")
        print(f"耗时:          {int(elapsed_time // 60)}分{int(elapsed_time % 60)}秒")
        print(f"输出目录:      {self.output_dir}")
        print("=" * 70)
        
        # 保存任务记录
        record_file = self.output_dir / "任务记录.json"
        with open(record_file, 'w', encoding='utf-8') as f:
            json.dump(self.task_records, f, ensure_ascii=False, indent=2)
        print(f"\n📋 任务记录已保存到: {record_file}")


def main():
    parser = argparse.ArgumentParser(description='自动处理文献目录脚本')
    parser.add_argument('--input', '-i', default=INPUT_DIR_DEFAULT, help='输入目录')
    parser.add_argument('--output', '-o', default=OUTPUT_DIR_DEFAULT, help='输出目录')
    parser.add_argument('--batch-size', '-b', type=int, default=10, help='批次大小')
    parser.add_argument('--std-type', '-t', default='literature', choices=['material', 'test_method', 'literature'], help='标准类型')
    parser.add_argument('--prompt-template', default=DEFAULT_PROMPT_TEMPLATE_ID, help='提示词模板ID')
    parser.add_argument('--field-config', default=DEFAULT_FIELD_CONFIG_ID, help='字段配置ID')
    
    args = parser.parse_args()
    
    processor = LiteratureProcessor(
        input_dir=args.input,
        output_dir=args.output,
        batch_size=args.batch_size,
        std_type=args.std_type,
        prompt_template_id=args.prompt_template,
        field_config_id=args.field_config,
    )
    
    processor.run()


if __name__ == '__main__':
    main()

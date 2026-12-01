"""
独立轮询导出脚本
- 定期从后端API获取已完成任务的结果
- 自动去重，支持断点续传
- 导出为Excel和JSON
"""

import requests
import json
import time
import os
from pathlib import Path
from datetime import datetime
from typing import Dict, List, Optional, Set
import openpyxl
from openpyxl import Workbook

# 配置
API_BASE = 'http://localhost:3001/api'
OUTPUT_DIR = Path(r'W:\数据\导出结果')
PROGRESS_FILE = OUTPUT_DIR / '轮询进度.json'
POLL_INTERVAL = 30  # 轮询间隔（秒）
BATCH_SIZE = 100  # 每次获取的任务数

# 导出字段顺序
EXPORT_FIELDS = [
    '文献名称', '来源分类', '文件路径', '相关性得分',
    '序号', '体系编号', '体系名称', '体系国家',
    '标准号', '标准名称', '标准备注', '发布日期',
    '牌号', '材料号类型', '材料号', '基体元素', '牌号说明',
    '材料类别(技术)', '材料类别(行业)', '产品类别', '形状', '用途', '交货状态',
    'C', 'Si', 'Mn', 'P', 'S', 'Cr', 'Ni', 'Mo', 'Cu', 'Al',
    'V', 'Ti', 'Nb', 'W', 'B', 'Ca', 'Pb', 'Co', 'Re', 'N',
    'Als', 'Alr', 'Zn', 'Zr', 'Fe',
    '碳当量公式', '碳当量值', '冷裂纹敏感系数公式', '冷裂纹敏感系数值',
    '冶炼工艺', '铸造工艺', '成型工艺', '热处理', '表面处理',
    '抗拉强度', '屈服强度', '断后伸长率', '断面收缩率',
    '冲击功', '冲击试验温度', '硬度HB', '硬度HRC',
    '弯曲直径', '弯曲角度',
    '化学成分备注', '力学性能备注', '其他备注',
    '置信度',
]

# 字段映射（英文 -> 中文）
FIELD_MAP = {
    'serialNo': '序号',
    'systemCode': '体系编号',
    'systemName': '体系名称',
    'systemCountry': '体系国家',
    'stdNo': '标准号',
    'stdName': '标准名称',
    'stdRemark': '标准备注',
    'publishDate': '发布日期',
    'gradeName': '牌号',
    'matNoType': '材料号类型',
    'matNo': '材料号',
    'baseElement': '基体元素',
    'gradeDesc': '牌号说明',
    'matCategoryTech': '材料类别(技术)',
    'matCategoryIndustry': '材料类别(行业)',
    'productCategory': '产品类别',
    'shape': '形状',
    'usage': '用途',
    'deliveryCondition': '交货状态',
    'ceqFormula': '碳当量公式',
    'ceqValue': '碳当量值',
    'pcmFormula': '冷裂纹敏感系数公式',
    'pcmValue': '冷裂纹敏感系数值',
    'smeltingProcess': '冶炼工艺',
    'castingProcess': '铸造工艺',
    'formingProcess': '成型工艺',
    'heatTreatment': '热处理',
    'surfaceTreatment': '表面处理',
    'tensileStrength': '抗拉强度',
    'yieldStrength': '屈服强度',
    'elongation': '断后伸长率',
    'reductionArea': '断面收缩率',
    'impactEnergy': '冲击功',
    'hardnessHb': '硬度HB',
    'hardnessHrc': '硬度HRC',
    'bendDiameter': '弯曲直径',
    'bendAngle': '弯曲角度',
    'impactTemp': '冲击试验温度',
    'chemRemark': '化学成分备注',
    'mechRemark': '力学性能备注',
    'otherRemark': '其他备注',
    'confidenceScore': '置信度',
}


class PollExporter:
    def __init__(self):
        self.completed_task_ids: Set[str] = set()
        self.all_results: List[Dict] = []
        self.stats = {
            'total_done': 0,
            'exported': 0,
            'last_check': None,
        }
        self._load_progress()

    def _load_progress(self):
        """加载进度"""
        try:
            if PROGRESS_FILE.exists():
                with open(PROGRESS_FILE, 'r', encoding='utf-8') as f:
                    data = json.load(f)
                    self.completed_task_ids = set(data.get('completed_task_ids', []))
                    self.all_results = data.get('all_results', [])
                    self.stats = data.get('stats', self.stats)
                print(f"📋 加载进度：已导出 {len(self.completed_task_ids)} 个任务，{len(self.all_results)} 条记录")
        except Exception as e:
            print(f"⚠️ 加载进度失败: {e}，将重新开始")

    def _save_progress(self):
        """保存进度"""
        try:
            OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
            data = {
                'completed_task_ids': list(self.completed_task_ids),
                'all_results': self.all_results,
                'stats': self.stats,
                'last_update': datetime.now().isoformat(),
            }
            with open(PROGRESS_FILE, 'w', encoding='utf-8') as f:
                json.dump(data, f, ensure_ascii=False, indent=2)
        except Exception as e:
            print(f"⚠️ 保存进度失败: {e}")

    def _get_task_list(self, status: str = 'done', limit: int = 100, offset: int = 0) -> List[Dict]:
        """获取任务列表"""
        try:
            url = f"{API_BASE}/tasks?limit={limit}&offset={offset}&status={status}"
            resp = requests.get(url, timeout=30)
            if resp.status_code == 200:
                data = resp.json()
                return data.get('data', {}).get('tasks', [])
            else:
                print(f"⚠️ 获取任务列表失败: {resp.status_code}")
                return []
        except Exception as e:
            print(f"⚠️ 获取任务列表异常: {e}")
            return []

    def _get_task_results(self, task_id: str) -> Optional[List[Dict]]:
        """获取任务的提取结果"""
        try:
            url = f"{API_BASE}/tasks/{task_id}/results"
            resp = requests.get(url, timeout=30)
            if resp.status_code == 200:
                data = resp.json()
                # 尝试从多个位置获取结果
                task_data = data.get('data', {}).get('task', {})
                records = task_data.get('records', [])
                if records:
                    return records
                # 兼容其他格式
                results = data.get('data', {}).get('results', [])
                if results:
                    return results
                return []
            else:
                print(f"⚠️ 获取任务结果失败 {task_id}: {resp.status_code}")
                return None
        except Exception as e:
            print(f"⚠️ 获取任务结果异常 {task_id}: {e}")
            return None

    def _get_task_detail(self, task_id: str) -> Optional[Dict]:
        """获取任务详情"""
        try:
            url = f"{API_BASE}/tasks/{task_id}"
            resp = requests.get(url, timeout=30)
            if resp.status_code == 200:
                data = resp.json()
                return data.get('data', {}).get('task', {})
            return None
        except Exception as e:
            print(f"⚠️ 获取任务详情异常 {task_id}: {e}")
            return None

    def _infer_source_category(self, title: str, file_name: str) -> str:
        """推断来源分类"""
        text = (title + file_name).lower()
        if '不锈钢' in text:
            return '不锈钢'
        elif '压力容器' in text:
            return '压力容器'
        return '未知'

    def _process_task_results(self, task_id: str, task_info: Dict, results: List[Dict]) -> List[Dict]:
        """处理任务结果，添加来源信息"""
        file_name = task_info.get('originalFileName') or task_info.get('title') or ''
        title = task_info.get('title', '')
        source_category = self._infer_source_category(title, file_name)

        processed = []
        if not results:
            # 没有结果也导出一行
            processed.append({
                '文献名称': file_name,
                '来源分类': source_category,
                '文件路径': '',
                '相关性得分': '',
                '牌号': '',
                '标准号': '',
            })
        else:
            for r in results:
                row = {
                    '文献名称': file_name,
                    '来源分类': source_category,
                    '文件路径': '',
                    '相关性得分': '',
                }
                # 映射字段
                for eng_field, cn_field in FIELD_MAP.items():
                    if eng_field in r and r[eng_field] is not None and r[eng_field] != '':
                        row[cn_field] = r[eng_field]
                processed.append(row)

        return processed

    def _export_to_excel(self):
        """导出为Excel"""
        if not self.all_results:
            return

        timestamp = datetime.now().strftime('%Y%m%d_%H%M%S')
        output_file = OUTPUT_DIR / f'轮询导出_{len(self.all_results)}条_{timestamp}.xlsx'

        wb = Workbook()
        ws = wb.active
        ws.title = '提取结果'

        # 构建表头：按EXPORT_FIELDS顺序，然后追加其他字段
        all_fields = list(EXPORT_FIELDS)
        for row in self.all_results:
            for key in row.keys():
                if key not in all_fields:
                    all_fields.append(key)

        # 写入表头
        for col, field in enumerate(all_fields, 1):
            ws.cell(row=1, column=col, value=field)

        # 写入数据
        for row_idx, row_data in enumerate(self.all_results, 2):
            for col, field in enumerate(all_fields, 1):
                value = row_data.get(field, '')
                ws.cell(row=row_idx, column=col, value=value)

        # 保存
        wb.save(output_file)
        print(f"📊 Excel已导出: {output_file}")
        return output_file

    def poll_once(self):
        """执行一次轮询"""
        print(f"\n🔍 正在轮询（{datetime.now().strftime('%H:%M:%S')}）...")

        # 获取已完成任务总数
        tasks = self._get_task_list(status='done', limit=10, offset=0)
        # 从header或其他地方获取总数... 简单起见，我们分页获取

        # 获取所有done任务（分页）
        all_done_tasks = []
        offset = 0
        while True:
            batch = self._get_task_list(status='done', limit=BATCH_SIZE, offset=offset)
            if not batch:
                break
            all_done_tasks.extend(batch)
            if len(batch) < BATCH_SIZE:
                break
            offset += BATCH_SIZE

        total_done = len(all_done_tasks)
        new_done = [t for t in all_done_tasks if t['id'] not in self.completed_task_ids]

        print(f"  已完成任务: {total_done} 个（新增 {len(new_done)} 个）")

        if not new_done:
            self.stats['last_check'] = datetime.now().isoformat()
            self._save_progress()
            return

        # 处理新完成的任务
        new_records = 0
        for i, task in enumerate(new_done):
            task_id = task['id']

            # 获取结果
            results = self._get_task_results(task_id)
            if results is None:
                continue

            # 处理结果
            processed = self._process_task_results(task_id, task, results)
            self.all_results.extend(processed)
            self.completed_task_ids.add(task_id)
            new_records += len(processed)

            if (i + 1) % 20 == 0:
                print(f"  处理进度: {i+1}/{len(new_done)}，新增记录 {new_records} 条")
                self._save_progress()

        self.stats['total_done'] = total_done
        self.stats['exported'] = len(self.completed_task_ids)
        self.stats['last_check'] = datetime.now().isoformat()

        # 保存进度
        self._save_progress()

        # 导出Excel
        if new_records > 0:
            self._export_to_excel()

        print(f"  ✅ 本轮完成：新增 {len(new_done)} 个任务，{new_records} 条记录")
        print(f"  📈 累计：{len(self.completed_task_ids)} 个任务，{len(self.all_results)} 条记录")

    def run(self):
        """持续轮询"""
        print("=" * 60)
        print("  独立轮询导出脚本启动")
        print("=" * 60)
        print(f"API地址: {API_BASE}")
        print(f"输出目录: {OUTPUT_DIR}")
        print(f"轮询间隔: {POLL_INTERVAL}秒")
        print(f"已导出任务: {len(self.completed_task_ids)} 个")
        print(f"已导出记录: {len(self.all_results)} 条")
        print("=" * 60)

        while True:
            try:
                self.poll_once()
            except KeyboardInterrupt:
                print("\n⏹️ 用户中断，保存进度后退出")
                self._save_progress()
                break
            except Exception as e:
                print(f"❌ 轮询异常: {e}")
                import traceback
                traceback.print_exc()

            print(f"  ⏳ 等待 {POLL_INTERVAL} 秒后继续...")
            time.sleep(POLL_INTERVAL)


def main():
    exporter = PollExporter()
    exporter.run()


if __name__ == '__main__':
    main()

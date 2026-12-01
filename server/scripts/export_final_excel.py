# -*- coding: utf-8 -*-
"""
低密度钢文献数据最终 Excel 导出
- 154字段 / 16分区(A-O)
- 多行表头: 分区编号 → 分区名称 → 字段名称
- 样式: 无边框、无背景色、Arial 11pt
- 来源追溯元数据
"""

import sqlite3
import json
import os
import sys
import re
from datetime import datetime
from openpyxl import Workbook
from openpyxl.styles import Font, Alignment, PatternFill
from openpyxl.utils import get_column_letter

DB_PATH = r"D:\TRAE\mat-extract\server\data\mat-extract.db"
PROJECT_ID = "a1d20a97-95a9-4a9a-91de-8161c2304cc4"
FIELD_CONFIG_ID = "9c51a657-baab-420c-b560-2c6c08ef300e"
OUTPUT_DIR = r"W:\数据\文献\低密度钢_交付文件"

def clean_value(val):
    """清理字段值，去除控制字符和多余空白"""
    if val is None:
        return ""
    if isinstance(val, (dict, list)):
        return json.dumps(val, ensure_ascii=False)
    if isinstance(val, (int, float, bool)):
        return val
    s = str(val)
    # 移除控制字符（保留 \n \t）
    s = ''.join(c for c in s if ord(c) >= 32 or c in '\n\t')
    # 压缩过多空白
    s = re.sub(r'\n{3,}', '\n\n', s)
    s = s.strip()
    return s

def get_field_config(conn):
    """获取字段配置：分区映射和字段顺序"""
    cur = conn.cursor()
    cur.execute("SELECT fields_json, categories_json FROM field_configs WHERE id=?", (FIELD_CONFIG_ID,))
    row = cur.fetchone()
    if not row:
        raise ValueError(f"Field config {FIELD_CONFIG_ID} not found")

    fields_list = json.loads(row[0]) if isinstance(row[0], str) else row[0]
    cats_raw = json.loads(row[1]) if isinstance(row[1], str) else row[1]

    # 构建分区顺序: [(分区编号, 分区名称, [字段名列表])]
    partitions = []
    for key in sorted(cats_raw.keys()):
        cat_data = cats_raw[key]
        if isinstance(cat_data, dict):
            part_name = cat_data.get('name', key)
            part_fields = cat_data.get('fields', [])
        else:
            part_name = key
            part_fields = cat_data if isinstance(cat_data, list) else []

        partitions.append((key, part_name, part_fields))

    return fields_list, partitions

def extract_records(conn):
    """从数据库提取所有低密度钢项目的合并结果"""
    cur = conn.cursor()
    cur.execute("""
        SELECT id, title, original_file_name, merged_result, created_at
        FROM extraction_tasks
        WHERE project_id = ?
        AND merged_result IS NOT NULL
        AND merged_result != ''
        ORDER BY original_file_name
    """, (PROJECT_ID,))

    records = []
    task_count = 0
    skip_count = 0

    for row in cur.fetchall():
        task_id, title, file_name, merged_json, created_at = row
        task_count += 1

        try:
            merged = json.loads(merged_json)
        except json.JSONDecodeError:
            skip_count += 1
            continue

        model_a = merged.get('model_a', [])
        model_b = merged.get('model_b', [])

        for rec_idx, rec in enumerate(model_a):
            grade = rec.get('牌号', f'未知牌号_{task_count}_{rec_idx+1}')
            fields_data = rec.get('fields', {})

            # 构建字段值映射
            field_values = {}
            for fname, fdata in fields_data.items():
                if isinstance(fdata, dict):
                    val = fdata.get('value', '')
                else:
                    val = fdata
                field_values[fname] = clean_value(val)

            # 补充元数据
            field_values['_source_file'] = file_name or title
            field_values['_task_id'] = task_id
            field_values['_record_index'] = rec_idx + 1
            field_values['_created_at'] = created_at or ''
            field_values['_steel_grade'] = grade

            # 合并 model_b 中对应记录的值（如果有差异）
            if rec_idx < len(model_b):
                mb_fields = model_b[rec_idx].get('fields', {})
                for fname, fdata in mb_fields.items():
                    if isinstance(fdata, dict):
                        mb_val = fdata.get('value', '')
                    else:
                        mb_val = fdata
                    mb_val = clean_value(mb_val)
                    # 如果 model_a 的值为空但 model_b 有值，补充
                    if not field_values.get(fname) and mb_val:
                        field_values[fname] = mb_val

            records.append(field_values)

    print(f"任务总数: {task_count}, 跳过: {skip_count}, 提取记录数: {len(records)}")
    return records

def build_excel(records, fields_list, partitions):
    """构建 Excel 工作簿"""
    wb = Workbook()
    ws = wb.active
    ws.title = "低密度钢文献数据"

    # 样式定义
    header_font = Font(name='Arial', size=11, bold=True)
    data_font = Font(name='Arial', size=11)
    header_align = Alignment(horizontal='center', vertical='center', wrap_text=True)
    data_align = Alignment(vertical='top', wrap_text=False)

    # === 多行表头 ===
    # Row 1: 分区编号 (A, B, C, ...)
    # Row 2: 分区名称 (数据来源信息, 材料基本信息, ...)
    # Row 3: 字段名称 (keyword, title, doi, ...)

    # 追溯元数据列
    meta_fields = [
        ('TRACE', '追溯信息', '_source_file', '源文件名'),
        ('TRACE', '追溯信息', '_task_id', '任务ID'),
        ('TRACE', '追溯信息', '_record_index', '记录序号'),
        ('TRACE', '追溯信息', '_created_at', '提取时间'),
        ('TRACE', '追溯信息', '_steel_grade', '牌号'),
    ]

    col_idx = 1

    # 写分区编号和名称
    for part_key, part_name, part_fields in partitions:
        for fname in part_fields:
            ws.cell(row=1, column=col_idx, value=part_key).font = header_font
            ws.cell(row=1, column=col_idx).alignment = header_align
            ws.cell(row=2, column=col_idx, value=part_name).font = header_font
            ws.cell(row=2, column=col_idx).alignment = header_align
            ws.cell(row=3, column=col_idx, value=fname).font = header_font
            ws.cell(row=3, column=col_idx).alignment = header_align
            col_idx += 1

    # 追溯信息列
    for part_key, part_name, field_key, field_label in meta_fields:
        ws.cell(row=1, column=col_idx, value=part_key).font = header_font
        ws.cell(row=1, column=col_idx).alignment = header_align
        ws.cell(row=2, column=col_idx, value=part_name).font = header_font
        ws.cell(row=2, column=col_idx).alignment = header_align
        ws.cell(row=3, column=col_idx, value=field_label).font = header_font
        ws.cell(row=3, column=col_idx).alignment = header_align
        col_idx += 1

    total_cols = col_idx - 1

    # 合并分区单元格（同分区的连续列）
    start_col = 1
    current_part = None
    for col in range(1, total_cols + 1):
        part_val = ws.cell(row=1, column=col).value
        if part_val != current_part:
            if col > 1 and current_part is not None:
                end_col = col - 1
                if end_col > start_col:
                    ws.merge_cells(start_row=1, start_column=start_col, end_row=1, end_column=end_col)
                    ws.merge_cells(start_row=2, start_column=start_col, end_row=2, end_column=end_col)
            current_part = part_val
            start_col = col

    # 合并最后一组
    if start_col < total_cols:
        ws.merge_cells(start_row=1, start_column=start_col, end_row=1, end_column=total_cols)
        ws.merge_cells(start_row=2, start_column=start_col, end_row=2, end_column=total_cols)

    # === 写数据行 ===
    # 构建字段顺序映射
    field_order = []
    for part_key, part_name, part_fields in partitions:
        for fname in part_fields:
            field_order.append(fname)
    for _, _, field_key, _ in meta_fields:
        field_order.append(field_key)

    for row_idx, rec in enumerate(records, start=4):
        for col_idx, fname in enumerate(field_order, start=1):
            val = rec.get(fname, '')
            cell = ws.cell(row=row_idx, column=col_idx, value=val)
            cell.font = data_font
            cell.alignment = data_align

    # === 列宽设置 ===
    for col in range(1, total_cols + 1):
        ws.column_dimensions[get_column_letter(col)].width = 18

    # 追溯信息列加宽
    ws.column_dimensions[get_column_letter(total_cols - 1)].width = 30  # 源文件名
    ws.column_dimensions[get_column_letter(total_cols)].width = 15  # 牌号

    # 冻结表头
    ws.freeze_panes = 'C4'

    # 设置行高
    ws.row_dimensions[1].height = 22
    ws.row_dimensions[2].height = 22
    ws.row_dimensions[3].height = 20

    return wb, total_cols, len(records)

def main():
    print(f"=== 低密度钢文献数据 Excel 导出 ===")
    print(f"时间: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
    print(f"数据库: {DB_PATH}")
    print()

    if not os.path.exists(DB_PATH):
        print(f"ERROR: 数据库不存在: {DB_PATH}")
        sys.exit(1)

    conn = sqlite3.connect(DB_PATH)

    # 1. 获取字段配置
    print("1. 加载字段配置...")
    fields_list, partitions = get_field_config(conn)
    total_fields = sum(len(pf) for _, _, pf in partitions)
    print(f"   字段总数: {len(fields_list)}, 分区数: {len(partitions)}, 分区字段合计: {total_fields}")

    # 2. 提取数据
    print("\n2. 提取数据记录...")
    records = extract_records(conn)

    if not records:
        print("ERROR: 没有找到任何记录")
        conn.close()
        sys.exit(1)

    # 3. 统计字段覆盖率
    print("\n3. 字段覆盖率统计...")
    field_coverage = {}
    for fname in fields_list:
        count = sum(1 for r in records if r.get(fname))
        field_coverage[fname] = count

    high_cov = sum(1 for f, c in field_coverage.items() if c > len(records) * 0.5)
    mid_cov = sum(1 for f, c in field_coverage.items() if len(records) * 0.1 < c <= len(records) * 0.5)
    low_cov = sum(1 for f, c in field_coverage.items() if 0 < c <= len(records) * 0.1)
    zero_cov = sum(1 for f, c in field_coverage.items() if c == 0)

    print(f"   高覆盖(>50%): {high_cov} 字段")
    print(f"   中覆盖(10-50%): {mid_cov} 字段")
    print(f"   低覆盖(<10%): {low_cov} 字段")
    print(f"   零覆盖(0%): {zero_cov} 字段")

    # 输出零覆盖字段
    zero_fields = [f for f, c in field_coverage.items() if c == 0]
    if zero_fields:
        print(f"   零覆盖字段: {zero_fields}")

    # 4. 构建 Excel
    print("\n4. 构建 Excel...")
    wb, total_cols, total_rows = build_excel(records, fields_list, partitions)
    print(f"   列数: {total_cols}, 行数: {total_rows} (不含表头)")

    # 5. 保存
    timestamp = datetime.now().strftime('%Y%m%d_%H%M%S')
    output_file = os.path.join(OUTPUT_DIR, f"export_{timestamp}.xlsx")
    print(f"\n5. 保存到: {output_file}")
    wb.save(output_file)
    file_size = os.path.getsize(output_file) / (1024 * 1024)
    print(f"   文件大小: {file_size:.1f} MB")

    # 6. 输出 JSON 汇总
    summary = {
        "export_time": datetime.now().strftime('%Y-%m-%d %H:%M:%S'),
        "output_file": output_file,
        "file_size_mb": round(file_size, 1),
        "total_records": total_rows,
        "total_fields": len(fields_list),
        "total_partitions": len(partitions),
        "total_columns": total_cols,
        "field_coverage": {
            "high": high_cov,
            "mid": mid_cov,
            "low": low_cov,
            "zero": zero_cov,
            "zero_fields": zero_fields
        },
        "partitions": [
            {"key": k, "name": n, "field_count": len(f)}
            for k, n, f in partitions
        ]
    }

    summary_file = os.path.join(OUTPUT_DIR, f"export_summary_{timestamp}.json")
    with open(summary_file, 'w', encoding='utf-8') as f:
        json.dump(summary, f, ensure_ascii=False, indent=2)
    print(f"   汇总信息: {summary_file}")

    conn.close()
    print(f"\n=== 导出完成 ===")

if __name__ == '__main__':
    main()

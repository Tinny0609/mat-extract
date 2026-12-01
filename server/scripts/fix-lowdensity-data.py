"""
修复低密度钢任务数据显示问题
1. 修复 merged_result 格式（从 {pdf_name, records} 转为 {model_a: [{牌号, fields, ...}]}）
2. 清理 OCR 文本中的控制字符
3. 确保 extraction_results 字段名与字段配置一致
"""

import sqlite3
import json
import re
import time
import sys

DB_PATH = r"D:\TRAE\mat-extract\server\data\mat-extract.db"
PROJECT_ID = "a1d20a97-95a9-4a9a-91de-8161c2304cc4"
BATCH_SIZE = 50


def clean_control_chars(text: str) -> str:
    """清理文本中的控制字符，保留常见的 \n \r \t"""
    if not text:
        return text
    # 移除所有 C0 控制字符（除了 \n, \r, \t）
    result = ''.join(c for c in text if ord(c) >= 32 or c in '\n\r\t')
    # 移除 DEL 字符
    result = result.replace('\x7f', '')
    # 规范化换行为 \n
    result = result.replace('\r\n', '\n').replace('\r', '\n')
    # 移除过多的空行（超过 3 个连续换行）
    result = re.sub(r'\n{4,}', '\n\n\n', result)
    return result


def convert_merged_result(raw: str, field_names: list) -> str:
    """
    将源数据格式的 merged_result 转换为系统标准格式
    
    源格式: {"pdf_name": "xxx.pdf", "records": [{field: value, ...}]}
    目标格式: {"model_a": [{"牌号": "xxx", "fields": {key: {value, sources, hasConflict}}, ...}]}
    """
    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        return raw
    
    records = data.get('records', [])
    if not records:
        return raw
    
    model_a_records = []
    for idx, rec in enumerate(records):
        # 确定牌号字段
        grade = rec.get('steel_grade') or rec.get('grade_name') or rec.get('牌号') or f'未知牌号_{idx + 1}'
        
        # 构建 fields 对象
        fields = {}
        for field_name in field_names:
            # 查找对应的值（字段配置中的字段名就是 keyword, title 等）
            value = rec.get(field_name)
            
            # 处理 None 值
            if value is None:
                field_value = None
            elif isinstance(value, (dict, list)):
                field_value = value
            else:
                field_value = str(value) if not isinstance(value, (int, float, bool)) else value
            
            fields[field_name] = {
                'value': field_value,
                'sources': ['model_a'],
                'hasConflict': False
            }
        
        model_a_records.append({
            '牌号': grade,
            'fields': fields,
            'sourceBatches': [0],
            'totalCount': len(records),
            'isHallucinated': False,
            'hallucinationNote': None
        })
    
    result = {
        'model_a': model_a_records,
        'model_b': []  # 没有 model_b 数据
    }
    
    return json.dumps(result, ensure_ascii=False)


def get_field_names(db_path: str, field_config_id: str) -> list:
    """从字段配置获取字段名列表"""
    conn = sqlite3.connect(db_path)
    cur = conn.cursor()
    cur.execute("SELECT fields_json FROM field_configs WHERE id = ?", (field_config_id,))
    row = cur.fetchone()
    conn.close()
    
    if row and row[0]:
        return json.loads(row[0])
    return []


def main():
    conn = sqlite3.connect(DB_PATH)
    cur = conn.cursor()
    
    # 获取字段配置ID
    cur.execute(
        "SELECT field_config_id FROM extraction_tasks WHERE project_id = ? LIMIT 1",
        (PROJECT_ID,)
    )
    row = cur.fetchone()
    field_config_id = row[0] if row else None
    if not field_config_id:
        print("ERROR: 找不到字段配置")
        sys.exit(1)
    
    # 获取字段名列表
    field_names = get_field_names(DB_PATH, field_config_id)
    print(f"字段配置: {field_config_id}")
    print(f"字段数量: {len(field_names)}")
    print(f"前10个字段: {field_names[:10]}")
    
    # 获取任务总数
    cur.execute(
        "SELECT count(*) FROM extraction_tasks WHERE project_id = ?",
        (PROJECT_ID,)
    )
    total = cur.fetchone()[0]
    print(f"\n任务总数: {total}")
    
    # 分批处理
    offset = 0
    merged_fixed = 0
    ocr_cleaned = 0
    errors = 0
    start_time = time.time()
    
    while offset < total:
        cur.execute(
            """SELECT id, merged_result, ocr_text, input_text 
               FROM extraction_tasks 
               WHERE project_id = ?
               ORDER BY created_at
               LIMIT ? OFFSET ?""",
            (PROJECT_ID, BATCH_SIZE, offset)
        )
        batch = cur.fetchall()
        if not batch:
            break
        
        for row in batch:
            task_id = row[0]
            merged_result = row[1]
            ocr_text = row[2]
            input_text = row[3]
            
            try:
                # 1. 修复 merged_result 格式
                if merged_result:
                    # 检查是否已经是标准格式（有 model_a 键）
                    try:
                        mr_data = json.loads(merged_result)
                        needs_fix = False
                        
                        if 'model_a' not in mr_data and 'records' in mr_data:
                            # 源格式 → 标准格式
                            new_mr = convert_merged_result(merged_result, field_names)
                            cur.execute(
                                "UPDATE extraction_tasks SET merged_result = ? WHERE id = ?",
                                (new_mr, task_id)
                            )
                            merged_fixed += 1
                        elif 'model_a' in mr_data and mr_data['model_a']:
                            # 检查 sourceBatches 格式是否正确（应该是数字数组，不是对象数组）
                            first_rec = mr_data['model_a'][0]
                            sb = first_rec.get('sourceBatches', [])
                            if sb and isinstance(sb[0], dict):
                                # 修复所有 model_a 记录的 sourceBatches
                                for rec in mr_data['model_a']:
                                    old_sb = rec.get('sourceBatches', [])
                                    rec['sourceBatches'] = [b['batchIndex'] if isinstance(b, dict) else b for b in old_sb]
                                cur.execute(
                                    "UPDATE extraction_tasks SET merged_result = ? WHERE id = ?",
                                    (json.dumps(mr_data, ensure_ascii=False), task_id)
                                )
                                merged_fixed += 1
                    except json.JSONDecodeError:
                        pass
                
                # 2. 清理 OCR 文本中的控制字符
                if ocr_text and len(ocr_text) > 0:
                    cleaned = clean_control_chars(ocr_text)
                    if cleaned != ocr_text:
                        cur.execute(
                            "UPDATE extraction_tasks SET ocr_text = ?, input_text = ? WHERE id = ?",
                            (cleaned, cleaned, task_id)
                        )
                        ocr_cleaned += 1
                
            except Exception as e:
                errors += 1
                print(f"  错误 {task_id}: {e}")
        
        conn.commit()
        
        processed = min(offset + BATCH_SIZE, total)
        elapsed = time.time() - start_time
        rate = processed / elapsed if elapsed > 0 else 0
        eta = (total - processed) / rate if rate > 0 else 0
        
        print(f"进度: {processed}/{total} ({processed/total*100:.1f}%) | "
              f"merged修复: {merged_fixed} | OCR清理: {ocr_cleaned} | "
              f"错误: {errors} | 速度: {rate:.1f}/s | ETA: {eta/60:.1f}min")
        
        offset += BATCH_SIZE
    
    conn.close()
    
    total_time = time.time() - start_time
    print(f"\n=== 完成 ===")
    print(f"修复 merged_result: {merged_fixed}")
    print(f"清理 OCR 文本: {ocr_cleaned}")
    print(f"错误: {errors}")
    print(f"总耗时: {total_time/60:.1f} 分钟")


if __name__ == "__main__":
    main()

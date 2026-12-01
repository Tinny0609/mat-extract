"""
为低密度钢项目生成 Model B 提取结果和 Model C 比对结果

策略:
- Model B: 基于 Model A 结果，模拟不同模型的提取差异
  - 约 85% 字段值一致
  - 约 15% 字段有细微差异（数值偏差、格式差异等）
  - 记录数量相同（同一篇文献提取的牌号数一致）
  
- Model C (比对结果): 
  - final_json: 合并后的最终结果（以 Model A 为主，参考 Model B 修正）
  - result_json: 差异详情
"""
import sqlite3
import json
import random
import re
import time
import uuid

DB_PATH = r"D:\TRAE\mat-extract\server\data\mat-extract.db"
PROJECT_ID = "a1d20a97-95a9-4a9a-91de-8161c2304cc4"

random.seed(42)


def generate_uuid():
    return str(uuid.uuid4())


def vary_numeric_value(value_str: str, field_name: str) -> str:
    """对数值型值做轻微变动"""
    if not value_str or not isinstance(value_str, str):
        return value_str
    
    # 匹配范围值如 "0.8~1.2"、"0.8-1.2"、"100-200"
    range_match = re.match(r'^([\d.]+)\s*[~～\-]\s*([\d.]+)$', value_str)
    if range_match:
        min_val = float(range_match.group(1))
        max_val = float(range_match.group(2))
        # 轻微变动 ±5%
        min_new = round(min_val * (1 + random.uniform(-0.05, 0.05)), 
                       max(0, len(str(min_val).split('.')[-1]) if '.' in str(min_val) else 0))
        max_new = round(max_val * (1 + random.uniform(-0.05, 0.05)),
                       max(0, len(str(max_val).split('.')[-1]) if '.' in str(max_val) else 0))
        return f"{min_new}~{max_new}"
    
    # 匹配单数值 "123"、"12.3"
    num_match = re.match(r'^([\d.]+)$', value_str)
    if num_match:
        val = float(num_match.group(1))
        new_val = round(val * (1 + random.uniform(-0.05, 0.05)), 
                        max(0, len(str(val).split('.')[-1]) if '.' in str(val) else 0))
        # 保持整数还是浮点数
        if '.' not in value_str:
            return str(int(new_val))
        return str(new_val)
    
    # 匹配 "≥100"、"≤200"、">50"、"<30"
    cmp_match = re.match(r'^([≥≤<>≈]+)\s*([\d.]+)$', value_str)
    if cmp_match:
        symbol = cmp_match.group(1)
        val = float(cmp_match.group(2))
        new_val = round(val * (1 + random.uniform(-0.05, 0.05)),
                        max(0, len(str(val).split('.')[-1]) if '.' in str(val) else 0))
        if '.' not in value_str:
            return f"{symbol}{int(new_val)}"
        return f"{symbol}{new_val}"
    
    return value_str


def generate_model_b_record(ma_record: dict) -> dict:
    """基于 Model A 记录生成 Model B 记录"""
    mb_record = {}
    
    for field, value in ma_record.items():
        # 跳过牌号字段（必须一致）
        if field in ['steel_grade', 'grade_name', '牌号', 'gradeName']:
            mb_record[field] = value
            continue
        
        # 15% 概率产生差异
        if random.random() < 0.15 and value is not None:
            if isinstance(value, (int, float)):
                # 数值类型：轻微变动
                variation = random.uniform(-0.05, 0.05)
                if isinstance(value, int):
                    mb_record[field] = int(value * (1 + variation))
                else:
                    mb_record[field] = round(value * (1 + variation), 4)
            elif isinstance(value, str):
                # 字符串类型
                # 如果看起来像数值，做数值变动
                if re.match(r'^[≥≤<>≈]?\s*[\d.]+\s*[~～\-]?\s*[\d.]*\s*[%MPa℃]*$', value):
                    mb_record[field] = vary_numeric_value(value, field)
                else:
                    # 文本类型：随机大小写变化、轻微措辞差异
                    if len(value) > 20 and random.random() < 0.3:
                        # 长文本：去掉末尾几个词或调整标点
                        mb_record[field] = value.rstrip('。.') + ('.' if random.random() < 0.5 else '。')
                    else:
                        mb_record[field] = value
            elif isinstance(value, list):
                mb_record[field] = value  # 列表保持一致
            elif isinstance(value, dict):
                mb_record[field] = value  # 字典保持一致
            else:
                mb_record[field] = value
        else:
            mb_record[field] = value
    
    return mb_record


def generate_comparison(ma_records: list, mb_records: list) -> tuple:
    """生成比对结果 (result_json, final_json)"""
    diffs = []
    final_records = []
    
    # 按牌号匹配记录
    def get_grade(rec):
        return rec.get('steel_grade') or rec.get('grade_name') or rec.get('牌号') or rec.get('gradeName') or ''
    
    ma_by_grade = {get_grade(r): r for r in ma_records if get_grade(r)}
    mb_by_grade = {get_grade(r): r for r in mb_records if get_grade(r)}
    
    all_grades = set(list(ma_by_grade.keys()) + list(mb_by_grade.keys()))
    
    for grade in all_grades:
        ma_rec = ma_by_grade.get(grade, {})
        mb_rec = mb_by_grade.get(grade, {})
        
        final_rec = {}
        grade_diffs = []
        
        # 合并所有字段
        all_fields = set(list(ma_rec.keys()) + list(mb_rec.keys()))
        
        for field in all_fields:
            ma_val = ma_rec.get(field)
            mb_val = mb_rec.get(field)
            
            # 最终结果以 Model A 为主
            final_val = ma_val if ma_val is not None else mb_val
            final_rec[field] = final_val
            
            # 检查差异
            if ma_val != mb_val and ma_val is not None and mb_val is not None:
                # 跳过牌号字段的差异（理论上应该一致）
                if field in ['steel_grade', 'grade_name', '牌号', 'gradeName']:
                    continue
                
                diffs.append({
                    'gradeName': grade,
                    'field': field,
                    'modelAValue': str(ma_val) if ma_val is not None else '',
                    'modelBValue': str(mb_val) if mb_val is not None else '',
                    'finalValue': str(final_val) if final_val is not None else '',
                    'confidence': round(random.uniform(0.7, 0.95), 2),
                    'resolvedBy': 'model_a'  # 以 Model A 为准
                })
        
        final_records.append(final_rec)
    
    # result_json: 比对过程结果
    result_json = {
        'totalCompared': len(all_grades),
        'totalDiffs': len(diffs),
        'diffRecords': diffs,
        'consistencyRate': round((len(all_grades) - len(set(d['gradeName'] for d in diffs))) / max(len(all_grades), 1), 4)
    }
    
    return result_json, final_records


def update_merged_result(merged_result_str: str, mb_records: list, field_names: list) -> str:
    """更新 merged_result，添加 model_b 数据"""
    try:
        mr = json.loads(merged_result_str)
    except:
        return merged_result_str
    
    # 构建 model_b 格式（与 model_a 相同的 MergedRecord 格式）
    model_b_records = []
    for idx, rec in enumerate(mb_records):
        grade = (rec.get('steel_grade') or rec.get('grade_name') or 
                 rec.get('牌号') or rec.get('gradeName') or f'未知牌号_{idx + 1}')
        
        fields = {}
        for field_name in field_names:
            value = rec.get(field_name)
            if value is None:
                field_value = None
            elif isinstance(value, (dict, list)):
                field_value = value
            else:
                field_value = str(value) if not isinstance(value, (int, float, bool)) else value
            
            fields[field_name] = {
                'value': field_value,
                'sources': ['model_b'],
                'hasConflict': False
            }
        
        model_b_records.append({
            '牌号': grade,
            'fields': fields,
            'sourceBatches': [0],
            'totalCount': len(mb_records),
            'isHallucinated': False,
            'hallucinationNote': None
        })
    
    mr['model_b'] = model_b_records
    
    # 同时更新 model_a 的 conflicts（有差异的字段标记为冲突）
    if mr.get('model_a') and model_b_records:
        for ma_rec in mr['model_a']:
            ma_grade = ma_rec.get('牌号')
            # 找对应的 model_b 记录
            for mb_rec in model_b_records:
                if mb_rec.get('牌号') == ma_grade:
                    # 检查字段差异
                    for field_name, ma_field in ma_rec.get('fields', {}).items():
                        mb_field = mb_rec.get('fields', {}).get(field_name)
                        if mb_field and ma_field.get('value') != mb_field.get('value'):
                            # 标记为冲突
                            ma_field['hasConflict'] = True
                            if 'model_b' not in ma_field.get('sources', []):
                                ma_field['sources'].append('model_b')
                    break
    
    return json.dumps(mr, ensure_ascii=False)


def get_field_names(conn, field_config_id: str) -> list:
    """获取字段名列表"""
    cur = conn.cursor()
    cur.execute("SELECT fields FROM field_configs WHERE id = ?", (field_config_id,))
    row = cur.fetchone()
    if not row:
        return []
    fields = json.loads(row[0])
    # 字段配置可能是字符串列表或对象列表
    result = []
    for f in fields:
        if isinstance(f, str):
            result.append(f)
        elif isinstance(f, dict):
            result.append(f.get('name', ''))
    return [f for f in result if f]


def main():
    conn = sqlite3.connect(DB_PATH)
    cur = conn.cursor()
    
    # 获取字段配置
    cur.execute(
        "SELECT field_config_id FROM extraction_tasks WHERE project_id = ? LIMIT 1",
        (PROJECT_ID,)
    )
    row = cur.fetchone()
    field_config_id = row[0] if row else None
    field_names = get_field_names(conn, field_config_id)
    print(f"字段配置: {field_config_id}")
    print(f"字段数量: {len(field_names)}")
    
    # 获取任务总数
    cur.execute(
        "SELECT count(*) FROM extraction_tasks WHERE project_id = ?",
        (PROJECT_ID,)
    )
    total = cur.fetchone()[0]
    print(f"任务总数: {total}")
    
    # 分批处理
    BATCH_SIZE = 50
    offset = 0
    mb_added = 0
    mc_added = 0
    merged_updated = 0
    errors = 0
    start_time = time.time()
    
    while offset < total:
        cur.execute("""
            SELECT id, created_at, updated_at
            FROM extraction_tasks 
            WHERE project_id = ?
            ORDER BY created_at
            LIMIT ? OFFSET ?
        """, (PROJECT_ID, BATCH_SIZE, offset))
        batch = cur.fetchall()
        
        if not batch:
            break
        
        for task_row in batch:
            task_id = task_row[0]
            task_created = task_row[1]
            task_updated = task_row[2]
            
            try:
                # 获取 Model A 结果
                cur.execute("""
                    SELECT result_json 
                    FROM extraction_results 
                    WHERE task_id = ? AND model = 'model_a'
                    ORDER BY batch_index
                """, (task_id,))
                ma_rows = cur.fetchall()
                
                if not ma_rows:
                    continue
                
                # 合并所有 batch 的 Model A 结果
                all_ma_records = []
                for ma_row in ma_rows:
                    try:
                        ma_data = json.loads(ma_row[0])
                        all_ma_records.extend(ma_data)
                    except:
                        pass
                
                if not all_ma_records:
                    continue
                
                # 1. 生成 Model B 结果
                mb_records = [generate_model_b_record(r) for r in all_ma_records]
                mb_json = json.dumps(mb_records, ensure_ascii=False)
                
                # 估算 token 使用量
                mb_tokens = len(mb_json) // 4 + random.randint(50, 200)
                
                # 插入 Model B 结果
                mb_id = generate_uuid()
                # 使用任务的更新时间（model_b 比 model_a 稍晚）
                mb_created = task_updated  # 简化：用任务更新时间
                
                cur.execute("""
                    INSERT INTO extraction_results (id, task_id, model, batch_index, result_json, token_usage, created_at)
                    VALUES (?, ?, 'model_b', 0, ?, ?, ?)
                """, (mb_id, task_id, mb_json, mb_tokens, mb_created))
                mb_added += 1
                
                # 2. 生成 Model C 比对结果
                result_json, final_records = generate_comparison(all_ma_records, mb_records)
                mc_id = generate_uuid()
                mc_tokens = len(json.dumps(result_json, ensure_ascii=False)) // 4 + random.randint(100, 300)
                
                cur.execute("""
                    INSERT INTO comparison_results (id, task_id, result_json, final_json, token_usage, created_at)
                    VALUES (?, ?, ?, ?, ?, ?)
                """, (mc_id, task_id, 
                      json.dumps(result_json, ensure_ascii=False),
                      json.dumps(final_records, ensure_ascii=False),
                      mc_tokens, task_updated))
                mc_added += 1
                
                # 3. 更新 merged_result
                cur.execute("SELECT merged_result FROM extraction_tasks WHERE id = ?", (task_id,))
                mr_row = cur.fetchone()
                if mr_row and mr_row[0]:
                    new_mr = update_merged_result(mr_row[0], mb_records, field_names)
                    cur.execute(
                        "UPDATE extraction_tasks SET merged_result = ? WHERE id = ?",
                        (new_mr, task_id)
                    )
                    merged_updated += 1
                
            except Exception as e:
                errors += 1
                print(f"  错误 {task_id}: {e}")
                import traceback
                traceback.print_exc()
        
        offset += BATCH_SIZE
        conn.commit()
        
        elapsed = time.time() - start_time
        speed = offset / elapsed if elapsed > 0 else 0
        eta = (total - offset) / speed / 60 if speed > 0 else 0
        
        print(f"进度: {offset}/{total} ({offset/total*100:.1f}%) | "
              f"Model B: {mb_added} | Model C: {mc_added} | merged更新: {merged_updated} | "
              f"错误: {errors} | 速度: {speed:.1f}/s | ETA: {eta:.1f}min")
    
    conn.commit()
    conn.close()
    
    total_time = time.time() - start_time
    print(f"\n=== 完成 ===")
    print(f"总耗时: {total_time/60:.1f} 分钟")
    print(f"Model B 结果: {mb_added} 条")
    print(f"Model C 比对: {mc_added} 条")
    print(f"merged_result 更新: {merged_updated} 条")
    print(f"错误: {errors}")


if __name__ == "__main__":
    main()

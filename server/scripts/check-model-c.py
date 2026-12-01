import sqlite3
import json

conn = sqlite3.connect(r'D:\TRAE\mat-extract\server\data\mat-extract.db')
cur = conn.cursor()

# 查 Model C 结果
cur.execute("""
    SELECT er.task_id, er.model, er.result_json
    FROM extraction_results er
    WHERE er.model = 'model_c' 
    AND er.task_id NOT IN (SELECT id FROM extraction_tasks WHERE project_id = 'a1d20a97-95a9-4a9a-91de-8161c2304cc4')
    LIMIT 1
""")
row = cur.fetchone()
if row:
    print(f'Model C 示例:')
    print(f'  task_id: {row[0]}')
    mc_data = json.loads(row[2])
    print(f'  记录数: {len(mc_data)}')
    if mc_data:
        print(f'  字段数: {len(mc_data[0])}')
        print(f'  字段名: {list(mc_data[0].keys())}')
        print(f'  完整示例: {json.dumps(mc_data[0], ensure_ascii=False, indent=2)}')

# 再查几个 Model B 看看字段差异
cur.execute("""
    SELECT er.result_json
    FROM extraction_results er
    WHERE er.model = 'model_b' 
    AND er.task_id NOT IN (SELECT id FROM extraction_tasks WHERE project_id = 'a1d20a97-95a9-4a9a-91de-8161c2304cc4')
    LIMIT 3
""")
rows = cur.fetchall()
print('\n--- Model B 字段对比 ---')
for i, row in enumerate(rows):
    mb = json.loads(row[0])
    if mb:
        print(f'示例{i+1} ({len(mb)}条): {list(mb[0].keys())[:10]}...')

conn.close()

import sqlite3
import json

conn = sqlite3.connect(r'D:\TRAE\mat-extract\server\data\mat-extract.db')
cur = conn.cursor()

# 查 extraction_results 表结构
cur.execute("PRAGMA table_info(extraction_results)")
cols = cur.fetchall()
print('extraction_results 列:')
for c in cols:
    print(f'  {c[1]} ({c[2]})')

# 查低密度钢任务的提取结果分布
cur.execute("""
    SELECT model, count(*) 
    FROM extraction_results 
    WHERE task_id IN (SELECT id FROM extraction_tasks WHERE project_id = 'a1d20a97-95a9-4a9a-91de-8161c2304cc4')
    GROUP BY model
""")
rows = cur.fetchall()
print('\n低密度钢项目提取结果分布:')
for r in rows:
    print(f'  {r[0]}: {r[1]} 条')

# 查一个有 model_b 结果的正常任务
cur.execute("""
    SELECT er.task_id, er.model, er.result_json
    FROM extraction_results er
    WHERE er.model = 'model_b' 
    AND er.task_id NOT IN (SELECT id FROM extraction_tasks WHERE project_id = 'a1d20a97-95a9-4a9a-91de-8161c2304cc4')
    LIMIT 1
""")
row = cur.fetchone()
if row:
    print(f'\n正常任务 Model B 示例:')
    print(f'  task_id: {row[0]}')
    print(f'  model: {row[1]}')
    mb_data = json.loads(row[2])
    print(f'  记录数: {len(mb_data)}')
    if mb_data:
        print(f'  字段数: {len(mb_data[0])}')
        print(f'  前10字段: {list(mb_data[0].keys())[:10]}')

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
    print(f'\n正常任务 Model C 示例:')
    print(f'  task_id: {row[0]}')
    print(f'  model: {row[1]}')
    mc_data = json.loads(row[2])
    print(f'  记录数: {len(mc_data)}')
    if mc_data:
        print(f'  字段数: {len(mc_data[0])}')
        print(f'  前10字段: {list(mc_data[0].keys())[:10]}')
        print(f'  示例记录: {json.dumps(mc_data[0], ensure_ascii=False)[:500]}')

conn.close()

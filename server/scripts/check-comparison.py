import sqlite3
import json

conn = sqlite3.connect(r'D:\TRAE\mat-extract\server\data\mat-extract.db')
cur = conn.cursor()

# 查 comparison_results 表结构
cur.execute("PRAGMA table_info(comparison_results)")
cols = cur.fetchall()
print('comparison_results 列:')
for c in cols:
    print(f'  {c[1]} ({c[2]})')

# 统计
cur.execute("SELECT count(*) FROM comparison_results")
print(f'\n总比对结果数: {cur.fetchone()[0]}')

cur.execute("""
    SELECT count(*) 
    FROM comparison_results 
    WHERE task_id IN (SELECT id FROM extraction_tasks WHERE project_id = 'a1d20a97-95a9-4a9a-91de-8161c2304cc4')
""")
print(f'低密度钢比对结果数: {cur.fetchone()[0]}')

# 查一个正常的比对结果
cur.execute("""
    SELECT cr.task_id, cr.result_json, cr.final_json
    FROM comparison_results cr
    WHERE cr.task_id NOT IN (SELECT id FROM extraction_tasks WHERE project_id = 'a1d20a97-95a9-4a9a-91de-8161c2304cc4')
    LIMIT 1
""")
row = cur.fetchone()
if row:
    tid, result_json, final_json = row
    print(f'\n正常比对结果示例 ({tid}):')
    
    if result_json:
        result = json.loads(result_json)
        print(f'  result_json 类型: {type(result).__name__}')
        if isinstance(result, list):
            print(f'  result_json 记录数: {len(result)}')
            if result:
                print(f'  字段名: {list(result[0].keys())}')
                print(f'  示例: {json.dumps(result[0], ensure_ascii=False)[:300]}')
    
    if final_json:
        final = json.loads(final_json)
        print(f'\n  final_json 类型: {type(final).__name__}')
        if isinstance(final, list):
            print(f'  final_json 记录数: {len(final)}')
            if final:
                print(f'  字段名: {list(final[0].keys())}')
                print(f'  示例: {json.dumps(final[0], ensure_ascii=False)[:300]}')

conn.close()

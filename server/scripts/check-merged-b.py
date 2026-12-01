import sqlite3
import json

conn = sqlite3.connect(r'D:\TRAE\mat-extract\server\data\mat-extract.db')
cur = conn.cursor()

# 查 extraction_results 中所有 model 类型
cur.execute("SELECT model, count(*) FROM extraction_results GROUP BY model")
rows = cur.fetchall()
print('extraction_results 分布:')
for r in rows:
    print(f'  {r[0]}: {r[1]}')

# 看看前端 Model C 是怎么展示的
# 先查一个有 merged_result 且 model_b 不为空的任务
cur.execute("""
    SELECT id, title, merged_result
    FROM extraction_tasks 
    WHERE merged_result IS NOT NULL AND length(merged_result) > 100
    AND project_id != 'a1d20a97-95a9-4a9a-91de-8161c2304cc4'
    LIMIT 1
""")
row = cur.fetchone()
if row:
    tid, title, mr = row
    print(f'\n正常任务: {title} ({tid})')
    mr_data = json.loads(mr)
    print(f'  model_a: {len(mr_data.get("model_a", []))} 条')
    print(f'  model_b: {len(mr_data.get("model_b", []))} 条')
    
    # 看看 model_b 的完整结构
    if mr_data.get('model_b'):
        rec = mr_data['model_b'][0]
        print(f'\n  model_b 记录0:')
        print(f'    牌号: {rec.get("牌号")}')
        print(f'    fields数: {len(rec.get("fields", {}))}')
        print(f'    sourceBatches: {rec.get("sourceBatches")}')
        print(f'    totalCount: {rec.get("totalCount")}')
        print(f'    isHallucinated: {rec.get("isHallucinated")}')
        # 看看字段结构
        first_field = list(rec['fields'].keys())[0]
        print(f'    第一个字段 {first_field}: {json.dumps(rec["fields"][first_field], ensure_ascii=False)}')

conn.close()

import sqlite3
import json

conn = sqlite3.connect(r'D:\TRAE\mat-extract\server\data\mat-extract.db')
cur = conn.cursor()

# 统计各模型结果
cur.execute("SELECT count(*) FROM extraction_tasks WHERE model_b IS NOT NULL AND length(model_b) > 10")
print('有 Model B 结果:', cur.fetchone()[0])

cur.execute("SELECT count(*) FROM extraction_tasks WHERE model_c IS NOT NULL AND length(model_c) > 10")
print('有 Model C 结果:', cur.fetchone()[0])

# 找一个有 Model B 的任务（非低密度钢项目）
cur.execute("""
    SELECT id, title, model_b, model_c, merged_result 
    FROM extraction_tasks 
    WHERE model_b IS NOT NULL AND length(model_b) > 10 
    AND project_id != 'a1d20a97-95a9-4a9a-91de-8161c2304cc4'
    LIMIT 1
""")
row = cur.fetchone()
if row:
    tid, title, model_b, model_c, merged_result = row
    print(f'\n示例任务: {title} ({tid})')
    
    mb = json.loads(model_b)
    print(f'Model B 记录数: {len(mb)}')
    if mb:
        print(f'  字段数: {len(mb[0])}')
        print(f'  字段名: {list(mb[0].keys())[:15]}')
    
    if model_c:
        mc = json.loads(model_c)
        print(f'\nModel C 记录数: {len(mc)}')
        if mc:
            print(f'  字段数: {len(mc[0])}')
            print(f'  字段名: {list(mc[0].keys())[:15]}')
            print(f'  示例: {json.dumps(mc[0], ensure_ascii=False)[:500]}')
    
    if merged_result:
        mr = json.loads(merged_result)
        print(f'\nMerged model_a: {len(mr.get("model_a", []))} 条')
        print(f'Merged model_b: {len(mr.get("model_b", []))} 条')
        if mr.get('model_b'):
            rec = mr['model_b'][0]
            print(f'  model_b 记录0 牌号: {rec.get("牌号")}')
            print(f'  fields数: {len(rec.get("fields", {}))}')
            print(f'  sourceBatches: {rec.get("sourceBatches")}')
            print(f'  totalCount: {rec.get("totalCount")}')

conn.close()

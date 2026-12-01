import sqlite3
import json

conn = sqlite3.connect(r'D:\TRAE\mat-extract\server\data\mat-extract.db')
cur = conn.cursor()

# 低密度钢项目的任务模型结果情况
cur.execute("""
    SELECT 
        count(*) as total,
        sum(case when model_a IS NOT NULL AND length(model_a) > 10 then 1 else 0 end) as has_ma,
        sum(case when model_b IS NOT NULL AND length(model_b) > 10 then 1 else 0 end) as has_mb,
        sum(case when model_c IS NOT NULL AND length(model_c) > 10 then 1 else 0 end) as has_mc
    FROM extraction_tasks 
    WHERE project_id = 'a1d20a97-95a9-4a9a-91de-8161c2304cc4'
""")
row = cur.fetchone()
print('低密度钢项目:')
print(f'  总任务数: {row[0]}')
print(f'  有 Model A: {row[1]}')
print(f'  有 Model B: {row[2]}')
print(f'  有 Model C: {row[3]}')

# 取一个任务看看 model_b 和 model_c 内容
cur.execute("""
    SELECT id, title, model_a, model_b, model_c, merged_result
    FROM extraction_tasks 
    WHERE project_id = 'a1d20a97-95a9-4a9a-91de-8161c2304cc4'
    LIMIT 1
""")
row = cur.fetchone()
tid, title, ma, mb, mc, mr = row

print(f'\n任务: {title} ({tid})')
print(f'  model_a 长度: {len(ma) if ma else 0}')
print(f'  model_b 长度: {len(mb) if mb else 0}')
print(f'  model_c 长度: {len(mc) if mc else 0}')

if mb and len(mb) > 10:
    mb_data = json.loads(mb)
    print(f'\nModel B 记录数: {len(mb_data)}')
    if mb_data:
        print(f'  字段数: {len(mb_data[0])}')
        print(f'  字段名: {list(mb_data[0].keys())[:15]}')

if mc and len(mc) > 10:
    mc_data = json.loads(mc)
    print(f'\nModel C 记录数: {len(mc_data)}')
    if mc_data:
        print(f'  字段数: {len(mc_data[0])}')
        print(f'  字段名: {list(mc_data[0].keys())[:15]}')
        print(f'  示例: {json.dumps(mc_data[0], ensure_ascii=False)[:400]}')

if mr:
    mr_data = json.loads(mr)
    print(f'\nMerged:')
    print(f'  model_a: {len(mr_data.get("model_a", []))} 条')
    print(f'  model_b: {len(mr_data.get("model_b", []))} 条')

conn.close()

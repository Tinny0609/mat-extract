import sqlite3
conn = sqlite3.connect(r'd:\TRAE\mat-extract\server\data\mat-extract.db')
c = conn.cursor()

print('=== 当前模型配置 ===')
c.execute("SELECT id, name, provider, model_id FROM model_configs")
for row in c.fetchall():
    print(f'  {row[0]} | {row[1]} | {row[2]} | {row[3]}')

print('\n修改DeepSeek模型为 flash...')
c.execute("UPDATE model_configs SET model_id = 'deepseek-v4-flash' WHERE provider = 'deepseek'")
conn.commit()

print('修改完成！新配置：')
c.execute("SELECT id, name, provider, model_id FROM model_configs")
for row in c.fetchall():
    print(f'  {row[0]} | {row[1]} | {row[2]} | {row[3]}')

conn.close()

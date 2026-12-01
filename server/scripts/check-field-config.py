import sqlite3
import json

conn = sqlite3.connect(r'D:\TRAE\mat-extract\server\data\mat-extract.db')
cur = conn.cursor()
cur.execute("SELECT fields FROM field_configs WHERE id = ?", ('9c51a657-baab-420c-b560-2c6c08ef300e',))
row = cur.fetchone()
print('raw type:', type(row[0]))
fields = json.loads(row[0])
print('parsed type:', type(fields))
if isinstance(fields, list):
    print('list len:', len(fields))
    print('first item type:', type(fields[0]))
    print('first item:', json.dumps(fields[0], ensure_ascii=False))
elif isinstance(fields, dict):
    print('dict keys:', list(fields.keys())[:5])
conn.close()

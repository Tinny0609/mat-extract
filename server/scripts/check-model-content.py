import sqlite3

conn = sqlite3.connect(r'D:\TRAE\mat-extract\server\data\mat-extract.db')
cur = conn.cursor()
cur.execute("""
    SELECT model_a, model_b, model_c 
    FROM extraction_tasks 
    WHERE project_id = 'a1d20a97-95a9-4a9a-91de-8161c2304cc4' 
    LIMIT 1
""")
row = cur.fetchone()
print('model_a:', repr(row[0]))
print('model_b:', repr(row[1]))
print('model_c:', repr(row[2]))
conn.close()

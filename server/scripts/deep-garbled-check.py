"""
全面检查低密度钢任务中的乱码/编码问题
"""
import sqlite3
import json
import re
import unicodedata

DB_PATH = r"D:\TRAE\mat-extract\server\data\mat-extract.db"
PROJECT_ID = "a1d20a97-95a9-4a9a-91de-8161c2304cc4"


def check_garbled(text: str) -> dict:
    """检查文本中的乱码迹象"""
    issues = {}
    
    # 1. Unicode 替换字符 U+FFFD (�)
    replacement = text.count('\ufffd')
    if replacement > 0:
        issues['replacement_char'] = replacement
    
    # 2. UTF-8 Mojibake 模式（如Ã¥ = å, Ã¤ = ä 等）
    mojibake_patterns = [
        'Ã¥', 'Ã¤', 'Ã¶', 'Ã¼', 'ÃŸ', 'Ã©', 'Ã¨', 'Ãª', 'Ã«',
        'Ã®', 'Ã¯', 'Ã´', 'Ã¹', 'Ã»', 'Ã§', 'Ã±', 'Ãµ', 'Ã£', 'Ã¢', 'Ã ',
        'â', 'â', 'â', 'â', 'â', 'â', 'â¬', 'â¦',
        'â²', 'â³', 'â', 'â¹', 'âº'
    ]
    mojibake_count = 0
    for pat in mojibake_patterns:
        mojibake_count += text.count(pat)
    if mojibake_count > 0:
        issues['mojibake'] = mojibake_count
    
    # 3. 空字符/控制字符（除了常见的\n\r\t）
    control_chars = sum(1 for c in text if ord(c) < 32 and c not in '\n\r\t')
    if control_chars > 0:
        issues['control_chars'] = control_chars
    
    # 4. DEL 字符 (0x7F)
    del_chars = text.count('\x7f')
    if del_chars > 0:
        issues['del_chars'] = del_chars
    
    # 5. 孤立的代理项（不完整的 UTF-16 代理对）
    lone_surrogates = sum(1 for c in text if '\ud800' <= c <= '\udfff')
    if lone_surrogates > 0:
        issues['lone_surrogates'] = lone_surrogates
    
    # 6. 检查不可见的零宽字符过多
    zero_width = sum(1 for c in text if c in '\u200b\u200c\u200d\u200e\u200f\ufeff')
    if zero_width > 5:  # 少量是正常的
        issues['excess_zero_width'] = zero_width
    
    # 7. JSON 转义残留（如 \\n 字面出现在显示中）
    # 这个不是乱码，是数据格式问题
    
    return issues


def main():
    conn = sqlite3.connect(DB_PATH)
    cur = conn.cursor()
    
    cur.execute(
        "SELECT id, title FROM extraction_tasks WHERE project_id = ?",
        (PROJECT_ID,)
    )
    tasks = cur.fetchall()
    print(f"任务总数: {len(tasks)}")
    
    # === 检查 extraction_results ===
    print("\n=== 检查 extraction_results ===")
    cur.execute(
        """SELECT er.id, er.task_id, er.result_json, t.title 
           FROM extraction_results er 
           JOIN extraction_tasks t ON er.task_id = t.id 
           WHERE t.project_id = ?""",
        (PROJECT_ID,)
    )
    results = cur.fetchall()
    print(f"记录数: {len(results)}")
    
    er_issues = []
    for row in results:
        issues = check_garbled(row[2])
        if issues:
            er_issues.append({
                'id': row[0],
                'task_id': row[1],
                'title': row[3],
                'issues': issues
            })
    
    print(f"有乱码迹象: {len(er_issues)}")
    for item in er_issues[:10]:
        print(f"  {item['title']}: {item['issues']}")
    
    # === 检查 ocr_text ===
    print("\n=== 检查 ocr_text ===")
    cur.execute(
        "SELECT id, title, ocr_text FROM extraction_tasks WHERE project_id = ? AND ocr_text IS NOT NULL",
        (PROJECT_ID,)
    )
    ocr_results = cur.fetchall()
    print(f"OCR文本数: {len(ocr_results)}")
    
    ocr_issues = []
    for row in ocr_results:
        issues = check_garbled(row[2])
        if issues:
            ocr_issues.append({
                'id': row[0],
                'title': row[1],
                'issues': issues
            })
    
    print(f"有乱码迹象: {len(ocr_issues)}")
    for item in ocr_issues[:10]:
        print(f"  {item['title']}: {item['issues']}")
    
    # === 检查 merged_result ===
    print("\n=== 检查 merged_result ===")
    cur.execute(
        "SELECT id, title, merged_result FROM extraction_tasks WHERE project_id = ? AND merged_result IS NOT NULL",
        (PROJECT_ID,)
    )
    merged_results = cur.fetchall()
    print(f"合并结果数: {len(merged_results)}")
    
    mr_issues = []
    for row in merged_results:
        issues = check_garbled(row[2])
        if issues:
            mr_issues.append({
                'id': row[0],
                'title': row[1],
                'issues': issues
            })
    
    print(f"有乱码迹象: {len(mr_issues)}")
    
    # === 检查 material_records ===
    print("\n=== 检查 material_records ===")
    cur.execute(
        """SELECT mr.id, mr.grade_name, mr.microstructure, mr.chem_remark, mr.mech_remark, mr.process_remark, mr.other_remark, mr.extra_data
           FROM material_records mr
           WHERE mr.task_id IN (SELECT id FROM extraction_tasks WHERE project_id = ?)""",
        (PROJECT_ID,)
    )
    records = cur.fetchall()
    print(f"材料记录数: {len(records)}")
    
    rec_issues = []
    for row in records:
        all_text = ' '.join(str(c) for c in row if c is not None)
        issues = check_garbled(all_text)
        if issues:
            rec_issues.append({
                'id': row[0],
                'grade': row[1],
                'issues': issues
            })
    
    print(f"有乱码迹象: {len(rec_issues)}")
    
    # === 检查特殊字符（上标、下标、特殊符号） ===
    print("\n=== 检查特殊字符（可能显示异常） ===")
    special_chars_found = set()
    cur.execute(
        """SELECT result_json FROM extraction_results 
           WHERE task_id IN (SELECT id FROM extraction_tasks WHERE project_id = ?)
           LIMIT 100""",
        (PROJECT_ID,)
    )
    for row in cur.fetchall():
        text = row[0]
        for c in text:
            cat = unicodedata.category(c)
            if cat.startswith('M') or cat == 'Sk' or cat == 'Sm':  # 标记、符号
                if ord(c) > 127:  # 非ASCII
                    special_chars_found.add((c, cat, unicodedata.name(c, 'UNKNOWN')))
    
    print(f"发现 {len(special_chars_found)} 种特殊字符:")
    for char, cat, name in sorted(special_chars_found, key=lambda x: x[2])[:30]:
        print(f"  {repr(char)} (U+{ord(char):04X}) [{cat}]: {name}")
    
    conn.close()
    print("\n=== 检查完成 ===")


if __name__ == "__main__":
    main()

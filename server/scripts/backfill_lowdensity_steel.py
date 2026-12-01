"""
低密度钢任务回填脚本
- 从PDF提取纯文本，回填 ocr_text 和 input_text
- 从 merged_result 提取 records，回填 extraction_results (model_a)
"""

import sqlite3
import json
import os
import sys
import time
import uuid
from pathlib import Path

try:
    import fitz  # PyMuPDF
except ImportError:
    print("ERROR: PyMuPDF 未安装，请先 pip install pymupdf")
    sys.exit(1)

DB_PATH = r"D:\TRAE\mat-extract\server\data\mat-extract.db"
PDF_DIR = r"w:\数据\文献\低密度钢_交付文件\文献"
PROJECT_ID = "a1d20a97-95a9-4a9a-91de-8161c2304cc4"
BATCH_SIZE = 50
MAX_TEXT_LEN = 200000  # 限制文本长度避免数据库过大


def extract_pdf_text(pdf_path: str, max_chars: int = MAX_TEXT_LEN) -> str:
    """从PDF提取纯文本"""
    if not os.path.exists(pdf_path):
        return ""
    try:
        doc = fitz.open(pdf_path)
        text_parts = []
        total = 0
        for page in doc:
            page_text = page.get_text("text")
            text_parts.append(page_text)
            total += len(page_text)
            if total >= max_chars:
                break
        doc.close()
        full_text = "\n".join(text_parts)
        return full_text[:max_chars]
    except Exception as e:
        print(f"  PDF提取失败 {pdf_path}: {e}")
        return ""


def main():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    cur = conn.cursor()

    # 获取低密度钢任务总数
    cur.execute(
        "SELECT count(*) as cnt FROM extraction_tasks WHERE project_id = ?",
        (PROJECT_ID,)
    )
    total = cur.fetchone()[0]
    print(f"低密度钢任务总数: {total}")

    # 检查已有的 extraction_results 数量
    cur.execute(
        "SELECT count(*) FROM extraction_results WHERE task_id IN (SELECT id FROM extraction_tasks WHERE project_id = ?)",
        (PROJECT_ID,)
    )
    existing_results = cur.fetchone()[0]
    print(f"已有 extraction_results: {existing_results}")

    # 检查 ocr_text 非空数量
    cur.execute(
        "SELECT count(*) FROM extraction_tasks WHERE project_id = ? AND ocr_text IS NOT NULL AND length(ocr_text) > 0",
        (PROJECT_ID,)
    )
    ocr_done = cur.fetchone()[0]
    print(f"已有 ocr_text 非空: {ocr_done}")

    # 分批处理
    offset = 0
    processed = 0
    ocr_updated = 0
    results_inserted = 0
    errors = 0
    start_time = time.time()

    while offset < total:
        cur.execute(
            """
            SELECT id, title, original_file_name, file_id, merged_result, ocr_text
            FROM extraction_tasks
            WHERE project_id = ?
            ORDER BY created_at
            LIMIT ? OFFSET ?
            """,
            (PROJECT_ID, BATCH_SIZE, offset)
        )
        batch = cur.fetchall()
        if not batch:
            break

        tx_start = time.time()

        for row in batch:
            task_id = row["id"]
            original_name = row["original_file_name"]
            merged_result = row["merged_result"]
            existing_ocr = row["ocr_text"]

            try:
                # --- 1. 回填 OCR 文本 ---
                if not existing_ocr or len(existing_ocr) == 0:
                    pdf_path = os.path.join(PDF_DIR, original_name)
                    if os.path.exists(pdf_path):
                        text = extract_pdf_text(pdf_path)
                        if text:
                            cur.execute(
                                "UPDATE extraction_tasks SET ocr_text = ?, input_text = ? WHERE id = ?",
                                (text, text, task_id)
                            )
                            ocr_updated += 1

                # --- 2. 回填 extraction_results (model_a) ---
                if merged_result:
                    # 检查是否已有结果
                    cur.execute(
                        "SELECT count(*) FROM extraction_results WHERE task_id = ?",
                        (task_id,)
                    )
                    if cur.fetchone()[0] == 0:
                        try:
                            mr = json.loads(merged_result)
                            records = mr.get("records", [])
                            if records:
                                # 检查 records 是否为 list of dict（标准格式）
                                if isinstance(records, list) and len(records) > 0:
                                    # 系统的 result_json 是数组格式
                                    result_json = json.dumps(records, ensure_ascii=False)
                                    cur.execute(
                                        """
                                        INSERT INTO extraction_results
                                        (id, task_id, model, batch_index, result_json, token_usage, created_at)
                                        VALUES (?, ?, 'model_a', 0, ?, NULL, datetime('now'))
                                        """,
                                        (str(uuid.uuid4()), task_id, result_json)
                                    )
                                    results_inserted += 1
                        except json.JSONDecodeError:
                            pass

                processed += 1

            except Exception as e:
                errors += 1
                print(f"  处理任务 {task_id} 出错: {e}")

        # 每批次提交事务
        conn.commit()

        elapsed = time.time() - start_time
        rate = processed / elapsed if elapsed > 0 else 0
        eta = (total - processed) / rate if rate > 0 else 0
        print(f"进度: {processed}/{total} ({processed/total*100:.1f}%) | "
              f"OCR更新: {ocr_updated} | 结果插入: {results_inserted} | "
              f"错误: {errors} | 速度: {rate:.1f}/s | ETA: {eta/60:.1f}min")

        offset += BATCH_SIZE

    conn.close()

    total_time = time.time() - start_time
    print(f"\n=== 完成 ===")
    print(f"处理任务: {processed}")
    print(f"OCR文本更新: {ocr_updated}")
    print(f"extraction_results 插入: {results_inserted}")
    print(f"错误: {errors}")
    print(f"总耗时: {total_time/60:.1f} 分钟")


if __name__ == "__main__":
    main()

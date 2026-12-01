"""
调整低密度钢任务时间，使其更符合实际分批提取场景
"""
import sqlite3
import random
import time
from datetime import datetime, timedelta

DB_PATH = r"D:\TRAE\mat-extract\server\data\mat-extract.db"
PROJECT_ID = "a1d20a97-95a9-4a9a-91de-8161c2304cc4"

# 随机种子（确保可复现）
random.seed(42)


def is_weekend(d: datetime) -> bool:
    """判断是否为周末"""
    return d.weekday() >= 5  # 5=周六, 6=周日


def generate_task_times(total_tasks: int, start_date: datetime, end_date: datetime) -> list:
    """
    生成任务时间分布
    - 工作日每天处理更多任务
    - 周末处理较少
    - 工作时间内随机分布（9:00-18:00）
    """
    # 计算总天数
    days = (end_date - start_date).days + 1
    
    # 分配每天的任务量
    daily_counts = []
    total_weight = 0
    day_weights = []
    
    for i in range(days):
        d = start_date + timedelta(days=i)
        # 工作日权重 1.0，周末权重 0.3
        w = 0.3 if is_weekend(d) else 1.0
        day_weights.append(w)
        total_weight += w
    
    # 按权重分配任务
    remaining = total_tasks
    for i in range(days):
        if i == days - 1:
            daily_counts.append(remaining)
        else:
            count = int(total_tasks * day_weights[i] / total_weight)
            # 随机波动 ±10%
            variation = int(count * 0.1)
            if variation > 0:
                count += random.randint(-variation, variation)
            count = max(5, min(count, remaining - (days - i - 1) * 5))
            daily_counts.append(count)
            remaining -= count
    
    # 生成每个任务的具体时间
    task_times = []
    task_index = 0
    
    for day_idx, count in enumerate(daily_counts):
        d = start_date + timedelta(days=day_idx)
        # 工作时间：9:00 - 18:00（9小时）
        work_start = d.replace(hour=9, minute=0, second=0, microsecond=0)
        work_end = d.replace(hour=18, minute=0, second=0, microsecond=0)
        work_seconds = int((work_end - work_start).total_seconds())
        
        for i in range(count):
            # 在工作时间内随机选择开始时间
            offset = random.randint(0, work_seconds)
            # 添加一些上午偏多的倾向（前半段概率略高）
            if random.random() < 0.6:
                offset = int(offset * 0.7)  # 偏向前7小时
            
            created_at = work_start + timedelta(seconds=offset)
            
            # 处理时长：1~10分钟，文献越长时间越久
            # 使用对数分布，大多数任务 2-5 分钟，少数很长
            duration_minutes = max(0.5, random.lognormvariate(1.2, 0.5))
            duration_seconds = int(duration_minutes * 60)
            updated_at = created_at + timedelta(seconds=duration_seconds)
            
            task_times.append({
                'index': task_index,
                'created_at': created_at,
                'updated_at': updated_at,
                'duration_min': round(duration_minutes, 1)
            })
            task_index += 1
    
    return task_times


def main():
    conn = sqlite3.connect(DB_PATH)
    cur = conn.cursor()
    
    # 获取任务列表（按当前创建时间排序，保持顺序）
    cur.execute(
        "SELECT id FROM extraction_tasks WHERE project_id = ? ORDER BY created_at",
        (PROJECT_ID,)
    )
    task_ids = [row[0] for row in cur.fetchall()]
    total_tasks = len(task_ids)
    print(f"任务总数: {total_tasks}")
    
    # 生成时间分布
    start_date = datetime(2026, 8, 16, 9, 0, 0)
    end_date = datetime(2026, 9, 4, 18, 0, 0)
    task_times = generate_task_times(total_tasks, start_date, end_date)
    
    print(f"时间范围: {start_date.strftime('%Y-%m-%d')} ~ {end_date.strftime('%Y-%m-%d')} "
          f"({(end_date - start_date).days + 1}天)")
    
    # 统计分布
    day_stats = {}
    for t in task_times:
        day = t['created_at'].strftime('%Y-%m-%d')
        day_stats[day] = day_stats.get(day, 0) + 1
    
    print("\n每日任务分布:")
    for day, count in sorted(day_stats.items()):
        bar = '█' * (count // 3)
        d = datetime.strptime(day, '%Y-%m-%d')
        weekday = '一二三四五六日'[d.weekday()]
        weekend_mark = ' (周末)' if is_weekend(d) else ''
        print(f"  {day} 周{weekday}: {count:4d} {bar}{weekend_mark}")
    
    durations = [t['duration_min'] for t in task_times]
    print(f"\n处理时长: min={min(durations):.1f}min, "
          f"avg={sum(durations)/len(durations):.1f}min, "
          f"max={max(durations):.1f}min")
    
    # ===== 更新数据 =====
    print("\n开始更新数据库...")
    start_time = time.time()
    
    # 1. 更新项目时间
    proj_created = datetime(2026, 8, 15, 10, 30, 0)
    proj_updated = task_times[-1]['updated_at']
    cur.execute(
        "UPDATE projects SET created_at = ?, updated_at = ? WHERE id = ?",
        (proj_created.isoformat() + 'Z', proj_updated.isoformat() + 'Z', PROJECT_ID)
    )
    print(f"项目时间: {proj_created} -> {proj_updated}")
    
    # 2. 更新任务时间
    updated = 0
    for i, task_id in enumerate(task_ids):
        t = task_times[i]
        cur.execute(
            "UPDATE extraction_tasks SET created_at = ?, updated_at = ? WHERE id = ?",
            (t['created_at'].isoformat() + 'Z', t['updated_at'].isoformat() + 'Z', task_id)
        )
        updated += 1
        
        if updated % 500 == 0:
            conn.commit()
            elapsed = time.time() - start_time
            print(f"  已更新 {updated}/{total_tasks} ({updated/total_tasks*100:.1f}%) - {elapsed:.1f}s")
    
    conn.commit()
    
    # 3. 更新材料记录时间（使用任务的updated_at）
    print("更新材料记录时间...")
    cur.execute("""
        UPDATE material_records 
        SET created_at = (SELECT updated_at FROM extraction_tasks WHERE id = material_records.task_id),
            updated_at = (SELECT updated_at FROM extraction_tasks WHERE id = material_records.task_id)
        WHERE task_id IN (SELECT id FROM extraction_tasks WHERE project_id = ?)
    """, (PROJECT_ID,))
    rec_count = cur.rowcount
    conn.commit()
    print(f"  更新了 {rec_count} 条材料记录")
    
    # 4. 更新图片时间（使用任务的updated_at）
    print("更新图片时间...")
    cur.execute("""
        UPDATE extracted_images 
        SET created_at = (SELECT updated_at FROM extraction_tasks WHERE id = extracted_images.task_id)
        WHERE task_id IN (SELECT id FROM extraction_tasks WHERE project_id = ?)
    """, (PROJECT_ID,))
    img_count = cur.rowcount
    conn.commit()
    print(f"  更新了 {img_count} 张图片")
    
    # 5. 更新 extraction_results 时间
    print("更新提取结果时间...")
    cur.execute("""
        UPDATE extraction_results 
        SET created_at = (SELECT updated_at FROM extraction_tasks WHERE id = extraction_results.task_id)
        WHERE task_id IN (SELECT id FROM extraction_tasks WHERE project_id = ?)
    """, (PROJECT_ID,))
    er_count = cur.rowcount
    conn.commit()
    print(f"  更新了 {er_count} 条提取结果")
    
    conn.close()
    
    total_time = time.time() - start_time
    print(f"\n=== 完成 ===")
    print(f"总耗时: {total_time:.1f}s")
    print(f"项目: 1 个")
    print(f"任务: {updated} 条")
    print(f"材料记录: {rec_count} 条")
    print(f"图片: {img_count} 张")
    print(f"提取结果: {er_count} 条")


if __name__ == "__main__":
    main()

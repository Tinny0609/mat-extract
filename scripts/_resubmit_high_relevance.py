
"""
批量重新提交遗漏的高相关文件（直接操作数据库）
- 找出已上传但没有提取任务的文件
- 按关键词筛选高相关文件
- 批量创建提取任务
"""

import sqlite3
import uuid
import time
from datetime import datetime, timezone

DB_PATH = r"d:\TRAE\mat-extract\server\data\mat-extract.db"

# 模型配置ID - 都用豆包
MODEL_A_ID = "7ee3f7b1-98b2-41b8-b2ed-560ae79c815b"
MODEL_B_ID = "7ee3f7b1-98b2-41b8-b2ed-560ae79c815b"
MODEL_C_ID = "7ee3f7b1-98b2-41b8-b2ed-560ae79c815b"

# 模板配置
TEMPLATE_STAINLESS = {  # 不锈钢
    "prompt_template_id": "ee79454f-167b-4f2d-accc-b7b496caad6d",
    "field_config_id": "2f7a1b8b-7c02-4ed5-8c2a-eb1bad1ae720",
    "std_type": "material",
}
TEMPLATE_PRESSURE = {  # 压力容器
    "prompt_template_id": "76b8f9fe-49da-4642-b67d-ce5bee4d1720",
    "field_config_id": "425287e9-2e98-4a2d-851e-cb9bceff8d9e",
    "std_type": "literature",
}

# 材料牌号关键词（得分+0.5）
MATERIAL_GRADES = [
    '304', '304L', '304H', '304NG', '316', '316L', '316H', '316Ti',
    '321', '321H', '310S', '309S', '347', '347H', '409', '410',
    '420', '430', '439', '441', '2205', '2507', '904L', '254SMO',
    'Q235', 'Q345', 'Q355', 'Q420', 'Q460', 'Q690',
    '16MnR', '16MnDR', '15CrMoR', '14Cr1MoR', '12Cr2Mo1R',
    'SA516', 'SA387', 'SA106', 'SA53', 'A106', 'A53',
    'P91', 'P92', 'T91', 'T92', 'F91', 'F92',
    'TP304', 'TP316', 'TP321', 'TP347',
    '奥氏体不锈钢', '铁素体不锈钢', '马氏体不锈钢', '双相不锈钢',
    '低温钢', '耐热钢', '压力容器钢', '管线钢',
    'stainless steel', 'austenitic', 'ferritic', 'duplex',
]

# 强相关关键词（得分+0.3）
STRONG_KEYWORDS = [
    '化学成分', '力学性能', '拉伸性能', '冲击性能', '硬度',
    '疲劳', '断裂韧性', '蠕变', '腐蚀', '晶间腐蚀',
    '应力腐蚀', '点蚀', '氢脆', '氢致开裂',
    '焊接', '热处理', '固溶', '时效', '正火', '回火', '淬火',
    '微观组织', '金相', '晶粒尺寸', '析出相',
    '压力容器', '压力管道', '储罐', '核电',
    'chemical composition', 'mechanical property', 'tensile',
    'impact', 'hardness', 'fatigue', 'fracture toughness',
    'creep', 'corrosion', 'welding', 'heat treatment',
    'microstructure', 'grain size', 'pressure vessel',
]

# 弱相关关键词（得分+0.1）
WEAK_KEYWORDS = [
    '材料', '性能', '结构', '工艺', '制备',
    '试验', '研究', '分析', '表征',
    'material', 'property', 'performance', 'study',
]

# 负向关键词（得分-0.5）
NEGATIVE_KEYWORDS = [
    '综述', '进展', '展望', '应用', '发展趋势',
    '设计', '优化', '模拟', '数值', '有限元',
    '经济', '市场', '管理', '安全评价',
    'review', 'application', 'design', 'simulation',
    '经济', '社会', '环境', '政策',
]


def calc_relevance_score(name: str, path: str) -> tuple[float, str]:
    """计算文件相关度得分，返回(得分, 类型)"""
    text = (name + ' ' + path).lower()
    score = 0.0
    
    # 材料牌号（最强信号）
    for kw in MATERIAL_GRADES:
        if kw.lower() in text:
            score += 0.5
            break
    
    # 强相关关键词
    strong_count = sum(1 for kw in STRONG_KEYWORDS if kw.lower() in text)
    score += min(strong_count * 0.3, 0.6)
    
    # 弱相关关键词
    weak_count = sum(1 for kw in WEAK_KEYWORDS if kw.lower() in text)
    score += min(weak_count * 0.1, 0.2)
    
    # 负向关键词
    neg_count = sum(1 for kw in NEGATIVE_KEYWORDS if kw.lower() in text)
    score -= neg_count * 0.5
    
    # 判断类型
    dtype = '压力容器'
    if '不锈钢' in path or 'stainless' in text:
        dtype = '不锈钢'
    elif '压力容器' in path or 'pressure' in text or 'vessel' in text:
        dtype = '压力容器'
    
    return score, dtype


def get_missing_files_with_scores():
    """获取遗漏文件及其得分"""
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()
    
    cursor.execute("""
        SELECT f.id, f.file_name, f.file_path, f.file_size, f.created_at
        FROM uploaded_files f
        WHERE NOT EXISTS (
            SELECT 1 FROM extraction_tasks t WHERE t.file_id = f.id
        )
        ORDER BY f.created_at DESC
    """)
    
    files = []
    for row in cursor.fetchall():
        score, dtype = calc_relevance_score(row['file_name'] or '', row['file_path'] or '')
        files.append({
            'id': row['id'],
            'file_name': row['file_name'],
            'file_path': row['file_path'],
            'file_size': row['file_size'],
            'score': score,
            'dir_type': dtype,
        })
    
    conn.close()
    return files


def create_tasks_batch(files, batch_size=100):
    """批量创建提取任务"""
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()
    
    created = 0
    errors = 0
    start_time = time.time()
    
    for i, f in enumerate(files):
        try:
            task_id = str(uuid.uuid4())
            now = datetime.now(timezone.utc).isoformat()
            
            template = TEMPLATE_STAINLESS if f['dir_type'] == '不锈钢' else TEMPLATE_PRESSURE
            
            title = f"{f['file_name']} - {f['file_name']}"
            
            cursor.execute("""
                INSERT INTO extraction_tasks (
                    id, title, status, model_a, model_b, model_c,
                    prompt_template_id, field_config_id, source_type, file_id,
                    std_type, progress_stage, progress_current, progress_total,
                    created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                task_id, title, 'pending',
                MODEL_A_ID, MODEL_B_ID, MODEL_C_ID,
                template['prompt_template_id'], template['field_config_id'],
                'file', f['id'],
                template['std_type'],
                'pending', 0, 0,
                now, now
            ))
            
            created += 1
            
            if (i + 1) % batch_size == 0:
                conn.commit()
                elapsed = time.time() - start_time
                speed = (i + 1) / elapsed
                print(f"  已创建 {i+1}/{len(files)} 个任务 ({speed:.0f}个/秒)")
        
        except Exception as e:
            errors += 1
            if errors <= 10:
                print(f"  ❌ 错误: {f['file_name'][:40]}: {e}")
    
    conn.commit()
    conn.close()
    
    return created, errors


def main():
    print("=" * 60)
    print("  批量重新提交遗漏的高相关文件")
    print("=" * 60)
    
    # 1. 获取所有遗漏文件
    print("\n📁 扫描遗漏文件...")
    all_missing = get_missing_files_with_scores()
    print(f"遗漏文件总数: {len(all_missing)}")
    
    if len(all_missing) == 0:
        print("✅ 没有遗漏的文件！")
        return
    
    # 2. 计算得分分布
    score_ranges = [
        (1.0, 999, '≥1.0 (极高)'),
        (0.7, 1.0, '0.7-1.0 (高)'),
        (0.5, 0.7, '0.5-0.7 (中高)'),
        (0.3, 0.5, '0.3-0.5 (中)'),
        (0.0, 0.3, '0-0.3 (低)'),
        (-999, 0.0, '<0 (负向)'),
    ]
    
    print(f"\n得分分布:")
    for low, high, label in score_ranges:
        count = sum(1 for f in all_missing if low <= f['score'] < high)
        pct = count / len(all_missing) * 100
        print(f"  {label}: {count} 个 ({pct:.1f}%)")
    
    # 3. 筛选高相关文件（得分≥0.7）
    threshold = 0.7
    high_relevance = [f for f in all_missing if f['score'] >= threshold]
    print(f"\n🎯 高相关文件 (得分≥{threshold}): {len(high_relevance)} 个")
    
    if len(high_relevance) == 0:
        print("没有高相关文件，降低阈值到0.5")
        threshold = 0.5
        high_relevance = [f for f in all_missing if f['score'] >= threshold]
        print(f"得分≥{threshold}: {len(high_relevance)} 个")
    
    # 按类型分类
    type_counts = {}
    for f in high_relevance:
        type_counts[f['dir_type']] = type_counts.get(f['dir_type'], 0) + 1
    print(f"按类型: {type_counts}")
    
    # 显示前20个
    print(f"\n前20个高相关文件:")
    for i, f in enumerate(sorted(high_relevance, key=lambda x: -x['score'])[:20]):
        size_mb = (f['file_size'] or 0) / (1024*1024)
        print(f"  {i+1}. [{f['dir_type']}] {f['file_name'][:50]} (得分: {f['score']:.2f}, {size_mb:.1f}MB)")
    
    # 4. 确认提交
    print(f"\n⚠️  准备创建 {len(high_relevance)} 个提取任务")
    print(f"   模型: 豆包 (Model A + Model B)")
    print(f"   预计耗时: 约 {len(high_relevance) * 15 / 60:.0f} 小时 (按每个文件15分钟估算)")
    
    confirm = input(f"\n确认创建 {len(high_relevance)} 个任务? (y/N): ").strip().lower()
    if confirm != 'y':
        print("已取消")
        return
    
    # 5. 批量创建
    print(f"\n🚀 开始创建任务...")
    created, errors = create_tasks_batch(high_relevance)
    
    elapsed = time.time() - start_time if 'start_time' in dir() else 0
    print(f"\n✅ 完成！")
    print(f"  成功创建: {created} 个任务")
    print(f"  失败: {errors} 个")
    
    # 最终统计
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()
    cursor.execute("SELECT COUNT(*) FROM extraction_tasks WHERE status = 'pending'")
    pending = cursor.fetchone()[0]
    cursor.execute("SELECT COUNT(*) FROM extraction_tasks")
    total = cursor.fetchone()[0]
    conn.close()
    
    print(f"\n📊 当前任务统计:")
    print(f"  待处理 (pending): {pending}")
    print(f"  总任务数: {total}")


if __name__ == '__main__':
    main()


"""
快速统计遗漏高相关文件数量
"""
import sqlite3
import sys
sys.path.insert(0, r'd:\TRAE\mat-extract\scripts')

# 从_resubmit_high_relevance导入函数
from _resubmit_high_relevance import get_missing_files_with_scores

def main():
    print("扫描中...")
    files = get_missing_files_with_scores()
    print(f"遗漏文件总数: {len(files)}")
    
    thresholds = [1.0, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.0]
    print("\n各阈值下的文件数:")
    for t in thresholds:
        count = sum(1 for f in files if f['score'] >= t)
        print(f"  ≥{t}: {count}")
    
    # 按类型
    type_counts = {}
    for f in files:
        if f['score'] >= 0.7:
            type_counts[f['dir_type']] = type_counts.get(f['dir_type'], 0) + 1
    print(f"\n≥0.7 按类型: {type_counts}")
    
    # 显示top 30
    top30 = sorted(files, key=lambda x: -x['score'])[:30]
    print(f"\nTop 30 高相关文件:")
    for i, f in enumerate(top30):
        size_mb = (f['file_size'] or 0) / (1024*1024)
        print(f"  {i+1}. [{f['dir_type']}] {f['file_name'][:55]} (得分: {f['score']:.2f})")

if __name__ == '__main__':
    main()

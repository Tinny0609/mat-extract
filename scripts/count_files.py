import os
from pathlib import Path
from collections import defaultdict

SUPPORTED_EXTENSIONS = {'.pdf', '.png', '.jpg', '.jpeg', '.tiff', '.tif', '.md', '.txt', '.docx', '.zip'}

def scan_directory(dir_path: str):
    """扫描目录，返回文件列表和统计信息"""
    files = []
    dir_counts = defaultdict(int)
    year_counts = defaultdict(lambda: defaultdict(int))
    
    for root, dirs, filenames in os.walk(dir_path):
        for filename in filenames:
            ext = os.path.splitext(filename)[1].lower()
            if ext in SUPPORTED_EXTENSIONS:
                file_path = Path(root) / filename
                rel_path = file_path.relative_to(dir_path)
                
                files.append({
                    'path': str(file_path),
                    'name': filename,
                    'ext': ext,
                    'size': file_path.stat().st_size,
                    'rel_path': str(rel_path),
                })
                
                # 统计目录类型
                path_parts = list(rel_path.parts)
                if len(path_parts) > 0:
                    dir_type = path_parts[0]
                    dir_counts[dir_type] += 1
                    
                    if len(path_parts) > 1:
                        year = path_parts[1]
                        year_counts[dir_type][year] += 1
    
    return files, dir_counts, year_counts

# 扫描两个目录
input_dirs = [
    "W:\\数据\\文献\\不锈钢",
    "W:\\数据\\文献\\压力容器",
]

all_files = []
all_dir_counts = defaultdict(int)
all_year_counts = defaultdict(lambda: defaultdict(int))

for input_dir in input_dirs:
    if not os.path.exists(input_dir):
        print(f"⚠️ 目录不存在: {input_dir}")
        continue
    
    files, dir_counts, year_counts = scan_directory(input_dir)
    all_files.extend(files)
    
    for k, v in dir_counts.items():
        all_dir_counts[k] += v
    for dt, years in year_counts.items():
        for y, c in years.items():
            all_year_counts[dt][y] += c

# 统计信息
total_files = len(all_files)
total_size = sum(f['size'] for f in all_files)
avg_size = total_size / total_files if total_files > 0 else 0

# 按扩展名统计
ext_counts = defaultdict(int)
for f in all_files:
    ext_counts[f['ext']] += 1

print("=" * 80)
print("                    文献文件统计报告")
print("=" * 80)
print(f"\n📁 扫描目录:")
for d in input_dirs:
    print(f"  - {d}")

print(f"\n📊 总体统计:")
print(f"  总文件数:     {total_files} 个")
print(f"  总大小:       {total_size / (1024*1024):.2f} MB ({total_size / (1024*1024*1024):.2f} GB)")
print(f"  平均大小:     {avg_size / 1024:.2f} KB")

print(f"\n📂 按目录类型统计:")
for dir_type, count in sorted(all_dir_counts.items(), key=lambda x: x[1], reverse=True):
    pct = count / total_files * 100 if total_files > 0 else 0
    print(f"  - {dir_type}: {count} 个 ({pct:.1f}%)")

print(f"\n📅 按年份统计:")
for dir_type, years in sorted(all_year_counts.items()):
    print(f"  {dir_type}:")
    for year, count in sorted(years.items()):
        print(f"    - {year}: {count} 个")

print(f"\n📄 按文件类型统计:")
for ext, count in sorted(ext_counts.items(), key=lambda x: x[1], reverse=True):
    pct = count / total_files * 100 if total_files > 0 else 0
    print(f"  - {ext}: {count} 个 ({pct:.1f}%)")

# 文件大小分布
size_ranges = [
    (0, 100*1024, "< 100 KB"),
    (100*1024, 500*1024, "100-500 KB"),
    (500*1024, 1024*1024, "500 KB - 1 MB"),
    (1024*1024, 5*1024*1024, "1-5 MB"),
    (5*1024*1024, 10*1024*1024, "5-10 MB"),
    (10*1024*1024, float('inf'), "> 10 MB"),
]

print(f"\n💾 文件大小分布:")
for min_size, max_size, label in size_ranges:
    count = sum(1 for f in all_files if min_size <= f['size'] < max_size)
    pct = count / total_files * 100 if total_files > 0 else 0
    bar = "█" * int(pct / 2)
    print(f"  {label:15s}: {count:5d} 个 ({pct:5.1f}%) {bar}")

# 预估处理时间
print(f"\n⏱️  处理时间预估:")
print(f"  基于测试数据（每个文件约需 3-5 分钟）:")

# 根据文件大小调整时间预估
# 小文件（<1MB）：2-3分钟
# 中等文件（1-5MB）：3-5分钟
# 大文件（>5MB）：5-8分钟
total_time_fast = 0
total_time_slow = 0
for f in all_files:
    size = f['size']
    if size < 1024*1024:
        total_time_fast += 2.5
        total_time_slow += 3.5
    elif size < 5*1024*1024:
        total_time_fast += 3.5
        total_time_slow += 5.5
    else:
        total_time_fast += 5
        total_time_slow += 8

batch_size = 5  # 默认批次大小
parallel_batches = 1  # 假设单批次处理

print(f"\n  单文件处理时间:")
print(f"    - 小文件 (<1MB):     2.5 - 3.5 分钟")
print(f"    - 中等文件 (1-5MB):  3.5 - 5.5 分钟")
print(f"    - 大文件 (>5MB):     5.0 - 8.0 分钟")

print(f"\n  总处理时间（批次大小={batch_size}）:")
print(f"    - 乐观预估: {total_time_fast:.0f} 分钟 = {total_time_fast/60:.1f} 小时 = {total_time_fast/60/24:.1f} 天")
print(f"    - 保守预估: {total_time_slow:.0f} 分钟 = {total_time_slow/60:.1f} 小时 = {total_time_slow/60/24:.1f} 天")

print(f"\n  建议:")
hours = total_time_slow / 60
if hours > 24:
    print(f"    ⚠️  处理时间较长（>{hours/24:.1f}天），建议:")
    print(f"       1. 分多次运行（每次处理一批年份目录）")
    print(f"       2. 在后台运行（不关闭终端）")
    print(f"       3. 使用 --batch-size 参数调整并发数")
else:
    print(f"    ✅ 预计可在 {hours:.1f} 小时内完成")

print("\n" + "=" * 80)

import { db } from './src/db';
import { extractionTasks, materialRecords } from './src/db/schema';
import { eq, sql, desc, inArray } from 'drizzle-orm';
import * as XLSX from 'xlsx';
import * as fs from 'fs';
import * as path from 'path';

const OUTPUT_DIR = 'W:/数据/导出结果';
const PROGRESS_FILE = path.join(OUTPUT_DIR, 'ts_poll_progress.json');
const POLL_INTERVAL_MS = 5 * 60 * 1000; // 5分钟

// 字段映射
const FIELD_MAP: Record<string, string> = {
  serialNo: '序号',
  systemCode: '体系编号',
  systemName: '体系名称',
  systemCountry: '体系国家',
  stdNo: '标准号',
  stdName: '标准名称',
  stdRemark: '标准备注',
  publishDate: '发布日期',
  gradeName: '牌号',
  matNoType: '材料号类型',
  matNo: '材料号',
  baseElement: '基体元素',
  gradeDesc: '牌号说明',
  matCategoryTech: '材料类别(技术)',
  matCategoryIndustry: '材料类别(行业)',
  productCategory: '产品类别',
  shape: '形状',
  usage: '用途',
  deliveryCondition: '交货状态',
  Fe: 'Fe', C: 'C', Mn: 'Mn', Si: 'Si', S: 'S', P: 'P',
  Cr: 'Cr', Ni: 'Ni', Mo: 'Mo', W: 'W', V: 'V', Ti: 'Ti',
  B: 'B', Cu: 'Cu', Nb: 'Nb', Ca: 'Ca', Pb: 'Pb', Al: 'Al',
  Co: 'Co', Re: 'Re', N: 'N', Als: 'Als', Alr: 'Alr',
  Zn: 'Zn', Zr: 'Zr',
  ceqFormula: '碳当量公式', ceqValue: '碳当量值',
  pcmFormula: '冷裂纹敏感系数公式', pcmValue: '冷裂纹敏感系数值',
  smeltingProcess: '冶炼工艺', castingProcess: '铸造工艺',
  formingProcess: '成型工艺', heatTreatment: '热处理',
  surfaceTreatment: '表面处理',
  tensileStrength: '抗拉强度', yieldStrength: '屈服强度',
  elongation: '断后伸长率', reductionArea: '断面收缩率',
  impactEnergy: '冲击功', hardnessHb: '硬度HB', hardnessHrc: '硬度HRC',
  bendDiameter: '弯曲直径', bendAngle: '弯曲角度',
  impactTemp: '冲击试验温度',
  chemRemark: '化学成分备注', mechRemark: '力学性能备注',
  otherRemark: '其他备注',
  confidenceScore: '置信度',
};

const EXPORT_ORDER = [
  '文献名称', '来源分类', '文件路径', '相关性得分',
  '序号', '体系编号', '体系名称', '体系国家',
  '标准号', '标准名称', '标准备注', '发布日期',
  '牌号', '材料号类型', '材料号', '基体元素', '牌号说明',
  '材料类别(技术)', '材料类别(行业)', '产品类别', '形状', '用途', '交货状态',
  'C', 'Si', 'Mn', 'P', 'S', 'Cr', 'Ni', 'Mo', 'Cu', 'Al',
  'V', 'Ti', 'Nb', 'W', 'B', 'Ca', 'Pb', 'Co', 'Re', 'N',
  'Als', 'Alr', 'Zn', 'Zr', 'Fe',
  '碳当量公式', '碳当量值', '冷裂纹敏感系数公式', '冷裂纹敏感系数值',
  '冶炼工艺', '铸造工艺', '成型工艺', '热处理', '表面处理',
  '抗拉强度', '屈服强度', '断后伸长率', '断面收缩率',
  '冲击功', '冲击试验温度', '硬度HB', '硬度HRC',
  '弯曲直径', '弯曲角度',
  '化学成分备注', '力学性能备注', '其他备注',
  '置信度',
];

interface Progress {
  exportedFileNames: string[];  // 改用文件名来去重
  totalRecords: number;
  lastExportTime: string | null;
  lastCheckedTaskUpdatedAt: string | null;
}

function loadProgress(): Progress {
  try {
    if (fs.existsSync(PROGRESS_FILE)) {
      const data = JSON.parse(fs.readFileSync(PROGRESS_FILE, 'utf-8'));
      // 兼容旧格式：如果有exportedTaskIds，转换为exportedFileNames
      if (data.exportedFileNames) {
        return data;
      }
      // 旧格式的话，我们需要重建
      console.log('  检测到旧版进度文件，将重建进度...');
    }
  } catch (e) {
    console.error('加载进度失败:', e);
  }
  return {
    exportedFileNames: [],
    totalRecords: 0,
    lastExportTime: null,
    lastCheckedTaskUpdatedAt: null,
  };
}

function saveProgress(progress: Progress) {
  try {
    if (!fs.existsSync(OUTPUT_DIR)) {
      fs.mkdirSync(OUTPUT_DIR, { recursive: true });
    }
    fs.writeFileSync(PROGRESS_FILE, JSON.stringify(progress, null, 2), 'utf-8');
  } catch (e) {
    console.error('保存进度失败:', e);
  }
}

function inferSourceCategory(title: string, fileName: string): string {
  const text = (title + fileName).toLowerCase();
  if (text.includes('不锈钢')) return '不锈钢';
  if (text.includes('压力容器')) return '压力容器';
  return '未知';
}

/**
 * 对记录按文献名称去重
 * 如果同一文献有多条相同牌号的记录，只保留置信度最高的
 */
function deduplicateRecords(records: Record<string, any>[]): Record<string, any>[] {
  const map = new Map<string, Record<string, any>>();
  
  for (const record of records) {
    const fileName = record['文献名称'] || '';
    const gradeName = record['牌号'] || '';
    const stdNo = record['标准号'] || '';
    const key = `${fileName}||${gradeName}||${stdNo}`;
    
    const existing = map.get(key);
    if (!existing) {
      map.set(key, record);
    } else {
      // 比较置信度，保留较高的
      const existingConf = parseFloat(existing['置信度']) || 0;
      const newConf = parseFloat(record['置信度']) || 0;
      if (newConf > existingConf) {
        map.set(key, record);
      }
    }
  }
  
  return Array.from(map.values());
}

function sortFields(rows: Record<string, any>[]): Record<string, any>[] {
  return rows.map(row => {
    const sorted: Record<string, any> = {};
    for (const f of EXPORT_ORDER) {
      if (f in row) sorted[f] = row[f];
    }
    for (const [k, v] of Object.entries(row)) {
      if (!(k in sorted)) sorted[k] = v;
    }
    return sorted;
  });
}

function exportToExcel(rows: Record<string, any>[], fileName: string): string {
  const outputFile = path.join(OUTPUT_DIR, fileName);
  
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, '提取结果');
  
  if (!fs.existsSync(OUTPUT_DIR)) {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  }
  XLSX.writeFile(wb, outputFile);
  
  return outputFile;
}

async function getAllDoneRecords(): Promise<{
  records: Record<string, any>[];
  doneFileCount: number;
  doneTaskCount: number;
}> {
  // 获取所有done的任务
  const doneTasks = await db
    .select({
      id: extractionTasks.id,
      title: extractionTasks.title,
      originalFileName: extractionTasks.originalFileName,
      updatedAt: extractionTasks.updatedAt,
    })
    .from(extractionTasks)
    .where(sql`status = 'done'`);

  const doneTaskIds = doneTasks.map(t => t.id);
  const taskInfoMap = new Map(doneTasks.map(t => [t.id, t]));

  // 分批获取记录
  const allRecords: any[] = [];
  const BATCH_SIZE = 500;
  
  for (let i = 0; i < doneTaskIds.length; i += BATCH_SIZE) {
    const batchIds = doneTaskIds.slice(i, i + BATCH_SIZE);
    const records = await db
      .select()
      .from(materialRecords)
      .where(inArray(materialRecords.taskId, batchIds));
    allRecords.push(...records);
  }

  // 转换格式并添加来源信息
  const exportRows: Record<string, any>[] = [];
  
  // 先记录所有done的文件名
  const doneFileNames = new Set<string>();
  for (const task of doneTasks) {
    const fileName = task.originalFileName || task.title || '';
    doneFileNames.add(fileName);
  }

  // 按文件名+任务ID分组，确保每个文件只取结果最好的任务
  const recordsByFile = new Map<string, { task: typeof doneTasks[0], records: any[] }[]>();
  
  for (const record of allRecords) {
    const task = taskInfoMap.get(record.taskId);
    if (!task) continue;
    
    const fileName = task.originalFileName || task.title || '';
    if (!recordsByFile.has(fileName)) {
      recordsByFile.set(fileName, []);
    }
    
    let fileTasks = recordsByFile.get(fileName)!;
    let taskEntry = fileTasks.find(ft => ft.task.id === task.id);
    if (!taskEntry) {
      taskEntry = { task, records: [] };
      fileTasks.push(taskEntry);
    }
    taskEntry.records.push(record);
  }

  // 对每个文件，选择记录数最多的任务的结果（去重）
  for (const [fileName, fileTasks] of recordsByFile) {
    if (fileTasks.length === 0) continue;
    
    // 选择记录最多的任务
    fileTasks.sort((a, b) => b.records.length - a.records.length);
    const bestTask = fileTasks[0];
    
    const sourceCategory = inferSourceCategory(bestTask.task.title || '', fileName);
    
    for (const record of bestTask.records) {
      const row: Record<string, any> = {
        '文献名称': fileName,
        '来源分类': sourceCategory,
        '文件路径': '',
        '相关性得分': '',
      };
      
      for (const [engField, cnField] of Object.entries(FIELD_MAP)) {
        const value = (record as any)[engField];
        if (value !== null && value !== undefined && value !== '') {
          row[cnField] = value;
        }
      }
      
      exportRows.push(row);
    }
  }

  // 加上那些done但没有提取到记录的文件（每个文件一行空记录）
  for (const fileName of doneFileNames) {
    if (!recordsByFile.has(fileName)) {
      exportRows.push({
        '文献名称': fileName,
        '来源分类': inferSourceCategory(fileName, ''),
        '文件路径': '',
        '相关性得分': '',
      });
    }
  }

  return {
    records: exportRows,
    doneFileCount: doneFileNames.size,
    doneTaskCount: doneTasks.length,
  };
}

async function pollAndExport() {
  console.log(`\n[${new Date().toLocaleTimeString()}] 🔍 开始轮询...`);

  // 统计各状态任务数
  const statusCounts = await db
    .select({
      status: extractionTasks.status,
      count: sql<number>`count(*)`,
    })
    .from(extractionTasks)
    .groupBy(extractionTasks.status);

  const statusMap = Object.fromEntries(statusCounts.map(s => [s.status, s.count]));
  console.log(`  任务状态: done=${statusMap.done || 0}, extracting=${statusMap.extracting || 0}, comparing=${statusMap.comparing || 0}, pending=${statusMap.pending || 0}, error=${statusMap.error || 0}`);

  // 自动重试error状态的任务（重置为pending）
  if (statusMap.error && statusMap.error > 0) {
    console.log(`  ⚠️ 发现 ${statusMap.error} 个失败任务，正在重置为pending以重试...`);
    await db.update(extractionTasks)
      .set({ status: 'pending', errorMessage: null, updatedAt: new Date().toISOString() })
      .where(sql`status = 'error'`);
    console.log(`  ✅ 已重置 ${statusMap.error} 个失败任务`);
  }

  // 获取所有已完成记录（去重）
  const { records, doneFileCount, doneTaskCount } = await getAllDoneRecords();
  
  console.log(`  已完成任务: ${doneTaskCount} 个`);
  console.log(`  已完成文献: ${doneFileCount} 个`);
  console.log(`  提取记录: ${records.length} 条`);

  // 加载旧进度
  const progress = loadProgress();
  
  if (records.length === progress.totalRecords) {
    console.log('  没有新记录，跳过导出。');
    return;
  }

  // 排序字段
  const sortedRows = sortFields(records);
  
  // 导出
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const outputFile = exportToExcel(sortedRows, `文献提取结果_${doneFileCount}篇_${records.length}条_${timestamp}.xlsx`);

  // 更新进度
  progress.exportedFileNames = Array.from(new Set(records.map(r => r['文献名称']).filter(Boolean)));
  progress.totalRecords = records.length;
  progress.lastExportTime = new Date().toISOString();
  saveProgress(progress);

  console.log(`  ✅ 导出完成: ${doneFileCount} 篇文献, ${records.length} 条记录`);
  console.log(`  📊 Excel: ${outputFile}`);
}

async function main() {
  console.log('='.repeat(60));
  console.log('  持续轮询导出脚本（去重版）');
  console.log('='.repeat(60));
  console.log(`输出目录: ${OUTPUT_DIR}`);
  console.log(`轮询间隔: ${POLL_INTERVAL_MS / 1000}秒`);
  console.log('='.repeat(60));

  // 首次立即执行
  await pollAndExport();

  // 定时轮询
  setInterval(async () => {
    try {
      await pollAndExport();
    } catch (e) {
      console.error('轮询异常:', e);
    }
  }, POLL_INTERVAL_MS);

  // 保持进程运行
  process.stdin.resume();
}

main().catch(console.error);

import { db } from './src/db';
import { extractionTasks, materialRecords, comparisonResults } from './src/db/schema';
import { eq, sql, desc } from 'drizzle-orm';
import * as XLSX from 'xlsx';
import * as fs from 'fs';

// 字段映射：数据库字段名 -> 中文导出字段名
const FIELD_MAP: Record<string, string> = {
  sourceFileName: '文献名称',
  sourceTaskTitle: '任务标题',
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
  // 化学成分 (40个元素)
  Fe: 'Fe',
  C: 'C',
  Mn: 'Mn',
  Si: 'Si',
  S: 'S',
  P: 'P',
  Cr: 'Cr',
  Ni: 'Ni',
  Mo: 'Mo',
  W: 'W',
  V: 'V',
  Ti: 'Ti',
  B: 'B',
  Cu: 'Cu',
  Nb: 'Nb',
  Ca: 'Ca',
  Pb: 'Pb',
  Al: 'Al',
  Co: 'Co',
  Re: 'Re',
  N: 'N',
  Als: 'Als',
  Alr: 'Alr',
  Zn: 'Zn',
  Zr: 'Zr',
  La: 'La',
  Ce: 'Ce',
  Y: 'Y',
  Sc: 'Sc',
  REM: 'REM',
  O: 'O',
  H: 'H',
  Sb: 'Sb',
  Sn: 'Sn',
  As: 'As',
  Bi: 'Bi',
  Mg: 'Mg',
  Ta: 'Ta',
  Hf: 'Hf',
  Te: 'Te',
  // 碳当量
  ceqFormula: '碳当量公式',
  ceqValue: '碳当量值',
  pcmFormula: '冷裂纹敏感系数公式',
  pcmValue: '冷裂纹敏感系数值',
  // 工艺信息
  smeltingProcess: '冶炼工艺',
  castingProcess: '铸造工艺',
  formingProcess: '成型工艺',
  heatTreatment: '热处理',
  surfaceTreatment: '表面处理',
  solutionTemp: '固溶温度',
  solutionTime: '固溶时间',
  quenchingTemp: '淬火温度',
  quenchingMedium: '淬火介质',
  temperingTemp: '回火温度',
  temperingTime: '回火时间',
  agingTemp: '时效温度',
  agingTime: '时效时间',
  annealingTemp: '退火温度',
  annealingTime: '退火时间',
  normalizingTemp: '正火温度',
  normalizingTime: '正火时间',
  coolingRate: '冷却速度',
  warmWorkingTemp: '温加工温度',
  coldWorkingRate: '冷加工率',
  // 力学性能
  tensileStrength: '抗拉强度',
  yieldStrength: '屈服强度',
  elongation: '断后伸长率',
  reductionArea: '断面收缩率',
  impactEnergy: '冲击功',
  hardnessHb: '硬度HB',
  hardnessHrc: '硬度HRC',
  hardnessHv: '硬度HV',
  bendDiameter: '弯曲直径',
  bendAngle: '弯曲角度',
  impactTemp: '冲击试验温度',
  fractureToughnessKic: '断裂韧性KIC',
  fractureToughnessJic: '断裂韧性JIC',
  ctod: 'CTOD',
  fatigueLimit: '疲劳极限',
  fatigueRatio: '应力比',
  creepStrength: '蠕变强度',
  creepRuptureStrength: '持久强度',
  creepRate: '蠕变速率',
  fatigueCrackGrowthRate: '疲劳裂纹扩展速率',
  shearStrength: '抗剪强度',
  compressiveStrength: '抗压强度',
  poissonRatio: '泊松比',
  elasticModulus: '弹性模量',
  shearModulus: '剪切模量',
  // 试验条件
  testType: '试验类型',
  testStandard: '试验标准',
  testTemperature: '试验温度',
  testEnvironment: '试验环境',
  samplingPosition: '取样位置',
  sampleOrientation: '试样取向',
  sampleThickness: '试样厚度',
  hydrogenPressure: '氢气压力',
  hydrogenConcentration: '氢浓度',
  chargingMethod: '充氢方法',
  chargingTime: '充氢时间',
  strainRate: '应变速率',
  stressRatio: '应力比',
  testDirection: '试验方向',
  notchType: '缺口类型',
  // 微观组织
  microstructure: '微观组织',
  grainSize: '晶粒尺寸',
  austeniteGrainSize: '奥氏体晶粒度',
  ferriteContent: '铁素体含量',
  austeniteContent: '奥氏体含量',
  martensiteContent: '马氏体含量',
  pearliteContent: '珠光体含量',
  bainiteContent: '贝氏体含量',
  precipitatedPhase: '析出相',
  inclusionRating: '夹杂物评级',
  // 物理性能
  density: '密度',
  thermalConductivity: '热导率',
  thermalExpansionCoeff: '热膨胀系数',
  specificHeat: '比热容',
  electricalResistivity: '电阻率',
  meltingPoint: '熔点',
  curieTemperature: '居里温度',
  magneticPermeability: '磁导率',
  // 腐蚀性能
  corrosionRate: '腐蚀速率',
  corrosionType: '腐蚀类型',
  intergranularCorrosion: '晶间腐蚀',
  pittingCorrosionResistance: '耐点蚀性',
  stressCorrosionCracking: '应力腐蚀开裂',
  creviceCorrosion: '缝隙腐蚀',
  corrosionMedium: '腐蚀介质',
  corrosionTemp: '腐蚀温度',
  // 备注
  chemRemark: '化学成分备注',
  mechRemark: '力学性能备注',
  otherRemark: '其他备注',
  processRemark: '工艺备注',
  microstructureRemark: '组织备注',
  confidenceScore: '置信度',
};

// 导出字段顺序（来源字段在前）
const EXPORT_ORDER = [
  '文献名称', '来源分类', '文件路径', '相关性得分',
  '序号', '体系编号', '体系名称', '体系国家',
  '标准号', '标准名称', '标准备注', '发布日期',
  '牌号', '材料号类型', '材料号', '基体元素', '牌号说明',
  '材料类别(技术)', '材料类别(行业)', '产品类别', '形状', '用途', '交货状态',
  // 化学成分 (40个)
  'C', 'Si', 'Mn', 'P', 'S', 'Cr', 'Ni', 'Mo', 'Cu', 'Al',
  'V', 'Ti', 'Nb', 'W', 'B', 'Ca', 'Pb', 'Co', 'Re', 'N',
  'Als', 'Alr', 'Zn', 'Zr', 'Fe',
  'La', 'Ce', 'Y', 'Sc', 'REM', 'O', 'H', 'Sb', 'Sn', 'As',
  'Bi', 'Mg', 'Ta', 'Hf', 'Te',
  // 碳当量
  '碳当量公式', '碳当量值', '冷裂纹敏感系数公式', '冷裂纹敏感系数值',
  // 工艺信息
  '冶炼工艺', '铸造工艺', '成型工艺', '热处理', '表面处理',
  '固溶温度', '固溶时间', '淬火温度', '淬火介质',
  '回火温度', '回火时间', '时效温度', '时效时间',
  '退火温度', '退火时间', '正火温度', '正火时间',
  '冷却速度', '温加工温度', '冷加工率',
  // 力学性能
  '抗拉强度', '屈服强度', '断后伸长率', '断面收缩率',
  '冲击功', '冲击试验温度',
  '硬度HB', '硬度HRC', '硬度HV',
  '弯曲直径', '弯曲角度',
  '断裂韧性KIC', '断裂韧性JIC', 'CTOD',
  '疲劳极限', '蠕变强度', '持久强度', '蠕变速率',
  '疲劳裂纹扩展速率', '抗剪强度', '抗压强度',
  '泊松比', '弹性模量', '剪切模量',
  // 试验条件
  '试验类型', '试验标准', '试验温度', '试验环境',
  '取样位置', '试样取向', '试样厚度',
  '氢气压力', '氢浓度', '充氢方法', '充氢时间',
  '应变速率', '应力比', '试验方向', '缺口类型',
  // 微观组织
  '微观组织', '晶粒尺寸', '奥氏体晶粒度',
  '铁素体含量', '奥氏体含量', '马氏体含量',
  '珠光体含量', '贝氏体含量', '析出相', '夹杂物评级',
  // 物理性能
  '密度', '热导率', '热膨胀系数', '比热容',
  '电阻率', '熔点', '居里温度', '磁导率',
  // 腐蚀性能
  '腐蚀速率', '腐蚀类型', '晶间腐蚀', '耐点蚀性',
  '应力腐蚀开裂', '缝隙腐蚀', '腐蚀介质', '腐蚀温度',
  // 备注
  '化学成分备注', '力学性能备注', '工艺备注', '组织备注', '其他备注',
  '置信度',
];

async function exportDoneTasks() {
  console.log('📊 正在统计任务状态...');
  
  // 统计各状态任务数
  const statusCounts = await db
    .select({
      status: extractionTasks.status,
      count: sql<number>`count(*)`,
    })
    .from(extractionTasks)
    .groupBy(extractionTasks.status);
  
  console.log('任务状态统计:');
  for (const s of statusCounts) {
    console.log(`  ${s.status}: ${s.count}`);
  }
  
  // 获取所有done任务的记录
  console.log('\n📥 正在获取已完成任务的提取结果...');
  
  // 先获取所有done的任务ID
  const doneTasks = await db
    .select({
      id: extractionTasks.id,
      title: extractionTasks.title,
      originalFileName: extractionTasks.originalFileName,
      updatedAt: extractionTasks.updatedAt,
    })
    .from(extractionTasks)
    .where(sql`status = 'done'`)
    .orderBy(desc(extractionTasks.updatedAt));
  
  console.log(`已完成任务数: ${doneTasks.length}`);
  
  if (doneTasks.length === 0) {
    console.log('没有已完成的任务，退出。');
    return;
  }
  
  // 获取所有material records
  console.log('正在获取材料记录...');
  const allRecords = await db
    .select()
    .from(materialRecords);
  
  console.log(`材料记录总数: ${allRecords.length}`);
  
  // 按任务ID分组
  const recordsByTask = new Map<string, typeof allRecords>();
  for (const r of allRecords) {
    if (!recordsByTask.has(r.taskId)) {
      recordsByTask.set(r.taskId, []);
    }
    recordsByTask.get(r.taskId)!.push(r);
  }
  
  // 构建导出数据
  console.log('正在构建导出数据...');
  const exportData: Record<string, any>[] = [];
  
  for (const task of doneTasks) {
    const records = recordsByTask.get(task.id) || [];
    
    // 从标题或文件名推断来源分类
    let sourceCategory = '未知';
    const titleLower = (task.title || '').toLowerCase();
    const fileNameLower = (task.originalFileName || '').toLowerCase();
    if (titleLower.includes('不锈钢') || fileNameLower.includes('不锈钢')) {
      sourceCategory = '不锈钢';
    } else if (titleLower.includes('压力容器') || fileNameLower.includes('压力容器')) {
      sourceCategory = '压力容器';
    }
    
    if (records.length === 0) {
      // 没有提取到记录的任务也导出一行
      exportData.push({
        '文献名称': task.originalFileName || task.title,
        '来源分类': sourceCategory,
        '文件路径': '',
        '相关性得分': '',
        '序号': '',
        '牌号': '',
        '标准号': '',
      });
    } else {
      for (const record of records) {
        const row: Record<string, any> = {
          '文献名称': task.originalFileName || task.title,
          '来源分类': sourceCategory,
          '文件路径': '',
          '相关性得分': '',
        };
        
        // 映射所有字段
        for (const [dbField, cnField] of Object.entries(FIELD_MAP)) {
          if (dbField === 'sourceFileName' || dbField === 'sourceTaskTitle') continue;
          const value = (record as any)[dbField];
          if (value !== null && value !== undefined && value !== '') {
            row[cnField] = value;
          }
        }
        
        exportData.push(row);
      }
    }
  }
  
  console.log(`导出记录数: ${exportData.length}`);
  
  // 按EXPORT_ORDER排序字段
  const sortedExportData = exportData.map(row => {
    const sorted: Record<string, any> = {};
    for (const field of EXPORT_ORDER) {
      if (field in row) {
        sorted[field] = row[field];
      }
    }
    // 剩余字段追加在后面
    for (const [key, value] of Object.entries(row)) {
      if (!(key in sorted)) {
        sorted[key] = value;
      }
    }
    return sorted;
  });
  
  // 导出Excel
  const outputDir = 'W:/数据/导出结果';
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const outputFile = `${outputDir}/已完成结果_恢复导出_${timestamp}.xlsx`;
  
  console.log(`正在导出Excel: ${outputFile}`);
  
  const ws = XLSX.utils.json_to_sheet(sortedExportData);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, '提取结果');
  
  // 确保目录存在
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }
  
  XLSX.writeFile(wb, outputFile);
  
  console.log(`✅ 导出完成！文件: ${outputFile}`);
  console.log(`   已完成任务: ${doneTasks.length} 个`);
  console.log(`   提取记录: ${exportData.length} 条`);
  
  // 同时保存JSON备份
  const jsonFile = `${outputDir}/已完成结果_恢复导出_${timestamp}.json`;
  fs.writeFileSync(jsonFile, JSON.stringify(sortedExportData, null, 2), 'utf-8');
  console.log(`📦 JSON备份: ${jsonFile}`);
}

exportDoneTasks().catch(console.error);

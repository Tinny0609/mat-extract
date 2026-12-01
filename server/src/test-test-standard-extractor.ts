/**
 * 试验方法标准提取 - 原型测试
 * 运行：tsx src/test-test-standard-extractor.ts
 */

import { extractTestStandard } from './services/testStandardExtractor';
import * as path from 'path';

async function main() {
  const mdPath = 'D:\\TRAE\\铝合金试验标准数据提取\\数据模板\\GB_T 3251-2023\\1_GB_T_3251-2023.md';
  const outputPath = 'D:\\TRAE\\铝合金试验标准数据提取\\数据模板\\GB_T 3251-2023_extracted_v3.xlsx';

  console.log('开始提取试验方法标准数据...\n');
  console.log('输入文件:', mdPath);
  console.log('输出文件:', outputPath);
  console.log('');

  try {
    const data = await extractTestStandard(mdPath, outputPath);

    console.log('\n=== 详细结果 ===');

    console.log('\n【标准基本信息】');
    console.log('标准号:', data.basicInfo.stdNo);
    console.log('标准名称:', data.basicInfo.stdName);
    console.log('英文名称:', data.basicInfo.stdNameEn || '-');
    console.log('发布日期:', data.basicInfo.publishDate || '-');
    console.log('实施日期:', data.basicInfo.implementDate || '-');
    console.log('发布机构:', data.basicInfo.issueAgency || '-');
    console.log('代替标准:', data.basicInfo.replaceStd || '-');
    console.log('适用范围:', data.basicInfo.scope ? data.basicInfo.scope.substring(0, 50) + '...' : '-');

    console.log('\n【引用文件】');
    data.referenceDocuments.forEach((r, i) => {
      console.log(`  ${i + 1}. ${r.docNo} - ${r.docName.substring(0, 40)}`);
    });

    console.log('\n【仪器设备】');
    data.instruments.forEach((inst, i) => {
      console.log(`  ${i + 1}. ${inst.equipmentName} - ${(inst.specification || '').substring(0, 40)}...`);
    });

    console.log('\n【试样类型】');
    data.specimenTypes.slice(0, 5).forEach((s, i) => {
      console.log(`  ${i + 1}. ${s.modelNo} - ${s.specimenType}`);
    });
    if (data.specimenTypes.length > 5) {
      console.log(`  ... 还有 ${data.specimenTypes.length - 5} 条`);
    }

    console.log('\n【试验准备】');
    data.testPreparations.forEach((p, i) => {
      console.log(`  ${i + 1}. ${p.item}`);
    });

    console.log('\n【试验结果】');
    data.testResults.forEach((r, i) => {
      console.log(`  ${i + 1}. ${r.testItem}`);
    });

    console.log('\n【参考公式】');
    data.referenceFormulas.forEach((f, i) => {
      console.log(`  ${i + 1}. ${f.formula.substring(0, 50)}...`);
    });

    console.log('\n【参考示意图】');
    data.referenceFigures.slice(0, 5).forEach((fig, i) => {
      console.log(`  ${i + 1}. ${fig.figureName}`);
    });
    if (data.referenceFigures.length > 5) {
      console.log(`  ... 还有 ${data.referenceFigures.length - 5} 张`);
    }

    console.log('\n【尺寸名词对照】');
    data.dimensionTerms.forEach((t, i) => {
      console.log(`  ${i + 1}. ${t.productCategory1} - ${t.thicknessTerm}`);
    });

  } catch (error) {
    console.error('❌ 提取失败:', error);
    process.exit(1);
  }
}

main();

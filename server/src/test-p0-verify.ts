import { extractTestStandard } from './services/testStandardExtractor';

async function test() {
  const data = await extractTestStandard(
    'D:\\TRAE\\铝合金试验标准数据提取\\数据模板\\GB_T 3251-2023\\1_GB_T_3251-2023.md',
    'D:\\TRAE\\铝合金试验标准数据提取\\数据模板\\test_p1_optimized.xlsx'
  );

  console.log('\n=== 试验步骤详情 ===');
  data.testSteps.forEach((s, i) => {
    console.log(`  ${i+1}. [${s.stepOrder}] ${s.testItem}`);
    console.log(`     内容: ${(s.stepContent || '').substring(0, 60)}...`);
  });

  console.log('\n=== 仪器设备详情 ===');
  data.instruments.forEach((inst, i) => {
    console.log(`  ${i+1}. ${inst.equipmentName}`);
    console.log(`     要求: ${(inst.requirement || '').substring(0, 80)}...`);
  });

  console.log('\n=== 引用文件详情 ===');
  data.referenceDocuments.forEach((doc, i) => {
    console.log(`  ${i+1}. ${doc.docNo} - ${doc.docName}`);
  });

  console.log('\n=== 公式详情 ===');
  data.referenceFormulas.forEach((f, i) => {
    console.log(`  ${i+1}. 公式${f.serialNo}`);
    console.log(`     公式: ${f.formula.substring(0, 80)}...`);
    console.log(`     说明: ${(f.formulaDescription || '').substring(0, 60)}...`);
  });

  console.log('\n=== 尺寸名词对照表详情 ===');
  data.dimensionTerms.forEach((t, i) => {
    console.log(`  ${i+1}. ${t.productCategory1} / ${t.productCategory2}`);
    console.log(`     厚度名词: ${t.thicknessTerm}`);
    console.log(`     宽度名词: ${t.widthTerm || '-'}`);
  });
}

test();

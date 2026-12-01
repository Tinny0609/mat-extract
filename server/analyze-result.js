const fs = require('fs');
const path = require('path');

const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'task-full-result.json'), 'utf8'));
const task = data.data.task;
const modelAResults = data.data.results.model_a;

console.log('=== Task Summary ===');
console.log('Task status:', task.status);
console.log('');

if (modelAResults && modelAResults.length > 0) {
  const allRecords = [];
  modelAResults.forEach(batch => {
    if (batch.result && Array.isArray(batch.result)) {
      allRecords.push(...batch.result);
    }
  });
  
  console.log('Total records extracted (Model A):', allRecords.length);
  console.log('');
  
  allRecords.forEach((rec, idx) => {
    const filled = Object.entries(rec).filter(([k, v]) => v !== null && v !== undefined && v !== '');
    console.log(`--- Record ${idx + 1}: ${rec.gradeName || 'unknown'} | ${rec.testGroupId || 'no-group'} | ${filled.length} filled fields ---`);
  });
  
  console.log('');
  console.log('=== First record detail ===');
  if (allRecords.length > 0) {
    const rec = allRecords[0];
    Object.entries(rec).forEach(([key, val]) => {
      if (val !== null && val !== undefined && val !== '') {
        const valStr = typeof val === 'string' && val.length > 100 ? val.substring(0, 100) + '...' : val;
        console.log(`  ${key}: ${valStr}`);
      }
    });
  }
  
  console.log('');
  console.log('=== All record groups ===');
  allRecords.forEach((rec, idx) => {
    console.log(`  ${idx + 1}. grade=${rec.gradeName || '?'}, group=${rec.testGroupId || '?'}, condition=${rec.testConditionType || rec.hydrogenChargingMethod || '?'}, Rm=${rec.tensileStrength || '?'}, Rp=${rec.yieldStrength || '?'}, A=${rec.elongation || '?'}, Z=${rec.reductionArea || '?'}, HEI=${rec.hydrogenEmbrittlementIndex || '?'}, CTOD=${rec.ctod || '?'}`);
  });
}

console.log('');
console.log('=== Field coverage analysis (all records combined) ===');
if (modelAResults && modelAResults.length > 0) {
  const allRecords = [];
  modelAResults.forEach(batch => {
    if (batch.result && Array.isArray(batch.result)) {
      allRecords.push(...batch.result);
    }
  });
  
  const fieldStats = {};
  allRecords.forEach(rec => {
    Object.entries(rec).forEach(([key, val]) => {
      if (!fieldStats[key]) fieldStats[key] = 0;
      if (val !== null && val !== undefined && val !== '') {
        fieldStats[key]++;
      }
    });
  });
  
  const categories = {
    '文献信息': ['serialNo', 'fileName', 'keywords', 'researchObject', 'researchObjectType', 'researchMethodName', 'researchMethodType', 'researchMethodDesc', 'testGroupId', 'testConclusionDesc'],
    '牌号': ['gradeName'],
    '化学成分': ['Fe', 'C', 'Si', 'Mn', 'P', 'S', 'Cr', 'Mo', 'V', 'Ti', 'Ni', 'Nb', 'N', 'B', 'Re', 'La', 'Ce', 'O', 'otherElements', 'Cu', 'Al', 'Sb', 'Sn', 'REM'],
    '工艺信息': ['processDesc', 'solutionTemp', 'solutionHoldTime', 'annealingTemp', 'annealingHoldTime', 'quenchingTemp', 'quenchingHoldTime', 'quenchingMedium', 'coolingRate', 'temperingTemp', 'temperingHoldTime', 'agingTemp', 'agingHoldTime', 'smeltingEquipment', 'forgingStartTemp', 'forgingHoldTime', 'forgingEndTemp', 'rollingStartTemp', 'rollingEndTemp', 'rollingPasses', 'thicknessBeforeRolling', 'thicknessAfterRolling', 'totalReduction', 'totalReductionRate', 'coolingMethodAfterRolling', 'normalizingTemp', 'normalizingTime', 'normalizingCoolingMethod', 'temperingCoolingMethod', 'preparationProcess', 'rollingProcess'],
    '微观结构': ['phaseName', 'phaseMorphologyDesc', 'phaseFraction', 'hydrogenTrapDensity', 'averageSize', 'volumeFraction', 'grainSize', 'kamAverage', 'dislocationDensity', 'otherMicrostructure'],
    '试验条件': ['testConditionType', 'specimenOrientation', 'testTemperature', 'hydrogenChargingMethod', 'hydrogenPressure', 'hydrogenChargingTemp', 'hydrogenChargingTime'],
    '力学性能': ['tensileStrength', 'yieldStrength', 'elongation', 'reductionArea', 'hydrogenEmbrittlementIndex', 'elongationLossAfterHydrogen', 'reductionAreaLossAfterHydrogen', 'hicThresholdStress', 'fractureToughnessKIC', 'ctod', 'fractureFeatureDesc', 'impactEnergy', 'impactTemp', 'hardnessHb'],
    '氢相关参数': ['tdsPeakTemp', 'peakHydrogenContent', 'trapActivationEnergy', 'trapDensity', 'effectiveHydrogenDiffusivity', 'apparentHydrogenSolubility', 'hydrogenPermeability', 'hydrogenConcentrationProfile', 'surfaceAdsorbedHydrogenConcentration'],
    '经验公式': ['formulaName', 'formulaLatex', 'formulaParamDesc'],
    '备注': ['remarks'],
  };
  
  Object.entries(categories).forEach(([cat, fields]) => {
    const filled = fields.filter(f => fieldStats[f] > 0).length;
    console.log(`  ${cat}: ${filled}/${fields.length} fields have data`);
  });
}

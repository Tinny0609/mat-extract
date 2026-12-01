/**
 * 化学元素常量定义
 * 统一管理化学元素字段名称，避免硬编码
 */

// 40个常用化学元素
export const CHEMICAL_ELEMENTS = [
  'Fe', 'C', 'Mn', 'Si', 'S', 'P', 'Cr', 'Ni', 'Mo', 'W',
  'V', 'Ti', 'B', 'Cu', 'Nb', 'Ca', 'Pb', 'Al', 'Co', 'Re',
  'N', 'Als', 'Alr', 'Zn', 'Zr', 'La', 'Ce', 'Y', 'Sc', 'REM',
  'O', 'H', 'Sb', 'Sn', 'As', 'Bi', 'Mg', 'Ta', 'Hf', 'Te'
] as const;

export type ChemicalElement = typeof CHEMICAL_ELEMENTS[number];

// 主要合金元素（用于快速判断材料类型）
export const MAIN_ALLOY_ELEMENTS = ['Cr', 'Ni', 'Mo', 'W', 'V', 'Ti', 'Nb', 'Cu', 'Al'] as const;

// 不锈钢判定阈值：Cr >= 10.5%
export const STAINLESS_STEEL_CR_THRESHOLD = 10.5;

/**
 * 从记录中提取化学成分对象
 */
export function extractChemicalComposition(record: Record<string, any>): Record<string, string> {
  const composition: Record<string, string> = {};
  for (const element of CHEMICAL_ELEMENTS) {
    const value = record[element];
    if (value !== undefined && value !== null && value !== '') {
      composition[element] = String(value);
    }
  }
  return composition;
}

/**
 * 获取化学成分字段名列表（用于数据库插入）
 */
export function getChemicalElementFields(): string[] {
  return [...CHEMICAL_ELEMENTS];
}

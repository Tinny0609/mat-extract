/**
 * MatKM 研究链路受控词表
 *
 * 节点/边词表取自低密度钢研究链路图谱（research_chain_graph.json）的权威定义：
 * - 12 节点类型 = 意图 5 + 执行 3 + 材料 4
 * - 16 边类型 = 叙事 / 执行 / 因果 / 跨层
 *
 * pre_chain（前置知识链路）与 P1 的 research_chains / knowledge_spectrum 共用此词表。
 */

/** 节点大类 */
export type NodeGroup = 'intent' | 'execution' | 'material';

/** 节点类型定义 */
export interface NodeTypeDef {
  /** 图谱写法的类型名（首字母大写） */
  type: string;
  group: NodeGroup;
  /** 中文名 */
  label: string;
  /** 归属阶段：A=意图链阶段，B=方案细化链阶段 */
  stage: 'A' | 'B';
}

/** 12 节点类型 */
export const NODE_TYPES: NodeTypeDef[] = [
  // 意图 5（阶段 A）
  { type: 'Scenario', group: 'intent', label: '研究场景', stage: 'A' },
  { type: 'Problem', group: 'intent', label: '问题', stage: 'A' },
  { type: 'Hypothesis', group: 'intent', label: '假设', stage: 'A' },
  { type: 'Goal', group: 'intent', label: '目标', stage: 'A' },
  { type: 'Conclusion', group: 'intent', label: '结论', stage: 'A' },
  // 执行 3（阶段 B）
  { type: 'Scheme', group: 'execution', label: '研究方案', stage: 'B' },
  { type: 'Experiment', group: 'execution', label: '实验', stage: 'B' },
  { type: 'Result', group: 'execution', label: '结果', stage: 'B' },
  // 材料 4（阶段 B）
  { type: 'Composition', group: 'material', label: '成分', stage: 'B' },
  { type: 'Process', group: 'material', label: '工艺', stage: 'B' },
  { type: 'Structure', group: 'material', label: '结构', stage: 'B' },
  { type: 'Property', group: 'material', label: '性能', stage: 'B' },
];

/** 16 边类型 */
export interface EdgeTypeDef {
  type: string;
  /** 中文名 */
  label: string;
  /** 归类：narration=叙事 / execution=执行 / causal=因果 / cross=跨层 */
  kind: 'narration' | 'execution' | 'causal' | 'cross';
}

export const EDGE_TYPES: EdgeTypeDef[] = [
  // 叙事（意图层）
  { type: 'SETS_GOAL', label: '设定目标', kind: 'narration' },
  { type: 'PROPOSES', label: '提出', kind: 'narration' },
  { type: 'DESIGNS', label: '设计', kind: 'narration' },
  { type: 'CONCLUDES', label: '得出结论', kind: 'narration' },
  { type: 'LEADS_TO', label: '引出', kind: 'narration' },
  { type: 'SUPPORTS', label: '支撑', kind: 'narration' },
  { type: 'BASES_ON', label: '基于', kind: 'narration' },
  // 执行（方案-实验）
  { type: 'EXECUTES', label: '执行', kind: 'execution' },
  { type: 'PART_OF', label: '组成部分', kind: 'execution' },
  // 因果（材料四面体）
  { type: 'DETERMINES', label: '决定', kind: 'causal' },
  { type: 'GENERATES', label: '产生', kind: 'causal' },
  { type: 'CONSTRAINS', label: '约束', kind: 'causal' },
  { type: 'YIELDS', label: '得到', kind: 'causal' },
  // 跨层
  { type: 'SUBTYPE_OF', label: '属于子类', kind: 'cross' },
  { type: 'MEASURED_AS', label: '测量为', kind: 'cross' },
  { type: 'CALCULATED_FROM', label: '由…计算', kind: 'cross' },
];

/** 节点类型名集合（校验用） */
export const NODE_TYPE_SET = new Set(NODE_TYPES.map((n) => n.type));
/** 边类型名集合（校验用） */
export const EDGE_TYPE_SET = new Set(EDGE_TYPES.map((e) => e.type));

/** material_role 受控词表 */
export const MATERIAL_ROLES = ['target', 'comparison', 'unknown'] as const;

/**
 * 双层框架 12 分区 A-L（四面体 + 元数据层）
 * 供 knowledge_presets.zoneMappingJson 使用。
 */
export interface ZoneDef {
  zone: string;
  name: string;
  layer: 'metadata' | 'core';
  /** 对应四面体要素；元数据层为 null */
  element: 'composition' | 'process' | 'structure' | 'property' | null;
  columns: number;
}

export const FRAMEWORK_ZONES: ZoneDef[] = [
  { zone: 'A', name: '数据来源信息', layer: 'metadata', element: null, columns: 18 },
  { zone: 'B', name: '材料基本信息', layer: 'metadata', element: null, columns: 4 },
  { zone: 'C', name: '化学成分', layer: 'core', element: 'composition', columns: 23 },
  { zone: 'D', name: '工艺条件', layer: 'core', element: 'process', columns: 18 },
  { zone: 'E', name: '结构信息', layer: 'core', element: 'structure', columns: 11 },
  { zone: 'F', name: '试验条件', layer: 'metadata', element: null, columns: 11 },
  { zone: 'G', name: '力学性能', layer: 'core', element: 'property', columns: 15 },
  { zone: 'H', name: '断裂韧性', layer: 'core', element: 'property', columns: 3 },
  { zone: 'I', name: '腐蚀与疲劳', layer: 'core', element: 'property', columns: 17 },
  { zone: 'J', name: '摩擦物理表面', layer: 'core', element: 'property', columns: 18 },
  { zone: 'K', name: '氢扩散与氢脆', layer: 'core', element: 'property', columns: 5 },
  { zone: 'L', name: '其他性能', layer: 'metadata', element: null, columns: 2 },
];

/** 节点是否存在且类型合法 */
export function isValidNodeType(type: string): boolean {
  return NODE_TYPE_SET.has(type);
}

/** 边是否存在且类型合法 */
export function isValidEdgeType(type: string): boolean {
  return EDGE_TYPE_SET.has(type);
}
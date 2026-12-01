// 合并结果类型定义

export interface FieldSource {
  value: any;
  batchIndex: number;
}

export interface MergedField {
  value: any;
  sources: FieldSource[];
  hasConflict: boolean;
}

export interface MergedRecord {
  牌号: string;
  fields: Record<string, MergedField>;
  sourceBatches: number[];
  totalCount: number;
  isHallucinated: boolean;
  hallucinationNote?: string;
}

export interface MergedResult {
  model_a: MergedRecord[];
  model_b: MergedRecord[];
}

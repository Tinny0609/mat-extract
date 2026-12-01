/**
 * 试验方法标准数据提取 - 原型模块
 * 
 * 功能：从 Markdown/PDF 文本中提取试验方法标准的结构化数据
 * 输出：多 Sheet Excel 文件
 * 
 * 提取维度：
 * 1. 标准基本信息
 * 2. 引用文件
 * 3. 术语定义
 * 4. 仪器设备
 * 5. 试验试剂（可选）
 * 6. 试样类型及尺寸
 * 7. 试验准备
 * 8. 试验步骤
 * 9. 试验结果
 * 10. 参考公式
 * 11. 参考示意图
 * 12. 尺寸名词对照表
 */

import * as fs from 'fs';
import * as path from 'path';
import * as XLSX from 'xlsx';

// ==================== 类型定义 ====================

// 标准基本信息
export interface StandardBasicInfo {
  stdNo: string;
  stdName: string;
  stdNameEn?: string;
  publishDate?: string;
  implementDate?: string;
  issueAgency?: string;
  implementAgency?: string;
  replaceStd?: string;
  scope?: string;
}

// 引用文件
export interface ReferenceDocument {
  serialNo: number;
  stdNo: string;
  docNo: string;
  docName: string;
  remark?: string;
}

// 术语定义
export interface TermDefinition {
  serialNo: number;
  stdNo: string;
  termName: string;
  termDefinition: string;
  englishTerm?: string;
}

// 仪器设备
export interface InstrumentEquipment {
  serialNo: number;
  stdNo: string;
  equipmentName: string;
  specification?: string;
  requirement?: string;
  verificationInterval?: string;
  remark?: string;
}

// 试验试剂/材料
export interface TestReagent {
  serialNo: number;
  stdNo: string;
  reagentName: string;
  purity?: string;
  concentration?: string;
  preparation?: string;
  remark?: string;
}

// 试样类型
export interface SpecimenType {
  serialNo: number;
  stdNo: string;
  testItem: string;
  specimenType: string;
  modelNo: string;
  diameter?: string;
  diameterTolerance?: string;
  width?: string;
  widthTolerance?: string;
  length: string;
  lengthTolerance?: string;
  gaugeLength?: string;
  coaxiality?: string;
  applicableTests?: string;
  remark?: string;
}

// 试验准备
export interface TestPreparation {
  serialNo: number;
  stdNo: string;
  object: string;
  item: string;
  description: string;
  formulaRef?: string;
  figureRef?: string;
}

// 试验步骤
export interface TestStep {
  serialNo: number;
  stdNo: string;
  testItem: string;
  stepOrder: string;
  stepContent: string;
  description?: string;
  possibleSituation?: string;
  handlingMethod?: string;
}

// 试验结果
export interface TestResult {
  serialNo: number;
  stdNo: string;
  testItem: string;
  resultDescription: string;
  formulaRef?: string;
  figureRef?: string;
}

// 参考公式
export interface ReferenceFormula {
  serialNo: number;
  stdNo: string;
  formula: string;
  formulaDescription: string;
}

// 参考示意图
export interface ReferenceFigure {
  serialNo: number;
  stdNo: string;
  figureName: string;
  figureImage?: string;
  figureDescription?: string;
  figurePath?: string;
}

// 尺寸名词对照表
export interface DimensionTerm {
  serialNo: number;
  stdNo: string;
  productCategory1: string;
  productCategory2: string;
  thicknessTerm: string;
  widthTerm?: string;
}

// 完整提取数据
export interface ExtractedData {
  basicInfo: StandardBasicInfo;
  referenceDocuments: ReferenceDocument[];
  termDefinitions: TermDefinition[];
  instruments: InstrumentEquipment[];
  reagents: TestReagent[];
  specimenTypes: SpecimenType[];
  testPreparations: TestPreparation[];
  testSteps: TestStep[];
  testResults: TestResult[];
  referenceFormulas: ReferenceFormula[];
  referenceFigures: ReferenceFigure[];
  dimensionTerms: DimensionTerm[];
}

// ==================== MD 解析器 ====================

export class TestStandardParser {
  private content: string;
  private stdNo: string = '';
  private stdName: string = '';

  constructor(content: string) {
    this.content = content;
    this.extractStandardNo();
  }

  // 提取标准号（简化）
  private extractStandardNo(): void {
    const stdNoMatch = this.content.match(/##\s*(GB[\/\w\s\-]+—\d+)\s*\n/);
    if (stdNoMatch) {
      this.stdNo = stdNoMatch[1].trim();
    }
    if (!this.stdNo) {
      const altMatch = this.content.match(/(GB\/T\s*\d+[—\-]\d+)/);
      if (altMatch) this.stdNo = altMatch[1].trim();
    }
  }

  // 提取标准基本信息
  private extractBasicInfo(): StandardBasicInfo {
    const info: StandardBasicInfo = {
      stdNo: this.stdNo,
      stdName: '',
    };

    // 标准名称（中文）
    const stdNameMatch = this.content.match(/#\s+(?:中华人民共和国国家标准\s*)?\s*\n\s*##\s*(?:GB[\/\w\s\-]+—\d+)\s*\n\s*代替\s+([^\n]+)\s*\n\s*#\s+([^\n]+)/);
    if (stdNameMatch) {
      info.replaceStd = stdNameMatch[1].trim();
      info.stdName = stdNameMatch[2].trim();
    } else {
      const altMatch = this.content.match(/#\s+([^\n]+试验方法[^\n]*)\s*\n/);
      if (altMatch) info.stdName = altMatch[1].trim();
    }

    // 英文名称
    const enNameMatch = this.content.match(/##\s+([A-Za-z][^\n]+)\s*\n\s*国家市场监督管理总局/);
    if (enNameMatch) info.stdNameEn = enNameMatch[1].trim();

    // 发布日期、实施日期
    const dateMatch = this.content.match(/<!--\s*\*\*(\d{4}-\d{2}-\d{2})\*\*\s*发布\s*-->\s*\n\s*<!--\s*\*\*(\d{4}-\d{2}-\d{2})\*\*\s*实施\s*-->/);
    if (dateMatch) {
      info.publishDate = dateMatch[1];
      info.implementDate = dateMatch[2];
    } else {
      const altDateMatch = this.content.match(/\*\*(\d{4}-\d{2}-\d{2})\*\*\s*[发实施]/);
      if (altDateMatch) info.publishDate = altDateMatch[1];
    }

    // 发布机构
    if (this.content.includes('国家市场监督管理总局')) {
      info.issueAgency = '国家市场监督管理总局';
    }
    if (this.content.includes('国家标准化管理委员会')) {
      info.implementAgency = '国家标准化管理委员会';
    }

    // 范围
    const scopeMatch = this.content.match(/##\s*1\s+范围\s*\n\s*本文件描述了[^\n]*[。\.]\s*\n\s*本文件适用于([^\n]+)[。\.]/);
    if (scopeMatch) info.scope = scopeMatch[1].trim();

    return info;
  }

  // 提取引用文件
  private extractReferenceDocuments(): ReferenceDocument[] {
    const docs: ReferenceDocument[] = [];
    
    const refSectionMatch = this.content.match(/##\s*2\s+规范性引用文件\s*\n([\s\S]*?)(?=\n##\s*3\s+|$)/);
    if (!refSectionMatch) return docs;

    const section = refSectionMatch[1];
    const lines = section.split('\n').map(l => l.trim()).filter(l => l.length > 0);
    let serialNo = 0;

    const stdNoTwoLineRegex = /^(GB|JJG|JJF|ISO|IEC|ASTM|API|ANSI|ASME|BS|DIN|JIS|YB|HB)\s*\/?\s*T?\s*\d+[—\-]?\d*\s*$/i;
    const stdNoOneLineRegex = /^(GB|JJG|JJF|ISO|IEC|ASTM|API|ANSI|ASME|BS|DIN|JIS|YB|HB)\s*\/?\s*T?\s*\d+[—\-]?\d*\s+(.+)$/i;
    
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      
      if (stdNoTwoLineRegex.test(line)) {
        serialNo++;
        const docNo = line.replace(/\s+/g, ' ').trim();
        let docName = '';

        if (i + 1 < lines.length && !stdNoTwoLineRegex.test(lines[i + 1]) && !stdNoOneLineRegex.test(lines[i + 1])) {
          docName = lines[i + 1];
          i++;
        }

        docs.push({
          serialNo,
          stdNo: this.stdNo,
          docNo,
          docName,
        });
      } else if (stdNoOneLineRegex.test(line)) {
        const match = line.match(stdNoOneLineRegex);
        if (match) {
          serialNo++;
          docs.push({
            serialNo,
            stdNo: this.stdNo,
            docNo: match[0].replace(match[2], '').trim(),
            docName: match[2].trim(),
          });
        }
      }
    }

    return docs;
  }

  // 提取术语定义
  private extractTermDefinitions(): TermDefinition[] {
    const terms: TermDefinition[] = [];

    const termSectionMatch = this.content.match(/##\s*3\s+术语(?:和定义|和定义)?\s*(?:和定义)?\s*\n([\s\S]*?)(?=##\s*4\s+方法概述|##\s*4\s+总则|##\s*##?\s*[^3])/);
    if (!termSectionMatch) return terms;

    const section = termSectionMatch[1];
    const termRegex = /(\d+\.\d+)\s+([^\n]+)\s*\n([\s\S]*?)(?=\n\s*\d+\.\d+\s|\n\s*##|\n\s*#\s*$|$)/g;
    let match;
    let serialNo = 0;

    while ((match = termRegex.exec(section)) !== null) {
      serialNo++;
      const termNo = match[1];
      const termName = match[2].trim();
      let definition = match[3].trim();

      definition = definition
        .replace(/<[^>]+>/g, '')
        .replace(/\n+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

      if (termName && definition) {
        terms.push({
          serialNo,
          stdNo: this.stdNo,
          termName: `${termNo} ${termName}`,
          termDefinition: definition,
        });
      }
    }

    return terms;
  }

  // 提取仪器设备
  private extractInstruments(): InstrumentEquipment[] {
    const instruments: InstrumentEquipment[] = [];

    const sectionMatch = this.content.match(/##\s*6\s+仪器设备\s*\n([\s\S]*?)(?=\n##\s*[7-9]\s+|$)/);
    if (!sectionMatch) return instruments;

    const section = sectionMatch[1];
    const itemRegex = /###\s*(\d+\.\d+)\s+([^\n]+)\s*\n([\s\S]*?)(?=\n\s*###\s*\d+\.\d+\s|\n\s*##\s|$)/g;
    let match;
    let serialNo = 0;

    while ((match = itemRegex.exec(section)) !== null) {
      serialNo++;
      const itemNo = match[1];
      const itemName = match[2].trim();
      let content = match[3].trim();

      content = content
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/\*\*/g, '')
        .replace(/\n{2,}/g, '\n')
        .trim();

      const subItems: string[] = [];
      const subItemRegex = /\d+\.\d+\.\d+\s+[^\n]+/g;
      let subMatch;
      while ((subMatch = subItemRegex.exec(content)) !== null) {
        subItems.push(subMatch[0].trim());
      }

      let requirement = subItems.length > 0 ? subItems.join('；') : content.substring(0, 500);

      instruments.push({
        serialNo,
        stdNo: this.stdNo,
        equipmentName: `${itemNo} ${itemName}`,
        specification: '',
        requirement: requirement || undefined,
      });
    }

    return instruments;
  }

  // 提取试验试剂
  private extractReagents(): TestReagent[] {
    const reagents: TestReagent[] = [];

    const sectionMatch = this.content.match(/(?:##\s*6\s+试剂|##\s*7\s+试验试剂|##\s*[^6]\s+试剂(?:和材料)?)\s*\n([\s\S]*?)(?=\n\s*##\s*7\s+|##\s*##?\s*[^试])/);
    if (!sectionMatch) return reagents;

    const section = sectionMatch[1];
    const lines = section.split('\n');
    let serialNo = 0;

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#') || trimmed.includes('：：')) continue;

      const reagentMatch = trimmed.match(/^(\d+\.\d+)\s+(.+?)(?:\s*[，,]\s*(.+?))?(?:\s*[，,]\s*(.+))?$/);
      if (reagentMatch) {
        serialNo++;
        reagents.push({
          serialNo,
          stdNo: this.stdNo,
          reagentName: reagentMatch[1] + ' ' + reagentMatch[2].trim(),
          remark: reagentMatch[3] || undefined,
        });
      }
    }

    return reagents;
  }

  // 解析所有 HTML 表格
  private parseHtmlTables(): { headerRows: string[][]; dataRows: string[][] }[] {
    const tables: { headerRows: string[][]; dataRows: string[][] }[] = [];
    const tableRegex = /<table[^>]*>([\s\S]*?)<\/table>/gi;
    let match;

    while ((match = tableRegex.exec(this.content)) !== null) {
      const tableHtml = match[1];
      const rows: string[][] = [];
      const rowRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
      let rowMatch;

      while ((rowMatch = rowRegex.exec(tableHtml)) !== null) {
        const rowHtml = rowMatch[1];
        const cells: string[] = [];
        const cellRegex = /<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi;
        let cellMatch;

        while ((cellMatch = cellRegex.exec(rowHtml)) !== null) {
          let cellText = cellMatch[1]
            .replace(/<br\s*\/?>/gi, '\n')
            .replace(/<[^>]+>/g, '')
            .replace(/&nbsp;/g, ' ')
            .replace(/&amp;/g, '&')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/\s+/g, ' ')
            .trim();
          cells.push(cellText);
        }
        if (cells.length > 0) {
          rows.push(cells);
        }
      }

      if (rows.length > 0) {
        tables.push({
          headerRows: rows.slice(0, 2),
          dataRows: rows.slice(2),
        });
      }
    }

    return tables;
  }

  // 提取章节内容
  private getSectionContent(sectionTitle: string): string {
    const escapedTitle = sectionTitle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(
      `##\\s*${escapedTitle}\\s*\\n([\\s\\S]*?)(?=\\n##\\s|$)`,
      'i'
    );
    const match = this.content.match(regex);
    return match ? match[1] : '';
  }

  // 提取公式
  private extractFormulas(): ReferenceFormula[] {
    const formulas: ReferenceFormula[] = [];
    
    const formulaRefRegex = /按公式（(\d+)）计算/g;
    let refMatch;
    const formulaNumbers: number[] = [];
    
    while ((refMatch = formulaRefRegex.exec(this.content)) !== null) {
      const num = parseInt(refMatch[1]);
      if (!formulaNumbers.includes(num)) {
        formulaNumbers.push(num);
      }
    }
    
    formulaNumbers.sort((a, b) => a - b);
    
    for (const formulaNo of formulaNumbers) {
      const formulaInfo = this.findFormulaByNo(formulaNo);
      if (formulaInfo) {
        formulas.push({
          serialNo: formulaNo,
          stdNo: this.stdNo,
          formula: formulaInfo.formula,
          formulaDescription: formulaInfo.description,
        });
      }
    }

    return formulas;
  }

  // 根据公式编号查找公式内容
  private findFormulaByNo(no: number): { formula: string; description: string } | null {
    const refPattern = `按公式（${no}）计算`;
    const refIdx = this.content.indexOf(refPattern);
    if (refIdx === -1) return null;

    const searchStart = refIdx + refPattern.length;
    const searchEnd = Math.min(searchStart + 800, this.content.length);
    const searchText = this.content.substring(searchStart, searchEnd);

    let formulaEndPos = -1;
    let formula = '';
    
    const tagPattern = new RegExp(`\\\\tag\\{\\s*${no}\\s*\\}`);
    const tagMatch = searchText.match(tagPattern);
    if (tagMatch) {
      formulaEndPos = searchStart + (tagMatch.index || 0) + (tagMatch[0] || '').length + 2;
      const formulaStartPos = Math.max(searchStart, formulaEndPos - 300);
      const formulaArea = this.content.substring(formulaStartPos, formulaEndPos);
      
      const doubleDollarMatch = formulaArea.match(/\$\$([\s\S]*?)\$\$/);
      if (doubleDollarMatch) {
        formula = `$$${doubleDollarMatch[1].trim()}$$`;
      }
    }
    
    if (!formula) {
      const noPattern = new RegExp(`[（(]\\s*${no}\\s*[）)]`);
      const noMatch = searchText.match(noPattern);
      if (noMatch) {
        formulaEndPos = searchStart + (noMatch.index || 0) + (noMatch[0] || '').length;
        const formulaStartPos = Math.max(searchStart, formulaEndPos - 300);
        const formulaArea = this.content.substring(formulaStartPos, formulaEndPos);
        
        const doubleDollarMatch = formulaArea.match(/\$\$([\s\S]*?)\$\$/);
        if (doubleDollarMatch) {
          formula = `$$${doubleDollarMatch[1].trim()}$$`;
        }
        
        if (!formula) {
          const singleDollarMatch = formulaArea.match(/\$([^$\n]+)\$/);
          if (singleDollarMatch) {
            formula = `$$${singleDollarMatch[1].trim()}$$`;
          }
        }
        
        if (!formula) {
          const dotsMatch = formulaArea.match(/([^\n]+?)\s*[·・⋯.…]+\s*[（(]/);
          if (dotsMatch) {
            formula = `$$${dotsMatch[1].trim()}$$`;
          }
        }
        
        if (!formula) {
          const lines = formulaArea.split('\n').filter(l => l.trim().length > 0);
          for (let i = lines.length - 1; i >= 0; i--) {
            const line = lines[i].trim();
            if (line && !line.includes('按公式') && !line.startsWith('#') && !line.startsWith('式中') && !line.startsWith('<')) {
              const cleanLine = line.replace(/[·・⋯.…]+\s*[（(]\s*\d+\s*[）)]\s*$/, '').trim();
              if (cleanLine && cleanLine.length > 2) {
                formula = `$$${cleanLine}$$`;
                break;
              }
            }
          }
        }
      }
    }

    if (!formula || formulaEndPos === -1) return null;

    let description = '';
    const afterFormula = this.content.substring(formulaEndPos, formulaEndPos + 500);
    const descMatch = afterFormula.match(/式中[：:]([\s\S]*?)(?=\n\n|\n###|\n##|$)/);
    if (descMatch) {
      description = descMatch[1].trim().replace(/\n\s*/g, '；');
    }

    return { formula, description };
  }

  // 提取图片
  private extractFigures(): ReferenceFigure[] {
    const figures: ReferenceFigure[] = [];
    const imgRegex = /!\[([^\]]*)\]\(([^)]+)\)/g;
    let match;
    let index = 0;

    while ((match = imgRegex.exec(this.content)) !== null) {
      index++;
      const [, altText, imgPath] = match;

      let figureName = '';
      let description = '';

      const pos = match.index + match[0].length;
      const afterText = this.content.substring(pos, pos + 500);

      const nameMatch = afterText.match(/\*?\*?图(\d+)\s*([^\n*]+)\*?\*?/);
      if (nameMatch) {
        figureName = `图${nameMatch[1]} ${nameMatch[2].trim()}`;
      }

      const descMatch = afterText.match(/标引序号说明：([\s\S]*?)(?=\n\s*\n|\n##|$)/);
      if (descMatch) {
        description = descMatch[1].trim().replace(/\n\s+/g, '\n').trim();
      }

      if (!figureName) {
        figureName = `图片${index}`;
      }

      figures.push({
        serialNo: index,
        stdNo: this.stdNo,
        figureName,
        figureImage: altText,
        figureDescription: description,
        figurePath: imgPath,
      });
    }

    return figures;
  }

  // 提取试样类型（从表3、表4等试样表格）
  private extractSpecimenTypes(): SpecimenType[] {
    const specimens: SpecimenType[] = [];
    const tables = this.parseHtmlTables();
    let serialNo = 0;

    for (const table of tables) {
      const allRows = [...table.headerRows, ...table.dataRows];
      if (allRows.length < 3) continue;

      const firstRow = allRows[0] || [];
      const secondRow = allRows[1] || [];

      const hasModel = firstRow.some(c => /型号/.test(c)) || secondRow.some(c => /型号/.test(c));
      const hasLength = firstRow.some(c => /长度/.test(c)) || secondRow.some(c => /长度/.test(c));
      const hasDiameter = secondRow.some(c => /直径/.test(c));
      const hasWidth = secondRow.some(c => /宽度/.test(c));

      if (!hasModel || !hasLength) continue;

      const specimenType = hasDiameter ? '圆柱体试样' : (hasWidth ? '矩形试样' : '其他');

      const dataRows = allRows.slice(2).filter(
        row => row.length >= 3 && row[0] && /^[A-Z]/.test(row[0])
      );

      for (const row of dataRows) {
        serialNo++;
        const specimen: SpecimenType = {
          serialNo,
          stdNo: this.stdNo,
          testItem: '',
          specimenType,
          modelNo: row[0] || '',
          length: '',
          applicableTests: row[row.length - 1] || '',
        };

        if (hasDiameter) {
          specimen.diameter = row[1] || '';
          specimen.diameterTolerance = row[2] || '';
          specimen.length = row[3] || '';
          specimen.lengthTolerance = row[4] || '';
          if (row[5] && row[5] !== '-') specimen.gaugeLength = row[5];
          if (row[6]) specimen.coaxiality = row[6];
        } else if (hasWidth) {
          specimen.width = row[1] || '';
          specimen.widthTolerance = row[2] || '';
          specimen.length = row[3] || '';
          specimen.lengthTolerance = row[4] || '';
          if (row[5] && row[5] !== '-') specimen.gaugeLength = row[5];
          if (row[6]) specimen.coaxiality = row[6];
        }

        specimens.push(specimen);
      }
    }

    return specimens;
  }

  // 提取试验准备
  private extractTestPreparations(): TestPreparation[] {
    const preparations: TestPreparation[] = [];
    const prepSection = this.getSectionContent('8 试验准备');
    if (!prepSection) return preparations;

    const items = prepSection.match(/###\s+\d+\.\d+\s+([^\n]+)/g) || [];
    let serialNo = 0;

    for (const item of items) {
      serialNo++;
      const titleMatch = item.match(/###\s+\d+\.\d+\s+([^\n]+)/);
      if (!titleMatch) continue;

      const title = titleMatch[1].trim();
      const sectionRegex = new RegExp(
        `###\\s+\\d+\\.\\d+\\s+${title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\n([\\s\\S]*?)(?=\\n###\\s+\\d+\\.\\d+|$)`,
        'i'
      );
      const sectionMatch = prepSection.match(sectionRegex);
      const content = sectionMatch ? sectionMatch[1].trim() : '';

      const cleanContent = content
        .replace(/<[^>]+>/g, '')
        .replace(/\$\$[\s\S]*?\$\$/g, '')
        .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
        .replace(/^####\s+.*$/gm, '')
        .replace(/\n{3,}/g, '\n\n')
        .trim();

      preparations.push({
        serialNo,
        stdNo: this.stdNo,
        object: title.includes('试样') ? '试样' : title.includes('试验机') ? '试验机' : '其他',
        item: title,
        description: cleanContent,
      });
    }

    return preparations;
  }

  // 提取试验步骤
  private extractTestSteps(): TestStep[] {
    const steps: TestStep[] = [];
    const stepSection = this.getSectionContent('9 试验步骤');
    if (!stepSection) return steps;

    const sectionClean = stepSection.replace(/<!--[\s\S]*?-->/g, '').trim();

    const step91Match = sectionClean.match(/9\.1\s+([^\n]+)\s*\n([\s\S]*?)(?=9\.2\s+|$)/);
    let serialNo = 0;

    if (step91Match) {
      serialNo++;
      const stepTitle = step91Match[1].trim();
      const stepContent = step91Match[2].trim();

      const invalidSituations: string[] = [];
      const invalidMatch = stepContent.match(/出现下列情况之一时，试验结果无效([\s\S]*?)$/);
      if (invalidMatch) {
        const itemRegex = /--\s*([^\n]+)/g;
        let itemMatch;
        while ((itemMatch = itemRegex.exec(invalidMatch[1])) !== null) {
          invalidSituations.push(itemMatch[1].trim());
        }
      }

      steps.push({
        serialNo,
        stdNo: this.stdNo,
        testItem: '通用试验',
        stepOrder: '9.1',
        stepContent: stepTitle,
        description: stepContent.substring(0, 800),
        possibleSituation: invalidSituations.length > 0 ? invalidSituations.join('；') : undefined,
      });
    }

    const step92Match = sectionClean.match(/9\.2\s+([^\n]+)\s*\n([\s\S]*)$/);
    if (step92Match) {
      const step92Content = step92Match[2].trim();
      
      const testItems = [
        '外观',
        '矩形试样实际压缩力',
        '规定非比例压缩强度',
        '抗压强度',
        '压缩弹性模量',
        '上压缩屈服力',
        '压缩率',
        '吸能量',
        '规定力值压缩变形量',
      ];
      
      const itemRegex = /--\s*([^：:]+)[：:]([^\n]+)/g;
      let itemMatch;
      const matchedItems = new Set<string>();

      while ((itemMatch = itemRegex.exec(step92Content)) !== null) {
        serialNo++;
        const testItem = itemMatch[1].trim();
        const stepDesc = itemMatch[2].trim();
        matchedItems.add(testItem);

        steps.push({
          serialNo,
          stdNo: this.stdNo,
          testItem,
          stepOrder: '9.2',
          stepContent: stepDesc.substring(0, 200),
          description: stepDesc,
        });
      }

      for (const item of testItems) {
        if (matchedItems.has(item)) continue;
        
        const itemPattern = new RegExp(`${item}[：:]([^\\n]+)`, 'g');
        let m;
        while ((m = itemPattern.exec(step92Content)) !== null) {
          serialNo++;
          steps.push({
            serialNo,
            stdNo: this.stdNo,
            testItem: item,
            stepOrder: '9.2',
            stepContent: m[1].trim().substring(0, 200),
            description: m[1].trim(),
          });
          matchedItems.add(item);
          break;
        }
      }
    }

    return steps;
  }

  // 提取试验结果
  private extractTestResults(): TestResult[] {
    const results: TestResult[] = [];
    const resultSection = this.getSectionContent('10 试验结果');
    if (!resultSection) return results;

    const resultRegex = /###\s+10\.\d+\s+([^\n]+)/g;
    let match;
    let serialNo = 0;

    while ((match = resultRegex.exec(resultSection)) !== null) {
      serialNo++;
      const testItem = match[1].trim();

      const sectionRegex = new RegExp(
        `###\\s+10\\.\\d+\\s+${testItem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\n([\\s\\S]*?)(?=\\n###\\s+10\\.\\d+|$)`,
        'i'
      );
      const sectionMatch = resultSection.match(sectionRegex);
      const content = sectionMatch ? sectionMatch[1].trim() : '';

      const cleanContent = content
        .replace(/<[^>]+>/g, '')
        .replace(/\$\$[\s\S]*?\$\$/g, '[公式]')
        .replace(/!\[[^\]]*\]\([^)]*\)/g, '[图]')
        .replace(/\n{3,}/g, '\n\n')
        .trim();

      results.push({
        serialNo,
        stdNo: this.stdNo,
        testItem,
        resultDescription: cleanContent,
      });
    }

    return results;
  }

  // 提取尺寸名词对照表
  private extractDimensionTerms(): DimensionTerm[] {
    const terms: DimensionTerm[] = [];
    const tables = this.parseHtmlTables();

    for (const table of tables) {
      const allRows = [...table.headerRows, ...table.dataRows];
      if (allRows.length < 3) continue;

      const firstRow = allRows[0] || [];
      const secondRow = allRows[1] || [];
      const allHeaderCells = [...firstRow, ...secondRow];

      const hasProductCat = allHeaderCells.some(c => /产品类别/.test(c));
      const hasCylinder = allHeaderCells.some(c => /圆柱体试样/.test(c));
      const hasRectangle = allHeaderCells.some(c => /矩形试样/.test(c));

      if (!(hasProductCat && (hasCylinder || hasRectangle))) continue;

      const dataRows = allRows.slice(2);
      
      const productCategories: Map<string, { cat1: string; cat2: string }> = new Map();
      let currentCat1 = '';

      for (const row of dataRows) {
        if (row.length < 2) continue;
        
        const cells = row.map(c => c.trim());
        const firstCell = cells[0] || '';
        
        if (!firstCell || firstCell.startsWith('注：') || firstCell.startsWith('矩形试样')) continue;
        
        const isMainCategory = /^(板材|棒材|管材|型材|锻件)$/.test(firstCell);
        
        if (isMainCategory) {
          currentCat1 = firstCell;
          
          const secondCell = cells[1] || '';
          const isSecondCellSubCategory = /^(圆棒|扁棒|圆管)$/.test(secondCell);
          
          if (isSecondCellSubCategory) {
            const key = `${currentCat1}-${secondCell}`;
            if (!productCategories.has(key)) {
              productCategories.set(key, { cat1: currentCat1, cat2: secondCell });
            }
          } else {
            const key = `${currentCat1}-${currentCat1}`;
            if (!productCategories.has(key)) {
              productCategories.set(key, { cat1: currentCat1, cat2: currentCat1 });
            }
          }
        } else if (currentCat1 && /^(圆棒|扁棒|其他|圆管)$/.test(firstCell)) {
          const key = `${currentCat1}-${firstCell}`;
          if (!productCategories.has(key)) {
            productCategories.set(key, { cat1: currentCat1, cat2: firstCell });
          }
        }
      }

      const catList = Array.from(productCategories.values());
      
      let serialNo = 0;
      for (const cat of catList) {
        let thicknessTerm = '';
        let widthTerm = '';

        if (cat.cat1 === '板材') {
          thicknessTerm = '板材厚度';
          widthTerm = '宽度';
        } else if (cat.cat1 === '棒材') {
          if (cat.cat2 === '圆棒') {
            thicknessTerm = '直径';
          } else if (cat.cat2 === '扁棒') {
            thicknessTerm = '壁厚最大内接圆直径';
            widthTerm = '壁厚宽度';
          } else {
            thicknessTerm = '壁厚最大内接圆直径';
          }
        } else if (cat.cat1 === '管材') {
          if (cat.cat2 === '圆管') {
            thicknessTerm = '壁厚';
          } else {
            thicknessTerm = '壁厚最大内接圆直径';
            widthTerm = '壁厚平直宽度';
          }
        } else if (cat.cat1 === '型材') {
          thicknessTerm = '平直壁厚';
          widthTerm = '平直壁宽';
        } else if (cat.cat1 === '锻件') {
          thicknessTerm = '直径';
        } else {
          thicknessTerm = '厚度';
        }

        if (thicknessTerm) {
          serialNo++;
          terms.push({
            serialNo,
            stdNo: this.stdNo,
            productCategory1: cat.cat1,
            productCategory2: cat.cat2,
            thicknessTerm,
            widthTerm: widthTerm || undefined,
          });
        }
      }

      if (terms.length > 0) break;
    }

    return terms;
  }

  // 完整提取
  extract(): ExtractedData {
    return {
      basicInfo: this.extractBasicInfo(),
      referenceDocuments: this.extractReferenceDocuments(),
      termDefinitions: this.extractTermDefinitions(),
      instruments: this.extractInstruments(),
      reagents: this.extractReagents(),
      specimenTypes: this.extractSpecimenTypes(),
      testPreparations: this.extractTestPreparations(),
      testSteps: this.extractTestSteps(),
      testResults: this.extractTestResults(),
      referenceFormulas: this.extractFormulas(),
      referenceFigures: this.extractFigures(),
      dimensionTerms: this.extractDimensionTerms(),
    };
  }
}

// ==================== Excel 导出器 ====================

export class TestStandardExcelExporter {
  static export(data: ExtractedData, outputPath: string): void {
    const wb = XLSX.utils.book_new();

    // 1. 标准基本信息（转置为横向显示）
    const basicInfoWs = XLSX.utils.aoa_to_sheet([
      ['标准号', '标准名称', '英文名称', '发布日期', '实施日期', '发布机构', '归口机构', '代替标准', '适用范围'],
      [data.basicInfo.stdNo, data.basicInfo.stdName, data.basicInfo.stdNameEn || '', data.basicInfo.publishDate || '', data.basicInfo.implementDate || '', data.basicInfo.issueAgency || '', data.basicInfo.implementAgency || '', data.basicInfo.replaceStd || '', data.basicInfo.scope || ''],
    ]);
    XLSX.utils.book_append_sheet(wb, basicInfoWs, '标准基本信息');

    // 2. 引用文件
    if (data.referenceDocuments.length > 0) {
      const headers = ['序号', '标准号', '文件编号', '文件名称', '备注'];
      const rows = data.referenceDocuments.map(doc => [
        doc.serialNo, doc.stdNo, doc.docNo, doc.docName, doc.remark || '',
      ]);
      rows.unshift(headers);
      const ws = XLSX.utils.aoa_to_sheet(rows);
      XLSX.utils.book_append_sheet(wb, ws, '引用文件');
    }

    // 3. 术语定义
    if (data.termDefinitions.length > 0) {
      const headers = ['序号', '标准号', '术语名称', '术语定义', '英文术语'];
      const rows = data.termDefinitions.map(term => [
        term.serialNo, term.stdNo, term.termName, term.termDefinition, term.englishTerm || '',
      ]);
      rows.unshift(headers);
      const ws = XLSX.utils.aoa_to_sheet(rows);
      XLSX.utils.book_append_sheet(wb, ws, '术语定义');
    }

    // 4. 仪器设备
    if (data.instruments.length > 0) {
      const headers = ['序号', '标准号', '设备名称', '规格要求', '技术要求', '检定周期', '备注'];
      const rows = data.instruments.map(inst => [
        inst.serialNo, inst.stdNo, inst.equipmentName, inst.specification || '', inst.requirement || '', inst.verificationInterval || '', inst.remark || '',
      ]);
      rows.unshift(headers);
      const ws = XLSX.utils.aoa_to_sheet(rows);
      XLSX.utils.book_append_sheet(wb, ws, '仪器设备');
    }

    // 5. 试验试剂
    if (data.reagents.length > 0) {
      const headers = ['序号', '标准号', '试剂名称', '纯度', '浓度', '配制方法', '备注'];
      const rows = data.reagents.map(reagent => [
        reagent.serialNo, reagent.stdNo, reagent.reagentName, reagent.purity || '', reagent.concentration || '', reagent.preparation || '', reagent.remark || '',
      ]);
      rows.unshift(headers);
      const ws = XLSX.utils.aoa_to_sheet(rows);
      XLSX.utils.book_append_sheet(wb, ws, '试验试剂');
    }

    // 6. 试样类型及尺寸
    if (data.specimenTypes.length > 0) {
      const headers = ['序号', '标准号', '检测项目', '试样类型', '型号', '直径(mm)', '直径偏差', '宽度(mm)', '宽度偏差', '长度(mm)', '长度偏差', '原始标距(mm)', '同轴度', '适用检测项目', '备注'];
      const rows = data.specimenTypes.map(spec => [
        spec.serialNo, spec.stdNo, spec.testItem || '', spec.specimenType, spec.modelNo, spec.diameter || '', spec.diameterTolerance || '', spec.width || '', spec.widthTolerance || '', spec.length, spec.lengthTolerance || '', spec.gaugeLength || '', spec.coaxiality || '', spec.applicableTests || '', spec.remark || '',
      ]);
      rows.unshift(headers);
      const ws = XLSX.utils.aoa_to_sheet(rows);
      XLSX.utils.book_append_sheet(wb, ws, '试样类型及尺寸');
    }

    // 7. 试验准备
    if (data.testPreparations.length > 0) {
      const headers = ['序号', '标准号', '准备对象', '准备项目', '准备内容', '参考公式', '参考示意图'];
      const rows = data.testPreparations.map(prep => [
        prep.serialNo, prep.stdNo, prep.object, prep.item, prep.description, prep.formulaRef || '', prep.figureRef || '',
      ]);
      rows.unshift(headers);
      const ws = XLSX.utils.aoa_to_sheet(rows);
      XLSX.utils.book_append_sheet(wb, ws, '试验准备');
    }

    // 8. 试验步骤
    if (data.testSteps.length > 0) {
      const headers = ['序号', '标准号', '检测项目', '步骤次序', '步骤内容', '说明', '可能出现的情况', '处理方法'];
      const rows = data.testSteps.map(step => [
        step.serialNo, step.stdNo, step.testItem, step.stepOrder, step.stepContent, step.description || '', step.possibleSituation || '', step.handlingMethod || '',
      ]);
      rows.unshift(headers);
      const ws = XLSX.utils.aoa_to_sheet(rows);
      XLSX.utils.book_append_sheet(wb, ws, '试验步骤');
    }

    // 9. 试验结果
    if (data.testResults.length > 0) {
      const headers = ['序号', '标准号', '检测项目', '结果描述', '参考公式', '参考示意图'];
      const rows = data.testResults.map(result => [
        result.serialNo, result.stdNo, result.testItem, result.resultDescription, result.formulaRef || '', result.figureRef || '',
      ]);
      rows.unshift(headers);
      const ws = XLSX.utils.aoa_to_sheet(rows);
      XLSX.utils.book_append_sheet(wb, ws, '试验结果');
    }

    // 10. 参考公式
    if (data.referenceFormulas.length > 0) {
      const headers = ['序号', '标准号', '公式', '公式说明'];
      const rows = data.referenceFormulas.map(formula => [
        formula.serialNo, formula.stdNo, formula.formula, formula.formulaDescription,
      ]);
      rows.unshift(headers);
      const ws = XLSX.utils.aoa_to_sheet(rows);
      XLSX.utils.book_append_sheet(wb, ws, '参考公式');
    }

    // 11. 参考示意图
    if (data.referenceFigures.length > 0) {
      const headers = ['序号', '标准号', '图名', '图片', '图注', '图片路径'];
      const rows = data.referenceFigures.map(fig => [
        fig.serialNo, fig.stdNo, fig.figureName, fig.figureImage || '', fig.figureDescription || '', fig.figurePath || '',
      ]);
      rows.unshift(headers);
      const ws = XLSX.utils.aoa_to_sheet(rows);
      XLSX.utils.book_append_sheet(wb, ws, '参考示意图');
    }

    // 12. 尺寸名词对照表
    if (data.dimensionTerms.length > 0) {
      const headers = ['序号', '标准号', '产品类别一级', '产品类别二级', '厚度名词', '宽度名词'];
      const rows = data.dimensionTerms.map(term => [
        term.serialNo, term.stdNo, term.productCategory1, term.productCategory2, term.thicknessTerm, term.widthTerm || '',
      ]);
      rows.unshift(headers);
      const ws = XLSX.utils.aoa_to_sheet(rows);
      XLSX.utils.book_append_sheet(wb, ws, '尺寸名词对照表');
    }

    XLSX.writeFile(wb, outputPath);
  }
}

// ==================== 主函数（测试用） ====================

export async function extractTestStandard(mdPath: string, outputPath: string): Promise<ExtractedData> {
  const content = fs.readFileSync(mdPath, 'utf-8');
  const parser = new TestStandardParser(content);
  const data = parser.extract();

  console.log('=== 提取结果统计 ===');
  console.log('标准号:', data.basicInfo.stdNo);
  console.log('标准名称:', data.basicInfo.stdName);
  console.log('发布日期:', data.basicInfo.publishDate || '-');
  console.log('实施日期:', data.basicInfo.implementDate || '-');
  console.log('---');
  console.log('引用文件数:', data.referenceDocuments.length);
  console.log('术语定义数:', data.termDefinitions.length);
  console.log('仪器设备数:', data.instruments.length);
  console.log('试验试剂数:', data.reagents.length);
  console.log('试样类型数:', data.specimenTypes.length);
  console.log('试验准备数:', data.testPreparations.length);
  console.log('试验步骤数:', data.testSteps.length);
  console.log('试验结果数:', data.testResults.length);
  console.log('公式数:', data.referenceFormulas.length);
  console.log('示意图数:', data.referenceFigures.length);
  console.log('尺寸名词数:', data.dimensionTerms.length);

  TestStandardExcelExporter.export(data, outputPath);
  console.log('\n✅ Excel 已导出到:', outputPath);

  return data;
}

import * as fs from 'fs';
import * as path from 'path';
import { logger } from '../utils/logger';

export interface TextExtractResult {
  success: boolean;
  text: string;
  format: string;
  error?: string;
}

const TEXT_EXTENSIONS = ['.txt', '.md', '.markdown', '.docx'];

export function isTextFile(fileName: string): boolean {
  const ext = path.extname(fileName).toLowerCase();
  return TEXT_EXTENSIONS.includes(ext);
}

export async function extractTextFromFile(
  filePath: string,
  fileName: string
): Promise<TextExtractResult> {
  const ext = path.extname(fileName).toLowerCase();

  try {
    const fileBuffer = fs.readFileSync(filePath);

    switch (ext) {
      case '.txt':
        return extractFromTxt(fileBuffer);
      case '.md':
      case '.markdown':
        return extractFromMarkdown(fileBuffer);
      case '.docx':
        return await extractFromDocx(fileBuffer);
      default:
        return {
          success: false,
          text: '',
          format: ext,
          error: `不支持的文本格式: ${ext}`,
        };
    }
  } catch (error) {
    logger.error(`文本提取失败: ${fileName}`, (error as Error).message);
    return {
      success: false,
      text: '',
      format: ext,
      error: (error as Error).message,
    };
  }
}

function extractFromTxt(buffer: Buffer): TextExtractResult {
  let text = '';

  const encodings = ['utf-8', 'gbk', 'gb2312', 'gb18030', 'utf-16le', 'utf-16be'];

  for (const encoding of encodings) {
    try {
      text = buffer.toString(encoding as BufferEncoding);
      if (text.length > 0 && !hasGarbledText(text)) {
        logger.info(`TXT文件使用编码: ${encoding}`);
        break;
      }
    } catch {
      continue;
    }
  }

  return {
    success: true,
    text: text || buffer.toString('utf-8'),
    format: 'txt',
  };
}

function extractFromMarkdown(buffer: Buffer): TextExtractResult {
  const text = buffer.toString('utf-8');

  return {
    success: true,
    text,
    format: 'markdown',
  };
}

async function extractFromDocx(buffer: Buffer): Promise<TextExtractResult> {
  try {
    const mammoth = await import('mammoth');

    const result = await mammoth.extractRawText({ buffer });

    let text = result.value || '';

    text = cleanDocxText(text);

    logger.info(`DOCX文本提取成功, 长度: ${text.length} 字符`);

    return {
      success: true,
      text,
      format: 'docx',
    };
  } catch (error) {
    logger.error('DOCX文本提取失败', (error as Error).message);
    return {
      success: false,
      text: '',
      format: 'docx',
      error: (error as Error).message,
    };
  }
}

function cleanDocxText(text: string): string {
  let cleaned = text;

  cleaned = cleaned.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  cleaned = cleaned.replace(/\n\s*\n\s*\n+/g, '\n\n');

  cleaned = cleaned.replace(/[ \t]+/g, ' ');

  cleaned = cleaned.trim();

  return cleaned;
}

function hasGarbledText(text: string): boolean {
  if (!text || text.length === 0) return false;

  const garbledPattern = /[\ufffd\u0000-\u0008\u000b\u000c\u000e-\u001f]/;

  const sample = text.substring(0, Math.min(text.length, 1000));
  const garbledCount = (sample.match(garbledPattern) || []).length;

  return garbledCount / sample.length > 0.1;
}

export function getTextFileIcon(ext: string): string {
  const extLower = ext.toLowerCase();
  if (extLower === '.txt') return '📄';
  if (extLower === '.md' || extLower === '.markdown') return '📝';
  if (extLower === '.docx') return '📃';
  return '📄';
}

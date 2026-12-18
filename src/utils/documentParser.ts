/**
 * KAIROS v1.0 // Secure Multi-Format Document Ingestion & Extraction Parser
 * Supports PDF (unpdf), DOCX (mammoth), XLSX (exceljs), CSV, TSV, TXT, MD, and JSON.
 * Rejects macro-enabled / legacy binary Office files (.xlsm, .docm, .xls, .pptm).
 */

import crypto from 'node:crypto';
import path from 'node:path';
import ExcelJS from 'exceljs';
import mammoth from 'mammoth';
import { extractText } from 'unpdf';

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

const REJECTED_MACRO_EXTENSIONS = new Set(['.xlsm', '.docm', '.xls', '.pptm', '.dotm', '.xltm']);
const ALLOWED_EXTENSIONS = new Set(['.pdf', '.docx', '.xlsx', '.csv', '.tsv', '.txt', '.md', '.json']);
const ALLOWED_MIME_PREFIXES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/csv',
  'text/tab-separated-values',
  'text/plain',
  'text/markdown',
  'application/json',
  'application/octet-stream', // fallback when browser sends generic binary MIME for valid extension
];

export function validateUploadedFile(
  fileName: string,
  mimeType: string,
  sizeBytes: number
): {
  valid: boolean;
  ext: string;
  error?: string;
} {
  const ext = path.extname(fileName || '').toLowerCase();

  if (REJECTED_MACRO_EXTENSIONS.has(ext)) {
    return {
      valid: false,
      ext,
      error: `Security policy rejects macro-enabled or legacy binary Office file "${ext}". Convert to XLSX, DOCX, or CSV first.`,
    };
  }

  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return {
      valid: false,
      ext,
      error: `Unsupported file type "${ext || 'unknown'}". Allowed formats: PDF, DOCX, XLSX, CSV, TSV, TXT, MD, JSON.`,
    };
  }

  if (sizeBytes <= 0 || sizeBytes > MAX_UPLOAD_BYTES) {
    return {
      valid: false,
      ext,
      error: `File size must be between 1 byte and ${Math.round(MAX_UPLOAD_BYTES / (1024 * 1024))}MB.`,
    };
  }

  const normalizedMime = (mimeType || '').toLowerCase().split(';')[0].trim();
  if (normalizedMime && !ALLOWED_MIME_PREFIXES.includes(normalizedMime)) {
    return {
      valid: false,
      ext,
      error: `Disallowed MIME type "${normalizedMime}".`,
    };
  }

  return { valid: true, ext };
}

function formatExcelCellValue(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  if (value instanceof Date) {
    return value.toISOString().split('T')[0];
  }
  if (typeof value === 'object') {
    if ('result' in value && value.result !== undefined && value.result !== null) {
      return String(value.result);
    }
    if ('richText' in value && Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text).join('');
    }
    if ('text' in value && typeof value.text === 'string') {
      return value.text;
    }
    if ('hyperlink' in value && typeof value.hyperlink === 'string') {
      return value.hyperlink;
    }
  }
  return String(value);
}

export async function extractDocumentContent(
  buffer: Buffer,
  fileName: string,
  mimeType: string
): Promise<{
  text: string;
  fileHash: string;
  ext: string;
  lineCount: number;
  pageCount: number;
  isScannedOrEmpty: boolean;
  warning?: string;
}> {
  const validation = validateUploadedFile(fileName, mimeType, buffer.length);
  if (!validation.valid) {
    throw new Error(validation.error || 'Invalid upload');
  }

  const fileHash = crypto.createHash('sha256').update(buffer).digest('hex');
  let rawText = '';
  let pageCount = 1;
  let isScannedOrEmpty = false;
  let warning: string | undefined;

  if (validation.ext === '.pdf') {
    const result = await extractText(new Uint8Array(buffer), { mergePages: false });
    if (Array.isArray(result.text)) {
      pageCount = result.totalPages || result.text.length || 1;
      rawText = result.text
        .map((pageBody, idx) => {
          const trimmed = String(pageBody || '').trim();
          return trimmed ? `[Page ${idx + 1}]\n${trimmed}` : `[Page ${idx + 1}]`;
        })
        .join('\n\n');
    } else {
      pageCount = result.totalPages || 1;
      const single = String(result.text || '').trim();
      rawText = single ? `[Page 1]\n${single}` : '';
    }

    const strippedPdfText = rawText.replace(/\[Page \d+\]/g, '').trim();
    if (strippedPdfText.length < 15) {
      isScannedOrEmpty = true;
      warning =
        'PDF yielded minimal selectable text and appears to be scanned or image-only. External OCR is required before reliable claim extraction.';
    }
  } else if (validation.ext === '.docx') {
    const result = await mammoth.extractRawText({ buffer });
    rawText = result.value || '';
    const paragraphs = rawText.split(/\r?\n\s*\r?\n/).filter((p) => p.trim().length > 0);
    pageCount = Math.max(1, Math.ceil(paragraphs.length / 8));
  } else if (validation.ext === '.xlsx') {
    const workbook = new ExcelJS.Workbook();
    const arrayBuffer = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer;
    await workbook.xlsx.load(arrayBuffer);

    const sheetBlocks: string[] = [];
    pageCount = Math.max(1, workbook.worksheets.length);

    workbook.eachSheet((worksheet) => {
      const rows: string[] = [];
      worksheet.eachRow({ includeEmpty: false }, (row) => {
        const vals: string[] = [];
        row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
          vals[colNumber - 1] = formatExcelCellValue(cell.value).trim();
        });
        const joined = vals.join(' | ').trim();
        if (joined.replace(/\|/g, '').trim().length > 0) {
          rows.push(joined);
        }
      });
      sheetBlocks.push(`[Sheet: ${worksheet.name}]\n${rows.join('\n')}`);
    });

    rawText = sheetBlocks.join('\n\n');
  } else {
    rawText = buffer.toString('utf8');
    if (validation.ext === '.md') {
      const headingMatches = rawText.match(/^#{1,3}\s+.+$/gm);
      pageCount = Math.max(1, headingMatches ? headingMatches.length : 1);
    } else {
      const lines = rawText.split(/\r?\n/).length;
      pageCount = Math.max(1, Math.ceil(lines / 60));
    }
  }

  const sanitizedText = rawText.replace(/\u0000/g, '').trim();
  const lineCount = sanitizedText ? sanitizedText.split(/\r?\n/).length : 0;

  if (!isScannedOrEmpty && sanitizedText.length === 0) {
    isScannedOrEmpty = true;
    warning = 'Document parsed with zero extractable text characters.';
  }

  return {
    text: sanitizedText,
    fileHash,
    ext: validation.ext,
    lineCount,
    pageCount,
    isScannedOrEmpty,
    warning,
  };
}

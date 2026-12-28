import React, { useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { CursorClickLoader } from './Brand';
import { processStudyFile, type UploadProgress } from '../lib/documentProcessor';
import type { LanguageCode } from '../types/studyverse';
import type { SourceType } from '../types/notebook';

export interface ExtractedStudyFile {
  title: string;
  content: string;
  sourceType: SourceType;
  fileName: string;
  pageCount?: number;
  chunkCount?: number;
  originalBytes?: number;
  processedBytes?: number;
  compressedFromBytes?: number;
  warning?: string;
}

/**
 * Extracts text from PDF, DOCX, TXT/MD/CSV, Image (auto-compressed OCR), Audio, or code files
 * using the shared client-side document processor so every StudyVerse feature shares the same pipeline.
 */
export async function extractStudyFile(
  file: File,
  language: LanguageCode = 'auto',
  allowRawCode = false,
  onProgress?: (p: UploadProgress) => void
): Promise<ExtractedStudyFile> {
  const processed = await processStudyFile(file, {
    language,
    allowRawCode,
    onProgress,
  });
  const mappedType: SourceType = processed.sourceType === 'docx' ? 'text' : processed.sourceType;
  return {
    title: processed.title,
    content: processed.content,
    sourceType: mappedType,
    fileName: processed.fileName,
    pageCount: processed.pageCount,
    chunkCount: processed.chunkCount,
    originalBytes: processed.originalBytes,
    processedBytes: processed.processedBytes,
    compressedFromBytes: processed.compressedFromBytes,
    warning: processed.warning,
  };
}

export const StudyFileUploadButton: React.FC<{
  language?: LanguageCode;
  label?: string;
  compact?: boolean;
  allowRawCode?: boolean;
  accept?: string;
  className?: string;
  onExtracted: (result: ExtractedStudyFile) => void;
  onError?: (message: string) => void;
}> = ({
  language = 'auto',
  label = 'Upload File',
  compact = false,
  allowRawCode = false,
  accept,
  className = '',
  onExtracted,
  onError,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [statusLabel, setStatusLabel] = useState('');

  const acceptAttr =
    accept ||
    (allowRawCode
      ? '.js,.ts,.py,.html,.css,.txt,.md,.pdf,.docx,image/*,audio/*'
      : '.pdf,.docx,.txt,.md,.csv,image/*,audio/*');

  const handleChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setStatusLabel('Checking...');
    try {
      const extracted = await extractStudyFile(file, language, allowRawCode, (p) => {
        if (p.percent > 0 && p.percent < 100) {
          setStatusLabel(`${p.percent}%`);
        } else {
          setStatusLabel('Reading...');
        }
      });
      onExtracted(extracted);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not read uploaded file.';
      onError?.(msg);
    } finally {
      setBusy(false);
      setStatusLabel('');
    }
  };

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept={acceptAttr}
        className="hidden"
        onChange={(e) => void handleChange(e)}
      />
      <button
        type="button"
        disabled={busy}
        onClick={() => inputRef.current?.click()}
        title="Upload PDF, DOCX, image, audio, or text file"
        className={`inline-flex items-center gap-1.5 rounded-xl font-bold border border-dashed border-[#7047EB]/50 bg-[#7047EB]/8 dark:bg-[#7047EB]/18 text-[#7047EB] dark:text-[#C4B5FD] hover:bg-[#7047EB]/16 transition disabled:opacity-60 cursor-pointer shrink-0 ${
          compact ? 'px-2.5 py-1.5 text-xs' : 'px-3.5 py-2 text-xs'
        } ${className}`}
      >
        {busy ? <CursorClickLoader size="xs" /> : <Upload className="w-3.5 h-3.5 shrink-0" />}
        <span>{busy ? (statusLabel || 'Reading...') : label}</span>
      </button>
    </>
  );
};


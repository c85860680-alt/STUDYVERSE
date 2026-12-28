import React, { useRef, useState } from 'react';
import { Loader2, Upload } from 'lucide-react';
import { apiPost } from '../lib/api';
import type { LanguageCode } from '../types/studyverse';
import type { SourceType } from '../types/notebook';

export interface ExtractedStudyFile {
  title: string;
  content: string;
  sourceType: SourceType;
  fileName: string;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
}

/**
 * Extracts text from PDF, TXT/MD/CSV, Image (OCR), Audio, or code files
 * using the existing server AI extraction endpoint for binary files.
 */
export async function extractStudyFile(
  file: File,
  language: LanguageCode = 'auto',
  allowRawCode = false
): Promise<ExtractedStudyFile> {
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('Please upload a file smaller than 10 MB.');
  }

  const lower = file.name.toLowerCase();
  const isText =
    lower.endsWith('.txt') ||
    lower.endsWith('.md') ||
    lower.endsWith('.csv') ||
    (allowRawCode &&
      (lower.endsWith('.js') ||
        lower.endsWith('.ts') ||
        lower.endsWith('.py') ||
        lower.endsWith('.html') ||
        lower.endsWith('.css') ||
        lower.endsWith('.json')));

  if (isText) {
    return {
      title: file.name,
      content: (await file.text()).slice(0, 25000),
      sourceType: 'text',
      fileName: file.name,
    };
  }

  const base64Data = await readFileAsBase64(file);
  if (file.type === 'application/pdf' || lower.endsWith('.pdf')) {
    const res = await apiPost<{ title: string; content: string }>('/api/notebook/extract-source', {
      kind: 'pdf',
      title: file.name,
      base64Data,
      mimeType: 'application/pdf',
      language,
    });
    return {
      title: res.title || file.name,
      content: (res.content || '').slice(0, 25000),
      sourceType: 'pdf',
      fileName: file.name,
    };
  }

  if (file.type.startsWith('image/')) {
    const res = await apiPost<{ title: string; content: string }>('/api/notebook/extract-source', {
      kind: 'image',
      title: file.name,
      base64Data,
      mimeType: file.type,
      language,
    });
    return {
      title: res.title || file.name,
      content: (res.content || '').slice(0, 25000),
      sourceType: 'image',
      fileName: file.name,
    };
  }

  if (file.type.startsWith('audio/')) {
    const res = await apiPost<{ title: string; content: string }>('/api/notebook/extract-source', {
      kind: 'audio',
      title: file.name,
      base64Data,
      mimeType: file.type,
      language,
    });
    return {
      title: res.title || file.name,
      content: (res.content || '').slice(0, 25000),
      sourceType: 'audio',
      fileName: file.name,
    };
  }

  throw new Error('Supported files: PDF, TXT, MD, CSV, PNG/JPG/WEBP images, and audio.');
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

  const acceptAttr =
    accept ||
    (allowRawCode
      ? '.js,.ts,.py,.html,.css,.txt,.md,.pdf,image/*,audio/*'
      : '.pdf,.txt,.md,.csv,image/*,audio/*');

  const handleChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const extracted = await extractStudyFile(file, language, allowRawCode);
      onExtracted(extracted);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not read uploaded file.';
      onError?.(msg);
    } finally {
      setBusy(false);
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
        title="Upload PDF, image, audio, or text file"
        className={`inline-flex items-center gap-1.5 rounded-xl font-bold border border-dashed border-[#7047EB]/50 bg-[#7047EB]/8 dark:bg-[#7047EB]/18 text-[#7047EB] dark:text-[#C4B5FD] hover:bg-[#7047EB]/16 transition disabled:opacity-60 cursor-pointer shrink-0 ${
          compact ? 'px-2.5 py-1.5 text-xs' : 'px-3.5 py-2 text-xs'
        } ${className}`}
      >
        {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <Upload className="w-3.5 h-3.5 shrink-0" />}
        <span>{busy ? 'Reading...' : label}</span>
      </button>
    </>
  );
};

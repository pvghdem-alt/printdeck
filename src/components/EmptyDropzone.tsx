import React, { useState } from 'react';
import { FileUp, FolderOpen, Files, ShieldCheck } from 'lucide-react';

interface EmptyDropzoneProps {
  onPickFiles: () => void;
  onPickFolder: () => void;
  onLoadSampleSet: () => void;
  onDropFiles: (files: FileList) => void;
  isLoading: boolean;
}

export const EmptyDropzone: React.FC<EmptyDropzoneProps> = ({
  onPickFiles,
  onPickFolder,
  onLoadSampleSet,
  onDropFiles,
  isLoading,
}) => {
  const [isDragging, setIsDragging] = useState(false);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onDropFiles(e.dataTransfer.files);
    }
  };

  return (
    <section
      aria-label="匯入本機 PDF 檔案"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`rounded-xl border border-dashed bg-white p-8 sm:p-12 transition-colors duration-150 ${
        isDragging
          ? 'border-blue-700 bg-blue-50/40'
          : 'border-slate-300'
      }`}
    >
      <div className="mx-auto max-w-2xl text-center">
        <div className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-blue-700">
          <FileUp className="h-6 w-6" aria-hidden="true" />
        </div>

        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl [text-wrap:balance]">
          批次排序、編排頁碼並一次列印電腦中的 PDF 文件
        </h1>

        <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base">
          拖曳多個本機 PDF 檔案或整個資料夾至此處，即可自由調整文件與單頁順序、設定份數與雙面補白頁，並將整批文件合併送出列印。
        </p>

        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            disabled={isLoading}
            onClick={onPickFiles}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <FileUp className="h-4 w-4" aria-hidden="true" />
            <span>選取電腦 PDF 檔案</span>
          </button>

          <button
            type="button"
            disabled={isLoading}
            onClick={onPickFolder}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 transition-colors duration-150 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <FolderOpen className="h-4 w-4" aria-hidden="true" />
            <span>匯入整個資料夾</span>
          </button>

          <button
            type="button"
            disabled={isLoading}
            onClick={onLoadSampleSet}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors duration-150 hover:bg-slate-100 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <Files className="h-4 w-4 text-blue-700" aria-hidden="true" />
            <span>{isLoading ? '正在產生範例...' : '載入範例文件組 (4 份)'}</span>
          </button>
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 border-t border-slate-100 pt-5 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-emerald-600" aria-hidden="true" />
            100% 本機記憶體處理，檔案不上傳雲端
          </span>
          <span>支援自然數字檔名排序 (2 排於 10 前)</span>
          <span>支援雙面奇數頁自動補白與分隔頁</span>
        </div>
      </div>
    </section>
  );
};

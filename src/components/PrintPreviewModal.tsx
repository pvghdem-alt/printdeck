import React, { useEffect, useState } from 'react';
import { Download, Printer, X, Info, Loader2 } from 'lucide-react';
import { formatFileSize } from '../utils/batchEngine';
import { renderPdfPageThumbnails } from '../services/pdfService';

interface PrintPreviewModalProps {
  blobUrl: string | null;
  mergedBytes: Uint8Array | null;
  byteLength: number;
  totalPages: number;
  compileMs: number;
  isPreparingPrint: boolean;
  onRequestNativePrint: (bytes: Uint8Array, totalPages: number) => Promise<boolean>;
  onClose: () => void;
}

export const PrintPreviewModal: React.FC<PrintPreviewModalProps> = ({
  blobUrl,
  mergedBytes,
  byteLength,
  totalPages,
  compileMs,
  isPreparingPrint,
  onRequestNativePrint,
  onClose,
}) => {
  const [printHint, setPrintHint] = useState<string | null>(null);
  const [renderedPages, setRenderedPages] = useState<Array<{ pageNum: number; url: string }>>([]);
  const [isRenderingPages, setIsRenderingPages] = useState(false);

  useEffect(() => {
    if (!blobUrl) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [blobUrl, onClose]);

  useEffect(() => {
    let cancelled = false;
    if (!mergedBytes) {
      setRenderedPages([]);
      return;
    }
    setRenderedPages([]);
    setIsRenderingPages(true);
    setPrintHint(null);

    renderPdfPageThumbnails(
      mergedBytes,
      Math.min(totalPages, 120),
      560,
      (pageNum, url) => {
        if (cancelled) return;
        setRenderedPages((prev) => [...prev, { pageNum, url }]);
      }
    ).finally(() => {
      if (!cancelled) setIsRenderingPages(false);
    });

    return () => {
      cancelled = true;
    };
  }, [mergedBytes, totalPages]);

  if (!blobUrl) return null;

  const handlePrint = async () => {
    if (!mergedBytes) return;
    const triggered = await onRequestNativePrint(mergedBytes, totalPages);
    if (triggered) {
      setPrintHint(
        '已啟動系統列印視窗。若您正在內嵌預覽框架中且系統未彈出列印對話框，可先點擊左側「下載合併 PDF」後開啟列印。'
      );
    } else {
      setPrintHint(
        '目前瀏覽器預覽框架可能限制了直接列印，建議點擊「下載合併 PDF」後於電腦開啟檔案列印。'
      );
    }
  };

  const todayStamp = new Date().toISOString().slice(0, 10);
  const downloadFilename = `PrintDeck_Batch_${todayStamp}.pdf`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="preview-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-4 backdrop-blur-[1px]"
    >
      <div className="flex h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-5 sm:py-3.5">
          <div>
            <h2 id="preview-modal-title" className="text-base font-bold text-slate-900">
              批次合併列印預覽
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
              共 {totalPages} 頁 · 檔案大小 {formatFileSize(byteLength)} · 編譯耗時 {compileMs} ms
            </p>
          </div>

          <div className="flex items-center gap-2">
            <a
              href={blobUrl}
              download={downloadFilename}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>下載合併 PDF</span>
            </a>

            <button
              type="button"
              disabled={isPreparingPrint}
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap"
            >
              {isPreparingPrint ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Printer className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{isPreparingPrint ? '準備列印頁面...' : '立即送出列印'}</span>
            </button>

            <button
              type="button"
              aria-label="關閉列印預覽視窗"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {printHint && (
          <div className="flex items-center gap-2 border-b border-blue-100 bg-blue-50 px-5 py-2 text-xs text-blue-800">
            <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{printHint}</span>
          </div>
        )}

        {/* Progressive High-Resolution Canvas Sheet Preview */}
        <div className="flex-1 overflow-y-auto bg-slate-100 p-4 sm:p-6">
          {renderedPages.length === 0 && isRenderingPages ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-sm text-slate-600">
              <Loader2 className="h-6 w-6 animate-spin text-blue-700" aria-hidden="true" />
              <span>正在產生合併後頁面預覽...</span>
            </div>
          ) : (
            <div className="mx-auto flex max-w-2xl flex-col gap-6">
              {renderedPages.map((pg) => (
                <figure
                  key={pg.pageNum}
                  className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xs"
                >
                  <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-3.5 py-1.5 text-xs text-slate-500">
                    <span className="font-mono font-semibold text-slate-700 tabular-nums">
                      輸出第 {pg.pageNum} 頁 / 共 {totalPages} 頁
                    </span>
                  </div>
                  <img
                    src={pg.url}
                    alt={`合併後輸出第 ${pg.pageNum} 頁`}
                    referrerPolicy="no-referrer"
                    className="block w-full bg-white"
                  />
                </figure>
              ))}
              {isRenderingPages && (
                <div className="flex items-center justify-center gap-2 py-3 text-xs text-slate-500">
                  <Loader2 className="h-4 w-4 animate-spin text-blue-700" aria-hidden="true" />
                  <span>正在載入其餘頁面預覽（已顯示 {renderedPages.length} / {totalPages} 頁）...</span>
                </div>
              )}
              {totalPages > 120 && (
                <p className="text-center text-xs text-slate-500">
                  僅預覽前 120 頁，完整 {totalPages} 頁已包含於可列印及可下載的 PDF 中。
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

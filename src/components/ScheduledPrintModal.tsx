import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Info,
  Loader2,
  Pause,
  Play,
  Printer,
  RotateCcw,
  SkipForward,
  X,
} from 'lucide-react';
import {
  formatFileSize,
  type BatchPrintOptions,
  type ScheduledDocumentJob,
} from '../utils/batchEngine';
import { compileBatchPdf, renderPdfPageThumbnails } from '../services/pdfService';

type JobStatus = 'pending' | 'sent' | 'skipped';

interface ScheduledPrintModalProps {
  isOpen: boolean;
  jobs: ScheduledDocumentJob[];
  options: BatchPrintOptions;
  buffersMap: Map<string, Uint8Array>;
  thumbnails: Record<string, Record<number, string>>;
  isPreparingPrint: boolean;
  onRequestNativePrint: (bytes: Uint8Array, totalPages: number) => Promise<boolean>;
  onClose: () => void;
}

export const ScheduledPrintModal: React.FC<ScheduledPrintModalProps> = ({
  isOpen,
  jobs,
  options,
  buffersMap,
  thumbnails,
  isPreparingPrint,
  onRequestNativePrint,
  onClose,
}) => {
  const [statuses, setStatuses] = useState<Record<string, JobStatus>>({});
  const [activeIndex, setActiveIndex] = useState(0);
  const [autoAdvance, setAutoAdvance] = useState(false);
  const [delaySeconds, setDelaySeconds] = useState(5);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [compiledJob, setCompiledJob] = useState<{
    docId: string;
    bytes: Uint8Array;
    blobUrl: string;
    previewImgUrl?: string;
  } | null>(null);
  const [isCompilingCurrent, setIsCompilingCurrent] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const compiledBlobRef = useRef<string | null>(null);

  const cleanupCompiledBlob = useCallback(() => {
    if (compiledBlobRef.current) {
      URL.revokeObjectURL(compiledBlobRef.current);
      compiledBlobRef.current = null;
    }
  }, []);

  // Reset queue state whenever modal opens
  useEffect(() => {
    if (!isOpen) {
      setCountdown(null);
      setCompiledJob(null);
      cleanupCompiledBlob();
      return;
    }
    const init: Record<string, JobStatus> = {};
    for (const job of jobs) init[job.doc.id] = 'pending';
    setStatuses(init);
    setActiveIndex(0);
    setCountdown(null);
    setStatusMessage(null);
  }, [isOpen, jobs, cleanupCompiledBlob]);

  useEffect(() => {
    return () => cleanupCompiledBlob();
  }, [cleanupCompiledBlob]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  const currentJob = jobs[activeIndex] ?? null;

  // Compile only the active single document on demand to avoid memory spikes
  useEffect(() => {
    if (!isOpen || !currentJob) {
      setCompiledJob(null);
      return;
    }
    let cancelled = false;
    setIsCompilingCurrent(true);
    setCompiledJob(null);
    cleanupCompiledBlob();

    compileBatchPdf(currentJob.entries, buffersMap, options)
      .then(async (bytes) => {
        if (cancelled) return;
        const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
        const url = URL.createObjectURL(blob);
        compiledBlobRef.current = url;

        let previewImgUrl: string | undefined = thumbnails[currentJob.doc.id]?.[1];
        if (!previewImgUrl) {
          const rendered = await renderPdfPageThumbnails(bytes, 1, 320);
          previewImgUrl = rendered.get(1);
        }
        if (cancelled) return;
        setCompiledJob({
          docId: currentJob.doc.id,
          bytes,
          blobUrl: url,
          previewImgUrl,
        });
      })
      .finally(() => {
        if (!cancelled) setIsCompilingCurrent(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, currentJob, buffersMap, options, thumbnails, cleanupCompiledBlob]);

  const completedCount = useMemo(
    () => Object.values(statuses).filter((s) => s !== 'pending').length,
    [statuses]
  );

  const findNextPendingIndex = useCallback(
    (fromIdx: number, nextStatuses: Record<string, JobStatus>): number => {
      for (let i = fromIdx + 1; i < jobs.length; i++) {
        if (nextStatuses[jobs[i].doc.id] === 'pending') return i;
      }
      for (let i = 0; i < jobs.length; i++) {
        if (nextStatuses[jobs[i].doc.id] === 'pending') return i;
      }
      return -1;
    },
    [jobs]
  );

  const handlePrintCurrent = useCallback(async () => {
    if (!currentJob || !compiledJob || compiledJob.docId !== currentJob.doc.id) return;

    const triggered = await onRequestNativePrint(
      compiledJob.bytes,
      currentJob.outputPagesCount
    );

    const nextStatuses: Record<string, JobStatus> = {
      ...statuses,
      [currentJob.doc.id]: 'sent',
    };
    setStatuses(nextStatuses);

    const nextIdx = findNextPendingIndex(activeIndex, nextStatuses);
    if (triggered) {
      setStatusMessage(
        nextIdx !== -1
          ? `已送出「${currentJob.doc.name}」列印作業。確認印表機開始印製後，可前進下一份「${jobs[nextIdx].doc.name}」。`
          : `已送出最後一份「${currentJob.doc.name}」列印作業！`
      );
    } else {
      setStatusMessage(
        `已標記「${currentJob.doc.name}」為已處理。若系統列印視窗受限，請先下載此單檔 PDF 送印。`
      );
    }

    if (autoAdvance && nextIdx !== -1) {
      setCountdown(delaySeconds);
    }
  }, [
    currentJob,
    compiledJob,
    onRequestNativePrint,
    statuses,
    findNextPendingIndex,
    activeIndex,
    jobs,
    autoAdvance,
    delaySeconds,
  ]);

  const handleAdvanceToNext = useCallback(() => {
    setCountdown(null);
    if (!currentJob) return;
    const updatedStatuses: Record<string, JobStatus> = {
      ...statuses,
      [currentJob.doc.id]:
        statuses[currentJob.doc.id] === 'pending' ? 'sent' : statuses[currentJob.doc.id],
    };
    setStatuses(updatedStatuses);
    const nextIdx = findNextPendingIndex(activeIndex, updatedStatuses);
    if (nextIdx !== -1) {
      setActiveIndex(nextIdx);
      setStatusMessage(null);
    }
  }, [currentJob, statuses, findNextPendingIndex, activeIndex]);

  const handleSkipCurrent = () => {
    setCountdown(null);
    if (!currentJob) return;
    const updatedStatuses: Record<string, JobStatus> = {
      ...statuses,
      [currentJob.doc.id]: 'skipped',
    };
    setStatuses(updatedStatuses);
    const nextIdx = findNextPendingIndex(activeIndex, updatedStatuses);
    if (nextIdx !== -1) {
      setActiveIndex(nextIdx);
      setStatusMessage(null);
    }
  };

  const handleResetSchedule = () => {
    const reset: Record<string, JobStatus> = {};
    for (const job of jobs) reset[job.doc.id] = 'pending';
    setStatuses(reset);
    setActiveIndex(0);
    setCountdown(null);
    setStatusMessage(null);
  };

  // Auto-advance countdown timer when enabled
  useEffect(() => {
    if (countdown === null) return;
    if (countdown <= 0) {
      setCountdown(null);
      const nextIdx = findNextPendingIndex(activeIndex, statuses);
      if (nextIdx !== -1) {
        setActiveIndex(nextIdx);
        setStatusMessage(null);
      }
      return;
    }
    const timer = window.setTimeout(() => {
      setCountdown((prev) => (prev !== null ? prev - 1 : null));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [countdown, activeIndex, statuses, findNextPendingIndex]);

  if (!isOpen) return null;

  const allDone = jobs.length > 0 && completedCount === jobs.length;
  const currentStatus = currentJob ? statuses[currentJob.doc.id] ?? 'pending' : 'pending';
  const nextPendingIdx = findNextPendingIndex(activeIndex, statuses);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="scheduled-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-4 backdrop-blur-[1px]"
    >
      <div className="flex h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-5 sm:py-3.5">
          <div>
            <h2 id="scheduled-modal-title" className="text-base font-bold text-slate-900">
              分檔排程依序列印
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
              逐份單獨編譯送印，避免單一檔案過大導致印表機緩衝溢位 · 已完成 {completedCount} / {jobs.length} 份
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={autoAdvance}
                onChange={(e) => {
                  setAutoAdvance(e.target.checked);
                  if (!e.target.checked) setCountdown(null);
                }}
                className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
              />
              <span>送印後自動切換下一份</span>
            </label>

            {autoAdvance && (
              <select
                aria-label="切換下一份延遲秒數"
                value={delaySeconds}
                onChange={(e) => setDelaySeconds(Number(e.target.value))}
                className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800"
              >
                <option value={3}>間隔 3 秒</option>
                <option value={5}>間隔 5 秒</option>
                <option value={10}>間隔 10 秒</option>
                <option value={15}>間隔 15 秒</option>
              </select>
            )}

            <button
              type="button"
              aria-label="關閉分檔排程視窗"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Countdown or status notice */}
        {(countdown !== null || statusMessage) && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-blue-100 bg-blue-50 px-5 py-2.5 text-xs text-blue-800">
            <div className="flex items-center gap-2">
              <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                {countdown !== null
                  ? `將於 ${countdown} 秒後自動切換至下一份文件準備列印...`
                  : statusMessage}
              </span>
            </div>
            {countdown !== null && (
              <button
                type="button"
                onClick={() => setCountdown(null)}
                className="inline-flex items-center gap-1 rounded border border-blue-200 bg-white px-2.5 py-1 font-semibold text-blue-700 hover:bg-blue-100"
              >
                <Pause className="h-3 w-3" aria-hidden="true" />
                <span>暫停自動切換</span>
              </button>
            )}
          </div>
        )}

        {/* Body Split */}
        <div className="grid flex-1 grid-cols-1 overflow-hidden lg:grid-cols-12">
          {/* Left: Ordered Schedule Queue */}
          <div className="overflow-y-auto border-b border-slate-200 p-4 lg:col-span-7 lg:border-b-0 lg:border-r">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-700">排程列印佇列順序</h3>
              {allDone && (
                <button
                  type="button"
                  onClick={handleResetSchedule}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>重設全部狀態</span>
                </button>
              )}
            </div>

            <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
              {jobs.map((job, idx) => {
                const st = statuses[job.doc.id] ?? 'pending';
                const isActive = idx === activeIndex;
                return (
                  <li key={job.doc.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setCountdown(null);
                        setActiveIndex(idx);
                        setStatusMessage(null);
                      }}
                      className={`flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors ${
                        isActive ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="font-mono text-xs font-bold text-slate-500 tabular-nums">
                          {String(job.orderIndex).padStart(2, '0')}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900">
                            {job.doc.name}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                            將印 {job.outputPagesCount} 頁 · {job.doc.copies} 份
                            {job.doc.appendBlankAfter ? ' · 檔尾補白 1 頁' : ''}
                          </p>
                        </div>
                      </div>

                      <div className="shrink-0 text-xs font-semibold">
                        {st === 'sent' ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700">
                            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                            已送出
                          </span>
                        ) : st === 'skipped' ? (
                          <span className="inline-flex items-center gap-1 text-slate-400">
                            <SkipForward className="h-4 w-4" aria-hidden="true" />
                            已略過
                          </span>
                        ) : isActive ? (
                          <span className="inline-flex items-center gap-1 text-blue-700">
                            <Play className="h-3.5 w-3.5" aria-hidden="true" />
                            目前目標
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-slate-500">
                            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                            排隊中
                          </span>
                        )}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Right: Active Single-File Print Runner */}
          <div className="flex flex-col justify-between overflow-y-auto bg-slate-50 p-5 lg:col-span-5">
            {currentJob ? (
              <div>
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span className="font-mono font-semibold text-blue-700 tabular-nums">
                    第 {currentJob.orderIndex} 份 / 共 {jobs.length} 份
                  </span>
                  <span>
                    {currentStatus === 'sent'
                      ? '狀態：已送出列印'
                      : currentStatus === 'skipped'
                      ? '狀態：已略過'
                      : '狀態：準備送印'}
                  </span>
                </div>

                <h3 className="mt-1.5 break-all text-base font-bold text-slate-900">
                  {currentJob.doc.name}
                </h3>

                <p className="mt-1 text-xs text-slate-600 tabular-nums">
                  本檔共 {currentJob.outputPagesCount} 頁
                  {compiledJob
                    ? ` · 單檔大小 ${formatFileSize(compiledJob.bytes.byteLength)}`
                    : ''}
                </p>

                <div className="mt-4 flex aspect-[3/4] max-h-64 w-full items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white">
                  {isCompilingCurrent ? (
                    <div className="flex flex-col items-center gap-2 text-xs text-slate-500">
                      <Loader2 className="h-5 w-5 animate-spin text-blue-700" aria-hidden="true" />
                      <span>正在編譯此單一 PDF...</span>
                    </div>
                  ) : compiledJob?.previewImgUrl ? (
                    <img
                      src={compiledJob.previewImgUrl}
                      alt={`${currentJob.doc.name} 預覽首頁`}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <FileText className="h-8 w-8 text-slate-300" aria-hidden="true" />
                  )}
                </div>
              </div>
            ) : null}

            <div className="mt-6 space-y-2.5 border-t border-slate-200 pt-4">
              <button
                type="button"
                disabled={isCompilingCurrent || isPreparingPrint || !compiledJob}
                onClick={handlePrintCurrent}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-50"
              >
                {isPreparingPrint ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Printer className="h-4 w-4" aria-hidden="true" />
                )}
                <span>
                  {isPreparingPrint
                    ? '準備列印頁面...'
                    : currentStatus === 'sent'
                    ? '重新列印此份文件'
                    : '送出列印此檔'}
                </span>
              </button>

              {nextPendingIdx !== -1 && (
                <button
                  type="button"
                  onClick={handleAdvanceToNext}
                  className="flex w-full items-center justify-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-semibold text-blue-800 transition-colors hover:bg-blue-100"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>確認已印完，前往第 {nextPendingIdx + 1} 份</span>
                </button>
              )}

              <div className="grid grid-cols-2 gap-2">
                {compiledJob ? (
                  <a
                    href={compiledJob.blobUrl}
                    download={`PrintDeck_${String(currentJob?.orderIndex ?? 1).padStart(2, '0')}_${currentJob?.doc.name ?? 'file.pdf'}`}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>下載此單檔</span>
                  </a>
                ) : (
                  <span />
                )}

                <button
                  type="button"
                  disabled={!currentJob}
                  onClick={handleSkipCurrent}
                  className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                >
                  <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>略過此檔</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

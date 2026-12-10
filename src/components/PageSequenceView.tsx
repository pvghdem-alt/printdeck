import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  FileText,
  RefreshCw,
  RotateCw,
} from 'lucide-react';
import type { ColorMode, PlannedPageEntry } from '../utils/batchEngine';
import { getBindingSealHalves } from '../services/pdfService';

interface PageSequenceViewProps {
  entries: PlannedPageEntry[];
  thumbnails: Record<string, Record<number, string>>;
  isCustomPageOrder: boolean;
  onMovePage: (fromIndex: number, toIndex: number) => void;
  onRotatePage: (uid: string) => void;
  onToggleExcludePage: (uid: string) => void;
  onResetToQueueOrder: () => void;
}

export const PageSequenceView: React.FC<PageSequenceViewProps> = ({
  entries,
  thumbnails,
  isCustomPageOrder,
  onMovePage,
  onRotatePage,
  onToggleExcludePage,
  onResetToQueueOrder,
}) => {
  const [filterType, setFilterType] = useState<'all' | 'pdf_page' | 'auxiliary'>('all');
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
  const [sealUrls, setSealUrls] = useState<
    Record<ColorMode, { leftDataUrl: string; rightDataUrl: string }> | null
  >(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      getBindingSealHalves('color'),
      getBindingSealHalves('grayscale'),
    ]).then(([c, g]) => {
      if (cancelled) return;
      setSealUrls({
        color: { leftDataUrl: c.leftDataUrl, rightDataUrl: c.rightDataUrl },
        grayscale: { leftDataUrl: g.leftDataUrl, rightDataUrl: g.rightDataUrl },
      });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const visibleEntries = entries
    .map((entry, index) => ({ entry, index }))
    .filter(({ entry }) => {
      if (filterType === 'pdf_page') return entry.type === 'pdf_page';
      if (filterType === 'auxiliary') return entry.type !== 'pdf_page';
      return true;
    });

  let activeOrderCounter = 0;
  const activeSequenceMap = new Map<string, number>();
  for (const e of entries) {
    if (!e.excluded) {
      activeOrderCounter += 1;
      activeSequenceMap.set(e.uid, activeOrderCounter);
    }
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-5">
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            頁面列印順序預覽（共 {activeOrderCounter} 頁輸出）
          </h2>
          <p className="text-xs text-slate-500">
            可拖曳卡片或點擊左右箭頭，精細調整單一頁面順序、旋轉角度、色彩或騎縫章位置。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            {[
              { id: 'all', label: '全部頁面' },
              { id: 'pdf_page', label: '文件頁' },
              { id: 'auxiliary', label: '補白與分隔頁' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterType(tab.id as typeof filterType)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  filterType === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {isCustomPageOrder && (
            <button
              type="button"
              onClick={onResetToQueueOrder}
              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100 whitespace-nowrap"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>同步回檔案佇列順序</span>
            </button>
          )}
        </div>
      </div>

      {visibleEntries.length === 0 ? (
        <div className="p-10 text-center text-sm text-slate-500">
          目前沒有符合條件的頁面。
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 p-4 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 sm:p-5">
          {visibleEntries.map(({ entry, index }) => {
            const outputNum = activeSequenceMap.get(entry.uid);
            const thumbUrl =
              entry.type === 'pdf_page'
                ? thumbnails[entry.docId]?.[entry.pageNumber]
                : undefined;
            const isDropTarget = dragOverIdx === index && dragIdx !== index;
            const sealPair = sealUrls?.[entry.colorMode];

            return (
              <div
                key={entry.uid}
                draggable={filterType === 'all'}
                onDragStart={() => setDragIdx(index)}
                onDragOver={(e) => {
                  if (filterType === 'all' && dragIdx !== null) {
                    e.preventDefault();
                    setDragOverIdx(index);
                  }
                }}
                onDragLeave={() => setDragOverIdx(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragIdx !== null && dragIdx !== index) {
                    onMovePage(dragIdx, index);
                  }
                  setDragIdx(null);
                  setDragOverIdx(null);
                }}
                onDragEnd={() => {
                  setDragIdx(null);
                  setDragOverIdx(null);
                }}
                className={`flex flex-col rounded-lg border p-2.5 transition-colors ${
                  entry.excluded
                    ? 'border-slate-200 bg-slate-50 opacity-55'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                } ${isDropTarget ? 'ring-2 ring-blue-600 bg-blue-50/30' : ''}`}
              >
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="font-mono font-semibold text-slate-800 tabular-nums">
                    {outputNum ? `#${String(outputNum).padStart(2, '0')}` : '略過'}
                  </span>
                  <span className="text-slate-500">
                    {entry.type === 'blank_pad'
                      ? '補白頁'
                      : entry.type === 'separator'
                      ? '分隔頁'
                      : `原 P.${entry.pageNumber} · ${entry.colorMode === 'grayscale' ? '黑白' : '彩色'}`}
                  </span>
                </div>

                {/* Page Visual Canvas with Live Seal Overlay */}
                <div className="relative aspect-[3/4] w-full overflow-hidden rounded border border-slate-200 bg-slate-50 flex items-center justify-center">
                  {entry.type === 'blank_pad' ? (
                    <div className="flex h-full w-full flex-col items-center justify-center border border-dashed border-slate-300 bg-white p-3 text-center">
                      <span className="text-xs font-semibold text-slate-600">空白頁面</span>
                      <span className="mt-1 text-[11px] text-slate-400">雙面或檔尾補白</span>
                    </div>
                  ) : entry.type === 'separator' ? (
                    <div
                      className={`flex h-full w-full flex-col justify-between border-t-4 bg-white p-3 ${
                        entry.colorMode === 'grayscale'
                          ? 'border-slate-700'
                          : 'border-blue-700'
                      }`}
                    >
                      <span
                        className={`font-mono text-[10px] font-semibold ${
                          entry.colorMode === 'grayscale'
                            ? 'text-slate-700'
                            : 'text-blue-700'
                        }`}
                      >
                        SEPARATOR #{String(entry.separatorMeta?.docOrder ?? 1).padStart(2, '0')}
                      </span>
                      <p className="line-clamp-3 text-xs font-bold text-slate-900">
                        {entry.docName}
                      </p>
                      <span className="text-[10px] text-slate-500">
                        {entry.separatorMeta?.selectedPagesCount} 頁 · 第 {entry.copyIndex} 份
                      </span>
                    </div>
                  ) : thumbUrl ? (
                    <img
                      src={thumbUrl}
                      alt={`${entry.docName} 第 ${entry.pageNumber} 頁`}
                      referrerPolicy="no-referrer"
                      className={`h-full w-full object-contain bg-white transition-transform duration-150 ${
                        entry.colorMode === 'grayscale' ? 'grayscale' : ''
                      }`}
                      style={{ transform: `rotate(${entry.rotation}deg)` }}
                    />
                  ) : (
                    <div className="flex flex-col items-center gap-1 text-slate-400">
                      <FileText className="h-6 w-6" aria-hidden="true" />
                      <span className="font-mono text-xs">P.{entry.pageNumber}</span>
                    </div>
                  )}

                  {/* Left-edge seal half (connects to previous page right edge) */}
                  {entry.leftSeal && sealPair && (
                    <img
                      src={sealPair.rightDataUrl}
                      alt={`左緣騎縫章 #${entry.leftSeal.seamIndex + 1}`}
                      className="pointer-events-none absolute left-0 h-8 w-4 -translate-y-1/2 select-none"
                      style={{ top: `${entry.leftSeal.yRatio * 100}%` }}
                    />
                  )}

                  {/* Right-edge seal half (connects to next page left edge) */}
                  {entry.rightSeal && sealPair && (
                    <img
                      src={sealPair.leftDataUrl}
                      alt={`右緣騎縫章 #${entry.rightSeal.seamIndex + 1}`}
                      className="pointer-events-none absolute right-0 h-8 w-4 -translate-y-1/2 select-none"
                      style={{ top: `${entry.rightSeal.yRatio * 100}%` }}
                    />
                  )}
                </div>

                <p
                  className="mt-2 truncate text-xs font-medium text-slate-700"
                  title={entry.docName}
                >
                  {entry.docName}
                </p>

                {/* Controls */}
                <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-2">
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      disabled={index === 0}
                      aria-label={`前移第 ${index + 1} 頁`}
                      onClick={() => onMovePage(index, index - 1)}
                      className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={index === entries.length - 1}
                      aria-label={`後移第 ${index + 1} 頁`}
                      onClick={() => onMovePage(index, index + 1)}
                      className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30"
                    >
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="flex items-center gap-0.5">
                    {entry.type === 'pdf_page' && (
                      <button
                        type="button"
                        aria-label={`旋轉第 ${index + 1} 頁`}
                        onClick={() => onRotatePage(entry.uid)}
                        className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                      >
                        <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label={
                        entry.excluded
                          ? `恢復列印第 ${index + 1} 頁`
                          : `略過第 ${index + 1} 頁`
                      }
                      onClick={() => onToggleExcludePage(entry.uid)}
                      className={`rounded p-1 transition-colors ${
                        entry.excluded
                          ? 'text-blue-700 hover:bg-blue-50'
                          : 'text-slate-500 hover:bg-red-50 hover:text-red-600'
                      }`}
                    >
                      {entry.excluded ? (
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

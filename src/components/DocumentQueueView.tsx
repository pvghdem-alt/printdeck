import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronsUp,
  FilePlus2,
  FileText,
  FolderOpen,
  GripVertical,
  RotateCw,
  Search,
  Trash2,
  ArrowLeftRight,
} from 'lucide-react';
import {
  formatDateShort,
  formatFileSize,
  parsePageRange,
  resolveEffectiveColorMode,
  type ColorMode,
  type PdfQueueItem,
  type SortCriterion,
} from '../utils/batchEngine';

interface DocumentQueueViewProps {
  items: PdfQueueItem[];
  thumbnails: Record<string, Record<number, string>>;
  globalColorMode: ColorMode;
  sortCriterion: SortCriterion;
  onSortChange: (criterion: SortCriterion) => void;
  onReverseAll: () => void;
  onMoveItem: (fromIndex: number, toIndex: number) => void;
  onMoveToTop: (index: number) => void;
  onUpdateItem: (id: string, patch: Partial<PdfQueueItem>) => void;
  onRemoveItem: (id: string) => void;
  onToggleAll: (enabled: boolean) => void;
  onClearAll: () => void;
  onPickFiles: () => void;
  onPickFolder: () => void;
  onDropFiles: (files: FileList) => void;
}

export const DocumentQueueView: React.FC<DocumentQueueViewProps> = ({
  items,
  thumbnails,
  globalColorMode,
  sortCriterion,
  onSortChange,
  onReverseAll,
  onMoveItem,
  onMoveToTop,
  onUpdateItem,
  onRemoveItem,
  onToggleAll,
  onClearAll,
  onPickFiles,
  onPickFolder,
  onDropFiles,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [isDroppingExternal, setIsDroppingExternal] = useState(false);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const visibleRows = items
    .map((item, index) => ({ item, index }))
    .filter(({ item }) =>
      normalizedQuery ? item.name.toLowerCase().includes(normalizedQuery) : true
    );

  const allEnabled = items.length > 0 && items.every((d) => d.enabled);

  const handleRowDrop = (targetIndex: number) => {
    if (dragIndex !== null && dragIndex !== targetIndex) {
      onMoveItem(dragIndex, targetIndex);
    }
    setDragIndex(null);
    setDragOverIndex(null);
  };

  const handleContainerDragOver = (e: React.DragEvent) => {
    if (e.dataTransfer.types.includes('Files')) {
      e.preventDefault();
      setIsDroppingExternal(true);
    }
  };

  const handleContainerDragLeave = (e: React.DragEvent) => {
    if (e.dataTransfer.types.includes('Files')) {
      e.preventDefault();
      setIsDroppingExternal(false);
    }
  };

  const handleContainerDrop = (e: React.DragEvent) => {
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      e.preventDefault();
      setIsDroppingExternal(false);
      onDropFiles(e.dataTransfer.files);
    }
  };

  return (
    <div
      onDragOver={handleContainerDragOver}
      onDragLeave={handleContainerDragLeave}
      onDrop={handleContainerDrop}
      className={`rounded-xl border bg-white transition-colors ${
        isDroppingExternal ? 'border-blue-700 bg-blue-50/30' : 'border-slate-200'
      }`}
    >
      {/* Workspace Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onPickFiles}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap"
          >
            <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>加入 PDF</span>
          </button>

          <button
            type="button"
            onClick={onPickFolder}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
          >
            <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
            <span>加入資料夾</span>
          </button>

          <span className="hidden h-4 w-px bg-slate-200 sm:inline-block" aria-hidden="true" />

          <label htmlFor="sort-criterion" className="sr-only">
            批次排序依據
          </label>
          <div className="inline-flex items-center gap-1.5">
            <ArrowUpDown className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            <select
              id="sort-criterion"
              value={sortCriterion}
              onChange={(e) => onSortChange(e.target.value as SortCriterion)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-blue-700 focus:outline-none"
            >
              <option value="custom">自訂手動順序</option>
              <option value="name_asc">檔名自然排序 (A → Z)</option>
              <option value="name_desc">檔名自然排序 (Z → A)</option>
              <option value="pages_desc">頁數由多到少</option>
              <option value="pages_asc">頁數由少到多</option>
              <option value="size_desc">檔案由大到小</option>
              <option value="size_asc">檔案由小到大</option>
              <option value="date_desc">修改時間新到舊</option>
              <option value="date_asc">修改時間舊到新</option>
            </select>
          </div>

          <button
            type="button"
            onClick={onReverseAll}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
            <span>反轉順序</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="搜尋佇列中的 PDF 檔名"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜尋檔名..."
              className="w-40 rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-2.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none sm:w-48"
            />
          </div>

          <button
            type="button"
            onClick={() => onToggleAll(!allEnabled)}
            className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
          >
            {allEnabled ? '全部停用' : '全部啟用'}
          </button>

          <button
            type="button"
            onClick={onClearAll}
            className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-red-600 transition-colors hover:border-red-200 hover:bg-red-50 whitespace-nowrap"
          >
            清空佇列
          </button>
        </div>
      </div>

      {/* Queue List */}
      {visibleRows.length === 0 ? (
        <div className="p-10 text-center text-sm text-slate-500">
          找不到符合「{searchQuery}」的 PDF 檔案。
        </div>
      ) : (
        <ul className="divide-y divide-slate-200" aria-label="PDF 批次列印佇列">
          {visibleRows.map(({ item, index }) => {
            const parsed = item.error
              ? { pages: [], error: item.error }
              : parsePageRange(item.pageRangeInput, item.pageCount);
            const firstThumb = thumbnails[item.id]?.[1];
            const isDragTarget = dragOverIndex === index && dragIndex !== index;
            const effectiveColor = resolveEffectiveColorMode(
              item.colorMode,
              globalColorMode
            );

            return (
              <li
                key={item.id}
                draggable={!normalizedQuery}
                onDragStart={() => setDragIndex(index)}
                onDragOver={(e) => {
                  if (!normalizedQuery && dragIndex !== null) {
                    e.preventDefault();
                    setDragOverIndex(index);
                  }
                }}
                onDragLeave={() => setDragOverIndex(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  handleRowDrop(index);
                }}
                onDragEnd={() => {
                  setDragIndex(null);
                  setDragOverIndex(null);
                }}
                className={`flex flex-col gap-3 px-4 py-3.5 transition-colors sm:px-5 lg:flex-row lg:items-center lg:justify-between ${
                  !item.enabled ? 'bg-slate-50/70 opacity-65' : 'hover:bg-slate-50/60'
                } ${isDragTarget ? 'ring-2 ring-inset ring-blue-600 bg-blue-50/30' : ''}`}
              >
                {/* Left: Handle + Index + Checkbox + Thumbnail + Metadata */}
                <div className="flex min-w-0 flex-1 items-start gap-3 sm:items-center">
                  <div
                    className="hidden cursor-grab text-slate-400 hover:text-slate-600 sm:flex sm:items-center"
                    title="拖曳調整列印順序"
                    aria-hidden="true"
                  >
                    <GripVertical className="h-4 w-4" />
                  </div>

                  <input
                    type="checkbox"
                    aria-label={`啟用列印 ${item.name}`}
                    checked={item.enabled}
                    onChange={(e) =>
                      onUpdateItem(item.id, { enabled: e.target.checked })
                    }
                    className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700 sm:mt-0"
                  />

                  <span className="w-7 shrink-0 font-mono text-sm font-semibold text-slate-500 tabular-nums">
                    {String(index + 1).padStart(2, '0')}
                  </span>

                  <div className="relative h-14 w-10 shrink-0 overflow-hidden rounded border border-slate-200 bg-slate-100 flex items-center justify-center">
                    {firstThumb ? (
                      <img
                        src={firstThumb}
                        alt={`${item.name} 第一頁縮圖`}
                        referrerPolicy="no-referrer"
                        className={`h-full w-full object-cover transition-transform duration-150 ${
                          effectiveColor === 'grayscale' ? 'grayscale' : ''
                        }`}
                        style={{ transform: `rotate(${item.rotation}deg)` }}
                      />
                    ) : (
                      <FileText className="h-5 w-5 text-slate-400" aria-hidden="true" />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span
                        className="truncate text-sm font-semibold text-slate-900"
                        title={item.name}
                      >
                        {item.name}
                      </span>
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 tabular-nums">
                      <span>共 {item.pageCount} 頁</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatFileSize(item.size)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatDateShort(item.lastModified)}</span>
                      <span className="whitespace-nowrap">
                        · {effectiveColor === 'grayscale' ? '黑白' : '彩色'}
                      </span>
                      {!parsed.error && item.enabled && (
                        <span className="font-medium text-blue-700 whitespace-nowrap">
                          · 將印 {parsed.pages.length * item.copies} 頁
                        </span>
                      )}
                    </div>

                    {parsed.error && (
                      <p
                        role="alert"
                        className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-red-600"
                      >
                        <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{parsed.error}</span>
                      </p>
                    )}
                  </div>
                </div>

                {/* Right: Per-Document Print Rules & Ordering Controls */}
                <div className="flex flex-wrap items-center gap-2 pl-0 sm:pl-10 lg:pl-0 lg:shrink-0">
                  <div className="flex items-center gap-1.5">
                    <label
                      htmlFor={`range-${item.id}`}
                      className="text-xs text-slate-500 whitespace-nowrap"
                    >
                      頁碼
                    </label>
                    <input
                      id={`range-${item.id}`}
                      type="text"
                      aria-label={`${item.name} 頁碼範圍`}
                      value={item.pageRangeInput}
                      onChange={(e) =>
                        onUpdateItem(item.id, { pageRangeInput: e.target.value })
                      }
                      placeholder="全部 (1-3,5)"
                      className={`w-28 rounded-md border px-2 py-1 font-mono text-xs focus:outline-none ${
                        parsed.error
                          ? 'border-red-400 bg-red-50/40 text-red-700 focus:border-red-600'
                          : 'border-slate-300 bg-white text-slate-800 focus:border-blue-700'
                      }`}
                    />
                  </div>

                  <div className="flex items-center gap-1.5">
                    <label
                      htmlFor={`copies-${item.id}`}
                      className="text-xs text-slate-500 whitespace-nowrap"
                    >
                      份數
                    </label>
                    <input
                      id={`copies-${item.id}`}
                      type="number"
                      min={1}
                      max={99}
                      aria-label={`${item.name} 列印份數`}
                      value={item.copies}
                      onChange={(e) => {
                        const val = Math.max(1, Math.min(99, Number(e.target.value) || 1));
                        onUpdateItem(item.id, { copies: val });
                      }}
                      className="w-14 rounded-md border border-slate-300 bg-white px-2 py-1 text-center font-mono text-xs text-slate-800 tabular-nums focus:border-blue-700 focus:outline-none"
                    />
                  </div>

                  <button
                    type="button"
                    aria-pressed={item.reversePages}
                    aria-label={`${item.name} 頁面倒序`}
                    onClick={() =>
                      onUpdateItem(item.id, { reversePages: !item.reversePages })
                    }
                    className={`rounded-md border px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                      item.reversePages
                        ? 'border-blue-700 bg-blue-50 text-blue-700'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    倒序
                  </button>

                  <button
                    type="button"
                    aria-pressed={Boolean(item.appendBlankAfter)}
                    aria-label={`${item.name} 檔尾補空白 1 頁`}
                    onClick={() =>
                      onUpdateItem(item.id, {
                        appendBlankAfter: !item.appendBlankAfter,
                      })
                    }
                    className={`rounded-md border px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                      item.appendBlankAfter
                        ? 'border-blue-700 bg-blue-50 text-blue-700'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    補白頁
                  </button>

                  <select
                    aria-label={`${item.name} 色彩模式`}
                    value={item.colorMode ?? 'inherit'}
                    onChange={(e) =>
                      onUpdateItem(item.id, {
                        colorMode: e.target.value as 'inherit' | ColorMode,
                      })
                    }
                    className={`rounded-md border px-2 py-1 text-xs font-medium focus:border-blue-700 focus:outline-none ${
                      item.colorMode && item.colorMode !== 'inherit'
                        ? 'border-blue-700 bg-blue-50 text-blue-700'
                        : 'border-slate-200 bg-white text-slate-600'
                    }`}
                  >
                    <option value="inherit">
                      依全域 ({globalColorMode === 'grayscale' ? '黑白' : '彩色'})
                    </option>
                    <option value="color">彩色</option>
                    <option value="grayscale">黑白</option>
                  </select>

                  <button
                    type="button"
                    aria-label={`旋轉 ${item.name} 90度（目前 ${item.rotation}度）`}
                    onClick={() =>
                      onUpdateItem(item.id, {
                        rotation: ((item.rotation + 90) % 360) as 0 | 90 | 180 | 270,
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 whitespace-nowrap"
                  >
                    <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="font-mono tabular-nums">{item.rotation}°</span>
                  </button>

                  <div className="flex items-center border-l border-slate-200 pl-2 gap-1">
                    <button
                      type="button"
                      disabled={index === 0}
                      aria-label={`置頂 ${item.name}`}
                      onClick={() => onMoveToTop(index)}
                      className="rounded p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30 disabled:hover:bg-transparent"
                    >
                      <ChevronsUp className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={index === 0}
                      aria-label={`上移 ${item.name}`}
                      onClick={() => onMoveItem(index, index - 1)}
                      className="rounded p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30 disabled:hover:bg-transparent"
                    >
                      <ArrowUp className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={index === items.length - 1}
                      aria-label={`下移 ${item.name}`}
                      onClick={() => onMoveItem(index, index + 1)}
                      className="rounded p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30 disabled:hover:bg-transparent"
                    >
                      <ArrowDown className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={`移除 ${item.name}`}
                      onClick={() => onRemoveItem(item.id)}
                      className="rounded p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

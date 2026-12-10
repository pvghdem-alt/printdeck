import React from 'react';
import { Download, Printer, AlertCircle, ListOrdered } from 'lucide-react';
import type {
  BatchPrintOptions,
  ColorMode,
  DuplexMode,
  OutputMode,
  SealScope,
} from '../utils/batchEngine';

interface BatchSettingsSidebarProps {
  options: BatchPrintOptions;
  onChangeOptions: (next: BatchPrintOptions) => void;
  colorOverridesCount: number;
  onResetColorOverrides: () => void;
  summary: {
    enabledDocsCount: number;
    totalOutputPages: number;
    estimatedSheets: number;
    blankPadsCount: number;
    separatorsCount: number;
    sealSeamsCount: number;
    grayscalePagesCount: number;
    invalidDocs: Array<{ id: string; name: string; error: string }>;
  };
  isCustomPageOrder: boolean;
  isCompiling: boolean;
  onPrimaryPrintAction: () => void;
  onDownloadMerged: () => void;
}

export const BatchSettingsSidebar: React.FC<BatchSettingsSidebarProps> = ({
  options,
  onChangeOptions,
  colorOverridesCount,
  onResetColorOverrides,
  summary,
  isCustomPageOrder,
  isCompiling,
  onPrimaryPrintAction,
  onDownloadMerged,
}) => {
  const canCompile =
    summary.totalOutputPages > 0 &&
    summary.invalidDocs.length === 0 &&
    !isCompiling;

  const outputModes: Array<{ id: OutputMode; label: string }> = [
    { id: 'merged', label: '合併整批列印' },
    { id: 'scheduled', label: '分檔排程列印' },
  ];

  const colorModes: Array<{ id: ColorMode; label: string }> = [
    { id: 'color', label: '全部彩色' },
    { id: 'grayscale', label: '全部黑白' },
  ];

  const duplexModes: Array<{ id: DuplexMode; label: string }> = [
    { id: 'simplex', label: '單面' },
    { id: 'duplex_long', label: '雙面長邊' },
    { id: 'duplex_short', label: '雙面短邊' },
  ];

  const sealScopes: Array<{ id: SealScope; label: string }> = [
    { id: 'batch', label: '整批連續跨頁' },
    { id: 'per_doc', label: '各份文件獨立' },
  ];

  return (
    <aside
      aria-label="批次列印設定與輸出摘要"
      className="rounded-xl border border-slate-200 bg-white p-5"
    >
      <h2 className="text-base font-bold text-slate-900">批次列印設定</h2>

      {/* Summary metrics grid */}
      <dl className="mt-4 grid grid-cols-2 gap-3 border-y border-slate-100 py-4">
        <div>
          <dt className="text-xs text-slate-500">啟用文件</dt>
          <dd className="mt-0.5 font-mono text-lg font-semibold text-slate-900 tabular-nums">
            {summary.enabledDocsCount} 份
          </dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500">總輸出頁數</dt>
          <dd className="mt-0.5 font-mono text-lg font-semibold text-slate-900 tabular-nums">
            {summary.totalOutputPages} 頁
          </dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500">預估紙張數</dt>
          <dd className="mt-0.5 font-mono text-lg font-semibold text-blue-700 tabular-nums">
            {summary.estimatedSheets} 張
          </dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500">補白 / 分隔 / 騎縫</dt>
          <dd className="mt-0.5 font-mono text-sm font-medium text-slate-700 tabular-nums pt-1">
            {summary.blankPadsCount} 白 · {summary.separatorsCount} 隔 · {summary.sealSeamsCount} 縫
          </dd>
        </div>
      </dl>

      {summary.invalidDocs.length > 0 && (
        <div
          role="alert"
          className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700"
        >
          <div className="flex items-center gap-1.5 font-semibold">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>尚有 {summary.invalidDocs.length} 份文件設定需修正</span>
          </div>
          <p className="mt-1 text-red-600">
            {summary.invalidDocs[0].name}：{summary.invalidDocs[0].error}
          </p>
        </div>
      )}

      {/* Print Controls */}
      <div className="mt-4 space-y-4">
        <div>
          <span className="block text-xs font-semibold text-slate-700">
            列印送出模式
          </span>
          <div
            role="group"
            aria-label="列印送出模式"
            className="mt-1.5 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1"
          >
            {outputModes.map((mode) => {
              const active = options.outputMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    onChangeOptions({ ...options, outputMode: mode.id })
                  }
                  className={`rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {mode.label}
                </button>
              );
            })}
          </div>
          {options.outputMode === 'scheduled' && (
            <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
              將依排序逐份單獨送印，第 1 份送出後再送第 2 份，避免單檔過大超出印表機記憶體。
            </p>
          )}
        </div>

        {/* Global Color Mode */}
        <div>
          <div className="flex items-center justify-between">
            <span className="block text-xs font-semibold text-slate-700">
              色彩模式（全數預設）
            </span>
            {summary.grayscalePagesCount > 0 && (
              <span className="text-[11px] text-slate-500 tabular-nums">
                黑白 {summary.grayscalePagesCount} 頁
              </span>
            )}
          </div>
          <div
            role="group"
            aria-label="色彩模式全數設定"
            className="mt-1.5 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1"
          >
            {colorModes.map((mode) => {
              const active = options.globalColorMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    onChangeOptions({ ...options, globalColorMode: mode.id })
                  }
                  className={`rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {mode.label}
                </button>
              );
            })}
          </div>
          {colorOverridesCount > 0 && (
            <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500">
              <span>有 {colorOverridesCount} 份檔案採個別色彩設定</span>
              <button
                type="button"
                onClick={onResetColorOverrides}
                className="font-semibold text-blue-700 hover:underline"
              >
                全數重設跟隨全域
              </button>
            </div>
          )}
        </div>

        <div>
          <span className="block text-xs font-semibold text-slate-700">
            單雙面與翻頁方向
          </span>
          <div
            role="group"
            aria-label="單雙面模式"
            className="mt-1.5 grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1"
          >
            {duplexModes.map((mode) => {
              const active = options.duplexMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    onChangeOptions({ ...options, duplexMode: mode.id })
                  }
                  className={`rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {mode.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label
            htmlFor="paper-size-select"
            className="block text-xs font-semibold text-slate-700"
          >
            輸出紙張規格
          </label>
          <select
            id="paper-size-select"
            value={options.paperSize}
            onChange={(e) =>
              onChangeOptions({
                ...options,
                paperSize: e.target.value as BatchPrintOptions['paperSize'],
              })
            }
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-blue-700 focus:outline-none"
          >
            <option value="auto">保留各 PDF 原始頁面大小</option>
            <option value="A4">統一縮放至 A4 (210 × 297 mm)</option>
            <option value="Letter">統一縮放至 Letter (8.5 × 11 in)</option>
          </select>
        </div>

        <div className="space-y-2.5 border-t border-slate-100 pt-3">
          {/* Pingtung VGH Binding Seal */}
          <div className="space-y-2">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={options.enableBindingSeal}
                onChange={(e) =>
                  onChangeOptions({
                    ...options,
                    enableBindingSeal: e.target.checked,
                  })
                }
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
              />
              <span className="text-xs leading-snug text-slate-700">
                <span className="font-semibold text-slate-900 block">
                  加蓋屏東榮民總醫院騎縫章
                </span>
                第 1 頁為封面、末頁右緣不蓋印；自第 2 頁右緣與第 3 頁左緣起每組跨頁對齊並錯位防抽換。
              </span>
            </label>

            {options.enableBindingSeal && (
              <div
                role="group"
                aria-label="騎縫章蓋印範圍"
                className="ml-6 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1"
              >
                {sealScopes.map((sc) => {
                  const active = options.bindingSealScope === sc.id;
                  return (
                    <button
                      key={sc.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        onChangeOptions({ ...options, bindingSealScope: sc.id })
                      }
                      className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {sc.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {options.duplexMode !== 'simplex' && (
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={options.padOddPagesForDuplex}
                disabled={isCustomPageOrder && options.outputMode === 'merged'}
                onChange={(e) =>
                  onChangeOptions({
                    ...options,
                    padOddPagesForDuplex: e.target.checked,
                  })
                }
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
              />
              <span className="text-xs leading-snug text-slate-700">
                <span className="font-semibold text-slate-900 block">
                  奇數頁文件自動補空白頁
                </span>
                雙面列印時防止下一份文件封面印在背面。
              </span>
            </label>
          )}

          <label className="flex items-start gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={options.insertSeparatorSheet}
              disabled={isCustomPageOrder && options.outputMode === 'merged'}
              onChange={(e) =>
                onChangeOptions({
                  ...options,
                  insertSeparatorSheet: e.target.checked,
                })
              }
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
            />
            <span className="text-xs leading-snug text-slate-700">
              <span className="font-semibold text-slate-900 block">
                每份文件前插入分隔頁
              </span>
              自動產生含檔名與序號的分領封面。
            </span>
          </label>

          <label className="flex items-start gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={options.collateCopies}
              disabled={isCustomPageOrder && options.outputMode === 'merged'}
              onChange={(e) =>
                onChangeOptions({
                  ...options,
                  collateCopies: e.target.checked,
                })
              }
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
            />
            <span className="text-xs leading-snug text-slate-700">
              <span className="font-semibold text-slate-900 block">
                自動分份排列 (1,2,3 · 1,2,3)
              </span>
              關閉時改為逐頁堆疊多份。
            </span>
          </label>

          <label className="flex items-start gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={options.globalReverseOrder}
              disabled={isCustomPageOrder && options.outputMode === 'merged'}
              onChange={(e) =>
                onChangeOptions({
                  ...options,
                  globalReverseOrder: e.target.checked,
                })
              }
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
            />
            <span className="text-xs leading-snug text-slate-700">
              <span className="font-semibold text-slate-900 block">
                整批文件倒序輸出
              </span>
              適用由上往下堆疊的出紙槽印表機。
            </span>
          </label>
        </div>

        {isCustomPageOrder && options.outputMode === 'merged' && (
          <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
            目前已啟用「單頁微調順序」，如需套用補白或分隔頁規則，請先於頁面順序分頁同步佇列。
          </p>
        )}
      </div>

      {/* Action Buttons */}
      <div className="mt-6 space-y-2.5 border-t border-slate-100 pt-4">
        <button
          type="button"
          disabled={!canCompile}
          onClick={onPrimaryPrintAction}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {options.outputMode === 'scheduled' ? (
            <>
              <ListOrdered className="h-4 w-4" aria-hidden="true" />
              <span>啟動分檔排程列印</span>
            </>
          ) : (
            <>
              <Printer className="h-4 w-4" aria-hidden="true" />
              <span>{isCompiling ? '正在編譯 PDF...' : '編譯並預覽列印'}</span>
            </>
          )}
        </button>

        <button
          type="button"
          disabled={!canCompile}
          onClick={onDownloadMerged}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 transition-colors duration-150 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          <span>直接匯出合併 PDF</span>
        </button>
      </div>
    </aside>
  );
};

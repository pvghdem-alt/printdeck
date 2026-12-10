import React, { useState } from 'react';
import { Check, Plus, Trash2 } from 'lucide-react';
import type { BatchPrintOptions, PrintPreset, SortCriterion } from '../utils/batchEngine';

interface PresetsViewProps {
  presets: PrintPreset[];
  activeSort: SortCriterion;
  currentOptions: BatchPrintOptions;
  onApplyPreset: (preset: PrintPreset) => void;
  onSavePreset: (name: string, description: string) => void;
  onDeletePreset: (id: string) => void;
}

const SORT_LABELS: Record<SortCriterion, string> = {
  custom: '自訂手動順序',
  name_asc: '檔名自然排序 A→Z',
  name_desc: '檔名自然排序 Z→A',
  date_desc: '修改日期新→舊',
  date_asc: '修改日期舊→新',
  size_desc: '檔案大小大→小',
  size_asc: '檔案大小小→大',
  pages_desc: '頁數多→少',
  pages_asc: '頁數少→多',
};

export const PresetsView: React.FC<PresetsViewProps> = ({
  presets,
  activeSort,
  currentOptions,
  onApplyPreset,
  onSavePreset,
  onDeletePreset,
}) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [appliedId, setAppliedId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setFormError('請輸入預設集名稱');
      return;
    }
    setFormError(null);
    onSavePreset(trimmed, description.trim() || '自訂儲存的批次排序與列印設定');
    setName('');
    setDescription('');
  };

  const handleApply = (preset: PrintPreset) => {
    onApplyPreset(preset);
    setAppliedId(preset.id);
    window.setTimeout(() => setAppliedId(null), 1600);
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className="lg:col-span-8 space-y-3">
        <div className="flex items-baseline justify-between">
          <h2 className="text-lg font-bold text-slate-900">列印預設集</h2>
          <span className="text-xs text-slate-500">一鍵套用排序方式與單雙面規則</span>
        </div>

        <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
          {presets.map((preset) => {
            const isBuiltin = preset.id.startsWith('preset-');
            const isApplied = appliedId === preset.id;
            return (
              <div
                key={preset.id}
                className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-slate-900">{preset.name}</h3>
                    <span className="text-xs text-slate-400">
                      {isBuiltin ? '· 內建範本' : '· 自訂範本'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">{preset.description}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span>
                      {preset.options.outputMode === 'scheduled'
                        ? '分檔排程列印'
                        : '合併整批列印'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{SORT_LABELS[preset.sortCriterion]}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {preset.options.duplexMode === 'simplex'
                        ? '單面列印'
                        : preset.options.duplexMode === 'duplex_long'
                        ? '雙面長邊'
                        : '雙面短邊'}
                    </span>
                    {preset.options.padOddPagesForDuplex &&
                      preset.options.duplexMode !== 'simplex' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>奇數頁補白</span>
                        </>
                      )}
                    {preset.options.insertSeparatorSheet && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>附分隔頁</span>
                      </>
                    )}
                    <span>
                      {preset.options.globalColorMode === 'grayscale'
                        ? '黑白列印'
                        : '彩色列印'}
                    </span>
                    {preset.options.enableBindingSeal && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>屏東榮總騎縫章</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span>紙張 {preset.options.paperSize === 'auto' ? '原始尺寸' : preset.options.paperSize}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleApply(preset)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                      isApplied
                        ? 'bg-emerald-600 text-white'
                        : 'bg-blue-700 text-white hover:bg-blue-800'
                    }`}
                  >
                    {isApplied && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                    <span>{isApplied ? '已套用' : '套用此設定'}</span>
                  </button>
                  {!isBuiltin && (
                    <button
                      type="button"
                      aria-label={`刪除預設集 ${preset.name}`}
                      onClick={() => onDeletePreset(preset.id)}
                      className="rounded-lg border border-slate-200 p-2 text-slate-500 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="lg:col-span-4">
        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-slate-200 bg-white p-5"
        >
          <h3 className="text-sm font-bold text-slate-900">儲存目前工作區設定</h3>
          <p className="mt-1 text-xs text-slate-500">
            將目前的排序方式（{SORT_LABELS[activeSort]}）與右側列印規則儲存於本機瀏覽器。
          </p>

          <div className="mt-4 space-y-3">
            <div>
              <label htmlFor="preset-name" className="block text-xs font-semibold text-slate-700">
                預設集名稱
              </label>
              <input
                id="preset-name"
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder="例如：月結發票雙面列印"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              />
              {formError && (
                <p className="mt-1 text-xs text-red-600" role="alert">
                  {formError}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="preset-desc" className="block text-xs font-semibold text-slate-700">
                用途說明（選填）
              </label>
              <input
                id="preset-desc"
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="備註印表機或裝訂需求"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>

            <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600 space-y-1">
              <div>
                送出模式：
                {currentOptions.outputMode === 'scheduled' ? '分檔排程列印' : '合併整批列印'}
              </div>
              <div>
                色彩模式：
                {currentOptions.globalColorMode === 'grayscale' ? '全部黑白' : '全部彩色'}
              </div>
              <div>目前模式：{currentOptions.duplexMode === 'simplex' ? '單面' : '雙面'}</div>
              <div>
                騎縫章：
                {currentOptions.enableBindingSeal ? '屏東榮民總醫院騎縫章（啟用）' : '未啟用'}
              </div>
              <div>紙張規格：{currentOptions.paperSize === 'auto' ? '原始尺寸' : currentOptions.paperSize}</div>
            </div>

            <button
              type="submit"
              className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-slate-800"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>儲存為預設集</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

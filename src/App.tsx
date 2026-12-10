import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TopBar, type WorkspaceTab } from './components/TopBar';
import { EmptyDropzone } from './components/EmptyDropzone';
import { DocumentQueueView } from './components/DocumentQueueView';
import { PageSequenceView } from './components/PageSequenceView';
import { BatchSettingsSidebar } from './components/BatchSettingsSidebar';
import { PresetsView } from './components/PresetsView';
import { PrintPreviewModal } from './components/PrintPreviewModal';
import { ScheduledPrintModal } from './components/ScheduledPrintModal';
import {
  applyBindingSealsToEntries,
  BUILTIN_PRESETS,
  buildPrintPlan,
  buildScheduledDocumentJobs,
  DEFAULT_BATCH_OPTIONS,
  moveQueueItem,
  sortQueueItems,
  summarizeCustomEntries,
  type BatchPrintOptions,
  type PdfQueueItem,
  type PlannedPageEntry,
  type PrintPreset,
  type SortCriterion,
} from './utils/batchEngine';
import {
  compileBatchPdf,
  createSamplePdfFiles,
  inspectPdfBytes,
  renderPdfPageThumbnails,
} from './services/pdfService';

const PRESETS_STORAGE_KEY = 'printdeck_custom_presets_v1';

function loadSavedPresets(): PrintPreset[] {
  try {
    const raw = window.localStorage.getItem(PRESETS_STORAGE_KEY);
    if (!raw) return BUILTIN_PRESETS;
    const parsed = JSON.parse(raw) as PrintPreset[];
    if (!Array.isArray(parsed)) return BUILTIN_PRESETS;
    return [...BUILTIN_PRESETS, ...parsed];
  } catch {
    return BUILTIN_PRESETS;
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('queue');
  const [items, setItems] = useState<PdfQueueItem[]>([]);
  const [sortCriterion, setSortCriterion] = useState<SortCriterion>('custom');
  const [options, setOptions] = useState<BatchPrintOptions>(DEFAULT_BATCH_OPTIONS);
  const [customEntries, setCustomEntries] = useState<PlannedPageEntry[] | null>(null);
  const [thumbnails, setThumbnails] = useState<Record<string, Record<number, string>>>({});
  const [presets, setPresets] = useState<PrintPreset[]>(() => loadSavedPresets());

  const [isLoadingFiles, setIsLoadingFiles] = useState(false);
  const [isCompiling, setIsCompiling] = useState(false);
  const [isPreparingPrint, setIsPreparingPrint] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [previewData, setPreviewData] = useState<{
    blobUrl: string;
    mergedBytes: Uint8Array;
    byteLength: number;
    totalPages: number;
    compileMs: number;
  } | null>(null);
  const [isScheduledModalOpen, setIsScheduledModalOpen] = useState(false);
  const [printSheetImages, setPrintSheetImages] = useState<string[]>([]);

  const buffersRef = useRef<Map<string, Uint8Array>>(new Map());
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  const closePreview = useCallback(() => {
    setPreviewData((prev) => {
      if (prev?.blobUrl) URL.revokeObjectURL(prev.blobUrl);
      return null;
    });
  }, []);

  useEffect(() => {
    return () => {
      setPreviewData((prev) => {
        if (prev?.blobUrl) URL.revokeObjectURL(prev.blobUrl);
        return null;
      });
    };
  }, []);

  const ingestNewDocs = useCallback(
    async (
      incoming: Array<{
        name: string;
        bytes: Uint8Array;
        lastModified: number;
        isSample?: boolean;
      }>
    ) => {
      if (incoming.length === 0) return;
      setIsLoadingFiles(true);
      setStatusError(null);

      try {
        const newItems: PdfQueueItem[] = [];
        for (const entry of incoming) {
          const id = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
          const inspected = await inspectPdfBytes(entry.bytes);
          buffersRef.current.set(id, entry.bytes);

          newItems.push({
            id,
            name: entry.name,
            size: entry.bytes.byteLength,
            lastModified: entry.lastModified,
            pageCount: inspected.pageCount,
            enabled: !inspected.error,
            pageRangeInput: '',
            copies: 1,
            reversePages: false,
            rotation: 0,
            appendBlankAfter: false,
            isSample: entry.isSample,
            error: inspected.error,
          });

          if (!inspected.error && inspected.pageCount > 0) {
            renderPdfPageThumbnails(entry.bytes).then((thumbMap) => {
              const obj: Record<number, string> = {};
              thumbMap.forEach((url, pageNum) => {
                obj[pageNum] = url;
              });
              setThumbnails((prev) => ({ ...prev, [id]: obj }));
            });
          }
        }

        setItems((prev) => {
          const merged = [...prev, ...newItems];
          if (sortCriterion !== 'custom') {
            return sortQueueItems(merged, sortCriterion);
          }
          return merged;
        });
        setCustomEntries(null);
      } catch (err) {
        setStatusError(
          err instanceof Error ? err.message : '匯入 PDF 時發生未預期錯誤'
        );
      } finally {
        setIsLoadingFiles(false);
      }
    },
    [sortCriterion]
  );

  const handleFileList = useCallback(
    async (fileList: FileList) => {
      const pdfFiles = Array.from(fileList).filter(
        (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
      );
      if (pdfFiles.length === 0) {
        setStatusError('選取的項目中沒有找到 .pdf 檔案，請確認檔案格式。');
        return;
      }

      const loaded = await Promise.all(
        pdfFiles.map(async (file) => ({
          name: file.name,
          bytes: new Uint8Array(await file.arrayBuffer()),
          lastModified: file.lastModified || Date.now(),
        }))
      );
      await ingestNewDocs(loaded);
      setActiveTab('queue');
    },
    [ingestNewDocs]
  );

  const handleLoadSampleSet = useCallback(async () => {
    setIsLoadingFiles(true);
    try {
      const samples = await createSamplePdfFiles();
      await ingestNewDocs(
        samples.map((s) => ({
          name: s.name,
          bytes: s.bytes,
          lastModified: s.lastModified,
          isSample: true,
        }))
      );
      setActiveTab('queue');
    } finally {
      setIsLoadingFiles(false);
    }
  }, [ingestNewDocs]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1' && items.length === 0) {
      handleLoadSampleSet();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const derivedPlan = useMemo(
    () => buildPrintPlan(items, options),
    [items, options]
  );

  const scheduledJobs = useMemo(
    () => buildScheduledDocumentJobs(items, options),
    [items, options]
  );

  const effectiveEntries = customEntries ?? derivedPlan.entries;

  const effectiveSummary = useMemo(() => {
    if (!customEntries) {
      return {
        enabledDocsCount: derivedPlan.enabledDocsCount,
        totalOutputPages: derivedPlan.totalOutputPages,
        estimatedSheets: derivedPlan.estimatedSheets,
        blankPadsCount: derivedPlan.blankPadsCount,
        separatorsCount: derivedPlan.separatorsCount,
        sealSeamsCount: derivedPlan.sealSeamsCount,
        grayscalePagesCount: derivedPlan.grayscalePagesCount,
        invalidDocs: derivedPlan.invalidDocs,
      };
    }
    const customStats = summarizeCustomEntries(customEntries, options.duplexMode);
    return {
      enabledDocsCount: derivedPlan.enabledDocsCount,
      totalOutputPages: customStats.totalOutputPages,
      estimatedSheets: customStats.estimatedSheets,
      blankPadsCount: customStats.blankPadsCount,
      separatorsCount: customStats.separatorsCount,
      sealSeamsCount: customStats.sealSeamsCount,
      grayscalePagesCount: customStats.grayscalePagesCount,
      invalidDocs: derivedPlan.invalidDocs,
    };
  }, [customEntries, derivedPlan, options.duplexMode]);

  const colorOverridesCount = useMemo(
    () =>
      items.filter(
        (d) => d.colorMode === 'color' || d.colorMode === 'grayscale'
      ).length,
    [items]
  );

  const handleResetColorOverrides = () => {
    setItems((prev) => prev.map((d) => ({ ...d, colorMode: 'inherit' })));
    setCustomEntries(null);
  };

  const handleSortChange = (criterion: SortCriterion) => {
    setSortCriterion(criterion);
    if (criterion !== 'custom') {
      setItems((prev) => sortQueueItems(prev, criterion));
      setCustomEntries(null);
    }
  };

  const handleReverseAll = () => {
    setSortCriterion('custom');
    setItems((prev) => sortQueueItems(prev, 'reverse'));
    setCustomEntries(null);
  };

  const handleMoveItem = (fromIndex: number, toIndex: number) => {
    setSortCriterion('custom');
    setItems((prev) => moveQueueItem(prev, fromIndex, toIndex));
    setCustomEntries(null);
  };

  const handleMoveToTop = (index: number) => {
    handleMoveItem(index, 0);
  };

  const handleUpdateItem = (id: string, patch: Partial<PdfQueueItem>) => {
    setItems((prev) =>
      prev.map((doc) => (doc.id === id ? { ...doc, ...patch } : doc))
    );
    setCustomEntries(null);
  };

  const handleRemoveItem = (id: string) => {
    buffersRef.current.delete(id);
    setThumbnails((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setItems((prev) => prev.filter((doc) => doc.id !== id));
    setCustomEntries(null);
  };

  const handleToggleAll = (enabled: boolean) => {
    setItems((prev) =>
      prev.map((doc) => (doc.error ? doc : { ...doc, enabled }))
    );
    setCustomEntries(null);
  };

  const handleClearAll = () => {
    buffersRef.current.clear();
    setThumbnails({});
    setItems([]);
    setCustomEntries(null);
    setSortCriterion('custom');
  };

  const ensureCustomEntries = (): PlannedPageEntry[] => {
    if (customEntries) return customEntries;
    return derivedPlan.entries.map((e) => ({ ...e }));
  };

  const handleMovePage = (fromIndex: number, toIndex: number) => {
    const base = ensureCustomEntries();
    const moved = moveQueueItem(base, fromIndex, toIndex);
    setCustomEntries(
      applyBindingSealsToEntries(
        moved,
        options.enableBindingSeal,
        options.bindingSealScope
      ).entries
    );
  };

  const handleRotatePage = (uid: string) => {
    const base = ensureCustomEntries();
    setCustomEntries(
      base.map((entry) =>
        entry.uid === uid
          ? {
              ...entry,
              rotation: ((entry.rotation + 90) % 360) as 0 | 90 | 180 | 270,
            }
          : entry
      )
    );
  };

  const handleToggleExcludePage = (uid: string) => {
    const base = ensureCustomEntries();
    const toggled = base.map((entry) =>
      entry.uid === uid ? { ...entry, excluded: !entry.excluded } : entry
    );
    setCustomEntries(
      applyBindingSealsToEntries(
        toggled,
        options.enableBindingSeal,
        options.bindingSealScope
      ).entries
    );
  };

  const handleRequestNativePrint = useCallback(
    async (bytes: Uint8Array, totalPages: number): Promise<boolean> => {
      setIsPreparingPrint(true);
      try {
        const rendered = await renderPdfPageThumbnails(
          bytes,
          Math.max(1, totalPages),
          1040
        );
        const imgs: string[] = [];
        for (let p = 1; p <= totalPages; p++) {
          const url = rendered.get(p);
          if (url) imgs.push(url);
        }
        setPrintSheetImages(imgs);

        // Wait for React commit and image decode before calling window.print()
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
        );
        await Promise.all(
          imgs.map(
            (src) =>
              new Promise<void>((res) => {
                const im = new Image();
                im.onload = () => res();
                im.onerror = () => res();
                im.src = src;
              })
          )
        );

        let beforePrintFired = false;
        const onBefore = () => {
          beforePrintFired = true;
        };
        window.addEventListener('beforeprint', onBefore, { once: true });
        window.print();
        window.removeEventListener('beforeprint', onBefore);
        return beforePrintFired || typeof window.print === 'function';
      } catch {
        return false;
      } finally {
        setIsPreparingPrint(false);
      }
    },
    []
  );

  const handleCompile = async (mode: 'preview' | 'download') => {
    if (effectiveSummary.totalOutputPages === 0 || effectiveSummary.invalidDocs.length > 0) {
      return;
    }
    setIsCompiling(true);
    setStatusError(null);
    const start = performance.now();

    try {
      const mergedBytes = await compileBatchPdf(
        effectiveEntries,
        buffersRef.current,
        options
      );
      const elapsed = Math.max(1, Math.round(performance.now() - start));
      const blob = new Blob([mergedBytes.buffer as ArrayBuffer], {
        type: 'application/pdf',
      });
      const url = URL.createObjectURL(blob);

      if (mode === 'download') {
        const a = document.createElement('a');
        a.href = url;
        a.download = `PrintDeck_Batch_${new Date().toISOString().slice(0, 10)}.pdf`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      } else {
        setPreviewData((prev) => {
          if (prev?.blobUrl) URL.revokeObjectURL(prev.blobUrl);
          return {
            blobUrl: url,
            mergedBytes,
            byteLength: mergedBytes.byteLength,
            totalPages: effectiveSummary.totalOutputPages,
            compileMs: elapsed,
          };
        });
      }
    } catch (err) {
      setStatusError(
        err instanceof Error ? err.message : '編譯合併 PDF 時發生錯誤'
      );
    } finally {
      setIsCompiling(false);
    }
  };

  const handlePrimaryPrintAction = () => {
    if (effectiveSummary.totalOutputPages === 0 || effectiveSummary.invalidDocs.length > 0) {
      return;
    }
    if (options.outputMode === 'scheduled') {
      setIsScheduledModalOpen(true);
    } else {
      handleCompile('preview');
    }
  };

  const persistCustomPresets = (allPresets: PrintPreset[]) => {
    const customOnly = allPresets.filter((p) => !p.id.startsWith('preset-'));
    try {
      window.localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(customOnly));
    } catch {
      // Ignore quota issues
    }
  };

  const handleApplyPreset = (preset: PrintPreset) => {
    setOptions({ ...DEFAULT_BATCH_OPTIONS, ...preset.options });
    setSortCriterion(preset.sortCriterion);
    if (preset.sortCriterion !== 'custom' && items.length > 0) {
      setItems((prev) =>
        sortQueueItems(prev, preset.sortCriterion as Exclude<SortCriterion, 'custom'>)
      );
    }
    setCustomEntries(null);
  };

  const handleSavePreset = (name: string, description: string) => {
    const nextPreset: PrintPreset = {
      id: `custom-${Date.now()}`,
      name,
      description,
      sortCriterion,
      options: { ...options },
      createdAt: Date.now(),
    };
    const updated = [...presets, nextPreset];
    setPresets(updated);
    persistCustomPresets(updated);
  };

  const handleDeletePreset = (id: string) => {
    const updated = presets.filter((p) => p.id !== id);
    setPresets(updated);
    persistCustomPresets(updated);
  };

  const hasPrintableDocs = effectiveSummary.totalOutputPages > 0;

  return (
    <>
      <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex flex-col print:hidden">
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,application/pdf"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files) handleFileList(e.target.files);
            e.target.value = '';
          }}
        />
        <input
          ref={folderInputRef}
          type="file"
          webkitdirectory=""
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files) handleFileList(e.target.files);
            e.target.value = '';
          }}
        />

        <TopBar
          activeTab={activeTab}
          onTabChange={setActiveTab}
          hasPrintableDocs={hasPrintableDocs}
          isCompiling={isCompiling}
          onPrimaryAction={() => {
            if (hasPrintableDocs) {
              handlePrimaryPrintAction();
            } else {
              fileInputRef.current?.click();
            }
          }}
        />

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6">
          {statusError && (
            <div
              role="alert"
              className="mb-4 flex items-center justify-between rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              <span>{statusError}</span>
              <button
                type="button"
                onClick={() => setStatusError(null)}
                className="ml-4 text-xs font-semibold underline hover:text-red-900"
              >
                關閉訊息
              </button>
            </div>
          )}

          {activeTab === 'presets' ? (
            <PresetsView
              presets={presets}
              activeSort={sortCriterion}
              currentOptions={options}
              onApplyPreset={handleApplyPreset}
              onSavePreset={handleSavePreset}
              onDeletePreset={handleDeletePreset}
            />
          ) : items.length === 0 ? (
            <EmptyDropzone
              isLoading={isLoadingFiles}
              onPickFiles={() => fileInputRef.current?.click()}
              onPickFolder={() => folderInputRef.current?.click()}
              onLoadSampleSet={handleLoadSampleSet}
              onDropFiles={handleFileList}
            />
          ) : (
            <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
              <div className="lg:col-span-8 xl:col-span-9 min-w-0">
                {activeTab === 'queue' ? (
                  <DocumentQueueView
                    items={items}
                    thumbnails={thumbnails}
                    globalColorMode={options.globalColorMode}
                    sortCriterion={sortCriterion}
                    onSortChange={handleSortChange}
                    onReverseAll={handleReverseAll}
                    onMoveItem={handleMoveItem}
                    onMoveToTop={handleMoveToTop}
                    onUpdateItem={handleUpdateItem}
                    onRemoveItem={handleRemoveItem}
                    onToggleAll={handleToggleAll}
                    onClearAll={handleClearAll}
                    onPickFiles={() => fileInputRef.current?.click()}
                    onPickFolder={() => folderInputRef.current?.click()}
                    onDropFiles={handleFileList}
                  />
                ) : (
                  <PageSequenceView
                    entries={effectiveEntries}
                    thumbnails={thumbnails}
                    isCustomPageOrder={customEntries !== null}
                    onMovePage={handleMovePage}
                    onRotatePage={handleRotatePage}
                    onToggleExcludePage={handleToggleExcludePage}
                    onResetToQueueOrder={() => setCustomEntries(null)}
                  />
                )}
              </div>

              <div className="lg:col-span-4 xl:col-span-3 lg:sticky lg:top-6">
                <BatchSettingsSidebar
                  options={options}
                  onChangeOptions={(next) => {
                    setOptions(next);
                    setCustomEntries(null);
                  }}
                  colorOverridesCount={colorOverridesCount}
                  onResetColorOverrides={handleResetColorOverrides}
                  summary={effectiveSummary}
                  isCustomPageOrder={customEntries !== null}
                  isCompiling={isCompiling}
                  onPrimaryPrintAction={handlePrimaryPrintAction}
                  onDownloadMerged={() => handleCompile('download')}
                />
              </div>
            </div>
          )}
        </main>

        <PrintPreviewModal
          blobUrl={previewData?.blobUrl ?? null}
          mergedBytes={previewData?.mergedBytes ?? null}
          byteLength={previewData?.byteLength ?? 0}
          totalPages={previewData?.totalPages ?? 0}
          compileMs={previewData?.compileMs ?? 0}
          isPreparingPrint={isPreparingPrint}
          onRequestNativePrint={handleRequestNativePrint}
          onClose={closePreview}
        />

        <ScheduledPrintModal
          isOpen={isScheduledModalOpen}
          jobs={scheduledJobs}
          options={options}
          buffersMap={buffersRef.current}
          thumbnails={thumbnails}
          isPreparingPrint={isPreparingPrint}
          onRequestNativePrint={handleRequestNativePrint}
          onClose={() => setIsScheduledModalOpen(false)}
        />
      </div>

      {/* Dedicated @media print DOM surface (zero popup / zero hidden-iframe issues) */}
      <div className="hidden print:block bg-white" aria-hidden="true">
        {printSheetImages.map((src, idx) => (
          <div key={idx} className="print-page-sheet">
            <img src={src} alt="" className="w-full h-auto block" />
          </div>
        ))}
      </div>
    </>
  );
}

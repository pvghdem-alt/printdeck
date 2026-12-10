export type SortCriterion =
  | 'custom'
  | 'name_asc'
  | 'name_desc'
  | 'date_desc'
  | 'date_asc'
  | 'size_desc'
  | 'size_asc'
  | 'pages_desc'
  | 'pages_asc';

export type DuplexMode = 'simplex' | 'duplex_long' | 'duplex_short';
export type OutputMode = 'merged' | 'scheduled';
export type ColorMode = 'color' | 'grayscale';
export type SealScope = 'batch' | 'per_doc';

export interface PdfQueueItem {
  id: string;
  name: string;
  size: number;
  lastModified: number;
  pageCount: number;
  enabled: boolean;
  pageRangeInput: string;
  copies: number;
  reversePages: boolean;
  rotation: 0 | 90 | 180 | 270;
  appendBlankAfter?: boolean;
  colorMode?: 'inherit' | ColorMode;
  isSample?: boolean;
  error?: string;
}

export interface BatchPrintOptions {
  outputMode: OutputMode;
  duplexMode: DuplexMode;
  padOddPagesForDuplex: boolean;
  insertSeparatorSheet: boolean;
  collateCopies: boolean;
  globalReverseOrder: boolean;
  paperSize: 'auto' | 'A4' | 'Letter';
  globalColorMode: ColorMode;
  enableBindingSeal: boolean;
  bindingSealScope: SealScope;
}

export interface BindingSealEdge {
  seamIndex: number;
  yRatio: number; // 0..1 vertical center ratio along page height
}

export interface PrintPreset {
  id: string;
  name: string;
  description: string;
  sortCriterion: SortCriterion;
  options: BatchPrintOptions;
  createdAt: number;
}

export type PlannedPageType = 'pdf_page' | 'blank_pad' | 'separator';

export interface PlannedPageEntry {
  uid: string;
  type: PlannedPageType;
  docId: string;
  docName: string;
  pageNumber: number; // 1-based original page number; 0 for blank/separator
  copyIndex: number; // 1-based copy index
  totalCopies: number;
  rotation: 0 | 90 | 180 | 270;
  colorMode: ColorMode;
  leftSeal?: BindingSealEdge;
  rightSeal?: BindingSealEdge;
  excluded?: boolean;
  separatorMeta?: {
    docOrder: number;
    selectedPagesCount: number;
    copies: number;
  };
}

export interface PrintPlanSummary {
  entries: PlannedPageEntry[];
  enabledDocsCount: number;
  totalSourcePages: number;
  totalOutputPages: number;
  estimatedSheets: number;
  blankPadsCount: number;
  separatorsCount: number;
  sealSeamsCount: number;
  grayscalePagesCount: number;
  invalidDocs: Array<{ id: string; name: string; error: string }>;
}

export const DEFAULT_BATCH_OPTIONS: BatchPrintOptions = {
  outputMode: 'merged',
  duplexMode: 'simplex',
  padOddPagesForDuplex: true,
  insertSeparatorSheet: false,
  collateCopies: true,
  globalReverseOrder: false,
  paperSize: 'auto',
  globalColorMode: 'color',
  enableBindingSeal: false,
  bindingSealScope: 'batch',
};

export const BUILTIN_PRESETS: PrintPreset[] = [
  {
    id: 'preset-standard',
    name: '標準單面依序合併',
    description: '依檔名自然排序，單面列印所有頁面，不插分隔頁。',
    sortCriterion: 'name_asc',
    options: {
      outputMode: 'merged',
      duplexMode: 'simplex',
      padOddPagesForDuplex: false,
      insertSeparatorSheet: false,
      collateCopies: true,
      globalReverseOrder: false,
      paperSize: 'auto',
      globalColorMode: 'color',
      enableBindingSeal: false,
      bindingSealScope: 'batch',
    },
    createdAt: 0,
  },
  {
    id: 'preset-duplex-safe',
    name: '雙面列印防串頁模式',
    description: '長邊雙面翻頁，遇奇數頁自動補空白頁，避免下份文件印在背面。',
    sortCriterion: 'name_asc',
    options: {
      outputMode: 'merged',
      duplexMode: 'duplex_long',
      padOddPagesForDuplex: true,
      insertSeparatorSheet: false,
      collateCopies: true,
      globalReverseOrder: false,
      paperSize: 'A4',
      globalColorMode: 'color',
      enableBindingSeal: false,
      bindingSealScope: 'batch',
    },
    createdAt: 0,
  },
  {
    id: 'preset-archive-sep',
    name: '歸檔分件附分隔頁',
    description: '每份文件開頭自動插入文件資訊分隔頁，方便多份批次領取分類。',
    sortCriterion: 'date_desc',
    options: {
      outputMode: 'merged',
      duplexMode: 'duplex_long',
      padOddPagesForDuplex: true,
      insertSeparatorSheet: true,
      collateCopies: true,
      globalReverseOrder: false,
      paperSize: 'A4',
      globalColorMode: 'grayscale',
      enableBindingSeal: true,
      bindingSealScope: 'per_doc',
    },
    createdAt: 0,
  },
];

export function resolveEffectiveColorMode(
  docColorMode: PdfQueueItem['colorMode'],
  globalColorMode: ColorMode
): ColorMode {
  if (docColorMode === 'color' || docColorMode === 'grayscale') {
    return docColorMode;
  }
  return globalColorMode;
}

export function computeSealSeamYRatio(seamIndex: number): number {
  const span = 0.64;
  const offset = (seamIndex * 0.38196601125) % span;
  return Number((0.18 + offset).toFixed(4));
}

export function applyBindingSealsToEntries(
  entries: PlannedPageEntry[],
  enabled: boolean,
  scope: SealScope
): { entries: PlannedPageEntry[]; sealSeamsCount: number } {
  const cleaned: PlannedPageEntry[] = entries.map((e) => ({
    ...e,
    leftSeal: undefined,
    rightSeal: undefined,
  }));

  if (!enabled) {
    return { entries: cleaned, sealSeamsCount: 0 };
  }

  const activeIndices: number[] = [];
  for (let i = 0; i < cleaned.length; i++) {
    if (!cleaned[i].excluded && cleaned[i].type === 'pdf_page') {
      activeIndices.push(i);
    }
  }

  let seamCounter = 0;

  if (scope === 'batch') {
    // Left-bound booklet: Page 1 (index 0) is the front cover; first seam connects Page 2 right (k=1)
    // and Page 3 left (k=2), stepping by spread pairs (4->5, 6->7, ...). Last page right edge is never sealed.
    for (let k = 1; k + 1 < activeIndices.length; k += 2) {
      const idxLeftPage = activeIndices[k];
      const idxRightPage = activeIndices[k + 1];
      const yRatio = computeSealSeamYRatio(seamCounter);
      cleaned[idxLeftPage].rightSeal = { seamIndex: seamCounter, yRatio };
      cleaned[idxRightPage].leftSeal = { seamIndex: seamCounter, yRatio };
      seamCounter += 1;
    }
  } else {
    // per_doc: treat each (docId, copyIndex) group as an independent left-bound booklet
    let groupStart = 0;
    while (groupStart < activeIndices.length) {
      const firstEntry = cleaned[activeIndices[groupStart]];
      let groupEnd = groupStart + 1;
      while (
        groupEnd < activeIndices.length &&
        cleaned[activeIndices[groupEnd]].docId === firstEntry.docId &&
        cleaned[activeIndices[groupEnd]].copyIndex === firstEntry.copyIndex
      ) {
        groupEnd += 1;
      }

      for (let k = groupStart + 1; k + 1 < groupEnd; k += 2) {
        const idxLeftPage = activeIndices[k];
        const idxRightPage = activeIndices[k + 1];
        const yRatio = computeSealSeamYRatio(seamCounter);
        cleaned[idxLeftPage].rightSeal = { seamIndex: seamCounter, yRatio };
        cleaned[idxRightPage].leftSeal = { seamIndex: seamCounter, yRatio };
        seamCounter += 1;
      }

      groupStart = groupEnd;
    }
  }

  return { entries: cleaned, sealSeamsCount: seamCounter };
}

export function parsePageRange(
  input: string,
  totalPages: number
): { pages: number[]; error: string | null } {
  if (totalPages <= 0) {
    return { pages: [], error: '文件頁數為 0，無法選取頁面' };
  }

  const trimmed = input.trim().toLowerCase();
  if (!trimmed || trimmed === 'all' || trimmed === '全部') {
    return {
      pages: Array.from({ length: totalPages }, (_, idx) => idx + 1),
      error: null,
    };
  }

  if (trimmed === 'odd' || trimmed === '奇數') {
    const pages: number[] = [];
    for (let p = 1; p <= totalPages; p += 2) pages.push(p);
    return { pages, error: null };
  }

  if (trimmed === 'even' || trimmed === '偶數') {
    const pages: number[] = [];
    for (let p = 2; p <= totalPages; p += 2) pages.push(p);
    return {
      pages,
      error: pages.length === 0 ? '此文件僅 1 頁，無偶數頁可列印' : null,
    };
  }

  if (trimmed === 'reverse' || trimmed === '倒序') {
    const pages: number[] = [];
    for (let p = totalPages; p >= 1; p--) pages.push(p);
    return { pages, error: null };
  }

  const tokens = trimmed
    .split(/[,，\s]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  if (tokens.length === 0) {
    return {
      pages: Array.from({ length: totalPages }, (_, idx) => idx + 1),
      error: null,
    };
  }

  const result: number[] = [];

  for (const token of tokens) {
    if (/^\d+$/.test(token)) {
      const page = Number(token);
      if (page < 1 || page > totalPages) {
        return {
          pages: [],
          error: `頁碼 ${page} 超出範圍（共 ${totalPages} 頁）`,
        };
      }
      result.push(page);
    } else if (/^(\d+)-(\d+)$/.test(token)) {
      const match = token.match(/^(\d+)-(\d+)$/)!;
      const start = Number(match[1]);
      const end = Number(match[2]);
      if (start < 1 || start > totalPages || end < 1 || end > totalPages) {
        return {
          pages: [],
          error: `頁碼區間 ${start}-${end} 超出範圍（共 ${totalPages} 頁）`,
        };
      }
      if (start <= end) {
        for (let p = start; p <= end; p++) result.push(p);
      } else {
        for (let p = start; p >= end; p--) result.push(p);
      }
    } else {
      return {
        pages: [],
        error: `無法辨識頁碼格式「${token}」，請輸入如 1-3, 5`,
      };
    }
  }

  return { pages: result, error: null };
}

export function naturalCompare(a: string, b: string): number {
  const re = /(\d+|\D+)/g;
  const partsA = a.toLowerCase().match(re) ?? [a.toLowerCase()];
  const partsB = b.toLowerCase().match(re) ?? [b.toLowerCase()];
  const len = Math.max(partsA.length, partsB.length);

  for (let i = 0; i < len; i++) {
    const segA = partsA[i] ?? '';
    const segB = partsB[i] ?? '';
    if (segA === segB) continue;

    const isNumA = /^\d+$/.test(segA);
    const isNumB = /^\d+$/.test(segB);

    if (isNumA && isNumB) {
      const diff = Number(segA) - Number(segB);
      if (diff !== 0) return diff;
      // If numerically equal (e.g. "02" vs "2"), shorter/fewer leading zeros comes first
      if (segA.length !== segB.length) return segA.length - segB.length;
    } else {
      const cmp = segA.localeCompare(segB, 'zh-Hant-u-co-pinyin');
      if (cmp !== 0) return cmp;
    }
  }
  return 0;
}

export function sortQueueItems(
  items: PdfQueueItem[],
  criterion: Exclude<SortCriterion, 'custom'> | 'reverse'
): PdfQueueItem[] {
  const copy = [...items];
  if (criterion === 'reverse') {
    return copy.reverse();
  }

  copy.sort((a, b) => {
    switch (criterion) {
      case 'name_asc':
        return naturalCompare(a.name, b.name);
      case 'name_desc':
        return naturalCompare(b.name, a.name);
      case 'date_desc':
        return b.lastModified - a.lastModified || naturalCompare(a.name, b.name);
      case 'date_asc':
        return a.lastModified - b.lastModified || naturalCompare(a.name, b.name);
      case 'size_desc':
        return b.size - a.size || naturalCompare(a.name, b.name);
      case 'size_asc':
        return a.size - b.size || naturalCompare(a.name, b.name);
      case 'pages_desc':
        return b.pageCount - a.pageCount || naturalCompare(a.name, b.name);
      case 'pages_asc':
        return a.pageCount - b.pageCount || naturalCompare(a.name, b.name);
    }
  });
  return copy;
}

export function moveQueueItem<T>(items: T[], fromIndex: number, toIndex: number): T[] {
  if (
    fromIndex < 0 ||
    fromIndex >= items.length ||
    toIndex < 0 ||
    toIndex >= items.length ||
    fromIndex === toIndex
  ) {
    return items;
  }
  const next = [...items];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export function buildPrintPlan(
  items: PdfQueueItem[],
  options: BatchPrintOptions
): PrintPlanSummary {
  const entries: PlannedPageEntry[] = [];
  const invalidDocs: Array<{ id: string; name: string; error: string }> = [];

  let enabledDocsCount = 0;
  let totalSourcePages = 0;
  let blankPadsCount = 0;
  let separatorsCount = 0;

  const isDuplex = options.duplexMode !== 'simplex';
  let seqCounter = 0;

  const activeItems = options.globalReverseOrder ? [...items].reverse() : items;

  activeItems.forEach((doc) => {
    if (!doc.enabled) return;
    if (doc.error) {
      invalidDocs.push({ id: doc.id, name: doc.name, error: doc.error });
      return;
    }

    const parsed = parsePageRange(doc.pageRangeInput, doc.pageCount);
    if (parsed.error) {
      invalidDocs.push({ id: doc.id, name: doc.name, error: parsed.error });
      return;
    }

    enabledDocsCount += 1;
    const basePages = doc.reversePages ? [...parsed.pages].reverse() : parsed.pages;
    const copies = Math.max(1, Math.min(99, Math.floor(doc.copies || 1)));
    totalSourcePages += basePages.length * copies;

    const docColorMode = resolveEffectiveColorMode(
      doc.colorMode,
      options.globalColorMode
    );

    const emitSingleCopy = (copyIndex: number) => {
      let pagesInThisUnit = 0;

      if (options.insertSeparatorSheet) {
        seqCounter += 1;
        separatorsCount += 1;
        pagesInThisUnit += 1;
        entries.push({
          uid: `${doc.id}-c${copyIndex}-sep-${seqCounter}`,
          type: 'separator',
          docId: doc.id,
          docName: doc.name,
          pageNumber: 0,
          copyIndex,
          totalCopies: copies,
          rotation: 0,
          colorMode: docColorMode,
          separatorMeta: {
            docOrder: enabledDocsCount,
            selectedPagesCount: basePages.length,
            copies,
          },
        });
      }

      for (const pageNum of basePages) {
        seqCounter += 1;
        pagesInThisUnit += 1;
        entries.push({
          uid: `${doc.id}-c${copyIndex}-p${pageNum}-${seqCounter}`,
          type: 'pdf_page',
          docId: doc.id,
          docName: doc.name,
          pageNumber: pageNum,
          copyIndex,
          totalCopies: copies,
          rotation: doc.rotation,
          colorMode: docColorMode,
        });
      }

      if (doc.appendBlankAfter) {
        seqCounter += 1;
        pagesInThisUnit += 1;
        blankPadsCount += 1;
        entries.push({
          uid: `${doc.id}-c${copyIndex}-explicitpad-${seqCounter}`,
          type: 'blank_pad',
          docId: doc.id,
          docName: doc.name,
          pageNumber: 0,
          copyIndex,
          totalCopies: copies,
          rotation: 0,
          colorMode: docColorMode,
        });
      }

      if (isDuplex && options.padOddPagesForDuplex && pagesInThisUnit % 2 === 1) {
        seqCounter += 1;
        blankPadsCount += 1;
        entries.push({
          uid: `${doc.id}-c${copyIndex}-pad-${seqCounter}`,
          type: 'blank_pad',
          docId: doc.id,
          docName: doc.name,
          pageNumber: 0,
          copyIndex,
          totalCopies: copies,
          rotation: 0,
          colorMode: docColorMode,
        });
      }
    };

    if (options.collateCopies) {
      for (let c = 1; c <= copies; c++) {
        emitSingleCopy(c);
      }
    } else {
      // Uncollated: separator once at start if enabled, then each page repeated `copies` times
      let unitCount = 0;
      if (options.insertSeparatorSheet) {
        seqCounter += 1;
        separatorsCount += 1;
        unitCount += 1;
        entries.push({
          uid: `${doc.id}-uncollated-sep-${seqCounter}`,
          type: 'separator',
          docId: doc.id,
          docName: doc.name,
          pageNumber: 0,
          copyIndex: 1,
          totalCopies: copies,
          rotation: 0,
          colorMode: docColorMode,
          separatorMeta: {
            docOrder: enabledDocsCount,
            selectedPagesCount: basePages.length,
            copies,
          },
        });
      }
      for (const pageNum of basePages) {
        for (let c = 1; c <= copies; c++) {
          seqCounter += 1;
          unitCount += 1;
          entries.push({
            uid: `${doc.id}-c${c}-p${pageNum}-${seqCounter}`,
            type: 'pdf_page',
            docId: doc.id,
            docName: doc.name,
            pageNumber: pageNum,
            copyIndex: c,
            totalCopies: copies,
            rotation: doc.rotation,
            colorMode: docColorMode,
          });
        }
      }
      if (doc.appendBlankAfter) {
        seqCounter += 1;
        unitCount += 1;
        blankPadsCount += 1;
        entries.push({
          uid: `${doc.id}-uncollated-explicitpad-${seqCounter}`,
          type: 'blank_pad',
          docId: doc.id,
          docName: doc.name,
          pageNumber: 0,
          copyIndex: 1,
          totalCopies: copies,
          rotation: 0,
          colorMode: docColorMode,
        });
      }
      if (isDuplex && options.padOddPagesForDuplex && unitCount % 2 === 1) {
        seqCounter += 1;
        blankPadsCount += 1;
        entries.push({
          uid: `${doc.id}-uncollated-pad-${seqCounter}`,
          type: 'blank_pad',
          docId: doc.id,
          docName: doc.name,
          pageNumber: 0,
          copyIndex: 1,
          totalCopies: copies,
          rotation: 0,
          colorMode: docColorMode,
        });
      }
    }
  });

  const sealed = applyBindingSealsToEntries(
    entries,
    options.enableBindingSeal,
    options.bindingSealScope
  );

  const activeEntries = sealed.entries.filter((e) => !e.excluded);
  const totalOutputPages = activeEntries.length;
  const estimatedSheets = isDuplex ? Math.ceil(totalOutputPages / 2) : totalOutputPages;
  const grayscalePagesCount = activeEntries.filter(
    (e) => e.type === 'pdf_page' && e.colorMode === 'grayscale'
  ).length;

  return {
    entries: sealed.entries,
    enabledDocsCount,
    totalSourcePages,
    totalOutputPages,
    estimatedSheets,
    blankPadsCount,
    separatorsCount,
    sealSeamsCount: sealed.sealSeamsCount,
    grayscalePagesCount,
    invalidDocs,
  };
}

export interface ScheduledDocumentJob {
  doc: PdfQueueItem;
  orderIndex: number;
  entries: PlannedPageEntry[];
  outputPagesCount: number;
}

export function buildScheduledDocumentJobs(
  items: PdfQueueItem[],
  options: BatchPrintOptions
): ScheduledDocumentJob[] {
  const ordered = options.globalReverseOrder ? [...items].reverse() : items;
  const jobs: ScheduledDocumentJob[] = [];

  for (const doc of ordered) {
    if (!doc.enabled || doc.error) continue;
    const parsed = parsePageRange(doc.pageRangeInput, doc.pageCount);
    if (parsed.error) continue;

    const singlePlan = buildPrintPlan([doc], {
      ...options,
      globalReverseOrder: false,
    });
    if (singlePlan.entries.length === 0) continue;

    jobs.push({
      doc,
      orderIndex: jobs.length + 1,
      entries: singlePlan.entries,
      outputPagesCount: singlePlan.totalOutputPages,
    });
  }

  return jobs;
}

export function summarizeCustomEntries(
  entries: PlannedPageEntry[],
  duplexMode: DuplexMode
): {
  totalOutputPages: number;
  estimatedSheets: number;
  blankPadsCount: number;
  separatorsCount: number;
  sealSeamsCount: number;
  grayscalePagesCount: number;
  activePdfPagesCount: number;
} {
  const active = entries.filter((e) => !e.excluded);
  const totalOutputPages = active.length;
  const isDuplex = duplexMode !== 'simplex';
  return {
    totalOutputPages,
    estimatedSheets: isDuplex ? Math.ceil(totalOutputPages / 2) : totalOutputPages,
    blankPadsCount: active.filter((e) => e.type === 'blank_pad').length,
    separatorsCount: active.filter((e) => e.type === 'separator').length,
    sealSeamsCount: active.filter((e) => e.rightSeal !== undefined).length,
    grayscalePagesCount: active.filter(
      (e) => e.type === 'pdf_page' && e.colorMode === 'grayscale'
    ).length,
    activePdfPagesCount: active.filter((e) => e.type === 'pdf_page').length,
  };
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDateShort(ts: number): string {
  if (!ts) return '—';
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}/${m}/${day}`;
}

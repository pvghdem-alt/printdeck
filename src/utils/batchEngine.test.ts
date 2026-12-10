import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPrintPlan,
  buildScheduledDocumentJobs,
  DEFAULT_BATCH_OPTIONS,
  formatFileSize,
  moveQueueItem,
  naturalCompare,
  parsePageRange,
  resolveEffectiveColorMode,
  sortQueueItems,
  type PdfQueueItem,
} from './batchEngine';

function makeDoc(overrides: Partial<PdfQueueItem> = {}): PdfQueueItem {
  return {
    id: overrides.id ?? 'doc-1',
    name: overrides.name ?? 'file.pdf',
    size: overrides.size ?? 1024,
    lastModified: overrides.lastModified ?? 1700000000000,
    pageCount: overrides.pageCount ?? 5,
    enabled: overrides.enabled ?? true,
    pageRangeInput: overrides.pageRangeInput ?? '',
    copies: overrides.copies ?? 1,
    reversePages: overrides.reversePages ?? false,
    rotation: overrides.rotation ?? 0,
    appendBlankAfter: overrides.appendBlankAfter ?? false,
    colorMode: overrides.colorMode ?? 'inherit',
    error: overrides.error,
  };
}

test('parsePageRange handles empty, all, odd, even, reverse, and ranges', () => {
  assert.deepEqual(parsePageRange('', 4), { pages: [1, 2, 3, 4], error: null });
  assert.deepEqual(parsePageRange('odd', 5), { pages: [1, 3, 5], error: null });
  assert.deepEqual(parsePageRange('even', 5), { pages: [2, 4], error: null });
  assert.deepEqual(parsePageRange('1-3, 5, 4-2', 5), {
    pages: [1, 2, 3, 5, 4, 3, 2],
    error: null,
  });
});

test('parsePageRange validates out-of-range and malformed inputs', () => {
  const out = parsePageRange('1-6', 5);
  assert.equal(out.pages.length, 0);
  assert.ok(out.error && out.error.includes('超出範圍'));

  const bad = parsePageRange('1, abc', 5);
  assert.equal(bad.pages.length, 0);
  assert.ok(bad.error && bad.error.includes('無法辨識'));
});

test('naturalCompare orders numeric suffixes naturally', () => {
  const names = ['Ch10.pdf', 'Ch2.pdf', 'Ch1.pdf', 'Ch20.pdf'];
  names.sort(naturalCompare);
  assert.deepEqual(names, ['Ch1.pdf', 'Ch2.pdf', 'Ch10.pdf', 'Ch20.pdf']);
});

test('sortQueueItems sorts by name, pages, size, date, and reverse', () => {
  const items = [
    makeDoc({ id: 'a', name: '10_summary.pdf', pageCount: 2, size: 5000, lastModified: 100 }),
    makeDoc({ id: 'b', name: '2_invoice.pdf', pageCount: 8, size: 1000, lastModified: 300 }),
    makeDoc({ id: 'c', name: '1_cover.pdf', pageCount: 3, size: 9000, lastModified: 200 }),
  ];

  assert.deepEqual(
    sortQueueItems(items, 'name_asc').map((d) => d.id),
    ['c', 'b', 'a']
  );
  assert.deepEqual(
    sortQueueItems(items, 'pages_desc').map((d) => d.id),
    ['b', 'c', 'a']
  );
  assert.deepEqual(
    sortQueueItems(items, 'size_asc').map((d) => d.id),
    ['b', 'a', 'c']
  );
  assert.deepEqual(
    sortQueueItems(items, 'date_desc').map((d) => d.id),
    ['b', 'c', 'a']
  );
  assert.deepEqual(
    sortQueueItems(items, 'reverse').map((d) => d.id),
    ['c', 'b', 'a']
  );
});

test('moveQueueItem moves items accurately without mutating source array', () => {
  const arr = ['A', 'B', 'C', 'D'];
  assert.deepEqual(moveQueueItem(arr, 0, 2), ['B', 'C', 'A', 'D']);
  assert.deepEqual(moveQueueItem(arr, 3, 1), ['A', 'D', 'B', 'C']);
  assert.deepEqual(arr, ['A', 'B', 'C', 'D']);
});

test('buildPrintPlan computes duplex blank padding and separator sheets accurately', () => {
  const docs = [
    makeDoc({ id: 'd1', name: 'Doc1.pdf', pageCount: 3, copies: 2 }), // 3 pages -> padded to 4 per copy => 8 pages
    makeDoc({ id: 'd2', name: 'Doc2.pdf', pageCount: 2, copies: 1 }), // 2 pages -> no pad => 2 pages
    makeDoc({ id: 'd3', name: 'Disabled.pdf', pageCount: 10, enabled: false }),
  ];

  const plan = buildPrintPlan(docs, {
    ...DEFAULT_BATCH_OPTIONS,
    duplexMode: 'duplex_long',
    padOddPagesForDuplex: true,
    insertSeparatorSheet: false,
  });

  assert.equal(plan.enabledDocsCount, 2);
  assert.equal(plan.totalSourcePages, 8); // 3*2 + 2
  assert.equal(plan.blankPadsCount, 2); // 1 per copy of Doc1
  assert.equal(plan.totalOutputPages, 10);
  assert.equal(plan.estimatedSheets, 5);
});

test('buildPrintPlan handles per-file appendBlankAfter cleanly without double-padding odd duplex files', () => {
  const docs = [
    makeDoc({ id: 'd1', name: 'TwoPager.pdf', pageCount: 2, appendBlankAfter: true }),
    makeDoc({ id: 'd2', name: 'ThreePager.pdf', pageCount: 3, appendBlankAfter: true }),
  ];

  // In simplex mode, each explicit appendBlankAfter adds exactly 1 blank page
  const simplexPlan = buildPrintPlan(docs, {
    ...DEFAULT_BATCH_OPTIONS,
    duplexMode: 'simplex',
  });
  assert.equal(simplexPlan.blankPadsCount, 2);
  assert.equal(simplexPlan.totalOutputPages, 7); // (2+1) + (3+1)
  assert.equal(simplexPlan.entries[2].type, 'blank_pad');
  assert.equal(simplexPlan.entries[6].type, 'blank_pad');

  // In duplex mode with auto-pad, 3+1=4 is already even so no extra double-blank is added,
  // while 2+1=3 is odd so auto-pad aligns it to 4
  const duplexPlan = buildPrintPlan(docs, {
    ...DEFAULT_BATCH_OPTIONS,
    duplexMode: 'duplex_long',
    padOddPagesForDuplex: true,
  });
  assert.equal(duplexPlan.totalOutputPages, 8);
});

test('buildPrintPlan handles separator sheets and reverse document order', () => {
  const docs = [
    makeDoc({ id: 'd1', name: 'First.pdf', pageCount: 2 }),
    makeDoc({ id: 'd2', name: 'Second.pdf', pageCount: 1 }),
  ];

  const plan = buildPrintPlan(docs, {
    ...DEFAULT_BATCH_OPTIONS,
    duplexMode: 'duplex_long',
    padOddPagesForDuplex: true,
    insertSeparatorSheet: true,
    globalReverseOrder: true,
  });

  assert.equal(plan.separatorsCount, 2);
  assert.equal(plan.entries[0].type, 'separator');
  assert.equal(plan.entries[0].docId, 'd2');
  assert.equal(plan.blankPadsCount, 1);
  assert.equal(plan.totalOutputPages, 6);
  assert.equal(plan.estimatedSheets, 3);
});

test('buildScheduledDocumentJobs splits enabled documents into ordered individual jobs', () => {
  const docs = [
    makeDoc({ id: 'd1', name: 'A.pdf', pageCount: 2, appendBlankAfter: true }),
    makeDoc({ id: 'd2', name: 'Disabled.pdf', pageCount: 5, enabled: false }),
    makeDoc({ id: 'd3', name: 'B.pdf', pageCount: 3 }),
  ];

  const jobs = buildScheduledDocumentJobs(docs, {
    ...DEFAULT_BATCH_OPTIONS,
    outputMode: 'scheduled',
    globalReverseOrder: true,
  });

  assert.equal(jobs.length, 2);
  assert.equal(jobs[0].doc.id, 'd3');
  assert.equal(jobs[0].orderIndex, 1);
  assert.equal(jobs[0].outputPagesCount, 3);
  assert.equal(jobs[1].doc.id, 'd1');
  assert.equal(jobs[1].orderIndex, 2);
  assert.equal(jobs[1].outputPagesCount, 3); // 2 pages + 1 explicit blank
});

test('resolveEffectiveColorMode respects global and per-file overrides', () => {
  assert.equal(resolveEffectiveColorMode('inherit', 'color'), 'color');
  assert.equal(resolveEffectiveColorMode(undefined, 'grayscale'), 'grayscale');
  assert.equal(resolveEffectiveColorMode('grayscale', 'color'), 'grayscale');
  assert.equal(resolveEffectiveColorMode('color', 'grayscale'), 'color');
});

test('buildPrintPlan starts binding seals on Page 2 right + Page 3 left and skips Page 1 cover & last page right edge', () => {
  const docs = [
    makeDoc({ id: 'd1', name: 'A.pdf', pageCount: 3 }),
    makeDoc({ id: 'd2', name: 'B.pdf', pageCount: 2 }),
  ];

  // 5 pages total -> Page 1 cover (none), seams at (2->3) and (4->5) = 2 seams
  const oddPlan = buildPrintPlan(docs, {
    ...DEFAULT_BATCH_OPTIONS,
    enableBindingSeal: true,
    bindingSealScope: 'batch',
  });

  assert.equal(oddPlan.sealSeamsCount, 2);

  const [p1, p2, p3, p4, p5] = oddPlan.entries;

  // Page 1 is cover: no seal on left or right
  assert.equal(p1.leftSeal, undefined);
  assert.equal(p1.rightSeal, undefined);

  // Seam 0: Page 2 right matches Page 3 left
  assert.equal(p2.leftSeal, undefined);
  assert.ok(p2.rightSeal && p3.leftSeal);
  assert.equal(p2.rightSeal.seamIndex, p3.leftSeal.seamIndex);
  assert.equal(p2.rightSeal.yRatio, p3.leftSeal.yRatio);
  assert.equal(p3.rightSeal, undefined);

  // Seam 1: Page 4 right matches Page 5 left at a staggered Y height; Page 5 right edge has no seal
  assert.equal(p4.leftSeal, undefined);
  assert.ok(p4.rightSeal && p5.leftSeal);
  assert.equal(p4.rightSeal.seamIndex, p5.leftSeal.seamIndex);
  assert.equal(p4.rightSeal.yRatio, p5.leftSeal.yRatio);
  assert.equal(p5.rightSeal, undefined);
  assert.notEqual(p2.rightSeal.yRatio, p4.rightSeal.yRatio);
  assert.ok(Math.abs(p2.rightSeal.yRatio - p4.rightSeal.yRatio) > 0.1);

  // Even total (6 pages): Page 6 right & left both unsealed (back cover), seams at (2->3) and (4->5)
  const evenDocs = [
    makeDoc({ id: 'd1', name: 'A.pdf', pageCount: 4 }),
    makeDoc({ id: 'd2', name: 'B.pdf', pageCount: 2 }),
  ];
  const evenPlan = buildPrintPlan(evenDocs, {
    ...DEFAULT_BATCH_OPTIONS,
    enableBindingSeal: true,
    bindingSealScope: 'batch',
  });
  assert.equal(evenPlan.sealSeamsCount, 2);
  assert.equal(evenPlan.entries[0].rightSeal, undefined);
  assert.equal(evenPlan.entries[5].leftSeal, undefined);
  assert.equal(evenPlan.entries[5].rightSeal, undefined);

  // per_doc scope: d1 (3 pages) gets 1 seam at (p2->p3); d2 (2 pages) gets 0 seams
  const perDocPlan = buildPrintPlan(docs, {
    ...DEFAULT_BATCH_OPTIONS,
    enableBindingSeal: true,
    bindingSealScope: 'per_doc',
  });
  assert.equal(perDocPlan.sealSeamsCount, 1);
  assert.equal(perDocPlan.entries[0].rightSeal, undefined); // d1 p1 cover
  assert.ok(perDocPlan.entries[1].rightSeal && perDocPlan.entries[2].leftSeal);
  assert.equal(perDocPlan.entries[2].rightSeal, undefined); // end of d1
  assert.equal(perDocPlan.entries[3].leftSeal, undefined); // start of d2
  assert.equal(perDocPlan.entries[3].rightSeal, undefined); // d2 only 2 pages
  assert.equal(perDocPlan.entries[4].rightSeal, undefined); // end of d2
});

test('buildPrintPlan tracks grayscale pages across global and per-file color overrides', () => {
  const docs = [
    makeDoc({ id: 'd1', name: 'ColorDoc.pdf', pageCount: 2, colorMode: 'color' }),
    makeDoc({ id: 'd2', name: 'InheritDoc.pdf', pageCount: 3, colorMode: 'inherit' }),
  ];

  const globalBwPlan = buildPrintPlan(docs, {
    ...DEFAULT_BATCH_OPTIONS,
    globalColorMode: 'grayscale',
  });
  assert.equal(globalBwPlan.grayscalePagesCount, 3);
  assert.equal(globalBwPlan.entries[0].colorMode, 'color');
  assert.equal(globalBwPlan.entries[2].colorMode, 'grayscale');
});

test('formatFileSize formats bytes, KB, and MB cleanly', () => {
  assert.equal(formatFileSize(512), '512 B');
  assert.equal(formatFileSize(2048), '2.0 KB');
  assert.equal(formatFileSize(3 * 1024 * 1024), '3.00 MB');
});

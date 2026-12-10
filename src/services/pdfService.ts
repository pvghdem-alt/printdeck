import { degrees, PageSizes, PDFDocument } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { BatchPrintOptions, ColorMode, PlannedPageEntry } from '../utils/batchEngine';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface InspectedPdf {
  pageCount: number;
  error?: string;
}

export async function inspectPdfBytes(bytes: Uint8Array): Promise<InspectedPdf> {
  try {
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: false });
    return { pageCount: doc.getPageCount() };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.toLowerCase().includes('encrypt')) {
      return { pageCount: 0, error: '此 PDF 已受密碼保護，無法於本機直接合併' };
    }
    return { pageCount: 0, error: '無法解析 PDF 檔案格式（可能已損毀）' };
  }
}

export async function renderPdfPageThumbnails(
  bytes: Uint8Array,
  maxPagesToRender = 60,
  targetWidth = 220,
  onPageRendered?: (pageNum: number, url: string) => void
): Promise<Map<number, string>> {
  const result = new Map<number, string>();
  let loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;
  try {
    loadingTask = pdfjsLib.getDocument({
      data: bytes.slice(),
      verbosity: 0,
    });
    const pdf = await loadingTask.promise;
    const count = Math.min(pdf.numPages, maxPagesToRender);

    for (let pageNum = 1; pageNum <= count; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const baseViewport = page.getViewport({ scale: 1 });
      const scale = targetWidth / Math.max(baseViewport.width, 1);
      const viewport = page.getViewport({ scale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({
          canvasContext: ctx,
          viewport,
          canvas,
        }).promise;
        const dataUrl = canvas.toDataURL('image/jpeg', 0.84);
        result.set(pageNum, dataUrl);
        onPageRendered?.(pageNum, dataUrl);
      }
      page.cleanup();
    }
    await pdf.cleanup();
  } catch {
    // Fallback handled gracefully by thumbnail component
  } finally {
    if (loadingTask) {
      try {
        await loadingTask.destroy();
      } catch {
        // Ignore cleanup errors
      }
    }
  }
  return result;
}

// Cache rendered seal halves by color mode so thumbnails & PDF compilation share the same crisp artwork
const sealCanvasCache = new Map<
  ColorMode,
  {
    leftPng: Uint8Array;
    rightPng: Uint8Array;
    leftDataUrl: string;
    rightDataUrl: string;
  }
>();

function drawArcText(
  ctx: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  centerY: number,
  radius: number,
  startAngle: number,
  endAngle: number,
  inward = false
) {
  const chars = Array.from(text);
  if (chars.length === 0) return;
  const step = chars.length > 1 ? (endAngle - startAngle) / (chars.length - 1) : 0;

  chars.forEach((ch, idx) => {
    const angle = startAngle + step * idx;
    ctx.save();
    ctx.translate(
      centerX + Math.cos(angle) * radius,
      centerY + Math.sin(angle) * radius
    );
    ctx.rotate(angle + (inward ? -Math.PI / 2 : Math.PI / 2));
    ctx.fillText(ch, 0, 0);
    ctx.restore();
  });
}

function buildMasterSealCanvas(colorMode: ColorMode): HTMLCanvasElement {
  const size = 360;
  const cx = size / 2;
  const cy = size / 2;
  const ink = colorMode === 'grayscale' ? '#262626' : '#C81E1E';

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, size, size);
  ctx.globalAlpha = 0.9;
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;

  // Outer thick ring
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(cx, cy, 158, 0, Math.PI * 2);
  ctx.stroke();

  // Inner thin ring
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, 142, 0, Math.PI * 2);
  ctx.stroke();

  // Upper arc hospital title: 屏東榮民總醫院
  ctx.font = '700 31px "Noto Sans TC", "Plus Jakarta Sans", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  drawArcText(
    ctx,
    '屏東榮民總醫院',
    cx,
    cy,
    112,
    -Math.PI * 0.84,
    -Math.PI * 0.16,
    false
  );

  // Lower arc seal label: 騎縫專用章
  ctx.font = '700 24px "Noto Sans TC", "Plus Jakarta Sans", serif';
  drawArcText(
    ctx,
    '騎縫專用章',
    cx,
    cy,
    112,
    Math.PI * 0.72,
    Math.PI * 0.28,
    true
  );

  // Center emblem box & cross-mark
  ctx.lineWidth = 2.5;
  ctx.strokeRect(cx - 58, cy - 30, 116, 60);

  ctx.font = '700 26px "Noto Sans TC", "Plus Jakarta Sans", serif';
  ctx.fillText('騎縫印鑑', cx, cy + 1);

  // Subtle horizontal divider ticks left & right
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - 126, cy);
  ctx.lineTo(cx - 68, cy);
  ctx.moveTo(cx + 68, cy);
  ctx.lineTo(cx + 126, cy);
  ctx.stroke();

  return canvas;
}

async function canvasHalfToPng(
  master: HTMLCanvasElement,
  side: 'left' | 'right'
): Promise<{ bytes: Uint8Array; dataUrl: string }> {
  const halfW = master.width / 2;
  const half = document.createElement('canvas');
  half.width = halfW;
  half.height = master.height;
  const ctx = half.getContext('2d')!;
  const sx = side === 'left' ? 0 : halfW;
  ctx.drawImage(master, sx, 0, halfW, master.height, 0, 0, halfW, master.height);

  const dataUrl = half.toDataURL('image/png');
  const blob: Blob = await new Promise((resolve) =>
    half.toBlob((b) => resolve(b!), 'image/png')
  );
  return { bytes: new Uint8Array(await blob.arrayBuffer()), dataUrl };
}

export async function getBindingSealHalves(colorMode: ColorMode) {
  const cached = sealCanvasCache.get(colorMode);
  if (cached) return cached;

  const master = buildMasterSealCanvas(colorMode);
  const [left, right] = await Promise.all([
    canvasHalfToPng(master, 'left'),
    canvasHalfToPng(master, 'right'),
  ]);

  const entry = {
    leftPng: left.bytes,
    rightPng: right.bytes,
    leftDataUrl: left.dataUrl,
    rightDataUrl: right.dataUrl,
  };
  sealCanvasCache.set(colorMode, entry);
  return entry;
}

async function renderSeparatorPng(entry: PlannedPageEntry): Promise<Uint8Array> {
  const width = 1240;
  const height = 1754;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const isMono = entry.colorMode === 'grayscale';
  const accent = isMono ? '#1E293B' : '#1D4ED8';

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 3;
  ctx.strokeRect(72, 72, width - 144, height - 144);

  ctx.fillStyle = accent;
  ctx.fillRect(72, 72, width - 144, 16);

  ctx.fillStyle = '#64748B';
  ctx.font = '600 28px "Plus Jakarta Sans", "Noto Sans TC", sans-serif';
  ctx.fillText('PRINTDECK · BATCH SEPARATOR SHEET', 132, 200);

  const orderNum = String(entry.separatorMeta?.docOrder ?? 1).padStart(2, '0');
  ctx.fillStyle = accent;
  ctx.font = '700 132px "JetBrains Mono", monospace';
  ctx.fillText(`#${orderNum}`, 132, 370);

  ctx.fillStyle = '#0F172A';
  ctx.font = '700 48px "Noto Sans TC", "Plus Jakarta Sans", sans-serif';
  const name = entry.docName;
  const maxLineWidth = width - 264;
  let line = '';
  let y = 490;
  for (const ch of name) {
    const testLine = line + ch;
    if (ctx.measureText(testLine).width > maxLineWidth && line.length > 0) {
      ctx.fillText(line, 132, y);
      line = ch;
      y += 66;
    } else {
      line = testLine;
    }
  }
  if (line) ctx.fillText(line, 132, y);

  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(132, y + 60);
  ctx.lineTo(width - 132, y + 60);
  ctx.stroke();

  const infoY = y + 140;
  ctx.fillStyle = '#475569';
  ctx.font = '500 32px "Noto Sans TC", "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    `選取列印頁數：${entry.separatorMeta?.selectedPagesCount ?? 0} 頁`,
    132,
    infoY
  );
  ctx.fillText(
    `本份複印份數：第 ${entry.copyIndex} 份 / 共 ${entry.totalCopies} 份`,
    132,
    infoY + 58
  );

  ctx.fillStyle = '#94A3B8';
  ctx.font = '400 24px "Noto Sans TC", sans-serif';
  ctx.fillText('此頁為批次列印自動插入之文件分隔頁，可於分類後移除。', 132, height - 130);

  const blob: Blob = await new Promise((resolve) =>
    canvas.toBlob((b) => resolve(b!), 'image/png')
  );
  return new Uint8Array(await blob.arrayBuffer());
}

async function renderPageToGrayscaleJpeg(
  pdfjsDoc: pdfjsLib.PDFDocumentProxy,
  pageNum: number,
  extraRotation: number,
  targetWidth = 1240
): Promise<{ bytes: Uint8Array; widthPt: number; heightPt: number }> {
  const page = await pdfjsDoc.getPage(pageNum);
  const baseRotation = (page.rotate + extraRotation) % 360;
  const baseViewport = page.getViewport({ scale: 1, rotation: baseRotation });
  const scale = targetWidth / Math.max(baseViewport.width, 1);
  const viewport = page.getViewport({ scale, rotation: baseRotation });

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({ canvasContext: ctx, viewport, canvas }).promise;

  // Luminance grayscale conversion on pixel data
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = imgData.data;
  for (let i = 0; i < data.length; i += 4) {
    const lum = Math.round(
      0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]
    );
    data[i] = lum;
    data[i + 1] = lum;
    data[i + 2] = lum;
  }
  ctx.putImageData(imgData, 0, 0);
  page.cleanup();

  const blob: Blob = await new Promise((resolve) =>
    canvas.toBlob((b) => resolve(b!), 'image/jpeg', 0.88)
  );
  return {
    bytes: new Uint8Array(await blob.arrayBuffer()),
    widthPt: baseViewport.width,
    heightPt: baseViewport.height,
  };
}

export async function compileBatchPdf(
  entries: PlannedPageEntry[],
  buffersMap: Map<string, Uint8Array>,
  options: BatchPrintOptions
): Promise<Uint8Array> {
  const outDoc = await PDFDocument.create();
  const loadedSourceDocs = new Map<string, PDFDocument>();
  const loadedPdfjsDocs = new Map<
    string,
    { task: pdfjsLib.PDFDocumentLoadingTask; doc: pdfjsLib.PDFDocumentProxy }
  >();

  // Pre-embed seal halves for color & grayscale only if needed
  const sealImagesCache = new Map<
    ColorMode,
    {
      left: Awaited<ReturnType<PDFDocument['embedPng']>>;
      right: Awaited<ReturnType<PDFDocument['embedPng']>>;
    }
  >();

  const ensureSealImages = async (mode: ColorMode) => {
    const existing = sealImagesCache.get(mode);
    if (existing) return existing;
    const halves = await getBindingSealHalves(mode);
    const left = await outDoc.embedPng(halves.leftPng);
    const right = await outDoc.embedPng(halves.rightPng);
    const pair = { left, right };
    sealImagesCache.set(mode, pair);
    return pair;
  };

  const targetPageSize =
    options.paperSize === 'Letter' ? PageSizes.Letter : PageSizes.A4;

  const activeEntries = entries.filter((e) => !e.excluded);

  try {
    for (const entry of activeEntries) {
      if (entry.type === 'blank_pad') {
        outDoc.addPage(targetPageSize);
        continue;
      }

      if (entry.type === 'separator') {
        const pngBytes = await renderSeparatorPng(entry);
        const pngImage = await outDoc.embedPng(pngBytes);
        const page = outDoc.addPage(targetPageSize);
        const { width, height } = page.getSize();
        page.drawImage(pngImage, { x: 0, y: 0, width, height });
        continue;
      }

      // pdf_page
      const raw = buffersMap.get(entry.docId);
      if (!raw) continue;

      let outPage;

      if (entry.colorMode === 'grayscale') {
        let jsBundle = loadedPdfjsDocs.get(entry.docId);
        if (!jsBundle) {
          const task = pdfjsLib.getDocument({ data: raw.slice(), verbosity: 0 });
          const doc = await task.promise;
          jsBundle = { task, doc };
          loadedPdfjsDocs.set(entry.docId, jsBundle);
        }

        const gray = await renderPageToGrayscaleJpeg(
          jsBundle.doc,
          entry.pageNumber,
          entry.rotation
        );
        const jpgImg = await outDoc.embedJpg(gray.bytes);

        if (options.paperSize === 'auto') {
          outPage = outDoc.addPage([gray.widthPt, gray.heightPt]);
          outPage.drawImage(jpgImg, {
            x: 0,
            y: 0,
            width: gray.widthPt,
            height: gray.heightPt,
          });
        } else {
          outPage = outDoc.addPage(targetPageSize);
          const destW = outPage.getWidth();
          const destH = outPage.getHeight();
          const scale = Math.min(destW / gray.widthPt, destH / gray.heightPt);
          const drawW = gray.widthPt * scale;
          const drawH = gray.heightPt * scale;
          outPage.drawImage(jpgImg, {
            x: (destW - drawW) / 2,
            y: (destH - drawH) / 2,
            width: drawW,
            height: drawH,
          });
        }
      } else {
        let srcDoc = loadedSourceDocs.get(entry.docId);
        if (!srcDoc) {
          srcDoc = await PDFDocument.load(raw, { ignoreEncryption: false });
          loadedSourceDocs.set(entry.docId, srcDoc);
        }

        const pageIdx = entry.pageNumber - 1;
        if (pageIdx < 0 || pageIdx >= srcDoc.getPageCount()) continue;

        if (options.paperSize === 'auto' && entry.rotation === 0 && !entry.leftSeal && !entry.rightSeal) {
          const [copiedPage] = await outDoc.copyPages(srcDoc, [pageIdx]);
          outPage = outDoc.addPage(copiedPage);
        } else if (options.paperSize === 'auto' && !entry.leftSeal && !entry.rightSeal) {
          const [copiedPage] = await outDoc.copyPages(srcDoc, [pageIdx]);
          const currentAngle = copiedPage.getRotation().angle;
          copiedPage.setRotation(degrees((currentAngle + entry.rotation) % 360));
          outPage = outDoc.addPage(copiedPage);
        } else {
          // Embed onto upright normalized page so seals always sit on exact visual left/right edges
          const srcPage = srcDoc.getPage(pageIdx);
          const totalRot = (srcPage.getRotation().angle + entry.rotation) % 360;
          const [embeddedPage] = await outDoc.embedPages([srcPage]);
          const isRotatedOdd = totalRot === 90 || totalRot === 270;
          const visualW = isRotatedOdd ? embeddedPage.height : embeddedPage.width;
          const visualH = isRotatedOdd ? embeddedPage.width : embeddedPage.height;

          const destSize: [number, number] =
            options.paperSize === 'auto' ? [visualW, visualH] : targetPageSize;
          outPage = outDoc.addPage(destSize);
          const destW = outPage.getWidth();
          const destH = outPage.getHeight();
          const scale = Math.min(destW / visualW, destH / visualH);
          const drawW = embeddedPage.width * scale;
          const drawH = embeddedPage.height * scale;

          let x = (destW - drawW) / 2;
          let y = (destH - drawH) / 2;
          if (totalRot === 90) {
            x = destW / 2 + drawH / 2;
            y = destH / 2 - drawW / 2;
          } else if (totalRot === 180) {
            x = destW / 2 + drawW / 2;
            y = destH / 2 + drawH / 2;
          } else if (totalRot === 270) {
            x = destW / 2 - drawH / 2;
            y = destH / 2 + drawW / 2;
          }

          outPage.drawPage(embeddedPage, {
            x,
            y,
            width: drawW,
            height: drawH,
            rotate: degrees(totalRot),
          });
        }
      }

      // Stamp Pingtung Veterans General Hospital binding seal halves onto left/right edges
      if (outPage && (entry.leftSeal || entry.rightSeal)) {
        const sealImgs = await ensureSealImages(entry.colorMode);
        const { width: pageW, height: pageH } = outPage.getSize();
        const sealDiameter = Math.min(82, Math.max(58, pageW * 0.135));
        const halfWidth = sealDiameter / 2;

        if (entry.rightSeal) {
          const centerY = pageH * (1 - entry.rightSeal.yRatio);
          outPage.drawImage(sealImgs.left, {
            x: pageW - halfWidth,
            y: centerY - halfWidth,
            width: halfWidth,
            height: sealDiameter,
          });
        }

        if (entry.leftSeal) {
          const centerY = pageH * (1 - entry.leftSeal.yRatio);
          outPage.drawImage(sealImgs.right, {
            x: 0,
            y: centerY - halfWidth,
            width: halfWidth,
            height: sealDiameter,
          });
        }
      }
    }
  } finally {
    for (const bundle of loadedPdfjsDocs.values()) {
      try {
        await bundle.doc.cleanup();
        await bundle.task.destroy();
      } catch {
        // Ignore cleanup errors
      }
    }
  }

  return outDoc.save();
}

interface SampleDocBlueprint {
  name: string;
  accent: string;
  category: string;
  lastModifiedOffsetDays: number;
  pages: Array<{ title: string; subtitle: string; rows: string[] }>;
}

const SAMPLE_BLUEPRINTS: SampleDocBlueprint[] = [
  {
    name: '01_合約條款摘要.pdf',
    accent: '#1D4ED8',
    category: '法務簽核文件',
    lastModifiedOffsetDays: 1,
    pages: [
      {
        title: '採購合約重點條款摘要',
        subtitle: '第一頁 · 專案甲乙雙方權責與付款期程',
        rows: [
          '1. 標的名稱：企業級檔案歸檔與批次列印系統授權',
          '2. 履約期間：2026 年 12 月 1 日至 2027 年 11 月 30 日',
          '3. 驗收方式：交付原始檔案清單與雙面裝訂紙本備查',
          '4. 保密義務：所有PDF文件僅限於本機端處理，不得外流',
        ],
      },
      {
        title: '附件一 · 交付時程與違約條款',
        subtitle: '第二頁 · 里程碑檢核表',
        rows: [
          '階段 A：需求確認與印表機驅動相容性驗證',
          '階段 B：批次排序與自動補空白頁邏輯驗證',
          '階段 C：紙本樣張簽核歸檔（需列印一式兩份）',
        ],
      },
      {
        title: '用印與簽署確認頁',
        subtitle: '第三頁 · 雙面列印建議於此頁後自動補白',
        rows: [
          '甲方代表人簽章欄位：____________________________',
          '乙方代表人簽章欄位：____________________________',
          '簽署日期：2026 年 ____ 月 ____ 日',
        ],
      },
    ],
  },
  {
    name: '02_報價明細表_Q4.pdf',
    accent: '#0F766E',
    category: '財務請款單據',
    lastModifiedOffsetDays: 3,
    pages: [
      {
        title: '2026 Q4 設備與耗材報價單',
        subtitle: '第一頁 · 明細項目列表',
        rows: [
          '項目 01：A4 高白度雙面列印專用紙（5000 張/箱） — NT$ 1,450',
          '項目 02：原廠高容量黑色碳粉匣（12,000 頁） — NT$ 4,800',
          '項目 03：檔案裝訂孔夾與索引分隔頁組 — NT$ 620',
          '未稅合計：NT$ 6,870 / 含稅總計：NT$ 7,214',
        ],
      },
      {
        title: '匯款帳戶與發票開立說明',
        subtitle: '第二頁 · 財務核銷注意事項',
        rows: [
          '請於驗收完成後 15 個工作天內完成撥款作業',
          '統一發票抬頭與統編請隨本表一併裝訂送交出納組',
        ],
      },
    ],
  },
  {
    name: '10_驗收簽收單.pdf',
    accent: '#B45309',
    category: '行政歸檔表單',
    lastModifiedOffsetDays: 0,
    pages: [
      {
        title: '批次文件交付驗收簽收單',
        subtitle: '單頁文件 · 適合測試檔名自然排序 (10 排於 03 之後)',
        rows: [
          '交付清單核對：合約條款摘要、Q4報價單、系統操作手冊',
          '紙張規格：A4 雙面長邊翻頁 / 自動分份裝訂',
          '驗收人員確認：________________  日期：2026/12/09',
        ],
      },
    ],
  },
  {
    name: '03_系統操作手冊.pdf',
    accent: '#4338CA',
    category: '內部標準作業程序',
    lastModifiedOffsetDays: 5,
    pages: [
      {
        title: 'PrintDeck 批次列印標準作業手冊',
        subtitle: '第 1 頁 · 快速匯入與自然排序',
        rows: [
          '步驟 1：將資料夾內的 PDF 拖曳至工作台佇列區',
          '步驟 2：選取「檔名自然排序 A→Z」，自動修正 2 與 10 順序',
        ],
      },
      {
        title: '第 2 頁 · 個別文件頁碼與份數設定',
        subtitle: '支援範圍如 1-3, 5 或 odd / even',
        rows: [
          '可針對每份文件單獨設定頁碼範圍與複印份數',
          '若需倒序出紙，請勾選文件右側之「頁面倒序」按鈕',
        ],
      },
      {
        title: '第 3 頁 · 雙面列印防串頁保護',
        subtitle: '解決奇數頁文件導致下份封面印在背面的問題',
        rows: [
          '啟用「遇奇數頁自動補空白頁」後，系統會自動計算偶數對齊',
          '您可於「頁面順序」分頁實際預覽每一張插入的空白補頁',
        ],
      },
      {
        title: '第 4 頁 · 頁面微調與一鍵合併列印',
        subtitle: '附錄 · 常見問題排查',
        rows: [
          '所有運算皆在瀏覽器記憶體完成，無資料外洩疑慮',
          '點擊「編譯並預覽列印」即可透過單一列印視窗送出整批工作',
        ],
      },
    ],
  },
];

async function renderSamplePagePng(
  blueprint: SampleDocBlueprint,
  pageIndex: number,
  totalPages: number
): Promise<Uint8Array> {
  const pageData = blueprint.pages[pageIndex];
  const width = 992;
  const height = 1403;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = blueprint.accent;
  ctx.fillRect(64, 64, width - 128, 10);

  ctx.fillStyle = '#64748B';
  ctx.font = '600 22px "Noto Sans TC", "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`${blueprint.category}  ·  ${blueprint.name}`, 64, 126);

  ctx.fillStyle = '#0F172A';
  ctx.font = '700 40px "Noto Sans TC", "Plus Jakarta Sans", sans-serif';
  ctx.fillText(pageData.title, 64, 198);

  ctx.fillStyle = '#475569';
  ctx.font = '500 24px "Noto Sans TC", "Plus Jakarta Sans", sans-serif';
  ctx.fillText(pageData.subtitle, 64, 246);

  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(64, 282);
  ctx.lineTo(width - 64, 282);
  ctx.stroke();

  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(64, 326, width - 128, 520);
  ctx.strokeStyle = '#E2E8F0';
  ctx.strokeRect(64, 326, width - 128, 520);

  ctx.fillStyle = '#1E293B';
  ctx.font = '400 25px "Noto Sans TC", "Plus Jakarta Sans", sans-serif';
  pageData.rows.forEach((row, idx) => {
    ctx.fillText(row, 96, 396 + idx * 82);
  });

  ctx.fillStyle = '#94A3B8';
  ctx.font = '500 20px "JetBrains Mono", monospace';
  ctx.fillText(
    `PAGE ${pageIndex + 1} / ${totalPages}`,
    width - 210,
    height - 72
  );
  ctx.fillText('SAMPLE LOCAL PDF DOCUMENT', 64, height - 72);

  const blob: Blob = await new Promise((resolve) =>
    canvas.toBlob((b) => resolve(b!), 'image/jpeg', 0.9)
  );
  return new Uint8Array(await blob.arrayBuffer());
}

export async function createSamplePdfFiles(): Promise<
  Array<{
    name: string;
    bytes: Uint8Array;
    lastModified: number;
    pageCount: number;
  }>
> {
  const now = Date.now();
  const created: Array<{
    name: string;
    bytes: Uint8Array;
    lastModified: number;
    pageCount: number;
  }> = [];

  for (const bp of SAMPLE_BLUEPRINTS) {
    const pdf = await PDFDocument.create();
    for (let i = 0; i < bp.pages.length; i++) {
      const jpgBytes = await renderSamplePagePng(bp, i, bp.pages.length);
      const img = await pdf.embedJpg(jpgBytes);
      const page = pdf.addPage(PageSizes.A4);
      const { width, height } = page.getSize();
      page.drawImage(img, { x: 0, y: 0, width, height });
    }
    const bytes = await pdf.save();
    created.push({
      name: bp.name,
      bytes,
      lastModified: now - bp.lastModifiedOffsetDays * 86400_000,
      pageCount: bp.pages.length,
    });
  }

  return created;
}

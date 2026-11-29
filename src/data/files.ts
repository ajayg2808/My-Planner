import type { jsPDF } from 'jspdf';
import { todayISO } from '../domain/date';

export function buildExportFilename(type: string, extension: string): string {
  return `my-planner-${type}-${todayISO().split('-').reverse().join('-')}.${extension}`;
}

export function getWebsiteUrl(href = window.location.href): string {
  const url = new URL(href);
  url.search = '';
  url.hash = '';
  return url.href;
}

export function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadText(filename: string, text: string, mime: string): void {
  downloadBlob(filename, new Blob([text], { type: `${mime};charset=utf-8` }));
}

export function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the file.'));
    reader.readAsText(file);
  });
}

function wrapCanvasText(context: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.replace(/\r\n?/g, '\n').split('\n')) {
    let current = '';
    for (const character of paragraph) {
      if (context.measureText(current + character).width > width) {
        const space = current.lastIndexOf(' ');
        lines.push(space > 0 ? current.slice(0, space) : current);
        current = space > 0 ? current.slice(space + 1) : '';
      }
      current += character;
    }
    lines.push(current);
  }
  return lines;
}

async function renderExportHeader(width: number, title: string, websiteUrl: string) {
  const logo = new Image();
  await new Promise<void>((resolve, reject) => {
    logo.onload = () => resolve();
    logo.onerror = () => reject(new Error('Could not load the My Planner logo. Reload the page and try exporting again.'));
    logo.src = `${import.meta.env.BASE_URL}my-planner.svg`;
  });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(width * 2);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not create the export header canvas.');
  context.font = '10px sans-serif';
  const linkLines = wrapCanvasText(context, websiteUrl, width - 48);
  const link = {
    x: 48, y: 24,
    width: Math.max(...linkLines.map((line) => context.measureText(line).width)),
    height: linkLines.length * 14,
  };
  context.font = 'bold 12px sans-serif';
  const titleLines = wrapCanvasText(context, title, width);
  const titleY = Math.max(40, link.y + link.height) + 14;
  const height = titleY + titleLines.length * 18 + 12;
  canvas.height = Math.ceil(height * 2);
  context.scale(2, 2);
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, width, height);
  context.textBaseline = 'top';
  context.drawImage(logo, 0, 0, 36, 36);
  context.fillStyle = '#173879';
  context.font = 'bold 18px sans-serif';
  context.fillText('My Planner', 48, 0);
  context.fillStyle = '#1d4ed8';
  context.font = '10px sans-serif';
  linkLines.forEach((line, index) => context.fillText(line, link.x, link.y + index * 14));
  context.fillStyle = '#16191f';
  context.font = 'bold 12px sans-serif';
  titleLines.forEach((line, index) => context.fillText(line, 0, titleY + index * 18));
  context.fillStyle = '#dbe3ed';
  context.fillRect(0, height - 1, width, 1);
  return { canvas, width, height, link };
}

function addPdfHeader(
  pdf: jsPDF, header: Awaited<ReturnType<typeof renderExportHeader>>,
  margin: number, websiteUrl: string,
): void {
  pdf.addImage(header.canvas, 'PNG', margin, margin, header.width, header.height);
  pdf.link(margin + header.link.x, margin + header.link.y, header.link.width, header.link.height, { url: websiteUrl });
}

/** html2canvas and jsPDF are heavy, so they are only pulled in on demand (FR-8). */
export async function exportElementAsImage(
  element: HTMLElement, filename: string, title: string, websiteUrl: string,
): Promise<void> {
  const { default: html2canvas } = await import('html2canvas');
  const scale = Math.min(window.devicePixelRatio || 1, 2);
  const canvas = await html2canvas(element, {
    backgroundColor: getComputedStyle(document.body).backgroundColor || '#ffffff',
    scale,
    useCORS: true,
  });
  const margin = 24;
  const header = await renderExportHeader(canvas.width / scale - margin * 2, title, websiteUrl);
  const output = document.createElement('canvas');
  output.width = canvas.width;
  output.height = Math.ceil(canvas.height + (header.height + margin * 3) * scale);
  const context = output.getContext('2d');
  if (!context) throw new Error('Could not create the year-grid image canvas.');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, output.width, output.height);
  context.drawImage(header.canvas, margin * scale, margin * scale, header.width * scale, header.height * scale);
  context.drawImage(canvas, 0, (header.height + margin * 2) * scale);
  const blob = await new Promise<Blob | null>((resolve) => output.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Could not create the year-grid image.');
  downloadBlob(filename, blob);
}

export async function exportElementAsPdf(
  element: HTMLElement, filename: string, title: string, websiteUrl: string,
): Promise<void> {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
    import('html2canvas'),
    import('jspdf'),
  ]);
  const canvas = await html2canvas(element, {
    backgroundColor: '#ffffff',
    scale: 2,
    useCORS: true,
  });
  const image = canvas.toDataURL('image/png');
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 24;
  const header = await renderExportHeader(pageWidth - margin * 2, title, websiteUrl);
  const contentY = margin + header.height + 16;
  const scale = Math.min((pageWidth - margin * 2) / canvas.width, (pageHeight - contentY - margin) / canvas.height);

  pdf.setProperties({ title: `My Planner | ${title}`, subject: websiteUrl, creator: 'My Planner' });
  addPdfHeader(pdf, header, margin, websiteUrl);
  pdf.addImage(image, 'PNG', margin, contentY, canvas.width * scale, canvas.height * scale);
  pdf.save(filename);
}

/** Render paginated text with browser fonts so names and notes retain Unicode characters. */
export async function exportReportAsPdf(
  sections: { title: string; rows: string[] }[],
  filename: string,
  title: string,
  websiteUrl: string,
): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ unit: 'pt', format: 'a4', compress: true });
  const width = pdf.internal.pageSize.getWidth();
  const height = pdf.internal.pageSize.getHeight();
  const margin = 32;
  const lineHeight = 17;
  const header = await renderExportHeader(width - margin * 2, title, websiteUrl);
  let contentTop = margin + header.height + 16;
  pdf.setProperties({ title: `My Planner | ${title}`, subject: websiteUrl, creator: 'My Planner' });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(width * 2);
  canvas.height = Math.ceil(height * 2);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not create the PDF report canvas.');
  context.scale(2, 2);
  context.textBaseline = 'top';
  let y = contentTop;
  let page = 0;

  const clear = () => {
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    context.fillStyle = '#16191f';
    y = contentTop;
  };
  const finishPage = () => {
    context.save();
    context.font = '10px sans-serif';
    context.fillText(`My Planner | Page ${page + 1}`, margin, height - margin + 5);
    context.restore();
    if (page > 0) pdf.addPage();
    pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, width, height);
    if (page === 0) addPdfHeader(pdf, header, margin, websiteUrl);
    page++;
    contentTop = margin;
    clear();
  };
  const line = (text: string) => {
    if (y + lineHeight > height - margin) {
      if (!text) return;
      finishPage();
    }
    context.fillText(text, margin, y);
    y += lineHeight;
  };
  const write = (text: string, bold = false) => {
    context.font = `${bold ? 'bold ' : ''}12px sans-serif`;
    wrapCanvasText(context, text, width - margin * 2).forEach(line);
  };

  clear();
  for (const section of sections) {
    if (y + lineHeight * 3 > height - margin) finishPage();
    write(section.title, true);
    if (section.rows.length === 0) write('No records.');
    section.rows.forEach((row, index) => {
      write(`${index + 1}. ${row}`);
      line('');
    });
  }
  if (y > contentTop || page === 0) finishPage();
  pdf.save(filename);
}

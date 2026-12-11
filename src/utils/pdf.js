import { compactResumeLayout, makeResumeLatex, resumeDocumentData, resumeLayout } from './resume-latex.js';

const LIBERATION_SERIF = {
  normal: 'LiberationSerif-Regular.ttf',
  bold: 'LiberationSerif-Bold.ttf',
  italics: 'LiberationSerif-Italic.ttf',
  bolditalics: 'LiberationSerif-BoldItalic.ttf',
};

let localFontsPromise;
function localFontData() {
  if (!localFontsPromise) {
    localFontsPromise = Promise.all(Object.values(LIBERATION_SERIF).map(async filename => {
      // Resolve only fixed packaged assets, never a URL taken from a résumé.
      const path = 'fonts/' + filename;
      const url = globalThis.chrome?.runtime?.getURL?.(path) ?? new URL('/' + path, globalThis.location.href).href;
      const response = await fetch(url);
      if (!response.ok) throw new Error('The résumé PDF fonts are missing. Reinstall the extension.');
      return [filename, new Uint8Array(await response.arrayBuffer())];
    })).then(entries => Object.fromEntries(entries)).catch(error => {
      localFontsPromise = undefined;
      throw error;
    });
  }
  return localFontsPromise;
}

const linked = (text, href) => href ? { text, link: href, color: resumeLayout.linkColor } : { text };
const contactLine = (row) => row.flatMap((item, index) => [
  ...(index ? [{ text: '  |  ' }] : []), linked(item.label, item.href),
]);

export function makeResumePdfDefinition(resume, { layout = resumeLayout, extraBottom = 0 } = {}) {
  const data = resumeDocumentData(resume);
  const l = layout;
  const compact = l === compactResumeLayout;
  const headings = [{ text: data.name, alignment: 'center', bold: true, fontSize: l.name, margin: [0, 0, 0, compact ? 3 : 4.2] }];
  if (data.headline) headings.push({ text: data.headline.toUpperCase(), alignment: 'center', bold: true, fontSize: l.headline, margin: [0, 0, 0, compact ? 2 : 3.1] });
  for (const row of data.contactRows) headings.push({ text: contactLine(row), alignment: 'center', fontSize: l.contact, margin: [0, 0, 0, compact ? 1.2 : 2.4] });

  const content = [{ stack: headings, unbreakable: true, margin: [0, 0, 0, 1] }];
  for (const section of data.sections) {
    content.push({
      stack: [
        { text: section.title, bold: true, fontSize: l.section, margin: [0, 0, 0, 2] },
        { canvas: [{ type: 'line', x1: 0, y1: 0, x2: l.pageWidth - 2 * l.side, y2: 0, lineWidth: l.rule, lineColor: l.ruleColor }], margin: [0, 0, 0, compact ? 2.5 : 4] },
      ],
      headlineLevel: 1,
      unbreakable: true,
      margin: [0, compact ? 5 : 8, 0, 0],
    });
    section.entries.forEach((entry, index) => {
      const top = index ? (compact ? 2 : 4) : 0;
      const title = { ...linked(entry.title, entry.href), bold: true };
      const inlineDetail = ['Technical Skills', 'Education', 'Certifications'].includes(section.title) || (compact && section.title === 'Projects');
      if (inlineDetail && entry.title && entry.detail) {
        content.push({ text: [title, { text: (section.title === 'Technical Skills' ? ' ' : '  |  ') + entry.detail, ...(section.title === 'Projects' ? { italics: true, fontSize: l.stack } : {}) }], margin: [0, top, 0, 0] });
      } else {
        const stack = [];
        if (entry.title) stack.push({ text: [title], margin: [0, 0, 0, 0.6] });
        if (entry.detail) {
          const projectStack = section.title === 'Projects' && entry.title;
          stack.push({ text: entry.detail, italics: Boolean(projectStack), ...(projectStack ? { fontSize: l.stack } : {}) });
        }
        if (stack.length) content.push({ stack, margin: [0, top, 0, 0], headlineLevel: entry.bullets.length ? 2 : undefined });
      }
      for (const [bulletIndex, text] of entry.bullets.entries()) {
        // Linear paragraphs, not columns: allow ordinary line/page wrapping.
        // Keep the marker and all copy in one text node.
        const gap = compact ? 0.7 : 1.4;
        const above = bulletIndex === 0 && !entry.title && !entry.detail ? top + gap : gap;
        content.push({ text: '- ' + text, margin: [8, above, 0, 0] });
      }
    });
  }

  return {
    info: { title: data.name + ' - Resume', author: data.name },
    pageSize: 'A4', pageOrientation: 'portrait',
    pageMargins: [l.side, l.top, l.side, l.bottom + extraBottom],
    defaultStyle: { font: 'LiberationSerif', fontSize: l.body, lineHeight: l.pdfLineHeight, color: '#000000' },
    content,
    pageBreakBefore: (current, following) => Boolean(current.headlineLevel) && !following.length,
  };
}

export async function makeResumePdf(resume, { fontVfs, layout, extraBottom } = {}) {
  const definition = makeResumePdfDefinition(resume, { layout, extraBottom });
  const [pdfModule, vfs] = await Promise.all([
    import('pdfmake/build/pdfmake.js'),
    fontVfs ?? localFontData(),
  ]);
  const pdfMake = pdfModule.default ?? pdfModule;
  return pdfMake.createPdf(definition, undefined, { LiberationSerif: { ...LIBERATION_SERIF } }, vfs);
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  try {
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
}

// pdfmake's pinned 0.2 renderer exposes the laid-out pages on its PDFKit
// stream. Check the rendered document, not a guess based on word count.
function measuredDocument(pdf) {
  const stream = pdf.getStream();
  const pages = stream._pdfMakePages;
  if (!Array.isArray(pages)) {
    stream.end();
    throw new Error('Could not verify the résumé page count.');
  }
  return { stream, pageCount: pages.length };
}

function omitLastExtraBullet(resume, minimum) {
  for (const sectionName of ['Projects', 'Experience']) {
    const section = resume.sections.find(s => s.title === sectionName || (sectionName === 'Projects' && s.title === 'Selected Projects'));
    const entry = section?.entries.reduceRight((best, item) => item.bullets.length > Math.max(best?.bullets.length ?? minimum, minimum) ? item : best, null);
    if (entry) {
      entry.bullets.pop();
      return true;
    }
  }
  return false;
}

export async function fitOnePageResume(resume, { fontVfs, latex = false } = {}) {
  const fitted = {
    ...resume,
    sections: resume.sections.map(section => ({
      ...section, entries: section.entries.map(entry => ({ ...entry, bullets: [...entry.bullets] })),
    })),
  };
  let omitted = 0;
  // Keep fonts at or above 11 pt. Try spacing and margins before shortening.
  // TeX can wrap a few lines differently; reserve space for that renderer.
  const extraBottom = latex ? 8 : 0;
  const attempt = async layout => {
    const pdf = await makeResumePdf(fitted, { fontVfs, layout, extraBottom });
    return measuredDocument(pdf);
  };
  const finish = (layout, stream) => ({ resume: fitted, layout, omitted, stream });
  for (const layout of [resumeLayout, compactResumeLayout]) {
    const { pageCount, stream } = await attempt(layout);
    if (pageCount === 1) return finish(layout, stream);
    stream.end();
  }
  // Bound the work for exceptionally large imported resumes. Preserve each
  // role/project, its first achievement, and all contact and section fields.
  for (const keep of [3, 2]) {
    let trimmed = false;
    for (const section of fitted.sections) {
      if (!['Projects', 'Selected Projects', 'Experience'].includes(section.title)) continue;
      for (const entry of section.entries) {
        if (entry.bullets.length <= keep) continue;
        omitted += entry.bullets.length - keep;
        entry.bullets.length = keep;
        trimmed = true;
      }
    }
    if (trimmed) {
      const { pageCount, stream } = await attempt(compactResumeLayout);
      if (pageCount === 1) return finish(compactResumeLayout, stream);
      stream.end();
    }
  }
  while (omitted < 24 && omitLastExtraBullet(fitted, 1)) {
    omitted++;
    const { pageCount, stream } = await attempt(compactResumeLayout);
    if (pageCount === 1) return finish(compactResumeLayout, stream);
    stream.end();
  }
  throw new Error('This résumé is too long for one readable page. Shorten the bullets in the review panel and export again.');
}

export function collectPdf(stream) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    stream.on('data', chunk => chunks.push(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(new Blob(chunks, { type: 'application/pdf' })));
    stream.end();
  });
}

export async function exportResumeToPdf(resume, filename = 'ai-presume-resume.pdf') {
  const result = await fitOnePageResume(resume);
  downloadBlob(await collectPdf(result.stream), filename);
  return result;
}

export async function exportResumeToLatex(resume, filename = 'ai-presume-resume.tex') {
  const result = await fitOnePageResume(resume, { latex: true });
  result.stream.end();
  downloadBlob(new Blob([makeResumeLatex(result.resume, { layout: result.layout })], { type: 'application/x-tex;charset=utf-8' }), filename);
  return result;
}

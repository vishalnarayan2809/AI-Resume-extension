// Readable A4, one-column typography shared by the PDF and LaTeX exporters.
export const resumeLayout = Object.freeze({
  pageWidth: 595.28, side: 44, top: 39, bottom: 43,
  name: 23, headline: 11.25, contact: 10.5, section: 13, body: 11.25, stack: 10.75,
  leading: 14.5, pdfLineHeight: 1.17, rule: 0.45, ruleColor: '#555555', linkColor: '#1456a0',
});

export const compactResumeLayout = Object.freeze({
  ...resumeLayout, side: 33, top: 29, bottom: 29,
  name: 22, headline: 11, contact: 10, section: 12.5, body: 11, stack: 10.5,
  leading: 13.3, pdfLineHeight: 1.13,
});

const SECTION_NAMES = {
  summary: 'Summary', experience: 'Experience', projects: 'Projects',
  'selected projects': 'Projects', skills: 'Technical Skills',
  'technical skills': 'Technical Skills', education: 'Education', certifications: 'Certifications',
};
const SECTION_ORDER = Object.values(SECTION_NAMES).filter((v, i, a) => a.indexOf(v) === i);
// Imported PDFs and model text can include special dash and space glyphs
// whose advances render incorrectly in some PDF viewers. Normalize only
// these formatting characters; don't transliterate people's names.
const NUL = String.fromCharCode(0);
const missingCompoundGlyph = new RegExp('(?<=[\\p{L}\\p{N}])' + NUL + '(?=[\\p{L}\\p{N}])', 'gu');
export function repairExtractedDashes(value) {
  return value.replace(missingCompoundGlyph, '-').replaceAll(NUL, '');
}

const inline = (value) => typeof value === 'string' ? repairExtractedDashes(value)
  .replace(/[\u00ad\u2060\ufeff]/gu, '')
  .replace(/[\u2010-\u2015\u2212]/gu, '-')
  .replace(/[\s\u200b]+/gu, ' ').trim() : '';

export function safeResumeUrl(value) {
  if (typeof value !== 'string' || !value || /\s/u.test(value)) return '';
  try {
    const url = new URL(value);
    if (!['https:', 'http:', 'mailto:', 'tel:'].includes(url.protocol)) return '';
    if (url.username || url.password) return '';
    return url.href;
  } catch {
    return '';
  }
}

export function resumeDocumentData(resume) {
  const name = inline(resume?.name);
  if (!name || !Array.isArray(resume?.sections)) throw new Error('Generate a résumé before exporting.');
  const contacts = (Array.isArray(resume.contacts) ? resume.contacts : []).map(item => ({
    label: inline(item?.label), href: safeResumeUrl(item?.href),
  })).filter(item => item.label);
  const web = contacts.filter(item => /^https?:/i.test(item.href) || (!item.href && /^(?:www\.|[\w-]+\.[a-z]{2,}\/)/i.test(item.label)));
  const main = contacts.filter(item => !web.includes(item));
  const sections = resume.sections.map(section => {
    const label = inline(section?.title);
    const title = SECTION_NAMES[label.toLowerCase()] || label;
    const entries = (Array.isArray(section?.entries) ? section.entries : []).map(entry => ({
      title: inline(entry?.title), detail: inline(entry?.detail), href: safeResumeUrl(entry?.href),
      bullets: (Array.isArray(entry?.bullets) ? entry.bullets : []).map(inline).filter(Boolean),
    })).filter(entry => entry.title || entry.detail || entry.bullets.length);
    return { title, entries };
  }).filter(section => section.title && section.entries.length);
  if (!sections.length) throw new Error('There is no résumé content to export.');
  const order = title => { const index = SECTION_ORDER.indexOf(title); return index === -1 ? SECTION_ORDER.length : index; };
  sections.sort((a, b) => order(a.title) - order(b.title));
  return { name, headline: inline(resume.headline), contactRows: [main, web].filter(row => row.length), sections };
}

// Escape untrusted source content character-by-character, never treating it as TeX.
const LATEX_ESCAPES = Object.freeze({
  '\\': '\\textbackslash{}', '{': '\\{', '}': '\\}', '$': '\\$', '&': '\\&', '#': '\\#',
  '%': '\\%', '_': '\\_', '~': '\\textasciitilde{}', '^': '\\textasciicircum{}',
  '<': '\\textless{}', '>': '\\textgreater{}', '|': '\\textbar{}',
});
export const escapeLatex = (value) => inline(value).replace(/[\\{}$&#%_~^<>|]/g, char => LATEX_ESCAPES[char]);

function latexLink(label, href) {
  const url = safeResumeUrl(href);
  if (!url) return escapeLatex(label);
  // URL arguments to hyperref need their syntax characters escaped; other
  // potential TeX metacharacters in valid URLs are normalized to URI escapes.
  const encoded = url.replace(/[\\{}$^~]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase())
    .replace(/[%#&]/g, c => '\\' + c);
  return '\\href{' + encoded + '}{' + escapeLatex(label) + '}';
}

export function makeResumeLatex(resume, { layout = resumeLayout } = {}) {
  const data = resumeDocumentData(resume);
  const l = layout;
  const compact = l === compactResumeLayout;
  const lines = [
    '% AI Presume résumé. Compile with XeLaTeX (example: xelatex resume.tex).',
    '% This source is self-contained; no network access or shell escape is needed.',
    '\\documentclass[11pt,a4paper]{article}',
    '\\usepackage[a4paper,top=' + l.top + 'bp,bottom=' + l.bottom + 'bp,left=' + l.side + 'bp,right=' + l.side + 'bp]{geometry}',
    '\\usepackage{fontspec}',
    '\\IfFontExistsTF{Liberation Serif}{\\setmainfont{Liberation Serif}}{\\IfFontExistsTF{TeX Gyre Termes}{\\setmainfont{TeX Gyre Termes}}{\\setmainfont{Latin Modern Roman}}}',
    '\\usepackage{enumitem}',
    '\\usepackage{xcolor}',
    '\\usepackage[unicode,colorlinks=true,allcolors=ResumeLink]{hyperref}',
    '\\usepackage{needspace}',
    '\\definecolor{ResumeLink}{HTML}{1456A0}',
    '\\definecolor{ResumeRule}{HTML}{555555}',
    '\\pagestyle{empty}',
    '\\setlength{\\parindent}{0pt}',
    '\\setlength{\\parskip}{0pt}',
    '\\setlength{\\emergencystretch}{1em}',
    '\\raggedright',
    '\\setlist[itemize]{leftmargin=13bp,labelsep=4bp,label=\\textendash,topsep=' + (compact ? 0.7 : 2.5) + 'bp,itemsep=' + (compact ? 0.7 : 2.25) + 'bp,parsep=0pt,partopsep=0pt}',
    '\\newcommand{\\resumeheading}[1]{\\Needspace{43bp}\\vspace{' + (compact ? 5 : 8) + 'bp}{\\bfseries\\fontsize{' + l.section + 'bp}{16.2bp}\\selectfont #1\\par}\\vspace{1bp}{\\color{ResumeRule}\\hrule height ' + l.rule + 'bp}\\vspace{' + (compact ? 2.5 : 4) + 'bp}}',
    '\\begin{document}',
    '\\fontsize{' + l.body + 'bp}{' + l.leading + 'bp}\\selectfont',
    '{\\centering',
    '{\\bfseries\\fontsize{' + l.name + 'bp}{29bp}\\selectfont ' + escapeLatex(data.name) + '\\par}',
  ];
  if (data.headline) lines.push('{\\bfseries\\fontsize{' + l.headline + 'bp}{15bp}\\selectfont ' + escapeLatex(data.headline.toUpperCase()) + '\\par}');
  for (const row of data.contactRows) {
    lines.push('{\\fontsize{' + l.contact + 'bp}{13.8bp}\\selectfont ' +
      row.map(item => latexLink(item.label, item.href)).join(' \\textbar{} ') + '\\par}');
  }
  lines.push('}');
  for (const section of data.sections) {
    lines.push('\\resumeheading{' + escapeLatex(section.title) + '}');
    section.entries.forEach((entry, index) => {
      if (index) lines.push('\\vspace{' + (compact ? 2 : 3.9) + 'bp}');
      if (entry.title) lines.push('\\Needspace{34bp}');
      const entryTitle = entry.title ? '\\textbf{' + latexLink(entry.title, entry.href) + '}' : '';
      const detail = escapeLatex(entry.detail);
      const inlineDetail = ['Technical Skills', 'Education', 'Certifications'].includes(section.title) || (compact && section.title === 'Projects');
      if (inlineDetail && entryTitle && detail) {
        lines.push(entryTitle + (section.title === 'Technical Skills' ? ' ' : ' \\textbar{} ') + (section.title === 'Projects' ? '\\textit{' + detail + '}' : detail) + '\\par');
      } else {
        if (entryTitle) lines.push(entryTitle + '\\par');
        if (detail) lines.push(section.title === 'Projects' && entry.title
          ? '{\\itshape\\fontsize{' + l.stack + 'bp}{' + l.leading + 'bp}\\selectfont ' + detail + '\\par}'
          : detail + '\\par');
      }
      if (entry.bullets.length) {
        lines.push('\\begin{itemize}', ...entry.bullets.map(bullet => '\\item ' + escapeLatex(bullet)), '\\end{itemize}');
      }
    });
  }
  lines.push('\\end{document}', '');
  return lines.join('\n');
}

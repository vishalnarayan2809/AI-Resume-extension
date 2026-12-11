import { resumeDocumentData } from './utils/resume-latex.js';

const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (value) => value.replace(/[&<>"']/g, (character) => entities[character]);

function link(label, href) {
  return href
    ? '<a target="_blank" rel="noopener noreferrer" href="' + escapeHtml(href) + '">' + escapeHtml(label) + '</a>'
    : escapeHtml(label);
}

// Template supplies only locally packaged CSS. Preview and export share normalized text and links.
export function renderResume(resume, templateHtml) {
  const css = templateHtml.match(/<style>([\s\S]*?)<\/style>/i)?.[1] || '';
  const data = resumeDocumentData(resume);
  const contacts = data.contactRows.map(row =>
    '<p class="contact">' + row.map(({label,href})=>link(label,href)).join(' | ') + '</p>'
  ).join('');
  const sections = data.sections.map(s => '<section class="section"><h2>' + escapeHtml(s.title) + '</h2>' +
    s.entries.map(e => (e.title ? '<p class="project-title">' + link(e.title, e.href) + '</p>' : '') +
      (e.detail ? '<p' + (s.title==='Projects'&&e.title?' class="project-stack"':'') + '>' + escapeHtml(e.detail) + '</p>' : '') +
      (e.bullets.length ? '<ul>' + e.bullets.map(b => '<li>' + escapeHtml(b) + '</li>').join('') + '</ul>' : '')
    ).join('') + '</section>').join('');
  return '<html lang="en"><head><meta charset="utf-8"><style>' + css +
    '</style></head><body><main class="container"><h1>' + escapeHtml(data.name) + '</h1>' +
    (data.headline ? '<p class="headline">' + escapeHtml(data.headline) + '</p>' : '') + contacts + sections + '</main></body></html>';
}

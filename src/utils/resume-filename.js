export function companyFromJob(text) {
  const labeled = text.match(/^\s*(?:Company|Employer|Hiring organization)\s*:\s*([^\r\n]{1,160})$/im)?.[1];
  return labeled?.trim() ?? '';
}

export function resumeFilename(company, extension, date = new Date()) {
  const employer = (company ?? '').normalize('NFKC').trim()
    .replace(/[^\p{L}\p{M}\p{N}.-]+/gu, '-')
    .replace(/^[.-]+|[.-]+$/g, '').slice(0, 60).replace(/[.-]+$/g, '');
  const localDate = [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
  return ['Resume', employer || 'Company', localDate].join('_') + (extension === 'tex' ? '.tex' : '.pdf');
}

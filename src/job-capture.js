// Called as chrome.scripting.executeScript({ func: captureJobFromPage }).
// Keep this function self-contained: Chromium serializes it without module scope.
export function captureJobFromPage() {
  const empty = (reason = 'no-description') => ({ text: '', source: 'none', reason });
  if (!/^https?:$/.test(location.protocol)) return empty('unsupported-page');
  if (/(^|\.)linkedin\.com$/i.test(location.hostname)) return empty('manual-only');

  const clean = (value, max = 24000) => typeof value === 'string'
    ? value.replace(/\r/g, '\n').replace(/[\u00a0\t ]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, max)
    : '';
  const visible = (node) => node && !node.closest('form, nav, footer, [hidden], [aria-hidden="true"], [role="navigation"], [role="dialog"]')
    && node.getClientRects().length > 0;
  const stop = /^(?:see |view )?(?:apply(?: now| for this job)?|similar jobs|related jobs|other jobs|recommended jobs|more openings|share(?: this job)?|privacy(?: policy| notice)?|cookie(?: policy| settings)?|sign in|log in|create an account)\s*[:.!]?$/i;
  const signals = [
    /\b(?:about (?:this|the) (?:role|job)|job description|position summary|role overview)\b/i,
    /\b(?:responsibilities|what you(?:’|'| wi)ll do|what is expected from you|duties|day to day)\b/i,
    /\b(?:qualifications|requirements|must have|what you(?:’|'| wi)ll need|what you bring|what we are looking for|minimum experience)\b/i,
    /\b(?:preferred|nice to have|benefits|salary range|compensation|employment type)\b/i,
  ];
  const stripTail = (value) => {
    const lines = clean(value).split('\n');
    // Drop isolated CTA/navigation labels. Only trim when a long job block
    // has already ended at a new-jobs, application or privacy boundary.
    const end = lines.findIndex((line, idx) => idx >= 2 && lines.slice(0, idx).join(' ').length > 160
      && /^(?:similar jobs|related jobs|other jobs|recommended jobs|more openings|privacy notice|apply for this job|submit application)\s*[:.!]?$/i.test(line));
    return clean((end === -1 ? lines : lines.slice(0, end)).filter(line => line && !stop.test(line)).join('\n'));
  };

  const titleSelectors = [
    '[data-automation-id="jobPostingHeader"]', '.posting-headline h2', 'h1.job-title', '[data-testid="job-title"]',
    'main h1', 'article h1', '[role="main"] h1', 'h1',
  ];
  const heading = titleSelectors.map(selector => [...document.querySelectorAll(selector)].find(visible)).find(Boolean);
  const headingText = clean(heading?.innerText, 240);
  const compose = (description, fields = {}) => {
    const title = clean(fields.title || headingText, 240);
    const job = stripTail(description);
    const titleLine = job.split('\n', 1)[0];
    return clean([
      title && title.toLowerCase() !== titleLine.toLowerCase() ? 'Role: ' + title : '',
      fields.company ? 'Company: ' + clean(fields.company, 160) : '',
      fields.place ? 'Location: ' + clean(fields.place, 300) : '',
      fields.employment ? 'Employment: ' + clean(fields.employment, 150) : '',
      job,
    ].filter(Boolean).join('\n'));
  };

  const selected = clean(window.getSelection()?.toString());
  if (selected.length >= 65) return { text: compose(selected), source: 'selection' };

  const readMarkup = (html) => {
    const raw = clean(html, 96000);
    try {
      // A template is inert: its images/scripts are not loaded or executed.
      const template = document.createElement('template');
      template.innerHTML = raw.replace(/<\/?(?:li|p|br|h[1-6]|div|tr|section|ul|ol)\b[^>]*>/gi, '\n');
      for (const element of template.content.querySelectorAll('script, style, template, noscript, iframe, object, form')) element.remove();
      return stripTail(template.content.textContent);
    } catch {
      return '';
    }
  };

  const postings = [];
  const scan = (current, depth = 0) => {
    if (!current || typeof current !== 'object' || depth > 6 || postings.length >= 20) return;
    if (Array.isArray(current)) {
      for (const node of current.slice(0, 100)) scan(node, depth + 1);
      return;
    }
    const types = [current['@type']].flat();
    if (types.some(type => /(?:^|\/|#)JobPosting$/i.test(type))) postings.push(current);
    for (const key of ['@graph', '@included', 'mainEntity', 'hasPart', 'itemListElement', 'item']) scan(current[key], depth + 1);
  };
  for (const element of [...document.querySelectorAll('script[type="application/ld+json"]')].slice(0, 40)) {
    const json = element.textContent;
    if (json.length > 750000) continue;
    try { scan(JSON.parse(json.replace(/^<!--|-->$/g, '').trim())); } catch { /* Malformed JSON-LD is common. */ }
  }
  const normalize = value => clean(value).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const matchTitle = (value) => {
    const a = normalize(value);
    const b = normalize(headingText);
    return !!(a && b && (a === b || (Math.min(a.length, b.length) >= 12 && (a.includes(b) || b.includes(a)))));
  };
  const items = postings.map(p => ({ p, desc: readMarkup(p.description), matching: matchTitle(p.title) }))
    .filter(x => x.desc.length >= 85);
  const putPosting = ({p, desc}) => {
    const company = clean(typeof p.hiringOrganization === 'string' ? p.hiringOrganization : p.hiringOrganization?.name);
    const places = [p.jobLocation].flat().map(value => {
      const a = value?.address;
      if (typeof a === 'string') return clean(a);
      return [a?.addressLocality, a?.addressRegion, typeof a?.addressCountry === 'string' ? a.addressCountry : a?.addressCountry?.name]
        .filter(x => typeof x === 'string').join(', ');
    }).filter(Boolean);
    const place = [...new Set(places), ...(p.jobLocationType === 'TELECOMMUTE' ? ['Remote'] : [])].join(' | ');
    const employment = [p.employmentType].flat().filter(x => typeof x === 'string').join(', ');
    return { text: compose(desc, { title: p.title, company, place, employment }), source: 'structured' };
  };
  const matching = items.filter(x => x.matching);
  if (matching.length === 1 || (matching.length === 0 && items.length === 1 && !headingText)) return putPosting(matching[0] || items[0]);

  // Exact description selectors before scoped generic heuristics. These cover common
  // ATS structures without scraping the entire body or application fields.
  const selectors = [
    '[data-automation-id="jobPostingDescription"]', // Workday
    '[data-qa="job-description"]', '.section-wrapper .section.page-centered', // Lever
    '[data-testid="job-description"]', '[data-testid="job-posting-description"]', // Ashby and custom careers
    '[itemprop="description"]', '#job-description', '#job_description', '#job-details', '#jobDescriptionText',
    '[data-test="jobDescriptionText"]', '.job-description', '.job-posting-description', '.jobDescription',
    '.job__description', '.jobad-description', '.jobDescriptionContent', '.posting-description',
    '.ashby-job-posting-description', '[class*="_descriptionText_"]', '.job-detail-description', '[data-job-description]',
    '#content .content-intro', 'main .job-post-content',
    ...(/(^|\.)keka\.com$/i.test(location.hostname) ? ['[class*="job-description"]', '[class*="jobDescription"]', '#job-details-content'] : []),
    ...(/(^|\.)greenhouse\.io$/i.test(location.hostname) ? ['#content'] : []),
  ];
  const strict = [];
  for (const selector of selectors) {
    const nodes = [...document.querySelectorAll(selector)].filter(visible);
    // Repeated generic labels can be job-list cards; prefer a clear single match.
    if (nodes.length > 1 && selector !== '.section-wrapper .section.page-centered') continue;
    const value = stripTail(nodes.map(n => n.innerText).join('\n\n'));
    if (value.length >= 100) strict.push(value);
  }
  if (strict.length) {
    const value = strict.sort((a,b) => {
      const score = s => signals.filter(re => re.test(s)).length * 1000 + Math.min(s.length, 5500) / 10;
      return score(b) - score(a);
    })[0];
    return { text: compose(value), source: 'visible-description' };
  }

  // If an ATS renders proprietary component classes, collect only clearly
  // labeled role sections from its visible main region; never fall back to body.
  const roleHeading = /^(?:about (?:(?:this|the) (?:role|job)|the position)|the role|job description|position summary|role overview|your role|responsibilities|(?:key )?duties|what you(?:’|'| wi)ll (?:do|need)|what you bring|what is expected from you|what we are looking for|good to have|(?:minimum |preferred |required |basic )?qualifications|(?:job |minimum |preferred )?requirements|nice to have|what we offer|benefits|compensation)\b/i;
  const roots = [...document.querySelectorAll('main, article, [role="main"], #content, #main-content')].filter(visible);
  if (heading?.parentElement?.parentElement) roots.unshift(heading.parentElement.parentElement);
  for (const root of [...new Set(roots)].sort((a,b) => b.querySelectorAll('h2,h3,h4,[role="heading"]').length - a.querySelectorAll('h2,h3,h4,[role="heading"]').length).slice(0, 12)) {
    const h = [...root.querySelectorAll('h2,h3,h4,[role="heading"]')].filter(x => visible(x) && roleHeading.test(clean(x.innerText)));
    if (!h.length) continue;
    const parts = [];
    for (const label of h.slice(0, 12)) {
      const line = clean(label.innerText);
      const wrapper = label.parentElement;
      const first = label.nextElementSibling || (wrapper && wrapper !== root && wrapper.children.length === 1 ? wrapper.nextElementSibling : null);
      const chunk = [line];
      for (let n = first, i = 0; n && i < 12; i += 1, n = n.nextElementSibling) {
        const value = clean(n.innerText, 4800);
        if (n.matches('h1,h2,h3,h4,[role="heading"],form,nav,footer') || stop.test(value) || n.querySelector('h1,h2,h3,h4,[role="heading"],form')) break;
        if (visible(n) && value) chunk.push(value);
      }
      if (chunk.slice(1).join(' ').length >= 45) parts.push(chunk.join('\n'));
    }
    const value = stripTail([...new Set(parts)].join('\n\n'));
    if (value.length >= 120) return { text: compose(value), source: 'visible-sections' };

    // Semantic, single-role article; require at least two explicit job signals.
    if (roots.includes(root) && headingText && (root.contains(heading) || root.matches('article'))
        && root.querySelectorAll('h1').length <= 1 && root.querySelectorAll('a[href*="/job/"],a[href*="/jobs/"]').length < 8) {
      const block = stripTail(root.innerText);
      if (block.length >= 180 && block.length <= 18000 && signals.filter(re => re.test(block)).length >= 2) {
        return { text: compose(block), source: 'visible-sections' };
      }
    }
  }
  // One unmatched JSON-LD record can belong to a different job after SPA navigation.
  // Only accept it when the visible heading is a generic portal label.
  if (items.length === 1 && /^(?:careers|job details|job posting|jobs|open roles)$/i.test(headingText)) return putPosting(items[0]);
  return empty();
}


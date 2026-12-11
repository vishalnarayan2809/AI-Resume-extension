import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { collectPdf, fitOnePageResume, makeResumePdf, makeResumePdfDefinition } from '../src/utils/pdf.js';
import { makeResumeLatex, resumeDocumentData, safeResumeUrl } from '../src/utils/resume-latex.js';

const entry = (title, detail = '', bullets = [], href = '') => ({ title, detail, bullets, href });
export const fixture = {
  name: 'Avery Example',
  headline: 'Full-stack engineer | Web, mobile and developer tools',
  contacts: [
    { label: 'Bengaluru, India', href: '' },
    { label: '+91 55501 00110', href: 'tel:+915550100110' },
    { label: 'avery@example.com', href: 'mailto:avery@example.com' },
    { label: 'example.com/portfolio', href: 'https://example.com/portfolio?from=resume&view=full#summary' },
    { label: 'example.org/avery', href: 'https://example.org/avery' },
  ],
  sections: [
    { title: 'Summary', entries: [entry('', 'Full-stack developer delivering production TypeScript, React, Node.js and PostgreSQL applications. Built developer tooling, native mobile workflows, and web products. Own application design, implementation, integrations, quality and delivery. Experience spans API architecture, user-facing software, secure transfer, storage, and practical model orchestration for internal business workflows.')] },
    { title: 'Experience', entries: [
      entry('Software Engineer - Example Works, Bengaluru | 2025 to Present', '', [
        'Develop information workflows and API integrations for users in a distributed product team, covering implementation, tests, review, and support.',
        'Build reusable React and TypeScript interfaces and Node.js REST APIs backed by PostgreSQL; design predictable background processing and validation.',
        'Package services for deployment with Docker, troubleshoot user-facing failures, and review changes for maintainability and correctness.',
      ]),
      entry('Co-Founder & Full-Stack Developer - Example Retail | 2023 to 2024', '', ['Built and deployed a sample storefront with order and catalog tools, documented the API, and delivered the interface used to manage product listings.']),
      entry('Research Developer - Example Institute | 2024', '', ['Created a reproducible data preparation and evaluation workflow for a campus research project.']),
    ] },
    { title: 'Projects', entries: [
      entry('Example Link - Local Transfer', 'Kotlin, Jetpack Compose, SwiftUI, Network.framework, Bonjour, TLS', [
        'Designed and implemented a local Android and macOS communication utility with two-way file transfers and clipboard sharing across devices.',
        'Added encrypted pairing, chunk acknowledgments, reconnection recovery and bounded transfer queues to keep the feature reliable across interrupted sessions.',
      ], 'https://example.net/project1'),
      entry('Example Habit - Collaboration App', 'React, React Native, Expo, TypeScript, Supabase, PostgreSQL, TanStack Query, Health Connect', [
        'Built a mobile product with provider login, group chat, real-time updates, notifications, goal tracking, and optional device activity integration.',
        'Routed distinct verification classes to different providers while keeping application behavior explicit and recoverable when a provider was unavailable.',
      ]),
      entry('Example Review - Spaced Repetition', 'React, TypeScript, Vite, Zustand, Tailwind, Express, PostgreSQL, Notion API, FCM, Vitest', [
        'Created a web app with offline practice, third-party content ingestion, session scheduling, failure recovery and dependable reminder delivery.',
        'Redesigned review scheduling around an active queue, progression and sensible difficulty changes, preserving offline state across synchronization.',
      ]),
      entry('Example Studio - Developer Extension', 'TypeScript, Node.js, VS Code Extension API, esbuild, Groq, Gemini, OpenRouter, Azure OpenAI, Ollama, Figma', [
        'Built a local product-planning workflow with distinct reviewers, structured handoffs, versioned planning artifacts and implementation task queues.',
        'Implemented separate model profiles at each stage, retry behavior, provider fallback and a way to import design context without changing project code.',
      ]),
    ] },
    { title: 'Skills', entries: [
      entry('Languages:', 'TypeScript, JavaScript, Python, Java, Kotlin, Swift, SQL'),
      entry('Web:', 'React, Next.js, Vite, Tailwind CSS, React Router, Redux Toolkit, RTK Query, Zustand, TanStack Query, PWA, Workbox'),
      entry('Mobile & Native:', 'React Native, Expo Router, NativeWind, Reanimated, Jetpack Compose, SwiftUI, cross-device notifications and application state'),
      entry('Backend & Data:', 'Node.js, Express, REST APIs, PostgreSQL, Supabase, MongoDB, Redis, JWT/OAuth, Zod, SQL migrations, background workers, event processing'),
      entry('AI & Integrations:', 'Model APIs, retrieval, orchestration, evidence-grounded review, model fallback, third-party API integration, developer-extension APIs'),
      entry('Quality & Delivery:', 'Vitest, browser UI testing, Git, CI/CD, Docker, AWS EC2/S3, Linux, Netlify, Firebase Cloud Messaging, automated test fixtures'),
    ] },
    { title: 'Education', entries: [entry('B.E. in Computer Science - Example Institute', 'Bengaluru | 2025')] },
  ],
};

export const compoundFixture = {
  ...fixture,
  sections: fixture.sections.map(section => section.title === 'Summary'
    ? { ...section, entries: [entry('', 'Full\u2011stack\u00a0product engineer delivering production\u2011grade React and co\u2010founder experience. 2025\u2013Present. Designed e\u00adcommerce and IoT\u2011driven integrations with narrow\u202fspaces and zero\u200bwidth breaks.')] }
    : section),
};

export const fontVfs = Object.fromEntries(await Promise.all(['Regular', 'Bold', 'Italic', 'BoldItalic'].map(async style => {
  const filename = 'LiberationSerif-' + style + '.ttf';
  return [filename, await readFile(new URL('../public/fonts/' + filename, import.meta.url))];
})));

test('PDF uses readable typography, clean section labels and safe links', async () => {
  const def = makeResumePdfDefinition(fixture);
  assert.deepEqual(def.pageMargins, [44, 39, 44, 43]);
  assert.equal(def.pageSize, 'A4');
  assert.equal(def.defaultStyle.font, 'LiberationSerif');
  assert.deepEqual(def.content.filter(x => x.headlineLevel === 1).map(x => x.stack[0].text), [
    'Summary', 'Experience', 'Projects', 'Technical Skills', 'Education',
  ]);
  assert.equal(def.defaultStyle.fontSize, 11.25);
  assert.ok(def.defaultStyle.lineHeight >= 1.15);
  assert.doesNotMatch(JSON.stringify(def.content), /"columns":/);
  const pdf = await makeResumePdf(fixture, { fontVfs });
  const buffer = await new Promise(resolve => pdf.getBuffer(resolve));
  assert.equal(Buffer.from(buffer).subarray(0, 4).toString(), '%PDF');
  const document = await getDocument({ data: Uint8Array.from(buffer) }).promise;
  assert.equal(document.numPages, 2);
  const first = await (await document.getPage(1)).getTextContent();
  const last = await (await document.getPage(2)).getTextContent();
  assert.ok(first.items.some(item => item.str === 'Projects'));
  assert.ok(last.items.some(item => item.str === 'Education'));
  await document.destroy();
});

test('extended Latin uses an embedded Unicode font', async () => {
  const resume = { ...fixture, name: 'Avery Șerban' };
  assert.equal(makeResumePdfDefinition(resume).defaultStyle.font, 'LiberationSerif');
  const pdf = await makeResumePdf(resume, { fontVfs });
  const buffer = await new Promise(resolve => pdf.getBuffer(resolve));
  assert.equal(Buffer.from(buffer).subarray(0, 4).toString(), '%PDF');
});

test('LaTeX only uses supported contact links, and escapes all applicant text', () => {
  assert.equal(safeResumeUrl('javascript:alert(1)'), '');
  assert.equal(safeResumeUrl('https://someone:private@example.com/'), '');
  const resume = { ...fixture, name: 'Avery & Co {1%} \\Example', contacts: [{label: 'portfolio_1', href: 'https://example.com/one_two?foo=one&bar=two#work'}, {label: 'plain label', href: 'javascript:alert(1)'}] };
  const source = makeResumeLatex(resume);
  assert.match(source, /Avery \\& Co \\\{1\\%\\\} \\textbackslash\{\}Example/);
  assert.match(source, /\\href\{https:\/\/example\.com\/one_two\?foo=one\\&bar=two\\#work\}\{portfolio\\_1\}/);
  assert.doesNotMatch(source, /javascript:/);
  assert.ok(source.includes('Projects'));
  assert.ok(source.includes('Technical Skills'));
  assert.equal(resumeDocumentData(fixture).contactRows.length, 2);
});

test('normalizes compound words and special spacing in searchable PDF and LaTeX', async () => {
  const terms = [
    'Full-stack product', 'production-grade React', 'co-founder experience',
    '2025-Present', 'ecommerce and IoT-driven', 'narrow spaces', 'zero width',
  ];
  const source = makeResumeLatex(compoundFixture);
  const pdf = await makeResumePdf(compoundFixture, { fontVfs });
  const buffer = await new Promise(resolve => pdf.getBuffer(resolve));
  const document = await getDocument({ data: Uint8Array.from(buffer) }).promise;
  const contents = await (await document.getPage(1)).getTextContent();
  const text = contents.items.map(item => item.str + (item.hasEOL ? ' ' : '')).join('').replace(/ +/g, ' ');
  for (const term of terms) {
    assert.ok(source.includes(term), term);
    assert.ok(text.includes(term), term);
  }
  for (const [word, suffix] of [['Full-', 'stack'], ['production-', 'grade'], ['co-', 'founder'], ['2025-', 'Present.'], ['IoT-', 'driven']]) {
    const index = contents.items.findIndex(item => item.str === word);
    const [left, right, space] = contents.items.slice(index, index + 3);
    assert.equal(right.str, suffix);
    assert.ok(Math.abs(left.transform[4] + left.width - right.transform[4]) < 0.2, word + suffix);
    if (space?.str === ' ') assert.ok(space.width > 2, 'word spacing after ' + word + suffix);
  }
  const body = contents.items.filter(item => item.str && item.height >= 11 && item.height <= 11.5);
  const lines = [...new Set(body.map(item => Math.round(item.transform[5] * 10) / 10))].sort((a, b) => b - a);
  assert.ok(lines.length > 10);
  assert.ok(lines.every((line, i) => !i || lines[i - 1] - line >= 12.5), 'body text has vertical breathing room');
  await document.destroy();
});


test('repairs null glyphs from the legacy export without losing the hyphen', () => {
  const n=String.fromCharCode(0);
  const sample={name:'Ada Example',contacts:[],sections:[{title:'Projects',entries:[{title:'Full'+n+'stack role', detail:'2025'+n+'Present',bullets:['IoT'+n+'driven test and normal spacing.']}]}]};
  const source=makeResumeLatex(sample);
  assert.ok(source.includes('Full-stack role'));
  assert.ok(source.includes('2025-Present'));
  assert.ok(source.includes('IoT-driven test'));
  assert.ok(!source.includes(n));
});


test('dense résumé exports to one A4 page with readable text and live links', async () => {
  const result = await fitOnePageResume(fixture, { fontVfs });
  const blob = await collectPdf(result.stream);
  const pdf = await getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise;
  assert.equal(pdf.numPages, 1);
  const page = await pdf.getPage(1);
  const content = await page.getTextContent();
  assert.ok(result.layout.body >= 11);
  for (const text of ['Avery Example', 'Summary', 'Experience', 'Projects', 'Technical Skills', 'Education']) {
    assert.ok(content.items.map(item => item.str).join(" ").replace(/\s+/g, " ").includes(text), text);
  }
  assert.equal(result.resume.sections[2].entries.length, 4);
  const links = (await page.getAnnotations()).map(link=>link.url);
  assert.ok(links.includes('mailto:avery@example.com'));
  assert.ok(links.includes('https://example.com/portfolio?from=resume&view=full#summary'));
  assert.ok(links.some(url => url?.startsWith('https://example.net/project1')));
  assert.equal(fixture.sections[2].entries[0].bullets.length, 2);
  await pdf.destroy();
});

test('rejects pathological overflow instead of emitting a shrunken or multipage PDF', async () => {
  const longDraft = { name: 'Avery Example', sections: [{ title: 'Experience', entries: Array.from({length: 25}, (_, i) =>
    entry('Example Role ' + i, '', ['Long description '.repeat(70)])) }] };
  await assert.rejects(fitOnePageResume(longDraft, { fontVfs }), /too long for one readable page/);
});

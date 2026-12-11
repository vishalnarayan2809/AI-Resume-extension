// Run after installing Playwright: node test/capture.browser.cjs
// Set CHROME_BIN when using an installed Chromium instead of Playwright's default.
const { chromium } = require('playwright');
const { createServer } = require('node:http');
const assert = require('node:assert/strict');

const pageText = {
  role: 'Own and improve data integrations for our customer reporting platform. Collaborate with the infrastructure team to review and test API changes.',
  required: 'Hands-on TypeScript and Node.js experience. Familiarity with document databases and testing asynchronous backend code is beneficial.',
};
const show = (name, html) => '<!doctype html><title>' + name + '</title>' + html;
const structured = (title, description, extras = {}) => ({
  '@type': 'https://schema.org/JobPosting', title, description,
  hiringOrganization: { name: 'Northstar Systems' },
  jobLocation: { address: { addressLocality: 'Bengaluru', addressCountry: 'IN' } }, employmentType: 'FULL_TIME', ...extras,
});
const scriptTag = value => '<script type="application/ld+json">' + JSON.stringify(value).replace(/</g, '\\u003c') + '</script>';
const scenarios = {
  '/structured': show('Structured', '<main><h1>Full Stack Engineer</h1></main>' + scriptTag({
    '@graph': [
      structured('Unrelated engineer role', '<p>Do not include: ' + pageText.role + '</p>'),
      structured('Full Stack Engineer', '<h2>Responsibilities</h2><p>' + pageText.role + '</p><h2>Requirements</h2><p>' + pageText.required + '</p><img src="/trap.png"><scr'+'ipt src="/trap.js"></scr'+'ipt>'),
    ],
  })),
  '/workday': show('Workday', '<main><h1 data-automation-id="jobPostingHeader">Engineer I</h1><div data-automation-id="jobPostingDescription"><h2>Responsibilities</h2><p>' + pageText.role + '</p><p hidden>PRIVATE HIDDEN CONFIDENTIAL</p><h2>Qualifications</h2><p>' + pageText.required + '</p></div><footer>PRIVATE FOOTER CONFIDENTIAL</footer></main>'),
  '/lever': show('Lever', '<main><div class="posting-headline"><h2>Backend Developer</h2></div><div class="section-wrapper"><div class="section page-centered"><p>' + pageText.role + '</p></div><div class="section page-centered"><p>' + pageText.required + '</p></div></div></main>'),
  '/generic': show('Employer', '<main><h1>Software Developer</h1><div><h2>What you’ll do</h2><p>' + pageText.role + '</p><h2>Requirements</h2><p>' + pageText.required + '</p><h2>Related jobs</h2><p>PRIVATE UNRELATED CONTENT</p></div><form><input value="PRIVATE FORM FIELD"></form></main>'),
  '/stale': show('Stale', '<main><h1>Identity Engineer</h1><article id="job-description"><p>' + pageText.role + '</p><p>' + pageText.required + '</p></article></main>' + scriptTag(structured('Stale Different Engineer', 'STALE DESCRIPTION ' + pageText.required))),
  '/index': show('Index', '<main><h1>Open roles</h1><ul><li>Engineering roles</li></ul></main>' + scriptTag({ '@graph': [structured('First job', pageText.role), structured('Second job', pageText.required)] })),
  '/junk': show('Junk', '<main><h1>Account</h1><div>PRIVATE MATERIAL '.repeat(80) + '</div></main>'),
  '/selection': show('Selection', '<main><h1>Developer</h1><p id="selectable">' + pageText.required + '</p></main>'),
};

(async () => {
  const { captureJobFromPage } = await import('../src/job-capture.js');
  let unexpectedNetwork = 0;
  const server = createServer((req, res) => {
    if(req.url.startsWith('/trap.')) unexpectedNetwork++;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end(scenarios[req.url] ?? '');
  });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  const origin = 'http://127.0.0.1:' + server.address().port;
  try {
    const browser = await chromium.launch({ ...(process.env.CHROME_BIN ? {executablePath:process.env.CHROME_BIN} : {}), headless:true,
      args:['--no-sandbox', '--disable-dev-shm-usage', '--single-process'] });
    try {
      const page=await browser.newPage();
      const evaluate = () => page.evaluate(captureJobFromPage);
      for (const [path, source, re] of [
        ['/structured','structured',/Northstar Systems/],
        ['/workday','visible-description',/Engineer I/],
        ['/lever','visible-description',/Backend Developer/],
        ['/generic','visible-sections',/Software Developer/],
        ['/stale','visible-description',/Identity Engineer/],
      ]) {
        await page.goto(origin + path);
        const capture = await evaluate();
        assert.equal(capture.source, source, path);
        assert.match(capture.text, re, path);
        assert.match(capture.text, /customer reporting platform/, path);
        assert.match(capture.text, /TypeScript and Node\.js/, path);
        assert.doesNotMatch(capture.text, /PRIVATE|STALE|Do not include|Related jobs/, path);
      }
      assert.equal(unexpectedNetwork, 0);
      for (const path of ['/junk', '/index']) {
        await page.goto(origin + path);
        assert.deepEqual(await evaluate(), { text:'', source:'none', reason:'no-description' });
      }
      await page.goto(origin + '/selection');
      await page.evaluate(() => {
        const range = document.createRange();
        range.selectNodeContents(document.getElementById('selectable'));
        window.getSelection().addRange(range);
      });
      assert.equal((await evaluate()).source, 'selection');
      await page.goto('about:blank');
      assert.equal((await evaluate()).reason, 'unsupported-page');
      await page.route('https://www.linkedin.com/**', route => route.fulfill({contentType:'text/html', body:scenarios['/structured']}));
      await page.goto('https://www.linkedin.com/fixture');
      assert.deepEqual(await evaluate(), { text:'', source:'none', reason:'manual-only' });
      console.log('PASS: 10 uses of serialized capture: JSON-LD selection, Workday, Lever, generic headings, SPA stale guard, account list, multi-job index, selection, unsupported schemes, LinkedIn guard; no model call or parser network load.');
    } finally { await browser.close(); }
  } finally { server.close(); }
})().catch(err=>{ console.error(err); process.exitCode=1; });


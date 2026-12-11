import assert from 'node:assert/strict';
import test from 'node:test';
import { companyFromJob, resumeFilename } from '../src/utils/resume-filename.js';
test('uses the hiring company, safe filename characters, and the local export date', () => {
  const date = new Date(2026, 11, 11, 0, 5);
  assert.equal(companyFromJob('Role: Engineer\nCompany: Example / India: R&D\nLocation: Bengaluru'), 'Example / India: R&D');
  assert.equal(resumeFilename('Example / India: R&D', 'pdf', date), 'Resume_Example-India-R-D_2026-12-11.pdf');
  assert.equal(resumeFilename('日本 Example', 'tex', date), 'Resume_日本-Example_2026-12-11.tex');
  assert.equal(companyFromJob('Role: Software Engineer\nBuild durable integrations.'), '');
});

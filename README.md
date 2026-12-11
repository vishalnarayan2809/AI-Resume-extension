# AI Presume 1.1.0

A Chromium Manifest V3 extension that drafts a résumé using the applicant’s own evidence and the target job. Groq selects and phrases relevant facts. The extension renders plain structured data into its own local template; it never runs model-generated HTML.

## Build and load

Use Node 20.19+ or 22.12+, then:

```sh
npm ci
npm test
npm run lint
npm run build
```

In Chrome or Chromium, open `chrome://extensions`, enable Developer mode, and load the unpacked `dist/` directory. If you downloaded the unpacked release ZIP, extract it first and select the directory containing `manifest.json`.

## Generate a draft

1. In **Open Options**, enter your Groq API key and paste or import your current résumé. PDF, DOCX, and TXT are parsed locally. Check the imported text and save.
2. On an employer job listing, click the extension, then **Read job tab**. Edit what it captured, or paste the job title, employer, requirements and responsibilities yourself. LinkedIn uses manual paste, not automatic capture. A blank capture never falls back to the whole page.
3. Click **Generate tailored résumé**. Review matches, gaps, and the original evidence for each suggested bullet. You can restore the original wording or edit a bullet before exporting. **Export PDF** uses a one-column, Times-style A4 layout based on the reference; live text and supported links are retained. **Export LaTeX** downloads editable source. PDF export fits one A4 page without dropping below 11 pt body type. If needed it leaves out lower-ranked extra bullets while retaining the full draft in Review; exceptionally long drafts must be shortened before exporting. Exports use the company field and the local date in the filename. The same one-page fitting is used when preparing editable LaTeX.

Try **sample data** to run a dummy candidate and job without sending your saved résumé. It still uses your configured Groq key.

## Model and data

Default: `openai/gpt-oss-120b` via Groq Chat Completions with strict JSON schema. The prompt treats the listing as prioritization context, never as evidence of applicant qualifications. The model refers to numbered excerpts from the résumé. If its draft cannot be verified, the extension labels the fallback and uses the applicant’s original wording ranked by the job’s matching terms. Structured output guarantees shape, not factual correctness; the generated résumé is a draft that requires your review.

The key and setup text are stored in Chrome’s extension storage. Page capture is user-triggered and local unless you click **Generate tailored résumé**. That action sends the API key in the authorization header, the displayed job text, and the profile/résumé text after removing URLs, recognized email addresses, and recognized phone numbers. The remaining text may still contain personal information. Contact and project link destinations are restored locally after generation. An imported PDF with selectable text and link annotations can supply those destinations. For older saved text that contains only a label, re-import your PDF or add the actual URL under **Options → Contact and project links**. There is no AI Presume server, analytics, automatic form fill or job submission. Use dummy data when testing. No credential is included in the project.

## Verification

`npm test` exercises the Groq request, strict response validation, error handling and safe local preview rendering with synthetic data. No real Groq key is needed. Consult [Groq model availability](https://console.groq.com/docs/models) and [structured outputs](https://console.groq.com/docs/structured-outputs).

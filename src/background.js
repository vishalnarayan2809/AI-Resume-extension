import { generateOnGroq } from './groq.js';

async function generate(payload) {
  const { GROQ_API_KEY } = await chrome.storage.local.get('GROQ_API_KEY');
  return generateOnGroq(payload, { apiKey: GROQ_API_KEY });
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type !== 'GENERATE_RESUME' || sender.id !== chrome.runtime.id ||
      !sender.url?.startsWith(chrome.runtime.getURL('popup.html'))) return false;
  generate(message.payload).then(
    (resume) => sendResponse({ ok: true, resume }),
    (error) => sendResponse({ ok: false, error: error.message }),
  );
  return true;
});

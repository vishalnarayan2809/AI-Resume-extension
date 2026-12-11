import { useEffect, useState } from 'react';
import { motion as Motion } from 'framer-motion';
import { Atom } from 'react-loading-indicators';
import '../glass.css';
import { storage } from '../utils/storage';
import { labelForAnnotation, safeResumeLink } from '../resume-links.js';
import { repairExtractedDashes } from '../utils/resume-latex.js';

export default function Options() {
  const [userProfile, setUserProfile] = useState('');
  const [previousResumeText, setPreviousResumeText] = useState('');
  const [groqKey, setGroqKey] = useState('');
  const [contactLinks, setContactLinks] = useState('');
  const [saved, setSaved] = useState('');
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    (async () => {
  const data = await storage.get(['userProfile', 'previousResumeText', 'AI_PROVIDER', 'GROQ_API_KEY', 'contactLinks']);
      setUserProfile(data.userProfile || '');
      setPreviousResumeText(data.previousResumeText || '');
      setContactLinks(data.contactLinks || '');
  const gk = data.GROQ_API_KEY || '';
  setGroqKey(gk);
    })();
  }, []);

  // Provider fixed to groq

  async function onSave() {
  // Provider fixed to groq
  const selected = 'groq';
    await storage.set({
      userProfile,
      previousResumeText,
      contactLinks,
      AI_PROVIDER: selected,
      GROQ_API_KEY: groqKey,
    });
    setSaved('Saved!');
    setTimeout(() => setSaved(''), 1500);
  }

  async function onUploadFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    
    setUploading(true);
    try {
      const ext = file.name.toLowerCase().split('.').pop();
      if (ext === 'pdf') {
        // Configure the bundled worker from the same PDF.js module.
        const workerUrl = chrome.runtime.getURL('pdf.worker.min.js');
        const pdfjsLib = await import('pdfjs-dist');
        pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;
        const buf = await file.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data: buf, isEvalSupported: false }).promise;
        let text = '';
        const links = new Map();
        for (let i = 1; i <= pdf.numPages; i++) {
          const page = await pdf.getPage(i);
          const content = await page.getTextContent();
          text += content.items.map(it => it.str + (it.hasEOL ? '\n' : ' ')).join('') + '\n';
          for (const annotation of await page.getAnnotations()) {
            const href = annotation.subtype === 'Link' ? safeResumeLink(annotation.url || '') : '';
            if (href && !links.has(href)) links.set(href, labelForAnnotation(annotation, content.items));
          }
        }
        if (!text.trim()) throw new Error('No selectable text found in this PDF. Paste the résumé text instead.');
        setPreviousResumeText(repairExtractedDashes(text).trim());
        if (links.size) setContactLinks(old => {
          const existing=old.trim().split(/\r?\n/).filter(Boolean);
          for (const [url,label] of links) if (!existing.some(line => line.split('|').at(-1)?.trim()===url)) existing.push(label?label+' | '+url:url);
          return existing.join('\n');
        });
      } else if (ext === 'docx') {
        const mammoth = await import('mammoth');
        const buf = await file.arrayBuffer();
        const { value } = await mammoth.extractRawText({ arrayBuffer: buf });
        if (!(value || '').trim()) throw new Error('No text found in the file.');
        setPreviousResumeText(value.trim());
      } else if (ext === 'txt') {
        const text = await file.text();
        if (!text.trim()) throw new Error('No selectable text found in this PDF. Paste the résumé text instead.');
        setPreviousResumeText(repairExtractedDashes(text).trim());
      } else {
        alert('Unsupported file type. Please upload PDF, DOCX, or TXT.');
      }
    } catch (error) {
      console.error('File upload error:', error);
      alert(error?.message || 'Error processing file. Paste the résumé text instead.');
    } finally {
      setUploading(false);
    }
  }

  return (
    <div style={{ padding: 20, fontFamily: 'Inter, system-ui, Arial', maxWidth: 900 }}>
      <Motion.div className="glass-shell" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }} style={{ padding: 16 }}>
  <Motion.h2 layout>AI Presume - Options</Motion.h2>
        <div className="muted" style={{ fontSize: 12 }}>
          Provider: <strong className="accent">groq</strong> · Groq key: {groqKey ? 'OK' : 'Missing'}
        </div>

        <section style={{ marginTop: 12 }}>
          <h3>AI Provider & Key</h3>
          <div style={{ marginTop: 8 }}>
            <input 
              type="password" 
              placeholder="Groq API Key" 
              value={groqKey} 
              onChange={e => setGroqKey(e.target.value)} 
              style={{
                width: '100%',
                maxWidth: '400px',
                padding: '10px 12px',
                border: '1px solid rgba(255,255,255,0.3)',
                borderRadius: '6px',
                background: 'rgba(255,255,255,0.1)',
                color: '#333',
                fontSize: '14px',
                boxSizing: 'border-box'
              }}
            />
          </div>
          {/* Gemini key removed */}
        </section>

        <section style={{ marginTop: 16 }}>
          <h3>User Profile</h3>
          <textarea 
            value={userProfile} 
            onChange={(e) => setUserProfile(e.target.value)} 
            rows={6} 
            style={{
              width: '100%',
              padding: '10px 12px',
              border: '1px solid rgba(255,255,255,0.3)',
              borderRadius: '6px',
              background: 'rgba(255,255,255,0.1)',
              color: '#333',
              fontSize: '14px',
              resize: 'vertical',
              boxSizing: 'border-box',
              fontFamily: 'inherit'
            }}
            placeholder="About you, contact info, role, etc." 
          />
        </section>

        <section style={{ marginTop: 16 }}>
          <h3>Upload Resume or CV</h3>
          <div style={{ marginBottom: 8, display: 'flex', alignItems: 'center', gap: '12px' }}>
            <input 
              type="file" 
              accept=".pdf,.docx,.txt" 
              onChange={onUploadFile}
              disabled={uploading}
              placeholder='upload resume'
              style={{
                padding: '8px 12px',
                border: '1px solid rgba(255,255,255,0.3)',
                borderRadius: '6px',
                background: 'rgba(255,255,255,0.1)',
                color: '#333',
                fontSize: '14px'
              }}
            />
            {uploading && <Atom color="#64b5f6" size="small" text="" textColor="" />}
          </div>
          <textarea 
            value={previousResumeText} 
            onChange={(e) => setPreviousResumeText(e.target.value)} 
            rows={10} 
            style={{
              width: '100%',
              padding: '10px 12px',
              border: '1px solid rgba(255,255,255,0.3)',
              borderRadius: '6px',
              background: 'rgba(255,255,255,0.1)',
              color: '#333',
              fontSize: '14px',
              resize: 'vertical',
              boxSizing: 'border-box',
              fontFamily: 'inherit'
            }}
            placeholder="Paste or upload your previous resume text" 
            disabled={uploading}
          />
        </section>

        <section style={{ marginTop: 16 }}>
          <h3>Contact and project links</h3>
          <p>Use one <code>Label | URL</code> per line, for example <code>Portfolio | https://example.com</code> or <code>Local Bridge | https://example.com/local-bridge</code>. Imported PDF links appear here when they have real destinations. Review them before saving.</p>
          <textarea aria-label="Contact and project links" value={contactLinks} onChange={e=>setContactLinks(e.target.value)}
            rows={5} style={{width:'100%',boxSizing:'border-box'}} placeholder="GitHub | https://github.com/example" />
        </section>

        <div style={{ marginTop: 16 }}>
          <Motion.button whileTap={{ scale: 0.98 }} className="btn" onClick={onSave}>Save</Motion.button>
          {saved && <span style={{ marginLeft: 8, color: 'lightgreen' }}>{saved}</span>}
        </div>
      </Motion.div>
    </div>
  );
}

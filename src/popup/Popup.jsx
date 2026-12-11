import { useEffect, useState } from 'react';
import './review.css';
import { storage } from '../utils/storage';
import { exportResumeToPdf, exportResumeToLatex } from '../utils/pdf.js';
import { captureJobFromPage } from '../job-capture.js';
import { companyFromJob, resumeFilename } from '../utils/resume-filename.js';
import { renderResume } from '../resume-view.js';

export default function Popup() {
  const [job,setJob]=useState('');
  const [company,setCompany]=useState('');
  const [exportNote,setExportNote]=useState(null);
  const [focus,setFocus]=useState('');
  const [source,setSource]=useState('');
  const [draft,setDraft]=useState(null);
  const [template,setTemplate]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState('');
  const [key,setKey]=useState(false);
  const [hasSource,setHasSource]=useState(false);
  const [sample,setSample]=useState(false);

  useEffect(()=>{
    const sync=()=>storage.get(['GROQ_API_KEY','userProfile','previousResumeText']).then(data=>{
      setKey(Boolean(data?.GROQ_API_KEY)); setHasSource(Boolean(data?.userProfile?.trim()||data?.previousResumeText?.trim()));
    });
    sync(); window.addEventListener('focus',sync);
    return ()=>window.removeEventListener('focus',sync);
  },[]);

  async function capture() {
    setError('');setBusy('capture');
    try {
      const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
      if(!tab?.id||!tab.url||!/^https?:\/\//i.test(tab.url)) throw new Error('Open the employer’s job listing first, or paste its text below.');
      if(/(^|\.)linkedin\.com$/i.test(new URL(tab.url).hostname)) throw new Error('For LinkedIn, paste the description below or open the employer’s careers page.');
      const [{result}={}] = await chrome.scripting.executeScript({target:{tabId:tab.id},func:captureJobFromPage});
      if(!result?.text) throw new Error('No job description found. Select the description on the page and try again, or paste it below.');
      setJob(result.text); setCompany(companyFromJob(result.text)); setSource(result.source==='selection'?'Selected text':'Read from job tab'); setDraft(null);
    } catch(e){
      setError(e.message.includes('Cannot access')?'Brave won’t let this page be read. Paste the description below.':e.message);
    } finally{setBusy('');}
  }

  async function generate() {
    setError(''); setDraft(null); setExportNote(null); setBusy('generate');
    try{
      const [settings,localTemplate]=await Promise.all([
        storage.get(['userProfile','previousResumeText','contactLinks']),
        fetch(chrome.runtime.getURL('raw_template.html')).then(r=>{if(!r.ok)throw new Error('The local preview template failed to load.');return r.text();}),
      ]);
      const reply=await chrome.runtime.sendMessage({type:'GENERATE_RESUME',payload:{
        profile:sample?'Ada Example | Bengaluru, India | ada@example.com':settings?.userProfile||'',
        previousResume:sample?'Software Engineer at Example Studio, 2024–2026. Built React dashboards that combine order data and inventory reports. Wrote REST API integrations using TypeScript. Built a Kotlin Android app to sync files between two devices. Skills: React, TypeScript, REST APIs, Kotlin.':settings?.previousResumeText||'',
        contactLinks:sample?'Portfolio | https://example.com/\nGitHub | https://github.com/example':settings?.contactLinks||'',jobDescription:job,focus,
      }});
      if(!reply?.ok) throw new Error(reply?.error||'Could not generate a résumé.');
      setDraft(reply.resume); setTemplate(localTemplate);
      setCompany(current=>current.trim()?current:reply.resume.tailoring?.company||companyFromJob(job));
    } catch(e){setError(e.message);}
    finally{setBusy('');}
  }

  function updateBullet(section,entry,index,text){
    setExportNote(null);
    setDraft(previous=>({...previous,sections:previous.sections.map((s,i)=>i!==section?s:{
      ...s,entries:s.entries.map((e,j)=>j!==entry?e:{...e,bullets:e.bullets.map((b,k)=>k===index?text:b)}),
    })}));
  }

  async function exportDraft(kind){
    setError('');setExportNote(null);setBusy(kind);
    try {
      const ready={...draft,sections:draft.sections.flatMap(s=>{
        const entries=s.entries.map(e=>({...e,bullets:e.bullets.map(b=>b.trim()).filter(Boolean)}))
          .filter(e=>e.title||e.detail||e.bullets.length);
        return entries.length?[{...s,entries}]:[];
      })};
      if(!/[\p{L}\p{N}]/u.test(company)) {
        document.getElementById('company-name')?.focus();
        throw new Error('Enter the company name to export your résumé.');
      }
      const filename=resumeFilename(company,kind==='pdf'?'pdf':'tex');
      const result=await (kind==='pdf'?exportResumeToPdf(ready,filename):exportResumeToLatex(ready,filename));
      setExportNote({filename, omitted:result.omitted, resume:result.resume});
    }catch(e){setError(e.message||'Export failed.');}
    finally{setBusy('');}
  }

  function useSample(){
    setSample(!sample);setDraft(null);setError('');
    setCompany(sample?'':'Example Hiring');setExportNote(null);
    if(!sample){setJob('Frontend Engineer at Example Hiring. Build React dashboards for inventory and order tracking. Integrate REST APIs using TypeScript. Kubernetes experience preferred.');setSource('Sample job');}
    else if(source==='Sample job'){setJob('');setSource('');}
  }

  const report=draft?.tailoring;
  return <main className="resume-app">
    <header className="app-head"><div><p className="kicker">RÉSUMÉ WORKBENCH</p><h1>AI Presume</h1></div>
      <button className="secondary" onClick={()=>chrome.runtime.openOptionsPage()}>Options</button></header>
    <div className="panel">
      <button className="secondary" onClick={useSample} disabled={!!busy}>{sample?"Exit sample mode":"Try with sample data"}</button>
      {sample&&<p className="quiet">Sample mode: your saved résumé and profile won’t be sent. This uses your configured Groq key.</p>}
      <div className="between job-row"><label htmlFor="job-context">Target job</label>
        <button className="secondary" onClick={capture} disabled={!!busy}>{busy==='capture'?'Reading…':'Read job tab'}</button></div>
      <textarea id="job-context" rows={6} maxLength={24000} value={job} onChange={e=>{setJob(e.target.value);setCompany(companyFromJob(e.target.value));setSource('Pasted text');setDraft(null);}}
        placeholder="Paste the role, company, responsibilities and requirements." disabled={busy==='generate'}/>
      {source&&<p className="quiet" aria-live="polite">{source} · {job.trim().length.toLocaleString()} characters</p>}
      <label htmlFor="company-name">Company <small>used in the export filename</small></label>
      <input id="company-name" maxLength={120} value={company} onChange={e=>setCompany(e.target.value)} placeholder="Auto-filled when found in the listing" disabled={!!busy}/>
      <label htmlFor="focus-context">Emphasis <small>optional</small></label>
      <input id="focus-context" maxLength={800} value={focus} onChange={e=>{setFocus(e.target.value);setDraft(null);}} placeholder="E.g. lead with Android and file-transfer projects" disabled={busy==='generate'}/>
      <p className="quiet">Reading a tab stays local. Generate sends the job text and {sample?'the sample résumé':'your résumé/profile text'} to Groq. Links and recognized phone and email details stay local.</p>
      <button className="primary" disabled={!!busy||!key||(!sample&&!hasSource)||job.trim().length<40} onClick={generate}>
        {busy==='generate'?'Tailoring résumé…':'Generate tailored résumé'}
      </button>
      {!key||(!sample&&!hasSource)?<p className="quiet" role="status">{!key?'Add a Groq key in Options. ':''}{!sample&&!hasSource?'Save your current résumé or profile in Options.':''}</p>:null}
    </div>
    {error&&<p role="alert" className="error">{error}</p>}
    {draft&&<>
      <div className="panel" aria-live="polite">
        <p className="kicker">TAILORING REVIEW</p><h2>{report?.role||'Match to this job'}</h2>
        {report?.matches?.length?<ul className="fit">{report.matches.map((m,i)=><li key={i}><strong>{m.requirement}</strong><span>{m.evidence}</span></li>)}</ul>
          :<p className="quiet">No strong evidence matches were verified. Check the résumé and job text before using this draft.</p>}
        {report?.gaps?.length?<p className="quiet"><strong>Not supported by your résumé:</strong> {report.gaps.join(' · ')}</p>:null}
        {report?.usedOriginal?<p className="quiet">Groq’s rewrites couldn’t be verified. This draft keeps the original wording and prioritizes the matching evidence.</p>:null}
        {report?.removed>0?<p className="quiet">{report.removed} proposed {report.removed===1?'item was':'items were'} withheld because the wording wasn’t supported by the cited source.</p>:null}
        <details><summary>Review or edit generated bullets</summary>
          {draft.sections.map((s,si)=>s.entries.map((e,ei)=>e.bullets.map((b,bi)=>{
            const id='bullet-'+si+'-'+ei+'-'+bi;
            return <div className="review-line" key={id}>
              <label htmlFor={id}>{s.title}{e.title?' · '+e.title:''}</label>
              <textarea id={id} rows={2} value={b} onChange={ev=>updateBullet(si,ei,bi,ev.target.value)} />
              {e.bulletEvidence?.[bi]&&<><p className="quiet">Source: {e.bulletEvidence[bi]}</p>
                <button className="secondary" onClick={()=>updateBullet(si,ei,bi,e.bulletEvidence[bi])}>Use original wording</button></>}
            </div>;
          })))}
        </details>
      </div>
      <section className="panel"><div className="between"><h2>Résumé preview</h2><div className="actions">
        <button className="primary" onClick={()=>exportDraft('pdf')} disabled={!!busy}>Export PDF</button>
        <button className="secondary" onClick={()=>exportDraft('latex')} disabled={!!busy}>Export LaTeX</button>
      </div></div>{exportNote&&<p className="quiet" role="status">{exportNote.filename}{exportNote.omitted>0?
        ' · Left out '+exportNote.omitted+' lower-priority '+(exportNote.omitted===1?'bullet':'bullets')+' to fit one page. Your full draft is still in Review.':''}</p>}
        <iframe title="resume" sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox" srcDoc={renderResume(exportNote?.resume||draft,template)}/>
      </section>
    </>}
  </main>;
}

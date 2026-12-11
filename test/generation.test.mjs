import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMessages, generateOnGroq, GROQ_MODEL, groundResume, validateResume } from '../src/groq.js';
import { renderResume } from '../src/resume-view.js';

const resume = 'Ada Example. Software Engineer at Example Company. Built React reports. Wrote TypeScript API integrations. Reduced build time by 10%.';
const payload = { profile:'Ada Example · ada@example.com', previousResume:resume, focus:'Lead with frontend work', jobDescription:'Frontend Engineer at Example. Build React reports. Must know React. Java preferred.' };
const response = (value, reason='stop') => Response.json({choices:[{finish_reason:reason,message:{content:JSON.stringify(value)}}]});
const applicant={profile:payload.profile,resume};
const sample = (term='React', requirement='Build React reports', evidence='Built React reports.') => ({
  name:'Ada Example',headline:'Software Engineer',role:'Frontend Engineer',
  contacts:[{label:'Email',href:'mailto:ada@example.com'},{label:'Unknown',href:'https://not-in-source.example'}],
  matches:[{requirement,evidence}],gaps:['Java preferred','Not in posting'],
  sections:[{title:'Experience',entries:[{title:'Software Engineer',detail:'Example Company',evidence:'Software Engineer at Example Company.',
    bullets:[{text:'Wrote TypeScript API integrations.',evidence:'Wrote TypeScript API integrations.'},{text:'Built React reports.',evidence:'Built React reports.'},{text:'Improved reporting by 99% with Kubernetes.',evidence:'Built React reports.'},{text:'Managed new infrastructure.',evidence:'Quote not present in source.'}]}]}],
});
const expected = {apiKey:'TEST',fetchImpl:async()=>response(sample())};

test('production Groq request includes full context, distinct fields, and a strict schema', async()=>{
  const out=await generateOnGroq(payload,{apiKey:'TEST',fetchImpl:async(url,options)=>{
    assert.equal(url,'https://api.groq.com/openai/v1/chat/completions');
    const b=JSON.parse(options.body); assert.equal(b.model,GROQ_MODEL);
    assert.equal(b.response_format.json_schema.strict,true);
    assert.ok(!('frequency_penalty' in b));
    const data=JSON.parse(b.messages[1].content);
    assert.equal(data.targetJob,payload.jobDescription);
    assert.equal(data.applicant.resume,resume);assert.equal(data.focus,payload.focus);
    assert.doesNotMatch(options.body,/ada@example\.com/);
    return response(sample());
  }});
  assert.deepEqual(out.contacts,[{label:'ada@example.com',href:'mailto:ada@example.com'}]);
  assert.deepEqual(out.tailoring.gaps,['Java preferred']);
  assert.equal(out.tailoring.removed,2);
});

test('the same applicant ranks different evidence first for two different job descriptions',()=>{
  const front=groundResume(sample(),{applicant,targetJob:payload.jobDescription});
  const backend=groundResume(sample('TypeScript','Write TypeScript API integrations','Wrote TypeScript API integrations.'),{
    applicant,targetJob:'Backend Engineer at Example. Write TypeScript API integrations. Python preferred.',
  });
  assert.equal(front.sections[0].entries[0].bullets[0],'Built React reports.');
  assert.equal(backend.sections[0].entries[0].bullets[0],'Wrote TypeScript API integrations.');
  assert.deepEqual(front.sections[0].entries[0].bullets.sort(),backend.sections[0].entries[0].bullets.sort());
});

test('invalid or incomplete inputs and output fail before rendering', async()=>{
  assert.throws(()=>buildMessages({jobDescription:payload.jobDescription}),/résumé/);
  assert.throws(()=>buildMessages({profile:'Ada',jobDescription:'React'}),/job description/);
  const value=sample(); assert.throws(()=>validateResume({...value,sections:[value.sections[0],value.sections[0]]}),/incomplete/);
  assert.throws(()=>groundResume({...value,name:'Not Ada'},{applicant,targetJob:payload.jobDescription}),/generated name/);
  await assert.rejects(generateOnGroq(payload,{...expected,fetchImpl:async()=>response(sample(),'length')}),/complete/);
});

test('provider errors are actionable and do not echo response payload',async()=>{
  for(const [status,pattern] of [[401,/rejected/],[429,/rate limit/],[503,/temporarily/]]){
    await assert.rejects(generateOnGroq(payload,{...expected,fetchImpl:async()=>new Response('PRIVATE',{status})}),e=>pattern.test(e.message)&&!e.message.includes('PRIVATE'));
  }
  await assert.rejects(generateOnGroq(payload,{...expected,fetchImpl:async()=>{throw new TypeError('PRIVATE');}}),/reach Groq/);
});

test('preview uses text, escapes candidate data, excludes unsupported link protocols',()=>{
  const normalized=groundResume(sample(),{applicant,targetJob:payload.jobDescription});
  const out=renderResume({...normalized,name:'Ada & Co <Draft>',contacts:[{label:'Link',href:'javascript:void(0)'}]},'<style>body { color: black }</style>');
  assert.match(out,/Ada &amp; Co &lt;Draft&gt;/);
  assert.match(out,/<h2>Experience<\/h2>/);
  assert.doesNotMatch(out,/javascript:/);
});

test('evidence IDs resolve and unverifiable Groq rewrites fall back to original wording',()=>{
  const data=JSON.parse(buildMessages(payload)[1].content);
  const id=data.evidence_index.find(x=>x.quote==='Built React reports.').id;
  const direct=sample();
  direct.matches[0].evidence=id;
  direct.sections[0].entries[0].bullets[1].evidence=id;
  const verified=groundResume(direct,data);
  assert.ok(!verified.tailoring.usedOriginal);
  assert.equal(verified.tailoring.matches[0].evidence,'Built React reports.');
  const bogus=sample();
  for(const section of bogus.sections)for(const e of section.entries){
    e.evidence='E999';
    for(const b of e.bullets)b.evidence='E999';
  }
  const backup=groundResume(bogus,data);
  assert.ok(backup.tailoring.usedOriginal);
  assert.equal(backup.sections[0].entries[0].bullets[0],'Built React reports.');
  assert.doesNotMatch(JSON.stringify(backup.sections),/99%|Kubernetes/);
});

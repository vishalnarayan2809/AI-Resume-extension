import test from 'node:test';
import assert from 'node:assert/strict';
import { generateOnGroq } from '../src/groq.js';
import { labelForAnnotation, linkProjects, parseResumeLinks, safeResumeLink } from '../src/resume-links.js';
import { renderResume } from '../src/resume-view.js';

test('keeps original contact and project destinations independent of the model', async()=>{
  const returned={name:'Ada Example',headline:'Engineer',contacts:[{label:'Portfolio',href:'https://wrong.example'}],role:'Engineer',
    matches:[{requirement:'TypeScript',evidence:'Developed TypeScript tools for reporting.'}],gaps:[],
    sections:[{title:'Projects',entries:[{title:'Local Bridge — File sync',detail:'',evidence:'Local Bridge.',bullets:[{text:'Developed TypeScript tools for reporting.',evidence:'Developed TypeScript tools for reporting.'}]}]}]};
  const result=await generateOnGroq({
    profile:'Ada Example\nPhone: +91 99999 99111\nEmail: synthetic@example.org\nPortfolio: https://candidate.example/',
    previousResume:'Local Bridge. Developed TypeScript tools for reporting.',
    contactLinks:'Portfolio | https://candidate.example/\nLocal Bridge | https://github.com/ada/local-bridge?ref=a%20b#readme',
    jobDescription:'Engineer. Develop reliable TypeScript tools and integration tests.',
  },{apiKey:'TEST',fetchImpl:async(_,request)=>{
    for (const privateMarker of ['99999','synthetic@example.org','candidate.example','github.com/ada/local-bridge'])assert.ok(!request.body.includes(privateMarker));
    return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(returned)}}]});
  }});
  assert.deepEqual(result.contacts.map(c=>c.href).sort(),['https://candidate.example/','mailto:synthetic@example.org','tel:+919999999111']);
  assert.equal(result.sections[0].entries[0].href,'https://github.com/ada/local-bridge?ref=a%20b#readme');
  const html=renderResume(result,'');
  assert.match(html,/<h2>Projects<\/h2>/);
  assert.match(html,/href="https:\/\/github\.com\/ada\/local-bridge\?ref=a%20b#readme"/);
  assert.doesNotMatch(html,/wrong\.example/);
});

test('legacy PDF import can restore label-free annotated URLs, and unknown project labels stay unlinked',()=>{
  const model=parseResumeLinks({resume:'Ada Example\nProjects\nLocal Bridge\nLinks in the original résumé:\nhttps://github.com/ada/local-bridge\nhttps://linkedin.com/in/ada\nhttps://github.com/ada\nhttps://portfolio.example/'});
  assert.deepEqual(model.contacts.map(c=>c.label),['LinkedIn','GitHub','portfolio.example']);
  assert.equal(model.projects[0].label,'local bridge');
  const [section]=linkProjects([{title:'Selected Projects',entries:[{title:'Local Bridge'},{title:'Other'}]}],model.projects);
  assert.equal(section.title,'Projects');
  assert.equal(section.entries[0].href,'https://github.com/ada/local-bridge');
  assert.equal(section.entries[1].href,undefined);
});

test('rejects executable links and reads labels from PDF annotations',()=>{
  assert.equal(safeResumeLink('javascript:void(0)'),'');
  assert.equal(safeResumeLink('https://someone:password@example.org/'),'');
  assert.equal(labelForAnnotation({rect:[84,705,120,717]},[
    {str:'Email',transform:[1,0,0,1,85,707],width:15,height:10},
    {str:'Unrelated',transform:[1,0,0,1,85,687],width:30,height:10},
    {str:'GitHub',transform:[1,0,0,1,133,707],width:20,height:10},
  ]),'Email');
});

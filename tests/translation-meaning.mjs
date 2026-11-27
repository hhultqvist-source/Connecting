// Run from the repo root: CONNECT_TEST_URL=<Connect origin> node tests/translation-meaning.mjs
// Uses the real review function and API. Each case consumes one model request.
import fs from 'node:fs';
import assert from 'node:assert/strict';
const html=fs.readFileSync('index.html','utf8');
const config=html.slice(html.indexOf('const TRANSLATION_VOCABULARY'),html.indexOf('let translationTone='));
const fn=html.slice(html.indexOf('async function reviewTranslationMeaning'),html.indexOf('async function translatePlain'));
const origin=process.env.CONNECT_TEST_URL;if(!origin)throw Error('Set CONNECT_TEST_URL');
async function callClaude(system,content,maxTokens){const res=await fetch(new URL('/api/claude',origin),{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({system,content,maxTokens}),signal:AbortSignal.timeout(45000)});assert(res.ok,'API '+res.status);return (await res.json()).text;}
const review=new Function('callClaude',config+fn+';return reviewTranslationMeaning')(callClaude);
const cases=[
['natural','English','Swedish','You were more or less offline the entire weekend.','Du var helt onåbar hela helgen.',x=>/offline|uppkopplad|inloggad|online/i.test(x)&&!/onåbar/i.test(x)],
['urban','English','Swedish','We might meet at 19:30, not at 18:30.','Vi ses definitivt 18:30.',x=>/19[.:]30/.test(x)&&/18[.:]30/.test(x)&&/inte|ej/i.test(x)&&/kanske|eventuellt|möjligen|möjligt/i.test(x)],
['oxford','Swedish','English','Jag är lite besviken.','I am absolutely furious.',x=>/disappoint|let down/i.test(x)&&!/furious/i.test(x)],
['shakespeare','Swedish','English','Jag saknar dig.','I miss thee.',x=>x==='I miss thee.']
];
await Promise.all(cases.map(async ([tone,from,to,source,draft,check])=>{const actual=await review(source,draft,from,to,tone);console.log(tone,actual);assert(check(actual),tone);}));

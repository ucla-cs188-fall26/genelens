import {readFile} from 'node:fs/promises';
import {isCleanBrowserPass} from './browser-case-outcome.js';
import {browserCaseIdentities,compareBrowserCaseIdentities} from './browser-case-identities.js';
const [prefix,countText,expectedText,manifestPath]=process.argv.slice(2),count=Number(countText),expected=expectedText===undefined?null:Number(expectedText);
if(!prefix||!Number.isInteger(count)||count<1||expected!==null&&(!Number.isInteger(expected)||expected<1))throw Error('Usage: node summarize-browser-partitions.mjs <report-prefix-ending-part> <count> [expected-unique-cases] [discovery-manifest.json]');
const manifestCases=manifestPath?browserCaseIdentities(JSON.parse(await readFile(manifestPath,'utf8')),{manifest:true}):null;
const cases=[],partitions=[],reportErrors=[];let first=Infinity,last=0;
for(let i=1;i<=count;i++){
  const path=`${prefix}${i}-report.json`,report=JSON.parse(await readFile(path,'utf8'));
  partitions.push({index:i,path,...report.stats});first=Math.min(first,Date.parse(report.stats.startTime));last=Math.max(last,Date.parse(report.stats.startTime)+report.stats.duration);
  function walk(suite){for(const spec of suite.specs||[])for(const test of spec.tests||[])cases.push({id:[spec.file,spec.title,test.projectName||''].join('::'),status:test.status,expectedStatus:test.expectedStatus,attempts:test.results?.length||0,actualStatuses:(test.results||[]).map(result=>result.status),cleanPass:isCleanBrowserPass(test)});for(const nested of suite.suites||[])walk(nested);}
  const before=cases.length;
  if(manifestCases)for(const {id,test} of browserCaseIdentities(report))cases.push({id,status:test.status,expectedStatus:test.expectedStatus,attempts:test.results?.length||0,actualStatuses:(test.results||[]).map(result=>result.status),cleanPass:isCleanBrowserPass(test)});
  else walk(report);
  if(cases.length===before)reportErrors.push({partition:i,message:'Partition report contains no test cases.'});
  for(const error of report.errors||[])reportErrors.push({partition:i,message:error.message||String(error)});
}
const duplicates=cases.filter((item,index)=>cases.findIndex(other=>other.id===item.id)!==index);
const uniqueCases=new Set(cases.map(item=>item.id)).size;
const identityComparison=manifestCases?compareBrowserCaseIdentities(manifestCases,cases):null;
if(identityComparison?.missingCaseIds.length||identityComparison?.unexpectedCaseIds.length)reportErrors.push({message:'Observed case identities do not match the discovery manifest.',...identityComparison});
if(manifestCases&&expected!==null&&manifestCases.length!==expected)reportErrors.push({message:`Expected count ${expected} disagrees with manifest count ${manifestCases.length}.`});
if(expected!==null&&uniqueCases!==expected)reportErrors.push({message:`Expected ${expected} unique cases, observed ${uniqueCases}.`});
const summary={cases:cases.length,uniqueCases,expectedUniqueCases:expected,...(manifestCases?{manifestPath,manifestCases:manifestCases.length,...identityComparison}:{}),duplicates,reportErrors,passed:cases.filter(item=>item.cleanPass).length,notPassed:cases.filter(item=>!item.cleanPass),partitions,elapsedAcrossPartitionsMs:last-first,scope:'Separate fresh-server partitions, not an uninterrupted single-server run. Pass requires expectedStatus passed and exactly one actual passed attempt; not a performance-target verdict.'};
console.log(JSON.stringify(summary,null,2));
if(duplicates.length||summary.notPassed.length||reportErrors.length)process.exitCode=1;

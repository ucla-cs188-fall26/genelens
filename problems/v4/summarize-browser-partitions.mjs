import {readFile} from 'node:fs/promises';
const [prefix,countText,expectedText]=process.argv.slice(2),count=Number(countText),expected=expectedText===undefined?null:Number(expectedText);
if(!prefix||!Number.isInteger(count)||count<1||expected!==null&&(!Number.isInteger(expected)||expected<1))throw Error('Usage: node summarize-browser-partitions.mjs <report-prefix-ending-part> <count> [expected-unique-cases]');
const cases=[],partitions=[],reportErrors=[];let first=Infinity,last=0;
for(let i=1;i<=count;i++){
  const path=`${prefix}${i}-report.json`,report=JSON.parse(await readFile(path,'utf8'));
  partitions.push({index:i,path,...report.stats});first=Math.min(first,Date.parse(report.stats.startTime));last=Math.max(last,Date.parse(report.stats.startTime)+report.stats.duration);
  function walk(suite){for(const spec of suite.specs||[])for(const test of spec.tests||[])cases.push({id:[spec.file,spec.title,test.projectName||''].join('::'),status:test.status,attempts:test.results?.length||0});for(const nested of suite.suites||[])walk(nested);}
  const before=cases.length;walk(report);
  if(cases.length===before)reportErrors.push({partition:i,message:'Partition report contains no test cases.'});
  for(const error of report.errors||[])reportErrors.push({partition:i,message:error.message||String(error)});
}
const duplicates=cases.filter((item,index)=>cases.findIndex(other=>other.id===item.id)!==index);
const uniqueCases=new Set(cases.map(item=>item.id)).size;
if(expected!==null&&uniqueCases!==expected)reportErrors.push({message:`Expected ${expected} unique cases, observed ${uniqueCases}.`});
const summary={cases:cases.length,uniqueCases,expectedUniqueCases:expected,duplicates,reportErrors,passed:cases.filter(item=>item.status==='expected').length,notPassed:cases.filter(item=>item.status!=='expected'),partitions,elapsedAcrossPartitionsMs:last-first,scope:'Separate fresh-server partitions, not an uninterrupted single-server run. Expected status is functional test success, not a performance-target verdict.'};
console.log(JSON.stringify(summary,null,2));
if(duplicates.length||summary.notPassed.length||reportErrors.length)process.exitCode=1;

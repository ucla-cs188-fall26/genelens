import {readFile} from 'node:fs/promises';
const [prefix,countText]=process.argv.slice(2),count=Number(countText);
if(!prefix||!Number.isInteger(count)||count<1)throw Error('Usage: node summarize-browser-partitions.mjs <report-prefix-ending-part> <count>');
const cases=[],partitions=[];let first=Infinity,last=0;
for(let i=1;i<=count;i++){
  const path=`${prefix}${i}-report.json`,report=JSON.parse(await readFile(path,'utf8'));
  partitions.push({index:i,path,...report.stats});first=Math.min(first,Date.parse(report.stats.startTime));last=Math.max(last,Date.parse(report.stats.startTime)+report.stats.duration);
  function walk(suite){for(const spec of suite.specs||[])for(const test of spec.tests||[])cases.push({id:[spec.file,spec.title,test.projectName||''].join('::'),status:test.status,attempts:test.results?.length||0});for(const nested of suite.suites||[])walk(nested);}
  walk(report);
}
const duplicates=cases.filter((item,index)=>cases.findIndex(other=>other.id===item.id)!==index);
const summary={cases:cases.length,uniqueCases:new Set(cases.map(item=>item.id)).size,duplicates,passed:cases.filter(item=>item.status==='expected').length,notPassed:cases.filter(item=>item.status!=='expected'),partitions,elapsedAcrossPartitionsMs:last-first,scope:'Separate fresh-server partitions, not an uninterrupted single-server run. Expected status is functional test success, not a performance-target verdict.'};
console.log(JSON.stringify(summary,null,2));
if(duplicates.length||summary.notPassed.length)process.exitCode=1;

import { test, expect } from '@playwright/test';

test('measure live sequence-first zoom requests and actual animation callback timing',async({page},testInfo)=>{
  test.setTimeout(180000);
  const requests=[],errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',request=>{
    if(request.url().includes('/api/region?'))requests.push({url:request.url(),started:Date.now()});
  });
  page.on('response',response=>{
    const request=requests.findLast(r=>r.url===response.url()&&!r.finished);
    if(request){request.finished=Date.now();request.status=response.status();}
  });
  await page.goto('/');
  await expect(page.locator('.scene canvas')).toBeVisible();
  await expect(page.locator('.save-state')).toContainText('all changes saved');
  await expect(page.locator('.region-summary')).toContainText('UCSC');
  const renderer=await page.evaluate(()=>{
    const gl=document.querySelector('.scene canvas').getContext('webgl2');
    const debug=gl?.getExtension('WEBGL_debug_renderer_info');
    return gl ? {renderer:debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER),version:gl.getParameter(gl.VERSION)}:null;
  });
  expect(renderer).not.toBeNull();
  const baseline=await page.evaluate(()=>new Promise(resolve=>{
    const intervals=[];let first,last;
    function frame(time){if(first===undefined)first=time;if(last!==undefined)intervals.push(time-last);last=time;if(time-first>=1500)resolve({duration:time-first,intervals});else requestAnimationFrame(frame);}
    requestAnimationFrame(frame);
  }));
  requests.length=0;
  const zoom=await page.evaluate(()=>new Promise(resolve=>{
    const scene=document.querySelector('.scene'),intervals=[];let first,last,index=0;
    const initial=document.querySelector('.zoom-level').textContent;
    const actions=setInterval(()=>{
      scene.dispatchEvent(new WheelEvent('wheel',{deltaY:index<12?90:-70,bubbles:true,cancelable:true}));
      if(++index===24)clearInterval(actions);
    },50);
    function frame(time){if(first===undefined)first=time;if(last!==undefined)intervals.push(time-last);last=time;if(time-first>=3000&&index>=24)resolve({duration:time-first,intervals,events:index,initial,final:document.querySelector('.zoom-level').textContent});else requestAnimationFrame(frame);}
    requestAnimationFrame(frame);
  }));
  // Move outside the persisted window, ensuring this test exercises a tile.
  for(let i=0;i<8;i++)await page.getByRole('button',{name:'Zoom out',exact:true}).click();
  await expect.poll(()=>requests.filter(r=>new URL(r.url).searchParams.get('tracks')==='false'&&r.status===200).length,{timeout:60000}).toBeGreaterThan(0);
  await expect.poll(()=>requests.filter(r=>new URL(r.url).searchParams.get('tracks')==='true'&&r.status===200).length,{timeout:60000}).toBeGreaterThan(0);
  const overlay=requests.findLast(r=>new URL(r.url).searchParams.get('tracks')==='true'&&r.status===200);
  const key=new URL(overlay.url);
  const sequence=requests.find(r=>{
    const url=new URL(r.url);return r.status===200&&url.searchParams.get('tracks')==='false'&&url.searchParams.get('start')===key.searchParams.get('start')&&url.searchParams.get('end')===key.searchParams.get('end');
  });
  expect(overlay.started).toBeGreaterThanOrEqual(sequence.finished);
  const warm=[];
  for(let i=0;i<3;i++){
    const start=performance.now(),response=await page.request.get(sequence.url);
    expect(response.ok()).toBeTruthy();const result=await response.json();
    warm.push({milliseconds:performance.now()-start,bases:result.sequence.length,tracks:result.tracks.length});
  }
  const clientRequests=requests.filter(r=>r.started<=overlay.finished);
  for(const r of clientRequests){const url=new URL(r.url);expect(Number(url.searchParams.get('end'))-Number(url.searchParams.get('start'))).toBeLessThanOrEqual(100000);}
  expect(clientRequests.length).toBeLessThanOrEqual(12);
  const quietStart=requests.length;await page.waitForTimeout(1500);const quietRequests=requests.length-quietStart;
  expect(quietRequests).toBeLessThanOrEqual(2);
  const summarize=sample=>{
    const sorted=[...sample.intervals].sort((a,b)=>a-b);
    return {durationMs:sample.duration,callbacks:sample.intervals.length+1,meanIntervalMs:sample.intervals.reduce((a,b)=>a+b,0)/sample.intervals.length,p50IntervalMs:sorted[Math.floor(sorted.length*.5)],p95IntervalMs:sorted[Math.floor(sorted.length*.95)],maxIntervalMs:Math.max(...sorted),longIntervalsOver50Ms:sorted.filter(x=>x>50).length};
  };
  await page.screenshot({path:testInfo.outputPath(process.env.BIOLENS_NATIVE_GPU ? 'zoom-performance-native.png' : 'zoom-performance.png'),fullPage:true});
  const summary={measuredAt:new Date().toISOString(),renderer,baseline:summarize(baseline),zoom:summarize(zoom),wheelEvents:zoom.events,initialZoom:zoom.initial,finalZoom:zoom.final,warmSequenceResponses:warm,sequenceLatencyMs:sequence.finished-sequence.started,overlayLatencyMs:overlay.finished-overlay.started,requests:clientRequests.map(r=>({path:new URL(r.url).pathname+new URL(r.url).search,status:r.status,latencyMs:r.finished-r.started})),quietRequests,pageErrors:errors,limitations:`Animation callback timing measures main-thread scheduling, not GPU-presented FPS. ${process.env.BIOLENS_NATIVE_GPU?'Chromium uses its default GPU backend; see the measured renderer string.':'Chromium uses software SwiftShader.'} Uncached remote latency is not established by warm results. UCSC responses are live through the existing server cache.`};
  console.log('PERFORMANCE_SUMMARY '+JSON.stringify(summary));
  await test.info().attach('performance-summary',{body:JSON.stringify(summary,null,2),contentType:'application/json'});
  expect(errors).toEqual([]);
});

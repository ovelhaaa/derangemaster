import fs from 'node:fs';
import { test, expect } from '@playwright/test';
test('M8 cabinet UI, live self-test and physical candidate', async ({page})=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:/Start Audio Engine/i}).click();
 const cabinet=page.getByRole('button',{name:'Synthetic reference cabinet',exact:true});await expect(cabinet).toBeEnabled({timeout:30000});await cabinet.click();
 await expect(page.getByText(/Synthetic guitar speaker FIR v1/)).toBeVisible();
 await page.getByRole('button',{name:'Convolution self-test',exact:true}).click();await expect(page.getByText(/PASS: live AudioContext FIR/)).toBeVisible();
 await page.getByRole('button',{name:/Listening Session/}).click();await page.getByLabel('Listening session',{exact:true}).selectOption({label:'Distortion Character'});
 await page.getByLabel('Listening candidate',{exact:true}).selectOption('2');await page.getByRole('button',{name:'Load baseline A / candidate B'}).click();
 await expect(page.getByLabel('Harshness',{exact:true})).toBeVisible();await page.screenshot({path:'test-results/m8-lab.png',fullPage:true});expect(errors).toEqual([]);
});
test('M8 float headroom remains visible; Aux Amp clamps outside nominal input', async({page},info)=>{
 await page.goto('/');const data=await page.evaluate(async()=>{
 // @ts-ignore
 const {MonitoringGraph,DEFAULT_MONITORING}=await import('/src/audio/MonitoringGraph.ts');
 const results=[];
 for(const [mode, amplitude] of [['direct',2],['aux-amp-ir',2],['aux-amp-ir',1]] as const){
 const ctx=new OfflineAudioContext(1,8192,48000),g=new MonitoringGraph(ctx);const ir=ctx.createBuffer(1,1,48000);ir.getChannelData(0)[0]=1;g.setIr(ir);g.configure(mode,DEFAULT_MONITORING,1);
 const src=ctx.createBufferSource(),b=ctx.createBuffer(1,8192,48000);b.getChannelData(0).fill(amplitude);src.buffer=b;src.connect(g.input);g.output.connect(ctx.destination);src.start();const y=await ctx.startRendering();results.push({mode,mean:y.getChannelData(0).slice(2048,6144).reduce((a,b)=>a+b,0)/4096});}
 return results;
 });fs.writeFileSync(`../artifacts/m8/headroom-${info.project.name}.json`,JSON.stringify(data,null,2));await info.attach('m8-headroom.json',{body:JSON.stringify(data),contentType:'application/json'});expect(data[0].mean).toBeCloseTo(2,5);expect(Math.abs(data[1].mean-Math.tanh(1.72))).toBeLessThan(.002);expect(data[1].mean).toBeCloseTo(data[2].mean,5);
});

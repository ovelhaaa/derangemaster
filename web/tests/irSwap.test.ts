import { afterEach, expect, test, vi } from 'vitest';
import { MonitoringGraph } from '../src/audio/MonitoringGraph';

class Param {
  value=1;
  events: Array<{time:number;value:number;ramp:boolean}>=[];
  setValueAtTime(value:number,time:number) { this.events.push({value,time,ramp:false}); }
  linearRampToValueAtTime(value:number,time:number) { this.events.push({value,time,ramp:true}); }
  setTargetAtTime(value:number,time:number) { this.setValueAtTime(value,time); }
  cancelScheduledValues(time:number) { this.events=this.events.filter(e=>e.time<time); }
  at(time:number) {
    let previous={time:0,value:this.value};
    for(const event of this.events) {
      if(event.time>time) return event.ramp ? previous.value+(event.value-previous.value)*(time-previous.time)/(event.time-previous.time) : previous.value;
      previous=event;
    }
    return previous.value;
  }
}
class Node {
  gain=new Param();buffer:AudioBuffer|null=null;normalize=false;curve:unknown;oversample='none';
  targets=new Set<Node>();
  connect(node:Node) { this.targets.add(node); }
  disconnect(node?:Node) { if(node)this.targets.delete(node);else this.targets.clear(); }
}
class Context {
  currentTime=0;sampleRate=48000;state='running';convolvers:Node[]=[];
  createGain() { return new Node(); }
  createWaveShaper() { return new Node(); }
  createConvolver() { const n=new Node();this.convolvers.push(n);return n; }
}
const ir=(value=1)=>({numberOfChannels:1,sampleRate:48000,duration:1/48000,getChannelData:()=>new Float32Array([value])}) as AudioBuffer;
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();});

test('overlapping IR requests coalesce without breaking complementary gains',async()=>{
  vi.useFakeTimers();vi.stubGlobal('AudioContext',Context);
  const ctx=new Context(),g=new MonitoringGraph(ctx as unknown as AudioContext);
  const initial=ir(),first=ir(),superseded=ir(.75),latest=ir(.5);
  g.setIr(initial);g.setIr(first);
  ctx.currentTime=.005;g.setIr(superseded);
  ctx.currentTime=.010;g.setIr(latest);
  expect(ctx.convolvers.length).toBe(2); // no third contributing path
  expect(g.convolver.buffer).toBe(first);
  expect(()=>g.setIr(ir(NaN))).toThrow('Non-finite IR');
  const weight=(time:number)=>ctx.convolvers.reduce((sum,c)=>sum+[...c.targets].reduce((a,m)=>a+m.gain.at(time),0),0);
  for(let ms=0;ms<=25;ms++)expect(weight(ms/1000)).toBeCloseTo(1,12);
  // Main-thread timers must not finish a fade while audio time is suspended.
  ctx.state='suspended';await vi.advanceTimersByTimeAsync(30);
  expect(ctx.convolvers.length).toBe(2);expect(g.convolver.buffer).toBe(first);
  ctx.state='running';ctx.currentTime=.025;await vi.advanceTimersByTimeAsync(30);
  expect(ctx.convolvers.length).toBe(3);expect(g.convolver.buffer).toBe(latest);
  expect(ctx.convolvers[0].targets.size).toBe(0);
  for(let ms=25;ms<=50;ms++)expect(weight(ms/1000)).toBeCloseTo(1,12);
  ctx.currentTime=.050;await vi.advanceTimersByTimeAsync(30);
  expect(ctx.convolvers.filter(c=>c.targets.size>0).length).toBe(1);
  expect(weight(.075)).toBe(1);
});

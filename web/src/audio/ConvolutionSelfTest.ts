import { MonitoringGraph, DEFAULT_MONITORING } from './MonitoringGraph';
let recorderSerial = 0;
export async function convolutionSelfTest(ctx: AudioContext): Promise<string> {
  if (ctx.state !== 'running') throw new Error('Resume audio before self-test');
  const name = `m8-selftest-${recorderSerial++}`;
  const url = URL.createObjectURL(new Blob([`class Recorder extends AudioWorkletProcessor { process(inputs) { if(inputs[0]?.[0]) this.port.postMessage({frame:currentFrame,data:Array.from(inputs[0][0])}); return true; } } registerProcessor('${name}',Recorder);`], {type:'text/javascript'}));
  let graph: MonitoringGraph | null = null, recorder: AudioWorkletNode | null = null;
  try {
    await ctx.audioWorklet.addModule(url);
    graph = new MonitoringGraph(ctx);
    const ir = ctx.createBuffer(1, 4, ctx.sampleRate); ir.getChannelData(0).set([.25,.5,.25,0]); graph.setIr(ir); graph.configure('ir', DEFAULT_MONITORING, 1);
    recorder = new AudioWorkletNode(ctx, name); graph.output.connect(recorder); recorder.connect(ctx.destination); // recorder outputs silence
    const packets: {frame:number;data:number[]}[] = []; recorder.port.onmessage=e=>packets.push(e.data);
    const source = ctx.createBufferSource(), b=ctx.createBuffer(1,128,ctx.sampleRate);b.getChannelData(0)[0]=1;source.buffer=b;source.connect(graph.input);
    const frame=Math.ceil((ctx.currentTime+.1)*ctx.sampleRate);source.start(frame/ctx.sampleRate);
    await new Promise(r=>setTimeout(r,400));
    const measured=new Float32Array(512);
    for(const p of packets) p.data.forEach((x,i)=>{const j=p.frame+i-frame;if(j>=0&&j<512)measured[j]=x;});
    let error=Infinity,latency=0;
    for(let delay=0;delay<256;delay++) {let err=0;for(let i=0;i<512;i++)err=Math.max(err,Math.abs(measured[i]-([.25,.5,.25][i-delay]||0)));if(err<error){error=err;latency=delay;}}
    if(error>2e-5)throw new Error(`Convolution self-test failed: max error ${error}`);
    return `PASS: live AudioContext FIR, max error ${error.toExponential(2)}, latency ${latency} samples; hardware output not measured`;
  } finally {URL.revokeObjectURL(url);graph?.output.disconnect();recorder?.disconnect();}
}

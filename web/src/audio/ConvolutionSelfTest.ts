import { createLiveAudioCapture } from './LiveAudioCapture';
import { MonitoringGraph, DEFAULT_MONITORING } from './MonitoringGraph';
export async function convolutionSelfTest(ctx: AudioContext): Promise<string> {
  if (ctx.state !== 'running') throw new Error('Resume audio before self-test');
  let graph: MonitoringGraph | null = null;
  let capture: Awaited<ReturnType<typeof createLiveAudioCapture>> | null = null;
  try {
    graph = new MonitoringGraph(ctx);
    const ir = ctx.createBuffer(1, 4, ctx.sampleRate); ir.getChannelData(0).set([.25,.5,.25,0]); graph.setIr(ir); graph.configure('ir', DEFAULT_MONITORING, 1);
    capture = await createLiveAudioCapture(ctx, graph.output, 1);
    const result = await capture.captureImpulse(graph.input);
    const measured = result.channels[0];
    let error=Infinity,latency=0;
    for(let delay=0;delay<256;delay++) {let err=0;for(let i=0;i<512;i++)err=Math.max(err,Math.abs(measured[i]-([.25,.5,.25][i-delay]||0)));if(err<error){error=err;latency=delay;}}
    if(error>2e-5)throw new Error(`Convolution self-test failed: max error ${error}`);
    return `PASS: live AudioContext FIR, max error ${error.toExponential(2)}, latency ${latency} samples; hardware output not measured`;
  } finally {capture?.dispose();graph?.output.disconnect();}
}

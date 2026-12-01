// Radix-2 complex FFT, used off the audio callback for real-cepstrum conversion.
function fft(re: Float64Array, im: Float64Array, inverse=false) {
  const n=re.length;
  for(let i=1,j=0;i<n;i++){let bit=n>>1;for(;j&bit;bit>>=1)j^=bit;j^=bit;if(i<j){[re[i],re[j]]=[re[j],re[i]];[im[i],im[j]]=[im[j],im[i]];}}
  for(let len=2;len<=n;len*=2){const a=(inverse?2:-2)*Math.PI/len,wr=Math.cos(a),wi=Math.sin(a);
    for(let i=0;i<n;i+=len){let r=1,s=0;for(let j=0;j<len/2;j++){const p=i+j,q=p+len/2,tr=r*re[q]-s*im[q],ti=r*im[q]+s*re[q];re[q]=re[p]-tr;im[q]=im[p]-ti;re[p]+=tr;im[p]+=ti;const nr=r*wr-s*wi;s=r*wi+s*wr;r=nr;}}}
  if(inverse)for(let i=0;i<n;i++){re[i]/=n;im[i]/=n;}
}
export function minimumPhase(input: Float32Array): Float32Array<ArrayBuffer> {
  let n=1;while(n<input.length*8)n*=2;
  const re=new Float64Array(n),im=new Float64Array(n);re.set(input);fft(re,im);
  for(let i=0;i<n;i++){re[i]=Math.log(Math.max(1e-9,Math.hypot(re[i],im[i])));im[i]=0;}
  fft(re,im,true);
  for(let i=1;i<n/2;i++)re[i]*=2;
  for(let i=n/2+1;i<n;i++)re[i]=0;
  im.fill(0);fft(re,im);
  for(let i=0;i<n;i++){const mag=Math.exp(re[i]),phase=im[i];im[i]=mag*Math.sin(phase);re[i]=mag*Math.cos(phase);}
  // Complex exponential must use the unmodified phase.
  fft(re,im,true);return Float32Array.from(re.slice(0,input.length));
}

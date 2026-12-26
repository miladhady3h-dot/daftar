/* sound in pieces of 4096; "flush" sends what is left when the recording ends, so the last word is not cut */
registerProcessor('rec',class extends AudioWorkletProcessor{constructor(){super();this.b=new Float32Array(4096);this.n=0;this.off=false;
    this.port.onmessage=()=>{if(this.off)return;this.off=true;if(this.n)this.port.postMessage(this.b.slice(0,this.n));this.port.postMessage('end')}}
  process(i){if(this.off)return false;const c=i[0]&&i[0][0];if(c)for(const v of c){this.b[this.n++]=v;if(this.n===4096){this.port.postMessage(this.b,[this.b.buffer]);this.b=new Float32Array(4096);this.n=0}}return true}});

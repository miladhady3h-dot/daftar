registerProcessor('rec',class extends AudioWorkletProcessor{constructor(){super();this.b=new Float32Array(4096);this.n=0}
  process(i){const c=i[0]&&i[0][0];if(c)for(const v of c){this.b[this.n++]=v;if(this.n===4096){this.port.postMessage(this.b,[this.b.buffer]);this.b=new Float32Array(4096);this.n=0}}return true}});

// Batch mono PCM into ~85–128 ms frames. Flush the tail before committing.
class ScribePCM extends AudioWorkletProcessor {
  constructor(){
    super();
    this.buffer=new Int16Array(sampleRate>=32000?4096:2048);
    this.n=0;
    this.done=false;
    this.port.onmessage=()=>{
      this.done=true;
      this.port.postMessage(this.buffer.slice(0,this.n));
      this.port.postMessage(null);
    };
  }
  process(inputs){
    if(this.done)return false;
    const channel=inputs[0][0];
    if(channel)for(const sample of channel){
      this.buffer[this.n++]=Math.max(-32768,Math.min(32767,sample*32768));
      if(this.n===this.buffer.length){
        this.port.postMessage(this.buffer);
        this.n=0;
      }
    }
    return true;
  }
}
registerProcessor("scribe-pcm",ScribePCM);

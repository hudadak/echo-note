class PCM extends AudioWorkletProcessor {
  data = new Int16Array(512);
  n = 0;
  constructor() {
    super();
    this.port.onmessage = () => {
      if (this.n) this.port.postMessage(this.data.buffer);
      this.port.postMessage(null);
      this.done = true;
    };
  }
  process(inputs) {
    if (this.done) return false;
    for (const x of inputs[0][0] || []) {
      this.data[this.n++] = Math.round(Math.min(1, Math.max(-1, x)) * 32767);
      if (this.n === 512) {
        this.port.postMessage(this.data.buffer, [this.data.buffer]);
        this.data = new Int16Array(512);
        this.n = 0;
      }
    }
    return true;
  }
}
registerProcessor("pcm", PCM);

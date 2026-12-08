// Golden Boot Derby — all sound is synthesized with WebAudio: no audio
// files, no network. A whistle, a boot thump, a crowd swell and a click.

export class Sound {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.master = null;
    this.crowdGain = null;
    this.crowdFilter = null;
  }

  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
      this._startCrowd();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  // The crowd never goes quiet: a low looped murmur under the match
  // that swells with the mood, so the ground feels alive between the
  // whistles instead of silent.
  _startCrowd() {
    const len = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      // Brown-ish noise: soft, no hiss.
      last = (last + (Math.random() * 2 - 1) * 0.02) * 0.98;
      data[i] = last * 3;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    this.crowdFilter = this.ctx.createBiquadFilter();
    this.crowdFilter.type = 'lowpass';
    this.crowdFilter.frequency.value = 400;
    this.crowdGain = this.ctx.createGain();
    this.crowdGain.gain.value = 0.0;
    src.connect(this.crowdFilter);
    this.crowdFilter.connect(this.crowdGain);
    this.crowdGain.connect(this.master);
    src.start();
  }

  // 0 = calm, 1 = bedlam. Called every frame from the game loop.
  setCrowd(mood) {
    if (!this.ctx || !this.crowdGain) return;
    const target = this.muted ? 0 : 0.02 + mood * 0.07;
    this.crowdGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.4);
    if (this.crowdFilter) {
      this.crowdFilter.frequency.setTargetAtTime(300 + mood * 600, this.ctx.currentTime, 0.4);
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }

  _tone(freq, dur, type, vol, slideTo) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  _noise(dur, vol, lowpass) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = lowpass;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start(t0);
  }

  click() { this._tone(660, 0.07, 'triangle', 0.25); }
  kick(power = 1) {
    this._tone(150, 0.1, 'sine', 0.5 * power, 60);
    this._noise(0.08, 0.2 * power, 900);
  }
  whistle(long = false) {
    // A referee's pea whistle: two quick bursts, or one long blast.
    if (long) {
      this._tone(2350, 0.9, 'square', 0.12);
      this._tone(2470, 0.9, 'square', 0.08);
    } else {
      this._tone(2350, 0.16, 'square', 0.12);
      this._tone(2470, 0.16, 'square', 0.08);
      setTimeout(() => this._tone(2350, 0.16, 'square', 0.12), 190);
    }
  }
  cheer() {
    this._noise(1.6, 0.5, 1400);
    this._tone(523, 0.5, 'triangle', 0.12, 784);
    this._tone(659, 0.5, 'triangle', 0.1, 988);
  }
  groan() { this._noise(0.9, 0.25, 500); }
  gasp() {
    // The crowd's "oooh" at a big save: a short rising murmur.
    this._noise(0.5, 0.3, 1800);
    this._tone(392, 0.4, 'triangle', 0.08, 523);
  }
  post() {
    // The ball off the woodwork: a metallic ping, two detuned tones.
    this._tone(1180, 0.28, 'square', 0.1);
    this._tone(1247, 0.28, 'square', 0.07);
    this._noise(0.12, 0.15, 3200);
  }
  goalHorn() {
    this._tone(220, 0.7, 'sawtooth', 0.16, 330);
    this._tone(277, 0.7, 'sawtooth', 0.12, 415);
  }
}

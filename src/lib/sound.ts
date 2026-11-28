export type ChessSoundType = 'move' | 'capture' | 'check' | 'error' | 'complete' | 'hint';

const SAMPLE_URLS: Partial<Record<ChessSoundType, string>> = {
  move: '/sounds/move.mp3',
  capture: '/sounds/capture.mp3',
  error: '/sounds/error.mp3',
};

class SoundEngine {
  private ctx: AudioContext | null = null;
  private buffers: Partial<Record<ChessSoundType, AudioBuffer>> = {};
  private loadingStarted = false;
  private muted = false;

  public setMuted(muted: boolean) {
    this.muted = muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  private getContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (!this.loadingStarted) {
      this.loadingStarted = true;
      void this.preloadSamples();
    }
    return this.ctx;
  }

  private async preloadSamples() {
    const ctx = this.ctx;
    if (!ctx) return;

    const entries = Object.entries(SAMPLE_URLS) as Array<[ChessSoundType, string]>;
    await Promise.all(
      entries.map(async ([key, url]) => {
        try {
          const response = await fetch(url);
          if (!response.ok) return;
          const arrayBuffer = await response.arrayBuffer();
          const decoded = await ctx.decodeAudioData(arrayBuffer);
          this.buffers[key] = decoded;
        } catch {
          // Fallback to synthesized sound if audio file unavailable
        }
      })
    );
  }

  private playBuffer(
    ctx: AudioContext,
    key: ChessSoundType,
    volume = 0.9,
    playbackRate = 1.0
  ): boolean {
    const buffer = this.buffers[key];
    if (!buffer) return false;

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = playbackRate;

    const gain = ctx.createGain();
    gain.gain.value = volume;

    source.connect(gain);
    gain.connect(ctx.destination);
    source.start(0);
    return true;
  }

  private playHtmlAudioFallback(key: ChessSoundType, volume = 0.85): boolean {
    const url = SAMPLE_URLS[key];
    if (!url || typeof Audio === 'undefined') return false;
    try {
      const audio = new Audio(url);
      audio.volume = volume;
      void audio.play();
      return true;
    } catch {
      return false;
    }
  }

  public play(type: ChessSoundType) {
    if (this.muted) return;
    const ctx = this.getContext();
    if (!ctx) {
      this.playHtmlAudioFallback(type);
      return;
    }

    const now = ctx.currentTime;

    switch (type) {
      case 'move':
        if (!this.playBuffer(ctx, 'move', 0.95, 1.0)) {
          if (!this.playHtmlAudioFallback('move', 0.9)) {
            this.playWoodFallback(ctx, now, 190, 0.055, 0.25);
          }
        }
        break;

      case 'capture':
        if (!this.playBuffer(ctx, 'capture', 0.98, 1.0)) {
          if (!this.playHtmlAudioFallback('capture', 0.95)) {
            this.playWoodFallback(ctx, now, 145, 0.075, 0.32);
          }
        }
        break;

      case 'check':
        // Crisp wooden capture/check snap + subtle resonant accent
        if (!this.playBuffer(ctx, 'capture', 0.92, 1.08)) {
          if (!this.playHtmlAudioFallback('capture', 0.9)) {
            this.playWoodFallback(ctx, now, 175, 0.06, 0.24);
          }
        }
        break;

      case 'error':
        if (!this.playBuffer(ctx, 'error', 0.8, 1.0)) {
          if (!this.playHtmlAudioFallback('error', 0.8)) {
            this.playTone(ctx, now, 195, 0.1, 'triangle', 0.12);
          }
        }
        break;

      case 'hint':
        this.playTone(ctx, now, 523.25, 0.11, 'sine', 0.09);
        this.playTone(ctx, now + 0.06, 659.25, 0.14, 'sine', 0.08);
        break;

      case 'complete':
        this.playTone(ctx, now, 523.25, 0.14, 'triangle', 0.12);
        this.playTone(ctx, now + 0.08, 659.25, 0.16, 'triangle', 0.12);
        this.playTone(ctx, now + 0.16, 783.99, 0.24, 'triangle', 0.14);
        break;
    }
  }

  private playWoodFallback(
    ctx: AudioContext,
    startTime: number,
    freq: number,
    duration: number,
    gainPeak: number
  ) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq * 1.4, startTime);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.45, startTime + duration);

    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(gainPeak, startTime + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.01);
  }

  private playTone(
    ctx: AudioContext,
    startTime: number,
    freq: number,
    duration: number,
    type: OscillatorType,
    gainPeak: number
  ) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);

    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(gainPeak, startTime + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.01);
  }
}

export const soundEngine = new SoundEngine();

import { Sound } from './game/sounds.js';

const MASTER_VOLUME = 0.15;
const SILENT_VOLUME = 30;
const MUTED_STORAGE_KEY = 'cathay-is-muted';

// How many times per second the noise generator changes, by noise type.
// Types -4 and -8 followed a tone channel that this game never sets, so they
// use the same speed as types -3 and -7 here.
const NOISE_RATES = {
  1: 6991,
  2: 3496,
  3: 1748,
  4: 1748,
  5: 6991,
  6: 3496,
  7: 1748,
  8: 1748,
};
const NOISE_BUFFER_SECONDS = 5;
// The first bits of the noise generator are not random yet and sound like a
// rattle, so they are skipped.
const SKIPPED_NOISE_BITS = 6000;

// Old television speakers softened high frequencies, in hertz.
const SPEAKER_CUTOFF = 4000;

/** Plays sounds as the TI-99/4A sound chip did: square waves and noise. */
export class SoundPlayer {
  constructor() {
    this.isMuted = this.readMutedSetting();

    this.context = null;
    this.masterGain = null;
    this.noiseBuffers = new Map();

    // Sources that may still be playing. The wind is kept apart because any
    // other sound interrupts it.
    this.effectSources = new Set();
    this.windSources = new Set();
    // When the last effect ends, on the audio clock.
    this.effectsEndTime = 0;

    // Browsers only allow sound once the player has clicked or pressed a key.
    const unlock = () => this.unlock();
    document.addEventListener('click', unlock, { capture: true });
    document.addEventListener('keydown', unlock, { capture: true });

    // Be quiet while the player is looking at another tab.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.context?.suspend();
      } else {
        this.context?.resume();
      }
    });
  }

  /** Turns the sound on, as soon as the browser allows it. */
  unlock() {
    if (this.context === null) {
      this.context = new AudioContext();
      this.masterGain = this.context.createGain();
      this.masterGain
        .connect(this.createSpeakerFilter())
        .connect(this.context.destination);
      this.applyVolume();
    }

    if (this.context.state === 'suspended') {
      this.context.resume();
    }
  }

  createSpeakerFilter() {
    const filter = this.context.createBiquadFilter();

    filter.type = 'lowpass';
    filter.frequency.value = SPEAKER_CUTOFF;
    return filter;
  }

  // --- Mute -----------------------------------------------------------------

  toggleMute() {
    this.isMuted = !this.isMuted;
    this.applyVolume();

    try {
      localStorage.setItem(MUTED_STORAGE_KEY, String(this.isMuted));
    } catch {
      // Storage may be blocked: the setting then lasts until the page closes.
    }
  }

  readMutedSetting() {
    try {
      return localStorage.getItem(MUTED_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  }

  applyVolume() {
    if (this.masterGain !== null) {
      this.masterGain.gain.value = this.isMuted ? 0 : MASTER_VOLUME;
    }
  }

  // --- Playing --------------------------------------------------------------

  /** Plays sounds one after the other, after the effects already playing. */
  play(sounds) {
    if (this.context === null) {
      return;
    }

    this.stopSources(this.windSources);

    for (const sound of sounds) {
      const isWind = sound === Sound.WIND || sound === Sound.ENDLESS_WIND;
      const startTime = Math.max(this.effectsEndTime, this.context.currentTime);

      if (isWind) {
        this.schedule(sound, startTime, this.windSources);
      } else {
        this.effectsEndTime = this.schedule(sound, startTime, this.effectSources);
      }
    }
  }

  stop() {
    this.stopSources(this.effectSources);
    this.stopSources(this.windSources);
    this.effectsEndTime = 0;
  }

  /** Returns how long the effects will still play. The wind doesn't count. */
  getRemainingMilliseconds() {
    if (this.context === null) {
      return 0;
    }

    return Math.max(0, this.effectsEndTime - this.context.currentTime) * 1000;
  }

  stopSources(sources) {
    for (const source of sources) {
      source.stop();
    }

    sources.clear();
  }

  /** Prepares every step of a sound. Returns the time when it ends. */
  schedule(steps, startTime, sources) {
    // One voice for each tone channel and for each type of noise.
    const voices = new Map();
    let time = startTime;

    for (const { length, tones = [], noise } of steps) {
      // Silence every voice, then turn on the ones used by this step.
      for (const voice of voices.values()) {
        voice.gain.gain.setValueAtTime(0, time);
      }

      tones.forEach(({ frequency, volume }, channel) => {
        const voice = this.getVoice(voices, `tone ${channel}`, startTime, () => (
          this.createToneSource()
        ));
        voice.source.frequency.setValueAtTime(frequency, time);
        voice.gain.gain.setValueAtTime(this.toGain(volume), time);
      });

      if (noise) {
        const voice = this.getVoice(voices, `noise ${noise.type}`, startTime, () => (
          this.createNoiseSource(noise.type)
        ));
        voice.gain.gain.setValueAtTime(this.toGain(noise.volume), time);
      }

      time += length / 1000;
    }

    for (const { source, gain } of voices.values()) {
      sources.add(source);
      source.onended = () => {
        sources.delete(source);
        gain.disconnect();
      };

      // An endless sound plays until something stops it.
      if (time !== Infinity) {
        source.stop(time);
      }
    }

    return time;
  }

  getVoice(voices, name, startTime, createSource) {
    if (!voices.has(name)) {
      const source = createSource();
      const gain = this.context.createGain();

      gain.gain.value = 0;
      source.connect(gain).connect(this.masterGain);
      source.start(startTime);
      voices.set(name, { source, gain });
    }

    return voices.get(name);
  }

  /** Each TI-99/4A volume step is one decibel quieter. */
  toGain(volume) {
    return volume >= SILENT_VOLUME ? 0 : 10 ** (-volume / 20);
  }

  // --- Sound sources --------------------------------------------------------

  createToneSource() {
    const source = this.context.createOscillator();

    source.type = 'square';
    return source;
  }

  createNoiseSource(type) {
    if (!this.noiseBuffers.has(type)) {
      this.noiseBuffers.set(type, this.createNoiseBuffer(type));
    }

    const source = this.context.createBufferSource();

    source.buffer = this.noiseBuffers.get(type);
    source.loop = true;
    return source;
  }

  /** Imitates the 15-bit shift register that made noise in the sound chip. */
  createNoiseBuffer(type) {
    const { sampleRate } = this.context;
    const sampleCount = sampleRate * NOISE_BUFFER_SECONDS;
    const buffer = this.context.createBuffer(1, sampleCount, sampleRate);
    const samples = buffer.getChannelData(0);
    const samplesPerShift = sampleRate / NOISE_RATES[-type];

    // Types -5 to -8 are white noise (a hiss). Types -1 to -4 repeat the same
    // 15 bits again and again, which gives a buzz.
    const isWhiteNoise = type <= -5;
    let register = 1 << 14;
    let shiftCount = 0;

    const shiftRegister = () => {
      const lastBit = register & 1;
      const nextToLastBit = (register >> 1) & 1;
      const newBit = isWhiteNoise ? lastBit ^ nextToLastBit : lastBit;

      register = (register >> 1) | (newBit << 14);
    };

    for (let count = 0; count < SKIPPED_NOISE_BITS; count += 1) {
      shiftRegister();
    }

    for (let index = 0; index < sampleCount; index += 1) {
      while (shiftCount < Math.floor(index / samplesPerShift)) {
        shiftRegister();
        shiftCount += 1;
      }

      samples[index] = (register & 1) === 1 ? 1 : -1;
    }

    return buffer;
  }
}

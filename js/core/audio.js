import { getDefaultStorage } from './save.js';

const AUDIO_STORAGE_KEY = 'steel_swarm_audio_v1';

/** Note name to frequency (Hz) for the equal-tempered scale, A4 = 440 Hz. */
const NOTE_FREQUENCIES = {
  'C2': 65.41, 'C#2': 69.30, 'Db2': 69.30, 'D2': 73.42, 'D#2': 77.78, 'Eb2': 77.78,
  'E2': 82.41, 'F2': 87.31, 'F#2': 92.50, 'Gb2': 92.50, 'G2': 98.00, 'G#2': 103.83,
  'Ab2': 103.83, 'A2': 110.00, 'A#2': 116.54, 'Bb2': 116.54, 'B2': 123.47,
  'C3': 130.81, 'C#3': 138.59, 'Db3': 138.59, 'D3': 146.83, 'D#3': 155.56, 'Eb3': 155.56,
  'E3': 164.81, 'F3': 174.61, 'F#3': 185.00, 'Gb3': 185.00, 'G3': 196.00, 'G#3': 207.65,
  'Ab3': 207.65, 'A3': 220.00, 'A#3': 233.08, 'Bb3': 233.08, 'B3': 246.94,
  'C4': 261.63, 'C#4': 277.18, 'Db4': 277.18, 'D4': 293.66, 'D#4': 311.13, 'Eb4': 311.13,
  'E4': 329.63, 'F4': 349.23, 'F#4': 369.99, 'Gb4': 369.99, 'G4': 392.00, 'G#4': 415.30,
  'Ab4': 415.30, 'A4': 440.00, 'A#4': 466.16, 'Bb4': 466.16, 'B4': 493.88,
  'C5': 523.25, 'C#5': 554.37, 'Db5': 554.37, 'D5': 587.33, 'D#5': 622.25, 'Eb5': 622.25,
  'E5': 659.26, 'F5': 698.46, 'F#5': 739.99, 'Gb5': 739.99, 'G5': 783.99, 'G#5': 830.61,
  'Ab5': 830.61, 'A5': 880.00, 'A#5': 932.33, 'Bb5': 932.33, 'B5': 987.77,
  'C6': 1046.50, 'C#6': 1108.73, 'Db6': 1108.73, 'D6': 1174.66, 'D#6': 1244.51, 'Eb6': 1244.51,
  'E6': 1318.51, 'F6': 1396.91, 'F#6': 1479.98, 'Gb6': 1479.98, 'G6': 1567.98, 'G#6': 1661.22,
  'Ab6': 1661.22, 'A6': 1760.00, 'A#6': 1864.66, 'Bb6': 1864.66, 'B6': 1975.53,
};

/**
 * Convert a note name (e.g. "D4", "Bb3") to its frequency in Hz.
 * @param {string} note
 * @returns {number} frequency in Hz, or 440 for unknown notes
 */
function noteToFrequency(note) {
  if (typeof note !== 'string') return 440;
  const freq = NOTE_FREQUENCIES[note];
  return freq !== undefined ? freq : 440;
}

/**
 * Procedural audio built with the Web Audio API. No audio assets, CDNs, or
 * network requests are involved: sound effects are oscillator envelopes and
 * music is a lookahead-scheduled loop of oscillators, all configured in
 * game.json under "audio". Volume preferences are stored under a separate
 * localStorage key so the save schema is untouched.
 */
export class AudioManager {
  /**
   * @param {object} config game.json audio section
   * @param {Storage|null} [storage] localStorage for volume preferences
   */
  constructor(config = {}, storage = null) {
    this.config = config || {};
    this.sounds = this.config.sounds || {};
    this.normalMusicConfig = this.config.music || null;
    this.bossMusicConfig = this.config.musicBoss || null;
    this.musicConfig = this.normalMusicConfig;
    this.currentMusicMode = 'normal';
    this.masterVolume = this.config.masterVolume ?? 0.3;
    this.storage = storage === null ? getDefaultStorage() : storage;
    this.context = null;
    this.musicBus = null;
    const prefs = this.loadPreferences();
    this.sfxVolume = prefs.sfxVolume;
    this.musicVolume = prefs.musicVolume;
    this.lastPlayed = {};

    // Music scheduler state
    this.musicPlaying = false;
    this.musicStep = 0;
    this.nextNoteTime = 0;
    this.schedulerInterval = null;
    this.activeMusicNodes = [];
    this.switchingMusic = false;
  }

  /**
   * @returns {{sfxVolume: number, musicVolume: number}} stored volume preferences
   */
  loadPreferences() {
    const defaults = { sfxVolume: 0.7, musicVolume: 0.5 };
    try {
      const raw = this.storage && this.storage.getItem(AUDIO_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          if (typeof parsed.sfxVolume === 'number') {
            defaults.sfxVolume = Math.max(0, Math.min(1, parsed.sfxVolume));
          }
          if (typeof parsed.musicVolume === 'number') {
            defaults.musicVolume = Math.max(0, Math.min(1, parsed.musicVolume));
          }
        }
      }
    } catch (error) {
      // Storage can be unavailable in private browsing; keep the defaults.
    }
    return defaults;
  }

  /** Persist volume preferences without touching the save schema. */
  savePreferences() {
    try {
      if (this.storage) {
        this.storage.setItem(AUDIO_STORAGE_KEY, JSON.stringify({
          sfxVolume: this.sfxVolume,
          musicVolume: this.musicVolume,
        }));
      }
    } catch (error) {
      // Ignore unavailable storage.
    }
  }

  /** Create or resume the AudioContext. Safe to call outside a user gesture. */
  unlock() {
    if (this.sfxVolume <= 0 && this.musicVolume <= 0) return;
    if (!this.context) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      try {
        this.context = new AudioContextClass();
        // Dedicated bus for music so we can crossfade between tracks.
        this.musicBus = this.context.createGain();
        this.musicBus.gain.value = 1;
        this.musicBus.connect(this.context.destination);
      } catch (error) {
        this.context = null;
        this.musicBus = null;
        return;
      }
    }
    if (this.context.state === 'suspended') {
      this.context.resume().catch(() => {});
    }
  }

  /** @param {number} volume 0-1 @returns {number} the new sfx volume */
  setSfxVolume(volume) {
    this.sfxVolume = Math.max(0, Math.min(1, Number(volume) || 0));
    this.savePreferences();
    if (this.sfxVolume > 0 || this.musicVolume > 0) this.unlock();
    return this.sfxVolume;
  }

  /** @param {number} volume 0-1 @returns {number} the new music volume */
  setMusicVolume(volume) {
    this.musicVolume = Math.max(0, Math.min(1, Number(volume) || 0));
    this.savePreferences();
    if (this.sfxVolume > 0 || this.musicVolume > 0) this.unlock();
    return this.musicVolume;
  }

  /** @returns {number} current sfx volume (0-1) */
  getSfxVolume() {
    return this.sfxVolume;
  }

  /** @returns {number} current music volume (0-1) */
  getMusicVolume() {
    return this.musicVolume;
  }

  /**
   * Play a configured sound effect. Rapid repeats are throttled per sound with
   * the configured minInterval so automatic weapons do not machine-gun audio.
   * A sound with a "layers" array plays all partials simultaneously, which is
   * how metallic clinks are built from inharmonic partials. A "noise" object
   * adds a short filtered noise burst on top, for strike transients.
   * @param {string} name sound key from the audio config
   */
  play(name) {
    if (this.sfxVolume <= 0) return;
    const definition = this.sounds[name];
    if (!definition) return;
    this.unlock();
    if (!this.context || this.context.state !== 'running') return;

    const now = this.context.currentTime;
    const minInterval = definition.minInterval || 0;
    const lastPlayed = this.lastPlayed[name];
    if (minInterval > 0 && lastPlayed !== undefined && now - lastPlayed < minInterval) return;
    this.lastPlayed[name] = now;

    if (definition.noise) {
      this.scheduleNoise(definition.noise, now, this.sfxVolume);
    }

    if (Array.isArray(definition.layers) && definition.layers.length > 0) {
      for (const layer of definition.layers) {
        this.scheduleTone({ ...definition, ...layer }, now, this.sfxVolume);
      }
      return;
    }

    const notes = Array.isArray(definition.notes) && definition.notes.length > 0
      ? definition.notes
      : [definition];
    let offset = 0;
    for (let index = 0; index < notes.length; index++) {
      const note = { ...definition, ...notes[index] };
      delete note.notes;
      const duration = note.duration || 0.1;
      this.scheduleTone(note, now + offset, this.sfxVolume);
      offset += duration + (note.gap || 0);
    }
  }

  /**
   * Schedule a single oscillator note with an exponential volume envelope.
   * @param {object} definition note parameters (type, frequency, duration, volume)
   * @param {number} startTime audio context time to start at
   * @param {number} volumeScale volume multiplier (sfx or music volume)
   * @param {AudioNode} [destination] output node (defaults to context.destination)
   */
  scheduleTone(definition, startTime, volumeScale = 1, destination = null) {
    const context = this.context;
    const duration = definition.duration || 0.1;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = definition.type || 'square';
    const freq = definition.note
      ? noteToFrequency(definition.note)
      : Math.max(1, definition.frequency || 440);
    oscillator.frequency.setValueAtTime(freq, startTime);
    if (definition.endFrequency) {
      oscillator.frequency.exponentialRampToValueAtTime(
        Math.max(1, definition.endFrequency),
        startTime + duration,
      );
    }
    const volume = Math.max(0.0001, (definition.volume ?? 0.3) * this.masterVolume * volumeScale);
    const attack = definition.attack || 0.005;
    const release = definition.release || 0.05;
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(volume, startTime + attack);
    gain.gain.setValueAtTime(volume, startTime + Math.max(attack, duration - release));
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    oscillator.connect(gain);
    gain.connect(destination || context.destination);
    oscillator.start(startTime);
    const stopTime = startTime + duration + 0.05;
    oscillator.stop(stopTime);
    return { oscillator, gain, stopTime };
  }

  /**
   * Schedule a short band-pass-filtered noise burst, used for the sharp
   * transient of metallic strikes. Fully procedural: white noise is generated
   * per call and shaped by a fast exponential decay envelope.
   * @param {object} definition noise parameters (duration, volume, filterFrequency, filterQ)
   * @param {number} startTime audio context time to start at
   * @param {number} volumeScale volume multiplier (sfx or music volume)
   */
  scheduleNoise(definition, startTime, volumeScale = 1) {
    const context = this.context;
    const duration = definition.duration || 0.03;
    const frameCount = Math.max(1, Math.floor(context.sampleRate * duration));
    const buffer = context.createBuffer(1, frameCount, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frameCount; i++) data[i] = Math.random() * 2 - 1;

    const source = context.createBufferSource();
    source.buffer = buffer;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(definition.filterFrequency || 4000, startTime);
    filter.Q.setValueAtTime(definition.filterQ || 1, startTime);
    const gain = context.createGain();
    const volume = Math.max(0.0001, (definition.volume ?? 0.2) * this.masterVolume * volumeScale);
    gain.gain.setValueAtTime(volume, startTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(context.destination);
    source.start(startTime);
    source.stop(startTime + duration + 0.02);
  }

  // ---- Music ----

  /** @returns {boolean} whether music is currently playing */
  isMusicPlaying() {
    return this.musicPlaying;
  }

  /** @returns {string} current music mode ('normal' or 'boss') */
  getMusicMode() {
    return this.currentMusicMode;
  }

  /** Start the procedural music loop with a lookahead scheduler. */
  startMusic() {
    if (!this.musicConfig || this.musicPlaying || this.switchingMusic) return;
    if (this.musicVolume <= 0) return;
    this.unlock();
    if (!this.context || this.context.state !== 'running') return;

    this.musicPlaying = true;
    this.musicStep = 0;
    this.nextNoteTime = this.context.currentTime + 0.1;
    const intervalMs = this.musicConfig.lookaheadInterval || 25;
    this.schedulerInterval = setInterval(() => this.scheduleMusicAhead(), intervalMs);
    this.scheduleMusicAhead();
  }

  /** Stop the music loop and silence any scheduled music notes. */
  stopMusic() {
    this.musicPlaying = false;
    if (this.schedulerInterval !== null) {
      clearInterval(this.schedulerInterval);
      this.schedulerInterval = null;
    }
    // Stop all active music oscillators immediately.
    for (const { oscillator, gain } of this.activeMusicNodes) {
      try {
        gain.gain.cancelScheduledValues(this.context.currentTime);
        gain.gain.setValueAtTime(0.0001, this.context.currentTime);
        oscillator.stop(this.context.currentTime);
      } catch (error) {
        // Node may have already stopped.
      }
    }
    this.activeMusicNodes = [];
  }

  /**
   * Switch to a different music track with a crossfade.
   * @param {string} mode 'normal' or 'boss'
   */
  switchMusic(mode) {
    if (this.switchingMusic) return;
    if (mode === this.currentMusicMode && this.musicPlaying) return;

    const newConfig = mode === 'boss' ? this.bossMusicConfig : this.normalMusicConfig;
    if (!newConfig) return;
    if (this.musicVolume <= 0) {
      this.currentMusicMode = mode;
      this.musicConfig = newConfig;
      return;
    }
    this.unlock();
    if (!this.context || !this.musicBus) {
      this.currentMusicMode = mode;
      this.musicConfig = newConfig;
      return;
    }

    this.switchingMusic = true;
    const fadeTime = newConfig.fadeTime || 0.8;
    const now = this.context.currentTime;

    // Fade out current music.
    this.musicBus.gain.cancelScheduledValues(now);
    this.musicBus.gain.setValueAtTime(this.musicBus.gain.value, now);
    this.musicBus.gain.linearRampToValueAtTime(0.0001, now + fadeTime);

    // After fade-out, swap config and fade in the new track.
    setTimeout(() => {
      this.stopMusic();
      this.currentMusicMode = mode;
      this.musicConfig = newConfig;
      this.musicPlaying = true;
      this.musicStep = 0;
      this.nextNoteTime = this.context.currentTime + 0.1;
      const intervalMs = newConfig.lookaheadInterval || 25;
      this.schedulerInterval = setInterval(() => this.scheduleMusicAhead(), intervalMs);
      this.scheduleMusicAhead();

      const t = this.context.currentTime;
      this.musicBus.gain.cancelScheduledValues(t);
      this.musicBus.gain.setValueAtTime(0.0001, t);
      this.musicBus.gain.linearRampToValueAtTime(1, t + fadeTime);
      this.switchingMusic = false;
    }, fadeTime * 1000);
  }

  /** Schedule all music notes that fall within the lookahead window. */
  scheduleMusicAhead() {
    if (!this.musicPlaying || !this.context) return;
    const aheadTime = this.musicConfig.scheduleAheadTime || 0.1;
    const stepDuration = this.musicConfig.stepDuration || 0.5;
    const loopSteps = this.musicConfig.loopSteps || 32;

    while (this.nextNoteTime < this.context.currentTime + aheadTime) {
      this.scheduleMusicStep(this.musicStep, this.nextNoteTime);
      this.nextNoteTime += stepDuration;
      this.musicStep = (this.musicStep + 1) % loopSteps;
    }
  }

  /**
   * Schedule all track events that start at the given step.
   * @param {number} step current loop step
   * @param {number} time audio context time for this step
   */
  scheduleMusicStep(step, time) {
    const stepDuration = this.musicConfig.stepDuration || 0.5;
    const musicMaster = this.musicConfig.volume ?? 1;
    for (const track of this.musicConfig.tracks || []) {
      for (const event of track.events || []) {
        if (event.step !== step) continue;
        const duration = (event.duration || 1) * stepDuration;
        const nodes = this.scheduleTone({
          type: track.type,
          note: event.note,
          duration,
          volume: track.volume * musicMaster,
          attack: track.attack,
          release: track.release,
        }, time, this.musicVolume, this.musicBus);
        if (nodes) this.activeMusicNodes.push(nodes);
      }
    }
    // Prune finished nodes to avoid unbounded growth.
    const now = this.context.currentTime;
    this.activeMusicNodes = this.activeMusicNodes.filter(({ stopTime }) => stopTime > now);
  }
}

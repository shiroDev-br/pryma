/**
 * Sons dos jogos, sintetizados na hora: nenhum arquivo para baixar e nada carregado
 * fora dos jogos. O contexto de áudio nasce no primeiro som, e cada nota é um
 * oscilador descartável.
 */
const STORAGE_KEY = 'pryma.games.sound';
const MASTER_VOLUME = 0.22;

type Wave = 'sine' | 'square' | 'triangle' | 'sawtooth';

interface Note {
  /** Hz; com `to`, desliza até lá. */
  from: number;
  to?: number;
  /** Segundos. */
  length: number;
  /** Segundos depois do início do efeito. */
  at?: number;
  wave?: Wave;
  volume?: number;
}

/** Melodias próprias, não as do fliperama original. */
const EFFECTS = {
  // Cobrinha
  eat: [{ from: 620, to: 880, length: 0.07, wave: 'square', volume: 0.35 }],
  bite: [
    { from: 300, to: 700, length: 0.08, wave: 'sawtooth', volume: 0.5 },
    { from: 700, to: 1100, length: 0.1, at: 0.07, wave: 'square', volume: 0.4 },
  ],
  bitten: [{ from: 420, to: 130, length: 0.2, wave: 'sawtooth', volume: 0.6 }],
  death: [
    { from: 440, to: 300, length: 0.16, wave: 'square', volume: 0.5 },
    { from: 300, to: 200, length: 0.18, at: 0.15, wave: 'square', volume: 0.5 },
    { from: 200, to: 80, length: 0.32, at: 0.32, wave: 'square', volume: 0.5 },
  ],
  // PacMan
  wakaLow: [{ from: 240, to: 420, length: 0.07, wave: 'triangle', volume: 0.75 }],
  wakaHigh: [{ from: 420, to: 240, length: 0.07, wave: 'triangle', volume: 0.75 }],
  power: [
    { from: 300, to: 900, length: 0.14, wave: 'square', volume: 0.4 },
    { from: 500, to: 1100, length: 0.14, at: 0.12, wave: 'square', volume: 0.4 },
  ],
  ghost: [{ from: 180, to: 1300, length: 0.26, wave: 'square', volume: 0.45 }],
  bonus: [
    { from: 880, length: 0.07, wave: 'square', volume: 0.4 },
    { from: 1175, length: 0.07, at: 0.07, wave: 'square', volume: 0.4 },
    { from: 1568, length: 0.11, at: 0.14, wave: 'square', volume: 0.4 },
  ],
  extraLife: [
    { from: 659, length: 0.09, wave: 'square', volume: 0.4 },
    { from: 880, length: 0.09, at: 0.09, wave: 'square', volume: 0.4 },
    { from: 1319, length: 0.18, at: 0.18, wave: 'square', volume: 0.4 },
  ],
  caught: [
    { from: 900, to: 500, length: 0.2, wave: 'square', volume: 0.45 },
    { from: 760, to: 400, length: 0.2, at: 0.2, wave: 'square', volume: 0.45 },
    { from: 620, to: 300, length: 0.2, at: 0.4, wave: 'square', volume: 0.45 },
    { from: 480, to: 160, length: 0.34, at: 0.6, wave: 'square', volume: 0.45 },
  ],
  start: [
    { from: 523, length: 0.13, wave: 'square', volume: 0.4 },
    { from: 659, length: 0.13, at: 0.15, wave: 'square', volume: 0.4 },
    { from: 784, length: 0.13, at: 0.3, wave: 'square', volume: 0.4 },
    { from: 1047, length: 0.13, at: 0.45, wave: 'square', volume: 0.4 },
    { from: 784, length: 0.13, at: 0.6, wave: 'square', volume: 0.4 },
    { from: 1047, length: 0.3, at: 0.75, wave: 'square', volume: 0.4 },
  ],
  cleared: [
    { from: 784, length: 0.1, wave: 'square', volume: 0.4 },
    { from: 988, length: 0.1, at: 0.11, wave: 'square', volume: 0.4 },
    { from: 1175, length: 0.1, at: 0.22, wave: 'square', volume: 0.4 },
    { from: 1568, length: 0.28, at: 0.33, wave: 'square', volume: 0.4 },
  ],
  // Freeway
  cluck: [{ from: 900, to: 620, length: 0.04, wave: 'triangle', volume: 0.4 }],
  honk: [
    { from: 330, length: 0.11, wave: 'sawtooth', volume: 0.45 },
    { from: 415, length: 0.17, at: 0.12, wave: 'sawtooth', volume: 0.45 },
  ],
  // Frostbite
  frostHop: [{ from: 520, to: 980, length: 0.06, wave: 'triangle', volume: 0.45 }],
  splash: [
    { from: 700, to: 120, length: 0.22, wave: 'sawtooth', volume: 0.45 },
    { from: 260, to: 70, length: 0.26, at: 0.12, wave: 'triangle', volume: 0.6 },
  ],
  // Faixa Preta
  swing: [{ from: 520, to: 180, length: 0.06, wave: 'triangle', volume: 0.3 }],
  swingLow: [{ from: 340, to: 110, length: 0.09, wave: 'triangle', volume: 0.35 }],
  impact: [
    { from: 210, to: 60, length: 0.09, wave: 'sawtooth', volume: 0.7 },
    { from: 900, to: 300, length: 0.04, wave: 'square', volume: 0.3 },
  ],
  clank: [
    { from: 1500, to: 1300, length: 0.05, wave: 'square', volume: 0.3 },
    { from: 1950, to: 1700, length: 0.05, at: 0.02, wave: 'square', volume: 0.2 },
  ],
  ouch: [{ from: 360, to: 90, length: 0.18, wave: 'sawtooth', volume: 0.6 }],
  // River Raid
  shot: [{ from: 1400, to: 500, length: 0.09, wave: 'square', volume: 0.3 }],
  boom: [
    { from: 160, to: 40, length: 0.35, wave: 'sawtooth', volume: 0.7 },
    { from: 90, to: 30, length: 0.4, at: 0.05, wave: 'square', volume: 0.5 },
  ],
  refuel: [{ from: 700, to: 900, length: 0.05, wave: 'triangle', volume: 0.45 }],
  lowFuel: [
    { from: 880, length: 0.12, wave: 'square', volume: 0.35 },
    { from: 880, length: 0.12, at: 0.22, wave: 'square', volume: 0.35 },
    { from: 880, length: 0.12, at: 0.44, wave: 'square', volume: 0.35 },
  ],
  // Fliperama Atari
  blip: [{ from: 960, length: 0.05, wave: 'square', volume: 0.35 }],
  blop: [{ from: 480, length: 0.05, wave: 'square', volume: 0.35 }],
  brick: [{ from: 700, to: 820, length: 0.05, wave: 'square', volume: 0.3 }],
  march1: [{ from: 98, length: 0.08, wave: 'square', volume: 0.5 }],
  march2: [{ from: 82, length: 0.08, wave: 'square', volume: 0.5 }],
  laser: [{ from: 1800, to: 300, length: 0.12, wave: 'sawtooth', volume: 0.25 }],
  thrust: [{ from: 70, to: 55, length: 0.08, wave: 'sawtooth', volume: 0.35 }],
  warp: [{ from: 200, to: 1600, length: 0.25, wave: 'triangle', volume: 0.4 }],
  catchBomb: [{ from: 1100, to: 1400, length: 0.05, wave: 'triangle', volume: 0.45 }],
  jump: [{ from: 300, to: 760, length: 0.12, wave: 'square', volume: 0.3 }],
  pickup: [
    { from: 988, length: 0.06, wave: 'square', volume: 0.35 },
    { from: 1319, length: 0.12, at: 0.06, wave: 'square', volume: 0.35 },
  ],
  crash: [
    { from: 400, to: 60, length: 0.4, wave: 'sawtooth', volume: 0.6 },
    { from: 1200, to: 200, length: 0.15, wave: 'square', volume: 0.25 },
  ],
  pager: [
    { from: 2093, length: 0.06, wave: 'square', volume: 0.25 },
    { from: 2093, length: 0.06, at: 0.1, wave: 'square', volume: 0.25 },
  ],
  // 2048 e memória
  slide: [{ from: 200, to: 150, length: 0.05, wave: 'triangle', volume: 0.5 }],
  merge: [{ from: 440, to: 760, length: 0.09, wave: 'triangle', volume: 0.7 }],
  flip: [{ from: 520, to: 640, length: 0.05, wave: 'triangle', volume: 0.6 }],
  match: [
    { from: 660, length: 0.08, wave: 'triangle', volume: 0.7 },
    { from: 990, length: 0.13, at: 0.08, wave: 'triangle', volume: 0.7 },
  ],
  miss: [{ from: 240, to: 170, length: 0.15, wave: 'triangle', volume: 0.6 }],
  win: [
    { from: 659, length: 0.1, wave: 'square', volume: 0.4 },
    { from: 784, length: 0.1, at: 0.1, wave: 'square', volume: 0.4 },
    { from: 988, length: 0.1, at: 0.2, wave: 'square', volume: 0.4 },
    { from: 1319, length: 0.3, at: 0.3, wave: 'square', volume: 0.4 },
  ],
} satisfies Record<string, Note[]>;

export type GameSound = keyof typeof EFFECTS;

interface WebkitWindow {
  webkitAudioContext?: typeof AudioContext;
}

let context: AudioContext | null = null;
let master: GainNode | null = null;
let enabled: boolean | null = null;
let lastResumeAt = 0;

function audio(): AudioContext | null {
  if (!context) {
    const Context = window.AudioContext ?? (window as unknown as WebkitWindow).webkitAudioContext;
    if (!Context) return null;
    context = new Context();
    master = context.createGain();
    master.gain.value = MASTER_VOLUME;
    master.connect(context.destination);
  }
  // O navegador só libera o som depois de um toque ou tecla. Uma tentativa por
  // segundo: o motor pede som a cada quadro, e cada recusa vira aviso no console.
  if (context.state === 'suspended' && Date.now() - lastResumeAt > 1000) {
    lastResumeAt = Date.now();
    void context.resume();
  }
  return context;
}

export function isSoundEnabled(): boolean {
  if (enabled === null) {
    try {
      enabled = window.localStorage.getItem(STORAGE_KEY) !== 'off';
    } catch {
      enabled = true;
    }
  }
  return enabled;
}

export function setSoundEnabled(value: boolean): void {
  enabled = value;
  try {
    window.localStorage.setItem(STORAGE_KEY, value ? 'on' : 'off');
  } catch {
    // Sem armazenamento, a escolha vale até fechar o app.
  }
  if (!value) {
    stopLoop();
    setEngine(null);
  }
}

export function playSound(name: GameSound): void {
  if (!isSoundEnabled()) return;
  const ctx = audio();
  if (!ctx || !master) return;
  try {
    for (const note of EFFECTS[name] as Note[]) {
      const start = ctx.currentTime + (note.at ?? 0);
      const end = start + note.length;
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = note.wave ?? 'square';
      oscillator.frequency.setValueAtTime(note.from, start);
      if (note.to) oscillator.frequency.linearRampToValueAtTime(note.to, end);
      // Sobe e desce rápido: corte seco de oscilador faz um estalo.
      const volume = note.volume ?? 0.5;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(volume, start + 0.005);
      gain.gain.setValueAtTime(volume, Math.max(start + 0.005, end - 0.015));
      gain.gain.linearRampToValueAtTime(0.0001, end);
      oscillator.connect(gain);
      gain.connect(master);
      oscillator.start(start);
      oscillator.stop(end);
    }
  } catch {
    // Som nunca pode derrubar o jogo.
  }
}

/* ── Música: melodias próprias, num laço de oscilador por nota ─────────── */

export interface MusicTrack {
  bpm: number;
  /** Uma nota MIDI por colcheia; 0 é pausa. */
  lead: number[];
  bass: number[];
}

const MUSIC_AHEAD_SECONDS = 0.3;
const MUSIC_TICK_MS = 120;

let musicTrack: MusicTrack | null = null;
let musicTimer: ReturnType<typeof setInterval> | null = null;
let musicStep = 0;
let musicAt = 0;

function musicNote(ctx: AudioContext, note: number, start: number, length: number, wave: Wave, volume: number): void {
  if (!note || !master) return;
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  oscillator.type = wave;
  oscillator.frequency.value = 440 * 2 ** ((note - 69) / 12);
  gain.gain.setValueAtTime(volume, start);
  gain.gain.linearRampToValueAtTime(0.0001, start + length);
  oscillator.connect(gain);
  gain.connect(master);
  oscillator.start(start);
  oscillator.stop(start + length);
}

/** Agenda só um pouco à frente: desligar o som ou a música corta em menos de meio segundo. */
function scheduleMusic(): void {
  const track = musicTrack;
  const ctx = track ? audio() : null;
  if (!track || !ctx) return;
  const stepLength = 30 / track.bpm;
  if (musicAt < ctx.currentTime) musicAt = ctx.currentTime + 0.02;
  while (musicAt < ctx.currentTime + MUSIC_AHEAD_SECONDS) {
    if (isSoundEnabled()) {
      musicNote(ctx, track.lead[musicStep % track.lead.length] ?? 0, musicAt, stepLength * 0.9, 'square', 0.13);
      musicNote(ctx, track.bass[musicStep % track.bass.length] ?? 0, musicAt, stepLength * 0.8, 'triangle', 0.34);
    }
    musicStep += 1;
    musicAt += stepLength;
  }
}

/** Troca a música; `null` para. Repetir a faixa que já toca não faz nada. */
export function playMusic(track: MusicTrack | null): void {
  if (track === musicTrack) return;
  if (musicTimer) clearInterval(musicTimer);
  musicTimer = null;
  musicTrack = track;
  musicStep = 0;
  musicAt = 0;
  if (!track) return;
  try {
    scheduleMusic();
    musicTimer = setInterval(scheduleMusic, MUSIC_TICK_MS);
  } catch {
    musicTrack = null; // Som nunca pode derrubar o jogo.
  }
}

/* ── Som contínuo do PacMan (sirene) ───────────────────────────────────── */

export type LoopSound = 'siren' | 'scared' | 'returning' | 'police' | 'ufo';

const LOOPS: Record<LoopSound, { base: number; swing: number; rate: number; volume: number; wave: Wave }> = {
  siren: { base: 480, swing: 150, rate: 2.6, volume: 0.1, wave: 'sine' },
  police: { base: 760, swing: 220, rate: 1.4, volume: 0.07, wave: 'triangle' },
  ufo: { base: 620, swing: 180, rate: 9, volume: 0.06, wave: 'square' },
  scared: { base: 210, swing: 70, rate: 7, volume: 0.13, wave: 'square' },
  returning: { base: 900, swing: 300, rate: 9, volume: 0.08, wave: 'square' },
};

let loopName: LoopSound | null = null;
let loopNodes: { oscillator: OscillatorNode; lfo: OscillatorNode; gain: GainNode } | null = null;

/** Dois osciladores ligados, sem trabalho no JS por quadro. Só muda quando o estado muda. */
export function playLoop(name: LoopSound | null): void {
  if (name === loopName) return;
  stopLoop();
  if (!name || !isSoundEnabled()) return;
  const ctx = audio();
  if (!ctx || !master) return;
  try {
    const config = LOOPS[name];
    const oscillator = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const gain = ctx.createGain();
    oscillator.type = config.wave;
    oscillator.frequency.value = config.base;
    lfo.frequency.value = config.rate;
    lfoGain.gain.value = config.swing;
    gain.gain.value = config.volume;
    lfo.connect(lfoGain);
    lfoGain.connect(oscillator.frequency);
    oscillator.connect(gain);
    gain.connect(master);
    oscillator.start();
    lfo.start();
    loopNodes = { oscillator, lfo, gain };
    loopName = name;
  } catch {
    loopNodes = null;
  }
}

export function stopLoop(): void {
  loopName = null;
  if (!loopNodes) return;
  try {
    loopNodes.oscillator.stop();
    loopNodes.lfo.stop();
    loopNodes.gain.disconnect();
  } catch {
    // Já parado.
  }
  loopNodes = null;
}

/* ── Motor (Enduro e abertura): um oscilador só, o tom acompanha a velocidade ── */

let engineNodes: { oscillator: OscillatorNode; gain: GainNode } | null = null;

/** 0 a 1 liga e afina o motor; `null` desliga. Chamar a cada quadro é barato (só muda a frequência). */
export function setEngine(level: number | null): void {
  if (level === null || !isSoundEnabled()) {
    if (!engineNodes) return;
    try {
      engineNodes.oscillator.stop();
      engineNodes.gain.disconnect();
    } catch {
      // Já parado.
    }
    engineNodes = null;
    return;
  }
  const ctx = audio();
  if (!ctx || !master) return;
  try {
    if (!engineNodes) {
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = 'sawtooth';
      gain.gain.value = 0.07;
      oscillator.connect(gain);
      gain.connect(master);
      oscillator.start();
      engineNodes = { oscillator, gain };
    }
    engineNodes.oscillator.frequency.setTargetAtTime(48 + Math.max(0, Math.min(1, level)) * 110, ctx.currentTime, 0.05);
  } catch {
    engineNodes = null;
  }
}

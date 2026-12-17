const note = (frequency, duration, wave = 'triangle', volume = 0.1, slide = frequency) =>
  ({ frequency, duration, wave, volume, slide });

const sounds = {
  select: [note(420, 0.08, 'square', 0.075, 560)],
  fight: [note(130, 0.18, 'sawtooth', 0.1, 196), note(392, 0.31, 'triangle', 0.12)],
  hit: [note(118, 0.15, 'sawtooth', 0.12, 43)],
  block: [note(520, 0.1, 'triangle', 0.09, 200)],
  special: [note(235, 0.23, 'sawtooth', 0.07, 620), note(380, 0.25, 'triangle', 0.08, 320)],
  finish: [note(82, 0.38, 'sawtooth', 0.13, 47), note(880, 0.34, 'triangle', 0.1, 220)],
  win: [note(262, 0.15), note(330, 0.15), note(392, 0.32)]
};

export function createAudio() {
  let context;
  let master;
  let muted = false;

  async function unlock() {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    try {
      if (!context || context.state === 'closed') {
        context = new AudioContext();
        master = context.createGain();
        master.gain.value = muted ? 0 : 0.55;
        master.connect(context.destination);
      }
      if (context.state === 'suspended') await context.resume();
    } catch {
      // A browser may block audio until a direct click or key press.
    }
  }

  function play(name) {
    if (!context || context.state !== 'running' || muted || !sounds[name]) return;
    for (const [index, voice] of sounds[name].entries()) {
      const start = context.currentTime + index * 0.095;
      const end = start + voice.duration;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = voice.wave;
      oscillator.frequency.setValueAtTime(voice.frequency, start);
      oscillator.frequency.exponentialRampToValueAtTime(voice.slide, end);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(voice.volume, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, end);
      oscillator.connect(gain);
      gain.connect(master);
      oscillator.start(start);
      oscillator.stop(end);
      oscillator.onended = () => {
        oscillator.disconnect();
        gain.disconnect();
      };
    }
  }

  return {
    unlock,
    play,
    setMute(value) {
      muted = Boolean(value);
      if (master) master.gain.value = muted ? 0 : 0.55;
    }
  };
}

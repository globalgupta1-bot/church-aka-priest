'use strict';

const game = document.querySelector('.game');
const gameTitle = document.querySelector('#game-title');
const gameStatus = document.querySelector('#game-status');
const startButton = document.querySelector('#start-take');
const tapButton = document.querySelector('#tap-pad');
const soundButton = document.querySelector('#sound-toggle');
const soundState = document.querySelector('#sound-state');
const scoreValue = document.querySelector('#score-value');
const timerValue = document.querySelector('#timer-value');
const timerProgress = document.querySelector('#timer-progress');
const beats = [...document.querySelectorAll('.beat')].map((element) => ({
  element,
  label: element.querySelector('.beat__result'),
}));

const BEAT_MS = 60_000 / 96;
const HIT_WINDOW_MS = 175;
const PRE_ROLL_MS = 300;
const TAIL_MS = 150;
const TAKE_MS = PRE_ROLL_MS + (beats.length * 2 - 1) * BEAT_MS + HIT_WINDOW_MS + TAIL_MS;
const MAX_SCORE = beats.length * 100;
const AudioEngine = window.AudioContext || window.webkitAudioContext;
let take = null;
let audio = null;
let soundEnabled = false;
let takeFrame = 0;
const cues = new Set();

startButton.hidden = false;
soundButton.hidden = !AudioEngine;
if (!AudioEngine) gameStatus.textContent = 'Follow the beat lights as they land.';

function setPhase(phase, title, status) {
  game.dataset.phase = phase;
  gameTitle.textContent = title;
  gameStatus.textContent = status;
}

function labelBeat(index, state, label) {
  const cell = beats[index];
  if (cell.element.dataset.state !== state) cell.element.dataset.state = state;
  if (cell.label.textContent !== label) cell.label.textContent = label;
}

function updateTimer(elapsed) {
  const remaining = Math.max(0, TAKE_MS - elapsed);
  const seconds = String(Math.ceil(remaining / 1000)).padStart(2, '0');
  const display = `00:${seconds}`;
  if (timerValue.textContent !== display) timerValue.textContent = display;
  timerProgress.style.setProperty('--take-progress', String(1 - remaining / TAKE_MS));
}

function score() {
  return take.results.reduce((total, result) => total + (result?.points ?? 0), 0);
}

function silenceCues() {
  for (const oscillator of cues) oscillator.stop();
  cues.clear();
}

function tone(at, frequency, peak, decay, type) {
  const oscillator = audio.createOscillator();
  const envelope = audio.createGain();
  oscillator.type = type;
  oscillator.frequency.value = frequency;
  envelope.gain.setValueAtTime(0.0001, at);
  envelope.gain.exponentialRampToValueAtTime(peak, at + 0.003);
  envelope.gain.exponentialRampToValueAtTime(0.0001, at + decay);
  oscillator.connect(envelope).connect(audio.destination);
  oscillator.start(at);
  oscillator.stop(at + decay + 0.005);
  cues.add(oscillator);
  oscillator.onended = () => {
    cues.delete(oscillator);
    oscillator.disconnect();
    envelope.disconnect();
  };
}

async function scheduleCues(current) {
  if (!soundEnabled) return;
  try {
    audio ??= new AudioEngine();
    if (audio.state !== 'running') await audio.resume();
    if (!current || take !== current || current.complete || !soundEnabled) return;

    silenceCues();
    const now = performance.now();
    const audioNow = audio.currentTime;
    for (let beat = 0; beat < beats.length * 2; beat += 1) {
      const remaining = current.countAt + beat * BEAT_MS - now;
      if (remaining < 0) continue;

      const at = audioNow + remaining / 1000;
      const downbeat = beat % beats.length === 0;
      const counting = beat < beats.length;
      tone(at, counting ? (downbeat ? 820 : 540) : (downbeat ? 970 : 680), .12, .065, 'triangle');
      if (downbeat) tone(at, 118, .15, .13, 'sine');
    }
  } catch {
    soundEnabled = false;
    silenceCues();
    soundButton.disabled = true;
    soundButton.setAttribute('aria-pressed', 'false');
    soundButton.setAttribute('aria-label', 'Sound unavailable');
    soundState.textContent = 'unavailable';
  }
}

function finishTakeControls(label) {
  const returnFocus = document.activeElement === tapButton;
  take.complete = true;
  cancelAnimationFrame(takeFrame);
  tapButton.hidden = true;
  startButton.hidden = false;
  startButton.textContent = label;
  if (returnFocus) startButton.focus({ preventScroll: true });
}

function completeTake() {
  finishTakeControls('Play another take');
  const hits = take.results.filter((result) => result?.points > 0).length;
  setPhase('complete', 'Take complete', `${score()} out of ${MAX_SCORE} points. You hit ${hits} of ${beats.length} beats.`);
}

function drawTake() {
  const now = performance.now();
  const elapsed = now - take.playAt;
  const isLive = elapsed >= -HIT_WINDOW_MS;
  updateTimer(now - take.startedAt);

  if (isLive && game.dataset.phase !== 'live') {
    setPhase('live', 'Your turn', 'Tap once as each beat lands.');
  }

  for (let index = 0; index < beats.length; index += 1) {
    const fromTarget = elapsed - index * BEAT_MS;
    if (!isLive) {
      const fromCue = fromTarget + beats.length * BEAT_MS;
      const isCue = fromCue >= 0 && fromCue < 235;
      labelBeat(index, isCue ? 'cue' : 'waiting', isCue ? 'Count-in' : 'Listen');
      continue;
    }

    const result = take.results[index];
    if (result) {
      labelBeat(index, result.points ? 'hit' : 'miss', result.label);
    } else if (fromTarget > HIT_WINDOW_MS) {
      take.results[index] = { points: 0, label: 'Missed' };
      labelBeat(index, 'miss', 'Missed');
    } else {
      const isTarget = fromTarget >= 0;
      labelBeat(index, isTarget ? 'target' : 'waiting', isTarget ? 'Tap now' : 'Ready');
    }
  }

  if (now - take.startedAt >= TAKE_MS) completeTake();
  else takeFrame = requestAnimationFrame(drawTake);
}

function startTake() {
  if (take && !take.complete) return;
  const startedAt = performance.now();
  const countAt = startedAt + PRE_ROLL_MS;
  take = {
    startedAt,
    countAt,
    playAt: countAt + beats.length * BEAT_MS,
    results: Array(beats.length).fill(null),
    complete: false,
  };
  scoreValue.textContent = '0';
  updateTimer(0);
  beats.forEach((_, index) => labelBeat(index, 'waiting', 'Listen'));
  startButton.hidden = true;
  tapButton.hidden = false;
  tapButton.focus({ preventScroll: true });
  setPhase('listen', 'Count in', 'Follow the four count-in beats.');
  scheduleCues(take);
  takeFrame = requestAnimationFrame(drawTake);
}

function hitBeat(event) {
  if (!take || take.complete) return;
  const now = performance.now();
  const time = event.timeStamp >= 0 && event.timeStamp <= now + 16 ? event.timeStamp : now;
  const elapsed = time - take.playAt;
  const index = Math.round(elapsed / BEAT_MS);
  if (index < 0 || index >= beats.length || take.results[index]) return;

  const error = Math.abs(elapsed - index * BEAT_MS);
  if (error > HIT_WINDOW_MS) return;

  let result = { points: 40, label: 'Caught it' };
  if (error <= 55) result = { points: 100, label: 'On time' };
  else if (error <= 110) result = { points: 70, label: 'Close' };

  take.results[index] = result;
  labelBeat(index, 'hit', result.label);
  scoreValue.textContent = String(score());
}

startButton.addEventListener('click', startTake);
tapButton.addEventListener('pointerdown', (event) => {
  if (event.isPrimary && event.button === 0) hitBeat(event);
});
tapButton.addEventListener('click', (event) => {
  if (event.detail === 0) hitBeat(event);
});

document.addEventListener('keydown', (event) => {
  if (!take || take.complete || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
  const isSpace = event.code === 'Space' || event.key === ' ';
  const padSelected = event.target === tapButton;
  const isControl = event.target instanceof Element && event.target.closest('button, a, input, textarea, select, summary, [contenteditable]');
  if (!(padSelected && (isSpace || event.key === 'Enter')) && (!isSpace || isControl)) return;

  event.preventDefault();
  if (!event.repeat) hitBeat(event);
});

soundButton.addEventListener('click', () => {
  soundEnabled = !soundEnabled;
  soundButton.setAttribute('aria-pressed', String(soundEnabled));
  soundState.textContent = soundEnabled ? 'on' : 'off';
  if (soundEnabled) scheduleCues(take);
  else silenceCues();
});

document.addEventListener('visibilitychange', () => {
  if (!document.hidden || !take || take.complete) return;

  silenceCues();
  finishTakeControls('Restart take');
  beats.forEach((_, index) => labelBeat(index, 'waiting', 'Ready'));
  updateTimer(0);
  scoreValue.textContent = '0';
  setPhase('ready', 'Ready for a take?', 'The take ended when you switched tabs. Start again when ready.');
});

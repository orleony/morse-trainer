'use strict';

const MORSE = {
  А: '.-', Б: '-...', В: '.--', Г: '--.', Д: '-..', Е: '.',
  Ж: '...-', З: '--..', И: '..', Й: '.---', К: '-.-', Л: '.-..',
  М: '--', Н: '-.', О: '---', П: '.--.', Р: '.-.', С: '...', Т: '-',
  У: '..-', Ф: '..-.', Х: '....', Ц: '-.-.', Ч: '---.', Ш: '----',
  Щ: '--.-', Ъ: '--.--', Ы: '-.--', Ь: '-..-', Ю: '..--',
  Я: '.-.-'
};
// Uppercase syllables are held for a dash.
const MNEMONICS = {
  А: 'ай-ДА', Б: 'БА-ки-те-кут', В: 'ви-ДА-ЛА', Г: 'ГА-РА-жи',
  Д: 'ДО-ми-ки', Е: 'есть', Ж: 'жи-ви-те-ТАК',
  З: 'ЗА-КА-ти-ки', И: 'и-ди', Й: 'и-КРАТ-КА-Я', К: 'КАК-же-ТАК',
  Л: 'лу-НА-ти-ки', М: 'МА-МА', Н: 'НО-мер', О: 'О-КО-ЛО',
  П: 'пи-ЛА-ПО-ёт', Р: 'ре-ША-ет', С: 'са-мо-лет', Т: 'ТАК',
  У: 'у-нес-ЛО', Ф: 'фи-ли-МОН-чик', Х: 'хи-ми-чи-те',
  Ц: 'ЦА-пли-НА-ши', Ч: 'ЧА-ША-ТО-нет', Ш: 'ША-РО-ВА-РЫ',
  Щ: 'ЩУ-КА-ку-ДА', Ъ: 'ТВЁР-ДЫЙ-же-ЗНАК-ДА', Ы: 'Ы-не-НА-ДО',
  Ь: 'ТО-мяг-кий-ЗНАК', Ю: 'ю-ли-А-НА', Я: 'я-МАЛ-я-МАЛ'
};
const LETTERS = Object.keys(MORSE);
const PAIR_COUNT = 20;
const DOT_SECONDS = 0.08;
const ADKM_CONTROLS = {
  speed: [15, 300, 30], tone: [300, 1000, 650], level: [1, 100, 50],
  'letter-pause': [50, 3000, 720], 'pair-pause': [50, 3000, 720]
};

function normalizeAdkmSettings(saved) {
  return Object.fromEntries(Object.entries(ADKM_CONTROLS).map(([key, [min, max, fallback]]) => {
    const value = saved?.[key];
    return [key, Number.isInteger(value) && value >= min && value <= max ? value : fallback];
  }));
}
const STATS_KEY = 'morse-ru-statistics';
const get = id => document.getElementById(id);

function normalizeAnswer(value) {
  return value.toUpperCase().replace(/Ё/gu, 'Е').replace(/[^А-Я]/gu, '');
}

function readSettings() {
  const defaults = { speed: 18, studySpeed: 15, letters: LETTERS, studyLetters: LETTERS, randomStudy: false, darkTheme: false, compatibleAudio: false, equalPracticeGaps: true, adkmPractice: false, adkmSettings: normalizeAdkmSettings() };
  try {
    const saved = JSON.parse(localStorage.getItem('morse-ru-settings'));
    if (!saved) return defaults;
    return {
      speed: Number.isInteger(saved.speed) && saved.speed >= 12 && saved.speed <= 25
        ? saved.speed : defaults.speed,
      studySpeed: Number.isInteger(saved.studySpeed) && saved.studySpeed >= 12 && saved.studySpeed <= 25
        ? saved.studySpeed : defaults.studySpeed,
      letters: Array.isArray(saved.letters) ? LETTERS.filter(letter => saved.letters.includes(letter)) : LETTERS,
      studyLetters: Array.isArray(saved.studyLetters) ? LETTERS.filter(letter => saved.studyLetters.includes(letter)) : LETTERS,
      randomStudy: saved.randomStudy === true,
      darkTheme: saved.darkTheme === true,
      compatibleAudio: saved.compatibleAudio === true,
      equalPracticeGaps: saved.equalPracticeGaps !== false,
      adkmPractice: saved.adkmPractice === true,
      adkmSettings: normalizeAdkmSettings(saved.adkmSettings)
    };
  } catch {
    return defaults;
  }
}

const settings = readSettings();
const statistics = readStatistics();
const formatNumber = new Intl.NumberFormat('ru-RU');
const formatPercent = new Intl.NumberFormat('ru-RU', { style: 'percent', maximumFractionDigits: 1 });
const selected = new Set(settings.letters);
const studySelected = new Set(settings.studyLetters);
const poolButtons = new Map();
const studyButtons = new Map();
const alphabetButtons = [];
const answerRows = [];
let session = null;
let cardIndex = 0;
let randomStudy = settings.randomStudy;
let darkTheme = settings.darkTheme;
let compatibleAudio = settings.compatibleAudio;
let equalPracticeGaps = settings.equalPracticeGaps;
let adkmPractice = settings.adkmPractice;
let adkmSettings = settings.adkmSettings;
let randomLetter = null;
let studyDeck = [];
let revealed = false;
let revealedAnswer = false;
let studySolved = false;
let practiceMode = true;
let audioContext;
let activeSound;
let soundRequest = 0;

function readStatistics() {
  try {
    const saved = JSON.parse(localStorage.getItem(STATS_KEY));
    if (saved && [saved.correct, saved.wrong].every(value => Number.isSafeInteger(value) && value >= 0)
      && Number.isSafeInteger(saved.correct + saved.wrong)) return saved;
  } catch {
    // Statistics remain available during the session when storage is blocked.
  }
  return { correct: 0, wrong: 0 };
}

function renderStatistics() {
  const { correct, wrong } = statistics;
  const total = correct + wrong;
  get('stat-total').textContent = formatNumber.format(total);
  get('stat-correct').textContent = formatNumber.format(correct);
  get('stat-wrong').textContent = formatNumber.format(wrong);
  get('stat-rate').textContent = total ? formatPercent.format(wrong / total) : '—';
  get('reset-stats').disabled = total === 0;
}

function renderTheme() {
  document.documentElement.dataset.theme = darkTheme ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]').content = darkTheme ? '#111b2d' : '#eef1f7';
  get('theme-switch').setAttribute('aria-pressed', darkTheme);
}

function recordAnswers(correct, wrong) {
  if (!correct && !wrong) return;
  statistics.correct += correct;
  statistics.wrong += wrong;
  saveStatistics();
}

function saveStatistics() {
  try {
    localStorage.setItem(STATS_KEY, JSON.stringify(statistics));
  } catch {
    // The counters stay usable for the current session.
  }
  renderStatistics();
}

function saveSettings() {
  try {
    localStorage.setItem('morse-ru-settings', JSON.stringify({
      speed: Number(get('speed').value), studySpeed: Number(get('study-speed').value), letters: [...selected],
      studyLetters: [...studySelected], randomStudy, darkTheme, compatibleAudio, equalPracticeGaps, adkmPractice, adkmSettings
    }));
  } catch {
    // Training remains available when the browser blocks storage.
  }
}

function makePairs(pool, random = Math.random) {
  const symbols = [...pool];
  while (symbols.length < PAIR_COUNT * 2) {
    symbols.push(pool[Math.floor(random() * pool.length)]);
  }
  shuffle(symbols, random);
  return Array.from({ length: PAIR_COUNT }, (_, index) => symbols.slice(index * 2, index * 2 + 2).join(''));
}

function shuffle(symbols, random = Math.random) {
  for (let index = symbols.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [symbols[index], symbols[other]] = [symbols[other], symbols[index]];
  }
}

function makeTimeline(groups, pairGap = 7, letterGap = 3) {
  const tones = [];
  const pairEnds = [];
  let units = 0;
  groups.forEach((group, groupIndex) => {
    if (groupIndex > 0) units += pairGap;
    [...group].forEach((letter, letterIndex) => {
      if (letterIndex > 0) units += letterGap;
      [...MORSE[letter]].forEach((symbol, symbolIndex) => {
        if (symbolIndex > 0) units += 1;
        const length = symbol === '-' ? 3 : 1;
        tones.push({ start: units, end: units + length });
        units += length;
      });
    });
    pairEnds.push(units);
  });
  return { tones, pairEnds, units };
}

function makePracticeTimeline(pairs, speed, equalGaps = true) {
  const letterGap = 9;
  if (equalGaps) return makeTimeline(pairs, letterGap, letterGap);
  const duration = pairs.length * 2 * 60 / speed;
  const signalUnits = makeTimeline(pairs, 0, letterGap).units;
  const nominalPairGap = (duration / DOT_SECONDS - signalUnits) / Math.max(1, pairs.length - 1);
  // Keep the tones unchanged and cap the wait even at the slowest setting.
  const pairGap = Math.max(1.2 / DOT_SECONDS, Math.min(3 / DOT_SECONDS, nominalPairGap * 0.4));
  return makeTimeline(pairs, pairGap, letterGap);
}

function makePracticePlayback(pairs) {
  if (!adkmPractice) return {
    timeline: addPracticeIntro(makePracticeTimeline(pairs, Number(get('speed').value), equalPracticeGaps)),
    dotSeconds: DOT_SECONDS
  };
  // PARIS: 50 units per five characters. Custom gaps can change the overall rate.
  const dotSeconds = 6 / adkmSettings.speed;
  return {
    timeline: addPracticeIntro(makeTimeline(pairs,
      adkmSettings['pair-pause'] / 1000 / dotSeconds,
      adkmSettings['letter-pause'] / 1000 / dotSeconds)),
    dotSeconds,
    toneHz: adkmSettings.tone,
    amplitude: 0.38 * adkmSettings.level / 100
  };
}

function addPracticeIntro(timeline) {
  const intro = makeTimeline(['ЖЖЖ']);
  const introEnd = intro.units + 7;
  return {
    introEnd,
    tones: intro.tones.concat(timeline.tones.map(tone => ({
      start: tone.start + introEnd, end: tone.end + introEnd
    }))),
    pairEnds: timeline.pairEnds.map(end => end + introEnd),
    units: timeline.units + introEnd
  };
}

function stopAudio() {
  soundRequest++;
  if (!activeSound) return;
  const sound = activeSound;
  activeSound = null;
  cancelAnimationFrame(sound.frame);
  if (sound.media) {
    sound.media.onended = null;
    sound.media.onerror = null;
    sound.media.pause();
    sound.media.removeAttribute('src');
    sound.media.load();
    URL.revokeObjectURL(sound.url);
  } else {
    sound.gain.disconnect();
    sound.oscillator.stop();
  }
}

function makeToneWav(timeline, dotSeconds, toneHz = 650, amplitude = 0.19) {
  const rate = 16000;
  const duration = Math.ceil(timeline.units * dotSeconds * rate);
  const bytes = new ArrayBuffer(44 + duration * 2);
  const view = new DataView(bytes);
  view.setUint32(0, 0x52494646); // RIFF
  view.setUint32(4, bytes.byteLength - 8, true);
  view.setUint32(8, 0x57415645); // WAVE
  view.setUint32(12, 0x666d7420); // fmt
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  view.setUint32(36, 0x64617461); // data
  view.setUint32(40, duration * 2, true);
  const phase = 2 * Math.PI * toneHz / rate;
  for (const tone of timeline.tones) {
    const start = Math.round(tone.start * dotSeconds * rate);
    const end = Math.round(tone.end * dotSeconds * rate);
    const fade = Math.max(1, Math.min(rate * 0.008, (end - start) / 4));
    for (let i = start; i < end; i++) {
      const envelope = Math.min(1, (i - start) / fade, (end - i - 1) / fade);
      view.setInt16(44 + i * 2, Math.round(32767 * amplitude * envelope * Math.sin((i - start) * phase)), true);
    }
  }
  return new Blob([bytes], { type: 'audio/wav' });
}

async function playMediaAudio(timeline, dotSeconds, toneHz, amplitude, onFrame, onError) {
  const url = URL.createObjectURL(makeToneWav(timeline, dotSeconds, toneHz, amplitude));
  const media = new Audio(url);
  const sound = { media, url, frame: 0 };
  activeSound = sound;
  media.onended = () => {
    if (activeSound !== sound) return;
    stopAudio();
    onFrame(timeline.units, true);
  };
  media.onerror = () => {
    if (activeSound !== sound) return;
    stopAudio();
    onError();
  };
  try {
    await media.play();
  } catch (error) {
    if (activeSound !== sound) return;
    stopAudio();
    throw error;
  }
  if (activeSound !== sound) return;
  function draw() {
    if (activeSound !== sound) return;
    onFrame(media.currentTime / dotSeconds, false);
    sound.frame = requestAnimationFrame(draw);
  }
  sound.frame = requestAnimationFrame(draw);
}

async function playAudio(timeline, { onFrame = () => {}, onError = () => {}, dotSeconds = DOT_SECONDS, toneHz = 650, amplitude = 0.19 } = {}) {
  stopAudio();
  if (compatibleAudio) return playMediaAudio(timeline, dotSeconds, toneHz, amplitude, onFrame, onError);
  const request = soundRequest;
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) throw new Error('Web Audio unavailable');
  audioContext ??= new Audio();
  if (audioContext.state !== 'running') await audioContext.resume();
  if (request !== soundRequest) return;
  if (audioContext.state !== 'running') throw new Error('Audio unavailable');

  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  const origin = audioContext.currentTime + 0.06;
  oscillator.frequency.value = toneHz;
  oscillator.connect(gain);
  gain.connect(audioContext.destination);
  gain.gain.value = 0;

  for (const tone of timeline.tones) {
    const start = origin + tone.start * dotSeconds;
    const end = origin + tone.end * dotSeconds;
    const fade = Math.min(0.008, (end - start) / 4);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(amplitude, start + fade);
    gain.gain.setValueAtTime(amplitude, end - fade);
    gain.gain.linearRampToValueAtTime(0, end);
  }

  oscillator.start(origin);
  oscillator.stop(origin + timeline.units * dotSeconds);
  activeSound = { oscillator, gain, frame: 0 };
  oscillator.onended = () => {
    if (activeSound?.oscillator !== oscillator) return;
    cancelAnimationFrame(activeSound.frame);
    gain.disconnect();
    activeSound = null;
    onFrame(timeline.units, true);
  };

  function draw() {
    if (activeSound?.oscillator !== oscillator) return;
    onFrame((audioContext.currentTime - origin) / dotSeconds, false);
    activeSound.frame = requestAnimationFrame(draw);
  }
  activeSound.frame = requestAnimationFrame(draw);
}

function setProgress(count, sounding = false) {
  get('progress').textContent = count + ' / ' + PAIR_COUNT;
  get('track-fill').style.width = (100 * count / PAIR_COUNT) + '%';
  get('signal').classList.toggle('sounding', sounding);
}

function updateControls() {
  const playing = Boolean(session?.playing);
  get('play').disabled = !selected.size && !playing;
  get('play').innerHTML = playing
    ? '<span aria-hidden="true">■</span> Остановить'
    : '<span aria-hidden="true">▶</span> Начать тренировку';
  get('repeat').disabled = !session || playing;
  get('check').disabled = !session || !session.canCheck || playing;
}

function stopPractice() {
  if (!session?.playing) return;
  stopAudio();
  session.playing = false;
  session.canCheck = session.completedPairs > 0;
  get('signal').classList.remove('sounding');
  get('status').textContent = 'Воспроизведение остановлено';
  updateControls();
}

function discardSession() {
  stopAudio();
  session = null;
  get('answers').hidden = true;
  setProgress(0);
  get('status').textContent = selected.size ? 'Готов к запуску' : 'Выберите хотя бы одну букву';
  updateControls();
}

function setPool(letters) {
  const next = new Set(letters);
  if (next.size === selected.size && [...next].every(letter => selected.has(letter))) return;
  selected.clear();
  next.forEach(letter => selected.add(letter));
  renderPool();
  saveSettings();
  discardSession();
}

function renderPool() {
  poolButtons.forEach((button, letter) => button.setAttribute('aria-pressed', selected.has(letter)));
  get('count').textContent = 'Выбрано ' + selected.size + ' из ' + LETTERS.length;
}

function resetAnswers() {
  answerRows.forEach(row => {
    row.input.value = '';
    delete row.label.dataset.mark;
    row.input.removeAttribute('aria-invalid');
    row.hint.textContent = '';
    row.mnemonics.replaceChildren();
  });
  get('result').hidden = true;
  get('practice-review').hidden = true;
}

async function runPractice() {
  const current = session;
  const { timeline, ...audioSettings } = makePracticePlayback(current.pairs);
  let starting = true;
  current.playing = true;
  setProgress(0);
  get('status').textContent = 'Вводный сигнал Ж Ж Ж';
  updateControls();
  function playbackError() {
    if (session !== current || !current.playing) return;
    current.playing = false;
    get('status').textContent = 'Звук недоступен. Попробуйте ещё раз.';
    updateControls();
  }
  try {
    function updatePlayback(position, finished) {
      if (starting && position >= timeline.introEnd) {
        starting = false;
        get('status').textContent = 'Идёт передача';
      }
      const completed = timeline.pairEnds.filter(end => position >= end).length;
      current.completedPairs = completed;
      const sounding = !finished && timeline.tones.some(tone => tone.start <= position && position < tone.end);
      setProgress(completed, sounding);
      if (finished) {
        current.playing = false;
        current.canCheck = true;
        get('status').textContent = 'Передача завершена';
        updateControls();
      }
    }
    await playAudio(timeline, { ...audioSettings, onFrame: updatePlayback, onError: playbackError });
  } catch {
    playbackError();
  }
}

function checkAnswers() {
  if (!session?.canCheck || session.playing || !session.completedPairs) return;
  const firstCheck = !session.review;
  const review = session.review ?? { correct: 0, wrong: 0, missed: 0, letters: new Map() };
  let correctCount = 0;
  answerRows.slice(0, session.completedPairs).forEach(({ input, label, hint, mnemonics }, index) => {
    const expected = session.pairs[index];
    const actual = [...normalizeAnswer(input.value)];
    const matches = [...expected].map((letter, offset) => MORSE[actual[offset]] === MORSE[letter]);
    if (firstCheck) matches.forEach((matchesSignal, offset) => {
      if (matchesSignal) {
        review.correct++;
        return;
      }
      const letter = expected[offset];
      const category = actual[offset] ? 'wrong' : 'missed';
      const counts = review.letters.get(letter) ?? { wrong: 0, missed: 0 };
      review[category]++;
      counts[category]++;
      review.letters.set(letter, counts);
    });
    const correct = matches.every(Boolean);
    if (correct) correctCount++;
    label.dataset.mark = correct ? 'correct' : 'wrong';
    input.setAttribute('aria-invalid', !correct);
    hint.textContent = correct ? 'Верно' : 'Ответ ' + expected;
    mnemonics.replaceChildren(...[...expected].map(letter => {
      const line = document.createElement('span');
      line.textContent = letter + ' · ' + MNEMONICS[letter];
      return line;
    }));
  });
  if (firstCheck) {
    session.review = review;
    recordAnswers(review.correct, review.wrong + review.missed);
  }
  get('result').textContent = 'Верных пар ' + correctCount + ' из ' + session.completedPairs;
  get('result').hidden = false;

  const details = LETTERS.filter(letter => review.letters.has(letter)).map(letter => {
    const { wrong, missed } = review.letters.get(letter);
    const counts = [wrong ? 'ошибок ' + wrong : '', missed ? 'пропусков ' + missed : ''].filter(Boolean);
    return letter + ': ' + counts.join(', ');
  });
  get('practice-review-text').textContent = 'Первая проверка. Ошибок: ' + review.wrong
    + ' · Пропусков: ' + review.missed + (details.length ? '. ' + details.join('; ') + '.' : '.');
  get('practice-review').hidden = false;
  get('review-in-study').hidden = !details.length;
  get('review-in-practice').hidden = !details.length;
}

function reviewInStudy() {
  if (!session?.review?.letters.size || session.playing) return;
  studySelected.clear();
  session.review.letters.forEach((_, letter) => studySelected.add(letter));
  studyDeck = [];
  randomStudy = true;
  showMode(false);
  renderStudyPool();
  saveSettings();
  nextStudyQuestion();
}

function reviewInPractice() {
  if (!session?.review?.letters.size || session.playing) return;
  setPool([...session.review.letters.keys()]);
  startNewPractice();
  get('play').focus();
}

function showCode(target, letter) {
  const code = MORSE[letter];
  target.setAttribute('role', 'img');
  target.setAttribute('aria-label', [...code].map(symbol => symbol === '-' ? 'тире' : 'точка').join(', '));
  target.replaceChildren(...[...code].map(symbol => {
    const mark = document.createElement('i');
    if (symbol === '-') mark.className = 'dash';
    return mark;
  }));
}

function showCard(index) {
  stopAudio();
  cardIndex = (index + LETTERS.length) % LETTERS.length;
  alphabetButtons.forEach((button, offset) => button.setAttribute('aria-pressed', cardIndex === offset));
  renderStudy();
}

function renderStudy() {
  const letter = randomStudy ? randomLetter : LETTERS[cardIndex];
  const showLetter = Boolean(letter) && (!randomStudy || revealed || studySolved);
  get('card-letter').textContent = showLetter ? letter : letter ? '?' : '—';
  get('card-code').hidden = !showLetter;
  get('card-mnemonic').hidden = !showLetter;
  get('card-mnemonic-text').textContent = showLetter ? MNEMONICS[letter] : '';
  if (showLetter) showCode(get('card-code'), letter);
  get('card-index').textContent = randomStudy ? 'На слух' : (cardIndex + 1) + ' / ' + LETTERS.length;
  get('study-title').textContent = randomStudy ? 'Угадайте букву' : 'Карточка буквы';
  get('listen').disabled = !letter;
  get('prev').hidden = randomStudy;
  get('next').hidden = randomStudy;
  get('reveal-card').hidden = !randomStudy || studySolved;
  get('reveal-card').disabled = !letter;
  get('reveal-card').textContent = revealed ? 'Скрыть букву' : 'Показать букву';
  get('random-card').hidden = !randomStudy || studySolved;
  get('random-card').disabled = !letter;
  get('study-answer').hidden = !randomStudy || !letter;
  get('study-input').readOnly = studySolved;
  get('study-check').textContent = studySolved ? 'Следующая буква' : 'Проверить';
  get('alphabet').hidden = randomStudy;
  get('study-pool').hidden = !randomStudy;
  get('order-mode').setAttribute('aria-pressed', !randomStudy);
  get('random-mode').setAttribute('aria-pressed', randomStudy);
  const note = get('learn-note');
  note.textContent = 'Отметьте хотя бы одну букву.';
  note.hidden = Boolean(letter);
}

function drawStudyLetter() {
  stopAudio();
  if (!studyDeck.length) {
    studyDeck = [...studySelected];
    shuffle(studyDeck);
    const last = studyDeck.length - 1;
    if (last > 0 && studyDeck[last] === randomLetter) {
      [studyDeck[0], studyDeck[last]] = [studyDeck[last], studyDeck[0]];
    }
  }
  randomLetter = studyDeck.pop() ?? null;
  revealed = false;
  revealedAnswer = false;
  studySolved = false;
  get('study-input').value = '';
  get('study-input').removeAttribute('aria-invalid');
  get('study-feedback').textContent = '';
  renderStudy();
}

function setRandomStudy(enabled) {
  if (randomStudy === enabled) return;
  stopAudio();
  randomStudy = enabled;
  saveSettings();
  if (enabled && !randomLetter) drawStudyLetter();
  else renderStudy();
}

function renderStudyPool() {
  studyButtons.forEach((button, letter) => button.setAttribute('aria-pressed', studySelected.has(letter)));
  get('study-count').textContent = 'Выбрано ' + studySelected.size + ' из ' + LETTERS.length;
}

function setStudyPool(letters) {
  if (letters.length === studySelected.size && letters.every(letter => studySelected.has(letter))) return;
  studySelected.clear();
  letters.forEach(letter => studySelected.add(letter));
  studyDeck = [];
  renderStudyPool();
  saveSettings();
  drawStudyLetter();
}

function showMode(isPractice) {
  if (isPractice === practiceMode) return;
  if (practiceMode) stopPractice();
  else stopAudio();
  practiceMode = isPractice;
  get('practice').hidden = !isPractice;
  get('learn').hidden = isPractice;
  get('practice-tab').setAttribute('aria-pressed', isPractice);
  get('learn-tab').setAttribute('aria-pressed', !isPractice);
}

get('practice-tab').onclick = () => showMode(true);
get('learn-tab').onclick = () => showMode(false);
const resetStatsDialog = get('reset-stats-dialog');
get('reset-stats').onclick = () => {
  resetStatsDialog.returnValue = '';
  resetStatsDialog.showModal();
};
resetStatsDialog.onclose = () => {
  if (resetStatsDialog.returnValue !== 'reset') return;
  statistics.correct = 0;
  statistics.wrong = 0;
  saveStatistics();
  get('statistics-title').focus();
};
get('theme-switch').onclick = () => {
  darkTheme = !darkTheme;
  renderTheme();
  saveSettings();
};
get('compatible-audio').checked = compatibleAudio;
get('compatible-audio').onchange = event => {
  compatibleAudio = event.target.checked;
  if (session?.playing) stopPractice();
  else stopAudio();
  saveSettings();
};
get('select-all').onclick = () => setPool(LETTERS);
get('clear-all').onclick = () => setPool([]);
function renderPracticeGaps() {
  get('equal-practice-gaps').checked = equalPracticeGaps;
  get('equal-practice-control').hidden = adkmPractice;
  get('practice-speed-controls').hidden = adkmPractice || equalPracticeGaps;
  get('equal-gap-note').hidden = adkmPractice || !equalPracticeGaps;
  get('adkm-practice').checked = adkmPractice;
  get('adkm-settings').hidden = !adkmPractice;
}
get('equal-practice-gaps').onchange = event => {
  equalPracticeGaps = event.target.checked;
  if (session?.playing) stopPractice();
  renderPracticeGaps();
  saveSettings();
};
get('adkm-practice').onchange = event => {
  adkmPractice = event.target.checked;
  if (session?.playing) stopPractice();
  renderPracticeGaps();
  saveSettings();
};
for (const key of Object.keys(ADKM_CONTROLS)) {
  const input = get('adkm-' + key);
  const output = get('adkm-' + key + '-value');
  input.value = adkmSettings[key];
  output.value = adkmSettings[key];
  input.oninput = () => {
    adkmSettings = normalizeAdkmSettings({ ...adkmSettings, [key]: Number(input.value) });
    output.value = adkmSettings[key];
    saveSettings();
  };
  input.onchange = () => { if (session?.playing) stopPractice(); };
}
get('speed').value = settings.speed;
renderPracticeGaps();
get('speed-value').value = settings.speed;
get('speed').oninput = event => {
  get('speed-value').value = event.target.value;
  saveSettings();
};
get('speed').onchange = () => {
  if (session?.playing) stopPractice();
};
get('study-speed').value = settings.studySpeed;
get('study-speed-value').value = settings.studySpeed;
get('study-speed').oninput = event => {
  get('study-speed-value').value = event.target.value;
  saveSettings();
};
get('play').onclick = () => {
  if (session?.playing) {
    stopPractice();
    return;
  }
  startNewPractice();
};
get('repeat').onclick = () => {
  if (!session || session.playing) return;
  startNewPractice();
};

function startNewPractice() {
  if (!selected.size) return;
  session = { pairs: makePairs([...selected]), completedPairs: 0, review: null, playing: false, canCheck: false };
  resetAnswers();
  get('answers').hidden = false;
  runPractice();
}

get('check').onclick = checkAnswers;
get('review-in-study').onclick = reviewInStudy;
get('review-in-practice').onclick = reviewInPractice;
get('prev').onclick = () => showCard(cardIndex - 1);
get('next').onclick = () => showCard(cardIndex + 1);
get('order-mode').onclick = () => setRandomStudy(false);
get('random-mode').onclick = () => setRandomStudy(true);
get('study-select-all').onclick = () => setStudyPool(LETTERS);
get('study-clear-all').onclick = () => setStudyPool([]);
get('reveal-card').onclick = () => {
  revealed = !revealed;
  if (revealed) revealedAnswer = true;
  renderStudy();
};

async function listenStudy() {
  const letter = randomStudy ? randomLetter : LETTERS[cardIndex];
  if (!letter) return;
  renderStudy();
  function playbackError() {
    if (practiceMode || letter !== (randomStudy ? randomLetter : LETTERS[cardIndex])) return;
    const note = get('learn-note');
    note.textContent = 'Звук недоступен. Попробуйте ещё раз.';
    note.hidden = false;
  }
  try {
    const wordsPerMinute = Number(get('study-speed').value);
    await playAudio(makeTimeline([letter]), { dotSeconds: 1.2 / wordsPerMinute, onError: playbackError });
  } catch {
    playbackError();
  }
}

function nextStudyQuestion() {
  drawStudyLetter();
  listenStudy();
  get('study-input').focus();
}

get('listen').onclick = () => {
  listenStudy();
  if (randomStudy && !studySolved) get('study-input').focus({ preventScroll: true });
};
get('random-card').onclick = nextStudyQuestion;
get('study-input').oninput = event => {
  if (event.isComposing) return;
  const input = event.target;
  input.value = normalizeAnswer(input.value).slice(-1);
  input.removeAttribute('aria-invalid');
  get('study-feedback').textContent = '';
};
get('study-answer').onsubmit = event => {
  event.preventDefault();
  if (practiceMode || !randomStudy || !randomLetter) return;
  if (studySolved) {
    nextStudyQuestion();
    return;
  }
  const input = get('study-input');
  const answer = normalizeAnswer(input.value);
  const feedback = get('study-feedback');
  if (!Object.hasOwn(MORSE, answer)) {
    feedback.textContent = 'Введите одну букву из списка.';
    input.focus();
    return;
  }
  if (MORSE[answer] !== MORSE[randomLetter]) {
    if (!revealedAnswer) recordAnswers(0, 1);
    input.setAttribute('aria-invalid', 'true');
    feedback.textContent = 'Неверно. Попробуйте ещё раз.';
    input.focus();
    input.select();
    return;
  }
  studySolved = true;
  if (!revealedAnswer) recordAnswers(1, 0);
  feedback.textContent = 'Верно!';
  renderStudy();
  get('study-check').focus();
};

LETTERS.forEach((letter, index) => {
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.textContent = letter;
  toggle.onclick = () => setPool(selected.has(letter)
    ? [...selected].filter(value => value !== letter)
    : [...selected, letter]);
  poolButtons.set(letter, toggle);
  get('pool-grid').append(toggle);

  const studyToggle = document.createElement('button');
  studyToggle.type = 'button';
  studyToggle.textContent = letter;
  studyToggle.onclick = () => setStudyPool(studySelected.has(letter)
    ? [...studySelected].filter(value => value !== letter)
    : [...studySelected, letter]);
  studyButtons.set(letter, studyToggle);
  get('study-pool-grid').append(studyToggle);

  const card = document.createElement('button');
  const code = document.createElement('span');
  card.type = 'button';
  code.className = 'code';
  showCode(code, letter);
  card.append(letter, code);
  card.onclick = () => showCard(index);
  alphabetButtons.push(card);
  get('alphabet-grid').append(card);
});

for (let index = 0; index < PAIR_COUNT; index++) {
  const label = document.createElement('label');
  const number = document.createElement('span');
  const input = document.createElement('input');
  const hint = document.createElement('small');
  const mnemonics = document.createElement('small');
  mnemonics.className = 'answer-mnemonics';
  number.textContent = 'Пара ' + String(index + 1).padStart(2, '0');
  input.type = 'text';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.setAttribute('aria-label', 'Пара ' + (index + 1));
  input.oninput = event => {
    input.value = normalizeAnswer(input.value).slice(0, 2);
    delete label.dataset.mark;
    input.removeAttribute('aria-invalid');
    hint.textContent = '';
    mnemonics.replaceChildren();
    get('result').hidden = true;
    if (input.value.length === 2 && !event.isComposing && document.activeElement === input) {
      answerRows[index + 1]?.input.focus();
    }
  };
  label.append(number, input, hint, mnemonics);
  answerRows.push({ label, input, hint, mnemonics });
  get('answer-grid').append(label);
}

const wave = [8, 10, 15, 25, 16, 11, 19, 28, 38, 29, 17, 25, 43, 62, 49, 27, 21, 43, 56, 68, 51, 35, 18, 30, 55, 62, 38, 26, 19, 32, 45, 28, 16, 11, 16, 25, 15, 10, 8];
get('signal').append(...wave.map(height => {
  const bar = document.createElement('b');
  bar.style.setProperty('--height', height + 'px');
  return bar;
}));

renderPool();
renderStudyPool();
renderStatistics();
renderTheme();
discardSession();
showCard(0);
if (randomStudy) drawStudyLetter();

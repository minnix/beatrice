const NOTE_KEY = 'nute';
const SAVE_DELAY = 300;

const $ = (id) => document.getElementById(id);
const note = $('note');
const paper = $('paper');
const stage = paper.parentElement;
const shade = stage.querySelector('.shade');
const lamp = $('lamp');
const mirror = $('mirror');
const curve = $('curve');
const marks = $('marks');
const tip = $('tip');
const print = $('print');
const pulp = $('pulp');
const drawPulp = createPaperTexture(pulp);

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

const read = (key) => {
  try {
    return localStorage.getItem(key);
  } catch (e) {
    return null;
  }
};

const write = (key, value) => {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch (e) {
    return false;
  }
};

let saveTimer = null;
let contentHeight = 0;
let dirty = false;

const strike = () => {
  if (reducedMotion.matches) return;
  lamp.animate(
    [{ transform: 'scaleX(0.6)' }, { transform: 'none' }],
    { duration: 120, easing: 'ease-out' }
  );
};

const SOUND_URL = 'sounds/key.ogg';
const KEY_VOLUME = 0.5;
let keySound = null;
let audio = null;
let waiting = null;
let players = [];
let nextPlayer = 0;

const loadSound = async () => {
  try {
    const response = await fetch(SOUND_URL);
    const data = await response.arrayBuffer();
    keySound = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(data);
  } catch (e) {
    players = Array.from({ length: 6 }, () => {
      const player = new Audio(SOUND_URL);
      player.preload = 'auto';
      player.preservesPitch = false;
      return player;
    });
  }
};

const wakeSound = () => {
  if (!keySound) return;
  try {
    audio ??= new AudioContext({ latencyHint: 'interactive' });
    if (audio.state !== 'running') audio.resume().catch(() => {});
  } catch (e) {}
};

const keyRate = (heavy) => (heavy ? 0.86 : 1) * (0.96 + Math.random() * 0.08);

const playKey = (heavy) => {
  const source = audio.createBufferSource();
  const volume = audio.createGain();
  source.buffer = keySound;
  source.playbackRate.value = keyRate(heavy);
  volume.gain.value = KEY_VOLUME;
  source.connect(volume).connect(audio.destination);
  source.start(0, 0.006);
};

const playFile = (heavy) => {
  const player = players[nextPlayer];
  nextPlayer = (nextPlayer + 1) % players.length;
  player.currentTime = 0;
  player.playbackRate = keyRate(heavy);
  player.volume = KEY_VOLUME;
  player.play().catch(() => {});
};

const clack = ({ inputType = '', data }) => {
  if (!/^(insert|delete)/.test(inputType)) return;
  const heavy = data === ' ' || !data;
  if (!keySound) {
    if (players.length) playFile(heavy);
    return;
  }
  wakeSound();
  if (!audio) return;
  if (audio.state === 'running') {
    playKey(heavy);
    return;
  }
  const first = !waiting;
  waiting = { heavy, struck: performance.now() };
  if (!first) return;
  audio.resume().then(() => {
    if (performance.now() - waiting.struck < 400) playKey(waiting.heavy);
  }).catch(() => {}).finally(() => {
    waiting = null;
  });
};

const save = () => {
  clearTimeout(saveTimer);
  if (dirty && write(NOTE_KEY, note.value)) dirty = false;
};

const queueSave = () => {
  dirty = true;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, SAVE_DELAY);
};

const moveMarker = () => {
  const text = note.value;
  const caret = note.selectionDirection === 'backward' ? note.selectionStart : note.selectionEnd;
  const [start] = rowRange(rowOf(caret));
  const point = document.createElement('span');
  point.textContent = '\u200B';
  mirror.replaceChildren(text.slice(start, caret), point);
  const edge = mirror.clientWidth - 1;
  const column = point.offsetTop >= bend.line / 2 ? edge : Math.min(point.offsetLeft, edge);
  mirror.replaceChildren();
  document.body.style.setProperty('--caret', `${column}px`);
};

const wraps = new Map();
let layout = null;
let wrapWidth = 0;
let bend = { rx: 0, ry: 0, curl: 0, head: 0, line: 1 };
let drag = null;
let windowActive = true;
let sheetHeight = 0;

const findBreaks = (text, columns) => {
  if (text.length <= columns && /^[\x20-\x7e]*$/.test(text)) return [0];
  const known = wraps.get(text);
  if (known) return known;
  const node = document.createTextNode(text);
  mirror.replaceChildren(node);
  const origin = mirror.getBoundingClientRect().top;
  const rows = Math.round(mirror.offsetHeight / bend.line);
  const range = document.createRange();
  const rowAt = (index) => {
    const start = /[\uDC00-\uDFFF]/.test(text[index]) && index ? index - 1 : index;
    range.setStart(node, start);
    range.setEnd(node, index + 1);
    const rects = range.getClientRects();
    return rects.length ? Math.floor((rects[rects.length - 1].top - origin) / bend.line) : 0;
  };
  const breaks = [0];
  for (let row = 1; row < rows; row++) {
    let low = breaks.at(-1) + 1;
    let high = text.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (rowAt(middle) >= row) high = middle;
      else low = middle + 1;
    }
    breaks.push(low);
  }
  mirror.replaceChildren();
  if (wraps.size > 5000) wraps.clear();
  wraps.set(text, breaks);
  return breaks;
};

const measure = (text) => {
  if (wrapWidth !== mirror.clientWidth) {
    wrapWidth = mirror.clientWidth;
    wraps.clear();
    layout = null;
  }
  if (layout?.text === text) return layout;
  const columns = Math.floor(wrapWidth / parseFloat(getComputedStyle(note).getPropertyValue('--column')));
  const paragraphs = [];
  let start = 0;
  let row = 0;
  text.split('\n').forEach((content) => {
    const breaks = findBreaks(content, columns);
    paragraphs.push({ start, row, breaks, end: start + content.length });
    start += content.length + 1;
    row += breaks.length;
  });
  return { text, paragraphs, rows: row };
};

const readLayout = () => {
  layout = measure(note.value);
  return layout;
};

const lastWhere = (items, test) => {
  let low = 0;
  let high = items.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (test(items[middle])) low = middle;
    else high = middle - 1;
  }
  return low;
};

const rowOf = (index) => {
  const { paragraphs } = readLayout();
  const paragraph = paragraphs[lastWhere(paragraphs, (item) => item.start <= index)];
  return paragraph.row + lastWhere(paragraph.breaks, (offset) => paragraph.start + offset <= index);
};

const rowRange = (row) => {
  const { paragraphs } = readLayout();
  const paragraph = paragraphs[lastWhere(paragraphs, (item) => item.row <= row)];
  const step = row - paragraph.row;
  const next = paragraph.breaks[step + 1];
  return [
    paragraph.start + paragraph.breaks[step],
    next === undefined ? paragraph.end : paragraph.start + next,
    next === undefined
  ];
};

const narrowing = (depth) => {
  if (depth >= bend.ry) return 1;
  const inset = bend.rx * (1 - Math.max(0, depth) / bend.ry) ** 2;
  return 1 - (2 * inset) / paper.clientWidth;
};

const outline = (top, foot) => {
  const { rx, ry } = bend;
  const width = paper.clientWidth;
  const corner = 8;
  const side = ry ? rx * (1 - corner / ry) ** 2 : 0;
  const waist = Math.max(ry, corner);
  const pull = (corner + waist) / 2;
  return `path("${[
    `M 0 ${foot} L 0 ${top + waist}`,
    `Q 0 ${top + pull} ${side} ${top + corner}`,
    `Q ${rx} ${top} ${rx + corner} ${top}`,
    `L ${width - rx - corner} ${top}`,
    `Q ${width - rx} ${top} ${width - side} ${top + corner}`,
    `Q ${width} ${top + pull} ${width} ${top + waist}`,
    `L ${width} ${foot} Z`
  ].join(' ')}")`;
};

const shapePaper = () => {
  paper.style.clipPath = outline(0, sheetHeight + 96);
  shade.style.clipPath = outline(stage.clientHeight - sheetHeight, stage.clientHeight);
};

const bendRow = (element, y) => {
  const depth = y + bend.line / 2;
  element.style.top = `${y}px`;
  element.style.transform = `scale(${narrowing(depth)}, ${1 - 0.25 * bend.curl * Math.max(0, 1 - Math.max(0, depth) / 140)})`;
};

let shown = [];
let issue = null;

const withEdit = (spans, edit) => {
  if (!edit) return spans;
  const { start, end } = edit;
  const parts = spans.flatMap((span) => [
    { ...span, end: Math.min(span.end, start) },
    { ...span, start: Math.max(span.start, end) }
  ]).filter((span) => span.end > span.start);
  return [...parts, { start, end, kind: 'edit' }].sort((one, two) => one.start - two.start);
};

const drawMarks = () => {
  const { head, line } = bend;
  const scroll = note.scrollTop;
  const { text, rows } = readLayout();
  const spans = withEdit(review(text), issue?.edit && issue);
  shown = spans;
  const first = Math.max(0, Math.floor((scroll - head) / line));
  const last = Math.min(rows, Math.ceil((scroll + note.clientHeight - head) / line));
  const lines = [];
  for (let row = first; row < last; row++) {
    const [start, end] = rowRange(row);
    const element = document.createElement('p');
    let at = start;
    for (let index = lastWhere(spans, (span) => span.start <= start); index < spans.length; index++) {
      const span = spans[index];
      if (span.start >= end) break;
      if (span.end <= start) continue;
      const from = Math.max(span.start, start);
      const to = Math.min(span.end, end);
      const content = text.slice(from, to).trimEnd();
      if (!content) continue;
      const mark = document.createElement('mark');
      mark.dataset.kind = span.kind;
      mark.dataset.span = index;
      mark.textContent = content;
      element.append(text.slice(at, from), mark);
      at = from + content.length;
    }
    if (at === start) continue;
    bendRow(element, head + row * line - scroll);
    lines.push(element);
  }
  marks.replaceChildren(...lines);
};

const drawCurve = () => {
  drawPulp({
    width: paper.clientWidth,
    height: stage.clientHeight + 96,
    above: 96,
    scroll: note.scrollTop,
    rx: bend.rx,
    ry: bend.ry
  });
  const { head, line, ry } = bend;
  const scroll = note.scrollTop;
  paper.style.setProperty('--scrolled', Math.min(1, scroll / 48).toFixed(3));
  const first = Math.max(0, Math.floor((scroll - head) / line));
  const last = Math.min(readLayout().rows, Math.ceil((ry + scroll - head) / line));
  const focused = document.activeElement === note;
  const from = note.selectionStart;
  const to = note.selectionEnd;
  const lines = [];
  const showCaret = focused && from === to && windowActive;
  const caret = document.createElement('i');

  for (let row = first; row < last; row++) {
    const [start, end, closes] = rowRange(row);
    const y = head + row * line - scroll;
    const text = (a, b) => layout.text.slice(a, b);
    const through = closes && from <= end && to > end;
    const element = document.createElement('p');
    bendRow(element, y);

    if (showCaret && from >= start && (from < end || (closes && from === end))) {
      element.append(text(start, from), caret, text(from, end));
    } else if (focused && to > start && (from < end || through)) {
      const mark = document.createElement('mark');
      mark.classList.toggle('through', through);
      mark.textContent = text(Math.max(from, start), Math.min(to, end));
      element.append(text(start, Math.max(from, start)), mark, text(Math.min(to, end), end));
    } else {
      element.textContent = text(start, end);
    }
    lines.push(element);
  }

  const edge = head + last * line - scroll;
  const mask = lines.length ? `linear-gradient(transparent ${edge}px, #000 ${edge}px)` : '';
  note.style.maskImage = mask;
  note.style.webkitMaskImage = mask;

  if (showCaret && !caret.parentElement) {
    const row = rowOf(from);
    const element = document.createElement('p');
    element.className = 'flat';
    element.style.top = `${head + row * line - scroll}px`;
    element.append(layout.text.slice(rowRange(row)[0], from), caret);
    lines.push(element);
  }

  curve.replaceChildren(...lines);
  const furthest = note.clientWidth - parseFloat(getComputedStyle(note).paddingRight);
  if (caret.offsetLeft > furthest) caret.style.left = `${furthest}px`;
  drawMarks();
  placeTip();
};

const tipChange = $('tipChange');
const TITLES = {
  hard: 'Hard to read',
  dense: 'Very hard to read',
  adverb: 'Weak adverb',
  passive: 'Passive voice',
  phrase: 'Wordy phrase'
};
const ADVICE = {
  hard: 'Shorten this sentence or split it in two.',
  dense: 'Split this sentence and remove words you don’t need.',
  adverb: 'Remove it or choose a stronger verb.',
  passive: 'Say who does the action.',
  phrase: 'Remove this. You don’t need it.'
};
const tipText = $('tipText');
const tipFix = $('tipFix');
const tipAsk = $('tipAsk');
let rewrite = null;
let asking = null;

const placeTip = () => {
  if (!issue) return;
  const anchor = issue.anchor ?? marks.querySelector(issue.edit ? '[data-kind="edit"]' : `[data-span="${issue.index}"]`);
  tip.style.visibility = anchor ? '' : 'hidden';
  if (!anchor) return;
  const box = anchor.getBoundingClientRect();
  const height = window.visualViewport?.height ?? window.innerHeight;
  const above = box.top - tip.offsetHeight - 8;
  const top = above >= 12 ? above : Math.max(12, Math.min(box.bottom + 8, height - tip.offsetHeight - 12));
  const left = Math.max(12, Math.min(box.left, document.documentElement.clientWidth - tip.offsetWidth - 12));
  tip.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
};

const closeTip = () => {
  if (!issue) return;
  const inside = issue.keyboard || tip.contains(document.activeElement);
  const edited = issue.edit;
  asking?.abort();
  asking = null;
  issue = null;
  rewrite = null;
  tip.hidden = true;
  tipChange.hidden = true;
  $('tipClose').textContent = 'Dismiss';
  tipAsk.hidden = false;
  if (edited) drawMarks();
  if (inside) note.focus({ preventScroll: true });
};

const focusTip = () => {
  if (issue?.keyboard) [tipFix, tipAsk, $('tipClose')].find((item) => !item.hidden).focus({ preventScroll: true });
};

const openTip = (index, keyboard = false) => {
  closeTip();
  const span = shown[index];
  if (!span?.sentence) return;
  issue = { ...span, index, keyboard };
  $('tipTitle').textContent = TITLES[span.kind];
  tipText.textContent = span.fix && span.kind === 'phrase' ? `Try “${span.fix}” instead.` : ADVICE[span.kind];
  tipFix.hidden = span.fix === null;
  tipFix.textContent = span.fix ? 'Replace' : 'Remove';
  tipAsk.disabled = false;
  tipAsk.textContent = 'Ask Beatrice';
  tip.hidden = false;
  placeTip();
  focusTip();
};

const replaceText = (start, end, text) => {
  closeTip();
  note.focus({ preventScroll: true });
  note.setSelectionRange(start, end);
  if (text) document.execCommand('insertText', false, text);
  else document.execCommand('delete');
};

const applyFix = () => {
  if (!issue) return;
  if (issue.anchor) {
    meet();
    closeTip();
    readPage();
    return;
  }
  if (issue.edit) {
    const { start, end, edit, keyboard } = issue;
    const space = edit.replacement ? 0 : note.value.slice(end).match(/^[ \t]*/)[0].length;
    const closing = remark;
    edits.shift();
    replaceText(start, end + space, edit.replacement);
    remark = closing;
    nextEdit(keyboard);
    return;
  }
  const { sentence, fix } = issue;
  let { start, end } = issue;
  if (rewrite) {
    replaceText(sentence.start, sentence.end, rewrite);
    return;
  }
  if (fix === null) return;
  const value = note.value;
  const opens = !/[\p{L}\p{N}]/u.test(value.slice(sentence.start, start));
  let text = fix;
  if (!fix && opens) {
    end += value.slice(end, sentence.end).match(/^,?[ \t]*/)[0].length;
    const [letter = ''] = value.slice(end, sentence.end).match(/^\p{L}/u) ?? [];
    end += letter.length;
    text = letter.toUpperCase();
  } else if (!fix) {
    start -= value.slice(sentence.start, start).match(/[ \t]*$/)[0].length;
  } else if (/^\p{Lu}/u.test(value.slice(start, end))) {
    text = fix[0].toUpperCase() + fix.slice(1);
  }
  replaceText(start, end, text);
};

const FAILURES = {
  400: 'This sentence is too long. Split it, then try again.',
  429: 'You’ve reached the limit for now. Try again later.',
  503: 'Beatrice isn’t available right now. Try again later.'
};

const MET_KEY = 'beatrice-met';
const INTRODUCTION = 'Beatrice is your AI editor. She reads your writing and suggests edits for you to review. AI can make mistakes, so check each edit.';
const beatrice = $('beatrice');
const deskSwitch = $('switch');
let met = read(MET_KEY) === 'yes';
let edits = [];
let remark = '';
let reading = null;

const meet = () => {
  met = true;
  write(MET_KEY, 'yes');
};

const say = (text) => {
  beatrice.textContent = text;
  beatrice.setAttribute('aria-disabled', String(Boolean(reading) && !edits.length));
};

const sayWhere = () => {
  if (edits.length) say(`${edits.length} ${edits.length === 1 ? 'edit' : 'edits'} from Beatrice`);
  else if (reading) say('Reading your page\u00A0…');
  else say('Beatrice');
};

const showRemark = (keyboard = false) => {
  if (!remark || reading || edits.length) return;
  closeTip();
  issue = { anchor: beatrice, keyboard };
  $('tipTitle').textContent = 'Beatrice';
  tipText.textContent = remark;
  tipFix.hidden = true;
  tipAsk.hidden = true;
  $('tipClose').textContent = 'Got it';
  tip.hidden = false;
  remark = '';
  placeTip();
  focusTip();
};

const placeOf = (edit) => {
  const start = note.value.indexOf(edit.quote);
  return start < 0 || note.value.indexOf(edit.quote, start + 1) >= 0 ? null : { start, end: start + edit.quote.length };
};

const nextEdit = (keyboard = false) => {
  closeTip();
  while (edits.length && !placeOf(edits[0])) edits.shift();
  sayWhere();
  if (!edits.length) {
    showRemark(keyboard);
    return;
  }
  const edit = edits[0];
  const place = placeOf(edit);
  note.setSelectionRange(place.start, place.start);
  revealCaret();
  issue = { ...place, edit, keyboard };
  $('tipTitle').textContent = 'Suggested edit';
  tipText.textContent = edit.reason;
  tipChange.textContent = edit.replacement;
  tipChange.hidden = !edit.replacement;
  tipFix.hidden = false;
  tipFix.textContent = edit.replacement ? 'Replace' : 'Remove';
  tipAsk.disabled = false;
  tipAsk.textContent = 'Skip';
  $('tipClose').textContent = 'Later';
  tip.hidden = false;
  moveMarker();
  drawCurve();
  focusTip();
};

const readPage = async (keyboard = false) => {
  const text = note.value;
  if (!text.trim()) {
    remark = 'Write something, then ask Beatrice for edits.';
    showRemark(keyboard);
    return;
  }
  const request = new AbortController();
  reading = request;
  edits = [];
  remark = '';
  sayWhere();
  let failure = '';
  let count = 0;
  try {
    const response = await fetch('/api/edit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ note: text }),
      signal: request.signal
    });
    if (!response.ok) {
      failure = response.status === 400 ? 'This page is too long. Shorten it to 20,000 characters, then try again.' : FAILURES[response.status] ?? 'Beatrice couldn’t finish. Try again in a moment.';
    } else {
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let rest = '';
      let finished = false;
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        const lines = (rest + value).split('\n');
        rest = lines.pop();
        lines.filter(Boolean).map((line) => JSON.parse(line)).forEach((item) => {
          if (item.edit) {
            count += 1;
            edits.push(item.edit);
            if (count === 1 && !issue) nextEdit(keyboard);
            else sayWhere();
          } else {
            finished = true;
            remark = item.remark;
          }
        });
      }
      if (!finished) failure = 'Beatrice couldn’t finish. Try again in a moment.';
    }
  } catch (e) {
    failure = 'Beatrice couldn’t finish. Try again in a moment.';
  }
  reading = null;
  if (failure) remark = failure;
  else if (!remark) remark = count ? 'You’ve reviewed every edit.' : 'Looks good. No edits needed.';
  sayWhere();
  if (!issue) showRemark(keyboard);
};

const askBeatrice = (keyboard) => {
  if (edits.length) {
    nextEdit(keyboard);
    return;
  }
  if (reading) return;
  if (met) {
    readPage(keyboard);
    return;
  }
  closeTip();
  issue = { anchor: beatrice, keyboard };
  $('tipTitle').textContent = 'Meet Beatrice';
  tipText.textContent = INTRODUCTION;
  tipFix.hidden = false;
  tipFix.textContent = 'Get edits';
  tipAsk.hidden = true;
  $('tipClose').textContent = 'Not now';
  tip.hidden = false;
  placeTip();
  focusTip();
};

const askGemini = async () => {
  if (!issue || asking) return;
  if (issue.edit) {
    const { keyboard } = issue;
    edits.shift();
    nextEdit(keyboard);
    return;
  }
  if (!met) {
    meet();
    $('tipTitle').textContent = 'Meet Beatrice';
    tipText.textContent = INTRODUCTION;
    tipFix.hidden = true;
    tipAsk.textContent = 'Continue';
    placeTip();
    focusTip();
    return;
  }
  const { sentence } = issue;
  const original = note.value.slice(sentence.start, sentence.end);
  const request = new AbortController();
  asking = request;
  tipAsk.disabled = true;
  tipAsk.textContent = 'Rewriting\u00A0…';
  let answer = '';
  let failure = 'Beatrice couldn’t finish. Try again in a moment.';
  try {
    const response = await fetch('/api/rewrite', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sentence: original }),
      signal: request.signal
    });
    if (response.ok) answer = (await response.json()).text ?? '';
    else failure = FAILURES[response.status] ?? failure;
  } catch (e) {}
  if (asking !== request) return;
  asking = null;
  tipAsk.disabled = false;
  tipAsk.textContent = 'Try again';
  if (answer && answer !== original) {
    rewrite = answer;
    $('tipTitle').textContent = 'Suggested edit';
    tipText.textContent = answer;
    tipFix.hidden = false;
    tipFix.textContent = 'Replace';
  } else {
    tipText.textContent = answer ? 'Looks good. No edits needed.' : failure;
  }
  placeTip();
  focusTip();
};

const showDesk = (name) => {
  setDesk(name);
  const label = currentDesk() === 'evening' ? 'Switch to day' : 'Switch to evening';
  deskSwitch.setAttribute('aria-label', label);
  deskSwitch.title = label;
};

const switchDesk = () => {
  const desk = currentDesk() === 'evening' ? 'day' : 'evening';
  write(DESK_KEY, desk);
  if (reducedMotion.matches || !document.startViewTransition) showDesk(desk);
  else document.startViewTransition(() => showDesk(desk));
};

const markAt = (x, y) => [...marks.querySelectorAll('mark')].find((mark) => {
  const box = mark.getBoundingClientRect();
  return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
});

const indexAt = (x, y) => {
  const box = note.getBoundingClientRect();
  const row = Math.floor((y - box.top + note.scrollTop - bend.head) / bend.line);
  const scale = narrowing(bend.head + (row + 0.5) * bend.line - note.scrollTop);
  const centre = box.left + box.width / 2;
  const position = document.caretPositionFromPoint?.(centre + (x - centre) / scale, y);
  return position?.offsetNode === note ? position.offset : null;
};

const followPointer = () => {
  if (!drag || drag.start === null || !note.style.maskImage) return;
  const index = indexAt(drag.x, drag.y);
  if (index === null) return;
  const from = Math.min(drag.start, index);
  const to = Math.max(drag.start, index);
  if (note.selectionStart === from && note.selectionEnd === to) return;
  note.setSelectionRange(from, to, index < drag.start ? 'backward' : 'forward');
};

const revealCaret = () => {
  const caret = note.selectionEnd;
  if (!paper.classList.contains('full') || caret !== note.selectionStart || caret === note.value.length) return;
  const styles = getComputedStyle(note);
  const top = bend.head + rowOf(caret) * bend.line;
  const lowest = top + bend.line + parseFloat(styles.paddingBottom) - note.clientHeight;
  const highest = top - parseFloat(styles.getPropertyValue('--fade'));
  if (note.scrollTop < lowest) note.scrollTop = lowest;
  else if (note.scrollTop > highest) note.scrollTop = highest;
};

const feed = (distance) => {
  if (reducedMotion.matches || !distance) return;
  const limit = parseFloat(getComputedStyle(note).lineHeight) * 2.5;
  const offset = Math.max(-limit, Math.min(limit, distance));
  const targets = paper.classList.contains('full') ? [note, curve, marks, pulp] : [paper];
  targets.forEach((target) => target.animate(
    [{ transform: `translateY(${offset}px)` }, { transform: 'none' }],
    { duration: 130, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)' }
  ).onfinish = placeTip);
};

const fitPaper = ({ animate = false, follow = false } = {}) => {
  const styles = getComputedStyle(note);
  const available = stage.clientHeight - parseFloat(getComputedStyle(paper).getPropertyValue('--gap'));
  const shortest = parseFloat(styles.paddingTop) + parseFloat(styles.lineHeight) + parseFloat(styles.paddingBottom);
  const before = contentHeight;
  const scroll = note.scrollTop;

  if (note.scrollHeight > note.clientHeight && note.clientHeight >= available) {
    contentHeight = note.scrollHeight;
  } else {
    note.style.height = '0px';
    contentHeight = note.scrollHeight;
    note.style.height = '';
  }

  const full = contentHeight > available;
  paper.style.height = `${Math.min(contentHeight, available)}px`;
  paper.classList.toggle('full', full);
  const curl = Math.max(0, Math.min(1, (contentHeight - shortest) / Math.max(1, available - shortest)));
  paper.style.setProperty('--curl', curl.toFixed(3));
  bend = {
    rx: parseFloat(styles.getPropertyValue('--bow')) * curl,
    ry: curl ? Math.min(parseFloat(styles.getPropertyValue('--drop')), contentHeight, available) : 0,
    curl,
    head: parseFloat(styles.paddingTop),
    line: parseFloat(styles.lineHeight)
  };
  sheetHeight = Math.min(contentHeight, available);
  shapePaper();
  note.scrollTop = follow ? note.scrollHeight : scroll;

  if (animate && (follow || !full)) feed(contentHeight - before);
};

const render = (options) => {
  fitPaper(options);
  moveMarker();
  drawCurve();
  print.textContent = note.value;
};

const fitViewport = () => {
  const viewport = window.visualViewport;
  if (viewport && viewport.scale === 1) {
    document.documentElement.style.setProperty('--viewport', `${viewport.height}px`);
    window.scrollTo(0, 0);
  }
  document.body.classList.toggle('compact', (viewport?.height ?? window.innerHeight) < 560);
  const atEnd = note.selectionEnd === note.value.length;
  render({ follow: atEnd });
};

window.addEventListener('wheel', (e) => {
  if (e.ctrlKey) e.preventDefault();
}, { passive: false });
window.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && !e.altKey && /^[-+=_]$/.test(e.key)) e.preventDefault();
});
['gesturestart', 'gesturechange'].forEach((type) => {
  document.addEventListener(type, (e) => e.preventDefault(), { passive: false });
});

note.addEventListener('keydown', wakeSound);
note.addEventListener('pointerup', wakeSound);
note.addEventListener('compositionend', () => {
  queueSave();
  render();
});

note.addEventListener('input', (e) => {
  closeTip();
  const atEnd = note.selectionEnd === note.value.length;
  queueSave();
  strike();
  clack(e);
  render({ animate: true, follow: atEnd });
  revealCaret();
});

document.addEventListener('selectionchange', () => {
  if (document.activeElement !== note) return;
  followPointer();
  moveMarker();
  drawCurve();
});
note.addEventListener('select', moveMarker);
note.addEventListener('keyup', (e) => {
  moveMarker();
  if (/^(Arrow|Home|End|Page)/.test(e.key)) revealCaret();
});
note.addEventListener('scroll', drawCurve, { passive: true });
note.addEventListener('focus', drawCurve);
note.addEventListener('blur', drawCurve);
window.addEventListener('focus', () => {
  windowActive = true;
  drawCurve();
});
window.addEventListener('blur', () => {
  windowActive = false;
  drawCurve();
});
note.addEventListener('mousedown', (e) => {
  const plain = e.button === 0 && e.detail === 1 && !e.shiftKey;
  drag = plain ? { start: indexAt(e.clientX, e.clientY), x: e.clientX, y: e.clientY } : null;
});
document.addEventListener('mousemove', (e) => {
  if (drag) Object.assign(drag, { x: e.clientX, y: e.clientY });
});
document.addEventListener('mouseup', () => {
  followPointer();
  drag = null;
});
note.addEventListener('click', (e) => {
  const mark = note.selectionStart === note.selectionEnd ? markAt(e.clientX, e.clientY) : null;
  moveMarker();
  revealCaret();
  if (mark) openTip(Number(mark.dataset.span));
  else closeTip();
});

[tip, beatrice, deskSwitch].forEach((item) => item.addEventListener('mousedown', (e) => e.preventDefault()));
beatrice.addEventListener('click', (e) => askBeatrice(e.detail === 0));
deskSwitch.addEventListener('click', switchDesk);
tipFix.addEventListener('click', applyFix);
tipAsk.addEventListener('click', askGemini);
$('tipClose').addEventListener('click', closeTip);
document.addEventListener('pointerdown', (e) => {
  if (e.target !== note && e.target !== beatrice && !tip.contains(e.target)) closeTip();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeTip();
  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !e.isComposing) {
    e.preventDefault();
    askBeatrice(true);
    return;
  }
  if (e.key !== '.' || !(e.metaKey || e.ctrlKey) || e.isComposing) return;
  e.preventDefault();
  const caret = note.selectionEnd;
  const index = shown.findIndex((span) => span.sentence && span.start <= caret && span.end >= caret);
  if (index < 0) return;
  revealCaret();
  openTip(index, true);
});

window.addEventListener('storage', (e) => {
  if (e.key === DESK_KEY) showDesk(e.newValue);
  if (e.key !== NOTE_KEY || e.newValue === null || e.newValue === note.value) return;
  clearTimeout(saveTimer);
  dirty = false;
  closeTip();
  const caret = note.selectionEnd;
  note.value = e.newValue;
  note.setSelectionRange(caret, caret);
  render();
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) save();
});
window.addEventListener('pagehide', save);
window.addEventListener('resize', fitViewport);
window.visualViewport?.addEventListener('resize', fitViewport);

showDesk(currentDesk());
note.value = read(NOTE_KEY) ?? '';
note.setSelectionRange(note.value.length, note.value.length);

fitViewport();
document.fonts.ready.then(() => {
  wraps.clear();
  layout = null;
  fitViewport();
});
note.focus({ preventScroll: true });
loadSound();

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}

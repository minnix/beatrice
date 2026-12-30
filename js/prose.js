const PHRASES = {
  'a number of': 'many', 'accompany': 'go with', 'accomplish': 'do', 'additional': 'more', 'all of the': 'all the',
  'approximately': 'about', 'as a result of': 'because of', 'as well as': 'and', 'ascertain': 'find out',
  'at the present time': 'now', 'at this point in time': 'now', 'commence': 'start', 'component': 'part',
  'demonstrate': 'show', 'despite the fact that': 'although', 'due to the fact that': 'because',
  'endeavor': 'try', 'endeavour': 'try', 'facilitate': 'help', 'for the purpose of': 'for',
  'has the ability to': 'can', 'have the ability to': 'can', 'however': 'but', 'i believe': '', 'i think': '',
  'in addition': 'also', 'in close proximity to': 'near', 'in order to': 'to', 'in regard to': 'about',
  'in spite of': 'despite', 'in the event that': 'if', 'in the near future': 'soon', 'initiate': 'start',
  'is able to': 'can', 'it is important to note that': '', 'kind of': '', 'maybe': '', 'methodology': 'method',
  'a majority of': 'most', 'nevertheless': 'still', 'numerous': 'many', 'on a regular basis': 'often',
  'perhaps': '', 'prior to': 'before', 'purchase': 'buy', 'regarding': 'about', 'sort of': '',
  'subsequent to': 'after', 'sufficient': 'enough', 'terminate': 'end', 'the fact that': 'that',
  'utilise': 'use', 'utilize': 'use', 'very': '', 'with reference to': 'about', 'with the exception of': 'except'
};

const NOT_ADVERBS = new Set(`ally anomaly apply assembly barfly belly bully butterfly chilly comply costly curly daily deadly
dolly early elderly family firefly fly folly friendly ghastly gully hilly holy homely hourly imply italy jelly jolly july
kindly likely lily lively lonely lovely melancholy molly monopoly monthly multiply nightly only orderly ply quarterly rally
rely reply sally scholarly silly sly smelly supply surly tally ugly unlikely weekly wily woolly worldly yearly`.split(/\s+/));

const NOT_PASSIVE = new Set(`bed excited hundred indeed interested kindred need red sacred scared shed speed tired worried
naked wicked supposed embed seed feed`.split(/\s+/));

const PARTICIPLES = `beaten begun bitten blown born bought bound broken brought built burnt caught chosen cut done drawn driven
drunk eaten fed felt forbidden forgotten forgiven found frozen given grown heard held hidden hit hung hurt kept known laid led
left lent lost made meant met paid put read ridden rung said seen sent set sewn shaken shot shown shut sold spent spoken spread
stolen struck stuck sung sunk sworn swept taken taught thrown told torn thought understood won worn written wound`.split(/\s+/);

const PHRASE_PATTERN = new RegExp(
  `(?<![\\p{L}\\p{N}'’-])(?:${Object.keys(PHRASES).sort((a, b) => b.length - a.length).join('|').replaceAll(' ', '[ \\t]+')})(?![\\p{L}\\p{N}'’-])`,
  'giu'
);
const PASSIVE_PATTERN = new RegExp(
  `\\b(?:am|is|are|was|were|be|been|being)[ \\t]+(?:(?:not|\\w+ly)[ \\t]+)?(\\w+ed|${PARTICIPLES.join('|')})\\b`,
  'gi'
);
const ADVERB_PATTERN = /(?<![\p{L}\p{N}'’-])\p{L}+ly(?![\p{L}\p{N}'’-])/giu;
const ABBREVIATION = /(?:^|[\s("“])(?:mr|mrs|ms|dr|prof|sr|jr|st|vs|etc|e\.g|i\.e|no|fig|[a-hj-z])\.$/i;

const findSentences = (text) => {
  const sentences = [];
  let offset = 0;
  const add = (from, to) => {
    const content = text.slice(from, to);
    const start = from + content.length - content.trimStart().length;
    const end = from + content.trimEnd().length;
    if (end > start) sentences.push({ start, end, kind: difficulty(text.slice(start, end)) });
  };
  text.split('\n').forEach((paragraph) => {
    let from = 0;
    for (const stop of paragraph.matchAll(/[.!?…]+["'”’)\]]*(?=\s|$)/g)) {
      const to = stop.index + stop[0].length;
      if (to < paragraph.length && ABBREVIATION.test(paragraph.slice(from, to))) continue;
      add(offset + from, offset + to);
      from = to;
    }
    add(offset + from, offset + paragraph.length);
    offset += paragraph.length + 1;
  });
  return sentences;
};

const difficulty = (sentence) => {
  const words = sentence.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) ?? [];
  if (words.length < 14) return null;
  const letters = words.join('').replace(/['’-]/g, '').length;
  const grade = Math.round(4.71 * (letters / words.length) + 0.5 * words.length - 21.43);
  if (grade >= 14) return 'dense';
  return grade >= 10 ? 'hard' : null;
};

const findWords = (text) => {
  const found = [];
  const taken = new Uint8Array(text.length);
  const add = (match, kind, fix) => {
    const start = match.index;
    const end = start + match[0].length;
    if (taken.subarray(start, end).includes(1)) return;
    taken.fill(1, start, end);
    found.push({ start, end, kind, fix });
  };
  for (const match of text.matchAll(PHRASE_PATTERN)) {
    add(match, 'phrase', PHRASES[match[0].toLowerCase().replace(/\s+/g, ' ')]);
  }
  for (const match of text.matchAll(PASSIVE_PATTERN)) {
    if (!NOT_PASSIVE.has(match[1].toLowerCase())) add(match, 'passive', null);
  }
  for (const match of text.matchAll(ADVERB_PATTERN)) {
    if (!NOT_ADVERBS.has(match[0].toLowerCase())) add(match, 'adverb', '');
  }
  return found.sort((a, b) => a.start - b.start);
};

let reviewed = { text: null, spans: [] };

const review = (text) => {
  if (reviewed.text === text) return reviewed.spans;
  const words = findWords(text);
  const spans = [];
  let next = 0;
  findSentences(text).forEach((sentence) => {
    let at = sentence.start;
    const fill = (to) => {
      if (sentence.kind && to > at) spans.push({ start: at, end: to, kind: sentence.kind, fix: null, sentence });
    };
    while (next < words.length && words[next].start < sentence.end) {
      const word = words[next];
      fill(word.start);
      spans.push({ ...word, sentence });
      at = word.end;
      next += 1;
    }
    fill(sentence.end);
  });
  reviewed = { text, spans };
  return spans;
};

export const choices = [
  { icon: 'higher', label: '想钱想疯了？' },
  { icon: 'equal', label: '就是这个价' },
  { icon: 'lower', label: '你做慈善呢？' },
];

export function makeQuote(row) {
  const cents = Math.round(row.value * 100);
  const direction = Math.floor(Math.random() * 3) - 1;
  const distance = 1 + Math.floor(Math.random() * Math.floor(cents * 0.3));
  return { ...row, value: cents / 100, quote: (cents + direction * distance) / 100 };
}

export function judge(row, answer) {
  const expected = choices[1 - Math.sign(row.quote - row.value)].label;
  const correct = answer === expected;
  const grade = correct
    ? { label: '答对了', tone: 'green', anim: 'anim-pop' }
    : { label: '答错了', tone: 'rust', anim: 'anim-shake' };
  return { row, guess: row.quote, actual: row.value, answer, expected, correct, grade };
}

export function score(records) {
  const hits = records.filter(record => record.correct).length;
  return { hits, points: hits * 20 };
}

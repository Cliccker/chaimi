import { ROUNDS } from './questions.js';
import { makeQuote, judge, choices, score } from './judgment.js';

const ROUND_GRADES = [
  { max: 0.10, label: '神准！', tone: 'gold', anim: 'anim-pop', note: '几乎分毫不差，菜篮子达人！' },
  { max: 0.25, label: '很接近', tone: 'green', anim: 'anim-pop', note: '手感很稳，常买菜的人！' },
  { max: 0.50, label: '差一点', tone: 'amber', anim: 'anim-wobble', note: '有点偏差，行情悄悄变啦。' },
  { max: Infinity, label: '离谱啦！', tone: 'rust', anim: 'anim-shake', note: '看来确实好久没逛菜市场了～' },
];

const TITLES = [
  {
    max: 0.10,
    badge: 'S 级',
    name: '菜场活账本',
    desc: '柴米油盐都在心里，一斤一两分毫不差。',
    tone: 'gold',
    confetti: true,
  },
  {
    max: 0.20,
    badge: 'A 级',
    name: '烟火生活家',
    desc: '常逛菜市、懂时令，日子过得热气腾腾。',
    tone: 'green',
    confetti: true,
  },
  {
    max: 0.35,
    badge: 'B 级',
    name: '偶尔下厨人',
    desc: '对常买的几样心里有数，换个品种就得摸摸价签。',
    tone: 'amber',
    confetti: false,
  },
  {
    max: 0.55,
    badge: 'C 级',
    name: '外卖常驻客',
    desc: '点单飞快，但菜篮子里的真实物价已经有点模糊了。',
    tone: 'orange',
    confetti: false,
  },
  {
    max: Infinity,
    badge: 'D 级',
    name: '不食人间烟火',
    desc: '确实很久没关心粮食和蔬菜啦！不如去逛逛今日行情？',
    tone: 'rust',
    confetti: false,
  },
];

function el(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children.filter(c => c !== null && c !== undefined));
  return node;
}

function formatPrice(value) {
  return Number(value.toFixed(2)).toString();
}

function formatPct(ratio) {
  return `${(ratio * 100).toFixed(1)}%`;
}

function animateNumber(targetEl, finalValue, duration = 420) {
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (reduced) {
    targetEl.textContent = formatPrice(finalValue);
    return;
  }
  const start = performance.now();
  const initial = Math.max(0.1, finalValue * (0.4 + Math.random() * 0.9));
  function step(now) {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    const val = initial + (finalValue - initial) * eased;
    targetEl.textContent = formatPrice(t >= 1 ? finalValue : val);
    if (t < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

function spawnConfetti(host) {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const colors = ['#d93b2b', '#4c9a3f', '#f5cb38', '#eb7b24', '#305139', '#ff7c61'];
  const layer = el('div', 'px-confetti-layer');
  layer.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 22; i += 1) {
    const piece = el('span', 'px-confetti');
    piece.style.setProperty('--x', `${6 + Math.random() * 88}%`);
    piece.style.setProperty('--dx', `${(Math.random() - 0.5) * 90}px`);
    piece.style.setProperty('--delay', `${Math.random() * 0.45}s`);
    piece.style.setProperty('--dur', `${1.1 + Math.random() * 0.8}s`);
    piece.style.setProperty('--color', colors[i % colors.length]);
    layer.append(piece);
  }
  host.append(layer);
  setTimeout(() => layer.remove(), 2600);
}

export function playPriceGame(root, { data, helpers, deck }, judging) {
  const { illustration, typeLabels } = helpers;
  let questions = [];
  let index = 0;
  let records = [];
  let revealed = false;

  function startNewGame() {
    questions = deck.draw();
    if (judging) questions = questions.map(makeQuote);
    index = 0;
    records = [];
    revealed = false;
    render();
  }

  function submitAnswer(record) {
    if (revealed || record.row !== questions[index]) return;
    deck.remember(record.row.slug);
    records.push(record);
    revealed = true;
    render();
  }

  function renderProgress() {
    const bar = el('div', 'game-progress');
    bar.setAttribute('role', 'list');
    bar.setAttribute('aria-label', '答题进度');
    for (let i = 0; i < ROUNDS; i += 1) {
      const rec = records[i];
      const state = rec ? `done tone-${rec.grade.tone}` : i === index && records.length < ROUNDS ? 'active' : 'pending';
      const slot = el('div', `progress-slot ${state}`, el('span', 'slot-num', `0${i + 1}`));
      slot.setAttribute('role', 'listitem');
      if (rec) slot.title = `${data.products[rec.row.slug].name}：${judging ? rec.grade.label : formatPct(rec.error)}`;
      bar.append(slot);
    }
    return bar;
  }

  function renderRound() {
    const row = questions[index];
    const product = data.products[row.slug];
    const card = el('div', 'card game-card');

    const topMeta = el('div', 'game-head',
      renderProgress(),
      el('span', 'game-counter', `第 ${index + 1} / ${ROUNDS} 题`)
    );

    const sprite = illustration(row.slug);
    sprite.className = 'game-sprite';
    const spriteStage = el('div', 'game-sprite-stage', sprite);

    const contextText = `${row.region} · ${row.channel || row.source_name} · ${typeLabels[row.price_type]} · ${row.period}`;
    const info = el('div', 'game-item-info',
      el('div', 'card-top', el('span', 'tag', row.group), row.spec ? el('span', 'tag tone-neutral', row.spec) : null),
      el('h3', 'game-item-name', product.name),
      el('p', 'spec', contextText)
    );

    const promptRow = el('div', 'game-prompt', spriteStage, info);
    card.append(topMeta, promptRow);

    if (!revealed && judging) {
      const buttons = el('div', 'quote-choices');
      for (const { icon, label } of choices) {
        const symbol = el('span', `quote-icon ${icon}`);
        symbol.setAttribute('aria-hidden', 'true');
        const button = el('button', 'px-btn', symbol, label);
        button.onclick = () => submitAnswer(judge(row, label));
        buttons.append(button);
      }
      card.append(
        el('div', 'quote-ticket', '摊主标价 ', el('strong', '', `¥${row.quote.toFixed(2)}`), ' 元/斤'),
        el('p', 'quote-question', '和实际参考价比，摊主标得怎么样？'),
        buttons,
        el('p', 'spec quote-rule', '标价在实际价上下 30% 以内，答对一题得 20 分。')
      );
      root.replaceChildren(card);
      buttons.firstChild.focus({ preventScroll: true });
      return;
    }

    if (!revealed) {
      const form = el('form', 'game-form');
      const input = el('input', 'game-input');
      input.type = 'number';
      input.step = '0.1';
      input.min = '0.1';
      input.max = '999';
      input.inputMode = 'decimal';
      input.placeholder = '如 3.5';
      input.required = true;
      input.setAttribute('aria-label', `猜测${product.name}的价格（元/斤）`);

      const inputWrap = el('div', 'game-input-wrap',
        el('span', 'game-currency', '¥'),
        input,
        el('span', 'game-unit', '元 / 斤')
      );

      const nudges = el('div', 'game-nudges');
      for (const delta of [-1, -0.5, 0.5, 1]) {
        const btn = el('button', 'px-btn px-btn-mini', `${delta > 0 ? '+' : ''}${delta}`);
        btn.type = 'button';
        btn.onclick = () => {
          const cur = parseFloat(input.value) || 0;
          const next = Math.max(0.1, Math.round((cur + delta) * 10) / 10);
          input.value = String(next);
          input.focus();
        };
        nudges.append(btn);
      }

      const submit = el('button', 'px-btn px-btn-primary game-submit', '就猜这个价！');
      submit.type = 'submit';

      form.append(inputWrap, nudges, submit);
      form.onsubmit = event => {
        event.preventDefault();
        const guess = parseFloat(input.value);
        if (!Number.isFinite(guess) || guess <= 0) {
          input.focus();
          return;
        }
        const error = Math.abs(guess - row.value) / row.value;
        const grade = ROUND_GRADES.find(g => error <= g.max);
        submitAnswer({ row, guess, actual: row.value, error, grade });
      };
      card.append(form);
      root.replaceChildren(card);
      setTimeout(() => input.focus({ preventScroll: true }), 40);
      return;
    }

    // Revealed state
    const rec = records[index];
    const diff = rec.guess - rec.actual;
    const dir = Math.abs(diff) < 0.005 ? '完全猜中' : diff > 0 ? `偏高 ${formatPrice(diff)} 元` : `偏低 ${formatPrice(Math.abs(diff))} 元`;
    const maxVal = Math.max(rec.guess, rec.actual, 0.1);
    const guessPct = Math.max(8, Math.round((rec.guess / maxVal) * 100));
    const actualPct = Math.max(8, Math.round((rec.actual / maxVal) * 100));

    const actualNum = el('strong', 'reveal-number', formatPrice(rec.actual));
    const badge = el('span', `game-grade-badge tone-${rec.grade.tone}`, rec.grade.label);
    const revealBox = el('div', `game-reveal ${rec.grade.anim} tone-${rec.grade.tone}`,
      el('div', 'reveal-top',
        badge,
        el('span', 'reveal-offset', judging ? `你选了「${rec.answer}」 · ${rec.correct ? '+20' : '+0'} 分` : `偏移 ${formatPct(rec.error)} · ${dir}`)
      ),
      el('div', 'reveal-prices',
        el('div', 'reveal-col',
          el('span', 'spec', judging ? '摊主标价' : '你的猜测'),
          el('strong', 'reveal-guess', `${formatPrice(rec.guess)} 元/斤`)
        ),
        el('div', 'reveal-col',
          el('span', 'spec', '实际参考价'),
          el('span', 'reveal-actual-wrap', actualNum, el('small', '', ' 元/斤'))
        )
      ),
      el('div', 'compare-bars',
        el('div', 'compare-row',
          el('span', '', judging ? '标' : '猜'),
          el('div', 'compare-track', el('span', 'compare-fill fill-guess', ''))
        ),
        el('div', 'compare-row',
          el('span', '', '实'),
          el('div', 'compare-track', el('span', 'compare-fill fill-actual', ''))
        )
      ),
      el('p', 'reveal-note', judging ? `正确答案「${rec.expected}」 · ${diff === 0 ? '标价与实际价一致' : `标价${dir}/斤`}` : rec.grade.note)
    );

    const bars = revealBox.querySelectorAll('.compare-fill');
    bars[0].style.width = `${guessPct}%`;
    bars[1].style.width = `${actualPct}%`;

    const nextBtn = el('button', 'px-btn px-btn-primary', index + 1 < ROUNDS ? '下一题 →' : judging ? '查看成绩 →' : '揭晓我的称号 🏆');
    nextBtn.type = 'button';
    nextBtn.onclick = () => {
      index += 1;
      revealed = false;
      render();
    };

    const histLink = el('a', 'px-btn px-btn-ghost', '看真实走势 ↗');
    histLink.href = `#/product/${row.slug}`;

    card.append(revealBox, el('div', 'game-actions', nextBtn, histLink));
    root.replaceChildren(card);
    if (!judging) animateNumber(actualNum, rec.actual);
    nextBtn.focus({ preventScroll: true });
  }

  function classicSummary() {
    const avgError = records.reduce((sum, r) => sum + r.error, 0) / records.length;
    const best = [...records].sort((a, b) => a.error - b.error)[0];
    const title = TITLES.find(t => avgError <= t.max);
    return {
      title,
      metrics: [['5 轮平均偏移', formatPct(avgError)], ['最准一题', `${data.products[best.row.slug].name}（${formatPct(best.error)}）`]],
      result: `平均偏移 ${formatPct(avgError)}，获得称号「${title.name}」`,
    };
  }

  function judgmentSummary() {
    const { hits, points } = score(records);
    const title = TITLES[Math.min(ROUNDS - hits, TITLES.length - 1)];
    return {
      title,
      metrics: [['本局得分', `${points} / 100 分`], ['答对题数', `${hits} / ${ROUNDS} 题`]],
      result: `判断标价答对 ${hits} 题，得到 ${points} 分`,
    };
  }

  function renderSummary() {
    const { title, metrics, result } = judging ? judgmentSummary() : classicSummary();
    const card = el('div', `card game-card game-summary tone-${title.tone}`);

    const stamp = el('div', `title-stamp tone-${title.tone}`,
      el('span', 'stamp-rank', title.badge),
      el('h3', 'stamp-name', title.name)
    );

    const list = el('ul', 'summary-list', ...records.map((rec, i) => {
      const icon = illustration(rec.row.slug);
      icon.className = 'summary-icon';
      const link = el('a', 'summary-item-link', data.products[rec.row.slug].name);
      link.href = `#/product/${rec.row.slug}`;
      return el('li', 'summary-item',
        el('span', 'summary-idx', `0${i + 1}`),
        icon,
        el('div', 'summary-item-main',
          link,
          el('span', 'spec', `${judging ? '标' : '猜'} ${formatPrice(rec.guess)} · 实 ${formatPrice(rec.actual)} 元/斤`),
          judging ? el('span', 'spec', `你选「${rec.answer}」 · 答案「${rec.expected}」`) : null
        ),
        el('span', `tag summary-tag tone-${rec.grade.tone}`, judging ? rec.grade.label : `${rec.grade.label} ${formatPct(rec.error)}`)
      );
    }));

    const replay = el('button', 'px-btn px-btn-primary', '再来 5 题 ↻');
    replay.type = 'button';
    replay.onclick = startNewGame;

    const explore = el('a', 'px-btn px-btn-ghost', '去逛今日菜价 →');
    explore.href = '#food';

    const copyBtn = el('button', 'px-btn px-btn-ghost', '复制战绩');
    copyBtn.type = 'button';
    copyBtn.onclick = async () => {
      const text = `【柴米油盐 · 猜菜价】连猜 5 道菜，${result}！\n你有多久没关心粮食和蔬菜了？`;
      try {
        await navigator.clipboard.writeText(text);
        copyBtn.textContent = '已复制 ✓';
        setTimeout(() => { copyBtn.textContent = '复制战绩'; }, 1800);
      } catch {
        copyBtn.textContent = '请手动复制';
      }
    };

    card.append(
      el('div', 'game-head', renderProgress(), el('span', 'game-counter', '挑战完成')),
      el('div', 'summary-hero',
        stamp,
        el('p', 'summary-desc', title.desc),
        el('div', 'summary-metrics', ...metrics.map(([label, value]) =>
          el('div', 'metric-box', el('span', 'spec', label), el('strong', '', value))))
      ),
      list,
      el('div', 'game-actions', replay, explore, copyBtn)
    );

    root.replaceChildren(card);
    if (title.confetti) spawnConfetti(card);
  }

  function render() {
    if (questions.length < ROUNDS) {
      root.replaceChildren(el('p', 'empty', '暂无足够的可比食材报价用于猜价游戏。'));
      return;
    }
    if (index >= ROUNDS) renderSummary();
    else renderRound();
  }

  startNewGame();
  return () => records.length > 0 && index < ROUNDS;
}

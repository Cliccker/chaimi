import { createDeck } from './questions.js';
import { playPriceGame } from './price.js';

const games = [
  { label: '自己猜价', start: (root, context) => playPriceGame(root, context, false) },
  { label: '判断标价', start: (root, context) => playPriceGame(root, context, true) },
];

export function initGames(host, data, helpers) {
  const context = { data, helpers, deck: createDeck(data, helpers) };
  const modes = document.createElement('div');
  modes.className = 'game-modes';
  modes.setAttribute('role', 'group');
  modes.setAttribute('aria-label', '选择玩法');
  const root = document.createElement('div');
  host.replaceChildren(modes, root);
  let inProgress;

  function select(button, game) {
    if (button.getAttribute('aria-pressed') === 'true') return;
    if (inProgress?.() && !window.confirm('切换玩法会结束本局，确定切换吗？')) return;
    for (const item of modes.children) item.setAttribute('aria-pressed', String(item === button));
    inProgress = game.start(root, context);
  }

  for (const game of games) {
    const button = document.createElement('button');
    button.className = 'px-btn';
    button.textContent = game.label;
    button.onclick = () => select(button, game);
    modes.append(button);
  }
  select(modes.firstChild, games[0]);
}

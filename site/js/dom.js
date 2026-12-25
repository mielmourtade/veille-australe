import { FLAG, SHIPS, colorOf } from './sprites.js';

export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2).toLowerCase(), value);
    else el.setAttribute(key, value === true ? '' : String(value));
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

function paint(ctx, sprite, x0, y0) {
  sprite.rows.forEach((row, y) => [...row].forEach((letter, x) => {
    if (letter === '.') return;
    ctx.fillStyle = colorOf(sprite, letter);
    ctx.fillRect(x0 + x, y0 + y, 1, 1);
  }));
}

function canvasOf(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'));
  return canvas;
}

// Un pixel du dessin occupe un pixel de l'image, et l'affichage l'agrandit sans le lisser.
export function shipCanvas(key, { flagged = false } = {}) {
  const ship = SHIPS[key] ?? SHIPS.indetermine;
  const width = ship.rows[0].length;
  const lift = flagged ? FLAG.rows.length : 0;
  // Le navire reste centré sur sa position, même surmonté d'un fanion.
  return canvasOf(width, ship.rows.length + 2 * lift, (ctx) => {
    if (flagged) paint(ctx, FLAG, 7, 1);
    paint(ctx, ship, 0, lift);
  });
}

const urls = new Map();
export function shipIcon(key, width = 36) {
  if (!urls.has(key)) urls.set(key, shipCanvas(key).toDataURL());
  return h('img', { class: 'ship', src: urls.get(key), width, height: Math.round((width * 14) / 24), alt: '' });
}

export function flagIcon(width = 20) {
  const canvas = canvasOf(FLAG.rows[0].length, FLAG.rows.length, (ctx) => paint(ctx, FLAG, 0, 0));
  return h('img', { class: 'ship', src: canvas.toDataURL(), width, height: width, alt: '' });
}

// The three leaderboards websteal publishes, and how each one reads in a message.

import { links } from '../websteal.js';

const number = (value) => Number(value ?? 0).toLocaleString('en-US');

export const boards = {
  richest: {
    name: 'Richest',
    blurb: 'most bux',
    pick: (top) => top.richest,
    line: (entry, place) => `**${place}.** ${entry.name} (@${entry.handle}) — ${number(entry.value)} bux`,
  },
  longest: {
    name: 'Longest',
    blurb: 'most time played',
    pick: (top) => top.longest,
    line: (entry, place) => `**${place}.** ${entry.name} (@${entry.handle}) — ${number(entry.value)}`,
  },
  worlds: {
    name: 'Top worlds',
    blurb: 'most played worlds',
    pick: (top) => top.worlds,
    line: (entry, place) =>
      `**${place}.** [${entry.title}](${links.world(entry.id)}) by ${entry.author} — ${number(entry.plays)} plays`,
  },
};

export const boardKeys = Object.keys(boards);

export function boardText(top, key = 'richest', count = 10) {
  const board = boards[key] ?? boards.richest;
  const entries = board.pick(top).slice(0, count);
  if (!entries.length) return '_Nothing on this board yet._';
  return entries.map((entry, index) => board.line(entry, index + 1)).join('\n');
}

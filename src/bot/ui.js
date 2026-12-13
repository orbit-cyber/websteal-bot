// Embeds, buttons and small helpers shared by every command.

import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } from 'discord.js';
import { site } from '../websteal.js';

export const accent = 0xfacc15;

// The third argument is for alert cards, which carry their own colour, fields
// and footer; every command calls this with a title and a description only.
export function embed(title = null, description = null, options = {}) {
  const card = new EmbedBuilder().setColor(options.color ?? accent).setFooter({ text: options.footer ?? 'websteal.top' });
  if (title) card.setTitle(String(title).slice(0, 256));
  if (description) card.setDescription(String(description).slice(0, 4000));
  if (options.fields?.length) card.addFields(options.fields.slice(0, 25));
  return card;
}

export function clip(text, max = 70) {
  const value = String(text ?? '');
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

export function linkButton(label, url) {
  return new ButtonBuilder().setLabel(clip(label, 80)).setStyle(ButtonStyle.Link).setURL(url);
}

export function openSiteButton() {
  return linkButton('Open websteal', `${site}/`);
}

// Discord takes at most five buttons in a row, so wrap into rows of five.
export function buttonRows(buttons) {
  const rows = [];
  for (let i = 0; i < buttons.length; i += 5) {
    rows.push(new ActionRowBuilder().addComponents(...buttons.slice(i, i + 5)));
  }
  return rows;
}

// The quiz pack's question themes. Every question belongs to one; the decks (bank-*.ts) are grouped by them.
export const THEMES = ['geography', 'history', 'screen', 'animals'] as const;
export type Theme = (typeof THEMES)[number];

export const THEME_TITLE: Readonly<Record<Theme, string>> = {
  geography: 'Geography',
  history: 'History',
  screen: 'Film and TV',
  animals: 'Animals',
};

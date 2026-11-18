/** IIFE entry: exposes window.Mutanafisoon and registers <mutanafisoon-card>. */
import { defineMutanafisoonCard } from './ui.js';

export * from './index.js';
export { MutanafisoonCard, defineMutanafisoonCard, CARD_TAG } from './ui.js';

defineMutanafisoonCard();

// The rules of Order Up, with no DOM. A customer's order is a burger; its ticket turns face down with the first
// layer added, and the layers go on from the bottom up. A wrong one slides off and turns the ticket back.
// Everyone gets the same orders in the same sequence, from the seed.
//
//   ['b', served, layers]   a layer went on: burgers served, and layers on the one being built
//   ['x', kind]             a wrong one (an index into KINDS) slid off

import { createRng } from '../../shared/rng';

export const DURATION_MS = 45000;
export const KINDS = ['patty', 'cheese', 'lettuce', 'tomato', 'onion', 'gherkin', 'egg', 'bacon'] as const;
export type Kind = (typeof KINDS)[number];
export const LAYERS = [2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7]; // then TALLEST for good
export const TALLEST = 8;
export const BLOCK_MS = 700; // nothing goes on after a wrong one
export const BURGER = 100;
const ORDERS = 80;           // more than anybody can serve

export function makeOrders(seed: number): Kind[][] {
  const rng = createRng(seed);
  return Array.from({ length: ORDERS }, (_, n) => {
    const order: Kind[] = [];
    // Never the same thing twice running: a doubled layer is too easy to miscount.
    for (let i = 0; i < (LAYERS[n] ?? TALLEST); i++) order.push(rng.pick(KINDS.filter((k) => k !== order[i - 1])));
    return order;
  });
}

export type Outcome = 'layer' | 'served' | 'wrong';

export class Cook {
  served = 0;
  layers = 0;
  up = true; // the ticket is face up
  blockedUntil = 0;
  readonly orders: readonly (readonly Kind[])[];
  constructor(orders: readonly (readonly Kind[])[]) {
    this.orders = orders;
  }

  get order(): readonly Kind[] {
    return this.orders[this.served % this.orders.length]!;
  }

  get score(): number {
    return this.served * BURGER + this.layers;
  }

  // A tap on an ingredient at game time t. null: too soon after a wrong one.
  tap(kind: Kind, t: number): Outcome | null {
    if (t < this.blockedUntil) return null;
    if (kind !== this.order[this.layers]) {
      this.blockedUntil = t + BLOCK_MS;
      this.up = true;
      return 'wrong';
    }
    this.layers++;
    this.up = false;
    if (this.layers < this.order.length) return 'layer';
    this.served++;
    this.layers = 0;
    this.up = true;
    return 'served';
  }
}

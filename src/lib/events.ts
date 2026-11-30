import "server-only";
import { EventEmitter } from "node:events";

/** In-process event bus. The /api/events stream forwards these to every open screen, so a bill paid
 * on the customer's phone turns "Paid" on the shop's screen with no refresh. */

export type ShopEvent =
  | { type: "bill"; id: number; status?: string }
  | { type: "payment"; customerId: number | null; amount: number }
  | { type: "ledger"; customerId: number }
  | { type: "call"; id: number; status: string }
  | { type: "quotes"; requestId: number; status: string }
  | { type: "approval"; id: number; status: string }
  | { type: "data" };

type G = typeof globalThis & { __hisaabBus?: EventEmitter };

export function bus(): EventEmitter {
  const g = globalThis as G;
  if (!g.__hisaabBus) {
    g.__hisaabBus = new EventEmitter();
    g.__hisaabBus.setMaxListeners(200);
  }
  return g.__hisaabBus;
}

export function emit(e: ShopEvent): void {
  bus().emit("event", e);
}

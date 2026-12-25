/**
 * The order simulator. Status is worked out from the time since the order was placed, so it needs
 * no background worker and gives the same answer on any server.
 */
import type { Order, OrderStatus } from "@/db/schema";

const ACCEPTED_AFTER_S = 5;
const PREPARING_AFTER_S = 40; // cancelling is possible until here

export function simSpeed() {
  const speed = Number(process.env.SIM_SPEED ?? 100);
  return speed > 0 ? speed : 100;
}

type Timed = Pick<Order, "placedAt" | "prepMinutes" | "etaMinutes">;

/** When each status is reached. SIM_SPEED shortens cooking and travel, not the cancel window. */
export function schedule(order: Timed, speed = simSpeed()): { status: OrderStatus; at: Date }[] {
  const at = (seconds: number) => new Date(order.placedAt.getTime() + seconds * 1000);
  const cooking = (order.prepMinutes * 60) / speed;
  const travel = ((order.etaMinutes - order.prepMinutes) * 60) / speed;
  return [
    { status: "PLACED", at: at(0) },
    { status: "ACCEPTED", at: at(ACCEPTED_AFTER_S) },
    { status: "PREPARING", at: at(PREPARING_AFTER_S) },
    { status: "OUT_FOR_DELIVERY", at: at(PREPARING_AFTER_S + cooking) },
    { status: "DELIVERED", at: at(PREPARING_AFTER_S + cooking + travel) },
  ];
}

export const reached = (order: Timed, now: Date, speed?: number) => schedule(order, speed).filter((s) => s.at <= now);
export const canCancel = (status: OrderStatus) => status === "PLACED" || status === "ACCEPTED";
export const isFinal = (status: OrderStatus) => status === "DELIVERED" || status === "CANCELLED";

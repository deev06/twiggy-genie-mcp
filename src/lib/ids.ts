import { randomBytes } from "node:crypto";

/** Unguessable, readable id such as `ord_k3v9...` (100 bits). */
export function newId(prefix: string) {
  const alphabet = "0123456789abcdefghjkmnpqrstvwxyz";
  return `${prefix}_${[...randomBytes(20)].map((b) => alphabet[b & 31]).join("")}`;
}

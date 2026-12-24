const HTTP_STATUS = {
  UNAUTHENTICATED: 401,
  INVALID_INPUT: 400,
  RATE_LIMITED: 429,
  EMAIL_TAKEN: 409,
  NOT_FOUND: 404,
  ALLERGEN_BLOCKED: 422,
  ALLERGEN_UNVERIFIABLE: 422,
  DIET_BLOCKED: 422,
  RESTAURANT_CLOSED: 422,
  OUT_OF_AREA: 422,
  DIFFERENT_RESTAURANT: 409,
  OVER_MAX_TOTAL: 422,
  OVER_BUDGET: 422,
  CART_EMPTY: 422,
  CART_BLOCKED: 422,
  CONFIRMATION_INVALID: 403,
  CONFIRMATION_EXPIRED: 403,
  CONFIRMATION_USED: 409,
  CART_CHANGED: 409,
  CANNOT_CANCEL: 409,
  FORBIDDEN: 403,
  GROUP_CLOSED: 409,
} as const;

export type ErrorCode = keyof typeof HTTP_STATUS;

/** An expected failure. `message` is safe to show to a user or a model. */
export class AppError extends Error {
  constructor(readonly code: ErrorCode, message: string, readonly nextStep?: string) {
    super(message);
  }
  get status() { return HTTP_STATUS[this.code]; }
  toJSON() { return { code: this.code, message: this.message, next_step: this.nextStep }; }
}

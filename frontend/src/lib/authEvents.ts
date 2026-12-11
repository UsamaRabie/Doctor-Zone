/**
 * Fired when the API refuses the current session, so the app can end it in one
 * place. Kept as a plain event because the axios client cannot import the store
 * without a circular import.
 */
export const AUTH_EXPIRED_EVENT = 'auth:expired';

export const emitAuthExpired = (): void => {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
};

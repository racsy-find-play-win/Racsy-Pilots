/** Host PIN rules, shared by the form, the server and demo mode. The database checks them again. */
export const PIN_MIN = 4;
export const PIN_MAX = 12;

/** What's wrong with a new PIN before anything is sent, or null when it's ready to save. */
export function pinProblem(next: string, again?: string): string | null {
  if (!/^\d+$/.test(next) || next.length < PIN_MIN || next.length > PIN_MAX) return `Use ${PIN_MIN} to ${PIN_MAX} digits for the new PIN`;
  if (again !== undefined && again !== next) return 'The two PINs don’t match';
  return null;
}

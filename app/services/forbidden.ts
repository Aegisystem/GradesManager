import type { Action, Actor, Scope } from "~/lib/permissions";
import { can } from "~/lib/permissions";

/**
 * Thrown when an actor tries something `can` does not allow. Routes check
 * permissions first (ensureAllowed answers 404), so reaching this is a bug
 * and surfaces as a 500.
 */
export class Forbidden extends Error {
  constructor(action: Action) {
    super(`Forbidden: ${action}`);
    this.name = "Forbidden";
  }
}

export function assertCan(actor: Actor, action: Action, scope?: Scope): void {
  if (!can(actor, action, scope)) throw new Forbidden(action);
}

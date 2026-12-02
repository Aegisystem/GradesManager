import type { Action, Actor, Scope } from "~/lib/permissions";
import { can } from "~/lib/permissions";

/** Thrown when an actor tries something `can` does not allow. Routes turn it into a 404. */
export class Forbidden extends Error {
  constructor(action: Action) {
    super(`Forbidden: ${action}`);
    this.name = "Forbidden";
  }
}

export function assertCan(actor: Actor, action: Action, scope?: Scope): void {
  if (!can(actor, action, scope)) throw new Forbidden(action);
}

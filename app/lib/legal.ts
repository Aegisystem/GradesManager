/**
 * Facts shown on the public legal pages. The maintainer sets the data
 * controller and contact email; until then the pages show them as pending.
 */
export const LEGAL = {
  /** Person or entity responsible for the data (Ley 1581 de 2012). */
  controller: null as string | null,
  /** Public email where people send data requests. */
  contactEmail: null as string | null,
  /** Date the current privacy policy and terms took effect. */
  effectiveDate: "2 de diciembre de 2026",
};

export function controllerName(): string {
  return LEGAL.controller ?? "[responsable pendiente]";
}

export function contactEmail(): string {
  return LEGAL.contactEmail ?? "[correo de contacto pendiente]";
}

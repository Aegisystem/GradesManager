import type { ReactNode } from "react";

/**
 * A bus-route placard: the route (section code or short sign) painted large,
 * the destination under it, and an optional panel hanging below.
 * Every tone is an enamel colour that stays the same in light and dark themes:
 * red for routes, green for the admin route, blue reserved for "what's next",
 * blank is an unlit sign (black with yellow lettering).
 */
type Tone = "red" | "green" | "blue" | "blank";

const TONES: Record<Tone, string> = {
  red: "bg-enamel-red text-on-enamel",
  green: "bg-enamel-green text-on-enamel",
  blue: "bg-enamel-blue text-on-enamel",
  blank: "bg-sign-black text-enamel-yellow",
};

export function Placard({
  tone,
  route,
  suffix,
  destination,
  headingLevel = 2,
  enter = false,
  children,
}: {
  tone: Tone;
  route: string;
  suffix?: string;
  destination: string;
  headingLevel?: 1 | 2;
  /** Drop-in entrance; give it to the first placard on a page only. */
  enter?: boolean;
  children?: ReactNode;
}) {
  const Heading = headingLevel === 1 ? "h1" : "h2";
  return (
    <section className={`${enter ? "placard-enter " : ""}border border-rule-strong`}>
      <div className={`${TONES[tone]} px-4 pt-3.5 pb-4 sm:px-5`}>
        <Heading>
          <span className="block font-sign text-[clamp(1.75rem,7vw,2.5rem)] leading-none">
            {route}
            {suffix && <span className="text-[0.6em]"> · {suffix}</span>}
          </span>{" "}
          <span className="mt-2 block text-[0.95rem] font-extrabold tracking-[0.04em] uppercase [font-stretch:85%]">
            {destination}
          </span>
        </Heading>
      </div>
      {children && (
        <div className="space-y-3 border-t border-rule-strong bg-panel px-4 py-4 text-ink sm:px-5">
          {children}
        </div>
      )}
    </section>
  );
}

import { formatBonus, formatGrade } from "~/lib/grades/grade-input";
import { formatPercent } from "~/lib/plan/weights";
import type { GradeSnapshot, HistoryDetails, HistoryKind } from "~/services/history.server";

export type ShownEntry = {
  id: string;
  kind: HistoryKind;
  reason: string | null;
  details: HistoryDetails;
  author: string;
  /** Formatted on the server (formatMoment). */
  when: string;
};

const TITLES: Record<HistoryKind, string> = {
  amendment: "Modificación",
  "first-grade": "Nota puesta después de publicar",
  "plan-change": "Cambio de plan",
  publication: "Publicación",
  closing: "Grupo cerrado",
  reopening: "Grupo reabierto",
  bonus: "Puntos ganados",
};

function gradeText(s: GradeSnapshot | null) {
  if (s?.exempt) return "No cuenta para el promedio";
  if (!s || s.grade === null) return "Pendiente";
  const grade = formatGrade(s.grade);
  return s.reason === "late" ? `${grade} (entrega tarde)` : s.reason === "not-submitted" ? `${grade} (no entregó)` : grade;
}

/** One History entry: what changed, from what to what, who did it, when and why. */
export function HistoryEntry({ entry, showStudent = false }: { entry: ShownEntry; showStudent?: boolean }) {
  const d = entry.details;
  const title =
    d.type === "weights"
      ? d.scope === "rubric"
        ? `Cambio de rúbrica · ${d.activity}`
        : "Cambio de plan"
      : d.type === "section"
        ? TITLES[entry.kind]
        : d.type === "bonus"
          ? `${TITLES.bonus}${d.action === "removed" ? " retirados" : ""}`
          : `${TITLES[entry.kind]} · ${d.activity}`;
  return (
    <li className="space-y-1.5 border-b border-rule py-3 last:border-b-0">
      <p className="font-semibold">
        {title}
        {showStudent && (d.type === "grade" || d.type === "bonus") && <span className="font-semibold text-ink-muted"> · {d.student}</span>}
      </p>
      <p className="text-sm text-ink-muted">
        {entry.when} · {entry.author}
      </p>
      {d.type === "grade" && (
        <>
          <p>
            Nota: {d.before ? `${gradeText(d.before)} → ` : ""}
            <span className="font-semibold">{gradeText(d.after)}</span>
          </p>
          {d.before && (
            <ul className="text-sm">
              {d.after.criteria
                .map((c, i) => ({ name: c.name, before: d.before!.criteria[i]?.value ?? "", after: c.value }))
                .filter((c) => c.before !== c.after)
                .map((c) => (
                  <li key={c.name}>
                    {c.name}: {c.before || "sin nota"} → {c.after || "sin nota"}
                  </li>
                ))}
              {d.before.feedback !== d.after.feedback && <li>Se cambió la observación.</li>}
            </ul>
          )}
        </>
      )}
      {d.type === "weights" && (
        <ul className="text-sm">
          {d.changes.map((c) => (
            <li key={c.name}>
              {c.name}: {formatPercent(c.before)} → <span className="font-semibold">{formatPercent(c.after)}</span>
            </li>
          ))}
        </ul>
      )}
      {d.type === "publication" && (
        <p className="text-sm">
          {d.pending === 0
            ? "Todos los estudiantes tenían nota."
            : `${d.pending} ${d.pending === 1 ? "estudiante seguía pendiente" : "estudiantes seguían pendientes"}.`}
        </p>
      )}
      {d.type === "bonus" && (
        <p>
          {d.action === "added" ? "+" : "−"}
          {formatBonus(d.unit === 1000 ? d.amount : d.amount * 10)} en la definitiva
        </p>
      )}
      {entry.reason && (
        <p>
          <span className="font-semibold">Motivo:</span> {entry.reason}
        </p>
      )}
    </li>
  );
}

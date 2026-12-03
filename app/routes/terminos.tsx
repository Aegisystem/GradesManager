import { Link } from "react-router";

import type { Route } from "./+types/terminos";
import { Bullets, LegalPage, Section } from "~/components/legal-page";
import { contactEmail, controllerName } from "~/lib/legal";

export function meta({}: Route.MetaArgs) {
  return [
    { title: "Términos de uso · GradesManager" },
    { name: "description", content: "Condiciones para usar GradesManager." },
  ];
}

export default function Terminos() {
  return (
    <LegalPage title="Términos de uso">
      <p>
        GradesManager es una herramienta para registrar y consultar notas de grupos universitarios.
        La opera {controllerName()}. Al iniciar sesión, la persona acepta estos términos y la{" "}
        <Link to="/privacidad" className="underline">
          política de privacidad
        </Link>
        .
      </p>

      <Section title="Quién puede usarla">
        <p>
          Cualquier persona con una cuenta de Google puede iniciar sesión. Solo ve información quien
          tiene un rol en un grupo: docente, monitor o estudiante. El administrador autoriza a los
          docentes, y cada docente carga la lista de clase de sus grupos.
        </p>
      </Section>

      <Section title="Nota oficial">
        <p>
          La nota oficial de cada estudiante es la que el docente reporta en el sistema académico de
          la universidad. Si una nota de GradesManager difiere de la del sistema de la universidad,
          vale la del sistema. El estudiante puede pedir al docente la revisión de cualquier nota.
        </p>
      </Section>

      <Section title="Uso permitido">
        <Bullets>
          <li>Cada persona usa su propia cuenta y no la comparte.</li>
          <li>
            Docentes y monitores registran notas y asistencia que corresponden a lo que se evaluó.
          </li>
          <li>
            Nadie intenta ver datos de otros grupos o de otros estudiantes, ni afectar el
            funcionamiento del servicio.
          </li>
        </Bullets>
        <p>Quien incumpla estas reglas puede perder el acceso.</p>
      </Section>

      <Section title="Disponibilidad">
        <p>
          GradesManager se ofrece sin costo y funciona en el plan gratuito de Cloudflare. Ese plan
          tiene límites de uso diario, así que el servicio puede quedar interrumpido algunas horas.
          No hay garantía de disponibilidad continua.
        </p>
      </Section>

      <Section title="Cambios a estos términos">
        <p>
          Cada nueva versión se publica en esta página con su fecha de vigencia, que aparece al
          inicio.
        </p>
      </Section>

      <Section title="Contacto y ley aplicable">
        <p>
          Las preguntas sobre estos términos se envían a {contactEmail()}. Estos términos se rigen
          por las leyes de Colombia.
        </p>
      </Section>
    </LegalPage>
  );
}

import type { Route } from "./+types/privacidad";
import { Bullets, LegalPage, Section } from "~/components/legal-page";
import { contactEmail, controllerName } from "~/lib/legal";

export function meta({}: Route.MetaArgs) {
  return [
    { title: "Política de privacidad · GradesManager" },
    { name: "description", content: "Qué datos personales trata GradesManager, para qué y cómo ejercer sus derechos." },
  ];
}

export default function Privacidad() {
  return (
    <LegalPage title="Política de privacidad">
      <p>
        GradesManager es una sábana de notas en línea. Los docentes registran y publican las notas
        de sus grupos, y cada estudiante consulta las suyas entrando con su cuenta de Google. Esta
        política explica qué datos personales trata la aplicación, para qué, quién los ve y cómo
        ejercer los derechos que da la Ley 1581 de 2012 y sus decretos reglamentarios.
      </p>

      <Section title="Responsable del tratamiento">
        <Bullets>
          <li>
            <strong>Responsable:</strong> {controllerName()}
          </li>
          <li>
            <strong>Correo de contacto:</strong> {contactEmail()}
          </li>
        </Bullets>
      </Section>

      <Section title="Datos que se tratan">
        <Bullets>
          <li>
            <strong>Cuenta de Google:</strong> nombre, correo electrónico y foto de perfil, que
            Google entrega al iniciar sesión. El correo sirve para saber en qué grupos tiene un rol
            cada persona.
          </li>
          <li>
            <strong>Lista de clase:</strong> código estudiantil, nombre y correo institucional de
            cada estudiante. El docente los carga desde el reporte MATR43 de la universidad. Ese
            archivo se lee en el navegador del docente, y el número de identificación y el número
            de celular que trae nunca salen de su computador ni se guardan.
          </li>
          <li>
            <strong>Datos académicos:</strong> notas por criterio y por actividad, observaciones,
            entregas tarde, equipos, puntos ganados, asistencia e inasistencias justificadas.
          </li>
          <li>
            <strong>Historial:</strong> cada modificación de una nota publicada, cada cambio del
            plan de evaluación y cada reapertura de un grupo, con quién lo hizo, cuándo, el valor
            anterior, el valor nuevo y el motivo.
          </li>
          <li>
            <strong>Datos técnicos:</strong> una cookie de sesión que mantiene la sesión iniciada, y
            el registro de cada petición (dirección IP, navegador, fecha y hora) que Cloudflare
            guarda para seguridad y diagnóstico. La aplicación no usa cookies de publicidad ni de
            analítica.
          </li>
        </Bullets>
      </Section>

      <Section title="Para qué se usan">
        <Bullets>
          <li>
            Mostrar a cada estudiante sus notas publicadas, su acumulado, sus inasistencias y el
            historial de cambios de sus notas.
          </li>
          <li>Permitir que docentes y monitores califiquen, tomen asistencia y publiquen notas.</li>
          <li>Generar los archivos de notas que el docente reporta a la universidad.</li>
          <li>Proteger la aplicación y corregir fallas.</li>
        </Bullets>
        <p>
          Los datos no se venden, no se usan para publicidad y no se comparten para ningún otro fin.
        </p>
      </Section>

      <Section title="Quién ve los datos">
        <Bullets>
          <li>
            Cada <strong>estudiante</strong> ve solo sus propias notas publicadas, sus inasistencias
            y el historial de sus notas. No ve las notas de otros estudiantes ni el promedio del
            grupo.
          </li>
          <li>
            El <strong>docente</strong> de un grupo ve todos los datos de ese grupo.
          </li>
          <li>
            Un <strong>monitor</strong> califica solo las actividades que el docente le asigna, antes
            de que se publiquen, y puede tomar asistencia. No ve el acumulado ni la definitiva.
          </li>
          <li>
            El <strong>administrador</strong> de la aplicación tiene acceso a todos los grupos para
            atender fallas y solicitudes. Sus cambios quedan en el historial con su nombre.
          </li>
        </Bullets>
      </Section>

      <Section title="Proveedores">
        <Bullets>
          <li>
            <strong>Cloudflare, Inc.</strong> aloja la aplicación y la base de datos. Los datos se
            guardan en servidores de Cloudflare en el este de Estados Unidos.
          </li>
          <li>
            <strong>Google LLC</strong> verifica la identidad al iniciar sesión. GradesManager solo
            pide el nombre, el correo y la foto de perfil. No accede a Gmail, Drive ni otros
            servicios de la cuenta.
          </li>
        </Bullets>
        <p>
          El uso que GradesManager hace de la información recibida de las API de Google cumple la{" "}
          <a
            className="underline"
            href="https://developers.google.com/terms/api-services-user-data-policy"
          >
            Política de datos de usuario de los servicios de API de Google
          </a>
          , incluidos sus requisitos de uso limitado.
        </p>
      </Section>

      <Section title="Cuánto tiempo se guardan">
        <Bullets>
          <li>
            Las notas, la asistencia y el historial se conservan como registro académico mientras el
            docente o la universidad los necesiten para atender reclamos sobre notas.
          </li>
          <li>
            El historial no se borra ni se modifica. Así cada cambio de una nota queda comprobable.
          </li>
          <li>
            La foto de perfil y los datos de la cuenta de Google se borran cuando la persona lo pide.
            Su nombre y su correo se conservan dentro de la lista de clase y del historial, porque
            hacen parte del registro académico.
          </li>
          <li>Los registros técnicos de Cloudflare se borran a los 3 días.</li>
        </Bullets>
      </Section>

      <Section title="Derechos y cómo ejercerlos">
        <p>La Ley 1581 de 2012 da a cada titular estos derechos sobre sus datos:</p>
        <Bullets>
          <li>Conocerlos, actualizarlos y rectificarlos.</li>
          <li>Pedir prueba de la autorización que dio.</li>
          <li>Saber, si lo pide, cómo se han usado.</li>
          <li>Presentar quejas ante la Superintendencia de Industria y Comercio.</li>
          <li>
            Revocar la autorización y pedir que se borren, cuando no exista un deber legal o
            académico de conservarlos.
          </li>
          <li>Acceder a ellos sin costo.</li>
        </Bullets>
        <p>
          Las solicitudes se envían a {contactEmail()}. Las consultas se responden en máximo 10 días
          hábiles y los reclamos en máximo 15 días hábiles, los plazos que fija la ley.
        </p>
        <p>
          Para corregir una nota, el estudiante acude primero al docente del grupo. Cada corrección
          queda en el historial con su motivo.
        </p>
      </Section>

      <Section title="Autorización">
        <p>
          Al iniciar sesión en GradesManager, la persona autoriza el tratamiento de sus datos según
          esta política.
        </p>
      </Section>

      <Section title="Cambios a esta política">
        <p>
          Cada nueva versión se publica en esta página con su fecha de vigencia, que aparece al
          inicio.
        </p>
      </Section>
    </LegalPage>
  );
}

import { type RouteConfig, index, route } from "@react-router/dev/routes";

export default [
  index("routes/home.tsx"),
  route("entrar", "routes/entrar.tsx"),
  route("inicio", "routes/inicio.tsx"),
  route("grupos/nuevo", "routes/grupos.nuevo.tsx"),
  route("grupos/:sectionId", "routes/grupos.detalle.tsx"),
  route("grupos/:sectionId/notas", "routes/grupos.notas.tsx"),
  route("grupos/:sectionId/sabana", "routes/grupos.sabana.tsx"),
  route("grupos/:sectionId/historial", "routes/grupos.historial.tsx"),
  route("grupos/:sectionId/lista", "routes/grupos.lista.tsx"),
  route("grupos/:sectionId/puntos", "routes/grupos.puntos.tsx"),
  route("grupos/:sectionId/monitores", "routes/grupos.monitores.tsx"),
  route("grupos/:sectionId/asistencia", "routes/grupos.asistencia.tsx"),
  route("grupos/:sectionId/asistencia/:sessionId", "routes/grupos.asistencia.sesion.tsx"),
  route("grupos/:sectionId/plan", "routes/grupos.plan.tsx"),
  route("grupos/:sectionId/plan/actividades/:activityId", "routes/grupos.plan.actividad.tsx"),
  route("grupos/:sectionId/calificar/:activityId", "routes/grupos.calificar.tsx"),
  route("admin", "routes/admin.tsx", [
    index("routes/admin._index.tsx"),
    route("docentes", "routes/admin.docentes.tsx"),
    route("periodos", "routes/admin.periodos.tsx"),
  ]),
  route("privacidad", "routes/privacidad.tsx"),
  route("terminos", "routes/terminos.tsx"),
  route("estado", "routes/estado.tsx"),
  route("api/auth/*", "routes/api.auth.ts"),
] satisfies RouteConfig;

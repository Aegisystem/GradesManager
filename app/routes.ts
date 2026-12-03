import { type RouteConfig, index, route } from "@react-router/dev/routes";

export default [
  index("routes/home.tsx"),
  route("entrar", "routes/entrar.tsx"),
  route("inicio", "routes/inicio.tsx"),
  route("privacidad", "routes/privacidad.tsx"),
  route("terminos", "routes/terminos.tsx"),
  route("estado", "routes/estado.tsx"),
  route("api/auth/*", "routes/api.auth.ts"),
] satisfies RouteConfig;

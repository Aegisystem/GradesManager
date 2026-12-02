import { type RouteConfig, index, route } from "@react-router/dev/routes";

export default [
  index("routes/home.tsx"),
  route("privacidad", "routes/privacidad.tsx"),
  route("terminos", "routes/terminos.tsx"),
  route("estado", "routes/estado.tsx"),
] satisfies RouteConfig;

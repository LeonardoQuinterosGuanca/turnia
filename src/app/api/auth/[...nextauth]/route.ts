// Rutas que maneja Auth.js: /api/auth/signin, /api/auth/callback/github, etc.
import { handlers } from "@/auth";

export const { GET, POST } = handlers;

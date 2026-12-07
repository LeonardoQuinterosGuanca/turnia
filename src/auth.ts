/* =========================================================
   AUTENTICACIÓN (Auth.js v5)
   - GitHub (OAuth): el usuario se loguea con su cuenta de GitHub.
     Auth.js hace el flujo completo: redirección, "code", intercambio
     por token y alta del usuario en nuestra base (tablas user/account).
   - Demo: un botón para entrar sin cuenta, útil para quien revisa el
     proyecto. Se activa con DEMO_LOGIN=true.
   ========================================================= */
import { DrizzleAdapter } from "@auth/drizzle-adapter";
import { eq } from "drizzle-orm";
import NextAuth from "next-auth";
import type { Provider } from "next-auth/providers";
import Credentials from "next-auth/providers/credentials";
import GitHub from "next-auth/providers/github";
import { db } from "@/db";
import { accounts, sessions, users, verificationTokens } from "@/db/schema";

const DEMO = { email: "demo@turnia.app", name: "Recepción (demo)" };

const providers: Provider[] = [];

// GitHub lee solo AUTH_GITHUB_ID y AUTH_GITHUB_SECRET del entorno
if (process.env.AUTH_GITHUB_ID) providers.push(GitHub);

if (process.env.DEMO_LOGIN === "true") {
  providers.push(
    Credentials({
      id: "demo",
      name: "Demo",
      credentials: {},
      async authorize() {
        // Busca (o crea) el usuario demo en la tabla de usuarios
        const [existente] = await db.select().from(users).where(eq(users.email, DEMO.email));
        const usuario = existente ?? (await db.insert(users).values(DEMO).returning())[0];
        return { id: usuario.id, name: usuario.name, email: usuario.email, image: usuario.image };
      },
    }),
  );
}

export const proveedoresActivos = { github: Boolean(process.env.AUTH_GITHUB_ID), demo: process.env.DEMO_LOGIN === "true" };

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: DrizzleAdapter(db, {
    usersTable: users,
    accountsTable: accounts,
    sessionsTable: sessions,
    verificationTokensTable: verificationTokens,
  }),
  // JWT: la sesión viaja en una cookie firmada y encriptada (no consulta la base en cada pedido)
  session: { strategy: "jwt" },
  // Detrás del proxy de Render/Vercel el host real viene en x-forwarded-host: confiamos en él
  trustHost: true,
  providers,
  pages: { signIn: "/login" },
  callbacks: {
    session({ session, token }) {
      if (token.sub) session.user.id = token.sub;
      return session;
    },
  },
});

/** Para server actions y API routes: devuelve el usuario o null */
export async function usuarioActual() {
  const sesion = await auth();
  return sesion?.user ?? null;
}

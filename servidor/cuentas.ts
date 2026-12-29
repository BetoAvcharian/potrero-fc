// Cuentas de Potrero FC: crear con usuario y clave, recuperar con código y borrar.
// Es pública (sin JWT) porque quien se registra todavía no tiene sesión; "borrar" valida la sesión acá adentro.
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const resp = (estado: number, d: unknown) => new Response(JSON.stringify(d), { status: estado, headers: { ...cors, "Content-Type": "application/json" } });
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });

const correo = (u: string) => u + "@jugadores.potrero.invalid"; // interno: nunca se manda nada
const hash = async (t: string) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)))].map((b) => b.toString(16).padStart(2, "0")).join("");
const LETRAS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const nuevoCodigo = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => LETRAS[b % 32]).join("").replace(/(.{4})(?=.)/g, "$1-");
const limpiarCodigo = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, "");
async function permitir(clave: string, max: number, seg: number) { const { data, error } = await db.rpc("permitir", { p_clave: clave, p_max: max, p_segundos: seg }); if (error) throw error; return data === true; }

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return resp(405, { error: "metodo" });
  try {
    const texto = await req.text(); if (texto.length > 2000) return resp(413, { error: "datos" });
    let c: Record<string, unknown>; try { c = JSON.parse(texto); } catch { return resp(400, { error: "datos" }); }
    if (!c || typeof c !== "object") return resp(400, { error: "datos" });
    const ip = await hash("ip" + ((req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "sin"));

    if (c.accion === "borrar") {
      const t = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, ""); const { data, error } = await db.auth.getUser(t);
      if (error || !data.user) return resp(401, { error: "sesion" });
      const r = await db.auth.admin.deleteUser(data.user.id); if (r.error) throw r.error; return resp(200, { ok: true });
    }

    const usuario = String(c.usuario ?? "").trim().toLowerCase(), clave = String(c.clave ?? "");
    if (!/^[a-z0-9_]{3,16}$/.test(usuario)) return resp(400, { error: "usuario" });
    if (clave.length < 8 || new TextEncoder().encode(clave).length > 72) return resp(400, { error: "clave" });

    if (c.accion === "crear") {
      if (!(await permitir("crear:" + ip, 10, 3600))) return resp(429, { error: "limite" });
      const ya = await db.from("perfiles").select("id").eq("usuario", usuario).maybeSingle(); if (ya.error) throw ya.error; if (ya.data) return resp(409, { error: "ocupado" });
      const { data, error } = await db.auth.admin.createUser({ email: correo(usuario), password: clave, email_confirm: true });
      if (error) { if (error.code === "email_exists" || error.status === 422 && /already/i.test(error.message)) return resp(409, { error: "ocupado" }); if (error.code === "weak_password") return resp(400, { error: "clave" }); throw error; }
      const id = data.user.id, codigo = nuevoCodigo();
      const a = await db.from("perfiles").insert({ id, usuario }), b = a.error ? a : await db.from("recuperos").insert({ id, hash: await hash(limpiarCodigo(codigo)) });
      if (a.error || b.error) { await db.auth.admin.deleteUser(id); if (a.error?.code === "23505") return resp(409, { error: "ocupado" }); throw a.error || b.error; }
      return resp(200, { ok: true, codigo });
    }

    if (c.accion === "recuperar") {
      if (!(await permitir("recup:" + ip, 10, 3600)) || !(await permitir("recup:" + usuario, 10, 3600))) return resp(429, { error: "limite" });
      const p = await db.from("perfiles").select("id").eq("usuario", usuario).maybeSingle(); if (p.error) throw p.error;
      const viejo = await hash(limpiarCodigo(String(c.codigo ?? ""))), codigo = nuevoCodigo();
      const r = p.data ? await db.from("recuperos").select("hash").eq("id", p.data.id).maybeSingle() : null; if (r?.error) throw r.error;
      if (!p.data || !r?.data || r.data.hash !== viejo) return resp(400, { error: "codigo" });
      const u = await db.auth.admin.updateUserById(p.data.id, { password: clave }); if (u.error) { if (u.error.code === "weak_password") return resp(400, { error: "clave" }); throw u.error; }
      const g = await db.from("recuperos").update({ hash: await hash(limpiarCodigo(codigo)) }).eq("id", p.data.id); if (g.error) throw g.error;
      const s = await db.rpc("cerrar_sesiones", { p_id: p.data.id }); if (s.error) throw s.error;
      return resp(200, { ok: true, codigo });
    }
    return resp(400, { error: "accion" });
  } catch (e) { console.error("cuentas", (e as Error)?.message); return resp(500, { error: "servidor" }); }
});

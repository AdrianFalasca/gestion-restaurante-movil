import { serve } from "https://deno.land/std/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// ====== CORS ======
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

// ====== Secrets / env ======
const SB_URL = Deno.env.get("SB_URL")!;
const SB_SERVICE_ROLE_KEY = Deno.env.get("SB_SERVICE_ROLE_KEY")!;
const FIREBASE_SERVICE_ACCOUNT = Deno.env.get("FIREBASE_SERVICE_ACCOUNT")!; // JSON service account (FCM v1)

const supabase = createClient(SB_URL, SB_SERVICE_ROLE_KEY);
const sa = JSON.parse(FIREBASE_SERVICE_ACCOUNT);
const FCM_PROJECT_ID = sa.project_id;

// ====== OAuth2 (Service Account → access_token) ======
function pemToArrayBuffer(pem: string): ArrayBuffer {
  const b64 = pem.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, "");
  const raw = atob(b64);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes.buffer;
}

async function getAccessToken(): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: "RS256", typ: "JWT" };
  const claim = {
    iss: sa.client_email,
    scope: "https://www.googleapis.com/auth/firebase.messaging",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  };

  const enc = (o: unknown) =>
    btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(o))))
      .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const payload = `${enc(header)}.${enc(claim)}`;

  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToArrayBuffer(sa.private_key),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signatureBuf = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(payload));
  const signature = btoa(String.fromCharCode(...new Uint8Array(signatureBuf)))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const jwt = `${payload}.${signature}`;

  const resp = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt,
    }),
  });
  if (!resp.ok) throw new Error(await resp.text());
  const json = await resp.json();
  return json.access_token as string;
}

// ====== Handler ======
serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return new Response("Method Not Allowed", { status: 405, headers: corsHeaders });

  try {
    // Acepta roles y/o userIds
    const body = await req.json().catch(() => ({}));
    let { roles, userIds, title, body: notifBody, data } = body ?? {};

    // Normalización
    const rolesArr: string[] = Array.isArray(roles) ? roles : [roles].filter(Boolean);
    const userIdsArrRaw: unknown[] = Array.isArray(userIds) ? userIds : [userIds].filter((v: unknown) => v != null);
    const userIdsArr: number[] = userIdsArrRaw
      .map((v) => (typeof v === "string" ? Number(v) : v))
      .filter((v): v is number => typeof v === "number" && !Number.isNaN(v));

    // Validaciones mínimas
    if (!title || typeof title !== "string") {
      return new Response(JSON.stringify({ ok: false, error: "Falta 'title' (string)" }), { status: 400, headers: corsHeaders });
    }
    const hasRoles = rolesArr.length > 0;
    const hasUserIds = userIdsArr.length > 0;
    if (!hasRoles && !hasUserIds) {
      return new Response(JSON.stringify({ ok: false, error: "Debes enviar al menos uno: roles o userIds" }), { status: 400, headers: corsHeaders });
    }

    // Lowercase de roles y query de tokens
    const rolesNorm = rolesArr.map((r) => String(r ?? "").toLowerCase());
    let query = supabase.from("user_push_tokens").select("id, token");
    if (hasRoles)   query = query.in("rol", rolesNorm);
    if (hasUserIds) query = query.in("usuario_id", userIdsArr);

    const { data: rows, error } = await query;
    if (error) throw error;

    const tokens = (rows ?? []).map((r) => r.token).filter(Boolean);
    if (tokens.length === 0) {
      return new Response(JSON.stringify({ ok: true, sent: 0, pruned: 0, total: 0, reason: "Sin tokens" }), { headers: corsHeaders });
    }

    // Access token FCM
    const accessToken = await getAccessToken();

    // Envío 1x1 + limpieza de tokens inválidos
    let sent = 0;
    let pruned = 0;

    for (const row of rows!) {
      // -- data seguro (solo strings) + fallbacks
      const dataIn = (data ?? {}) as Record<string, unknown>;
      const dataSafe: Record<string, string> = Object.fromEntries(
        Object.entries(dataIn).map(([k, v]) => [k, String(v)])
      );
      if (!("title" in dataSafe)) dataSafe.title = title ?? "";
      if (!("body"  in dataSafe)) dataSafe.body  = notifBody ?? "";

      // Mensaje HTTP v1 (Android only)
      const msg = {
        message: {
          token: row.token,
          notification: { title, body: notifBody ?? "" }, // BG
          data: dataSafe,                                 // FG (strings, incluye route si vino)
          android: {
            priority: "HIGH",
            notification: {
              channel_id: "saosa_default",               // mismo canal que en la app
            },
          },
        },
      };

      const resp = await fetch(`https://fcm.googleapis.com/v1/projects/${FCM_PROJECT_ID}/messages:send`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(msg),
      });

      if (resp.ok) {
        sent++;
      } else {
        const errTxt = await resp.text();
        // limpiar tokens inválidos/desregistrados
        if (resp.status === 404 || /UNREGISTERED|notRegistered|INVALID_ARGUMENT/i.test(errTxt)) {
          await supabase.from("user_push_tokens").delete().eq("id", row.id);
          pruned++;
        }
      }
    }

    return new Response(JSON.stringify({ ok: true, sent, pruned, total: tokens.length }), { headers: corsHeaders });
  } catch (e) {
    return new Response(JSON.stringify({ ok: false, error: (e as Error).message }), { status: 500, headers: corsHeaders });
  }
});

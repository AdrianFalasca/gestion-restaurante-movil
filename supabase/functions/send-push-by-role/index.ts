import { serve } from "https://deno.land/std/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// ====== CORS ======
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// ====== Secrets / env ======
const SB_URL = Deno.env.get("SB_URL")!;                         // <-- setear en Dashboard/CLI
const SB_SERVICE_ROLE_KEY = Deno.env.get("SB_SERVICE_ROLE_KEY")!; // <-- setear en Dashboard/CLI
const FIREBASE_SERVICE_ACCOUNT = Deno.env.get("FIREBASE_SERVICE_ACCOUNT")!; // <-- JSON completo

const supabase = createClient(SB_URL, SB_SERVICE_ROLE_KEY);
const sa = JSON.parse(FIREBASE_SERVICE_ACCOUNT);
const FCM_PROJECT_ID = sa.project_id;

// ====== Helpers OAuth2 (Service Account → access_token) ======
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
    const { roles, title, body, data } = await req.json();
    const rolesArr: string[] = Array.isArray(roles) ? roles : [roles].filter(Boolean);

    if (!rolesArr.length || !title || !body) {
      return new Response(JSON.stringify({ ok: false, error: "Faltan campos: roles/title/body" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // 1) Buscar tokens por rol
    const { data: rows, error } = await supabase
      .from("user_push_tokens")
      .select("id, token")
      .in("rol", rolesArr);

    if (error) throw error;

    const tokens = (rows ?? []).map(r => r.token).filter(Boolean);
    if (tokens.length === 0) {
      return new Response(JSON.stringify({ ok: true, sent: 0, pruned: 0, total: 0 }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // 2) Access token para FCM
    const accessToken = await getAccessToken();

    // 3) Enviar 1x1 + higiene de tokens inválidos
    let sent = 0;
    let pruned = 0;

    for (const row of rows!) {
      const msg = {
        message: {
          token: row.token,
          notification: { title, body },
          data, // opcional para deep links, etc.
          android: { priority: "HIGH" },
          apns: { headers: { "apns-priority": "10" } },
        },
      };

      const resp = await fetch(
        `https://fcm.googleapis.com/v1/projects/${FCM_PROJECT_ID}/messages:send`,
        {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(msg),
        },
      );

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

    return new Response(JSON.stringify({ ok: true, sent, pruned, total: tokens.length }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  } catch (e) {
    return new Response(JSON.stringify({ ok: false, error: (e as Error).message }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return response({ error: 'Method not allowed' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const authorization = request.headers.get('Authorization');
  if (!supabaseUrl || !serviceKey || !authorization) {
    return response({ error: 'Missing server configuration or user session' }, 401);
  }

  try {
    const userResponse = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: { apikey: serviceKey, Authorization: authorization },
    });
    if (!userResponse.ok) return response({ error: 'Sign in required' }, 401);
    const user = await userResponse.json() as { id: string };
    const payload = await request.json() as { reportId?: string; title?: string };
    const reportTitle = payload.title;
    if (!payload.reportId || typeof reportTitle !== 'string') {
      return response({ error: 'reportId and title are required' }, 400);
    }

    const tokenResponse = await fetch(
      `${supabaseUrl}/rest/v1/push_tokens?select=expo_push_token&user_id=neq.${encodeURIComponent(user.id)}`,
      { headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` } },
    );
    if (!tokenResponse.ok) throw new Error('Could not load recipient push tokens.');
    const recipients = await tokenResponse.json() as Array<{ expo_push_token: string }>;
    if (recipients.length === 0) return response({ sent: 0 });

    const messages = recipients.map(({ expo_push_token }) => ({
      to: expo_push_token,
      sound: 'default',
      title: 'Laporan baru di sekitar kota',
      body: reportTitle.slice(0, 160),
      data: { reportId: payload.reportId },
    }));
    for (let start = 0; start < messages.length; start += 100) {
      const pushResponse = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(messages.slice(start, start + 100)),
      });
      if (!pushResponse.ok) throw new Error(`Expo Push returned ${pushResponse.status}.`);
    }
    return response({ sent: messages.length });
  } catch (error) {
    return response({ error: error instanceof Error ? error.message : 'Push delivery failed.' }, 500);
  }
});

function response(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

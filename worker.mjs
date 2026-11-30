import { page } from './page.mjs';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/' && request.method === 'GET') {
      return new Response(page, {headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
    }
    if (url.pathname !== '/api' || request.method !== 'POST') return new Response(null,{status:404});
    if (request.headers.get('Origin') !== url.origin) return Response.json({error:'Origen inválido'},{status:403});
    if (!env.APPS_SCRIPT_URL || !env.APPS_SCRIPT_KEY) return Response.json({error:'La conexión con Google Sheets está pendiente.'},{status:503});
    const raw = await request.text();
    if (raw.length > 16000) return Response.json({error:'Solicitud demasiado grande'},{status:413});
    try {
      const {action, pin, channel, table, items, method, tender, amount, id, kind, data} = JSON.parse(raw);
      const session = request.headers.get('Cookie')?.match(/(?:^|; )pk_session=([a-f0-9-]+)/)?.[1];
      const response = await fetch(env.APPS_SCRIPT_URL, {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({key:env.APPS_SCRIPT_KEY,session,action,pin,channel,table,items,method,tender,amount,id,kind,data})
      });
      const {token, ...result} = await response.json();
      if (action === 'logout') return Response.json({}, {headers:{'Set-Cookie':'pk_session=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0'}});
      if (action === 'login' && token && !result.error) {
        return Response.json(result,{headers:{'Set-Cookie':`pk_session=${token}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=21600`,'Cache-Control':'no-store'}});
      }
      return Response.json(result,{headers:{'Cache-Control':'no-store'}});
    } catch {
      return Response.json({error:'No se pudo confirmar la operación. Revisá caja antes de repetirla.'},{status:502});
    }
  }
};

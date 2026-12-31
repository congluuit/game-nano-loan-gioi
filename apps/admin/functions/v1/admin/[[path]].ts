// Pages Function: chuyển tiếp /v1/admin/* của trang admin sang Worker API (biến API_URL trong apps/admin/wrangler.toml).
// Cloudflare Access chặn trước mọi request tới domain Pages; qua được thì Access gắn header Cf-Access-Jwt-Assertion, ở đây giữ nguyên
// header đó gửi sang API (middleware/admin.ts kiểm chữ ký theo ACCESS_TEAM_DOMAIN, aud theo ACCESS_AUD của ứng dụng Access này).
// Chưa bật Access thì trang gửi X-Admin-Token, cũng chuyển tiếp nguyên. Cùng origin nên không cần CORS.

interface Env {
  API_URL?: string;
}

interface PagesContext {
  request: Request;
  env: Env;
}

const PASS_HEADERS = ['cf-access-jwt-assertion', 'x-admin-token', 'content-type', 'accept'];

export async function onRequest(ctx: PagesContext): Promise<Response> {
  const api = (ctx.env.API_URL ?? '').replace(/\/+$/, '');
  if (!api) {
    return Response.json({ error: 'Pages chưa đặt API_URL (apps/admin/wrangler.toml)' }, { status: 500 });
  }
  const url = new URL(ctx.request.url);
  const target = `${api}${url.pathname}${url.search}`;
  const headers = new Headers();
  for (const h of PASS_HEADERS) {
    const v = ctx.request.headers.get(h);
    if (v) headers.set(h, v);
  }
  const method = ctx.request.method;
  const res = await fetch(target, {
    method,
    headers,
    body: method === 'GET' || method === 'HEAD' ? undefined : await ctx.request.arrayBuffer()
  });
  const out = new Headers();
  const ct = res.headers.get('content-type');
  if (ct) out.set('content-type', ct);
  out.set('cache-control', 'no-store');
  return new Response(res.body, { status: res.status, headers: out });
}

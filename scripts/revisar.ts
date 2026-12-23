// npm run revisar -- https://tu-app.onrender.com   comprueba la app ya publicada
const base = process.argv[2]?.replace(/\/+$/, '');
if (!base || !URL.canParse(base)) {
  console.error('\n  Uso: npm run revisar -- https://tu-app.onrender.com\n');
  process.exit(1);
}
let failed = 0;
const check = (ok: unknown, text: string) => { if (!ok) failed++; console.log(`  ${ok ? '✓' : '✗'} ${text}`); };
const get = (path: string, init: RequestInit = {}) => fetch(base + path, { ...init, signal: AbortSignal.timeout(120_000) });

console.log('\n  Despertando la app; puede tardar un minuto…\n');
try {
  // Una dirección inventada por delante: el servidor no debe creerla.
  const forged = '203.0.113.9';
  const health = await get('/api/health', { headers: { 'X-Forwarded-For': forged } });
  const body = await health.json() as { ok: boolean; ip: string; forwarded: string | null };
  check(health.ok && body.ok, 'La API responde');
  check(health.headers.get('content-security-policy')?.includes("default-src 'none'"), 'Cabeceras de seguridad');
  check(health.headers.get('strict-transport-security'), 'HTTPS obligatorio');
  const home = await get('/');
  check(home.ok && (await home.text()).includes('id="root"'), 'La web carga');
  check((await get('/sw.js')).ok && (await get('/manifest.webmanifest')).ok, 'Se puede instalar');
  check((await get('/api/projects')).status === 401, 'Sin sesión no se ven obras');
  // Llega a la base con el rol público; si la conexión estuviera mal sería un 500.
  check((await get('/api/public/share/00000000-0000-4000-8000-000000000000')).status === 404, 'La base responde');
  const code = await get('/api/auth/code', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://otro-sitio.example' }, body: '{}' });
  check(code.status === 403, 'Rechaza peticiones de otros sitios');

  // Los límites cuentan por IP: debe ser la de quien visita, no la de un proxy ni la inventada.
  const mine = /^ip=(.+)$/m.exec(await (await fetch('https://www.cloudflare.com/cdn-cgi/trace', { signal: AbortSignal.timeout(15_000) })).text())?.[1];
  const chain = (body.forwarded ?? '').split(',').map((s) => s.trim());
  const at = mine ? chain.lastIndexOf(mine) : -1;
  if (body.ip === mine) check(true, 'Los límites distinguen a cada visitante');
  else if (at >= 0) check(false, `Los límites no ven la IP correcta: pon TRUST_PROXY_HOPS=${chain.length - at} en Render`);
  else check(body.ip !== forged, `No se pudo confirmar tu IP (quizá usas IPv6 o VPN); la app ve ${body.ip}`);
} catch (err) {
  check(false, `No respondió: ${(err as Error).message}`);
}
console.log(failed ? `\n  ${failed} por corregir.\n` : '\n  Todo en orden.\n');
process.exitCode = failed ? 1 : 0;

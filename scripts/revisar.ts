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
  const health = await get('/api/health');
  check(health.ok && (await health.json() as { ok: boolean }).ok, 'La API responde');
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

  // Dos direcciones inventadas deben gastar el mismo cupo. Si cada una estrena el suyo, los límites se pueden saltar.
  // Lo contrario (varias personas en un solo cupo) no se ve desde fuera: lo cubre api.test.ts con la cadena de Render.
  const left: number[] = [];
  for (const forged of ['203.0.113.9', '203.0.113.10']) {
    left.push(Number((await get('/api/health', { headers: { 'X-Forwarded-For': forged } })).headers.get('x-ratelimit-remaining') ?? NaN));
  }
  const same = left[1]! < left[0]!;
  check(same, same ? 'Los límites no aceptan direcciones inventadas' : 'Los límites aceptan direcciones inventadas: baja TRUST_PROXY_HOPS en Render');
} catch (err) {
  check(false, `No respondió: ${(err as Error).message}`);
}
console.log(failed ? `\n  ${failed} por corregir.\n` : '\n  Todo en orden.\n');
process.exitCode = failed ? 1 : 0;

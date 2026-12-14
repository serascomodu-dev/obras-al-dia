// Lee la foto de un ticket de gasto con Claude y devuelve comercio, fecha, hora e importe.
// Solo para usuarios con sesión iniciada (verify_jwt). Necesita el secreto ANTHROPIC_API_KEY.
import Anthropic from 'npm:@anthropic-ai/sdk';

const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
  'access-control-allow-methods': 'POST, OPTIONS',
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...cors, 'content-type': 'application/json; charset=utf-8' } });

const TIPOS = ['image/jpeg', 'image/png', 'image/webp'] as const;
type Tipo = typeof TIPOS[number];

const ESQUEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['legible', 'comercio', 'cif', 'fecha', 'hora', 'importe', 'concepto'],
  properties: {
    legible: { type: 'boolean', description: 'false si la imagen no es un ticket o factura o no se puede leer' },
    comercio: { type: 'string', description: 'Nombre comercial del establecimiento tal como aparece (no la razón social si hay nombre comercial)' },
    cif: { type: 'string', description: 'CIF/NIF del comercio, o vacío' },
    fecha: { type: 'string', description: 'Fecha del ticket en formato AAAA-MM-DD, o vacío si no aparece' },
    hora: { type: 'string', description: 'Hora del ticket en formato HH:MM (24 h), o vacío si no aparece' },
    importe: { type: 'number', description: 'Importe TOTAL pagado en euros, IVA incluido. 0 si no se puede leer' },
    concepto: { type: 'string', description: 'Qué se compró, en 1 a 4 palabras en español (p. ej. "Gasolina", "Comida", "Material eléctrico", "Parking", "Peaje")' },
  },
};

const SISTEMA = `Lees tickets y facturas simplificadas de gastos de España para una hoja de gastos.
- Las fechas españolas van en orden día/mes/año: 03/04/26 es el 3 de abril de 2026.
- El importe es el TOTAL final pagado (IVA incluido), no la base imponible ni el cambio ni lo entregado. La coma es el separador decimal.
- Si un dato no aparece o no se lee con seguridad, déjalo vacío (o 0 en el importe); no lo inventes.`;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Usa POST' }, 405);
  if (!Deno.env.get('ANTHROPIC_API_KEY')) return json({ error: 'Falta configurar ANTHROPIC_API_KEY en Supabase' }, 500);

  let body: { imagen?: string; tipo?: string; hoy?: string };
  try { body = await req.json(); } catch { return json({ error: 'Cuerpo no válido' }, 400); }
  const imagen = (body.imagen || '').replace(/^data:[^,]*,/, '');
  const tipo = (TIPOS as readonly string[]).includes(body.tipo || '') ? body.tipo as Tipo : 'image/jpeg';
  if (!imagen) return json({ error: 'Falta la imagen' }, 400);
  if (imagen.length > 7_000_000) return json({ error: 'La imagen es demasiado grande' }, 413);
  const hoy = /^\d{4}-\d{2}-\d{2}$/.test(body.hoy || '') ? body.hoy : new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date());

  // límite propio por debajo de los 150 s de Supabase, para devolver un error claro
  const client = new Anthropic({ timeout: 60_000, maxRetries: 1 });
  const t0 = Date.now();
  console.log('leer-ticket: inicio, imagen de', Math.round(imagen.length * 0.75 / 1024), 'KB');
  try {
    // deno-lint-ignore no-explicit-any
    const r: any = await client.beta.messages.create({
      model: 'claude-opus-5-5',
      max_tokens: 4000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: SISTEMA,
      output_config: { effort: 'low', format: { type: 'json_schema', schema: ESQUEMA } },
      messages: [{
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: tipo, data: imagen } },
          { type: 'text', text: `Hoy es ${hoy}. Extrae los datos de este ticket.` },
        ],
      // deno-lint-ignore no-explicit-any
      }] as any,
    // deno-lint-ignore no-explicit-any
    } as any);

    console.log('leer-ticket: respuesta en', Date.now() - t0, 'ms', r.model, r.stop_reason, JSON.stringify(r.usage || {}));
    if (r.stop_reason === 'refusal') return json({ error: 'No se ha podido analizar esta imagen' }, 422);
    const texto = (r.content || []).filter((b: { type: string }) => b.type === 'text').map((b: { text: string }) => b.text).join('');
    const d = JSON.parse(texto);
    const fecha = /^\d{4}-\d{2}-\d{2}$/.test(d.fecha) ? d.fecha : '';
    const hora = /^\d{1,2}:\d{2}$/.test(d.hora) ? d.hora.padStart(5, '0') : '';
    const importe = Number.isFinite(d.importe) ? Math.round(d.importe * 100) / 100 : 0;
    return json({
      legible: !!d.legible,
      comercio: String(d.comercio || '').trim(),
      cif: String(d.cif || '').trim(),
      fecha, hora, importe,
      concepto: String(d.concepto || '').trim(),
    });
  } catch (e) {
    console.error('leer-ticket: fallo tras', Date.now() - t0, 'ms', e instanceof Anthropic.APIError ? e.status : '', (e as Error)?.message);
    if (e instanceof Anthropic.APIConnectionTimeoutError) return json({ error: 'La IA ha tardado demasiado en responder' }, 504);
    if (e instanceof Anthropic.APIConnectionError) return json({ error: 'No se ha podido conectar con la IA' }, 502);
    if (e instanceof Anthropic.AuthenticationError) return json({ error: 'La clave ANTHROPIC_API_KEY no es válida' }, 500);
    if (e instanceof Anthropic.RateLimitError) return json({ error: 'Demasiadas peticiones; prueba en un momento' }, 429);
    if (e instanceof Anthropic.APIError) return json({ error: 'Error de la IA (' + e.status + '): ' + String(e.message || '').slice(0, 160) }, 502);
    if (e instanceof SyntaxError) return json({ error: 'La IA no ha devuelto datos válidos' }, 502);
    console.error(e);
    return json({ error: 'Error inesperado al leer el ticket' }, 500);
  }
});

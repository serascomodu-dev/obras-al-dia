// API de Obras al Día para el GPT de ChatGPT (Acciones personalizadas).
// Autenticación: cabecera X-Api-Key igual al secreto GPT_API_KEY.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const KEY = Deno.env.get('GPT_API_KEY') || '';
const TIPOS = ['visita', 'presupuesto', 'llamada', 'reunion', 'pedido', 'gestion', 'recordatorio', 'otro'];
const ESTADOS = ['activa', 'parada', 'terminada'];

const hoy = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date());
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });
const fallo = (msg: string, status = 400) => json({ error: msg }, status);
const estadoDe = (o: any) => o.estado || (o.cerrada ? 'terminada' : 'activa');
const norm = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function igualSeguro(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

async function dueño(): Promise<string | null> {
  for (const t of ['obras', 'eventos']) {
    const { data } = await sb.from(t).select('owner').not('owner', 'is', null).limit(1);
    if (data && data[0]) return data[0].owner;
  }
  return null;
}
async function leer(t: string, id: string) {
  const { data, error } = await sb.from(t).select('id,data').eq('id', id).maybeSingle();
  if (error) throw error; return data ? { id: data.id, ...data.data } : null;
}
async function todas(t: string) {
  const { data, error } = await sb.from(t).select('id,data'); if (error) throw error;
  return data.map((r: any) => ({ id: r.id, ...r.data }));
}
async function guardar(t: string, id: string, d: Record<string, unknown>, nuevo = false) {
  const { id: _x, ...data } = d as any;
  if (nuevo) { const { error } = await sb.from(t).insert({ id, data, owner: await dueño() }); if (error) throw error; }
  else { const { error } = await sb.from(t).update({ data }).eq('id', id); if (error) throw error; }
}
const resumenObra = (o: any) => ({
  id: o.id, codigo: (o.codigo || '').trim(), proyecto: o.proyecto, estado: estadoDe(o), comentario: o.comentario || '',
  pedidosPendientes: (o.pedidos || []).filter((p: any) => !p.hecho).map((p: any) => ({ id: p.id, texto: p.texto })),
  numNotas: (o.notas || []).length, ultimaVisita: o.visto || null,
});
async function buscarObra(ref: string) {
  const o = await leer('obras', ref); if (o) return o;
  const lista = await todas('obras'); const r = norm(ref);
  return lista.find((x: any) => norm(x.codigo).trim() === r.trim()) || null;
}
function limpiarTarea(b: any, base: any = {}) {
  const t = { ...base };
  if (b.titulo !== undefined) t.titulo = String(b.titulo).trim();
  if (b.fecha !== undefined) { if (b.fecha && !/^\d{4}-\d{2}-\d{2}$/.test(b.fecha)) throw new Error('fecha debe ser AAAA-MM-DD o vacía'); t.fecha = b.fecha || ''; }
  if (b.hora !== undefined) { if (b.hora && !/^\d{2}:\d{2}$/.test(b.hora)) throw new Error('hora debe ser HH:MM o vacía'); t.hora = b.hora || ''; }
  if (b.tipo !== undefined) { if (!TIPOS.includes(b.tipo)) throw new Error('tipo no válido: ' + TIPOS.join(', ')); t.tipo = b.tipo; }
  for (const k of ['lugar', 'nota']) if (b[k] !== undefined) t[k] = String(b[k] ?? '');
  if (b.obraId !== undefined) t.obraId = b.obraId || null;
  if (b.aviso !== undefined) t.aviso = !!b.aviso;
  if (b.hecho !== undefined) t.hecho = !!b.hecho;
  if (!t.fecha) { t.hora = ''; t.aviso = false; }
  return t;
}

Deno.serve(async (req) => {
  if (!KEY) return fallo('Falta configurar GPT_API_KEY en Supabase', 500);
  if (!igualSeguro(req.headers.get('x-api-key') || '', KEY)) return fallo('No autorizado', 401);
  const url = new URL(req.url);
  const parts = url.pathname.split('/').filter(Boolean);
  const i = parts.indexOf('gpt'); const p = i >= 0 ? parts.slice(i + 1) : parts;
  const m = req.method;
  let body: any = {};
  if (m === 'POST' || m === 'PATCH') { try { body = await req.json(); } catch { body = {}; } }
  try {
    // ----- obras -----
    if (p[0] === 'obras' && p.length === 1 && m === 'GET') {
      const est = url.searchParams.get('estado') || 'abiertas'; const q = norm(url.searchParams.get('q') || '');
      let l = await todas('obras');
      if (est === 'abiertas') l = l.filter((o: any) => estadoDe(o) !== 'terminada');
      else if (ESTADOS.includes(est)) l = l.filter((o: any) => estadoDe(o) === est);
      if (q) l = l.filter((o: any) => norm(o.codigo + ' ' + o.proyecto + ' ' + o.comentario).includes(q));
      l.sort((a: any, b: any) => String(b.visto || '').localeCompare(String(a.visto || '')));
      return json({ hoy: hoy(), obras: l.map(resumenObra) });
    }
    if (p[0] === 'obras' && p.length === 1 && m === 'POST') {
      if (!body.proyecto) return fallo('proyecto es obligatorio');
      const id = uid(); const n = (await todas('obras')).length;
      const o = { codigo: body.codigo || '', proyecto: body.proyecto, asignado: 'DS', inicio: '', inicioDep: 'Llano', fin: '', finDep: 'Llano', tecElec: null, tecClima: null, tecPci: null, jornadas: null, duracion: '', comentario: body.comentario || '', comentarioAnterior: '', expertis: '', fila: null, orden: 1000 + n, cerrada: false, estado: 'activa', visto: new Date().toISOString(), notas: [], pedidos: [], tocadaEn: hoy() };
      await guardar('obras', id, o, true); return json(resumenObra({ id, ...o }), 201);
    }
    if (p[0] === 'obras' && p[1]) {
      const o = await buscarObra(decodeURIComponent(p[1])); if (!o) return fallo('Obra no encontrada', 404);
      if (p.length === 2 && m === 'GET') {
        const ev = (await todas('eventos')).filter((e: any) => e.obraId === o.id && !e.hecho);
        return json({ ...o, estado: estadoDe(o), tareasPendientes: ev });
      }
      if (p.length === 2 && m === 'PATCH') {
        const c: any = {};
        if (body.estado !== undefined) { if (!ESTADOS.includes(body.estado)) return fallo('estado: activa, parada o terminada'); c.estado = body.estado; c.cerrada = body.estado === 'terminada'; }
        for (const k of ['comentario', 'inicioDep', 'finDep', 'duracion']) if (body[k] !== undefined) c[k] = String(body[k]);
        for (const k of ['inicio', 'fin']) if (body[k] !== undefined) c[k] = body[k] || '';
        for (const k of ['tecElec', 'tecClima', 'tecPci', 'jornadas']) if (body[k] !== undefined) c[k] = body[k] === null || body[k] === '' ? null : Number(body[k]);
        if (!Object.keys(c).length) return fallo('Nada que cambiar');
        c.tocadaEn = hoy(); const n = { ...o, ...c }; await guardar('obras', o.id, n); return json(resumenObra(n));
      }
      if (p[2] === 'notas' && m === 'POST') {
        if (!body.texto) return fallo('texto es obligatorio');
        const nota = { id: uid(), fecha: hoy(), texto: String(body.texto) };
        await guardar('obras', o.id, { ...o, notas: (o.notas || []).concat([nota]) }); return json(nota, 201);
      }
      if (p[2] === 'notas' && p[3] && m === 'DELETE') {
        const ns = (o.notas || []).filter((x: any) => x.id !== p[3]); if (ns.length === (o.notas || []).length) return fallo('Nota no encontrada', 404);
        await guardar('obras', o.id, { ...o, notas: ns }); return json({ ok: true });
      }
      if (p[2] === 'pedidos' && m === 'POST') {
        if (!body.texto) return fallo('texto es obligatorio');
        const pe = { id: uid(), texto: String(body.texto), hecho: false };
        await guardar('obras', o.id, { ...o, pedidos: (o.pedidos || []).concat([pe]) }); return json(pe, 201);
      }
      if (p[2] === 'pedidos' && p[3] && (m === 'PATCH' || m === 'DELETE')) {
        const ps = o.pedidos || []; if (!ps.some((x: any) => x.id === p[3])) return fallo('Pedido no encontrado', 404);
        const nps = m === 'DELETE' ? ps.filter((x: any) => x.id !== p[3]) : ps.map((x: any) => x.id === p[3] ? { ...x, hecho: body.hecho !== undefined ? !!body.hecho : true, texto: body.texto ?? x.texto } : x);
        await guardar('obras', o.id, { ...o, pedidos: nps }); return json({ ok: true });
      }
    }
    // ----- tareas (calendario) -----
    if (p[0] === 'tareas' && p.length === 1 && m === 'GET') {
      const est = url.searchParams.get('estado') || 'pendientes';
      const desde = url.searchParams.get('desde'), hasta = url.searchParams.get('hasta');
      let l = await todas('eventos');
      if (est === 'pendientes') l = l.filter((e: any) => !e.hecho); else if (est === 'hechas') l = l.filter((e: any) => e.hecho);
      if (desde) l = l.filter((e: any) => e.fecha && e.fecha >= desde);
      if (hasta) l = l.filter((e: any) => e.fecha && e.fecha <= hasta);
      const obras = new Map((await todas('obras')).map((o: any) => [o.id, o]));
      l.sort((a: any, b: any) => (a.fecha || '9999').localeCompare(b.fecha || '9999') || (a.hora || '').localeCompare(b.hora || ''));
      return json({ hoy: hoy(), tareas: l.map((e: any) => ({ ...e, obra: e.obraId && obras.get(e.obraId) ? (obras.get(e.obraId) as any).proyecto : null })) });
    }
    if (p[0] === 'tareas' && p.length === 1 && m === 'POST') {
      if (!body.titulo) return fallo('titulo es obligatorio');
      if (body.obraId) { const o = await buscarObra(body.obraId); if (!o) return fallo('obraId no encontrada', 404); body.obraId = o.id; }
      const t = limpiarTarea({ tipo: 'otro', aviso: true, ...body, hecho: false }, { creado: hoy(), lugar: '', nota: '', obraId: null, fecha: '', hora: '' });
      const id = uid(); await guardar('eventos', id, t, true); return json({ id, ...t }, 201);
    }
    if (p[0] === 'tareas' && p[1]) {
      const e = await leer('eventos', p[1]); if (!e) return fallo('Tarea no encontrada', 404);
      if (m === 'GET') return json(e);
      if (m === 'PATCH') {
        if (body.obraId) { const o = await buscarObra(body.obraId); if (!o) return fallo('obraId no encontrada', 404); body.obraId = o.id; }
        const t = limpiarTarea(body, e); await guardar('eventos', e.id, t); return json(t);
      }
      if (m === 'DELETE') { const { error } = await sb.from('eventos').delete().eq('id', e.id); if (error) throw error; return json({ ok: true }); }
    }
    return fallo('Ruta no encontrada', 404);
  } catch (e) {
    return fallo((e as Error).message || 'Error', 400);
  }
});

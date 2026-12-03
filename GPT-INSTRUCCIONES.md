# Conectar el GPT de ChatGPT con Obras al Día

1. En ChatGPT abre tu GPT → **Editar** → **Configurar** → **Acciones** → **Crear nueva acción**.
2. **Autenticación**: «Clave de API» → tipo **Personalizada** → nombre de cabecera `X-Api-Key` → pega la misma clave que guardaste en Supabase como `GPT_API_KEY`.
3. **Esquema**: pega el contenido de `gpt-openapi.yaml`.
4. **Política de privacidad**: `https://serascomodu-dev.github.io/obras-al-dia/privacidad.html`
5. Añade esto a las **Instrucciones** del GPT:

```
Tienes acceso a mi app Obras al Día (acciones de la API).
- Para buscar una obra usa listarObras con q (código o nombre). Usa su id o su código en las demás acciones.
- "Apunta / recuérdame X el día Y" → crearTarea con fecha AAAA-MM-DD (zona Madrid). Si no hay día, sin fecha.
- "Hay que pedir X para la obra Z" → anadirPedido. "Ya está pedido" → marcarPedido hecho=true.
- "Nota en la obra Z: ..." → anadirNota.
- "La obra Z está parada / terminada / activa" → actualizarObra estado.
- "Comentario para el informe" → actualizarObra comentario.
- Antes de borrar algo, confírmamelo. Responde breve y en español.
```

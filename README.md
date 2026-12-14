# Obras al Día

App móvil para gestionar las obras, las tareas y el informe semanal en Excel.

## Qué hace

- **Calendario** (pantalla principal): visitas, presupuestos, llamadas y recordatorios por día.
- **Obras**: estados Activa, Parada y Terminada, ordenadas por última visita. Cada obra tiene:
  - Informe: los datos que salen en el Excel.
  - Notas.
  - Lista de lo que hay que pedir.
  - Agenda.
- **Tareas**: pendientes con o sin fecha; las que tienen fecha salen en el calendario.
- **Avisos**: tareas atrasadas, de hoy y próximas, y lo pendiente de pedir.
- **Gastos**: foto del ticket → la IA lee comercio, fecha, hora, importe, concepto y CIF → eliges la obra y guardas. Resumen del mes por obra y botón «Hoja de gastos» del mes.
- **Informe**: genera el Excel semanal con la hoja nueva (`Wnn`) al principio.

## Gastos (`gastos.js` y `supabase/functions/leer-ticket`)

- La foto se reduce en el móvil (lado largo 2000 px, JPEG) y se guarda en el almacén privado `tickets` de Supabase (`<usuario>/<id>.jpg`).
- La función `leer-ticket` (solo con sesión iniciada) manda la foto a la API de Claude y devuelve los datos con un esquema JSON fijo. Necesita el secreto `ANTHROPIC_API_KEY` en Supabase → Edge Functions → Secrets.
- Los gastos se guardan en la tabla `gastos` (misma forma que `obras` y `eventos`: `id`, `owner`, `data`).
- El Excel mensual (`Gastos_<Mes>_<Año>.xlsx`) es la «Hoja de gastos de tarjeta» de la plantilla: hoja `GASTOS <MES> <AÑO>`, cabecera con nombre, mes y año, columnas OBRA / REF, FECHA, CONCEPTO / ESTABLECIMIENTO e IMPORTE (€), filas alternas y `TOTAL:` con `SUM`. El nombre se guarda en `config/gastos`.

## Excel semanal (`semanal.js`)

Trabaja directamente sobre el XML del `.xlsx` para que el archivo quede igual que el original:

- Copia la última hoja `Wnn` con sus estilos, cuadrícula, formatos condicionales, validaciones y anchos.
- Conserva todas las fórmulas y las ajusta a su nueva fila. Pone la fórmula de Expertis (`VLOOKUP` al libro vinculado) en todas las filas.
- No toca las hojas anteriores: solo cambia cuál es la pestaña seleccionada al abrir.
- Añade los textos nuevos a la tabla de textos compartidos, igual que hace Excel.

## Estado actual

Publicada como Artifact de Claude: los datos están en la base de datos del Artifact (colecciones `obras`, `eventos` y `config/excel`).

Siguiente paso: pasar los datos a Supabase, publicarla con dirección propia y añadir una API para el GPT de ChatGPT.

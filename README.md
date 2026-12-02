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
- **Informe**: genera el Excel semanal con la hoja nueva (`Wnn`) al principio.

## Excel semanal (`semanal.js`)

Trabaja directamente sobre el XML del `.xlsx` para que el archivo quede igual que el original:

- Copia la última hoja `Wnn` con sus estilos, cuadrícula, formatos condicionales, validaciones y anchos.
- Conserva todas las fórmulas y las ajusta a su nueva fila. Pone la fórmula de Expertis (`VLOOKUP` al libro vinculado) en todas las filas.
- No toca las hojas anteriores: solo cambia cuál es la pestaña seleccionada al abrir.
- Añade los textos nuevos a la tabla de textos compartidos, igual que hace Excel.

## Estado actual

Publicada como Artifact de Claude: los datos están en la base de datos del Artifact (colecciones `obras`, `eventos` y `config/excel`).

Siguiente paso: pasar los datos a Supabase, publicarla con dirección propia y añadir una API para el GPT de ChatGPT.

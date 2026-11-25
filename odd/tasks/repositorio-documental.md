# Feature: repositorio-documental

## Objetivo

Separar en el repositorio documental tres ejes que hoy están fundidos en
`processed`: **destino** (RAG / sólo descarga / interno), **visibilidad
pública** y **estado técnico** de indexación. Sobre ese modelo, dar al admin
una tabla de todos los documentos con la marca editable y una UI de carga, para
que el contenido faltante se pueda subir sin scripts manuales.

## Specs

**S1** — Faltan recursos públicos. El repositorio no está completo: hay
material que debería estar descargable para cualquiera y no está.

> «faltan un monton de recursos que deberian estar subidos para todo el publico»

**S2** — Tabla admin con marca de destino. En la pantalla de admin debe haber
una tabla con **todos** los documentos y, por documento, una marca que distinga
si se procesa para el RAG o si es sólo descarga pública.

> «deberia en la pantalla admin una tabla con todos los documentos con un marca para saber si se procesesan para el RAG o son solo para la descarga publica»

**S3** — Esta tanda entrega el modelo; el contenido lo sube el usuario después.

> «Por ahora armemos el modelo y yo cuando tenga subo todo al sistema»

**S4** — Tres destinos posibles por documento: `rag` (se indexa y se publica),
`descarga` (sólo descarga pública, no se indexa) y `rag_interno` (se indexa
pero **no** se publica en `/repositorio`).

**S5** — Alcance de esta tanda: modelo de datos + tabla admin con marca
**editable** (`PATCH`) + UI de carga desde el admin.

**S6** — Categorías como catálogo en base (`repositorio_categorias`), con los
documentos apuntando por FK. Las categorías ya existentes se conservan.

**S7** — Un solo camino de escritura: el admin server-side con
`checkAdminAuth()` + service role. Ninguna escritura anónima sobre el
repositorio ni sobre los chunks.

## Tasks

| ID | Spec | Ruta | Qué hace | Commit |
| --- | --- | --- | --- | --- |
| T1 | S2,S4,S6,S7 | `supabase/migrations/` | Catálogo de categorías + `rag_mode`, `publicado`, `rag_status`, `rag_error`, `hash_archivo`; `processed` derivado; RLS y grants de escritura cerrados; RPC con filtro por destino | — |
| T2 | S4 | `src/lib/repositorio.ts` | Tipos `RagMode`/`RagStatus`, `RepoFile` extendido, labels y helpers | — |
| T3 | S2,S5 | `src/app/admin/repositorio/`, `src/app/api/admin/repositorio/route.ts` | Tabla de todos los documentos con marca editable | — |
| T4 | S1,S5 | `src/app/api/repositorio/upload/route.ts`, form admin | La carga acepta destino y visibilidad; UI de subida | — |
| T5 | S4 | `src/app/repositorio/` | El público sólo ve `publicado`, filtros desde el catálogo | — |
| T6 | S4 | `src/lib/rag/process-document.ts`, `scripts/reindex-rag.mjs` | El pipeline escribe `rag_status` (no `processed`) y no indexa `descarga` | — |
| T7 | S1-S7 | tests + `docs/ai-memory.md` | Tests de modelo, API y UI; memoria del proyecto | — |

## Log

**L1** — Pedido original del usuario:

> Sabes que estaba pensando en mejorar un poco el repositorio de documentacion. Primero que faltan un monton de recursos que deberian estar subidos para todo el publico y segundo deberia en la pantalla admin una tabla con todos los documentos con un marca para saber si se procesesan para el RAG o son solo para la descarga publica. Me explico? Por ahora armemos el modelo y yo cuando tenga subo todo al sistema, te parece? Hagamos un ODD si entendiste para que depuremos la idea

**L2** — Decisiones de diseño (cuestionario respondido por el usuario):
cuatro preguntas, cuatro respuestas. Modos: **tres** (`rag`, `descarga`,
`rag_interno`). Alcance: **modelo + tabla admin con marca editable**. Taxonomía:
**catálogo en tabla**. Carga: **UI de admin con upload**.

**L3** — Evidencia del estado actual (verificada en código):

- `repositorio` y `doc_chunks` creadas en
  `supabase/migrations/20260514000000_rag_schema.sql:14` y `:39`.
- El estado de RAG hoy es un solo booleano `processed`
  (`20260514000000_rag_schema.sql:33`) que mezcla intención, pendiente y error.
- Categorías: `categoria TEXT` libre en base, pero catálogo cerrado y
  hardcodeado en código (`src/lib/repositorio.ts:30-37`), usado por la UI
  pública para colores y labels.
- No existe página admin de documentos: `src/app/admin/` sólo tiene dashboard,
  `config`, `roles`, `usuarios`, `ai-usage` y `api/admin/backfill`.
- **La API de subida ya existe**: `src/app/api/repositorio/upload/route.ts`
  (guard `checkAdminAuth()`, bucket `ddna-repositorio`, inserta en `repositorio`
  y dispara `processDocument`). Lo que falta es UI + marca.
- La lectura pública (`src/app/repositorio/page.tsx:18-27`) usa la anon key y
  `select('*')` sin filtro de visibilidad.
- El chat RAG (`src/app/api/repositorio/chat/route.ts:450`) llama
  `search_doc_chunks` con anon key y además lee `doc_chunks` directo (`:416`,
  `:501`, `:510`).

**L4** — Hallazgo de seguridad (pre-existente, no introducido acá): el
hardening de grants (`supabase/migrations/20260811150600_revoke_default_grants.sql`)
cubrió sólo `formularios` y `respuestas_formulario`. `repositorio` y
`doc_chunks` conservan los grants por defecto de PostgREST **y** políticas
`INSERT/UPDATE WITH CHECK (TRUE)` / `USING (TRUE)`
(`20260514000000_rag_schema.sql:76-85`), de modo que la anon key permite
escribir filas del repositorio. T1 cierra esto para `repositorio`. El acceso a
`doc_chunks` se deja intacto en esta tanda **a propósito**: el chat lo lee
directo con anon key y restringirlo exige rediseñar ese camino primero. Queda
como tarea aparte con riesgo propio.

**L5** — Implementación (esta sesión). El modelo quedó separado en tres ejes y
la marca es editable desde `/admin/repositorio`. Archivos nuevos principales:
`20261201120000_repositorio_documental.sql`, `src/lib/repositorio-admin.ts`,
`src/app/admin/repositorio/page.tsx`, `src/app/api/admin/repositorio/route.ts`,
`src/components/repositorio/repositorio-admin-panel.tsx`.

Corrección de alcance respecto de L3/L2: la UI y la API de subida **ya
existían** (`src/components/repositorio/repo-upload-zone.tsx` y
`src/app/api/repositorio/upload/route.ts`). No se duplicó el formulario: se le
agregó el selector de destino y el catálogo de la base, y se reusa en el panel.

**L6** — Pendiente crítico: **la migración no está aplicada**. No hay Postgres
ni docker locales para probarla y aplicarla en el VPS es un deploy, que requiere
avisar al DevOps. Hasta entonces `/repositorio` consulta `publicado`, que aún no
existe en la base viva.

**L7** — Riesgo asumido y no resuelto acá: `doc_chunks` sigue legible y
escribible con la anon key. Cerrarlo exige mover el chat RAG
fuera del cliente anónimo. Es una unidad con su propio riesgo, no un detalle de esta.

**L8** — Verificación independiente (read-only, estática): 4 bloqueos reales en la
migración, corregidos en el commit "fix(repositorio): cerrar los 4 bloqueos".

1. El backfill de `processed` a `rag_status` corría en **cada** ejecución: un
   replay habría convertido todo `descarga` / `rag_interno` en RAG público.
   Ahora las columnas y el backfill viven en un bloque `DO` que sólo actúa en la
   primera aplicación.
2. La FK de categorías validaba el valor crudo mientras la semilla usaba
   `btrim`: se normaliza la columna y los valores vacíos van a
   `sin-categoria`.
3. `processed` se quedaba sin índice al dropear la columna; se agrega uno
   parcial `WHERE processed = FALSE`.
4. `search_doc_chunks` era `SECURITY DEFINER` con `EXECUTE` para `PUBLIC`: la
   anon key podía leer chunks internos llamando la RPC directo. Vuelve a ser
   invoker, con `EXECUTE` sólo para `service_role`, y el chat server-side (que
   ya exige admin: `checkAdminAuth` en `chat/route.ts` y `AdminOnlyGate` en la
   página) usa la llave de servicio. Eso además elimina la incoherencia que
   dejaba el listado de documentos con un corpus distinto al vectorial.
5. Rollback corregido: dropea la política antes de `publicado` y no manda a
   reejecutar el schema base, que reinstala la escritura anónima.

**L9** — Queda anotado, sin resolver: el badge de pendientes del sidebar usa la
anon key, así que ahora cuenta sólo documentos publicados. Si representa carga
de trabajo del admin, hay que calcularlo server-side.

**L10** — Migración aplicada en la base viva (2026-12-01), con túnel SSH al MCP
self-hosted.

Estado previo real: 13 filas en `repositorio`, todas `processed = true`, 5
categorías sin espacios ni vacías, 4192 chunks, `search_doc_chunks` invoker, y
la política de lectura ya no era la del archivo original sino `repositorio_read`
con `USING (true)`.

- **Dry-run transaccional** (`BEGIN` … `ROLLBACK`) sobre la base real: el archivo
  completo corrió sin errores y el esquema quedó idéntico (13 filas, 0 columnas
  nuevas, 1 política). Es la verificación que el review estático no podía dar.
- **Aplicación** con `apply_migration`: versiones `20261125200635` y
  `20261125200737`. La base registra sus propios timestamps, que no coinciden con
  el nombre de los archivos; no es un error, pero conviene saberlo.
- **Verificado post-aplicación**: 13 filas con `rag_mode = 'rag'`,
  `rag_status = 'indexado'`, `publicado = true`; `processed` generada; catálogo
  con 7 filas incluida `sin-categoria`; FK presente; RPC de 4 argumentos con
  `EXECUTE` sólo para `service_role`; y prueba funcional con rol `anon`: 0 filas
  internas visibles, 13 publicadas visibles.

**L11** — Defecto detectado al aplicar: como la política viva se llamaba
`repositorio_read`, el `DROP POLICY` del primer archivo no la eliminó y quedaron
**dos** políticas SELECT permisivas. PostgreSQL las combina con OR, así que la
laxa anulaba el filtro de visibilidad. Corregido en
`20261201130000_repositorio_lectura_politica_duplicada.sql`. La lección: nunca
dropear políticas por nombre asumido; verificar `pg_policies` antes.

**L12** — Anotados, sin resolver: (a) existe un overload viejo de
`search_doc_chunks` de 3 argumentos, ejecutable por `anon`; la app siempre pasa
`category_filter` así que usa el de 4, pero el de 3 sigue vivo como superficie;
(b) `doc_chunks` sigue con política de lectura pública.

**L13** — Ventana degradada hasta el deploy: el chat vectorial cae a búsqueda por
texto (la RPC ya no la puede ejecutar `anon`) y la subida de documentos crea la
fila sin indexar (el código desplegado escribe `processed`). Ninguna de las dos
pierde datos. El deploy del branch requiere coordinar con el DevOps.

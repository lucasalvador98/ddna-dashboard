-- ============================================================
-- DDNA Dashboard — Repositorio documental: modelo de destino
-- Creado: 2026-12-01
--
-- Separa tres ejes que hasta hoy vivían fundidos en `processed`:
--   * destino      -> rag_mode ('rag' | 'descarga' | 'rag_interno')
--   * visibilidad  -> publicado (sólo afecta la lectura pública)
--   * estado       -> rag_status ('pendiente' | 'procesando' | 'indexado' | 'error')
--
-- `processed` deja de ser un campo escribible y pasa a derivarse de
-- `rag_status`, para que no puedan divergir.
--
-- Rollback: ver el bloque al final del archivo.
-- ============================================================

-- ============================================================
-- 1. Catálogo de categorías
-- ============================================================
CREATE TABLE IF NOT EXISTS repositorio_categorias (
  slug TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  orden INTEGER NOT NULL DEFAULT 100,
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE repositorio_categorias ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Lectura pública categorías" ON repositorio_categorias;
CREATE POLICY "Lectura pública categorías" ON repositorio_categorias
  FOR SELECT USING (TRUE);

-- Semilla: las seis categorías que la UI ya conoce.
INSERT INTO repositorio_categorias (slug, label, orden) VALUES
  ('encuestas', 'Encuestas', 10),
  ('inversion', 'Inversión', 20),
  ('consumos', 'Consumos', 30),
  ('medios', 'Medios', 40),
  ('proteccion', 'Protección', 50),
  ('informes', 'Informes', 60)
ON CONFLICT (slug) DO NOTHING;

-- Categorías que ya existen en datos y no están en la semilla: se conservan
-- como filas nuevas en lugar de perderse o quedar huérfanas.
INSERT INTO repositorio_categorias (slug, label, orden)
SELECT DISTINCT
  btrim(r.categoria),
  btrim(r.categoria),
  900
FROM repositorio r
WHERE r.categoria IS NOT NULL
  AND btrim(r.categoria) <> ''
ON CONFLICT (slug) DO NOTHING;

-- ============================================================
-- 2. Columnas nuevas
-- ============================================================
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'repositorio'
      AND column_name = 'rag_status'
  ) THEN
    ALTER TABLE repositorio
      ADD COLUMN IF NOT EXISTS rag_mode TEXT NOT NULL DEFAULT 'rag',
      ADD COLUMN IF NOT EXISTS publicado BOOLEAN NOT NULL DEFAULT TRUE,
      ADD COLUMN IF NOT EXISTS rag_status TEXT NOT NULL DEFAULT 'pendiente',
      ADD COLUMN IF NOT EXISTS rag_error TEXT,
      ADD COLUMN IF NOT EXISTS hash_archivo TEXT;

    -- Backfill honesto desde el único estado que existía. Todo lo que ya estaba
    -- en la tabla era, por definición, repositorio público con intención de RAG.
    UPDATE repositorio
    SET rag_status = CASE WHEN processed THEN 'indexado' ELSE 'pendiente' END,
        rag_mode = 'rag',
        publicado = TRUE;
  END IF;
END $$;

ALTER TABLE repositorio DROP CONSTRAINT IF EXISTS repositorio_rag_mode_check;
ALTER TABLE repositorio ADD CONSTRAINT repositorio_rag_mode_check
  CHECK (rag_mode IN ('rag', 'descarga', 'rag_interno'));

ALTER TABLE repositorio DROP CONSTRAINT IF EXISTS repositorio_rag_status_check;
ALTER TABLE repositorio ADD CONSTRAINT repositorio_rag_status_check
  CHECK (rag_status IN ('pendiente', 'procesando', 'indexado', 'error'));

-- `rag_interno` es, por definición, no público. Se valida en la base para que
-- ninguna ruta de escritura pueda dejarlo visible por descuido.
ALTER TABLE repositorio DROP CONSTRAINT IF EXISTS repositorio_rag_interno_privado;
ALTER TABLE repositorio ADD CONSTRAINT repositorio_rag_interno_privado
  CHECK (rag_mode <> 'rag_interno' OR publicado = FALSE);

-- ============================================================
-- 3. Categoría como FK al catálogo
-- ============================================================
ALTER TABLE repositorio DROP CONSTRAINT IF EXISTS repositorio_categoria_fkey;

UPDATE repositorio
SET categoria = btrim(categoria)
WHERE categoria <> btrim(categoria);

INSERT INTO repositorio_categorias (slug, label, orden) VALUES
  ('sin-categoria', 'Sin categoría', 950)
ON CONFLICT (slug) DO NOTHING;

UPDATE repositorio
SET categoria = 'sin-categoria'
WHERE btrim(categoria) = '';

ALTER TABLE repositorio ADD CONSTRAINT repositorio_categoria_fkey
  FOREIGN KEY (categoria)
  REFERENCES repositorio_categorias (slug)
  ON UPDATE CASCADE
  ON DELETE RESTRICT;

-- ============================================================
-- 4. `processed` pasa a ser derivado
-- ============================================================
-- El valor se calcula desde rag_status: no hay forma de escribir uno sin el
-- otro. Cualquier escritura a `processed` falla con error explícito en vez de
-- quedar silenciosamente inconsistente.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'repositorio'
      AND column_name = 'processed'
      AND is_generated = 'NEVER'
  ) THEN
    ALTER TABLE repositorio DROP COLUMN processed;
  END IF;
END $$;

ALTER TABLE repositorio
  ADD COLUMN IF NOT EXISTS processed BOOLEAN
  GENERATED ALWAYS AS (rag_status = 'indexado') STORED;

-- ============================================================
-- 5. Índices
-- ============================================================
DROP INDEX IF EXISTS idx_repositorio_processed;
CREATE INDEX IF NOT EXISTS idx_repositorio_processed ON repositorio (processed) WHERE processed = FALSE;
CREATE INDEX IF NOT EXISTS idx_repositorio_rag_status ON repositorio(rag_status);
CREATE INDEX IF NOT EXISTS idx_repositorio_rag_mode ON repositorio(rag_mode);
CREATE INDEX IF NOT EXISTS idx_repositorio_publicado ON repositorio(publicado);

-- ============================================================
-- 6. RLS y grants: un solo camino de escritura
-- ============================================================
-- Lectura pública: sólo lo publicado. `rag_interno` nunca llega al anon key.
DROP POLICY IF EXISTS "Lectura pública repositorio" ON repositorio;
CREATE POLICY "Lectura pública repositorio" ON repositorio
  FOR SELECT USING (publicado = TRUE);

-- Las políticas de escritura abiertas (`WITH CHECK (TRUE)` / `USING (TRUE)`)
-- permitían que cualquiera con la anon key modificara el repositorio. Se
-- eliminan: la escritura va por service_role desde rutas admin.
DROP POLICY IF EXISTS "Escritura admin repositorio" ON repositorio;
DROP POLICY IF EXISTS "Actualización admin repositorio" ON repositorio;

REVOKE INSERT, UPDATE, DELETE ON TABLE repositorio FROM anon, authenticated;
GRANT SELECT ON TABLE repositorio TO anon, authenticated;

REVOKE INSERT, UPDATE, DELETE ON TABLE repositorio_categorias FROM anon, authenticated;
GRANT SELECT ON TABLE repositorio_categorias TO anon, authenticated;

-- `doc_chunks` queda intencionalmente fuera de este cierre: el chat RAG lo
-- lee directo con service role desde el servidor y restringir sus otros
-- accesos exige rediseñar ese camino primero.

-- ============================================================
-- 7. Búsqueda RAG: respeta destino y visibilidad de indexación
-- ============================================================
-- SECURITY INVOKER: sólo service_role puede ejecutarla para consultar chunks
-- de documentos `rag_interno` sin exponerlos a la anon key.
CREATE OR REPLACE FUNCTION search_doc_chunks(
  query_embedding vector(1536),
  match_threshold FLOAT DEFAULT 0.5,
  match_count INT DEFAULT 10,
  category_filter TEXT DEFAULT NULL
)
RETURNS TABLE (
  id UUID,
  repo_file_id UUID,
  chunk_index INT,
  content TEXT,
  metadata JSONB,
  nombre_archivo TEXT,
  categoria TEXT,
  similarity FLOAT
)
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  RETURN QUERY
  SELECT
    dc.id,
    dc.repo_file_id,
    dc.chunk_index,
    dc.content,
    dc.metadata,
    r.nombre_archivo,
    r.categoria,
    1 - (dc.embedding <=> query_embedding) AS similarity
  FROM doc_chunks dc
  JOIN repositorio r ON dc.repo_file_id = r.id
  WHERE dc.embedding IS NOT NULL
    AND r.rag_status = 'indexado'
    AND r.rag_mode IN ('rag', 'rag_interno')
    AND (category_filter IS NULL OR r.categoria = category_filter)
    AND 1 - (dc.embedding <=> query_embedding) > match_threshold
  ORDER BY dc.embedding <=> query_embedding
  LIMIT match_count;
END;
$$;

REVOKE ALL ON FUNCTION search_doc_chunks(vector, FLOAT, INT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION search_doc_chunks(vector, FLOAT, INT, TEXT) TO service_role;

-- ============================================================
-- Rollback
-- ============================================================
--   ALTER TABLE repositorio DROP CONSTRAINT IF EXISTS repositorio_rag_interno_privado;
--   ALTER TABLE repositorio DROP CONSTRAINT IF EXISTS repositorio_categoria_fkey;
--   ALTER TABLE repositorio DROP CONSTRAINT IF EXISTS repositorio_rag_status_check;
--   ALTER TABLE repositorio DROP CONSTRAINT IF EXISTS repositorio_rag_mode_check;
--   ALTER TABLE repositorio DROP COLUMN IF EXISTS processed;
--   ALTER TABLE repositorio ADD COLUMN processed BOOLEAN DEFAULT FALSE;
--   UPDATE repositorio SET processed = (rag_status = 'indexado');
--   DROP POLICY IF EXISTS "Lectura pública repositorio" ON repositorio;
--   ALTER TABLE repositorio
--     DROP COLUMN IF EXISTS rag_mode,
--     DROP COLUMN IF EXISTS publicado,
--     DROP COLUMN IF EXISTS rag_status,
--     DROP COLUMN IF EXISTS rag_error,
--     DROP COLUMN IF EXISTS hash_archivo;
--   CREATE POLICY "Lectura pública repositorio" ON repositorio
--     FOR SELECT TO PUBLIC USING (TRUE);
--   DROP INDEX IF EXISTS idx_repositorio_publicado;
--   DROP INDEX IF EXISTS idx_repositorio_rag_mode;
--   DROP INDEX IF EXISTS idx_repositorio_rag_status;
--   DROP INDEX IF EXISTS idx_repositorio_processed;
--   CREATE INDEX idx_repositorio_processed ON repositorio(processed);
--   -- Las políticas de escritura abiertas y los grants por defecto NO se
--   -- restauran: reponerlos reintroduce el agujero de escritura anónima.
--   -- search_doc_chunks: para restaurar el cuerpo anterior, recrear la función
--   -- con el cuerpo de 20260514000000_rag_schema.sql manteniendo revocado
--   -- EXECUTE para PUBLIC, anon y authenticated.
--   DROP TABLE IF EXISTS repositorio_categorias;

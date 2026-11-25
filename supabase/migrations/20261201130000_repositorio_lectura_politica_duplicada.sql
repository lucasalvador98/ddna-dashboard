-- ============================================================
-- DDNA Dashboard — Repositorio: política de lectura duplicada
-- Creado: 2026-12-01
--
-- La base viva tenía la política de lectura con otro nombre
-- (`repositorio_read`, `USING (true)`), así que el DROP de
-- 20261201120000_repositorio_documental.sql —que apunta al nombre del archivo
-- original— no la eliminó.
--
-- Con dos políticas SELECT permisivas sobre la misma tabla, PostgreSQL las
-- combina con OR: la más laxa gana y el filtro `publicado = true` queda
-- anulado. Esta migración deja una sola política de lectura.
-- ============================================================

DROP POLICY IF EXISTS "repositorio_read" ON repositorio;

-- Verificación esperada tras aplicar: exactamente una política SELECT sobre
-- `repositorio`, con `publicado = true` en su USING.

/**
 * Reglas de la marca de destino del repositorio documental.
 *
 * Vive acá, fuera de la ruta HTTP, para que la regla se pueda testear sin
 * levantar Next ni Supabase. La ruta `/api/admin/repositorio` sólo autentica,
 * resuelve y persiste.
 */
import { isRagMode, type RagMode } from './repositorio';

export interface CurrentMark {
  rag_mode: RagMode;
  publicado: boolean;
}

export interface MarkValues {
  rag_mode?: RagMode;
  publicado?: boolean;
}

export type MarkUpdateResult =
  | { ok: true; values: MarkValues }
  | { ok: false; error: string };

/**
 * Valida y normaliza un cambio de destino/visibilidad.
 *
 * Reglas:
 *   - `rag_mode` sólo acepta los tres destinos conocidos.
 *   - `publicado` tiene que ser booleano explícito.
 *   - Un pedido que no cambia nada es un error, no un update vacío.
 *   - `rag_interno` y `publicado: true` se rechazan juntos en vez de que la
 *     base los rechace después con un error ilegible. La UI manda ambos
 *     campos en el mismo pedido.
 */
export function resolveMarkUpdate(input: unknown, current: CurrentMark): MarkUpdateResult {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return { ok: false, error: 'El cuerpo del pedido debe ser un objeto.' };
  }

  const raw = input as Record<string, unknown>;
  const values: MarkValues = {};

  if ('rag_mode' in raw) {
    if (!isRagMode(raw.rag_mode)) {
      return { ok: false, error: 'Destino inválido: usá rag, descarga o rag_interno.' };
    }
    values.rag_mode = raw.rag_mode;
  }

  if ('publicado' in raw) {
    if (typeof raw.publicado !== 'boolean') {
      return { ok: false, error: '`publicado` debe ser booleano.' };
    }
    values.publicado = raw.publicado;
  }

  if (values.rag_mode === undefined && values.publicado === undefined) {
    return { ok: false, error: 'Nada para actualizar: mandá rag_mode y/o publicado.' };
  }

  const finalMode = values.rag_mode ?? current.rag_mode;
  const finalPublico = values.publicado ?? current.publicado;

  if (finalMode === 'rag_interno' && finalPublico) {
    return { ok: false, error: 'Un documento de sólo RAG (interno) no puede ser público.' };
  }

  return { ok: true, values };
}

import { describe, expect, it } from 'vitest';
import { resolveMarkUpdate, type CurrentMark } from './repositorio-admin';

const PUBLICO_RAG: CurrentMark = { rag_mode: 'rag', publicado: true };
const INTERNO: CurrentMark = { rag_mode: 'rag_interno', publicado: false };

describe('resolveMarkUpdate', () => {
  it('accepts switching a public document to download only', () => {
    const result = resolveMarkUpdate({ rag_mode: 'descarga' }, PUBLICO_RAG);

    expect(result).toEqual({ ok: true, values: { rag_mode: 'descarga' } });
  });

  it('accepts hiding a document without changing its destination', () => {
    const result = resolveMarkUpdate({ publicado: false }, PUBLICO_RAG);

    expect(result).toEqual({ ok: true, values: { publicado: false } });
  });

  it('accepts marking a document internal when visibility is turned off in the same request', () => {
    const result = resolveMarkUpdate({ rag_mode: 'rag_interno', publicado: false }, PUBLICO_RAG);

    expect(result).toEqual({ ok: true, values: { rag_mode: 'rag_interno', publicado: false } });
  });

  it('rejects an internal document that stays public', () => {
    const result = resolveMarkUpdate({ rag_mode: 'rag_interno' }, PUBLICO_RAG);

    expect(result).toEqual({
      ok: false,
      error: 'Un documento de sólo RAG (interno) no puede ser público.',
    });
  });

  it('rejects re-publishing an internal document', () => {
    const result = resolveMarkUpdate({ publicado: true }, INTERNO);

    expect(result.ok).toBe(false);
  });

  it('rejects an unknown destination', () => {
    const result = resolveMarkUpdate({ rag_mode: 'todo' }, PUBLICO_RAG);

    expect(result.ok).toBe(false);
  });

  it('rejects a non boolean publicado', () => {
    const result = resolveMarkUpdate({ publicado: 'true' }, PUBLICO_RAG);

    expect(result).toEqual({ ok: false, error: '`publicado` debe ser booleano.' });
  });

  it('rejects an empty request instead of writing nothing', () => {
    const result = resolveMarkUpdate({}, PUBLICO_RAG);

    expect(result).toEqual({
      ok: false,
      error: 'Nada para actualizar: mandá rag_mode y/o publicado.',
    });
  });

  it('rejects a non object body', () => {
    expect(resolveMarkUpdate(null, PUBLICO_RAG).ok).toBe(false);
    expect(resolveMarkUpdate('rag', PUBLICO_RAG).ok).toBe(false);
    expect(resolveMarkUpdate([], PUBLICO_RAG).ok).toBe(false);
  });
});

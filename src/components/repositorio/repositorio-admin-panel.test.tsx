import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import RepositorioAdminPanel from './repositorio-admin-panel';
import type { RepoFile, RepositorioCategoria } from '@/lib/repositorio';

const CATEGORIAS: RepositorioCategoria[] = [
  { slug: 'informes', label: 'Informes', orden: 10, activo: true },
  { slug: 'salud', label: 'Salud', orden: 90, activo: true },
];

function makeFile(overrides: Partial<RepoFile> = {}): RepoFile {
  return {
    id: 'file-1',
    nombre_archivo: 'informe.pdf',
    descripcion: null,
    categoria: 'informes',
    tipo_documento: 'pdf',
    tamano_bytes: 1024,
    url_storage: 'https://example.test/informe.pdf',
    fecha_subida: '2026-11-11T00:00:00.000Z',
    notas: null,
    processed: true,
    total_chunks: 12,
    rag_mode: 'rag',
    publicado: true,
    rag_status: 'indexado',
    rag_error: null,
    ...overrides,
  };
}

function okResponse(file: Partial<RepoFile> = {}) {
  return new Response(JSON.stringify({ success: true, file }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('RepositorioAdminPanel', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn(async () => okResponse({ rag_mode: 'rag_interno', publicado: false }));
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('shows the destination and the indexation state of every document', () => {
    render(
      <RepositorioAdminPanel
        initialFiles={[
          makeFile(),
          makeFile({ id: 'file-2', nombre_archivo: 'planilla.xlsx', rag_mode: 'descarga', rag_status: 'pendiente', processed: false, total_chunks: 0 }),
        ]}
        categorias={CATEGORIAS}
      />
    );

    expect(screen.getByLabelText('Destino de informe.pdf')).toHaveValue('rag');
    expect(screen.getByLabelText('Destino de planilla.xlsx')).toHaveValue('descarga');
    expect(screen.getByText('No indexado (a propósito)')).toBeInTheDocument();
    expect(screen.getByText('Indexado')).toBeInTheDocument();
  });

  it('sends rag_interno together with publicado=false so the database constraint is never hit', async () => {
    render(<RepositorioAdminPanel initialFiles={[makeFile()]} categorias={CATEGORIAS} />);

    fireEvent.change(screen.getByLabelText('Destino de informe.pdf'), {
      target: { value: 'rag_interno' },
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/admin/repositorio');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(String(init.body))).toEqual({
      id: 'file-1',
      rag_mode: 'rag_interno',
      publicado: false,
    });
  });

  it('republishes a document that leaves the internal destination', async () => {
    fetchMock.mockImplementation(async () => okResponse({ rag_mode: 'rag', publicado: true }));
    render(
      <RepositorioAdminPanel
        initialFiles={[makeFile({ rag_mode: 'rag_interno', publicado: false })]}
        categorias={CATEGORIAS}
      />
    );

    fireEvent.change(screen.getByLabelText('Destino de informe.pdf'), {
      target: { value: 'rag' },
    });

    const body = JSON.parse(String(fetchMock.mock.calls[0][1].body));
    expect(body).toEqual({ id: 'file-1', rag_mode: 'rag', publicado: true });
  });

  it('keeps the row unchanged and surfaces the error when the API rejects the change', async () => {
    fetchMock.mockImplementation(
      async () =>
        new Response(JSON.stringify({ error: 'Un documento de sólo RAG (interno) no puede ser público.' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        })
    );

    render(<RepositorioAdminPanel initialFiles={[makeFile()]} categorias={CATEGORIAS} />);

    fireEvent.change(screen.getByLabelText('Destino de informe.pdf'), {
      target: { value: 'rag_interno' },
    });

    const error = await screen.findByText('Un documento de sólo RAG (interno) no puede ser público.');
    expect(error).toBeInTheDocument();
    expect(screen.getByLabelText('Destino de informe.pdf')).toHaveValue('rag');
  });

  it('filters the table by destination without losing the other rows from the state', () => {
    render(
      <RepositorioAdminPanel
        initialFiles={[
          makeFile(),
          makeFile({ id: 'file-2', nombre_archivo: 'planilla.xlsx', rag_mode: 'descarga', processed: false, rag_status: 'pendiente', total_chunks: 0 }),
        ]}
        categorias={CATEGORIAS}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Descarga' }));

    const table = screen.getByRole('table');
    expect(within(table).getByText('planilla.xlsx')).toBeInTheDocument();
    expect(within(table).queryByText('informe.pdf')).not.toBeInTheDocument();
  });
});

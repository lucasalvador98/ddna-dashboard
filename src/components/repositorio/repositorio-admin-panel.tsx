'use client';

import { useMemo, useState } from 'react';
import { CheckCircle, XCircle, ExternalLink, Loader2 } from 'lucide-react';
import clsx from 'clsx';
import {
  RAG_MODES,
  RAG_MODE_LABELS,
  RAG_STATUS_LABELS,
  categoryStyle,
  formatBytes,
  formatDate,
  type RagMode,
  type RepoFile,
  type RepositorioCategoria,
} from '@/lib/repositorio';
import { RepoUploadZone } from './repo-upload-zone';
import { dashboardPath } from '@/lib/app-path';
interface Props {
  initialFiles: RepoFile[];
  categorias: RepositorioCategoria[];
}

type Filtro = RagMode | 'todos';

const FILTROS: { value: Filtro; label: string }[] = [
  { value: 'todos', label: 'Todos' },
  ...RAG_MODES.map(mode => ({ value: mode.value as Filtro, label: mode.shortLabel })),
];

function statusBadge(file: RepoFile) {
  if (file.rag_mode === 'descarga') {
    return { label: 'No indexado (a propósito)', tone: 'gray' as const };
  }
  if (file.rag_status === 'indexado') return { label: RAG_STATUS_LABELS.indexado, tone: 'green' as const };
  if (file.rag_status === 'procesando') return { label: RAG_STATUS_LABELS.procesando, tone: 'amber' as const };
  if (file.rag_status === 'error') return { label: RAG_STATUS_LABELS.error, tone: 'red' as const };
  return { label: RAG_STATUS_LABELS.pendiente, tone: 'amber' as const };
}

const TONES = {
  green: 'bg-emerald-50 text-emerald-700',
  amber: 'bg-amber-50 text-amber-700',
  red: 'bg-red-50 text-red-700',
  gray: 'bg-slate-100 text-slate-600',
};

export default function RepositorioAdminPanel({ initialFiles, categorias }: Props) {
  const [files, setFiles] = useState<RepoFile[]>(initialFiles);
  const [filtro, setFiltro] = useState<Filtro>('todos');
  const [busqueda, setBusqueda] = useState('');
  const [savingId, setSavingId] = useState<string | null>(null);
  const [flash, setFlash] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const visibles = useMemo(() => {
    const term = busqueda.trim().toLowerCase();
    return files.filter(file => {
      if (filtro !== 'todos' && file.rag_mode !== filtro) return false;
      if (!term) return true;
      return (
        file.nombre_archivo.toLowerCase().includes(term) ||
        (file.descripcion ?? '').toLowerCase().includes(term) ||
        file.categoria.toLowerCase().includes(term)
      );
    });
  }, [files, filtro, busqueda]);

  const conteos = useMemo(
    () => ({
      total: files.length,
      rag: files.filter(f => f.rag_mode === 'rag').length,
      descarga: files.filter(f => f.rag_mode === 'descarga').length,
      interno: files.filter(f => f.rag_mode === 'rag_interno').length,
    }),
    [files]
  );

  async function guardar(id: string, patch: { rag_mode?: RagMode; publicado?: boolean }) {
    setSavingId(id);
    setFlash(null);
    try {
      const response = await fetch(dashboardPath('/api/admin/repositorio'), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, ...patch }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        file?: Partial<RepoFile>;
      };

      if (!response.ok) {
        setFlash({ type: 'err', text: payload.error ?? 'No se pudo guardar el cambio.' });
        return;
      }

      setFiles(prev => prev.map(file => (file.id === id ? { ...file, ...payload.file } : file)));
    } catch {
      setFlash({ type: 'err', text: 'No se pudo guardar el cambio.' });
    } finally {
      setSavingId(null);
    }
  }

  function cambiarDestino(file: RepoFile, ragMode: RagMode) {
    // `rag_interno` y público son incompatibles: se mandan juntos para no
    // depender de que la base rechace el pedido.
    const patch: { rag_mode: RagMode; publicado?: boolean } = { rag_mode: ragMode };
    if (ragMode === 'rag_interno') patch.publicado = false;
    if (file.rag_mode === 'rag_interno' && ragMode !== 'rag_interno') patch.publicado = true;
    void guardar(file.id, patch);
  }

  return (
    <div className="space-y-4">
      {flash && (
        <div
          className={clsx(
            'flex items-center gap-2 px-4 py-3 rounded-xl text-sm border',
            flash.type === 'ok'
              ? 'bg-green-50 text-green-700 border-green-200'
              : 'bg-red-50 text-red-700 border-red-200'
          )}
        >
          {flash.type === 'ok' ? (
            <CheckCircle className="w-4 h-4 flex-shrink-0" />
          ) : (
            <XCircle className="w-4 h-4 flex-shrink-0" />
          )}
          {flash.text}
        </div>
      )}

      <RepoUploadZone
        categorias={categorias}
        onUploaded={file => {
          if (!file) return;
          setFiles(prev => [file, ...prev]);
          setFlash({ type: 'ok', text: `Subido: ${file.nombre_archivo}` });
        }}
      />

      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm">
        <div className="p-6 border-b border-gray-100">
          <h2 className="font-display text-lg text-navy">Documentos del repositorio</h2>
          <p className="text-sm text-gray-500 mt-1">
            {conteos.total} documentos · {conteos.rag} al RAG · {conteos.descarga} sólo descarga ·{' '}
            {conteos.interno} internos
          </p>

          <div className="flex flex-wrap items-center gap-2 mt-4">
            {FILTROS.map(opcion => (
              <button
                key={opcion.value}
                type="button"
                onClick={() => setFiltro(opcion.value)}
                className={clsx(
                  'px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors',
                  filtro === opcion.value
                    ? 'bg-navy text-white border-navy'
                    : 'bg-white text-gray-600 border-gray-200 hover:border-gray-300'
                )}
              >
                {opcion.label}
              </button>
            ))}
            <input
              type="search"
              value={busqueda}
              onChange={event => setBusqueda(event.target.value)}
              placeholder="Buscar por nombre, descripción o categoría"
              className="ml-auto px-3 py-1.5 rounded-lg text-xs border border-gray-200 w-72 focus:outline-none focus:ring-2 focus:ring-navy/20"
              aria-label="Buscar documento"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-gray-500 border-b border-gray-100">
                <th className="px-6 py-3 font-medium">Documento</th>
                <th className="px-3 py-3 font-medium">Categoría</th>
                <th className="px-3 py-3 font-medium">Destino</th>
                <th className="px-3 py-3 font-medium">Público</th>
                <th className="px-3 py-3 font-medium">Estado RAG</th>
                <th className="px-3 py-3 font-medium">Chunks</th>
                <th className="px-3 py-3 font-medium">Subido</th>
                <th className="px-6 py-3 font-medium sr-only">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {visibles.map(file => {
                const catStyle = categoryStyle(file.categoria);
                const status = statusBadge(file);
                const isSaving = savingId === file.id;

                return (
                  <tr key={file.id} className="border-b border-gray-50 last:border-0 hover:bg-gray-50/60">
                    <td className="px-6 py-3">
                      <p className="font-medium text-navy">{file.nombre_archivo}</p>
                      {file.descripcion && (
                        <p className="text-xs text-gray-500 line-clamp-1">{file.descripcion}</p>
                      )}
                      <p className="text-xs text-gray-400">{formatBytes(file.tamano_bytes)}</p>
                    </td>
                    <td className="px-3 py-3">
                      <span
                        className={clsx(
                          'inline-block px-2 py-0.5 rounded-md text-xs font-medium ring-1',
                          catStyle.bg,
                          catStyle.text,
                          catStyle.ring
                        )}
                      >
                        {file.categoria}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <label className="sr-only" htmlFor={`destino-${file.id}`}>
                        Destino de {file.nombre_archivo}
                      </label>
                      <select
                        id={`destino-${file.id}`}
                        value={file.rag_mode}
                        disabled={isSaving}
                        onChange={event => cambiarDestino(file, event.target.value as RagMode)}
                        className="px-2 py-1.5 rounded-lg text-xs border border-gray-200 bg-white focus:outline-none focus:ring-2 focus:ring-navy/20 disabled:opacity-50"
                      >
                        {RAG_MODES.map(mode => (
                          <option key={mode.value} value={mode.value}>
                            {RAG_MODE_LABELS[mode.value]}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-3 py-3">
                      <label className="inline-flex items-center gap-2 text-xs text-gray-600">
                        <input
                          type="checkbox"
                          checked={file.publicado}
                          disabled={isSaving || file.rag_mode === 'rag_interno'}
                          onChange={event => void guardar(file.id, { publicado: event.target.checked })}
                          className="rounded border-gray-300"
                        />
                        {file.publicado ? 'Visible' : 'Oculto'}
                      </label>
                    </td>
                    <td className="px-3 py-3">
                      <span
                        className={clsx(
                          'inline-block px-2 py-0.5 rounded-md text-xs font-medium',
                          TONES[status.tone]
                        )}
                        title={file.rag_error ?? undefined}
                      >
                        {status.label}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-xs text-gray-600 tabular-nums">
                      {file.rag_mode === 'descarga' ? '—' : file.total_chunks}
                    </td>
                    <td className="px-3 py-3 text-xs text-gray-500">{formatDate(file.fecha_subida)}</td>
                    <td className="px-6 py-3 text-right">
                      {isSaving ? (
                        <Loader2 className="w-4 h-4 animate-spin text-gray-400 inline" />
                      ) : (
                        file.url_storage && (
                          <a
                            href={file.url_storage}
                            target="_blank"
                            rel="noreferrer"
                            className="text-gray-400 hover:text-navy inline-flex"
                            aria-label={`Abrir ${file.nombre_archivo}`}
                          >
                            <ExternalLink className="w-4 h-4" />
                          </a>
                        )
                      )}
                    </td>
                  </tr>
                );
              })}

              {visibles.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-6 py-10 text-center text-sm text-gray-500">
                    No hay documentos que coincidan con el filtro.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

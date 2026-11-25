export type FileCategory =
  | 'encuestas'
  | 'inversion'
  | 'consumos'
  | 'medios'
  | 'proteccion'
  | 'informes';

export type FileType = 'pdf' | 'xlsx' | 'docx';

/**
 * Destino de un documento del repositorio.
 *
 * - `rag`: se publica en /repositorio y alimenta el chat RAG.
 * - `descarga`: se publica, pero no se indexa.
 * - `rag_interno`: alimenta el chat RAG pero NO se publica.
 */
export type RagMode = 'rag' | 'descarga' | 'rag_interno';

/** Estado técnico de indexación. Lo escribe el pipeline, nunca el admin. */
export type RagStatus = 'pendiente' | 'procesando' | 'indexado' | 'error';

export interface RepoFile {
  id: string;
  nombre_archivo: string;
  descripcion: string | null;
  categoria: string;
  tipo_documento: string;
  tamano_bytes: number | null;
  url_storage: string | null;
  fecha_subida: string;
  notas: string | null;
  /** Derivado en la base: `rag_status = 'indexado'`. No se escribe. */
  processed: boolean;
  total_chunks: number;
  rag_mode: RagMode;
  publicado: boolean;
  rag_status: RagStatus;
  rag_error: string | null;
}

export const RAG_MODES: {
  value: RagMode;
  label: string;
  shortLabel: string;
  description: string;
}[] = [
  {
    value: 'rag',
    label: 'RAG + descarga pública',
    shortLabel: 'RAG',
    description: 'Se indexa para el chat y se publica en el repositorio.',
  },
  {
    value: 'descarga',
    label: 'Sólo descarga pública',
    shortLabel: 'Descarga',
    description: 'Se publica en el repositorio pero no se indexa para el chat.',
  },
  {
    value: 'rag_interno',
    label: 'Sólo RAG (interno)',
    shortLabel: 'Interno',
    description: 'Alimenta el chat pero no aparece en el repositorio público.',
  },
];

export const RAG_MODE_LABELS: Record<RagMode, string> = Object.fromEntries(
  RAG_MODES.map(m => [m.value, m.label]),
) as Record<RagMode, string>;

export const RAG_STATUS_LABELS: Record<RagStatus, string> = {
  pendiente: 'Pendiente',
  procesando: 'Procesando',
  indexado: 'Indexado',
  error: 'Error',
};

export function isRagMode(value: unknown): value is RagMode {
  return value === 'rag' || value === 'descarga' || value === 'rag_interno';
}

export interface ProcessResult {
  id: string;
  nombre: string;
  status: 'pending' | 'processing' | 'done' | 'error' | 'skipped';
  chunks?: number;
  error?: string;
}

export const CATEGORIES: { value: FileCategory; label: string }[] = [
  { value: 'encuestas', label: 'Encuestas' },
  { value: 'inversion', label: 'Inversión' },
  { value: 'consumos', label: 'Consumos' },
  { value: 'medios', label: 'Medios' },
  { value: 'proteccion', label: 'Protección' },
  { value: 'informes', label: 'Informes' },
];

export const CATEGORY_LABELS: Record<string, string> = Object.fromEntries(
  CATEGORIES.map(c => [c.value, c.label]),
);

export interface RepositorioCategoria {
  slug: string;
  label: string;
  orden: number;
  activo: boolean;
}

export const CATEGORY_COLORS: Record<string, { bg: string; text: string; ring: string }> = {
  encuestas: { bg: 'bg-blue-50', text: 'text-blue-700', ring: 'ring-blue-200' },
  inversion: { bg: 'bg-orange-50', text: 'text-orange-700', ring: 'ring-orange-200' },
  proteccion: { bg: 'bg-red-50', text: 'text-red-700', ring: 'ring-red-200' },
  consumos: { bg: 'bg-purple-50', text: 'text-purple-700', ring: 'ring-purple-200' },
  medios: { bg: 'bg-slate-50', text: 'text-slate-700', ring: 'ring-slate-200' },
  informes: { bg: 'bg-emerald-50', text: 'text-emerald-700', ring: 'ring-emerald-200' },
};

export const FILE_TYPE_COLORS: Record<string, { bg: string; text: string; label: string }> = {
  pdf: { bg: 'bg-red-50', text: 'text-red-600', label: 'PDF' },
  xlsx: { bg: 'bg-emerald-50', text: 'text-emerald-600', label: 'XLSX' },
  docx: { bg: 'bg-blue-50', text: 'text-blue-600', label: 'DOCX' },
};

/**
 * Estilo de una categoría, con fallback neutro.
 *
 * Las categorías viven en la base (`repositorio_categorias`), así que una
 * categoría nueva no tiene por qué estar en este mapa. Antes de esto, un slug
 * desconocido devolvía `undefined` y rompía el render de la fila.
 */
export function categoryStyle(slug: string): { bg: string; text: string; ring: string } {
  return CATEGORY_COLORS[slug] ?? { bg: 'bg-slate-50', text: 'text-slate-700', ring: 'ring-slate-200' };
}

export function formatBytes(bytes: number | null | undefined): string {
  if (!bytes) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleDateString('es-AR', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleString('es-AR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getFileType(tipo: string): FileType {
  const t = tipo.toLowerCase();
  if (t === 'pdf') return 'pdf';
  if (t === 'xlsx' || t === 'xls') return 'xlsx';
  return 'docx';
}

export function getStatus(file: RepoFile): {
  label: string;
  color: 'green' | 'amber' | 'gray' | 'red';
  icon: 'check' | 'clock' | 'minus' | 'alert';
} {
  // Un documento de sólo descarga no participa del RAG: mostrar "pendiente"
  // sería una mentira sobre un estado que nunca va a llegar.
  if (file.rag_mode === 'descarga') {
    return { label: 'Sólo descarga', color: 'gray', icon: 'minus' };
  }
  if (file.rag_status === 'indexado') {
    return { label: `${file.total_chunks} chunks`, color: 'green', icon: 'check' };
  }
  if (file.rag_status === 'error') {
    return { label: 'Error de indexación', color: 'red', icon: 'alert' };
  }
  if (file.rag_status === 'procesando') {
    return { label: 'Procesando', color: 'amber', icon: 'clock' };
  }
  if (file.url_storage) {
    return { label: 'Pendiente', color: 'amber', icon: 'clock' };
  }
  return { label: 'Sin storage', color: 'gray', icon: 'minus' };
}

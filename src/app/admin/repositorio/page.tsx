import { createClient } from '@supabase/supabase-js';
import { Suspense } from 'react';
import { PageLoading } from '@/components/page-loading';
import { SupabaseUnavailable } from '@/components/supabase-unavailable';
import { hasAdminSupabaseConfig } from '@/lib/runtime-config';
import RepositorioAdminPanel from '@/components/repositorio/repositorio-admin-panel';
import type { RepoFile, RepositorioCategoria } from '@/lib/repositorio';

export const metadata = {
  title: 'Repositorio documental · Administración',
  description:
    'Todos los documentos del repositorio con su destino: RAG, sólo descarga pública o sólo RAG interno.',
};

const FILE_COLUMNS = [
  'id',
  'nombre_archivo',
  'descripcion',
  'categoria',
  'tipo_documento',
  'tamano_bytes',
  'url_storage',
  'fecha_subida',
  'notas',
  'processed',
  'total_chunks',
  'rag_mode',
  'publicado',
  'rag_status',
  'rag_error',
].join(', ');

async function RepositorioAdminContent() {
  if (!hasAdminSupabaseConfig()) {
    return <SupabaseUnavailable />;
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );

  const [filesResult, categoriasResult] = await Promise.all([
    supabase
      .from('repositorio')
      .select(FILE_COLUMNS)
      .order('fecha_subida', { ascending: false })
      .order('nombre_archivo', { ascending: true }),
    supabase
      .from('repositorio_categorias')
      .select('slug, label, orden, activo')
      .eq('activo', true)
      .order('orden', { ascending: true }),
  ]);

  if (filesResult.error) throw filesResult.error;
  if (categoriasResult.error) throw categoriasResult.error;

  return (
    <RepositorioAdminPanel
      initialFiles={(filesResult.data ?? []) as unknown as RepoFile[]}
      categorias={(categoriasResult.data ?? []) as RepositorioCategoria[]}
    />
  );
}

export default function RepositorioAdminPage() {
  return (
    <Suspense fallback={<PageLoading />}>
      <RepositorioAdminContent />
    </Suspense>
  );
}

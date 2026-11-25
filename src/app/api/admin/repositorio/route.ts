import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { checkAdminAuth } from '@/lib/auth-guard';
import { resolveMarkUpdate } from '@/lib/repositorio-admin';
import type { RagMode } from '@/lib/repositorio';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

function getAdminClient() {
  return createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

/**
 * PATCH /api/admin/repositorio
 *
 * Cambia el destino (`rag_mode`) y/o la visibilidad (`publicado`) de un
 * documento del repositorio. La marca es lo único que el admin escribe: el
 * estado técnico (`rag_status`) lo maneja el pipeline.
 *
 * Body: { id: string, rag_mode?: RagMode, publicado?: boolean }
 */
export async function PATCH(request: Request) {
  const guard = await checkAdminAuth();
  if (!guard.authorized) return guard.response!;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'JSON inválido.' }, { status: 400 });
  }

  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return NextResponse.json({ error: 'El cuerpo del pedido debe ser un objeto.' }, { status: 400 });
  }

  const { id, ...mark } = body as Record<string, unknown>;

  if (typeof id !== 'string' || id.trim() === '') {
    return NextResponse.json({ error: 'Falta el `id` del documento.' }, { status: 400 });
  }

  const supabase = getAdminClient();

  const { data: current, error: readError } = await supabase
    .from('repositorio')
    .select('id, rag_mode, publicado')
    .eq('id', id)
    .single();

  if (readError || !current) {
    return NextResponse.json({ error: 'Documento no encontrado.' }, { status: 404 });
  }

  const resolved = resolveMarkUpdate(mark, {
    rag_mode: current.rag_mode as RagMode,
    publicado: Boolean(current.publicado),
  });

  if (!resolved.ok) {
    return NextResponse.json({ error: resolved.error }, { status: 400 });
  }

  const { data: updated, error: updateError } = await supabase
    .from('repositorio')
    .update(resolved.values)
    .eq('id', id)
    .select('id, rag_mode, publicado, rag_status, rag_error, total_chunks')
    .single();

  if (updateError) {
    console.error('Failed to update repositorio mark:', updateError.message);
    return NextResponse.json({ error: updateError.message }, { status: 500 });
  }

  return NextResponse.json({ success: true, file: updated });
}

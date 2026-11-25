import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { processDocument } from '@/lib/rag/process-document';
import { checkAdminAuth } from '@/lib/auth-guard';
import { isRagMode, type RagMode } from '@/lib/repositorio';

// Initialize admin client with service role (for internal API only)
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

export async function POST(request: Request) {
  // Require an authenticated admin session (browser UI calls this route)
  const guard = await checkAdminAuth();
  if (!guard.authorized) return guard.response!;

  const formData = await request.formData();
  const file = formData.get('file') as File;
  const categoria = (formData.get('categoria') as string) || 'informes';
  const descripcion = (formData.get('descripcion') as string) || '';
  const notas = (formData.get('notas') as string) || '';

  const ragModeInput = formData.get('rag_mode');
  if (ragModeInput !== null && !isRagMode(ragModeInput)) {
    return NextResponse.json(
      { error: 'Destino inválido: usá rag, descarga o rag_interno.' },
      { status: 400 }
    );
  }
  const ragMode: RagMode = isRagMode(ragModeInput) ? ragModeInput : 'rag';
  // `rag_interno` es, por definición, no público (misma regla que el CHECK de
  // la base): se resuelve acá para que el insert no dependa de un rechazo.
  const publicado = ragMode !== 'rag_interno';

  if (!file) {
    return NextResponse.json({ error: 'No file provided' }, { status: 400 });
  }

  try {
    const supabase = getAdminClient();
    const fileName = file.name;
    const fileType = fileName.split('.').pop()?.toLowerCase() || '';

    // Generate unique file name
    const timestamp = Date.now();
    const cleanName = fileName.replace(/[^a-zA-Z0-9.-]/g, '_');
    const storagePath = `${categoria}/${timestamp}-${cleanName}`;

    // Convert file to buffer
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // Upload to Storage
    const { data: uploadData, error: uploadError } = await supabase.storage
      .from('ddna-repositorio')
      .upload(storagePath, buffer, {
        contentType: getContentType(fileType),
        upsert: false,
      });

    if (uploadError) {
      console.error('Upload error:', uploadError);
      return NextResponse.json({ error: uploadError.message }, { status: 500 });
    }

    // Get public URL
    const { data: urlData } = supabase.storage.from('ddna-repositorio').getPublicUrl(storagePath);

    const publicUrl = urlData.publicUrl;

    // Extract file type
    const tipoDocumento = getTipoDocumento(fileType);

    // Save metadata to database
    const { data: metaData, error: metaError } = await supabase
      .from('repositorio')
      .insert({
        nombre_archivo: fileName,
        descripcion: descripcion,
        categoria: categoria,
        tipo_documento: tipoDocumento,
        tamano_bytes: file.size,
        url_storage: publicUrl,
        notas: notas,
        rag_mode: ragMode,
        publicado: publicado,
      })
      .select()
      .single();

    if (metaError) {
      console.error('Metadata error:', metaError);
      return NextResponse.json({ error: metaError.message }, { status: 500 });
    }

    // Un documento de sólo descarga no se indexa: no tiene sentido disparar el
    // pipeline para que lo descarte en el primer paso.
    const repositorioId = metaData.id;
    if (ragMode !== 'descarga') {
      // Trigger async processing in background (don't await)
      // processDocument reports failures as values, not by throwing, so the
      // result must be consumed or the failure would be silent.
      processDocument(supabase, repositorioId)
        .then(result => {
          if (!result.success) {
            console.error(
              `Background processing failed for ${repositorioId}: ${result.error ?? 'unknown error'}`
            );
          }
        })
        .catch(err => console.error('Background processing threw:', err));
    }

    return NextResponse.json({
      success: true,
      file: metaData,
      url: publicUrl,
    });
  } catch (err) {
    console.error('Error:', err);
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}

function getContentType(ext: string): string {
  const types: Record<string, string> = {
    pdf: 'application/pdf',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    xls: 'application/vnd.ms-excel',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    doc: 'application/msword',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
  };
  return types[ext] || 'application/octet-stream';
}

function getTipoDocumento(ext: string): string {
  const tipos: Record<string, string> = {
    pdf: 'pdf',
    xlsx: 'xlsx',
    xls: 'xlsx',
    docx: 'docx',
    doc: 'docx',
  };
  return tipos[ext] || 'docx';
}

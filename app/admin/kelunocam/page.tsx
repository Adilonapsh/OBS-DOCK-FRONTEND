import type { Metadata } from 'next';
import { createClient } from '@/utils/supabase/server';
import { requirePermission } from '@/lib/auth/server';
import { PERMISSIONS } from '@/lib/auth';
import {
  KELUNOCAM_UPDATE_ROW_ID,
  type KelunocamUpdateRow,
} from '@/lib/kelunocamUpdate';
import KelunocamUpdateClient from './KelunocamUpdateClient';

export const metadata: Metadata = { title: 'KelunoCam Update' };

// Manifest bisa berubah kapan saja dari panel admin, jangan di-cache.
export const dynamic = 'force-dynamic';

export default async function AdminKelunocamPage() {
  const context = await requirePermission(PERMISSIONS.ADMIN_ACCESS, {
    next: '/admin/kelunocam',
  });

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('kelunocam_update')
    .select('*')
    .eq('id', KELUNOCAM_UPDATE_ROW_ID)
    .maybeSingle();

  return (
    <KelunocamUpdateClient
      user={context.user}
      initialRow={(data as KelunocamUpdateRow | null) ?? null}
      initialError={error ? error.message : null}
    />
  );
}

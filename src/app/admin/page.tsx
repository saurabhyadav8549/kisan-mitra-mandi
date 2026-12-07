import AdminDashboardClient from '@/components/admin/AdminDashboardClient';
import { verifyAdminSession } from '@/lib/adminAuth';
import { getAdminDashboardData } from '@/actions/adminActions';

export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  const isAuthed = await verifyAdminSession();
  const initialRes = isAuthed ? await getAdminDashboardData() : null;

  return (
    <AdminDashboardClient
      initialAuthed={isAuthed}
      initialData={initialRes?.ok && initialRes.data ? initialRes.data : null}
    />
  );
}

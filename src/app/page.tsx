import KisanAppClient from '@/components/farmer/KisanAppClient';
import { getActiveVarietiesWithDiagnostics } from '@/actions/farmerActions';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const { varieties, diagnosticError } = await getActiveVarietiesWithDiagnostics();
  return (
    <>
      {diagnosticError && (
        <div className="bg-rose-600 px-4 py-2.5 text-center text-xs font-bold text-white">
          Supabase Error: {diagnosticError}
        </div>
      )}
      <KisanAppClient initialVarieties={varieties} />
    </>
  );
}

import KisanAppClient from '@/components/farmer/KisanAppClient';
import { getActiveVarieties } from '@/actions/farmerActions';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const varieties = await getActiveVarieties();
  return <KisanAppClient initialVarieties={varieties} />;
}

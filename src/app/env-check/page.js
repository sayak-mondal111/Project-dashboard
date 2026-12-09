import EnvCheckClient from '@/components/EnvCheckClient';
import { getHealthReport } from '@/lib/health';
import { getServerSession } from '@/lib/session';

export const dynamic = 'force-dynamic';

export default async function EnvCheckPage() {
  const [initialHealth, session] = await Promise.all([
    getHealthReport(),
    getServerSession(),
  ]);
  return <EnvCheckClient initialHealth={initialHealth} user={session} />;
}

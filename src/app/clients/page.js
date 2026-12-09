import { listAllClients } from '@/app/api/clients/route';
import ClientsClient from '@/components/ClientsClient';
import { getDbConfig } from '@/lib/db';
import { getServerSession } from '@/lib/session';

export const dynamic = 'force-dynamic';

export default async function ClientsPage() {
  const [clients, session] = await Promise.all([
    listAllClients(),
    getServerSession(),
  ]);

  return (
    <ClientsClient
      user={session}
      initialClients={clients}
      dbConnected={getDbConfig().configured}
    />
  );
}

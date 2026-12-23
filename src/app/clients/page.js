import { listAllClients } from '@/app/api/clients/route';
import ClientsClient from '@/components/ClientsClient';
import { getDbConfig } from '@/lib/db';
import { getServerSession } from '@/lib/session';

export const dynamic = 'force-dynamic';

export default async function ClientsPage() {
  const session = await getServerSession();
  const clients = await listAllClients(
    session?.userId || null,
    [session?.gmailAddress, session?.email]
  );

  return (
    <ClientsClient
      user={session}
      initialClients={clients}
      dbConnected={getDbConfig().configured}
    />
  );
}

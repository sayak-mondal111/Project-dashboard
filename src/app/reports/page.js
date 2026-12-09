import { listAllClients } from '@/app/api/clients/route';
import { listAllProjects } from '@/app/api/projects/route';
import { listAllTasks } from '@/app/api/tasks/route';
import ReportsClient from '@/components/ReportsClient';
import { getDbConfig } from '@/lib/db';
import { getServerSession } from '@/lib/session';
import { listWorkItems } from '@/lib/work-items';

export const dynamic = 'force-dynamic';

export default async function ReportsPage() {
  const session = await getServerSession();
  const [projects, clients, tasks, workItems] = await Promise.all([
    listAllProjects(),
    listAllClients(),
    listAllTasks(),
    listWorkItems(session?.gmailAddress || session?.email),
  ]);

  return (
    <ReportsClient
      user={session}
      projects={projects}
      clients={clients}
      tasks={tasks}
      workItems={workItems}
      dbConnected={getDbConfig().configured}
    />
  );
}

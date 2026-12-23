import { listAllProjects } from '@/app/api/projects/route';
import { listAllTasks } from '@/app/api/tasks/route';
import TasksClient from '@/components/TasksClient';
import { getDbConfig } from '@/lib/db';
import { getServerSession } from '@/lib/session';

export const dynamic = 'force-dynamic';

export default async function TasksPage() {
  const session = await getServerSession();
  const userId = session?.userId || null;

  const [tasks, projects] = await Promise.all([
    listAllTasks(userId),
    listAllProjects(userId),
  ]);

  return (
    <TasksClient
      user={session}
      initialTasks={tasks}
      projects={projects}
      dbConnected={getDbConfig().configured}
    />
  );
}

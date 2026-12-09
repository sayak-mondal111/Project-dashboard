import { listAllProjects } from '@/app/api/projects/route';
import { listAllTasks } from '@/app/api/tasks/route';
import TasksClient from '@/components/TasksClient';
import { getDbConfig } from '@/lib/db';
import { getServerSession } from '@/lib/session';

export const dynamic = 'force-dynamic';

export default async function TasksPage() {
  const [tasks, projects, session] = await Promise.all([
    listAllTasks(),
    listAllProjects(),
    getServerSession(),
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

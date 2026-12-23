import { listAllProjects } from '@/app/api/projects/route';
import { listAllTasks } from '@/app/api/tasks/route';
import ProjectCompareClient from '@/components/ProjectCompareClient';
import { getDbConfig } from '@/lib/db';
import { getServerSession } from '@/lib/session';
import { listWorkItems } from '@/lib/work-items';

export const dynamic = 'force-dynamic';

export default async function ProjectComparePage() {
  const session = await getServerSession();
  const userId = session?.userId || null;
  const [projects, tasks, workItems] = await Promise.all([
    listAllProjects(userId),
    listAllTasks(userId),
    listWorkItems(session?.gmailAddress || session?.email),
  ]);

  return (
    <ProjectCompareClient
      user={session}
      projects={projects}
      tasks={tasks}
      workItems={workItems}
      dbConnected={getDbConfig().configured}
    />
  );
}

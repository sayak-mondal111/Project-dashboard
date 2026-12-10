import { listAllProjects } from '@/app/api/projects/route';
import ProjectsClient from '@/components/ProjectsClient';
import { getDbConfig } from '@/lib/db';
import { getServerSession } from '@/lib/session';

export const dynamic = 'force-dynamic';

export default async function ProjectsPage() {
  const session = await getServerSession();
  const projects = await listAllProjects(session?.userId || null);

  return (
    <ProjectsClient
      user={session}
      initialProjects={projects}
      dbConnected={getDbConfig().configured}
    />
  );
}

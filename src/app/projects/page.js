import { listAllProjects } from '@/app/api/projects/route';
import ProjectsClient from '@/components/ProjectsClient';
import { getDbConfig } from '@/lib/db';
import { getServerSession } from '@/lib/session';

export const dynamic = 'force-dynamic';

export default async function ProjectsPage() {
  const [projects, session] = await Promise.all([
    listAllProjects(),
    getServerSession(),
  ]);

  return (
    <ProjectsClient
      user={session}
      initialProjects={projects}
      dbConnected={getDbConfig().configured}
    />
  );
}

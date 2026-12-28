import type { Metadata } from "next";
import { getProjectsPaginated, getProjectsByMemberPaginated } from "@/lib/db/projects";

export const metadata: Metadata = { title: "Projects" };
import { getClients, getClientsByMember } from "@/lib/db/clients";
import {
  getTaskCountsByProject,
  getTaskCountsByProjectFiltered,
} from "@/lib/db/tasks";
import { getRequestSession } from "@/lib/db/session";
import ProjectsClient from "./ProjectsClient";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 5;

export default async function ProjectsPage() {
  const { user, member } = await getRequestSession();
  const isAdmin = member?.user_role === 'admin';
  const memberId = member?.id ?? '';
  const hasMember = Boolean(member);

  const projectsResult = !hasMember
    ? { data: [], total: 0 }
    : isAdmin
      ? await getProjectsPaginated(0, PAGE_SIZE).catch((error) => {
          console.error('Unable to load projects:', error);
          return { data: [], total: 0 };
        })
      : await getProjectsByMemberPaginated(memberId, 0, PAGE_SIZE).catch((error) => {
          console.error('Unable to load projects:', error);
          return { data: [], total: 0 };
        });

  const projects = projectsResult.data;
  const totalProjects = projectsResult.total;
       
  // For task counts: admin gets all, member gets only their projects
  const projectIds = projects.map((p) => p.id);
  const [clients, taskCounts] = await Promise.all([
    !hasMember
      ? Promise.resolve([])
      : isAdmin
        ? getClients().catch((error) => {
            console.error('Unable to load project clients:', error);
            return [];
          })
        : getClientsByMember(memberId).catch((error) => {
            console.error('Unable to load project clients:', error);
            return [];
          }),
    !hasMember
      ? Promise.resolve({})
      : isAdmin
        ? getTaskCountsByProject().catch((error) => {
            console.error('Unable to load project task counts:', error);
            return {};
          })
        : getTaskCountsByProjectFiltered(projectIds).catch((error) => {
            console.error('Unable to load project task counts:', error);
            return {};
          }),
  ]);

  return (
    <ProjectsClient
      initialProjects={projects}
      totalProjects={totalProjects}
      clients={clients}
      taskCounts={taskCounts}
      isAdmin={isAdmin}
    />
  );
}

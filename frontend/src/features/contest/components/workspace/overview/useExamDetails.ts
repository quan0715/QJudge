import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/features/auth/contexts/AuthContext";
import { getClassroom } from "@/infrastructure/api/repositories/classroom.repository";
import { getContestAnnouncements } from "@/infrastructure/api/repositories";

/** Shared cache for the exam home and the on-demand instructions panel. */
export function useExamDetails(contestId: string) {
  const { classroomId } = useParams();
  const { user } = useAuth();
  const { data: courseName } = useQuery({
    queryKey: ["examCourse", classroomId, user?.id],
    enabled: Boolean(classroomId && user?.id),
    queryFn: async () => {
      const course = classroomId && await getClassroom(classroomId);
      return course ? course.name : "";
    },
    staleTime: 60_000,
    retry: false,
  });
  const { data: announcements = [] } = useQuery({
    queryKey: ["examWorkspaceAnnouncements", contestId, user?.id],
    queryFn: () => getContestAnnouncements(contestId),
  });
  return { courseName, announcements };
}

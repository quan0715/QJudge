import { httpClient, requestJson } from "@/infrastructure/api/http.client";

interface ContestAnnouncementDto {
  id: number | string;
  title: string;
  content: string;
  created_by?: { username?: string };
  created_at: string;
  updated_at: string;
}

export const getContestAnnouncements = async (
  id: string
): Promise<ContestAnnouncementDto[]> => {
  return requestJson<ContestAnnouncementDto[]>(
    httpClient.get(`/api/v1/contests/${id}/announcements/`),
    "Failed to fetch announcements"
  );
};

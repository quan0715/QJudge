import { fetchEnvelope, EnvelopeError } from "@/infrastructure/api/envelope";
import { httpClient } from "@/infrastructure/api/http.client";
import type {
  BoundContest,
  Classroom,
  ClassroomAnnouncement,
  ClassroomDetail,
  ClassroomGradebook,
  ClassroomMyResult,
} from "@/core/entities/classroom.entity";
import {
  mapClassroomAnnouncementDto,
  mapBoundContestDto,
  mapClassroomDto,
  mapClassroomDetailDto,
  mapClassroomGradebookDto,
  mapClassroomMyResultDto,
} from "@/infrastructure/mappers/classroom.mapper";
import type {
  BoundContestDto,
  ClassroomAnnouncementDto,
  ClassroomDto,
  ClassroomDetailDto,
  ClassroomGradebookDto,
  ClassroomMyResultDto,
} from "@/infrastructure/api/dto/classroom.dto";

// ============================================================================
// Classroom Repository Implementation
// ============================================================================

export const getClassrooms = async (scope?: string): Promise<Classroom[]> => {
  const query = scope ? `?scope=${encodeURIComponent(scope)}` : "";
  const path = `/api/v1/classrooms/${query}`;
  const rows: Classroom[] = [];
  for (let page = 1; page <= 100; page += 1) {
    const url = page === 1 ? path : `${path}${query ? "&" : "?"}page=${page}`;
    const { data, meta } = await fetchEnvelope<ClassroomDto[], {
      pagination: { count: number; next: string | null; previous: string | null };
    }>(httpClient.get(url), "Failed to fetch classrooms");
    const pagination = meta.pagination;
    if (!Array.isArray(data) || !pagination || !Number.isInteger(pagination.count) ||
      pagination.count < 0 ||
      !(pagination.next === null || typeof pagination.next === "string") ||
      !(pagination.previous === null || typeof pagination.previous === "string")) {
      throw new EnvelopeError(200, [{ code: "envelope_malformed", message: "Invalid classroom list response contract" }]);
    }
    rows.push(...data.map(mapClassroomDto));
    if (pagination.next === null) return rows;
  }
  throw new Error("Classroom pagination exceeded 100 pages; refusing incomplete results");
};

export const getClassroom = async (id: string): Promise<ClassroomDetail | undefined> => {
  const res = await httpClient.get(`/api/v1/classrooms/${id}/`);
  if (res.status === 403 || res.status === 404) return undefined;
  const { data } = await fetchEnvelope<ClassroomDetailDto>(Promise.resolve(res));
  return mapClassroomDetailDto(data);
};

export const createClassroom = async (data: { name: string; description?: string }): Promise<Classroom> => {
  const { data: responseData } = await fetchEnvelope<ClassroomDto>(
    httpClient.post(`/api/v1/classrooms/`, data),
    "Failed to create classroom"
  );
  return mapClassroomDto(responseData);
};

export const updateClassroom = async (id: string, data: { name?: string; description?: string; icon?: string; cover_url?: string }): Promise<Classroom> => {
  const { data: responseData } = await fetchEnvelope<ClassroomDto>(
    httpClient.patch(`/api/v1/classrooms/${id}/`, data),
    "Failed to update classroom"
  );
  return mapClassroomDto(responseData);
};

export const deleteClassroom = async (id: string): Promise<void> => {
  await fetchEnvelope<null>(httpClient.delete(`/api/v1/classrooms/${id}/`), "Failed to delete classroom");
};

interface RegenerateInviteCodeResponse {
  invite_code: string;
}

interface AddClassroomMembersResponse {
  added: string[];
  already_exists: string[];
  not_found: string[];
}

interface UpdateMemberRoleResponse {
  detail: string;
}

export const regenerateCode = async (id: string): Promise<RegenerateInviteCodeResponse> => {
  const { data } = await fetchEnvelope<RegenerateInviteCodeResponse>(
    httpClient.post(`/api/v1/classrooms/${id}/invite-code/`),
    "Failed to regenerate code"
  );
  return data;
};

export const addMembers = async (id: string, usernames: string[]): Promise<AddClassroomMembersResponse> => {
  const { data } = await fetchEnvelope<AddClassroomMembersResponse>(
    httpClient.post(`/api/v1/classrooms/${id}/members/`, { usernames }),
    "Failed to add members"
  );
  return data;
};

export const removeMember = async (classroomId: string, userId: number): Promise<void> => {
  await fetchEnvelope<null>(
    httpClient.delete(`/api/v1/classrooms/${classroomId}/members/${userId}/`),
    "Failed to remove member"
  );
};

export const updateMemberRole = async (classroomId: string, userId: number, role: string): Promise<UpdateMemberRoleResponse> => {
  const { data } = await fetchEnvelope<UpdateMemberRoleResponse>(
    httpClient.patch(`/api/v1/classrooms/${classroomId}/members/${userId}/`, { role }),
    "Failed to update member role"
  );
  return data;
};

export const uploadClassroomCover = async (id: string, file: File): Promise<string> => {
  const formData = new FormData();
  formData.append("file", file);
  const { data } = await fetchEnvelope<{ cover_url: string }>(
    httpClient.request(`/api/v1/classrooms/${id}/cover/`, {
      method: "POST",
      body: formData,
    }),
    "Failed to upload cover"
  );
  return data.cover_url;
};

// Announcement operations
export const createAnnouncement = async (classroomId: string, data: { title: string; content: string; is_pinned?: boolean }): Promise<ClassroomAnnouncement> => {
  const { data: responseData } = await fetchEnvelope<ClassroomAnnouncementDto>(
    httpClient.post(`/api/v1/classrooms/${classroomId}/announcements/`, data),
    "Failed to create announcement"
  );
  return mapClassroomAnnouncementDto(responseData);
};

export const updateAnnouncement = async (classroomId: string, announcementId: string, data: { title?: string; content?: string; is_pinned?: boolean }): Promise<ClassroomAnnouncement> => {
  const { data: responseData } = await fetchEnvelope<ClassroomAnnouncementDto>(
    httpClient.patch(`/api/v1/classrooms/${classroomId}/announcements/${announcementId}/`, data),
    "Failed to update announcement"
  );
  return mapClassroomAnnouncementDto(responseData);
};

export const deleteAnnouncement = async (classroomId: string, announcementId: string): Promise<void> => {
  await fetchEnvelope<null>(
    httpClient.delete(`/api/v1/classrooms/${classroomId}/announcements/${announcementId}/`),
    "Failed to delete announcement"
  );
};

// Contest operations
export const createClassroomContest = async (
  id: string,
  data: {
    name: string;
    description?: string;
    start_time?: string;
    end_time?: string;
    contest_type: "coding" | "paper_exam";
    attendance_check_enabled?: boolean;
    cheat_detection_enabled?: boolean;
    allow_multiple_joins?: boolean;
    results_published?: boolean;
  },
): Promise<BoundContest> => {
  const { data: responseData } = await fetchEnvelope<BoundContestDto>(
    httpClient.post(`/api/v1/classrooms/${id}/contests/`, data),
    "Failed to create classroom contest",
  );
  return mapBoundContestDto(responseData);
};

// Gradebook operations
export const getClassroomGradebook = async (classroomId: string): Promise<ClassroomGradebook> => {
  const { data } = await fetchEnvelope<ClassroomGradebookDto>(
    httpClient.get(`/api/v1/classrooms/${classroomId}/gradebook/`),
    "Failed to fetch classroom gradebook"
  );
  return mapClassroomGradebookDto(data);
};

export const getClassroomMyResults = async (classroomId: string): Promise<ClassroomMyResult[]> => {
  const { data } = await fetchEnvelope<ClassroomMyResultDto[]>(
    httpClient.get(`/api/v1/classrooms/${classroomId}/my-results/`),
    "Failed to fetch my classroom results"
  );
  return Array.isArray(data) ? data.map(mapClassroomMyResultDto) : [];
};

// Non-ASCII names arrive as `filename*=UTF-8''<percent-encoded>`; ASCII ones as `filename="..."`.
const parseContentDispositionFilename = (header: string | null): string | undefined => {
  if (!header) return undefined;
  const encoded = /filename\*=utf-8''([^;]+)/i.exec(header)?.[1];
  if (encoded) {
    try {
      return decodeURIComponent(encoded.trim());
    } catch {
      // Malformed escape sequence: fall through to the plain filename.
    }
  }
  return /filename="([^"]+)"/.exec(header)?.[1];
};

export const exportClassroomGradebook = async (classroomId: string): Promise<void> => {
  const res = await httpClient.get(`/api/v1/classrooms/${classroomId}/gradebook/export/`, {
    headers: {
      Accept: "*/*",
    },
  });

  if (!res.ok) {
    if (res.status === 403) {
      throw new Error("權限不足");
    }
    throw new Error("匯出失敗");
  }

  const filename =
    parseContentDispositionFilename(res.headers.get("Content-Disposition")) ??
    `classroom_${classroomId}_gradebook.csv`;

  const blob = await res.blob();
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  window.URL.revokeObjectURL(url);
  document.body.removeChild(a);
};

export const getClassroomBackPath = (classroomId?: string | null) =>
  classroomId ? `/classrooms/${classroomId}` : "/classrooms";

export const getContestSettingsBackPath = (
  _contestId: string,
  classroomId?: string | null,
) => getClassroomBackPath(classroomId);

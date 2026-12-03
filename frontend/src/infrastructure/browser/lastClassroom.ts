const keyFor = (userId: number) => `qjudge:last-classroom:${userId}`;

export const readLastClassroomId = (userId: number): string | null => {
  try {
    return localStorage.getItem(keyFor(userId));
  } catch {
    return null;
  }
};

export const rememberLastClassroom = (userId: number, classroomId: string): void => {
  try {
    localStorage.setItem(keyFor(userId), classroomId);
  } catch {
    // storage unavailable
  }
};

export const forgetLastClassroom = (userId: number, classroomId: string): void => {
  try {
    if (localStorage.getItem(keyFor(userId)) === classroomId) {
      localStorage.removeItem(keyFor(userId));
    }
  } catch {
    // storage unavailable
  }
};

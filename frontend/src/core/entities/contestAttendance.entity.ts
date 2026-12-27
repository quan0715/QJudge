export type AttendancePurpose = "check_in" | "check_out";
export type AttendancePhotoPolicy = "room" | "room_and_selfie";
export type AttendancePhotoKind = "room" | "selfie";
export type AttendanceCheckInStatus =
  | "not_required"
  | "missing"
  | "event_created"
  | "photo_confirmed"
  | "teacher_assisted";
export type AttendanceCheckOutStatus = "unavailable" | AttendanceCheckInStatus;

export interface ContestAttendanceStatus {
  attendanceRequired: boolean;
  photoPolicy?: AttendancePhotoPolicy;
  requiredPhotoKinds?: AttendancePhotoKind[];
  checkInStatus: AttendanceCheckInStatus;
  checkOutStatus: AttendanceCheckOutStatus;
  canCheckIn: boolean;
  canStartExam: boolean;
  canCheckOut: boolean;
}

import { useEffect, useState } from 'react';
import { Navigate, Outlet, useLocation, useParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import PageLoading from '@/shared/ui/PageLoading';
import { getClassroom } from '@/infrastructure/api/repositories/classroom.repository';
import { getAuthedLandingPath, hasCompletedOnboarding } from "../utils/onboarding";

export const RequireAuth = () => {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <PageLoading fullScreen />;

  if (!user) {
    // Redirect to landing page for unauthenticated users
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return <Outlet />;
};

export const RequireGuest = () => {
  const { user, loading } = useAuth();

  if (loading) return <PageLoading fullScreen />;

  if (user) {
    return <Navigate to={getAuthedLandingPath(user)} replace />;
  }

  return <Outlet />;
};

export const RequirePendingOnboarding = () => {
  const { user, loading } = useAuth();

  if (loading) return <PageLoading fullScreen />;

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (hasCompletedOnboarding(user)) {
    return <Navigate to="/classrooms" replace />;
  }

  return <Outlet />;
};

export const RequireCompletedOnboarding = () => {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <PageLoading fullScreen />;

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (!hasCompletedOnboarding(user)) {
    return <Navigate to="/onboarding" replace />;
  }

  return <Outlet />;
};

export const RequireAdmin = () => {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <PageLoading fullScreen />;

  if (!user) {
    // Redirect to landing page for unauthenticated users
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (user.role !== 'admin') {
    return <Navigate to="/classrooms" replace />;
  }

  return <Outlet />;
};

export const RequireTeacherOrAdmin = () => {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <PageLoading fullScreen />;

  if (!user) {
    // Redirect to landing page for unauthenticated users
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (user.role !== 'teacher' && user.role !== 'admin') {
    return <Navigate to="/classrooms" replace />;
  }

  return <Outlet />;
};

export const RequireClassroomManager = () => {
  const { classroomId, contestId } = useParams<{
    classroomId: string;
    contestId?: string;
  }>();
  if (!classroomId) return <Navigate to="/classrooms" replace />;
  return <ClassroomManagerCheck key={classroomId} classroomId={classroomId} contestId={contestId} />;
};

function ClassroomManagerCheck({ classroomId, contestId }: { classroomId: string; contestId?: string }) {
  const [canManage, setCanManage] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;
    void getClassroom(classroomId).then((classroom) => {
      if (!active) return;
      setCanManage(
        classroom?.currentUserRole === 'platform_admin' ||
        classroom?.currentUserRole === 'owner' ||
        classroom?.currentUserRole === 'manager',
      );
    }).catch(() => {
      if (active) setCanManage(false);
    });

    return () => {
      active = false;
    };
  }, [classroomId]);

  if (canManage === null) return <PageLoading fullScreen />;
  if (canManage) return <Outlet />;

  const fallback = contestId
    ? '/classrooms/' + classroomId + '/contest/' + contestId
    : '/classrooms/' + classroomId;
  return <Navigate to={fallback} replace />;
}

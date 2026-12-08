import { lazy } from "react";
import { Route } from "react-router-dom";
import { RouteLoadingBoundary } from "@/shared/ui/RouteLoadingBoundary";

const ClassroomLandingScreen = lazy(() => import("./screens/ClassroomLandingScreen"));
const ClassroomDetailScreen = lazy(() => import("./screens/ClassroomDetailScreen"));

/**
 * Classroom Detail Route (RequireAuth + Standalone admin shell)
 */
export const classroomDetailRoute = (
  <>
    <Route
      path="/classrooms/:classroomId/settings?"
      element={
        <RouteLoadingBoundary>
          <ClassroomDetailScreen />
        </RouteLoadingBoundary>
      }
    />
  </>
);

/**
 * Classroom landing: redirects to the last (or first) classroom.
 */
export const classroomLandingRoute = (
  <Route
    path="/classrooms"
    element={
      <RouteLoadingBoundary>
        <ClassroomLandingScreen />
      </RouteLoadingBoundary>
    }
  />
);

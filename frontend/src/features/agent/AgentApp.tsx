import { lazy } from "react";
import { Route, Routes } from "react-router-dom";
import { RequireCompletedOnboarding, RequireTeacherOrAdmin } from "@/features/auth/components/RouteGuards";
import { RouteLoadingBoundary } from "@/shared/ui/RouteLoadingBoundary";
import { AgentActivityProvider } from "./contexts/AgentActivityProvider";
import { AgentCopilotProvider } from "./contexts/AgentCopilotProvider";

const AgentScreen = lazy(() => import("./screens/AgentScreen"));

export default function AgentApp() {
  return (
    <Routes>
      <Route element={<RequireTeacherOrAdmin />}>
        <Route element={<RequireCompletedOnboarding />}>
          <Route
            path="/agent"
            element={
              <RouteLoadingBoundary>
                <AgentActivityProvider>
                  <AgentCopilotProvider>
                    <AgentScreen />
                  </AgentCopilotProvider>
                </AgentActivityProvider>
              </RouteLoadingBoundary>
            }
          />
        </Route>
      </Route>
    </Routes>
  );
}

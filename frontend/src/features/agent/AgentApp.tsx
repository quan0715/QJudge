import { lazy } from "react";
import { Route, Routes } from "react-router-dom";
import { RequireCompletedOnboarding, RequireTeacherOrAdmin } from "@/features/auth/components/RouteGuards";
import { SidebarAccount } from "@/features/app/components/workspace/SidebarAccount";
import { RouteLoadingBoundary } from "@/shared/ui/RouteLoadingBoundary";
import { AgentActivityProvider } from "./contexts/AgentActivityProvider";
import { AgentCopilotProvider, type AgentMemory } from "./contexts/AgentCopilotProvider";

const AgentScreen = lazy(() => import("./screens/AgentScreen"));

export default function AgentApp({ memory }: { memory: AgentMemory }) {
  return (
    <Routes>
      <Route element={<RequireTeacherOrAdmin />}>
        <Route element={<RequireCompletedOnboarding />}>
          <Route
            path="/agent"
            element={
              <RouteLoadingBoundary>
                <AgentActivityProvider>
                  <AgentCopilotProvider memory={memory}>
                    <AgentScreen Account={SidebarAccount} />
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

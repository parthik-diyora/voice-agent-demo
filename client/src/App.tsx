import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import Layout from "@/components/Layout";
import { TooltipProvider } from "@/components/ui";
import { AppProvider } from "@/lib/store";
import Dashboard from "@/pages/Dashboard";
import KnowledgeBase from "@/pages/KnowledgeBase";
import Assistant from "@/pages/Assistant";
import History from "@/pages/History";
import Settings from "@/pages/Settings";

export default function App() {
  return (
    <AppProvider>
      <TooltipProvider>
        <BrowserRouter>
          <Routes>
            <Route element={<Layout />}>
              <Route index element={<Navigate to="/assistant" replace />} />
              <Route path="assistant" element={<Assistant />} />
              <Route path="dashboard" element={<Dashboard />} />
              <Route path="knowledge" element={<KnowledgeBase />} />
              <Route path="history" element={<History />} />
              <Route path="settings" element={<Settings />} />
              <Route path="*" element={<Navigate to="/assistant" replace />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </TooltipProvider>
    </AppProvider>
  );
}

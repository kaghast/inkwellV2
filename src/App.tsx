import React from "react";
import { BrowserRouter, Routes, Route, useLocation, useParams, Navigate } from "react-router-dom";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { DrawerTabsProvider } from "@/contexts/DrawerTabsContext";
import NoteDrawer from "@/components/NoteDrawer";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { ReminderProvider } from "@/contexts/ReminderContext";
import { SettingsProvider } from "@/contexts/SettingsContext";
import { Toaster } from "@/components/ui/sonner";
import Login from "@/pages/Login";
import AuthCallback from "@/pages/AuthCallback";
import Dashboard from "@/pages/Dashboard";
import AllNotes from "@/pages/AllNotes";
import MapView from "@/pages/MapView";
import AreaMapView from "@/pages/AreaMapView";
import KanbanPage from "@/pages/KanbanPage";
import GraphView from "@/pages/GraphView";
import AdminPage from "@/pages/AdminPage";
import InvitePage from "@/pages/InvitePage";
import TimelinePage from "@/pages/TimelinePage";
import NoteDetail from "@/pages/NoteDetail";
import NewNotePage from "@/pages/NewNotePage";
import SettingsPage from "@/pages/SettingsPage";
import ProtectedRoute from "@/components/ProtectedRoute";
import InboxPage from "@/pages/InboxPage";
import TodayPage from "@/pages/TodayPage";
import SpacesPage from "@/pages/SpacesPage";
import ReportsPage from "@/pages/ReportsPage";
import AskPage from "@/pages/AskPage";
import MonthPage from "@/pages/journal/MonthPage";
import FutureLogPage from "@/pages/journal/FutureLogPage";
import CollectionsPage from "@/pages/journal/CollectionsPage";
import JournalIndexPage from "@/pages/journal/JournalIndexPage";
import HabitsPage from "@/pages/journal/HabitsPage";
import BulletsPage from "@/pages/journal/BulletsPage";
import CommandPalette from "@/components/CommandPalette";
import TemplateDialog from "@/components/TemplateDialog";
import { WorkspaceProvider, useWorkspace } from "@/contexts/WorkspaceContext";

/** Note editors keep their state when the active çalışma alanı changes; other pages reload. */
const EDITOR_PATH = /^\/(new|note\/[^/]+|n\/[^/]+|notes\/[^/]+)$/;

/** Old /collection/:name links open the tag collection inside Defter > Koleksiyonlar. */
function CollectionTagRedirect() {
  const { name = "" } = useParams();
  return <Navigate to={`/journal/collections/tag/${encodeURIComponent(name)}`} replace />;
}

function AppRoutes() {
  const location = useLocation();
  const { scopeSpaceId } = useWorkspace();
  if (location.hash && location.hash.includes("session_id=")) {
    return <AuthCallback />;
  }
  const scopeKey = EDITOR_PATH.test(location.pathname) ? "editor" : `space:${scopeSpaceId || "all"}`;
  return (
    <Routes key={scopeKey}>
      <Route path="/login" element={<Login />} />
      {/* Today is the home page; old /home and /today links keep working */}
      <Route path="/" element={<ProtectedRoute><TodayPage /></ProtectedRoute>} />
      <Route path="/home" element={<Navigate to="/" replace />} />
      <Route path="/inbox" element={<ProtectedRoute><InboxPage /></ProtectedRoute>} />
      <Route path="/today" element={<Navigate to="/" replace />} />
      <Route path="/today/:date" element={<ProtectedRoute><TodayPage /></ProtectedRoute>} />
      <Route path="/ask" element={<ProtectedRoute><AskPage /></ProtectedRoute>} />
      <Route path="/journal" element={<ProtectedRoute><JournalIndexPage /></ProtectedRoute>} />
      <Route path="/journal/month" element={<ProtectedRoute><MonthPage /></ProtectedRoute>} />
      <Route path="/journal/month/:month" element={<ProtectedRoute><MonthPage /></ProtectedRoute>} />
      <Route path="/journal/future" element={<ProtectedRoute><FutureLogPage /></ProtectedRoute>} />
      <Route path="/journal/bullets" element={<ProtectedRoute><BulletsPage /></ProtectedRoute>} />
      <Route path="/journal/habits" element={<ProtectedRoute><HabitsPage /></ProtectedRoute>} />
      <Route path="/journal/habits/:month" element={<ProtectedRoute><HabitsPage /></ProtectedRoute>} />
      <Route path="/journal/collections" element={<ProtectedRoute><CollectionsPage /></ProtectedRoute>} />
      <Route path="/journal/collections/tag/:tag" element={<ProtectedRoute><CollectionsPage /></ProtectedRoute>} />
      <Route path="/spaces" element={<ProtectedRoute><SpacesPage /></ProtectedRoute>} />
      <Route path="/spaces/:spaceId" element={<ProtectedRoute><SpacesPage /></ProtectedRoute>} />
      <Route path="/feed" element={<ProtectedRoute><Dashboard mode="day" /></ProtectedRoute>} />
      <Route path="/new" element={<ProtectedRoute><NewNotePage /></ProtectedRoute>} />
      <Route path="/notes/new" element={<ProtectedRoute><NewNotePage /></ProtectedRoute>} />
      <Route path="/timeline" element={<ProtectedRoute><TimelinePage /></ProtectedRoute>} />
      <Route path="/all-notes" element={<ProtectedRoute><AllNotes /></ProtectedRoute>} />
      <Route path="/reports" element={<ProtectedRoute><ReportsPage /></ProtectedRoute>} />
      <Route path="/reports/:report" element={<ProtectedRoute><ReportsPage /></ProtectedRoute>} />
      <Route path="/notes" element={<ProtectedRoute><AllNotes /></ProtectedRoute>} />
      <Route path="/graph" element={<ProtectedRoute><AreaMapView /></ProtectedRoute>} />
      <Route path="/areas" element={<ProtectedRoute><AreaMapView /></ProtectedRoute>} />
      <Route path="/network" element={<ProtectedRoute><GraphView /></ProtectedRoute>} />
      <Route path="/map" element={<ProtectedRoute><MapView /></ProtectedRoute>} />
      <Route path="/kanban" element={<ProtectedRoute><KanbanPage /></ProtectedRoute>} />
      <Route path="/settings" element={<ProtectedRoute><SettingsPage /></ProtectedRoute>} />
      <Route path="/admin" element={<ProtectedRoute><AdminPage /></ProtectedRoute>} />
      <Route path="/invite/:token" element={<ProtectedRoute><InvitePage /></ProtectedRoute>} />
      <Route path="/day/:date" element={<ProtectedRoute><Dashboard mode="day" /></ProtectedRoute>} />
      <Route path="/week/:date" element={<ProtectedRoute><Dashboard mode="week" /></ProtectedRoute>} />
      <Route path="/month/:date" element={<ProtectedRoute><Dashboard mode="month" /></ProtectedRoute>} />
      <Route path="/category/:id" element={<ProtectedRoute><Dashboard mode="category" /></ProtectedRoute>} />
      <Route path="/tag/:name" element={<ProtectedRoute><Dashboard mode="tag" /></ProtectedRoute>} />
      <Route path="/collection/:name" element={<CollectionTagRedirect />} />
      <Route path="/person/:name" element={<ProtectedRoute><Dashboard mode="person" /></ProtectedRoute>} />
      <Route path="/location/:id" element={<ProtectedRoute><Dashboard mode="location" /></ProtectedRoute>} />
      <Route path="/note/:id" element={<ProtectedRoute><NoteDetail /></ProtectedRoute>} />
      <Route path="/notes/:id" element={<ProtectedRoute><NoteDetail /></ProtectedRoute>} />
      <Route path="/n/:id" element={<ProtectedRoute><NoteDetail /></ProtectedRoute>} />
    </Routes>
  );
}

/** Global palette and template dialog, only for signed-in users. */
function WorkspaceOverlays() {
  const { user } = useAuth();
  if (!user) return null;
  return (
    <>
      <CommandPalette />
      <TemplateDialog />
    </>
  );
}

/** The tabbed note drawer is only mounted for a signed-in user. */
function DrawerHost() {
  const { user } = useAuth();
  return user ? <NoteDrawer /> : null;
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <SettingsProvider>
          <BrowserRouter>
            <ReminderProvider>
              <DrawerTabsProvider>
                <WorkspaceProvider>
                  <AppRoutes />
                  <WorkspaceOverlays />
                  <DrawerHost />
                </WorkspaceProvider>
              <Toaster
                position="bottom-right"
                toastOptions={{
                  style: {
                    background: "hsl(var(--popover))",
                    color: "hsl(var(--popover-foreground))",
                    border: "1px solid hsl(var(--border))",
                    borderRadius: 6,
                    fontFamily: "'Manrope', sans-serif",
                  },
                }}
              />
              </DrawerTabsProvider>
            </ReminderProvider>
          </BrowserRouter>
        </SettingsProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}

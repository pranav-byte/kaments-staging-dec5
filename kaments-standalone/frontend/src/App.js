import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import LocalAuthProvider, { useAuth } from "@/components/auth/LocalAuthProvider";
import AccountForm from "@/components/auth/AccountForm";
import PasswordResetForm from "@/components/auth/PasswordResetForm";
import { MeProvider } from "@/context/MeContext";
import { ThemeProvider } from "@/context/ThemeContext";
import { Toaster } from "@/components/ui/sonner";
import Layout from "@/components/Layout";
import AuthShell from "@/components/AuthShell";
import Home from "@/pages/Home";
import Community from "@/pages/Community";
import PostPage from "@/pages/PostPage";
import CreatePost from "@/pages/CreatePost";
import RequestCommunity from "@/pages/RequestCommunity";
import Profile from "@/pages/Profile";
import Settings from "@/pages/Settings";
import Notifications from "@/pages/Notifications";
import Messages from "@/pages/Messages";
import Search from "@/pages/Search";
import Explore from "@/pages/Explore";
import Admin from "@/pages/Admin";
import ModDashboard from "@/pages/ModDashboard";
import Saved from "@/pages/Saved";
import Welcome from "@/pages/Welcome";

const Private = ({ children }) => {
  const { isLoaded, isSignedIn } = useAuth();
  if (!isLoaded) return null;
  return isSignedIn ? children : <Navigate to="/sign-in" replace />;
};

function App() {
  return (
    <ThemeProvider>
    <BrowserRouter>
      <LocalAuthProvider>
        <MeProvider>
          <Toaster position="bottom-center" offset={90} />
          <Routes>
            <Route path="/sign-in/*" element={<AuthShell><AccountForm key="sign-in" mode="sign-in" /></AuthShell>} />
            <Route path="/sign-up/*" element={<AuthShell><AccountForm key="sign-up" mode="sign-up" /></AuthShell>} />
            <Route path="/forgot-password" element={<AuthShell><PasswordResetForm /></AuthShell>} />
            <Route element={<Layout />}>
              <Route path="/" element={<Home scope="home" />} />
              <Route path="/popular" element={<Home scope="all" />} />
              <Route path="/communities" element={<Explore />} />
              <Route path="/k/:name" element={<Community />} />
              <Route path="/k/:name/post/:postId" element={<PostPage />} />
              <Route path="/welcome" element={<Private><Welcome /></Private>} />
              <Route path="/saved" element={<Private><Saved /></Private>} />
              <Route path="/u/:username" element={<Profile />} />
              <Route path="/search" element={<Search />} />
              <Route path="/submit" element={<Private><CreatePost /></Private>} />
              <Route path="/request-community" element={<Private><RequestCommunity /></Private>} />
              <Route path="/settings" element={<Private><Settings /></Private>} />
              <Route path="/notifications" element={<Private><Notifications /></Private>} />
              <Route path="/messages" element={<Private><Messages /></Private>} />
              <Route path="/messages/:username" element={<Private><Messages /></Private>} />
              <Route path="/mod" element={<Private><ModDashboard /></Private>} />
              <Route path="/admin" element={<Private><Admin /></Private>} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </MeProvider>
      </LocalAuthProvider>
    </BrowserRouter>
    </ThemeProvider>
  );
}

export default App;

import { createContext, useContext, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, setTokenGetter } from "@/lib/api";

const AuthContext = createContext(null);
const sessionKey = "kaments.session";
setTokenGetter(() => sessionStorage.getItem(sessionKey));

export const useAuth = () => useContext(AuthContext);

export default function LocalAuthProvider({ children }) {
  const navigate = useNavigate();
  const [state, setState] = useState({ isLoaded: false, isSignedIn: false });

  useEffect(() => {
    let active = true;
    async function restoreSession() {
      const token = sessionStorage.getItem(sessionKey);
      if (token) {
        try {
          await api.get("/auth/session");
          if (active) setState({ isLoaded: true, isSignedIn: true });
          return;
        } catch (error) {
          if (active && error.response?.status === 401) sessionStorage.removeItem(sessionKey);
        }
      }
      if (active) setState({ isLoaded: true, isSignedIn: false });
    }
    restoreSession();
    return () => { active = false; };
  }, []);

  async function authenticate(mode, values) {
    const { data } = await api.post(`/auth/${mode}`, values);
    sessionStorage.setItem(sessionKey, data.token);
    setState({ isLoaded: true, isSignedIn: true });
    navigate("/", { replace: true });
  }

  async function signOut() {
    try {
      await api.post("/auth/sign-out");
    } finally {
      sessionStorage.removeItem(sessionKey);
      setState({ isLoaded: true, isSignedIn: false });
      navigate("/", { replace: true });
    }
  }

  return <AuthContext.Provider value={{ ...state, authenticate, signOut }}>{children}</AuthContext.Provider>;
}

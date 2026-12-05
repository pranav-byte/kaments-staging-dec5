import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useAuth } from "@/components/auth/LocalAuthProvider";
import { api } from "@/lib/api";

const MeCtx = createContext(null);

export const MeProvider = ({ children }) => {
  const { isLoaded, isSignedIn } = useAuth();
  const [me, setMe] = useState(null);
  const [communities, setCommunities] = useState([]);
  const [ready, setReady] = useState(false);

  const refreshMe = useCallback(async () => {
    if (!isSignedIn) return setMe(null);
    try { setMe((await api.get("/me")).data); } catch { setMe(null); }
  }, [isSignedIn]);

  const refreshCommunities = useCallback(async () => {
    try { setCommunities((await api.get("/communities")).data); } catch {}
  }, []);

  useEffect(() => {
    if (!isLoaded) return;
    Promise.all([refreshMe(), refreshCommunities()]).finally(() => setReady(true));
  }, [isLoaded, isSignedIn, refreshMe, refreshCommunities]);

  return (
    <MeCtx.Provider value={{ me, ready, signedIn: !!isSignedIn, communities, refreshMe, refreshCommunities }}>
      {children}
    </MeCtx.Provider>
  );
};

export const useMe = () => useContext(MeCtx);

import React, { createContext, useContext, useEffect, useState } from "react";
import { api, setToken, clearToken, getToken } from "@/src/api";

type User = { id: string; email: string } | null;

type AuthCtx = {
  user: User;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
};

const Ctx = createContext<AuthCtx>(null as any);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const token = await getToken();
      if (token) {
        try {
          setUser(await api.me());
        } catch {
          await clearToken();
        }
      }
      setLoading(false);
    })();
  }, []);

  const handle = async (res: any) => {
    await setToken(res.access_token);
    setUser(res.user);
  };

  return (
    <Ctx.Provider
      value={{
        user,
        loading,
        signIn: async (e, p) => handle(await api.signin(e, p)),
        signUp: async (e, p) => handle(await api.signup(e, p)),
        signOut: async () => {
          await clearToken();
          setUser(null);
        },
      }}
    >
      {children}
    </Ctx.Provider>
  );
}

import { createContext, useEffect, useState } from 'react';
import activeAuthService from '../features/auth/services/index.js';

const AuthContext = createContext(undefined);

function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const storedSession = sessionStorage.getItem('wbj_session');
    if (storedSession) {
      try {
        const parsed = JSON.parse(storedSession);
        setUser(parsed.user);
        setToken(parsed.token);
      } catch {
        // Data korup — hapus agar tidak mencemari state
        sessionStorage.removeItem('wbj_session');
      }
    }
    setIsLoading(false);
  }, []);

  async function login(credentials) {
    const sessionData = await activeAuthService.login(credentials);
    setUser(sessionData.user);
    setToken(sessionData.token);
    sessionStorage.setItem(
      'wbj_session',
      JSON.stringify({ user: sessionData.user, token: sessionData.token })
    );
    // Error dari activeAuthService.login dibiarkan propagate ke pemanggil (LoginForm)
  }

  // isAuthenticated diturunkan dari state user
  function logout() {
    setUser(null);
    setToken(null);
    sessionStorage.removeItem('wbj_session');
    // Navigasi ke /login dilakukan oleh pemanggil (Topbar via useNavigate)
  }

  const isAuthenticated = user !== null;

  const value = {
    isAuthenticated,
    user,
    token,
    isLoading,
    login,
    logout,
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

export { AuthContext, AuthProvider };

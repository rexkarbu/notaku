import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { useColorScheme } from 'react-native';

import {
  LIGHT_COLORS,
  type ThemeColors,
  type ThemeMode,
  type ThemePreference,
  type ThemeShadow,
  createShadow,
  getThemeColors,
  resolveThemeMode,
} from '@/constants/theme';
import { getThemePreference, setThemePreference } from '@/utils/settings';

interface ThemeContextValue {
  preference: ThemePreference;
  mode: ThemeMode;
  isDark: boolean;
  hydrated: boolean;
  colors: ThemeColors;
  shadow: ThemeShadow;
  setPreference: (next: ThemePreference) => void;
  toggleMode: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  preference: 'system',
  mode: 'light',
  isDark: false,
  hydrated: false,
  colors: LIGHT_COLORS,
  shadow: createShadow(LIGHT_COLORS),
  setPreference: () => {},
  toggleMode: () => {},
});

export function ThemeProvider({ children }: { children: ReactNode }) {
  const systemScheme = useColorScheme();
  const [preference, setPreferenceState] = useState<ThemePreference>('system');
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    let active = true;
    void getThemePreference()
      .then((stored) => {
        if (active) {
          setPreferenceState(stored);
        }
      })
      .finally(() => {
        if (active) {
          setHydrated(true);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  const mode = useMemo(
    () => resolveThemeMode(preference, systemScheme),
    [preference, systemScheme]
  );

  const colors = useMemo(() => getThemeColors(mode), [mode]);
  const shadow = useMemo(() => createShadow(colors), [colors]);

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next);
    void setThemePreference(next).catch(() => {});
  }, []);

  const toggleMode = useCallback(() => {
    const nextMode: ThemeMode = mode === 'dark' ? 'light' : 'dark';
    setPreferenceState(nextMode);
    void setThemePreference(nextMode).catch(() => {});
  }, [mode]);

  const value = useMemo(
    () => ({
      preference,
      mode,
      isDark: mode === 'dark',
      hydrated,
      colors,
      shadow,
      setPreference,
      toggleMode,
    }),
    [colors, hydrated, mode, preference, setPreference, shadow, toggleMode]
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}

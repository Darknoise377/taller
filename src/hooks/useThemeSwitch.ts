import { useTheme } from 'next-themes';

/** Goes from the light background to the dark one and back. */
export function useThemeSwitch() {
  const { resolvedTheme, setTheme } = useTheme();
  return () => {
    // Without this, every card would change colour at its own pace.
    const still = document.createElement('style');
    still.textContent = '*,*::before,*::after{transition:none!important}';
    document.head.append(still);
    setTheme(resolvedTheme === 'dark' ? 'light' : 'dark');
    setTimeout(() => still.remove(), 100);
  };
}

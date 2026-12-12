import { useColorScheme } from 'react-native';

/**
 * The active color scheme, with the platform's `null` (unspecified) resolved to
 * light.
 *
 * It exists because the swatch palettes in `constants/theme` are keyed by scheme,
 * so every caller that paints a budget color or a chart slice has to know which
 * half to read. Three places were resolving it independently, one of them by
 * comparing `theme.appBackground` to a hard-coded hex — which would have broken
 * silently the first time the dark background was adjusted.
 */
export function useColorSchemeName(): 'light' | 'dark' {
  return useColorScheme() === 'dark' ? 'dark' : 'light';
}

export interface DocVoiceTheme {
  colors: {
    primary: string;
    onPrimary: string;
    background: string;
    surface: string;
    text: string;
    muted: string;
    border: string;
    danger: string;
    userBubble: string;
    userText: string;
    assistantBubble: string;
    assistantText: string;
    citation: string;
  };
  radius: number;
  fontFamily?: string;
}

export const defaultTheme: DocVoiceTheme = {
  colors: {
    primary: "#4F46E5",
    onPrimary: "#FFFFFF",
    background: "#F8FAFC",
    surface: "#FFFFFF",
    text: "#0F172A",
    muted: "#64748B",
    border: "#E2E8F0",
    danger: "#DC2626",
    userBubble: "#4F46E5",
    userText: "#FFFFFF",
    assistantBubble: "#FFFFFF",
    assistantText: "#0F172A",
    citation: "#EEF2FF",
  },
  radius: 14,
};

export type ThemeOverrides = { colors?: Partial<DocVoiceTheme["colors"]>; radius?: number; fontFamily?: string };

export function mergeTheme(overrides?: ThemeOverrides): DocVoiceTheme {
  return {
    colors: { ...defaultTheme.colors, ...overrides?.colors },
    radius: overrides?.radius ?? defaultTheme.radius,
    fontFamily: overrides?.fontFamily,
  };
}

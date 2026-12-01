// BlockNote's built-in "dark" theme ships its own (brownish) palette, not ours — override with
// the app's actual tokens from globals.css so the doc panel matches the rest of the UI exactly.
// Warm near-black surfaces (hue 95) keep the editor in the same family as the yellow/black shell.
export const omshuklaDarkTheme = {
  colors: {
    editor: { text: "oklch(0.965 0.012 95)", background: "oklch(0.135 0.007 95)" },
    menu: { text: "oklch(0.965 0.012 95)", background: "oklch(0.19 0.01 95)" },
    tooltip: { text: "oklch(0.965 0.012 95)", background: "oklch(0.19 0.01 95)" },
    hovered: { text: "oklch(0.965 0.012 95)", background: "oklch(0.235 0.01 95)" },
    selected: { text: "oklch(0.965 0.012 95)", background: "oklch(0.30 0.03 95)" },
    disabled: { text: "oklch(0.70 0.016 95)", background: "oklch(0.235 0.01 95)" },
    shadow: "oklch(0 0 0 / 35%)",
    border: "oklch(0.88 0.04 95 / 12%)",
    sideMenu: "oklch(0.70 0.016 95)",
    highlights: {},
  },
  borderRadius: 8,
  fontFamily: "var(--font-geist-sans)",
};

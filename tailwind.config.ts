import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        bg: "rgb(var(--bg) / <alpha-value>)",
        fg: "rgb(var(--fg) / <alpha-value>)",
        card: "rgb(var(--card) / <alpha-value>)",
        line: "rgb(var(--line) / <alpha-value>)",
        muted: "rgb(var(--muted) / <alpha-value>)",
        well: "rgb(var(--well) / <alpha-value>)",
        brand: "rgb(var(--brand) / <alpha-value>)", // primary ink (v0.2 monochrome)
        onbrand: "rgb(var(--on-brand) / <alpha-value>)",
        cyan: "rgb(var(--cyan) / <alpha-value>)", // link ink
        agree: "rgb(var(--agree) / <alpha-value>)",
        partial: "rgb(var(--partial) / <alpha-value>)",
        dissent: "rgb(var(--dissent) / <alpha-value>)",
        received: "rgb(var(--agree) / <alpha-value>)",
      },
      fontFamily: {
        sans: ["-apple-system", "BlinkMacSystemFont", "SF Pro Text", "Inter", "system-ui", "Segoe UI", "Roboto", "sans-serif"],
        mono: ["SF Mono", "ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
      borderRadius: { card: "16px" },
      minHeight: { tap: "44px" },
      minWidth: { tap: "44px" },
    },
  },
  plugins: [],
};
export default config;

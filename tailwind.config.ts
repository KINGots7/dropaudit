import type { Config } from "tailwindcss";

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        ink: "#0A0D12",
        panel: "#11161F",
        "panel-2": "#151B26",
        edge: "#1E293B",
        "edge-2": "#2A374B",
        danger: "#EF4444",
        warn: "#F59E0B",
        ok: "#10B981",
        info: "#06B6D4",
      },
      fontFamily: {
        mono: [
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "Monaco",
          "Consolas",
          "Liberation Mono",
          "monospace",
        ],
      },
      boxShadow: {
        panel: "0 1px 0 0 rgba(255,255,255,0.03) inset, 0 12px 32px -16px rgba(0,0,0,0.8)",
      },
    },
  },
  plugins: [],
} satisfies Config;

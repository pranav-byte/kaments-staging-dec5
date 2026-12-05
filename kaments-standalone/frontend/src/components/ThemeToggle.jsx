import { Moon, Sun } from "lucide-react";
import { useTheme } from "@/context/ThemeContext";

export default function ThemeToggle() {
  const { theme, toggle } = useTheme();
  const dark = theme === "dark";
  return (
    <button onClick={toggle} data-testid="theme-toggle" aria-label={dark ? "Switch to light mode" : "Switch to dark mode"} title={dark ? "Light mode" : "Dark mode"}
      className="p-2 rounded-full border-2 border-transparent hover:border-[var(--k-edge)] hover:bg-[var(--k-hover)] transition-colors">
      {dark ? <Sun size={20} /> : <Moon size={20} />}
    </button>
  );
}

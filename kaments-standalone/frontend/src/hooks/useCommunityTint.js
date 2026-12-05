import { useEffect } from "react";

export default function useCommunityTint(color) {
  useEffect(() => {
    if (!color) return undefined;
    const root = document.documentElement.style;
    root.setProperty("--k-tint", color);
    return () => root.removeProperty("--k-tint");
  }, [color]);
}

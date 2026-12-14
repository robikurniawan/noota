import { useEffect } from "react";
import { useMantineColorScheme } from "@mantine/core";
import type { UiTheme } from "../lib/theme";

export function ThemeSync({ theme }: { theme: UiTheme }) {
  const { setColorScheme } = useMantineColorScheme();
  useEffect(() => {
    setColorScheme(theme);
  }, [theme, setColorScheme]);
  return null;
}
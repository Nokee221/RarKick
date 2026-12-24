import { useLayoutEffect } from "react";

/** On phones the whole page scrolls: every new screen starts at its top. */
export function useScrollTop(screen: string) {
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [screen]);
}

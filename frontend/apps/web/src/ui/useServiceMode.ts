import type { MusicWorkName } from "@selah/core/domain/library";
import { useMediaQuery } from "@selah/ui/useMediaQuery";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { OfflineActions } from "./Offline";
import { savedMusicWorksQuery } from "./queries";

// The Tauri App's webview on Android leaves the full screen as soon as it enters it:
// https://github.com/tauri-apps/wry/blob/wry-v0.58.2/src/android/kotlin/RustWebChromeClient.kt
// Its user agent has "; wv": https://developer.chrome.com/docs/webview/user-agent
const isAndroidWebView = () => navigator.userAgent.includes("; wv)");

/** Fills the screen where the browser can. A browser allows it only in a press, so call it in the press itself. */
export const enterFullScreen = (): void => {
  const page = document.documentElement;
  // Safari on an iPhone cannot, and service mode fills its viewport instead.
  if (!("requestFullscreen" in page) || isAndroidWebView()) return;
  page.requestFullscreen({ navigationUI: "hide" }).catch(() => undefined);
};

/** Runs `onLeave` when the member presses Esc or leaves the full screen, and leaves the full screen with the page. */
export const useFullScreen = (onLeave: () => void) => {
  const isShown = useRef(false);
  const leave = useEffectEvent(onLeave);
  useEffect(() => {
    isShown.current = true;
    const listening = new AbortController();
    const { signal } = listening;
    // The browser takes the Esc key that ends the full screen, so the page gets no key press.
    document.addEventListener(
      "fullscreenchange",
      () => {
        if (document.fullscreenElement === null) leave();
      },
      { signal },
    );
    window.addEventListener(
      "keydown",
      ({
        key,
        defaultPrevented,
      }: Readonly<{ key: string; defaultPrevented: boolean }>) => {
        if (key === "Escape" && !defaultPrevented) leave();
      },
      { signal },
    );
    return () => {
      isShown.current = false;
      listening.abort();
      // React's strict mode runs the effect twice on the same page.
      setTimeout(() => {
        if (!isShown.current && document.fullscreenElement)
          void document.exitFullscreen();
      });
    };
  }, []);
};

/** Keeps the screen of the device on while the page is in view. */
export const useScreenOn = () => {
  useEffect(() => {
    let lock: Readonly<Pick<WakeLockSentinel, "release">> | null = null;
    const listening = new AbortController();
    const keepOn = async () => {
      if (!("wakeLock" in navigator) || document.visibilityState !== "visible")
        return;
      try {
        const next = await navigator.wakeLock.request("screen");
        if (listening.signal.aborted) await next.release();
        else lock = next;
      } catch {
        // The device refuses, such as while its battery is low.
      }
    };
    void keepOn();
    // The browser releases the lock of a page that goes out of view.
    document.addEventListener("visibilitychange", () => void keepOn(), {
      signal: listening.signal,
    });
    return () => {
      listening.abort();
      void lock?.release();
    };
  }, []);
};

/** The theme of service mode, which starts as the one of the system and ends with the page. */
export const useDarkTheme = () => {
  const isSystemDark = useMediaQuery("(prefers-color-scheme: dark)");
  const [picked, setPicked] = useState<boolean | null>(null);
  useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>(
      'head > meta[name="color-scheme"]',
    );
    if (picked === null || meta === null) return undefined;
    const { content } = meta;
    meta.content = picked ? "dark" : "light";
    return () => {
      meta.content = content;
    };
  }, [picked]);
  return { isDark: picked ?? isSystemDark, setDark: setPicked };
};

/** Saves the work to the device once, and tells whether that failed. Null saves nothing. */
export const useSaveOnStart = (
  offline: OfflineActions,
  work: MusicWorkName | null,
): boolean => {
  const queryClient = useQueryClient();
  const [hasFailed, setFailed] = useState(false);
  const hasStarted = useRef(false);
  useEffect(() => {
    if (work === null || hasStarted.current) return;
    hasStarted.current = true;
    const save = async () => {
      const result = await offline.save(work);
      setFailed(!result.ok);
      if (result.ok)
        await queryClient.invalidateQueries(
          savedMusicWorksQuery(offline.works),
        );
    };
    void save();
  }, [offline, work, queryClient]);
  return hasFailed;
};

/** Turns the page with a tap on the left or right third of the area. A tap in the middle only shows the controls. */
export const useTaps = (
  getArea: () => HTMLElement | null,
  onTurn: (step: 1 | -1) => void,
) => {
  const onTap = useEffectEvent(({ clientX }: Readonly<{ clientX: number }>) => {
    const area = getArea()?.getBoundingClientRect();
    if (!area) return;
    const third = Math.floor(((clientX - area.left) / area.width) * 3);
    if (third <= 0) onTurn(-1);
    if (third >= 2) onTurn(1);
  });
  useEffect(() => {
    const listening = new AbortController();
    getArea()?.addEventListener("click", onTap, { signal: listening.signal });
    return () => listening.abort();
  }, [getArea]);
};

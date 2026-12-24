import type { DownloadScoreFile } from "@selah/core/application/scoreFile";

/** Lets the browser download a score file from the server and name it. The browser shows the progress and a failure. */
export const browserDownload =
  (baseUrl: string): DownloadScoreFile =>
  (fileId, name) => {
    const link = document.createElement("a");
    link.href = `${baseUrl}/api/v1/score-files/${encodeURIComponent(fileId)}/content`;
    link.download = name;
    link.click();
    return Promise.resolve({ ok: true, value: null });
  };

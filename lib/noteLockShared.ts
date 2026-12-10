// Private-note constants shared by the browser and the server.
export const NOTE_UNLOCK_HEADER = "x-note-unlock";
export const MIN_NOTE_PASSWORD = 4;
export const MAX_NOTE_PASSWORD = 200;

export function unlockHeaders(token: string | null | undefined): Record<string, string> {
  return token ? { [NOTE_UNLOCK_HEADER]: token } : {};
}

// Google Drive (appDataFolder) への読み書き。
// poke-log の googleDrive.ts を Vanilla JS 化したもの。
// 認証は Google Identity Services のトークンモデル（ブラウザ完結、
// クライアントシークレットなし）。アクセストークンはメモリ保持のみ。

const FILE_NAME = "achievements.json";
const SCOPE = "https://www.googleapis.com/auth/drive.appdata";
const GIS_URL = "https://accounts.google.com/gsi/client";
const DRIVE_API = "https://www.googleapis.com/drive/v3/files";
const DRIVE_UPLOAD_API = "https://www.googleapis.com/upload/drive/v3/files";

const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;

let accessToken = null;
let expiresAt = 0;
let scriptPromise = null;
let authorizationPromise = null;

export class GoogleAuthorizationRequiredError extends Error {
  constructor() {
    super("Google Driveの認証が必要です。「Google Driveと同期」ボタンを押して認証してください。");
    this.name = "GoogleAuthorizationRequiredError";
  }
}

export function isDriveConfigured() {
  return Boolean(clientId) && !clientId.includes("example");
}

export async function readAchievementsFile({ interactive = true } = {}) {
  const token = await authorize(interactive);
  const query = encodeURIComponent(`name = '${FILE_NAME}' and trashed = false`);
  const response = await driveFetch(
    `${DRIVE_API}?spaces=appDataFolder&q=${query}&fields=files(id,name)&pageSize=10`,
    token
  );
  const result = await response.json();
  const file = result.files?.[0] ?? null;
  if (!file) return { file: null, data: null };
  const content = await driveFetch(`${DRIVE_API}/${encodeURIComponent(file.id)}?alt=media`, token);
  return { file, data: await content.json() };
}

export async function writeAchievementsFile(data, fileId, { interactive = true } = {}) {
  const token = await authorize(interactive);
  const body = JSON.stringify(data, null, 2);
  if (fileId) {
    await driveFetch(`${DRIVE_UPLOAD_API}/${encodeURIComponent(fileId)}?uploadType=media`, token, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body
    });
    return fileId;
  }
  const boundary = `advancement-app-${crypto.randomUUID()}`;
  const multipartBody = [
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name: FILE_NAME, parents: ["appDataFolder"] })}`,
    `--${boundary}\r\nContent-Type: application/json\r\n\r\n${body}`,
    `--${boundary}--`
  ].join("\r\n");
  const response = await driveFetch(`${DRIVE_UPLOAD_API}?uploadType=multipart`, token, {
    method: "POST",
    headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
    body: multipartBody
  });
  const created = await response.json().catch(() => null);
  return created?.id ?? null;
}

async function authorize(interactive) {
  if (accessToken && Date.now() < expiresAt - 60_000) return accessToken;
  if (authorizationPromise) return authorizationPromise;
  if (!isDriveConfigured()) throw new Error("Google Drive同期が設定されていません。");
  await loadGoogleIdentityServices();

  authorizationPromise = requestToken(false).catch(error => {
    if (!interactive) throw error;
    return requestToken(true);
  });
  try {
    return await authorizationPromise;
  } finally {
    authorizationPromise = null;
  }
}

function requestToken(interactive) {
  return new Promise((resolve, reject) => {
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPE,
      callback: response => {
        if (!response.access_token) {
          reject(interactive
            ? new Error(response.error_description ?? response.error ?? "Google認証に失敗しました。")
            : new GoogleAuthorizationRequiredError());
          return;
        }
        accessToken = response.access_token;
        expiresAt = Date.now() + (response.expires_in ?? 3600) * 1000;
        resolve(response.access_token);
      },
      error_callback: () => reject(interactive
        ? new Error("Google認証がキャンセルされました。")
        : new GoogleAuthorizationRequiredError())
    });
    client.requestAccessToken(interactive ? undefined : { prompt: "" });
  });
}

function loadGoogleIdentityServices() {
  if (window.google?.accounts.oauth2) return Promise.resolve();
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${GIS_URL}"]`);
    const script = existing ?? document.createElement("script");
    script.addEventListener("load", () => resolve(), { once: true });
    script.addEventListener("error", () => reject(new Error("Google認証ライブラリを読み込めませんでした。")), { once: true });
    if (!existing) {
      script.src = GIS_URL;
      script.async = true;
      document.head.appendChild(script);
    }
  });
  return scriptPromise;
}

async function driveFetch(url, token, init = {}) {
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token}`);
  const response = await fetch(url, { ...init, headers });
  if (!response.ok) {
    const detail = await response.text();
    if (response.status === 401) { accessToken = null; expiresAt = 0; }
    throw new Error(`Google Drive APIエラー (${response.status}): ${detail.slice(0, 200)}`);
  }
  return response;
}

import { createClient } from "@supabase/supabase-js";

const STORAGE_KEY = "local-achievements-v1";
const PENDING_KEY = "local-achievements-pending-v1";
const MAX_ICON_SIZE = 256;
const MAX_DATA_BYTES = 5 * 1024 * 1024;
const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY;
const configured = url && key && !url.includes("YOUR_PROJECT_ID") && !key.includes("YOUR_SUPABASE");
const supabase = configured ? createClient(url, key) : null;
const $ = id => document.getElementById(id);

const tabs = document.querySelectorAll(".tab");
const screens = { list: $("list-screen"), create: $("create-screen"), edit: $("edit-screen") };
const listElement = $("achievement-list"), emptyState = $("empty-state"), countElement = $("achievement-count");
const searchInput = $("search-input"), sortSelect = $("sort-select"), toast = $("toast");
const form = $("achievement-form"), nameInput = $("name"), descriptionInput = $("description"), categoryInput = $("category");
const isUnlockedInput = $("is-unlocked"), unlockedAtInput = $("unlockedAt"), unlockedDateField = $("unlocked-date-field");
const iconInput = $("icon"), previewImage = $("preview-image"), previewPlaceholder = $("preview-placeholder"), formError = $("form-error");
const editEmpty = $("edit-empty"), editContent = $("edit-content"), editSelect = $("edit-select"), editForm = $("edit-form");
const editNameInput = $("edit-name"), editDescriptionInput = $("edit-description"), editCategoryInput = $("edit-category");
const editIsUnlockedInput = $("edit-is-unlocked"), editUnlockedAtInput = $("edit-unlockedAt"), editUnlockedDateField = $("edit-unlocked-date-field");
const editIconInput = $("edit-icon"), editPreviewImage = $("edit-preview-image"), editPreviewPlaceholder = $("edit-preview-placeholder"), editError = $("edit-error");

let user = null, achievements = [], iconDataUrl = "", editIconDataUrl = "", dirty = false, saving = false, saveTimer = null;

function normalizeAchievement(item) {
  if (!item || typeof item !== "object" || Array.isArray(item)) throw new Error("実績の形式が正しくありません。");
  const name = typeof item.name === "string" ? item.name.trim() : "";
  if (!name || name.length > 80) throw new Error("実績名が空、または長すぎます。");
  const description = typeof item.description === "string" ? item.description : "";
  const category = typeof item.category === "string" ? item.category : "";
  if (description.length > 500 || category.length > 60) throw new Error("説明またはカテゴリが長すぎます。");
  const icon = typeof item.iconDataUrl === "string" ? item.iconDataUrl : "";
  if (icon && !/^data:image\/(?:png|jpeg|webp|gif);base64,/i.test(icon)) throw new Error("アイコン画像の形式が正しくありません。");
  const unlocked = typeof item.unlocked === "boolean" ? item.unlocked : Boolean(item.unlockedAt);
  const validDate = value => value && !Number.isNaN(new Date(value).getTime()) ? new Date(value).toISOString() : null;
  return {
    id: String(item.id || (crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`)), name,
    description, category, unlocked,
    unlockedAt: unlocked ? (validDate(item.unlockedAt) || validDate(item.createdAt) || new Date().toISOString()) : null,
    iconDataUrl: icon, createdAt: validDate(item.createdAt) || new Date().toISOString(), updatedAt: validDate(item.updatedAt)
  };
}

function parseData(value) {
  if (!Array.isArray(value)) throw new Error("実績データは配列である必要があります。");
  if (value.length > 10000) throw new Error("実績件数が多すぎます。");
  const result = value.map(normalizeAchievement);
  if (new Blob([JSON.stringify(result)]).size > MAX_DATA_BYTES) throw new Error("データサイズが5MBを超えています。画像を減らしてください。");
  return result;
}

function readLocal() {
  try { return parseData(JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]")); }
  catch (error) { console.error(error); return []; }
}

function cacheLocal() {
  const json = JSON.stringify(achievements);
  if (new Blob([json]).size > MAX_DATA_BYTES) throw new Error("データサイズが5MBを超えています。画像を減らしてください。");
  localStorage.setItem(STORAGE_KEY, json);
  localStorage.setItem(PENDING_KEY, JSON.stringify({ userId: user?.id || null, savedAt: new Date().toISOString(), data: achievements }));
}

function setSync(message, state = "idle") {
  $("sync-status").textContent = message; $("sync-status").dataset.state = state;
  $("retry-sync").hidden = state !== "error";
}

async function saveCloud({ immediate = false } = {}) {
  dirty = true;
  try { cacheLocal(); } catch (error) { setSync(error.message, "error"); throw error; }
  if (!navigator.onLine) { setSync("オフライン：端末に一時保存済み", "error"); return false; }
  if (!immediate) {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => saveCloud({ immediate: true }), 450);
    setSync("変更を端末に保存済み・同期待ち", "saving");
    return true;
  }
  if (!user || saving) return false;
  saving = true; setSync("クラウドへ保存中…", "saving");
  const snapshot = JSON.stringify(achievements);
  const { error } = await supabase.from("user_achievement_data").upsert({ user_id: user.id, data: achievements }, { onConflict: "user_id" });
  saving = false;
  if (error) { setSync(`同期失敗：${error.message}`, "error"); return false; }
  if (snapshot === JSON.stringify(achievements)) { dirty = false; localStorage.removeItem(PENDING_KEY); }
  setSync(`最終同期：${new Intl.DateTimeFormat("ja-JP", { hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(new Date())}`);
  if (dirty) saveCloud();
  return true;
}

async function loadCloud({ manual = false } = {}) {
  if (manual && dirty && !confirm("未同期の変更が失われる可能性があります。クラウドから再読み込みしますか？")) return;
  setSync("クラウドから読み込み中…", "saving");
  const { data, error } = await supabase.from("user_achievement_data").select("data, updated_at").eq("user_id", user.id).maybeSingle();
  if (error) {
    const local = readLocal();
    if (local.length || !navigator.onLine) {
      achievements = local; dirty = Boolean(localStorage.getItem(PENDING_KEY)); renderAll();
      setSync(`クラウド読込失敗・端末データを表示：${error.message}`, "error");
    } else setSync(`読込失敗：${error.message}`, "error");
    return;
  }
  if (data) {
    try { achievements = parseData(data.data); cacheLocal(); localStorage.removeItem(PENDING_KEY); dirty = false; renderAll(); setSync(`クラウド読込：${formatDateTime(data.updated_at)}`); }
    catch (error) { setSync(`クラウドデータ不正：${error.message}`, "error"); }
    return;
  }
  const local = readLocal();
  if (local.length && !manual) {
    achievements = local; renderAll(); $("app").hidden = true; $("migration-dialog").hidden = false; setSync("移行方法を選択してください");
  } else {
    achievements = []; renderAll(); await saveCloud({ immediate: true });
  }
}

function switchScreen(name) {
  tabs.forEach(tab => tab.classList.toggle("active", tab.dataset.screen === name));
  Object.entries(screens).forEach(([key, element]) => element.classList.toggle("active", key === name));
  if (name === "edit") renderEditPicker();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function formatDateTime(value) {
  if (!value) return "未解除";
  const date = new Date(value); if (Number.isNaN(date.getTime())) return "日時不明";
  return new Intl.DateTimeFormat("ja-JP", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).format(date);
}

function toLocalValue(value) {
  if (!value) return ""; const date = new Date(value); if (Number.isNaN(date.getTime())) return "";
  const pad = number => String(number).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function visibleAchievements() {
  const query = searchInput.value.trim().toLocaleLowerCase("ja");
  const collator = new Intl.Collator("ja", { numeric: true, sensitivity: "base" });
  const mode = sortSelect.value;
  return achievements.filter(item => !query || [item.name, item.category, item.description].some(value => value.toLocaleLowerCase("ja").includes(query))).sort((a, b) => {
    if (mode === "name-asc") return collator.compare(a.name, b.name);
    if (mode === "name-desc") return collator.compare(b.name, a.name);
    if (mode === "category-asc") return collator.compare(a.category, b.category) || collator.compare(a.name, b.name);
    if (mode === "category-desc") return collator.compare(b.category, a.category) || collator.compare(a.name, b.name);
    if (mode === "status-unlocked") return Number(b.unlocked) - Number(a.unlocked) || collator.compare(a.name, b.name);
    if (mode === "status-locked") return Number(a.unlocked) - Number(b.unlocked) || collator.compare(a.name, b.name);
    const av = a.unlockedAt ? new Date(a.unlockedAt).getTime() : (mode === "date-desc" ? -Infinity : Infinity);
    const bv = b.unlockedAt ? new Date(b.unlockedAt).getTime() : (mode === "date-desc" ? -Infinity : Infinity);
    return mode === "date-asc" ? av - bv : bv - av;
  });
}

function renderAchievements() {
  const visible = visibleAchievements(); countElement.textContent = `${visible.length} / ${achievements.length}件`;
  emptyState.hidden = visible.length > 0;
  emptyState.textContent = achievements.length ? "条件に一致する実績がありません。" : "まだ実績がありません。「実績を作成」から追加してください。";
  listElement.replaceChildren(...visible.map(item => {
    const article = document.createElement("article"); article.className = `achievement ${item.unlocked ? "" : "locked"}`;
    let icon;
    if (item.iconDataUrl) { icon = new Image(); icon.className = "achievement-icon"; icon.alt = ""; icon.src = item.iconDataUrl; }
    else { icon = document.createElement("div"); icon.className = "achievement-icon placeholder"; icon.textContent = item.unlocked ? "★" : "?"; }
    const body = document.createElement("div"), title = document.createElement("h2"); title.textContent = item.name; body.append(title);
    if (item.description) { const description = document.createElement("p"); description.className = "description"; description.textContent = item.description; body.append(description); }
    const meta = document.createElement("div"); meta.className = "meta";
    [item.category, item.unlocked ? "解除済み" : "未解除"].filter(Boolean).forEach(value => { const badge = document.createElement("span"); badge.className = "badge"; badge.textContent = value; meta.append(badge); }); body.append(meta);
    const date = document.createElement("div"); date.className = "unlocked"; date.textContent = item.unlocked ? `解除日時：${formatDateTime(item.unlockedAt)}` : "未解除"; body.append(date); article.append(icon, body);
    if (!item.unlocked) { const button = document.createElement("button"); button.className = "unlock-btn"; button.type = "button"; button.dataset.unlockId = item.id; button.textContent = "解除する"; article.append(button); }
    return article;
  }));
}

function renderEditPicker(preferredId = "") {
  editEmpty.hidden = achievements.length > 0; editContent.hidden = achievements.length === 0;
  if (!achievements.length) { editSelect.replaceChildren(); return; }
  const current = preferredId || editSelect.value || achievements[0].id;
  editSelect.replaceChildren(...achievements.map(item => { const option = document.createElement("option"); option.value = item.id; option.textContent = `${item.name}（${item.unlocked ? "解除済み" : "未解除"}）`; return option; }));
  editSelect.value = achievements.some(item => item.id === current) ? current : achievements[0].id; loadEditForm(editSelect.value);
}

function renderAll() { renderAchievements(); renderEditPicker(); }
function loadEditForm(id) {
  const item = achievements.find(value => value.id === id); if (!item) return;
  editNameInput.value = item.name; editDescriptionInput.value = item.description; editCategoryInput.value = item.category; editIsUnlockedInput.checked = item.unlocked; editUnlockedAtInput.value = toLocalValue(item.unlockedAt);
  editIconInput.value = ""; editIconDataUrl = item.iconDataUrl; updateEditState(); updateEditPreview(); editError.textContent = "";
}
function updateCreateState() { unlockedDateField.hidden = !isUnlockedInput.checked; }
function updateEditState() { editUnlockedDateField.hidden = !editIsUnlockedInput.checked; }
function updateEditPreview() { editPreviewImage.hidden = !editIconDataUrl; editPreviewPlaceholder.hidden = Boolean(editIconDataUrl); editPreviewImage.src = editIconDataUrl || ""; }
function resetCreatePreview() { iconDataUrl = ""; iconInput.value = ""; previewImage.src = ""; previewImage.hidden = true; previewPlaceholder.hidden = false; }
function showToast(message) { toast.textContent = message; toast.classList.add("show"); clearTimeout(showToast.timer); showToast.timer = setTimeout(() => toast.classList.remove("show"), 2200); }

function resizeImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader(); reader.onerror = () => reject(new Error("画像を読み込めませんでした。"));
    reader.onload = () => { const image = new Image(); image.onerror = () => reject(new Error("画像形式を読み込めませんでした。")); image.onload = () => {
      const scale = Math.min(1, MAX_ICON_SIZE / Math.max(image.width, image.height)); const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.width * scale)); canvas.height = Math.max(1, Math.round(image.height * scale)); canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height); resolve(canvas.toDataURL("image/webp", .86));
    }; image.src = reader.result; }; reader.readAsDataURL(file);
  });
}

function mutationDone(message, preferredId) { renderAchievements(); renderEditPicker(preferredId); saveCloud(); showToast(message); }

tabs.forEach(tab => tab.addEventListener("click", () => switchScreen(tab.dataset.screen)));
searchInput.addEventListener("input", renderAchievements); sortSelect.addEventListener("change", renderAchievements);
isUnlockedInput.addEventListener("change", updateCreateState); editIsUnlockedInput.addEventListener("change", updateEditState); editSelect.addEventListener("change", () => loadEditForm(editSelect.value));
iconInput.addEventListener("change", async () => { const file = iconInput.files?.[0]; if (!file) return resetCreatePreview(); if (!file.type.startsWith("image/")) { formError.textContent = "画像ファイルを選択してください。"; return resetCreatePreview(); } try { iconDataUrl = await resizeImage(file); previewImage.src = iconDataUrl; previewImage.hidden = false; previewPlaceholder.hidden = true; } catch (error) { formError.textContent = error.message; resetCreatePreview(); } });
editIconInput.addEventListener("change", async () => { const file = editIconInput.files?.[0]; if (!file) return; if (!file.type.startsWith("image/")) { editError.textContent = "画像ファイルを選択してください。"; return; } try { editIconDataUrl = await resizeImage(file); updateEditPreview(); } catch (error) { editError.textContent = error.message; } });
$("remove-edit-icon").addEventListener("click", () => { editIconDataUrl = ""; editIconInput.value = ""; updateEditPreview(); });

form.addEventListener("submit", event => {
  event.preventDefault(); formError.textContent = ""; const name = nameInput.value.trim(); if (!name) { formError.textContent = "実績名を入力してください。"; return; }
  const unlocked = isUnlockedInput.checked; let unlockedAt = null;
  if (unlocked) { unlockedAt = unlockedAtInput.value ? new Date(unlockedAtInput.value).toISOString() : new Date().toISOString(); }
  const item = normalizeAchievement({ id: crypto.randomUUID?.(), name, description: descriptionInput.value.trim(), category: categoryInput.value.trim(), unlocked, unlockedAt, iconDataUrl, createdAt: new Date().toISOString() });
  achievements.push(item); try { cacheLocal(); } catch (error) { achievements.pop(); formError.textContent = error.message; return; }
  form.reset(); isUnlockedInput.checked = true; updateCreateState(); resetCreatePreview(); mutationDone("実績を登録しました。", item.id); switchScreen("list");
});

editForm.addEventListener("submit", event => {
  event.preventDefault(); editError.textContent = ""; const index = achievements.findIndex(item => item.id === editSelect.value); if (index < 0) return;
  const name = editNameInput.value.trim(); if (!name) { editError.textContent = "実績名を入力してください。"; return; }
  const old = achievements[index], unlocked = editIsUnlockedInput.checked;
  try { achievements[index] = normalizeAchievement({ ...old, name, description: editDescriptionInput.value.trim(), category: editCategoryInput.value.trim(), unlocked, unlockedAt: unlocked ? (editUnlockedAtInput.value ? new Date(editUnlockedAtInput.value).toISOString() : new Date().toISOString()) : null, iconDataUrl: editIconDataUrl, updatedAt: new Date().toISOString() }); cacheLocal(); }
  catch (error) { achievements[index] = old; editError.textContent = error.message; return; }
  mutationDone("実績を更新しました。", old.id); switchScreen("list");
});

$("delete-from-edit").addEventListener("click", () => { const target = achievements.find(item => item.id === editSelect.value); if (!target || !confirm(`「${target.name}」を削除しますか？`)) return; achievements = achievements.filter(item => item.id !== target.id); mutationDone("実績を削除しました。"); });
listElement.addEventListener("click", event => { const button = event.target.closest("[data-unlock-id]"); if (!button) return; const index = achievements.findIndex(item => item.id === button.dataset.unlockId); if (index < 0) return; achievements[index] = { ...achievements[index], unlocked: true, unlockedAt: new Date().toISOString(), updatedAt: new Date().toISOString() }; mutationDone("実績を解除しました。", achievements[index].id); });

$("export-button").addEventListener("click", () => { const payload = { format: "local-achievements", version: 2, exportedAt: new Date().toISOString(), achievements }; const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }); const href = URL.createObjectURL(blob), anchor = document.createElement("a"); anchor.href = href; anchor.download = `achievements-${new Date().toISOString().slice(0, 10)}.json`; anchor.click(); URL.revokeObjectURL(href); showToast("JSONをエクスポートしました。"); });
$("import-button").addEventListener("click", () => $("import-file").click());
$("import-file").addEventListener("change", async () => { const file = $("import-file").files?.[0]; $("import-file").value = ""; if (!file) return; try { const parsed = JSON.parse(await file.text()), imported = parseData(Array.isArray(parsed) ? parsed : parsed.achievements); if (!confirm(`${imported.length}件を読み込み、現在の実績を置き換えますか？`)) return; const previous = achievements; achievements = imported; try { cacheLocal(); } catch (error) { achievements = previous; throw error; } mutationDone("JSONをインポートしました。"); } catch (error) { alert(`インポートできませんでした。\n${error.message || "JSON形式を確認してください。"}`); } });

function authErrorMessage(error, action) {
  const message = (error?.message || "").toLowerCase();
  if (message.includes("invalid login credentials")) return "メールアドレスまたはパスワードが正しくありません。";
  if (message.includes("email not confirmed")) return "メールアドレスの確認が完了していません。確認メールをご確認ください。";
  if (message.includes("user already registered")) return "このメールアドレスはすでに登録されています。";
  if (message.includes("signup is disabled") || message.includes("signups not allowed")) return "現在、新規登録は受け付けていません。";
  if (message.includes("password should be at least")) return "パスワードが短すぎます。Supabaseで設定された最低文字数以上にしてください。";
  if (message.includes("invalid") && message.includes("email")) return "メールアドレスの形式を確認してください。";
  if (message.includes("rate limit") || error?.status === 429) return "試行回数が多すぎます。しばらく待ってからお試しください。";
  if (!navigator.onLine || message.includes("failed to fetch")) return "ネットワークに接続できません。通信状態を確認してください。";
  return `${action}に失敗しました。時間をおいてもう一度お試しください。`;
}

async function submitAuth(action) {
  const form = $("auth-form");
  if (!form.reportValidity()) return;
  const buttons = [$("email-login"), $("email-signup")];
  buttons.forEach(button => { button.disabled = true; });
  $("auth-error").textContent = "";
  try {
    if (!supabase) throw new Error("not configured");
    const credentials = { email: $("auth-email").value.trim(), password: $("auth-password").value };
    const { data, error } = action === "login"
      ? await supabase.auth.signInWithPassword(credentials)
      : await supabase.auth.signUp(credentials);
    if (error) throw error;
    if (action === "signup" && !data.session) $("auth-error").textContent = "登録確認メールを送信しました。メール内のリンクを開いてからログインしてください。";
  } catch (error) {
    $("auth-error").textContent = error.message === "not configured"
      ? ".env にSupabaseのURLとPublishable Keyを設定してください。"
      : authErrorMessage(error, action === "login" ? "ログイン" : "新規登録");
  } finally {
    buttons.forEach(button => { button.disabled = false; });
  }
}

$("auth-form").addEventListener("submit", event => { event.preventDefault(); submitAuth("login"); });
$("email-signup").addEventListener("click", () => submitAuth("signup"));
$("logout").addEventListener("click", async () => { if (dirty && navigator.onLine) await saveCloud({ immediate: true }); const { error } = await supabase.auth.signOut(); if (error) setSync(`ログアウト失敗：${error.message}`, "error"); });
$("reload-cloud").addEventListener("click", () => loadCloud({ manual: true })); $("retry-sync").addEventListener("click", () => saveCloud({ immediate: true }));
$("migrate-local").addEventListener("click", async () => { $("migrate-local").disabled = true; const ok = await saveCloud({ immediate: true }); if (ok) { $("migration-dialog").hidden = true; $("app").hidden = false; showToast("端末データをクラウドへ移行しました。"); } else $("migrate-local").disabled = false; });
$("start-empty").addEventListener("click", async () => { achievements = []; const ok = await saveCloud({ immediate: true }); if (ok) { $("migration-dialog").hidden = true; $("app").hidden = false; renderAll(); } });
window.addEventListener("online", () => setSync(dirty ? "オンライン復帰：再試行してください" : "オンライン")); window.addEventListener("offline", () => setSync("オフライン：変更は端末に一時保存されます", "error"));

async function applySession(session) {
  user = session?.user || null; $("auth-loading").hidden = true; $("login-screen").hidden = Boolean(user); $("app").hidden = !user; $("migration-dialog").hidden = true;
  if (!user) { achievements = []; renderAll(); return; }
  $("account-email").textContent = user.email || "ログイン中"; await loadCloud();
}

async function init() {
  updateCreateState(); renderAll();
  if ("serviceWorker" in navigator) window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(console.error));
  if (!supabase) { $("auth-loading").hidden = true; $("login-screen").hidden = false; $("auth-error").textContent = ".env にSupabase接続情報を設定してください。"; return; }
  const { data, error } = await supabase.auth.getSession(); if (error) { $("auth-error").textContent = `認証状態を確認できませんでした：${error.message}`; }
  await applySession(data.session);
  supabase.auth.onAuthStateChange((event, session) => { if (event === "SIGNED_IN" && session?.user?.id === user?.id) return; setTimeout(() => applySession(session), 0); });
}

init();

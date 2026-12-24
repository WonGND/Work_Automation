// 데이터베이스 (SQLite 파일 하나) · 스키마 · 공통 도우미
import { Database } from "bun:sqlite";
import { mkdirSync, existsSync, readdirSync, unlinkSync, statSync } from "node:fs";
import { join } from "node:path";

export let db: Database;
export let DATA_DIR = "";
export let BACKUP_DIR = "";
export let IMG_DIR = "";   // 0.6.0: 이슈 첨부 이미지 (DB 밖 · 자동 백업에 들어가지 않음)

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, login TEXT UNIQUE NOT NULL, name TEXT NOT NULL, title TEXT DEFAULT '',
  part TEXT DEFAULT '', role TEXT NOT NULL CHECK (role IN ('member','pl','lead','exec','master')),
  pw TEXT NOT NULL, must_change INTEGER DEFAULT 1, active INTEGER DEFAULT 1, ord INTEGER DEFAULT 0,
  fails INTEGER DEFAULT 0, locked_until TEXT, created TEXT DEFAULT (datetime('now','localtime')));
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS grades (name TEXT PRIMARY KEY, pct REAL, ord INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS parts (name TEXT PRIMARY KEY, ord INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS models (
  id INTEGER PRIMARY KEY, name TEXT UNIQUE NOT NULL, part TEXT DEFAULT '', grade TEXT DEFAULT '', phase TEXT DEFAULT '',
  customer TEXT DEFAULT '', sop TEXT, active INTEGER DEFAULT 1, ord INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS holidays (date TEXT PRIMARY KEY, name TEXT DEFAULT '');
CREATE TABLE IF NOT EXISTS categories (id INTEGER PRIMARY KEY, big TEXT, mid TEXT, name TEXT UNIQUE, ord INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS leaves (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, start TEXT NOT NULL, end TEXT);
CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('통상','기타','휴가','조퇴')),
  model_id INTEGER, title TEXT NOT NULL, progress INTEGER, start TEXT, target TEXT, done TEXT,
  importance TEXT DEFAULT '', category TEXT DEFAULT '', note TEXT DEFAULT '', fixed INTEGER DEFAULT 0,
  hidden INTEGER DEFAULT 0, ord INTEGER DEFAULT 0,
  created TEXT DEFAULT (datetime('now','localtime')), updated TEXT DEFAULT (datetime('now','localtime')));
CREATE TABLE IF NOT EXISTS task_hours (task_id INTEGER NOT NULL, date TEXT NOT NULL, hours REAL NOT NULL, PRIMARY KEY (task_id, date));
CREATE TABLE IF NOT EXISTS issues (
  id INTEGER PRIMARY KEY, no TEXT UNIQUE NOT NULL, model_id INTEGER, title TEXT NOT NULL, source TEXT DEFAULT '',
  occurred TEXT, target TEXT, stage INTEGER DEFAULT 1, status_text TEXT DEFAULT '', delay_reason TEXT DEFAULT '',
  note TEXT DEFAULT '', cause TEXT DEFAULT '', plan TEXT DEFAULT '', importance TEXT DEFAULT '', done TEXT,
  created_by INTEGER, hidden INTEGER DEFAULT 0, hidden_reason TEXT DEFAULT '',
  created TEXT DEFAULT (datetime('now','localtime')), updated TEXT DEFAULT (datetime('now','localtime')));
CREATE TABLE IF NOT EXISTS issue_members (
  issue_id INTEGER NOT NULL, user_id INTEGER NOT NULL, role TEXT NOT NULL CHECK (role IN ('정','부1','부2')),
  duty TEXT DEFAULT '', category TEXT DEFAULT '', PRIMARY KEY (issue_id, role));
CREATE TABLE IF NOT EXISTS issue_logs (
  issue_id INTEGER NOT NULL, user_id INTEGER NOT NULL, date TEXT NOT NULL, hours REAL DEFAULT 0, text TEXT DEFAULT '',
  updated TEXT DEFAULT (datetime('now','localtime')), PRIMARY KEY (issue_id, user_id, date));
CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY, at TEXT DEFAULT (datetime('now','localtime')), user_id INTEGER, action TEXT, target TEXT, detail TEXT);
CREATE TABLE IF NOT EXISTS task_notes (task_id INTEGER NOT NULL, date TEXT NOT NULL, text TEXT DEFAULT '', updated TEXT DEFAULT (datetime('now','localtime')), PRIMARY KEY (task_id, date));
-- 0.8.0: 한 칸(업무 · 날짜)의 시간을 모델별로 나눈 것 (다중 모델 업무 · 외근). model_id 0 = 공통. 합계 = task_hours.hours
CREATE TABLE IF NOT EXISTS task_splits (task_id INTEGER NOT NULL, date TEXT NOT NULL, model_id INTEGER NOT NULL, hours REAL NOT NULL, text TEXT DEFAULT '', PRIMARY KEY (task_id, date, model_id));
CREATE TABLE IF NOT EXISTS user_prefs (user_id INTEGER NOT NULL, key TEXT NOT NULL, value TEXT, PRIMARY KEY (user_id, key));
CREATE INDEX IF NOT EXISTS ix_th_date ON task_hours(date);
CREATE INDEX IF NOT EXISTS ix_il_user ON issue_logs(user_id, date);
CREATE INDEX IF NOT EXISTS ix_tasks_user ON tasks(user_id);
`;

export function openDb(dataDir: string) {
  DATA_DIR = dataDir;
  BACKUP_DIR = join(dataDir, "백업");
  mkdirSync(dataDir, { recursive: true });
  mkdirSync(BACKUP_DIR, { recursive: true });
  IMG_DIR = join(dataDir, "이미지");
  mkdirSync(IMG_DIR, { recursive: true });
  db = new Database(join(dataDir, "업무관리.db"), { create: true });
  db.exec(SCHEMA);
  migrate();
  return db;
}

export function q<T = any>(sql: string, ...p: any[]): T[] { return db.query(sql).all(...p) as T[]; }
export function q1<T = any>(sql: string, ...p: any[]): T | null { return (db.query(sql).get(...p) as T) ?? null; }
export function run(sql: string, ...p: any[]) { return db.query(sql).run(...p); }

export function getSetting(k: string, def = ""): string {
  const r = q1<{ value: string }>("SELECT value FROM settings WHERE key=?", k);
  return r ? r.value : def;
}
export function setSetting(k: string, v: string) {
  run("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", k, v);
}

export function audit(userId: number | null, action: string, target: string, detail: any) {
  run("INSERT INTO audit(user_id,action,target,detail) VALUES(?,?,?,?)", userId, action, target,
    typeof detail === "string" ? detail : JSON.stringify(detail));
}

// ── 백업: 데이터베이스 파일 통째로 복사 (VACUUM INTO) · 최근 90개 보관 ──
export function backup(tag: string): string {
  const now = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  const nm = `${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}_${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}_${tag}.db`;
  const file = join(BACKUP_DIR, nm);
  if (existsSync(file)) return nm;
  db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  const all = readdirSync(BACKUP_DIR).filter(f => f.endsWith(".db")).sort();
  for (const f of all.slice(0, Math.max(0, all.length - 90))) { try { unlinkSync(join(BACKUP_DIR, f)); } catch {} }
  setSetting("last_backup", nm);
  return nm;
}
export function listBackups() {
  return readdirSync(BACKUP_DIR).filter(f => f.endsWith(".db")).sort().reverse()
    .map(f => ({ name: f, size: statSync(join(BACKUP_DIR, f)).size }));
}

// 0.2.0: 열 추가 (있는 데이터는 그대로 둠)
function addCol(table: string, col: string, def: string) {
  const cols = (db.query(`PRAGMA table_info(${table})`).all() as any[]).map(c => c.name);
  if (!cols.includes(col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
}
// 0.8.3: 임원(exec) — 예전 DB의 users 표는 권한 검사(CHECK)에 exec가 없어 표를 새로 만들어 그대로 옮긴다 (id · 모든 열 그대로, 옮기기 전 백업)
function usersAllowExec() {
  const sql = (db.query("SELECT sql FROM sqlite_master WHERE type='table' AND name='users'").get() as any)?.sql || "";
  if (!sql || sql.includes("'exec'")) return;
  const n0 = (db.query("SELECT COUNT(*) n FROM users").get() as any).n;
  if (n0) backup("0.8.3_임원추가_전");
  const cols = (db.query("PRAGMA table_info(users)").all() as any[]).map(c => `"${c.name}"`).join(",");
  const newSql = sql.replace(/^CREATE TABLE\s+"?users"?/i, "CREATE TABLE users_083").replace("'lead','master'", "'lead','exec','master'");
  if (!newSql.startsWith("CREATE TABLE users_083") || !newSql.includes("'exec'")) throw new Error("users 표 바꾸기 실패: 구조가 예상과 다릅니다 (데이터는 그대로)");
  db.exec("PRAGMA foreign_keys=OFF");
  db.exec("BEGIN IMMEDIATE");
  try {
    db.exec(newSql);
    db.exec(`INSERT INTO users_083(${cols}) SELECT ${cols} FROM users`);
    const n1 = (db.query("SELECT COUNT(*) n FROM users_083").get() as any).n;
    if (n1 !== n0) throw new Error(`users 옮기기 건수 불일치 ${n0} → ${n1}`);
    db.exec("DROP TABLE users");
    db.exec("ALTER TABLE users_083 RENAME TO users");
    db.exec("COMMIT");
  } catch (e) { try { db.exec("ROLLBACK"); } catch {} throw e; }
  finally { db.exec("PRAGMA foreign_keys=ON"); }
}
function migrate() {
  addCol("tasks", "assigned_by", "INTEGER");          // PL이 지정해서 내려준 업무 (지정한 사람)
  addCol("tasks", "assign_group", "TEXT DEFAULT ''"); // 여러 명에게 한 번에 지정한 묶음
  addCol("issue_members", "ord", "INTEGER DEFAULT 0");
  addCol("tasks", "fixed_key", "TEXT DEFAULT ''");
  addCol("users", "email", "TEXT DEFAULT ''");
  addCol("tasks", "excel_key", "TEXT DEFAULT ''");
  addCol("users", "joined", "TEXT");                   // 0.5.6: 입사일 (이전 날짜는 기준 시간 · 미입력에서 빠짐)
  addCol("users", "left_on", "TEXT");                  // 0.5.6: 퇴사일 (다음 날부터 로그인 막힘 · 목록에서 숨김 · 기록은 남음)     // 0.5.1: 엑셀 행 (사람|행번호) — 엑셀에서 업무명을 바꿔도 같은 업무로 맞춤          // 0.3.0: 비밀번호 찾기용 회사 메일
  // 0.6.0: 이슈 4칸 (현상 = status_text · 원인 분석 = cause · 개선검토 = plan · 검증 및 적용 = verify) · 칸별 마지막 수정 · 첨부 이미지 파일 이름 · 모델 숨김
  addCol("issues", "verify", "TEXT DEFAULT ''");
  addCol("issues", "box_meta", "TEXT DEFAULT '{}'");
  addCol("issues", "image", "TEXT DEFAULT ''");
  addCol("issues", "image_at", "TEXT DEFAULT ''");
  addCol("models", "hidden", "INTEGER DEFAULT 0");
  // 0.7.2: 이슈 4칸 템플릿 항목 (1-1 ~ 4-5) { "1-1": "글", ... } · 예전 4칸 글(status_text 등)은 '이전 기록'으로 그대로 둠
  addCol("issues", "items", "TEXT DEFAULT '{}'");
  // 0.7.6: 파일 서버의 이슈 폴더 (/share 기준 상대 경로, 예: G8/26-012 고객사 ...) · 비어 있으면 아직 없음
  addCol("issues", "folder", "TEXT DEFAULT ''");
  // 0.8.0: 한 업무에 모델 여러 개 (JSON 배열 · 2개 이상일 때만). model_id 는 첫 모델 (예전 화면 · 엑셀과 맞춤)
  addCol("tasks", "models", "TEXT DEFAULT ''");
  db.exec(`CREATE TABLE IF NOT EXISTS notifs (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, kind TEXT, text TEXT, link TEXT DEFAULT '', created TEXT DEFAULT (datetime('now','localtime')), read INTEGER DEFAULT 0);
    CREATE INDEX IF NOT EXISTS ix_notif_user ON notifs(user_id, read);
    CREATE TABLE IF NOT EXISTS pw_resets (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, code_hash TEXT, expires TEXT, tries INTEGER DEFAULT 0, used INTEGER DEFAULT 0, created TEXT DEFAULT (datetime('now','localtime')));`);   // 0.7.0: 가운데 팝업(pop · ack) · 공지 · 지정 업무 요약 · 새로 지정/바뀐 표시(빨간 점: 1 = 새 것, 2 = 탭은 봄, 0 = 봄)
  addCol("notifs", "pop", "INTEGER DEFAULT 0");
  addCol("notifs", "ack", "INTEGER DEFAULT 0");
  addCol("notifs", "data", "TEXT DEFAULT ''");
  addCol("tasks", "summary", "TEXT DEFAULT ''");
  addCol("tasks", "flag", "INTEGER DEFAULT 0");
  addCol("issue_members", "flag", "INTEGER DEFAULT 0");
  // 0.8.3: 임원 · 임시 권한(돌아갈 권한 · 돌아가는 날) · 계정 목록에서 삭제(기록은 남음)
  usersAllowExec();
  addCol("users", "role_back", "TEXT DEFAULT ''");
  addCol("users", "role_until", "TEXT DEFAULT ''");
  addCol("users", "removed", "INTEGER DEFAULT 0");
  addCol("users", "removed_at", "TEXT DEFAULT ''");
  // 0.8.4: 이슈 하위 업무 (업무가 이슈 아래에 붙음 · 시간은 업무 시간 표 그대로)
  addCol("tasks", "issue_id", "INTEGER");
  db.exec(`CREATE TABLE IF NOT EXISTS notices (id INTEGER PRIMARY KEY, kind TEXT DEFAULT '공지', from_id INTEGER, title TEXT, body TEXT DEFAULT '', target TEXT DEFAULT '{}', target_label TEXT DEFAULT '',
      status TEXT DEFAULT 'sent', version TEXT DEFAULT '', created TEXT DEFAULT (datetime('now','localtime')), sent_at TEXT);
    CREATE TABLE IF NOT EXISTS notice_recv (notice_id INTEGER NOT NULL, user_id INTEGER NOT NULL, PRIMARY KEY (notice_id, user_id));`);
  // 0.2.1: 기본 행 구분 (이름을 고쳐도 같은 행)
  db.exec(`CREATE TABLE IF NOT EXISTS requests (id INTEGER PRIMARY KEY, from_id INTEGER NOT NULL, to_id INTEGER NOT NULL, text TEXT NOT NULL,
    status TEXT DEFAULT '대기', reply TEXT DEFAULT '', created TEXT DEFAULT (datetime('now','localtime')), updated TEXT DEFAULT (datetime('now','localtime')), hidden_from INTEGER DEFAULT 0, hidden_to INTEGER DEFAULT 0);
    CREATE INDEX IF NOT EXISTS ix_req_to ON requests(to_id, status);`);
  addCol("notices", "deleted_at", "TEXT DEFAULT ''");   // 0.8.6: 공지 삭제 (지운 것은 숨김 · 마스터가 되살림) — notices 표를 만든 뒤에
  addCol("notices", "deleted_by", "INTEGER");
}

// 알림 (우상단 🔔)
// opt.pop = 화면 가운데 팝업으로도 띄움 (받은 사람이 '확인'을 누를 때까지) · opt.data = 팝업에 보일 내용
export function notify(userIds: number | number[], kind: string, text: string, link = "", opt: { pop?: boolean; data?: any } = {}) {
  for (const u of ([] as number[]).concat(userIds)) if (u) db.query("INSERT INTO notifs(user_id,kind,text,link,pop,data) VALUES(?,?,?,?,?,?)").run(u, kind, text, link, opt.pop ? 1 : 0, opt.data ? JSON.stringify(opt.data) : "");
}

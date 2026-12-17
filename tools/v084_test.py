# 0.8.4 시험: 이슈 하위 업무 (지정 · 권한 · 시간 표 · 이슈 투입 합산 · 이슈에 붙이기/떼기) · 마스터 파트 이슈 · 일을 준 사람
# 사용: python3 -I v084_test.py <주소> <계정표> <seed.json> <DB>
import sys, json, urllib.request, http.cookiejar, sqlite3
BASE, ACC, SEED, DB = sys.argv[1:5]
ok = bad = 0
def check(n, c, i=""):
    global ok, bad
    if c: ok += 1
    else: bad += 1; print("  ✗", n, str(i)[:300])
class S:
    def __init__(s): s.op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    def req(s, m, p, b=None):
        r = urllib.request.Request(BASE + urllib.request.quote(p, safe="/?=&"), data=None if b is None else json.dumps(b, ensure_ascii=False).encode(), method=m, headers={"content-type": "application/json", "x-req": "1"})
        try:
            with s.op.open(r) as res: return res.status, json.loads(res.read())
        except urllib.error.HTTPError as e:
            try: return e.code, json.loads(e.read())
            except Exception: return e.code, {}
lines = open(ACC, encoding="utf-8-sig").read().splitlines()
acc = {l.split("\t")[0]: l.split("\t")[1] for l in lines[1:]}
def login(n):
    s = S(); st, d = s.req("POST", "/api/login", {"login": n, "pw": acc[n]})
    if st == 401: st, d = s.req("POST", "/api/login", {"login": n, "pw": "Test!2345"}); acc[n] = "Test!2345"
    if d.get("must_change"): s.req("POST", "/api/password", {"old": acc[n], "new": "Test!2345"}); acc[n] = "Test!2345"
    return s
seed = json.load(open(SEED, encoding="utf-8")); MAS = seed.get("master") or "홍길동"
adm = login(MAS); M = adm.req("GET", "/api/meta")[1]; today = M["today"]
users = M["users"]; alive = [u for u in users if u["active"] and not u["gone"]]
issues = adm.req("GET", "/api/issues?scope=all")[1]
open_iss = [i for i in issues if not i.get("done") and (i.get("stage") or 1) < 6 and i.get("part")]
pls = [u for u in alive if u["role"] == "pl"]
# PL과 그 파트 진행 이슈
iss = pl = None
for i in open_iss:
    p = next((u for u in pls if u["part"] == i["part"]), None)
    if p: iss, pl = i, p; break
check("시험용 이슈 · PL 있음", iss and pl)
mem_ids = {m["user_id"] for m in iss["members"]}
A = next(u for u in alive if u["role"] == "member" and u["id"] not in mem_ids)
lead = next(u for u in alive if u["role"] == "lead")
other_pl = next((u for u in pls if u["part"] != pl["part"]), None)
spl, sa, sl = login(pl["login"]), login(A["login"]), login(lead["login"])
# 마스터 파트 이슈 · 고르기 목록
st, d = adm.req("GET", f"/api/issues?scope=part&part={iss['part']}")
check("마스터 파트 이슈 보기", st == 200 and any(x["id"] == iss["id"] for x in d), st)
st, pk = spl.req("GET", "/api/issues?scope=pick&manage=1")
check("PL 고르기 목록 = 우리 파트만", st == 200 and pk and all(x["part"] == pl["part"] for x in pk), pk[:2] if isinstance(pk, list) else pk)
st, pk2 = sl.req("GET", "/api/issues?scope=pick&manage=1")
check("팀장 고르기 목록 = 모든 진행 이슈", st == 200 and len(pk2) >= len(pk))
# 하위 업무 지정
st, d = spl.req("POST", "/api/assign", {"user_ids": [A["id"]], "title": "파형 측정 정리", "issue_id": iss["id"], "target": today, "summary": "하위 요약"})
check("PL → 하위 업무 지정", st == 200, d)
if other_pl:
    st, d = login(other_pl["login"]).req("POST", "/api/assign", {"user_ids": [A["id"]], "title": "남의 파트", "issue_id": iss["id"]})
    check("다른 파트 PL은 거절", st == 403, d)
st, d = sl.req("POST", "/api/assign", {"user_ids": [A["id"]], "title": "팀장 지시 하위", "issue_id": iss["id"]})
check("팀장 → 하위 업무 지정", st == 200, d)
st, d = adm.req("POST", "/api/assign", {"user_ids": [lead["id"]], "title": "팀장에게 하위", "issue_id": iss["id"]})
check("마스터 → 팀장 하위 업무", st == 200, d)
db = sqlite3.connect(DB, timeout=10)
rows = db.execute("select id, model_id, issue_id, assigned_by from tasks where issue_id=? and user_id=? order by id", (iss["id"], A["id"])).fetchall()
check("하위 업무 2건 · 모델 = 이슈 모델", len(rows) == 2 and all(r[1] == iss["model_id"] for r in rows), rows)
sub1 = rows[0][0]
# 받는 사람 화면
st, n = sa.req("GET", "/api/notifs"); nl = n if isinstance(n, list) else n.get("list", n.get("items", []))
check("알림에 이슈 번호", any(iss["no"] in x.get("text", "") for x in nl))
w = sa.req("GET", f"/api/week?user={A['id']}&from={today}")[1]
r = next((x for x in w["rows"] if x["type"] == "task" and x["id"] == sub1), None)
check("시간 표에 하위 업무 줄 (이슈 정보)", r and r.get("issueId") == iss["id"] and r.get("issueNo") == iss["no"], r)
st, d = sa.req("GET", f"/api/issues/{iss['id']}")
check("하위 업무 받은 사람은 이슈 읽기", st == 200 and d.get("mySub") and not d.get("canManage"), st)
st, d = sa.req("PUT", "/api/hours", {"type": "task", "id": sub1, "date": today, "hours": 2, "text": "측정함"})
check("하위 업무 시간 입력", st == 200, d)
st, d = adm.req("GET", f"/api/issues/{iss['id']}")
hA = next((x["h"] for x in d["hours"] if x["user_id"] == A["id"]), 0)
check("이슈 담당별 투입에 하위 업무 시간", hA >= 2, d["hours"])
check("이슈 기록에 하위 업무 (sub)", any(l.get("sub") == "파형 측정 정리" and l["hours"] == 2 for l in d["logs"]))
check("이슈 하위 업무 목록", len([s for s in d["subs"] if s["user_id"] == A["id"]]) == 2 and any(s["h"] == 2 for s in d["subs"]), d["subs"])
il = db.execute("select count(*) from issue_logs where issue_id=? and user_id=?", (iss["id"], A["id"])).fetchone()[0]
check("issue_logs 에는 안 들어감 (이중 집계 없음)", il == 0, il)
st, d = spl.req("GET", f"/api/tasks/{sub1}")
check("PL(이슈 관리자)이 하위 업무 보기", st == 200, d)
st, rv = sl.req("GET", "/api/recv")
check("팀장 받은 업무에 이슈 번호", any(t.get("issue_no") == iss["no"] for t in rv), rv)
st, d = sa.req("GET", "/api/dashboard?per=week") if False else (200, None)
# 이슈에 붙이기 · 떼기
st, t = sa.req("POST", "/api/tasks", {"kind": "통상", "title": "내 업무 붙이기 시험"})
tid = t["id"]
other = next((i for i in open_iss if i["id"] != iss["id"] and A["id"] not in {m["user_id"] for m in i["members"]}), None)
if other:
    st, d = sa.req("PUT", f"/api/tasks/{tid}", {"issue_id": other["id"]})
    check("볼 수 없는 이슈에는 못 붙임", st == 403, d)
st, d = sa.req("PUT", f"/api/tasks/{tid}", {"issue_id": iss["id"], "title": "내 업무 붙이기 시험"})
check("하위 업무가 있는 이슈에 붙이기", st == 200 and d.get("issue_id") == iss["id"] and d.get("model_id") == iss["model_id"], d)
st, d = sa.req("PUT", f"/api/tasks/{tid}", {"issue_id": None, "title": "내 업무 붙이기 시험"})
check("떼기 (모델은 그대로)", st == 200 and d.get("issue_id") is None and d.get("model_id") == iss["model_id"], d)
st, d = sa.req("PUT", f"/api/tasks/{tid}", {"kind": "기타", "issue_id": iss["id"]})
check("기타 업무는 하위 업무 불가", st == 400, d)
# 마스터 일을 준 사람
st, g = adm.req("GET", "/api/assign/given")
check("마스터 일을 준 사람", st == 200 and any(u["id"] == lead["id"] for u in g), g)
# 기존 업무 · 시간 그대로
print(f"0.8.4 시험: 통과 {ok} · 실패 {bad}")
# ── 업무 지정 메일 (시험 메일 서버 smtp_sink.py 127.0.0.1:2525 · 폴더 /tmp/mails) ──
import os, glob, time, email
from email import policy
MD = "/tmp/mails"
if os.path.isdir(MD):
    for f in glob.glob(MD + "/*"): os.remove(f)
    adm.req("PUT", "/api/admin/mail", {"smtp_host": "127.0.0.1", "smtp_port": "2525", "smtp_secure": "0", "smtp_user": "", "smtp_tls_check": "0", "mail_from": "업무관리 <noreply@test.local>", "mail_domain": ""})
    st, d = adm.req("GET", "/api/admin/mail")
    check("메일 기본값: 전체 스위치 꺼짐 · 개인 기본 켜짐 · 처음 지정할 때만", d.get("mail_assign") == "0" and d.get("mail_assign_default") == "1" and d.get("mail_assign_change") == "0", d)
    db.execute("update users set email=? where id=?", ("a@test.local", A["id"])); db.execute("update users set email=? where id=?", ("lead@test.local", lead["id"])); db.commit()
    spl.req("POST", "/api/assign", {"user_ids": [A["id"]], "title": "메일 꺼짐 시험", "issue_id": iss["id"]}); time.sleep(1.5)
    check("업무 메일 꺼져 있으면 안 보냄", not glob.glob(MD + "/*"))
    adm.req("PUT", "/api/admin/mail", {"mail_assign": "1", "mail_assign_default": "0", "mail_assign_change": "0"})
    spl.req("POST", "/api/assign", {"user_ids": [A["id"]], "title": "기본값 꺼짐 시험"}); time.sleep(1.5)
    check("개인 기본값 꺼짐 → 안 보냄", not glob.glob(MD + "/*"))
    sa.req("PUT", "/api/prefs", {"mailAssign": True})
    st, d = spl.req("POST", "/api/assign", {"user_ids": [A["id"], lead["id"]] if False else [A["id"]], "title": "메일 받기 시험", "issue_id": iss["id"], "target": today, "summary": "요약 메일"}); time.sleep(2)
    fs = glob.glob(MD + "/*")
    body = ""
    if fs:
        raw = open(fs[0], "rb").read(); msg = email.message_from_bytes(raw.split(b"\n", 1)[1], policy=policy.default)
        body = msg.get_body(preferencelist=("plain",)).get_content(); subj = str(msg["subject"])
    check("본인이 켜면 메일 1통", len(fs) == 1, fs)
    check("메일 내용 (이슈 · 업무 · 요약 · 목표일 · 바로 가기)", iss["no"] in body and "메일 받기 시험" in body and "요약 메일" in body and today in body and "#/me" in body, body[:400])
    for f in fs: os.remove(f)
    tid2 = db.execute("select id from tasks where title='메일 받기 시험'").fetchone()[0]
    spl.req("PUT", f"/api/tasks/{tid2}", {"title": "메일 받기 시험", "target": "2099-01-01"}); time.sleep(1.5)
    check("변경 메일은 설정 꺼짐 → 안 보냄", not glob.glob(MD + "/*"))
    adm.req("PUT", "/api/admin/mail", {"mail_assign_change": "1"})
    spl.req("PUT", f"/api/tasks/{tid2}", {"title": "메일 받기 시험", "target": "2099-01-02"}); time.sleep(1.5)
    check("변경 메일 켜면 보냄", len(glob.glob(MD + "/*")) == 1)
    for f in glob.glob(MD + "/*"): os.remove(f)
    adm.req("PUT", "/api/admin/mail", {"mail_assign_default": "1"})
    adm.req("POST", "/api/assign", {"user_ids": [lead["id"]], "title": "팀장 기본값 켜짐"}); time.sleep(1.5)
    fs = glob.glob(MD + "/*")
    check("기본값 켜짐 → 팀장에게 (링크 #/recv)", len(fs) == 1 and b"#/recv" in open(fs[0], "rb").read() or (len(fs) == 1 and "recv" in email.message_from_bytes(open(fs[0], "rb").read().split(b"\n", 1)[1], policy=policy.default).get_body(preferencelist=("plain",)).get_content()), fs)
    for f in glob.glob(MD + "/*"): os.remove(f)
    adm.req("PUT", "/api/admin/mail", {"smtp_port": "2599"})   # 없는 서버
    st, d = spl.req("POST", "/api/assign", {"user_ids": [A["id"]], "title": "메일 실패 시험"}); time.sleep(3)
    check("메일 서버가 죽어도 지정은 됨", st == 200, d)
    au = adm.req("GET", "/api/admin/audit?limit=30")[1]
    check("실패는 변경 기록에", any(a["action"] == "업무 메일 실패" for a in au), [a["action"] for a in au][:10])
    print(f"0.8.4 시험 (메일 포함): 통과 {ok} · 실패 {bad}")

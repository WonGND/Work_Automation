# 0.8.3 시험: 임원 권한 · 받은 업무 · 임원/팀장 간 업무 지정 · 요청 대상 임원 · 임시 권한 · 계정 삭제(기록 유지)
# 사용: python3 -I v083_test.py <주소> <계정표> <seed.json> <DB> <단계 1|2>
#   단계 2: 서버를 다시 켠 뒤 (임시 권한 끝난 날을 DB에서 오늘로 바꿔 둔 상태) 되돌아갔는지 확인
import sys, json, urllib.request, http.cookiejar, sqlite3, datetime
BASE, ACC, SEED, DB, STEP = sys.argv[1:6]
ok = bad = 0
def check(n, c, i=""):
    global ok, bad
    if c: ok += 1
    else: bad += 1; print("  ✗", n, i)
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
def save_acc():
    open(ACC, "w", encoding="utf-8").write("\n".join([lines[0]] + [f"{k}\t{v}" for k, v in acc.items()]) + "\n")
def login(n):
    s = S(); st, d = s.req("POST", "/api/login", {"login": n, "pw": acc[n]})
    if st == 401 and acc[n] != "Test!2345": acc[n] = "Test!2345"; st, d = s.req("POST", "/api/login", {"login": n, "pw": acc[n]})
    if d.get("must_change"): s.req("POST", "/api/password", {"old": acc[n], "new": "Test!2345"}); acc[n] = "Test!2345"; save_acc()
    return s, st, d
seed = json.load(open(SEED, encoding="utf-8"))
MAS = seed.get("master") or "홍길동"
adm = login(MAS)[0]
def meta(s=adm): return s.req("GET", "/api/meta")[1]
U = lambda login_: next(u for u in meta()["users"] if u["login"] == login_)
today = meta()["today"]
tomorrow = (datetime.date.fromisoformat(today) + datetime.timedelta(days=2)).isoformat()

if STEP == "1":
    lead_u = next(u for u in meta()["users"] if u["role"] == "lead")
    lead = login(lead_u["login"])[0]
    # 계정 만들기 · 권한 보호
    st, d = lead.req("POST", "/api/admin/users", {"login": "임원X", "name": "임원X 상무", "role": "exec"})
    check("팀장은 임원 계정을 못 만듦", st == 403, d)
    for lg, nm, rl in [("임원1", "임원1 전무", "exec"), ("임원2", "임원2 상무", "exec"), ("팀장2", "팀장2 팀장", "lead"), ("임시1", "임시1 연구원", "member")]:
        st, d = adm.req("POST", "/api/admin/users", {"login": lg, "name": nm, "role": rl, "part": "" if rl != "member" else meta()["parts"][0]})
        check(f"마스터가 {lg} 만들기", st == 200, d); acc[lg] = d.get("temp", "")
    save_acc()
    e1u, e2u, l2u, tmpu = U("임원1"), U("임원2"), U("팀장2"), U("임시1")
    mem_u = next(u for u in meta()["users"] if u["role"] == "member" and u["active"] and not u["gone"] and u["login"] != "임시1")
    pl_u = next(u for u in meta()["users"] if u["role"] == "pl")
    st, d = lead.req("PUT", f"/api/admin/users/{mem_u['id']}", {"role": "exec"})
    check("팀장은 임원 권한을 못 줌", st == 403 and "임원" in d.get("error", ""), d)
    st, d = lead.req("POST", f"/api/admin/users/{e1u['id']}/reset", {})
    check("팀장은 임원 계정 비밀번호 초기화 못 함", st == 403, d)
    e1, st, d = login("임원1"); check("임원 로그인", st == 200, d)
    e2 = login("임원2")[0]; l2 = login("팀장2")[0]
    m1 = meta(e1)
    check("임원 권한: 관리 · 개인 업무 화면 없음 · 지정 가능", m1["perms"]["admin"] and not m1["perms"]["sheet"] and m1["perms"]["assign"], m1["perms"])
    st, d = e1.req("POST", f"/api/admin/users/{e2u['id']}/reset", {})
    check("임원은 다른 임원 계정 고칠 수 있음", st == 200, d); acc["임원2"] = d.get("temp"); save_acc(); e2 = login("임원2")[0]
    st, d = e1.req("PUT", f"/api/admin/users/{mem_u['id']}", {"role": "exec"})
    check("임원도 임원 권한은 못 줌 (마스터만)", st == 403, d)
    st, d = e1.req("GET", "/api/dashboard?per=month")
    check("임원 업무로드 보기", st == 200, d)
    names = {p["name"] for p in d.get("people", [])}
    check("업무로드에 임원 · 팀장 안 들어감", not ({"임원1 전무", "임원2 상무", "팀장2 팀장"} & names), names)
    # 업무 지정
    st, d = e1.req("POST", "/api/assign", {"user_ids": [e2u["id"], lead_u["id"]], "title": "임원→임원·팀장 지시", "target": tomorrow, "summary": "요약A"})
    check("임원 → 임원 · 팀장 지정", st == 200 and len(d.get("to", [])) == 2, d)
    st, d = lead.req("POST", "/api/assign", {"user_ids": [l2u["id"]], "title": "팀장→팀장 지시"})
    check("팀장 → 팀장 지정", st == 200, d)
    st, d = lead.req("POST", "/api/assign", {"user_ids": [e1u["id"]], "title": "팀장→임원 보고 건"})
    check("팀장 → 임원 지정", st == 200, d)
    st, d = lead.req("POST", "/api/assign", {"user_ids": [lead_u["id"]], "title": "나에게"})
    check("팀장 → 자기 자신 지정 불가", st == 403, d)
    st, d = adm.req("POST", "/api/assign", {"user_ids": [l2u["id"]], "title": "마스터→팀장"})
    check("마스터 → 팀장 지정", st == 200, d)
    pl = login(pl_u["login"])[0]
    st, d = pl.req("POST", "/api/assign", {"user_ids": [lead_u["id"]], "title": "PL→팀장"})
    check("PL → 팀장 지정 불가 (요청으로)", st == 403, d)
    st, d = pl.req("POST", "/api/assign", {"user_ids": [e1u["id"]], "title": "PL→임원"})
    check("PL → 임원 지정 불가", st == 403, d)
    st, d = e1.req("POST", "/api/assign", {"user_ids": [mem_u["id"]], "title": "임원→팀원"})
    check("임원 → 팀원 지정 (예전처럼)", st == 200, d)
    # 받은 업무
    st, r2 = e2.req("GET", "/api/recv")
    check("임원2 받은 업무", st == 200 and any(t["title"] == "임원→임원·팀장 지시" and t["assigned_name"] == "임원1 전무" for t in r2), r2)
    st, rl = lead.req("GET", "/api/recv")
    check("팀장 받은 업무", any(t["title"] == "임원→임원·팀장 지시" for t in rl), rl)
    st, rl2 = l2.req("GET", "/api/recv")
    check("팀장2 받은 업무 2건 (팀장 · 마스터)", sorted(t["title"] for t in rl2) == ["마스터→팀장", "팀장→팀장 지시"], rl2)
    n2 = e2.req("GET", "/api/notifs")[1]
    nl = n2 if isinstance(n2, list) else n2.get("list", n2.get("items", []))
    check("임원2 알림 링크 = 받은 업무", any(x.get("link") == "#/recv" for x in nl), n2)
    check("빨간 점 (받은 업무)", meta(e2)["dots"]["me"] >= 1)
    tid = next(t["id"] for t in r2 if t["title"] == "임원→임원·팀장 지시")
    st, d = e2.req("PUT", f"/api/tasks/{tid}", {"progress": 50, "note": "다음 주까지 정리"})
    check("받은 사람이 진행률 · 비고 고침", st == 200 and d.get("progress") == 50, d)
    st, d = e2.req("PUT", f"/api/tasks/{tid}", {"progress": 100, "done": today})
    check("받은 사람이 완료 처리", st == 200 and d.get("done") == today, d)
    st, a1 = e1.req("GET", "/api/assign")
    check("임원1 '내가 지정한 업무'에 진행 보임", any(t["id"] == tid and t["progress"] == 100 for t in a1), a1)
    st, d = e1.req("PUT", f"/api/tasks/{tid}", {"title": "임원→임원·팀장 지시", "summary": "요약B"})
    check("지정한 임원이 요약 고침", st == 200 and d.get("summary") == "요약B", d)
    st, d = e2.req("POST", "/api/tasks", {"kind": "통상", "title": "직접 추가"})
    check("임원도 내 업무 직접 추가 됨 (0.8.5부터)", st == 200 and not d.get("total"), d)
    # 이슈 담당 불가
    iss = adm.req("GET", "/api/issues")[1]; iss = iss if isinstance(iss, list) else iss.get("list", [])
    if iss:
        i0 = iss[0]; mem = [{"role": "정", "user_id": e1u["id"]}]
        st, d = adm.req("PUT", f"/api/issues/{i0['id']}", {"members": mem})
        check("임원은 이슈 담당 불가", st == 400 and "임원" in d.get("error", ""), d)
    # 요청 받는 사람 (B)
    mem = login(mem_u["login"])[0]
    tg = meta(mem)["reqTargets"]
    check("요청 대상에 임원", {"임원1 전무", "임원2 상무"} <= {x["name"] for x in tg}, tg)
    st, d = mem.req("POST", "/api/requests", {"to_id": e1u["id"], "text": "임원께 요청"})
    check("팀원 → 임원 요청", st == 200, d)
    check("임원 요청 받음", meta(e1)["reqPending"] >= 1)
    # 임시 권한 (A)
    st, d = adm.req("PUT", f"/api/admin/users/{mem_u['id']}", {"role": "lead", "role_until": today})
    check("임시 끝 = 오늘 거부", st == 400, d)
    st, d = adm.req("PUT", f"/api/admin/users/{mem_u['id']}", {"role": "member", "role_until": tomorrow})
    check("권한 같으면 임시 거부", st == 400, d)
    st, d = adm.req("PUT", f"/api/admin/users/{mem_u['id']}", {"role": "lead", "role_until": tomorrow})
    u2 = U(mem_u["login"])
    check("임시 팀장 저장", st == 200 and u2["role"] == "lead" and u2["role_back"] == "member" and u2["role_until"] == tomorrow, (d, u2))
    mlead = login(mem_u["login"])[0]
    check("임시 팀장 화면 = 팀장", meta(mlead)["perms"]["admin"] and not meta(mlead)["perms"]["sheet"])
    st, d = lead.req("POST", "/api/assign", {"user_ids": [mem_u["id"]], "title": "임시팀장에게"})
    check("팀장 → 임시 팀장 지정", st == 200, d)
    # 마스터인 사람의 임시 권한은 팀장이 못 건드림
    # 계정 삭제
    st, d = adm.req("POST", f"/api/admin/users/{tmpu['id']}/remove", {"removed": True})
    check("퇴사일 없으면 삭제 거부", st == 400, d)
    acc["임시1"] = adm.req("POST", f"/api/admin/users/{tmpu['id']}/reset", {})[1]["temp"]; save_acc()
    t1 = login("임시1")[0]
    t1.req("POST", "/api/tasks", {"kind": "통상", "title": "임시 업무", "hours": [{"date": today, "hours": 3, "text": "한 일"}]})
    db = sqlite3.connect(DB, timeout=10)
    h0 = db.execute("select sum(h.hours) from task_hours h join tasks t on t.id=h.task_id where t.user_id=?", (tmpu["id"],)).fetchone()[0]
    check("임시 계정 시간 3h", h0 == 3, h0)
    st, d = adm.req("PUT", f"/api/admin/users/{tmpu['id']}", {"left_on": today})
    st, d = lead.req("POST", f"/api/admin/users/{e2u['id']}/remove", {"removed": True})
    check("팀장은 임원 계정 삭제 못 함", st == 403, d)
    st, d = adm.req("POST", f"/api/admin/users/{U(MAS)['id']}/remove", {"removed": True})
    check("자기 계정 삭제 불가", st == 400, d)
    st, d = adm.req("POST", f"/api/admin/users/{tmpu['id']}/remove", {"removed": True})
    check("퇴사일 오늘 → 삭제", st == 200, d)
    uu = U("임시1")
    check("목록에서 삭제 표시 · 숨김", uu["removed"] == 1 and uu["gone"], uu)
    st, d = S().req("POST", "/api/login", {"login": "임시1", "pw": acc["임시1"]})
    check("삭제한 계정 로그인 막힘", st == 403 and "삭제" in d.get("error", ""), d)
    check("기존 세션도 끊김", t1.req("GET", "/api/meta")[0] == 401)
    h1 = db.execute("select sum(h.hours) from task_hours h join tasks t on t.id=h.task_id where t.user_id=?", (tmpu["id"],)).fetchone()[0]
    check("삭제 후에도 시간 기록 그대로", h1 == 3, h1)
    check("삭제한 계정은 요청 대상 · 지정 대상 아님", "임시1" not in {x["name"] for x in meta(mem)["reqTargets"]} and lead.req("POST", "/api/assign", {"user_ids": [tmpu["id"]], "title": "x"})[0] == 403)
    st, d = adm.req("GET", f"/api/dashboard?per=month")
    check("이번 달 업무로드에 퇴사일까지 기록 남음", any(p["name"] == "임시1 연구원" for p in d.get("people", [])), [p["name"] for p in d.get("people", [])])
    st, d = adm.req("POST", f"/api/admin/users/{tmpu['id']}/remove", {"removed": False})
    check("되살리기", st == 200 and U("임시1")["removed"] == 0)
    adm.req("POST", f"/api/admin/users/{tmpu['id']}/remove", {"removed": True})
    # 2단계 준비: 임시 끝 날짜를 오늘로 (서버를 다시 켜면 되돌아감)
    db.execute("update users set role_until=? where id=?", (today, mem_u["id"])); db.commit()
    open("/tmp/v083_mem", "w").write(mem_u["login"])
else:
    ml = open("/tmp/v083_mem").read()
    u2 = U(ml)
    check("임시 권한 끝 → 팀원으로 복귀", u2["role"] == "member" and not u2["role_back"] and not u2["role_until"], u2)
    s = login(ml)[0]
    m = meta(s)
    check("복귀 후 내 업무 화면", m["perms"]["sheet"] and not m["perms"]["admin"], m["perms"])
    tasks = s.req("GET", "/api/tasks")[1]
    check("임시 팀장 때 받은 업무가 내 업무에 남음", any(t["title"] == "임시팀장에게" for t in tasks))
    n = s.req("GET", "/api/notifs")[1]; nl = n if isinstance(n, list) else n.get("list", n.get("items", []))
    check("본인 알림", any("임시 권한" in x.get("text", "") for x in nl), n)
    n = adm.req("GET", "/api/notifs")[1]; nl = n if isinstance(n, list) else n.get("list", n.get("items", []))
    check("마스터 알림", any("임시 권한" in x.get("text", "") for x in nl))
    au = adm.req("GET", "/api/admin/audit?limit=50")[1]
    check("감사 기록", any(a["action"] == "임시 권한 끝" for a in au))
print(f"0.8.3 시험 ({STEP}): 통과 {ok} · 실패 {bad}")

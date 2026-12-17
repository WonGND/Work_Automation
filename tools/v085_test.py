# 0.8.5 시험: 팀장 · 임원 내 업무 (추가 · 진척 기록 · 받은 업무 · 내가 준 업무 · 보는 범위)
# 사용: python3 -I v085_test.py <주소> <계정표> <seed.json> <DB>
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
alive = [u for u in M["users"] if u["active"] and not u["gone"]]
ex = next((u for u in alive if u["role"] == "exec"), None)
if not ex:
    st, d = adm.req("POST", "/api/admin/users", {"login": "임원85", "name": "임원85 위원", "role": "exec"}); acc["임원85"] = d["temp"]
    ex = next(u for u in adm.req("GET", "/api/meta")[1]["users"] if u["login"] == "임원85")
lead = next(u for u in alive if u["role"] == "lead")
pl = next(u for u in alive if u["role"] == "pl")
mems = [u for u in alive if u["role"] == "member"][:2]
se, sl, sp, sm = login(ex["login"]), login(lead["login"]), login(pl["login"]), login(mems[0]["login"])
db = sqlite3.connect(DB, timeout=10)
before = db.execute("select count(*) from tasks where user_id=? and hidden=0 and ifnull(fixed_key,'')=''", (ex["id"],)).fetchone()[0]
st, d = se.req("GET", "/api/mywork")
check("임원 내 업무 열림 · 기존 업무 그대로", st == 200 and len(d["mine"]) + len([t for t in d["recv"]]) >= before, (st, before, len(d.get("mine", []))))
st, t = se.req("POST", "/api/tasks", {"kind": "통상", "title": "임원 본인 업무", "start": today, "target": today, "importance": "상", "hours": [{"date": today, "hours": 3}]})
check("임원 업무 추가", st == 200, t); tid = t["id"]
h = db.execute("select count(*) from task_hours where task_id=?", (tid,)).fetchone()[0]
check("시간은 넣지 않음", h == 0, h)
st, d = se.req("GET", "/api/mywork")
check("내 업무 탭에 보임", any(x["id"] == tid for x in d["mine"]))
st, r = se.req("POST", f"/api/tasks/{tid}/note", {"date": today, "text": "1차 정리"})
check("진척 기록", st == 200 and len(r["notes_list"]) == 1, r)
st, r = se.req("POST", f"/api/tasks/{tid}/note", {"date": today, "text": "1차 정리 완료"})
check("같은 날은 고침", len(r["notes_list"]) == 1 and r["notes_list"][0]["text"] == "1차 정리 완료", r)
st, d = se.req("GET", "/api/mywork")
check("최근 진척 표시", next(x for x in d["mine"] if x["id"] == tid)["last_note"].endswith("1차 정리 완료"))
st, r = sm.req("POST", f"/api/tasks/{tid}/note", {"text": "남의 것"})
check("다른 사람은 진척 기록 못 함", st == 403, st)
st, r = se.req("PUT", f"/api/tasks/{tid}", {"title": "임원 본인 업무", "progress": 40})
check("진행률 고침", st == 200 and r["progress"] == 40, r)
# 보는 범위
check("팀장은 임원 업무 못 봄", sl.req("GET", f"/api/tasks/{tid}")[0] == 403)
check("PL은 임원 업무 못 봄", sp.req("GET", f"/api/tasks/{tid}")[0] == 403)
check("마스터는 봄", adm.req("GET", f"/api/tasks/{tid}")[0] == 200)
st, lt = sl.req("POST", "/api/tasks", {"kind": "통상", "title": "팀장 본인 업무"})
check("팀장 업무 추가", st == 200, lt)
check("임원은 팀장 업무 봄", se.req("GET", f"/api/tasks/{lt['id']}")[0] == 200)
# 받은 업무 · 내가 준 업무
adm.req("POST", "/api/assign", {"user_ids": [ex["id"]], "title": "마스터가 임원에게"})
check("받은 업무 탭", any(x["title"] == "마스터가 임원에게" for x in se.req("GET", "/api/mywork")[1]["recv"]))
st, d = se.req("POST", "/api/assign", {"user_ids": [mems[0]["id"], lead["id"]], "title": "임원 지시 묶음", "target": today})
check("임원 → 팀원 · 팀장 지정", st == 200, d)
st, d = se.req("GET", "/api/mywork"); g = [x for x in d["given"] if x["title"] == "임원 지시 묶음"]
check("내가 준 업무 2건 · 받은 사람 · 같은 묶음", len(g) == 2 and {x["uname"] for x in g} == {mems[0]["name"], lead["name"]} and g[0]["assign_group"] == g[1]["assign_group"], g)
check("지정한 업무는 받은 사람이 팀장이어도 임원이 봄", se.req("GET", f"/api/tasks/{[x for x in g if x['user_id']==lead['id']][0]['id']}")[0] == 200)
mt = [x for x in g if x["user_id"] == mems[0]["id"]][0]
sm.req("PUT", "/api/hours", {"type": "task", "id": mt["id"], "date": today, "hours": 2, "text": "팀원 진척"})
sm.req("PUT", f"/api/tasks/{mt['id']}", {"progress": 100, "done": today})
st, d = se.req("GET", "/api/mywork"); g = [x for x in d["given"] if x["title"] == "임원 지시 묶음"]
mt2 = [x for x in g if x["user_id"] == mems[0]["id"]][0]
check("팀원 완료 · 최근 진척이 보임", mt2["done"] == today and "팀원 진척" in mt2["last_note"], mt2)
st, dsh = adm.req("GET", "/api/dashboard?per=month")
check("업무로드에 임원 · 팀장 없음", not ({ex["name"], lead["name"]} & {p["name"] for p in dsh.get("people", [])}))
# 팀원 업무 추가는 그대로 (시간 포함)
st, t2 = sm.req("POST", "/api/tasks", {"kind": "통상", "title": "팀원 시간 업무", "hours": [{"date": today, "hours": 1.5}]})
check("팀원 업무 추가 · 시간 그대로", st == 200 and db.execute("select sum(hours) from task_hours where task_id=?", (t2["id"],)).fetchone()[0] == 1.5, t2)
print(f"0.8.5 시험: 통과 {ok} · 실패 {bad}")

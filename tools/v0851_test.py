# 0.8.5.1 시험: 임원 · 마스터가 다른 팀장 · 임원 업무를 보기 전용으로 봄 (?uid=)
# 사용: python3 -I v0851_test.py <주소> <계정표> <seed.json> <DB>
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
st, t = se.req("POST", "/api/tasks", {"kind": "통상", "title": "임원 본인 업무", "start": today, "target": today, "importance": "상", "hours": [{"date": today, "hours": 3}]})
check("임원 업무 추가", st == 200, t); tid = t["id"]
st, t = sl.req("POST", "/api/tasks", {"kind": "통상", "title": "팀장 본인 업무 0851", "start": today, "target": today})
check("팀장 업무 추가", st == 200, t); ltid = t["id"]
st, t = se.req("POST", "/api/tasks", {"kind": "통상", "title": "임원 본인 업무 0851", "start": today, "target": today})
check("임원 업무 추가", st == 200, t); etid = t["id"]
st, d = adm.req("GET", f"/api/mywork?uid={ex['id']}")
check("마스터가 임원 업무 봄", st == 200 and any(x["id"] == etid for x in d["mine"]), (st, d))
st, d = adm.req("GET", f"/api/mywork?uid={lead['id']}")
check("마스터가 팀장 업무 봄", st == 200 and any(x["id"] == ltid for x in d["mine"]), st)
st, d = se.req("GET", f"/api/mywork?uid={lead['id']}")
check("임원이 팀장 업무 봄", st == 200 and any(x["id"] == ltid for x in d["mine"]), st)
check("팀장은 임원 업무 목록 못 봄", sl.req("GET", f"/api/mywork?uid={ex['id']}")[0] == 403)
check("PL은 팀장 업무 목록 못 봄", sp.req("GET", f"/api/mywork?uid={lead['id']}")[0] == 403)
check("팀원은 팀장 업무 목록 못 봄", sm.req("GET", f"/api/mywork?uid={lead['id']}")[0] == 403)
check("팀원 uid는 이 화면으로 안 봄", adm.req("GET", f"/api/mywork?uid={mems[0]['id']}")[0] == 403)
st, d = se.req("GET", "/api/mywork")
check("uid 없으면 내 것", st == 200 and any(x["id"] == etid for x in d["mine"]) and not any(x["id"] == ltid for x in d["mine"]))
check("임원은 팀장 업무 고치지 못함", se.req("PUT", f"/api/tasks/{ltid}", {"title": "x", "progress": 50})[0] == 403)
check("임원은 팀장 업무 진척 못 남김", se.req("POST", f"/api/tasks/{ltid}/note", {"date": today, "text": "x"})[0] == 403)
print(f"0.8.5.1 시험: 통과 {ok} · 실패 {bad}")

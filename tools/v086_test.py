# 0.8.6 시험: 공휴일 한 번에 넣기 · 12월 알림 · 공지 삭제 · 되살리기
# 사용: python3 -I v086_test.py <주소> <계정표> <seed.json> <DB>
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
# ── 공휴일 ──
n_before = db.execute("SELECT COUNT(*) FROM holidays").fetchone()[0]
adm.req("POST", "/api/master/holidays", {"date": "2027-05-01", "name": "근로자의 날(회사 휴무)"})
st, P = adm.req("GET", "/api/master/holidays/preset")
p27 = next((p for p in P if p["year"] == "2027"), None) if st == 200 else None
check("기본 목록에 2027년 있음 (24일)", p27 and len(p27["list"]) == 24, (st, P))
check("미리 보기: 직접 넣은 날은 '이미 있음' + 원래 이름", p27 and any(x["date"] == "2027-05-01" and x["has"] and x["cur"] == "근로자의 날(회사 휴무)" for x in p27["list"]))
check("팀원은 못 넣음", sm.req("POST", "/api/master/holidays/preset", {"year": "2027"})[0] == 403)
pre_has = sum(1 for x in p27["list"] if x["has"])
st, r = adm.req("POST", "/api/master/holidays/preset", {"year": "2027"})
check("한 번에 넣기", st == 200 and r["added"] == 24 - pre_has and r["skipped"] == pre_has, (st, r))
check("이미 있던 날 이름 그대로", db.execute("SELECT name FROM holidays WHERE date='2027-05-01'").fetchone()[0] == "근로자의 날(회사 휴무)")
check("대체공휴일 들어감", db.execute("SELECT name FROM holidays WHERE date='2027-12-27'").fetchone()[0] == "성탄절 대체공휴일")
check("2027년 24일", db.execute("SELECT COUNT(*) FROM holidays WHERE date LIKE '2027-%'").fetchone()[0] == 24)
st, r = adm.req("POST", "/api/master/holidays/preset", {"year": "2027"})
check("두 번 눌러도 늘지 않음", st == 200 and r["added"] == 0, r)
check("없는 해는 거절", adm.req("POST", "/api/master/holidays/preset", {"year": "2099"})[0] == 400)
mid = next(u["id"] for u in M["users"] if u["login"] == MAS)
if today[5:7] == "12":
    ny = str(int(today[:4]) + 1)
    rem = db.execute("SELECT COUNT(*) FROM notifs WHERE user_id=? AND link='#/master/h'", (mid,)).fetchone()[0]
    has_ny = db.execute("SELECT COUNT(*) FROM holidays WHERE date LIKE ? AND date<>?", (ny + "-%", ny + "-01-01")).fetchone()[0]
    check("12월 알림: 마스터에게 한 번 (켤 때 비어 있었으면)", rem <= 1, rem)
    check("알림 기록 남김 (다시 안 보냄)", rem == 0 or db.execute("SELECT value FROM settings WHERE key=?", ("holiday_remind_" + ny,)).fetchone() is not None)
# ── 공지 ──
st, d = sl.req("POST", "/api/notices", {"title": "팀장 공지 086", "body": "본문", "target": {"all": True}})
check("팀장 공지 보냄", st == 200, d); nid = d["id"]
st, d = adm.req("POST", "/api/notices", {"title": "마스터 공지 086", "body": "본문", "target": {"all": True}})
nid2 = d["id"]
L = sm.req("GET", "/api/notices")[1]
check("팀원 목록에 보임 · 삭제 버튼 없음", any(n["id"] == nid and not n["canDel"] for n in L["list"]))
check("팀원은 못 지움", sm.req("DELETE", f"/api/notices/{nid}")[0] == 403)
check("PL은 못 지움", sp.req("DELETE", f"/api/notices/{nid}")[0] == 403)
check("다른 팀장 · 임원은 남의 공지 못 지움", se.req("DELETE", f"/api/notices/{nid}")[0] == 403)
check("보낸 팀장은 삭제 버튼 있음", any(n["id"] == nid and n["canDel"] for n in sl.req("GET", "/api/notices")[1]["list"]))
pend = db.execute("SELECT COUNT(*) FROM notifs WHERE pop=1 AND ack=0 AND data LIKE ?", (f'%"notice_id":{nid}}}%',)).fetchone()[0]
check("지우기 전: 안 본 팝업 있음", pend > 0, pend)
st, d = sl.req("DELETE", f"/api/notices/{nid}")
check("보낸 팀장이 지움", st == 200, d)
check("안 본 팝업 닫힘", db.execute("SELECT COUNT(*) FROM notifs WHERE pop=1 AND ack=0 AND data LIKE ?", (f'%"notice_id":{nid}}}%',)).fetchone()[0] == 0)
check("팀원 목록에서 사라짐", not any(n["id"] == nid for n in sm.req("GET", "/api/notices")[1]["list"]))
check("팀원 팝업 목록에도 없음", not any((p.get("data") or {}).get("notice_id") == nid for p in sm.req("GET", "/api/notifs")[1].get("pops", [])))
check("DB에는 남아 있음 (숨김)", db.execute("SELECT status FROM notices WHERE id=?", (nid,)).fetchone()[0] == "deleted")
A = adm.req("GET", "/api/notices")[1]
check("마스터: 지운 공지 목록에 있음 (지운 사람 표시)", any(n["id"] == nid and n["del_name"] for n in A["deleted"]))
check("팀장에게는 지운 공지 목록 없음", sl.req("GET", "/api/notices")[1]["deleted"] == [])
check("팀장은 되살리지 못함", sl.req("POST", f"/api/notices/{nid}/restore")[0] == 403)
st, d = adm.req("POST", f"/api/notices/{nid}/restore")
check("마스터가 되살림", st == 200, d)
check("되살린 공지 다시 보임", any(n["id"] == nid for n in sm.req("GET", "/api/notices")[1]["list"]))
check("마스터는 남의 공지도 지움", adm.req("DELETE", f"/api/notices/{nid}")[0] == 200)
check("마스터 자기 공지 지움", adm.req("DELETE", f"/api/notices/{nid2}")[0] == 200)
check("두 번 지우면 거절", adm.req("DELETE", f"/api/notices/{nid2}")[0] == 400)
print(f"0.8.6 시험: 통과 {ok} · 실패 {bad}")

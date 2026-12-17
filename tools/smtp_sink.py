# 시험용 메일 서버: 받은 메일을 폴더에 파일로 저장 (python3 smtp_sink.py <포트> <폴더>)
import sys, time, os
from aiosmtpd.controller import Controller
port, out = int(sys.argv[1]), sys.argv[2]; os.makedirs(out, exist_ok=True)
class H:
    async def handle_DATA(self, server, session, envelope):
        open(os.path.join(out, f"{time.time_ns()}.eml"), "wb").write(b"TO: " + ",".join(envelope.rcpt_tos).encode() + b"\n" + envelope.content)
        return "250 OK"
c = Controller(H(), hostname="127.0.0.1", port=port); c.start()
while True: time.sleep(3600)

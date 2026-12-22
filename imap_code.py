#!/usr/bin/env python3
import imaplib, email, ssl, re, sys, json, time
from email.header import decode_header, make_header
USER=__import__('os').environ.get('GMAIL_USER',''); PASS=__import__('os').environ.get('GMAIL_PW','')
BOX='"[Gmail]/All Mail"'
def dec(h):
    try: return str(make_header(decode_header(h)))
    except Exception: return h or ""
def conn():
    M=imaplib.IMAP4_SSL("imap.gmail.com",993,ssl_context=ssl.create_default_context(),timeout=45)
    M.login(USER,PASS); M.select(BOX,readonly=True); return M
mode=sys.argv[1] if len(sys.argv)>1 else "next"
try:
    M=conn()
except Exception as e:
    print(json.dumps({"error":repr(e)[:100]})); sys.exit(0)
if mode=="next":
    typ,data=M.status(BOX,"(UIDNEXT)"); m=re.search(r"UIDNEXT (\d+)",data[0].decode())
    print(json.dumps({"uidnext":int(m.group(1)) if m else None})); M.logout(); sys.exit(0)
baseline=int(sys.argv[2]) if len(sys.argv)>2 else 0
typ,data=M.uid("SEARCH",None,"UID",f"{baseline}:*")
uids=[int(u) for u in (data[0].split() if data and data[0] else []) if int(u)>=baseline]
out=[]
for u in sorted(uids)[-15:]:
    typ,dd=M.uid("FETCH",str(u),"(BODY.PEEK[HEADER.FIELDS (From Subject Date)])")
    raw=b"".join(x[1] for x in dd if isinstance(x,tuple)); h=email.message_from_bytes(raw)
    frm=dec(h.get("From")); subj=dec(h.get("Subject")); date=dec(h.get("Date"))
    low=(frm+" "+subj).lower()
    if "openai" in low or "chatgpt" in low:
        typ,bd=M.uid("FETCH",str(u),"(BODY.PEEK[])")
        msg=None
        for x in bd:
            if isinstance(x,tuple): msg=email.message_from_bytes(x[1]); break
        txt=""
        if msg:
            for p in msg.walk():
                if p.get_content_type() in ("text/plain","text/html"):
                    try: txt+=p.get_payload(decode=True).decode(p.get_content_charset() or "utf-8","replace")
                    except Exception: pass
        flat=re.sub(r"\s+"," ",re.sub(r"<[^>]+>"," ",txt))
        codes=re.findall(r"(?<!\d)(\d{6})(?!\d)",flat)
        out.append({"uid":u,"from":frm,"subject":subj,"date":date,"codes":codes[:12]})
print(json.dumps({"baseline":baseline,"found":out},ensure_ascii=False))
M.logout()

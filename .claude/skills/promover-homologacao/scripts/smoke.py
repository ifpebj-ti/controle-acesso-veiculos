# Post-deploy check with fictitious accounts. Never prints e-mail, password, token or response body.
# usage: smoke.py URL CREDENTIALS_FILE [--write]
import sys,json,re,urllib.request,urllib.error,http.cookiejar
B=sys.argv[1].rstrip('/'); write='--write' in sys.argv; ok=True
def rep(n,c,d=""):
    global ok; ok&=bool(c); print(("OK    " if c else "FALHA ")+n+(" "+str(d) if d!="" else ""),flush=True)
class S:
    def __init__(self):
        self.jar=http.cookiejar.CookieJar(); self.t=None
        self.o=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.jar))
    def r(self,m,p,b=None,h={}):
        hd={"Accept":"application/json","Origin":B,"User-Agent":"dat-smoke",**h}
        if self.t: hd["Authorization"]="Bearer "+self.t
        d=None
        if b is not None: d=json.dumps(b).encode(); hd["Content-Type"]="application/json"
        elif m=="POST": d=b""
        try:
            with self.o.open(urllib.request.Request(B+p,d,hd,method=m),timeout=20) as x: raw=x.read(); c=x.status; hh=x.headers
        except urllib.error.HTTPError as e: raw=e.read(); c=e.code; hh=e.headers
        try: j=json.loads(raw)
        except Exception: j=None
        return c,j,hh,raw
def creds():
    out={};title=mail=None
    with open(sys.argv[2],encoding='utf-8-sig',errors='replace') as f: lines=f.readlines()
    for l in lines:
        l=l.strip(); m=re.match(r'([^:=]+)[:=]\s*(\S.*)$',l)
        if not m: title=l or title; continue
        k,v=m[1].strip(),m[2]
        if k.lower()=='senha' and mail: out[mail[0]]=(mail[1],v); mail=None
        elif '@' in v: mail=(title if k.lower()=='e-mail' else k,v)
    return out
a=S()
c,j,h,_=a.r("GET","/api/health/ready"); rep("prontidao",c==200 and j.get("status")=="Healthy",c)
c,j,h,raw=a.r("GET","/"); rep("pagina inicial",c==200,c)
for k in ("Content-Security-Policy",*(["Strict-Transport-Security"] if B.startswith("https") else []),"X-Content-Type-Options","X-Frame-Options"): rep("cabecalho "+k,h.get(k))
for p in sorted(set(re.findall(r'(?:src|href)="(/assets/[^"]+)"',raw.decode()))): rep("arquivo da tela",a.r("GET",p)[0]==200)
c,j,_,_=a.r("GET","/api/auth/providers"); rep("login Google", c==200 and (j["googleEnabled"] or not B.startswith("https")), "habilitado" if j["googleEnabled"] else "desligado")
for p in ("/api/access-records/open","/api/users","/api/audits","/api/operations/daily-summary"): c=a.r("GET",p)[0]; rep("anonimo negado "+p,c==401,c)
E={"open":"/api/access-records/open","users":"/api/users","sum":"/api/operations/daily-summary","fleet":"/api/institutional-vehicles","mil":"/api/mileage-correction-requests?status=Pendente","use":"/api/institutional-vehicle-usages/open"}
S_={}
for prof,(mail,pw) in creds().items():
    s=S(); c,j,_,_=s.r("POST","/api/auth/login",{"email":mail,"password":pw})
    print("login",prof,c,flush=True)
    if c!=200: rep("login "+prof,False,c); continue
    s.t=j["accessToken"]; S_[prof]=s
    got={k:s.r("GET",p)[0] for k,p in E.items()}
    rep("  consultas",all(v==200 or (k=="users" and v==403 and "dmin" not in prof) for k,v in got.items()),got)
    c,j,_,_=s.r("GET","/api/auth/csrf"); tok={"X-CSRF-TOKEN":j["requestToken"]}
    c,j,_,_=s.r("POST","/api/auth/refresh",h=tok); rep("  renovacao de sessao",c==200,c)
    if c==200: s.t=j["accessToken"]
rep("login do Administrador","Administrador" in S_)
g=S_.get("Porteiro") or S_.get("Vigilante")
if write and g:
    c,j,_,_=g.r("POST","/api/access-records/entries",{"driverName":"Pessoa Ficticia Conferencia","plate":"TST0A80","objective":"Conferencia ficticia da versao","categoryName":"Visitante","vehicleType":"Carro"})
    rep("entrada ficticia",c==201,c if c==201 else (c,list((j or {}).get("errors",{}))))
    if c==201:
        i=(j.get("accessRecord") or j).get("id"); c,_,_,_=g.r("POST",f"/api/access-records/{i}/exit"); rep("saida ficticia",c==200,c)
        c,j,_,_=g.r("GET","/api/access-records/open"); rep("nada ficou aberto",c==200 and "TST0A80" not in json.dumps(j))
elif write: print("AVISO sem conta da portaria com senha; registro nao testado")
for s in S_.values():
    c,j,_,_=s.r("GET","/api/auth/csrf"); c,_,_,_=s.r("POST","/api/auth/logout",h={"X-CSRF-TOKEN":j["requestToken"]}); rep("saida da sessao",c in(200,204),c)
print("RESULTADO","OK" if ok else "FALHOU"); sys.exit(0 if ok else 1)

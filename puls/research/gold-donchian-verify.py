import json,gzip,datetime,sys
k=json.loads(gzip.open('/home/claude/darionmitoski20-del.github.io/puls/research/data/scalp/XAUUSD_15m.json.gz').read())
def ok(b):
    d=datetime.datetime.utcfromtimestamp(b[0]/1000); w=(d.weekday()+1)%7  # 0=нед
    return (1<=w<=4) or (w==5 and d.hour<21)
k=[b for b in k if ok(b)]
n=len(k); N,SK,T,COST,HOLD=96,1.5,4.0,0.35,96
# ATR Wilder 14
A=[None]*n; s=0.0
for i in range(1,n):
    tr=max(k[i][2]-k[i][3],abs(k[i][2]-k[i-1][4]),abs(k[i][3]-k[i-1][4]))
    if i<=14:
        s+=tr
        if i==14: A[i]=s/14
    else: A[i]=(A[i-1]*13+tr)/14
res=[];busy=-1;i=N+1
while i<n-1:
    if i<=busy or A[i] is None: i+=1; continue
    hh=max(b[2] for b in k[i-N:i]); ll=min(b[3] for b in k[i-N:i])
    d=1 if k[i][4]>hh else (-1 if k[i][4]<ll else 0)
    if d==0: i+=1; continue
    e=k[i+1][1]; sd=SK*A[i]; st=e-d*sd; tg=e+d*T*sd; r=None; j=i+1; ex=min(n-1,i+1+HOLD)
    while j<=ex:
        b=k[j]; hs=(b[3]<=st) if d==1 else (b[2]>=st); ht=(b[2]>=tg) if d==1 else (b[3]<=tg)
        if hs: r=-1.0;break
        if ht: r=T;break
        j+=1
    if r is None:
        j=ex; r=d*(k[j][4]-e)/sd
    r-=COST/sd; res.append((k[i+1][0],r,d)); busy=j; i+=1
tot=sum(x[1] for x in res); print('Python: трговии',len(res),'вкупно %.1fR'%tot,'просек %.3fR'%(tot/len(res)),'погодоци %.0f%%'%(100*sum(1 for x in res if x[1]>0)/len(res)))

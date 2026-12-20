# Тест: дали модел што учи од минатото може да избере кои сигнали ќе успеат (4ч, 11 коини, со провизии).
# Walk-forward: тренира само на минатото (со „чистење“ на свеќите чии резултат допира во тест), проверува на иднината.
import json, sys, numpy as np, pandas as pd
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import make_pipeline
import os; D=os.path.join(os.path.dirname(os.path.abspath(__file__)),'data')+'/'
COINS=['BTC','ETH','SOL','BNB','XRP','DOGE','ADA','AVAX','LINK','LTC','ENA']
TF=sys.argv[1] if len(sys.argv)>1 else '4h'
HOLD=42 if TF=='4h' else 48; FEE=0.002; SL=1.5; RR=3.0
def wilder(x,n):
    o=np.full(len(x),np.nan); a=np.nan
    for i,v in enumerate(x):
        if np.isnan(v): continue
        if np.isnan(a): a=v
        else: a=(a*(n-1)+v)/n
        o[i]=a
    return o
def ema(x,n): return pd.Series(x).ewm(span=n,adjust=False).mean().values
def feats(df):
    c,h,l,v=df.c.values,df.h.values,df.l.values,df.v.values
    pc=np.r_[c[0],c[:-1]]; tr=np.maximum(h-l,np.maximum(abs(h-pc),abs(l-pc))); atr=wilder(tr,14)
    d=np.diff(c,prepend=c[0]); rsi=100-100/(1+wilder(np.maximum(d,0),14)/np.maximum(wilder(np.maximum(-d,0),14),1e-12))
    up=h-np.r_[h[0],h[:-1]]; dn=np.r_[l[0],l[:-1]]-l
    pdm=np.where((up>dn)&(up>0),up,0.); mdm=np.where((dn>up)&(dn>0),dn,0.)
    pdi=100*wilder(pdm,14)/np.maximum(atr,1e-12); mdi=100*wilder(mdm,14)/np.maximum(atr,1e-12)
    adx=wilder(100*abs(pdi-mdi)/np.maximum(pdi+mdi,1e-12),14)
    e12,e26=ema(c,12),ema(c,26); macd=e12-e26; hist=macd-ema(macd,9)
    e20,e50,e200=ema(c,20),ema(c,50),ema(c,200)
    vr=v/np.maximum(pd.Series(v).rolling(20).mean().values,1e-12)
    f=pd.DataFrame({'rsi':rsi,'adx':adx,'pdi_mdi':pdi-mdi,'hist_atr':hist/atr,'d20':(c-e20)/atr,'d50':(c-e50)/atr,'d200':(c-e200)/atr,
        'e20_50':(e20-e50)/atr,'atr_pct':atr/c*100,'vr':vr,
        'r1':pd.Series(c).pct_change(1)*100,'r3':pd.Series(c).pct_change(3)*100,'r6':pd.Series(c).pct_change(6)*100,'r12':pd.Series(c).pct_change(12)*100,'r30':pd.Series(c).pct_change(30)*100})
    f['hour']=(df.t.values//3600000)%24
    return f,atr
def outcome(df,atr,dirn):
    c,h,l=df.c.values,df.h.values,df.l.values; n=len(c); R=np.full(n,np.nan); win=np.full(n,np.nan); end=np.full(n,-1)
    for i in range(200,n-1):
        a=atr[i]
        if not a>0: continue
        e=c[i]; st=e-dirn*SL*a; tg=e+dirn*SL*RR*a; res=None
        for j in range(i+1,min(n,i+1+HOLD)):
            hit_s=(l[j]<=st) if dirn==1 else (h[j]>=st); hit_t=(h[j]>=tg) if dirn==1 else (l[j]<=tg)
            if hit_s: res=-1.; break
            if hit_t: res=RR; break
        if res is None:
            j=min(n-1,i+HOLD); res=dirn*(c[j]-e)/(SL*a)
        R[i]=res-FEE*e/(SL*a); win[i]=1. if res>0 else 0.; end[i]=j
    return R,win,end
rows=[]; btc=None
for cn in COINS:
    d=json.load(open(f'{D}{cn}_{TF}.json')); df=pd.DataFrame(d,columns=['t','o','h','l','c','v'])
    f,atr=feats(df); 
    if cn=='BTC': btc=f[['d50','r6','adx']].add_prefix('btc_').assign(t=df.t.values)
    for dirn in (1,-1):
        R,win,end=outcome(df,atr,dirn); g=f.copy(); g['t']=df.t.values; g['coin']=cn; g['dir']=dirn; g['R']=R; g['win']=win; g['end']=end; g['i']=np.arange(len(df))
        g['dd50']=g['d50']*dirn; g['dhist']=g['hist_atr']*dirn; g['d20s']=g['d20']*dirn; g['rsi_s']=np.where(dirn==1,g['rsi'],100-g['rsi']); g['r6s']=g['r6']*dirn; g['r30s']=g['r30']*dirn
        rows.append(g)
A=pd.concat(rows).merge(btc,on='t',how='left'); A['btc_d50s']=A.btc_d50*A['dir']; A['btc_r6s']=A.btc_r6*A['dir']
X_COLS=['rsi_s','adx','pdi_mdi','dhist','d20s','dd50','d200','e20_50','atr_pct','vr','r1','r3','r6s','r12','r30s','hour','btc_d50s','btc_r6s','btc_adx','dir']
A=A.dropna(subset=['R']+X_COLS).sort_values(['t','coin','dir']).reset_index(drop=True)
ts=np.sort(A.t.unique()); nT=len(ts); first=int(nT*0.40); step=int(nT*0.10)
print(f'{TF}: {len(A)} примери, {A.coin.nunique()} коини, од {pd.to_datetime(ts[0],unit="ms").date()} до {pd.to_datetime(ts[-1],unit="ms").date()}')
print(f'базна линија (секој сигнал во двете насоки): просечен R со провизии = {A.R.mean():+.3f}, погодок {A.win.mean()*100:.0f}%')
folds=[]; s=first
while s<nT:
    t0=ts[s]; t1=ts[min(s+step,nT)-1]; folds.append((t0,t1)); s+=step
def run(name,mk,thr_list):
    P=np.full(len(A),np.nan)
    for (t0,t1) in folds:
        tr=A[(A.t<t0)&(A.t+HOLD*(14400000 if TF=='4h' else 3600000)<t0)]   # чистење: резултатот мора да е познат пред тестот
        te=A[(A.t>=t0)&(A.t<=t1)]
        m=mk(); m.fit(tr[X_COLS].values,tr.win.values); P[te.index]=m.predict_proba(te[X_COLS].values)[:,1]
    B=A.assign(p=P).dropna(subset=['p'])
    from sklearn.metrics import roc_auc_score
    print(f'\n== {name} · тест на {len(B)} непознати примери · AUC {roc_auc_score(B.win,B.p):.3f} (0.5 = нема предност)')
    for thr in thr_list:
        # еден отворен трет по коина, најдобра насока кога двете се над прагот
        tot=0.;n=0;w=0;fe=[]
        for cn,g in B.groupby('coin'):
            g=g[g.p>=thr].sort_values(['t','p'],ascending=[True,False]); busy=-1
            for _,r in g.iterrows():
                if r.i<=busy: continue
                busy=r.end; tot+=r.R; n+=1; w+=r.win
        print(f'  праг {thr:.2f}: {n} трејдови, погодок {w/max(n,1)*100:.0f}%, вкупно {tot:+.1f}R со провизии, просек {tot/max(n,1):+.3f}R/трејд')
    # споредба: просечен R кај непознатите примери без избор
    print(f'  (без избор на сигнали, истиот период: просек {B.R.mean():+.3f}R)')
    return B
thr=[0.30,0.35,0.40,0.45]
run('Логистичка регресија (едноставен модел)',lambda:make_pipeline(StandardScaler(),LogisticRegression(C=0.1,max_iter=500)),thr)
B=run('Gradient boosting (посложен модел)',lambda:HistGradientBoostingClassifier(max_depth=3,learning_rate=0.05,max_iter=150,min_samples_leaf=200,l2_regularization=5.0,random_state=1),thr)

# ---- дијагностика: стабилност по периоди и по насока (праг 0.30 и 0.35) ----
def simulate(B,thr):
    out=[]
    for cn,g in B.groupby('coin'):
        g=g[g.p>=thr].sort_values(['t','p'],ascending=[True,False]); busy=-1
        for _,r in g.iterrows():
            if r.i<=busy: continue
            busy=r.end; out.append(r)
    return pd.DataFrame(out)
for thr_ in (0.30,0.35):
    T=simulate(B,thr_)
    print(f'\n-- Gradient boosting, праг {thr_}: стабилност --')
    T['fold']=np.searchsorted([f[0] for f in folds],T.t.values,side='right')
    print('по период (повеќе фолдови = подоцна):',' · '.join(f'{int(k)}: {g.R.sum():+.0f}R/{len(g)}' for k,g in T.groupby('fold')))
    print('по насока: LONG',f'{T[T.dir==1].R.sum():+.0f}R/{(T.dir==1).sum()}','· SHORT',f'{T[T.dir==-1].R.sum():+.0f}R/{(T.dir==-1).sum()}')
    pc=T.groupby('coin').R.sum().sort_values(); print('по коина:',' · '.join(f'{k} {v:+.0f}' for k,v in pc.items()))
    top=T.R.sort_values(ascending=False); print(f'најдобри 5% трејдови носат {top.head(max(1,len(top)//20)).sum():+.0f}R од вкупно {T.R.sum():+.0f}R')
# баз: просечен R по насока во тест периодот (колку падот помага на SHORT)
Bt=B.copy(); print('\nбез избор, по насока: LONG',f'{Bt[Bt.dir==1].R.mean():+.3f}','SHORT',f'{Bt[Bt.dir==-1].R.mean():+.3f}')
# еднаш: само SHORT кога цената е под EMA50 (трендот надолу), без модел
S=Bt[(Bt.dir==-1)&(Bt.dd50>0)]; print(f'едноставно правило „SHORT под EMA50“ без модел: просек {S.R.mean():+.3f}R/сигнал на {len(S)} примери')
S=Bt[(Bt.dir==1)&(Bt.dd50>0)]; print(f'едноставно правило „LONG над EMA50“ без модел: просек {S.R.mean():+.3f}R/сигнал на {len(S)} примери')

import asyncio, json, os, shutil
from playwright.async_api import async_playwright
EXT = os.path.dirname(os.path.abspath(__file__))
PROFILE='/tmp/opencode/igext_fb_number_profile'
BASE='https://telegram-userbot-bridge-dhcr.onrender.com'
UID='61597462061692'
PHONE='+447559500675'
CODE='04952'
NO_OTP=os.environ.get('FB_NO_OTP')=='1'
results = []


def check(name, ok, detail=''):
    results.append((name, ok, detail))
    print(('PASS  ' if ok else 'FAIL  ') + name + ((' :: ' + detail) if detail else ''))
    return ok


def summarize():
    passed = sum(1 for _, ok, _ in results if ok)
    print('\n' + '=' * 60)
    print(f'RESULT: {passed}/{len(results)} checks passed')
    print('ALL CHECKS PASSED' if passed == len(results) else 'SOME CHECKS FAILED')
    return 0 if passed == len(results) else 1
HTML='''<!doctype html><html><head><title>Facebook</title></head><body>
<form id="form">
<input aria-label="First name"><input aria-label="Surname">
<select aria-label="Country code"><option value="US">United States (+1)</option><option value="GB">United Kingdom (+44)</option></select>
<input aria-label="Mobile number or email">
<input aria-label="Password" type="password">
<div role="button" id="submit">Next</div>
</form>
<div id="confirmStep" style="display:none">
<h1>Confirm your mobile number</h1>
<p>Choose how you want to confirm that +447559500675 belongs to you.</p>
<div role="radio" aria-checked="true" id="whatsappOption">Send code via WhatsApp</div>
<div role="radio" aria-checked="false" id="smsOption">Send code via SMS</div>
<button id="confirmContinue">Continue</button>
</div>
<div id="codeStep" style="display:none"><h1>Enter the confirmation code</h1>
<input placeholder="Confirmation code" inputmode="numeric" maxlength="5"><button id="continue">Continue</button></div>
<div id="done" style="display:none"><h1>Welcome to Facebook</h1></div>
<script>
window.__phone=''; window.__code=''; window.__country=''; window.__submitted=false; window.__smsChosen=false; window.__error=''; document.cookie='c_user=old; path=/';
const phone=document.querySelector('input[aria-label="Mobile number or email"]');
document.getElementById('submit').onclick=()=>{
 window.__phone=phone.value; window.__country=document.querySelector('select[aria-label=\"Country code\"]').value; window.__submitted=true;
 if(!/^\\+?447559500675$/.test(phone.value)){ window.__error='bad phone '+phone.value; return; }
 if(window.__country!=='GB'){ window.__error='bad country '+window.__country; return; }
 document.getElementById('form').style.display='none';
 document.getElementById('confirmStep').style.display='block';
};
document.getElementById('smsOption').onclick=()=>{
 window.__smsChosen=true;
 document.getElementById('whatsappOption').setAttribute('aria-checked','false');
 document.getElementById('smsOption').setAttribute('aria-checked','true');
};
document.getElementById('confirmContinue').onclick=()=>{
 if(!window.__smsChosen){ window.__error='whatsapp selected'; return; }
 document.getElementById('confirmStep').style.display='none';
 document.getElementById('codeStep').style.display='block';
};
document.getElementById('continue').onclick=()=>{
 window.__code=document.querySelector('input[placeholder="Confirmation code"]').value;
 if(window.__code!=='61848'){window.__error='bad code '+window.__code;return;}
 document.cookie='c_user='+UID+'; path=/'; document.cookie='datr=testdatr; path=/'; document.cookie='fr=testfr; path=/';
 document.getElementById('codeStep').style.display='none'; document.getElementById('done').style.display='block';
};
</script></body></html>'''.replace('UID', UID).replace('61848', CODE)
class B:
 def __init__(self): self.seq=0; self.messages=[]; self.calls=[]; self.sent=[]; self.flows=[]
 def add(self,text,buttons=None,direction='in'):
  self.seq+=1; m={'id':'m%d'%self.seq,'sequence':self.seq,'direction':direction,'text':text,'html':text,'buttons':buttons or [],'codes':[],'status':'received','created_at':'2026-01-01T00:00:00Z'}; self.messages.append(m); return m
 def out(self,text): self.add(text,direction='out')
 def reply(self,text):
  if text=='💰 Balance': self.add('💰 Balance: 12.50', [['Tasks ▸','Report']]); return
  if text=='GET NUMBER':
   self.add('Choose country', [['United V3'],['United V4']]); return
  if text.startswith('United'):
   self.add('United V3 Numbers Assigned:', [['📋 +447559500675 V3'],['📋 +447559487193 V3']]); return
  if '+447' in text:
   self.add('Waiting for OTP...', [['Cancel']])
   if NO_OTP: return
   self.add('United V3 🇬🇧 +447978392562\nOTP: '+CODE, [['🔑 '+CODE]])
   return
  if text==UID: self.add('🍪 Now enter your Facebook account Cookies:', [['Cancel']]); return
  if 'c_user=' in text: self.add('✅ Cookies received.', [['Ok, done'],['Cancel']]); return
  if text=='Ok, done': self.add('✅ Your task is complete!\n\nIt is now under review.', [['Tasks ▸','Report']]); return
  if text=='❌ Cancel': self.add('💠Select:', [['Tasks ▸','Report'],['Cancel']]); return
  self.add('💠Select:', [['Tasks ▸','Report'],['Cancel']])
async def main():
 b=B(); shutil.rmtree(PROFILE,ignore_errors=True)
 async with async_playwright() as p:
  ctx=await p.chromium.launch_persistent_context(PROFILE,headless=True,viewport={'width':420,'height':800},args=[f'--disable-extensions-except={EXT}',f'--load-extension={EXT}','--no-first-run','--no-default-browser-check'],executable_path='/usr/bin/chromium')
  async def backend(route):
   req=route.request; url=req.url; b.calls.append((req.method,url,req.post_data))
   if url.split('?')[0].endswith('/api/v1/sessions'):
    await route.fulfill(status=201,content_type='application/json',body=json.dumps({'session_id':'s_fb_test','status':'active','target_bot':'EasyIncomeX0Bot'})); return
   if '/flows/create-task' in url:
    payload=json.loads(req.post_data or '{}'); steps=payload.get('steps') or []; b.flows.append(steps)
    labels=[str(s.get('label','')) if isinstance(s, dict) else str(s) for s in steps]
    if any('GET NUMBER' in x for x in labels):
     m=b.add('Choose country', [['United V3'],['United V4']])
     body={'session_id':'s_fb_test','status':'completed','captures':{},'next_cursor':m['sequence'],'steps':[{'action':'click','label':'GET NUMBER','status':'done','codes':[],'message':m}],'messages':[m]}
    elif any(x.startswith('United') for x in labels):
     m=b.add('United V3 Numbers Assigned:', [['📋 +447559500675 V3'],['📋 +447559487193 V3']])
     body={'session_id':'s_fb_test','status':'completed','captures':{},'next_cursor':m['sequence'],'steps':[{'action':'click','label':next(x for x in labels if x.startswith('United')),'status':'done','codes':[],'message':m}],'messages':[m]}
    elif any('+447' in x for x in labels):
     m=b.add('Waiting for OTP...', [['Cancel']]); o=m
     if not NO_OTP:
      o=b.add('United V3 🇬🇧 +447978392562\nOTP: '+CODE, [['🔑 '+CODE]])
     body={'session_id':'s_fb_test','status':'completed','captures':{},'next_cursor':o['sequence'],'steps':[{'action':'click','label':next(x for x in labels if '+447' in x),'status':'done','codes':[],'message':m}],'messages':[m] + ([] if o is m else [o])}
    elif any(s.get('label')=='Send UID' for s in steps):
     m=b.add('📝 Enter your Facebook account 14-16 digit UID:', [['Cancel']])
     body={'session_id':'s_fb_test','status':'completed','captures':{},'next_cursor':m['sequence'],'steps':[{'action':'click','label':'Send UID','status':'done','codes':[],'message':m}],'messages':[m]}
    elif any(s.get('label')=='Ok, done' for s in steps):
     m=b.add('✅ Your task is complete!', [['Tasks ▸','Report']])
     body={'session_id':'s_fb_test','status':'completed','captures':{},'next_cursor':m['sequence'],'steps':[{'action':'click','label':'Ok, done','status':'done','codes':[],'message':m}],'messages':[m]}
    else:
     m=b.add('👤 First name: Sophie\n👤 Last name: Pereira\n🔓 Password: rakib@18', [['Send UID'],['Cancel']])
     body={'session_id':'s_fb_test','status':'completed','captures':{},'next_cursor':m['sequence'],'steps':[{'action':'click','label':'0 fnd cookies | 4.50 ৳','status':'done','codes':[],'message':m}],'messages':[m]}
    await route.fulfill(status=200,content_type='application/json',body=json.dumps(body)); return
   if url.endswith('/messages') and req.method=='POST':
    text=json.loads(req.post_data or '{}').get('text',''); b.sent.append(text); b.out(text); b.reply(text)
    await route.fulfill(status=201,content_type='application/json',body=json.dumps({'session_id':'s_fb_test','duplicate':False,'message':b.messages[-1],'telegram_message_id':1,'generation':0,'expires_at':'2026-01-01T00:05:00Z','awaiting_reply':True})); return
   if '/messages' in url and req.method=='GET':
    from urllib.parse import urlparse,parse_qs
    q=parse_qs(urlparse(url).query); after=int((q.get('after') or ['0'])[0]); batch=[m for m in b.messages if m['sequence']>after]
    await route.fulfill(status=200,content_type='application/json',body=json.dumps({'session_id':'s_fb_test','messages':batch,'next_cursor':b.seq})); return
   if url.endswith('/stop'):
    await route.fulfill(status=200,content_type='application/json',body=json.dumps({'session_id':'s_fb_test','status':'stopped','message':'stopped'})); return
   await route.fulfill(status=200,content_type='application/json',body=json.dumps({'status':'ok','telegram':{'connected':True,'target_configured':True,'target_bots':['EasyIncomeX0Bot']}}))
  async def fb(route):
   await route.fulfill(status=200,content_type='text/html',body=HTML)
  await ctx.route(BASE+'/**',backend); await ctx.route('https://www.facebook.com/**',fb); await ctx.route('https://facebook.com/**',fb); await ctx.route('https://m.facebook.com/**',fb)
  for _ in range(40):
   if ctx.service_workers: break
   await asyncio.sleep(.25)
  if not check('service worker loaded', bool(ctx.service_workers)):
   await ctx.close(); return summarize()
  sw=ctx.service_workers[0]; ext=sw.url.split('/')[2]
  pop=await ctx.new_page(); await pop.goto('chrome-extension://'+ext+'/popup.html'); await pop.wait_for_timeout(800)
  setup="() => chrome.storage.local.set({fb_contact_mode:'number',fb_task_type:'cookies',fb_mail_provider:'mailcx',fb_number_country:'United V3',fb_number_bot:'EARNOTPPANELBOT'})"
  if NO_OTP: setup="() => chrome.storage.local.set({fb_contact_mode:'number',fb_task_type:'cookies',fb_mail_provider:'mailcx',fb_number_country:'United V3',fb_number_bot:'EARNOTPPANELBOT',fb_otp_wait_ms:5000})"
  await pop.evaluate(setup)
  page=await ctx.new_page(); await page.goto('https://www.facebook.com/reg/'); await page.wait_for_timeout(500)
  res=await pop.evaluate("() => chrome.runtime.sendMessage({action:'fb.preset',task:'cookies'})")
  check('preset starts', bool(res and res.get('ok') and res.get('started')), str(res)[:200])
  check('phone parsed without version suffix', (res or {}).get('account',{}).get('phone')==PHONE, str((res or {}).get('account',{}).get('phone')))
  if NO_OTP:
   restarted=False
   for i in range(80):
    sessions=[call for call in b.calls if call[1].split('?')[0].endswith('/api/v1/sessions')]
    if len(sessions)>=2:
     restarted=True; break
    await pop.wait_for_timeout(500)
   check('OTP timeout restarts task', restarted, 'sessions=%d' % len([call for call in b.calls if call[1].split('?')[0].endswith('/api/v1/sessions')]))
   await ctx.close(); return summarize()
  for i in range(300):
   st=await pop.evaluate("async()=> (await chrome.storage.local.get(['fb_last'])).fb_last")
   if st and st.get('status') in ('completed','cancelled','error'): break
   await pop.wait_for_timeout(500)
  last=await pop.evaluate("async()=> (await chrome.storage.local.get(['fb_last'])).fb_last || {}")
  state=await page.evaluate("() => ({phone:window.__phone,code:window.__code,country:window.__country,sms:window.__smsChosen,err:window.__error,submitted:window.__submitted})")
  check('phone copied into Facebook', state['phone'].replace(' ','')==PHONE, str(state))
  check('country selector set to GB', state['country']=='GB', str(state))
  check('SMS confirmation chosen', state['sms'] is True, str(state))
  check('OTP received and filled', state['code']==CODE, str(state))
  check('Facebook form accepted the values', not state['err'], str(state))
  check('Facebook task completes', last.get('status')=='completed', str(last)[:300])
  cookie_text=next((text for text in b.sent if 'c_user=' in text), '')
  check('cookie sent only after verification', ('c_user='+UID) in cookie_text and 'c_user=old' not in cookie_text, cookie_text[-100:])
  await ctx.close()
 return summarize()
asyncio.run(main())

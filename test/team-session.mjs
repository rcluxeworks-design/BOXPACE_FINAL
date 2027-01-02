// Offline deployment check. Exercise the same two requests as /desk.
import assert from 'node:assert/strict';
import { admin } from '../src/hostings.js';
import { checkDeskAuth } from '../lib/guard.js';

const origin = 'https://boxpace.in';
const service = 'https://boxpace-hostings-desk.wrysundae8192.chatgpt.site';
const token = 'a'.repeat(72);
const realFetch = globalThis.fetch;
let mode = 'valid';
globalThis.fetch = async (url, init) => {
  // Cloudflare Workers reject redirect "error". Never forward a session to a redirect.
  assert.equal(init.redirect, 'manual');
  if (url === service + '/desk-login') {
    assert.equal(init.method, 'POST');
    const body = new URLSearchParams(await new Response(init.body).text());
    assert.equal(body.get('password'), 'fixture');
    const life = body.get('remember') === 'yes' ? '; Max-Age=2592000' : '';
    return new Response(null,{status:303,headers:{'Set-Cookie':'__Host-bpdesk='+token+'; Path=/; Secure; HttpOnly'+life}});
  }
  assert.equal(url, service + '/desk-check');
  assert.equal(new Headers(init.headers).get('X-Boxpace-Session'),token);
  if (mode === 'offline') throw new Error('offline');
  if (mode === 'redirect') return new Response(null,{status:302});
  if (mode === 'expired') return new Response(null,{status:401});
  return new Response(null,{status:204,headers:mode === 'valid' ? {'X-Desk-Valid':'yes'} : {}});
};
try {
  for (const remember of ['yes','no']) {
    const login = await admin(new Request(origin+'/api/team-session',{
      method:'POST',headers:{origin},body:new URLSearchParams({password:'fixture',remember})
    }));
    assert.equal(login.status,204);
    const set = login.headers.get('Set-Cookie');
    assert.match(set,/; Secure; HttpOnly; SameSite=Lax/i);
    assert.equal(set.includes('Max-Age=2592000'),remember === 'yes');
    const cookie = set.split(';')[0];
    const check = () => checkDeskAuth(new Request(origin+'/api/enquiries',{
      headers:{cookie,'X-Boxpace-Desk':'team'}
    }),{BOXPACE_DASHBOARD_PASSWORD:'fixture'},null);
    for (const [scenario,status] of Object.entries({valid:200,expired:401,redirect:401,unverified:401,offline:503})) {
      mode = scenario;
      const result = await check();
      assert.equal(result.ok ? 200 : result.response.status,status,scenario);
    }
  }
  console.log('Team Desk session checks passed');
} finally {
  globalThis.fetch = realFetch;
}

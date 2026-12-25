import assert from 'node:assert/strict';
import test from 'node:test';
import { NextRequest } from 'next/server';
import { authorizationParams, authorizationSearch } from '../src/lib/onework-oauth-query';

for (const host of ['127.0.0.1','localhost','[::1]']) {
  test('preserve exact registered host: ' + host, () => {
    const redirect = 'http://' + host + ':51481/callback/MZ2X5wUs4oCb';
    const origin = 'https://www.dlgzz.com';
    const params = new URLSearchParams({redirect_uri:redirect, state:'a+b.1'});
    const incoming = new NextRequest(origin + '/oauth/authorize?' + params);
    const query = authorizationSearch(authorizationParams(incoming));
    const login = new URL('/auth/login',origin);
    login.searchParams.set('callbackUrl','/oauth/authorize'+query);
    const next = new NextRequest(login).nextUrl.searchParams.get('callbackUrl');
    assert.equal(next,'/oauth/authorize'+query);
    const consent = new NextRequest(origin+'/onework/oauth/authorize'+query);
    assert.deepEqual([...consent.nextUrl.searchParams],[...params]);
    assert.deepEqual([...authorizationParams(new NextRequest(origin+'/api/onework/oauth/authorize'+query))],[...params]);
  });
}

'use client';

import { createContext, type ReactNode, useContext, useLayoutEffect, useState } from 'react';
import { authClient } from '@/lib/auth-client';
import { usePersonalKey } from './use-personal-key';

type Credential = ReturnType<typeof usePersonalKey>;
const KeyContext = createContext<(Credential & { authPending: boolean }) | null>(null);
const notReady = async () => { throw new Error('请等待账号状态加载完成。'); };

export function WorkbenchCredentialProvider({ children }: { children: ReactNode }) {
  const session = authClient.useSession();
  const owner = session.data?.user?.id || null;
  const [snapshot, publish] = useState<Credential | null>(null);
  const credential = snapshot && snapshot.owner === owner ? snapshot : {
    value: '', owner, remembered: false, loading: true, deviceError: false, save: notReady,
  };
  // Key only the credential host, never the canvas DOM, its observers, or a running lesson.
  return <KeyContext.Provider value={{ ...credential, authPending: session.isPending || (!owner && Boolean(session.error)) }}>
    <AccountKey key={owner ? 'user:' + owner : 'guest'} owner={owner}
      pending={!owner && session.isPending} publish={publish} />
    {children}
  </KeyContext.Provider>;
}

function AccountKey({ owner, pending, publish }: {
  owner: string | null; pending: boolean; publish: (key: Credential) => void;
}) {
  const { value, remembered, loading, deviceError, save } = usePersonalKey(owner);
  useLayoutEffect(() => {
    publish({ owner, value, remembered, loading: pending || loading, deviceError, save });
  }, [owner, value, remembered, loading, deviceError, save, pending, publish]);
  return null;
}

// Only trusted React components use this context. No keys in Shape props,
// board archives, DOM attributes or postMessage payloads to lesson frames.
export function useWorkbenchCredential() {
  const key = useContext(KeyContext);
  if (!key) throw new Error('Missing whiteboard credential provider');
  return key;
}

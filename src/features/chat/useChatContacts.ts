import { useEffect, useState } from "react";
import { getUnreadCount, subscribeToChatContacts } from "../../adapters/firebase/chat";
import type { ChatContact } from "../../adapters/firebase/chatTypes";
import { firebaseInitialization } from "../../adapters/firebase/firebaseApp";
import { useAuth } from "../../adapters/firebase/AuthProvider";

export function useChatContacts() {
  const { user, profile } = useAuth();
  const [contacts, setContacts] = useState<readonly ChatContact[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const enabled = Boolean(user && profile);

  useEffect(() => {
    if (!user || !profile) return;
    return subscribeToChatContacts(
      (next) => { setContacts(next); setError(undefined); setLoading(false); },
      (reason) => { setError(reason.message); setLoading(false); },
    );
  }, [profile, user]);

  return { contacts: enabled ? contacts : [], loading: enabled ? loading : false, error: enabled ? error : undefined } as const;
}

export function useChatUnreadCount() {
  const { user } = useAuth();
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!user) return;
    const initialization = firebaseInitialization();
    const db = initialization.kind === "ready" ? initialization.services.db : undefined;
    return getUnreadCount(db, user.uid, setCount, () => setCount(0));
  }, [user]);
  return user ? count : 0;
}

import { SessionDeadline, type SessionTiming } from './session-deadline';
let ending = false;
export const sessionIsEnding = () => ending;

export function sessionLifetimeClient(end: () => void, token: () => string, pending: (value: boolean) => void) {
    const deadline = new SessionDeadline(); let timer: ReturnType<typeof setTimeout> | undefined;
    let checking = false, recheckIdentity = false, lastCheck = -Infinity;
    let controller = new AbortController();
    const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('tdv2-session-expiry');
    const finish = (broadcast = true) => {
        if (ending) return;
        ending = true; clearTimeout(timer); controller.abort();
        if (broadcast && deadline.id) {
            channel?.postMessage({ ended: deadline.id });
            try { localStorage.setItem('tdv2-ended-session', deadline.id); } catch { /* Canal efímero alternativo. */ }
        }
        end();
    };
    const schedule = (delay: number) => {
        clearTimeout(timer);
        timer = setTimeout(() => void check(true), delay);
    };
    const configure = (info: SessionTiming, confirmed = false) => {
        if (ending) return;
        const first = !deadline.id;
        if (deadline.configure(info, performance.now(), confirmed) === 'changed') { finish(false); return; }
        if (first && deadline.id) channel?.postMessage({ active: deadline.id });
        if (deadline.id) schedule(deadline.remaining(performance.now()));
    };
    const check = async (boundary = false, sessionAnnouncement = false) => {
        if (ending || !deadline.id) return;
        if (checking) { recheckIdentity ||= sessionAnnouncement; return; }
        if (!boundary && !sessionAnnouncement && performance.now() - lastCheck < 30000) return;
        checking = true; lastCheck = performance.now();
        if (deadline.remaining(lastCheck) === 0) pending(true);
        try {
            const response = await fetch(boundary ? '/session/expire' : '/session/status', {
                method: boundary ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store',
                headers: { Accept: 'application/json', 'X-TDV2-Session': deadline.id,
                    ...(boundary ? { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token() } : {}) },
                body: boundary ? JSON.stringify({ id: deadline.id }) : undefined,
                signal: AbortSignal.timeout(5000), keepalive: boundary,
            });
            if (response.status === 401) { finish(); return; }
            if (response.status === 409) { finish(false); return; }
            if (response.ok) {
                configure(await response.json(), boundary);
                if (!ending && deadline.remaining(performance.now()) > 0) pending(false);
            }
        } catch { /* El transporte permanece bloqueado al alcanzar el límite sin confirmar. */ }
        finally {
            checking = false;
            if (!ending && deadline.remaining(performance.now()) === 0) { pending(true); schedule(5000); }
            if (recheckIdentity) { recheckIdentity = false; void check(false, true); }
        }
    };
    const visible = () => { if (document.visibilityState === 'visible') void check(deadline.remaining(performance.now()) === 0); };
    const pageshow = () => void check(deadline.remaining(performance.now()) === 0);
    const storage = (event: StorageEvent) => { if (deadline.id && event.key === 'tdv2-ended-session' && event.newValue === deadline.id) finish(false); };
    if (channel) channel.onmessage = event => {
        if (!deadline.id) return;
        if (event.data?.ended === deadline.id) finish(false);
        else if (event.data?.active && event.data.active !== deadline.id) void check(false, true);
    };
    return {
        configure, finish,
        signal: () => controller.signal,
        id: () => deadline.id,
        blocked: () => {
            if (ending) return true;
            if (deadline.id && deadline.remaining(performance.now()) === 0) { void check(true); return true; }
            return false;
        },
        start: () => {
            document.addEventListener('visibilitychange', visible); window.addEventListener('pageshow', pageshow); window.addEventListener('storage', storage);
            return () => { clearTimeout(timer); channel?.close(); document.removeEventListener('visibilitychange', visible); window.removeEventListener('pageshow', pageshow); window.removeEventListener('storage', storage); };
        },
    };
}

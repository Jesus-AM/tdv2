export interface SessionTiming { lifetime_ms: number; id?: string | null; started_at?: number; expires_at?: number; server_now?: number; idle_ms?: number; absolute_ms?: number; }
// Usa diferencias del reloj del servidor y un reloj monotónico local. Nunca una
// selección, un polling ni una actualización de página reinician el límite.
export class SessionDeadline {
    id = ''; private until = Infinity; private expiresAt = Infinity;
    configure(info: SessionTiming, monotonicNow: number, confirmed = false): 'ok' | 'changed' {
        if (!info.id || info.expires_at === undefined || info.server_now === undefined) return 'ok';
        if (this.id && this.id !== info.id) return 'changed';
        this.expiresAt = Math.min(this.expiresAt, info.expires_at);
        const proposed = monotonicNow + Math.max(0, this.expiresAt - info.server_now);
        // Sólo una comprobación de sesión puede corregir una estimación local adelantada.
        this.until = confirmed ? proposed : Math.min(this.until, proposed);
        this.id = info.id;
        return 'ok';
    }
    remaining(now: number) { return Math.max(0, this.until - now); }
}

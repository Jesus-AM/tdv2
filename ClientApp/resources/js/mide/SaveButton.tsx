import { useState, type ReactNode } from 'react';

export default function SaveButton({
    enabled,
    busy,
    save,
    children,
}: {
    enabled: boolean;
    busy: boolean;
    save: () => unknown;
    children: ReactNode;
}) {
    const [sending, setSending] = useState(false);
    async function submit() {
        if (!enabled || busy || sending) return;
        setSending(true);
        try {
            await save();
        } finally {
            setSending(false);
        }
    }
    return (
        <button type="button" className="mide-primary" disabled={!enabled || busy || sending} onClick={submit}>
            {sending ? 'Guardando…' : children}
        </button>
    );
}

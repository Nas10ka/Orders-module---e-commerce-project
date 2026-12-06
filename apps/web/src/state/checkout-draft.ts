import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
type Intent = { key: string; body: string };
interface Draft {
  email: string;
  knownEmail: string | null;
  rememberKnown: (email: string) => void;
  quantities: Record<string, number>;
  coupon: string;
  epoch: number;
  intents: Record<string, Intent>;
  selectEmail: (email: string) => void;
  setQuantity: (id: string, n: number) => void;
  setCoupon: (s: string) => void;
  intent: (operation: string, body: unknown) => Intent;
  complete: (operation: string) => void;
}
const valid = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim());
export const useDraft = create<Draft>()(
  persist(
    (set, get) => ({
      email: "",
      knownEmail: null,
      rememberKnown(email) {
        set({ knownEmail: email.trim().toLowerCase() });
      },
      quantities: {},
      coupon: "",
      epoch: 0,
      intents: {},
      selectEmail(email) {
        const previous = get().email.trim().toLowerCase();
        const changed = previous !== email.trim().toLowerCase();
        // Corrections retain the basket. Switching valid customer identities clears owned draft and pending work.
        set({
          email,
          ...(changed
            ? {
                epoch: get().epoch + 1,
                intents: {},
                ...(get().knownEmail !== null &&
                get().knownEmail !== email.trim().toLowerCase() &&
                valid(email)
                  ? { quantities: {}, coupon: "" }
                  : {}),
              }
            : {}),
        });
      },
      setQuantity(id, n) {
        set({ quantities: { ...get().quantities, [id]: n } });
      },
      setCoupon(coupon) {
        set({ coupon });
      },
      intent(operation, body) {
        const serialized = JSON.stringify(body),
          old = get().intents[operation];
        if (old?.body === serialized) return old;
        const intent = { key: crypto.randomUUID(), body: serialized };
        set({ intents: { ...get().intents, [operation]: intent } });
        return intent;
      },
      complete(operation) {
        const intents = { ...get().intents };
        delete intents[operation];
        set({ intents });
      },
    }),
    { name: "orders-draft", storage: createJSONStorage(() => sessionStorage) },
  ),
);
export const basket = () => ({
  items: Object.entries(useDraft.getState().quantities)
    .filter(([, q]) => q > 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([productId, quantity]) => ({ productId, quantity })),
  ...(useDraft.getState().coupon.trim()
    ? { couponCode: useDraft.getState().coupon.trim() }
    : {}),
});

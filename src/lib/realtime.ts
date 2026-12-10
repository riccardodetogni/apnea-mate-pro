/**
 * A realtime channel name that no other mounted hook shares.
 *
 * supabase.channel(name) hands back the already-open channel when one with
 * that name exists. Two components using the same hook at once (the bell and
 * the always-mounted notifications drawer, the bottom bar badge and the
 * Messages page...) then share one channel: the second adds its listeners after
 * the join was sent, the server confirms fewer bindings than the client holds,
 * and realtime-js leaves the channel ("mismatch between server and client
 * bindings for postgres changes"). Unmounting either one also removes the
 * other's channel. A unique suffix gives every hook instance its own channel.
 */
export const uniqueChannel = (base: string) => `${base}-${crypto.randomUUID()}`;

/**
 * "Are you still watching?" The player asks before it starts the next episode by itself,
 * when nobody has touched the mouse, keyboard or screen for a while. Away from home the
 * video goes over the home upload, so an empty room should not keep streaming.
 *
 * The counters live here, not in the player, because every episode mounts a new player.
 */
export const ASK_AFTER_EPISODES = 3;
export const ASK_AFTER_MS = 90 * 60_000;

let lastInput = Date.now();
let autoStarted = 0; // episodes started by themselves since the last input

/** The viewer did something: start counting again. */
export function noteInput(): void {
  lastInput = Date.now();
  autoStarted = 0;
}

/** An episode is about to start by itself. */
export function noteAutoStart(): void {
  autoStarted += 1;
}

/** True after ASK_AFTER_EPISODES episodes in a row, or ASK_AFTER_MS, without input. */
export function shouldAsk(): boolean {
  return autoStarted >= ASK_AFTER_EPISODES - 1 || Date.now() - lastInput >= ASK_AFTER_MS;
}

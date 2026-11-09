// Pure code only: types, rules and words. It runs in every runtime, including Temporal's
// deterministic workflow sandbox, so nothing here may touch the network, the clock or a database.
// Database code gets its own entry point ("@overlap/shared/db") in M1.

/** At most this many passes per person in any 7 days ("calm, not compulsive"). */
export const MAX_PASSES_PER_WEEK = 2;

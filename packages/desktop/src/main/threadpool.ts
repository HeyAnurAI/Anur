/**
 * More of Node's worker threads, which do file reads, DNS lookups, hashing
 * and unzipping: 4 by default, which a burst fills, so a 2 ms read can wait
 * seconds behind it. Read once, on first use: imported first in main.
 */
process.env.UV_THREADPOOL_SIZE ??= "16";

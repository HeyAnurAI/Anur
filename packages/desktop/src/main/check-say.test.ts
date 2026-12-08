import { expect, test } from "vitest";
import { sayScript } from "./check-say.ts";

test("the script parses, whatever the message holds", () => {
  const text = 'He said "hi"\n`${x}` </script> \\ end';
  const script = sayScript(text);
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  expect(() => new Function(`return ${script}`)).not.toThrow();
  expect(script).toContain(JSON.stringify(text));
});

test("the time to wait is the one asked for", () => {
  expect(sayScript("hi", 5000)).toContain("5000");
  expect(sayScript("hi", 5000)).toContain("didn't finish in 5 s");
});
